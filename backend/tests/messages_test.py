"""Contact, complaint and feedback messages, the company inbox and the admin inbox.

Run against a fresh server started with ADMIN_TOKEN=admin-key-0123456789abcdef:
    python messages_test.py http://127.0.0.1:8102
"""
import sys
import uuid

import httpx

B = sys.argv[1]
ADMIN = "admin-key-0123456789abcdef"
ok, bad = [], []


def check(name, cond, info=""):
    (ok if cond else bad).append(name)
    print(("PASS " if cond else "FAIL ") + name, "" if cond else str(info)[:400])


c = httpx.Client(base_url=B, timeout=30)
ip = lambda n: {"X-Real-IP": f"10.9.{n}.{uuid.uuid4().int % 250}"}
auth = lambda t: {"Authorization": f"Bearer {t}"}
run = uuid.uuid4().hex[:6]


def signup(name):
    r = c.post("/api/auth/signup", headers=ip(1), json={"company_name": name, "email": f"{name.lower().replace(' ', '')}{run}@x.example", "password": "longenough1"})
    return r.json()["token"], r.json()["company"]["slug"]


TA, SA = signup(f"Nile Msg {run}")
TB, SB = signup(f"Delta Msg {run}")

# to Recrify itself
r = c.post("/api/public/messages", headers=ip(2), json={"kind": "contact", "name": "Mona", "email": "mona@example.com", "subject": "Question", "message": "How do I delete my application data?", "language": "ar"})
check("contact: saved and a short reference returned", r.status_code == 200 and len(r.json().get("reference", "")) == 8, r.text)
# a complaint about company A
r = c.post("/api/public/messages", headers=ip(3), json={"kind": "complaint", "name": "Ali", "email": "ali@example.com", "subject": "No reply", "message": "I applied two weeks ago and heard nothing.", "reference": "ABC123", "companySlug": SA})
check("complaint about a company: saved", r.status_code == 200, r.text)
r = c.post("/api/public/messages", headers=ip(4), json={"kind": "feedback", "email": "sara@example.com", "message": "The interview was easy to follow, thanks.", "companySlug": SB.upper()})
check("feedback to company B (slug in capitals still works)", r.status_code == 200, r.text)
r = c.post("/api/public/messages", headers=ip(5), json={"kind": "weird", "email": "x@example.com", "message": "Unknown kinds count as contact messages."})
check("unknown kind is kept as contact", r.status_code == 200, r.text)

# validation
check("short message refused (400)", c.post("/api/public/messages", headers=ip(6), json={"email": "a@example.com", "message": "hi"}).status_code == 400)
check("bad email refused (400)", c.post("/api/public/messages", headers=ip(6), json={"email": "nope", "message": "A long enough message here."}).status_code == 400)
check("unknown company (404)", c.post("/api/public/messages", headers=ip(6), json={"email": "a@example.com", "message": "A long enough message here.", "companySlug": "no-such-co"}).status_code == 404)
check("demo company messages go to Recrify", c.post("/api/public/messages", headers=ip(7), json={"email": "demo@example.com", "message": "Asking about the sample company.", "companySlug": "demo"}).status_code == 200)
check("very long message refused (422)", c.post("/api/public/messages", headers=ip(7), json={"email": "a@example.com", "message": "x" * 6000}).status_code == 422)
r = c.post("/api/public/messages", headers=ip(8), json={"email": "bot@example.com", "message": "Buy cheap things now please", "website": "http://spam.example"})
check("spam bot (hidden field filled): answered ok, nothing kept", r.status_code == 200)

# rate limit: 5 per hour from one network
fixed = {"X-Real-IP": "10.200.0.1"}
codes = [c.post("/api/public/messages", headers=fixed, json={"email": "r@example.com", "message": f"Message number {i} here."}).status_code for i in range(6)]
check("limit: the 6th message in an hour from one network is refused (429)", codes[:5] == [200] * 5 and codes[5] == 429, codes)

