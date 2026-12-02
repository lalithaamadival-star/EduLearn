import os
import re
from typing import Dict, Any, Literal
from fastapi import APIRouter, HTTPException, Depends
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from app.models.schemas import TTSRequest, TTSResponse
from app.services.tts.neural_tts_service import tts_service
from app.core.config import settings
from app.core.security import get_current_user

_VALID_TTS_FILENAME_RE = re.compile(r"^neural_[0-9a-f]{64}\.mp3$")

router = APIRouter(prefix="/api/tts", tags=["Text-to-Speech Engine"])


class TTSPreviewRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=600)
    language: Literal["en", "kn", "hi"] = "en"
    speed: float = Field(default=1.0, ge=0.5, le=2.0)


@router.get("/voices")
async def list_configured_voices():
    """
    Returns active Neural Voice configuration for English, Kannada, and Hindi.
    """
    return {
        "active_provider": settings.TTS_PROVIDER,
        "voices": [
            {
                "language": "en",
                "label": "Microsoft Neural (Prabhat - Indian English)",
                "voice_id": settings.EDGE_VOICE_EN,
                "provider": "edge_tts",
                "tier": "free_human_neural",
                "is_default": True,
            },
            {
                "language": "kn",
                "label": "Microsoft Neural (Sapna - Kannada)",
                "voice_id": settings.EDGE_VOICE_KN,
                "provider": "edge_tts",
                "tier": "free_human_neural",
                "is_default": False,
            },
            {
                "language": "hi",
                "label": "Microsoft Neural (Swara - Hindi)",
                "voice_id": settings.EDGE_VOICE_HI,
                "provider": "edge_tts",
                "tier": "free_human_neural",
                "is_default": False,
            },
        ],
    }


@router.post("", response_model=TTSResponse)
@router.post("/synthesize", response_model=TTSResponse)
async def generate_speech(req: TTSRequest, user: Dict[str, Any] = Depends(get_current_user)):
    """
    Synthesizes natural speech using Microsoft Neural Speech Models (Edge TTS)
    with bounded speed-keyed audio caching.
    Supports English (Prabhat), Kannada (Sapna), and Hindi (Swara).
    """
    res = await tts_service.synthesize(
        text=req.text,
        voice_id=req.voice_id,
        language=req.language or "en",
        speed=req.speed,
    )

    return TTSResponse(
        audio_url=res.get("audio_url"),
        use_browser_fallback=res.get("use_browser_fallback", False),
        transcript=res.get("transcript", req.text),
        voice_name=res.get("voice_name", "Neural Voice"),
        voice_id=res.get("voice_id"),
        duration_estimate_sec=res.get("duration_estimate_sec", 5.0),
        error_detail=res.get("error_detail"),
    )


@router.post("/preview", response_model=TTSResponse)
async def preview_speech(req: TTSPreviewRequest):
    """
    Bounded public Edge TTS preview endpoint for pre-login accessibility demos (EN/KN/HI).
    """
    res = await tts_service.synthesize(
        text=req.text,
        voice_id=None,
        language=req.language,
        speed=req.speed,
    )

    return TTSResponse(
        audio_url=res.get("audio_url"),
        use_browser_fallback=res.get("use_browser_fallback", False),
        transcript=res.get("transcript", req.text),
        voice_name=res.get("voice_name", "Neural Voice"),
        voice_id=res.get("voice_id"),
        duration_estimate_sec=res.get("duration_estimate_sec", 5.0),
        error_detail=res.get("error_detail"),
    )


@router.get("/audio/{filename}")
async def get_cached_audio(filename: str):
    """
    Serves cached neural audio streams by 64-hex SHA-256 content key with path traversal defense.
    Note: HTML <audio src> elements cannot attach Authorization headers directly; unguessable SHA-256 keys scope cache access.
    """
    safe_name = os.path.basename(filename)
    if safe_name != filename or not _VALID_TTS_FILENAME_RE.match(safe_name):
        raise HTTPException(status_code=400, detail="Invalid audio filename")

    cache_root = os.path.realpath(settings.AUDIO_CACHE_DIR)
    filepath = os.path.realpath(os.path.join(cache_root, safe_name))
    if os.path.commonpath([cache_root, filepath]) != cache_root:
        raise HTTPException(status_code=400, detail="Invalid audio path")

    if not os.path.exists(filepath):
        raise HTTPException(status_code=404, detail="Audio file not found")
    return FileResponse(filepath, media_type="audio/mpeg")
