# Services

## Overview
Implements the frontend API client and offline curriculum seed layer. `api.js` exposes the `api` client (39 async methods) across authentication, courses/lessons, contextual AI, TTS, quizzes, assignments, student/teacher dashboards, class cohorts, document job/study-doc pipelines, and accessibility preferences—combining strict online-only endpoints with multi-tier failover to direct Supabase queries, `localStorage`, and static seed records from `seedFallback.js`.

## Interface
- `[api.js:api]`: Exported service object exposing 39 async methods (using internal helpers `getCandidateBases`, `getAuthHeaders`, and `request`):
  - Auth: `login({ email, password, role_hint })`, `signup({ email, password, full_name, role, organization, teacher_id })`, `getMe()`.
  - Courses & Lessons: `getCourses(teacherId)`, `getCourse(idOrSlug)`, `getLesson(idOrSlug)`, `markLessonComplete(id)`.
  - AI & Speech: `aiChat(data)`, `aiSimplify(content)`, `aiSummarize(content)`, `aiTeacherAssist(prompt, lessonContent)`, `aiGenerateAssignment(payload)`, `synthesizeTTS(text, language, voice_id)`, `getTTSVoices()`.
  - Quizzes: `listQuizzes(lessonId, courseId)`, `createQuiz(payload)`, `getQuiz(id)`, `submitQuiz(id, answers)`, `generateQuiz(lessonId)`.
  - Assignments: `getAssignments(courseId, teacherId)`, `createAssignment(payload)`, `updateAssignment(id, payload)`, `gradeAssignment(id, { score, feedback })`, `deleteAssignment(id)`, `submitAssignment(id, content)`.
  - Dashboards, Profiles & Classes: `getStudentDashboard(teacherId)`, `selectTeacher(teacherId)`, `getTeachers()`, `getProgress()`, `getTeacherDashboard()`, `getClasses()`, `createClass(data)`.
  - Documents & Preferences: `getDocumentJobs(teacherId)`, `getStudyDocuments(teacherId)`, `uploadDocument(file, courseId)`, `reviewDocument(jobId, updates)`, `publishDocument(jobId)`, `getPreferences()`, `updatePreferences(updates)`.
- `[seedFallback.js:SEED_PROFILES]`: Exported static array of 5 student/teacher seed profiles.
- `[seedFallback.js:SEED_COURSES]`: Exported static array of 4 seed courses with nested `modules` and `lessons`.
- `[seedFallback.js:SEED_QUIZZES]`: Exported static array of 2 seed quizzes with `questions`.
- `[seedFallback.js:SEED_ASSIGNMENTS]`: Exported static array of 2 seed assignment records.
- `[seedFallback.js:SEED_STUDY_DOCS]`: Exported static array of 2 seed study document records.

## Invariants
- `[api.js:getCandidateBases]`: Deduplicates candidate URLs via `Set`; when `window.location.hostname` is `'localhost'` or `'127.0.0.1'`, tries `'http://localhost:8000'` first, then `import.meta.env.VITE_API_BASE_URL`, then `'https://edulearn-backend-n787.onrender.com'`; otherwise orders `VITE_API_BASE_URL`, the Render URL, and localhost last.
- `[api.js:getAuthHeaders]`: Sets `'Content-Type': 'application/json'` only when `isFormData` is `false`, and adds `'Authorization': 'Bearer ${token}'` only when `localStorage` `'accessed_auth_token'` is truthy.
- `[api.js:request]`: Enforces a 3500ms `AbortController` timeout per base URL and fails over to subsequent candidate bases only on thrown errors or `res.status === 404` when `i < bases.length - 1`; all other HTTP statuses return immediately.
- `[api.js:login]`: Fallback login matches `SEED_PROFILES` by lowercased email (applying `role_hint.toUpperCase()`) or requires non-empty trimmed `email` and `password.trim().length >= 4` to synthesize a fallback user; otherwise throws.
- `[api.js:getCourses]`, `[api.js:getDocumentJobs]`: When `teacherId` is omitted and cached `'accessed_auth_user'` has `role.toUpperCase() === 'TEACHER'`, `effectiveTeacherId` defaults to `currentUser.id`; whenever `effectiveTeacherId` is truthy and `!== 'ALL'`, results are strictly filtered to `String(item.teacher_id) === String(effectiveTeacherId)`.
- `[api.js:getStudyDocuments]`: Direct Supabase fallback restricts `document_jobs.status` to `['READY', 'PUBLISHED', 'COMPLETED']`; normalized entries guarantee `file_url`, `download_url`, `markdown_preview`, and string-filtered `concepts_detected` (defaulting to `['Curriculum Study Guide']`), filtered by `teacherId` when `!== 'ALL'`.
- `[api.js:getStudentDashboard]`: Merges 3 hardcoded `knownTeachers` into `dash.instructors`, resolves `dash.assigned_teacher` (defaulting fallback ID to `'6d26e4ef-d9d2-4bfb-8aef-a7a6b0f6eef7'`), and overrides `dash.continue_learning` for Priya (`'59a50a3f-19d9-43ef-8fde-86c2b465cfeb'`), ABC, or empty `continue_learning`.
- `[api.js:uploadDocument]`: Either returns a non-null `job` object (via `/api/documents/upload` or direct Supabase `document_jobs` insert requiring `teacherId` from `'accessed_auth_user'`) or throws an `Error`.
- `[api.js:api]`: Online-only methods `aiTeacherAssist`, `synthesizeTTS`, `getTTSVoices`, `getProgress`, `getTeacherDashboard`, `getClasses`, `createClass`, `publishDocument`, `getPreferences`, and `updatePreferences` have no offline fallback and always throw an `Error` if `!res.ok`.
- `[seedFallback.js:SEED_PROFILES]`, `[seedFallback.js:SEED_COURSES]`, `[seedFallback.js:SEED_QUIZZES]`, `[seedFallback.js:SEED_ASSIGNMENTS]`, `[seedFallback.js:SEED_STUDY_DOCS]`: Pure static arrays with no executable invariants.

## Side Effects
- `[api.js:request]`: Executes outbound `fetch` calls and schedules 3500ms `setTimeout` abort timers.
- `[api.js:getAuthHeaders]`, `[api.js:getMe]`, `[api.js:getCourses]`, `[api.js:getDocumentJobs]`, `[api.js:uploadDocument]`, `[api.js:getStudentDashboard]`, `[api.js:selectTeacher]`: Read `localStorage` keys `'accessed_auth_token'`, `'accessed_auth_user'`, and `'accessed_selected_teacher_id'`; `selectTeacher` unconditionally writes `'accessed_selected_teacher_id'`; assignment fallbacks (`getAssignments`, `createAssignment`, `gradeAssignment`, `deleteAssignment`, `submitAssignment`) read/write `'accessed_local_assignments'`.
- `[api.js:api]`: Performs direct Supabase queries/mutations on `profiles` (`selectTeacher`, `getTeachers`) and `document_jobs` (`getDocumentJobs`, `getStudyDocuments`, `uploadDocument`, and unconditionally in `reviewDocument` whenever `supabase` is truthy), sends mutating `POST`/`PUT`/`DELETE` HTTP requests across write endpoints, and logs fallback/error diagnostics via `console.warn` / `console.error`.

## Verification
- Run: `npm run lint && npm run build` (run from `frontend/`; no `test` script is defined in `frontend/package.json`)
