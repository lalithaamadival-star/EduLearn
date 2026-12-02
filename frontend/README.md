# AccessEd Frontend (React + Vite)

## Overview
Top-level frontend package for AccessEd built with React 19, Vite 8, Tailwind CSS v4, React Router v7, and Supabase JS. `index.html` defines the `#root` mount container and loads `/src/main.jsx`, while `vite.config.js` configures relative base builds (`'./'`) and proxies `/api` requests to `http://localhost:8000` during development.

### Preserved Template & Tooling Notes
This package retains the Vite + React + Oxlint template setup with HMR:
- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) (active in `vite.config.js`) uses [Oxc](https://oxc.rs); [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) (SWC) is an alternative plugin option.
- **React Compiler**: Intentionally not enabled in this setup because of its impact on dev and build performance ([React Compiler installation docs](https://react.dev/learn/react-compiler/installation)).
- **Oxlint Expansion**: If expanding linting with TypeScript type-aware rules, refer to Vite's [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts).

## Interface
- `[vite.config.js:default]`: Exports `defineConfig(...)` with `[vite.config.js:base]` (`'./'`), `[vite.config.js:plugins]` (`react()` from `@vitejs/plugin-react` and `tailwindcss()` from `@tailwindcss/vite`), and `[vite.config.js:server]` (`port: 5173`, `host: true`, `proxy['/api']` -> `'http://localhost:8000'` with `changeOrigin: true`).
- `[package.json:name]`: Package metadata (`name: "frontend"`, `[package.json:private]: true`, `[package.json:version]: "0.0.0"`, `[package.json:type]: "module"`).
- `[package.json:scripts]`: Exposes `"dev": "vite"`, `"build": "vite build"`, `"lint": "oxlint"`, and `"preview": "vite preview"`.
- `[package.json:dependencies]`: Declares `@supabase/supabase-js` (`^2.118.0`), `@tailwindcss/vite` (`^4.3.3`), `clsx` (`^2.1.1`), `lucide-react` (`^1.59.0`), `react` (`^19.2.8`), `react-dom` (`^19.2.8`), `react-router-dom` (`^7.18.4`), `tailwind-merge` (`^3.7.0`), and `tailwindcss` (`^4.3.3`).
- `[package.json:devDependencies]`: Declares `@types/react` (`^19.2.18`), `@types/react-dom` (`^19.2.7`), `@vitejs/plugin-react` (`^6.1.1`), `oxlint` (`^1.81.0`), and `vite` (`^8.3.0`).
- `[.oxlintrc.json:$schema]`: References `./node_modules/oxlint/configuration_schema.json` with `[.oxlintrc.json:plugins]` (`["react", "oxc"]`) and `[.oxlintrc.json:rules]` (`"react/rules-of-hooks": "error"`, `"react/only-export-components": ["warn", { "allowConstantExport": true }]`).
- `[index.html:title]`: Sets `"AccessEd — Inclusive Learning & Multimodal Accessibility Ecosystem"`, mounts `[index.html:div#root]` (`<div id="root"></div>`), and loads `[index.html:script]` (`<script type="module" src="/src/main.jsx"></script>`).
- `[.env.example:VITE_SUPABASE_URL]`, `[.env.example:VITE_SUPABASE_ANON_KEY]`, `[.env.example:VITE_API_BASE_URL]`: Documents environment variables for Supabase URL/anon key and backend API base URL (`https://edulearn-backend-n787.onrender.com`).
- Subdirectories:
  - Source Code ([./src/README.md](./src/README.md)): Entrypoint (`main.jsx`), root `App` provider/router composition (`App.jsx`), and child modules (`components`, `features`, `layouts`, `lib`, `pages`, `services`, `utils`).

## Invariants
- `[package.json:type]`: Package is `"type": "module"` and `[package.json:private]: true`, requiring ESM syntax across config and source files.
- `[vite.config.js:base]`: Production asset resolution relies on relative base `'./'`; local `/api` traffic in Vite dev mode proxies to `http://localhost:8000` with `changeOrigin: true`.
- `[.oxlintrc.json:rules]`: `react/rules-of-hooks` is enforced at `"error"` severity, and `react/only-export-components` warns unless `allowConstantExport` applies.
- `[index.html:div#root]`: Requires `<div id="root"></div>` in `index.html` to satisfy `/src/main.jsx` mounting.
- `[vite.config.js:plugins]`: React Compiler is not configured in `react()`.

## Side Effects
- None (static build/lint configuration and HTML entry shell; runtime DOM, storage, speech, and network side effects are encapsulated in `./src/README.md`).

## Verification
- Run: `npm run lint && npm run build` (run from `frontend/`; no `test` script is defined in `frontend/package.json`)
