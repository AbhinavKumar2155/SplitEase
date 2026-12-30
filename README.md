# SplitEase

**Split bills. Keep friendships.**

SplitEase is a MERN-stack shared expense app for friends, roommates, teams, and travel groups. It records shared expenses, splits them in several ways, tracks who owes whom, imports bank/CSV exports with anomaly handling, and records settlements.

**Live deployment (Vercel):** https://splitease-ashen.vercel.app
**Live deployment (Freebuff):** https://splitease-m14yuv.freebuff.site
**Preview deployment (Freebuff):** https://splitease-m14yuv-preview.freebuff.site
**Earlier frontend deployment (Vercel, no API):** https://split-ease-navy.vercel.app

> **Hosting note:** the Freebuff sites serve the React frontend and a serverless API in `worker.js` backed by the site's Freebuff D1 database. The Vercel deployment serves the same frontend and forwards `/api/*` to that API through `api/index.js`. Sign-up, login, groups, expenses, settlements, anomalies, and timeline features work on both live URLs. The Express + MongoDB API in `server/` remains the local MERN backend (see [Deployment](#deployment)).

![SplitEase landing page](docs/screenshots/landing.png)

## What problem it solves

Splitting shared costs by hand leads to mistakes and awkward follow-ups. Bank and app CSV exports are messy: missing payers, bad dates, negative refunds, duplicate amounts, and missing currencies. SplitEase splits expenses, keeps balances clear through settlements, and handles CSV anomalies with a review log instead of silently changing data.

## Features

- **Groups** — create shared workspaces with members, currency, description, and icon.
- **Expenses** — add, update, list, and delete expenses with payer, category, date, currency, exchange rate, and split type.
- **Duplicate detection** — saving the same amount in a group again flags the expense as a possible duplicate.
- **CSV bulk import** — import validated rows with an import report and anomaly entries; optional duplicate-amount flagging.
- **Anomaly dashboard** — live negative/zero amount checks plus anomalies saved by imports, with actions to mark as refund, remove, or resolve.
- **Settlements** — record who paid whom, with method and date, and view the settlement history.
- **Member timeline** — join/leave dates, prorated recurring rent/internet splits, and member-date conflict detection with recalculation.
- **Audit logs** — append-only records for expense, settlement, import, and split changes.
- **Auth** — Firebase ID token verification in production, or mock tokens for local development (`ALLOW_MOCK_AUTH=true`).
- **Animated, responsive UI** — React 19, Tailwind CSS v4, Framer Motion, and Lenis smooth scrolling.

![Sign up screen](docs/screenshots/signup.png)

## Tech stack (MERN)

| Layer | Tools |
| --- | --- |
| **MongoDB** | MongoDB with Mongoose 9 models (`users`, `groups`, `expenses`, `auditlogs`, `settlements`, `groupmemberships`, `expensesplits`, `importreports`, `anomalies`) |
| **Express.js** | Express 4 REST API, route modules, middleware, validation, central error handling |
| **React.js** | React 19 + TypeScript, Vite, Tailwind CSS v4, Framer Motion, Lucide React, PapaParse |
| **Node.js** | Node.js runtime for the API; TypeScript throughout |
| Auth | Firebase ID tokens (RS256 / JWKS) in production; mock tokens only when explicitly enabled |
| Testing | Vitest + Supertest + `mongodb-memory-server` (18 API integration tests) |
| Hosting | Freebuff Sites (Worker + assets + D1 API for the live URL); Express + MongoDB for local/Node hosting |

More detail: [TECH_STACK.md](TECH_STACK.md). Data model and CSV rules: [SCOPE.md](SCOPE.md). Decisions: [DECISIONS.md](DECISIONS.md).

## Application architecture

```mermaid
flowchart LR
    U[Browser] -->|React 19 SPA| F[Frontend / src]
    F -->|fetch /api with Bearer token| A[Express app / server/src/app.ts]
    A --> AU[authMiddleware]
    AU --> R[Route modules]
    R --> V[validation helpers]
    R --> AC[assertGroupAccess]
    R --> M[Mongoose models]
    R --> AUD[writeAuditLog]
    M --> DB[(MongoDB)]
    R --> E[errorHandler]
```

**Request flow**

1. The browser sends `/api/...` with `Authorization: Bearer <Firebase ID token>` (or a mock token in local mode).
2. `authMiddleware` verifies the token and sets `req.user.uid`.
3. Route modules validate the body/query, call `assertGroupAccess` for group data, and run Mongoose queries.
4. Writes add an audit log entry where relevant.
5. Errors are thrown as `HttpError` and returned as JSON by `errorHandler`.

