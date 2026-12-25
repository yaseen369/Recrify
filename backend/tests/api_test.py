import asyncio, base64, io, json, sys, time, httpx, websockets, docx
B = sys.argv[1]; MOCK = sys.argv[2]; WEBM = sys.argv[3]; PDF = sys.argv[4]
WS = B.replace("http", "ws") + "/ws/interview"
ok, bad = [], []
def check(name, cond, info=""):
    (ok if cond else bad).append(name); print(("PASS " if cond else "FAIL ") + name, "" if cond else str(info)[:400])
c = httpx.Client(base_url=B, timeout=60)
h = c.get("/health").json()
check("health: ai configured, db ok, sqlite/postgres reported", h["ai_configured"] and h["database_ok"] and h["database"] in ("sqlite", "postgres"), h)
check("health: natural voice on with Cloudflare address", h["natural_voice"] is True and "aura-2-en" in (h["natural_voice_model"] or ""), h)
JOBDESC = "Location: Cairo\n\nRequirements:\n- Python and FastAPI\n- SQL databases\n- AWS is a plus\n" + "x" * 30
RESUME = "Jane Doe\nSoftware engineer. Python, FastAPI, PostgreSQL. Built Recrify."
form = {"job_role": "Backend Developer", "language": "en-US", "job_description": JOBDESC}

# ---- resume review ----
r = c.post("/upload_resume", data=form, files={"file": ("cv.txt", RESUME.encode())})
j = r.json() if r.status_code == 200 else {}
ev = j.get("evaluation", {})
check("upload: AI score '78%' normalised to 78", ev.get("ai_score") == 78, j)
# with no key requirements set, the resume score is half the AI's score and half the share of requirements met
check("upload: resume score blends the AI score with the requirements met (64)", ev.get("match_score") == 64 and ev.get("score_method") == "blend", j)
check("upload: requirements explained (yes/no/partly, junk dropped)", [x["met"] for x in ev.get("requirements", [])] == ["yes", "no", "partly"], ev)
check("upload: summary + strengths + gaps present", ev.get("summary") and ev.get("strengths") and ev.get("weaknesses"), ev)
check("upload: signed resume token returned", isinstance(j.get("resume_token"), str) and "." in j.get("resume_token", ""), j.keys())
RTOK = j.get("resume_token")
calls = httpx.get(MOCK + "/calls").json()["calls"]
check("upload: prompt carries the fairness rule", "Ignore name, gender, age" in calls[-1], calls[-1][:300])
# Arabic resumes
ar = "مريم أحمد\nمهندسة برمجيات. خبرة في Python و FastAPI و PostgreSQL."
for label, data in [("utf-8", ar.encode("utf-8")), ("windows-1256", ar.encode("cp1256")), ("utf-8 with BOM", b"\xef\xbb\xbf" + ar.encode())]:
    r = c.post("/upload_resume", data={**form, "language": "ar-SA"}, files={"file": ("cv.txt", data)})
    check(f"upload: Arabic text file ({label}) read correctly", r.status_code == 200 and "مريم أحمد" in r.json()["extracted_resume_text"], r.text[:200])
d = docx.Document(); d.add_paragraph(ar); buf = io.BytesIO(); d.save(buf)
r = c.post("/upload_resume", data={**form, "language": "ar-SA"}, files={"file": ("cv.docx", buf.getvalue())})
check("upload: Arabic Word file read", r.status_code == 200 and "مهندسة" in r.json()["extracted_resume_text"], r.text[:200])
calls = httpx.get(MOCK + "/calls").json()["calls"]
check("upload: Arabic interview asks the AI to write in Arabic", "Write every text value in Arabic" in calls[-1])
r = c.post("/upload_resume", data=form, files={"file": ("cv.pdf", open(PDF, "rb").read())})
check("upload: PDF still works", r.status_code == 200, r.text[:200])
r = c.post("/upload_resume", data=form, files={"file": ("cv.exe", b"x")}); check("upload: rejects .exe (400)", r.status_code == 400)
r = c.post("/upload_resume", data=form, files={"file": ("cv.txt", b"  ")}); check("upload: rejects empty (400)", r.status_code == 400)
r = c.post("/upload_resume", data=form, files={"file": ("cv.txt", b"a" * (6 * 1024 * 1024))}); check("upload: rejects >5MB (413)", r.status_code == 413)

