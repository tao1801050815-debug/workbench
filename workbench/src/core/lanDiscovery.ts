import type { LanInterfaceInfo, LanServerInfo } from './types';

export interface DiscoveredPcServer {
  url: string;
  lanIp: string;
  port: number;
  hostname?: string;
  pin: string;
  clientIp?: string;
  allLanUrls: LanInterfaceInfo[];
  latencyMs: number;
}

export interface DiscoveryProgress {
  phase: 'direct' | 'subnet';
  currentSubnet?: string;
  scanned: number;
  total: number;
  foundCount: number;
}

const DEFAULT_PORT = 4174;
const COMMON_SUBNETS = [
  '192.168.1',
  '192.168.0',
  '192.168.31',
  '192.168.10',
  '192.168.3',
  '192.168.50',
  '172.20.10', // iPhone 个人热点默认网段
  '192.168.2',
  '10.0.0',
];

const IPV4_REGEX = /\b((?:10|172\.(?:1[6-9]|2\d|3[01])|192\.168)\.\d{1,3}\.\d{1,3})\b/;

export function extractSubnetPrefix(input?: string | null): string | null {
  if (!input) return null;
  const match = input.match(IPV4_REGEX);
  if (!match) return null;
  const parts = match[1].split('.');
  if (parts.length !== 4) return null;
  return `${parts[0]}.${parts[1]}.${parts[2]}`;
}

export function normalizeBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `http://${trimmed}`;
}

/**
 * 尝试通过 WebRTC 本地 ICE candidate 检测当前设备的局域网 IPv4。
 * 注意：部分 iOS 版本会启用 mDNS 隐藏真实 IP，返回 null 时会由 PC 端 /api/info 的 clientIp 自动补全。
 */
export async function detectLocalDeviceIp(timeoutMs = 1200): Promise<string | null> {
  if (typeof window === 'undefined') return null;
  const RTCPeer =
    window.RTCPeerConnection ||
    (window as unknown as { webkitRTCPeerConnection?: typeof RTCPeerConnection }).webkitRTCPeerConnection;
  if (!RTCPeer) return null;

  return new Promise((resolve) => {
    let settled = false;
    let pc: RTCPeerConnection | null = null;

    const finish = (ip: string | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        pc?.close();
      } catch {
        // ignore
      }
      resolve(ip);
    };

    const timer = setTimeout(() => finish(null), timeoutMs);

    try {
      pc = new RTCPeer({ iceServers: [] });
      pc.createDataChannel('lan-ip-probe');
      pc.onicecandidate = (event) => {
        if (!event.candidate?.candidate) return;
        const match = event.candidate.candidate.match(IPV4_REGEX);
        if (match && match[1] && !match[1].startsWith('127.')) {
          finish(match[1]);
        }
      };
      pc.createOffer()
        .then((offer) => pc?.setLocalDescription(offer))
        .catch(() => finish(null));
    } catch {
      finish(null);
    }
  });
}

