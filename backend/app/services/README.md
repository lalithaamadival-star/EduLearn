# Services

## Overview
Domain service layer for EduLearn (`backend/app/services`), grouping external AI provider orchestration, document OCR/educational structuring, and neural text-to-speech synthesis behind module-level singleton services consumed by FastAPI route handlers.

## Subdirectories & Boundaries
- `ai`: [./ai/README.md](./ai/README.md) - Multi-provider conversational AI orchestration (`AIProvider`, `GroqProvider`, `OpenRouterProvider`, `AIOrchestrator`, `ai_orchestrator`) with action-based routing, failover, and local pedagogical fallback.
- `ocr`: [./ocr/README.md](./ocr/README.md) - Gemini v1beta document analysis and educational structure extraction (`GeminiDocumentService`, `gemini_document_service`) with primary/fallback model selection and deterministic template fallback.
- `tts`: [./tts/README.md](./tts/README.md) - Neural text-to-speech synthesis (`TTSService`, `tts_service`) wrapping `edge_tts` for English and Kannada voices, local MP3 disk caching, and offline browser speech fallback.
