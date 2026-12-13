import { Preferences } from '@capacitor/preferences';

export type ThemeMode = 'system' | 'light' | 'dark';

const THEME_STORAGE_KEY = 'survivor_theme_mode_v1';

export function resolveIsDark(mode: ThemeMode): boolean {
  if (mode === 'dark') return true;
  if (mode === 'light') return false;
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  }
  return false;
}

export function applyThemeMode(mode: ThemeMode): void {
  if (typeof document === 'undefined') return;
  const isDark = resolveIsDark(mode);
  document.documentElement.classList.toggle('dark', isDark);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', isDark ? '#121418' : '#faf8f5');
  }
}

export function getInitialThemeMode(): ThemeMode {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === 'light' || raw === 'dark' || raw === 'system') return raw;
  } catch {
    // ignore
  }
  return 'system';
}

export async function loadSavedThemeMode(): Promise<ThemeMode> {
  try {
    const { value } = await Preferences.get({ key: THEME_STORAGE_KEY });
    if (value === 'light' || value === 'dark' || value === 'system') {
      localStorage.setItem(THEME_STORAGE_KEY, value);
      return value;
    }
  } catch {
    // 浏览器环境降级 localStorage
  }
  return getInitialThemeMode();
}

export async function saveThemeMode(mode: ThemeMode): Promise<void> {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, mode);
  } catch {
    // ignore
  }
  try {
    await Preferences.set({ key: THEME_STORAGE_KEY, value: mode });
  } catch {
    // ignore
  }
}

export function nextThemeMode(current: ThemeMode): ThemeMode {
  if (current === 'system') return 'dark';
  if (current === 'dark') return 'light';
  return 'system';
}

export function getThemeModeLabel(mode: ThemeMode): string {
  if (mode === 'dark') return '深色';
  if (mode === 'light') return '浅色';
  return '自动';
}
