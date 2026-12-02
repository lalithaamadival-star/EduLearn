# Goldfish Annotated Review Report — EduLearn Codebase Audit

- **Status**: `all-resolved` — **All 47 Findings Resolved (`18` Blockers, `20` Majors, `9` Nits: `B-01`–`B-18`, `M-01`–`M-20`, `N-01`–`N-09`)**
- **Audit Mode**: Codebase audit (`/egm-review`) + targeted resolution (`/egm-resolve`) across `backend/`, `frontend/`, and `supabase/`
- **Reviewer Swarm**: 5 fresh-context Goldfish subagents (`2` x `egm-design`, `3` x `egm-codebase-details`)
- **Consolidated Findings**: **47** unique findings (**18 Blockers**, **20 Majors**, **9 Nits**) after deduplication and cross-verification in persistent Elephant context
- **Security & Secret Hygiene Note**: Environment secret files (`.env`, `backend/.env`, `frontend/.env`) were excluded from auditing. Raw credential values observed in `backend/app/core/config.py:13-16` and `frontend/.env.example:2-4` are intentionally redacted from this report (and concrete defaults/keys have been removed).
- **Resolution Note (2026-12-02)**: Reconciled `supabase/schema.sql` & `supabase/seed.sql`, resolved Backend/DB & Cross-Tier Blockers (`B-01`–`B-18`), and resolved all remaining Majors (`M-01`–`M-20`) and Nits (`N-01`–`N-09`) across `backend/`, `frontend/`, and `package_weba2z.py`. Remaining operational step for live database deployments: apply updated `supabase/schema.sql` in Supabase SQL Editor so all schemas, constraints, and RLS policies match in Postgres.

---

## Reviewer Status

| Reviewer Role | Persona | Conversation ID | Scope Audited | Status | Summary |
|---|---|---|---|---|---|
| Backend & Data Architecture Critic | `egm-design` | `df72868a-46be-4e51-a62f-454f07632857` | `backend/`, `supabase/` architecture & threat/data model | `completed` | 15 findings (9 Blockers, 5 Majors, 1 Nit) |
| Cross-Tier & Client Architecture Critic | `egm-design` | `e3baaa3f-267c-4e1f-a6ea-e1dfe6525f5c` | Cross-tier contracts, client failover, audio/print/build design | `completed` | 13 findings (5 Blockers, 6 Majors, 2 Nits) |
| Backend & DB Codebase Auditor | `egm-codebase-details` | `aa469215-315e-44d1-aac5-9f97cf33c4e6` | `backend/app/`, `backend/package_weba2z.py`, `supabase/` | `completed` | 19 findings (10 Blockers, 8 Majors, 1 Nit) |
| Frontend Core & Services Auditor | `egm-codebase-details` | `731dd2e6-c697-4790-b02e-7a047187fdc2` | `frontend/src/{services,features,layouts,components,utils,lib,index.css}` | `completed` | 25 findings (6 Blockers, 13 Majors, 6 Nits) |
| Frontend Pages Codebase Auditor | `egm-codebase-details` | `cc9863f7-eca6-4208-b40a-e58219b6f32a` | `frontend/src/pages/{auth,public,student,teacher}/` | `completed` | 31 findings (13 Blockers, 15 Majors, 3 Nits) |

---

## Executive Triage Summary

Three systemic failure clusters account for most of the critical risk in the repository:

1. **Broken Authentication & Authorization Boundaries**: Backend session tokens (`bearer_{user_id}`) are unsigned and accept raw UUIDs or emails (`security.py:37`), empty `password_hash` rows skip verification (`auth.py:70`), public signup lets anyone claim `"ADMIN"`, and frontend `api.login`/`api.signup` swallow HTTP `401`/`403`/`400` responses to enter a passwordless fallback that overrides `user.role` from `role_hint`. Meanwhile, teacher mutation/download endpoints lack per-owner checks (`teacher_id`) and physical file endpoints (`documents/{job_id}/file`, `tts/audio/{filename}`) lack authentication.
2. **Three-Way Schema & API Contract Split-Brain**: `supabase/schema.sql`, `backend/app/repositories/store.py`, and `frontend/src/services/api.js` disagree on fundamental table and column names (`course_modules` vs `modules`, `documents` vs `document_jobs`, `assignment_submissions` vs flat `assignments`, `quiz_questions`/`quiz_answers` vs JSONB, `selected_teacher_id` vs `assigned_teacher_id`). Crucially, `load_from_database()` aborts on `public.modules` (`store.py:87`), leaving downstream tables unloaded, while `learning_progress` is keyed only by `lesson_id` instead of `(student_id, lesson_id)`.
3. **Unintended Offline Fallback Masking Live Bugs**: Quiz submissions hit a missing `/submit` endpoint (`quizzes.py` serves `/attempt`), `QuizPage` calls an unimplemented `api.explainQuizMistake`, AI fallbacks return wrong JSON keys (`response`/`summary`/`simplified_content` instead of `content`), `AssignmentsPage` reads `submission` instead of `submission_content`, and empty `[]` backend responses are rejected as errors and replaced with stale seed fixtures.

---

## Blockers

### B-01. [RESOLVED] Forgeable Unsigned Bearer Tokens, Passwordless Seed Login & Unsalted Hashing
- **Severity**: Blocker
- **Reviewer Persona(s)**: `egm-design` (Backend, Cross-Tier), `egm-codebase-details` (Backend)
- **Affected Scope**:
  - `backend/app/core/security.py:6-85` (`get_current_user`)
  - `backend/app/api/auth.py:24-25` (`hash_password`), `69-95` (`login`), `171` (`signup`)
  - `backend/app/api/teachers.py:195-210` (`list_available_educators`)
  - `supabase/seed.sql:6-25`
- **Discrepancy / Bug Mechanism**:
  1. `login` (`auth.py:95`) and `signup` (`auth.py:171`) emit predictable unsigned strings `f"bearer_{user_id}"`. `get_current_user` (`security.py:27-50`) strips `"bearer_"` and executes `WHERE id::text = %s OR email = %s` (`security.py:37`). Because `GET /api/teachers/list` (`teachers.py:195-210`) exposes teacher IDs and emails without authentication, any attacker can supply `Authorization: Bearer <teacher_email>` or `Authorization: Bearer <uuid>` to impersonate any educator or student.
  2. `login` validates passwords with `if stored_hash and stored_hash != pw_hash:` (`auth.py:70`). Any account with a `NULL` or empty `password_hash` (such as rows inserted by `supabase/seed.sql:6-25`) accepts any arbitrary password.
  3. `hash_password` (`auth.py:24-25`) computes an unsalted SHA-256 digest instead of a salted password KDF (`bcrypt`/`argon2`).
- **Elephant Triage & Rationale**:
  Confirmed across three independent reviewers. Even with the frontend disabled, `curl` against any protected endpoint grants full account takeover using public directory emails from `/api/teachers/list`.
- **Recommended Fix**:
  - Issue short-lived signed JWTs (e.g., HS256/RS256 or verified Supabase Auth JWTs) and remove raw `id`/`email` lookup fallback from `get_current_user`.
  - Reject login whenever `stored_hash` is missing/empty (`if not stored_hash or not verify_password(...)`), and switch password hashing to `bcrypt` or `argon2id`.

---

### B-02. [RESOLVED] Frontend Login & Signup Swallow HTTP 4xx Errors and Bypass Credentials & Roles
- **Severity**: Blocker
- **Reviewer Persona(s)**: `egm-design` (Cross-Tier), `egm-codebase-details` (Frontend Core, Frontend Pages)
- **Affected Scope**:
  - `frontend/src/services/api.js:72-145` (`api.login`, `api.signup`)
  - `frontend/src/features/auth/AuthContext.jsx:35-68`
  - `frontend/src/pages/auth/SignInPage.jsx:20-52`
- **Discrepancy / Bug Mechanism**:
  Directly verified in `frontend/src/services/api.js:73-118` and `120-145`:
  1. `api.login` and `api.signup` only return early `if (res.ok)`. When the live backend explicitly rejects invalid passwords (`401`) or role mismatches (`403` at `backend/app/api/auth.py:64-90`) or duplicate emails (`400`), `!res.ok` drops straight into the offline demo fallback (`api.js:87-115` and `132-144`).
  2. In `api.login`'s fallback (`api.js:89-99`), matching any `SEED_PROFILES` email (`priya@gmail.com`, `abc@gmail.com`, `anu@gmail.com`, etc.) ignores `cleanPw`, executes `if (role_hint) userObj.role = role_hint.toUpperCase()` (`api.js:93`), and emits `access_token: \`bearer_${matched.id}\``—a valid token accepted by live backend endpoints (`security.py:27-50`).
  3. Any unknown email with `cleanPw.length >= 4` (`api.js:101-115`) receives a synthetic session claiming `role: role_hint`, bypassing UI portal guards while subsequent backend calls fail with `401`. Also `api.signup` crashes with `TypeError` at `api.js:134` (`email.trim()`) if `email` is omitted.
- **Elephant Triage & Rationale**:
  Even if B-01 were hardened on the backend for real passwords, `api.login` allows any student or attacker on the frontend to enter a teacher's seed email + wrong password, promote `role` to `TEACHER` via portal selection, and unlock `/teacher/*` routes (`ProtectedRoute.jsx`).
- **Recommended Fix**:
  - Distinguish HTTP responses (`400`/`401`/`403`/`422`/`500`) from network failures: parse `detail` and `throw new Error(...)` immediately when `!res.ok`.
  - Gate any demo login strictly behind an explicit opt-in flag (`VITE_DEMO_MODE === 'true'`), validate passwords in demo mode, and never overwrite `matched.role` with `role_hint`.

---

### B-03. [RESOLVED] Self-Assigned `ADMIN` Role Privilege Escalation on Public Signup
- **Severity**: Blocker
- **Reviewer Persona(s)**: `egm-design` (Backend), `egm-codebase-details` (Backend)
- **Affected Scope**:
  - `backend/app/api/auth.py:16-22` (`SignupRequest`), `102-115` (`signup`)
  - `backend/app/core/security.py:74`, `87-96` (`require_role`)
- **Discrepancy / Bug Mechanism**:
  - `signup` (`auth.py:114`) trusts client-provided `req.role` for any value in `["STUDENT", "TEACHER", "ADMIN"]`.
  - `require_role` (`security.py:90`) permits `"ADMIN"` to pass every role check (`if role != required_role and role != "ADMIN":`). Thus any public requester can self-register with `"role": "ADMIN"` and gain privileges across every `TEACHER`-restricted endpoint.
  - Additionally, the Supabase fallback path in `security.py:74` reads role from client-editable `user_metadata.role` rather than `app_metadata` or an authoritative database role column.
- **Elephant Triage & Rationale**:
  Public registration must enforce least privilege; `"ADMIN"` and verified `"TEACHER"` roles cannot be self-granted via request JSON or `user_metadata`.
- **Recommended Fix**:
  - Restrict public signup to `"STUDENT"` (or separate invite/verification for `"TEACHER"`), reject `"ADMIN"` creation via HTTP signup, and read authoritative roles from `profiles` / `app_metadata` only.

---

### B-04. [RESOLVED] Hardcoded Live Database Connection String & Supabase Keys in `Settings` Defaults
- **Severity**: Blocker
- **Reviewer Persona(s)**: `egm-design` (Backend, Cross-Tier), `egm-codebase-details` (Backend)
- **Affected Scope**:
  - `backend/app/core/config.py:13-16` (`Settings.SUPABASE_URL`, `Settings.SUPABASE_ANON_KEY`, `Settings.DATABASE_URL`)
- **Discrepancy / Bug Mechanism**:
  Directly verified at `backend/app/core/config.py:13-16`: `Settings` hardcodes a live Supabase project URL, anon key, and full PostgreSQL pooler `DATABASE_URL` containing database host, username, and password as source-code default attributes whenever `.env` variables are omitted.
- **Elephant Triage & Rationale**:
  Any clone or artifact containing `backend/app/core/config.py` leaks direct privileged database credentials (`postgres.*` pooler user/password), bypassing all API/RLS layers.
- **Recommended Fix**:
  - Clear default credential values from `config.py` (require environment injection cleanly), scrub git history if appropriate, and rotate the exposed PostgreSQL database password immediately.

---

### B-05. [RESOLVED] Path Traversal in TTS Audio Endpoint & Unauthenticated Physical File Endpoints
- **Severity**: Blocker
- **Reviewer Persona(s)**: `egm-design` (Backend, Cross-Tier), `egm-codebase-details` (Backend)
- **Affected Scope**:
  - `backend/app/api/tts.py:64-72` (`get_cached_audio`)
  - `backend/app/api/documents.py:28-50` (`upload_document`), `172-236` (`view_document_file`, `download_document_file`)