### Project structure

```
SplitEase/
├── src/
│   ├── App.tsx                  landing page, auth, dashboard, features UI
│   ├── db.ts                    typed REST client used by the UI
│   ├── firebase.ts              Firebase setup + mock auth mode
│   ├── components/              CSV import, settlements, audit log, dashboards
│   └── screens/                 auth and signup screens
├── server/
│   ├── src/
│   │   ├── app.ts               builds the Express app (no listen, testable)
│   │   ├── index.ts             connects to MongoDB and starts the server
│   │   ├── db.ts                Mongoose connection helpers
│   │   ├── models/index.ts      Mongoose schemas and models
│   │   ├── middleware/
│   │   │   ├── auth.ts          Firebase JWKS verification + guarded mock tokens
│   │   │   └── error.ts         JSON error handler
│   │   ├── routes/              profile, groups, expenses, settlements, anomalies, timeline
│   │   └── utils/               http/async wrapper, validation, access checks, audit log
│   ├── tests/api.test.ts        18 integration tests against an in-memory MongoDB
│   ├── vitest.config.ts
│   ├── .env.example             documented environment variables
│   └── package.json
├── docs/screenshots/            README screenshots
├── worker.js                    Freebuff Sites Worker: static assets + D1-backed /api routes
├── freebuff-site.json           Freebuff Sites manifest
└── vite.config.ts               dev proxy /api → http://localhost:5001
```

### API endpoints

All routes except `GET /api/health` require a Bearer token. Group-scoped routes check that the user owns the group or is listed in `members`.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Health check (public) |
| POST | `/api/auth/register-profile` | Create/update the signed-in user's profile |
| GET | `/api/users/profile` | Read the signed-in user's profile |
| POST | `/api/groups` | Create/update a group (owner only on update) |
| GET | `/api/groups` | List groups owned by the user |
| DELETE | `/api/groups/:id` | Delete a group and its dependent records |
| POST | `/api/groups/:id/members` | Upsert a member's join/leave dates |
| POST | `/api/expenses` | Create/update an expense (flags duplicate amounts) |
| GET | `/api/expenses?groupId=` | List group expenses |
| DELETE | `/api/expenses/:id` | Delete an expense and its splits |
| POST | `/api/expenses/bulk` | Bulk import expenses with report and anomalies |
| GET | `/api/imports?groupId=` | List import reports |
| POST | `/api/settlements` | Record a settlement |
| GET | `/api/settlements?groupId=` | List settlements |
| GET | `/api/anomalies/dashboard?groupId=` | Dashboard stats, insights, anomaly list |
| POST | `/api/anomalies/resolve` | Resolve/remove a live or imported anomaly |
| GET | `/api/groups/:id/timeline` | Memberships, prorated splits, conflicts, logs |
| POST | `/api/groups/:id/timeline/resolve` | Recalculate or exclude a conflicting split |

## Setup and installation

**Prerequisites:** Node.js 20+ (developed on Node 24), npm, and a MongoDB database (local `mongod` or a free MongoDB Atlas cluster).

### 1. Backend (Express + MongoDB)

```bash
cd server
npm install
cp .env.example .env
# edit .env: set MONGODB_URI, and keep ALLOW_MOCK_AUTH=true for local mock login
npm run dev          # tsx watch, starts on http://localhost:5001
```

Example `server/.env`:

```env
PORT=5001
MONGODB_URI=mongodb://127.0.0.1:27017/splitease
ALLOW_MOCK_AUTH=true
FIREBASE_PROJECT_ID=
```

For MongoDB Atlas, paste the connection string from Atlas into `MONGODB_URI` (for example `mongodb+srv://user:pass@cluster.mongodb.net/splitease`). Collections are created automatically on first write.

### 2. Frontend (React)

```bash
npm install
npm run dev          # http://localhost:5173, /api proxied to localhost:5001
```

Open http://localhost:5173. Because the Firebase config uses placeholders, the app runs in mock-auth mode: create an account on the sign-up screen (stored in browser `localStorage`) and the frontend sends `mock-token-<uid>` to the API. The API accepts these tokens only when `ALLOW_MOCK_AUTH=true`.

### Environment variables

