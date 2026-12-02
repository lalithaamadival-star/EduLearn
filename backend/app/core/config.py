from pydantic_settings import BaseSettings, SettingsConfigDict
from typing import Optional
import os

class Settings(BaseSettings):
    APP_ENV: str = "development"
    PORT: int = 8000
    HOST: str = "0.0.0.0"
    FRONTEND_URL: str = "http://localhost:5173"
    BACKEND_URL: str = "http://localhost:8000"
    CORS_ORIGINS: str = ""
    MAX_UPLOAD_BYTES: int = 50 * 1024 * 1024

    # Supabase & Database Configuration (must be supplied via environment / .env)
    SUPABASE_URL: str = ""
    SUPABASE_ANON_KEY: str = ""
    SUPABASE_SERVICE_ROLE_KEY: str = ""
    DATABASE_URL: str = ""

    # Authentication & Session Signing (supply a high-entropy AUTH_SECRET_KEY in env)
    AUTH_SECRET_KEY: str = ""
    AUTH_TOKEN_TTL_SECONDS: int = 604800
    TEACHER_INVITE_CODE: str = ""

    # Primary AI Provider (Groq)
    PRIMARY_AI_PROVIDER: str = "groq"
    GROQ_API_KEY: Optional[str] = ""
    GROQ_MODEL: str = "openai/gpt-oss-120b"

    # Secondary AI Provider (OpenRouter)
    FALLBACK_AI_PROVIDER: str = "openrouter"
    OPENROUTER_API_KEY: Optional[str] = ""
    OPENROUTER_MODEL: str = "nvidia/nemotron-3.5-super-vl:free"

    # Document Intelligence (Gemini)
    GEMINI_API_KEY: Optional[str] = ""
    GEMINI_MODEL: str = "gemini-3.8-flash"
    GEMINI_FALLBACK_MODEL: str = "gemini-3.5-flash-lite"

    # TTS Engine Configuration
    TTS_PROVIDER: str = "edge_tts" # Free human neural voices (no API key required)
    EDGE_VOICE_EN: str = "en-IN-PrabhatNeural"
    EDGE_VOICE_KN: str = "kn-IN-SapnaNeural"
    EDGE_VOICE_HI: str = "hi-IN-SwaraNeural"

    # STT Engine Configuration (Groq Whisper + Gemini Audio fallback)
    STT_PROVIDER: str = "groq"
    GROQ_STT_MODEL: str = "whisper-large-v3-turbo"

    # Local Cache
    AUDIO_CACHE_DIR: str = "./cache/audio"
    STORAGE_LOCAL_DIR: str = "./storage"

    model_config = SettingsConfigDict(
        env_file=os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))), ".env"),
        env_file_encoding="utf-8",
        extra="ignore"
    )

settings = Settings()
