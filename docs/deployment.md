# Deploying the demo on Cloudflare

The demo runs as one Cloudflare Worker that serves both the React app and the Express API from the same URL. The database is a hosted PostgreSQL on Neon, reached through Cloudflare Hyperdrive.

```
Browser ──> Cloudflare Worker ──> Hyperdrive ──> Neon PostgreSQL
            (React files + /api)
```

| File | Purpose |
| --- | --- |
| `worker/index.ts` | Runs the existing Express app (`server/src/app.ts`) on Workers |
| `wrangler.jsonc` | Worker name, static files, and the Hyperdrive binding |

Requests to `/api/*` go to Express. Every other path serves the built React app, and unknown paths fall back to `index.html` so page refreshes work.

## Requirements

- Cloudflare account on the **Workers Paid** plan. Password hashing uses more CPU per request than the free plan allows (10 ms), so login and registration can fail on the free plan.
- A Neon project (free tier) with the QueueSmart schema and demo data loaded.

## One-time setup

1. Create a Neon project and copy its **direct** (not pooled) connection string. Remove `&channel_binding=require` if present.
2. Load the schema and demo data into Neon from the project folder (Windows Command Prompt):
   ```
   set "DATABASE_URL=<neon connection string>"
   npm run db:setup
   npm run db:seed
   ```
   This only affects the current terminal window; `.env` keeps pointing at the local database.
3. In the Cloudflare dashboard, create a Hyperdrive configuration using the same Neon connection string, then copy its ID into `wrangler.jsonc` in place of `REPLACE_WITH_HYPERDRIVE_ID`.
4. Sign in once: `npx wrangler login`

## Deploying

For an existing Neon database, run `npm run db:migrate` using its direct `DATABASE_URL` before deploying the service-alert update.

```
npm run deploy
```

This builds the frontend and uploads the Worker. The output ends with the site URL (`https://cougarq.<account>.workers.dev`). Run it again after pulling new changes.

## Checking it

- `https://<site>/api/health/db` should return `"database":"connected"`.
- Live logs: `npx wrangler tail`

Local development is unchanged: `npm run dev:server` and `npm run dev` still use the local database from `.env`.