| Variable | Where | Purpose |
| --- | --- | --- |
| `MONGODB_URI` | `server/.env` | MongoDB connection string |
| `PORT` | `server/.env` | API port (5001 matches the Vite proxy; code default is 5000) |
| `ALLOW_MOCK_AUTH` | `server/.env` | `true` accepts `Bearer mock-token-<uid>`; keep unset/false in production |
| `FIREBASE_PROJECT_ID` | `server/.env` | Firebase project id used to verify real ID tokens |
| `VITE_API_URL` | frontend `.env` (optional) | Public API base URL; leave empty for the Vite dev proxy |

## Run the application

### Local development

```bash
# terminal 1
cd server && npm run dev

# terminal 2 (project root)
npm run dev
```

### Production build

```bash
# frontend
npm run build        # outputs dist/

# backend
cd server
npm run build        # compiles TypeScript to server/dist
npm start            # node dist/index.js
```

### API tests

```bash
cd server
npm test             # vitest run
npm run typecheck    # tsc --noEmit
```

The test suite starts a temporary MongoDB (`mongodb-memory-server`), builds the Express app with `createApp()`, and checks 18 cases with Supertest:

- health check, missing token, mock-token gating, 404 JSON, malformed JSON
- profile upsert/read/validation
- group validation, create/list/update, owner/member access rules, cascade delete
- expense validation, duplicate-anomaly flag, list mapping, delete
- bulk import with report + anomalies, malformed bulk input, anomaly resolution
- settlements, membership upsert, timeline conflicts and split recalculation

Result on the last run: **18 passed**.

## Deployment

### Frontend on Freebuff Sites

Production: **https://splitease-m14yuv.freebuff.site** · Preview: **https://splitease-m14yuv-preview.freebuff.site**

The site Worker (`worker.js`) serves the Vite build (`dist/`) through `env.ASSETS.fetch(request)` and handles all `/api/*` routes. Because Freebuff Sites cannot run Express or MongoDB, `worker.js` contains a compatible serverless API that uses the site's D1 database (`env.DB`) and accepts the mock tokens the frontend sends in mock-auth mode. Tables are created automatically on the first API request.

To deploy again with the Freebuff Sites CLI or Freebuff Desktop, build the frontend first (`npm run build`) and deploy `freebuff-site.json` with D1 storage added as `DB` to both environments.

### API hosting (Express + MongoDB)

To use the Express + MongoDB API instead of the Worker API, host `server/` on a Node host (for example Render, Railway, or Fly.io) with a MongoDB Atlas `MONGODB_URI`, then set `VITE_API_URL` to that API URL in the frontend build and redeploy.

### Vercel deployment

Production: **https://splitease-ashen.vercel.app** (project `splitease` under `abhinavkumar2155s-projects`).

- `vercel.json` builds the Vite app to `dist/`, rewrites `/api/*` to the Vercel Function, and rewrites other routes to `index.html` for the single-page app.
- `api/index.js` is a Vercel Function that proxies `/api/*` (method, headers, body, query) to `https://splitease-m14yuv.freebuff.site`, because Vercel cannot reach the local Express + MongoDB server.
- Deploy again from the project root with `npx vercel deploy --prod`.

The earlier link https://split-ease-navy.vercel.app is an old static deployment without an API.

## Known limitations

- **Two API implementations:** the live Freebuff URL uses the D1-backed Worker API in `worker.js`; local/Node hosting uses the Express + MongoDB API in `server/`. The Vercel deployment proxies `/api/*` to the Freebuff Worker API. Keep route changes in sync between both backends.
- **Live auth uses mock tokens:** the live frontend is in mock-auth mode, so accounts exist in browser `localStorage` and the Worker accepts `mock-token-<uid>`. Real auth needs Firebase keys and token verification.
- **Vercel depends on Freebuff API:** Vercel data calls are forwarded to the Freebuff Worker API; if that site is offline, the Vercel API proxy returns errors.
- **Expense splits have no write API:** the timeline conflict/proration features read `expensesplits`, but no endpoint creates them; tests seed splits directly. Splitting logic in the UI is derived on the client.
- **Mock auth is per-browser:** mock users live in `localStorage`; clearing storage loses the mock session. Real deployments should use Firebase auth and leave `ALLOW_MOCK_AUTH` unset.
- **Firebase placeholders:** the frontend ships with placeholder Firebase keys, so production auth is not configured in this repository.
- **Frontend lint debt:** `npm run lint` still fails with pre-existing `no-explicit-any` and unused-variable errors in the large `src/App.tsx` and component files. The build and TypeScript checks pass; cleaning this lint backlog is the next code-quality task.
- **CSV import history:** the CSV modal uploads expenses without a report; only the older import flow in `FeaturePages.tsx` sends reports and anomalies, so import history may be empty for imports made from the modal.
- **No pagination:** list endpoints return all matching records for a group.
- **No rate limiting:** the API has auth and validation but no request rate limiter.

