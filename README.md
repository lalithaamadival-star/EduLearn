# AccessEd (EduLearn) — Multi-Modal Inclusive Learning Platform Blueprint

An assistive, accessible educational web platform engineered for learners with diverse cognitive, visual, auditory, and motor preferences. AccessEd pairs real-time Edge Neural Text-to-Speech (English & Kannada) and Web Speech synthesis with dual-engine AI tutoring, Gemini document structuring, and Supabase / PostgreSQL persistence.

---

## System Overview

EduLearn organizes its runtime architecture across three top-level subsystems:
1. **`frontend/` (`React 19` + `Vite 8` + `Tailwind CSS v4`)**: Hash-routed SPA (`HashRouter`) exposing public showcase pages, student learning workspaces, and teacher authoring portals, wrapped by persisted accessibility preferences, single-channel auditory orientation, auth context, toast notifications, error boundary recovery, and a 39-method API client (`api.js`) with multi-tier Supabase, `localStorage`, and static seed fallbacks (`seedFallback.js`).
2. **`backend/` (`FastAPI` + `Uvicorn` + `Pydantic v2`)**: ASGI REST server exposing 13 domain routers (`/api/*`), unpooled `psycopg2` persistence with in-memory write-through caching (`LiveSupabaseDataStore`), Groq/OpenRouter dual-provider conversational AI orchestration (`AIOrchestrator`), Gemini v1beta document analysis (`GeminiDocumentService`), neural `edge_tts` MP3 synthesis/caching (`TTSService`), and a standalone static bundle packager (`package_weba2z.py`).
3. **`supabase/` (`PostgreSQL` DDL & Seed)**: Relational schema defining extensions, enums, 24 tables, 11 indexes, table-level RLS activation (`schema.sql`), and idempotent initial seed records (`seed.sql`).

### Architecture & Tech Stack

- **Frontend**: React 19 (`react` `^19.2.8`), Vite 8 (`vite` `^8.3.0`), React Router v7 (`react-router-dom` `^7.18.4`), Tailwind CSS v4 (`tailwindcss` `^4.3.3`), Lucide Icons (`lucide-react`), Supabase JS (`@supabase/supabase-js`), Oxlint (`oxlint`).
- **Backend**: FastAPI (`>=0.110.0`), Uvicorn (`>=0.28.0`), Pydantic v2 (`>=2.6.0`), `httpx`, `psycopg2-binary`, `edge-tts`, `websockets`.
- **Database & Cloud**: Supabase PostgreSQL (`DATABASE_URL` direct `psycopg2` connections in `LiveSupabaseDataStore`, `supabase/schema.sql` DDL with 24 tables and RLS enabled on 16 tables with 0 `CREATE POLICY` rules, plus Supabase REST/Auth endpoints).
- **AI & Speech**:
  - Microsoft Edge Neural TTS (`en-IN-PrabhatNeural`, `kn-IN-SapnaNeural`) with SHA-256 disk MP3 caching and browser `window.speechSynthesis` fallback.
  - Multi-provider AI Orchestrator (`GroqProvider` + `OpenRouterProvider`) and Gemini v1beta OCR/document structuring (`GeminiDocumentService`).
- **Accessibility**: High-contrast (`theme-high-contrast`) and light/dark themes, focus mode, dyslexia font, reduced motion, ARIA live regions, keyboard shortcut modal/bindings, and single-channel auditory orientation.

---

## Local Interface & Tooling (Project Team, Quick Start & Packaging)

### Project Team & Contributions

| Member | Focus Area | Key Modules & Contributions |
| :--- | :--- | :--- |
| **Member 1** | **Backend Architecture & Database** | FastAPI REST Engine, Supabase PostgreSQL Schema, Auth/RBAC, Repositories, Lesson & Quiz Data Pipelines |
| **Member 2** | **Frontend UI/UX & Design System** | React 19 + Vite Setup, Tailwind Theme System, Student Dashboard, Course Syllabus & Lesson Reader Layouts |
| **Member 3** | **Assistive AI & Speech Engineering** | Edge Neural TTS Synthesizer (`en-IN-PrabhatNeural`, `kn-IN-SapnaNeural`), Contextual AI Tutor, Structured Content Engine, Auditory Orientation System |

