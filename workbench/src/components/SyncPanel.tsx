import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { CloudDownload, CloudUpload, RefreshCw, Smartphone, Wifi } from 'lucide-react';
import type { SyncConfig } from '../core/types';
import { pullFromGithub, pushAllToGithub, syncWithLanServer } from '../core/githubSync';
import { saveSyncConfig } from '../core/workspaceAdapter';

interface SyncPanelProps {
  config: SyncConfig;
  storageMode: 'pc-disk' | 'mobile-offline';
  onConfigChange: (next: SyncConfig) => void;
  onSyncFinished: () => Promise<void>;
}

export const SyncPanel: React.FC<SyncPanelProps> = ({
  config,
  storageMode,
  onConfigChange,
  onSyncFinished,
}) => {
  const [statusMsg, setStatusMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [lanInfo, setLanInfo] = useState<{ lanUrl: string; pin: string } | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState('');

  useEffect(() => {
    if (storageMode !== 'pc-disk') return;
    fetch('/api/info')
      .then((r) => (r.ok ? r.json() : null))
      .then(async (info) => {
        if (!info?.lanUrl) return;
        setLanInfo({ lanUrl: info.lanUrl, pin: info.pin });
        const payload = JSON.stringify({ url: info.lanUrl, pin: info.pin });
        const dataUrl = await QRCode.toDataURL(payload, { width: 180, margin: 1 });
        setQrDataUrl(dataUrl);
      })
      .catch(() => {});
  }, [storageMode]);

  const handleSaveConfig = async (next: SyncConfig) => {
    onConfigChange(next);
    await saveSyncConfig(next);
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

  return (
    <div className="space-y-6 max-w-3xl mx-auto pb-12">
      <div>
        <h2 className="text-xl font-bold text-ink">双端同步中心</h2>
        <p className="text-sm text-ink/60 mt-1">
          当前运行模式：
          <span className="font-medium text-sea ml-1">
            {storageMode === 'pc-disk' ? 'PC 本地硬盘直连（e:\\antigravity\\work\\novel2）' : '移动端 / 离线沙盒缓存'}
          </span>
        </p>
      </div>

      {statusMsg && (
        <div className="rounded-lg border border-sea/30 bg-sea/5 px-4 py-3 text-sm text-ink">
          {statusMsg}
        </div>
      )}

      {/* 局域网 WiFi 同步 */}
      <section className="rounded-xl border border-ink/10 bg-white p-5 space-y-4 shadow-sm">
        <div className="flex items-center gap-2 text-base font-semibold text-ink">
          <Wifi className="w-5 h-5 text-sea" />
          <span>同一 WiFi 局域网快传</span>
        </div>

        {storageMode === 'pc-disk' && lanInfo ? (
          <div className="flex flex-col sm:flex-row gap-5 items-start sm:items-center bg-paper rounded-lg p-4 border border-ink/5">
            {qrDataUrl && (
              <img
                src={qrDataUrl}
                alt="局域网配对二维码"
                className="w-36 h-36 rounded-lg border border-ink/10 bg-white p-1"
              />
            )}
            <div className="space-y-2 text-sm">
              <p className="text-ink/70">手机与电脑连在同一个 WiFi 下时，在 iOS 端填写以下地址即可秒级双向同步：</p>
              <div className="font-mono text-sm bg-white px-3 py-1.5 rounded border border-ink/10 select-all">
                {lanInfo.lanUrl}
              </div>
              <p className="text-ink/70">
                配对 PIN 码：<span className="font-mono font-bold text-accent select-all">{lanInfo.pin}</span>
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="sm:col-span-2 block">
                <span className="text-xs font-medium text-ink/70">PC 局域网地址</span>
                <input
                  type="url"
                  placeholder="http://192.168.1.10:4174"
                  value={config.lanServerUrl}
                  onChange={(e) => handleSaveConfig({ ...config, lanServerUrl: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-ink/15 px-3 py-2 text-sm focus:border-sea focus:outline-none"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-ink/70">配对 PIN 码</span>
                <input
                  type="text"
                  placeholder="4位数字"
                  value={config.lanPin}
                  onChange={(e) => handleSaveConfig({ ...config, lanPin: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-ink/15 px-3 py-2 text-sm focus:border-sea focus:outline-none"
                />
              </label>
            </div>
            <button
              type="button"
              disabled={busy || !config.lanServerUrl}
              onClick={() =>
                runTask('局域网双向同步', async () => {
                  const res = await syncWithLanServer(config.lanServerUrl, config.lanPin);
                  return `局域网同步完成：从 PC 拉取 ${res.pulled} 个文件，推送到 PC ${res.pushed} 个文件。`;
                })
              }
              className="inline-flex items-center gap-2 rounded-lg bg-sea px-4 py-2 text-sm font-medium text-white hover:bg-sea/90 disabled:opacity-50"
            >
              <Smartphone className="w-4 h-4" />
              <span>立即局域网双向同步</span>
            </button>
          </div>
        )}
      </section>

      {/* GitHub 私有仓库直连同步 */}
      <section className="rounded-xl border border-ink/10 bg-white p-5 space-y-4 shadow-sm">
        <div className="flex items-center gap-2 text-base font-semibold text-ink">
          <RefreshCw className="w-5 h-5 text-accent" />
          <span>GitHub 私有仓库云端同步</span>
        </div>
        <p className="text-xs text-ink/60">
          Token 仅加密/保存在当前设备本地，不会写入任何 Markdown 文件。建议在仓库权限中仅勾选 Contents 读写权限。
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block">
            <span className="text-xs font-medium text-ink/70">GitHub 用户名 (Owner)</span>
            <input
              type="text"
              placeholder="例如 yourname"
              value={config.githubOwner}
              onChange={(e) => handleSaveConfig({ ...config, githubOwner: e.target.value.trim() })}
              className="mt-1 w-full rounded-lg border border-ink/15 px-3 py-2 text-sm focus:border-sea focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-ink/70">仓库名 (Repo)</span>
            <input
              type="text"
              placeholder="例如 survivor-novel"
              value={config.githubRepo}
              onChange={(e) => handleSaveConfig({ ...config, githubRepo: e.target.value.trim() })}
              className="mt-1 w-full rounded-lg border border-ink/15 px-3 py-2 text-sm focus:border-sea focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-ink/70">分支 (Branch)</span>
            <input
              type="text"
              value={config.githubBranch}
              onChange={(e) => handleSaveConfig({ ...config, githubBranch: e.target.value.trim() })}
              className="mt-1 w-full rounded-lg border border-ink/15 px-3 py-2 text-sm focus:border-sea focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-ink/70">Personal Access Token</span>
            <input
              type="password"
              placeholder="github_pat_..."
              value={config.githubToken}
              onChange={(e) => handleSaveConfig({ ...config, githubToken: e.target.value.trim() })}
              className="mt-1 w-full rounded-lg border border-ink/15 px-3 py-2 text-sm focus:border-sea focus:outline-none"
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
};
