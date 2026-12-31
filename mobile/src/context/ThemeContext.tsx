import React, { createContext, useContext, useState, useEffect, useMemo, useCallback, ReactNode } from 'react';
import { Appearance, useColorScheme } from 'react-native';
import * as SecureStore from 'expo-secure-store';

type Theme = 'light' | 'dark';
/** `system` follows the phone; the other two are the person's own choice. */
export type ThemePreference = 'system' | Theme;

interface ThemeContextType {
  theme: Theme;
  preference: ThemePreference;
  setPreference: (preference: ThemePreference) => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

const THEME_STORAGE_KEY = 'theme_mode';
const STORE_OPTIONS = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK };

export const ThemeProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const system = useColorScheme();
  const [preference, setPreferenceState] = useState<ThemePreference>('system');
  const theme: Theme = preference === 'system' ? (system === 'dark' ? 'dark' : 'light') : preference;

  useEffect(() => {
    SecureStore.getItemAsync(THEME_STORAGE_KEY, STORE_OPTIONS)
      .then((saved) => { if (saved === 'light' || saved === 'dark') setPreferenceState(saved); })
      .catch((error) => { if (__DEV__) console.error('Failed to load theme preference:', error); });
  }, []);

  // Keyboards, alerts and date pickers take the same appearance as the app.
  useEffect(() => {
    Appearance.setColorScheme(preference === 'system' ? 'auto' : preference);
  }, [preference]);

  const setPreference = useCallback(async (next: ThemePreference) => {
    setPreferenceState(next);
    try {
      if (next === 'system') await SecureStore.deleteItemAsync(THEME_STORAGE_KEY, STORE_OPTIONS);
      else await SecureStore.setItemAsync(THEME_STORAGE_KEY, next, STORE_OPTIONS);
    } catch (error) {
      if (__DEV__) console.error('Failed to save theme preference:', error);
    }
  }, []);

  const value = useMemo(() => ({ theme, preference, setPreference }), [theme, preference, setPreference]);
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

