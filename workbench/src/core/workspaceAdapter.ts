import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Preferences } from '@capacitor/preferences';
import type { FileCategory, SyncConfig, WorkspaceFile, WorkspaceFileMeta } from './types';

const DB_NAME = 'survivor-workbench-db';
const STORE_NAME = 'files';
const SYNC_CONFIG_KEY = 'survivor_sync_config_v1';

export const DEFAULT_SYNC_CONFIG: SyncConfig = {
  githubOwner: '',
  githubRepo: '',
  githubBranch: 'main',
  githubToken: '',
  lanServerUrl: '',
  lanPin: '',
};

const VOLUME_DIR_PATTERN = /^第[一二三四五六七八九十\d]+卷$/;
const VOLUME_CHAPTER_PATTERN = /^第[一二三四五六七八九十\d]+卷\/正文\//;

export function inferCategory(filePath: string): FileCategory {
  if (filePath.startsWith('设定/')) return 'setting';
  if (VOLUME_CHAPTER_PATTERN.test(filePath) || filePath.startsWith('正文/')) {
    return 'chapter';
  }
  const firstSegment = filePath.split('/')[0];
  if (VOLUME_DIR_PATTERN.test(firstSegment)) {
    return 'volume';
  }
  return 'other';
}

export async function sha256Hex(content: string): Promise<string> {
  const bytes = new TextEncoder().encode(content);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function loadSyncConfig(): Promise<SyncConfig> {
  try {
    const { value } = await Preferences.get({ key: SYNC_CONFIG_KEY });
    if (value) {
      return { ...DEFAULT_SYNC_CONFIG, ...JSON.parse(value) };
    }
  } catch {
    // 浏览器降级到 localStorage
    const raw = localStorage.getItem(SYNC_CONFIG_KEY);
    if (raw) return { ...DEFAULT_SYNC_CONFIG, ...JSON.parse(raw) };
  }
  return { ...DEFAULT_SYNC_CONFIG };
}

export async function saveSyncConfig(config: SyncConfig): Promise<void> {
  const payload = JSON.stringify(config);
  try {
    await Preferences.set({ key: SYNC_CONFIG_KEY, value: payload });
  } catch {
    localStorage.setItem(SYNC_CONFIG_KEY, payload);
  }
}

let cachedDbPromise: Promise<IDBDatabase> | null = null;

function openIDB(): Promise<IDBDatabase> {
  if (cachedDbPromise) return cachedDbPromise;
  cachedDbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'path' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      cachedDbPromise = null;
      reject(req.error);
    };
  });
  return cachedDbPromise;
}

async function idbGetAll(): Promise<WorkspaceFile[]> {
  const db = await openIDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result as WorkspaceFile[]) ?? []);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet(filePath: string): Promise<WorkspaceFile | undefined> {
  const db = await openIDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(filePath);
    req.onsuccess = () => resolve(req.result as WorkspaceFile | undefined);
    req.onerror = () => reject(req.error);
  });
}

