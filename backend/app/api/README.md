# API Routers

## Overview
FastAPI endpoint router layer for the EduLearn backend (`backend/app/api`), exposing 13 domain router modules covering accessibility preferences, authentication, contextual AI tutoring/assistance, courses, lessons, quizzes, assignments, document intelligence/OCR, learning progress, student/teacher dashboards, neural TTS, and speech upload stubs.

## Interface
- `[accessibility.py:router]` — `APIRouter(prefix="/api/accessibility", tags=["Accessibility Engine"])`:
  - `get_preferences` (`GET /api/accessibility/preferences` -> `AccessibilityPreferencesSchema`, auth `get_current_user`)
  - `update_preferences` (`PUT /api/accessibility/preferences`, body `AccessibilityPreferencesUpdate` -> `AccessibilityPreferencesSchema`, auth `get_current_user`)
- `[ai.py:router]` — `APIRouter(prefix="/api/ai", tags=["Contextual AI Engine"])`, plus `AIAssignmentGenerateRequest`:
  - `chat_with_tutor` (`POST /api/ai/chat`, body `AIChatRequest` -> `AIResponse`, auth `get_current_user`)
  - `simplify_content` (`POST /api/ai/simplify`, body `AISimplifyRequest` -> `AIResponse`, auth `get_current_user`)
  - `summarize_content` (`POST /api/ai/summarize`, body `AISummarizeRequest` -> `AIResponse`, auth `get_current_user`)
  - `teacher_assist` (`POST /api/ai/teacher-assist`, body `AITeacherAssistRequest` -> `AIResponse`, auth `require_role("TEACHER")`)
  - `generate_assignment` (`POST /api/ai/generate-assignment`, body `AIAssignmentGenerateRequest` -> dict, auth `require_role("TEACHER")`)
- `[assignments.py:router]` — `APIRouter(prefix="/api/assignments", tags=["Assignments"])`, plus `AssignmentSubmissionRequest`, `AssignmentCreateRequest`, `AssignmentUpdateRequest`, `AssignmentGradeRequest`, and `enrich_assignment`:
  - `list_assignments` (`GET /api/assignments`, query `course_id`, `teacher_id`, auth `get_current_user`)
  - `create_assignment` (`POST /api/assignments`, body `AssignmentCreateRequest`, auth `require_role("TEACHER")`)
  - `update_assignment` (`PUT /api/assignments/{assignment_id}`, body `AssignmentUpdateRequest`, auth `require_role("TEACHER")`)
  - `grade_assignment` (`POST /api/assignments/{assignment_id}/grade`, body `AssignmentGradeRequest`, auth `require_role("TEACHER")`)
  - `delete_assignment` (`DELETE /api/assignments/{assignment_id}`, auth `require_role("TEACHER")`)
  - `submit_assignment` (`POST /api/assignments/{assignment_id}/submit`, body `AssignmentSubmissionRequest`, auth `get_current_user`)
- `[auth.py:router]` — `APIRouter(prefix="/api/auth", tags=["Authentication"])`, plus `LoginRequest`, `SignupRequest`, and `hash_password`:
  - `login` (`POST /api/auth/login`, body `LoginRequest`, unauthenticated)
  - `signup` (`POST /api/auth/signup`, body `SignupRequest`, unauthenticated)
  - `get_me` (`GET /api/auth/me`, auth `get_current_user`)
- `[courses.py:router]` — `APIRouter(prefix="/api/courses", tags=["Courses"])` and `enrich_course_with_teacher`:
  - `list_courses` (`GET /api/courses`, query `teacher_id`, auth `get_current_user`)
  - `get_course_detail` (`GET /api/courses/{course_id}`, auth `get_current_user`)
  - `create_course` (`POST /api/courses`, body `CourseCreate`, auth `require_role("TEACHER")`)
  - `update_course` (`PUT /api/courses/{course_id}`, body `Dict[str, Any]`, auth `require_role("TEACHER")`)
- `[documents.py:router]` — `APIRouter(prefix="/api/documents", tags=["Document Intelligence & OCR"])`, `UPLOAD_DIR`, and `clean_hashes_from_preview`:
  - `upload_document` (`POST /api/documents/upload`, multipart `file` + `course_id`, auth `require_role("TEACHER")`)
  - `list_documents` (`GET /api/documents`, query `teacher_id`, auth `get_current_user`)
  - `view_document_file` (`GET /api/documents/{job_id}/file` -> inline `FileResponse`, unauthenticated)
  - `download_document_file` (`GET /api/documents/{job_id}/download` -> attachment `FileResponse`, unauthenticated)
  - `get_document_job` (`GET /api/documents/{job_id}`, auth `get_current_user`)
  - `get_job_status` (`GET /api/documents/{job_id}/status`, auth `get_current_user`)
  - `review_document` (`PUT /api/documents/{job_id}/review`, body `DocumentReviewUpdateRequest`, auth `require_role("TEACHER")`)
  - `publish_document_as_lesson` (`POST /api/documents/{job_id}/publish`, auth `require_role("TEACHER")`)
