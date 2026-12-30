<div align="center">

# 💸 SplitEase

### Split bills. Keep friendships.

A simple shared-expense app for friends, roommates, teams, and travel groups.

[![Live Demo](https://img.shields.io/badge/Live_Demo-splitease--ashen.vercel.app-000000?style=for-the-badge&logo=vercel&logoColor=white)](https://splitease-ashen.vercel.app)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev)
[![Node.js](https://img.shields.io/badge/Node.js-20+-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)](https://nodejs.org)
[![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose_9-47A248?style=for-the-badge&logo=mongodb&logoColor=white)](https://www.mongodb.com)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org)


</div>

![SplitEase landing page](https://github.com/user-attachments/assets/138062da-09ef-496b-89ae-0249583941dc)

## 👋 What is SplitEase?

Splitting costs by hand causes mistakes and awkward reminders. SplitEase records shared expenses, splits them in several ways, shows who owes whom, imports bank/CSV files, and records settlements — all in one place.

It is a **MERN-stack** app (MongoDB, Express, React, Node.js). The live demo runs on Vercel, which serves the React app and forwards `/api/*` calls to a serverless API backed by the Freebuff Worker and D1 database.

## ✨ Features

| | Feature | What it does |
| --- | --- | --- |
| 👥 | **Groups** | Create shared workspaces with members, currency, description, and icon. |
| 🧾 | **Expenses** | Add, edit, list, and delete expenses with payer, category, date, currency, exchange rate, and split type. |
| 🔍 | **Duplicate detection** | Saving the same amount in a group again flags it as a possible duplicate. |
| 📥 | **CSV bulk import** | Import validated rows with an import report and anomaly log. |
| ⚠️ | **Anomaly dashboard** | Live negative/zero amount checks, plus anomalies saved by imports. Mark as refund, remove, or resolve. |
| 🤝 | **Settlements** | Record who paid whom, with method and date, and view the history. |
| 📅 | **Member timeline** | Join/leave dates, prorated recurring rent/internet splits, and conflict detection. |
| 📋 | **Audit logs** | Append-only records for expense, settlement, import, and split changes. |
| 🔐 | **Auth** | Firebase ID token verification in production, or mock tokens for local development. |
| 🎨 | **Polished UI** | React 19, Tailwind CSS v4, Framer Motion, and Lenis smooth scrolling. |

![Sign up screen](https://github.com/user-attachments/assets/48b6f057-cbac-47f9-bd9b-5ccd767802b1)

## 🚀 Quick start

**Prerequisites:** Node.js 20+ (developed on Node 24), npm, and MongoDB (local `mongod` or a free MongoDB Atlas cluster).

### 1. Start the backend

```bash
cd server
npm install
cp .env.example .env
# Set MONGODB_URI in .env. Keep ALLOW_MOCK_AUTH=true for local mock login.
npm run dev          # starts on http://localhost:5001
```

Example `server/.env`:

```env
PORT=5001
MONGODB_URI=mongodb://127.0.0.1:27017/splitease
ALLOW_MOCK_AUTH=true
FIREBASE_PROJECT_ID=
```

For MongoDB Atlas, paste your Atlas connection string into `MONGODB_URI` (for example `mongodb+srv://user:pass@cluster.mongodb.net/splitease`). Collections are created automatically on first write.

### 2. Start the frontend

```bash
npm install
npm run dev          # http://localhost:5173, /api proxied to localhost:5001
```

Open **http://localhost:5173**. The app runs in mock-auth mode because the Firebase keys are placeholders. Create an account on the sign-up screen (saved in browser `localStorage`), and the frontend sends `mock-token-<uid>` to the API.

## 🛠️ Tech stack

| Layer | Tools |
| --- | --- |
| **MongoDB** | MongoDB with Mongoose 9 models: `users`, `groups`, `expenses`, `auditlogs`, `settlements`, `groupmemberships`, `expensesplits`, `importreports`, `anomalies` |
| **Express.js** | Express 4 REST API, route modules, middleware, validation, central error handling |
| **React.js** | React 19 + TypeScript, Vite, Tailwind CSS v4, Framer Motion, Lucide React, PapaParse |
| **Node.js** | Node.js runtime for the API; TypeScript throughout |
| **Auth** | Firebase ID tokens (RS256 / JWKS) in production; mock tokens only when enabled |
| **Testing** | Vitest + Supertest + `mongodb-memory-server` (18 API integration tests) |
| **Hosting** | Vercel (frontend + API proxy), Freebuff Worker + D1 (live API), Express + MongoDB (local) |

More detail: [TECH_STACK.md](TECH_STACK.md) · Data model and CSV rules: [SCOPE.md](SCOPE.md) · Decisions: [DECISIONS.md](DECISIONS.md)

## 🏗️ How it works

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
3. Route modules validate the request, call `assertGroupAccess` for group data, and run Mongoose queries.
4. Writes add an audit log entry where relevant.
5. Errors are returned as JSON by `errorHandler`.

### Live hosting

```mermaid
flowchart LR
    U[Browser] --> V[Vercel: React app + api/index.js]
    V -->|proxy /api/*| W[Freebuff Worker: worker.js]
    W --> D[(Freebuff D1 database)]
```

- **Vercel** (https://splitease-ashen.vercel.app) serves the Vite build. `vercel.json` rewrites `/api/*` to `api/index.js`, which forwards requests to the Freebuff Worker API.
- **Freebuff Worker** (https://splitease-m14yuv.freebuff.site) serves the same frontend and handles `/api/*` with D1 storage. Tables are created automatically on the first API request.
- **Local / Node hosting** uses the Express + MongoDB API in `server/`.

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
│   │   ├── middleware/          auth (Firebase JWKS + mock tokens), error handler
│   │   ├── routes/              profile, groups, expenses, settlements, anomalies, timeline
│   │   └── utils/               wrappers, validation, access checks, audit log
│   ├── tests/api.test.ts        18 integration tests against an in-memory MongoDB
│   ├── .env.example             documented environment variables
│   └── package.json
├── api/index.js                 Vercel Function: proxies /api/* to the Freebuff Worker
├── vercel.json                  Vercel build + rewrites
├── worker.js                    Freebuff Worker: static assets + D1-backed /api routes
├── freebuff-site.json           Freebuff Sites manifest
└── vite.config.ts               dev proxy /api → http://localhost:5001
```

## 🔌 API endpoints

All routes except `GET /api/health` require a Bearer token. Group routes check that the user owns the group or is listed in `members`.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Health check (public) |
| POST | `/api/auth/register-profile` | Create or update the signed-in user's profile |
| GET | `/api/users/profile` | Read the signed-in user's profile |
| POST | `/api/groups` | Create or update a group (owner only on update) |
| GET | `/api/groups` | List groups owned by the user |
| DELETE | `/api/groups/:id` | Delete a group and its dependent records |
| POST | `/api/groups/:id/members` | Upsert a member's join/leave dates |
| POST | `/api/expenses` | Create or update an expense (flags duplicate amounts) |
| GET | `/api/expenses?groupId=` | List group expenses |
| DELETE | `/api/expenses/:id` | Delete an expense and its splits |
| POST | `/api/expenses/bulk` | Bulk import expenses with report and anomalies |
| GET | `/api/imports?groupId=` | List import reports |
| POST | `/api/settlements` | Record a settlement |
| GET | `/api/settlements?groupId=` | List settlements |
| GET | `/api/anomalies/dashboard?groupId=` | Dashboard stats, insights, anomaly list |
| POST | `/api/anomalies/resolve` | Resolve or remove a live or imported anomaly |
| GET | `/api/groups/:id/timeline` | Memberships, prorated splits, conflicts, logs |
| POST | `/api/groups/:id/timeline/resolve` | Recalculate or exclude a conflicting split |

## ⚙️ Environment variables

| Variable | Where | Purpose |
| --- | --- | --- |
| `MONGODB_URI` | `server/.env` | MongoDB connection string |
| `PORT` | `server/.env` | API port (5001 matches the Vite proxy; code default is 5000) |
| `ALLOW_MOCK_AUTH` | `server/.env` | `true` accepts `Bearer mock-token-<uid>`; keep unset/false in production |
| `FIREBASE_PROJECT_ID` | `server/.env` | Firebase project id used to verify real ID tokens |
| `VITE_API_URL` | frontend `.env` (optional) | Public API base URL; leave empty for the Vite dev proxy |

## 🧪 Build and test

```bash
# Frontend build → dist/
npm run build

# Backend build → server/dist
cd server && npm run build && npm start

# API tests and typecheck
cd server
npm test
npm run typecheck
```

The test suite starts a temporary MongoDB (`mongodb-memory-server`), builds the Express app with `createApp()`, and checks 18 cases with Supertest:

- health check, missing token, mock-token gating, 404 JSON, malformed JSON
- profile upsert/read/validation
- group validation, create/list/update, owner/member access rules, cascade delete
- expense validation, duplicate-anomaly flag, list mapping, delete
- bulk import with report and anomalies, malformed bulk input, anomaly resolution
- settlements, membership upsert, timeline conflicts and split recalculation

Last run: **18 passed**.

## 📦 Deployment

### Vercel (primary live site)

**Live:** https://splitease-ashen.vercel.app

- `vercel.json` builds the Vite app to `dist/`, rewrites `/api/*` to `api/index.js`, and rewrites other routes to `index.html`.
- `api/index.js` forwards `/api/*` (method, headers, body, query) to the Freebuff Worker API, because Vercel cannot reach the local Express + MongoDB server.
- Deploy again from the project root: `npx vercel deploy --prod`.

### Freebuff Worker API

**API origin:** https://splitease-m14yuv.freebuff.site · **Preview:** https://splitease-m14yuv-preview.freebuff.site

`worker.js` serves the Vite build (`dist/`) and handles all `/api/*` routes with D1 storage (`env.DB`). To deploy again, build the frontend (`npm run build`), then deploy `freebuff-site.json` and bind D1 storage as `DB` to both environments.

### Express + MongoDB API

To use the Express + MongoDB API instead of the Worker API, host `server/` on a Node host (for example Render, Railway, or Fly.io) with a MongoDB Atlas `MONGODB_URI`, then set `VITE_API_URL` to that API URL in the frontend build and redeploy.

## ⚠️ Known limitations

- **Two API implementations:** the live Freebuff Worker API is in `worker.js`; local/Node hosting uses the Express + MongoDB API in `server/`. Keep route changes in sync.
- **Live auth uses mock tokens:** live accounts exist in browser `localStorage`, and the Worker accepts `mock-token-<uid>`. Real auth needs Firebase keys and token verification.
- **Vercel depends on the Freebuff API:** if the Freebuff site is offline, Vercel API calls return errors.
- **Expense splits have no write API:** splitting logic in the UI is derived on the client.
- **Firebase placeholders:** production auth is not configured in this repository.
- **Lint debt:** `npm run lint` fails on pre-existing `no-explicit-any` and unused-variable errors. Builds and type checks pass.
- **No pagination or rate limiting:** list endpoints return all matching group records.

## 🤖 AI development experience — Code0

**Tool:** Code0 VS Code extension (`frigga.code0` v2.3.9, CodeZero AI IDE). I used Code0's local indexer and catalog (`dist/indexer.js`, SQLite catalog, format 7) to inspect this repository and the public `expressjs/express` reference repository. I did not use Code0's chat or agent modes, so no code is claimed as AI-generated. Code0 output was treated as evidence to verify, not as truth.

| # | Task | How Code0 helped | What I verified independently | Outcome |
| --- | --- | --- | --- | --- |
| 1 | **Understand the app before the MongoDB migration** | Indexed commit `6aa8f62`: 37 files, 18 symbols, 18 routes, 400-style SQL edge counts, 38 DB access records. Gave the full API contract. | Compared the 18 Code0 routes with `app.get/post/delete` in the old server and with every `/api/` call in `src/db.ts`. All 18 matched. | Used as the checklist for the rewrite. |
| 2 | **Design MongoDB models** | Re-indexed commit `a6fb387`: 55 files, 42 symbols, 154 import edges, 9 Mongoose collections. | Compared collections with `server/src/models/index.ts` and routes; ran typecheck and 18 tests. | Every model is wired to code and tested. |
| 3 | **Check API surface after refactor** | Catalog reported only 1 route (`GET /api/health`) although 18 handlers exist, because of wrapped handlers. | `grep` showed 18 registered handlers; all 18 are covered by passing tests. | Caught a Code0 blind spot; did not rely on its route count. |
| 4 | **Refactor safely** | Import-edge data showed each route module's dependencies, matching the intended layers. | Typecheck and full test suite after each split. | Layered refactor compiles and passes tests. |
| 5 | **Learn Express patterns** | Indexed `expressjs/express` 5.x to study module structure and route extraction limits. | Checked findings against the cloned source; verified SplitEase with typecheck and tests. | Adopted an explicit `createApp()` factory, error middleware, validation helpers, and tests as the source of truth. |

**Main lesson:** Code0 was fastest at file-level structure and dependency mapping, and it correctly found the Mongoose models. It was unreliable for route extraction on wrapped handlers (1 of 18 routes). Use it for orientation, then prove behavior with TypeScript, grep, and integration tests.

## 📄 License

Private project. All rights reserved.
