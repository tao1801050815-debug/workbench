import type { ChapterOutlineItem, CharacterCard } from './types';

/**
 * 从总设定集.md 提取结构化人物卡。
 */
export function parseCharactersFromMasterBible(markdown: string): CharacterCard[] {
  const cards: CharacterCard[] = [];
  const sectionRegex = /^### \d+\.\s+(.+?)\n([\s\S]*?)(?=\n### \d+\.|\n---|\n## |$)/gm;
  let match: RegExpExecArray | null;

  while ((match = sectionRegex.exec(markdown)) !== null) {
    const header = match[1].trim();
    const body = match[2].trim();
    const [namePart, rolePart = '角色'] = header.split(/\s*——\s*/);

    const pickLine = (keywords: string[]): string => {
      for (const line of body.split(/\r?\n/)) {
        const clean = line.replace(/^\s*[\*\-]\s*/, '').trim();
        for (const kw of keywords) {
          if (clean.includes(kw)) {
            return clean.replace(/\*\*/g, '');
          }
        }
      }
      return '';
    };

    cards.push({
      id: namePart.replace(/\s+/g, ''),
      name: namePart.trim(),
      role: rolePart.trim(),
      classInfo: pickLine(['班级', '身份']),
      appearance: pickLine(['外貌', '外在']),
      coreContrast: pickLine(['核心反差', '底色', '性格', '防弹玻璃']),
      knowledgeBoundary: pickLine(['隐藏秘密', '隐藏真相', '关系节奏', '反差暗线', '初中黑历史']),
      relationshipScale: pickLine(['破壁', '情感困境', '互动']),
      rawSection: `### ${header}\n${body}`,
    });
  }
  return cards;
}

/**
 * 从分章细纲 markdown 中提取章节列表。
 */
export function parseChaptersFromOutline(markdown: string): ChapterOutlineItem[] {
  const items: ChapterOutlineItem[] = [];
  const chapterRegex = /^## 第\s*(\d+)\s*章[：:]\s*(.+?)\n([\s\S]*?)(?=\n## 第\s*\d+\s*章|\n## 附|$)/gm;
  let match: RegExpExecArray | null;

  while ((match = chapterRegex.exec(markdown)) !== null) {
    const chapterNumber = Number(match[1]);
    const title = match[2].trim();
    const body = match[3].trim();

    const pickField = (label: string): string => {
      const reg = new RegExp(`\\*\\*${label}\\*\\*[：:]\\s*(.+)`);
      const m = body.match(reg);
      return m ? m[1].trim() : '';
    };

    items.push({
      chapterNumber,
      title,
      timeAndWords: pickField('时间与预计字数'),
      mainEvent: pickField('本章主事件'),
      relationChange: pickField('关系刻度变化') || pickSectionText(body, '关系刻度变化'),
      hook: pickField('章末钩子'),
      rawBlock: `## 第 ${chapterNumber} 章：${title}\n${body}`,
    });
  }

  return items;
}

function pickSectionText(body: string, heading: string): string {
  const reg = new RegExp(`\\*\\*${heading}\\*\\*[：:]\\s*\\n([\\s\\S]*?)(?=\\n\\*\\s*\\*\\*|$)`);
  const m = body.match(reg);
  return m ? m[1].replace(/\n\s*\*\s*/g, '；').trim() : '';
}

export interface PromptBuildInput {
  chapterOutline?: ChapterOutlineItem;
  selectedCharacters: CharacterCard[];
  previousChapterTail?: string;
  extraNote?: string;
  isFirstBeats?: boolean;
}

/**
 * 生成可直接丢进 Gemini 网页端的完整上下文 Prompt。
 */
export function buildGeminiWebPrompt(input: PromptBuildInput): string {
  const parts: string[] = [];

  parts.push(`请作为轻小说《反正恋爱喜剧里没有幸存者》的执笔助手，严格遵循以下文风规范进行创作：
- 叙事配比：7分《败犬女主太多了》松弛校园日常与生活流吐槽 + 3分《春物》敏锐心理剖析与嘴硬心软。
- 视角与体量：男主春日晴真第一人称，3000~4000字；Show, Don't Tell，对话与短句交替，单段纯心理/环境描写不超过5行。
- 绝对禁用词：空气仿佛凝固了、嘴角勾起一抹不易察觉的弧度、眼底闪过一丝复杂、那一刻我明白了青春的意义、众所周知、值得一提的是。
- 防卡原则：每章至少一次可观察的关系刻度变化；出场女主需有自己的独立小目标不当工具人；笑点从处境和信息差里长出来。`);

  if (input.chapterOutline) {
    parts.push(`\n【本章细纲锚点】\n${input.chapterOutline.rawBlock}`);
  }

  if (input.selectedCharacters.length > 0) {
    const charBlocks = input.selectedCharacters
      .map((c) => c.rawSection)
      .join('\n\n');
    parts.push(`\n【本场出场人物与知情边界（严禁提前剧透/OOC）】\n${charBlocks}`);
  }

  if (input.previousChapterTail?.trim()) {
    parts.push(`\n【上一章末尾衔接（保持语气连贯）】\n${input.previousChapterTail.trim().slice(-600)}`);
  }

  if (input.extraNote?.trim()) {
    parts.push(`\n【本次额外要求】\n${input.extraNote.trim()}`);
  }

  if (input.isFirstBeats) {
    parts.push(`\n【输出指令】先不要一口气写完！请先提供 3 版风格略有差异的 250 字开头（日常吐槽切入 / 对话开场 / 感官细节切入）供我挑声线，等我选定后再分段往下写。`);
  } else {
    parts.push(`\n【输出指令】请直接输出本章完整正文（3000~4000字，章末留自然小钩子），不要附带多余的总结或解释。`);
  }

  return parts.join('\n');
}
