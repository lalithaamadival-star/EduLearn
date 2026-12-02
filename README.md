# AccessEd (EduLearn) — Multi-Modal Inclusive Learning Platform

An assistive, accessible educational web platform engineered for learners with diverse cognitive, visual, auditory, and motor preferences. AccessEd pairs real-time Edge Neural Text-to-Speech (English & Kannada) and Web Speech synthesis with dual-engine AI tutoring, Gemini document structuring, and Supabase / PostgreSQL persistence.

---

## Project Team & Contributions

| Member | Focus Area | Key Modules & Contributions |
| :--- | :--- | :--- |
| **Member 1** | **Backend Architecture & Database** | FastAPI REST Engine, Supabase PostgreSQL Schema, Auth/RBAC, Repositories, Lesson & Quiz Data Pipelines |
| **Member 2** | **Frontend UI/UX & Design System** | React 19 + Vite Setup, Tailwind Theme System, Student Dashboard, Course Syllabus & Lesson Reader Layouts |
| **Member 3** | **Assistive AI & Speech Engineering** | Edge Neural TTS Synthesizer (`en-IN-PrabhatNeural`, `kn-IN-SapnaNeural`), Contextual AI Tutor, Structured Content Engine, Auditory Orientation System |

---

## Architecture & Tech Stack

- **Frontend**: React 19, Vite 8, React Router v7, Tailwind CSS v4, Lucide Icons, Oxlint
- **Backend**: Python 3.12+, FastAPI, Uvicorn (ASGI Lifespan), Pydantic v2, `psycopg2-binary`, `httpx`
- **Database & Cloud**: Supabase PostgreSQL (`supabase/schema.sql`) with Row Level Security and pooled connections
- **AI & Speech**:
  - Microsoft Edge Neural TTS (`en-IN-PrabhatNeural`, `kn-IN-SapnaNeural`) with server MP3 audio caching and browser speech fallback
  - Multi-provider AI Orchestrator (Groq + OpenRouter Dual-Engine Failover) & Google Gemini OCR/Document Structuring
  - Speech-to-Text (`Groq Whisper` / `Gemini Audio` + browser Web Speech API)
- **Accessibility**: High-Contrast (WCAG AAA) and light/dark themes, focus mode, dyslexia-friendly typography, reduced motion, screen-reader ARIA live regions, keyboard shortcuts, and Single-Channel Auditory Orientation

---

## Quick Start Guide

### 1. Prerequisites
- Python 3.12+
- Node.js 18+ & npm
- Git

### 2. Backend Setup
```bash
cd backend
python -m venv venv
venv\Scripts\activate   # On Windows (or source venv/bin/activate on Mac/Linux)
pip install -r requirements.txt
cp .env.example .env    # Configure Supabase & AI keys
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

### 3. Frontend Setup
```bash
cd frontend
npm install
npm run dev
```

Navigate to `http://localhost:5173` to explore the platform.

### 4. Production Build & Static Packaging
```bash
npm --prefix frontend run lint && npm --prefix frontend run build
python backend/package_weba2z.py
```

---

## License
Academic Capstone Project — All Rights Reserved.
