import asyncio
import hashlib
import os
from typing import Dict, Any, Optional
from app.core.config import settings
from app.core.logging import logger

_MAX_CACHE_FILES = 200
_MIN_AUDIO_BYTES = 500


class TTSService:
    """
    High-Fidelity Neural Speech Synthesis Service.
    Powered by Microsoft Neural Speech Models (Edge TTS) for natural, human-sounding
    narration in English (Prabhat), Kannada (Sapna), and Hindi (Swara) with bounded atomic caching.
    """

    def __init__(self):
        self.default_en_voice = getattr(settings, "EDGE_VOICE_EN", "en-IN-PrabhatNeural")
        self.default_kn_voice = getattr(settings, "EDGE_VOICE_KN", "kn-IN-SapnaNeural")
        self.default_hi_voice = getattr(settings, "EDGE_VOICE_HI", "hi-IN-SwaraNeural")
        self.cache_dir = settings.AUDIO_CACHE_DIR
        os.makedirs(self.cache_dir, exist_ok=True)
        self._key_locks: Dict[str, asyncio.Lock] = {}

    def _get_lock(self, cache_key: str) -> asyncio.Lock:
        lock = self._key_locks.get(cache_key)
        if lock is None:
            lock = asyncio.Lock()
            self._key_locks[cache_key] = lock
        return lock

    @staticmethod
    def _format_edge_rate(speed: float) -> str:
        clamped = max(0.5, min(2.0, float(speed or 1.0)))
        delta_pct = round((clamped - 1.0) * 100)
        return f"{delta_pct:+d}%"

    def resolve_voice(self, language: str = "en", text: str = "", voice_id: Optional[str] = None) -> tuple[str, str]:
        """
        Resolves the appropriate neural voice and human-friendly name.
        Kannada: kn-IN-SapnaNeural
        Hindi: hi-IN-SwaraNeural
        English: en-IN-PrabhatNeural
        """
        lang_norm = (language or "en").strip().lower()
        has_kannada_chars = any("\u0c80" <= char <= "\u0cff" for char in text)
        has_hindi_chars = any("\u0900" <= char <= "\u097f" for char in text)

        if voice_id and voice_id.startswith(("kn-IN", "hi-IN", "en-US", "en-IN")):
            resolved_id = voice_id
            label = f"Microsoft Neural ({voice_id})"
        elif lang_norm.startswith("kn") or has_kannada_chars:
            resolved_id = self.default_kn_voice
            label = "Microsoft Neural (Sapna - Kannada)"
        elif lang_norm.startswith("hi") or has_hindi_chars:
            resolved_id = self.default_hi_voice
            label = "Microsoft Neural (Swara - Hindi)"
        else:
            resolved_id = self.default_en_voice
            label = "Microsoft Neural (Prabhat - Indian English)"

        return resolved_id, label

    def _get_cache_filename(self, text: str, voice_id: str, rate_str: str = "+0%") -> str:
        key = f"{text}_{voice_id}_{rate_str}".encode("utf-8")
        h = hashlib.sha256(key).hexdigest()
        return f"neural_{h}.mp3"

    def _prune_cache_if_needed(self):
        try:
            entries = [
                os.path.join(self.cache_dir, name)
                for name in os.listdir(self.cache_dir)
                if name.endswith(".mp3")
            ]
            if len(entries) <= _MAX_CACHE_FILES:
                return
            entries.sort(key=lambda p: os.path.getmtime(p))
            for stale_path in entries[: len(entries) - _MAX_CACHE_FILES]:
                try:
                    os.remove(stale_path)
                except OSError:
                    pass
        except OSError as e:
            logger.warning(f"TTS cache pruning skipped: {e}")

    async def synthesize(
        self,
        text: str,
        voice_id: Optional[str] = None,
        language: str = "en",
        speed: float = 1.0,
    ) -> Dict[str, Any]:
        """
        Synthesizes human-sounding speech using native neural models with per-key locked atomic caching.
        Always returns the accessible transcript.
        """
        voice, voice_label = self.resolve_voice(language=language, text=text, voice_id=voice_id)
        rate_str = self._format_edge_rate(speed)
        cache_filename = self._get_cache_filename(text, voice, rate_str)
        cache_filepath = os.path.join(self.cache_dir, cache_filename)
        clamped_speed = max(0.5, min(2.0, float(speed or 1.0)))
        est_sec = round(max(1.0, (len(text.split()) / (2.5 * clamped_speed))), 1)

        provider = (getattr(settings, "TTS_PROVIDER", "edge_tts") or "edge_tts").strip().lower()
        if provider == "browser":
            return {
                "audio_url": None,
                "use_browser_fallback": True,
                "transcript": text,
                "voice_name": "Browser Web Speech Engine",
                "voice_id": voice,
                "duration_estimate_sec": est_sec,
            }

        if os.path.exists(cache_filepath) and os.path.getsize(cache_filepath) > _MIN_AUDIO_BYTES:
            try:
                os.utime(cache_filepath, None)
            except OSError:
                pass
            return {
                "audio_url": f"/api/tts/audio/{cache_filename}",
                "use_browser_fallback": False,
                "transcript": text,
                "voice_name": f"{voice_label} (Cached)",
                "voice_id": voice,
                "duration_estimate_sec": est_sec,
            }

        async with self._get_lock(cache_filename):
            if os.path.exists(cache_filepath) and os.path.getsize(cache_filepath) > _MIN_AUDIO_BYTES:
                return {
                    "audio_url": f"/api/tts/audio/{cache_filename}",
                    "use_browser_fallback": False,
                    "transcript": text,
                    "voice_name": f"{voice_label} (Cached)",
                    "voice_id": voice,
                    "duration_estimate_sec": est_sec,
                }

            tmp_filepath = f"{cache_filepath}.{os.getpid()}.tmp"
            try:
                import edge_tts

                logger.info(f"Generating neural audio via {voice} ({len(text)} chars, rate={rate_str})")
                communicate = edge_tts.Communicate(text, voice, rate=rate_str)
                await communicate.save(tmp_filepath)

                if os.path.exists(tmp_filepath) and os.path.getsize(tmp_filepath) > _MIN_AUDIO_BYTES:
                    os.replace(tmp_filepath, cache_filepath)
                    self._prune_cache_if_needed()
                    return {
                        "audio_url": f"/api/tts/audio/{cache_filename}",
                        "use_browser_fallback": False,
                        "transcript": text,
                        "voice_name": voice_label,
                        "voice_id": voice,
                        "duration_estimate_sec": est_sec,
                    }
            except Exception as e:
                logger.error(f"Neural TTS synthesis error: {e}")
            finally:
                if os.path.exists(tmp_filepath):
                    try:
                        os.remove(tmp_filepath)
                    except OSError:
                        pass

        return {
            "audio_url": None,
            "use_browser_fallback": True,
            "transcript": text,
            "voice_name": "Browser Web Speech Engine (Offline Fallback)",
            "voice_id": voice,
            "duration_estimate_sec": est_sec,
            "error_detail": "Online neural synthesis unavailable. Using browser speech engine.",
        }


tts_service = TTSService()
