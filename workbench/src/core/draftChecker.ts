import type { DraftCheckReport } from './types';

export const BANNED_PATTERNS = [
  '空气仿佛凝固',
  '嘴角勾起',
  '不易察觉的弧度',
  '眼底闪过',
  '一丝复杂',
  '明白了青春',
  '或许这就是成长',
  '莫名的情绪',
  '众所周知',
  '值得一提的是',
] as const;

/**
 * 与 .agents/skills/light-novel-romcom-writer/scripts/check_draft.ps1 保持一致的确定性质量门。
 */
export function checkDraftText(
  raw: string,
  options: { minChars?: number; maxChars?: number; maxParagraphChars?: number } = {},
): DraftCheckReport {
  const minChars = options.minChars ?? 3000;
  const maxChars = options.maxChars ?? 4000;
  const maxParagraphChars = options.maxParagraphChars ?? 220;

  const cleanText = raw
    .replace(/^[#>*\-\s]+/gm, '')
    .replace(/\s+/g, '');
  const totalChars = cleanText.length;

  const dialogueMatches = raw.match(/“[^”]*”|「[^」]*」/g) ?? [];
  let dialogueChars = 0;
  for (const m of dialogueMatches) {
    dialogueChars += m.replace(/\s+/g, '').length;
  }
  const dialogueRatio = totalChars > 0 ? Number(((dialogueChars / totalChars) * 100).toFixed(1)) : 0;

  const lines = raw.split(/\r?\n/);
  const bannedHits: DraftCheckReport['bannedHits'] = [];
  const longParagraphs: DraftCheckReport['longParagraphs'] = [];

  lines.forEach((lineText, index) => {
    const lineNum = index + 1;
    for (const pattern of BANNED_PATTERNS) {
      if (lineText.includes(pattern)) {
        bannedHits.push({ line: lineNum, pattern, text: lineText.trim() });
      }
    }

    const trimmed = lineText.trim();
    if (!trimmed) return;
    if (/^(#|---|\*|\d+\.)/.test(trimmed)) return;
    const len = trimmed.replace(/\s+/g, '').length;
    if (len > maxParagraphChars && !/^[“「]/.test(trimmed)) {
      longParagraphs.push({
        line: lineNum,
        length: len,
        preview: trimmed.slice(0, 36) + (trimmed.length > 36 ? '...' : ''),
      });
    }
  });

  return {
    totalChars,
    inTargetRange: totalChars >= minChars && totalChars <= maxChars,
    dialogueChars,
    dialogueRatio,
    dialogueRatioOk: dialogueRatio >= 35 && dialogueRatio <= 65,
    bannedHits,
    longParagraphs,
  };
}

function isDialogueLine(line: string): boolean {
  if (!line) return false;
  return line.startsWith('「') || line.startsWith('『');
}

/**
 * 轻小说一键齐整排版（与 format_novel.ps1 规则完全一致）：
 * - 清理行首/行尾多余空白（含全角空格）与多余空行；
 * - 每段之间严格空隔一行；
 * - 连续对话（「」或『』开头）之间不空行。
 */
export function formatNovelText(raw: string): {
  text: string;
  paragraphs: number;
  lines: number;
} {
  const paras: string[] = [];
  for (const ln of raw.split(/\r?\n/)) {
    const trimmed = ln.replace(/^[\s\u3000]+|[\s\u3000]+$/g, '');
    if (trimmed.length > 0) {
      paras.push(trimmed);
    }
  }

  if (paras.length === 0) {
    return { text: '', paragraphs: 0, lines: 0 };
  }

  const out: string[] = [];
  for (let i = 0; i < paras.length; i += 1) {
    const curr = paras[i];
    if (i > 0) {
      const prev = paras[i - 1];
      const bothDialogue = isDialogueLine(prev) && isDialogueLine(curr);
      if (!bothDialogue) {
        out.push('');
      }
    }
    out.push(curr);
  }

  return {
    text: `${out.join('\n')}\n`,
    paragraphs: paras.length,
    lines: out.length,
  };
}

/**
 * 清理从 Gemini 网页端复制回来的正文（剥离代码块围栏并自动按规范齐整排版）。
 */
export function cleanImportedChapterText(raw: string): string {
  let text = raw.trim();
  const fenceMatch = text.match(/^```(?:markdown|md|txt)?\s*\n([\s\S]*?)\n```$/i);
  if (fenceMatch) {
    text = fenceMatch[1].trim();
  }
  return formatNovelText(text).text;
}
