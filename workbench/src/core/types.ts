export type FileCategory = 'setting' | 'volume' | 'chapter' | 'other';

export interface WorkspaceFileMeta {
  /** 相对于工作区根目录的路径（统一使用正斜杠，例如 "设定/总设定集.md"） */
  path: string;
  name: string;
  category: FileCategory;
  sha256: string;
  updatedAt: number;
  size: number;
}

export interface WorkspaceFile extends WorkspaceFileMeta {
  content: string;
}

export interface CharacterCard {
  id: string;
  name: string;
  role: string;
  classInfo: string;
  appearance: string;
  coreContrast: string;
  knowledgeBoundary: string;
  relationshipScale: string;
  rawSection: string;
}

export interface ChapterOutlineItem {
  chapterNumber: number;
  title: string;
  timeAndWords: string;
  mainEvent: string;
  relationChange: string;
  hook: string;
  rawBlock: string;
}

export interface DraftCheckReport {
  totalChars: number;
  inTargetRange: boolean;
  dialogueChars: number;
  dialogueRatio: number;
  dialogueRatioOk: boolean;
  bannedHits: Array<{ line: number; pattern: string; text: string }>;
  longParagraphs: Array<{ line: number; length: number; preview: string }>;
}

export interface SyncConfig {
  githubOwner: string;
  githubRepo: string;
  githubBranch: string;
  githubToken: string;
  lanServerUrl: string;
  lanPin: string;
}

export interface LanInterfaceInfo {
  name: string;
  ip: string;
  url: string;
  isVirtual: boolean;
  recommended: boolean;
}

export interface RecentPeerInfo {
  ip: string;
  lastSeenAt: number;
  userAgent: string;
}

export interface LanServerInfo {
  name: string;
  hostname?: string;
  lanIp: string;
  port: number;
  lanUrl: string;
  allLanUrls: LanInterfaceInfo[];
  clientIp?: string;
  recentPeers?: RecentPeerInfo[];
  pin: string;
  novelRoot?: string;
}

export interface SyncDiffItem {
  path: string;
  status: 'pc-only' | 'ios-only' | 'pc-newer' | 'ios-newer' | 'conflict' | 'same';
  pcMeta?: WorkspaceFileMeta;
  iosMeta?: WorkspaceFileMeta;
}