- **Discrepancy / Bug Mechanism**:
  Directly verified in `backend/app/api/documents.py:172-236` and reported by two backend reviewers for `tts.py:64-72`:
  1. `GET /api/tts/audio/{filename}` is unauthenticated and executes `os.path.join(settings.AUDIO_CACHE_DIR, filename)` with no `os.path.basename` or `os.path.realpath`/`commonpath` containment check. On Windows servers, URL-encoded backslashes (`..%5C`) escape `AUDIO_CACHE_DIR` to read arbitrary workspace files (such as `.env` or `config.py`) via `FileResponse`.
  2. `GET /api/documents/{job_id}/file` (`documents.py:172-207`) and `GET /api/documents/{job_id}/download` (`documents.py:209-236`) omit `Depends(get_current_user)` completely, letting any unauthenticated caller read or download private, unreviewed, or failed educator uploads.
  3. `upload_document` (`documents.py:43-45`) interpolates `file.filename.replace(" ", "_")` directly into `file_path` without `os.path.basename` or a `None` guard (`AttributeError` when filename is missing).
- **Elephant Triage & Rationale**:
  Confirmed Blocker combining arbitrary file disclosure with unauthenticated document exfiltration.
- **Recommended Fix**:
  - Restrict `filename` in `tts.py` to an allowlisted hash pattern (`^neural_[0-9a-f]{64}\.mp3$`) and verify `os.path.commonpath` stays inside `os.path.realpath(settings.AUDIO_CACHE_DIR)`.
  - Enforce `Depends(get_current_user)` plus owner/student-sharing authorization on `/documents/{job_id}/file` and `/download`, and sanitize upload names with `os.path.basename(file.filename or "upload.bin")`.

---

### B-06. [RESOLVED] RLS Enabled With Zero Policies Collides With Direct Browser Anon Supabase Queries
- **Severity**: Blocker
- **Reviewer Persona(s)**: `egm-design` (Backend, Cross-Tier), `egm-codebase-details` (Backend, Frontend Core)
- **Affected Scope**:
  - `supabase/schema.sql:348-367`
  - `frontend/src/lib/supabaseClient.js:1-8`
  - `frontend/src/services/api.js:722-734` (`selectTeacher`), `756-778` (`getTeachers`), `832-883` (`getDocumentJobs`), `916-982` (`getStudyDocuments`), `1029-1071` (`uploadDocument`), `1095-1109` (`reviewDocument`)
- **Discrepancy / Bug Mechanism**:
  1. `supabase/schema.sql:348-364` executes `ENABLE ROW LEVEL SECURITY` on 16 tables with zero `CREATE POLICY` statements (default-deny for any anon/authenticated SDK request), while leaving 8 tables (`course_modules`, `learning_resources`, `documents`, `document_processing_jobs`, `teacher_feedback`, `quizzes`, `quiz_questions`, `quiz_answers`) without RLS enabled at all.
  2. `supabaseClient.js` uses the public anon key and never initializes a Supabase Auth session (`auth.uid() = NULL`), yet `api.js` performs direct `supabase.from('profiles')` and `supabase.from('document_jobs')` reads and writes without checking errors consistently (`uploadDocument`, `reviewDocument`, `selectTeacher`).
  3. Either RLS is active (all client fallbacks fail silently while `uploadDocument` inserts stub rows whose `/file` URLs 404 and `getDocumentJobs:864` throws if `job.file_name` is null), OR RLS is permissive/disabled on live `profiles`/`document_jobs` (letting any anonymous browser client overwrite `profiles` or insert/modify arbitrary `document_jobs`).
- **Elephant Triage & Rationale**:
  Mixing custom `bearer_<uuid>` FastAPI auth with unauthenticated browser PostgREST fallback creates either a guaranteed runtime failure or an exposed anonymous write vector.
- **Recommended Fix**:
  - Remove direct `supabase.from(...)` mutation/query fallbacks from `frontend/src/services/api.js` (keep PostgreSQL writes behind verified backend endpoints), OR adopt real Supabase Auth sessions backed by explicit `CREATE POLICY` rules across all tables in `supabase/schema.sql`.

---

### B-07. [RESOLVED] Three-Way Schema & SQL Split-Brain Crashing `load_from_database()` at `public.modules`
- **Severity**: Blocker
- **Reviewer Persona(s)**: `egm-design` (Backend, Cross-Tier), `egm-codebase-details` (Backend, Frontend Core)
- **Affected Scope**:
  - `supabase/schema.sql:20-328` vs `supabase/seed.sql:6-216`
  - `backend/app/repositories/store.py:74-161` (`load_from_database`), `223-750`
  - `backend/app/api/auth.py:41-45, 148-158`, `backend/app/api/assignments.py:152-156`
  - `frontend/src/services/api.js:728, 845, 1051, 1105`
- **Discrepancy / Bug Mechanism**:
  Live SQL queries in `store.py`, `auth.py`, and `api.js` target a completely different schema than `supabase/schema.sql` and `seed.sql`:
  - `public.profiles`: backend writes `password_hash` and `selected_teacher_id`; frontend `api.selectTeacher` (`api.js:728`) writes `assigned_teacher_id`; `schema.sql:20-32` defines none of those three columns.
  - `public.accessibility_preferences`: backend queries `user_id` and `theme`; `schema.sql:37-55` uses `profile_id` and omits `theme`.
  - `public.modules` vs `public.course_modules`: `store.py:87` queries `SELECT * FROM public.modules`, whereas `schema.sql:97` and `seed.sql:78` define `course_modules`. That undefined-table error aborts `load_from_database()` (`store.py:161`), preventing tables 5–14 (`lessons`, `quizzes`, `assignments`, `document_jobs`, `learning_progress`, etc.) from loading on a freshly initialized database.
  - `public.courses`: backend writes `enrollment_count` and `completion_rate` (absent in `schema.sql:83-95`).
  - `public.lessons`: backend reads/writes `course_id` (absent in `schema.sql:107-123`).
  - `public.quizzes` & `quiz_attempts`: backend reads/writes `course_id` and JSONB `questions`/`answers` (normalized into `quiz_questions`/`quiz_answers` in `schema.sql:261-301`).
  - `public.assignments`: backend treats `assignments` as a single flat row (`course_title`, `teacher_id`, `status`, `submission_content`, `score`, `feedback`, `student_id`) instead of `created_by` + `assignment_submissions` + `teacher_feedback`.
  - `public.document_jobs`, `student_notes`, `student_bookmarks`, `revision_items` (`store.py:107-147`, `api.js:845`) vs `documents`/`document_processing_jobs`, `learning_notes`, `bookmarks`, `revision_records` (`schema.sql:149-194, 318`).
- **Elephant Triage & Rationale**:
  A developer deploying this repo cleanly from `supabase/schema.sql` + `seed.sql` hits silent startup load abortion at `store.py:87` plus broken auth/write queries across every router.
- **Recommended Fix**:
  - Author a single reconciled SQL migration + seed file aligned 1:1 with backend repository queries (or update `store.py` queries to target the normalized `schema.sql` schema plus add `password_hash`/`selected_teacher_id`/`theme`), and fail loudly at startup if core tables are missing rather than swallowing load errors.

---

### B-08. [RESOLVED] Multi-Tenant Data Corruption in `data_store.learning_progress` & Single-Row `assignments`
- **Severity**: Blocker
- **Reviewer Persona(s)**: `egm-design` (Backend, Cross-Tier), `egm-codebase-details` (Backend)
- **Affected Scope**:
  - `backend/app/repositories/store.py:135-136, 337-452, 469-497`
  - `backend/app/api/students.py:120-160`, `backend/app/api/progress.py:19-51`, `backend/app/api/teachers.py:41-44`, `backend/app/api/assignments.py:192-210`
- **Discrepancy / Bug Mechanism**:
  1. `self.learning_progress` (`store.py:136, 478`) is keyed solely by `lesson_id` (`dict[lesson_id]`) instead of `(student_id, lesson_id)`. Every student who completes a lesson overwrites every other student's progress entry in memory. Furthermore, `students.py:120` and `progress.py:50` call `data_store.learning_progress.get(str(lesson["id"]))` with no `student_id` check, leaking one student's completion state to all peers.
  2. `assignments` (`store.py:337-452`) keeps `status`, `submission_content`, `submitted_at`, `student_id`, `student_name`, `score`, and `feedback` on the single shared assignment row. When Student A submits (`assignments.py:192-210`), `status` becomes `"SUBMITTED"` globally, hiding the assignment from classmates' upcoming queues (`students.py:138`) and letting Student B overwrite Student A's graded/submitted work.
- **Elephant Triage & Rationale**:
  Confirmed cross-student state corruption in core LMS workflows (lesson mastery and homework submission).
- **Recommended Fix**:
  - Index `learning_progress` by `(str(student_id), str(lesson_id))` across loaders, writers, and dashboard/progress lookups.
  - Move student submissions and grades into `assignment_submissions` keyed by `(assignment_id, student_id)`.

---

### B-09. [RESOLVED] Silent DB Exceptions & Omitted SQL Columns Create Memory/Database Split-Brain
- **Severity**: Blocker
- **Reviewer Persona(s)**: `egm-design` (Backend), `egm-codebase-details` (Backend)
- **Affected Scope**:
  - `backend/app/repositories/store.py:223-750` (all `save_*`, `create_*`, `grade_*`, `delete_*` methods)
  - `backend/app/api/lessons.py:57-88` (`create_lesson`, `update_lesson`)
  - `backend/app/api/assignments.py:148-162` (`update_assignment`)
  - `backend/app/api/documents.py:61-110, 311-382`
- **Discrepancy / Bug Mechanism**:
  1. Every persistence method in `store.py` catches database exceptions, logs an error, retains the unpersisted mutation in process RAM, and lets the API return `200 OK`. Users see "saved" while the database drops the write, causing permanent loss on worker restart or `sync_*`.
  2. Several SQL `INSERT`/`ON CONFLICT DO UPDATE` statements drop critical domain columns:
     - `save_lesson` (`store.py:681-688`) omits `is_published`, `order_index`, `estimated_minutes`, `module_id`, and `course_id` on `DO UPDATE` (so `PUT /api/lessons/{id}` never persists publication changes), and `create_lesson` (`lessons.py:60-73`) omits `course_id` from memory too.
     - `save_document_job` (`store.py:525-550`) omits `course_id` and `published_to_lesson_id`, losing publication links on next `sync_document_jobs()`.
     - `save_course` (`store.py:640-647`) omits `teacher_id`, `enrollment_count`, `completion_rate` on `DO UPDATE`.
     - `save_learning_progress` writes flat `900` in memory (`store.py:475`) while accumulating (`+ EXCLUDED.time_spent_seconds`) in SQL (`store.py:490`).
- **Elephant Triage & Rationale**:
  Returning `200 OK` when PostgreSQL rejects a write guarantees silent data loss; omitting `is_published` and `published_to_lesson_id` breaks the publish lifecycle even when SQL succeeds.
- **Recommended Fix**:
  - Write to PostgreSQL inside transactions before mutating caches (or remove the stateful RAM cache) and surface failures as `500`/`503`. Include all mutable fields in `INSERT`/`ON CONFLICT DO UPDATE`.

---

### B-10. [RESOLVED] Cross-Teacher IDOR (Missing Ownership Checks) & Untyped `Dict[str, Any]` Mass Assignment
- **Severity**: Blocker
- **Reviewer Persona(s)**: `egm-design` (Backend), `egm-codebase-details` (Backend)
- **Affected Scope**:
  - `backend/app/api/courses.py:98-109` (`update_course`)
  - `backend/app/api/lessons.py:57-88` (`create_lesson`, `update_lesson`)
  - `backend/app/api/assignments.py:124-191` (`update_assignment`, `grade_assignment`, `delete_assignment`)
  - `backend/app/api/documents.py:238-382` (`get_document_job`, `get_job_status`, `review_document`, `publish_document_as_lesson`)
- **Discrepancy / Bug Mechanism**:
  1. Teacher mutation endpoints (`update_course`, `update_lesson`, `update_assignment`, `grade_assignment`, `delete_assignment`, `review_document`, `publish_document_as_lesson`) validate only `Depends(require_role("TEACHER"))` without checking `resource["teacher_id"] == str(user["id"])`. Any signed-in teacher can modify, grade, delete, or overwrite another teacher's content.
  2. `update_course` (`courses.py:107`) and `update_lesson` (`lessons.py:86`) accept raw `Dict[str, Any]` payloads and pass them straight to `.update(update_data)`, enabling mass assignment of `id`, `teacher_id`, or arbitrary keys.
  3. `get_document_job` (`documents.py:239`) and `get_job_status` (`documents.py:274`) use `get_current_user` without verifying role or `is_shared_with_students`, leaking unreviewed/failed jobs to any student.
  4. `publish_document_as_lesson` (`documents.py:346-355`) falls back to `courses[0]` / an arbitrary module from another teacher's course if `course_id` isn't supplied or has no modules, and publishes `"FAILED"` or `"PROCESSING"` jobs without state guards.
