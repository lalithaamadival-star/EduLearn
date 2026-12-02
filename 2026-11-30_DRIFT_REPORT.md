## README.md

- **Online-Only Client Endpoint Enumeration Omission (`README.md:72` vs `frontend/src/services/api.js:372-378, 802-810`)**: `README.md` lists only 8 online-only methods in `api.js` that throw when unreachable (`aiTeacherAssist`, `synthesizeTTS`, `getProgress`, `getTeacherDashboard`, `getClasses`, `publishDocument`, `getPreferences`, `updatePreferences`), omitting `getTTSVoices` (`GET /api/tts/voices`) and `createClass` (`POST /api/teachers/classes`), which also have no offline fallback and throw on `!res.ok`.
- **Unreported Packaging Side Effect & Archive Inventory (`README.md:55, 84` vs `backend/package_weba2z.py:88-98`)**: `README.md` notes HTML/PHP/ZIP bundle generation (`PRJ135.zip / EduLearn.zip`) while omitting that `package_weba2z.py` generates four ZIP files (two in `EduLearn/` and two on Desktop) and overwrites `frontend/dist/.htaccess`, alongside pre-existing root archive `EduLearn_WebA2Z.zip`.
- **Cross-Tier PostgreSQL Schema vs. Runtime Persistence Divergence (`README.md:12, 18, 76` vs `supabase/schema.sql`, `backend/app/repositories/store.py`, `backend/app/api/auth.py`, `frontend/src/services/api.js`)**: Root `Global Invariants` notes RLS/pool/trigger gaps on `supabase/schema.sql` but does not document that runtime code (`store.py`, `auth.py`, `api.js`) queries/writes different table and column names (`modules`, `document_jobs`, `student_notes`, `student_bookmarks`, `revision_items`, `accessibility_preferences.user_id`, flat `assignments` submission/grading columns, `quizzes.course_id`/`questions`, `profiles.password_hash`/`selected_teacher_id`/`assigned_teacher_id`) than `supabase/schema.sql` (`course_modules`, `documents` + `document_processing_jobs`, `learning_notes`, `bookmarks`, `revision_records`, `accessibility_preferences.profile_id`, `assignments.created_by` + `assignment_submissions` + `teacher_feedback`, `quiz_questions`).
- **Missing Coverage for Frontend Stylesheets (`README.md:62` vs `frontend/src/index.css`, `frontend/src/App.css`)**: Root subsystem overview omits global stylesheets `index.css` (theme CSS custom properties, `.theme-light`, `.theme-high-contrast`, `.mode-focus`, `@media print`) and `App.css`.

## supabase/README.md

No drift detected.

## backend/README.md

- **Configuration Template vs. Runtime `Settings` Divergence (`backend/README.md:13` vs `backend/.env.example:6-37`, `backend/app/core/config.py:5-48`)**: `backend/README.md` documents the 20 variables in `.env.example` without flagging that `ELEVENLABS_API_KEY` and `ELEVENLABS_VOICE_ID` have no fields in `core/config.py:Settings` (ignored via `extra="ignore"`), `STORAGE_LOCAL_DIR` is unused at runtime, `.env.example` omits 5 `Settings` fields (`DATABASE_URL`, `GEMINI_FALLBACK_MODEL`, `TTS_PROVIDER`, `EDGE_VOICE_EN`, `EDGE_VOICE_KN`), and `.env.example` model defaults (`llama-3.3-70b-versatile`, `nvidia/nemotron-3.5-lightning:free`, `gemini-1.5-flash`) differ from `Settings` defaults (`openai/gpt-oss-120b`, `nvidia/nemotron-3.5-super-vl:free`, `gemini-3.8-flash`).

## backend/app/README.md

No drift detected.

## backend/app/api/README.md

