// ClientFlow AI Theme Manager — Light, Dark, and System
const THEME_STORAGE_KEY = 'clientflow_theme';
const VALID_PREFS = new Set(['light', 'dark', 'system']);

export const getThemePreference = () => {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    return VALID_PREFS.has(saved) ? saved : 'system';
  } catch {
    return 'system';
  }
};

export const resolveTheme = (pref = getThemePreference()) => {
  if (pref === 'dark' || pref === 'light') return pref;
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
};

export const getTheme = () => resolveTheme();

export const applyTheme = (pref = getThemePreference()) => {
  if (typeof document === 'undefined') return 'light';
  const resolved = resolveTheme(pref);
  const isDark = resolved === 'dark';
  const root = document.documentElement;

  root.classList.toggle('dark', isDark);
  root.style.colorScheme = resolved;
  root.dataset.theme = resolved;
  root.dataset.themePreference = pref;

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', isDark ? '#0B1220' : '#F8FAFC');
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('theme-change', { detail: { preference: pref, resolved } }));
  }

  return resolved;
};

export const setTheme = (pref = 'system') => {
  const safePref = VALID_PREFS.has(pref) ? pref : 'system';
  try {
    localStorage.setItem(THEME_STORAGE_KEY, safePref);
  } catch {
    // ignore storage errors in restricted environments
  }
  return applyTheme(safePref);
};

export const toggleTheme = () => {
  const current = resolveTheme();
  return setTheme(current === 'dark' ? 'light' : 'dark');
};

let mediaListenerBound = false;

export const initTheme = () => {
  const resolved = applyTheme();
  if (!mediaListenerBound && typeof window !== 'undefined' && window.matchMedia) {
    mediaListenerBound = true;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => {
      if (getThemePreference() === 'system') {
        applyTheme('system');
      }
    };
    if (mq.addEventListener) mq.addEventListener('change', onChange);
    else if (mq.addListener) mq.addListener(onChange);
  }
  return resolved;
};
