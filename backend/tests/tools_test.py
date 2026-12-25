"""Recruiter tools: key requirements (must-haves and weights), steady scores, interview questions,
many CVs at once, scanned CVs and the Excel export. Runs against a server that uses the stand-in AI (mock_ai.py).

    python tools_test.py http://127.0.0.1:8102 <cv.pdf>
"""
import asyncio
import io
import json
import os
import sys
import uuid

import httpx

B, PDF = sys.argv[1], sys.argv[2]
ok, bad = [], []


def check(name, cond, info=""):
    (ok if cond else bad).append(name)
    print(("PASS " if cond else "FAIL ") + name, "" if cond else str(info)[:500])


c = httpx.Client(base_url=B, timeout=120)
run = uuid.uuid4().hex[:6]
ip = lambda: {"X-Real-IP": f"10.88.{uuid.uuid4().int % 250}.{uuid.uuid4().int % 250}"}

CV = """Mona Hassan
mona.hassan{run}@example.com  +20 100 123 4567
Backend developer, 4 years.
Skills: Python, FastAPI, PostgreSQL, SQL, Docker.
""".format(run=run)

r = c.post("/api/auth/signup", headers=ip(), json={"company_name": f"Tools Co {run}", "email": f"tools{run}@x.example", "password": "longenough1"})
TOKEN = r.json()["token"]
auth = {"Authorization": f"Bearer {TOKEN}"}
REQ = "Location: Cairo\n\nRequirements:\n- Python and FastAPI\n- SQL databases\n- AWS cloud experience"
criteria = [
    {"text": "Python", "mustHave": False, "weight": 2},
    {"text": "SQL databases", "mustHave": False, "weight": 1},
    {"text": "AWS cloud experience", "mustHave": True, "weight": 1},
]

# ---- key requirements on a role
r = c.post("/api/jobs", headers=auth, json={"title": "Backend Developer", "requirements": REQ, "questionCount": 3, "weightResume": 0.6, "criteria": criteria})
JOB = r.json()["job"]
check("a role keeps its key requirements", JOB["criteria"] == criteria, JOB.get("criteria"))
r = c.post("/api/jobs", headers=auth, json={"title": "Bad", "requirements": REQ, "criteria": [{"text": "x", "weight": 9}]})
check("a weight above 3 is refused", r.status_code == 422, r.status_code)
r = c.post("/api/jobs", headers=auth, json={"title": "Many", "requirements": REQ, "criteria": [{"text": f"Skill {i}"} for i in range(13)]})
check("more than 12 key requirements is refused", r.status_code == 422, r.status_code)
dup = c.post("/api/jobs", headers=auth, json={"title": "Dupes", "requirements": REQ, "criteria": [{"text": "Python"}, {"text": " python "}, {"text": "Go"}]}).json()["job"]
check("repeated key requirements are kept once", [x["text"] for x in dup["criteria"]] == ["Python", "Go"], dup["criteria"])
ws = c.get("/api/workspace", headers=auth).json()
check("the workspace lists the key requirements", next(j for j in ws["jobs"] if j["id"] == JOB["id"])["criteria"] == criteria)

def upload(text, crit=None, name="cv.txt", data=None, desc=REQ):
    files = {"file": (name, data if data is not None else text.encode("utf-8"))}
    form = {"job_role": "Backend Developer", "language": "en-US", "job_description": desc}
    if crit is not None:
        form["criteria"] = json.dumps(crit)
    return c.post("/upload_resume", headers=ip(), data=form, files=files)

# ---- scoring with the company's list
r = upload(CV, criteria)
ev = r.json()["evaluation"]
check("score uses the company's list", ev["score_method"] == "criteria", ev.get("score_method"))
check("each listed requirement is checked, in order", [x["requirement"] for x in ev["requirements"]] == [x["text"] for x in criteria], ev["requirements"])
check("must-have and weight show on each requirement", ev["requirements"][2]["mustHave"] is True and ev["requirements"][0]["weight"] == 2, ev["requirements"])
check("a missing must-have is named", ev["must_have_missing"] == ["AWS cloud experience"], ev["must_have_missing"])
check("a missing must-have caps the score at 35", ev["match_score"] == 35, ev["match_score"])
r2 = upload(CV + "\nAWS: EC2, S3, Lambda.\n", criteria)
ev2 = r2.json()["evaluation"]
check("with every requirement met the score is 100", ev2["match_score"] == 100 and ev2["must_have_missing"] == [], (ev2["match_score"], ev2["must_have_missing"]))
crit_soft = [dict(x, mustHave=False) for x in criteria]
ev3 = upload(CV, crit_soft).json()["evaluation"]
check("without the must-have the weights decide (Python x2 + SQL of 4 = 75)", ev3["match_score"] == 75, ev3["match_score"])
check("interview questions are suggested", len(ev["interview_questions"]) >= 2, ev.get("interview_questions"))

