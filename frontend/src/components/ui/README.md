# UI Components

## Overview
Reusable Tailwind-styled React UI primitives and accessibility controls covering buttons, badges, switches, modal/drawer overlays, bespoke vector icons, and an audio narration player with backend TTS synthesis and Web Speech fallback.

## Interface
- `[AudioPlayer.jsx:AudioPlayer]`: Exported narration player accepting `{ audioUrl, transcript, title = "Audio Narrative", voiceName = "Neural Audio", language = "en", voiceId = null }`, with internal `cycleRate` stepping through `[0.85, 1.0, 1.25, 1.5]`.
- `[Badge.jsx:Badge]`: Exported status badge accepting `{ children, variant = 'neutral', size = 'sm', className = '' }` backed by `variantStyles` (`'neutral'`, `'primary'`, `'success'`, `'warning'`, `'info'`, `'contrast'`) and `sizeStyles` (`'sm'`, `'md'`).
- `[Button.jsx:Button]`: Exported button accepting `{ children, variant = 'primary', size = 'md', className = '', disabled = false, loading = false, ariaLabel, onClick, type = 'button', icon: Icon, ...props }` backed by `variantStyles` (`'primary'`, `'secondary'`, `'outline'`, `'ghost'`, `'accent'`, `'danger'`) and `sizeStyles` (`'sm'`, `'md'`, `'lg'`).
- `[Button.jsx:IconButton]`: Exported icon-only button accepting `{ icon: Icon, label, onClick, className = '', variant = 'ghost', size = 'md', active = false, ...props }` with `sizeStyles` (`'sm'`, `'md'`, `'lg'`) and `activeStyles`.
- `[Drawer.jsx:Drawer]`: Exported slide-over dialog accepting `{ isOpen, onClose, title, children, position = 'right', width = 'w-96' }` with `positionClass` (`'right-0 top-0 bottom-0'` vs `'left-0 top-0 bottom-0'`).
- `[Modal.jsx:Modal]`: Exported modal dialog accepting `{ isOpen, onClose, title, children, maxWidth = 'max-w-xl' }`.
- `[Switch.jsx:Switch]`: Exported accessible toggle switch accepting `{ checked, onChange, label, description, id, disabled = false }`.
- `[SymbolIcon.jsx:SymbolIcon]`: Exported SVG icon component accepting `{ name, className = "w-5 h-5", title }` backed by `glyphs` (`'accessibility'`, `'ai'`, `'audio'`, `'learning'`, `'progress'`, `'document'`, `'processing'`, `'orientation'`, `'multimodal'`, `'simplify'`, `'check'`, `'focus'`).

## Invariants
- `[AudioPlayer.jsx:AudioPlayer]`: When `transcript`, `language`, `voiceId`, or `audioUrl` changes, `stopPlayback()` runs, `activeAudioUrl` resets to `audioUrl || null`, `currentVoiceName` resets to `voiceName`, and `infoMessage` clears to `null`.
- `[AudioPlayer.jsx:AudioPlayer]`: Changing `rate` updates `audioRef.current.playbackRate` if mounted; `cycleRate` restricts `rate` to `[0.85, 1.0, 1.25, 1.5]`; the Play/Pause `Button` is disabled while `isLoading` is true.
- `[AudioPlayer.jsx:startPlayback]`: Calls `stopCurrentAudio()` before starting playback, invokes `api.synthesizeTTS` only when `transcript` is truthy, and prefixes relative `res.audio_url` paths not starting with `'http'` with `import.meta.env.VITE_API_BASE_URL || 'https://edulearn-backend-n787.onrender.com'`.
- `[AudioPlayer.jsx:fallbackToWebSpeech]`: Only invokes speech synthesis when `typeof window !== 'undefined' && 'speechSynthesis' in window && transcript` (otherwise sets `isPlaying` to `false`), mapping `language === 'kn'` to `'kn-IN'` and others to `'en-US'`.
- `[Button.jsx:Button]`: Disables the underlying `<button>` when `disabled || loading` is true, sets `aria-busy={loading}`, and replaces `Icon` with a loading spinner while `loading` is true.
- `[Button.jsx:IconButton]`: Always sets `type="button"`, `aria-label={label}`, `title={label}`, `aria-hidden="true"` on `Icon`, and renders `<span className="sr-only">{label}</span>`.
- `[Drawer.jsx:Drawer]`: Returns `null` when `!isOpen`; when open, sets `role="dialog"` and `aria-modal="true"`, moves focus to `drawerRef.current`, stops click propagation on the panel, and closes on `Escape`, backdrop click, or close button.
- `[Modal.jsx:Modal]`: Returns `null` when `!isOpen`; uses `wasOpenRef` and `onCloseRef` so focus capture/restoration runs only on open/close transitions, sets `role="dialog"`, `aria-modal="true"`, and `aria-labelledby="modal-headline"`, and dismisses on `Escape` or close button (not backdrop click).
- `[Switch.jsx:Switch]`: Renders `<button type="button" role="switch">` with `aria-checked={checked}`, pairs `<label htmlFor={switchId}>` with `id={switchId}`, and ignores clicks when `disabled` is true.
- `[SymbolIcon.jsx:SymbolIcon]`: Falls back to `glyphs.accessibility` for unrecognized `name` values and sets `role="img"` with `aria-label={title || name}`.

## Side Effects
- `[AudioPlayer.jsx:AudioPlayer]`: Attaches and cleans up a `window` `'accessed:toggle-audio'` event listener on every render (effect has no dependency array) and mutates `audioRef.current.playbackRate` on `rate` changes.
- `[AudioPlayer.jsx:startPlayback]`: Performs network requests via `api.synthesizeTTS(transcript, language, voiceId)`, calls `stopCurrentAudio()` and `announce(...)` from `AuditoryOrientationContext`, sets `audioRef.current.src` and `playbackRate` inside an 80ms `setTimeout`, calls `audioRef.current.play()`, and logs errors via `console.warn` / `console.error`.
- `[AudioPlayer.jsx:fallbackToWebSpeech]`: Calls `window.speechSynthesis.cancel()` and `window.speechSynthesis.speak(utterance)`, invokes `announce(...)`, and logs errors via `console.warn`.
- `[AudioPlayer.jsx:stopPlayback]`: Calls `audioRef.current.pause()` and `window.speechSynthesis.cancel()`.
- `[AudioPlayer.jsx:cycleRate]`: Calls `announce(...)` on rate updates; `<audio>` `onEnded` and Stop `IconButton` call `announce(...)`, while `<audio>` `onError` logs via `console.warn`.
- `[Drawer.jsx:Drawer]`: Reads `document.activeElement`, focuses `drawerRef.current`, restores focus to `triggerRef.current` on cleanup, and registers/removes a `'keydown'` listener on `window`.
- `[Modal.jsx:Modal]`: Reads `document.activeElement`, focuses `modalRef.current`, restores focus to `previousFocusRef.current` on close, and registers/removes a `'keydown'` listener on `window` while open.

## Verification
- Run: `npm run lint && npm run build` (run from `frontend/`; no `test` script is defined in `frontend/package.json`)
