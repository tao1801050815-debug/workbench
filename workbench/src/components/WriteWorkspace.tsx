import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  AlignLeft,
  CheckCircle2,
  ListChecks,
  PanelRight,
  Pencil,
  Save,
  Type,
  Users,
  X,
} from 'lucide-react';
import { formatNovelText } from '../core/draftChecker';
import type {
  ChapterOutlineItem,
  CharacterCard,
  DraftCheckReport,
  WorkspaceFile,
  WorkspaceFileMeta,
} from '../core/types';

type DrawerTab = 'check' | 'outline' | 'characters';
type FontStyle = 'sans' | 'serif';
type FontSize = 'sm' | 'base' | 'lg';

const PUNCTUATIONS = ['「', '」', '“', '”', '……', '——', '—', '？', '！'];
const TYPO_STORAGE_KEY = 'survivor_editor_typo_v1';

interface EditorTypo {
  font: FontStyle;
  size: FontSize;
}

function loadTypo(): EditorTypo {
  try {
    const raw = localStorage.getItem(TYPO_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<EditorTypo>;
      return {
        font: parsed.font === 'serif' ? 'serif' : 'sans',
        size: parsed.size === 'sm' || parsed.size === 'lg' ? parsed.size : 'base',
      };
    }
  } catch {
    // ignore
  }
  return { font: 'sans', size: 'base' };
}

interface WriteWorkspaceProps {
  editingFile: WorkspaceFile | null;
  editorContent: string;
  dirty: boolean;
  saveTip: string;
  fileMetas: WorkspaceFileMeta[];
  draftReport: DraftCheckReport | null;
  chapters: ChapterOutlineItem[];
  characters: CharacterCard[];
  onContentChange: (next: string) => void;
  onOpenFile: (path: string) => void;
  onSave: () => Promise<void>;
  onRequestRename: (filePath: string) => void;
}

