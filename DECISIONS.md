# Decision Log

This document records the significant architectural and technical decisions made during the development of `SplitEase`.

## 1. Framework Choice: React 19 + Vite vs Next.js

**Decision:** Build the frontend as a Single Page Application with React 19 and Vite rather than an SSR framework.

**Options Considered:** Next.js (App Router), React + Vite.

**Why Chosen:**
- SplitEase is a highly interactive app: dashboard UI, heavy animations (Framer Motion), and client-side CSV parsing.
- SSR provides no benefit for a logged-in dashboard app.
- Vite gives fast local HMR and simple static deployment.

## 2. Database Evolution: SQLite → PostgreSQL → MongoDB

**Decision:** Use MongoDB with Mongoose as the current and final database for this project.

**Options Considered:** SQLite, PostgreSQL, MongoDB.

**Why Chosen:**
- Early prototypes used SQLite because it needed no setup. As group finances grew, SQLite's weak foreign-key enforcement caused orphaned expense rows, so the project moved to PostgreSQL.
- The MERN stack requirement (MongoDB, Express, React, Node) then required a move to MongoDB. Mongoose models now define the schema in code, with validation, defaults, and indexes.
- Each document uses the application's own string id as MongoDB `_id`. That keeps API ids stable and turns create/update into a single upsert.
- Collections: `users`, `groups`, `expenses`, `auditlogs`, `settlements`, `groupmemberships`, `expensesplits`, `importreports`, `anomalies`.
- Cascade behaviour that SQL foreign keys gave for free (deleting a group deletes its expenses, splits, reports, anomalies, settlements, memberships, and logs) is done explicitly in the group delete route.

**Trade-off:** MongoDB has no multi-document foreign keys by default, so referential checks live in route code and tests. The group delete route handles cleanup, and group-scoped routes verify group access before reading or writing.

## 3. CSV Anomaly Handling Strategy

**Decision:** Use non-blocking import with flagging instead of strict rejection or silent correction.

**Options Considered:**
- **Strict Rejection:** reject the whole file if any row has an error.
- **Silent Correction:** fix errors automatically without telling the user.
- **Non-Blocking Flagging (chosen):** ingest valid rows, fix what can be safely inferred, and show an anomaly dashboard/import report.

**Why Chosen:**
- Financial exports are messy; rejecting the file frustrates users.
- Silent correction is dangerous for financial data.
- Flagging lets users import now while keeping a clear record of every change.

## 4. Backend Structure and Error Handling

**Decision:** Split the Express backend into `app.ts`, route modules, models, middleware, and utilities; validate every request; return JSON errors from one error handler.

**Why Chosen:**
- The original API lived in one 610-line file with repeated SQL blocks and raw `err.message` responses.
- A `createApp()` factory lets tests run the real app without opening a port.
- Validation helpers reject bad input with `400` and clear messages. Unknown routes return `404` JSON, malformed JSON returns `400`, duplicate ids return `409`, and unexpected errors return a generic `500` without leaking internals.
- Group routes check ownership or membership through `assertGroupAccess`.

**Trade-off:** Write routes use upserts and clear dependent collections in application code rather than multi-document transactions. A standalone local MongoDB does not support transactions, so the code keeps operations idempotent and covered by tests.

## 5. Authentication: Firebase Tokens plus Guarded Mock Mode

**Decision:** Verify Firebase ID tokens in production and accept `mock-token-<uid>` only when `ALLOW_MOCK_AUTH=true`.

**Why Chosen:**
- The frontend runs in mock-auth mode when Firebase keys are placeholders, which is useful for local development and demos.
- The first version accepted any mock token in every environment, letting anyone impersonate any user id. Gating it behind an explicit environment flag closes that hole while keeping local development simple.

## 6. Deployment: Freebuff Worker API (D1) for Live URL, Express + MongoDB Local

**Decision:** Deploy the React frontend to Freebuff Sites with a Worker API (`worker.js`) backed by the site's D1 database. Keep the Express + MongoDB API in `server/` as the local MERN backend.

**Why Chosen:**
- Freebuff Sites hosts static assets and edge Workers only; it cannot run Express/Node servers, MongoDB, or persistent processes.
- Without an API, live sign-up and login failed with HTTP `503`. The Worker now implements the same `/api` routes against `env.DB` (D1), so the live URL works with no separate server.
- The frontend already sends `mock-token-<uid>` in mock-auth mode, so the Worker accepts these tokens. Real auth still needs Firebase keys and token verification.
- For a pure MERN deployment, host `server/` on a Node host with MongoDB Atlas and set `VITE_API_URL`.
- Vercel serves the production frontend and uses one Vercel Function (`api/index.js`) to proxy `/api/*` to the Freebuff Worker API. This keeps login and data working on Vercel without hosting MongoDB there. The Hobby plan allows at most 12 Serverless Functions, so a single proxy function is used with a rewrite in `vercel.json`.
