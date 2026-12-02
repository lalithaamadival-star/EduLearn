from typing import Dict, Any
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from app.core.security import get_current_user

router = APIRouter(prefix="/api/speech", tags=["Speech Recognition"])
_MAX_SPEECH_BYTES = 10 * 1024 * 1024


@router.post("/transcribe")
async def transcribe_audio(
    file: UploadFile = File(...),
    user: Dict[str, Any] = Depends(get_current_user),
):
    """
    Speech transcription endpoint.
    Server-side ASR is disabled in this deployment; instructs the client to use Web Speech API or text input.
    """
    content = await file.read(_MAX_SPEECH_BYTES + 1)
    if len(content) > _MAX_SPEECH_BYTES:
        raise HTTPException(status_code=413, detail="Audio upload exceeds 10 MB limit.")

    return {
        "status": "browser_fallback_required",
        "server_stt_supported": False,
        "use_browser_speech": True,
        "transcribed_text": None,
        "message": "Server-side speech transcription is not configured. Use browser Web Speech recognition or keyboard entry.",
        "file_name": file.filename,
    }
