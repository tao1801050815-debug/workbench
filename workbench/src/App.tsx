import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  FileEdit,
  ListChecks,
  Monitor,
  Moon,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Sun,
  Users,
} from 'lucide-react';
import type { ChapterOutlineItem, CharacterCard, SyncConfig, WorkspaceFile, WorkspaceFileMeta } from './core/types';
import { checkDraftText } from './core/draftChecker';
import { parseChaptersFromOutline, parseCharactersFromMasterBible } from './core/promptBuilder';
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
import { PromptPanel } from './components/PromptPanel';
import { SyncPanel } from './components/SyncPanel';

type TabKey = 'settings' | 'outline' | 'write' | 'prompt' | 'sync';

const PUNCTUATIONS = ['「', '」', '“', '”', '……', '——', '—', '？', '！'];

export default function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('outline');
  const [storageMode, setStorageMode] = useState<'pc-disk' | 'mobile-offline'>('pc-disk');
  const [fileMetas, setFileMetas] = useState<WorkspaceFileMeta[]>([]);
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

  const editorRef = useRef<HTMLTextAreaElement | null>(null);
  const mainRef = useRef<HTMLElement | null>(null);
  const editingPathRef = useRef<string | null>(null);
  editingPathRef.current = editingFile?.path ?? null;

  const refreshWorkspace = useCallback(async () => {
    const { mode, files } = await workspaceStorage.listFiles();
    setStorageMode(mode);
    setFileMetas(files);

    const bibleMeta = files.find((f) => f.path === '设定/总设定集.md');
    const volMeta = files.find((f) => f.path === '第一卷/卷纲.md');
    const chapMeta = files.find((f) => f.path.startsWith('第一卷/细纲_'));
    const firstChapter = !editingPathRef.current
      ? files.find((f) => f.category === 'chapter')
      : undefined;

    const [bibleFile, volFile, chapFile, firstChapFile] = await Promise.all([
      bibleMeta ? workspaceStorage.readFile(bibleMeta.path) : Promise.resolve(null),
      volMeta ? workspaceStorage.readFile(volMeta.path) : Promise.resolve(null),
      chapMeta ? workspaceStorage.readFile(chapMeta.path) : Promise.resolve(null),
      firstChapter ? workspaceStorage.readFile(firstChapter.path) : Promise.resolve(null),
    ]);

    if (bibleFile) setMasterBible(bibleFile);
    if (volFile) setVolumeOutline(volFile);
    if (chapFile) setChapterOutlineFile(chapFile);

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

  const characters: CharacterCard[] = useMemo(
    () => (masterBible ? parseCharactersFromMasterBible(masterBible.content) : []),
    [masterBible],
  );

  const chapters: ChapterOutlineItem[] = useMemo(
    () => (chapterOutlineFile ? parseChaptersFromOutline(chapterOutlineFile.content) : []),
    [chapterOutlineFile],
  );

  const chapterFiles = useMemo(
    () => fileMetas.filter((f) => f.category === 'chapter'),
    [fileMetas],
  );

  const deferredEditorContent = useDeferredValue(editorContent);
  const draftReport = useMemo(
    () => (activeTab === 'write' ? checkDraftText(deferredEditorContent) : null),
    [activeTab, deferredEditorContent],
  );

  const handleOpenFile = async (filePath: string) => {
    const file = await workspaceStorage.readFile(filePath);
    if (!file) return;
    setEditingFile(file);
    setEditorContent(file.content);
    setDirty(false);
    setActiveTab('write');
  };

  const currentVolumeDir = useMemo(() => {
    const sourcePath = chapterOutlineFile?.path || volumeOutline?.path || '第一卷/卷纲.md';
    const firstSegment = sourcePath.split('/')[0];
    return /^第[一二三四五六七八九十\d]+卷$/.test(firstSegment) ? firstSegment : '第一卷';
  }, [chapterOutlineFile, volumeOutline]);

  const buildChapterFilePath = useCallback(
    (num: number, title: string) => {
      const padded = String(num).padStart(2, '0');
      const safeTitle = title.replace(/[\\/:*?"<>|]/g, '').slice(0, 24) || '未命名';
      return `${currentVolumeDir}/正文/第${padded}章_${safeTitle}.md`;
    },
    [currentVolumeDir],
  );

  const handleCreateChapter = async (num: number, title: string) => {
    const targetPath = buildChapterFilePath(num, title);
    const initial = `# 第 ${num} 章：${title}\n\n`;
    const saved = await workspaceStorage.writeFile(targetPath, initial);
    setEditingFile(saved);
    setEditorContent(saved.content);
    setDirty(false);
    await refreshWorkspace();
    setActiveTab('write');
  };

  const handleSaveCurrent = async () => {
    if (!editingFile) return;
    const saved = await workspaceStorage.writeFile(editingFile.path, editorContent);
    setEditingFile(saved);
    setDirty(false);
    setSaveTip('已保存');
    await refreshWorkspace();
    setTimeout(() => setSaveTip(''), 2000);
  };

  const insertPunctuation = (p: string) => {
    const el = editorRef.current;
    if (!el) {
      setEditorContent((prev) => prev + p);
      setDirty(true);
      return;
    }
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const next = editorContent.slice(0, start) + p + editorContent.slice(end);
    setEditorContent(next);
    setDirty(true);
    requestAnimationFrame(() => {
      el.focus();
      const cursor = start + p.length;
      el.setSelectionRange(cursor, cursor);
    });
  };

  const navItems: Array<{ key: TabKey; label: string; icon: React.ReactNode }> = [
    { key: 'settings', label: '设定', icon: <Users className="w-4 h-4" /> },
    { key: 'outline', label: '大纲', icon: <ListChecks className="w-4 h-4" /> },
    { key: 'write', label: '写作', icon: <FileEdit className="w-4 h-4" /> },
    { key: 'prompt', label: '打包', icon: <Sparkles className="w-4 h-4" /> },
    { key: 'sync', label: '同步', icon: <RefreshCw className="w-4 h-4" /> },
  ];

  return (
    <div className="h-full flex flex-col md:flex-row bg-paper text-ink overflow-hidden">
      {/* PC 左侧边栏 */}
      <aside className="hidden md:flex md:w-60 flex-col border-r border-ink/10 bg-surface shrink-0">
        <div className="p-4 border-b border-ink/10">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sea font-bold text-base min-w-0">
              <BookOpen className="w-5 h-5 text-accent shrink-0" />
              <span className="truncate">幸存者工作台</span>
            </div>
            <button
              type="button"
              onClick={handleCycleTheme}
              title={`切换外观主题（当前：${getThemeModeLabel(themeMode)}）`}
              className="inline-flex items-center gap-1 rounded-lg border border-ink/15 bg-paper px-2 py-1 text-[11px] font-medium text-ink/75 hover:border-sea shrink-0"
            >
              {themeIcon}
              <span>{getThemeModeLabel(themeMode)}</span>
            </button>
          </div>
          <p className="text-[11px] text-ink/55 mt-1 truncate">《反正恋爱喜剧里没有幸存者》</p>
        </div>

        <nav className="p-2 space-y-1">
          {navItems.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => handleTabChange(item.key)}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition ${
                activeTab === item.key
                  ? 'bg-sea text-white'
                  : 'text-ink/75 hover:bg-paper'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        <div className="mt-2 px-3 py-2 border-t border-ink/10 flex-1 overflow-y-auto">
          <div className="text-[11px] font-semibold text-ink/50 uppercase tracking-wider mb-2">
            工作区文件 ({fileMetas.length})
          </div>
          <div className="space-y-1">
            {fileMetas.map((f) => (
              <button
                key={f.path}
                type="button"
                onClick={() => handleOpenFile(f.path)}
                className={`w-full text-left px-2 py-1.5 rounded text-xs truncate transition ${
                  editingFile?.path === f.path && activeTab === 'write'
                    ? 'bg-accent/10 text-accent font-medium'
                    : 'text-ink/70 hover:bg-paper'
                }`}
                title={f.path}
              >
                {f.path}
              </button>
            ))}
          </div>
        </div>
      </aside>

      {/* 手机端顶部栏 */}
      <header className="md:hidden flex items-center justify-between px-4 pb-2.5 safe-pt bg-surface border-b border-ink/10 shrink-0">
        <div className="flex items-center gap-2 font-bold text-sm text-sea">
          <BookOpen className="w-4 h-4 text-accent" />
          <span>幸存者工作台</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleCycleTheme}
            className="inline-flex items-center gap-1 rounded-full bg-paper border border-ink/10 px-2.5 py-1 text-[11px] font-medium text-ink/75"
          >
            {themeIcon}
            <span>{getThemeModeLabel(themeMode)}</span>
          </button>
          <span className="text-[11px] px-2 py-0.5 rounded-full bg-paper border border-ink/10 text-ink/70">
            {storageMode === 'pc-disk' ? 'PC直连' : '离线/同步'}
          </span>
        </div>
      </header>

      {/* 主内容区 */}
      <main ref={mainRef} className="flex-1 min-h-0 overflow-y-auto ios-scroll p-4 md:p-6">
        {fileMetas.length === 0 && activeTab !== 'sync' && (
          <div className="mb-5 rounded-xl border border-accent/30 bg-accent/5 p-4 text-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div>
              <p className="font-semibold text-accent">当前端尚无本地小说文件</p>
              <p className="text-xs text-ink/70 mt-0.5">
                如果你是在手机端首次打开，请先去「同步」页面通过局域网 WiFi 或 GitHub 拉取工作区设定与细纲。
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('sync')}
              className="shrink-0 rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-white"
            >
              前往同步
            </button>
          </div>
        )}

        {/* 1. 设定 & 人物书 */}
        {activeTab === 'settings' && (
          <div className="space-y-5 max-w-4xl mx-auto pb-12">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold text-ink">设定集与人物书</h2>
                <p className="text-sm text-ink/60 mt-0.5">自动解析自 设定/总设定集.md（含知情边界与反差内核）</p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowRawBible((v) => !v)}
                  className="rounded-lg border border-ink/15 bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:bg-paper"
                >
                  {showRawBible ? '切换人物卡视图' : '查看/编辑源码'}
                </button>
              </div>
            </div>

            {showRawBible && masterBible ? (
              <div className="bg-surface rounded-xl border border-ink/10 p-4 space-y-3">
                <div className="flex justify-between items-center">
                  <span className="text-xs font-mono text-ink/60">{masterBible.path}</span>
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
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {characters.map((c) => (
                  <article
                    key={c.id}
                    className="ios-card rounded-xl border border-ink/10 bg-surface p-4 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-bold text-base text-sea">{c.name}</h3>
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-paper border border-ink/10 text-ink/70">
                        {c.role}
                      </span>
                    </div>
                    {c.classInfo && <p className="text-xs text-ink/80">{c.classInfo}</p>}
                    {c.appearance && <p className="text-xs text-ink/70">{c.appearance}</p>}
                    {c.coreContrast && (
                      <div className="text-xs bg-paper rounded-lg p-2.5 text-ink/85 leading-relaxed">
                        {c.coreContrast}
                      </div>
                    )}
                    {c.knowledgeBoundary && (
                      <p className="text-xs text-accent bg-accent/5 rounded-lg p-2 border border-accent/15">
                        {c.knowledgeBoundary}
                      </p>
                    )}
                  </article>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 2. 卷纲 & 细纲看板 */}
        {activeTab === 'outline' && (
          <div className="space-y-6 max-w-4xl mx-auto pb-12">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold text-ink">第一卷 · 细纲看板</h2>
                <p className="text-sm text-ink/60 mt-0.5">
                  已规划 {chapters.length} 章，已完成正文 {chapterFiles.length} 篇
                </p>
              </div>
              {volumeOutline && (
                <button
                  type="button"
                  onClick={() => handleOpenFile(volumeOutline.path)}
                  className="rounded-lg border border-ink/15 bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:bg-paper"
                >
                  打开全卷总纲
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4">
              {chapters.map((ch) => {
                const padded = String(ch.chapterNumber).padStart(2, '0');
                const existing = chapterFiles.find((f) => f.path.includes(`第${padded}章`));
                return (
                  <div
                    key={ch.chapterNumber}
                    className="ios-card rounded-xl border border-ink/10 bg-surface p-4 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="font-bold text-base text-ink">
                          第 {ch.chapterNumber} 章：{ch.title}
                        </h3>
                        <p className="text-xs text-ink/55 mt-0.5">{ch.timeAndWords}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedPromptChapter(ch.chapterNumber);
                            setActiveTab('prompt');
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-accent/10 text-accent px-2.5 py-1.5 text-xs font-medium hover:bg-accent/20"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Gemini打包</span>
                        </button>
                        {existing ? (
                          <button
                            type="button"
                            onClick={() => handleOpenFile(existing.path)}
                            className="inline-flex items-center gap-1 rounded-lg bg-sea text-white px-2.5 py-1.5 text-xs font-medium"
                          >
                            <FileEdit className="w-3.5 h-3.5" />
                            <span>继续写正文</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleCreateChapter(ch.chapterNumber, ch.title)}
                            className="inline-flex items-center gap-1 rounded-lg border border-sea text-sea px-2.5 py-1.5 text-xs font-medium hover:bg-sea/5"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>新建正文</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {ch.mainEvent && (
                      <p className="text-xs text-ink/80">
                        <span className="font-semibold text-sea">主事件：</span>
                        {ch.mainEvent}
                      </p>
                    )}
                    {ch.relationChange && (
                      <p className="text-xs text-ink/75 bg-paper rounded p-2">
                        <span className="font-semibold">关系刻度：</span>
                        {ch.relationChange}
                      </p>
                    )}
                    {ch.hook && (
                      <p className="text-xs text-ink/60">
                        <span className="font-semibold">章末钩子：</span>
                        {ch.hook}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* 3. 正文编辑器 & 体检仪 */}
        {activeTab === 'write' && (
          <div className="max-w-5xl mx-auto h-full flex flex-col gap-3 pb-4">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-surface rounded-xl border border-ink/10 px-4 py-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <select
                  value={editingFile?.path ?? ''}
                  onChange={(e) => e.target.value && handleOpenFile(e.target.value)}
                  className="rounded-lg border border-ink/15 bg-paper px-2.5 py-1.5 text-xs font-medium max-w-[220px] sm:max-w-xs truncate"
                >
                  <option value="" disabled>
                    选择要编辑的文件...
                  </option>
                  {fileMetas.map((f) => (
                    <option key={f.path} value={f.path}>
                      {f.path}
                    </option>
                  ))}
                </select>
                {dirty && <span className="text-xs text-accent font-medium">● 未保存</span>}
                {saveTip && <span className="text-xs text-sea font-medium">{saveTip}</span>}
              </div>

              <button
                type="button"
                disabled={!editingFile}
                onClick={handleSaveCurrent}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sea px-3.5 py-1.5 text-xs font-medium text-white hover:bg-sea/90 disabled:opacity-40"
              >
                <Save className="w-3.5 h-3.5" />
                <span>保存</span>
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 flex-1 min-h-[420px]">
              {/* 编辑框 + 移动端快捷标点栏 */}
              <div className="lg:col-span-2 flex flex-col bg-surface rounded-xl border border-ink/10 overflow-hidden shadow-sm">
                <div className="flex items-center gap-1.5 px-3 py-2 bg-paper border-b border-ink/10 overflow-x-auto ios-scroll-x">
                  <span className="text-[11px] text-ink/50 shrink-0 mr-1">快捷标点：</span>
                  {PUNCTUATIONS.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => insertPunctuation(p)}
                      className="px-2.5 py-1 rounded bg-surface border border-ink/15 text-xs font-medium hover:border-sea shrink-0"
                    >
                      {p}
                    </button>
                  ))}
                </div>
                <textarea
                  ref={editorRef}
                  value={editorContent}
                  onChange={(e) => {
                    setEditorContent(e.target.value);
                    setDirty(true);
                  }}
                  placeholder="在此写作，或去「大纲 / 打包」页用 Gemini 网页端出稿后贴回来..."
                  className="flex-1 w-full p-4 bg-surface text-sm leading-7 text-ink placeholder:text-ink/40 resize-none focus:outline-none min-h-[340px]"
                />
              </div>

              {/* 实时轻小说质量门面板 */}
              {draftReport && (
              <aside className="bg-surface rounded-xl border border-ink/10 p-4 space-y-4 h-fit">
                <h3 className="text-sm font-bold text-ink flex items-center gap-1.5">
                  {draftReport.bannedHits.length === 0 ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-accent" />
                  )}
                  <span>轻小说质量门实时体检</span>
                </h3>

                <div className="space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-ink/70">有效字数（目标 3000~4000）</span>
                    <span className={`font-bold ${draftReport.inTargetRange ? 'text-emerald-600 dark:text-emerald-400' : 'text-ink'}`}>
                      {draftReport.totalChars} 字
                    </span>
                  </div>
                  <div className="w-full h-1.5 bg-paper rounded-full overflow-hidden">
                    <div
                      className="h-full bg-sea transition-all"
                      style={{ width: `${Math.min(100, (draftReport.totalChars / 4000) * 100)}%` }}
                    />
                  </div>
                </div>

                <div className="flex justify-between text-xs">
                  <span className="text-ink/70">对话占比（建议 35%~65%）</span>
                  <span className={`font-bold ${draftReport.dialogueRatioOk ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                    {draftReport.dialogueRatio}%
                  </span>
                </div>

                <div className="border-t border-ink/10 pt-3 space-y-2">
                  <div className="text-xs font-semibold text-ink/80">
                    禁用 AI 套话扫描（{draftReport.bannedHits.length} 处）
                  </div>
                  {draftReport.bannedHits.length === 0 ? (
                    <p className="text-xs text-emerald-700 dark:text-emerald-400">干干净净，无禁用翻译腔。</p>
                  ) : (
                    <ul className="space-y-1.5 max-h-40 overflow-y-auto">
                      {draftReport.bannedHits.map((hit, idx) => (
                        <li key={idx} className="text-[11px] bg-accent/10 text-accent rounded p-2">
                          第 {hit.line} 行命中「{hit.pattern}」
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="border-t border-ink/10 pt-3 space-y-1.5">
                  <div className="text-xs font-semibold text-ink/80">
                    超长纯叙述段警告（{draftReport.longParagraphs.length} 处）
                  </div>
                  {draftReport.longParagraphs.length === 0 ? (
                    <p className="text-xs text-ink/55">段落呼吸感良好（均 ≤ 220 字）。</p>
                  ) : (
                    <ul className="space-y-1 max-h-32 overflow-y-auto">
                      {draftReport.longParagraphs.map((p, idx) => (
                        <li key={idx} className="text-[11px] bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 rounded p-2">
                          第 {p.line} 行（{p.length}字）：{p.preview}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </aside>
              )}
            </div>
          </div>
        )}

        {/* 4. Gemini 网页端打包台 */}
        {activeTab === 'prompt' && (
          <PromptPanel
            characters={characters}
            chapters={chapters}
            selectedChapterNumber={selectedPromptChapter}
            previousChapterTail={editorContent}
            onSelectChapter={setSelectedPromptChapter}
            onImportChapter={async (num, title, cleanedText) => {
              const targetPath = buildChapterFilePath(num, title);
              const saved = await workspaceStorage.writeFile(targetPath, `# 第 ${num} 章：${title}\n\n${cleanedText}`);
              setEditingFile(saved);
              setEditorContent(saved.content);
              setDirty(false);
              await refreshWorkspace();
              setActiveTab('write');
            }}
          />
        )}

        {/* 5. 同步中心 */}
        {activeTab === 'sync' && (
          <SyncPanel
            config={syncConfig}
            storageMode={storageMode}
            onConfigChange={setSyncConfig}
            onSyncFinished={refreshWorkspace}
          />
        )}
      </main>

      {/* 手机端底部 Tab 导航（使用 Flex 固定布局，避免 iOS WKWebView fixed 重排卡顿） */}
      <nav className="md:hidden shrink-0 bg-surface border-t border-ink/10 flex justify-around pt-1.5 safe-pb z-20">
        {navItems.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => handleTabChange(item.key)}
            className={`flex flex-col items-center gap-0.5 px-3 py-1 text-[11px] font-medium ${
              activeTab === item.key ? 'text-accent' : 'text-ink/60'
            }`}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
