"""Email confirmation, company-name warning, team accounts, hiring stages and applicant emails,
anti-bot fields, the AI job post writer, problem reports and usage counts.

Run against a server that uses the stand-in AI and email service (mock_ai.py on port 8101), started with
REQUIRE_EMAIL_CONFIRM=1, ALERT_EMAIL=owner@example.com, ADMIN_TOKEN=admin-key-0123456789abcdef and the Brevo test settings:

    python team_test.py http://127.0.0.1:8102 http://127.0.0.1:8101 <cv.pdf>
"""
import asyncio
import json
import re
import sys
import time
import uuid

import httpx

B, M, PDF = sys.argv[1], sys.argv[2], sys.argv[3]
ok, bad = [], []


def check(name, cond, info=""):
    (ok if cond else bad).append(name)
    print(("PASS " if cond else "FAIL ") + name, "" if cond else str(info)[:600])


c = httpx.Client(base_url=B, timeout=120)
mock = httpx.Client(base_url=M, timeout=30)
run = uuid.uuid4().hex[:6]
ip = lambda: {"X-Real-IP": f"10.77.{uuid.uuid4().int % 250}.{uuid.uuid4().int % 250}", "Origin": "http://localhost:8200"}
ADMIN = {"X-Admin-Token": "admin-key-0123456789abcdef"}


def mails_to(addr):
    return [m for m in mock.get("/mail").json() if any(t["email"] == addr for t in m["to"])]


def wait_mail(addr, n=1, timeout=8):
    end = time.time() + timeout
    while time.time() < end:
        got = mails_to(addr)
        if len(got) >= n:
            return got
        time.sleep(0.25)
    return mails_to(addr)


def link_in(mail, part):
    m = re.search(r"(https?://[^\s/]+/#/" + part + r"/[^\s\"<]+)", mail["textContent"])
    return m.group(1) if m else ""


health = c.get("/health").json()
check("health says email confirmation is on", health.get("email_confirmation") is True, health)
check("health says error alerts are on", health.get("error_alerts") is True, health)

# ---------- sign-up: name warning, anti-bot field, email confirmation ----------
NAME = f"Nile Tech {run}"
check("a new company name is free", c.get("/api/auth/name-check", params={"name": NAME}, headers=ip()).json() == {"taken": False})
r = c.post("/api/auth/signup", headers=ip(), json={"company_name": NAME, "email": f"owner{run}@x.example", "password": "longenough1", "website": "http://spam"})
check("a sign-up with the hidden field filled in is refused", r.status_code == 400, r.text)
OWNER = f"owner{run}@x.example"
r = c.post("/api/auth/signup", headers=ip(), json={"company_name": NAME, "email": OWNER, "password": "longenough1"})
j = r.json()
check("sign-up works and says a confirmation email went out", r.status_code == 200 and j["verificationSent"] is True and j["company"]["emailVerified"] is False, j)
check("the owner is marked as the owner", j["company"]["you"]["kind"] == "owner")
TOKEN = j["token"]
auth = {"Authorization": f"Bearer {TOKEN}"}
SLUG = j["company"]["slug"]
check("the same name now shows as taken (any case)", c.get("/api/auth/name-check", params={"name": NAME.upper()}, headers=ip()).json() == {"taken": True})
verify_mail = wait_mail(OWNER)
check("the confirmation email arrives", len(verify_mail) == 1 and "Confirm" in verify_mail[0]["subject"], verify_mail)
vlink = link_in(verify_mail[0], "verify") if verify_mail else ""
check("its link points to the site's confirm page", bool(vlink), verify_mail)

