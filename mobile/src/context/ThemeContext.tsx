import React, { createContext, useContext, useState, useEffect, useMemo, useCallback, useRef, ReactNode } from 'react';
import * as SecureStore from 'expo-secure-store';

type Theme = 'light' | 'dark';

interface ThemeContextType {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

const THEME_STORAGE_KEY = 'theme_mode';

export const ThemeProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [theme, setThemeState] = useState<Theme>('light');
  const themeRef = useRef(theme);

  useEffect(() => {
    // Load saved theme preference
    const loadTheme = async () => {
      try {
        const savedTheme = await SecureStore.getItemAsync(THEME_STORAGE_KEY, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK });
        if (savedTheme === 'light' || savedTheme === 'dark') {
          themeRef.current = savedTheme;
          setThemeState(savedTheme);
        }
      } catch (error) {
        if (__DEV__) console.error('Failed to load theme preference:', error);
      }
    };
    loadTheme();
  }, []);

  const setTheme = useCallback(async (nextTheme: Theme) => {
    themeRef.current = nextTheme;
    setThemeState(nextTheme);
    try {
      await SecureStore.setItemAsync(THEME_STORAGE_KEY, nextTheme, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK });
    } catch (error) {
      if (__DEV__) console.error('Failed to save theme preference:', error);
    }
  }, []);

  const toggleTheme = useCallback(() => {
    const nextTheme: Theme = themeRef.current === 'light' ? 'dark' : 'light';
    setTheme(nextTheme);
  }, [setTheme]);

  const value = useMemo(() => ({ theme, setTheme, toggleTheme }), [theme, setTheme, toggleTheme]);
  return (
    <ThemeContext.Provider value={value}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within ThemeProvider');
  }
  return context;
};

