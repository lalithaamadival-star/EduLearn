# Utilities

## Overview
Provides client-side study document utility helpers in `documentUtils.js` for stripping markdown syntax from document content, copying formatted documents to the system clipboard, triggering browser print/Save-as-PDF dialogs, and initiating `.txt` file downloads.

## Interface
- `[documentUtils.js:cleanDocumentText]`: Exported helper `(raw) => string` returning `''` for falsy input or stripping markdown headings (`#{1,6}\s*`), bold/italic asterisks, and inline/fenced code backticks before trimming.
- `[documentUtils.js:copyDocumentText]`: Exported async helper `(doc) => Promise<boolean>` formatting `doc` metadata and cleaned content into plain text and copying via `navigator.clipboard.writeText` or a `<textarea>` + `document.execCommand('copy')` fallback.
- `[documentUtils.js:printOrSaveDocument]`: Exported helper `() => boolean` invoking `window.print()`.
- `[documentUtils.js:downloadDocumentFile]`: Exported helper `(doc, onMessage = null) => void` triggering clipboard copy, `.txt` `Blob` download, delayed print dialog, and optional status callback `onMessage`.

## Invariants
- `[documentUtils.js:cleanDocumentText]`: Returns `''` immediately when `raw` is falsy.
- `[documentUtils.js:copyDocumentText]`: Returns `false` immediately when `doc` is falsy; defaults missing metadata/content to `'Study Document'`, `'Faculty Educator'`, `'document.pdf'`, and `'AccessEd Inclusive Learning Study Guide'`; catches failures on both clipboard paths and returns `false` if both fail.
- `[documentUtils.js:printOrSaveDocument]`: Wraps `window.print()` in `try/catch` and guarantees a boolean return (`true` on success, `false` on error).
- `[documentUtils.js:downloadDocumentFile]`: Returns early when `doc` is falsy; sanitizes title-derived fallback filenames by replacing `/[^a-zA-Z0-9_-]/g` with `'_'` and enforces a `.txt` suffix on `a.download`.

## Side Effects
- `[documentUtils.js:copyDocumentText]`: Writes to the system clipboard via `navigator.clipboard.writeText(fullText)` or temporarily appends and removes a fixed-position `<textarea>` on `document.body`, calling `ta.select()` and `document.execCommand('copy')`.
- `[documentUtils.js:printOrSaveDocument]`: Triggers `window.print()` and emits `console.warn('window.print invocation note:', err)` on failure.
- `[documentUtils.js:downloadDocumentFile]`: Invokes `copyDocumentText(doc)` (unawaited), reads `new Date().toLocaleDateString()`, creates a `Blob` and object URL (`URL.createObjectURL`), appends a hidden `<a>` to `document.body`, calls `a.click()`, schedules anchor removal and `URL.revokeObjectURL(url)` after `1000`ms, schedules `printOrSaveDocument()` after `300`ms, and calls `onMessage` if truthy.

## Verification
- Run: `npm run lint && npm run build` (run from `frontend/`; no `test` script is defined in `frontend/package.json`)
