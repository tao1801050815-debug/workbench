import type { SyncConfig, SyncDiffItem, WorkspaceFile, WorkspaceFileMeta } from './types';
import { sha256Hex, workspaceStorage } from './workspaceAdapter';

const TEXT_ENCODER = new TextEncoder();
const TEXT_DECODER = new TextDecoder();

function toBase64Utf8(str: string): string {
  const bytes = TEXT_ENCODER.encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function fromBase64Utf8(b64: string): string {
  const binary = atob(b64.replace(/\s+/g, ''));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return TEXT_DECODER.decode(bytes);
}

const ALLOWED_PREFIXES = ['设定/', '正文/'];
const VOLUME_PREFIX_PATTERN = /^第[一二三四五六七八九十\d]+卷\//;
const ALLOWED_ROOT_FILES = new Set(['初始大纲.md']);

function isTrackedNovelPath(filePath: string): boolean {
  if (!filePath.endsWith('.md')) return false;
  if (ALLOWED_ROOT_FILES.has(filePath)) return true;
  if (VOLUME_PREFIX_PATTERN.test(filePath)) return true;
  return ALLOWED_PREFIXES.some((prefix) => filePath.startsWith(prefix));
}

/**
 * GitHub 私有/公开仓库直连同步。
 */
export async function pullFromGithub(config: SyncConfig): Promise<{ updated: number; total: number }> {
  if (!config.githubOwner || !config.githubRepo || !config.githubToken) {
    throw new Error('请先填写完整的 GitHub 仓库与 Token');
  }
  const branch = config.githubBranch || 'main';
  const headers = {
    Authorization: `Bearer ${config.githubToken}`,
    Accept: 'application/vnd.github+json',
  };

  const treeRes = await fetch(
    `https://api.github.com/repos/${config.githubOwner}/${config.githubRepo}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
    { headers },
  );
  if (!treeRes.ok) {
    throw new Error(`GitHub 树读取失败 (${treeRes.status}): ${await treeRes.text()}`);
  }
  const treeData = (await treeRes.json()) as {
    tree: Array<{ path: string; type: string; sha: string }>;
  };

  const targetNodes = treeData.tree.filter((n) => n.type === 'blob' && isTrackedNovelPath(n.path));
  let updated = 0;

  for (const node of targetNodes) {
    const contentRes = await fetch(
      `https://api.github.com/repos/${config.githubOwner}/${config.githubRepo}/contents/${node.path
        .split('/')
        .map(encodeURIComponent)
        .join('/')}?ref=${encodeURIComponent(branch)}`,
      { headers },
    );
    if (!contentRes.ok) continue;
    const fileJson = (await contentRes.json()) as { content?: string };
    if (!fileJson.content) continue;
    const remoteText = fromBase64Utf8(fileJson.content);
    const localFile = await workspaceStorage.readFile(node.path);
    const remoteHash = await sha256Hex(remoteText);
    if (!localFile || localFile.sha256 !== remoteHash) {
      await workspaceStorage.writeFile(node.path, remoteText);
      updated += 1;
    }
  }

  return { updated, total: targetNodes.length };
}

export async function pushFileToGithub(config: SyncConfig, file: WorkspaceFile): Promise<void> {
  if (!config.githubOwner || !config.githubRepo || !config.githubToken) {
    throw new Error('请先填写完整的 GitHub 仓库与 Token');
  }
  const branch = config.githubBranch || 'main';
  const encodedPath = file.path.split('/').map(encodeURIComponent).join('/');
  const apiUrl = `https://api.github.com/repos/${config.githubOwner}/${config.githubRepo}/contents/${encodedPath}`;
  const headers = {
    Authorization: `Bearer ${config.githubToken}`,
    Accept: 'application/vnd.github+json',
    'Content-Type': 'application/json',
  };

  let existingSha: string | undefined;
  const checkRes = await fetch(`${apiUrl}?ref=${encodeURIComponent(branch)}`, { headers });
  if (checkRes.ok) {
    const existing = (await checkRes.json()) as { sha?: string };
    existingSha = existing.sha;
  }

  const putRes = await fetch(apiUrl, {
    method: 'PUT',
    headers,
    body: JSON.stringify({
      message: `sync(workbench): update ${file.path}`,
      content: toBase64Utf8(file.content),
      branch,
      ...(existingSha ? { sha: existingSha } : {}),
    }),
  });
  if (!putRes.ok) {
    throw new Error(`推送 ${file.path} 失败 (${putRes.status}): ${await putRes.text()}`);
  }
}

export async function pushAllToGithub(config: SyncConfig): Promise<number> {
  const { files } = await workspaceStorage.listFiles();
  const tracked = files.filter((f) => isTrackedNovelPath(f.path));
  let pushed = 0;
  for (const meta of tracked) {
    const full = await workspaceStorage.readFile(meta.path);
    if (!full) continue;
    await pushFileToGithub(config, full);
    pushed += 1;
  }
  return pushed;
}

/**
 * 同一 WiFi 下，手机端向 PC 局域网同步服务发起双向差异同步。
 */
export async function syncWithLanServer(
  lanServerUrl: string,
  pin: string,
): Promise<{
  pulled: number;
  pushed: number;
  unchanged: number;
  diffs: SyncDiffItem[];
  pcIp?: string;
  clientIp?: string;
}> {
  const baseUrl = lanServerUrl.trim().replace(/\/+$/, '');
  const { files: localFiles } = await workspaceStorage.listFiles();
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (pin.trim()) headers['x-workbench-pin'] = pin.trim();

  // 先核对 PC 端信息，拿到双端 IP 并确认连通性
  let pcIp: string | undefined;
  let clientIp: string | undefined;
  try {
    const infoRes = await fetch(`${baseUrl}/api/info`, { cache: 'no-store' });
    if (infoRes.ok) {
      const info = (await infoRes.json()) as { lanIp?: string; clientIp?: string; pin?: string };
      pcIp = info.lanIp;
      clientIp = info.clientIp;
      if (!headers['x-workbench-pin'] && info.pin) {
        headers['x-workbench-pin'] = info.pin;
      }
    }
  } catch {
    throw new Error(`无法连接到 PC 同步服务 (${baseUrl})，请确认双端在同一 WiFi 且 PC 已放行 4174 端口`);
  }

  const diffRes = await fetch(`${baseUrl}/api/sync/diff`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ files: localFiles }),
  });
  if (!diffRes.ok) {
    let reason = await diffRes.text();
    try {
      const parsed = JSON.parse(reason) as { error?: string };
      if (parsed.error) reason = parsed.error;
    } catch {
      // keep raw text
    }
    throw new Error(`局域网同步被拒绝 (${diffRes.status}): ${reason}`);
  }

  const { diffs } = (await diffRes.json()) as { diffs: SyncDiffItem[] };
  let pulled = 0;
  let pushed = 0;
  let unchanged = 0;

  for (const item of diffs) {
    if (item.status === 'same') {
      unchanged += 1;
    } else if (item.status === 'pc-only' || item.status === 'pc-newer') {
      const res = await fetch(`${baseUrl}/api/file?path=${encodeURIComponent(item.path)}`, {
        headers,
        cache: 'no-store',
      });
      if (res.ok) {
        const remote = (await res.json()) as WorkspaceFile;
        await workspaceStorage.writeFile(item.path, remote.content);
        pulled += 1;
      }
    } else if (item.status === 'ios-only' || item.status === 'ios-newer') {
      const local = await workspaceStorage.readFile(item.path);
      if (local) {
        const putRes = await fetch(`${baseUrl}/api/file`, {
          method: 'PUT',
          headers,
          body: JSON.stringify({ path: item.path, content: local.content }),
        });
        if (putRes.ok) pushed += 1;
      }
    }
  }

  return { pulled, pushed, unchanged, diffs, pcIp, clientIp };
}

export type { WorkspaceFileMeta };