- `[lessons.py:router]` — `APIRouter(prefix="/api/lessons", tags=["Lessons"])`:
  - `get_lesson` (`GET /api/lessons/{lesson_id}`, auth `get_current_user`)
  - `create_lesson` (`POST /api/lessons`, body `LessonCreate`, auth `require_role("TEACHER")`)
  - `update_lesson` (`PUT /api/lessons/{lesson_id}`, body `Dict[str, Any]`, auth `require_role("TEACHER")`)
- `[progress.py:router]` — `APIRouter(prefix="/api/progress", tags=["Learning Progress & Revision"])`:
  - `get_progress_overview` (`GET /api/progress`, auth `get_current_user`)
  - `mark_lesson_complete` (`POST /api/progress/lesson/{lesson_id}/complete`, auth `get_current_user`)
- `[quizzes.py:router]` — `APIRouter(prefix="/api/quizzes", tags=["Accessible Quizzes"])` and `CreateQuizRequest`:
  - `list_quizzes` (`GET /api/quizzes`, query `lesson_id`, `course_id`, auth `get_current_user`)
  - `create_quiz` (`POST /api/quizzes`, body `CreateQuizRequest`, auth `get_current_user`)
  - `get_quiz` (`GET /api/quizzes/{quiz_id}`, auth `get_current_user`)
  - `submit_quiz_attempt` (`POST /api/quizzes/{quiz_id}/attempt`, body `QuizAttemptSubmit`, auth `get_current_user`)
  - `explain_quiz_mistake` (`POST /api/quizzes/explain-mistake`, body `QuizExplanationRequest`, auth `get_current_user`)
- `[speech.py:router]` — `APIRouter(prefix="/api/speech", tags=["Speech Recognition"])`:
  - `transcribe_audio` (`POST /api/speech/transcribe`, multipart `file`, auth `get_current_user`)
- `[students.py:router]` — `APIRouter(prefix="/api/students", tags=["Student Portal Data"])` and `SelectTeacherRequest`:
  - `select_teacher` (`POST /api/students/select-teacher`, body `SelectTeacherRequest`, auth `get_current_user`)
  - `get_student_dashboard` (`GET /api/students/dashboard`, query `teacher_id`, auth `get_current_user`)
- `[teachers.py:router]` — `APIRouter(prefix="/api/teachers", tags=["Teacher Portal Data"])`, `ClassCreateRequest`, and `get_real_students`:
  - `get_teacher_dashboard` (`GET /api/teachers/dashboard`, auth `require_role("TEACHER")`)
  - `get_classes` (`GET /api/teachers/classes`, auth `require_role("TEACHER")`)
  - `create_class` (`POST /api/teachers/classes`, body `ClassCreateRequest`, auth `require_role("TEACHER")`)
  - `get_all_registered_students` (`GET /api/teachers/students`, auth `require_role("TEACHER")`)
  - `list_available_educators` (`GET /api/teachers/list`, unauthenticated)
- `[tts.py:router]` — `APIRouter(prefix="/api/tts", tags=["Text-to-Speech Engine"])`:
  - `list_configured_voices` (`GET /api/tts/voices`, unauthenticated)
  - `generate_speech` (`POST /api/tts` and `POST /api/tts/synthesize`, body `TTSRequest` -> `TTSResponse`, unauthenticated)
  - `get_cached_audio` (`GET /api/tts/audio/{filename}` -> `FileResponse(media_type="audio/mpeg")`, unauthenticated)

