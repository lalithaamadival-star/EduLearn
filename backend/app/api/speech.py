import base64
from typing import Dict, Any, Optional, Tuple
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
import httpx
from app.core.config import settings
from app.core.logging import logger
from app.core.security import get_current_user

router = APIRouter(prefix="/api/speech", tags=["Speech Recognition"])
_MAX_SPEECH_BYTES = 10 * 1024 * 1024
_ALLOWED_STT_LANGS = {"en", "kn", "hi"}
_GEMINI_AUDIO_MIMES = {
    "audio/webm",
    "audio/ogg",
    "audio/wav",
    "audio/x-wav",
    "audio/mpeg",
    "audio/mp3",
    "audio/mp4",
    "audio/m4a",
    "audio/flac",
}


def _normalize_language(raw: Optional[str]) -> Optional[str]:
    if not raw:
        return None
    code = raw.strip().lower().split("-")[0]
    return code if code in _ALLOWED_STT_LANGS else None


def _normalize_audio_mime(raw_mime: Optional[str], filename: Optional[str]) -> str:
    clean = (raw_mime or "").split(";")[0].strip().lower()
    if clean in _GEMINI_AUDIO_MIMES:
        return clean
    lower_name = (filename or "").lower()
    if lower_name.endswith(".mp3"):
        return "audio/mp3"
    if lower_name.endswith(".wav"):
        return "audio/wav"
    if lower_name.endswith(".ogg"):
        return "audio/ogg"
    if lower_name.endswith(".m4a") or lower_name.endswith(".mp4"):
        return "audio/mp4"
    if lower_name.endswith(".flac"):
        return "audio/flac"
    return "audio/webm"


async def _transcribe_with_groq(
    audio_bytes: bytes,
    filename: str,
    mime_type: str,
    lang_code: Optional[str],
) -> Tuple[Optional[str], Optional[str]]:
    api_key = (settings.GROQ_API_KEY or "").strip()
    if not api_key:
        return None, "Groq API key not configured"

    model_name = (getattr(settings, "GROQ_STT_MODEL", None) or "whisper-large-v3-turbo").strip()
    data: Dict[str, str] = {"model": model_name, "response_format": "json"}
    if lang_code:
        data["language"] = lang_code

    files = {"file": (filename or "voice-input.webm", audio_bytes, mime_type or "audio/webm")}
    headers = {"Authorization": f"Bearer {api_key}"}

    try:
        async with httpx.AsyncClient(timeout=25.0) as client:
            resp = await client.post(
                "https://api.groq.com/openai/v1/audio/transcriptions",
                headers=headers,
                data=data,
                files=files,
            )
            if resp.status_code != 200:
                logger.warning(f"Groq STT HTTP {resp.status_code}: {resp.text[:200]}")
                return None, f"Groq STT returned HTTP {resp.status_code}"
            payload = resp.json()
            text = (payload.get("text") or "").strip()
            if not text:
                return None, "Empty transcript returned by Groq STT"
            return text, None
    except Exception as e:
        logger.warning(f"Groq STT request error: {e}")
        return None, str(e)


async def _transcribe_with_gemini(
    audio_bytes: bytes,
    mime_type: str,
    lang_code: Optional[str],
) -> Tuple[Optional[str], Optional[str]]:
    api_key = (settings.GEMINI_API_KEY or "").strip()
    if not api_key:
        return None, "Gemini API key not configured"

    model = (settings.GEMINI_MODEL or "gemini-3.8-flash").strip()
    endpoint = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    lang_hint = f" (expected language code: {lang_code})" if lang_code else ""
    payload = {
        "contents": [
            {
                "parts": [
                    {
                        "text": (
                            "Transcribe the spoken audio verbatim as plain text"
                            f"{lang_hint}. Return only the spoken words without markdown or commentary."
                        )
                    },
                    {
                        "inlineData": {
                            "mimeType": mime_type,
                            "data": base64.b64encode(audio_bytes).decode("ascii"),
                        }
                    },
                ]
            }
        ],
        "generationConfig": {"temperature": 0.0},
    }
    headers = {
        "Content-Type": "application/json",
        "x-goog-api-key": api_key,
    }
    try:
        async with httpx.AsyncClient(timeout=25.0) as client:
            resp = await client.post(endpoint, headers=headers, json=payload)
            if resp.status_code != 200:
                logger.warning(f"Gemini STT HTTP {resp.status_code}: {resp.text[:200]}")
                return None, f"Gemini STT returned HTTP {resp.status_code}"
            data = resp.json()
            candidates = data.get("candidates") or []
            if not candidates or not isinstance(candidates[0], dict):
                return None, "Empty candidates from Gemini STT"
            parts = (candidates[0].get("content") or {}).get("parts") or []
            if not parts or not isinstance(parts[0], dict):
                return None, "Empty content parts from Gemini STT"
            text = (parts[0].get("text") or "").strip()
            if not text:
                return None, "Empty transcript returned by Gemini STT"
            return text, None
    except Exception as e:
        logger.warning(f"Gemini STT request error: {e}")
        return None, str(e)