- **Dead Action-Routing & Ignored Request Parameters in AI Router (`backend/app/api/ai.py:63, 82, 115, 155` vs `backend/app/services/ai/orchestrator.py:76-87`)**: `simplify_content`, `summarize_content`, `teacher_assist`, and `generate_assignment` call `ai_orchestrator.get_response(...)` without passing `action` (`"simplify"`, `"summarize"`, `"pedagogy"`), so they all default to `action="chat"` alternating parity instead of using `AIOrchestrator`'s task-specific routing; additionally, `target_reading_level`, `language`, `format`, `max_words`, `task_type`, and `target_grade_level` on the Pydantic request models are ignored in the handler prompts.
- **Unreviewed Document Exposure in Student Endpoints (`backend/app/api/documents.py:164-170` & `backend/app/api/students.py:79-96`)**: Neither `list_documents` (student branch) nor `get_student_dashboard` checks `document_jobs.status` before returning records where `is_shared_with_students` defaults to `True`, exposing `NEEDS_REVIEW`, `PROCESSING`, and `FAILED` uploads to students despite the mandatory review-gate invariant (`documents.py:37`) and frontend `api.getStudyDocuments` status filter (`READY`, `PUBLISHED`, `COMPLETED`). Unused import `DocumentProcessingJobResponse` also remains in `documents.py:8`.
- **Teacher Filter & Deletion Edge Cases in Assignments Router (`backend/app/api/assignments.py:40-48, 82, 181-190, 193-209`)**: `list_assignments` treats `teacher_id="ALL"` as a literal UUID filter instead of returning all courses/teachers; `delete_assignment` returns HTTP `200` even when `assignment_id` does not exist; `submit_assignment` accepts empty submission strings without validation; and `enrich_assignment` omits `instructor_name`/`instructor_email` when `course_id` is absent from `data_store.courses`.
- **Multi-Student `learning_progress` Key Collision (`backend/app/api/progress.py:50` & `backend/app/api/students.py:120`)**: `get_progress_overview` (`recommendations`) and `get_student_dashboard` (`continue_learning.progress_percentage`) read `data_store.learning_progress.get(str(lesson["id"]))` without filtering by `student_id`, causing one student's completion to mask uncompleted recommendations for another; `get_progress_overview` (`total_lessons` and falsy-`student_id` notes/bookmarks) and `get_student_dashboard` (`or not a.get("course_id")` assignments) also include unscoped records, and `students.py:63` checks `primary_teacher.get("role") == "TEACHER"` case-sensitively (unlike line 53).
- **Missing Sync Before Quiz Lookup (`backend/app/api/quizzes.py:138-142`)**: `list_quizzes` calls `data_store.sync_quizzes()`, whereas `get_quiz` and `submit_quiz_attempt` read `data_store.quizzes` without syncing newly persisted quizzes first.

## backend/app/core/README.md

- **Hardcoded Fallback Secrets/Credentials in `Settings` (`backend/app/core/README.md:7, 25` vs `backend/app/core/config.py:13-16`)**: `Settings` defines live fallback defaults directly in Python source for `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and a `DATABASE_URL` connection string (including pooler password) rather than empty/unset defaults, and diverges from `backend/.env.example` (as noted under `backend/README.md`).

## backend/app/models/README.md

No drift detected.

## backend/app/repositories/README.md

- **Table & Column Schema Divergence vs. `supabase/schema.sql` (`backend/app/repositories/store.py:74-160, 223-750` vs `supabase/schema.sql:20-328`)**: `LiveSupabaseDataStore` queries and persists against a different relational schema than defined in `supabase/schema.sql`—using tables `public.modules` (vs. `course_modules`), `public.document_jobs` (vs. `documents` + `document_processing_jobs`), `public.student_notes` (vs. `learning_notes`), `public.student_bookmarks` (vs. `bookmarks`), and `public.revision_items` (vs. `revision_records`), plus different column contracts (`accessibility_preferences.user_id` vs. `profile_id`, flat `assignments` columns vs. `assignment_submissions` / `teacher_feedback`, `quizzes.course_id` / JSONB `questions` vs. `quiz_questions`, `quiz_attempts.answers`, `lessons.course_id`, `courses.enrollment_count`/`completion_rate`, and `profiles.password_hash`/`selected_teacher_id`). The README documents `store.py`'s SQL accurately in isolation without flagging this architectural schema mismatch.

## backend/app/services/README.md

No drift detected.

## backend/app/services/ai/README.md

No drift detected.

## backend/app/services/ocr/README.md

No drift detected.

## backend/app/services/tts/README.md

No drift detected.

## frontend/README.md

- **Missing File Coverage (`frontend/README.md` vs `frontend/.gitignore`, `frontend/package-lock.json`)**: `frontend/.gitignore` (lines 1-24) is present in `frontend/` and omitted from the interface/file overview.
- **Configured Literal Values in `.env.example` (`frontend/README.md:20` vs `frontend/.env.example:1-4`)**: `frontend/README.md` describes `.env.example` as documenting variables without noting that `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` contain concrete project/key literals rather than placeholder strings.

## frontend/src/README.md

- **Missing Coverage for CSS Entrypoints (`frontend/src/README.md:6-34` vs `frontend/src/index.css:1-677`, `frontend/src/App.css:1`)**: `index.css` is mentioned only as a side effect of `main.jsx`; neither `index.css` (CSS theme tokens, `.theme-light`, `.theme-high-contrast`, `.mode-focus`, `.reduced-motion`, `.font-dyslexia`, `.skip-to-content`, `.animate-wave-bar-*`, `@media print` `.print-document-target`) nor `App.css` is documented in `## Interface` or `## Invariants`.

