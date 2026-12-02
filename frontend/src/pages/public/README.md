# Public Pages

## Overview
Public marketing, product, accessibility showcase, compliance/legal, and institutional inquiry pages rendered under `PublicLayout`, combining static informational pages with interactive lesson-mode previews, English/Kannada audio playback, auth-aware portal CTAs, and an institutional contact form.

## Interface
- `[AboutPage.jsx:AboutPage]`: Exported page component rendering mission and philosophy copy with `SymbolIcon`.
- `[AccessibilityPage.jsx:AccessibilityPage]`: Exported page component rendering an interactive 7-mode lesson preview (`'text'`, `'simplified'`, `'audio'`, `'contrast'`, `'focus'`, `'screenreader'`, `'translated'`) with `<AudioPlayer>` in `'audio'` mode and 4 capability cards.
- `[AccessibilityStatement.jsx:AccessibilityStatement]`: Exported page component rendering WCAG 2.2 compliance details and a keyboard shortcut reference table (`Alt + O`, `Tab / Shift + Tab`, `Escape`, `Space / Enter`).
- `[AIPage.jsx:AIPage]`: Exported page component consuming `useAuth()` (`{ isTeacher, isStudent }`) to render AI pipeline copy and a role-targeted CTA `<Link>`.
- `[ContactPage.jsx:ContactPage]`: Exported page component consuming `useAuditoryOrientation()` (`{ announce }`) and managing local `formData` and `submitted` state for an institutional inquiry form.
- `[HomePage.jsx:HomePage]`: Exported auth-aware landing page consuming `useAuth()` (`{ user, isStudent, isTeacher, logout }`), rendering role-specific navigation `<Link>` targets (`/student`, `/student/courses`, `/teacher`, `/teacher/courses`, `/signin`, `/get-started`), an interactive 5-mode lesson demo switcher, an English/Kannada `<AudioPlayer>` panel, and sign-out controls.
- `[LegalPages.jsx:PrivacyPage]`: Exported page component rendering student data privacy and governance copy.
- `[LegalPages.jsx:TermsPage]`: Exported page component rendering terms of educational service copy.
- `[ProductPage.jsx:ProductPage]`: Exported page component rendering a static 6-card features grid and 4-column architecture overview.
- `[SolutionsPage.jsx:SolutionsPage]`: Exported page component rendering 3 sector solution cards (Universities & Higher Education, K-12 & Specialized Academies, Enterprise Learning & Professional Training).

## Invariants
- `[AccessibilityPage.jsx:AccessibilityPage]`: `activeTransformMode` initializes to `'text'` and selects exclusively among `'text'`, `'simplified'`, `'audio'`, `'contrast'`, `'focus'`, `'screenreader'`, and `'translated'`, rendering one preview block at a time.
- `[AIPage.jsx:AIPage]`: Requires `AuthContext` via `useAuth()`; CTA route priority resolves `isTeacher -> '/teacher/documents'`, else `isStudent -> '/student/ai-tutor'`, else `'/signin'`.
- `[ContactPage.jsx:ContactPage]`: Requires `AuditoryOrientationContext` via `useAuditoryOrientation()`; `formData` initializes `reason` to `'institutional_pilot'` and `preferredContact` to `'email'`, `submitted` starts `false`, `#contact-name`, `#contact-email` (`type="email"`), and `#contact-message` require values, and radio group `contact-method` restricts `preferredContact` to `'email' | 'video'`.
- `[HomePage.jsx:HomePage]`: `audioVoiceLang` initializes to `'en'` and switches between `'en'` and `'kn'` with `<AudioPlayer key={audioVoiceLang}>` forcing remount on language change; `activeLessonMode` initializes to `'normal'` and transitions exclusively among `'normal'`, `'simplified'`, `'audio'`, `'contrast'`, and `'screenreader'`; role CTAs check `isStudent` before `isTeacher` before guest links (`/signin`, `/get-started`), defaulting missing `user?.full_name` to `'Student'` or `'Educator'`.

## Side Effects
- `[ContactPage.jsx:ContactPage]`: `handleSubmit` calls `e.preventDefault()`, sets `submitted` to `true`, and calls `useAuditoryOrientation().announce(..., "polite")` without making network requests or persistent writes.
- `[HomePage.jsx:HomePage]`: Sign-out button invokes `logout()` from `useAuth()`; selecting `activeLessonMode === 'audio'` mounts `<AudioPlayer>`, delegating audio playback/TTS side effects to that component.
- `[AccessibilityPage.jsx:AccessibilityPage]`: Selecting `'audio'` mode mounts `<AudioPlayer>`, delegating audio playback/TTS side effects to that component.

## Verification
- Run: `npm run lint && npm run build` (run from `frontend/`; no `test` script is defined in `frontend/package.json`)