async function fetchWithTimeout(
  url: string,
  timeoutMs: number,
  externalSignal?: AbortSignal,
): Promise<Response> {
  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(url, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

/**
 * 探测指定地址是否为幸存者工作台 PC 同步服务。
 */
export async function probeLanServer(
  rawUrl: string,
  timeoutMs = 700,
  signal?: AbortSignal,
): Promise<DiscoveredPcServer | null> {
  const baseUrl = normalizeBaseUrl(rawUrl);
  if (!baseUrl) return null;
  const started = performance.now();

  try {
    const res = await fetchWithTimeout(`${baseUrl}/api/info`, timeoutMs, signal);
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<LanServerInfo>;
    if (data?.name !== 'survivor-workbench-sync') return null;

    const parsed = new URL(baseUrl);
    const lanIp = parsed.hostname || data.lanIp || '';
    const port = Number(parsed.port) || data.port || DEFAULT_PORT;

    return {
      url: baseUrl,
      lanIp,
      port,
      hostname: data.hostname,
      pin: data.pin || '',
      clientIp: data.clientIp,
      allLanUrls: Array.isArray(data.allLanUrls) ? data.allLanUrls : [],
      latencyMs: Math.max(1, Math.round(performance.now() - started)),
    };
  } catch {
    return null;
  }
}

export interface DiscoverLanOptions {
  savedUrl?: string;
  localIpHint?: string | null;
  customSubnet?: string;
  port?: number;
  stopOnFirst?: boolean;
  signal?: AbortSignal;
  onProgress?: (progress: DiscoveryProgress) => void;
}

/**
 * 自动在当前局域网内搜索正在运行的 PC 同步服务。
 * 1. 先极速验证已保存地址与常见候选；
 * 2. 再按本机网段 -> 上次网段 -> 常见家用/热点网段高并发扫描。
 */
export async function discoverLanPcServers(
  options: DiscoverLanOptions = {},
): Promise<DiscoveredPcServer[]> {
  const port = options.port ?? DEFAULT_PORT;
  const stopOnFirst = options.stopOnFirst ?? true;
  const foundMap = new Map<string, DiscoveredPcServer>();

  const addFound = (item: DiscoveredPcServer | null) => {
    if (!item) return;
    foundMap.set(item.url, item);
  };

  // 第一阶段：直连快测（已保存地址 / 当前局域网主机）
  const directCandidates: string[] = [];
  if (options.savedUrl) {
    directCandidates.push(normalizeBaseUrl(options.savedUrl));
  }
  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    if (host && host !== 'localhost' && host !== '127.0.0.1' && IPV4_REGEX.test(host)) {
      directCandidates.push(`http://${host}:${port}`);
    }
  }

  const uniqueDirect = [...new Set(directCandidates.filter(Boolean))];
  if (uniqueDirect.length > 0) {
    options.onProgress?.({
      phase: 'direct',
      scanned: 0,
      total: uniqueDirect.length,
      foundCount: 0,
    });
    const results = await Promise.all(
      uniqueDirect.map((u) => probeLanServer(u, 900, options.signal)),
    );
    results.forEach(addFound);
    options.onProgress?.({
      phase: 'direct',
      scanned: uniqueDirect.length,
      total: uniqueDirect.length,
      foundCount: foundMap.size,
    });
    if (stopOnFirst && foundMap.size > 0) {
      return [...foundMap.values()];
    }
  }

  if (options.signal?.aborted) return [...foundMap.values()];

  // 第二阶段：构建有序网段列表
  const subnetQueue: string[] = [];
  const pushSubnet = (subnet: string | null) => {
    if (!subnet) return;
    if (!subnetQueue.includes(subnet)) subnetQueue.push(subnet);
  };

  if (options.customSubnet) {
    const cleaned = options.customSubnet.trim().replace(/\.$/, '');
    if (/^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(cleaned)) {
      pushSubnet(cleaned);
    }
  }
  pushSubnet(extractSubnetPrefix(options.localIpHint));
  pushSubnet(extractSubnetPrefix(options.savedUrl));

  // 若已知本机明确网段，仅优先扫描该网段 + 1~2 个常见备选；否则按常见网段依次扫描
  for (const s of COMMON_SUBNETS) {
    pushSubnet(s);
  }

  // 限制最多扫描 4 个网段（有自定义网段或本机网段时已排在最前），防止耗时过长
  const targetSubnets = options.customSubnet ? subnetQueue.slice(0, 1) : subnetQueue.slice(0, 4);
  const hostsPerSubnet = 254;
  const totalHosts = targetSubnets.length * hostsPerSubnet;
  let scanned = 0;

  // 常见家用路由器 DHCP 分配从 2~120、100~200 较集中，按高概率顺序排布更快命中
  const hostOrder: number[] = [];
  for (let i = 2; i <= 254; i += 1) hostOrder.push(i);
  hostOrder.push(1);

  const BATCH_SIZE = 28;

  for (const subnet of targetSubnets) {
    if (options.signal?.aborted) break;

    for (let offset = 0; offset < hostOrder.length; offset += BATCH_SIZE) {
      if (options.signal?.aborted) break;
      const batch = hostOrder.slice(offset, offset + BATCH_SIZE);
      const batchResults = await Promise.all(
        batch.map((lastOctet) => {
          const url = `http://${subnet}.${lastOctet}:${port}`;
          if (foundMap.has(url)) return Promise.resolve(null);
          return probeLanServer(url, 480, options.signal);
        }),
      );

      for (const hit of batchResults) {
        addFound(hit);
      }

      scanned += batch.length;
      options.onProgress?.({
        phase: 'subnet',
        currentSubnet: `${subnet}.*`,
        scanned,
        total: totalHosts,
        foundCount: foundMap.size,
      });

      if (stopOnFirst && foundMap.size > 0) {
        return [...foundMap.values()];
      }
    }
  }

  return [...foundMap.values()].sort((a, b) => a.latencyMs - b.latencyMs);
}