# ---- interview ----
async def interview(lang="en-US", voice=True, answers=None, qcount=3, resume=RESUME, jobdesc=JOBDESC):
    msgs = []
    async with websockets.connect(WS, max_size=None) as ws:
        await ws.send(json.dumps({"type": "start_interview", "data": {"jobRole": "Backend Developer", "language": lang,
            "jobDescription": jobdesc, "resumeContent": resume, "questionCount": qcount, "voice": voice}}))
        answers = list(answers or [])
        while True:
            m = json.loads(await asyncio.wait_for(ws.recv(), 30)); msgs.append(m)
            if m["type"] == "interview_complete" or m["type"] == "error": break
            asked = m["type"] == "question" or (m["type"] == "feedback" and m.get("next_question"))
            if asked:
                # wait for the audio message if voice is on and natural voice applies
                pass
            if m["type"] == "question_audio" or (asked and not (voice and lang.startswith("en"))):
                await ws.send(json.dumps({"type": "text_answer", "data": {"answer": answers.pop(0) if answers else "No answer submitted before the timer ended."}}))
    return msgs
httpx.post(MOCK + "/reset")
msgs = asyncio.run(interview(answers=["I built a FastAPI service with tests and PostgreSQL for orders.", "I don't know", ""]))
types = [m["type"] for m in msgs]
check("interview: voice_info says natural voice for English", msgs[0] == {"type": "voice_info", "data": {"natural": True}}, msgs[0])
qa = [m for m in msgs if m["type"] == "question_audio"]
check("interview: every question gets natural audio (3)", len(qa) == 3 and all(x["data"]["audio"].startswith("data:audio/mpeg;base64,") for x in qa), [x["data"].get("audio", "")[:30] for x in qa])
tts = httpx.get(MOCK + "/calls").json()["tts"]
check("voice: Aura-2 called with helena voice, mp3, Bearer token", tts and tts[0]["model"] == "@cf/deepgram/aura-2-en" and tts[0]["body"].get("speaker") == "helena" and tts[0]["body"].get("encoding") == "mp3" and tts[0]["auth"] == "Bearer test-key", tts[:1])
res = [m for m in msgs if m["type"] == "result"]
check("interview: result sent before interview_complete", res and types.index("result") < types.index("interview_complete"), types)
R = res[0]["data"] if res else {}
check("interview: per-answer scores 82/35/0 (timeout scores 0)", [a["score"] for a in R.get("answers", [])] == [82, 35, 0], R.get("answers"))
check("interview: score = average 39", R.get("score") == 39, R.get("score"))
check("interview: each answer has a reason", all(a.get("reason") for a in R.get("answers", [])), R.get("answers"))
check("interview: summary sent", any(m["type"] == "summary" and "Overall" in m["data"] for m in msgs))
ITOK = R.get("token")
# no voice in Arabic -> natural False, no question_audio, browser voice
httpx.post(MOCK + "/reset")
msgs = asyncio.run(interview(lang="ar-SA", answers=["بنيت خدمة FastAPI"], qcount=1))
check("interview Arabic: voice_info natural=false (browser voice)", msgs[0]["data"]["natural"] is False and not any(m["type"] == "question_audio" for m in msgs), msgs[:2])
check("interview Arabic: question in Arabic", any(m["type"] == "question" and "حدثني" in m["data"] for m in msgs), msgs[:3])
msgs2 = asyncio.run(interview(voice=False, answers=["x"], qcount=1))
check("interview: voice off -> no audio", msgs2[0]["data"]["natural"] is False and not any(m["type"] == "question_audio" for m in msgs2))

async def transcribe_only():
    async with websockets.connect(WS) as ws:
        await ws.send(json.dumps({"type": "start_interview", "data": {"jobRole": "X", "language": "en-US", "jobDescription": JOBDESC, "resumeContent": RESUME, "questionCount": 2, "voice": False}}))
        while True:
            m = json.loads(await ws.recv())
            if m["type"] == "question": break
        webm = open(WEBM, "rb").read()
        await ws.send(json.dumps({"type": "transcribe_audio", "data": "data:audio/webm;base64," + base64.b64encode(webm).decode()}))
        m = json.loads(await asyncio.wait_for(ws.recv(), 30))
        # the interview must not move on after a transcription
        await ws.send(json.dumps({"type": "text_answer", "data": {"answer": "I built FastAPI apps."}}))
        n = json.loads(await asyncio.wait_for(ws.recv(), 30))
        await ws.send(json.dumps({"type": "transcribe_audio", "data": "garbage"}))
        e = json.loads(await asyncio.wait_for(ws.recv(), 30))
        return m, n, e
