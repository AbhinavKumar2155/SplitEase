# SplitEase Tech Stack

SplitEase is a MERN application: **MongoDB**, **Express.js**, **React.js**, and **Node.js**, written in TypeScript.

---

## Frontend

- **React 19** — single-page UI for the landing page, auth, dashboard, groups, expenses, settlements, CSV import, anomalies, and timeline.
- **TypeScript** — strict typing for UI state and API data contracts (`src/db.ts`).
- **Vite** — dev server and production build; proxies `/api` to `http://localhost:5001`.
- **Tailwind CSS v4** — utility-first styling with the `@tailwindcss/vite` plugin.
- **Framer Motion** — animations and transitions.
- **Lucide React** — icons.
- **Lenis** — smooth scrolling on the landing page.
- **PapaParse** — client-side CSV parsing for expense import.
- **Firebase Auth** — Google, phone, and email/password flows when real Firebase keys are configured; falls back to a local mock-auth mode with placeholder keys.

## Backend (`server/`)

- **Node.js** — JavaScript runtime (developed on Node 24).
- **Express 4** — REST API, split into route modules mounted from `src/app.ts`.
- **TypeScript** — compiled with `tsc` to `server/dist`.
- **MongoDB + Mongoose 9** — document storage with 9 models in `server/src/models/index.ts`: `User`, `Group`, `Expense`, `AuditLog`, `Settlement`, `GroupMembership`, `ExpenseSplit`, `ImportReport`, `Anomaly`. Each collection uses the application's string id as `_id`.
- **Authentication** — Firebase ID tokens verified with JWT/JWKS in production; `Bearer mock-token-<uid>` tokens are accepted only when `ALLOW_MOCK_AUTH=true`.
- **Validation and errors** — typed helpers in `src/utils/validation.ts`, `HttpError` + `asyncHandler` in `src/utils/http.ts`, and a central JSON error handler in `src/middleware/error.ts`.
- **Access control** — `assertGroupAccess` checks that the user owns a group or is a listed member.
- **Audit logging** — `writeAuditLog` appends entries for expense, settlement, import, and split changes.
- **CORS / Dotenv** — cross-origin requests for the SPA and environment configuration.

## Testing

- **Vitest** — test runner.
- **Supertest** — HTTP assertions against the Express app from `createApp()`.
- **mongodb-memory-server** — temporary MongoDB instance for integration tests; no external database is needed to run tests.

## Hosting

- **Freebuff Sites** — serves the built React frontend and the live `/api` routes (`worker.js` + `freebuff-site.json`) with a D1 database bound as `DB`. The Express/MongoDB API in `server/` runs locally or on a Node host.
- **Vercel** — live deployment at https://splitease-ashen.vercel.app. Serves the Vite build and proxies `/api/*` through `api/index.js` to the Freebuff Worker API.
- **API** — needs a Node host (for example Render, Railway, or Fly.io) plus a MongoDB database (local or MongoDB Atlas).

## History note

Earlier versions of this project used SQLite and then PostgreSQL (`pg`). The backend was migrated to MongoDB with Mongoose to meet the MERN stack requirement; see [DECISIONS.md](DECISIONS.md).
