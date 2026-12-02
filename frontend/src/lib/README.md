# Library Modules

## Overview
Provides shared frontend library modules for AccessEd multilingual UI localization across English, Kannada, and Hindi (`i18n.js`) and conditional Supabase client initialization from Vite environment variables (`supabaseClient.js`).

## Interface
- `[i18n.js:supportedLanguages]`: Exported array of supported locale descriptors: `{ code: 'en', name: 'English', nativeName: 'English' }`, `{ code: 'kn', name: 'Kannada', nativeName: 'ಕನ್ನಡ' }`, and `{ code: 'hi', name: 'Hindi', nativeName: 'हिन्दी' }`.
- `[i18n.js:translations]`: Exported dictionary mapping `'en'`, `'kn'`, and `'hi'` (`translations.en`, `translations.kn`, `translations.hi`) to nested translation sections (`brand`, `nav`, `auditory`, `lesson`, `aiTutor`, `teacher`).
- `[i18n.js:getTranslation]`: Exported resolver `(lang, path, fallback = '') => string` looking up dot-delimited translation keys.
- `[supabaseClient.js:supabase]`: Exported Supabase client initialized via `createClient(supabaseUrl, supabaseAnonKey)` or `null`.

## Invariants
- `[i18n.js:translations]`: All three locale dictionaries (`en`, `kn`, `hi`) listed in `supportedLanguages` mirror the same top-level sections (`brand`, `nav`, `auditory`, `lesson`, `aiTutor`, `teacher`) and identical leaf keys.
- `[i18n.js:getTranslation]`: Defaults unknown `lang` arguments to `translations.en`, falls back to `translations.en` if any segment of `path.split('.')` is absent in `translations[lang]`, and returns `fallback || path` if missing in `translations.en`.
- `[supabaseClient.js:supabase]`: Evaluates to `null` unless both `import.meta.env.VITE_SUPABASE_URL` and `import.meta.env.VITE_SUPABASE_ANON_KEY` are truthy.

## Side Effects
- `[supabaseClient.js:supabase]`: At module evaluation time, reads `import.meta.env.VITE_SUPABASE_URL` and `import.meta.env.VITE_SUPABASE_ANON_KEY` and calls `@supabase/supabase-js` `createClient(supabaseUrl, supabaseAnonKey)` when both are truthy.

## Verification
- Run: `npm run lint && npm run build` (run from `frontend/`; no `test` script is defined in `frontend/package.json`)
