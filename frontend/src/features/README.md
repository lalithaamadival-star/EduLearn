# Features

## Overview
Stateful feature modules implementing React Context providers, hooks, and UI controls for accessibility preferences, single-channel auditory spatial orientation, and user authentication across student and teacher portals.

## Subdirectories & Boundaries
- Accessibility Feature: [./accessibility/README.md](./accessibility/README.md) - Accessibility preferences, DOM theme/font controls, single-channel auditory spatial orientation, keyboard shortcuts, and toolbar UI (`AccessibilityProvider`, `useAccessibility`, `defaultPreferences`, `AuditoryOrientationProvider`, `useAuditoryOrientation`, `KeyboardShortcutsModal`, `OrientationBar`)
- Authentication Feature: [./auth/README.md](./auth/README.md) - Session authentication state, login/signup/logout flows, role checks, and teacher selection (`AuthProvider`, `useAuth`)
