import React, { useMemo, useState } from 'react';
import { Clipboard } from '@capacitor/clipboard';
import { Check, Copy, FilePlus2, Sparkles } from 'lucide-react';
import type { ChapterOutlineItem, CharacterCard } from '../core/types';
import { buildGeminiWebPrompt } from '../core/promptBuilder';
import { cleanImportedChapterText } from '../core/draftChecker';

interface PromptPanelProps {
  characters: CharacterCard[];
  chapters: ChapterOutlineItem[];
  selectedChapterNumber: number;
  previousChapterTail: string;
  onSelectChapter: (num: number) => void;
  onImportChapter: (chapterNum: number, title: string, cleanedText: string) => Promise<void>;
}

export const PromptPanel: React.FC<PromptPanelProps> = React.memo(({
  characters,
  chapters,
  selectedChapterNumber,
  previousChapterTail,
  onSelectChapter,
  onImportChapter,
}) => {
  const [selectedCharIds, setSelectedCharIds] = useState<string[]>(() =>
    characters.slice(0, 3).map((c) => c.id),
  );
  const [extraNote, setExtraNote] = useState('');
  const [isFirstBeats, setIsFirstBeats] = useState(true);
  const [copied, setCopied] = useState(false);
  const [importText, setImportText] = useState('');
  const [importMsg, setImportMsg] = useState('');

  const activeChapter = useMemo(
    () => chapters.find((c) => c.chapterNumber === selectedChapterNumber) ?? chapters[0],
    [chapters, selectedChapterNumber],
  );

  const promptText = useMemo(() => {
    const selectedChars = characters.filter((c) => selectedCharIds.includes(c.id));
    return buildGeminiWebPrompt({
      chapterOutline: activeChapter,
      selectedCharacters: selectedChars,
      previousChapterTail,
      extraNote,
      isFirstBeats,
    });
  }, [activeChapter, characters, selectedCharIds, previousChapterTail, extraNote, isFirstBeats]);

  const toggleCharacter = (id: string) => {
    setSelectedCharIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleCopy = async () => {
    try {
      await Clipboard.write({ string: promptText });
    } catch {
      await navigator.clipboard.writeText(promptText);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleImport = async () => {
    if (!importText.trim() || !activeChapter) return;
    const cleaned = cleanImportedChapterText(importText);
    await onImportChapter(activeChapter.chapterNumber, activeChapter.title, cleaned);
    setImportText('');
    setImportMsg(`已保存第 ${activeChapter.chapterNumber} 章正文并自动跳转体检！`);
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto pb-6">
      <div>
        <h2 className="text-xl font-bold text-ink">Gemini 网页端协作打包台</h2>
        <p className="text-sm text-ink/60 mt-1">
          一键打包细纲、出场人物知情边界和文风红线，复制给 Gemini 网页端出稿后，直接贴回下方入库。
        </p>
      </div>

      <div className="rounded-xl border border-ink/10 bg-surface p-5 space-y-4 shadow-sm">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block">
            <span className="text-xs font-semibold text-ink/70">选择目标章节</span>
            <select
              value={activeChapter?.chapterNumber ?? 1}
              onChange={(e) => onSelectChapter(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-ink/15 bg-paper px-3 py-2 text-sm focus:border-sea focus:outline-none"
            >
              {chapters.map((c) => (
                <option key={c.chapterNumber} value={c.chapterNumber}>
                  第 {c.chapterNumber} 章：{c.title}
                </option>
              ))}
            </select>
          </label>

          <div className="flex items-end">
            <label className="inline-flex items-center gap-2 text-sm text-ink cursor-pointer select-none pb-2">
              <input
                type="checkbox"
                checked={isFirstBeats}
                onChange={(e) => setIsFirstBeats(e.target.checked)}
                className="rounded border-ink/30 text-accent focus:ring-accent"
              />
              <span>先让 Gemini 出 3 版开头挑声线（writing-beats 模式）</span>
            </label>
          </div>
        </div>

        <div>
          <span className="text-xs font-semibold text-ink/70 block mb-2">勾选本场出场人物（携带各自知情边界）</span>
          <div className="flex flex-wrap gap-2">
            {characters.map((c) => {
              const active = selectedCharIds.includes(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => toggleCharacter(c.id)}
                  className={`rounded-full px-3 py-1 text-xs font-medium border transition ${
                    active
                      ? 'bg-sea text-white border-sea'
                      : 'bg-paper text-ink/70 border-ink/15 hover:border-sea/50'
                  }`}
                >
                  {c.name}
                </button>
              );
            })}
          </div>
        </div>

        <label className="block">
          <span className="text-xs font-semibold text-ink/70">临时补充指令（可选）</span>
          <input
            type="text"
            placeholder="例如：这一段对话节奏再快一点，枫锤肩膀的动作写得更自然"
            value={extraNote}
            onChange={(e) => setExtraNote(e.target.value)}
            className="mt-1 w-full rounded-lg border border-ink/15 bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink/40 focus:border-sea focus:outline-none"
          />
        </label>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-ink/70 flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5 text-accent" />
              打包结果预览（共 {promptText.length} 字符）
            </span>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-1.5 text-xs font-medium text-white hover:bg-accent/90"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? '已复制到剪贴板' : '一键复制给 Gemini'}</span>
            </button>
          </div>
          <textarea
            readOnly
            value={promptText}
            rows={8}
            className="w-full rounded-lg border border-ink/10 bg-paper p-3 text-xs leading-relaxed text-ink/80 font-mono"
          />
        </div>
      </div>

      {/* 从 Gemini 贴回正文 */}
      <div className="rounded-xl border border-ink/10 bg-surface p-5 space-y-3 shadow-sm">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold text-ink">从 Gemini 网页端贴回正文入库</h3>
          {importMsg && <span className="text-xs font-medium text-sea">{importMsg}</span>}
        </div>
        <textarea
          value={importText}
          onChange={(e) => setImportText(e.target.value)}
          rows={7}
          placeholder="把 Gemini 网页端写好的正文粘贴到这里，点击下方按钮即可自动清洗并存为章节文件..."
          className="w-full rounded-lg border border-ink/15 bg-surface p-3 text-sm leading-relaxed text-ink placeholder:text-ink/40 focus:border-sea focus:outline-none"
        />
        <button
          type="button"
          disabled={!importText.trim()}
          onClick={handleImport}
          className="inline-flex items-center gap-2 rounded-lg bg-sea px-4 py-2 text-sm font-medium text-white hover:bg-sea/90 disabled:opacity-50"
        >
          <FilePlus2 className="w-4 h-4" />
          <span>保存为第 {activeChapter?.chapterNumber ?? 1} 章正文并体检</span>
        </button>
      </div>
    </div>
  );
});
