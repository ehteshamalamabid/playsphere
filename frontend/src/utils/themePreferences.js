export const THEME_STORAGE_KEY = 'PlaySphere-theme';

const themes = ['light', 'dark'];

export function resolveTheme(savedTheme, documentTheme = 'light') {
  if (themes.includes(savedTheme)) return savedTheme;
  if (themes.includes(documentTheme)) return documentTheme;
  return 'light';
}

export function applyThemePreference(theme, rootElement, storage) {
  rootElement.dataset.theme = theme;
  rootElement.style.colorScheme = theme;
  storage.setItem(THEME_STORAGE_KEY, theme);
}
