# Deploying Recrify

Recrify runs as two parts:

- **Frontend** (React, `frontend/`): a static site. Suggested host: Cloudflare Pages (free).
- **Backend** (FastAPI + WebSockets, `backend/`): a Docker web service. Suggested host: Render free web service.

No database is needed to run the app. Jobs, applications and the HR view are stored in the
visitor's browser (localStorage). PostgreSQL is only used by `backend/seed_demo_data.py`.

Never commit API keys. Put them only in the host's secret / environment settings.

## 1. Backend on Render

1. New > Web Service > connect the GitHub repo `yaseen369/Recrify`.
2. Root directory: `backend`. Runtime: Docker (uses `backend/Dockerfile`). Instance type: Free.
3. Environment variables:

| Name | Value |
| --- | --- |
| `HF_API_KEY` | API token for the AI provider (secret) |
| `HF_API_URL` | OpenAI-compatible chat completions URL (see below) |
| `HF_MODEL_NAME` | Model name for that provider |
| `ALLOWED_ORIGINS` | Frontend address, e.g. `https://recrify.pages.dev` |
| `MAX_UPLOAD_MB` | Optional, default `5` |

4. Health check path: `/health`. After deploy, opening `https://<service>.onrender.com/health`
   should show `{"status":"ok", ..., "ai_configured": true}`.

The free instance sleeps after 15 minutes without traffic and takes about a minute to wake up.

### AI provider options

The backend calls any OpenAI-compatible chat completions endpoint.

- **Cloudflare Workers AI** (free daily allowance):
  - `HF_API_URL=https://api.cloudflare.com/client/v4/accounts/<ACCOUNT_ID>/ai/v1/chat/completions`
  - `HF_API_KEY=<Cloudflare API token with Workers AI permission>`
  - `HF_MODEL_NAME=@cf/meta/llama-3.1-8b-instruct`
- **Hugging Face Inference Providers** (the original setup; needs credits on the account):
  - `HF_API_URL` can be left unset
  - `HF_API_KEY=<Hugging Face token>`
  - `HF_MODEL_NAME=meta-llama/Meta-Llama-3-8B-Instruct`

## 2. Frontend on Cloudflare Pages

1. Workers & Pages > Create > Pages > connect `yaseen369/Recrify`.
2. Framework preset: Create React App. Root directory: `frontend`.
   Build command: `npm run build`. Output directory: `build`.
3. Environment variable: `REACT_APP_API_BASE=https://<service>.onrender.com` (no trailing slash needed).
   The WebSocket address is derived from it (`wss://.../ws/interview`).
4. After the first deploy, put the Pages address into the backend's `ALLOWED_ORIGINS`.

## Local run

See README.md. Copy `backend/.env.example` to `backend/.env` and `frontend/.env.example` to `frontend/.env` if needed.
