import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  FileEdit,
  FileText,
  Folder,
  FolderPlus,
  ListChecks,
  Plus,
  RefreshCw,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import type { WorkspaceFileMeta } from '../core/types';
import { extractVolumeList } from '../core/novelHelpers';

export type TabKey = 'outline' | 'write' | 'settings' | 'prompt' | 'sync';

interface FileTreeSidebarProps {
  activeTab: TabKey;
  fileMetas: WorkspaceFileMeta[];
  selectedVolume: string;
  editingPath: string | null;
  storageMode: 'pc-disk' | 'mobile-offline';
  themeIcon: React.ReactNode;
  themeLabel: string;
  onSelectTab: (tab: TabKey) => void;
  onSelectVolume: (vol: string) => void;
  onOpenFile: (path: string) => void;
  onNewVolume: () => void;
  onNewChapterInVolume: (vol: string) => void;
  onNewSettingDoc: () => void;
  onCycleTheme: () => void;
  onCloseMobileDrawer?: () => void;
  isMobileDrawer?: boolean;
}

export const FileTreeSidebar: React.FC<FileTreeSidebarProps> = React.memo(({
  activeTab,
  fileMetas,
  selectedVolume,
  editingPath,
  storageMode,
  themeIcon,
  themeLabel,
  onSelectTab,
  onSelectVolume,
  onOpenFile,
  onNewVolume,
  onNewChapterInVolume,
  onNewSettingDoc,
  onCycleTheme,
  onCloseMobileDrawer,
  isMobileDrawer = false,
}) => {
  const volumes = useMemo(() => extractVolumeList(fileMetas), [fileMetas]);

  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  const toggleGroup = (key: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const settingFiles = useMemo(
    () => fileMetas.filter((f) => f.path.startsWith('设定/')),
    [fileMetas],
  );

  const otherFiles = useMemo(
    () =>
      fileMetas.filter(
        (f) =>
          !f.path.startsWith('设定/') &&
          !volumes.some((v) => f.path.startsWith(`${v}/`)) &&
          !f.path.startsWith('正文/'),
      ),
    [fileMetas, volumes],
  );

  const legacyChapters = useMemo(
    () => fileMetas.filter((f) => f.path.startsWith('正文/')),
    [fileMetas],
  );

  const primaryViews: Array<{ key: TabKey; label: string; icon: React.ReactNode }> = [
    { key: 'outline', label: '大纲看板', icon: <ListChecks className="w-4 h-4" /> },
    { key: 'write', label: '沉浸写作', icon: <FileEdit className="w-4 h-4" /> },
    { key: 'settings', label: '人物与设定', icon: <Users className="w-4 h-4" /> },
    { key: 'prompt', label: 'Gemini 打包', icon: <Sparkles className="w-4 h-4" /> },
  ];

  const handleOpen = (path: string) => {
    onOpenFile(path);
    onCloseMobileDrawer?.();
  };

  const handleTab = (tab: TabKey) => {
    onSelectTab(tab);
    onCloseMobileDrawer?.();
  };

  return (
    <div className="flex flex-col h-full bg-sidebar text-ink select-none">
      {/* 顶部品牌栏 */}
      <div className={`px-3.5 pb-3 border-b border-ink/[0.07] flex items-center justify-between gap-2 ${isMobileDrawer ? 'safe-pt' : 'pt-3.5'}`}>
        <div className="flex items-center gap-2 min-w-0">
          <BookOpen className="w-4 h-4 text-accent shrink-0" />
          <div className="min-w-0">
            <div className="font-semibold text-sm text-ink truncate leading-tight">幸存者工作台</div>
            <div className="text-[11px] text-ink/45 truncate">
              {storageMode === 'pc-disk' ? 'PC 磁盘直连' : '移动端离线'}
            </div>
          </div>
        </div>
        {isMobileDrawer && onCloseMobileDrawer ? (
          <button
            type="button"
            onClick={onCloseMobileDrawer}
            className="rounded-lg p-1.5 text-ink/55 hover:bg-ink/5"
            aria-label="关闭目录"
          >
            <X className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onCycleTheme}
            title={`切换外观主题（当前：${themeLabel}）`}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-ink/60 hover:bg-ink/[0.06] hover:text-ink transition"
          >
            {themeIcon}
            <span>{themeLabel}</span>
          </button>
        )}
      </div>

      {/* 核心视图切换（PC 端显示；移动端底部已有 4 Tab） */}
      {!isMobileDrawer && (
        <nav className="px-2 py-2 space-y-0.5 border-b border-ink/[0.07]">
          {primaryViews.map((item) => {
            const active = activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => handleTab(item.key)}
                className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-[13px] transition ${
                  active
                    ? 'bg-ink/[0.09] text-ink font-semibold'
                    : 'text-ink/70 hover:bg-ink/[0.05] hover:text-ink'
                }`}
              >
                <span className={active ? 'text-sea' : 'text-ink/50'}>{item.icon}</span>
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      )}

      {/* 可折叠分组文件树 */}
      <div className="flex-1 min-h-0 overflow-y-auto ios-scroll px-2 py-2.5 space-y-3">
        {/* 1. 设定目录 */}
        <div>
          <div className="flex items-center justify-between px-1.5 mb-1">
            <button
              type="button"
              onClick={() => toggleGroup('settings')}
              className="flex items-center gap-1 text-[11px] font-semibold text-ink/50 hover:text-ink/80 tracking-wide"
            >
              {collapsedGroups.settings ? (
                <ChevronRight className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
              <span>设定 ({settingFiles.length})</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onNewSettingDoc();
                onCloseMobileDrawer?.();
              }}
              title="新增环境/扩展设定"
              className="rounded p-0.5 text-ink/45 hover:bg-ink/[0.07] hover:text-ink"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
          {!collapsedGroups.settings && (
            <div className="space-y-0.5 pl-1">
              {settingFiles.map((f) => {
                const isSelected = editingPath === f.path && activeTab === 'write';
                return (
                  <button
                    key={f.path}
                    type="button"
                    onClick={() => handleOpen(f.path)}
                    title={f.path}
                    className={`w-full flex items-center gap-2 px-2 py-1 rounded-md text-xs truncate transition ${
                      isSelected
                        ? 'bg-sea/15 text-sea font-medium'
                        : 'text-ink/75 hover:bg-ink/[0.05]'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5 shrink-0 opacity-60" />
                    <span className="truncate">{f.name.replace(/\.md$/i, '')}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* 2. 各卷目录树 */}
        <div>
          <div className="flex items-center justify-between px-1.5 mb-1">
            <span className="text-[11px] font-semibold text-ink/50 tracking-wide">
              卷与正文 ({volumes.length} 卷)
            </span>
            <button
              type="button"
              onClick={() => {
                onNewVolume();
                onCloseMobileDrawer?.();
              }}
              title="新增卷"
              className="inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[11px] text-ink/50 hover:bg-ink/[0.07] hover:text-ink"
            >
              <FolderPlus className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-1">
            {volumes.map((vol) => {
              const volKey = `vol:${vol}`;
              const chapKey = `chap:${vol}`;
              const isVolCollapsed = Boolean(collapsedGroups[volKey]);
              const isChapCollapsed = Boolean(collapsedGroups[chapKey]);

              const volMetaFiles = fileMetas.filter(
                (f) => f.path.startsWith(`${vol}/`) && !f.path.startsWith(`${vol}/正文/`),
              );
              const volChapters = fileMetas.filter(
                (f) =>
                  f.path.startsWith(`${vol}/正文/`) ||
                  (vol === '第一卷' && f.path.startsWith('正文/')),
              );

              return (
                <div key={vol} className="rounded-lg">
                  <div className="flex items-center justify-between px-1.5 py-1 rounded-md hover:bg-ink/[0.04]">
                    <button
                      type="button"
                      onClick={() => {
                        toggleGroup(volKey);
                        onSelectVolume(vol);
                      }}
                      className="flex items-center gap-1.5 text-xs font-medium text-ink/85 min-w-0 flex-1 text-left"
                    >
                      {isVolCollapsed ? (
                        <ChevronRight className="w-3.5 h-3.5 shrink-0 text-ink/45" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5 shrink-0 text-ink/45" />
                      )}
                      <Folder
                        className={`w-3.5 h-3.5 shrink-0 ${
                          selectedVolume === vol ? 'text-sea' : 'text-ink/45'
                        }`}
                      />
                      <span className="truncate">{vol}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onNewChapterInVolume(vol);
                        onCloseMobileDrawer?.();
                      }}
                      title={`在 ${vol} 新增章节`}
                      className="rounded p-0.5 text-ink/45 hover:bg-ink/[0.07] hover:text-ink shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {!isVolCollapsed && (
                    <div className="pl-4 space-y-0.5 mt-0.5">
                      {volMetaFiles.map((f) => {
                        const isSelected = editingPath === f.path && activeTab === 'write';
                        return (
                          <button
                            key={f.path}
                            type="button"
                            onClick={() => handleOpen(f.path)}
                            title={f.path}
                            className={`w-full flex items-center gap-2 px-2 py-1 rounded-md text-xs truncate transition ${
                              isSelected
                                ? 'bg-sea/15 text-sea font-medium'
                                : 'text-ink/70 hover:bg-ink/[0.05]'
                            }`}
                          >
                            <FileText className="w-3 h-3 shrink-0 opacity-55" />
                            <span className="truncate">{f.name.replace(/\.md$/i, '')}</span>
                          </button>
                        );
                      })}

                      {/* 正文子目录 */}
                      <div>
                        <button
                          type="button"
                          onClick={() => toggleGroup(chapKey)}
                          className="w-full flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium text-ink/55 hover:bg-ink/[0.04]"
                        >
                          {isChapCollapsed ? (
                            <ChevronRight className="w-3 h-3" />
                          ) : (
                            <ChevronDown className="w-3 h-3" />
                          )}
                          <span>正文 ({volChapters.length})</span>
                        </button>
                        {!isChapCollapsed && (
                          <div className="pl-3 space-y-0.5">
                            {volChapters.length === 0 ? (
                              <div className="px-2 py-1 text-[11px] text-ink/35">暂无章节正文</div>
                            ) : (
                              volChapters.map((cf) => {
                                const isSelected = editingPath === cf.path && activeTab === 'write';
                                return (
                                  <button
                                    key={cf.path}
                                    type="button"
                                    onClick={() => handleOpen(cf.path)}
                                    title={cf.path}
                                    className={`w-full flex items-center gap-1.5 px-2 py-1 rounded-md text-xs truncate transition ${
                                      isSelected
                                        ? 'bg-sea/15 text-sea font-medium'
                                        : 'text-ink/75 hover:bg-ink/[0.05]'
                                    }`}
                                  >
                                    <span className="truncate">{cf.name.replace(/\.md$/i, '')}</span>
                                  </button>
                                );
                              })
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* 3. 其他根目录文档（如初始大纲.md） */}
        {otherFiles.length > 0 && (
          <div>
            <div className="px-1.5 mb-1 text-[11px] font-semibold text-ink/50 tracking-wide">
              其他文档
            </div>
            <div className="space-y-0.5 pl-1">
              {otherFiles.map((f) => {
                const isSelected = editingPath === f.path && activeTab === 'write';
                return (
                  <button
                    key={f.path}
                    type="button"
                    onClick={() => handleOpen(f.path)}
                    className={`w-full flex items-center gap-2 px-2 py-1 rounded-md text-xs truncate transition ${
                      isSelected
                        ? 'bg-sea/15 text-sea font-medium'
                        : 'text-ink/70 hover:bg-ink/[0.05]'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5 shrink-0 opacity-55" />
                    <span className="truncate">{f.name.replace(/\.md$/i, '')}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* 如果存在独立于卷外的旧正文且没有第一卷时兜底展示 */}
        {legacyChapters.length > 0 && !volumes.includes('第一卷') && (
          <div>
            <div className="px-1.5 mb-1 text-[11px] font-semibold text-ink/50">历史正文</div>
            <div className="space-y-0.5 pl-1">
              {legacyChapters.map((cf) => (
                <button
                  key={cf.path}
                  type="button"
                  onClick={() => handleOpen(cf.path)}
                  className="w-full text-left px-2 py-1 rounded-md text-xs text-ink/75 hover:bg-ink/[0.05] truncate"
                >
                  {cf.name.replace(/\.md$/i, '')}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 底部极简同步入口 */}
      <div className={`px-2.5 py-2 border-t border-ink/[0.07] ${isMobileDrawer ? 'safe-pb' : ''}`}>
        <button
          type="button"
          onClick={() => handleTab('sync')}
          className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-medium transition ${
            activeTab === 'sync'
              ? 'bg-sea text-white'
              : 'text-ink/70 hover:bg-ink/[0.06] hover:text-ink'
          }`}
        >
          <span className="flex items-center gap-2">
            <RefreshCw className="w-3.5 h-3.5" />
            <span>双端同步中心</span>
          </span>
          <span
            className={`w-2 h-2 rounded-full ${
              storageMode === 'pc-disk' ? 'bg-emerald-500' : 'bg-amber-400'
            }`}
          />
        </button>
      </div>
    </div>
  );
});
