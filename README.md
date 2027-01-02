# Linkly — URL Shortener

[![CI](https://github.com/ankeshbit/short-url/actions/workflows/ci.yml/badge.svg)](https://github.com/ankeshbit/short-url/actions/workflows/ci.yml)

A URL shortener built with Express 5, Neon Postgres, and Firebase Google authentication.

## What It Does

- Shortens `http://` and `https://` URLs with optional custom aliases and expiration times.
- Redirects visitors via `GET /:shortId` using an in-memory LRU cache and records click timestamps in Neon Postgres.
- Protects link creation, listing, search, analytics, and deletion behind Firebase Google Sign-In (`owner_uid`-scoped).

## Run Locally

1. Install dependencies (Node.js `>=20.12`):
   ```bash
   npm ci
   ```
2. Copy `.env.example` to `.env` and set `DATABASE_URL` and `FIREBASE_PROJECT_ID`.
3. Put your Firebase web config in `public/firebase-config.js`.
4. Start the server:
   ```bash
   npm start
   ```
5. Run tests:
   ```bash
   npm test
   ```

## Deploy on Render

1. Create a **Web Service** on [Render](https://render.com) from your repository.
2. Set **Build Command** to `npm ci` and **Start Command** to `npm start`.
3. Add environment variables:
   - `DATABASE_URL` — Neon pooled Postgres connection string
   - `FIREBASE_PROJECT_ID` — Firebase project ID
   - `BASE_URL` — your Render URL (e.g. `https://short-url-kn6b.onrender.com`)
4. Add your Render domain under **Firebase Console → Authentication → Settings → Authorized domains**.

## CI/CD

- **CI (GitHub Actions):** Runs on every push and pull request to `main`, testing on Node 22 and 24 (`npm ci`, `npm test`, `npm audit --omit=dev --audit-level=high`) and applying `schema.sql` twice against an ephemeral Postgres container.
- **CD (Render):** Render automatically builds and deploys from `main`.
