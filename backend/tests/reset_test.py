"""Password reset by email, against a running server whose email service is the stand-in in mock_ai.py.

    python reset_test.py http://127.0.0.1:8102 http://127.0.0.1:8101 [nomail]

With "nomail", the server runs without email settings and must say that reset isn't set up.
"""
import re
import sys
import uuid

import httpx

B, MOCK = sys.argv[1], sys.argv[2]
NOMAIL = len(sys.argv) > 3 and sys.argv[3] == "nomail"
ok, bad = [], []


def check(name, cond, info=""):
    (ok if cond else bad).append(name)
    print(("PASS " if cond else "FAIL ") + name, "" if cond else str(info)[:400])


c = httpx.Client(base_url=B, timeout=30)
run = uuid.uuid4().hex[:6]
ip = lambda: {"X-Real-IP": f"10.66.{uuid.uuid4().int % 250}.{uuid.uuid4().int % 250}"}
email = f"reset{run}@x.example"

if NOMAIL:
    r = c.post("/api/auth/forgot", headers=ip(), json={"email": email})
    check("without email settings, reset says it isn't set up", r.status_code == 503 and "isn't set up" in r.json()["detail"], r.text)
    check("health shows reset email is off", c.get("/health").json().get("password_reset_email") is False)
    print(f"\n{len(ok)} passed, {len(bad)} failed")
    sys.exit(1 if bad else 0)

check("health shows reset email is on", c.get("/health").json().get("password_reset_email") is True)
r = c.post("/api/auth/signup", headers=ip(), json={"company_name": f"Reset Co {run}", "email": email, "password": "oldpassword1"})
OLD = r.json()["token"]

def mails_to(addr):
    return [m for m in httpx.get(MOCK + "/mail").json() if m["to"][0]["email"] == addr]

def link_in(m):
    return re.search(r"(https?://\S+?/#/reset/[A-Za-z0-9_\-.]+)", m["textContent"]).group(1)

# Unknown email: same answer, no email sent
r = c.post("/api/auth/forgot", headers=ip(), json={"email": f"nobody{run}@x.example"})
check("unknown email gets the same answer", r.status_code == 200 and r.json() == {"sent": True}, r.text)
check("no email sent to an unknown address", mails_to(f"nobody{run}@x.example") == [])
r = c.post("/api/auth/forgot", headers=ip(), json={"email": "not-an-email"})
check("a malformed email is refused", r.status_code == 400, r.text)

# Known email (any case), English
r = c.post("/api/auth/forgot", headers=ip(), json={"email": email.upper(), "language": "en"})
check("known email gets the same answer", r.status_code == 200 and r.json() == {"sent": True}, r.text)
ms = mails_to(email)
check("one email sent", len(ms) == 1, ms)
m = ms[0]
check("English subject", m["subject"] == "Reset your Recrify password", m["subject"])
check("sender is the configured address", m["sender"]["email"] == "noreply@example.com", m["sender"])
link = link_in(m)
check("link points to the default site when no origin is sent", link.startswith("https://recrify.pages.dev/#/reset/"), link)
check("the html has the same link", link in m["htmlContent"])
token = link.split("/#/reset/")[1]

# A foreign site can't put its own address in the email
r = c.post("/api/auth/forgot", headers={**ip(), "Origin": "https://evil.example"}, json={"email": email})
check("a foreign origin falls back to the real site", link_in(mails_to(email)[-1]).startswith("https://recrify.pages.dev/"), link_in(mails_to(email)[-1]))
r = c.post("/api/auth/forgot", headers={**ip(), "Origin": "http://localhost:8200"}, json={"email": email})
check("an allowed origin is used", link_in(mails_to(email)[-1]).startswith("http://localhost:8200/#/reset/"), link_in(mails_to(email)[-1]))
emailR = f"resetr{run}@x.example"
c.post("/api/auth/signup", headers=ip(), json={"company_name": f"Ref Co {run}", "email": emailR, "password": "oldpassword1"})
c.post("/api/auth/forgot", headers={**ip(), "Referer": "https://evil.example/#/forgot"}, json={"email": emailR})
check("a foreign page address falls back to the real site", link_in(mails_to(emailR)[-1]).startswith("https://recrify.pages.dev/"), link_in(mails_to(emailR)[-1]))
c.post("/api/auth/forgot", headers={**ip(), "Referer": "http://localhost:8200/#/forgot"}, json={"email": emailR})
check("an allowed page address is used when no origin is sent", link_in(mails_to(emailR)[-1]).startswith("http://localhost:8200/#/reset/"), link_in(mails_to(emailR)[-1]))
c.post("/api/auth/forgot", headers={**ip(), "Origin": "https://fix-reset.recrify.pages.dev"}, json={"email": emailR})
check("a preview of the site is used for its own links", link_in(mails_to(emailR)[-1]).startswith("https://fix-reset.recrify.pages.dev/#/reset/"), link_in(mails_to(emailR)[-1]))
r = c.post("/api/auth/forgot", headers=ip(), json={"email": email})
check("a 4th request in an hour sends nothing more", len(mails_to(email)) == 3, len(mails_to(email)))

# Bad tokens
r = c.post("/api/auth/reset", headers=ip(), json={"token": token + "x", "password": "newpassword1"})
check("a changed token is refused", r.status_code == 400 and "expired or was already used" in r.json()["detail"], r.text)
r = c.post("/api/auth/reset", headers=ip(), json={"token": token, "password": "short"})
check("a short new password is refused", r.status_code == 422, r.status_code)
session_tok = OLD
r = c.post("/api/auth/reset", headers=ip(), json={"token": session_tok, "password": "newpassword1"})
check("a sign-in token can't be used as a reset link", r.status_code == 400, r.text)

# Reset works, signs in, and old things stop working
r = c.post("/api/auth/reset", headers=ip(), json={"token": token, "password": "newpassword1"})
check("reset works", r.status_code == 200 and r.json().get("token"), r.text)
NEW = r.json()["token"]
check("signed in after reset", c.get("/api/me", headers={"Authorization": f"Bearer {NEW}"}).status_code == 200)
check("old sign-ins are signed out", c.get("/api/me", headers={"Authorization": f"Bearer {OLD}"}).status_code == 401)
check("old password no longer works", c.post("/api/auth/login", headers=ip(), json={"email": email, "password": "oldpassword1"}).status_code == 401)
check("new password works", c.post("/api/auth/login", headers=ip(), json={"email": email, "password": "newpassword1"}).status_code == 200)
r = c.post("/api/auth/reset", headers=ip(), json={"token": token, "password": "another123"})
check("the same link works only once", r.status_code == 400, r.text)
other = link_in(mails_to(email)[1]).split("/#/reset/")[1]
r = c.post("/api/auth/reset", headers=ip(), json={"token": other, "password": "another123"})
check("older links stop working after a reset", r.status_code == 400, r.text)

# Arabic email
email2 = f"reset2{run}@x.example"
c.post("/api/auth/signup", headers=ip(), json={"company_name": f"شركة {run}", "email": email2, "password": "oldpassword1"})
c.post("/api/auth/forgot", headers=ip(), json={"email": email2, "language": "ar"})
m2 = mails_to(email2)[0]
check("Arabic email", "كلمة المرور" in m2["subject"] and 'dir="rtl"' in m2["htmlContent"], m2["subject"])

print(f"\n{len(ok)} passed, {len(bad)} failed")
sys.exit(1 if bad else 0)
