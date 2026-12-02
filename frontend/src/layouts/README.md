# Layouts

## Overview
Defines the three React Router page-shell components (`PublicLayout`, `StudentLayout`, `TeacherLayout`) wrapping nested `<Outlet />` routes with skip-to-content landmarks, `<OrientationBar />`, navigation menus, session sign-out controls, and route-synchronized auditory orientation updates.

## Interface
- `[PublicLayout.jsx:PublicLayout]`: Exported layout shell rendering `<OrientationBar />`, desktop and mobile navigation (`teacherNavLinks`, `studentNavLinks`, `publicNavLinks`, selected via `activeNavLinks`), `<main id="main-content">` with `<Outlet />`, and a multi-column footer linking public, student, teacher, auth, and legal routes (`/signin`, `/get-started`, `/accessibility-statement`, `/privacy`, `/terms`, `/student/*`, `/teacher/*`, `/product`, `/accessibility`, `/ai`, `/solutions`, `/about`, `/contact`).
- `[StudentLayout.jsx:StudentLayout]`: Exported student workspace shell rendering `<OrientationBar />`, desktop sidebar (`hidden lg:flex`), fixed mobile bottom navigation (`lg:hidden`), and `<main id="student-main">` wrapping `<Outlet />`, with navigation items `studentNavItems` (`/student` exact, `/student/courses`, `/student/documents`, `/student/explore`, `/student/assignments`, `/student/revision`, `/student/ai-tutor`, `/student/progress`, `/student/accessibility-center`, `/student/profile`, `/contact`).
- `[TeacherLayout.jsx:TeacherLayout]`: Exported educator workspace shell rendering `<OrientationBar />`, administrative `<aside>` sidebar, and `<main id="teacher-main">` wrapping `<Outlet />`, with navigation items `teacherNavItems` (`/teacher` exact, `/teacher/classes`, `/teacher/courses`, `/teacher/documents`, `/teacher/assignments`, `/teacher/accessibility-preview`, `/teacher/ai-assistant`, `/teacher/analytics`, `/contact`).

## Invariants
- `[PublicLayout.jsx:activeNavLinks]`: Role precedence resolves `isTeacher` before `isStudent` before the public fallback across `activeNavLinks`, header brand badge/link, orientation metadata, and footer portal sections.
- `[PublicLayout.jsx:PublicLayout]`: Desktop navigation matches `'/'` strictly (`location.pathname === '/'`) and uses `location.pathname.startsWith(link.to)` for non-root links, whereas the mobile menu checks strict equality (`location.pathname === link.to`).
- `[StudentLayout.jsx:studentNavItems]`: Marks `'/student'` with `exact: true` so sidebar highlighting and orientation metadata lookup match `location.pathname === item.to` rather than `startsWith(item.to)`.
- `[TeacherLayout.jsx:teacherNavItems]`: Marks `'/teacher'` with `exact: true` so sidebar highlighting and orientation metadata lookup match `location.pathname === item.to` rather than `startsWith(item.to)`.
- `[PublicLayout.jsx:PublicLayout]`, `[StudentLayout.jsx:StudentLayout]`, `[TeacherLayout.jsx:TeacherLayout]`: Each layout pairs a top skip-to-content anchor with a focusable `<main tabIndex="-1">` landmark (`#main-content`, `#student-main`, `#teacher-main`) wrapping `<Outlet />`.

## Side Effects
- `[PublicLayout.jsx:PublicLayout]`: `useEffect` invokes `updateOrientation(...)` on changes to `location.pathname`, `isTeacher`, or `isStudent`; Sign Out controls invoke `logout()` from `useAuth()`, and mobile controls update `mobileMenuOpen`.
- `[StudentLayout.jsx:StudentLayout]`: `useEffect` invokes `updateOrientation(...)` when `location.pathname` changes; sidebar Sign Out invokes `logout()` and navigates to `'/signin'` via `useNavigate()`.
- `[TeacherLayout.jsx:TeacherLayout]`: `useEffect` invokes `updateOrientation(...)` when `location.pathname` changes; sidebar Sign Out invokes `logout()` and navigates to `'/signin'` via `useNavigate()`.

## Verification
- Run: `npm run lint && npm run build` (run from `frontend/`; no `test` script is defined in `frontend/package.json`)
