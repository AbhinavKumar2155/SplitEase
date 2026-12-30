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

## 6. Deployment: Static Frontend on Freebuff, Separate Node API

**Decision:** Deploy the built React frontend to Freebuff Sites and keep the Express + MongoDB API as a separately hosted Node process.

**Why Chosen:**
- Freebuff Sites hosts static assets and edge Workers only; it cannot run Express/Node servers, MongoDB, or persistent processes.
- The site's Worker serves the Vite `dist/` assets and answers `/api/*` with a JSON `503` so the SPA never mistakes an HTML fallback for an API response.
- When the API is hosted elsewhere, setting `VITE_API_URL` points the frontend at it.
