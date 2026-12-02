# Components

## Overview
Shared frontend UI building blocks grouped into cross-cutting infrastructure wrappers (error handling, route guards, structured markdown/code rendering, and toast notifications) and Tailwind-styled interactive UI primitives (audio player, buttons, badges, switches, icons, and accessible dialogs).

## Subdirectories & Boundaries
- Common Components: [./common/README.md](./common/README.md) - Cross-cutting infrastructure primitives (`ErrorBoundary`, `ProtectedRoute`, `PublicAuthRoute`, `StructuredContentRenderer`, `cleanSpokenText`, `stripMarkdownHashes`, `CodeBlock`, `ToastProvider`, `useToast`)
- UI Components: [./ui/README.md](./ui/README.md) - Reusable accessible UI controls and narration player (`AudioPlayer`, `Badge`, `Button`, `IconButton`, `Drawer`, `Modal`, `Switch`, `SymbolIcon`)
