import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import { useAccessibility } from './AccessibilityContext';
import { KeyboardShortcutsModal } from './KeyboardShortcutsModal';
import { api } from '../../services/api';

const AuditoryOrientationContext = createContext(null);

function splitOrientationChunks(rawText, maxLen = 550) {
  const clean = (rawText || '').trim();
  if (!clean) return [];
  if (clean.length <= maxLen) return [clean];

  const chunks = [];
  let rest = clean;
  while (rest.length > 0) {
    if (rest.length <= maxLen) {
      chunks.push(rest);
      break;
    }
    const slice = rest.slice(0, maxLen);
    let cut = Math.max(slice.lastIndexOf('. '), slice.lastIndexOf('? '), slice.lastIndexOf('! '), slice.lastIndexOf('\n'));
    if (cut < Math.floor(maxLen * 0.4)) {
      cut = slice.lastIndexOf(' ');
    }
    if (cut < Math.floor(maxLen * 0.3)) {
      cut = maxLen;
    }
    const piece = rest.slice(0, cut + 1).trim();
    if (piece) chunks.push(piece);
    rest = rest.slice(cut + 1).trim();
  }
  return chunks;
}

export function AuditoryOrientationProvider({ children }) {
  const { preferences, updatePreference, toggleTheme, isLight } = useAccessibility();
  const [liveMessage, setLiveMessage] = useState('');
  const [assertiveMessage, setAssertiveMessage] = useState('');
  const [shortcutsModalOpen, setShortcutsModalOpen] = useState(false);
  const [currentOrientation, setCurrentOrientation] = useState({
    location: 'AccessEd Welcome',
    section: 'Header Navigation',
    actions: ['Navigate public catalog', 'Sign in as Student or Teacher', 'Open Accessibility Center'],
    lastAction: 'Platform loaded',
    whereGoing: 'Ready for interaction'
  });

  const lastSpokenRef = useRef('');
  const clearLastSpokenTimerRef = useRef(null);
  const politeTimerRef = useRef(null);
  const assertiveTimerRef = useRef(null);
  const currentSeqRef = useRef(0);
  const activeAudioRef = useRef(null);
  const audioCacheRef = useRef(new Map());
  const abortControllerRef = useRef(null);
  const announceDebounceRef = useRef(null);
  const focusDebounceRef = useRef(null);
  const isKeyboardNavRef = useRef(false);

  const stopCurrentAudio = useCallback(() => {
    currentSeqRef.current++;

    if (abortControllerRef.current) {
      try {
        abortControllerRef.current.abort();
      } catch {}
      abortControllerRef.current = null;
    }

    if (activeAudioRef.current) {
      try {
        activeAudioRef.current.pause();
        activeAudioRef.current.currentTime = 0;
        activeAudioRef.current.src = '';
      } catch {}
      activeAudioRef.current = null;
    }

  }, []);

  const playNeuralOrFallback = useCallback(async (rawText, { onDone = null } = {}) => {
    const cleanText = (rawText || '').trim();
    if (!cleanText) {
      if (onDone) onDone();
      return;
    }

    stopCurrentAudio();
    const mySeq = ++currentSeqRef.current;

    const lang = preferences.selected_language === 'kn' ? 'kn' : 'en';
    const voiceId = lang === 'kn' ? 'kn-IN-SapnaNeural' : 'en-IN-PrabhatNeural';
    const rate = preferences.speech_rate || 1.0;
    const chunks = splitOrientationChunks(cleanText, 550);

    const fetchChunkUrl = async (textChunk) => {
      const cacheKey = `${textChunk}_${voiceId}_${rate}`;
      if (audioCacheRef.current.has(cacheKey)) {
        return audioCacheRef.current.get(cacheKey);
      }
      const controller = new AbortController();
      abortControllerRef.current = controller;
      const res = await api.synthesizeTTS(textChunk, lang, voiceId, {
        signal: controller.signal,
        speed: rate
      });
      if (res && res.audio_url && !res.use_browser_fallback) {
        audioCacheRef.current.set(cacheKey, res.audio_url);
        return res.audio_url;
      }
      return null;
    };

    try {
      for (let i = 0; i < chunks.length; i++) {
        if (mySeq !== currentSeqRef.current) return;
        const audioUrl = await fetchChunkUrl(chunks[i]);
        if (mySeq !== currentSeqRef.current) return;
        if (!audioUrl) {
          if (onDone) onDone();
          return;
        }

        if (i + 1 < chunks.length) {
          fetchChunkUrl(chunks[i + 1]).catch(() => {});
        }

        await new Promise((resolve) => {
          if (mySeq !== currentSeqRef.current) {
            resolve();
            return;
          }
          const audio = new Audio(audioUrl);
          audio.playbackRate = rate;
          activeAudioRef.current = audio;
          audio.onended = () => {
            if (activeAudioRef.current === audio) activeAudioRef.current = null;
            resolve();
          };
          audio.onerror = () => {
            if (activeAudioRef.current === audio) activeAudioRef.current = null;
            resolve();
          };
          audio.play().catch(() => {
            if (activeAudioRef.current === audio) activeAudioRef.current = null;
            resolve();
          });
        });
      }
      if (mySeq === currentSeqRef.current && onDone) {
        onDone();
      }
    } catch (err) {
      if (mySeq !== currentSeqRef.current || err?.name === 'AbortError') return;
      if (onDone) onDone();
    }
  }, [preferences.speech_rate, preferences.selected_language, stopCurrentAudio]);

  const speakVoiceAnnouncement = useCallback(async (text, { force = false, onDone = null } = {}) => {
    if (!force && !preferences.auditory_orientation) {
      if (onDone) onDone();
      return;
    }
    await playNeuralOrFallback(text, { onDone });
  }, [preferences.auditory_orientation, playNeuralOrFallback]);

  const speakDocumentText = useCallback((text, onDone = null) => {
    if (!text || !text.trim()) return;
    playNeuralOrFallback(text, { onDone });
  }, [playNeuralOrFallback]);

  const announce = useCallback((text, priority = 'polite', speakVoice = true, { forceSpeak = false } = {}) => {
    if (!text || text === lastSpokenRef.current) return;
    lastSpokenRef.current = text;

    if (priority === 'assertive') {
      if (assertiveTimerRef.current) clearTimeout(assertiveTimerRef.current);
      setAssertiveMessage('');
      assertiveTimerRef.current = setTimeout(() => setAssertiveMessage(text), 20);
    } else {
      if (politeTimerRef.current) clearTimeout(politeTimerRef.current);
      setLiveMessage('');
      politeTimerRef.current = setTimeout(() => setLiveMessage(text), 20);
    }

    if (speakVoice && (forceSpeak || preferences.auditory_orientation)) {
      if (announceDebounceRef.current) clearTimeout(announceDebounceRef.current);
      announceDebounceRef.current = setTimeout(() => {
        speakVoiceAnnouncement(text, { force: forceSpeak });
      }, 50);
    }

    if (clearLastSpokenTimerRef.current) clearTimeout(clearLastSpokenTimerRef.current);
    clearLastSpokenTimerRef.current = setTimeout(() => {
      lastSpokenRef.current = '';
    }, 4000);
  }, [preferences.auditory_orientation, speakVoiceAnnouncement]);

  const updateOrientation = useCallback((newOrientation) => {
    setCurrentOrientation(prev => ({
      ...prev,
      ...newOrientation
    }));

    if (preferences.navigation_announcements && newOrientation.location) {
      announce(`${newOrientation.location}.`, 'polite', true);
    }
  }, [preferences.navigation_announcements, announce]);

  const triggerFullOrientation = useCallback(() => {
    const { location, section, actions } = currentOrientation;
    const actionsText = actions && actions.length > 0 ? `Available actions: ${actions.join(', ')}.` : '';
    const fullText = `Orientation: You are currently on ${location}, in the ${section} section. ${actionsText}`;
    announce(fullText, 'assertive', true);
  }, [currentOrientation, announce]);

  useEffect(() => {
    const handleKeyDownCapture = (e) => {
      if (e.key === 'Tab') {
        isKeyboardNavRef.current = true;
      }
    };
    const handlePointerDownCapture = () => {
      isKeyboardNavRef.current = false;
    };

    const handleFocusIn = (e) => {
      if (!preferences.auditory_orientation || !isKeyboardNavRef.current) return;
      const target = e.target;
      if (!target || target === document.body || target.id === 'root') return;

      const tag = target.tagName ? target.tagName.toLowerCase() : '';
      const role = target.getAttribute('role') || '';
      if (['div', 'section', 'article', 'main', 'header', 'footer', 'span'].includes(tag) && !role && target.tabIndex < 0) {
        return;
      }

      let typeLabel = 'Item';
      if (tag === 'button' || role === 'button') typeLabel = 'Button';
      else if (tag === 'a' || role === 'link') typeLabel = 'Link';
      else if (tag === 'input') {
        const inputType = (target.getAttribute('type') || 'text').toLowerCase();
        if (inputType === 'checkbox') typeLabel = `Checkbox, ${target.checked ? 'checked' : 'not checked'}`;
        else if (inputType === 'radio') typeLabel = `Radio button, ${target.checked ? 'selected' : 'not selected'}`;
        else if (inputType === 'password') typeLabel = 'Password field';
        else if (inputType === 'search') typeLabel = 'Search input';
        else typeLabel = 'Text input';
      } else if (tag === 'textarea') typeLabel = 'Text area';
      else if (tag === 'select') typeLabel = 'Dropdown selection';
      else if (role === 'tab') typeLabel = `Tab, ${target.getAttribute('aria-selected') === 'true' ? 'selected' : ''}`;
      else if (role === 'menuitem') typeLabel = 'Menu item';
      else if (['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].includes(tag)) typeLabel = 'Heading';
      else if (role) typeLabel = role;

      let name = target.getAttribute('aria-label') || '';
      if (!name && target.getAttribute('aria-labelledby')) {
        const labelledBy = document.getElementById(target.getAttribute('aria-labelledby'));
        if (labelledBy) name = labelledBy.innerText || labelledBy.textContent || '';
      }
      if (!name && (tag === 'input' || tag === 'textarea' || tag === 'select')) {
        if (target.labels && target.labels.length > 0) {
          name = target.labels[0].innerText || target.labels[0].textContent || '';
        } else if (target.id) {
          const escapedId = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(target.id) : target.id.replace(/"/g, '\\"');
          const labelEl = document.querySelector(`label[for="${escapedId}"]`);
          if (labelEl) name = labelEl.innerText || labelEl.textContent || '';
        }
        if (!name) name = target.placeholder || target.title || '';
      }
      if (!name) {
        name = target.innerText || target.textContent || target.title || target.getAttribute('placeholder') || '';
      }

      const cleanName = (name || '').replace(/\s+/g, ' ').trim().slice(0, 75);
      if (!cleanName && typeLabel === 'Item') return;

      const announcementText = cleanName ? `${typeLabel}: ${cleanName}` : typeLabel;
      if (focusDebounceRef.current) clearTimeout(focusDebounceRef.current);
      focusDebounceRef.current = setTimeout(() => {
        speakVoiceAnnouncement(announcementText);
      }, 80);
    };

    window.addEventListener('keydown', handleKeyDownCapture, true);
    window.addEventListener('pointerdown', handlePointerDownCapture, true);
    document.addEventListener('focusin', handleFocusIn, true);

    return () => {
      window.removeEventListener('keydown', handleKeyDownCapture, true);
      window.removeEventListener('pointerdown', handlePointerDownCapture, true);
      document.removeEventListener('focusin', handleFocusIn, true);
      if (focusDebounceRef.current) clearTimeout(focusDebounceRef.current);
      if (announceDebounceRef.current) clearTimeout(announceDebounceRef.current);
      if (clearLastSpokenTimerRef.current) clearTimeout(clearLastSpokenTimerRef.current);
      if (politeTimerRef.current) clearTimeout(politeTimerRef.current);
      if (assertiveTimerRef.current) clearTimeout(assertiveTimerRef.current);
    };
  }, [preferences.auditory_orientation, speakVoiceAnnouncement]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      const activeTag = document.activeElement?.tagName?.toLowerCase();
      const isInput = activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select' || document.activeElement?.isContentEditable;

      if (e.key === 'Escape') {
        stopCurrentAudio();
        if (shortcutsModalOpen && !e.defaultPrevented) {
          setShortcutsModalOpen(false);
        }
        return;
      }

      if (e.altKey && (e.key === 'o' || e.key === 'O')) {
        e.preventDefault();
        triggerFullOrientation();
        return;
      }

      if (e.altKey && (e.key === 't' || e.key === 'T')) {
        e.preventDefault();
        const nextIsLight = !isLight;
        toggleTheme();
        announce(nextIsLight ? 'Light theme enabled.' : 'Dark theme enabled.', 'polite', true);
        return;
      }

      if (e.altKey && (e.key === 'v' || e.key === 'V')) {
        e.preventDefault();
        const nextVal = !preferences.auditory_orientation;
        updatePreference('auditory_orientation', nextVal);
        if (!nextVal) stopCurrentAudio();
        announce(
          nextVal ? 'Auditory speech cues enabled.' : 'Auditory speech cues disabled.',
          'polite',
          nextVal,
          { forceSpeak: nextVal }
        );
        return;
      }

      if ((e.altKey && (e.key === 'h' || e.key === 'H')) || (!isInput && e.key === '?')) {
        e.preventDefault();
        const nextOpen = !shortcutsModalOpen;
        setShortcutsModalOpen(nextOpen);
        announce(
          nextOpen ? 'Keyboard Shortcuts Guide opened. Press Escape to close.' : 'Shortcuts guide closed.',
          'polite',
          true
        );
        return;
      }

      if (e.altKey && (e.key === 'p' || e.key === 'P')) {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('accessed:toggle-audio'));
        return;
      }

      if (e.altKey && (e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('accessed:toggle-simplify'));
        return;
      }

      if (e.altKey && (e.key === 'a' || e.key === 'A')) {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('accessed:focus-ai'));
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [triggerFullOrientation, toggleTheme, isLight, preferences.auditory_orientation, updatePreference, announce, shortcutsModalOpen, stopCurrentAudio]);

  return (
    <AuditoryOrientationContext.Provider
      value={{
        currentOrientation,
        updateOrientation,
        announce,
        triggerFullOrientation,
        stopCurrentAudio,
        speakDocumentText,
        liveMessage,
        shortcutsModalOpen,
        openShortcutsModal: () => setShortcutsModalOpen(true),
        closeShortcutsModal: () => setShortcutsModalOpen(false)
      }}
    >
      {children}

      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
        data-testid="aria-polite-region"
      >
        {liveMessage}
      </div>

      <div
        role="alert"
        aria-live="assertive"
        aria-atomic="true"
        className="sr-only"
        data-testid="aria-assertive-region"
      >
        {assertiveMessage}
      </div>

      <KeyboardShortcutsModal
        isOpen={shortcutsModalOpen}
        onClose={() => setShortcutsModalOpen(false)}
      />
    </AuditoryOrientationContext.Provider>
  );
}

export function useAuditoryOrientation() {
  const context = useContext(AuditoryOrientationContext);
  if (!context) {
    throw new Error('useAuditoryOrientation must be used within AuditoryOrientationProvider');
  }
  return context;
}
