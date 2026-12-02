# Auth Pages

## Overview
Implements credential sign-in (`SignInPage.jsx`) and account registration (`SignUpPage.jsx`) pages for `STUDENT` and `TEACHER` roles, coordinating with `AuthContext`, `AuditoryOrientationContext`, React Router navigation, and educator lookup via `api.getTeachers()`.

## Interface
- `[SignInPage.jsx:SignInPage]`: Exported React page component rendering email, password, and role (`'STUDENT' | 'TEACHER'`) sign-in controls, submitting via `useAuth().login`, and linking to `'/get-started'`.
- `[SignUpPage.jsx:SignUpPage]`: Exported React page component rendering full name, email, password, role (`'STUDENT' | 'TEACHER'`), optional organization, and student educator assignment controls, submitting via `useAuth().signup`, and linking to `'/signin'`.

## Invariants
- `[SignInPage.jsx:SignInPage]`: Role state defaults to `'STUDENT'` with `#signin-role` options `'STUDENT'` and `'TEACHER'`; `#signin-email` and `#signin-password` inputs carry HTML `required` attributes.
- `[SignInPage.jsx:handleSubmit]`: Uppercased `user.role` must match uppercased selected `role`; on mismatch, calls `logout()` if truthy and throws an `Error` rejecting cross-portal sign-in.
- `[SignInPage.jsx:handleSubmit]`: Role-matched sign-in navigates to `'/teacher'` when `actualRole === 'TEACHER'` and `'/student'` otherwise, always resetting `loading` to `false` in `finally`.
- `[SignUpPage.jsx:SignUpPage]`: Role state defaults to `'STUDENT'` with `#signup-role` options `'STUDENT'` and `'TEACHER'`; `fullName`, `email`, and `password` (`minLength={6}`) inputs are required, and `#signup-teacher` renders only when `role === 'STUDENT'`.
- `[SignUpPage.jsx:SignUpPage]`: Mount `useEffect` coerces `api.getTeachers()` output via `Array.isArray(list) ? list : []` and always resets `loadingTeachers` to `false` in `finally`.
- `[SignUpPage.jsx:handleSubmit]`: Empty `organization` defaults to `'Department of Inclusive Computing'` for `'TEACHER'` or `'AccessEd Learning Cohort'` otherwise; `teacher_id` is `selectedTeacherId || null` for `'STUDENT'` and `null` otherwise; routes to `'/teacher'` for `'TEACHER'` else `'/student'`, resetting `loading` to `false` in `finally`.

## Side Effects
- `[SignInPage.jsx:handleSubmit]`: Calls `useAuth().login(email, password, role)`, conditionally invokes `useAuth().logout()` on role mismatch, emits `useAuditoryOrientation().announce` (`'polite'` / `'assertive'`), and navigates via `useNavigate()`.
- `[SignUpPage.jsx:SignUpPage]`: Mount `useEffect` calls `api.getTeachers()`, defaults `selectedTeacherId` to `arr[0].id` when non-empty, and logs failures with `console.error`.
- `[SignUpPage.jsx:handleSubmit]`: Calls `useAuth().signup(...)`, emits `useAuditoryOrientation().announce` (`'polite'` / `'assertive'`), and navigates via `useNavigate()`.

## Verification
- Run: `npm run lint && npm run build` (run from `frontend/`; no `test` script is defined in `frontend/package.json`)
