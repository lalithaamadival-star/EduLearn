# Accessibility Feature

## Overview
Manages persisted visual, cognitive, and speech accessibility preferences, root DOM theme and typography classes, single-channel auditory spatial orientation with Edge TTS/ARIA live regions, global accessibility keyboard shortcuts, a sticky quick-settings toolbar, and a shortcuts reference modal.

## Interface
- `[AccessibilityContext.jsx:AccessibilityProvider]`: Exported React context provider initializing `preferences` from `localStorage`, applying DOM styling classes, and exposing `{ preferences, updatePreference, toggleTheme, resetPreferences, isLight }`.
- `[AccessibilityContext.jsx:useAccessibility]`: Exported hook returning `{ preferences, updatePreference, toggleTheme, resetPreferences, isLight }`.
- `[AccessibilityContext.jsx:defaultPreferences]`: Default preferences schema (`auditory_orientation`, `read_ai_responses_aloud`, `read_lesson_content_aloud`, `navigation_announcements`, `verbosity`, `voice_identifier`, `speech_rate`, `font_size_scale`, `theme`, `high_contrast`, `reduced_motion`, `focus_mode`, `dyslexia_font`, `selected_language`).
- `[AuditoryOrientationContext.jsx:AuditoryOrientationProvider]`: Exported React context provider exposing `{ currentOrientation, updateOrientation, announce, triggerFullOrientation, stopCurrentAudio, liveMessage, shortcutsModalOpen, openShortcutsModal, closeShortcutsModal }`, rendering ARIA live regions (`data-testid="aria-polite-region"`, `data-testid="aria-assertive-region"`) and `<KeyboardShortcutsModal>`, and registering global shortcuts (`Escape`, `Alt+O`, `Alt+T`, `Alt+V`, `Alt+H` / `?`, `Alt+P` -> `'accessed:toggle-audio'`, `Alt+S` -> `'accessed:toggle-simplify'`, `Alt+A` -> `'accessed:focus-ai'`).
- `[AuditoryOrientationContext.jsx:useAuditoryOrientation]`: Exported hook returning the `AuditoryOrientationContext` value.
- `[KeyboardShortcutsModal.jsx:KeyboardShortcutsModal]`: Exported modal component accepting `{ isOpen, onClose }` that displays categorized keyboard shortcuts (`Global Accessibility Keys`, `Screen-Reader & Keyboard Navigation`, `Lesson Reader & Media Controls`).
- `[OrientationBar.jsx:OrientationBar]`: Exported sticky `<nav>` toolbar rendering orientation announcement, shortcuts guide, auditory orientation toggle, light/dark theme toggle (`handleToggleTheme`), `high_contrast` toggle, `focus_mode` toggle, and `selected_language` menu (`showLanguageMenu`).

## Invariants
- `[AccessibilityContext.jsx:useAccessibility]`: Throws `Error('useAccessibility must be used within AccessibilityProvider')` when called outside `AccessibilityProvider`.
- `[AccessibilityContext.jsx:AccessibilityProvider]`: High contrast overrides light theme: when `preferences.high_contrast` is true, `body` gets `theme-high-contrast` without `theme-light`, `document.documentElement.style.colorScheme` is `'dark'`, and `isLight` (`preferences.theme === 'light' && !preferences.high_contrast`) is false; `toggleTheme()` resets `high_contrast` to `false`.
- `[AccessibilityContext.jsx:AccessibilityProvider]`: Stored preferences from `'accessed_a11y_prefs'` are merged over `defaultPreferences` with `read_ai_responses_aloud` defaulted via `parsed.read_ai_responses_aloud ?? true`, and root font size is set to `${Math.round(preferences.font_size_scale * 16)}px`.
- `[AuditoryOrientationContext.jsx:useAuditoryOrientation]`: Throws `Error('useAuditoryOrientation must be used within AuditoryOrientationProvider')` when called outside `AuditoryOrientationProvider`.
- `[AuditoryOrientationContext.jsx:AuditoryOrientationProvider]`: Single-channel speech invariant in `speakVoiceAnnouncement` and `stopCurrentAudio`: aborts when `!preferences.auditory_orientation` or `!text || !text.trim()`, cancels prior audio/speech first, and guards playback with `currentSeqRef.current` so stale audio fetches are discarded.
- `[AuditoryOrientationContext.jsx:AuditoryOrientationProvider]`: `announce` suppresses consecutive duplicates matching `lastSpokenRef.current` (4000ms reset) and debounces speech by 50ms; `updateOrientation` announces `${newOrientation.location}.` only when both `preferences.navigation_announcements` and `newOrientation.location` are truthy.
- `[AuditoryOrientationContext.jsx:AuditoryOrientationProvider]`: `handleFocusIn` announces focused elements only when `preferences.auditory_orientation` and `isKeyboardNavRef.current` (set on `Tab`, cleared on `pointerdown`) are true, ignoring `document.body`, `#root`, un-roled structural tags with `tabIndex < 0`, and `'Item'` labels, truncating names to 75 characters with an 80ms debounce.
- `[AuditoryOrientationContext.jsx:AuditoryOrientationProvider]`: Bare `'?'` shortcut does not trigger when `document.activeElement` is an `input`, `textarea`, or `isContentEditable`.
- `[OrientationBar.jsx:OrientationBar]`: Requires both `AuditoryOrientationProvider` and `AccessibilityProvider` ancestors because it calls `useAuditoryOrientation()` and `useAccessibility()` unconditionally.

## Side Effects
- `[AccessibilityContext.jsx:AccessibilityProvider]`: Reads and writes `localStorage` key `'accessed_a11y_prefs'` (warning via `console.warn` on failure) and mutates `document.body.classList` (`theme-high-contrast`, `theme-light`, `mode-focus`, `reduced-motion`, `font-dyslexia`) and `document.documentElement.style` (`colorScheme`, `fontSize`).
- `[AuditoryOrientationContext.jsx:AuditoryOrientationProvider]`: Calls `api.synthesizeTTS(text.trim(), lang)`, caches resolved audio URLs in `audioCacheRef.current` (`Map` keyed by `` `${text.trim()}_${lang}` ``), plays HTML5 `Audio` instances (`audio.play()`), aborts pending requests and invokes `window.speechSynthesis.cancel()` in `stopCurrentAudio`, warns via `console.warn` on non-abort TTS failures, attaches/removes `window` (`keydown`, `pointerdown`) and `document` (`focusin`) listeners, dispatches `'accessed:toggle-audio'`, `'accessed:toggle-simplify'`, and `'accessed:focus-ai'` `CustomEvent`s on `window`, and schedules `setTimeout` timers (20ms, 50ms, 80ms, 4000ms).
- `[OrientationBar.jsx:OrientationBar]`: User clicks trigger `updatePreference`, `toggleTheme`, `announce`, `triggerFullOrientation`, and `openShortcutsModal`.
- `[KeyboardShortcutsModal.jsx:KeyboardShortcutsModal]`: Delegates modal rendering and close callbacks to `<Modal>`; no independent network, storage, or global DOM side effects.

## Verification
- Run: `npm run lint && npm run build` (run from `frontend/`; no `test` script is defined in `frontend/package.json`)
