# Common Components

## Overview
Cross-cutting frontend infrastructure components and text-processing utilities for error boundary recovery, role-based route guarding, toast notifications, and structured markdown/code block rendering with Edge Neural TTS speech sanitization.

## Interface
- `[ErrorBoundary.jsx:ErrorBoundary]`: React class component (`extends React.Component`) accepting `{ children }`, implementing `getDerivedStateFromError(error)`, `componentDidCatch(error, errorInfo)`, `handleReload()`, `handleGoHome()`, and `render()`.
- `[ProtectedRoute.jsx:ProtectedRoute]`: Route guard component accepting `{ children, allowedRole }`, reading `{ user, isAuthenticated, loading }` from `useAuth()` and current route from `useLocation()`.
- `[ProtectedRoute.jsx:PublicAuthRoute]`: Public authentication route wrapper accepting `{ children }`, reading `{ user, isAuthenticated, isTeacher, isStudent }` from `useAuth()`.
- `[StructuredContentRenderer.jsx:cleanSpokenText]`: Exported helper `(text, maxChars = 800) => string` that strips markdown/code artifacts and truncates at sentence boundaries for speech synthesis.
- `[StructuredContentRenderer.jsx:CodeBlock]`: Exported component accepting `{ code, language = 'python', isCompact = false }` that renders formatted code with clipboard copy.
- `[StructuredContentRenderer.jsx:stripMarkdownHashes]`: Exported helper `(text) => string` removing markdown heading `#` markers.
- `[StructuredContentRenderer.jsx:StructuredContentRenderer]` / `[StructuredContentRenderer.jsx:default]`: Exported default and named component accepting `{ rawContent, className = '', isCompact = false }`.
- `[ToastContext.jsx:ToastProvider]`: Exported React context provider accepting `{ children }` and exposing `{ success, error, warning, info, dismiss }` toast methods.
- `[ToastContext.jsx:useToast]`: Exported hook returning `{ success, error, warning, info, dismiss }` from internal `ToastContext`.

## Invariants
- `[ErrorBoundary.jsx:ErrorBoundary]`: Initializes state `{ hasError: false, error: null, errorInfo: null }`; renders `this.props.children` unless `this.state.hasError` is truthy, rendering `this.state.error.message` only when truthy.
- `[ProtectedRoute.jsx:ProtectedRoute]`: Renders a loading spinner while `loading` is truthy; when `!isAuthenticated || !user`, redirects to `/signin` with `state={{ from: location }}` and `replace`.
- `[ProtectedRoute.jsx:ProtectedRoute]`: Compares `user.role?.toUpperCase()` against `allowedRole.toUpperCase()` when `allowedRole` is provided; mismatched roles redirect `'STUDENT'` to `'/student'`, `'TEACHER'` to `'/teacher'`, and all others to `'/'`.
- `[ProtectedRoute.jsx:PublicAuthRoute]`: When `isAuthenticated && user` is truthy, blocks rendering `children` and redirects `isTeacher` to `'/teacher'`, `isStudent` to `'/student'`, and any other authenticated user to `'/'`.
- `[StructuredContentRenderer.jsx:cleanSpokenText]`: Returns `''` for falsy `text`; when `maxChars` is truthy and cleaned length exceeds `maxChars`, truncates at the last `. `, `? `, or `! ` only if its index exceeds `maxChars * 0.5`, otherwise truncates at `maxChars` and appends `'...'`.
- `[StructuredContentRenderer.jsx:stripMarkdownHashes]`: Returns `''` for falsy `text` and strips leading, trailing, standalone, and remaining `#{1,6}` markers before trimming.
- `[StructuredContentRenderer.jsx:StructuredContentRenderer]`: Returns `null` when `rawContent` is falsy; normalizes literal `\r\n` and `\n`, splits fenced code blocks matching `/```([a-zA-Z]*)\n([\s\S]*?)```/g` (defaulting empty language capture to `'python'`), and renders remaining non-empty trimmed lines without raw `#` heading markers.
- `[StructuredContentRenderer.jsx:CodeBlock]`: Renders `language || 'CODE'` in the block header.
- `[ToastContext.jsx:ToastProvider]`: Defaults toast `type` to `'info'` and `duration` to `4000`, builds IDs via `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`, and auto-dismisses only when `duration > 0`.
- `[ToastContext.jsx:useToast]`: Never throws when called outside `ToastProvider`; returns a fallback `{ success, error, warning, info, dismiss }` object whose `dismiss` is a no-op.

## Side Effects
- `[ErrorBoundary.jsx:ErrorBoundary]`: `componentDidCatch` logs to `console.error(...)` and calls `this.setState({ errorInfo })`; `handleReload` invokes `window.location.reload()`; `handleGoHome` sets `window.location.href = '/student'`.
- `[ProtectedRoute.jsx:ProtectedRoute]`: Triggers declarative navigation via `<Navigate ... replace />` on unauthenticated or unauthorized access.
- `[ProtectedRoute.jsx:PublicAuthRoute]`: Triggers declarative navigation via `<Navigate ... replace />` when already authenticated.
- `[StructuredContentRenderer.jsx:CodeBlock]`: `handleCopy` writes `code` to the clipboard via `await navigator.clipboard.writeText(code)` and schedules a `2000`ms `setTimeout` to reset `copied` state.
- `[ToastContext.jsx:ToastProvider]`: `addToast` schedules `setTimeout(() => removeToast(id), duration)` whenever `duration > 0`.
- `[ToastContext.jsx:useToast]`: Outside `ToastProvider`, fallback handlers emit to `console.log` (`success`, `info`), `console.error` (`error`), and `console.warn` (`warning`).

## Verification
- Run: `npm run lint && npm run build` (run from `frontend/`; no `test` script is defined in `frontend/package.json`)