### Quick Start Guide

1. **Backend Setup**:
   ```bash
   cd backend
   python -m venv venv
   venv\Scripts\activate   # On Windows (or source venv/bin/activate on Mac/Linux)
   pip install -r requirements.txt
   cp .env.example .env    # Configure Supabase & AI keys
   uvicorn app.main:app --host 0.0.0.0 --port 8000
   ```
2. **Frontend Setup**:
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
   Navigate to `http://localhost:5173`.
3. **Static Web Bundle Packaging** (`backend/package_weba2z.py`):
   After `npm --prefix frontend run build`, run `python backend/package_weba2z.py` to inline assets with the storage fallback polyfill into `frontend/dist/index.html` (and `index.php`) and emit `PRJ135.zip` / `EduLearn.zip`.

---

## Subdirectories & System Boundaries

- `backend`: [`./backend/README.md`](./backend/README.md) — Python dependencies (`requirements.txt`), env template (`.env.example`), static bundle ZIP packager (`package_weba2z.py`), and the FastAPI application subtree (`./backend/app/README.md`: ASGI app, 13 `/api/*` routers, core config/logging/security, Pydantic schemas, `LiveSupabaseDataStore` repository, and `ai`/`ocr`/`tts` services).
- `frontend`: [`./frontend/README.md`](./frontend/README.md) — Vite 8 / React 19 / Tailwind CSS v4 package configuration and source tree (`./frontend/src/README.md`: `main.jsx`, `App.jsx` hash router, `components/{common,ui}`, `features/{accessibility,auth}`, `layouts`, `lib/{i18n,supabaseClient}`, `pages/{auth,public,student,teacher}`, `services/{api,seedFallback}`, and `utils/documentUtils`).
- `supabase`: [`./supabase/README.md`](./supabase/README.md) — PostgreSQL/Supabase DDL (`schema.sql`: `uuid-ossp`/`pgcrypto`, 5 enum types, 24 tables, 11 B-tree indexes, 16 RLS-enabled tables) and idempotent development seed script (`seed.sql`).

*(Ignored/empty directories excluded from code contracts per discovery rules: `.git/`, `scratch/`, `backend/venv/`, `backend/cache/`, `backend/uploads/`, `frontend/node_modules/`, `frontend/dist/`, `frontend/public/`, `frontend/src/assets/`, and `__pycache__/`.)*

---

## Global Invariants