m, n, e = asyncio.run(transcribe_only())
check("voice answer: transcribe only (silence -> no speech note)", m["type"] == "transcription" and "No discernible" in m["data"], m)
check("voice answer: interview did not advance on a recording", n["type"] == "feedback" and n["next_question"], n)
check("voice answer: damaged recording -> error, connection survives", e["type"] == "error" and "Audio" in e["data"], e)

# repeated question from AI is replaced
async def repeat_case():
    import os
    return None

# ---- accounts ----
def auth(t): return {"Authorization": f"Bearer {t}"}
r = c.post("/api/auth/signup", json={"company_name": "Nile Tech", "email": "HR@NileTech.example", "password": "short"})
check("signup: short password rejected (422)", r.status_code == 422, r.status_code)
r = c.post("/api/auth/signup", json={"company_name": "Nile Tech", "email": "not-an-email", "password": "longenough1"})
check("signup: bad email rejected (400)", r.status_code == 400, r.text)
r = c.post("/api/auth/signup", json={"company_name": "Nile Tech", "email": "HR@NileTech.example", "password": "longenough1", "language": "ar-SA"})
check("signup: works", r.status_code == 200 and r.json()["company"]["slug"] == "nile-tech" and r.json()["company"]["email"] == "hr@niletech.example", r.text)
TA = r.json().get("token"); A = r.json().get("company", {})
check("signup: no password hash leaked", "password" not in json.dumps(r.json()))
check("signup: default language saved", A.get("defaultLanguage") == "ar-SA", A)
r = c.post("/api/auth/signup", json={"company_name": "Other", "email": "hr@niletech.example", "password": "longenough1"})
check("signup: same email again -> 409", r.status_code == 409, r.text)
r = c.post("/api/auth/signup", json={"company_name": "Nile Tech", "email": "jobs@nile2.example", "password": "longenough1"})
check("signup: same name gets a different link (nile-tech-2)", r.json()["company"]["slug"] == "nile-tech-2", r.text)
TB = r.json()["token"]
r = c.post("/api/auth/signup", json={"company_name": "شركة النيل", "email": "ar@nile.example", "password": "longenough1"})
check("signup: Arabic company name gets a working link", r.status_code == 200 and r.json()["company"]["slug"].startswith("company") and r.json()["company"]["name"] == "شركة النيل", r.text)
r = c.post("/api/auth/login", json={"email": "hr@niletech.example", "password": "wrong-pass"}); check("login: wrong password 401", r.status_code == 401)
r = c.post("/api/auth/login", json={"email": " HR@niletech.example ", "password": "longenough1"}); check("login: works (case/space-insensitive email)", r.status_code == 200, r.text)
check("me: requires sign-in", c.get("/api/me").status_code == 401)
check("me: forged token rejected", c.get("/api/me", headers=auth(TA[:-3] + "abc")).status_code == 401)
check("me: works", c.get("/api/me", headers=auth(TA)).json()["company"]["name"] == "Nile Tech")
r = c.patch("/api/me", headers=auth(TA), json={"about": "We build software in Cairo.", "website": "javascript:alert(1)"})
check("profile: unsafe website rejected", r.status_code == 400, r.text)
r = c.patch("/api/me", headers=auth(TA), json={"about": "We build software in Cairo.", "website": "https://niletech.example"})
check("profile: about + website saved", r.json()["company"]["about"].startswith("We build"), r.text)

