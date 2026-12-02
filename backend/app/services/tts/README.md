# Neural Text-to-Speech (TTS) Service

## Overview
Neural speech synthesis and local MP3 audio caching package for EduLearn (`backend/app/services/tts`). Resolves English and Kannada neural voices, synthesizes audio via `edge_tts`, caches `.mp3` artifacts on disk, and returns an offline browser fallback payload when synthesis fails.

## Interface
- `[__init__.py:__all__]` — Re-exports `tts_service` and `TTSService` from `app.services.tts.neural_tts_service`.
- `[neural_tts_service.py:TTSService]` — Speech synthesis service class:
  - `__init__(self)` — Configures `default_en_voice`, `default_kn_voice`, and `cache_dir`, creating the cache directory on disk.
  - `resolve_voice(self, language: str = "en", text: str = "", voice_id: Optional[str] = None) -> tuple[str, str]` — Returns `(resolved_voice_id, voice_label)`.
  - `async synthesize(self, text: str, voice_id: Optional[str] = None, language: str = "en") -> Dict[str, Any]` — Returns payload containing `audio_url`, `use_browser_fallback`, `transcript`, `voice_name`, `voice_id`, `duration_estimate_sec`, and (on fallback) `error_detail`.
- `[neural_tts_service.py:tts_service]` — Module-level singleton instance `TTSService()`.

## Invariants
- `[neural_tts_service.py:TTSService.__init__]` Sets `default_en_voice` via `getattr(settings, "EDGE_VOICE_EN", "en-IN-PrabhatNeural")`, `default_kn_voice` via `getattr(settings, "EDGE_VOICE_KN", "kn-IN-SapnaNeural")`, and `cache_dir` from `settings.AUDIO_CACHE_DIR`.
- `[neural_tts_service.py:TTSService.resolve_voice]` Explicit `voice_id` overrides automatic language/script detection only when truthy and prefixed with `"kn-IN"`, `"en-US"`, or `"en-IN"`, yielding label `f"Microsoft Neural ({voice_id})"`.
- `[neural_tts_service.py:TTSService.resolve_voice]` Selects Kannada (`self.default_kn_voice`, `"Microsoft Neural (Sapna - Kannada)"`) when `language.lower().startswith("kn")` or any character in `text` falls in Unicode range `'\u0c80' <= char <= '\u0cff'`; otherwise selects English (`self.default_en_voice`, `"Microsoft Neural (Prabhat - Indian English)"`).
- `[neural_tts_service.py:TTSService._get_cache_filename]` Computes MP3 cache filenames deterministically as `f"neural_{h}.mp3"` where `h` is the SHA-256 hex digest of `f"{text}_{voice_id}"` in UTF-8.
- `[neural_tts_service.py:TTSService.synthesize]` Invokes `edge_tts.Communicate(text, voice)` without speech rate/speed parameters and accepts cached or generated files at `os.path.join(self.cache_dir, cache_filename)` only when they exist and exceed `500` bytes (`os.path.getsize(cache_filepath) > 500`).
- `[neural_tts_service.py:TTSService.synthesize]` Cache hits and valid fresh synthesis return `"audio_url": f"/api/tts/audio/{cache_filename}"` and `"use_browser_fallback": False` (`voice_name` suffixed with `" (Cached)"` on hit); exceptions or files `<= 500` bytes return `"audio_url": None`, `"use_browser_fallback": True`, `"voice_name": "Browser Web Speech Engine (Offline Fallback)"`, and `"error_detail"`.
- `[neural_tts_service.py:TTSService.synthesize]` Always includes `"transcript": text`, `"voice_id": voice`, and `"duration_estimate_sec": round(len(text.split()) / 2.5, 1)` in the response dict.

## Side Effects
- `[neural_tts_service.py:tts_service]` Instantiates `TTSService()` on module import.
- `[neural_tts_service.py:TTSService.__init__]` Creates `self.cache_dir` on disk via `os.makedirs(self.cache_dir, exist_ok=True)`.
- `[neural_tts_service.py:TTSService.synthesize]` Reads filesystem cache state (`os.path.exists`, `os.path.getsize`), lazily imports `edge_tts`, performs external Edge TTS synthesis via `edge_tts.Communicate(text, voice)`, writes MP3 files to `cache_filepath` via `await communicate.save(cache_filepath)`, and emits `logger.info` / `logger.error` logs.

## Verification
- Run: `<test-command>`