# ---- steady score without a list: half the AI's score, half the share of its own checks
ev4 = upload(CV).json()["evaluation"]
check("without a list: AI 78 and checks 50% give 64", ev4["match_score"] == 64 and ev4["ai_score"] == 78 and ev4["score_method"] == "blend", (ev4["match_score"], ev4.get("ai_score")))
check("the same CV scored twice gets the same score", upload(CV).json()["evaluation"]["match_score"] == ev4["match_score"])

# ---- an application can't use a score made for different key requirements
async def interview(resume_text):
    import websockets
    async with websockets.connect(B.replace("http", "ws") + "/ws/interview", max_size=None) as w:
        await w.send(json.dumps({"type": "start_interview", "data": {"jobRole": "Backend Developer", "language": "en-US",
            "jobDescription": REQ, "resumeContent": resume_text, "questionCount": 3, "voice": False,
            "focusAreas": ["AWS cloud experience"]}}))
        token = None
        while True:
            m = json.loads(await asyncio.wait_for(w.recv(), 30))
            if m["type"] in ("interview_complete", "error"):
                return token
            if m["type"] == "result":
                token = m["data"].get("token")
            if m["type"] == "question" or (m["type"] == "feedback" and m.get("next_question")):
                await w.send(json.dumps({"type": "text_answer", "data": {"answer": "I built APIs with FastAPI and PostgreSQL."}}))
r = upload(CV, criteria)
rt, text = r.json()["resume_token"], r.json()["extracted_resume_text"]
it = asyncio.run(interview(text))
slug = ws["company"]["slug"]
c.patch(f"/api/jobs/{JOB['id']}", headers=auth, json={"criteria": crit_soft})
r = c.post(f"/api/public/companies/{slug}/jobs/{JOB['id']}/applications", headers=ip(), json={
    "name": "Mona Hassan", "email": f"m1{run}@example.com", "consent": True, "resumeToken": rt, "interviewToken": it})
check("a score made for other key requirements is refused", r.status_code == 409, r.text)
c.patch(f"/api/jobs/{JOB['id']}", headers=auth, json={"criteria": criteria})
r = c.post(f"/api/public/companies/{slug}/jobs/{JOB['id']}/applications", headers=ip(), json={
    "name": "Mona Hassan", "email": f"m1{run}@example.com", "consent": True, "resumeToken": rt, "interviewToken": it})
check("with the same key requirements the application goes through", r.status_code == 200 and r.json()["resumeScore"] == 35, r.text)
r = c.post(f"/api/public/companies/{slug}/jobs/{dup['id']}/applications", headers=ip(), json={
    "name": "Mona Hassan", "email": f"m2{run}@example.com", "consent": True, "resumeToken": rt, "interviewToken": it})
check("a score for one role can't be used for another", r.status_code == 409, r.text)

# ---- many CVs at once
def bulk(name, data, job=JOB["id"], headers=auth):
    return c.post(f"/api/jobs/{job}/cvs", headers=headers, data={"language": "en-US"}, files={"file": (name, data)})

r = bulk("mona_hassan_cv.txt", CV.encode())
a = r.json().get("application", {})
check("a CV is added to the role", r.status_code == 200 and a.get("jobId") == JOB["id"], r.text)
check("name, email and phone come from the CV", a.get("candidateName") == "Mona Hassan" and a.get("candidateEmail") == f"mona.hassan{run}@example.com" and "123 4567" in a.get("candidatePhone", ""), a)
check("it's marked as added from a CV, with no interview", a["ats"].get("source") == "upload" and a["interviews"] == [] and a["finalScore"] == a["resumeScore"] == 35, (a["ats"].get("source"), a["finalScore"], a["resumeScore"]))
before = len(httpx.get("http://127.0.0.1:8101/calls").json()["calls"])
r = bulk("again.txt", CV.encode())
check("the same email twice in one role is refused", r.status_code == 409 and "already a candidate" in r.json()["detail"], r.text)
check("a repeat CV isn't sent to the AI again", len(httpx.get("http://127.0.0.1:8101/calls").json()["calls"]) == before)
r = bulk("Omar_Saleh-CV.txt", b"Backend developer with Python and SQL.\n")
a2 = r.json().get("application", {})
check("a CV without an email still gets in, named from the file", r.status_code == 200 and a2["candidateName"] == "Omar Saleh" and a2["candidateEmail"].endswith("@no-email.invalid"), a2)
r = bulk("x.exe", b"MZ")
check("other file types are refused", r.status_code == 400, r.status_code)
r = bulk("cv.txt", CV.encode(), headers={})
check("adding CVs needs a sign-in", r.status_code == 401, r.status_code)
other = c.post("/api/auth/signup", headers=ip(), json={"company_name": f"Other {run}", "email": f"other{run}@x.example", "password": "longenough1"}).json()["token"]
r = bulk("cv.txt", CV.encode(), headers={"Authorization": f"Bearer {other}"})
check("another company can't add CVs to this role", r.status_code == 404, r.status_code)
r = bulk("real.pdf", open(PDF, "rb").read())
check("a normal PDF CV is added", r.status_code == 200 and r.json()["application"]["ats"].get("scanned") is False, r.text)

