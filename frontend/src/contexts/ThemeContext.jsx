import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  applyThemePreference,
  resolveTheme,
  THEME_STORAGE_KEY,
} from '../utils/themePreferences.js';
const ThemeContext = createContext(null);
export { applyThemePreference, resolveTheme, THEME_STORAGE_KEY };

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(() => {
    let savedTheme;
    try {
      savedTheme = window.localStorage.getItem(THEME_STORAGE_KEY);
    } catch (error) {
      console.error('Unable to read the saved appearance preference:', error);
    }
    return resolveTheme(savedTheme, document.documentElement.dataset.theme);
  });

  useEffect(() => {
    try {
      applyThemePreference(theme, document.documentElement, window.localStorage);
    } catch (error) {
      console.error('Unable to save the appearance preference:', error);
    }
  }, [theme]);

  const value = useMemo(() => ({
    theme,
    toggleTheme: () => setTheme((current) => (current === 'dark' ? 'light' : 'dark')),
  }), [theme]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useTheme must be used within a ThemeProvider');
  return context;
}