REQ = "Location: Cairo\n\nRequirements:\n- Python and FastAPI\n- SQL databases\n- Arabic and English"
job = c.post("/api/jobs", headers=auth, json={"title": "Backend Developer", "requirements": REQ, "questionCount": 2, "weightResume": 0.6}).json()["job"]
board = c.get("/api/public/jobs").json()["jobs"]
check("an unconfirmed company's role is not on the job board", all(x["id"] != job["id"] for x in board))
check("its careers page shows no roles yet", c.get(f"/api/public/companies/{SLUG}").json()["jobs"] == [])
check("its role page isn't available yet", c.get(f"/api/public/companies/{SLUG}/jobs/{job['id']}").status_code == 404)
r = c.post("/api/me/verify/resend", headers={**auth, **ip()})
check("the owner can ask for the email again", r.status_code == 200 and r.json()["sent"] is True, r.text)
check("a second email arrives", len(wait_mail(OWNER, 2)) == 2)
check("a made-up confirm link is refused", c.post("/api/auth/verify", json={"token": "nope"}).status_code == 400)
r = c.post("/api/auth/verify", json={"token": vlink.rsplit("/", 1)[-1]})
check("the link from the email confirms the account", r.status_code == 200 and r.json()["verified"] is True, r.text)
check("now the role is on the job board", any(x["id"] == job["id"] for x in c.get("/api/public/jobs").json()["jobs"]))
check("and on the careers page", len(c.get(f"/api/public/companies/{SLUG}").json()["jobs"]) == 1)
check("the workspace says the email is confirmed", c.get("/api/workspace", headers=auth).json()["company"]["emailVerified"] is True)
r = c.post("/api/me/verify/resend", headers={**auth, **ip()})
check("asking again after confirming sends nothing", r.json().get("verified") is True)