## frontend/src/components/README.md

No drift detected.

## frontend/src/components/common/README.md

- **HashRouter Navigation Mismatch in `ErrorBoundary.handleGoHome` (`frontend/src/components/common/ErrorBoundary.jsx:24-26` vs `frontend/src/App.jsx:61`)**: `ErrorBoundary` navigates using `window.location.href = '/student'` rather than `'#/student'`, bypassing `HashRouter` and breaking relative-base (`'./'`) static builds; `common/README.md:30` records the statement verbatim without noting this routing inconsistency.

## frontend/src/components/ui/README.md

- **Unused Prop in `IconButton` Interface (`frontend/src/components/ui/Button.jsx:58, 74` vs `frontend/src/components/ui/README.md:10`)**: `IconButton` accepts `variant = 'ghost'` in its signature (listed in `ui/README.md`) but never applies `variant` to the rendered `<button>` styling.
- **Left Border Styling Shortcut in `Drawer` (`frontend/src/components/ui/Drawer.jsx:48`)**: `Drawer` hardcodes `border-l` even when `position="left"`.
- **Unused Import (`frontend/src/components/ui/AudioPlayer.jsx:2`)**: `RotateCcw` is imported from `lucide-react` but unused.

## frontend/src/features/README.md

- **Non-Exported Symbol Listed Under Feature Boundary (`frontend/src/features/README.md:7` vs `frontend/src/features/accessibility/AccessibilityContext.jsx:3`)**: Lists `defaultPreferences` as an exported symbol of `features/accessibility`, whereas `defaultPreferences` is module-private and not `export`ed.

## frontend/src/features/accessibility/README.md

- **Hallucinated Export (`frontend/src/features/accessibility/README.md:9` vs `frontend/src/features/accessibility/AccessibilityContext.jsx:3`)**: Lists `[AccessibilityContext.jsx:defaultPreferences]` under `## Interface`, but `defaultPreferences` is an internal non-exported `const`.
- **Inoperative `AbortController` Request Cancellation (`frontend/src/features/accessibility/README.md:28` vs `frontend/src/features/accessibility/AuditoryOrientationContext.jsx:36-42, 97-100`, `frontend/src/services/api.js:362`)**: `AuditoryOrientationContext` creates `abortControllerRef.current` and calls `.abort()` in `stopCurrentAudio()`, but never passes `controller.signal` to `api.synthesizeTTS(text.trim(), lang)` (which accepts only `(text, language, voice_id)`), so in-flight HTTP TTS fetches are discarded via `currentSeqRef` rather than aborted.
- **Unbounded Clear Timer & Default Voice Mismatch (`AuditoryOrientationContext.jsx:158-161`, `AccessibilityContext.jsx:9` vs `backend/app/models/schemas.py:14`)**: `announce()` schedules an untracked 4000ms timeout clearing `lastSpokenRef.current`, and `AccessibilityContext.jsx` defaults `voice_identifier` to `'default'` (versus `"alloy"` on backend `AccessibilityPreferencesSchema`).

## frontend/src/features/auth/README.md

No drift detected.

## frontend/src/layouts/README.md

No drift detected.

## frontend/src/lib/README.md

No drift detected.

## frontend/src/pages/README.md

No drift detected.

