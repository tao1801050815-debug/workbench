import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WORKBENCH_DIR = path.resolve(__dirname, '..');
const DEFAULT_NOVEL_ROOT = process.env.NOVEL_ROOT
  ? path.resolve(process.env.NOVEL_ROOT)
  : path.resolve(WORKBENCH_DIR, '..');
const DIST_DIR = path.join(WORKBENCH_DIR, 'dist');
const SYNC_STATE_FILE = path.join(WORKBENCH_DIR, '.workbench-sync.json');

const PORT = Number(process.env.WORKBENCH_PORT || 4174);
const SERVE_DIST = process.argv.includes('--serve-dist');

const VOLUME_DIR_PATTERN = /^第[一二三四五六七八九十\d]+卷$/;
const VOLUME_CHAPTER_PATTERN = /^第[一二三四五六七八九十\d]+卷\/正文\//;
const ALLOWED_ROOT_DIRS = ['设定', '第一卷', '第二卷', '第三卷', '正文'];
const ALLOWED_ROOT_FILES = new Set(['初始大纲.md']);

const VIRTUAL_IFACE_PATTERN =
  /vethernet|wsl|hyper-v|vmware|vmnet|virtualbox|vbox|docker|loopback|clash|mihomo|meta|sing-box|tailscale|zerotier|wireguard|bluetooth|npcap|hamachi|radmin|\btun\d*\b|\btap\d*\b|\butun\d*\b/i;

const PHYSICAL_IFACE_PATTERN = /wi-?fi|wlan|wireless|ethernet|以太网|无线|en0|en1/i;

export function inferCategory(relPath) {
  if (relPath.startsWith('设定/')) return 'setting';
  if (VOLUME_CHAPTER_PATTERN.test(relPath) || relPath.startsWith('正文/')) {
    return 'chapter';
  }
  const firstSegment = relPath.split('/')[0];
  if (VOLUME_DIR_PATTERN.test(firstSegment)) {
    return 'volume';
  }
  return 'other';
}

function sha256(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

function generatePinCode() {
  return String(Math.floor(1000 + Math.random() * 9000));
}

function loadOrCreatePersistedPin(stateFile = SYNC_STATE_FILE) {
  if (process.env.WORKBENCH_PIN) return process.env.WORKBENCH_PIN;
  try {
    if (fs.existsSync(stateFile)) {
      const parsed = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
      if (parsed && typeof parsed.pin === 'string' && /^\d{4,8}$/.test(parsed.pin)) {
        return parsed.pin;
      }
    }
  } catch {
    // 读取失败则重新生成
  }
  const nextPin = generatePinCode();
  savePersistedPin(nextPin, stateFile);
  return nextPin;
}

function savePersistedPin(pin, stateFile = SYNC_STATE_FILE) {
  try {
    fs.mkdirSync(path.dirname(stateFile), { recursive: true });
    fs.writeFileSync(stateFile, JSON.stringify({ pin, updatedAt: Date.now() }, null, 2), 'utf8');
  } catch {
    // 忽略只读环境写入失败
  }
}

function isPrivateIPv4(ip) {
  if (ip.startsWith('192.168.') || ip.startsWith('10.')) return true;
  const parts = ip.split('.').map(Number);
  return parts.length === 4 && parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31;
}

function scoreInterface(name, ip) {
  let score = 0;
  const isVirtual =
    VIRTUAL_IFACE_PATTERN.test(name) ||
    ip.startsWith('169.254.') ||
    ip.startsWith('198.18.') ||
    ip.startsWith('100.64.');

  if (isVirtual) {
    score -= 100;
  } else {
    score += 40;
  }

  if (PHYSICAL_IFACE_PATTERN.test(name)) {
    score += 50;
  }

  if (ip.startsWith('192.168.')) {
    score += 35;
    // VMware / VirtualBox 宿主机虚拟网卡常用 .1
    if (ip.endsWith('.1')) score -= 18;
  } else if (ip.startsWith('10.')) {
    score += 25;
  } else if (isPrivateIPv4(ip)) {
    score += 20;
  }

  return { score, isVirtual };
}

/**
 * 列出本机所有可用的非回环 IPv4 局域网网卡，按物理网卡优先排序。
 * 支持传入自定义 nets 便于单元测试。
 */
export function listLanInterfaces(nets = os.networkInterfaces(), port = PORT) {
  const seen = new Set();
  const list = [];

  for (const [name, entries] of Object.entries(nets || {})) {
    for (const net of entries || []) {
      const family = typeof net.family === 'number' ? `IPv${net.family}` : net.family;
      if (family !== 'IPv4' || net.internal || !net.address) continue;
      if (seen.has(net.address)) continue;
      seen.add(net.address);

      const { score, isVirtual } = scoreInterface(name, net.address);
      list.push({
        name,
        ip: net.address,
        url: `http://${net.address}:${port}`,
        isVirtual,
        score,
      });
    }
  }

  list.sort((a, b) => b.score - a.score || a.ip.localeCompare(b.ip));

  return list.map((item, idx) => ({
    name: item.name,
    ip: item.ip,
    url: item.url,
    isVirtual: item.isVirtual,
    recommended: idx === 0 && !item.isVirtual,
  }));
}

export function getLanIPv4(nets = os.networkInterfaces()) {
  const interfaces = listLanInterfaces(nets, PORT);
  return interfaces[0]?.ip || '127.0.0.1';
}

export function extractClientIp(req) {
  const raw = req.socket?.remoteAddress || '';
  if (!raw) return '';
  if (raw === '::1') return '127.0.0.1';
  if (raw.startsWith('::ffff:')) return raw.slice(7);
  return raw;
}

function isLoopbackIp(ip) {
  return !ip || ip === '127.0.0.1' || ip === '::1' || ip === 'localhost';
}

export function resolveSafeNovelPath(relPath, novelRoot = DEFAULT_NOVEL_ROOT) {
  const normalized = String(relPath || '').replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalized || normalized.includes('..') || !normalized.endsWith('.md')) {
    return null;
  }
  const firstSegment = normalized.split('/')[0];
  const isAllowed =
    ALLOWED_ROOT_FILES.has(normalized) ||
    ALLOWED_ROOT_DIRS.includes(firstSegment) ||
    VOLUME_DIR_PATTERN.test(firstSegment);
  if (!isAllowed) return null;

  const rootResolved = path.resolve(novelRoot);
  const abs = path.resolve(rootResolved, normalized);
  if (!abs.startsWith(rootResolved)) return null;
  return { normalized, abs };
}