# ---------- team accounts ----------
COLL = f"sara{run}@x.example"
r = c.post("/api/team/invite", headers=auth, json={"email": OWNER, "language": "en"})
check("inviting an email that already has an account is refused", r.status_code == 409, r.text)
r = c.post("/api/team/invite", headers=auth, json={"email": COLL, "language": "ar"})
check("the owner invites a colleague by email", r.status_code == 200 and r.json()["sent"] is True and r.json()["link"] is None, r.text)
inv = wait_mail(COLL)
check("the invite email arrives, in Arabic", len(inv) == 1 and "دعوة" in inv[0]["subject"], inv)
ilink = link_in(inv[0], "join") if inv else ""
itoken = ilink.rsplit("/", 1)[-1]
info = c.get(f"/api/auth/invite/{itoken}").json()
check("the invite page knows the company and the email", info.get("companyName") == NAME and info.get("email") == COLL, info)
r = c.post("/api/auth/accept-invite", headers=ip(), json={"token": itoken, "name": "Sara Ali", "password": "short"})
check("a short password is refused", r.status_code == 422)
r = c.post("/api/auth/accept-invite", headers=ip(), json={"token": itoken, "name": "Sara Ali", "password": "colleague-pass1"})
mj = r.json()
check("the colleague joins and is signed in as a member", r.status_code == 200 and mj["company"]["you"]["kind"] == "member" and mj["company"]["you"]["name"] == "Sara Ali", mj)
r = c.post("/api/auth/accept-invite", headers=ip(), json={"token": itoken, "name": "Sara Ali", "password": "colleague-pass1"})
check("the same invite can't be used twice", r.status_code == 409, r.text)
MAUTH = {"Authorization": f"Bearer {mj['token']}"}
ws = c.get("/api/workspace", headers=MAUTH).json()
check("the colleague sees the same roles", [x["id"] for x in ws["jobs"]] == [job["id"]])
check("the team list shows the colleague", [x["email"] for x in ws["team"]] == [COLL])
r = c.post("/api/auth/login", headers=ip(), json={"email": COLL, "password": "colleague-pass1"})
check("the colleague signs in with their own email and password", r.status_code == 200 and r.json()["company"]["you"]["kind"] == "member", r.text)
r = c.post("/api/auth/login", headers=ip(), json={"email": COLL, "password": "wrong-password"})
check("a wrong password for a member is refused", r.status_code == 401)
check("a member can't change the company details", c.patch("/api/me", headers=MAUTH, json={"name": "Hacked"}).status_code == 403)
check("a member can't delete the company", c.post("/api/me/delete", headers=MAUTH, json={"password": "colleague-pass1"}).status_code == 403)
check("a member can't invite people", c.post("/api/team/invite", headers=MAUTH, json={"email": f"x{run}@x.example"}).status_code == 403)
r = c.post("/api/jobs", headers=MAUTH, json={"title": "Data Analyst", "requirements": REQ, "questionCount": 2, "weightResume": 0.6})
check("a member can post a role", r.status_code == 200, r.text)
JOB2 = r.json()["job"]["id"]
r = c.post("/api/me/password", headers=MAUTH, json={"current": "colleague-pass1", "new": "colleague-pass2"})
check("a member changes their own password", r.status_code == 200 and r.json()["company"]["you"]["kind"] == "member", r.text)
check("the old member session stops working", c.get("/api/workspace", headers=MAUTH).status_code == 401)
MAUTH = {"Authorization": f"Bearer {r.json()['token']}"}
check("the owner's session is unaffected", c.get("/api/workspace", headers=auth).status_code == 200)
r = c.post("/api/auth/forgot", headers=ip(), json={"email": COLL, "language": "en"})
check("a member can ask for a reset link", r.status_code == 200, r.text)
rm = [m for m in wait_mail(COLL, 2) if "Reset" in m["subject"]]
rlink = link_in(rm[0], "reset") if rm else ""
r = c.post("/api/auth/reset", headers=ip(), json={"token": rlink.rsplit("/", 1)[-1], "password": "colleague-pass3"})
check("the reset link sets the member's password", r.status_code == 200 and r.json()["company"]["you"]["kind"] == "member", r.text)
check("and they can sign in with it", c.post("/api/auth/login", headers=ip(), json={"email": COLL, "password": "colleague-pass3"}).status_code == 200)
check("the owner's password still works", c.post("/api/auth/login", headers=ip(), json={"email": OWNER, "password": "longenough1"}).status_code == 200)
MAUTH = {"Authorization": f"Bearer {r.json()['token']}"}
r = c.post("/api/team/invite", headers=auth, json={"email": f"omar{run}@x.example"})
other = c.post("/api/auth/accept-invite", headers=ip(), json={"token": link_in(wait_mail(f"omar{run}@x.example")[0], "join").rsplit("/", 1)[-1], "name": "Omar", "password": "omar-pass-123"}).json()
OMAUTH = {"Authorization": f"Bearer {other['token']}"}
mem_ids = {m["email"]: m["id"] for m in c.get("/api/team", headers=auth).json()["team"]}
check("a member can't remove someone else", c.delete(f"/api/team/{mem_ids[COLL]}", headers=OMAUTH).status_code == 403)
check("a member can leave the team themselves", c.delete(f"/api/team/{mem_ids[f'omar{run}@x.example']}", headers=OMAUTH).status_code == 200)
check("after leaving, their session stops working", c.get("/api/workspace", headers=OMAUTH).status_code == 401)

# ---------- applicants: received email, stages, stage emails ----------
CV = f"Mona Hassan\nmona{run}@example.com\nBackend developer. Python, FastAPI, PostgreSQL, SQL.\n"
r = c.post("/upload_resume", headers=ip(), data={"job_role": "Backend Developer", "job_description": REQ, "language": "en-US"},
           files={"file": ("cv.txt", CV.encode())})
rt, text = r.json()["resume_token"], r.json()["extracted_resume_text"]