export const WriteWorkspace: React.FC<WriteWorkspaceProps> = React.memo(({
  editingFile,
  editorContent,
  dirty,
  saveTip,
  fileMetas,
  draftReport,
  chapters,
  characters,
  onContentChange,
  onOpenFile,
  onSave,
  onRequestRename,
}) => {
  const editorRef = useRef<HTMLTextAreaElement | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>('check');
  const [showTypoMenu, setShowTypoMenu] = useState(false);
  const [typo, setTypo] = useState<EditorTypo>(loadTypo);
  const [formatTip, setFormatTip] = useState('');

  useEffect(() => {
    try {
      localStorage.setItem(TYPO_STORAGE_KEY, JSON.stringify(typo));
    } catch {
      // ignore
    }
  }, [typo]);

  // Ctrl+S / Cmd+S 快捷键保存
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (editingFile) onSave();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editingFile, onSave]);

  const insertPunctuation = (p: string) => {
    const el = editorRef.current;
    if (!el) {
      onContentChange(editorContent + p);
      return;
    }
    const prevScrollTop = el.scrollTop;
    const start = el.selectionStart ?? editorContent.length;
    const end = el.selectionEnd ?? start;
    const next = editorContent.slice(0, start) + p + editorContent.slice(end);
    const cursor = start + p.length;
    onContentChange(next);
    requestAnimationFrame(() => {
      el.focus({ preventScroll: true });
      el.setSelectionRange(cursor, cursor);
      el.scrollTop = prevScrollTop;
    });
  };

  const handleFormatContent = () => {
    if (!editorContent.trim()) return;
    const el = editorRef.current;
    const prevScrollTop = el?.scrollTop ?? 0;
    const { text, paragraphs, lines } = formatNovelText(editorContent);
    if (text !== editorContent) {
      onContentChange(text);
    }
    setFormatTip(`已齐整（${paragraphs}段/${lines}行）`);
    setTimeout(() => setFormatTip(''), 2400);
    if (el) {
      requestAnimationFrame(() => {
        el.scrollTop = prevScrollTop;
      });
    }
  };

  const fontSizeClass =
    typo.size === 'sm'
      ? 'text-[14px] leading-7'
      : typo.size === 'lg'
        ? 'text-[18px] leading-9'
        : 'text-[16px] leading-8';

  const warningCount = (draftReport?.bannedHits.length ?? 0) + (draftReport?.longParagraphs.length ?? 0);

  // 自动识别当前正在写的章节号，用于在细纲抽屉中高亮
  const activeChapterNum = editingFile?.name.match(/第(\d+)章/)?.[1]
    ? Number(editingFile.name.match(/第(\d+)章/)?.[1])
    : null;

  const drawerContent = (
    <div className="flex flex-col h-full bg-sidebar text-ink">
      {/* 抽屉顶部 3 合 1 切换 */}
      <div className="px-3 py-2.5 border-b border-ink/[0.07] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1 bg-ink/[0.05] p-0.5 rounded-lg">
          <button
            type="button"
            onClick={() => setDrawerTab('check')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition ${
              drawerTab === 'check' ? 'bg-surface text-ink shadow-sm' : 'text-ink/60 hover:text-ink'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>体检</span>
          </button>
          <button
            type="button"
            onClick={() => setDrawerTab('outline')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition ${
              drawerTab === 'outline' ? 'bg-surface text-ink shadow-sm' : 'text-ink/60 hover:text-ink'
            }`}
          >
            <ListChecks className="w-3.5 h-3.5" />
            <span>细纲</span>
          </button>
          <button
            type="button"
            onClick={() => setDrawerTab('characters')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition ${
              drawerTab === 'characters' ? 'bg-surface text-ink shadow-sm' : 'text-ink/60 hover:text-ink'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>人物</span>
          </button>
        </div>
        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          className="rounded-lg p-1 text-ink/50 hover:bg-ink/[0.06] hover:text-ink"
          aria-label="收起侧栏"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* 抽屉滚动内容 */}
      <div className="flex-1 min-h-0 overflow-y-auto ios-scroll p-3.5 space-y-4">
        {drawerTab === 'check' && draftReport && (
          <>
            <div className="space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-ink/65">有效字数（目标 3000~4000）</span>
                <span className={`font-bold ${draftReport.inTargetRange ? 'text-emerald-600 dark:text-emerald-400' : 'text-ink'}`}>
                  {draftReport.totalChars} 字
                </span>
              </div>
              <div className="w-full h-1.5 bg-ink/10 rounded-full overflow-hidden">
                <div
                  className="h-full bg-sea transition-all"
                  style={{ width: `${Math.min(100, (draftReport.totalChars / 4000) * 100)}%` }}
                />
              </div>
            </div>

            <div className="flex justify-between text-xs py-2 border-y border-ink/[0.07]">
              <span className="text-ink/65">对话占比（建议 35%~65%）</span>
              <span className={`font-bold ${draftReport.dialogueRatioOk ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                {draftReport.dialogueRatio}%
              </span>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold text-ink/80">
                禁用 AI 套话（{draftReport.bannedHits.length} 处）
              </div>
              {draftReport.bannedHits.length === 0 ? (
                <p className="text-xs text-emerald-700 dark:text-emerald-400">干干净净，无禁用翻译腔。</p>
              ) : (
                <ul className="space-y-1.5">
                  {draftReport.bannedHits.map((hit, idx) => (
                    <li key={idx} className="text-[11px] bg-accent/10 text-accent rounded-lg p-2">
                      第 {hit.line} 行命中「{hit.pattern}」
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="space-y-2 pt-2 border-t border-ink/[0.07]">
              <div className="text-xs font-semibold text-ink/80">
                超长纯叙述段（{draftReport.longParagraphs.length} 处）
              </div>
              {draftReport.longParagraphs.length === 0 ? (
                <p className="text-xs text-ink/50">段落呼吸感良好（均 ≤ 220 字）。</p>
              ) : (
                <ul className="space-y-1.5">
                  {draftReport.longParagraphs.map((p, idx) => (
                    <li
                      key={idx}
                      className="text-[11px] bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 rounded-lg p-2"
                    >
                      第 {p.line} 行（{p.length}字）：{p.preview}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}

        {drawerTab === 'outline' && (
          <div className="space-y-2.5">
            {chapters.length === 0 ? (
              <p className="text-xs text-ink/50">当前卷暂无分章细纲。</p>
            ) : (
              chapters.map((ch) => {
                const isCurrent = activeChapterNum === ch.chapterNumber;
                return (
                  <div
                    key={ch.chapterNumber}
                    className={`rounded-lg p-3 space-y-1.5 text-xs ${
                      isCurrent
                        ? 'bg-sea/10 ring-1 ring-sea/30'
                        : 'bg-surface/70 border border-ink/[0.06]'
                    }`}
                  >
                    <div className="font-semibold text-ink flex items-center justify-between gap-1">
                      <span>
                        第 {ch.chapterNumber} 章：{ch.title}
                      </span>
                      {isCurrent && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-sea text-white shrink-0">
                          当前
                        </span>
                      )}
                    </div>
                    {ch.mainEvent && <p className="text-ink/75 leading-relaxed">{ch.mainEvent}</p>}
                    {ch.relationChange && (
                      <p className="text-[11px] text-ink/60">关系：{ch.relationChange}</p>
                    )}
                    {ch.hook && <p className="text-[11px] text-accent/90">钩子：{ch.hook}</p>}
                  </div>
                );
              })
            )}
          </div>
        )}

        {drawerTab === 'characters' && (
          <div className="space-y-2.5">
            {characters.length === 0 ? (
              <p className="text-xs text-ink/50">尚未解析到人物卡。</p>
            ) : (
              characters.map((c) => (
                <div
                  key={c.id}
                  className="rounded-lg bg-surface/80 border border-ink/[0.06] p-3 space-y-1.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sea">{c.name}</span>
                    <span className="text-[10px] text-ink/55">{c.role}</span>
                  </div>
                  {c.coreContrast && (
                    <p className="text-[11px] text-ink/75 leading-relaxed">{c.coreContrast}</p>
                  )}
                  {c.knowledgeBoundary && (
                    <p className="text-[11px] text-accent bg-accent/8 rounded px-2 py-1 leading-relaxed">
                      {c.knowledgeBoundary}
                    </p>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="h-full flex overflow-hidden bg-paper relative">
      {/* 左侧主沉浸编辑列 */}
      <div className="flex-1 min-w-0 flex flex-col h-full">
        {/* 极简顶部工具栏 */}
        <div className="px-3 sm:px-5 py-2 border-b border-ink/[0.07] flex items-center justify-between gap-2 bg-paper shrink-0">
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            <select
              value={editingFile?.path ?? ''}
              onChange={(e) => e.target.value && onOpenFile(e.target.value)}
              className="rounded-md bg-transparent hover:bg-ink/[0.05] px-2 py-1 text-xs sm:text-sm font-medium text-ink max-w-[190px] sm:max-w-sm truncate focus:outline-none cursor-pointer"
            >
              <option value="" disabled>
                选择要编辑的文档...
              </option>
              {fileMetas.map((f) => (
                <option key={f.path} value={f.path}>
                  {f.path}
                </option>
              ))}
            </select>
            {editingFile && (
              <button
                type="button"
                onClick={() => onRequestRename(editingFile.path)}
                title="重命名当前文档"
                className="rounded-md p-1 text-ink/45 hover:bg-ink/[0.06] hover:text-ink shrink-0"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
            )}
            {dirty && <span className="w-2 h-2 rounded-full bg-accent shrink-0" title="有未保存修改" />}
            {(formatTip || saveTip) && (
              <span className="text-xs text-sea font-medium shrink-0">{formatTip || saveTip}</span>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0 relative">
            {/* 一键齐整排版按钮 */}
            <button
              type="button"
              disabled={!editorContent.trim()}
              onMouseDown={(e) => e.preventDefault()}
              onClick={handleFormatContent}
              title="一键齐整格式：段间空一行、连续对话不空行、清理多余空白"
              className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs text-ink/70 hover:bg-ink/[0.06] hover:text-ink disabled:opacity-35 transition"
            >
              <AlignLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">齐整排版</span>
            </button>

            {/* 排版微调按钮 */}
            <button
              type="button"
              onClick={() => setShowTypoMenu((v) => !v)}
              title="排版与字体设置"
              className={`rounded-md p-1.5 text-xs transition ${
                showTypoMenu ? 'bg-ink/10 text-ink' : 'text-ink/55 hover:bg-ink/[0.06] hover:text-ink'
              }`}
            >
              <Type className="w-4 h-4" />
            </button>

            {showTypoMenu && (
              <div className="absolute right-0 top-9 z-30 w-52 rounded-xl border border-ink/10 bg-surface p-3 shadow-lg space-y-3">
                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium text-ink/55">正文字体</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setTypo((t) => ({ ...t, font: 'sans' }))}
                      className={`rounded-lg py-1.5 text-xs font-medium border transition ${
                        typo.font === 'sans'
                          ? 'bg-sea text-white border-sea'
                          : 'bg-paper text-ink/75 border-ink/10'
                      }`}
                    >
                      无衬线黑体
                    </button>
                    <button
                      type="button"
                      onClick={() => setTypo((t) => ({ ...t, font: 'serif' }))}
                      className={`rounded-lg py-1.5 text-xs font-medium font-serif-novel border transition ${
                        typo.font === 'serif'
                          ? 'bg-sea text-white border-sea'
                          : 'bg-paper text-ink/75 border-ink/10'
                      }`}
                    >
                      书稿宋体
                    </button>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium text-ink/55">字号大小</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        ['sm', '小'],
                        ['base', '中'],
                        ['lg', '大'],
                      ] as const
                    ).map(([sz, label]) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => setTypo((t) => ({ ...t, size: sz }))}
                        className={`rounded-lg py-1 text-xs font-medium border transition ${
                          typo.size === sz
                            ? 'bg-sea text-white border-sea'
                            : 'bg-paper text-ink/75 border-ink/10'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            <button
              type="button"
              disabled={!editingFile}
              onClick={onSave}
              className="inline-flex items-center gap-1 rounded-md bg-sea px-2.5 py-1.5 text-xs font-medium text-white hover:bg-sea/90 disabled:opacity-40"
            >
              <Save className="w-3.5 h-3.5" />
              <span>保存</span>
            </button>

            <button
              type="button"
              onClick={() => setDrawerOpen((v) => !v)}
              title="切换右侧速查抽屉（体检 / 细纲 / 人物）"
              className={`rounded-md p-1.5 transition ${
                drawerOpen
                  ? 'bg-sea/15 text-sea'
                  : 'text-ink/55 hover:bg-ink/[0.06] hover:text-ink'
              }`}
            >
              <PanelRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 全宽居中沉浸式正文编辑区（由 textarea 单独承担纵向滚动，避免嵌套滚动引发跳底） */}
        <div
          className="flex-1 min-h-0 overflow-hidden"
          onClick={() => showTypoMenu && setShowTypoMenu(false)}
        >
          <div className="max-w-3xl mx-auto h-full flex flex-col">
            <textarea
              ref={editorRef}
              value={editorContent}
              onChange={(e) => onContentChange(e.target.value)}
              placeholder="在此沉浸写作，或点击右下角状态胶囊随时核对细纲、人物卡与质量体检..."
              className={`flex-1 h-full w-full overflow-y-auto ios-scroll bg-transparent px-4 sm:px-8 py-4 sm:py-6 text-ink placeholder:text-ink/35 resize-none focus:outline-none ${fontSizeClass} ${
                typo.font === 'serif' ? 'font-serif-novel' : ''
              }`}
            />
          </div>
        </div>

        {/* 底部极简快捷标点 + 实时状态胶囊 */}
        <div className="px-3 sm:px-5 py-1.5 border-t border-ink/[0.07] bg-paper flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1 overflow-x-auto ios-scroll-x min-w-0">
            {PUNCTUATIONS.map((p) => (
              <button
                key={p}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => insertPunctuation(p)}
                className="px-2 py-0.5 rounded text-xs text-ink/70 hover:bg-ink/[0.07] hover:text-ink shrink-0"
              >
                {p}
              </button>
            ))}
          </div>

          {draftReport && (
            <button
              type="button"
              onClick={() => {
                setDrawerTab('check');
                setDrawerOpen((v) => !v);
              }}
              className="shrink-0 inline-flex items-center gap-2 rounded-full bg-ink/[0.06] hover:bg-ink/[0.1] px-2.5 py-1 text-[11px] font-medium text-ink/80 transition"
              title="点击展开质量体检 / 细纲 / 人物抽屉"
            >
              <span>{draftReport.totalChars} 字</span>
              <span className="text-ink/30">·</span>
              <span>对话 {draftReport.dialogueRatio}%</span>
              {warningCount === 0 ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <span className="inline-flex items-center gap-0.5 text-accent">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  {warningCount}
                </span>
              )}
            </button>
          )}
        </div>
      </div>

      {/* PC 端右侧平滑嵌入抽屉 */}
      {drawerOpen && (
        <aside className="hidden lg:block w-80 shrink-0 border-l border-ink/[0.08] h-full">
          {drawerContent}
        </aside>
      )}

      {/* 移动端 / 窄屏 右侧浮层抽屉 */}
      {drawerOpen && (
        <div
          className="lg:hidden fixed inset-0 z-40 flex justify-end bg-black/40"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawerOpen(false);
          }}
        >
          <div className="w-[86vw] max-w-sm h-full shadow-2xl safe-pt safe-pb bg-sidebar">
            {drawerContent}
          </div>
        </div>
      )}
    </div>
  );
});