# ---- scanned CVs (English and Arabic), as photos and as image-only PDFs
from PIL import Image, ImageDraw, ImageFont

def scan(lines, rtl=False):
    font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 34)
    img = Image.new("RGB", (1400, 120 + 70 * len(lines)), "white")
    d = ImageDraw.Draw(img)
    for i, line in enumerate(lines):
        if rtl:
            d.text((1340, 60 + 70 * i), line, fill="black", font=font, anchor="ra", direction="rtl", language="ar")
        else:
            d.text((60, 60 + 70 * i), line, fill="black", font=font)
    png, pdf = io.BytesIO(), io.BytesIO()
    img.save(png, "PNG")
    img.save(pdf, "PDF", resolution=150)
    return png.getvalue(), pdf.getvalue()

png, pdf = scan(["Sara Ahmed", "sara.ahmed@example.com", "Backend developer", "Python FastAPI SQL databases AWS"])
r = bulk("sara.png", png)
a3 = r.json().get("application", {})
check("a photo of a CV is read and scored", r.status_code == 200 and a3["ats"].get("scanned") is True and "Python" in a3["resumeExtracted"], r.text)
check("the email is read from the photo", a3.get("candidateEmail") == "sara.ahmed@example.com", a3.get("candidateEmail"))
r = bulk("sara_scan.pdf", pdf, job=dup["id"])
a4 = r.json().get("application", {})
check("an image-only PDF is read and scored", r.status_code == 200 and a4["ats"].get("scanned") is True and "Python" in a4["resumeExtracted"], r.text)
png_ar, pdf_ar = scan(["خالد عمر", "مطور برمجيات", "خبرة في قواعد البيانات"], rtl=True)
r = upload("", name="scan_ar.pdf", data=pdf_ar)
d = r.json()
check("an Arabic image-only PDF is read", r.status_code == 200 and d["evaluation"].get("scanned") is True and ("قواعد" in d["extracted_resume_text"] or "البيانات" in d["extracted_resume_text"]), d.get("extracted_resume_text", r.text)[:200])
r = upload("", name="blank.pdf", data=scan([" "])[1])
check("a blank scan gives a clear message", r.status_code == 400, r.status_code)

# ---- Excel export
rows = [[1, "Mona Hassan", "mona@example.com", 35, "AWS cloud experience"], [2, "خالد عمر", "=HYPERLINK(\"x\")", 30, ""]]
r = c.post("/generate_ranking_xlsx", json={"job_title": "Backend Developer", "language": "ar", "headers": ["#", "Name", "Email", "Score", "Missing must-haves"], "rows": rows})
check("an Excel file comes back", r.status_code == 200 and r.headers["content-type"].startswith("application/vnd.openxmlformats"), r.status_code)
from openpyxl import load_workbook
wb = load_workbook(io.BytesIO(r.content))
sh = wb.active
check("the sheet has the header and rows", [x.value for x in sh[1]] == ["#", "Name", "Email", "Score", "Missing must-haves"] and sh["B3"].value == "خالد عمر" and sh["A2"].value == 1)
check("numbers stay numbers", isinstance(sh["D2"].value, int))
check("text that looks like a formula is made safe", str(sh["C3"].value).startswith("'="), sh["C3"].value)
check("an Arabic sheet reads right to left", sh.sheet_view.rightToLeft is True)
check("the file name is given", "candidates.xlsx" in r.headers.get("content-disposition", ""), r.headers.get("content-disposition"))

h = c.get("/health").json()
check("health says scanned CVs can be read", h.get("scanned_cvs") is True, h)

print(f"\n{len(ok)} passed, {len(bad)} failed")
sys.exit(1 if bad else 0)