## frontend/src/pages/auth/README.md

No drift detected.

## frontend/src/pages/public/README.md

No drift detected.

## frontend/src/pages/student/README.md

- **Incorrect State Identifier Documented for `LessonReaderPage` (`frontend/src/pages/student/README.md:12` vs `frontend/src/pages/student/LessonReaderPage.jsx:42, 97, 247`)**: `README.md` specifies `'standard' | 'simplified' | 'summary'` view modes, whereas `viewMode` actually uses `'normal' | 'simplified' | 'summary'` (`'Standard'` is only the button label).
- **Broken/Missing `api.explainQuizMistake` Call in `QuizPage` (`frontend/src/pages/student/README.md:15, 39` vs `frontend/src/pages/student/QuizPage.jsx:77`, `frontend/src/services/api.js`)**: `QuizPage` calls `api.explainQuizMistake(...)`, which does not exist anywhere in `api.js` (even though backend `quizzes.py:221` exposes `POST /api/quizzes/explain-mistake`), causing clicks to raise a `TypeError` caught silently into `item.explanation`. Additionally, `QuizPage.jsx:64-65, 149-151, 179` depends on `{ is_passed, total_questions, percentage, submitted_announcement, feedback_details }`, which are missing when `api.submitQuiz`'s offline fallback (`{ score: 100, passed: true, feedback }`) returns.
- **Offline Response Shape Mismatch & Hardcoded Context in `AITutorPage` and `LessonReaderPage` (`AITutorPage.jsx:132-135, 142-143`, `LessonReaderPage.jsx:107, 149, 180` vs `frontend/src/services/api.js:248-285`)**: `AITutorPage` sends hardcoded `course_title`/`lesson_title` to `api.aiChat`; furthermore, both `AITutorPage` and `LessonReaderPage` read `res.content` (and `res.provider_used`), whereas `api.js` offline fallbacks return `{ response, reply }` (`aiChat`), `{ simplified_content }` (`aiSimplify`), and `{ summary }` (`aiSummarize`).
- **Quiz Visibility Asymmetry & Non-Persistent Notes/Bookmarks (`LessonReaderPage.jsx:285, 298, 391, 496`)**: Topbar `Mastery Quiz` renders only on `lesson.quiz`, whereas the footer button checks `(lessonQuiz || lesson.quiz)`; bookmark and note saves only update local component state with no persistence.
- **`Badge` Invalid Variant, Hardcoded Faculty Counts & Print Target Asymmetry (`StudentDashboard.jsx:194, 590-591, 706-714`, `StudentDocumentsPage.jsx:499`, `frontend/src/index.css:647-674`)**: `StudentDashboard` passes unsupported `variant="outline"` to `<Badge>` (missing from `Badge.jsx`), embeds hardcoded course counts for `'ABC'` / `'priya'`, and omits `.print-document-target` on its reader modal even though `downloadDocumentFile()` invokes `window.print()` under `@media print` CSS that hides everything outside `.print-document-target` (only `StudentDocumentsPage` includes `.print-document-target`, and only in `'original'` view mode).
- **Hardcoded Metric Caption (`ProgressPage.jsx:64`)**: Displays static `"100% first-attempt pass rate"` regardless of stored quiz attempt results.

## frontend/src/pages/teacher/README.md

