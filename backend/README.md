# EduLearn Backend (`backend`)

## Overview
Root backend package for EduLearn (`backend`), providing Python runtime dependency specifications (`requirements.txt`), environment configuration templates (`.env.example`), a standalone static frontend bundle packager (`package_weba2z.py`), and the FastAPI application subtree under `app/`.

## Interface
- `[package_weba2z.py:dist_dir]` / `[package_weba2z.py:assets_dir]` — Hardcoded Windows paths pointing to `c:\Users\USER\OneDrive\Desktop\EduLearn\frontend\dist` and its `assets` subdirectory.
- `[package_weba2z.py:css_file]` / `[package_weba2z.py:js_file]` / `[package_weba2z.py:css_content]` / `[package_weba2z.py:js_content]` — Discovers the first `.css` and `.js` asset filenames in `assets_dir` and reads their UTF-8 contents.
- `[package_weba2z.py:storage_polyfill]` — Inline `<script>` IIFE defining `createStore()` (`getItem`, `setItem`, `removeItem`, `clear`, `length`, `key`) backed by `window.__accessed_mem` as a fallback for `window.localStorage` and `window.sessionStorage`.
- `[package_weba2z.py:html_content]` — Self-contained HTML5 document string inlining `{storage_polyfill}`, `<style>{css_content}</style>`, `<div id="root"></div>`, and `<script type="module">{js_content}</script>`.
- `[package_weba2z.py:packages]` — List of four target ZIP archive paths (`desktop_prj_zip`, `project_prj_zip`, `desktop_edulearn_zip`, `project_edulearn_zip`) built from `dist_dir`.
- `[requirements.txt]` — Declares 10 minimum-version (`>=`) Python dependencies: `fastapi>=0.110.0`, `uvicorn[standard]>=0.28.0`, `pydantic>=2.6.0`, `pydantic-settings>=2.2.0`, `httpx>=0.27.0`, `python-dotenv>=1.0.0`, `python-multipart>=0.0.9`, `edge-tts>=7.0.0`, `psycopg2-binary>=2.9.9`, and `websockets>=12.0`.
- `[.env.example]` — Environment template defining defaults/placeholders for `APP_ENV`, `PORT`, `HOST`, `FRONTEND_URL`, `BACKEND_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `PRIMARY_AI_PROVIDER`, `GROQ_API_KEY`, `GROQ_MODEL`, `FALLBACK_AI_PROVIDER`, `OPENROUTER_API_KEY`, `OPENROUTER_MODEL`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_ID`, `AUDIO_CACHE_DIR`, and `STORAGE_LOCAL_DIR`.
- Subdirectories:
  - `app`: [./app/README.md](./app/README.md) — FastAPI ASGI application (`app.main:app`), 13 domain API routers, core config/logging/auth, Pydantic schemas, PostgreSQL/in-memory data repository, and AI/OCR/TTS service packages.

## Invariants
- `[package_weba2z.py:css_file]` / `[package_weba2z.py:js_file]` Assumes `assets_dir` exists and contains at least one `.css` file and one `.js` file (otherwise `None` triggers a `TypeError` in `os.path.join`); only the first matched file of each extension is inlined.
- `[package_weba2z.py:storage_polyfill]` Probes `window.localStorage` and `window.sessionStorage` via `setItem("__t_test", "1")` and `removeItem("__t_test")`, overriding throwing storage objects with `createStore()`, which shares a single `window.__accessed_mem` map across both storage polyfills and coerces values via `String(v)`.
- `[package_weba2z.py:html_content]` Places `{storage_polyfill}` in `<head>` before `<style>` and `<script type="module">`, and writes identical HTML output to both `index.html` and `index.php`.
- `[package_weba2z.py:packages]` Ignores any `Exception` when deleting pre-existing target ZIP archives and archives all files walked under `dist_dir` (including generated `index.html`, `index.php`, and `.htaccess`) using `zipfile.ZIP_DEFLATED` with paths relative to `dist_dir`.
- `[requirements.txt:fastapi>=0.110.0]` Enforces lower-bound `>=` minimum versions across all 10 packages without upper-bound pins.

## Side Effects
- `[package_weba2z.py:dist_dir]` Executes top-level filesystem operations immediately on import or script execution (no `if __name__ == "__main__":` guard), reading bundle assets from `c:\Users\USER\OneDrive\Desktop\EduLearn\frontend\dist\assets`.
- `[package_weba2z.py:html_content]` Overwrites `frontend\dist\index.html`, `frontend\dist\index.php`, and `frontend\dist\.htaccess` (Apache `AddType` MIME rules for `js`/`mjs` and `css`).
- `[package_weba2z.py:packages]` Deletes (if present) and writes four `.zip` archives (`PRJ135.zip` and `EduLearn.zip` in both Desktop and `EduLearn/` root directories) and prints created paths and KB sizes to stdout.
- `[package_weba2z.py:storage_polyfill]` At browser runtime, initializes `window.__accessed_mem`, writes/removes `__t_test`, and conditionally replaces `window.localStorage` / `window.sessionStorage`.

## Verification
- Run: `<test-command>`
