import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WORKBENCH_DIR = path.resolve(__dirname, '..');
const NOVEL_ROOT = path.resolve(WORKBENCH_DIR, '..');
const DIST_DIR = path.join(WORKBENCH_DIR, 'dist');

const PORT = Number(process.env.WORKBENCH_PORT || 4174);
const SERVE_DIST = process.argv.includes('--serve-dist');
const PIN_CODE = process.env.WORKBENCH_PIN || String(Math.floor(1000 + Math.random() * 9000));

const ALLOWED_ROOT_DIRS = ['设定', '第一卷', '第二卷', '第三卷', '正文'];
const ALLOWED_ROOT_FILES = new Set(['初始大纲.md']);

function inferCategory(relPath) {
  if (relPath.startsWith('设定/')) return 'setting';
  if (relPath.startsWith('第一卷/') || relPath.startsWith('第二卷/') || relPath.startsWith('第三卷/')) {
    return 'volume';
  }
  if (relPath.startsWith('正文/')) return 'chapter';
  return 'other';
}

function sha256(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

function getLanIPv4() {
  const nets = os.networkInterfaces();
  const candidates = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        candidates.push(net.address);
      }
    }
  }
  const preferred = candidates.find((ip) => ip.startsWith('192.168.') || ip.startsWith('10.'));
  return preferred || candidates[0] || '127.0.0.1';
}

export function resolveSafeNovelPath(relPath) {
  const normalized = String(relPath || '').replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalized || normalized.includes('..') || !normalized.endsWith('.md')) {
    return null;
  }
  const firstSegment = normalized.split('/')[0];
  const isAllowed =
    ALLOWED_ROOT_FILES.has(normalized) || ALLOWED_ROOT_DIRS.includes(firstSegment);
  if (!isAllowed) return null;

  const abs = path.resolve(NOVEL_ROOT, normalized);
  if (!abs.startsWith(NOVEL_ROOT)) return null;
  return { normalized, abs };
}

export function scanNovelFiles() {
  const results = [];
  for (const rootFile of ALLOWED_ROOT_FILES) {
    const abs = path.join(NOVEL_ROOT, rootFile);
    if (fs.existsSync(abs)) {
      const content = fs.readFileSync(abs, 'utf8');
      const stat = fs.statSync(abs);
      results.push({
        path: rootFile,
        name: rootFile,
        category: inferCategory(rootFile),
        sha256: sha256(content),
        updatedAt: Math.floor(stat.mtimeMs),
        size: Buffer.byteLength(content, 'utf8'),
      });
    }
  }

  for (const dirName of ALLOWED_ROOT_DIRS) {
    const dirAbs = path.join(NOVEL_ROOT, dirName);
    if (!fs.existsSync(dirAbs)) continue;
    walkDir(dirAbs, dirName, results);
  }

  return results.sort((a, b) => a.path.localeCompare(b.path));
}

function walkDir(dirAbs, relPrefix, out) {
  for (const entry of fs.readdirSync(dirAbs, { withFileTypes: true })) {
    const childAbs = path.join(dirAbs, entry.name);
    const childRel = `${relPrefix}/${entry.name}`;
    if (entry.isDirectory()) {
      walkDir(childAbs, childRel, out);
    } else if (entry.isFile() && entry.name.endsWith('.md')) {
      const content = fs.readFileSync(childAbs, 'utf8');
      const stat = fs.statSync(childAbs);
      out.push({
        path: childRel,
        name: entry.name,
        category: inferCategory(childRel),
        sha256: sha256(content),
        updatedAt: Math.floor(stat.mtimeMs),
        size: Buffer.byteLength(content, 'utf8'),
      });
    }
  }
}

export function computeSyncDiff(pcFiles, mobileFiles) {
  const pcMap = new Map(pcFiles.map((f) => [f.path, f]));
  const mobMap = new Map(mobileFiles.map((f) => [f.path, f]));
  const allPaths = new Set([...pcMap.keys(), ...mobMap.keys()]);
  const diffs = [];

  for (const p of [...allPaths].sort()) {
    const pcMeta = pcMap.get(p);
    const iosMeta = mobMap.get(p);
    if (pcMeta && !iosMeta) {
      diffs.push({ path: p, status: 'pc-only', pcMeta });
    } else if (!pcMeta && iosMeta) {
      diffs.push({ path: p, status: 'ios-only', iosMeta });
    } else if (pcMeta && iosMeta) {
      if (pcMeta.sha256 === iosMeta.sha256) {
        diffs.push({ path: p, status: 'same', pcMeta, iosMeta });
      } else if (pcMeta.updatedAt > iosMeta.updatedAt) {
        diffs.push({ path: p, status: 'pc-newer', pcMeta, iosMeta });
      } else {
        diffs.push({ path: p, status: 'ios-newer', pcMeta, iosMeta });
      }
    }
  }
  return diffs;
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,PUT,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,x-workbench-pin',
  });
  res.end(JSON.stringify(data));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 5 * 1024 * 1024) reject(new Error('Body too large'));
    });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (e) {
        reject(e);
      }
    });
    req.on('error', reject);
  });
}

