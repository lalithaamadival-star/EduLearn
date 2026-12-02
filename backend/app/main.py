import asyncio
import uuid
from contextlib import asynccontextmanager
from fastapi import FastAPI, Request, status
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from app.core.config import settings
from app.core.logging import logger, request_id_var
from app.core.security import close_auth_client
from app.repositories.store import DatabasePersistenceError, data_store
from app.services.ai.orchestrator import ai_orchestrator
from app.api import (
    auth,
    students,
    teachers,
    courses,
    lessons,
    quizzes,
    assignments,
    ai,
    tts,
    speech,
    documents,
    progress,
    accessibility,
    contact,
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    await run_in_threadpool(data_store.ensure_loaded)
    logger.info("AccessEd API engine online.")
    try:
        yield
    except (asyncio.CancelledError, KeyboardInterrupt):
        pass
    finally:
        await ai_orchestrator.close()
        await close_auth_client()
        data_store.close_pool()
        logger.info("AccessEd API shutdown complete.")


app = FastAPI(
    title="AccessEd Inclusive Learning & Accessibility Ecosystem API",
    description="2026 World-Class Accessible Educational Intelligence Platform",
    version="1.0.0",
    lifespan=lifespan,
)


@app.middleware("http")
async def request_correlation_middleware(request: Request, call_next):
    req_id = (request.headers.get("X-Request-ID") or uuid.uuid4().hex[:8]).strip()
    token = request_id_var.set(req_id)
    try:
        response = await call_next(request)
        response.headers["X-Request-ID"] = req_id
        return response
    finally:
        request_id_var.reset(token)


# Explicit CORS Origins (no wildcard '*' alongside allow_credentials=True)
extra_origins = [o.strip() for o in (settings.CORS_ORIGINS or "").split(",") if o.strip()]
origins = list(dict.fromkeys([
    o for o in [
        settings.FRONTEND_URL,
        "https://www.web-a2z.com",
        "https://web-a2z.com",
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
        *extra_origins,
    ]
    if o and o != "*"
]))

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_origin_regex=r"^https://([a-zA-Z0-9-]+\.)?vercel\.app$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(DatabasePersistenceError)
async def persistence_exception_handler(request: Request, exc: DatabasePersistenceError):
    logger.error(f"Database persistence error at {request.url.path}: {exc}")
    return JSONResponse(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        content={"detail": str(exc) or "Database write failed. Changes were not saved."},
    )


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    logger.error(f"Unhandled system error at {request.url.path}: {exc}", exc_info=True)
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={
            "error": "The AccessEd platform encountered an unexpected issue while processing your request.",
            "suggestion": "Please retry in a moment or continue using offline/accessible cached tools.",
        },
    )


app.include_router(auth.router)
app.include_router(students.router)
app.include_router(teachers.router)
app.include_router(courses.router)
app.include_router(lessons.router)
app.include_router(quizzes.router)
app.include_router(assignments.router)
app.include_router(ai.router)
app.include_router(tts.router)
app.include_router(speech.router)
app.include_router(documents.router)
app.include_router(progress.router)
app.include_router(accessibility.router)
app.include_router(contact.router)


@app.get("/health", tags=["System Health"])
async def health_check():
    db_configured = bool(data_store.db_url)
    db_ok = await run_in_threadpool(data_store.check_db_health) if db_configured else True
    return {
        "status": "healthy" if db_ok else "degraded",
        "database": "connected" if (db_configured and db_ok) else ("degraded" if db_configured else "in_memory"),
        "service": "AccessEd Backend",
        "version": "1.0.0",
        "primary_ai": settings.PRIMARY_AI_PROVIDER,
        "fallback_ai": settings.FALLBACK_AI_PROVIDER,
        "accessibility_engine": "active",
    }


if __name__ == "__main__":
    import uvicorn
    is_dev = settings.APP_ENV.strip().lower() == "development"
    uvicorn.run("app.main:app", host=settings.HOST, port=settings.PORT, reload=is_dev)
