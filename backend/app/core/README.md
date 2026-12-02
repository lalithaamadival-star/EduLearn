# Core Infrastructure

## Overview
Core configuration, structured logging, and authentication/authorization infrastructure for the EduLearn backend (`backend/app/core`). Loads environment-backed Pydantic settings, initializes the process-wide `accessed` stdout logger, and provides FastAPI request authentication and role-based access control dependencies.

## Interface
- `[config.py:Settings]` — `pydantic_settings.BaseSettings` subclass defining 23 configuration fields: `APP_ENV` (`"development"`), `PORT` (`8000`), `HOST` (`"0.0.0.0"`), `FRONTEND_URL` (`"http://localhost:5173"`), `BACKEND_URL` (`"http://localhost:8000"`), `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (`""`), `DATABASE_URL`, `PRIMARY_AI_PROVIDER` (`"groq"`), `GROQ_API_KEY` (`""`), `GROQ_MODEL` (`"openai/gpt-oss-120b"`), `FALLBACK_AI_PROVIDER` (`"openrouter"`), `OPENROUTER_API_KEY` (`""`), `OPENROUTER_MODEL` (`"nvidia/nemotron-3.5-super-vl:free"`), `GEMINI_API_KEY` (`""`), `GEMINI_MODEL` (`"gemini-3.8-flash"`), `GEMINI_FALLBACK_MODEL` (`"gemini-3.5-flash-lite"`), `TTS_PROVIDER` (`"edge_tts"`), `EDGE_VOICE_EN` (`"en-IN-PrabhatNeural"`), `EDGE_VOICE_KN` (`"kn-IN-SapnaNeural"`), `AUDIO_CACHE_DIR` (`"./cache/audio"`), and `STORAGE_LOCAL_DIR` (`"./storage"`).
- `[config.py:Settings.model_config]` — `SettingsConfigDict` pointing `env_file` three directory levels above `config.py` (`backend/.env`) with `env_file_encoding="utf-8"` and `extra="ignore"`.
- `[config.py:settings]` — Module-level `Settings()` singleton instance.
- `[logging.py:setup_logging]` — Function returning `logging.Logger("accessed")` configured at `logging.INFO` with a `sys.stdout` `StreamHandler` formatted as `"[%(asctime)s] [%(levelname)s] [AccessEd:%(name)s] - %(message)s"`.
- `[logging.py:logger]` — Module-level `logging.Logger` instance created by `setup_logging()`.
- `[security.py:get_current_user]` — Async FastAPI dependency `get_current_user(authorization: Optional[str] = Header(None)) -> Dict[str, Any]` resolving user profiles (`id`, `email`, `full_name`, `role`, `organization`) via in-memory cache, direct PostgreSQL query, or Supabase Auth.
- `[security.py:require_role]` — Dependency factory `require_role(required_role: str)` returning async `role_checker(user: Dict[str, Any] = Depends(get_current_user))` enforcing role access.

## Invariants
- `[config.py:Settings.model_config]` Resolves `.env` relative to `__file__` (three parent directories up) in UTF-8 and silently ignores undefined environment variables (`extra="ignore"`).
- `[logging.py:setup_logging]` Guards handler attachment with `if not logger.handlers:`, preventing duplicate `StreamHandler` registrations across repeated calls while setting logger level to `logging.INFO`.
- `[security.py:get_current_user]` Rejects missing `Authorization` headers (`"Authorization header missing. Please sign in."`) and empty tokens after `authorization.replace("Bearer ", "").strip()` (`"Bearer token empty. Please sign in."`) with HTTP `401`.
- `[security.py:get_current_user]` Derives `user_id = token.replace("bearer_", "").strip()`; if `user_id` exists in `data_store.profiles`, returns that cached profile immediately without querying PostgreSQL or Supabase Auth.
- `[security.py:get_current_user]` Direct PostgreSQL lookup queries `public.profiles` by `id::text = %s OR email = %s` with `(user_id, user_id)` and catches exceptions to fall through to Supabase Auth verification.
- `[security.py:get_current_user]` Supabase Auth fallback runs only when both `settings.SUPABASE_URL` and `settings.SUPABASE_ANON_KEY` are truthy, sends `GET {settings.SUPABASE_URL}/auth/v1/user` (`timeout=5.0`), accepts only HTTP `200`, defaults `user_metadata` (`full_name` to `email`, `role` to `"STUDENT"`, `organization` to `"AccessEd"`), and raises HTTP `401` (`"Invalid or expired session. Please sign in again."`) if all three checks fail.
- `[security.py:require_role]` Permits requests only when `user.get("role", "STUDENT")` equals `required_role` or `"ADMIN"`; otherwise raises HTTP `403` (`f"Access denied: {required_role} role required."`).

## Side Effects
- `[config.py:settings]` Instantiates `Settings()` at module import time, reading OS environment variables and `backend/.env`.
- `[logging.py:logger]` Invokes `setup_logging()` at module import time, mutating the global Python `logging` registry for `"accessed"` and attaching a `sys.stdout` handler.
- `[security.py:get_current_user]` Lazily imports `app.repositories.store.data_store`, opens/closes a DB connection via `data_store._get_connection()` to query `public.profiles`, performs outbound HTTPS `GET` requests to `{settings.SUPABASE_URL}/auth/v1/user` via `httpx.AsyncClient` on DB misses, mutates in-memory cache `data_store.profiles`, and writes `logger.error` / `logger.warning` entries to `sys.stdout`.

## Verification
- Run: `<test-command>`
