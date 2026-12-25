# Recrify: AI Hiring Tool

Recrify helps HR teams screen candidates faster. It scores resumes against a job's requirements with an LLM, runs a live AI interview with each candidate, and ranks everyone by a weighted final score.

Graduation project, B.Sc. Software Engineering, Near East University (2026). Supervisor: Prof. Dr. Fadi Al-Turjman.

🔗 **Live app:** https://recrify.pages.dev (site on Cloudflare Pages, API on Railway, AI on Cloudflare Workers AI)

| Candidate portal | HR dashboard |
| --- | --- |
| ![Candidate portal](docs/candidate-portal.png) | ![HR dashboard](docs/hr-dashboard.png) |

## Features

**For companies**
- Sign up and post a first role in about two minutes, starting from ready-made role descriptions (English and Arabic)
- A public careers page per company (`#/c/<company>`) to share on LinkedIn, WhatsApp or a website
- Candidates ranked by a weighted final score, with the reasons: which requirements the resume meets and the evidence for each, plus a score and a reason for every interview answer
- Key requirements per role, each marked as a must-have or weighted ×2/×3; a missing must-have caps the resume score
- 3 to 5 interview questions for each candidate, based on the gaps in their CV; the AI interview asks about those gaps too
- Upload CVs you already have (up to 100 at a time, scored a few at a time), including scanned or photographed CVs read with text recognition
- Hiring stages (New, Shortlisted, Interview, Offer, Hired, Rejected) on a board you can drag cards across, or as a ranked list
- Applicants get an email when they apply and when they move stage, in the language they applied in (can be turned off)
- Team accounts: invite colleagues by email; they see the same roles and candidates, the owner keeps the account settings
- An AI job post writer: a few notes become a full post with its key requirements, ready to edit
- Share a role on LinkedIn or WhatsApp with a proper link preview (title and company)
- Email confirmation at sign-up and a warning when a company name already has an account
- Keep private notes and send ready-made email or WhatsApp messages in the candidate's language
- Open and close roles, export the ranking to Excel (.xlsx) or CSV, download Word reports, and keep a sourcing pipeline
- Accounts and data stored in PostgreSQL, so the whole team sees the same candidates on every device
- A demo workspace that runs in the browser without an account, filled with 20 sample roles (English and Arabic) and 140 made-up applicants

**For candidates**
- A public job board (`#/jobs`) with every open role from every company, with search and filters for location, company and language
- Apply from any phone in Arabic or English, with a resume in Arabic or English (PDF, DOCX, TXT, or a photo or scan)
- A short AI interview: type or speak on any question, with questions read aloud by a natural voice
- A reference code to check where the application stands at any time

**Fairness and privacy**
- The AI is told to ignore name, gender, age, nationality, religion and other personal details
- Candidates agree before applying; recruiters make every decision
- Scores are signed by the server, so a candidate can't change them in the browser
- Limits on sign-ups, applications and AI use, a hidden anti-bot field on forms, and a daily cap on AI requests

**For the site owner**
- `#/admin` (opens with `ADMIN_TOKEN`): the Contact inbox, a list of server and site errors, and usage counts, with a note on Railway's plans
- Optional error alerts by email (`ALERT_EMAIL`), sent the first time each new problem happens

## Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | React, Arabic and English interface with right-to-left layout |
| Backend | Python, FastAPI, WebSockets |
| Database | PostgreSQL with SQLAlchemy (SQLite for local runs) |
| AI | Any OpenAI-compatible chat API (Cloudflare Workers AI Llama 3.3 in production) |
| Voice | Cloudflare Workers AI Deepgram Aura for questions; SpeechRecognition and pydub for spoken answers |
| Documents | PyPDF2 and PyMuPDF for resume parsing, Tesseract OCR (English and Arabic) for scans, python-docx for reports, openpyxl for Excel |

## How it works

1. The candidate uploads a resume. The backend extracts the text and asks the LLM to compare it with the role, requirement by requirement, with evidence from the resume. The result is signed by the server.
2. The interview runs on `/ws/interview`. The backend asks questions about the resume and the role, scores each answer from 0 to 100 with a reason, and closes with a summary for the hiring team.
3. Final score = resume score × resume weight + interview score × interview weight, using the weights the company set for the role. The server checks the signatures and calculates it.
4. The company reviews the ranked list, decides, and exports reports.

## Run it locally

Requirements: Python 3.10+, Node.js 18+.

**1. Backend**

Copy `backend/.env.example` to `backend/.env` and fill in the AI settings. Without `DATABASE_URL`, a local SQLite file is used.

```bash
cd backend
python -m venv venv
venv\Scripts\activate        # Windows (macOS/Linux: source venv/bin/activate)
pip install -r requirements.txt
uvicorn main:app --reload    # http://127.0.0.1:8000
```

**2. Frontend**

```bash
cd frontend
npm install
npm start                    # http://localhost:3000
```

Deployment steps are in [DEPLOY.md](DEPLOY.md).

## Testing

- Frontend: `npm test` runs 79 tests that click through the main page and job board, the careers site, the application and interview, company sign-up and email confirmation, candidate review and hiring stages, teams, the AI job writer, sharing, the admin page and the Arabic interface.
- Backend: API checks for accounts, roles, signed scores, data separation between companies, rate limits, teams, emails and password reset, run against PostgreSQL and SQLite (`backend/tests`), plus full end-to-end runs of the production build against the real server.
- Share links: `node scripts/test-share-function.mjs <api>` checks the link preview function against a running server.

## License

MIT. See [LICENSE](LICENSE).

## Author

Yaseen Abdelrhman · [GitHub](https://github.com/yaseen369) · [LinkedIn](https://www.linkedin.com/in/yaseen-abdelrhman-905aaa253)