# company inboxes
ma = c.get("/api/messages", headers=auth(TA)).json()["messages"]
mb = c.get("/api/messages", headers=auth(TB)).json()["messages"]
check("company A sees only its complaint", len(ma) == 1 and ma[0]["kind"] == "complaint" and ma[0]["reference"] == "ABC123" and ma[0]["status"] == "new", ma)
check("company B sees only its feedback", len(mb) == 1 and mb[0]["kind"] == "feedback", mb)
check("inbox needs sign-in (401)", c.get("/api/messages").status_code == 401)
r = c.patch(f"/api/messages/{ma[0]['id']}", headers=auth(TA), json={"status": "resolved"})
check("company marks a message resolved", r.status_code == 200 and r.json()["message"]["status"] == "resolved", r.text)
check("unknown status refused (400)", c.patch(f"/api/messages/{ma[0]['id']}", headers=auth(TA), json={"status": "lost"}).status_code == 400)
check("company B can't change A's message (404)", c.patch(f"/api/messages/{ma[0]['id']}", headers=auth(TB), json={"status": "new"}).status_code == 404)
check("company B can't delete A's message (404)", c.delete(f"/api/messages/{ma[0]['id']}", headers=auth(TB)).status_code == 404)

# admin inbox
check("admin: no key (401)", c.get("/api/admin/messages", headers={"X-Real-IP": "10.201.0.1"}).status_code == 401)
r = c.get("/api/admin/messages", headers={"X-Admin-Token": ADMIN, "X-Real-IP": "10.201.0.2"})
am = r.json().get("messages", [])
subjects = {m["email"] for m in am}
check("admin: sees Recrify's messages, not companies' ones, no spam", r.status_code == 200 and "mona@example.com" in subjects and "demo@example.com" in subjects and "ali@example.com" not in subjects and "bot@example.com" not in subjects, subjects)
mona = next(m for m in am if m["email"] == "mona@example.com")
check("admin: Arabic message keeps its language", mona["language"] == "ar" and mona["toCompany"] is False, mona)
r = c.patch(f"/api/admin/messages/{mona['id']}", headers={"X-Admin-Token": ADMIN}, json={"status": "in_progress"})
check("admin: change status", r.status_code == 200 and r.json()["message"]["status"] == "in_progress", r.text)
check("admin: can't touch a company's message (404)", c.patch(f"/api/admin/messages/{ma[0]['id']}", headers={"X-Admin-Token": ADMIN}, json={"status": "new"}).status_code == 404)
check("admin: delete", c.delete(f"/api/admin/messages/{mona['id']}", headers={"X-Admin-Token": ADMIN}).status_code == 200)
wrong = {"X-Admin-Token": "wrong-key", "X-Real-IP": "10.202.0.9"}
codes = [c.get("/api/admin/messages", headers=wrong).status_code for _ in range(11)]
check("admin: 10 wrong keys, then locked out for a while (429)", codes[:10] == [401] * 10 and codes[10] == 429, codes)
check("admin: right key works from another network meanwhile", c.get("/api/admin/messages", headers={"X-Admin-Token": ADMIN, "X-Real-IP": "10.202.0.10"}).status_code == 200)
many = [c.get("/api/admin/messages", headers={"X-Admin-Token": ADMIN, "X-Real-IP": "10.203.0.1"}).status_code for _ in range(15)]
check("admin: the right key is never limited", all(x == 200 for x in many), many)

# deleting a company removes its messages
c.post("/api/me/delete", headers=auth(TB), json={"password": "longenough1"})
check("deleted company: its inbox is gone with it", c.get("/api/messages", headers=auth(TB)).status_code == 401)
r = c.post("/api/public/messages", headers=ip(9), json={"email": "late@example.com", "message": "Writing to a company that left.", "companySlug": SB})
check("deleted company: new messages to it are refused (404)", r.status_code == 404, r.text)

print(f"\n{len(ok)} passed, {len(bad)} failed")
sys.exit(1 if bad else 0)
