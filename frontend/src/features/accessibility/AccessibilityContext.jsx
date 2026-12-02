import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import { useAuth } from '../auth/AuthContext';
import { api } from '../../services/api';
import { safeGetStorageItem, safeSetStorageItem, safeJsonParse } from '../../utils/storage';

const defaultPreferences = {
  auditory_orientation: true,
  read_ai_responses_aloud: false,
  read_lesson_content_aloud: false,
  navigation_announcements: true,
  verbosity: 'STANDARD',
  voice_identifier: 'alloy',
  speech_rate: 1.0,
  font_size_scale: 1.0,
  theme: 'dark',
  high_contrast: false,
  reduced_motion: false,
  focus_mode: false,
  dyslexia_font: false,
  selected_language: 'en'
};

function sanitizePreferences(raw) {
  const merged = { ...defaultPreferences, ...(raw || {}) };
  const scale = Number(merged.font_size_scale);
  const rate = Number(merged.speech_rate);
  const lang = ['en', 'kn', 'hi'].includes(merged.selected_language) ? merged.selected_language : 'en';
  const theme = merged.theme === 'light' ? 'light' : 'dark';
  const verbosity = ['CONCISE', 'STANDARD', 'DETAILED'].includes(merged.verbosity) ? merged.verbosity : 'STANDARD';

  return {
    ...merged,
    font_size_scale: Number.isFinite(scale) ? Math.min(2.0, Math.max(0.85, scale)) : 1.0,
    speech_rate: Number.isFinite(rate) ? Math.min(2.0, Math.max(0.5, rate)) : 1.0,
    selected_language: lang,
    theme,
    verbosity,
    read_ai_responses_aloud: Boolean(merged.read_ai_responses_aloud)
  };
}

const AccessibilityContext = createContext(null);

export function AccessibilityProvider({ children }) {
  const { isAuthenticated, user } = useAuth();
  const [preferences, setPreferences] = useState(() => {
    const saved = safeGetStorageItem('accessed_a11y_prefs');
    return sanitizePreferences(safeJsonParse(saved, null));
  });
  const syncTimerRef = useRef(null);

  const persistRemote = useCallback((nextPrefs) => {
    if (!isAuthenticated) return;
    if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
    syncTimerRef.current = setTimeout(() => {
      api.updatePreferences(nextPrefs).catch((err) => {
        console.warn('Preferences remote sync skipped:', err?.message || err);
      });
    }, 350);
  }, [isAuthenticated]);

  // Hydrate user preferences from backend on authentication
  useEffect(() => {
    if (!isAuthenticated || !user?.id) return;
    let active = true;
    api.getPreferences().then((remote) => {
      if (!active || !remote || typeof remote !== 'object') return;
      setPreferences((prev) => sanitizePreferences({ ...prev, ...remote }));
    }).catch(() => {});
    return () => {
      active = false;
    };
  }, [isAuthenticated, user?.id]);

  // Apply DOM classes, <html lang>, root scale, and storage persistence
  useEffect(() => {
    const root = document.documentElement;
    const body = document.body;

    if (preferences.high_contrast) {
      body.classList.add('theme-high-contrast');
      body.classList.remove('theme-light');
      root.style.colorScheme = 'dark';
    } else if (preferences.theme === 'light') {
      body.classList.add('theme-light');
      body.classList.remove('theme-high-contrast');
      root.style.colorScheme = 'light';
    } else {
      body.classList.remove('theme-light');
      body.classList.remove('theme-high-contrast');
      root.style.colorScheme = 'dark';
    }

    body.classList.toggle('mode-focus', Boolean(preferences.focus_mode));
    body.classList.toggle('reduced-motion', Boolean(preferences.reduced_motion));
    body.classList.toggle('font-dyslexia', Boolean(preferences.dyslexia_font));

    root.lang = preferences.selected_language || 'en';
    root.style.fontSize = `${Math.round(preferences.font_size_scale * 16)}px`;
    safeSetStorageItem('accessed_a11y_prefs', JSON.stringify(preferences));
  }, [preferences]);

  useEffect(() => {
    return () => {
      if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
    };
  }, []);

  const updatePreference = useCallback((key, value) => {
    setPreferences((prev) => {
      const next = sanitizePreferences({ ...prev, [key]: value });
      persistRemote(next);
      return next;
    });
  }, [persistRemote]);

  const toggleTheme = useCallback(() => {
    setPreferences((prev) => {
      const next = sanitizePreferences({
        ...prev,
        theme: prev.theme === 'light' ? 'dark' : 'light',
        high_contrast: false
      });
      persistRemote(next);
      return next;
    });
  }, [persistRemote]);

  const resetPreferences = useCallback(() => {
    const reset = sanitizePreferences(defaultPreferences);
    setPreferences(reset);
    persistRemote(reset);
  }, [persistRemote]);

  const isLight = preferences.theme === 'light' && !preferences.high_contrast;

  return (
    <AccessibilityContext.Provider value={{ preferences, updatePreference, toggleTheme, resetPreferences, isLight }}>
      {children}
    </AccessibilityContext.Provider>
  );
}

export function useAccessibility() {
  const context = useContext(AccessibilityContext);
  if (!context) {
    throw new Error('useAccessibility must be used within an AccessibilityProvider');
  }
  return context;
}
