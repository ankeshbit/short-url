# Linkly — URL Shortener

Fast URL shortener built with Express 5, Neon Postgres, and a browser-local **My links** dashboard.

**Live Demo (Render):** https://short-url-kn6b.onrender.com

## Local Setup

1. **Install dependencies** (requires Node.js `>=20.12`):
   ```bash
   npm ci
   ```
2. **Configure environment variables**:
   Copy `.env.example` to `.env` and set your Neon Postgres connection string:
   ```env
   DATABASE_URL=postgresql://USER:PASSWORD@ep-example-pooler.region.aws.neon.tech/neondb?sslmode=require
   PORT=8001
   ```
3. **Run the server**:
   ```bash
   npm start
   ```
   For development with auto-reload:
   ```bash
   npm run dev
   ```
4. **Run tests**:
   ```bash
   npm test
   ```

## Render Deployment

1. Create a new **Web Service** on [Render](https://render.com) connected to your GitHub repository.
2. Configure the service:
   - **Build Command:** `npm ci`
   - **Start Command:** `npm start`
3. Add the following **Environment Variables**:
   - `DATABASE_URL` — your Neon pooled Postgres connection string (`-pooler` endpoint with `?sslmode=require`).
   - `BASE_URL` — your public Render URL (e.g. `https://short-url-kn6b.onrender.com`) so generated short links use the canonical domain.
4. Deploy. Render will route traffic to `PORT` automatically and can monitor `GET /health`.

## Vercel Deployment

1. Import your GitHub repository into [Vercel](https://vercel.com).
2. Add the following **Environment Variables** in Project Settings:
   - `DATABASE_URL` — your Neon pooled Postgres connection string (`-pooler` endpoint with `?sslmode=require`).
   - `BASE_URL` — your public Vercel URL (e.g. `https://your-app.vercel.app`) so generated short links use your canonical domain.
3. Deploy. Vercel serves `public/` static assets automatically and routes API and short-link redirects through [api/index.js](api/index.js) via [vercel.json](vercel.json).
