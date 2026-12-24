# Recrify: AI Hiring Tool

Recrify helps HR teams screen candidates faster. It scores resumes against a job's requirements with an LLM, runs a live AI interview with each candidate, and ranks everyone by a weighted final score.

Graduation project, B.Sc. Software Engineering, Near East University (2026). Supervisor: Prof. Dr. Fadi Al-Turjman.

🔗 **Live app:** https://recrify.pages.dev (site on Cloudflare Pages, API on Railway, AI on Cloudflare Workers AI)

| Candidate portal | HR dashboard |
| --- | --- |
| ![Candidate portal](docs/candidate-portal.png) | ![HR dashboard](docs/hr-dashboard.png) |

## Features

**For candidates**
- Pick a job and read its requirements
- Upload a resume (PDF, DOCX or TXT) and get an ATS-style evaluation: match score, strengths, gaps and missing keywords
- Take a live AI interview over WebSockets, answering by text or voice, with feedback on each answer and a final summary

**For HR**
- Create jobs with a description, question count, time limit and resume/interview scoring weights
- Rank candidates by weighted final score and shortlist the top N
- Download a DOCX evaluation report per candidate (scores, ATS details, interview Q&A and feedback)
- Load demo data (3 jobs, 20 applicants) to try the ranking and reports

## Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | React |
| Backend | Python, FastAPI, WebSockets |
| Database | PostgreSQL with SQLAlchemy |
| AI | Hugging Face Inference API (OpenAI-compatible chat completion) |
| Documents | PyPDF2 for resume parsing, python-docx for reports |
| Voice (optional) | SpeechRecognition, pydub |

## How it works

1. The candidate uploads a resume. The backend extracts the text and asks the LLM for a structured JSON evaluation against the job requirements.
2. The interview runs on `/ws/interview`. The backend keeps per-session state, generates each question, scores the answer and sends feedback, then closes with a summary.
3. Final score = resume score × resume weight + interview score × interview weight, using the weights HR set for the job.
4. HR views the ranked list and exports a DOCX report through `/generate_summary_document`.

## Run it locally

Requirements: Python 3.10+, Node.js 18+, PostgreSQL 14+.

**1. Database**

```sql
CREATE DATABASE ai_interview_db;
```

**2. Backend**

Create `backend/.env`:

```env
HF_API_KEY=your_hugging_face_token
HF_MODEL_NAME=meta-llama/Meta-Llama-3-8B-Instruct
DATABASE_URL=postgresql://postgres:YOUR_PASSWORD@localhost:5432/ai_interview_db
```

```bash
cd backend
python -m venv venv
venv\Scripts\activate        # Windows (macOS/Linux: source venv/bin/activate)
pip install -r requirements.txt
python seed_demo_data.py     # optional demo data
uvicorn main:app --reload    # http://127.0.0.1:8000
```

**3. Frontend**

```bash
cd frontend
npm install
npm start                    # http://localhost:3000
```

The HR login (`hr` / `123456`) is a demo credential for local testing only.

## Testing

Covered by documented functional test cases and a user acceptance checklist, including scoring math, interview question limits, invalid and empty uploads, report contents, WebSocket reconnects and HR shortlisting. Frontend unit tests run with `npm test`.

## Author

Yaseen Abdelrhman · [GitHub](https://github.com/yaseen369) · [LinkedIn](https://www.linkedin.com/in/yaseen-abdelrhman-905aaa253)