- **Inaccurate Polling Claim & Shared Modal State (`frontend/src/pages/teacher/README.md:8` vs `frontend/src/pages/teacher/DocumentProcessingPage.jsx:53-57, 79-88, 125-148`)**: `README.md` describes `api.getDocumentJobs` usage as `"job polling/listing"`, whereas `loadJobs()` performs a single fetch without polling. Additionally, `docQuizPushed` and `saveSuccessMsg` are global component states not reset when switching `selectedJob`, `handlePushDocumentQuiz` omits `course_id` and `lesson_id`, and `downloadDocumentFile()` is invoked without `.print-document-target` in the modal.
- **Conflicting Quiz Prompt Override & Static Fallback in `TeacherAIAssistantPage` (`frontend/src/pages/teacher/TeacherCurriculumPages.jsx:202-278` vs `backend/app/api/ai.py:100-115`)**: `handleGenerateAIQuiz` calls `api.aiTeacherAssist(systemInstruction)` without passing a JSON-only system prompt override, so the backend applies `teacher_assist`'s markdown system prompt; when JSON parsing fails, it falls back to a fixed 3-question template on Python `'Memory References'` regardless of `quizTopic`. Also, `handleUpdateOption`/`handleSetCorrectOption` mutate nested arrays before shallow copying state.
- **Cross-Portal Submission Property Divergence (`TeacherAssignmentsPage.jsx:453, 464, 794` vs `AssignmentsPage.jsx:246`, `api.js:594`)**: Teacher UI reads `asg.submission_content` (matching `store.py`), whereas student `AssignmentsPage` and offline `api.submitAssignment` use `submission`, preventing offline student submissions from displaying in the teacher grading view and backend submissions from appearing in the student view.
- **Unused Orientation Hook (`frontend/src/pages/teacher/LessonBuilderPage.jsx:20`)**: Destructures `updateOrientation` from `useAuditoryOrientation()` without calling it.
- **UI Copy Mismatch (`TeacherAccessibilityPreview.jsx:41` vs `lines 20-29`)**: Helper text says `"7 distinct sensory and cognitive configurations"`, while `modes` provides 8 modes (accurately counted as 8 in `teacher/README.md`).

## frontend/src/services/README.md

- **Non-Existent & Mismatched Quiz API Routes (`frontend/src/services/api.js:434-463` vs `backend/app/api/quizzes.py:164-246`, `frontend/src/pages/student/QuizPage.jsx:77`)**: `api.submitQuiz` sends `{ answers }` to `POST /api/quizzes/${id}/submit`, whereas backend exposes `POST /api/quizzes/{quiz_id}/attempt` expecting `QuizAttemptSubmit` (`{ quiz_id, answers }`), and its fallback shape (`{ score, passed, feedback }`) omits fields expected by `QuizPage`; `api.generateQuiz` targets unimplemented `POST /api/quizzes/generate/${lessonId}` and has no frontend callers; and `api.explainQuizMistake` (called by `QuizPage.jsx:77`) is missing from `api.js` despite backend exposing `POST /api/quizzes/explain-mistake`.
- **Educator Data & Slug Divergences Across `api.js` and `seedFallback.js` (`api.js:633-637, 682-699, 728, 740-744` vs `seedFallback.js:14-48, 50-242`, `backend/app/repositories/store.py:565`)**: `getStudentDashboard`'s hardcoded `knownTeachers` (`'priya'`, `'MADHU'`) contradicts `getTeachers` and `seedFallback.js` (`'Priya Sharma'`, `'Rajesh Kumar'`); `getStudentDashboard`'s `continue_learning` slugs (`'universal-design-for-learning'`, `'cognitive-load-accessible-design'`, `'variables-data-types-memory'`) do not match `SEED_COURSES` slugs (`'universal-design-for-learning-udl'`, `'dual-coding-theory-multi-modal'`, `'object-references-and-identity'`); and `selectTeacher` Supabase fallback writes `profiles.assigned_teacher_id` while backend uses `selected_teacher_id` (and `schema.sql` defines neither).
- **Offline AI Fallback Shape Mismatch (`api.js:248-285` vs `backend/app/models/schemas.py:80-87`)**: `aiChat`, `aiSimplify`, and `aiSummarize` offline fallbacks return `{ response, reply }`, `{ simplified_content }`, and `{ summary }` instead of `{ content, provider_used }` (`AIResponse`) expected by `LessonReaderPage` and `AITutorPage`.
- **Offline Assignment & Quiz Persistence Gaps (`api.js:412-421, 526-538, 594`)**: `createQuiz` and `updateAssignment` fallbacks do not update `localStorage`, and `submitAssignment` fallback writes `submission` instead of `submission_content` expected by `TeacherAssignmentsPage`.
- **Direct Supabase `document_jobs` Contract Divergence (`api.js:835, 919, 1051, 1105` vs `supabase/schema.sql:171-194`)**: Direct Supabase queries/mutations target `document_jobs` (`teacher_id`, `accessible_output`, `uploaded_at`, `is_shared_with_students`), whereas `supabase/schema.sql` specifies `documents` and `document_processing_jobs`.

## frontend/src/utils/README.md

No drift detected.
