# Deploying Recrify

Recrify runs as two parts:

- **Frontend** (React, `frontend/`): a static site. Suggested host: Cloudflare Pages (free).
- **Backend** (FastAPI + WebSockets, `backend/`): a Docker web service. Suggested host: Railway free plan (no card needed).

No database is needed to run the app. Jobs, applications and the HR view are stored in the
visitor's browser (localStorage). PostgreSQL is only used by `backend/seed_demo_data.py`.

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

Railway sets `PORT` itself; the Dockerfile uses it.

5. After deploy, opening `https://<service>.up.railway.app/health` should show
   `{"status":"ok", ..., "ai_configured": true}`. If `ai_configured` is false, `ai_url_problem`
   says what to fix. Stray quotes or spaces around variable values are ignored.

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
2. Framework preset: Create React App. Root directory: `frontend`.
   Build command: `npm run build`. Output directory: `build`.
3. Environment variable: `REACT_APP_API_BASE=https://<service>.up.railway.app` (no trailing slash needed).
   The WebSocket address is derived from it (`wss://.../ws/interview`).
4. After the first deploy, put the Pages address into the backend's `ALLOWED_ORIGINS`.
   Preview links of that site (for example `https://<branch>.recrify.pages.dev`) are allowed automatically.

## Local run

See README.md. Copy `backend/.env.example` to `backend/.env` and `frontend/.env.example` to `frontend/.env` if needed.
