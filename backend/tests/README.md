# Server tests

These run the real server against a stand-in AI and voice service (`mock_ai.py`), so no AI quota is used.

```bash
cd backend/tests
uvicorn mock_ai:app --port 8101 &
cd ..
HF_API_KEY=test-key HF_MODEL_NAME=@cf/meta/llama-3.3-70b-instruct-fp8-fast \
HF_API_URL=http://127.0.0.1:8101/client/v4/accounts/0123456789abcdef0123456789abcdef/ai/v1/chat/completions \
TTS_API_BASE=http://127.0.0.1:8101 ALLOWED_ORIGINS=https://recrify.pages.dev AUTH_SECRET=local-test-secret-123456 \
HF_FALLBACK_MODEL=@cf/mistralai/mistral-small-3.1-24b-instruct \
SQLITE_PATH=/tmp/recrify_test.db uvicorn main:app --port 8102 > server.log 2>&1 &
cd tests
python api_test.py http://127.0.0.1:8102 http://127.0.0.1:8101 <silent.webm> <cv.pdf>
python compat_test.py <silent.webm>
# with ADMIN_TOKEN=admin-key-0123456789abcdef set on a fresh server:
python messages_test.py http://127.0.0.1:8102
SERVER_LOG=../server.log python json_test.py http://127.0.0.1:8102 http://127.0.0.1:8101 <cv.pdf>
# with BREVO_API_KEY=test-brevo-key MAIL_FROM_EMAIL=noreply@example.com BREVO_API_URL=http://127.0.0.1:8101/v3/smtp/email
# and ALLOWED_ORIGINS=http://localhost:8200 set on the server:
python reset_test.py http://127.0.0.1:8102 http://127.0.0.1:8101
# on a server without those email settings:
python reset_test.py http://127.0.0.1:8102 http://127.0.0.1:8101 nomail
python tools_test.py http://127.0.0.1:8102 <cv.pdf>
```

`api_test.py` needs a short silent `.webm` recording and a small PDF resume as its last two arguments.
Set `DATABASE_URL` instead of `SQLITE_PATH` to run the same checks against PostgreSQL.
`json_test.py` makes the stand-in AI send badly formed replies (wrapped in text, cut off, Arabic, refused JSON mode, a model that keeps failing) and checks that the resume review still comes back or fails with a clear message.
`reset_test.py` covers Forgot password: the email (sent to the stand-in email service), where its link points, the 30-minute one-time link, and that old sign-ins stop working after a reset.
`tools_test.py` covers the recruiter tools: key requirements and must-haves in the resume score, the same CV scored twice, interview questions, uploading CVs to a role (contact details, repeats, other companies), reading scanned PDFs and photos (needs Tesseract with English and Arabic), and the Excel export.
`messages_test.py` covers the Contact, complaint and feedback messages: who receives each one, the company inbox, the admin inbox and its key, spam and rate limits.