async def interview():
    import websockets
    async with websockets.connect(B.replace("http", "ws") + "/ws/interview", max_size=None) as w:
        await w.send(json.dumps({"type": "start_interview", "data": {"jobRole": "Backend Developer", "language": "en-US",
            "jobDescription": REQ, "resumeContent": text, "questionCount": 2, "voice": False}}))
        token = None
        while True:
            m = json.loads(await asyncio.wait_for(w.recv(), 30))
            if m["type"] in ("interview_complete", "error"):
                return token
            if m["type"] == "result":
                token = m["data"].get("token")
            if m["type"] == "question" or (m["type"] == "feedback" and m.get("next_question")):
                await w.send(json.dumps({"type": "text_answer", "data": {"answer": "I built APIs with FastAPI and PostgreSQL."}}))

it = asyncio.run(interview())
APPLICANT = f"mona{run}@example.com"
body = {"name": "Mona Hassan", "email": APPLICANT, "consent": True, "resumeToken": rt, "interviewToken": it, "language": "ar-SA"}
r = c.post(f"/api/public/companies/{SLUG}/jobs/{job['id']}/applications", headers=ip(), json={**body, "website": "spam"})
check("an application with the hidden field filled in is refused", r.status_code == 400, r.text)
r = c.post(f"/api/public/companies/{SLUG}/jobs/{job['id']}/applications", headers=ip(), json=body)
check("a real application is accepted", r.status_code == 200, r.text)
code = r.json()["publicCode"]
got = wait_mail(APPLICANT)
check("the applicant gets a 'we received it' email in their language", len(got) == 1 and "استلمنا" in got[0]["subject"] and code in got[0]["textContent"], got)
check("it links to their status page", link_in(got[0], "status").endswith(code) if got else False)
app_id = next(a["id"] for a in c.get("/api/workspace", headers=auth).json()["applications"] if a["publicCode"] == code)
for stage, public in (("shortlisted", "in_progress"), ("interview", "in_progress"), ("offer", "in_progress")):
    r = c.patch(f"/api/applications/{app_id}", headers=MAUTH, json={"status": stage})
    check(f"moving to {stage} works (as a team member) and emails the applicant", r.status_code == 200 and r.json()["emailed"] is True, r.text)
    check(f"the applicant's status page shows {public} at {stage}", c.get(f"/api/public/applications/{code}", headers=ip()).json()["status"] == public)
check("an unknown stage is refused", c.patch(f"/api/applications/{app_id}", headers=auth, json={"status": "maybe"}).status_code == 400)
got = wait_mail(APPLICANT, 4)
check("three stage emails arrived, in Arabic", len(got) == 4 and all("Recrify" in m["textContent"] for m in got) and "المقابلة" in got[2]["subject"], [m["subject"] for m in got])
r = c.patch(f"/api/applications/{app_id}", headers=auth, json={"notes": "Call Sunday"})
check("saving a note sends no email", r.json()["emailed"] is False)
r = c.patch(f"/api/applications/{app_id}", headers=auth, json={"status": "offer"})
check("setting the same stage again sends no email", r.json()["emailed"] is False)
r = c.patch("/api/me", headers=auth, json={"notifyCandidates": False})
check("the owner can turn candidate emails off", r.status_code == 200 and r.json()["company"]["notifyCandidates"] is False, r.text)
r = c.patch(f"/api/applications/{app_id}", headers=auth, json={"status": "hired"})
check("with emails off, a stage change sends nothing", r.json()["emailed"] is False)
SECOND = f"mona2{run}@example.com"
r = c.post(f"/api/public/companies/{SLUG}/jobs/{job['id']}/applications", headers=ip(), json={**body, "email": SECOND})
check("with emails off, a new application is still accepted", r.status_code == 200, r.text)
time.sleep(1)
check("and no 'we received it' email goes out", mails_to(SECOND) == [])
c.patch("/api/me", headers=auth, json={"notifyCandidates": True})
up = c.post(f"/api/jobs/{job['id']}/cvs", headers=auth, data={"language": "en-US"},
            files={"file": ("cv.txt", f"Ali Omar\nali{run}@example.com\nPython developer.\n".encode())}).json()["application"]