const MIME_MAP = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

export function createSyncServer() {
  return http.createServer(async (req, res) => {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET,PUT,POST,OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type,x-workbench-pin',
      });
      res.end();
      return;
    }

    const reqUrl = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
    const pathname = reqUrl.pathname;

    // 局域网来自手机的跨源请求校验 PIN（本地回环免校验）
    const isRemote =
      req.headers.origin &&
      !req.headers.origin.includes('127.0.0.1') &&
      !req.headers.origin.includes('localhost');
    if (pathname.startsWith('/api/') && pathname !== '/api/info' && isRemote) {
      const suppliedPin = req.headers['x-workbench-pin'];
      if (PIN_CODE && suppliedPin && suppliedPin !== PIN_CODE) {
        sendJson(res, 403, { error: 'PIN 码不匹配' });
        return;
      }
    }

    try {
      if (pathname === '/api/info' && req.method === 'GET') {
        const lanIp = getLanIPv4();
        sendJson(res, 200, {
          name: 'survivor-workbench-sync',
          lanIp,
          port: PORT,
          lanUrl: `http://${lanIp}:${PORT}`,
          pin: PIN_CODE,
          novelRoot: NOVEL_ROOT,
        });
        return;
      }

      if (pathname === '/api/files' && req.method === 'GET') {
        sendJson(res, 200, { files: scanNovelFiles() });
        return;
      }

      if (pathname === '/api/file' && req.method === 'GET') {
        const resolved = resolveSafeNovelPath(reqUrl.searchParams.get('path'));
        if (!resolved || !fs.existsSync(resolved.abs)) {
          sendJson(res, 404, { error: '文件不存在或路径非法' });
          return;
        }
        const content = fs.readFileSync(resolved.abs, 'utf8');
        const stat = fs.statSync(resolved.abs);
        sendJson(res, 200, {
          path: resolved.normalized,
          name: path.basename(resolved.abs),
          category: inferCategory(resolved.normalized),
          sha256: sha256(content),
          updatedAt: Math.floor(stat.mtimeMs),
          size: Buffer.byteLength(content, 'utf8'),
          content,
        });
        return;
      }

      if (pathname === '/api/file' && req.method === 'PUT') {
        const body = await readJsonBody(req);
        const resolved = resolveSafeNovelPath(body.path);
        if (!resolved || typeof body.content !== 'string') {
          sendJson(res, 400, { error: '非法路径或内容格式错误' });
          return;
        }
        fs.mkdirSync(path.dirname(resolved.abs), { recursive: true });
        fs.writeFileSync(resolved.abs, body.content, 'utf8');
        const stat = fs.statSync(resolved.abs);
        sendJson(res, 200, {
          path: resolved.normalized,
          name: path.basename(resolved.abs),
          category: inferCategory(resolved.normalized),
          sha256: sha256(body.content),
          updatedAt: Math.floor(stat.mtimeMs),
          size: Buffer.byteLength(body.content, 'utf8'),
          content: body.content,
        });
        return;
      }

      if (pathname === '/api/sync/diff' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const mobileFiles = Array.isArray(body.files) ? body.files : [];
        const pcFiles = scanNovelFiles();
        sendJson(res, 200, { diffs: computeSyncDiff(pcFiles, mobileFiles) });
        return;
      }

      if (SERVE_DIST && fs.existsSync(DIST_DIR)) {
        const target = pathname === '/' ? '/index.html' : pathname;
        const fileAbs = path.resolve(DIST_DIR, `.${target}`);
        if (fileAbs.startsWith(DIST_DIR) && fs.existsSync(fileAbs) && fs.statSync(fileAbs).isFile()) {
          const ext = path.extname(fileAbs);
          res.writeHead(200, { 'Content-Type': MIME_MAP[ext] || 'application/octet-stream' });
          fs.createReadStream(fileAbs).pipe(res);
          return;
        }
        const indexHtml = path.join(DIST_DIR, 'index.html');
        if (fs.existsSync(indexHtml)) {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          fs.createReadStream(indexHtml).pipe(res);
          return;
        }
      }

      sendJson(res, 404, { error: 'Not Found' });
    } catch (err) {
      sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
    }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const server = createSyncServer();
  server.listen(PORT, '0.0.0.0', () => {
    const lanIp = getLanIPv4();
    console.log(`[幸存者工作台本地同步服务] 已启动:`);
    console.log(`  本机地址: http://127.0.0.1:${PORT}`);
    console.log(`  局域网 WiFi 地址: http://${lanIp}:${PORT}`);
    console.log(`  配对 PIN 码: ${PIN_CODE}`);
  });
}