- **Authentication & Role Separation**: Backend tokens resolve via `bearer_<user_id>` or Supabase `/auth/v1/user` (`backend/app/core/security.py`), enforcing `TEACHER` (or `ADMIN`) on teacher mutation/management routes while frontend `ProtectedRoute` guards `/student/*` (`STUDENT`) and `/teacher/*` (`TEACHER`) under `HashRouter` (`frontend/src/App.jsx`, `frontend/src/features/auth/AuthContext.jsx`). Note: `courses/:courseSlug`, `courses/:courseSlug/lessons/:lessonSlug`, `quizzes/:quizId`, and backend document download/view/TTS endpoints do not require route-level authentication.
- **Backend Failover & Offline Continuity**: Frontend requests (`frontend/src/services/api.js`) enforce a `3500ms` per-base timeout and fail over across candidate API URLs only on thrown errors or HTTP `404`; read, quiz, assignment, assignment-generation, study-document, and login/signup flows fall back to direct Supabase queries, `localStorage` (polyfilled in static bundles via `window.__accessed_mem`), and `seedFallback.js`, whereas online-only endpoints (`aiTeacherAssist`, `synthesizeTTS`, `getProgress`, `getTeacherDashboard`, `getClasses`, `publishDocument`, `getPreferences`, `updatePreferences`) throw when unreachable.
- **Human-in-the-Loop OCR Publishing & Safe Client Viewing**: Document uploads (`backend/app/api/documents.py`) transition from `"PROCESSING"` to `"NEEDS_REVIEW"` (or `"FAILED"`) without auto-publishing and require explicit review (`"READY"`) and publish (`"PUBLISHED"`) steps. Student document viewing/saving avoids dead relative `/api/documents/*` links and blocked sandbox `blob:` top-frame navigations by rendering accessible/original views in modals alongside clipboard copy, `.txt` download, and print/Save-as-PDF (`frontend/src/utils/documentUtils.js`).
- **Single-Channel Accessibility & TTS Coordination**: `AuditoryOrientationContext` cancels prior `<audio>` / `window.speechSynthesis` output and validates monotonic sequence IDs across async `api.synthesizeTTS` calls (`backend/app/services/tts/neural_tts_service.py`), preventing overlapping speech; `AccessibilityContext` ensures `high_contrast: true` overrides `light` theme mode.
- **Dual-Provider AI Failover**: `AIOrchestrator` routes `"simplify"` Groq-first, `"summarize"`/`"deep_explain"`/`"pedagogy"` OpenRouter-first, and other requests alternatingly (`_request_counter % 2`), automatically failing over to the secondary provider or deterministic `accessed-pedagogical-v1` fallback if both fail.
- **Persistence Consistency Boundaries**: `LiveSupabaseDataStore` (`backend/app/repositories/store.py`) opens unpooled `psycopg2` connections per call using `autocommit=True` on single-statement writes (mutating in-memory caches even if DB writes fail and log). Meanwhile `supabase/schema.sql` omits `CREATE POLICY` on its 16 RLS-enabled tables (default-deny for restricted DB roles) and defines zero SQL triggers for `updated_at`.

---

## Global Side Effects

- **Database & Cloud Mutations**: Direct PostgreSQL `SELECT`/`INSERT`/`UPDATE`/`DELETE` operations across `public.*` tables via `LiveSupabaseDataStore`, direct Supabase REST/Auth queries (`profiles`, `document_jobs`, `/auth/v1/user`), and manual execution of `supabase/schema.sql` / `seed.sql`.
- **Outbound AI & Speech Network Calls**: Async HTTPS requests to Groq (`api.groq.com`), OpenRouter (`openrouter.ai`), Google Gemini (`generativelanguage.googleapis.com`), and Microsoft Edge Neural TTS (`edge_tts`), plus client `fetch` calls across configured backend URLs.
- **Server & Local Filesystem I/O**: Creation of `backend/uploads/` and `AUDIO_CACHE_DIR` (`./cache/audio`), disk storage of uploaded files and SHA-256 cached `.mp3` audio, and generation of self-contained HTML/PHP/ZIP bundles by `backend/package_weba2z.py`.
- **Browser Runtime Mutations**: Reads/writes `localStorage` (`accessed_a11y_prefs`, `accessed_auth_user`, `accessed_auth_token`, `accessed_selected_teacher_id`, `accessed_local_assignments`) or `window.__accessed_mem`, mutates `document.body` classes and root `fontSize`/`colorScheme`, registers `window`/`document` listeners and timers, invokes `navigator.clipboard`, plays `<audio>`/`window.speechSynthesis`, and calls `window.print()`.

---

## System Verification

- Frontend lint and production build (configured in [`./frontend/package.json`](./frontend/package.json)):
  - Run: `npm --prefix frontend run lint && npm --prefix frontend run build`
- Automated test suite (backend, database, and end-to-end tests):
  - Run: `<test-command>` *(no `test` script, `pytest`, or automated test directory exists in root, `backend/`, `frontend/`, or `supabase/`)*

---

## License
Academic Capstone Project — All Rights Reserved.