# jobs
r = c.post("/api/jobs", headers=auth(TA), json={"title": "Backend Developer", "requirements": JOBDESC, "questionCount": 3, "weightResume": 0.6})
check("jobs: create", r.status_code == 200 and r.json()["job"]["status"] == "open", r.text)
JOB = r.json()["job"]
r = c.post("/api/jobs", headers=auth(TA), json={"title": "X", "requirements": "short"}); check("jobs: too-short role rejected (422)", r.status_code == 422)
check("jobs: other company can't edit (404)", c.patch(f"/api/jobs/{JOB['id']}", headers=auth(TB), json={"title": "Hacked"}).status_code == 404)
check("jobs: other company can't delete (404)", c.delete(f"/api/jobs/{JOB['id']}", headers=auth(TB)).status_code == 404)
check("jobs: other company's workspace is empty", c.get("/api/workspace", headers=auth(TB)).json()["jobs"] == [])
pub = c.get("/api/public/companies/nile-tech").json()
check("careers page: shows company and open role", pub["company"]["name"] == "Nile Tech" and len(pub["jobs"]) == 1 and "email" not in pub["company"], pub)
check("careers page: unknown company 404", c.get("/api/public/companies/nope-nope").status_code == 404)
board = c.get("/api/public/jobs").json()["jobs"]
check("job board: lists the open role with its company, nothing private", len(board) == 1 and board[0]["id"] == JOB["id"] and board[0]["company"] == {"name": "Nile Tech", "slug": "nile-tech"} and "email" not in json.dumps(board), board)