@router.get("/config")
async def get_speech_config():
    """Returns active server-side STT engine metadata without exposing secrets."""
    groq_ready = bool((settings.GROQ_API_KEY or "").strip())
    gemini_ready = bool((settings.GEMINI_API_KEY or "").strip())
    return {
        "stt_enabled": groq_ready or gemini_ready,
        "provider": getattr(settings, "STT_PROVIDER", "groq"),
        "groq_model": getattr(settings, "GROQ_STT_MODEL", "whisper-large-v3-turbo"),
        "supported_languages": ["en", "kn", "hi"],
    }


@router.post("/transcribe")
async def transcribe_audio(
    file: UploadFile = File(...),
    language: Optional[str] = Form(None),
    user: Dict[str, Any] = Depends(get_current_user),
):
    """
    Transcribes uploaded speech audio using Groq Whisper (primary) and Gemini Audio (fallback).
    Falls back cleanly to instructing browser Web Speech recognition if providers are unavailable.
    """
    content = await file.read(_MAX_SPEECH_BYTES + 1)
    if len(content) > _MAX_SPEECH_BYTES:
        raise HTTPException(status_code=413, detail="Audio upload exceeds 10 MB limit.")
    if len(content) == 0:
        raise HTTPException(status_code=400, detail="Empty audio upload cannot be transcribed.")

    lang_code = _normalize_language(language)
    mime_type = _normalize_audio_mime(file.content_type, file.filename)
    stt_mode = (getattr(settings, "STT_PROVIDER", "groq") or "groq").strip().lower()

    if stt_mode != "browser":
        transcript, groq_err = await _transcribe_with_groq(
            audio_bytes=content,
            filename=file.filename or "voice-input.webm",
            mime_type=mime_type,
            lang_code=lang_code,
        )
        if transcript:
            return {
                "status": "ok",
                "provider_used": f"groq:{getattr(settings, 'GROQ_STT_MODEL', 'whisper-large-v3-turbo')}",
                "server_stt_supported": True,
                "use_browser_speech": False,
                "transcribed_text": transcript,
                "language": lang_code or "auto",
                "file_name": file.filename,
            }

        transcript_gem, gem_err = await _transcribe_with_gemini(
            audio_bytes=content,
            mime_type=mime_type,
            lang_code=lang_code,
        )
        if transcript_gem:
            return {
                "status": "ok",
                "provider_used": f"gemini:{settings.GEMINI_MODEL}",
                "server_stt_supported": True,
                "use_browser_speech": False,
                "transcribed_text": transcript_gem,
                "language": lang_code or "auto",
                "file_name": file.filename,
            }
        logger.info(f"STT fallback to browser Web Speech (groq={groq_err}, gemini={gem_err})")

    return {
        "status": "browser_fallback_required",
        "server_stt_supported": bool((settings.GROQ_API_KEY or "").strip() or (settings.GEMINI_API_KEY or "").strip()),
        "use_browser_speech": True,
        "transcribed_text": None,
        "language": lang_code or "auto",
        "message": "Live server speech transcription unavailable. Use browser Web Speech recognition or keyboard entry.",
        "file_name": file.filename,
    }
