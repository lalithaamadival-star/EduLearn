# Frontend Source (`src`)

## Overview
Root React source package containing the browser mount entry point (`main.jsx`), the root provider/error-boundary/router composition (`App.jsx`), and seven architectural subsystems for UI components, accessibility/authentication features, route layouts, shared libraries, domain pages, API/seed services, and document utilities.

## Interface
- `[main.jsx:createRoot]`: Entry point mounting `<StrictMode><App /></StrictMode>` onto `document.getElementById('root')` after importing `./index.css`.
- `[App.jsx:App]`: Default exported root component composing `AccessibilityProvider` -> `AuditoryOrientationProvider` -> `AuthProvider` -> `ToastProvider` -> `ErrorBoundary` -> `HashRouter` -> `Routes`.
- `[App.jsx:PublicLayout]` routes (unguarded under `/`): `/` (`HomePage`), `/product` (`ProductPage`), `/accessibility` (`AccessibilityPage`), `/ai` (`AIPage`), `/solutions` (`SolutionsPage`), `/about` (`AboutPage`), `/contact` (`ContactPage`), `/accessibility-statement` (`AccessibilityStatement`), `/privacy` (`PrivacyPage`), `/terms` (`TermsPage`), `/courses/:courseSlug` (`CourseDetailPage`), `/courses/:courseSlug/lessons/:lessonSlug` (`LessonReaderPage`), `/quizzes/:quizId` (`QuizPage`); plus `PublicAuthRoute`-wrapped `/signin` (`SignInPage`) and `/get-started` (`SignUpPage`).
- `[App.jsx:ProtectedRoute]` student routes (`allowedRole="STUDENT"` under `/student` `StudentLayout`): `/student` (`StudentDashboard`), `/student/courses` and `/student/explore` (`CourseLibraryPage`), `/student/documents` (`StudentDocumentsPage`), `/student/courses/:courseSlug` (`CourseDetailPage`), `/student/ai-tutor` (`AITutorPage`), `/student/assignments` (`AssignmentsPage`), `/student/revision` (`RevisionPage`), `/student/progress` (`ProgressPage`), `/student/accessibility-center` (`AccessibilityCenterPage`), `/student/profile` (`ProfilePage`).
- `[App.jsx:ProtectedRoute]` teacher routes (`allowedRole="TEACHER"` under `/teacher` `TeacherLayout`): `/teacher` (`TeacherDashboard`), `/teacher/classes` (`ClassesManagementPage`), `/teacher/courses` (`TeacherCoursesPage`), `/teacher/courses/:courseSlug` (`CourseDetailPage`), `/teacher/documents` (`DocumentProcessingPage`), `/teacher/assignments` (`TeacherAssignmentsPage`), `/teacher/accessibility-preview` (`TeacherAccessibilityPreview`), `/teacher/ai-assistant` (`TeacherAIAssistantPage`), `/teacher/analytics` (`TeacherAnalyticsPage`), `/teacher/lessons/new` (`LessonBuilderPage`).
- `[App.jsx:Navigate]`: Catch-all route (`*`) redirecting to `/` with `replace`.
- Subdirectories:
  - Components ([./components/README.md](./components/README.md)): Common infrastructure wrappers (`ErrorBoundary`, `ProtectedRoute`, `PublicAuthRoute`, `StructuredContentRenderer`, `ToastProvider`) and Tailwind UI primitives (`AudioPlayer`, `Badge`, `Button`, `Drawer`, `Modal`, `Switch`, `SymbolIcon`).
  - Features ([./features/README.md](./features/README.md)): Persisted accessibility preferences, single-channel auditory orientation (`AccessibilityProvider`, `AuditoryOrientationProvider`, `OrientationBar`), and authentication context (`AuthProvider`).
  - Layouts ([./layouts/README.md](./layouts/README.md)): Route shells (`PublicLayout`, `StudentLayout`, `TeacherLayout`).
  - Lib ([./lib/README.md](./lib/README.md)): Multilingual `i18n` dictionary (`en`, `kn`, `hi`) and conditional `supabase` client.
  - Pages ([./pages/README.md](./pages/README.md)): Route page modules across `auth`, `public`, `student`, and `teacher`.
  - Services ([./services/README.md](./services/README.md)): `api` HTTP/Supabase/fallback service client and `SEED_*` fallback datasets.
  - Utils ([./utils/README.md](./utils/README.md)): Client-side study document formatting, clipboard, download, and print helpers (`documentUtils`).

## Invariants
- `[main.jsx:createRoot]`: Assumes an element with `id="root"` exists in the DOM (`document.getElementById('root')` is passed directly without a null check) and wraps `<App />` in `React.StrictMode`.
- `[App.jsx:ErrorBoundary]`: Resides inside `AccessibilityProvider`, `AuditoryOrientationProvider`, `AuthProvider`, and `ToastProvider` and outside `HashRouter` and `Routes`.
- `[App.jsx:HashRouter]`: All client routing uses hash-based URLs via `HashRouter`.
- `[App.jsx:ProtectedRoute]`: All `/student/*` routes enforce `allowedRole="STUDENT"` and all `/teacher/*` routes enforce `allowedRole="TEACHER"`; `/signin` and `/get-started` are gated by `[App.jsx:PublicAuthRoute]`.
- `[App.jsx:PublicLayout]`: Public course/lesson/quiz routes (`/courses/:courseSlug`, `/courses/:courseSlug/lessons/:lessonSlug`, `/quizzes/:quizId`) are not wrapped in `ProtectedRoute` or `PublicAuthRoute`.
- `[App.jsx:Navigate]`: Any unmatched route resolves to `<Navigate to="/" replace />`.

## Side Effects
- `[main.jsx:./index.css]`: Evaluates global stylesheet `./index.css` on module load.
- `[main.jsx:createRoot]`: Queries `#root` and mounts the React component tree via `createRoot(...).render(...)`.
- `[App.jsx:Navigate]`: Declaratively replaces unmatched hash routes with `/`.

## Verification
- Run: `npm run lint && npm run build` (run from `frontend/`; no `test` script is defined in `frontend/package.json`)