## Invariants
- `[auth.py:login]` Normalizes emails via `strip().lower()`, hashes passwords with unsalted SHA-256 (`hash_password`), enforces password equality only when `stored_hash` is truthy, checks `actual_role == expected_role` when `role_hint` is truthy (`403` otherwise), and returns tokens formatted as `f"bearer_{user['id']}"`; `[auth.py:signup]` requires `@` in email and password length `>= 6`, coerces unknown roles to `"STUDENT"`, and rejects duplicate `LOWER(email)` with HTTP `400`.
- `[accessibility.py:get_preferences]` Initializes missing user preferences from `AccessibilityPreferencesSchema().model_dump()`; `[accessibility.py:update_preferences]` applies partial updates via `updates.model_dump(exclude_unset=True)`.
- `[ai.py:generate_assignment]` Parses the first regex-matched JSON object (`r"\{[\s\S]*\}"`) from `ai_orchestrator` output and falls back to a static Python problem-set dict (`suggested_due_days=7`, `max_score=100`) if parsing fails or `title`/`instructions` are missing; `[ai.py:teacher_assist]` never auto-publishes.
- `[assignments.py:list_assignments]` Scopes `TEACHER` callers to assignments authored by or belonging to courses of `user["id"]` (ignoring `teacher_id`), while non-teacher callers filter by `teacher_id or profile.selected_teacher_id`; `[assignments.py:AssignmentSubmissionRequest]` resolves submission text in order `submission_content -> submission -> content -> ""`.
- `[courses.py:get_course_detail]` Resolves courses by `id` key or `slug` (`404` if missing) and sorts modules and lessons by `order_index` ascending, whereas `[courses.py:update_course]` requires exact `course_id` key lookup; `[courses.py:create_course]` initializes `is_published=False`.
- `[documents.py:upload_document]` Stores files under `<backend_root>/uploads`, decodes up to 4,000 bytes as UTF-8 preview, sets status to `"NEEDS_REVIEW"` on success (never auto-publishing) or `"FAILED"` on error; `[documents.py:view_document_file]` and `[documents.py:download_document_file]` are unauthenticated and check `UPLOAD_DIR` / `job.file_path`, while `[documents.py:publish_document_as_lesson]` checks `data_store.document_jobs` without calling `sync_document_jobs()` and publishes lessons with `is_published=True`.
- `[lessons.py:get_lesson]` Matches `lesson_id` by key or `slug`, strips `correct_answer` and `explanation` from attached quiz questions, and defaults missing course titles to `"Python Fundamentals"`; `[lessons.py:update_lesson]` checks key-only in `data_store.lessons`.
- `[progress.py:get_progress_overview]` Caps lesson recommendations at 2 published incomplete lessons and scopes `quiz_attempts`/`revision_records` by `student_id`; `[progress.py:mark_lesson_complete]` passes a fixed `900`-second duration.
- `[quizzes.py:create_quiz]` Requires only `get_current_user` (no role guard), requires non-empty `title.strip()` and `questions` (`400` otherwise), normalizes primitive options to `{"id": "opt-N", "text": str(opt)}`, and defaults `passing_score` to `70`; `[quizzes.py:get_quiz]` strips `correct_answer` and `explanation`; `[quizzes.py:submit_quiz_attempt]` scores exact set equality (`set(selected_options) == set(correct_answer)`).
- `[speech.py:transcribe_audio]` Performs no server-side transcription or audio validation, returning a browser-client message with `file.filename`.
- `[students.py:select_teacher]` Requires target profile role `"TEACHER"` (`404` otherwise); `[students.py:get_student_dashboard]` scopes courses, shared documents (`markdown_preview` capped at 280 chars + `"..."`), and pending `"ASSIGNED"` assignments to the resolved primary teacher, and caps `recent_notes`/`bookmarks` at 5.
- `[teachers.py:get_real_students]` Computes `preferred_mode` in priority order `high_contrast > dyslexia_font > auditory_orientation > reduced_motion > "Standard Multimodal"`; `[teachers.py:get_teacher_dashboard]` scopes students and classes to `teacher_id` while computing `quiz_pass_rate` and `lessons_published` globally; `[teachers.py:list_available_educators]` is unauthenticated.
- `[tts.py:list_configured_voices]`, `[tts.py:generate_speech]`, and `[tts.py:get_cached_audio]` are unauthenticated (`get_current_user` is imported but unused); `[tts.py:get_cached_audio]` joins `settings.AUDIO_CACHE_DIR` with the raw `filename` path parameter without path-traversal sanitization (`404` if missing).

## Side Effects
- `[auth.py:login]` / `[auth.py:signup]` Open direct `psycopg2` connections via `data_store._get_connection()` to read/insert `public.profiles` and `public.accessibility_preferences`, update in-memory `data_store.profiles`, and log via `logger`.
- `[accessibility.py:get_preferences]` Mutates in-memory `data_store.accessibility_preferences` with defaults if absent (without DB write); `[accessibility.py:update_preferences]` persists via `data_store.save_accessibility_preferences(...)`.
- `[ai.py:router]` and `[quizzes.py:explain_quiz_mistake]` Call `await ai_orchestrator.get_response(...)`, triggering outbound LLM HTTP calls to Groq/OpenRouter.
- `[assignments.py:router]`, `[courses.py:router]`, `[lessons.py:router]`, `[progress.py:router]`, `[quizzes.py:router]` Call `data_store` sync/save/delete methods (and `[assignments.py:update_assignment]` runs raw autocommitted `UPDATE public.assignments`); `[courses.py:get_course_detail]` mutates `mod["lessons"]` in place on cached `data_store.modules` dicts.
- `[documents.py:UPLOAD_DIR]` Creates `<backend_root>/uploads` on module import via `os.makedirs`; `[documents.py:upload_document]` writes uploaded bytes to disk, invokes `gemini_document_service.analyze_document_content(...)`, and persists jobs via `data_store.save_document_job`; `[documents.py:view_document_file]` and `[documents.py:download_document_file]` read disk files via `FileResponse`.
- `[students.py:get_student_dashboard]` Conditionally mutates `public.profiles` on `GET` via `data_store.update_student_selected_teacher(...)` when query param `teacher_id` resolves to a valid teacher; `[teachers.py:get_teacher_dashboard]` and `[teachers.py:get_classes]` auto-create and persist a default class via `data_store.save_class(...)` when `teacher_classes` is empty.
- `[tts.py:generate_speech]` Calls `await tts_service.synthesize(...)` (writing `.mp3` cache files via `edge_tts`); `[tts.py:get_cached_audio]` reads cached `.mp3` files from `settings.AUDIO_CACHE_DIR`.

## Verification
- Run: `<test-command>`