- **Elephant Triage & Rationale**:
  Multi-educator isolation is completely unenforced at the object level.
- **Recommended Fix**:
  - Add helper guards verifying ownership (`str(obj.get("teacher_id")) == str(user["id"])` or owning course's `teacher_id`) on every read/write/delete route.
  - Replace raw `Dict[str, Any]` payloads with allowlisted Pydantic update models, validate job status (`READY`/`NEEDS_REVIEW`) before publishing, and disallow cross-teacher fallback courses/modules.

---

### B-11. [RESOLVED] Broken End-to-End Quiz Pipeline: Wrong `/submit` Route, Missing Methods, Option Schema Mismatch & >100% Score Exploit
- **Severity**: Blocker
- **Reviewer Persona(s)**: `egm-design` (Backend, Cross-Tier), `egm-codebase-details` (Backend, Frontend Core, Frontend Pages)
- **Affected Scope**:
  - `frontend/src/services/api.js:401-463` (`createQuiz`, `getQuiz`, `submitQuiz`, `generateQuiz`)
  - `frontend/src/services/seedFallback.js:244-315` (`SEED_QUIZZES`)
  - `frontend/src/pages/student/QuizPage.jsx:31-96, 130-277`
  - `frontend/src/pages/teacher/DocumentProcessingPage.jsx:128-157` (`handlePushDocumentQuiz`)
  - `frontend/src/pages/teacher/TeacherCurriculumPages.jsx:315-341, 607`
  - `backend/app/api/quizzes.py:50-136, 164-246`, `backend/app/models/schemas.py:148-154`
- **Discrepancy / Bug Mechanism**:
  Five compounding bugs break quizzes online and offline:
  1. **Broken Submission Route & Fallback Shape**: `api.submitQuiz` (`api.js:436`) posts `{ answers }` to `/api/quizzes/${id}/submit`, whereas backend `quizzes.py:164` exposes `/api/quizzes/{quiz_id}/attempt` expecting `{ quiz_id, answers }`. Every live submission 404s and hits fallback `{ score: 100, passed: true, feedback }` (`api.js:445-449`), omitting `is_passed`, `total_questions`, `percentage`, `feedback_details`, and `submitted_announcement`—rendering `"Your score is 100 out of  (%)"`, hiding breakdowns, and displaying `"Review Recommended"`.
  2. **Missing Client API Methods**: `QuizPage.jsx:77` invokes non-existent `api.explainQuizMistake(...)` (backend: `POST /api/quizzes/explain-mistake`), throwing `TypeError` caught silently on line 88. `api.generateQuiz` (`api.js:454`) posts to non-existent `/api/quizzes/generate/${lessonId}`.
  3. **Offline Option Shape Crash & Ephemeral Quiz Creation**: `QuizPage.jsx:255-277` expects `{ id, text }` option objects, whereas `SEED_QUIZZES` uses plain string arrays—making `opt.id` and `opt.text` `undefined` (blank labels + all radios toggling together). Offline `api.createQuiz` doesn't save to `localStorage`, so Teacher `"Open Quiz as Student"` (`TeacherCurriculumPages.jsx:607`) opens `SEED_QUIZZES[0]`.
  4. **Teacher Document-Quiz 0% Grading Bug**: `DocumentProcessingPage.handlePushDocumentQuiz` (`lines 142-143`) sends plain string `options` with text `correct_answer` (`["Option text"]`). Backend `quizzes.py:97-100` converts `options` into `[{"id": "opt-1", "text": ...}]` while leaving `correct_answer` as text, causing `set(selected_ids) == set(correct_texts)` (`quizzes.py:189`) to evaluate `False` 100% of the time.
  5. **Backend Quiz Exploits & Falsy Zero Bug**: `submit_quiz_attempt` (`quizzes.py:182-192`) does not deduplicate `ans.question_id`, enabling repeated submission of one correct answer for `>100%` score; `create_quiz` uses `Depends(get_current_user)` (letting students create quizzes onto `lessons[0]`), treats `correct_answer: 0` as falsy (`line 103`), and awards points when both `correct_list` and `selected` are `[]`.
- **Elephant Triage & Rationale**:
  Every stage of quiz authoring, taking, grading, and mistake review is broken across the live stack and offline fallback.
- **Recommended Fix**:
  - Wire `api.submitQuiz` to `POST /api/quizzes/${id}/attempt` with `{ quiz_id: id, answers }`; implement `api.explainQuizMistake`; normalize `SEED_QUIZZES` options to `{ id, text }` and compute genuine offline breakdown scoring.
  - Remap text `correct_answer` values to matching `opt-*` IDs in both `handlePushDocumentQuiz` and backend `create_quiz`; persist offline quizzes in `localStorage`.
  - Restrict `create_quiz` to `require_role("TEACHER")`, check `"correct_answer" in q and q["correct_answer"] is not None`, reject empty `correct_answer`, and deduplicate `attempt.answers` by `question_id`.

---

### B-12. [RESOLVED] Assignment `submission` vs `submission_content` Contract Mismatch
- **Severity**: Blocker
- **Reviewer Persona(s)**: `egm-design` (Cross-Tier), `egm-codebase-details` (Frontend Core, Frontend Pages)
- **Affected Scope**:
  - `frontend/src/pages/student/AssignmentsPage.jsx:246-252`
  - `frontend/src/pages/teacher/TeacherAssignmentsPage.jsx:453-467, 794`
  - `frontend/src/services/api.js:505-523` (`createAssignment`), `591-599` (`submitAssignment`)
  - `frontend/src/services/seedFallback.js:317-355`
  - `backend/app/repositories/store.py:337-420`
- **Discrepancy / Bug Mechanism**:
  Backend `store.py` and `TeacherAssignmentsPage.jsx` read/write `submission_content`, while student `AssignmentsPage.jsx:246`, `SEED_ASSIGNMENTS`, and offline `api.submitAssignment` (`api.js:594`) read/write `submission`. Consequently, live backend submissions never render in the student UI, and offline submissions show up blank/`'No text submitted.'` in the teacher grading view. Additionally, offline `api.createAssignment` (`api.js:505-516`) omits `teacher_id`, `course_title`, and `instructor_name`, causing newly authored assignments to be filtered out in student calls (`api.getAssignments(null, teacherId)`).
- **Elephant Triage & Rationale**:
  Core student/teacher submission workflow fails bidirectionally depending on online vs fallback execution.
- **Recommended Fix**:
  - Standardize on `submission_content`, `submitted_at`, and `student_name` across `api.js`, `seedFallback.js`, `AssignmentsPage.jsx`, and `TeacherAssignmentsPage.jsx`, and include `teacher_id`/`course_title`/`instructor_name` in offline `createAssignment`.

---

### B-13. [RESOLVED] AI Fallback Responses Omit `.content` (and `getMe` Omits `{ user }`), Breaking AI UI Fallbacks
- **Severity**: Blocker
- **Reviewer Persona(s)**: `egm-design` (Cross-Tier), `egm-codebase-details` (Frontend Core, Frontend Pages)
- **Affected Scope**:
  - `frontend/src/services/api.js:147-157` (`getMe`), `230-285` (`aiChat`, `aiSimplify`, `aiSummarize`)
  - `frontend/src/pages/student/AITutorPage.jsx:139-149`
  - `frontend/src/pages/student/LessonReaderPage.jsx:106-110, 148-151, 178-185`
  - `backend/app/models/schemas.py:80-87` (`AIResponse`)
  - `backend/app/api/auth.py:178-180` (`/api/auth/me`)
- **Discrepancy / Bug Mechanism**:
  Live backend `AIResponse` returns `{ content, simplified_content, key_points, suggested_follow_ups, provider_used }`, and all UI callers read `res.content`. However, `api.js` offline fallbacks return `{ response, reply }` (`aiChat`), `{ simplified_content }` (`aiSimplify`), and `{ summary }` (`aiSummarize`)—each missing `content` and `provider_used`, leaving chat messages and summary/simplify panels blank or unchanged. Similarly, `api.getMe()` fallback returns the raw profile object without the `{ user }` envelope returned by `/api/auth/me`.
- **Elephant Triage & Rationale**:
  Offline AI support cleanly fails silently to `undefined` strings in both `AITutorPage` and `LessonReaderPage`.
- **Recommended Fix**:
  - Return `{ content, provider_used: 'AccessEd Offline Engine', ... }` from all three AI fallback methods in `api.js`, and return `{ user }` from `api.getMe()` fallback.

---

### B-14. [RESOLVED] `api.getStudentDashboard()` Corrupts Teacher Counts & Overwrites Live `continue_learning` With Invalid Slugs
- **Severity**: Blocker
- **Reviewer Persona(s)**: `egm-design` (Cross-Tier), `egm-codebase-details` (Frontend Core, Frontend Pages)
- **Affected Scope**:
  - `frontend/src/services/api.js:603-703` (`getStudentDashboard`), `739-781` (`getTeachers`)
  - `frontend/src/services/seedFallback.js:4-242`
  - `frontend/src/pages/student/StudentDashboard.jsx:267, 279-297`
  - `frontend/src/pages/student/LessonReaderPage.jsx:64-65, 330`
- **Discrepancy / Bug Mechanism**:
  1. `api.getStudentDashboard` hardcodes `knownTeachers` (`api.js:633-637`) referencing `MADHU` (`madhu@gmail.com`) instead of `Rajesh Kumar` (`seedFallback.js:32-39` and `api.getTeachers:740-744`) and injects/overwrites live `courses_count` with hardcoded `2`, `1`, `0` (`api.js:646-652`). Switching to `MADHU` yields zero matching courses/assignments/documents elsewhere.
  2. Lines `682-700` unconditionally overwrite `dash.continue_learning` for Priya/ABC even when live data succeeds, pointing to slugs that do not exist in `seedFallback.js` or `seed.sql` (`universal-design-for-learning` & `cognitive-load-accessible-design` vs `'universal-design-for-learning-udl'` & `'dual-coding-theory-multi-modal'`; `variables-data-types-memory` vs `'object-references-and-identity'`). Clicking "Resume Lesson Reader" silently falls back to `SEED_COURSES[0]` lesson 1 and prevents active sidebar highlighting, while hiding the empty state for teachers with 0 courses.
- **Elephant Triage & Rationale**:
  Verified state hijacking in `api.js` breaks primary student resume navigation across both online and offline runs.
- **Recommended Fix**:
  - Remove hardcoded `knownTeachers` overrides and unconditional `continue_learning` overwrites when `/api/students/dashboard` succeeds; align fallback teachers/slugs strictly with `seedFallback.js`.

---

### B-15. [RESOLVED] Relative Document URLs, Production `http://localhost:8000` Fallback, & Empty-Array Seed Resurrection in `api.js`
- **Severity**: Blocker
- **Reviewer Persona(s)**: `egm-codebase-details` (Frontend Core, Frontend Pages), `egm-design` (Cross-Tier)
- **Affected Scope**:
  - `frontend/src/services/api.js:10-68` (`getCandidateBases`, `request`), `170` (`getCourses`), `390` (`listQuizzes`), `476` (`getAssignments`), `871-889` (`getDocumentJobs`), `970-1002` (`getStudyDocuments`)
- **Discrepancy / Bug Mechanism**:
  1. `getDocumentJobs` and `getStudyDocuments` construct unprefixed relative `/api/documents/${job_id}/file` and `/download` URLs instead of prepending the active backend origin. When the frontend runs on static hosting (`web-a2z.com` or Vercel) separated from FastAPI/Render, clicking View/Download opens the frontend origin and returns 404.
  2. `getCandidateBases()` (`api.js:24-28`) unconditionally appends `'http://localhost:8000'` even in HTTPS production builds, triggering mixed-content/PNA retries on any 404 (`api.js:59`).
  3. `getCourses` (`170`), `listQuizzes` (`390`), `getAssignments` (`476`), and `getStudyDocuments` (`907, 995`) require `data.length > 0` before returning live backend responses—turning a legitimate empty `[]` (such as after deleting the last assignment or zero-doc instructor) into seed/cached demo data. Similarly `getCourse`/`getLesson`/`getQuiz` return `[0]` seed items on 404 instead of throwing.
- **Elephant Triage & Rationale**:
  Explains production document View/Download 404 failures and "ghost" seed items reappearing after deletion.
- **Recommended Fix**:
  - Prepend the resolved active backend origin to non-absolute `file_url`/`download_url` paths; remove `'http://localhost:8000'` when `window.location.hostname` is non-local; and accept `res.ok` empty arrays `[]` directly without fallback.

---

### B-16. [RESOLVED] Broken Interactive Frontend Flows: `CourseLibraryPage` `MouseEvent` Bug, `LessonBuilderPage` Fake Publish, & `Drawer` Keystroke Focus Theft
- **Severity**: Blocker
- **Reviewer Persona(s)**: `egm-codebase-details` (Frontend Core, Frontend Pages), `egm-design` (Cross-Tier)
- **Affected Scope**:
  - `frontend/src/pages/student/CoursePages.jsx:20-45, 82, 135` (`fetchCourses`, Retry/Refresh buttons)
  - `frontend/src/pages/teacher/LessonBuilderPage.jsx:56-60, 76-78` (`handleSaveLesson`)
  - `frontend/src/components/ui/Drawer.jsx:9-30` (`useEffect([isOpen, onClose])`)
  - `frontend/src/pages/student/LessonReaderPage.jsx:509-599` (Mobile AI Co-pilot `<textarea>`)
- **Discrepancy / Bug Mechanism**:
  Directly verified across all three source files:
  1. `CoursePages.jsx:82` and `135` bind `onClick={fetchCourses}` where `fetchCourses(teacherId = selectedTeacherId)` expects a UUID string (`CoursePages.jsx:20`). Clicking Retry/Refresh passes React's `SyntheticEvent` (`MouseEvent`), querying `?teacher_id=%5Bobject%20Object%5D` and returning zero courses.
  2. `LessonBuilderPage.jsx:56-60` (`handleSaveLesson`) runs only `setSavedSuccess(true)` + `announce(...)` + a 3-second timeout—zero API/Supabase/`localStorage` persistence and no course/module association.
  3. `Drawer.jsx:30` runs a focus-capturing `useEffect(..., [isOpen, onClose])`. Because `LessonReaderPage.jsx:511, 539` passes inline `() => setAiDrawerOpen(false)`, every keystroke inside the Mobile AI Co-pilot `<textarea>` (`line 587`) updates `aiQuery`, recreates `onClose`, tears down and re-runs `Drawer`'s effect, restores/overwrites `triggerRef`, and steals focus onto `drawerRef.current` (`Drawer.jsx:13`) on every character typed.
- **Elephant Triage & Rationale**:
  All three are 100% deterministic interactive blockers directly verified in code.
- **Recommended Fix**:
  - Wrap `onClick={() => fetchCourses(selectedTeacherId)}` in `CoursePages.jsx`.
  - Add course/module selectors and wire `LessonBuilderPage.handleSaveLesson` to `api.createLesson` (`POST /api/lessons`).
  - Store `onClose` in a ref inside `Drawer.jsx` (matching `Modal.jsx:8-14`) and depend solely on `[isOpen]`.

---

### B-17. [RESOLVED] `ErrorBoundary` Absolute `/student` Redirect Breaks `<HashRouter>` & Static Subpath Hosting
- **Severity**: Blocker
- **Reviewer Persona(s)**: `egm-design` (Cross-Tier), `egm-codebase-details` (Frontend Core, Frontend Pages)
- **Affected Scope**:
  - `frontend/src/components/common/ErrorBoundary.jsx:24-26` (`handleGoHome`)
  - `frontend/src/App.jsx:61` (`<HashRouter>`)
  - `frontend/vite.config.js:7` (`base: './'`)
- **Discrepancy / Bug Mechanism**:
  `handleGoHome` executes `window.location.href = '/student'`. Because the application uses `<HashRouter>` and relative `base: './'` for static/subpath deployment (`web-a2z.com`), navigating to root-relative `/student` leaves the SPA entirely and produces a server `404 Not Found` (and fails to reset `ErrorBoundary` or route teachers to `#/teacher`).
- **Elephant Triage & Rationale**:
  Crash recovery itself causes a hard 404 on static deployments.
- **Recommended Fix**:
  - Reset `ErrorBoundary` state (`hasError: false`, `error: null`, `errorInfo: null`) and navigate via hash (`window.location.hash = '#/'` or role-appropriate hash route).

---

### B-18. [RESOLVED] Print / Save-as-PDF Produces Blank Pages & Clips Multi-Page Study Documents
- **Severity**: Blocker
- **Reviewer Persona(s)**: `egm-design` (Cross-Tier), `egm-codebase-details` (Frontend Core, Frontend Pages)
- **Affected Scope**:
  - `frontend/src/index.css:647-674` (`@media print`)
  - `frontend/src/utils/documentUtils.js:43-109` (`copyDocumentText`, `printOrSaveDocument`, `downloadDocumentFile`)
  - `frontend/src/pages/student/StudentDashboard.jsx:384-395, 653-664, 706-731`
  - `frontend/src/pages/student/StudentDocumentsPage.jsx:334-346, 494-531`
  - `frontend/src/pages/teacher/DocumentProcessingPage.jsx:241-251, 297-307`
- **Discrepancy / Bug Mechanism**:
  1. `@media print` in `index.css:649-655` applies `body * { visibility: hidden !important; }` globally and shows only `.print-document-target`. Neither `StudentDashboard` nor `DocumentProcessingPage` renders `.print-document-target` at all, and `StudentDocumentsPage:499` renders it only in `'original'` tab mode—causing Print / Save as PDF on Dashboard, Educator Review, Accessible Study Guide, or any non-document page to print **completely blank**.
  2. Inside `StudentDocumentsPage:499`, `.print-document-target` sits inside a `fixed inset-0` modal with `max-h-[55vh] overflow-y-auto` without print overflow/height overrides, clipping multi-page documents to 55% of one viewport.
  3. `downloadDocumentFile` (`documentUtils.js:71-108`) ignores real binary file URLs (`file_url` / `download_url`), fabricates a `.txt` blob (`line 90`), fires `copyDocumentText` without `await` while unconditionally announcing clipboard success (ignoring `execCommand('copy')` boolean status), and calls `window.print()` 300ms later regardless of whether `.print-document-target` exists.
- **Elephant Triage & Rationale**:
  Confirmed broken user action matching reported user issues on document viewing/downloading/printing.
- **Recommended Fix**:
  - Add `.print-document-target` (or a dedicated print portal active only during document print via `body.print-active`) across all document viewers with `@media print { max-height: none !important; overflow: visible !important; position: static !important; }`.
  - Serve actual document downloads from the backend `/api/documents/{job_id}/download` endpoint first, `await copyDocumentText`, and decouple `.txt` downloads from `window.print()`.

---

## Majors

### M-01. [RESOLVED] Synchronous Blocking `psycopg2` I/O on Async Event Loop, Zero Pooling, & Connection Leaks
- **Severity**: Major
- **Reviewer Persona(s)**: `egm-design` (Backend), `egm-codebase-details` (Backend)
- **Affected Scope**:
  - `backend/app/repositories/store.py:45-48` (`_get_connection`), `64-752`
  - `backend/app/core/security.py:34-52`
  - `backend/app/api/auth.py:38-61, 132-169`
  - `backend/app/api/assignments.py:148-160`
- **Discrepancy / Bug Mechanism**:
  Every `async def` FastAPI route executes synchronous `psycopg2.connect(self.db_url)` inline on the Uvicorn event-loop thread with zero pooling (opening 4+ fresh TLS DB connections + sequential `SELECT *` full-table scans per `/api/students/dashboard` request) and invokes synchronous DB loading on module import (`store.py:752`). Moreover, `conn.close()`/`cur.close()` sit inside `try` blocks instead of `finally`/`with` handlers, leaking PostgreSQL connections on query errors; `signup` runs with `autocommit=True` (`auth.py:134`), leaving partial users if the accessibility row insert fails (`auth.py:155`).
- **Elephant Triage & Rationale**:
  Under concurrent classroom traffic or transient pooler latency, blocking the event loop stalls every request worker-wide and risks exhausting Supabase session/pooler limits.
- **Recommended Fix**:
  - Replace per-call `psycopg2.connect` with an async connection pool (`asyncpg` / `psycopg_pool`) or `starlette.concurrency.run_in_threadpool` backed by a bounded pool and `with`/`finally` resource closing; defer initialization from module import to FastAPI `lifespan`.

---

### M-02. [RESOLVED] Single-Process `data_store` Stale Caches, Ghost Deletions, Missing `sync_*`, & False-Positive `DELETE`
- **Severity**: Major
- **Reviewer Persona(s)**: `egm-design` (Backend), `egm-codebase-details` (Backend)
- **Affected Scope**:
  - `backend/app/repositories/store.py:164-217` (`sync_profiles`, `sync_document_jobs`), `454-467` (`delete_assignment`), `752`
  - `backend/app/api/quizzes.py:139, 165`, `assignments.py:125, 165, 181-190`, `teachers.py:62, 141, 171`, `documents.py:312`, `accessibility.py:10, 19`
- **Discrepancy / Bug Mechanism**:
  1. `courses`, `modules`, `lessons`, `quiz_attempts`, `learning_progress`, `notes`, `bookmarks`, `revision_records`, and `classes` load only once at import time (`store.py:752`) and have no `sync_*` methods—causing permanent split-brain across multiple Uvicorn workers or external DB updates.
  2. Detail/mutation handlers (`get_quiz`, `submit_quiz_attempt`, `update_assignment`, `grade_assignment`, `submit_assignment`, `publish_document_as_lesson`, `get_teacher_dashboard`) do not sync before ID lookup, producing inconsistent `404`s even when `list_*` endpoints sync.
  3. `sync_profiles` and `sync_document_jobs` upsert rows into existing dicts without removing records deleted externally, leaving ghost entries; `delete_assignment` ignores `cur.rowcount`, returning `True` (`200 OK`) for nonexistent IDs.
- **Elephant Triage & Rationale**:
  Stateful in-memory caching of whole DB tables is incompatible with horizontal workers and transactional CRUD.
- **Recommended Fix**:
  - Query PostgreSQL directly via parameterized `WHERE` queries instead of full-table RAM mirrors, and return `404` whenever `cur.rowcount == 0`.

---

### M-03. [RESOLVED] Invalid `CORS` Wildcard Origin Combined With `allow_credentials=True`
- **Severity**: Major *(calibrated from mixed Blocker/Major)*
- **Reviewer Persona(s)**: `egm-design` (Backend, Cross-Tier), `egm-codebase-details` (Backend)
- **Affected Scope**:
  - `backend/app/main.py:43-57`
- **Discrepancy / Bug Mechanism**:
  Directly verified at `backend/app/main.py:43-57`: `origins` contains `"*"` alongside `allow_credentials=True`. In Starlette's `CORSMiddleware`, `"*"` in `allow_origins` with `allow_credentials=True` reflects any incoming request `Origin` header with `Access-Control-Allow-Credentials: true`, neutralizing origin isolation for arbitrary malicious websites (while violating spec intent when strict allowlisting was desired).
- **Elephant Triage & Rationale**:
  Calibrated as Major (paired with Blockers B-01/B-02 where auth tokens already need hardening; becomes critical CSRF/cross-origin exposure once cookie/credentialed auth is fixed).
- **Recommended Fix**:
  - Remove `"*"` from `origins` and allow only explicit production/development origins (e.g., `settings.FRONTEND_URL` and configured regex/origin env list).

---

### M-04. [RESOLVED] Shared In-Memory Object Mutation & Global `\n` Escape Corruption in `_serialize_row`
- **Severity**: Major
- **Reviewer Persona(s)**: `egm-codebase-details` (Backend), `egm-design` (Backend)
- **Affected Scope**:
  - `backend/app/repositories/store.py:50-62` (`_serialize_row`)
  - `backend/app/api/courses.py:71` (`get_course_detail`), `107`
  - `backend/app/api/accessibility.py:15, 29`
- **Discrepancy / Bug Mechanism**:
  1. `store.py:57` executes `.replace(r"\r\n", "\n").replace(r"\n", "\n")` unconditionally across every string loaded from PostgreSQL. Valid code snippets inside Computer Science lessons (such as Python `print("line1\nline2")` or regexes) and Windows paths are silently rewritten into literal newlines upon every DB reload.
  2. `get_course_detail` (`courses.py:71`) mutates cached dicts in `data_store.modules` directly via `mod["lessons"] = lessons`, leaking lesson structures into concurrent callers/serializers and sorting `order_index` without a `None` fallback (`TypeError` if `None`).
- **Elephant Triage & Rationale**:
  Code corruption affects CS curriculum fidelity; in-place dict mutation introduces subtle concurrency races.
- **Recommended Fix**:
  - Remove global `\n` unescaping from `_serialize_row` (fix escaped seed content directly in seed SQL) and clone module dicts with `mod.get("order_index") or 0` inside `get_course_detail`.

---

### M-05. [RESOLVED] Broken Binary Document OCR Pipeline, Unbounded Uploads, & Gemini Key in Query String
- **Severity**: Major
- **Reviewer Persona(s)**: `egm-design` (Backend), `egm-codebase-details` (Backend)
- **Affected Scope**:
  - `backend/app/api/documents.py:16-17, 28-110, 161-170, 311-382`
  - `backend/app/services/ocr/gemini_service.py:14-82, 133`
  - `backend/app/api/students.py:79-96`
- **Discrepancy / Bug Mechanism**:
  1. `upload_document` (`documents.py:52`) slices `content_bytes[:4000].decode("utf-8", errors="ignore")` on binary PDFs/DOCX/PPTX/images and passes garbled binary bytes to Gemini, while `gemini_document_service.analyze_document_content` (`gemini_service.py:36-42`) completely ignores its `file_bytes` and `mime_type` parameters (never sending multimodal `inlineData` or parsing PDF text).
  2. `_query_gemini` (`gemini_service.py:30-31`) indexes `data["candidates"][0]["content"]["parts"][0]["text"]` and calls `json.loads(...)` without handling safety-blocked empty candidates or markdown fences; fallback mock extractions still return `NEEDS_REVIEW` (`documents.py:83-88`); and Gemini requests append the API key in the URL query string (`?key=...`), exposing it in HTTP/proxy logs, while `documents.py:89-101` drops returned `simplified_summary`/`accessibility_notes`.
  3. `upload_document` buffers unbounded file sizes into RAM (`line 40`), ignores disk write errors (`lines 49-50`), leaks server filesystem `file_path` in JSON responses (`lines 70, 98, 110, 244`), and defaults `is_shared_with_students = True` (`line 78`)—exposing unreviewed/processing/failed files directly to students (`documents.py:168`, `students.py:80`).
  4. Files reside on Render's ephemeral local disk (`./uploads`), so restarts permanently break `/file` and `/download` for existing DB rows.
- **Elephant Triage & Rationale**:
  Explains raw PDF stream descriptions appearing in the UI screenshots (attachment `media_1795016991438` showing `"PDF Document Structure ... FlateDecode"`).
- **Recommended Fix**:
  - Pass base64 `inlineData` (`mime_type`, `file_bytes`) or extract text via `pypdf`/`python-docx`; move Gemini API key to `x-goog-api-key` header; guard JSON extraction; enforce max upload size & storage persistence (e.g., Supabase Storage); strip `file_path` from API payloads; and default `is_shared_with_students = False` until published/ready.

---

### M-06. [RESOLVED] Global 3.5s `AbortController` Timeout Aborts OCR/LLM/TTS & Unhandled `.catch()` Traps 6 Pages in Loading/Empty States
- **Severity**: Major
- **Reviewer Persona(s)**: `egm-design` (Cross-Tier), `egm-codebase-details` (Frontend Core, Frontend Pages)
- **Affected Scope**:
  - `frontend/src/services/api.js:53-56, 783-810` (`request`, `getProgress`, `getTeacherDashboard`, `getClasses`)
  - `frontend/src/pages/teacher/TeacherDashboard.jsx:33-41`
  - `frontend/src/pages/student/ProgressPage.jsx:19-27`
  - `frontend/src/pages/student/LessonReaderPage.jsx:68-92, 204`
  - `frontend/src/pages/student/QuizPage.jsx:32-42, 98`
  - `frontend/src/pages/teacher/ClassesManagementPage.jsx:23-25, 70`
  - `frontend/src/pages/student/RevisionPage.jsx:21-24, 51`
- **Discrepancy / Bug Mechanism**:
  1. `request()` (`api.js:54`) imposes a hardcoded `3500ms` timeout globally—even though backend Gemini OCR (`12s x 2`), Groq/OpenRouter (`30-35s`), and Render cold starts routinely take 10–40s. AI calls, document uploads, and TTS abort prematurely at 3.5s.
  2. `getProgress`, `getTeacherDashboard`, `getClasses`, `createClass`, `publishDocument`, `getPreferences`, `updatePreferences`, and `aiTeacherAssist` have zero fallback and throw on error. All six pages above chain `.then(...).finally(...)` without `.catch(...)`: on any 401/500/timeout, `loading` finishes while `data` remains `null`, trapping `TeacherDashboard`, `ProgressPage`, `LessonReaderPage`, and `QuizPage` in infinite loading skeletons and misreporting `"No Class Cohorts"` / `"Revision Queue Clear"` on `ClassesManagementPage` and `RevisionPage`.
  3. Meanwhile, `createAssignment`/`gradeAssignment`/`submitAssignment`/`deleteAssignment` write to `localStorage['accessed_local_assignments']` only in offline fallback while live `getAssignments` ignores it (`api.js:476-600`), creating silent split-brain between local and server assignments.
- **Elephant Triage & Rationale**:
  Per-operation timeouts plus proper `.catch()` error/retry states eliminate both false aborts and permanent loading spinners.
- **Recommended Fix**:
  - Parameterize `request(path, options, timeoutMs)` (e.g. 3.5s quick reads, 45s uploads/OCR/AI) and clear timeouts in `finally`.
  - Add `.catch()` + error/retry states across all six pages, and show explicit offline/error indicators instead of masking mutation failures.

---

### M-07. [RESOLVED] Dead/Ignored Request Parameters, Bypassed AI Routing, `system`-Role Injection, & Stubbed STT
- **Severity**: Major
- **Reviewer Persona(s)**: `egm-design` (Backend), `egm-codebase-details` (Backend)
- **Affected Scope**:
  - `backend/app/api/ai.py:18-121`, `backend/app/services/ai/{orchestrator,groq_provider,openrouter_provider}.py`
  - `backend/app/api/tts.py:41-52`, `backend/app/api/quizzes.py:165-169`, `backend/app/api/speech.py:7-21`
  - `backend/app/models/schemas.py:43-78, 92-96, 152-154`
- **Discrepancy / Bug Mechanism**:
  1. `simplify_content` (`ai.py:52-69`) ignores `target_reading_level` and `language` and never passes `action="simplify"` (routing round-robin `"chat"` instead of Groq); `summarize_content` (`ai.py:72-88`) ignores `format` and `max_words` and bypasses `action="summarize"` (OpenRouter); `teacher_assist` (`ai.py:91-121`) ignores `task_type`, `target_grade_level`, and `language`.
  2. `build_system_prompt()` (`orchestrator.py:28-50`) ignores `AIChatContext` fields (`student_id`, `course_id`, `module_id`, `lesson_id`, `learning_progress_percent`).
  3. `chat_with_tutor` forwards unsanitized client `req.history` (`List[Dict[str, str]]`), enabling `"role": "system"` prompt injection; `orchestrator.py:98, 103` calls `messages[-1]["content"].strip()` without guarding empty/missing `content`; `httpx.AsyncClient` is recreated per request without client reuse/rate limiting/token caps (`groq_provider.py:25`, `openrouter_provider.py:25`).
  4. `tts.py:48-52` ignores `req.speed` (`TTSRequest`), `quizzes.py:165-169` ignores `attempt.quiz_id`, and `speech.py:7-21` (`/api/speech/transcribe`) discards the uploaded audio and returns a static stub string.
- **Elephant Triage & Rationale**:
  Dead parameters misroute AI traffic and cause accessibility speed/reading-level controls to have zero effect on server output.
- **Recommended Fix**:
  - Forward `action="simplify"` / `"summarize"` and all formatting/level/language fields into prompts; restrict `history` roles to `{"user", "assistant"}` with bounded message history; reuse shared `httpx.AsyncClient`; wire `req.speed` into Edge TTS `rate` and cache hash; and implement real STT or remove `/api/speech/transcribe`.

---

### M-08. [RESOLVED] TTS Audio Cache Race Condition, Unbounded Cache Growth, Dead `AbortController`, & Base URL Mismatch
- **Severity**: Major
- **Reviewer Persona(s)**: `egm-design` (Backend, Cross-Tier), `egm-codebase-details` (Backend, Frontend Core, Frontend Pages)
- **Affected Scope**:
  - `backend/app/api/tts.py:7, 39-62`, `backend/app/services/tts/neural_tts_service.py:16-17, 57-91`
  - `frontend/src/features/accessibility/AuditoryOrientationContext.jsx:7, 37-42, 88-162`
  - `frontend/src/components/ui/AudioPlayer.jsx:43-122, 177`
- **Discrepancy / Bug Mechanism**:
  Directly verified in `AudioPlayer.jsx:43-122`:
  1. Backend `TTSService.synthesize` (`neural_tts_service.py:57-88`) writes concurrently to the same `cache_filepath` with no per-key `asyncio.Lock` or atomic temp-file + `os.replace`, leaves corrupted `<= 500`-byte files on disk, and grows `AUDIO_CACHE_DIR` unboundedly with no eviction or max text length (`TTSRequest.text`).
  2. `AuditoryOrientationContext.jsx:97-100` creates an `AbortController` whose `signal` is never passed to `api.synthesizeTTS` (`api.js:362`), making `stopCurrentAudio()` unable to cancel in-flight network requests; if backend returns `use_browser_fallback: true` (`line 107`), `speakVoiceAnnouncement` plays nothing instead of falling back to `window.speechSynthesis`.
  3. `AuditoryOrientationContext.jsx:7` and `AudioPlayer.jsx:84` resolve relative `audio_url` against `VITE_API_BASE_URL || 'https://edulearn-backend-n787.onrender.com'`, bypassing `api.js`'s active backend (`localhost:8000`) in local development (`404`).
  4. `AudioPlayer.jsx:43-49` registers `'accessed:toggle-audio'` in a `useEffect` with **no dependency array** (re-binding on every render; multiple `AudioPlayer`s toggle at once), lacks unmount cleanup to cancel Web Speech across navigation, runs `setTimeout(..., 80)` after `await api.synthesizeTTS` without cancellation/sequence guards (`lines 94-103`), and never resets `isPlaying` on `<audio onError>` (`line 177`).
- **Elephant Triage & Rationale**:
  Concurrent race conditions, local-vs-Render audio 404s, and unguarded async playback timers make audio narration unreliable.
- **Recommended Fix**:
  - Serialize cache writes with per-key `asyncio.Lock` + temp-file `os.replace`, enforce `max_length` on `TTSRequest.text` + LRU eviction, forward `AbortSignal` through `api.synthesizeTTS`, resolve `audio_url` using the base URL that fulfilled `synthesizeTTS`, add proper dependencies + unmount cleanup + monotonic play tokens in `AudioPlayer`, and add `speechSynthesis` fallback in `AuditoryOrientationContext`.

---

### M-09. [RESOLVED] Uncoordinated Speech Channels, Stale Shortcuts Closures, Impure State Updater, & `AITutorPage` Speech/StrictMode Bugs
- **Severity**: Major
- **Reviewer Persona(s)**: `egm-design` (Cross-Tier), `egm-codebase-details` (Frontend Core, Frontend Pages)
- **Affected Scope**:
  - `frontend/src/features/accessibility/AuditoryOrientationContext.jsx:140-162, 256, 296-336`
  - `frontend/src/features/accessibility/OrientationBar.jsx:13-16`
  - `frontend/src/pages/student/StudentDashboard.jsx:99-126`, `StudentDocumentsPage.jsx:113-141`
  - `frontend/src/pages/student/AITutorPage.jsx:33, 45-90, 149, 188-190`, `LessonReaderPage.jsx:184`, `frontend/src/main.jsx:7`
- **Discrepancy / Bug Mechanism**:
  1. **Self-Cancelling Document TTS**: `StudentDashboard.jsx:114-116` and `StudentDocumentsPage.jsx:129-131` call `window.speechSynthesis.speak(utterance)` followed immediately by `announce(..., "polite")`. After 50ms (`AuditoryOrientationContext.jsx:153`), `announce` invokes `speakVoiceAnnouncement` -> `stopCurrentAudio()` -> `window.speechSynthesis.cancel()`, silencing document narration before it begins. Neither page cancels speech on unmount.
  2. **Stale Closures on `Alt+V` & `Alt+T`**: `Alt+V` (`lines 320-326`) calls `announce` closing over pre-toggle `auditory_orientation` (never speaking the "enabled" confirmation, yet speaking the "disabled" message). `Alt+T` (`312-317`) and `OrientationBar.jsx:13-16` read stale `isLight` (`false` when `high_contrast === true`), falsely announcing `"Light theme enabled."` when toggling to Dark theme.
  3. **Impure State Updater, Uncanceled Timers, & Unescaped `querySelector`**: `Alt+H` invokes `announce(...)` (`setState`) inside `setShortcutsModalOpen(prev => ...)` (`lines 331-335`), duplicating announcements in `<StrictMode>`. Overlapping `announce()` timers (`lines 144-161`) are never cleared (`4000ms` timer wipes `lastSpokenRef` of later announcements), and `document.querySelector(\`label[for="${target.id}"]\`)` (`line 256`) lacks escaping / non-empty `target.id` checks.
  4. **`AITutorPage` StrictMode & Preference Bugs**: `AITutorPage.jsx:149` and `LessonReaderPage.jsx:184` pass `speakVoice = true` even when `preferences.read_ai_responses_aloud === false`; `AITutorPage` hardcodes `"Python Fundamentals & Memory Architecture"` context, runs `sendMessage(initialPrompt)` twice under `<StrictMode>` (`main.jsx:7`), and leaves `SpeechRecognition` running when language changes or component unmounts (`AITutorPage.jsx:62-90`).
- **Elephant Triage & Rationale**:
  Centralizing speech playback, honoring user accessibility booleans, and cleaning up side effects eliminate self-cancelling audio and duplicate StrictMode sends.
- **Recommended Fix**:
  - Route page document readouts through `AuditoryOrientationContext` instead of raw `window.speechSynthesis`; compute next state explicitly on `Alt+V`/`Alt+T`; clear timeout handles in refs; use `CSS.escape` / `target.labels`; honor `preferences.read_ai_responses_aloud`; guard `initialPrompt` with a `useRef`; and abort active `SpeechRecognition` on unmount.

---

### M-10. [RESOLVED] Unpublished Content Leaks, Cross-Tenant Metric Pollution, `GRADED` Counted as Pending, & `GET` Class Creation Race
- **Severity**: Major
- **Reviewer Persona(s)**: `egm-codebase-details` (Backend), `egm-design` (Backend)
- **Affected Scope**:
  - `backend/app/api/courses.py:32-76`, `lessons.py:10-55`
  - `backend/app/api/students.py:63, 108-154`, `progress.py:34-41`
  - `backend/app/api/teachers.py:21-57, 73-156`
- **Discrepancy / Bug Mechanism**:
  Directly verified in `backend/app/api/teachers.py:75-165` and reported across student/course routers:
  1. `list_courses`, `get_course_detail`, and `get_lesson` do not filter out `is_published == False` items for students.
  2. `students.py:138` (`or not a.get("course_id")`) and `students.py:149,153` / `progress.py:36,40` (`or not n.get("student_id")`) leak null-owner assignments, notes, and bookmarks across all students; `students.py:109-131` always points `continue_learning` to `lessons[0]` even after completion; `students.py:63` checks `role == "TEACHER"` case-sensitively.
  3. `teachers.py:21,45` computes student completion against ALL platform lessons globally (disagreeing with `students.py:106`); `teachers.py:91-96` computes `quiz_pass_rate` globally across all teachers and defaults to `100.0` at `0` attempts; `teachers.py:134` counts `lessons_published` globally; and `teachers.py:77,110` counts already-`"GRADED"` submissions in `"student assignment submission(s) pending review"`.
  4. `teachers.py:81-88` and `149-156` create default class cohorts inside `GET /dashboard` and `GET /classes` using `code = f"CS-{user['full_name'][:3].upper()}-2026"`, racing on concurrent `GET`s and colliding on the `UNIQUE` `code` constraint whenever two teachers share a 3-letter prefix.
- **Elephant Triage & Rationale**:
  Confirmed metric inaccuracies and non-idempotent `GET` handlers.
- **Recommended Fix**:
  - Enforce `is_published` filters for students; remove null-owner fallback predicates; advance `continue_learning` to first incomplete lesson; scope teacher analytics strictly to the authenticated teacher's courses/students; count only `"SUBMITTED"` for pending review; default empty quiz pass rate to `0.0`; and move default class creation out of `GET` using collision-free codes.

---

### M-11. [RESOLVED] Input Validation Gaps Across Pydantic Models, Unvalidated Signup `teacher_id`, Duplicate Slug Crash, & DB Outages Masked as 401
- **Severity**: Major
- **Reviewer Persona(s)**: `egm-codebase-details` (Backend), `egm-design` (Backend)
- **Affected Scope**:
  - `backend/app/models/schemas.py:13-38` (`AccessibilityPreferencesUpdate`), `121-124` (`DocumentReviewUpdateRequest`)
  - `backend/app/api/accessibility.py:9-32`, `auth.py:60-67, 121`, `courses.py:22-25, 79-96`
- **Discrepancy / Bug Mechanism**:
  - `AccessibilityPreferencesUpdate` accepts unbounded `speech_rate`/`font_size_scale` floats and unvalidated `verbosity`/`theme` strings (whereas PostgreSQL `schema.sql` enforces `CHECK` bounds, failing at DB write); `DocumentReviewUpdateRequest.status` accepts arbitrary strings outside allowed job states.
  - `auth.py:signup` (`line 121`) does not check that `req.teacher_id` references an existing `TEACHER` UUID; `auth.py:login` (`lines 60-67`) masks DB connectivity failures as `401 Invalid email or password`.
  - `courses.py:79-96` does not enforce unique `slug` before `save_course`, leaving orphaned duplicate slugs in RAM when PostgreSQL rejects `UniqueViolation`. `courses.py:22-25` lacks `None`/missing-profile guards cleanly in teacher enrollment mapping.
- **Elephant Triage & Rationale**:
  Request validation must fail deterministically at the HTTP boundary (`422`) rather than mid-persistence (`500`).
- **Recommended Fix**:
  - Add `Field(ge=..., le=...)` and `Literal[...]` enum constraints to Pydantic schemas, verify `teacher_id` existence/role on signup, return `503` on DB failures in `login`, and generate/check unique slugs before saving courses.

---

### M-12. [RESOLVED] Non-Persisted Student/Teacher UI Actions & Local-Only Accessibility Preferences
- **Severity**: Major
- **Reviewer Persona(s)**: `egm-design` (Cross-Tier), `egm-codebase-details` (Frontend Core, Frontend Pages)
- **Affected Scope**:
  - `frontend/src/pages/student/LessonReaderPage.jsx:293-302, 492-503`
  - `frontend/src/pages/student/RevisionPage.jsx:27-32`
  - `frontend/src/pages/public/ContactPage.jsx:19-23`
  - `frontend/src/features/accessibility/AccessibilityContext.jsx:5, 40-90`
  - `frontend/src/pages/student/AccessibilityCenterPage.jsx:14-32`
- **Discrepancy / Bug Mechanism**:
  - `LessonReaderPage` bookmarks (`lines 297-300`) and personal notes (`lines 496-503`) mutate only React state while announcing `"Lesson bookmarked successfully"` and `"Learning note saved"`. Reloading destroys them, and Dashboard/Progress remain empty.
  - `RevisionPage.handleToggleReviewed` (`lines 27-32`) flips transient state only; `ContactPage.handleSubmit` (`lines 19-23`) discards `formData` without sending any request.
  - `AccessibilityContext` / `AccessibilityCenterPage` persist only to `localStorage` and never invoke `api.getPreferences()` / `api.updatePreferences()` (`api.js:1124-1138`), leaving backend `accessibility_preferences` stale in `ClassesManagementPage.jsx:125`.
- **Elephant Triage & Rationale**:
  UI success banners must reflect genuine persistence or explicitly indicate local-only mode.
- **Recommended Fix**:
  - Add backend endpoints and wire persistence for notes, bookmarks, revision status, and contact submissions (or label demo-only clearly), and sync `AccessibilityContext` with `/api/accessibility/preferences` on login and update.

---

### M-13. [RESOLVED] Cross-Session `localStorage` Leaks, Unverified Persisted Tokens, & Uncaught Storage/`JSON.parse` Errors
- **Severity**: Major
- **Reviewer Persona(s)**: `egm-codebase-details` (Frontend Core, Frontend Pages)
- **Affected Scope**:
  - `frontend/src/features/auth/AuthContext.jsx:7-33, 70-90`
  - `frontend/src/services/api.js:33, 155, 162, 483, 518, 552, 574, 592, 604, 726, 814, 1011`
- **Discrepancy / Bug Mechanism**:
  - `AuthContext.logout()` (`lines 77-82`) removes only `accessed_auth_user` and `accessed_auth_token`, leaving `accessed_selected_teacher_id` and `accessed_local_assignments` intact for subsequent users on the same device.
  - `setSelectedTeacher` (`lines 70-75`) updates React state without syncing `accessed_selected_teacher_id` or `api.selectTeacher`. `AuthContext` never verifies stored tokens against `api.getMe()` on mount.
  - Unprotected `localStorage` calls (`AuthContext.jsx:17-31, 80-81`) throw in restricted/private storage contexts, and 10 unguarded `JSON.parse(...)` calls in `api.js` crash with `SyntaxError` on corrupted cache entries.
- **Elephant Triage & Rationale**:
  Per-user browser cache isolation and defensive storage wrappers prevent cross-account bleed and white-screen startup crashes.
- **Recommended Fix**:
  - Clear all session/educator/assignment cache keys on `logout()`, verify session tokens on mount, and centralize `safeStorage` + `safeJsonParse` helpers with `try/catch`.

---

### M-14. [RESOLVED] Responsive Layout Breakdowns: Permanent Fixed Sidebar in `TeacherLayout`, Overlapping `PublicLayout` Sticky Header, & Missing Mobile Routes in `StudentLayout`
- **Severity**: Major *(calibrated across `egm-codebase-details` Blocker/Major)*
- **Reviewer Persona(s)**: `egm-codebase-details` (Frontend Core, Frontend Pages)
- **Affected Scope**:
  - `frontend/src/layouts/TeacherLayout.jsx:65-68`
  - `frontend/src/layouts/PublicLayout.jsx:79, 177-203`
  - `frontend/src/features/accessibility/OrientationBar.jsx:21`
  - `frontend/src/layouts/StudentLayout.jsx:32, 141-162`
- **Discrepancy / Bug Mechanism**:
  1. `TeacherLayout.jsx:67` renders `<aside className="w-64 ... flex flex-col shrink-0">` unconditionally at all viewport widths with zero mobile toggle or drawer—leaving `~64px` of usable content width on 320px viewports or 200% browser zoom (WCAG 1.4.10 Reflow failure).
  2. `PublicLayout.jsx:79` pins `<header>` at hardcoded `sticky top-[33px]` beneath `OrientationBar` (`sticky top-0 flex-wrap`), causing `OrientationBar` to overlap the header whenever controls wrap or `font_size_scale > 1.0`.
  3. `StudentLayout.jsx:32` defines unused `sidebarOpen`/`setSidebarOpen` state, while its mobile bottom bar (`lines 141-162`) links only 5 routes—making `/student/documents`, `/student/explore`, `/student/assignments`, `/student/progress`, `/student/profile`, `/contact`, and Sign Out unreachable via navigation on mobile.
- **Elephant Triage & Rationale**:
  Consolidated navigation and sticky positioning defects preventing mobile and 200%-zoom accessibility compliance.
- **Recommended Fix**:
  - Add responsive `hidden lg:flex` + accessible mobile navigation `<Drawer>` to `TeacherLayout` and `StudentLayout`, and wrap `OrientationBar` + `PublicLayout` `<header>` inside a single `sticky top-0` container.

---

### M-15. [RESOLVED] Undefined Tailwind v4 Utility Tokens, Light-Mode Invisible Toasts/Badges, Incomplete AAA Contrast, & Yellow-on-Yellow High-Contrast Text
- **Severity**: Major
- **Reviewer Persona(s)**: `egm-codebase-details` (Frontend Core, Frontend Pages), `egm-design` (Cross-Tier)
- **Affected Scope**:
  - `frontend/src/index.css:1-87, 227-644`
  - `frontend/src/components/common/ToastContext.jsx:40-85`
  - `frontend/src/layouts/PublicLayout.jsx:143`, `TeacherLayout.jsx:67`, `ClassesManagementPage.jsx:115`
  - `frontend/src/pages/student/AccessibilityCenterPage.jsx:176-186`
- **Discrepancy / Bug Mechanism**:
  Directly verified in `frontend/src/index.css:1-60` and `package.json`:
  1. The app uses `@tailwindcss/vite` v4 with no `tailwind.config.js` and no `@theme` block in `index.css` (and no `tailwindcss-animate` installed). As a result, `text-2xs`, `text-3xs`, `bg-slate-925` (`TeacherLayout.jsx:67`), `bg-slate-850`, `border-slate-850`, `py-0.2` (`ClassesManagementPage.jsx:115`), and `animate-in`/`slide-in-from-top-2` (`ToastContext.jsx:68`) generate zero styles in dark mode—dropping sidebar surfaces, borders, and micro-type scaling (`16px` fallback).
  2. Light Mode (`index.css:261`) turns `bg-slate-900/95` white (`#ffffff`), while `ToastContext.jsx:51-59` uses `text-emerald-100`/`text-rose-100`/`text-amber-100` with no Light Mode override—making toast messages nearly invisible white-on-white. `PublicLayout.jsx:143` role badges (`bg-amber-900/80 text-amber-300`) retain dark backgrounds while their text turns dark (`#92400e`). Nested children inside `.bg-indigo-600` (`index.css:412`) turn dark `#0f172a` beyond direct children.
  3. High Contrast AAA (`index.css:607-644`) misses opacity-suffixed backgrounds (`bg-slate-900/90`, `bg-slate-950/40`), form controls, and `bg-indigo-600` buttons, while `AccessibilityCenterPage.jsx:178-185` pairs `bg-yellow-400` with `text-slate-400` (`#ffff00 !important` under High Contrast `line 635`), producing unreadable yellow-on-yellow text.
- **Elephant Triage & Rationale**:
  Accessibility-critical contrast failures in a product whose core value proposition is inclusive contrast modes.
- **Recommended Fix**:
  - Define missing custom tokens in `@theme` inside `index.css`; replace global Tailwind utility `!important` overrides with semantic CSS custom properties (`var(--bg-surface)`, `var(--text-high)`); override toast/badge/nested rules for Light and High-Contrast modes; and use `text-black/80` on active yellow High-Contrast buttons.

---

### M-16. [RESOLVED] Dialog Focus-Trap Gaps, Escape Collisions, Duplicate `modal-headline` ID, `<html lang>` Desync, Redundant `SymbolIcon` ARIA, & Unvalidated `font_size_scale`
- **Severity**: Major
- **Reviewer Persona(s)**: `egm-codebase-details` (Frontend Core, Frontend Pages), `egm-design` (Cross-Tier)
- **Affected Scope**:
  - `frontend/src/components/ui/Modal.jsx:5-85`, `Drawer.jsx:9-30`
  - `frontend/src/features/accessibility/AccessibilityContext.jsx:27-32`, `frontend/index.html:2`
  - `frontend/src/components/ui/SymbolIcon.jsx:127`, `ToastContext.jsx:40-85`, `AccessibilityStatement.jsx:30`
- **Discrepancy / Bug Mechanism**:
  1. Neither `Modal` nor `Drawer` implements `Tab`/`Shift+Tab` focus trapping (contradicting `AccessibilityStatement.jsx:30`) or background scroll locking, allowing keyboard focus to leave the modal overlay. All three (`Modal`, `Drawer`, `AuditoryOrientationContext`) listen on `window` for `Escape`, closing stacked dialogs together. `Modal.jsx:59, 68` hardcodes duplicate `id="modal-headline"`.
  2. `AccessibilityContext` never updates `document.documentElement.lang` for `'kn'`/`'hi'` (WCAG 3.1.1 failure) and never clamps `font_size_scale` read from `localStorage` (`0` or `NaN` corrupts root CSS `fontSize`).
  3. `SymbolIcon.jsx:127` emits `role="img" aria-label={name}` on decorative icons inside already-labeled buttons (`OrientationBar`, layouts), producing duplicate screen-reader labels. `ToastContext.jsx:41-42` sets `aria-atomic="true"` on the multi-toast wrapper (re-announcing all toasts) and fails to give `'error'` toasts `role="alert"`.
- **Elephant Triage & Rationale**:
  High-impact WCAG/ARIA regressions in shared accessibility primitives.
- **Recommended Fix**:
  - Add focus trapping and `Escape` propagation scoping inside `Modal`/`Drawer`, generate `Modal` heading IDs via `useId()`, sync `document.documentElement.lang` cleanly, clamp `font_size_scale` to `[0.85, 2.0]`, default decorative `SymbolIcon` to `aria-hidden="true"`, and fix `ToastContext` ARIA attributes.

---

### M-17. [RESOLVED] Markdown/Code Block Parsing Bugs & Unanchored `#`/`_` Stripping Corrupting Code & Snake-Case
- **Severity**: Major
- **Reviewer Persona(s)**: `egm-codebase-details` (Frontend Core)
- **Affected Scope**:
  - `frontend/src/components/common/StructuredContentRenderer.jsx:26-39, 129-174, 190, 214-220, 260-318`
  - `frontend/src/utils/documentUtils.js:13`
- **Discrepancy / Bug Mechanism**:
  - `codeBlockRegex` (`/```([a-zA-Z]*)\n([\s\S]*?)```/g`) fails on actual `\r\n` endings (`lines 214-215` only replace double-escaped `\\r\\n`), trailing spaces after language names, or tags like `python3` / `c++` / `c#`.
  - `cleanSpokenText:39` matches `_([^_]+)_` without boundaries, mangling snake_case tokens (`selected_teacher_id` -> `selectedteacherid`).
  - `stripMarkdownHashes` (`190`) and `cleanDocumentText` (`documentUtils.js:13`) match `#{1,6}\s*` without `^` line anchors, stripping `#` from Python comments, `C#`, `#1`, and hex codes (`#0f172a`). Inline italics break multiplication/pointer syntax (`a * b ... c * d`), markdown links in JSDoc (`129`) aren't parsed, headings skip `<h1>`, and callouts trigger on any line containing `"misconception"` or `"key takeaway"`.
- **Elephant Triage & Rationale**:
  Corrupts computer science code examples, identifiers, and TTS pronunciation inside lessons and study documents.
- **Recommended Fix**:
  - Normalize `\r\n` first, broaden code fence header matching (`[^\s\n]*\s*\n`), anchor `#` stripping strictly to line starts outside code blocks, add word boundaries to `_italic_` replacement, and narrow callout matching to explicit prefixes.

---

### M-18. [RESOLVED] Cross-Page Data & UI Desyncs (`TeacherAIAssistantPage`, `LessonReaderPage`, `DocumentProcessingPage`, `AssignmentsPage`, `StudentDashboard`, & Hardcoded Views)
- **Severity**: Major
- **Reviewer Persona(s)**: `egm-codebase-details` (Frontend Pages, Frontend Core)
- **Affected Scope**:
  - `backend/app/api/courses.py:32-45` & `frontend/src/pages/teacher/TeacherCurriculumPages.jsx:149-170, 183-185, 282-309, 415-427, 516-528, 1001-1090`
  - `frontend/src/pages/teacher/TeacherAccessibilityPreview.jsx:17-172` & `LessonBuilderPage.jsx:43-45`
  - `frontend/src/pages/student/LessonReaderPage.jsx:51-93, 285, 369-373`
  - `frontend/src/pages/teacher/DocumentProcessingPage.jsx:42, 79-87, 108-126` & `TeacherAssignmentsPage.jsx:76`
  - `frontend/src/pages/student/AssignmentsPage.jsx:30, 269-311`
  - `frontend/src/pages/student/StudentDashboard.jsx:194, 590` & `frontend/src/components/ui/Badge.jsx:3-22`
- **Discrepancy / Bug Mechanism**:
  Consolidated UI/data desync defects across student and teacher portals:
  1. `GET /api/courses` omits `modules`/`lessons`, disabling specific-lesson targeting in `TeacherAIAssistantPage`; `handleGenerateAIQuiz` (`line 282`) calls `q.options.map` without `Array.isArray` guard; AI error handlers (`TeacherAIAssistantPage:183, 307` and `LessonBuilderPage:43`) invoke `announce(...)` with zero visible toast/error banner; and `TeacherAnalyticsPage` / `TeacherAccessibilityPreview` render hardcoded static Python fixtures instead of real telemetry/lessons.
  2. `DocumentProcessingPage.handlePublish` ignores unsaved `editedMarkdown`/`teacherNotes` edits unless "Save Draft Edits" was clicked first, and `handleOpenReview` never resets `saveSuccessMsg`, `docQuizPushed`, or `activeReviewTab` across documents; similarly `AssignmentsPage` never resets `submissionText` across assignment modals.
  3. `TeacherAssignmentsPage:76` calls `api.getAssignments()` without `user?.id` (leaking other educators' offline assignments); `api.getStudentDashboard()` leaves `upcoming_assignments: []` offline; `StudentDashboard:590` passes invalid `Badge variant="outline"` (undefined class); `LessonReaderPage` doesn't reset state across lesson navigation (`[lessonSlug, courseSlug]`), omits `language` on `<AudioPlayer>` (`line 369`), and hides the top Quiz button offline (`line 285` checks `lesson.quiz` instead of `lessonQuiz || lesson.quiz`).
- **Elephant Triage & Rationale**:
  Independent state leaks and missing data wiring across pages; grouping UI/data contract gaps keeps remediation organized by module.
- **Recommended Fix**:
  - Load course details in `TeacherAIAssistantPage`; add `toast.error` + `Array.isArray` guards; wire real dashboard/lesson sources to `TeacherAnalyticsPage` and `TeacherAccessibilityPreview`; flush unsaved review edits on publish; reset modal/route state on switch; pass `user?.id` / `upcoming_assignments` / `language` consistently; and fix `Badge` `variant="neutral"`.

---

### M-19. [RESOLVED] Course, Lesson, & Quiz Routes Mounted Publicly Outside `ProtectedRoute` & `StudentLayout`
- **Severity**: Major
- **Reviewer Persona(s)**: `egm-codebase-details` (Frontend Core), `egm-design` (Cross-Tier)
- **Affected Scope**:
  - `frontend/src/App.jsx:92-118`
  - `frontend/src/components/common/ProtectedRoute.jsx:11-43`
- **Discrepancy / Bug Mechanism**:
  `courses/:courseSlug`, `courses/:courseSlug/lessons/:lessonSlug`, and `quizzes/:quizId` render under `<PublicLayout />` (`App.jsx:93-95`) with no `<ProtectedRoute>`, even though `/api/courses/{id}`, `/api/lessons/{id}`, and `/api/quizzes/{id}` all require `Depends(get_current_user)`. Unauthenticated visits immediately get `401` and render fallback `SEED_*` fixtures, while signed-in students lose `StudentLayout` navigation when opening lessons or quizzes.
- **Elephant Triage & Rationale**:
  Route layout and auth boundary do not match backend access rules.
- **Recommended Fix**:
  - Guard authenticated course/lesson/quiz routes with `<ProtectedRoute>` (or nest student views cleanly under `/student/...` while keeping explicit public preview routes unauthenticated if intended).

---

### M-20. [RESOLVED] Static Packaging Script Defects (`package_weba2z.py`) & Backend Config/Dependency Drift
- **Severity**: Major
- **Reviewer Persona(s)**: `egm-design` (Backend, Cross-Tier), `egm-codebase-details` (Backend)
- **Affected Scope**:
  - `backend/package_weba2z.py:11-112`
  - `backend/app/core/config.py:13-37`, `backend/.env.example:12-37`, `backend/requirements.txt:1-10`
- **Discrepancy / Bug Mechanism**:
  Directly verified in `backend/package_weba2z.py:12-112`:
  1. Both `localStorage` and `sessionStorage` polyfills (`lines 23-55`) share one `window.__accessed_mem` object (`sessionStorage.clear()` wipes `localStorage` tokens and settings), and `Object.defineProperty` / non-configurable property fallbacks fail silently in strict browser sandboxes.
  2. The bundler reads only the first `.css`/`.js` asset (`lines 12-19`), interpolates unescaped `js_content`/`css_content` into `<script type="module">`/`<style>` (corrupting HTML if `</script>` appears in JS), writes identical raw HTML to `index.php` (unsafe with `short_open_tag=On` if `<?` occurs in JS), and swallows `os.remove` exceptions (`lines 104-105`).
  3. `backend/requirements.txt` uses unpinned package versions and omits `python-multipart` / transitive driver bounds, while `backend/.env.example` lists unused `ELEVENLABS_*` variables, omits `DATABASE_URL`/`GEMINI_FALLBACK_MODEL`/`TTS_PROVIDER`/`EDGE_VOICE_*`, and disagrees with `config.py` model defaults.
- **Elephant Triage & Rationale**:
  Directly impacts static web deployment builds (`web-a2z.com`) and fresh environment reproducibility.
- **Recommended Fix**:
  - Give `localStorage` and `sessionStorage` independent closures and move resilient `safeStorage` wrappers directly into `frontend/src/utils/`; switch to `vite-plugin-singlefile` or keep intact multi-chunk `dist/` bundles with an explicit PHP `readfile('index.html')` entrypoint; pin `requirements.txt` and synchronize `.env.example` with `config.py`.

---

## Nits

### N-01. [RESOLVED] Dead `i18n.js` Translation Layer, Missing Hindi (`hi`) Voice Support, & TTS Docstring Mismatches
- **Severity**: Nit
- **Reviewer Persona(s)**: `egm-design` (Cross-Tier), `egm-codebase-details` (Backend, Frontend Core)
- **Affected Scope**:
  - `frontend/src/lib/i18n.js:1-258`, `frontend/src/components/ui/AudioPlayer.jsx:129`
  - `backend/app/services/tts/neural_tts_service.py:11-38`, `backend/app/api/tts.py:45`, `schemas.py:14`, `schema.sql:45`
- **Discrepancy / Bug Mechanism**:
  `getTranslation()` in `i18n.js` is unused across all components (changing `selected_language` translates zero UI chrome); `AudioPlayer.jsx:129` maps `'hi'` to `'en-US'`; `neural_tts_service.py` lacks a Hindi voice and falls back away from `"alloy"` (the schema default in `schemas.py:14` / `schema.sql:45`); docstrings mention `"Aria"` while `EDGE_VOICE_EN` uses `"en-IN-PrabhatNeural"`.
- **Elephant Triage & Rationale**:
  Incomplete i18n wiring limits multilingual value despite defined dictionaries.
- **Recommended Fix**:
  - Wire `getTranslation()` into UI layouts/orientation cues or trim unused strings, map `'hi'` -> `'hi-IN'` with a neural Hindi voice, and align voice docstrings/defaults.

---

### N-02. [RESOLVED] `read_ai_responses_aloud` Default Mismatch & Stale `StudentDashboard` Teacher Name Checks
- **Severity**: Nit
- **Reviewer Persona(s)**: `egm-design` (Cross-Tier), `egm-codebase-details` (Frontend Core, Frontend Pages)
- **Affected Scope**:
  - `frontend/src/features/accessibility/AccessibilityContext.jsx:5`, `backend/app/models/schemas.py:10`, `supabase/schema.sql:41`
  - `frontend/src/pages/student/StudentDashboard.jsx:51, 162, 194, 591, 635`
- **Discrepancy / Bug Mechanism**:
  `AccessibilityContext.jsx:5` defaults `read_ai_responses_aloud: true`, whereas `schemas.py:10` and `schema.sql:41` default `false`. `StudentDashboard.jsx` keeps unused `docViewMode` (`line 51`), shows `0` `total_lessons` offline (`line 162`), branches on hardcoded `'ABC'`/`'priya'` strings (`lines 194, 591`), and displays `assigned_teacher?.full_name` instead of `readingDoc.teacher_name` (`line 635`).
- **Elephant Triage & Rationale**:
  Minor behavioral polish once core API sync (M-12/B-14) is complete.
- **Recommended Fix**:
  - Align `read_ai_responses_aloud` default across tiers, remove hardcoded teacher name branches, compute `total_lessons` from courses, and display `readingDoc.teacher_name`.

---

### N-03. [RESOLVED] Uninformative `/health` Probe, Hardcoded Uvicorn `reload=True`, Unstructured Logging, & Local Paths in `package_weba2z.py`
- **Severity**: Nit
- **Reviewer Persona(s)**: `egm-design` (Backend), `egm-codebase-details` (Backend)
- **Affected Scope**:
  - `backend/app/main.py:86-99`, `backend/app/core/logging.py:1-18`, `backend/package_weba2z.py:4-9`
- **Discrepancy / Bug Mechanism**:
  `GET /health` reports static `"healthy"` without checking PostgreSQL connectivity; `uvicorn.run(..., reload=True)` is hardcoded in `main.py:99`; logging lacks structured JSON/request correlation IDs; `package_weba2z.py:4-9` hardcodes Windows developer Desktop paths.
- **Elephant Triage & Rationale**:
  Operational hygiene improvements for production observability and portability.
- **Recommended Fix**:
  - Add a DB liveness check to `/health`, gate `reload` on `APP_ENV == "development"`, add request ID logging, and resolve packaging paths via `Path(__file__).resolve()`.

---

### N-04. [RESOLVED] Unused Backend Auth Imports (`tts.py`), Dead Imports, Duplicate Helper, Unguarded LLM Choice Indexing, & Query/MIME Mismatches
- **Severity**: Nit
- **Reviewer Persona(s)**: `egm-codebase-details` (Backend), `egm-design` (Backend)
- **Affected Scope**:
  - `backend/app/api/tts.py:7, 12, 41, 65`, `documents.py:8, 19-26, 198`, `lessons.py:3, 25`, `quizzes.py:154-162`, `assignments.py:3-4`, `students.py:3`, `teachers.py:2, 7`, `ai.py:1`, `base.py:2`, `gemini_service.py:1`, `schemas.py:3`
  - `backend/app/core/security.py:17, 27, 37-48`, `backend/app/repositories/store.py:11-18, 103, 314`
  - `backend/app/services/ai/{groq_provider.py:44-48, openrouter_provider.py:46-50}`
- **Discrepancy / Bug Mechanism**:
  `tts.py:7` imports `Depends` and `get_current_user` cleanly without applying them to routes; `documents.py:19-26` duplicates `store.py:11-18` `clean_hashes_from_preview` and returns non-standard `image/jpg`; `lessons.py:25` breaks at the first matching quiz; `get_quiz` omits `course_id`/`created_at`; `security.py` uses `.replace()` instead of `.removeprefix()` and omits `selected_teacher_id` on DB lookup; `store.py` uses inconsistent `ORDER BY` between initial load and sync; AI providers index `data["choices"][0]["message"]["content"]` without bounds checks; plus unused imports across 9 backend files.
- **Elephant Triage & Rationale**:
  Cleanups reduce maintenance friction and prevent `IndexError`/`KeyError` on malformed provider payloads.
- **Recommended Fix**:
  - Enforce `Depends(get_current_user)` on TTS endpoints, deduplicate helpers, fix `image/jpeg`, guard `choices` indexing, switch to `removeprefix()`, and prune dead imports.

---

### N-05. [RESOLVED] `frontend/.env.example` Embeds Concrete Project URL & Publishable Key
- **Severity**: Nit
- **Reviewer Persona(s)**: `egm-codebase-details` (Frontend Core)
- **Affected Scope**:
  - `frontend/.env.example:2-4`
- **Discrepancy / Bug Mechanism**:
  `.env.example` provides real Supabase URL and anon key strings rather than placeholder templates.
- **Elephant Triage & Rationale**:
  Minor template hygiene (low impact since `VITE_SUPABASE_ANON_KEY` is public browser metadata, unlike `config.py` DB credentials in B-04).
- **Recommended Fix**:
  - Replace values with placeholder template strings (`https://your-project-id.supabase.co`, `your_supabase_anon_key`, `http://localhost:8000`).

---

### N-06. [RESOLVED] UI Primitive Polish: Non-Deterministic `Switch` ID, Unused `IconButton` `variant`, Missing `twMerge`, `Drawer` Border Side, & Uncanceled Toast Timers
- **Severity**: Nit
- **Reviewer Persona(s)**: `egm-codebase-details` (Frontend Core, Frontend Pages)
- **Affected Scope**:
  - `frontend/src/components/ui/Switch.jsx:4`, `Button.jsx:36, 48, 58`, `Drawer.jsx:48`
  - `frontend/src/components/common/ToastContext.jsx:13-25, 43, 68`
  - `frontend/src/pages/teacher/TeacherCurriculumPages.jsx:127, 591, 701, 828, 925`, `TeacherAssignmentsPage.jsx:308`
- **Discrepancy / Bug Mechanism**:
  `Switch` uses `Math.random()` (or non-string `label.toLowerCase()`) when `id` is omitted; `Button.jsx` omits `tailwind-merge` (already installed in `package.json`) and ignores `variant` on `IconButton`; `Drawer` uses `border-l` even when `position="left"`; `ToastContext` doesn't cancel dismissal timers in `removeToast`/unmount and overlaps top-right `OrientationBar`; teacher pages pass conflicting `variant`/`bg-*` classes and declare unused `setQuizQuestionCount`.
- **Elephant Triage & Rationale**:
  Clean component fixes that harden UI predictability.
- **Recommended Fix**:
  - Use React `useId()` in `Switch`, apply `twMerge` in `Button`, match `Drawer` border to `position`, track/clear toast timers and reposition toast container, and remove conflicting class overrides.

---

### N-07. [RESOLVED] Missing `<label htmlFor>` Bindings in Forms, Hardcoded Quiz Pass Copy, & Search Empty-State Attribution
- **Severity**: Nit
- **Reviewer Persona(s)**: `egm-codebase-details` (Frontend Pages)
- **Affected Scope**:
  - `frontend/src/pages/teacher/TeacherAssignmentsPage.jsx:397, 587-818`, `frontend/src/pages/public/ContactPage.jsx:143`
  - `frontend/src/pages/student/QuizPage.jsx:155, 175`, `CoursePages.jsx:192, 202, 333`, `StudentDocumentsPage.jsx:228-230, 308, 366`
- **Discrepancy / Bug Mechanism**:
  Form controls in `TeacherAssignmentsPage` and `ContactPage` lack matching `htmlFor`/`id` bindings (reducing `AuditoryOrientationContext` label readout fidelity); `QuizPage:155` hardcodes `"memory pointer mechanics"` on any passed quiz; `StudentDocumentsPage` shows `"Instructor has not uploaded documents"` when a search query matches zero rows and leaves `**bold**` markers in plain-text `<p>` previews; `CoursePages` mixes `text-lg`/`text-xs` and case-sensitive `'TEACHER'` check.
- **Elephant Triage & Rationale**:
  Improves screen-reader form navigation and accurate user messaging.
- **Recommended Fix**:
  - Pair all labels with `htmlFor`/`id`, generalize quiz completion copy, clean markdown markers in previews, and distinguish search zero-results from empty document lists.

---

### N-08. [RESOLVED] Navigation Polish: Static `document.title`, Missing Mobile Active-Route Prefix & `aria-expanded` in `PublicLayout`, Stale Shortcuts Table, Unused Hook/CSS
- **Severity**: Nit
- **Reviewer Persona(s)**: `egm-codebase-details` (Frontend Core, Frontend Pages)
- **Affected Scope**:
  - `frontend/index.html:8`, `frontend/src/layouts/PublicLayout.jsx:34, 180, 197`
  - `frontend/src/pages/public/AccessibilityStatement.jsx:45-64`, `frontend/src/pages/teacher/LessonBuilderPage.jsx:20`, `frontend/src/App.css:1`
- **Discrepancy / Bug Mechanism**:
  `document.title` never updates across routes (WCAG 2.4.2); `PublicLayout` mobile menu toggle lacks `aria-expanded`/`aria-controls` and active route comparison misses `startsWith`; `AccessibilityStatement` shortcuts table omits implemented `Alt+T/V/H/?/P/S/A` hotkeys; `LessonBuilderPage` imports unused `updateOrientation`; `App.css` is empty and unreferenced.
- **Elephant Triage & Rationale**:
  Quick cleanups aligned with WCAG 2.4.2 and layout consistency.
- **Recommended Fix**:
  - Update `document.title` inside layout orientation effects, add `aria-expanded` + prefix matching on mobile nav, update the shortcuts table, invoke `updateOrientation` in `LessonBuilderPage`, and delete unused `App.css`.

---

### N-09. [RESOLVED] Oxlint Ruleset Omits `react/exhaustive-deps` & Context Dual-Export Warnings
- **Severity**: Nit
- **Reviewer Persona(s)**: `egm-codebase-details` (Frontend Core)
- **Affected Scope**:
  - `frontend/.oxlintrc.json:4-7`
- **Discrepancy / Bug Mechanism**:
  Omitting `react/exhaustive-deps` failed to catch missing dependency arrays (such as `AudioPlayer.jsx:43-49` and layout orientation effects), while context modules exporting hooks alongside providers trigger `react/only-export-components` friction.
- **Elephant Triage & Rationale**:
  Enabling hook dependency lint rules prevents future regression of audio and focus effects.
- **Recommended Fix**:
  - Enable `react/exhaustive-deps` in `.oxlintrc.json` and separate non-component exports if enforcing strict Fast Refresh rules.