export function scanNovelFiles(novelRoot = DEFAULT_NOVEL_ROOT) {
  const results = [];
  for (const rootFile of ALLOWED_ROOT_FILES) {
    const abs = path.join(novelRoot, rootFile);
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

  const scanDirs = new Set(ALLOWED_ROOT_DIRS);
  if (fs.existsSync(novelRoot)) {
    for (const entry of fs.readdirSync(novelRoot, { withFileTypes: true })) {
      if (entry.isDirectory() && VOLUME_DIR_PATTERN.test(entry.name)) {
        scanDirs.add(entry.name);
      }
    }
  }

  for (const dirName of scanDirs) {
    const dirAbs = path.join(novelRoot, dirName);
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

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,PUT,POST,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type,x-workbench-pin',
  'Access-Control-Allow-Private-Network': 'true',
  'Cache-Control': 'no-store',
};

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    ...CORS_HEADERS,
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

export function createSyncServer(options = {}) {
  const novelRoot = options.novelRoot ? path.resolve(options.novelRoot) : DEFAULT_NOVEL_ROOT;
  const serveDist = options.serveDist ?? SERVE_DIST;
  const distDir = options.distDir ? path.resolve(options.distDir) : DIST_DIR;
  const stateFile = options.stateFile ? path.resolve(options.stateFile) : SYNC_STATE_FILE;
  const advertisedPort = options.port ?? PORT;
  let currentPin = options.pin ?? loadOrCreatePersistedPin(stateFile);
  const recentPeers = new Map();

  function recordPeer(clientIp, userAgent) {
    if (isLoopbackIp(clientIp)) return;
    const localIps = new Set(listLanInterfaces().map((item) => item.ip));
    if (localIps.has(clientIp)) return;
    recentPeers.set(clientIp, {
      ip: clientIp,
      lastSeenAt: Date.now(),
      userAgent: String(userAgent || '').slice(0, 120),
    });
    // 清理 15 分钟前不活跃的设备
    const cutoff = Date.now() - 15 * 60 * 1000;
    for (const [key, peer] of recentPeers.entries()) {
      if (peer.lastSeenAt < cutoff) recentPeers.delete(key);
    }
  }

  function getRecentPeers() {
    return [...recentPeers.values()].sort((a, b) => b.lastSeenAt - a.lastSeenAt);
  }

  return http.createServer(async (req, res) => {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, CORS_HEADERS);
      res.end();
      return;
    }

    const reqUrl = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
    const pathname = reqUrl.pathname;
    const clientIp = extractClientIp(req);
    recordPeer(clientIp, req.headers['user-agent']);

    // 局域网来自手机的跨源请求校验 PIN（本地回环免校验）
    const isRemote =
      !isLoopbackIp(clientIp) &&
      req.headers.origin &&
      !req.headers.origin.includes('127.0.0.1') &&
      !req.headers.origin.includes('localhost');

    if (pathname.startsWith('/api/') && pathname !== '/api/info' && isRemote) {
      const suppliedPin = String(req.headers['x-workbench-pin'] || '').trim();
      if (currentPin && suppliedPin && suppliedPin !== currentPin) {
        sendJson(res, 403, { error: 'PIN 码不匹配，请重新点击自动检测或核对 PC 端 PIN 码' });
        return;
      }
    }

    try {
      if (pathname === '/api/info' && req.method === 'GET') {
        const activePort = Number(req.socket?.localPort) || advertisedPort;
        const allLanUrls = listLanInterfaces(os.networkInterfaces(), activePort);
        const lanIp = allLanUrls[0]?.ip || '127.0.0.1';
        sendJson(res, 200, {
          name: 'survivor-workbench-sync',
          hostname: os.hostname(),
          lanIp,
          port: activePort,
          lanUrl: `http://${lanIp}:${activePort}`,
          allLanUrls,
          clientIp,
          recentPeers: getRecentPeers(),
          pin: currentPin,
          novelRoot,
        });
        return;
      }

      if (pathname === '/api/pin/reset' && req.method === 'POST') {
        if (!isLoopbackIp(clientIp)) {
          sendJson(res, 403, { error: '仅允许在 PC 本机重置 PIN 码' });
          return;
        }
        currentPin = generatePinCode();
        savePersistedPin(currentPin, stateFile);
        sendJson(res, 200, { pin: currentPin });
        return;
      }

      if (pathname === '/api/files' && req.method === 'GET') {
        sendJson(res, 200, { files: scanNovelFiles(novelRoot) });
        return;
      }

      if (pathname === '/api/file' && req.method === 'GET') {
        const resolved = resolveSafeNovelPath(reqUrl.searchParams.get('path'), novelRoot);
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
        const resolved = resolveSafeNovelPath(body.path, novelRoot);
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

      if (pathname === '/api/file/rename' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const from = resolveSafeNovelPath(body.fromPath, novelRoot);
        const to = resolveSafeNovelPath(body.toPath, novelRoot);
        if (!from || !to) {
          sendJson(res, 400, { error: '原路径或目标路径非法（必须为允许目录下的 .md 文件）' });
          return;
        }
        if (!fs.existsSync(from.abs)) {
          sendJson(res, 404, { error: '原文件不存在' });
          return;
        }
        if (from.abs !== to.abs && fs.existsSync(to.abs)) {
          sendJson(res, 409, { error: '目标文件名已存在，请换一个名称' });
          return;
        }
        fs.mkdirSync(path.dirname(to.abs), { recursive: true });
        if (from.abs !== to.abs) {
          fs.renameSync(from.abs, to.abs);
        }
        if (typeof body.content === 'string') {
          fs.writeFileSync(to.abs, body.content, 'utf8');
        }
        const content = fs.readFileSync(to.abs, 'utf8');
        const stat = fs.statSync(to.abs);
        sendJson(res, 200, {
          path: to.normalized,
          name: path.basename(to.abs),
          category: inferCategory(to.normalized),
          sha256: sha256(content),
          updatedAt: Math.floor(stat.mtimeMs),
          size: Buffer.byteLength(content, 'utf8'),
          content,
        });
        return;
      }

      if (pathname === '/api/sync/diff' && req.method === 'POST') {
        const body = await readJsonBody(req);
        const mobileFiles = Array.isArray(body.files) ? body.files : [];
        const pcFiles = scanNovelFiles(novelRoot);
        sendJson(res, 200, { diffs: computeSyncDiff(pcFiles, mobileFiles) });
        return;
      }

      if (serveDist && fs.existsSync(distDir)) {
        const target = pathname === '/' ? '/index.html' : pathname;
        const fileAbs = path.resolve(distDir, `.${target}`);
        if (fileAbs.startsWith(distDir) && fs.existsSync(fileAbs) && fs.statSync(fileAbs).isFile()) {
          const ext = path.extname(fileAbs);
          res.writeHead(200, { 'Content-Type': MIME_MAP[ext] || 'application/octet-stream' });
          fs.createReadStream(fileAbs).pipe(res);
          return;
        }
        const indexHtml = path.join(distDir, 'index.html');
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
    const interfaces = listLanInterfaces(os.networkInterfaces(), PORT);
    const pin = loadOrCreatePersistedPin();
    console.log(`[幸存者工作台本地同步服务] 已启动:`);
    console.log(`  本机地址: http://127.0.0.1:${PORT}`);
    if (interfaces.length > 0) {
      for (const iface of interfaces) {
        const tag = iface.recommended ? ' [推荐]' : iface.isVirtual ? ' [虚拟网卡]' : '';
        console.log(`  局域网地址 (${iface.name}): ${iface.url}${tag}`);
      }
    } else {
      console.log(`  局域网地址: 未检测到局域网 IPv4`);
    }
    console.log(`  配对 PIN 码: ${pin}`);
  });
}
