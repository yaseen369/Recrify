# Deploying Recrify

Recrify runs as two parts:

- **Frontend** (React, `frontend/`): a static site. Suggested host: Cloudflare Pages (free).
- **Backend** (FastAPI + WebSockets, `backend/`): a Docker web service. Suggested host: Railway free plan (no card needed).

- **Database** (PostgreSQL, for example a free Supabase project): company accounts, roles, candidates
  and notes. Without `DATABASE_URL` the backend uses a local SQLite file, which is fine for local runs
  but is wiped whenever the host rebuilds the server.

The sample company (`#/c/demo`) and the demo workspace keep their data in the visitor's browser
and need no account.

Never commit API keys. Put them only in the host's secret / environment settings.

## 1. Backend on Railway

1. Sign up at railway.com with your GitHub account, so Railway can verify you.
   Unverified trial accounts get restricted outbound network access, which blocks the AI calls.
2. New Project > Deploy from GitHub repo > `yaseen369/Recrify`.
3. In the service's Settings:
   - Root Directory: `backend` (Railway builds `backend/Dockerfile`).
   - Healthcheck Path: `/health`.
   - Networking > Generate Domain. This gives the public address, ending in `.up.railway.app`.
4. In the service's Variables:

| Name | Value |
| --- | --- |
| `HF_API_KEY` | API token for the AI provider (secret) |
| `HF_API_URL` | OpenAI-compatible chat completions URL (see below) |
| `HF_MODEL_NAME` | Model name for that provider |
| `ALLOWED_ORIGINS` | Frontend address, e.g. `https://recrify.pages.dev` |
| `MAX_UPLOAD_MB` | Optional, default `5` |
| `HF_FALLBACK_MODEL` | Optional, model to try once if the main model is retired |
| `DATABASE_URL` | PostgreSQL connection string (secret), see "Database" below |
| `AUTH_SECRET` | Long random text, at least 32 characters (secret). Signs sign-ins and applications |
| `TTS_MODEL` | Optional, default `@cf/deepgram/aura-2-en`; `off` turns the natural voice off |
| `TTS_VOICE` | Optional, default `helena` |
| `UPLOADS_PER_HOUR`, `INTERVIEWS_PER_HOUR` | Optional, per network, default `20` each |
| `ADMIN_TOKEN` | Optional, long random text, at least 16 characters (secret). Opens Recrify's own inbox at `#/admin` for messages sent from the Contact page. Without it the inbox stays closed; messages are still saved |

| `BREVO_API_KEY`, `MAIL_FROM_EMAIL` | Optional (secret key). Turn on all emails: password reset, sign-up confirmation, team invites, applicant updates and error alerts. Without them the site works and simply sends no email |
| `REQUIRE_EMAIL_CONFIRM` | Optional, default on once email works. Set `0` to let new companies' roles go live without confirming their email |
| `ALERT_EMAIL` | Optional. Your email; gets one message the first time each new problem happens (needs email set up) |
| `AI_DAILY_LIMIT` | Optional, default `2000`. AI requests allowed per day (UTC); past it the AI pauses until tomorrow |
| `JOB_DRAFTS_PER_HOUR` | Optional, default `30` per company, for the AI job post writer |

Railway sets `PORT` itself; the Dockerfile uses it.

The site's `functions/` folder (at the repository root) gives shared role links (`/j/<company>/<role>`) a proper
preview on LinkedIn and WhatsApp. Cloudflare Pages runs it by itself; it reads the API address from
`REACT_APP_API_BASE` (or `API_BASE`) and falls back to the Railway address.

5. After deploy, opening `https://<service>.up.railway.app/health` should show
   `{"status":"ok", ..., "ai_configured": true, "database": "postgres", "database_ok": true,
   "auth_secret_set": true, "natural_voice": true}`. If `ai_configured` is false, `ai_url_problem`
   says what to fix. Stray quotes or spaces around variable values are ignored.

### Database (Supabase, free)

1. In Supabase, create a project (or use an existing one) and note its database password.
2. Project > Connect > choose the **Session pooler** connection string (it works over IPv4, which
   Railway needs). It looks like
   `postgresql://postgres.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres`.
3. Put it in Railway as `DATABASE_URL`, with the real password in place of `<password>`.
   The backend creates its four tables (`recrify_companies`, `recrify_jobs`, `recrify_applications`,
   `recrify_sourced`) on first start.

### Interviewer voice

English questions are read aloud by Cloudflare's Deepgram Aura 2 voice, through the same token and
account as the AI. It uses about 2,700 of the 10,000 free daily Workers AI units per 1,000 characters,
so a 4-question interview costs roughly 1,500 units for the voice. Set `TTS_MODEL=@cf/deepgram/aura-1`
to halve that, or `off` to use only the browser's voice. Cloudflare has no Arabic voice yet, so Arabic,
Turkish and French questions use the most natural voice the candidate's browser has. When the free
daily units run out, the server pauses the natural voice for 10 minutes and the browser voice takes over.

The free plan includes $5 of usage a month. The service sleeps after a few minutes without
traffic and wakes on the next request. The backend uses about 85 MB of memory in testing.

Other hosts work the same way with this Dockerfile, for example a Render web service
(root directory `backend`, Docker runtime), though Render asks for card verification.

### AI provider options

The backend calls any OpenAI-compatible chat completions endpoint.

- **Cloudflare Workers AI** (free daily allowance):
  - `HF_API_URL=https://api.cloudflare.com/client/v4/accounts/<ACCOUNT_ID>/ai/v1/chat/completions`
  - `HF_API_KEY=<Cloudflare API token with Workers AI permission>`
  - `HF_MODEL_NAME=@cf/meta/llama-3.3-70b-instruct-fp8-fast`
  - If Cloudflare retires that model, the server retries once with
    `@cf/mistralai/mistral-small-3.1-24b-instruct` and logs a reminder to update `HF_MODEL_NAME`.
    Set `HF_FALLBACK_MODEL` to choose another fallback, or `none` to turn it off.
- **Hugging Face Inference Providers** (the original setup; needs credits on the account):
  - `HF_API_URL` can be left unset
  - `HF_API_KEY=<Hugging Face token>`
  - `HF_MODEL_NAME=meta-llama/Meta-Llama-3-8B-Instruct`

## 2. Frontend on Cloudflare Pages

1. Workers & Pages > Create > Pages > connect `yaseen369/Recrify`.
2. Framework preset: None. Build command: `cd frontend && npm install && npm run build`.
   Output directory: `frontend/build`.
3. Environment variable: `REACT_APP_API_BASE=https://<service>.up.railway.app` (no trailing slash needed).
   The WebSocket address is derived from it (`wss://.../ws/interview`).
4. After the first deploy, put the Pages address into the backend's `ALLOWED_ORIGINS`.
   Preview links of that site (for example `https://<branch>.recrify.pages.dev`) are allowed automatically.

## Local run

See README.md. Copy `backend/.env.example` to `backend/.env` and `frontend/.env.example` to `frontend/.env` if needed.
