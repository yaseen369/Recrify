"""A candidate deletes their own application; a company deletes its account.

    python account_test.py http://127.0.0.1:8102 <cv.pdf>
"""
import sys
import uuid

import httpx

B, PDF = sys.argv[1], sys.argv[2]
ok, bad = [], []


def check(name, cond, info=""):
    (ok if cond else bad).append(name)
    print(("PASS " if cond else "FAIL ") + name, "" if cond else str(info)[:400])


c = httpx.Client(base_url=B, timeout=60)
run = uuid.uuid4().hex[:6]
ip = lambda n: {"X-Real-IP": f"10.55.{n}.{uuid.uuid4().int % 250}"}
r = c.post("/api/auth/signup", headers=ip(1), json={"company_name": f"Delete Co {run}", "email": f"del{run}@x.example", "password": "longenough1"})
TOKEN, SLUG = r.json()["token"], r.json()["company"]["slug"]
auth = {"Authorization": f"Bearer {TOKEN}"}
JOB = c.post("/api/jobs", headers=auth, json={"title": "Backend Developer", "requirements": "Location: Cairo\n\nRequirements:\n- Python and FastAPI\n- SQL databases", "questionCount": 3, "weightResume": 0.6}).json()["job"]

# A real application through the API (resume, then interview tokens are needed), done the way the site does it.
form = {"job_role": JOB["title"], "language": "en-US", "job_description": JOB["requirements"]}
up = c.post("/upload_resume", data=form, files={"file": ("cv.pdf", open(PDF, "rb").read())}).json()
import asyncio, json, websockets


async def interview():
    async with websockets.connect(B.replace("http", "ws") + "/ws/interview", max_size=None) as ws:
        await ws.send(json.dumps({"type": "start_interview", "data": {"jobRole": JOB["title"], "language": "en-US",
            "jobDescription": JOB["requirements"], "resumeContent": up["extracted_resume_text"], "questionCount": 3, "voice": False}}))
        token = None
        while True:
            m = json.loads(await asyncio.wait_for(ws.recv(), 30))
            if m["type"] in ("interview_complete", "error"):
                return token
            if m["type"] == "result":
                token = m["data"].get("token")
            if m["type"] == "question" or (m["type"] == "feedback" and m.get("next_question")):
                await ws.send(json.dumps({"type": "text_answer", "data": {"answer": "I built REST APIs with FastAPI and PostgreSQL for three years."}}))

ITOK = asyncio.run(interview())
r = c.post(f"/api/public/companies/{SLUG}/jobs/{JOB['id']}/applications", headers=ip(2), json={
    "name": "Mona Hassan", "email": "Mona.Del@example.com", "phone": "", "language": "en-US", "consent": True,
    "resumeToken": up["resume_token"], "interviewToken": ITOK})
check("setup: application saved", r.status_code == 200 and r.json().get("publicCode"), r.text)
CODE = r.json().get("publicCode", "")
check("status page finds it", c.get(f"/api/public/applications/{CODE}", headers=ip(3)).status_code == 200)

# deleting needs the right email, not only the reference
r = c.post(f"/api/public/applications/{CODE}/delete", headers=ip(4), json={"email": "someone.else@example.com"})
check("wrong email: refused (404), nothing deleted", r.status_code == 404 and c.get(f"/api/public/applications/{CODE}", headers=ip(5)).status_code == 200, r.text)
check("bad email: refused (404)", c.post(f"/api/public/applications/{CODE}/delete", headers=ip(4), json={"email": "nope"}).status_code == 404)
check("bad reference: refused (404)", c.post("/api/public/applications/x!y/delete", headers=ip(4), json={"email": "mona.del@example.com"}).status_code == 404)
r = c.post(f"/api/public/applications/{CODE}/delete", headers=ip(6), json={"email": "  MONA.DEL@example.com "})
check("right email (any capitals): deleted", r.status_code == 200 and r.json().get("deleted") is True, r.text)
check("status page no longer finds it", c.get(f"/api/public/applications/{CODE}", headers=ip(7)).status_code == 404)
check("gone from the company's workspace too", c.get("/api/workspace", headers=auth).json()["applications"] == [])
check("deleting again: 404", c.post(f"/api/public/applications/{CODE}/delete", headers=ip(8), json={"email": "mona.del@example.com"}).status_code == 404)
fixed = {"X-Real-IP": "10.56.0.1"}
codes = [c.post("/api/public/applications/abcdefabcdef/delete", headers=fixed, json={"email": "a@example.com"}).status_code for _ in range(11)]
check("limit: the 11th delete try in an hour from one network is refused (429)", codes[:10] == [404] * 10 and codes[10] == 429, codes)

# company account: sign out is in the browser; deleting the account needs the password
check("delete account: wrong password refused", c.post("/api/me/delete", headers=auth, json={"password": "wrong"}).status_code == 400)
check("delete account: works with the password", c.post("/api/me/delete", headers=auth, json={"password": "longenough1"}).status_code == 200)
check("deleted account: sign-in no longer works", c.post("/api/auth/login", headers=ip(9), json={"email": f"del{run}@x.example", "password": "longenough1"}).status_code == 401)
check("deleted account: careers page gone", c.get(f"/api/public/companies/{SLUG}").status_code == 404)

print(f"\n{len(ok)} passed, {len(bad)} failed")
sys.exit(1 if bad else 0)
