import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  FileEdit,
  FileText,
  FolderPlus,
  ListChecks,
  Monitor,
  Moon,
  PanelLeft,
  Pencil,
  Plus,
  RefreshCw,
  Sparkles,
  Sun,
  UserPlus,
  Users,
} from 'lucide-react';
import type { ChapterOutlineItem, CharacterCard, SyncConfig, WorkspaceFile, WorkspaceFileMeta } from './core/types';
import { checkDraftText } from './core/draftChecker';
import { parseChaptersFromOutline, parseCharactersFromMasterBible } from './core/promptBuilder';
import {
  appendCharacterToMasterBible,
  buildChapterOutlineTemplate,
  buildChapterPath,
  buildSettingDocPath,
  buildSettingDocTemplate,
  buildSingleChapterOutlineBlock,
  buildVolumeOutlineTemplate,
  extractVolumeList,
  normalizeVolumeDirName,
  sanitizeFileNamePart,
  suggestNextVolumeName,
  updateChapterHeadingInContent,
  updateChapterTitleInOutline,
  type NewCharacterInput,
  type SettingDocKind,
} from './core/novelHelpers';
import {
  applyThemeMode,
  getInitialThemeMode,
  getThemeModeLabel,
  loadSavedThemeMode,
  nextThemeMode,
  saveThemeMode,
  type ThemeMode,
} from './core/theme';
import { DEFAULT_SYNC_CONFIG, loadSyncConfig, workspaceStorage } from './core/workspaceAdapter';
import { FileTreeSidebar, type TabKey } from './components/FileTreeSidebar';
import { WriteWorkspace } from './components/WriteWorkspace';
import { PromptPanel } from './components/PromptPanel';
import { SyncPanel } from './components/SyncPanel';
import {
  NewChapterModal,
  NewCharacterModal,
  NewSettingDocModal,
  NewVolumeModal,
  RenameModal,
} from './components/CreatorModals';

