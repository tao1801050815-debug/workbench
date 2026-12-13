import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { NewCharacterInput, SettingDocKind } from '../core/novelHelpers';

interface ModalShellProps {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
}

const ModalShell: React.FC<ModalShellProps> = ({ title, subtitle, onClose, children }) => (
  <div
    className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4"
    onClick={(e) => {
      if (e.target === e.currentTarget) onClose();
    }}
  >
    <div className="w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl border border-ink/10 bg-surface p-5 shadow-xl max-h-[88dvh] overflow-y-auto ios-scroll safe-pb">
      <div className="flex items-start justify-between gap-3 pb-3 border-b border-ink/10">
        <div>
          <h3 className="text-base font-bold text-ink">{title}</h3>
          {subtitle && <p className="text-xs text-ink/60 mt-0.5">{subtitle}</p>}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1 text-ink/55 hover:bg-paper hover:text-ink"
          aria-label="关闭"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="mt-4">{children}</div>
    </div>
  </div>
);

export const NewVolumeModal: React.FC<{
  suggestedName: string;
  onClose: () => void;
  onSubmit: (data: { volumeName: string; subtitle: string; summary: string }) => Promise<void>;
}> = ({ suggestedName, onClose, onSubmit }) => {
  const [volumeName, setVolumeName] = useState(suggestedName);
  const [subtitle, setSubtitle] = useState('');
  const [summary, setSummary] = useState('');
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setSaving(true);
    try {
      await onSubmit({ volumeName, subtitle, summary });
      onClose();
    } catch (error) {
      setErr(error instanceof Error ? error.message : String(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell
      title="新增卷"
      subtitle="自动在工作区创建对应卷目录、卷纲.md 与细纲.md，后续章节将保存在该卷的 正文/ 目录下"
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-3.5">
        {err && <div className="rounded-lg bg-accent/10 px-3 py-2 text-xs text-accent">{err}</div>}
        <label className="block">
          <span className="text-xs font-semibold text-ink/75">卷目录名（如 第二卷 / 第三卷）</span>
          <input
            type="text"
            required
            value={volumeName}
            onChange={(e) => setVolumeName(e.target.value)}
            placeholder="例如：第二卷"
            className="mt-1 w-full rounded-lg border border-ink/15 bg-paper px-3 py-2 text-sm text-ink focus:border-sea focus:outline-none"
          />
        </label>
        <label className="block">
          <span className="text-xs font-semibold text-ink/75">卷副标题（可选）</span>
          <input
            type="text"
            value={subtitle}
            onChange={(e) => setSubtitle(e.target.value)}
            placeholder="例如：夏末合宿与未说出口的约定"
            className="mt-1 w-full rounded-lg border border-ink/15 bg-paper px-3 py-2 text-sm text-ink focus:border-sea focus:outline-none"
          />
        </label>
        <label className="block">
          <span className="text-xs font-semibold text-ink/75">本卷核心主线简介（可选）</span>
          <textarea
            rows={3}
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="简述这一卷的核心矛盾、感情线推进..."
            className="mt-1 w-full rounded-lg border border-ink/15 bg-paper px-3 py-2 text-sm text-ink focus:border-sea focus:outline-none"
          />
        </label>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-ink/15 px-3.5 py-2 text-xs font-medium text-ink/75"
          >
            取消
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-sea px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
          >
            {saving ? '创建中...' : '创建新卷'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
};

export const NewChapterModal: React.FC<{
  volumeDir: string;
  suggestedNumber: number;
  onClose: () => void;
  onSubmit: (data: {
    chapterNumber: number;
    title: string;
    mainEvent: string;
    addToOutline: boolean;
    createDraftFile: boolean;
  }) => Promise<void>;
}> = ({ volumeDir, suggestedNumber, onClose, onSubmit }) => {
  const [chapterNumber, setChapterNumber] = useState(String(suggestedNumber));
  const [title, setTitle] = useState('');
  const [mainEvent, setMainEvent] = useState('');
  const [addToOutline, setAddToOutline] = useState(true);
  const [createDraftFile, setCreateDraftFile] = useState(true);
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(chapterNumber);
    if (!Number.isFinite(num) || num <= 0) {
      setErr('请输入有效的正整数章号');
      return;
    }
    if (!title.trim()) {
      setErr('请输入章节名称');
      return;
    }
    setErr('');
    setSaving(true);
    try {
      await onSubmit({
        chapterNumber: Math.floor(num),
        title: title.trim(),
        mainEvent: mainEvent.trim(),
        addToOutline,
        createDraftFile,
      });
      onClose();
    } catch (error) {
      setErr(error instanceof Error ? error.message : String(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell
      title={`在 ${volumeDir} 新增章节`}
      subtitle={`正文将自动保存在 ${volumeDir}/正文/ 目录下`}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-3.5">
        {err && <div className="rounded-lg bg-accent/10 px-3 py-2 text-xs text-accent">{err}</div>}
        <div className="grid grid-cols-3 gap-3">
          <label className="block">
            <span className="text-xs font-semibold text-ink/75">章号</span>
            <input
              type="number"
              min={1}
              required
              value={chapterNumber}
              onChange={(e) => setChapterNumber(e.target.value)}
              className="mt-1 w-full rounded-lg border border-ink/15 bg-paper px-3 py-2 text-sm text-ink focus:border-sea focus:outline-none"
            />
          </label>
          <label className="col-span-2 block">
            <span className="text-xs font-semibold text-ink/75">章节标题</span>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="例如：放学后的便利店偶遇"
              className="mt-1 w-full rounded-lg border border-ink/15 bg-paper px-3 py-2 text-sm text-ink focus:border-sea focus:outline-none"
            />
          </label>
        </div>
        <label className="block">
          <span className="text-xs font-semibold text-ink/75">本章主事件 / 细纲摘要（可选）</span>
          <textarea
            rows={2}
            value={mainEvent}
            onChange={(e) => setMainEvent(e.target.value)}
            placeholder="一句话记录本章发生的核心事件..."
            className="mt-1 w-full rounded-lg border border-ink/15 bg-paper px-3 py-2 text-sm text-ink focus:border-sea focus:outline-none"
          />
        </label>
        <div className="space-y-2 pt-1">
          <label className="flex items-center gap-2 text-xs text-ink cursor-pointer">
            <input
              type="checkbox"
              checked={addToOutline}
              onChange={(e) => setAddToOutline(e.target.checked)}
              className="rounded border-ink/30 text-sea"
            />
            <span>同步追加到 {volumeDir} 的细纲文档</span>
          </label>
          <label className="flex items-center gap-2 text-xs text-ink cursor-pointer">
            <input
              type="checkbox"
              checked={createDraftFile}
              onChange={(e) => setCreateDraftFile(e.target.checked)}
              className="rounded border-ink/30 text-sea"
            />
            <span>立即在 {volumeDir}/正文/ 下创建 .md 正文并打开编辑</span>
          </label>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-ink/15 px-3.5 py-2 text-xs font-medium text-ink/75"
          >
            取消
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-sea px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
          >
            {saving ? '创建中...' : '确认新增'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
};

export const RenameModal: React.FC<{
  title: string;
  subtitle?: string;
  label: string;
  initialValue: string;
  placeholder?: string;
  onClose: () => void;
  onSubmit: (nextValue: string) => Promise<void>;
}> = ({ title, subtitle, label, initialValue, placeholder, onClose, onSubmit }) => {
  const [value, setValue] = useState(initialValue);
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setValue(initialValue);
  }, [initialValue]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!value.trim()) {
      setErr('名称不能为空');
      return;
    }
    setErr('');
    setSaving(true);
    try {
      await onSubmit(value.trim());
      onClose();
    } catch (error) {
      setErr(error instanceof Error ? error.message : String(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell title={title} subtitle={subtitle} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-3.5">
        {err && <div className="rounded-lg bg-accent/10 px-3 py-2 text-xs text-accent">{err}</div>}
        <label className="block">
          <span className="text-xs font-semibold text-ink/75">{label}</span>
          <input
            type="text"
            required
            autoFocus
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={placeholder}
            className="mt-1 w-full rounded-lg border border-ink/15 bg-paper px-3 py-2 text-sm text-ink focus:border-sea focus:outline-none"
          />
        </label>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-ink/15 px-3.5 py-2 text-xs font-medium text-ink/75"
          >
            取消
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-sea px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
          >
            {saving ? '保存中...' : '确认修改'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
};

export const NewCharacterModal: React.FC<{
  onClose: () => void;
  onSubmit: (data: NewCharacterInput) => Promise<void>;
}> = ({ onClose, onSubmit }) => {
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [classInfo, setClassInfo] = useState('');
  const [appearance, setAppearance] = useState('');
  const [coreContrast, setCoreContrast] = useState('');
  const [knowledgeBoundary, setKnowledgeBoundary] = useState('');
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setErr('请输入角色姓名');
      return;
    }
    setErr('');
    setSaving(true);
    try {
      await onSubmit({
        name: name.trim(),
        role: role.trim(),
        classInfo: classInfo.trim(),
        appearance: appearance.trim(),
        coreContrast: coreContrast.trim(),
        knowledgeBoundary: knowledgeBoundary.trim(),
      });
      onClose();
    } catch (error) {
      setErr(error instanceof Error ? error.message : String(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell
      title="新增角色设定"
      subtitle="按标准人物卡格式自动追加至 设定/总设定集.md，保存后立即在人物书和 Gemini 打包台生效"
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-3">
        {err && <div className="rounded-lg bg-accent/10 px-3 py-2 text-xs text-accent">{err}</div>}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block">
            <span className="text-xs font-semibold text-ink/75">角色姓名 *</span>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例如：白石璃花"
              className="mt-1 w-full rounded-lg border border-ink/15 bg-paper px-3 py-2 text-sm text-ink focus:border-sea focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-ink/75">定位 / 标签</span>
            <input
              type="text"
              value={role}
              onChange={(e) => setRole(e.target.value)}
              placeholder="例如：学生会书记 / 女主之一"
              className="mt-1 w-full rounded-lg border border-ink/15 bg-paper px-3 py-2 text-sm text-ink focus:border-sea focus:outline-none"
            />
          </label>
        </div>
        <label className="block">
          <span className="text-xs font-semibold text-ink/75">身份 / 班级</span>
          <input
            type="text"
            value={classInfo}
            onChange={(e) => setClassInfo(e.target.value)}
            placeholder="例如：高二 B 班 / 文学部副部长"
            className="mt-1 w-full rounded-lg border border-ink/15 bg-paper px-3 py-2 text-sm text-ink focus:border-sea focus:outline-none"
          />
        </label>
        <label className="block">
          <span className="text-xs font-semibold text-ink/75">外貌特征</span>
          <input
            type="text"
            value={appearance}
            onChange={(e) => setAppearance(e.target.value)}
            placeholder="例如：黑长直、银框眼镜、常抱一本旧笔记本"
            className="mt-1 w-full rounded-lg border border-ink/15 bg-paper px-3 py-2 text-sm text-ink focus:border-sea focus:outline-none"
          />
        </label>
        <label className="block">
          <span className="text-xs font-semibold text-ink/75">核心反差与性格</span>
          <textarea
            rows={2}
            value={coreContrast}
            onChange={(e) => setCoreContrast(e.target.value)}
            placeholder="表面冷静理性，私下极度害怕寂寞且是个重度甜食控..."
            className="mt-1 w-full rounded-lg border border-ink/15 bg-paper px-3 py-2 text-sm text-ink focus:border-sea focus:outline-none"
          />
        </label>
        <label className="block">
          <span className="text-xs font-semibold text-ink/75">隐藏秘密 / 知情边界</span>
          <textarea
            rows={2}
            value={knowledgeBoundary}
            onChange={(e) => setKnowledgeBoundary(e.target.value)}
            placeholder="目前还不知道男主的真实过去；隐藏着退部原因..."
            className="mt-1 w-full rounded-lg border border-ink/15 bg-paper px-3 py-2 text-sm text-ink focus:border-sea focus:outline-none"
          />
        </label>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-ink/15 px-3.5 py-2 text-xs font-medium text-ink/75"
          >
            取消
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-sea px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
          >
            {saving ? '保存中...' : '添加到总设定集'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
};

const SETTING_KINDS: Array<{ value: SettingDocKind; label: string }> = [
  { value: '环境', label: '环境 / 地点' },
  { value: '世界观', label: '世界观 / 规则' },
  { value: '角色扩展', label: '角色扩展档案' },
  { value: '物品', label: '关键物品 / 线索' },
  { value: '势力', label: '社团 / 势力组织' },
  { value: '设定', label: '其他自定义设定' },
];

export const NewSettingDocModal: React.FC<{
  onClose: () => void;
  onSubmit: (data: { kind: SettingDocKind; title: string; summary: string }) => Promise<void>;
}> = ({ onClose, onSubmit }) => {
  const [kind, setKind] = useState<SettingDocKind>('环境');
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setErr('请输入设定名称');
      return;
    }
    setErr('');
    setSaving(true);
    try {
      await onSubmit({ kind, title: title.trim(), summary: summary.trim() });
      onClose();
    } catch (error) {
      setErr(error instanceof Error ? error.message : String(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell
      title="新增环境 / 扩展设定文档"
      subtitle="将在 设定/ 目录下创建独立 .md 文档并自动打开编辑"
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-3.5">
        {err && <div className="rounded-lg bg-accent/10 px-3 py-2 text-xs text-accent">{err}</div>}
        <div>
          <span className="text-xs font-semibold text-ink/75 block mb-1.5">设定分类</span>
          <div className="flex flex-wrap gap-1.5">
            {SETTING_KINDS.map((item) => (
              <button
                key={item.value}
                type="button"
                onClick={() => setKind(item.value)}
                className={`rounded-full px-3 py-1 text-xs font-medium border transition ${
                  kind === item.value
                    ? 'bg-sea text-white border-sea'
                    : 'bg-paper text-ink/75 border-ink/15 hover:border-sea/50'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
        <label className="block">
          <span className="text-xs font-semibold text-ink/75">设定名称 *</span>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={kind === '环境' ? '例如：旧校舍天台 / 站前家庭餐厅' : '例如：学园祭规则 / 文学部档案'}
            className="mt-1 w-full rounded-lg border border-ink/15 bg-paper px-3 py-2 text-sm text-ink focus:border-sea focus:outline-none"
          />
        </label>
        <label className="block">
          <span className="text-xs font-semibold text-ink/75">初步描述（可选）</span>
          <textarea
            rows={3}
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="写一点氛围细节、核心规则或关键特征..."
            className="mt-1 w-full rounded-lg border border-ink/15 bg-paper px-3 py-2 text-sm text-ink focus:border-sea focus:outline-none"
          />
        </label>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-ink/15 px-3.5 py-2 text-xs font-medium text-ink/75"
          >
            取消
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-sea px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
          >
            {saving ? '创建中...' : '创建并编辑'}
          </button>
        </div>
      </form>
    </ModalShell>
  );
};
