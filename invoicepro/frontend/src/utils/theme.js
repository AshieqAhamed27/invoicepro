// ClientFlow AI Theme Manager — Light Mode Only
export const getThemePreference = () => 'light';
export const resolveTheme = () => 'light';
export const getTheme = () => 'light';

export const applyTheme = () => {
  if (typeof document === 'undefined') return 'light';
  const root = document.documentElement;
  root.classList.remove('dark');
  root.style.colorScheme = 'light';
  root.dataset.theme = 'light';
  root.dataset.themePreference = 'light';
  try {
    localStorage.removeItem('clientflow_theme');
  } catch {
    // ignore storage errors
  }
  return 'light';
};

export const setTheme = () => applyTheme();
export const toggleTheme = () => applyTheme();
export const initTheme = () => applyTheme();