async function idbPut(file: WorkspaceFile): Promise<void> {
  const db = await openIDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(file);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function idbDelete(filePath: string): Promise<void> {
  const db = await openIDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(filePath);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

let pcServerCache: { available: boolean; checkedAt: number } | null = null;
const PC_SERVER_CACHE_TTL_MS = 3000;

async function isPcLocalServerAvailable(forceRefresh = false): Promise<boolean> {
  if (Capacitor.isNativePlatform()) return false;
  if (!forceRefresh && pcServerCache && Date.now() - pcServerCache.checkedAt < PC_SERVER_CACHE_TTL_MS) {
    return pcServerCache.available;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1200);
  try {
    const res = await fetch('/api/info', {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });
    const ok = res.ok;
    pcServerCache = { available: ok, checkedAt: Date.now() };
    return ok;
  } catch {
    pcServerCache = { available: false, checkedAt: Date.now() };
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 双端统一文件存取层：
 * - PC 本地服务存在时直接读写工作区磁盘文件；
 * - iOS 原生或离线浏览器环境自动读写 IndexedDB + Capacitor Filesystem 持久化备份。
 */
export const workspaceStorage = {
  async listFiles(): Promise<{ mode: 'pc-disk' | 'mobile-offline'; files: WorkspaceFileMeta[] }> {
    if (await isPcLocalServerAvailable()) {
      const res = await fetch('/api/files');
      if (res.ok) {
        const data = (await res.json()) as { files: WorkspaceFileMeta[] };
        return { mode: 'pc-disk', files: data.files };
      }
    }

    const all = await idbGetAll();
    return {
      mode: 'mobile-offline',
      files: all.map(({ content: _content, ...meta }) => meta).sort((a, b) => a.path.localeCompare(b.path)),
    };
  },

  async readFile(filePath: string): Promise<WorkspaceFile | null> {
    if (await isPcLocalServerAvailable()) {
      const res = await fetch(`/api/file?path=${encodeURIComponent(filePath)}`);
      if (res.ok) {
        return (await res.json()) as WorkspaceFile;
      }
    }
    return (await idbGet(filePath)) ?? null;
  },

  async writeFile(filePath: string, content: string): Promise<WorkspaceFile> {
    const normalizedPath = filePath.replace(/\\/g, '/').replace(/^\/+/, '');
    const name = normalizedPath.split('/').pop() ?? normalizedPath;
    const sha256 = await sha256Hex(content);
    const updatedAt = Date.now();
    const record: WorkspaceFile = {
      path: normalizedPath,
      name,
      category: inferCategory(normalizedPath),
      sha256,
      updatedAt,
      size: new TextEncoder().encode(content).length,
      content,
    };

    if (await isPcLocalServerAvailable()) {
      const res = await fetch('/api/file', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: normalizedPath, content }),
      });
      if (!res.ok) {
        throw new Error(`PC 写入失败: ${await res.text()}`);
      }
      return (await res.json()) as WorkspaceFile;
    }

    await idbPut(record);
    if (Capacitor.isNativePlatform()) {
      try {
        await Filesystem.writeFile({
          path: `novel2/${normalizedPath}`,
          data: content,
          directory: Directory.Documents,
          encoding: Encoding.UTF8,
          recursive: true,
        });
      } catch {
        // IndexedDB 已完成保存，原生目录写入失败不阻断写作
      }
    }
    return record;
  },

  async renameFile(fromPath: string, toPath: string, nextContent?: string): Promise<WorkspaceFile> {
    const normalizedFrom = fromPath.replace(/\\/g, '/').replace(/^\/+/, '');
    const normalizedTo = toPath.replace(/\\/g, '/').replace(/^\/+/, '');

    if (await isPcLocalServerAvailable()) {
      const res = await fetch('/api/file/rename', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fromPath: normalizedFrom,
          toPath: normalizedTo,
          ...(typeof nextContent === 'string' ? { content: nextContent } : {}),
        }),
      });
      if (!res.ok) {
        let msg = await res.text();
        try {
          const parsed = JSON.parse(msg) as { error?: string };
          if (parsed.error) msg = parsed.error;
        } catch {
          // keep raw
        }
        throw new Error(msg || '重命名失败');
      }
      return (await res.json()) as WorkspaceFile;
    }

    const existing = await idbGet(normalizedFrom);
    if (!existing) {
      throw new Error('原文件不存在');
    }
    if (normalizedFrom !== normalizedTo) {
      const targetExists = await idbGet(normalizedTo);
      if (targetExists) {
        throw new Error('目标文件名已存在，请换一个名称');
      }
    }

    const content = typeof nextContent === 'string' ? nextContent : existing.content;
    const saved = await this.writeFile(normalizedTo, content);
    if (normalizedFrom !== normalizedTo) {
      await idbDelete(normalizedFrom);
      if (Capacitor.isNativePlatform()) {
        try {
          await Filesystem.deleteFile({
            path: `novel2/${normalizedFrom}`,
            directory: Directory.Documents,
          });
        } catch {
          // 忽略原生旧文件删除失败
        }
      }
    }
    return saved;
  },
};