r = c.patch(f"/api/applications/{up['id']}", headers=auth, json={"status": "rejected"})
check("a CV the company uploaded never gets emails", r.json()["emailed"] is False)
time.sleep(1)
check("so nothing reached that person", mails_to(f"ali{run}@example.com") == [])

# ---------- AI job post writer ----------
r = c.post("/api/jobs/draft", json={"notes": "accountant, riyadh, 3 years, excel and SAP", "language": "en-US"})
check("the job post writer needs a signed-in company", r.status_code == 401)
r = c.post("/api/jobs/draft", headers=MAUTH, json={"notes": "accountant, riyadh, 3 years, excel and SAP", "language": "en-US"})
d = r.json()
check("it writes a title and a full post", r.status_code == 200 and d["title"] == "Senior Accountant" and "Requirements:\n- 3+ years in accounting" in d["requirements"], d)
check("the post has the usual sections", all(h in d["requirements"] for h in ("Location: Riyadh", "About the role:", "Responsibilities:", "Nice to have:")), d["requirements"])
check("key requirements are filled in, with the must-haves marked", [x["text"] for x in d["criteria"]] == ["3+ years in accounting", "Advanced Excel", "SAP experience", "Arabic and English"]
      and [x["mustHave"] for x in d["criteria"]] == [True, True, False, False], d["criteria"])
r = c.post("/api/jobs", headers=auth, json={"title": d["title"], "requirements": d["requirements"], "criteria": d["criteria"]})
check("the written post can be saved as a role as it is", r.status_code == 200, r.text)
r = c.post("/api/jobs/draft", headers=auth, json={"notes": "محاسب في الرياض خبرة 3 سنوات", "language": "ar-SA"})
check("it writes in Arabic too, with Arabic headings", r.status_code == 200 and r.json()["title"] == "محاسب أول" and "المتطلبات:" in r.json()["requirements"], r.text)
check("notes that are too short are refused", c.post("/api/jobs/draft", headers=auth, json={"notes": "dev"}).status_code == 422)

# ---------- problems and usage ----------
r = c.post("/api/client-errors", headers=ip(), json={"message": f"TypeError: x is undefined {run}", "where": "#/hr/candidates/job_abcdefghijklmnopqrstu"})
check("the site can report a page that crashed", r.status_code == 200)
time.sleep(1)
probs = c.get("/api/admin/problems", headers=ADMIN).json()
mine = [p for p in probs["problems"] if run in p["message"]]
check("it shows on the admin page, with long ids hidden", len(mine) == 1 and "abcdefghijklmnop" not in mine[0]["where"], mine)
alert = wait_mail("owner@example.com", 1)
check("an alert email goes to ALERT_EMAIL", any(run in m["textContent"] for m in alert), [m["subject"] for m in alert])
before = len(mails_to("owner@example.com"))
c.post("/api/client-errors", headers=ip(), json={"message": f"TypeError: x is undefined {run}", "where": "#/hr"})
time.sleep(1)
check("the same problem again doesn't send a second alert within 15 minutes", len(mails_to("owner@example.com")) == before)
check("but it is counted", next(p for p in c.get("/api/admin/problems", headers=ADMIN).json()["problems"] if run in p["message"])["count"] == 2)
check("the admin pages need the admin key", c.get("/api/admin/problems").status_code in (401, 422) and c.get("/api/admin/usage").status_code in (401, 422))
u = c.get("/api/admin/usage", headers=ADMIN).json()
check("usage counts AI calls, CVs, interviews and applications today", all(u["usage"].get(k, {}).get("today", 0) >= 1 for k in ("ai_calls", "cvs_scored", "interviews", "applications")), u)
check("usage shows the daily AI allowance", u["aiDailyLimit"] >= 1)

print(f"{len(ok)} passed, {len(bad)} failed")
sys.exit(1 if bad else 0)