# apply via public page with signed tokens
url = f"/api/public/companies/nile-tech/jobs/{JOB['id']}/applications"
body = {"name": "Jane Doe", "email": "Jane@Example.com", "phone": "+20 100 000 0000", "language": "en-US", "consent": True, "resumeToken": RTOK, "interviewToken": ITOK}
r = c.post(url, json={**body, "consent": False}); check("apply: consent required", r.status_code == 400, r.text)
r = c.post(url, json={**body, "resumeToken": RTOK[:-4] + "AAAA"}); check("apply: tampered resume token rejected", r.status_code == 400, r.text)
# forge: change score inside the token without re-signing
raw, sig = ITOK.split("."); data = json.loads(base64.urlsafe_b64decode(raw + "=" * (-len(raw) % 4))); data["d"]["score"] = 100
forged = base64.urlsafe_b64encode(json.dumps(data).encode()).decode().rstrip("=") + "." + sig
r = c.post(url, json={**body, "interviewToken": forged}); check("apply: edited interview score rejected", r.status_code == 400, r.text)
r = c.post(url, json={**body, "interviewToken": RTOK}); check("apply: resume token can't pose as interview token", r.status_code == 400, r.text)
r = c.post(url, json=body)
check("apply: accepted, final = 64*0.6 + 39*0.4 = 54", r.status_code == 200 and r.json()["finalScore"] == 54 and r.json()["resumeScore"] == 64 and r.json()["interviewScore"] == 39, r.text)
CODE = r.json().get("publicCode", "")
r = c.post(url, json={**body, "email": "jane@example.com"}); check("apply: same person twice -> 409", r.status_code == 409, r.text)
ws_data = c.get("/api/workspace", headers=auth(TA)).json()
APP = ws_data["applications"][0] if ws_data["applications"] else {}
check("workspace: application saved with explanation", APP.get("ats", {}).get("requirements") and len(APP.get("interviews", [])) == 3 and APP.get("interviews")[0].get("reason") and APP.get("resumeExtracted"), APP)
check("workspace: email lower-cased, phone kept, status new", APP.get("candidateEmail") == "jane@example.com" and APP.get("candidatePhone") == "+20 100 000 0000" and APP.get("status") == "new", APP)
st = c.get(f"/api/public/applications/{CODE}").json()
check("status page: received", st.get("status") == "received" and st.get("jobTitle") == "Backend Developer" and "score" not in json.dumps(st).lower(), st)
r = c.patch(f"/api/applications/{APP['id']}", headers=auth(TA), json={"status": "shortlisted", "notes": "Strong on FastAPI. Call Sunday."})
check("decision: shortlist + notes", r.json()["application"]["status"] == "shortlisted" and "Sunday" in r.json()["application"]["notes"], r.text)
check("status page: shortlisted shows as in progress", c.get(f"/api/public/applications/{CODE}").json()["status"] == "in_progress")
check("decision: unknown status rejected", c.patch(f"/api/applications/{APP['id']}", headers=auth(TA), json={"status": "maybe"}).status_code == 400)
check("decision: other company can't change it", c.patch(f"/api/applications/{APP['id']}", headers=auth(TB), json={"status": "rejected"}).status_code == 404)
c.patch(f"/api/applications/{APP['id']}", headers=auth(TA), json={"status": "rejected"})
check("status page: rejected shows as closed", c.get(f"/api/public/applications/{CODE}").json()["status"] == "closed")
check("status page: unknown code 404", c.get("/api/public/applications/zzzzzzzzzzzz").status_code == 404)
# role edited -> old tokens no longer valid for it
c.patch(f"/api/jobs/{JOB['id']}", headers=auth(TA), json={"requirements": JOBDESC + "\n- Docker"})
r = c.post(url, json={**body, "email": "new@example.com"}); check("apply: role changed mid-application -> 409", r.status_code == 409, r.text)
c.patch(f"/api/jobs/{JOB['id']}", headers=auth(TA), json={"status": "closed"})
check("close role: hidden from careers page", c.get("/api/public/companies/nile-tech").json()["jobs"] == [])
check("close role: hidden from job board", c.get("/api/public/jobs").json()["jobs"] == [])
r = c.post(url, json={**body, "email": "new2@example.com"}); check("close role: applications refused (410)", r.status_code == 410, r.text)
check("close role: bad status rejected", c.patch(f"/api/jobs/{JOB['id']}", headers=auth(TA), json={"status": "paused"}).status_code == 400)
# sourcing
r = c.post("/api/sourced", headers=auth(TA), json={"jobId": JOB["id"], "data": {"name": "Omar", "headline": "Dev", "status": "new", "evil": "x"}})
S = r.json().get("candidate", {}); check("sourcing: add (unknown fields dropped)", S.get("name") == "Omar" and "evil" not in S, r.text)
r = c.patch(f"/api/sourced/{S['id']}", headers=auth(TA), json={"data": {"status": "contacted"}})
check("sourcing: update keeps other fields", r.json()["candidate"]["status"] == "contacted" and r.json()["candidate"]["name"] == "Omar", r.text)
check("sourcing: other company can't delete", c.delete(f"/api/sourced/{S['id']}", headers=auth(TB)).status_code == 404)
check("sourcing: delete", c.delete(f"/api/sourced/{S['id']}", headers=auth(TA)).status_code == 200)
# password change signs out old sessions
r = c.post("/api/me/password", headers=auth(TA), json={"current": "wrong", "new": "newpassword2"}); check("password: wrong current rejected", r.status_code == 400)
r = c.post("/api/me/password", headers=auth(TA), json={"current": "longenough1", "new": "newpassword2"})
TA2 = r.json()["token"]
check("password: old session stops working", c.get("/api/me", headers=auth(TA)).status_code == 401 and c.get("/api/me", headers=auth(TA2)).status_code == 200)
# delete job cascades
check("delete role: removes its candidates", c.delete(f"/api/jobs/{JOB['id']}", headers=auth(TA2)).status_code == 200 and c.get("/api/workspace", headers=auth(TA2)).json()["applications"] == [])
# delete account
r = c.post("/api/me/delete", headers=auth(TA2), json={"password": "wrong"}); check("delete account: needs password", r.status_code == 400)
r = c.post("/api/me/delete", headers=auth(TA2), json={"password": "newpassword2"})
check("delete account: gone, careers page 404", r.status_code == 200 and c.get("/api/public/companies/nile-tech").status_code == 404 and c.get("/api/me", headers=auth(TA2)).status_code == 401)
# CORS for preview + API
r = c.options("/api/auth/login", headers={"Origin": "https://redesign.recrify.pages.dev", "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "authorization,content-type"})
check("CORS: preview may call the accounts API with a sign-in header", r.headers.get("access-control-allow-origin") == "https://redesign.recrify.pages.dev" and "authorization" in r.headers.get("access-control-allow-headers", "").lower(), dict(r.headers))
# rate limit on sign-ups (5 per hour per network)
codes = [c.post("/api/auth/signup", json={"company_name": f"Co {i}", "email": f"rl{i}@x.example", "password": "longenough1"}).status_code for i in range(4)]
check("sign-up limit: more than 5 sign-ups an hour from one network are refused (429)", all(x == 429 for x in codes), codes)
print(f"\n{len(ok)} passed, {len(bad)} failed"); sys.exit(1 if bad else 0)
