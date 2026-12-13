import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import QRCode from 'qrcode';
import {
  Check,
  CloudDownload,
  CloudUpload,
  Copy,
  KeyRound,
  Laptop,
  Radar,
  RefreshCw,
  ShieldAlert,
  Smartphone,
  Wifi,
  Zap,
} from 'lucide-react';
import type { LanServerInfo, SyncConfig } from '../core/types';
import { pullFromGithub, pushAllToGithub, syncWithLanServer } from '../core/githubSync';
import {
  detectLocalDeviceIp,
  discoverLanPcServers,
  type DiscoveredPcServer,
  type DiscoveryProgress,
} from '../core/lanDiscovery';
import { saveSyncConfig } from '../core/workspaceAdapter';

interface SyncPanelProps {
  config: SyncConfig;
  storageMode: 'pc-disk' | 'mobile-offline';
  onConfigChange: (next: SyncConfig) => void;
  onSyncFinished: () => Promise<void>;
}

const FIREWALL_CMD =
  'New-NetFirewallRule -DisplayName "Survivor Workbench Sync 4174" -Direction Inbound -Protocol TCP -LocalPort 4174 -Action Allow';

export const SyncPanel: React.FC<SyncPanelProps> = React.memo(({
  config,
  storageMode,
  onConfigChange,
  onSyncFinished,
}) => {
  const [statusMsg, setStatusMsg] = useState('');
  const [busy, setBusy] = useState(false);

  // PC 端状态
  const [lanInfo, setLanInfo] = useState<LanServerInfo | null>(null);
  const [lanInfoLoading, setLanInfoLoading] = useState(false);
  const [lanInfoError, setLanInfoError] = useState('');
  const [selectedUrl, setSelectedUrl] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copiedKey, setCopiedKey] = useState<string>('');

  // 移动端自动检测双端 IP 状态
  const [localDeviceIp, setLocalDeviceIp] = useState<string | null>(null);
  const [customSubnet, setCustomSubnet] = useState('');
  const [scanning, setScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState<DiscoveryProgress | null>(null);
  const [discoveredPcs, setDiscoveredPcs] = useState<DiscoveredPcServer[]>([]);
  const scanAbortRef = useRef<AbortController | null>(null);

  const isPcHost =
    storageMode === 'pc-disk' ||
    (!Capacitor.isNativePlatform() &&
      typeof window !== 'undefined' &&
      (window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost'));

  const refreshPcLanInfo = useCallback(async () => {
    setLanInfoLoading(true);
    setLanInfoError('');
    try {
      const res = await fetch('/api/info', { cache: 'no-store' });
      if (!res.ok) {
        throw new Error(`本地同步服务返回 ${res.status}`);
      }
      const info = (await res.json()) as LanServerInfo;
      setLanInfo(info);
      setSelectedUrl((prev) => {
        if (prev && info.allLanUrls?.some((item) => item.url === prev)) return prev;
        return info.lanUrl;
      });
    } catch (err) {
      setLanInfoError(
        err instanceof Error
          ? `无法获取 PC 本机 IP：${err.message}（请确认 localSyncServer 端口 4174 正在运行）`
          : '无法获取 PC 本机 IP，请确认本地同步服务正在运行',
      );
    } finally {
      setLanInfoLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isPcHost) {
      refreshPcLanInfo();
    } else {
      detectLocalDeviceIp().then((ip) => {
        if (ip) setLocalDeviceIp(ip);
      });
    }
  }, [isPcHost, refreshPcLanInfo]);

  useEffect(() => {
    if (!lanInfo || !selectedUrl) return;
    const payload = JSON.stringify({ url: selectedUrl, pin: lanInfo.pin });
    QRCode.toDataURL(payload, { width: 176, margin: 1 })
      .then(setQrDataUrl)
      .catch(() => {});
  }, [lanInfo, selectedUrl]);

  useEffect(() => {
    return () => {
      scanAbortRef.current?.abort();
    };
  }, []);

  const handleSaveConfig = useCallback(
    async (next: SyncConfig) => {
      onConfigChange(next);
      await saveSyncConfig(next);
    },
    [onConfigChange],
  );

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(''), 1800);
    } catch {
      // ignore
    }
  };

  const handleResetPin = async () => {
    try {
      const res = await fetch('/api/pin/reset', { method: 'POST' });
      if (!res.ok) throw new Error('重置失败');
      await refreshPcLanInfo();
      setStatusMsg('已生成新的配对 PIN 码并持久化保存。');
    } catch (err) {
      setStatusMsg(`重置 PIN 失败：${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const runTask = async (label: string, fn: () => Promise<string>) => {
    setBusy(true);
    setStatusMsg(`${label}中...`);
    try {
      const msg = await fn();
      setStatusMsg(msg);
      await onSyncFinished();
    } catch (err) {
      setStatusMsg(`失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const runLanScan = async (autoSyncAfterFound: boolean) => {
    scanAbortRef.current?.abort();
    const controller = new AbortController();
    scanAbortRef.current = controller;

    setScanning(true);
    setScanProgress(null);
    setStatusMsg(autoSyncAfterFound ? '正在自动检测双端 IP 并寻找 PC 工作台...' : '正在扫描局域网 PC 工作台...');

    try {
      const detectedIp = localDeviceIp || (await detectLocalDeviceIp(1000));
      if (detectedIp) setLocalDeviceIp(detectedIp);

      const hits = await discoverLanPcServers({
        savedUrl: config.lanServerUrl,
        localIpHint: detectedIp,
        customSubnet: customSubnet.trim() || undefined,
        stopOnFirst: autoSyncAfterFound,
        signal: controller.signal,
        onProgress: setScanProgress,
      });

      setDiscoveredPcs(hits);

      if (hits.length === 0) {
        setStatusMsg(
          '未自动发现 PC 工作台。请确认：① 手机与电脑连在同一 WiFi；② 电脑已运行工作台服务；③ Windows 防火墙已放行 4174 端口（或在下方手动填写网段/IP）。',
        );
        return;
      }

      const best = hits[0];
      if (best.clientIp) {
        setLocalDeviceIp(best.clientIp);
      }

      const nextConfig: SyncConfig = {
        ...config,
        lanServerUrl: best.url,
        lanPin: best.pin || config.lanPin,
      };
      await handleSaveConfig(nextConfig);

      if (autoSyncAfterFound) {
        setBusy(true);
        setStatusMsg(`已锁定 PC (${best.lanIp})，本机 IP (${best.clientIp || detectedIp || '已连通'})，正在双向同步...`);
        const res = await syncWithLanServer(nextConfig.lanServerUrl, nextConfig.lanPin);
        if (res.clientIp) setLocalDeviceIp(res.clientIp);
        await onSyncFinished();
        setStatusMsg(
          `自动同步完成！PC(${best.lanIp}) ⇄ 本机(${res.clientIp || best.clientIp || '已连接'})：拉取 ${res.pulled} 个，推送 ${res.pushed} 个，一致 ${res.unchanged} 个。`,
        );
      } else {
        setStatusMsg(
          `扫描完成：发现 ${hits.length} 台 PC 工作台，已自动填入 ${best.url}${best.clientIp ? `（本机 IP：${best.clientIp}）` : ''}。`,
        );
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        setStatusMsg('已取消局域网扫描。');
      } else {
        setStatusMsg(`自动同步失败：${err instanceof Error ? err.message : String(err)}`);
      }
    } finally {
      setScanning(false);
      setBusy(false);
    }
  };

  const activePcIp =
    lanInfo?.allLanUrls?.find((item) => item.url === selectedUrl)?.ip || lanInfo?.lanIp || '';
  const latestPeer = lanInfo?.recentPeers?.[0];

  return (
    <div className="space-y-5 max-w-3xl mx-auto pb-8">
      <div>
        <h2 className="text-xl font-bold text-ink">双端同步中心</h2>
        <p className="text-sm text-ink/60 mt-1">
          当前运行模式：
          <span className="font-medium text-sea ml-1">
            {isPcHost ? 'PC 本地硬盘直连' : '移动端 / 离线沙盒缓存'}
          </span>
        </p>
      </div>

      {statusMsg && (
        <div className="rounded-lg border border-sea/30 bg-sea/5 px-4 py-3 text-sm text-ink leading-relaxed">
          {statusMsg}
        </div>
      )}

      {/* 局域网 WiFi 同步 */}
      <section className="rounded-xl border border-ink/10 bg-surface p-4 sm:p-5 space-y-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-base font-semibold text-ink">
            <Wifi className="w-5 h-5 text-sea" />
            <span>同一 WiFi 局域网双端快传</span>
          </div>
          {isPcHost && (
            <button
              type="button"
              disabled={lanInfoLoading}
              onClick={refreshPcLanInfo}
              className="inline-flex items-center gap-1.5 rounded-lg border border-ink/15 bg-paper px-3 py-1.5 text-xs font-medium text-ink hover:border-sea disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${lanInfoLoading ? 'animate-spin' : ''}`} />
              <span>刷新本机 IP</span>
            </button>
          )}
        </div>

        {isPcHost ? (
          <div className="space-y-4">
            {/* 双端 IP 状态概览 */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-lg border border-sea/20 bg-sea/5 p-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-sea">
                  <Laptop className="w-3.5 h-3.5" />
                  <span>PC 本机局域网 IP</span>
                </div>
                <div className="mt-1.5 font-mono text-sm font-bold text-ink select-all">
                  {activePcIp ? `${activePcIp}:${lanInfo?.port ?? 4174}` : lanInfoLoading ? '检测中...' : '未检测到'}
                </div>
                {lanInfo?.hostname && (
                  <p className="text-[11px] text-ink/55 mt-0.5">主机名：{lanInfo.hostname}</p>
                )}
              </div>

              <div className="rounded-lg border border-ink/10 bg-paper p-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-ink/75">
                  <Smartphone className="w-3.5 h-3.5 text-accent" />
                  <span>最近检测到的移动端 IP</span>
                </div>
                <div className="mt-1.5 font-mono text-sm font-bold text-ink">
                  {latestPeer ? latestPeer.ip : '等待手机端探测或同步...'}
                </div>
                <p className="text-[11px] text-ink/55 mt-0.5">
                  {latestPeer
                    ? `最近活跃：${new Date(latestPeer.lastSeenAt).toLocaleTimeString()}`
                    : '手机点击「一键自动检测并同步」后会自动显示'}
                </p>
              </div>
            </div>

            {lanInfoError && (
              <div className="rounded-lg border border-accent/30 bg-accent/5 p-3 text-xs text-accent flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="space-y-1.5">
                  <p>{lanInfoError}</p>
                  <button
                    type="button"
                    onClick={refreshPcLanInfo}
                    className="rounded bg-accent px-2.5 py-1 text-white font-medium"
                  >
                    重试连接本地服务
                  </button>
                </div>
              </div>
            )}

            {lanInfo && (
              <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center bg-paper rounded-lg p-4 border border-ink/5">
                {qrDataUrl && (
                  <img
                    src={qrDataUrl}
                    alt="局域网配对二维码"
                    className="w-36 h-36 rounded-lg border border-ink/10 bg-white p-1 shrink-0"
                  />
                )}
                <div className="space-y-2.5 text-sm flex-1 min-w-0">
                  <p className="text-xs text-ink/70 leading-relaxed">
                    手机端直接点「一键自动检测双端 IP 并同步」即可自动发现本机；如有多张网卡，可在下方切换正确 Wi-Fi 地址：
                  </p>

                  <div className="flex items-center gap-2">
                    <div className="font-mono text-xs sm:text-sm bg-surface px-3 py-1.5 rounded border border-ink/10 select-all truncate flex-1">
                      {selectedUrl || lanInfo.lanUrl}
                    </div>
                    <button
                      type="button"
                      onClick={() => copyText('lanUrl', selectedUrl || lanInfo.lanUrl)}
                      className="inline-flex items-center gap-1 rounded-lg border border-ink/15 bg-surface px-2.5 py-1.5 text-xs font-medium text-ink hover:border-sea shrink-0"
                    >
                      {copiedKey === 'lanUrl' ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedKey === 'lanUrl' ? '已复制' : '复制'}</span>
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-xs text-ink/75">
                    <span>
                      配对 PIN 码（已持久化）：
                      <span className="font-mono font-bold text-accent text-sm ml-1 select-all">
                        {lanInfo.pin}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={handleResetPin}
                      className="inline-flex items-center gap-1 rounded border border-ink/15 bg-surface px-2 py-1 text-[11px] text-ink/75 hover:border-accent hover:text-accent"
                    >
                      <KeyRound className="w-3 h-3" />
                      <span>换新 PIN</span>
                    </button>
                  </div>

                  {lanInfo.allLanUrls && lanInfo.allLanUrls.length > 0 && (
                    <div className="pt-1 space-y-1.5">
                      <div className="text-[11px] font-medium text-ink/55">
                        本机所有局域网网卡（{lanInfo.allLanUrls.length} 个）：
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {lanInfo.allLanUrls.map((iface) => {
                          const active = selectedUrl === iface.url;
                          return (
                            <button
                              key={iface.url}
                              type="button"
                              onClick={() => setSelectedUrl(iface.url)}
                              className={`rounded-md px-2.5 py-1 text-[11px] border transition ${
                                active
                                  ? 'bg-sea text-white border-sea font-medium'
                                  : 'bg-surface text-ink/75 border-ink/15 hover:border-sea/50'
                              }`}
                            >
                              {iface.name}: {iface.ip}
                              {iface.recommended ? ' · 推荐' : iface.isVirtual ? ' · 虚拟' : ''}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* 防火墙排障提示 */}
            <details className="rounded-lg border border-ink/10 bg-paper/70 px-3.5 py-2.5 text-xs text-ink/70">
              <summary className="cursor-pointer font-medium text-ink/80 select-none">
                手机扫不到 PC？检查 Windows 防火墙 4174 端口
              </summary>
              <div className="mt-2 space-y-2">
                <p>以管理员身份打开 PowerShell 运行以下命令放行端口 4174：</p>
                <div className="flex items-center gap-2">
                  <code className="block flex-1 overflow-x-auto rounded bg-surface border border-ink/10 p-2 font-mono text-[11px] text-ink">
                    {FIREWALL_CMD}
                  </code>
                  <button
                    type="button"
                    onClick={() => copyText('fw', FIREWALL_CMD)}
                    className="shrink-0 rounded-lg border border-ink/15 bg-surface px-2.5 py-1.5 text-[11px] font-medium text-ink"
                  >
                    {copiedKey === 'fw' ? '已复制' : '复制命令'}
                  </button>
                </div>
              </div>
            </details>
          </div>
        ) : (
          /* 移动端 / iOS 端自动检测与同步界面 */
          <div className="space-y-4">
            {/* 双端 IP 实时状态卡片 */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-lg border border-ink/10 bg-paper p-3">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-ink/65">
                  <Smartphone className="w-3.5 h-3.5 text-accent" />
                  <span>本机 (iOS) IP</span>
                </div>
                <div className="mt-1 font-mono text-xs sm:text-sm font-bold text-ink truncate">
                  {localDeviceIp || '同步时自动识别'}
                </div>
              </div>
              <div className="rounded-lg border border-sea/20 bg-sea/5 p-3">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-sea">
                  <Laptop className="w-3.5 h-3.5" />
                  <span>目标 PC 地址</span>
                </div>
                <div className="mt-1 font-mono text-xs sm:text-sm font-bold text-ink truncate">
                  {config.lanServerUrl ? config.lanServerUrl.replace(/^https?:\/\//, '') : '待自动检测'}
                </div>
              </div>
            </div>

            {/* 核心一键自动检测并同步按钮 */}
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                disabled={busy || scanning}
                onClick={() => runLanScan(true)}
                className="flex-1 min-w-[200px] inline-flex items-center justify-center gap-2 rounded-xl bg-sea px-4 py-2.5 text-sm font-semibold text-white active:scale-[0.99] disabled:opacity-50"
              >
                <Zap className="w-4 h-4" />
                <span>{scanning ? '正在自动检测并同步...' : '一键自动检测双端 IP 并同步'}</span>
              </button>

              {scanning ? (
                <button
                  type="button"
                  onClick={() => scanAbortRef.current?.abort()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-accent text-accent px-4 py-2.5 text-sm font-medium"
                >
                  <span>停止扫描</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => runLanScan(false)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-sea/40 bg-sea/5 px-4 py-2.5 text-sm font-medium text-sea disabled:opacity-50"
                >
                  <Radar className="w-4 h-4" />
                  <span>仅扫描 PC</span>
                </button>
              )}
            </div>

            {/* 扫描进度条 */}
            {scanning && scanProgress && (
              <div className="space-y-1.5 rounded-lg bg-paper p-3 border border-ink/10">
                <div className="flex justify-between text-xs text-ink/70">
                  <span>
                    {scanProgress.phase === 'direct'
                      ? '正在验证已记录地址...'
                      : `正在扫描网段 ${scanProgress.currentSubnet || ''}`}
                  </span>
                  <span className="font-mono">
                    {scanProgress.scanned}/{scanProgress.total}
                  </span>
                </div>
                <div className="w-full h-1.5 bg-surface rounded-full overflow-hidden">
                  <div
                    className="h-full bg-sea transition-all duration-150"
                    style={{
                      width: `${Math.min(100, Math.round((scanProgress.scanned / Math.max(1, scanProgress.total)) * 100))}%`,
                    }}
                  />
                </div>
              </div>
            )}

            {/* 扫描发现的 PC 列表 */}
            {discoveredPcs.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-semibold text-ink/70">
                  发现的局域网 PC（点击切换）：
                </div>
                <div className="space-y-1.5">
                  {discoveredPcs.map((pc) => (
                    <button
                      key={pc.url}
                      type="button"
                      onClick={() =>
                        handleSaveConfig({
                          ...config,
                          lanServerUrl: pc.url,
                          lanPin: pc.pin || config.lanPin,
                        })
                      }
                      className={`w-full text-left rounded-lg border px-3 py-2 flex items-center justify-between gap-2 text-xs ${
                        config.lanServerUrl === pc.url
                          ? 'border-sea bg-sea/5 text-ink'
                          : 'border-ink/10 bg-paper text-ink/80'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-mono font-semibold truncate">{pc.url}</div>
                        <div className="text-[11px] text-ink/55">
                          {pc.hostname ? `${pc.hostname} · ` : ''}延迟 {pc.latencyMs}ms
                          {pc.clientIp ? ` · 本机 IP ${pc.clientIp}` : ''}
                        </div>
                      </div>
                      <span className="shrink-0 rounded-full bg-sea/10 text-sea px-2 py-0.5 text-[11px] font-medium">
                        {config.lanServerUrl === pc.url ? '已选中' : '选用'}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* 手动微调与指定网段 */}
            <div className="pt-2 border-t border-ink/10 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="sm:col-span-2 block">
                  <span className="text-xs font-medium text-ink/70">PC 局域网地址（自动填入或手输）</span>
                  <input
                    type="url"
                    placeholder="http://192.168.1.10:4174"
                    value={config.lanServerUrl}
                    onChange={(e) => handleSaveConfig({ ...config, lanServerUrl: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-ink/15 bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink/40 focus:border-sea focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-ink/70">配对 PIN 码</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="自动获取"
                    value={config.lanPin}
                    onChange={(e) => handleSaveConfig({ ...config, lanPin: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-ink/15 bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink/40 focus:border-sea focus:outline-none"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-end gap-2.5">
                <label className="flex-1 min-w-[160px] block">
                  <span className="text-[11px] text-ink/60">特殊网段指定扫描（可选，如 192.168.88）</span>
                  <input
                    type="text"
                    placeholder="留空则自动探测常见网段"
                    value={customSubnet}
                    onChange={(e) => setCustomSubnet(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-ink/15 bg-surface px-3 py-1.5 text-xs text-ink placeholder:text-ink/40 focus:border-sea focus:outline-none"
                  />
                </label>
                <button
                  type="button"
                  disabled={busy || scanning || !config.lanServerUrl}
                  onClick={() =>
                    runTask('局域网双向同步', async () => {
                      const res = await syncWithLanServer(config.lanServerUrl, config.lanPin);
                      if (res.clientIp) setLocalDeviceIp(res.clientIp);
                      return `局域网同步完成：拉取 ${res.pulled} 个文件，推送 ${res.pushed} 个文件，一致 ${res.unchanged} 个。`;
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-sea px-3.5 py-2 text-xs font-medium text-sea disabled:opacity-50"
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>直接用此地址同步</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* GitHub 私有仓库直连同步 */}
      <section className="rounded-xl border border-ink/10 bg-surface p-4 sm:p-5 space-y-4 shadow-sm">
        <div className="flex items-center gap-2 text-base font-semibold text-ink">
          <RefreshCw className="w-5 h-5 text-accent" />
          <span>GitHub 私有仓库云端同步</span>
        </div>
        <p className="text-xs text-ink/60">
          Token 仅保存在当前设备本地，不会写入任何 Markdown 文件。建议在仓库权限中仅勾选 Contents 读写权限。
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block">
            <span className="text-xs font-medium text-ink/70">GitHub 用户名 (Owner)</span>
            <input
              type="text"
              placeholder="例如 yourname"
              value={config.githubOwner}
              onChange={(e) => handleSaveConfig({ ...config, githubOwner: e.target.value.trim() })}
              className="mt-1 w-full rounded-lg border border-ink/15 bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink/40 focus:border-sea focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-ink/70">仓库名 (Repo)</span>
            <input
              type="text"
              placeholder="例如 survivor-novel"
              value={config.githubRepo}
              onChange={(e) => handleSaveConfig({ ...config, githubRepo: e.target.value.trim() })}
              className="mt-1 w-full rounded-lg border border-ink/15 bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink/40 focus:border-sea focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-ink/70">分支 (Branch)</span>
            <input
              type="text"
              value={config.githubBranch}
              onChange={(e) => handleSaveConfig({ ...config, githubBranch: e.target.value.trim() })}
              className="mt-1 w-full rounded-lg border border-ink/15 bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink/40 focus:border-sea focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-ink/70">Personal Access Token</span>
            <input
              type="password"
              placeholder="github_pat_..."
              value={config.githubToken}
              onChange={(e) => handleSaveConfig({ ...config, githubToken: e.target.value.trim() })}
              className="mt-1 w-full rounded-lg border border-ink/15 bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink/40 focus:border-sea focus:outline-none"
            />
          </label>
        </div>

        <div className="flex flex-wrap gap-3 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              runTask('从 GitHub 拉取', async () => {
                const res = await pullFromGithub(config);
                return `拉取成功：共检查 ${res.total} 个文件，更新了 ${res.updated} 个文件。`;
              })
            }
            className="inline-flex items-center gap-2 rounded-lg border border-sea px-4 py-2 text-sm font-medium text-sea hover:bg-sea/5 disabled:opacity-50"
          >
            <CloudDownload className="w-4 h-4" />
            <span>从云端拉取 (Pull)</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              runTask('推送到 GitHub', async () => {
                const count = await pushAllToGithub(config);
                return `推送完成：已同步 ${count} 个文件到 GitHub。`;
              })
            }
            className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent/90 disabled:opacity-50"
          >
            <CloudUpload className="w-4 h-4" />
            <span>推送全部更改 (Push)</span>
          </button>
        </div>
      </section>
    </div>
  );
});
