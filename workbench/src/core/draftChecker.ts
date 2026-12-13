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

/**
 * 清理从 Gemini 网页端复制回来的正文（剥离常见开场/收尾说明语或代码块围栏）。
 */
export function cleanImportedChapterText(raw: string): string {
  let text = raw.trim();
  // 如果整段被 ```markdown ... ``` 包裹，先剥掉围栏
  const fenceMatch = text.match(/^```(?:markdown|md|txt)?\s*\n([\s\S]*?)\n```$/i);
  if (fenceMatch) {
    text = fenceMatch[1].trim();
  }
  return text + '\n';
}
