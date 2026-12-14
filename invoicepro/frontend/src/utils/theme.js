const key = 'clientflow_theme';
const valid = value => ['light', 'dark', 'system'].includes(value);
const system = typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)');

export function getThemePreference() {
  try {
    const value = localStorage.getItem(key);
    if (valid(value)) return value;
  } catch { /* Storage may be disabled. */ }
  return 'light';
}

export const resolveTheme = (value = getThemePreference()) =>
  value === 'system' ? (system?.matches ? 'dark' : 'light') : value;
export const getTheme = () => resolveTheme();

export function applyTheme(preference = getThemePreference()) {
  const theme = resolveTheme(preference);
  if (typeof document === 'undefined') return theme;
  const root = document.documentElement;
  root.classList.toggle('dark', theme === 'dark');
  root.style.backgroundColor = theme === 'dark' ? '#111113' : '';
  root.style.colorScheme = theme;
  root.dataset.theme = theme;
  root.dataset.themePreference = preference;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#111113' : '#F8FAFC');
  window.dispatchEvent(new CustomEvent('theme-change', { detail: { theme, preference } }));
  return theme;
}

export function setTheme(value) {
  const preference = valid(value) ? value : 'light';
  try { localStorage.setItem(key, preference); } catch { /* Apply for this page. */ }
  return applyTheme(preference);
}
export const toggleTheme = () => setTheme(getTheme() === 'dark' ? 'light' : 'dark');
export const initTheme = () => applyTheme();
if (typeof window !== 'undefined') {
  system?.addEventListener?.('change', () => {
    if (getThemePreference() === 'system') initTheme();
  });
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) initTheme();
  });
}
