import type { WorkspaceFileMeta } from './types';

const CN_NUMS = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
const VOLUME_DIR_REGEX = /^第([一二三四五六七八九十\d]+)卷$/;

export function sanitizeFileNamePart(raw: string, maxLen = 32): string {
  return raw
    .trim()
    .replace(/[\\/:*?"<>|]/g, '')
    .replace(/\s+/g, '_')
    .slice(0, maxLen);
}

export function parseVolumeOrder(volumeName: string): number {
  const m = volumeName.match(VOLUME_DIR_REGEX);
  if (!m) return 9999;
  const token = m[1];
  if (/^\d+$/.test(token)) return Number(token);
  if (token === '十') return 10;
  if (token.startsWith('十') && token.length === 2) {
    const ones = CN_NUMS.indexOf(token[1]);
    return ones > 0 ? 10 + ones : 10;
  }
  if (token.endsWith('十') && token.length === 2) {
    const tens = CN_NUMS.indexOf(token[0]);
    return tens > 0 ? tens * 10 : 10;
  }
  if (token.length === 3 && token[1] === '十') {
    const tens = CN_NUMS.indexOf(token[0]);
    const ones = CN_NUMS.indexOf(token[2]);
    if (tens > 0 && ones > 0) return tens * 10 + ones;
  }
  const idx = CN_NUMS.indexOf(token);
  return idx > 0 ? idx : 9999;
}

export function toChineseVolumeName(order: number): string {
  if (order >= 1 && order <= 10) return `第${CN_NUMS[order]}卷`;
  if (order > 10 && order < 20) return `第十${CN_NUMS[order - 10]}卷`;
  return `第${order}卷`;
}

export function extractVolumeList(files: WorkspaceFileMeta[]): string[] {
  const set = new Set<string>();
  for (const f of files) {
    const first = f.path.split('/')[0];
    if (VOLUME_DIR_REGEX.test(first)) {
      set.add(first);
    }
  }
  if (set.size === 0) set.add('第一卷');
  return [...set].sort((a, b) => parseVolumeOrder(a) - parseVolumeOrder(b) || a.localeCompare(b));
}

export function suggestNextVolumeName(existingVolumes: string[]): string {
  const orders = existingVolumes.map(parseVolumeOrder).filter((n) => n < 9999);
  const nextOrder = orders.length > 0 ? Math.max(...orders) + 1 : 1;
  return toChineseVolumeName(nextOrder);
}

export function normalizeVolumeDirName(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (VOLUME_DIR_REGEX.test(trimmed)) return trimmed;
  if (/^\d+$/.test(trimmed)) return toChineseVolumeName(Number(trimmed));
  if (/^[一二三四五六七八九十]+$/.test(trimmed)) return `第${trimmed}卷`;
  return null;
}

export function buildChapterPath(volumeDir: string, chapterNumber: number, title: string): string {
  const padded = String(chapterNumber).padStart(2, '0');
  const safeTitle = sanitizeFileNamePart(title, 28) || '未命名';
  return `${volumeDir}/正文/第${padded}章_${safeTitle}.md`;
}

export function buildVolumeOutlineTemplate(volumeDir: string, subtitle: string, summary: string): string {
  const titleLine = subtitle.trim() ? `# ${volumeDir}卷纲：${subtitle.trim()}` : `# ${volumeDir}卷纲`;
  return `${titleLine}

## 核心主线
${summary.trim() || '（待补充本卷核心冲突、主线事件与情感主轴）'}

## 阶段节奏
- **开篇**：
- **中段推进**：
- **高潮与收束**：
`;
}

export function buildChapterOutlineTemplate(volumeDir: string): string {
  return `# ${volumeDir}分章细纲

## 第 1 章：新篇章的开端
- **时间与预计字数**：第 1 天｜3500 字
- **本章主事件**：（待补充本章主事件）
- **关系刻度变化**：（待补充人物关系推进）
- **章末钩子**：（待补充章末悬念或笑点）
`;
}

export function buildSingleChapterOutlineBlock(input: {
  chapterNumber: number;
  title: string;
  timeAndWords?: string;
  mainEvent?: string;
  relationChange?: string;
  hook?: string;
}): string {
  return `## 第 ${input.chapterNumber} 章：${input.title.trim()}
- **时间与预计字数**：${input.timeAndWords?.trim() || '待定｜3500 字'}
- **本章主事件**：${input.mainEvent?.trim() || '（待补充本章主事件）'}
- **关系刻度变化**：${input.relationChange?.trim() || '（待补充关系刻度变化）'}
- **章末钩子**：${input.hook?.trim() || '（待补充章末钩子）'}`;
}

export function updateChapterHeadingInContent(content: string, chapterNumber: number, newTitle: string): string {
  const cleanTitle = newTitle.trim();
  const headingRegex = /^#\s*第\s*\d+\s*章[：:\s]*.*$/m;
  if (headingRegex.test(content)) {
    return content.replace(headingRegex, `# 第 ${chapterNumber} 章：${cleanTitle}`);
  }
  return `# 第 ${chapterNumber} 章：${cleanTitle}\n\n${content}`;
}

export function updateChapterTitleInOutline(outlineContent: string, chapterNumber: number, newTitle: string): string {
  const cleanTitle = newTitle.trim();
  const reg = new RegExp(`^(##\\s*第\\s*${chapterNumber}\\s*章[：:])\\s*.+$`, 'm');
  if (reg.test(outlineContent)) {
    return outlineContent.replace(reg, `$1 ${cleanTitle}`);
  }
  return outlineContent;
}

export interface NewCharacterInput {
  name: string;
  role: string;
  classInfo: string;
  appearance: string;
  coreContrast: string;
  knowledgeBoundary: string;
}

export function appendCharacterToMasterBible(existingMarkdown: string, input: NewCharacterInput): string {
  const matches = [...existingMarkdown.matchAll(/^### (\d+)\.\s+/gm)];
  const maxNum = matches.reduce((acc, m) => Math.max(acc, Number(m[1]) || 0), 0);
  const nextNum = maxNum + 1;

  const block = `### ${nextNum}. ${input.name.trim()} —— ${input.role.trim() || '重要角色'}
* **身份 / 班级**：${input.classInfo.trim() || '待补充'}
* **外貌特征**：${input.appearance.trim() || '待补充'}
* **核心反差与性格**：${input.coreContrast.trim() || '待补充'}
* **隐藏秘密 / 知情边界**：${input.knowledgeBoundary.trim() || '待补充'}
`;

  const base = existingMarkdown.trim();
  if (!base) {
    return `# 总设定集\n\n## 核心人物书\n\n${block}`;
  }
  return `${base}\n\n${block}`;
}

export type SettingDocKind = '环境' | '世界观' | '物品' | '势力' | '角色扩展' | '设定';

export function buildSettingDocPath(kind: SettingDocKind, title: string): string {
  const safe = sanitizeFileNamePart(title, 32) || '未命名设定';
  return `设定/${kind}_${safe}.md`;
}

export function buildSettingDocTemplate(kind: SettingDocKind, title: string, summary: string): string {
  const heading = `# ${kind}设定：${title.trim()}`;
  if (kind === '环境') {
    return `${heading}

## 基础概览
${summary.trim() || '（地点位置、氛围基调、常见出现时段）'}

## 感官与空间细节
- **视觉特征**：
- **声音与气味**：
- **标志性道具 / 角落**：

## 剧情作用与常用桥段
- 
`;
  }
  return `${heading}

## 核心说明
${summary.trim() || '（待补充该设定的核心规则或背景）'}

## 关键约束与伏笔
- 

## 相关人物 / 章节
- 
`;
}
