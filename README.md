# SplitEase

**Split bills. Keep friendships.**

SplitEase is a shared expense web app for friends, roommates, teams, and travel groups. It records expenses, splits them in several ways, tracks who owes whom, and helps groups settle up.

**Live demo:** [split-ease-navy.vercel.app](https://split-ease-navy.vercel.app)

## Features

- **Groups** — create shared workspaces with members, currency, description, and an icon.
- **Expenses** — record bills with payer, category, date, currency, and split method (equal, unequal, percentage, or shares).
- **Balances and settlement** — see who owes whom in a group and record settlements.
- **CSV import with anomaly handling** — import expenses from a CSV file. Missing amounts, negative amounts, bad dates, unknown split types, and missing payers are flagged and handled automatically or sent for manual review.
- **Import history and anomaly dashboard** — review each import and the issues found in its rows.
- **Multi-currency support** — keep expenses in different currencies with exchange rates.
- **Traceability** — append-only audit log and member timeline for group activity.
- **Responsive, animated UI** — React 19, Tailwind CSS v4, Framer Motion, and Lenis smooth scrolling.

## Live demo

Open the deployed app: **https://split-ease-navy.vercel.app**

The frontend runs in mock-auth mode when Firebase keys are placeholders, so you can create a local account and explore the UI without setting up Firebase.

## Tech stack

| Layer | Tools |
| --- | --- |
| Frontend | React 19, TypeScript, Vite, Tailwind CSS v4, Framer Motion, Lucide React, Lenis, PapaParse |
| Auth | Firebase Auth with a local mock mode for development |
| Backend (`server/`) | Node.js, Express, TypeScript, PostgreSQL (`pg`), JWT |
| Deployment | Vercel (frontend) |

More detail is in [TECH_STACK.md](TECH_STACK.md). The data model and CSV anomaly rules are in [SCOPE.md](SCOPE.md).

## Project structure

```
SplitEase/
├── public/                 static assets
├── src/
│   ├── App.tsx             main app: landing page, auth, dashboard, features
│   ├── db.ts               REST client for the backend API
│   ├── firebase.ts         Firebase setup and mock auth mode
│   ├── components/         CSV import, settlement, audit log, feature screens
│   └── screens/            auth and signup screens
├── server/
│   ├── src/index.ts        Express API routes
│   ├── src/db.ts           PostgreSQL connection
│   ├── src/middleware/     auth middleware
│   └── .env                local secrets (not committed)
└── vite.config.ts          dev proxy for /api → http://localhost:5001
```

## Run locally

### Frontend

```bash
npm install
npm run dev
```

Vite starts on http://localhost:5173 by default. API requests to `/api` are proxied to `http://localhost:5001`.

Other scripts:

```bash
npm run build     # type-check and build for production
npm run preview   # preview the production build
npm run lint      # run ESLint
```

### Backend

The API server lives in `server/` and needs a PostgreSQL database.

```bash
cd server
npm install
# create server/.env with:
# PORT=5001
# DATABASE_URL=postgresql://<user>:<password>@<host>:<port>/<database>
npm run dev       # starts with nodemon on the PORT from .env
```

Without the backend, the landing page and mock sign-in still load, but group and expense data calls fail.

## Environment variables

| Variable | Where | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | `server/.env` | PostgreSQL connection string |
| `PORT` | `server/.env` | API server port (default `5000` in code, `5001` expected by the Vite proxy) |
| `VITE_API_URL` | frontend `.env` (optional) | Base URL for API calls; leave empty to use the Vite proxy |

## Deployment

The frontend is deployed on Vercel: **https://split-ease-navy.vercel.app**

To deploy your own copy, import the repository into Vercel with:

- Framework preset: Vite
- Build command: `npm run build`
- Output directory: `dist`

If you host the backend separately, set `VITE_API_URL` to its public URL in the Vercel project settings.

## License

Private project. All rights reserved.
