# OCR & Document Intelligence Service

## Overview
Document analysis and educational structure extraction service for EduLearn (`backend/app/services/ocr`). Wraps the Gemini v1beta `generateContent` HTTP API with primary/fallback model selection and deterministic static template fallback for uploaded lesson documents.

## Interface
- `[gemini_service.py:GeminiDocumentService]` — Service class encapsulating Gemini document extraction and fallback structuring:
  - `__init__(self)` — Initializes `self.api_key` from `settings.GEMINI_API_KEY`, `self.primary_model` from `settings.GEMINI_MODEL` (default `"gemini-3.8-flash"`), and `self.fallback_model` via `getattr(settings, "GEMINI_FALLBACK_MODEL", "gemini-3.5-flash-lite")`.
  - `_query_gemini(self, model: str, prompt: str) -> Optional[Dict[str, Any]]` — Async helper posting JSON to the Gemini `generateContent` endpoint and returning parsed JSON or `None` on non-200 status.
  - `analyze_document_content(self, file_name: str, text_content_or_preview: str, file_bytes: Optional[bytes] = None, mime_type: Optional[str] = None) -> Dict[str, Any]` — Async method returning structured lesson data (`title`, `headings`, `markdown_content`, `simplified_summary`, `key_concepts`, `suggested_quiz_questions`, `accessibility_notes`).
- `[gemini_service.py:gemini_document_service]` — Module-level singleton instance `GeminiDocumentService()`.

## Invariants
- `[gemini_service.py:GeminiDocumentService.__init__]` Defaults `self.primary_model` to `"gemini-3.8-flash"` when `settings.GEMINI_MODEL` is falsy, and `self.fallback_model` to `"gemini-3.5-flash-lite"` when `settings` lacks `GEMINI_FALLBACK_MODEL`.
- `[gemini_service.py:GeminiDocumentService._query_gemini]` Targets `https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={self.api_key}` with header `Content-Type: application/json`, `httpx.AsyncClient(timeout=12.0)`, `temperature=0.2`, and `generationConfig.responseMimeType="application/json"`.
- `[gemini_service.py:GeminiDocumentService._query_gemini]` Assumes HTTP 200 payloads contain `data["candidates"][0]["content"]["parts"][0]["text"]` parseable by `json.loads()`; returns `None` on non-200 HTTP status, while `httpx`, `KeyError`, `IndexError`, and `JSONDecodeError` exceptions propagate to the caller.
- `[gemini_service.py:GeminiDocumentService.analyze_document_content]` Queries Gemini only when `self.api_key` is truthy, and invokes `self.fallback_model` only when `self.fallback_model` is truthy and differs from `self.primary_model`.
- `[gemini_service.py:GeminiDocumentService.analyze_document_content]` Embeds only `file_name` and `text_content_or_preview[:4000]` in the prompt; `file_bytes` and `mime_type` parameters are unused and never inspected or transmitted.
- `[gemini_service.py:GeminiDocumentService.analyze_document_content]` Broad `except Exception` handlers around primary and fallback calls—as well as missing `api_key` or falsy results—fall through to a static template dict whose `title` is derived via `file_name.rsplit(".", 1)[0].replace("-", " ").replace("_", " ").title()`.
- `[gemini_service.py:GeminiDocumentService.analyze_document_content]` Non-empty dicts returned by `_query_gemini` are returned directly without schema validation of the 7 prompted keys, whereas the static fallback guarantees all 7 keys.

## Side Effects
- `[gemini_service.py:gemini_document_service]` Instantiates `GeminiDocumentService()` on module import, reading `settings`.
- `[gemini_service.py:GeminiDocumentService._query_gemini]` Performs outbound HTTPS POST requests to `generativelanguage.googleapis.com` with `self.api_key` in the query string (`timeout=12.0`) and emits `logger.warning` on non-200 responses.
- `[gemini_service.py:GeminiDocumentService.analyze_document_content]` Emits `logger.info` before primary/fallback model queries and `logger.warning` when exceptions occur during either attempt.
- `[gemini_service.py:os]` Performs no filesystem or disk I/O (`os` is imported but unused, and `file_bytes` is unused).

## Verification
- Run: `<test-command>`
