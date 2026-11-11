export type StudioAppearance = 'dark' | 'light' | 'system';
export type StudioResolvedAppearance = Exclude<StudioAppearance, 'system'>;
export const STUDIO_APPEARANCE_KEY = 'purvaphalguni-studio-appearance';

export function readStudioAppearance(): StudioAppearance {
  try {
    const saved = localStorage.getItem(STUDIO_APPEARANCE_KEY);
    return saved === 'dark' || saved === 'light' || saved === 'system' ? saved : 'system';
  } catch {
    return 'system';
  }
}

export function resolveStudioAppearance(appearance: StudioAppearance, prefersDark: boolean): StudioResolvedAppearance {
  return appearance === 'system' ? (prefersDark ? 'dark' : 'light') : appearance;
}

function apply(appearance: StudioAppearance, prefersDark: boolean, notify = true) {
  const theme = resolveStudioAppearance(appearance, prefersDark);
  document.documentElement.dataset.studioTheme = theme;
  document.documentElement.dataset.studioAppearance = appearance;
  const themeColor = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  themeColor?.setAttribute('content', theme === 'dark' ? '#0F121C' : '#F4F5F7');
  if (notify) window.dispatchEvent(new CustomEvent('studio-appearance-changed', { detail: appearance }));
}

export function setStudioAppearance(appearance: StudioAppearance) {
  try { localStorage.setItem(STUDIO_APPEARANCE_KEY, appearance); } catch { /* Appearance still applies for this session. */ }
  apply(appearance, window.matchMedia('(prefers-color-scheme: dark)').matches);
}

export function subscribeStudioAppearance(callback: (appearance: StudioAppearance) => void) {
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  const current = () => {
    const appearance = readStudioAppearance();
    apply(appearance, media.matches, false);
    callback(appearance);
  };
  const onMedia = () => {
    const appearance = readStudioAppearance();
    if (appearance === 'system') apply(appearance, media.matches, false);
  };
  window.addEventListener('studio-appearance-changed', current);
  window.addEventListener('storage', current);
  media.addEventListener('change', onMedia);
  current();
  return () => {
    window.removeEventListener('studio-appearance-changed', current);
    window.removeEventListener('storage', current);
    media.removeEventListener('change', onMedia);
  };
}

/** Shares admin draft protection with the shell without storing private draft data. */
const studioDrafts = new Set<string>();
export function setStudioDraftPending(id: string, pending: boolean) {
  if (pending) studioDrafts.add(id);
  else studioDrafts.delete(id);
}
export function hasStudioDraftsPending() { return studioDrafts.size > 0; }