export default function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('outline');
  const [storageMode, setStorageMode] = useState<'pc-disk' | 'mobile-offline'>('pc-disk');
  const [fileMetas, setFileMetas] = useState<WorkspaceFileMeta[]>([]);
  const [selectedVolume, setSelectedVolume] = useState<string>('第一卷');
  const [masterBible, setMasterBible] = useState<WorkspaceFile | null>(null);
  const [volumeOutline, setVolumeOutline] = useState<WorkspaceFile | null>(null);
  const [chapterOutlineFile, setChapterOutlineFile] = useState<WorkspaceFile | null>(null);

  const [editingFile, setEditingFile] = useState<WorkspaceFile | null>(null);
  const [editorContent, setEditorContent] = useState('');
  const [dirty, setDirty] = useState(false);
  const [saveTip, setSaveTip] = useState('');

  const [showRawBible, setShowRawBible] = useState(false);
  const [selectedPromptChapter, setSelectedPromptChapter] = useState(1);
  const [syncConfig, setSyncConfig] = useState<SyncConfig>(DEFAULT_SYNC_CONFIG);
  const [themeMode, setThemeMode] = useState<ThemeMode>(getInitialThemeMode);

  // 侧边栏 / 抽屉状态
  const [pcSidebarCollapsed, setPcSidebarCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  // 弹窗状态
  const [showNewVolumeModal, setShowNewVolumeModal] = useState(false);
  const [showNewChapterModal, setShowNewChapterModal] = useState(false);
  const [showNewCharacterModal, setShowNewCharacterModal] = useState(false);
  const [showNewSettingModal, setShowNewSettingModal] = useState(false);
  const [renameTarget, setRenameTarget] = useState<
    | { kind: 'chapter'; chapterNumber: number; currentTitle: string; filePath?: string }
    | { kind: 'file'; filePath: string }
    | null
  >(null);

  const mainRef = useRef<HTMLElement | null>(null);
  const editingPathRef = useRef<string | null>(null);
  const selectedVolumeRef = useRef<string>(selectedVolume);
  editingPathRef.current = editingFile?.path ?? null;
  selectedVolumeRef.current = selectedVolume;

  const refreshWorkspace = useCallback(async (overrideVolume?: string) => {
    const { mode, files } = await workspaceStorage.listFiles();
    setStorageMode(mode);
    setFileMetas(files);

    const availableVolumes = extractVolumeList(files);
    const targetVolume =
      overrideVolume && availableVolumes.includes(overrideVolume)
        ? overrideVolume
        : availableVolumes.includes(selectedVolumeRef.current)
          ? selectedVolumeRef.current
          : availableVolumes[0];

    setSelectedVolume(targetVolume);
    selectedVolumeRef.current = targetVolume;

    const bibleMeta = files.find((f) => f.path === '设定/总设定集.md');
    const volMeta = files.find((f) => f.path === `${targetVolume}/卷纲.md`);
    const chapMeta =
      files.find((f) => f.path.startsWith(`${targetVolume}/细纲`)) ??
      files.find((f) => f.path.startsWith(`${targetVolume}/`) && f.name.includes('细纲'));
    const firstChapter = !editingPathRef.current
      ? files.find((f) => f.path.startsWith(`${targetVolume}/正文/`)) ??
        files.find((f) => f.category === 'chapter')
      : undefined;

    const [bibleFile, volFile, chapFile, firstChapFile] = await Promise.all([
      bibleMeta ? workspaceStorage.readFile(bibleMeta.path) : Promise.resolve(null),
      volMeta ? workspaceStorage.readFile(volMeta.path) : Promise.resolve(null),
      chapMeta ? workspaceStorage.readFile(chapMeta.path) : Promise.resolve(null),
      firstChapter ? workspaceStorage.readFile(firstChapter.path) : Promise.resolve(null),
    ]);

    setMasterBible(bibleFile);
    setVolumeOutline(volFile);
    setChapterOutlineFile(chapFile);

    if (firstChapFile && !editingPathRef.current) {
      setEditingFile(firstChapFile);
      setEditorContent(firstChapFile.content);
      setDirty(false);
    }
  }, []);

  useEffect(() => {
    loadSyncConfig().then(setSyncConfig);
    loadSavedThemeMode().then((saved) => {
      setThemeMode(saved);
      applyThemeMode(saved);
    });
    refreshWorkspace();
  }, [refreshWorkspace]);

  useEffect(() => {
    applyThemeMode(themeMode);
    if (themeMode !== 'system' || typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyThemeMode('system');
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [themeMode]);

  const handleCycleTheme = useCallback(() => {
    setThemeMode((prev) => {
      const next = nextThemeMode(prev);
      applyThemeMode(next);
      saveThemeMode(next);
      return next;
    });
  }, []);

  const themeIcon =
    themeMode === 'dark' ? (
      <Moon className="w-3.5 h-3.5" />
    ) : themeMode === 'light' ? (
      <Sun className="w-3.5 h-3.5" />
    ) : (
      <Monitor className="w-3.5 h-3.5" />
    );

  const handleTabChange = useCallback((nextTab: TabKey) => {
    setActiveTab(nextTab);
    mainRef.current?.scrollTo({ top: 0 });
  }, []);

  const volumes = useMemo(() => extractVolumeList(fileMetas), [fileMetas]);

  const settingDocs = useMemo(
    () => fileMetas.filter((f) => f.category === 'setting' && f.path !== '设定/总设定集.md'),
    [fileMetas],
  );

  const characters: CharacterCard[] = useMemo(
    () => (masterBible ? parseCharactersFromMasterBible(masterBible.content) : []),
    [masterBible],
  );

  const chapters: ChapterOutlineItem[] = useMemo(
    () => (chapterOutlineFile ? parseChaptersFromOutline(chapterOutlineFile.content) : []),
    [chapterOutlineFile],
  );

  const chapterFiles = useMemo(
    () =>
      fileMetas.filter(
        (f) =>
          f.path.startsWith(`${selectedVolume}/正文/`) ||
          (selectedVolume === '第一卷' && f.path.startsWith('正文/')),
      ),
    [fileMetas, selectedVolume],
  );

  const nextSuggestedChapterNum = useMemo(() => {
    const nums = chapters.map((c) => c.chapterNumber);
    for (const f of chapterFiles) {
      const m = f.name.match(/第(\d+)章/);
      if (m) nums.push(Number(m[1]));
    }
    return nums.length > 0 ? Math.max(...nums) + 1 : 1;
  }, [chapters, chapterFiles]);

  const deferredEditorContent = useDeferredValue(editorContent);
  const draftReport = useMemo(
    () => (activeTab === 'write' ? checkDraftText(deferredEditorContent) : null),
    [activeTab, deferredEditorContent],
  );

  const handleSelectVolume = useCallback(
    async (vol: string) => {
      setSelectedVolume(vol);
      selectedVolumeRef.current = vol;
      await refreshWorkspace(vol);
    },
    [refreshWorkspace],
  );

  const handleOpenFile = useCallback(async (filePath: string) => {
    const file = await workspaceStorage.readFile(filePath);
    if (!file) return;
    setEditingFile(file);
    setEditorContent(file.content);
    setDirty(false);
    setActiveTab('write');
  }, []);

  const buildChapterFilePath = useCallback(
    (num: number, title: string) => buildChapterPath(selectedVolume, num, title),
    [selectedVolume],
  );

  const handleCreateChapter = async (num: number, title: string) => {
    const targetPath = buildChapterFilePath(num, title);
    const initial = `# 第 ${num} 章：${title}\n\n`;
    const saved = await workspaceStorage.writeFile(targetPath, initial);
    setEditingFile(saved);
    setEditorContent(saved.content);
    setDirty(false);
    await refreshWorkspace(selectedVolume);
    setActiveTab('write');
  };

  const handleCreateVolume = async (data: { volumeName: string; subtitle: string; summary: string }) => {
    const normalized = normalizeVolumeDirName(data.volumeName);
    if (!normalized) {
      throw new Error('卷名格式需为「第一卷 / 第二卷 / 第3卷」或纯数字');
    }
    if (volumes.includes(normalized)) {
      throw new Error(`${normalized} 已存在，请换一个卷名`);
    }
    const volOutlineContent = buildVolumeOutlineTemplate(normalized, data.subtitle, data.summary);
    const chapOutlineContent = buildChapterOutlineTemplate(normalized);
    await workspaceStorage.writeFile(`${normalized}/卷纲.md`, volOutlineContent);
    await workspaceStorage.writeFile(`${normalized}/细纲.md`, chapOutlineContent);
    await refreshWorkspace(normalized);
    setActiveTab('outline');
  };

  const handleManualAddChapter = async (data: {
    chapterNumber: number;
    title: string;
    mainEvent: string;
    addToOutline: boolean;
    createDraftFile: boolean;
  }) => {
    if (data.addToOutline) {
      const outlinePath = chapterOutlineFile?.path || `${selectedVolume}/细纲.md`;
      const existingOutline = chapterOutlineFile?.content || `# ${selectedVolume}分章细纲\n`;
      const block = buildSingleChapterOutlineBlock({
        chapterNumber: data.chapterNumber,
        title: data.title,
        mainEvent: data.mainEvent,
      });
      await workspaceStorage.writeFile(outlinePath, `${existingOutline.trim()}\n\n${block}\n`);
    }

    if (data.createDraftFile) {
      const targetPath = buildChapterFilePath(data.chapterNumber, data.title);
      const initial = `# 第 ${data.chapterNumber} 章：${data.title}\n\n`;
      const saved = await workspaceStorage.writeFile(targetPath, initial);
      setEditingFile(saved);
      setEditorContent(saved.content);
      setDirty(false);
      await refreshWorkspace(selectedVolume);
      setActiveTab('write');
    } else {
      await refreshWorkspace(selectedVolume);
    }
  };

  const handleAddCharacter = async (data: NewCharacterInput) => {
    const biblePath = '设定/总设定集.md';
    const currentText = masterBible?.content || '';
    const updated = appendCharacterToMasterBible(currentText, data);
    await workspaceStorage.writeFile(biblePath, updated);
    await refreshWorkspace(selectedVolume);
    setShowRawBible(false);
  };

  const handleAddSettingDoc = async (data: { kind: SettingDocKind; title: string; summary: string }) => {
    const targetPath = buildSettingDocPath(data.kind, data.title);
    const template = buildSettingDocTemplate(data.kind, data.title, data.summary);
    const saved = await workspaceStorage.writeFile(targetPath, template);
    setEditingFile(saved);
    setEditorContent(saved.content);
    setDirty(false);
    await refreshWorkspace(selectedVolume);
    setActiveTab('write');
  };

  const handleConfirmRename = async (nextName: string) => {
    if (!renameTarget) return;

    if (renameTarget.kind === 'chapter') {
      const { chapterNumber, filePath } = renameTarget;
      if (filePath) {
        const dir = filePath.split('/')[0];
        const volumeDir = /^第[一二三四五六七八九十\d]+卷$/.test(dir) ? dir : selectedVolume;
        const nextPath = buildChapterPath(volumeDir, chapterNumber, nextName);
        const existingFile =
          editingFile?.path === filePath
            ? { ...editingFile, content: editorContent }
            : await workspaceStorage.readFile(filePath);
        const updatedContent = existingFile
          ? updateChapterHeadingInContent(existingFile.content, chapterNumber, nextName)
          : undefined;
        const renamed = await workspaceStorage.renameFile(filePath, nextPath, updatedContent);
        if (editingFile?.path === filePath) {
          setEditingFile(renamed);
          setEditorContent(renamed.content);
          setDirty(false);
        }
      }

      if (chapterOutlineFile) {
        const nextOutline = updateChapterTitleInOutline(
          chapterOutlineFile.content,
          chapterNumber,
          nextName,
        );
        if (nextOutline !== chapterOutlineFile.content) {
          await workspaceStorage.writeFile(chapterOutlineFile.path, nextOutline);
        }
      }

      await refreshWorkspace(selectedVolume);
      return;
    }

    const oldPath = renameTarget.filePath;
    const parts = oldPath.split('/');
    const dirPrefix = parts.length > 1 ? `${parts.slice(0, -1).join('/')}/` : '';
    const cleaned = sanitizeFileNamePart(nextName.replace(/\.md$/i, ''), 48);
    if (!cleaned) throw new Error('文件名包含无效字符或为空');
    const nextPath = `${dirPrefix}${cleaned}.md`;

    const contentOverride = editingFile?.path === oldPath ? editorContent : undefined;
    const renamed = await workspaceStorage.renameFile(oldPath, nextPath, contentOverride);
    if (editingFile?.path === oldPath) {
      setEditingFile(renamed);
      setEditorContent(renamed.content);
      setDirty(false);
      setSaveTip('已重命名');
      setTimeout(() => setSaveTip(''), 2000);
    }
    await refreshWorkspace(selectedVolume);
  };

  const handleSaveCurrent = useCallback(async () => {
    if (!editingFile) return;
    const saved = await workspaceStorage.writeFile(editingFile.path, editorContent);
    setEditingFile(saved);
    setDirty(false);
    setSaveTip('已保存');
    await refreshWorkspace(selectedVolumeRef.current);
    setTimeout(() => setSaveTip(''), 2000);
  }, [editingFile, editorContent, refreshWorkspace]);

  const handleEditorContentChange = useCallback((next: string) => {
    setEditorContent(next);
    setDirty(true);
  }, []);

  const handleNewChapterInVolume = useCallback(
    async (vol: string) => {
      if (vol !== selectedVolumeRef.current) {
        await handleSelectVolume(vol);
      }
      setShowNewChapterModal(true);
    },
    [handleSelectVolume],
  );

  // iOS 底部精简 4 Tab
  const mobileBottomTabs: Array<{ key: TabKey; label: string; icon: React.ReactNode }> = [
    { key: 'outline', label: '大纲', icon: <ListChecks className="w-[18px] h-[18px]" /> },
    { key: 'write', label: '写作', icon: <FileEdit className="w-[18px] h-[18px]" /> },
    { key: 'settings', label: '设定', icon: <Users className="w-[18px] h-[18px]" /> },
    { key: 'prompt', label: '打包', icon: <Sparkles className="w-[18px] h-[18px]" /> },
  ];

  const mobilePageTitle =
    activeTab === 'outline'
      ? selectedVolume
      : activeTab === 'write'
        ? editingFile?.name.replace(/\.md$/i, '') || '沉浸写作'
        : activeTab === 'settings'
          ? '人物与设定'
          : activeTab === 'prompt'
            ? 'Gemini 打包'
            : '同步中心';

  return (
    <div className="h-full flex flex-col md:flex-row bg-paper text-ink overflow-hidden">
      {/* PC 可折叠分组文件树侧栏 */}
      {!pcSidebarCollapsed && (
        <aside className="hidden md:block w-60 shrink-0 border-r border-ink/[0.08] h-full">
          <FileTreeSidebar
            activeTab={activeTab}
            fileMetas={fileMetas}
            selectedVolume={selectedVolume}
            editingPath={editingFile?.path ?? null}
            storageMode={storageMode}
            themeIcon={themeIcon}
            themeLabel={getThemeModeLabel(themeMode)}
            onSelectTab={handleTabChange}
            onSelectVolume={handleSelectVolume}
            onOpenFile={handleOpenFile}
            onNewVolume={() => setShowNewVolumeModal(true)}
            onNewChapterInVolume={handleNewChapterInVolume}
            onNewSettingDoc={() => setShowNewSettingModal(true)}
            onCycleTheme={handleCycleTheme}
          />
        </aside>
      )}

      {/* PC 侧栏收起时的极简悬浮展开按钮 */}
      {pcSidebarCollapsed && (
        <button
          type="button"
          onClick={() => setPcSidebarCollapsed(false)}
          title="展开目录侧栏"
          className="hidden md:flex fixed left-3 top-3 z-30 items-center justify-center rounded-lg border border-ink/10 bg-surface/90 p-1.5 text-ink/60 hover:text-ink shadow-sm"
        >
          <PanelLeft className="w-4 h-4" />
        </button>
      )}

      {/* 手机端极简顶部栏（左：目录树抽屉；右：主题 + 同步图标） */}
      <header className="md:hidden flex items-center justify-between px-3 pb-2 safe-pt bg-paper border-b border-ink/[0.07] shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(true)}
            className="rounded-lg p-1.5 text-ink/70 hover:bg-ink/[0.06] shrink-0"
            aria-label="打开文件目录"
          >
            <PanelLeft className="w-[18px] h-[18px]" />
          </button>
          <span className="font-semibold text-sm text-ink truncate">{mobilePageTitle}</span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={handleCycleTheme}
            title={`主题：${getThemeModeLabel(themeMode)}`}
            className="rounded-lg p-1.5 text-ink/65 hover:bg-ink/[0.06]"
            aria-label="切换主题"
          >
            {themeIcon}
          </button>
          <button
            type="button"
            onClick={() => handleTabChange('sync')}
            title="双端同步中心"
            className={`relative rounded-lg p-1.5 transition ${
              activeTab === 'sync' ? 'bg-sea/15 text-sea' : 'text-ink/65 hover:bg-ink/[0.06]'
            }`}
            aria-label="打开同步中心"
          >
            <RefreshCw className="w-[17px] h-[17px]" />
            <span
              className={`absolute right-1 top-1 w-1.5 h-1.5 rounded-full ${
                storageMode === 'pc-disk' ? 'bg-emerald-500' : 'bg-amber-400'
              }`}
            />
          </button>
        </div>
      </header>

      {/* 右侧主内容区域 */}
      <div className="flex-1 min-w-0 min-h-0 flex flex-col relative">
        {/* PC 端左上角极简收起侧栏小按钮（仅侧栏展开时显示） */}
        {!pcSidebarCollapsed && (
          <button
            type="button"
            onClick={() => setPcSidebarCollapsed(true)}
            title="收起左侧目录树，进入专注模式"
            className="hidden md:flex absolute left-2.5 top-2.5 z-20 items-center justify-center rounded-md p-1 text-ink/35 hover:bg-ink/[0.06] hover:text-ink/80 transition"
          >
            <PanelLeft className="w-4 h-4" />
          </button>
        )}

        {activeTab === 'write' ? (
          <div className="flex-1 min-h-0">
            <WriteWorkspace
              editingFile={editingFile}
              editorContent={editorContent}
              dirty={dirty}
              saveTip={saveTip}
              fileMetas={fileMetas}
              draftReport={draftReport}
              chapters={chapters}
              characters={characters}
              onContentChange={handleEditorContentChange}
              onOpenFile={handleOpenFile}
              onSave={handleSaveCurrent}
              onRequestRename={(filePath) => setRenameTarget({ kind: 'file', filePath })}
            />
          </div>
        ) : (
          <main ref={mainRef} className="flex-1 min-h-0 overflow-y-auto ios-scroll px-4 py-5 md:px-10 md:py-7">
            {fileMetas.length === 0 && activeTab !== 'sync' && (
              <div className="mb-5 max-w-4xl mx-auto rounded-xl border border-accent/25 bg-accent/5 p-4 text-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div>
                  <p className="font-semibold text-accent">当前端尚无本地小说文件</p>
                  <p className="text-xs text-ink/70 mt-0.5">
                    首次在手机端打开，请先点击右上角同步图标，通过局域网 WiFi 或 GitHub 拉取工作区文件。
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleTabChange('sync')}
                  className="shrink-0 rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-white"
                >
                  前往同步
                </button>
              </div>
            )}

            {/* 1. 设定 & 人物书（Notion 式低噪布局） */}
            {activeTab === 'settings' && (
              <div className="space-y-6 max-w-4xl mx-auto pb-8">
                <div className="flex flex-wrap items-end justify-between gap-3 pb-4 border-b border-ink/[0.07]">
                  <div>
                    <h2 className="text-2xl font-bold tracking-tight text-ink">人物与设定</h2>
                    <p className="text-xs text-ink/55 mt-1">
                      自动解析自 设定/总设定集.md，支持随时扩展角色卡与环境设定
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setShowNewCharacterModal(true)}
                      className="inline-flex items-center gap-1 rounded-lg bg-sea px-3 py-1.5 text-xs font-medium text-white hover:bg-sea/90"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>新增角色</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowNewSettingModal(true)}
                      className="inline-flex items-center gap-1 rounded-lg bg-ink/[0.06] hover:bg-ink/[0.1] px-3 py-1.5 text-xs font-medium text-ink"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>新增环境/设定</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowRawBible((v) => !v)}
                      className="rounded-lg bg-ink/[0.04] hover:bg-ink/[0.08] px-3 py-1.5 text-xs font-medium text-ink/75"
                    >
                      {showRawBible ? '人物卡视图' : '查看源码'}
                    </button>
                  </div>
                </div>

                {showRawBible && masterBible ? (
                  <div className="bg-surface rounded-xl border border-ink/[0.07] p-4 space-y-3">
                    <div className="flex justify-between items-center">
                      <span className="text-xs font-mono text-ink/55">{masterBible.path}</span>
                      <button
                        type="button"
                        onClick={() => handleOpenFile(masterBible.path)}
                        className="rounded-lg bg-sea px-3 py-1.5 text-xs font-medium text-white"
                      >
                        在编辑器中修改
                      </button>
                    </div>
                    <pre className="whitespace-pre-wrap text-xs leading-relaxed text-ink/85 font-sans">
                      {masterBible.content}
                    </pre>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    {characters.map((c) => (
                      <article
                        key={c.id}
                        className="ios-card rounded-xl border border-ink/[0.07] bg-surface p-4 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="font-semibold text-base text-sea">{c.name}</h3>
                          <span className="text-[11px] px-2 py-0.5 rounded-md bg-ink/[0.05] text-ink/65">
                            {c.role}
                          </span>
                        </div>
                        {c.classInfo && <p className="text-xs text-ink/75">{c.classInfo}</p>}
                        {c.appearance && <p className="text-xs text-ink/60">{c.appearance}</p>}
                        {c.coreContrast && (
                          <div className="text-xs bg-paper rounded-lg p-2.5 text-ink/80 leading-relaxed">
                            {c.coreContrast}
                          </div>
                        )}
                        {c.knowledgeBoundary && (
                          <p className="text-xs text-accent bg-accent/[0.07] rounded-lg px-2.5 py-2 leading-relaxed">
                            {c.knowledgeBoundary}
                          </p>
                        )}
                      </article>
                    ))}
                  </div>
                )}

                {/* 环境与扩展设定文档 */}
                <div className="pt-2 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-ink/50">
                      环境与扩展设定文档 ({settingDocs.length})
                    </h3>
                    <button
                      type="button"
                      onClick={() => setShowNewSettingModal(true)}
                      className="text-xs font-medium text-sea hover:underline"
                    >
                      + 新建文档
                    </button>
                  </div>
                  {settingDocs.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-ink/15 p-4 text-xs text-ink/50">
                      暂无独立环境/世界观文档，点击「新增环境/设定」即可在 设定/ 目录创建。
                    </div>
                  ) : (
                    <div className="divide-y divide-ink/[0.06] rounded-xl border border-ink/[0.07] bg-surface overflow-hidden">
                      {settingDocs.map((doc) => (
                        <div
                          key={doc.path}
                          className="px-4 py-2.5 flex items-center justify-between gap-2 hover:bg-ink/[0.02]"
                        >
                          <button
                            type="button"
                            onClick={() => handleOpenFile(doc.path)}
                            className="flex items-center gap-2.5 min-w-0 text-left flex-1"
                          >
                            <FileText className="w-4 h-4 text-ink/40 shrink-0" />
                            <span className="text-sm text-ink truncate">
                              {doc.name.replace(/\.md$/i, '')}
                            </span>
                          </button>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => setRenameTarget({ kind: 'file', filePath: doc.path })}
                              className="rounded-md px-2 py-1 text-[11px] text-ink/55 hover:bg-ink/[0.06] hover:text-ink"
                            >
                              改名
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenFile(doc.path)}
                              className="rounded-md bg-sea/10 px-2.5 py-1 text-[11px] font-medium text-sea"
                            >
                              编辑
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* 2. 卷纲 & 细纲看板 */}
            {activeTab === 'outline' && (
              <div className="space-y-5 max-w-4xl mx-auto pb-8">
                <div className="flex flex-wrap items-end justify-between gap-3 pb-4 border-b border-ink/[0.07]">
                  <div>
                    <h2 className="text-2xl font-bold tracking-tight text-ink">{selectedVolume}</h2>
                    <p className="text-xs text-ink/55 mt-1">
                      已规划 {chapters.length} 章 · 本卷正文 {chapterFiles.length} 篇 · 保存于 {selectedVolume}/正文/
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setShowNewChapterModal(true)}
                      className="inline-flex items-center gap-1 rounded-lg bg-sea px-3 py-1.5 text-xs font-medium text-white hover:bg-sea/90"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>新章节</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowNewVolumeModal(true)}
                      className="inline-flex items-center gap-1 rounded-lg bg-ink/[0.06] hover:bg-ink/[0.1] px-3 py-1.5 text-xs font-medium text-ink"
                    >
                      <FolderPlus className="w-3.5 h-3.5" />
                      <span>新增卷</span>
                    </button>
                    {volumeOutline && (
                      <button
                        type="button"
                        onClick={() => handleOpenFile(volumeOutline.path)}
                        className="rounded-lg bg-ink/[0.04] hover:bg-ink/[0.08] px-3 py-1.5 text-xs font-medium text-ink/75"
                      >
                        本卷总纲
                      </button>
                    )}
                  </div>
                </div>

                {/* 卷切换胶囊 */}
                <div className="flex items-center gap-1.5 overflow-x-auto ios-scroll-x">
                  {volumes.map((vol) => (
                    <button
                      key={vol}
                      type="button"
                      onClick={() => handleSelectVolume(vol)}
                      className={`shrink-0 rounded-lg px-3 py-1 text-xs font-medium transition ${
                        selectedVolume === vol
                          ? 'bg-ink text-paper'
                          : 'bg-ink/[0.05] text-ink/70 hover:bg-ink/[0.09]'
                      }`}
                    >
                      {vol}
                    </button>
                  ))}
                </div>

                {/* 细纲列表 */}
                <div className="space-y-3">
                  {chapters.map((ch) => {
                    const padded = String(ch.chapterNumber).padStart(2, '0');
                    const existing = chapterFiles.find(
                      (f) => f.name.startsWith(`第${padded}章`) || f.name.startsWith(`第${ch.chapterNumber}章`),
                    );
                    return (
                      <div
                        key={ch.chapterNumber}
                        className="ios-card rounded-xl border border-ink/[0.07] bg-surface p-4 space-y-2.5"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <h3 className="font-semibold text-[15px] text-ink">
                                第 {ch.chapterNumber} 章 · {ch.title}
                              </h3>
                              <button
                                type="button"
                                onClick={() =>
                                  setRenameTarget({
                                    kind: 'chapter',
                                    chapterNumber: ch.chapterNumber,
                                    currentTitle: ch.title,
                                    filePath: existing?.path,
                                  })
                                }
                                title="修改章节名称"
                                className="rounded p-1 text-ink/35 hover:bg-ink/[0.06] hover:text-ink"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            {ch.timeAndWords && (
                              <p className="text-[11px] text-ink/50 mt-0.5">{ch.timeAndWords}</p>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedPromptChapter(ch.chapterNumber);
                                handleTabChange('prompt');
                              }}
                              className="inline-flex items-center gap-1 rounded-lg bg-accent/10 text-accent px-2.5 py-1 text-xs font-medium hover:bg-accent/15"
                            >
                              <Sparkles className="w-3.5 h-3.5" />
                              <span>打包</span>
                            </button>
                            {existing ? (
                              <button
                                type="button"
                                onClick={() => handleOpenFile(existing.path)}
                                className="inline-flex items-center gap-1 rounded-lg bg-sea text-white px-2.5 py-1 text-xs font-medium"
                              >
                                <FileEdit className="w-3.5 h-3.5" />
                                <span>续写</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleCreateChapter(ch.chapterNumber, ch.title)}
                                className="inline-flex items-center gap-1 rounded-lg bg-ink/[0.06] hover:bg-ink/[0.1] text-ink px-2.5 py-1 text-xs font-medium"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                <span>建稿</span>
                              </button>
                            )}
                          </div>
                        </div>

                        {ch.mainEvent && (
                          <p className="text-xs text-ink/80 leading-relaxed">
                            <span className="font-medium text-sea">主事件：</span>
                            {ch.mainEvent}
                          </p>
                        )}
                        {ch.relationChange && (
                          <p className="text-xs text-ink/70 bg-paper rounded-lg px-3 py-2 leading-relaxed">
                            <span className="font-medium text-ink/85">关系刻度：</span>
                            {ch.relationChange}
                          </p>
                        )}
                        {ch.hook && (
                          <p className="text-xs text-ink/55">
                            <span className="font-medium">章末钩子：</span>
                            {ch.hook}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* 本卷已有正文文件列表 */}
                {chapterFiles.length > 0 && (
                  <div className="pt-2 space-y-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-ink/50">
                      {selectedVolume} 正文文件 ({chapterFiles.length})
                    </h3>
                    <div className="divide-y divide-ink/[0.06] rounded-xl border border-ink/[0.07] bg-surface overflow-hidden">
                      {chapterFiles.map((cf) => (
                        <div
                          key={cf.path}
                          className="px-4 py-2.5 flex items-center justify-between gap-2 hover:bg-ink/[0.02]"
                        >
                          <button
                            type="button"
                            onClick={() => handleOpenFile(cf.path)}
                            className="text-sm text-ink truncate text-left flex-1 hover:text-sea"
                            title={cf.path}
                          >
                            {cf.name.replace(/\.md$/i, '')}
                          </button>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => setRenameTarget({ kind: 'file', filePath: cf.path })}
                              className="rounded-md px-2 py-1 text-[11px] text-ink/55 hover:bg-ink/[0.06] hover:text-ink"
                            >
                              改名
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenFile(cf.path)}
                              className="rounded-md bg-sea/10 px-2.5 py-1 text-[11px] font-medium text-sea"
                            >
                              打开
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 3. Gemini 网页端打包台 */}
            {activeTab === 'prompt' && (
              <PromptPanel
                characters={characters}
                chapters={chapters}
                selectedChapterNumber={selectedPromptChapter}
                previousChapterTail={editorContent}
                onSelectChapter={setSelectedPromptChapter}
                onImportChapter={async (num, title, cleanedText) => {
                  const targetPath = buildChapterFilePath(num, title);
                  const saved = await workspaceStorage.writeFile(
                    targetPath,
                    `# 第 ${num} 章：${title}\n\n${cleanedText}`,
                  );
                  setEditingFile(saved);
                  setEditorContent(saved.content);
                  setDirty(false);
                  await refreshWorkspace(selectedVolume);
                  setActiveTab('write');
                }}
              />
            )}

            {/* 4. 同步中心 */}
            {activeTab === 'sync' && (
              <SyncPanel
                config={syncConfig}
                storageMode={storageMode}
                onConfigChange={setSyncConfig}
                onSyncFinished={() => refreshWorkspace(selectedVolumeRef.current)}
              />
            )}
          </main>
        )}
      </div>

      {/* 手机端底部极简 4 Tab 导航 */}
      <nav className="md:hidden shrink-0 bg-paper border-t border-ink/[0.08] flex justify-around pt-1.5 safe-pb z-20">
        {mobileBottomTabs.map((item) => {
          const active = activeTab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => handleTabChange(item.key)}
              className={`flex flex-col items-center gap-0.5 px-4 py-1 text-[11px] transition ${
                active ? 'text-sea font-semibold' : 'text-ink/50'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* 手机端左侧目录树抽屉 */}
      {mobileDrawerOpen && (
        <div
          className="md:hidden fixed inset-0 z-40 flex bg-black/45"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileDrawerOpen(false);
          }}
        >
          <div className="w-[78vw] max-w-xs h-full shadow-2xl">
            <FileTreeSidebar
              isMobileDrawer
              activeTab={activeTab}
              fileMetas={fileMetas}
              selectedVolume={selectedVolume}
              editingPath={editingFile?.path ?? null}
              storageMode={storageMode}
              themeIcon={themeIcon}
              themeLabel={getThemeModeLabel(themeMode)}
              onSelectTab={handleTabChange}
              onSelectVolume={handleSelectVolume}
              onOpenFile={handleOpenFile}
              onNewVolume={() => setShowNewVolumeModal(true)}
              onNewChapterInVolume={handleNewChapterInVolume}
              onNewSettingDoc={() => setShowNewSettingModal(true)}
              onCycleTheme={handleCycleTheme}
              onCloseMobileDrawer={() => setMobileDrawerOpen(false)}
            />
          </div>
        </div>
      )}

      {/* 创作管理弹窗 */}
      {showNewVolumeModal && (
        <NewVolumeModal
          suggestedName={suggestNextVolumeName(volumes)}
          onClose={() => setShowNewVolumeModal(false)}
          onSubmit={handleCreateVolume}
        />
      )}

      {showNewChapterModal && (
        <NewChapterModal
          volumeDir={selectedVolume}
          suggestedNumber={nextSuggestedChapterNum}
          onClose={() => setShowNewChapterModal(false)}
          onSubmit={handleManualAddChapter}
        />
      )}

      {showNewCharacterModal && (
        <NewCharacterModal
          onClose={() => setShowNewCharacterModal(false)}
          onSubmit={handleAddCharacter}
        />
      )}

      {showNewSettingModal && (
        <NewSettingDocModal
          onClose={() => setShowNewSettingModal(false)}
          onSubmit={handleAddSettingDoc}
        />
      )}

      {renameTarget && (
        <RenameModal
          title={renameTarget.kind === 'chapter' ? `修改第 ${renameTarget.chapterNumber} 章名称` : '重命名文档'}
          subtitle={
            renameTarget.kind === 'chapter'
              ? '将同步更新章节细纲标题与正文 .md 文件名及首行标题'
              : `当前路径：${renameTarget.filePath}（将保留所在目录与 .md 后缀）`
          }
          label={renameTarget.kind === 'chapter' ? '新章节标题' : '新文件名（无需输入 .md）'}
          initialValue={
            renameTarget.kind === 'chapter'
              ? renameTarget.currentTitle
              : (renameTarget.filePath.split('/').pop() || '').replace(/\.md$/i, '')
          }
          placeholder="输入新的名称..."
          onClose={() => setRenameTarget(null)}
          onSubmit={handleConfirmRename}
        />
      )}
    </div>
  );
}
