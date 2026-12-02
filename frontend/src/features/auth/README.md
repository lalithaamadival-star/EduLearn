# Authentication Feature

## Overview
Provides React authentication context and session state management for the frontend via `AuthContext.jsx`, coordinating user login, signup, role verification, selected teacher assignment, logout, and `localStorage` persistence.

## Interface
- `[AuthContext.jsx:AuthProvider]`: Exported React context provider accepting `{ children }` and exposing `{ user, token, loading, isAuthenticated, isTeacher, isStudent, login, signup, logout, setSelectedTeacher }`.
- `[AuthContext.jsx:useAuth]`: Exported React hook returning the current `AuthContext` value.
- `[AuthContext.jsx:login]`: Context method `(email, password, roleHint = 'STUDENT') => Promise<user>` authenticating via `api.login`, verifying role match, updating `user` and `token`, and returning `res.user`.
- `[AuthContext.jsx:signup]`: Context method `({ email, password, full_name, role = 'STUDENT', organization = '', teacher_id = null }) => Promise<user>` registering via `api.signup`, updating `user` and `token`, and returning `res.user`.
- `[AuthContext.jsx:setSelectedTeacher]`: Context method `(teacherId) => void` setting `selected_teacher_id` on `user` state when `user` is truthy.
- `[AuthContext.jsx:logout]`: Context method `() => void` clearing `user`, `token`, and persisted auth keys in `localStorage`.

## Invariants
- `[AuthContext.jsx:useAuth]`: Throws `Error('useAuth must be used within an AuthProvider')` when consumed outside `AuthProvider`.
- `[AuthContext.jsx:login]`: When `expectedRole` (`(roleHint || '').toUpperCase()`) is non-empty, `(res.user?.role || '').toUpperCase()` must equal `expectedRole`; otherwise throws a role-specific mismatch `Error` before mutating `user` or `token`.
- `[AuthContext.jsx:login]`: Always resets `loading` to `false` in a `finally` block after `api.login` resolves or rejects.
- `[AuthContext.jsx:signup]`: Always resets `loading` to `false` in a `finally` block after `api.signup` resolves or rejects.
- `[AuthContext.jsx:AuthProvider]`: Derives `isAuthenticated` as `!!user && !!token`, `isTeacher` as `!!user && user?.role?.toUpperCase() === 'TEACHER'`, and `isStudent` as `!!user && user?.role?.toUpperCase() === 'STUDENT'`.
- `[AuthContext.jsx:AuthProvider]`: Hydrates initial `user` by parsing `localStorage.getItem('accessed_auth_user')` inside `try/catch`, falling back to `null` if absent or malformed JSON.
- `[AuthContext.jsx:setSelectedTeacher]`: Updates `selected_teacher_id` on `user` only when `user` is truthy.

## Side Effects
- `[AuthContext.jsx:AuthProvider]`: Reads `'accessed_auth_user'` and `'accessed_auth_token'` from `localStorage` on initial state setup and synchronizes (`setItem` / `removeItem`) both keys in `localStorage` via `useEffect` whenever `[user, token]` changes.
- `[AuthContext.jsx:login]`: Calls `api.login({ email, password, role_hint: roleHint })` and mutates `loading`, `user`, and `token` React state.
- `[AuthContext.jsx:signup]`: Calls `api.signup({ email, password, full_name, role, organization, teacher_id })` and mutates `loading`, `user`, and `token` React state.
- `[AuthContext.jsx:setSelectedTeacher]`: Mutates `user` React state to store `selected_teacher_id` (triggering the persistence `useEffect`).
- `[AuthContext.jsx:logout]`: Resets `user` and `token` state to `null` and explicitly calls `localStorage.removeItem` on `'accessed_auth_user'` and `'accessed_auth_token'`.

## Verification
- Run: `npm run lint && npm run build` (run from `frontend/`; no `test` script is defined in `frontend/package.json`)
