# AccessEd Backend Application (`app`)

## Overview
FastAPI ASGI application package for EduLearn (`backend/app`), wiring CORS middleware, lifespan logging, global exception handling, system health reporting, and all 13 domain API routers while coordinating core settings/security, Pydantic schemas, PostgreSQL/in-memory persistence, and AI/OCR/TTS services.

## Interface
- `[main.py:app]` — `FastAPI` ASGI instance (`title="AccessEd Inclusive Learning & Accessibility Ecosystem API"`, `version="1.0.0"`, `lifespan=lifespan`) mounting all 13 `app.api` routers (`auth`, `students`, `teachers`, `courses`, `lessons`, `quizzes`, `assignments`, `ai`, `tts`, `speech`, `documents`, `progress`, `accessibility`) via `app.include_router(...)` without prefix or dependency overrides.
- `[main.py:lifespan]` — `@asynccontextmanager` async lifecycle handler `lifespan(app: FastAPI)` managing startup and shutdown logging.
- `[main.py:origins]` & `[main.py:app.add_middleware]` — CORS configuration (`[settings.FRONTEND_URL, "http://localhost:5173", "http://127.0.0.1:5173", "http://localhost:3000", "*"]`) registered via `CORSMiddleware` with `allow_credentials=True`, `allow_methods=["*"]`, and `allow_headers=["*"]`.
- `[main.py:global_exception_handler]` — `@app.exception_handler(Exception)` handler returning HTTP `500` JSON with fixed user-safe `error` and `suggestion` fields.
- `[main.py:health_check]` — `GET /health` endpoint returning `status`, `service`, `version`, `primary_ai`, `fallback_ai`, and `accessibility_engine`.
- `[main.py:__main__]` — Direct runner invoking `uvicorn.run("app.main:app", host=settings.HOST, port=settings.PORT, reload=True)`.
- Subdirectories:
  - `api`: [./api/README.md](./api/README.md) — 13 FastAPI domain routers (`/api/accessibility`, `/api/ai`, `/api/assignments`, `/api/auth`, `/api/courses`, `/api/documents`, `/api/lessons`, `/api/progress`, `/api/quizzes`, `/api/speech`, `/api/students`, `/api/teachers`, `/api/tts`).
  - `core`: [./core/README.md](./core/README.md) — Pydantic `Settings`, `accessed` stdout logger, and `get_current_user` / `require_role` auth dependencies.
  - `models`: [./models/README.md](./models/README.md) — 17 Pydantic v2 request/response data schemas.
  - `repositories`: [./repositories/README.md](./repositories/README.md) — `LiveSupabaseDataStore` (`data_store`) PostgreSQL persistence and 14 in-memory caches.
  - `services`: [./services/README.md](./services/README.md) — AI orchestration, Gemini OCR/document intelligence, and neural `edge_tts` synthesis services.

## Invariants
- `[main.py:global_exception_handler]` Converts any unhandled `Exception` into HTTP `500` with a fixed sanitized JSON payload (`error` and `suggestion`), preventing raw exception strings or tracebacks from leaking to clients.
- `[main.py:lifespan]` Suppresses `asyncio.CancelledError` and `KeyboardInterrupt` during shutdown (`pass`) and guarantees shutdown logging in `finally`.
- `[main.py:origins]` Always includes `"*"` alongside `settings.FRONTEND_URL` and local dev origins with `allow_credentials=True`, `allow_methods=["*"]`, and `allow_headers=["*"]`.
- `[main.py:health_check]` Reports `status="healthy"` and `accessibility_engine="active"` statically without probing PostgreSQL, caches, or external AI providers.
- `[main.py:app]` Mounts all 13 `app.api` routers directly without app-level prefixes or router-level auth overrides (route protection lives in the individual `./api/README.md` handlers via `./core/README.md` `get_current_user` / `require_role`).

## Side Effects
- `[main.py:app]` Importing `app.main` instantiates `FastAPI`, attaches `CORSMiddleware` and `global_exception_handler`, mounts all 13 routers, and triggers transitive module-import initialization across `settings`, `logger`, `data_store` (initial PostgreSQL load), `ai_orchestrator`, `gemini_document_service`, `tts_service` (cache directory creation), and `documents.UPLOAD_DIR` (`uploads/` directory creation).
- `[main.py:lifespan]` Logs `"AccessEd API engine online."` on startup and `"AccessEd API shutdown complete."` on shutdown via `app.core.logging.logger.info`.
- `[main.py:global_exception_handler]` Logs unhandled exceptions including `request.url.path` and `exc_info=True` via `logger.error`.
- `[main.py:__main__]` Launches a reload-enabled `uvicorn` ASGI server bound to `settings.HOST` and `settings.PORT` when executed directly.

## Verification
- Run: `<test-command>`