## AI development experience — Code0

**Tool:** Code0 VS Code extension (`frigga.code0` v2.3.9, CodeZero AI IDE). For this project I used Code0's bundled local indexer and catalog (`dist/indexer.js`, SQLite catalog, format 7) to inspect this repository and the public `expressjs/express` reference repository. I did not use Code0's chat or agent modes in this build, so no code below is claimed as AI-generated. Code0 outputs were treated as evidence to verify, not as truth.

| # | Development task | How Code0 helped | What I verified independently | Outcome |
| --- | --- | --- | --- | --- |
| 1 | **Understand the existing app before the MongoDB migration** | Indexed the pre-migration repository at commit `6aa8f62`. The catalog listed 37 files, 18 symbols, 18 routes (`routeCount: 18`), 400-style SQL edge counts with 38 DB access records. The route table gave me the full existing API contract before I rewrote it. | Compared the 18 Code0 routes with `grep` of `app.get/post/delete` in the old `server/src/index.ts` and with every `/api/` call in `src/db.ts`. All 18 matched. | Used the route inventory as the checklist that every endpoint had to survive the rewrite. |
| 2 | **Design the MongoDB models and verify database integration** | Re-indexed the repository after the migration at commit `a6fb387`. Code0 detected 55 files, 42 symbols, 154 import edges (79 internal, 75 external), and **9 Mongoose collections** (`users`, `groups`, `expenses`, `auditlogs`, `settlements`, `groupmemberships`, `expensesplits`, `importreports`, `anomalies`) from `server/src/models/index.ts`, with `tableCount: 9`. | Compared the 9 collections against the model list in `server/src/models/index.ts` and the collections touched by each route; ran `npm run typecheck`; ran the 18 Vitest + Supertest tests against a real in-memory MongoDB. | Confirmed every model is wired to code and exercised by tests; no leftover PostgreSQL/pg references remain (grep). |
| 3 | **Check API surface after refactoring into route modules** | The post-migration catalog reported only **1 route** (`GET /api/health`) even though the API has 18 handlers. The handlers are wrapped as `router.post('/path', asyncHandler(async (req, res) => ...))` with a generic on `asyncHandler`, which Code0's route extractor did not pick up. | Broke the Code0 result: `grep -n "Router\\|router\\.\\(get\\|post\\|delete\\)" server/src/routes/*.ts server/src/app.ts` showed 18 registered handlers; all 18 are covered by the passing integration tests. | Caught a Code0 blind spot and did not rely on `routeCount` as a test oracle. This is the same lesson as the Express reference: verify index output against code and tests. |
| 4 | **Understand dependencies and refactor safely** | Code0's import-edge data showed each route module importing models and utilities (5 edges each for `expenses`, `settlements`, `timeline`; 4 each for `groups`, `anomalies`; 3 for `profile`) and `assertGroupAccess` importing `models` and `http`. This matched the intended layered structure. | Used `tsc --noEmit` after moving code from the single 610-line `index.ts` into `app.ts`, six route modules, models, middleware, and utils; re-ran the full test suite after each split. | The layered refactor compiles and passes tests; the dependency shape Code0 reported matches the code I wrote. |
| 5 | **Learn Express patterns from a public reference before rewriting** | Indexed `expressjs/express` 5.x (`9a3f7ff4120d`): 179 files, 123 symbols, 400 import edges, 68 routes. Reading its module map (`lib/express.js → application/request/response`, `application → utils/view`) and its route-extraction mistakes informed a small, explicit route-module structure and the decision to write integration tests rather than trust extracted routes. | Checked the Express findings against the cloned source; for SplitEase, verified the final structure with `npm run typecheck` and the 18 passing API tests. | Adopted: explicit `createApp()` factory for tests, central error middleware, typed validation helpers, and tests as the source of truth for API behavior. |

**Main lesson from using Code0:** it was fastest at file-level structure and dependency mapping, and it correctly recognized Mongoose models. It was unreliable for route extraction on wrapped handlers (1 of 18 routes). So the workflow was: use Code0 for orientation, then prove behavior with TypeScript, grep, and integration tests.

## License

Private project. All rights reserved.
