"""Company accounts, the hiring workspace API and public careers pages."""
import hashlib
import hmac
import os
import re
import unicodedata

from fastapi import APIRouter, BackgroundTasks, Depends, Header, HTTPException, Request
from pydantic import BaseModel, Field

import mailer
import notify
import store
from security import RateLimiter, client_ip, hash_password, sign, unsign, verify_password

router = APIRouter(prefix="/api")

SESSION_TTL = 30 * 24 * 3600
EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
RESERVED_SLUGS = {"demo", "admin", "api", "www", "recrify", "app", "hr", "login", "signup", "jobs", "c", "status", "help"}
LANG_CODES = {"en-US", "ar-SA", "tr-TR", "fr-FR"}

signup_limiter = RateLimiter(5, 3600)
login_limiter = RateLimiter(10, 900)
apply_limiter = RateLimiter(10, 3600)
status_limiter = RateLimiter(60, 600)
message_limiter = RateLimiter(5, 3600)
admin_limiter = RateLimiter(10, 900)
forgot_ip_limiter = RateLimiter(5, 3600)
forgot_email_limiter = RateLimiter(3, 3600)
reset_limiter = RateLimiter(20, 3600)
verify_resend_limiter = RateLimiter(5, 3600)
invite_limiter = RateLimiter(20, 3600)
name_check_limiter = RateLimiter(60, 600)
VERIFY_TTL = 3 * 24 * 3600
INVITE_TTL = 7 * 24 * 3600


def confirm_required() -> bool:
    """New accounts confirm their email before their roles go live, when email can be sent."""
    return mailer.configured() and (os.getenv("REQUIRE_EMAIL_CONFIRM", "1").strip() not in ("0", "false", "no"))
RESET_TTL = 30 * 60


def criteria_hash(criteria) -> str:
    """Fingerprint of a role's key requirements, so a resume score is only used for the role it was made for."""
    import json as _json
    items = store.clean_criteria(criteria or [])
    return text_hash(_json.dumps(items, ensure_ascii=False, sort_keys=True)) if items else ""


def text_hash(text: str) -> str:
    """Short fingerprint used to tie a resume and an interview to one role and one CV."""
    normalized = re.sub(r"\s+", " ", (text or "").replace("\r", "")).strip()
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()[:24]


def _too_many(limiter, key, what):
    if not limiter.allow(key):
        raise HTTPException(status_code=429, detail=f"Too many {what}. Please wait {max(1, limiter.retry_after(key) // 60)} minute(s) and try again.")


def make_slug(name: str) -> str:
    ascii_name = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode()
    slug = re.sub(r"[^a-z0-9]+", "-", ascii_name.lower()).strip("-")[:40].strip("-")
    if len(slug) < 3 or slug in RESERVED_SLUGS:
        slug = f"company-{slug}" if slug else "company"
    base, n = slug, 2
    while store.slug_taken(slug):
        slug = f"{base}-{n}"
        n += 1
    return slug


def _session_for(row, member=None):
    """A sign-in token. For a team member it names the member and follows their own password."""
    if member:
        fingerprint = hashlib.sha256(member["password_hash"].encode()).hexdigest()[:12]
        return sign("session", {"cid": row["id"], "mid": member["id"], "pv": fingerprint}, SESSION_TTL)
    fingerprint = hashlib.sha256(row["password_hash"].encode()).hexdigest()[:12]
    return sign("session", {"cid": row["id"], "pv": fingerprint}, SESSION_TTL)


def _actor(row, member=None):
    if member:
        return {"kind": "member", "id": member["id"], "email": member["email"], "name": member["name"] or ""}
    return {"kind": "owner", "id": row["id"], "email": row["email"], "name": ""}


def current_company(authorization: str = Header(default="")):
    """The signed-in company. Team members get their company too, with "_actor" saying who they are."""
    token = authorization[7:].strip() if authorization.lower().startswith("bearer ") else ""
    data = unsign("session", token) if token else None
    row = store.get_company(data.get("cid")) if isinstance(data, dict) else None
    if not row:
        raise HTTPException(status_code=401, detail="Please sign in again.")
    member = None
    if data.get("mid"):
        member = store.get_member(data["mid"])
        if not member or member["company_id"] != row["id"] or hashlib.sha256(member["password_hash"].encode()).hexdigest()[:12] != data.get("pv"):
            raise HTTPException(status_code=401, detail="Please sign in again.")
    elif hashlib.sha256(row["password_hash"].encode()).hexdigest()[:12] != data.get("pv"):
        raise HTTPException(status_code=401, detail="Please sign in again.")
    out = dict(row)
    out["_actor"] = _actor(row, member)
    out["_member"] = member
    return out


def owner_only(company=Depends(current_company)):
    if company["_actor"]["kind"] != "owner":
        raise HTTPException(status_code=403, detail="Only the account owner can do this.")
    return company


def _company_out(company):
    out = store.company_private(company)
    actor = company.get("_actor") if isinstance(company, dict) else None
    out["you"] = actor or {"kind": "owner", "email": company["email"], "name": ""}
    return out


# ---------- request bodies ----------

class SignupBody(BaseModel):
    company_name: str = Field(min_length=2, max_length=120)
    email: str = Field(max_length=254)
    password: str = Field(min_length=8, max_length=200)
    language: str = "en-US"
    website: str = Field(default="", max_length=200)  # hidden field: only bots fill it in


class ForgotBody(BaseModel):
    email: str = Field(max_length=254)
    language: str = "en"


class ResetBody(BaseModel):
    token: str = Field(max_length=2000)
    password: str = Field(min_length=8, max_length=200)


class LoginBody(BaseModel):
    email: str = Field(max_length=254)
    password: str = Field(max_length=200)


class CompanyPatch(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    about: str | None = Field(default=None, max_length=2000)
    website: str | None = Field(default=None, max_length=255)
    defaultLanguage: str | None = None
    notifyCandidates: bool | None = None


class PasswordBody(BaseModel):
    current: str = Field(max_length=200)
    new: str = Field(min_length=8, max_length=200)


class DeleteAccountBody(BaseModel):
    password: str = Field(max_length=200)


class Criterion(BaseModel):
    text: str = Field(max_length=200)
    mustHave: bool = False
    weight: int = Field(default=1, ge=1, le=3)


class JobBody(BaseModel):
    title: str = Field(min_length=2, max_length=200)
    criteria: list[Criterion] = Field(default_factory=list, max_length=12)
    requirements: str = Field(min_length=30, max_length=20000)
    questionCount: int = Field(default=4, ge=1, le=20)
    weightResume: float = Field(default=0.6, ge=0, le=1)
    status: str = "open"


class JobPatch(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=200)
    requirements: str | None = Field(default=None, min_length=30, max_length=20000)
    questionCount: int | None = Field(default=None, ge=1, le=20)
    weightResume: float | None = Field(default=None, ge=0, le=1)
    status: str | None = None
    criteria: list[Criterion] | None = Field(default=None, max_length=12)


class ApplicationPatch(BaseModel):
    status: str | None = None
    notes: str | None = Field(default=None, max_length=5000)


class SourcedBody(BaseModel):
    jobId: str = Field(max_length=40)
    data: dict = Field(default_factory=dict)


class SourcedPatch(BaseModel):
    data: dict = Field(default_factory=dict)


class ApplyBody(BaseModel):
    name: str = Field(min_length=2, max_length=200)
    email: str = Field(max_length=254)
    phone: str = Field(default="", max_length=40)
    language: str = "en-US"
    consent: bool = False
    resumeToken: str = Field(max_length=400_000)
    interviewToken: str = Field(max_length=400_000)
    website: str = Field(default="", max_length=200)  # hidden field: only bots fill it in


def _check_email(email):
    e = (email or "").strip().lower()
    if not EMAIL_RE.match(e):
        raise HTTPException(status_code=400, detail="Please enter a valid email address.")
    return e


def _check_lang(lang):
    return lang if lang in LANG_CODES else "en-US"


# ---------- accounts ----------

@router.get("/auth/name-check")
def name_check(name: str, request: Request):
    """Says whether a company name is already on Recrify, so sign-up can warn before a second account."""
    _too_many(name_check_limiter, client_ip(request), "checks")
    return {"taken": store.company_name_taken(name[:120])}


def _send_verify(row, request, lang):
    token = sign("verify", {"cid": row["id"], "e": row["email"]}, VERIFY_TTL)
    link = f"{_site_base(request)}/#/verify/{token}"
    return notify.verify_email(row["email"], row["name"], link, lang)


@router.post("/auth/signup")
def signup(body: SignupBody, request: Request):
    _too_many(signup_limiter, client_ip(request), "sign-ups from this network")
    if body.website.strip():  # the hidden field was filled in: a bot
        raise HTTPException(status_code=400, detail="Please try again.")
    email = _check_email(body.email)
    name = body.company_name.strip()
    if len(name) < 2:
        raise HTTPException(status_code=400, detail="Please enter your company's name.")
    if store.email_in_use(email):
        raise HTTPException(status_code=409, detail="An account with this email already exists. Try signing in.")
    must_confirm = confirm_required()
    try:
        row = store.create_company(name=name, slug=make_slug(name), email=email,
                                   password_hash=hash_password(body.password), default_language=_check_lang(body.language),
                                   email_verified=not must_confirm)
    except store.Conflict:
        raise HTTPException(status_code=409, detail="An account with this email already exists. Try signing in.")
    sent = _send_verify(row, request, body.language) if must_confirm else False
    out = {"token": _session_for(row), "company": _company_out(row), "verificationSent": sent}
    return out


class VerifyBody(BaseModel):
    token: str = Field(max_length=2000)


@router.post("/auth/verify")
def verify_email(body: VerifyBody):
    data = unsign("verify", body.token.strip())
    row = store.get_company(data.get("cid")) if isinstance(data, dict) else None
    if not row or row["email"] != data.get("e"):
        raise HTTPException(status_code=400, detail="This confirmation link has expired. Sign in and ask for a new one.")
    row = store.update_company(row["id"], email_verified=True)
    return {"verified": True, "company": store.company_public(row)}


@router.post("/me/verify/resend")
def resend_verification(request: Request, company=Depends(owner_only)):
    if company.get("email_verified", True):
        return {"sent": False, "verified": True}
    _too_many(verify_resend_limiter, company["id"], "confirmation emails")
    if not mailer.configured():
        raise HTTPException(status_code=503, detail="Email isn't set up yet, so we can't send the confirmation now.")
    if not _send_verify(company, request, company.get("default_language") or "en"):
        raise HTTPException(status_code=502, detail="We couldn't send the email just now. Please try again in a few minutes.")
    return {"sent": True}


@router.post("/auth/login")
def login(body: LoginBody, request: Request):
    email = (body.email or "").strip().lower()
    _too_many(login_limiter, f"{client_ip(request)}|{email}", "sign-in attempts")
    row = store.get_company_by_email(email) if email else None
    member = None
    if not row and email:
        member = store.get_member_by_email(email)
        row = store.get_company(member["company_id"]) if member else None
    hashed = member["password_hash"] if member else (row["password_hash"] if row else "")
    if not row or not verify_password(body.password, hashed):
        raise HTTPException(status_code=401, detail="That email and password don't match an account.")
    company = dict(row)
    company["_actor"] = _actor(row, member)
    return {"token": _session_for(row, member), "company": _company_out(company)}


# ---------- password reset ----------
# A reset link is a signed token for one company that lasts 30 minutes. It also carries a fingerprint
# of the current password, so it stops working as soon as the password changes (it works once).

def _site_base(request: Request) -> str:
    """Where the link in the email points. Only addresses this server already trusts are used,
    so nobody can make the email point to their own site."""
    default = (os.getenv("SITE_URL") or "https://recrify.pages.dev").strip().rstrip("/")
    origin = (request.headers.get("origin") or "").strip().rstrip("/")
    if not origin:  # some browsers send only the page address (Referer); keep just its scheme and host
        m = re.match(r"^(https?://[^/?#]+)", (request.headers.get("referer") or "").strip())
        origin = m.group(1) if m else ""
    if not origin:
        return default
    allowed = [default] + [o.strip().strip("\"'`").rstrip("/") for o in os.getenv("ALLOWED_ORIGINS", "").split(",") if o.strip()]
    if origin in allowed:
        return origin
    for a in allowed:  # Cloudflare Pages previews of an allowed site, e.g. https://fix.recrify.pages.dev
        m = re.match(r"^https://([a-z0-9-]+\.pages\.dev)$", a)
        if m and re.match(r"^https://[a-z0-9-]+\." + re.escape(m.group(1)) + r"$", origin):
            return origin
    return default


def _reset_email(company, link, lang):
    name = company["name"]
    if lang.startswith("ar"):
        subject = "إعادة تعيين كلمة المرور في Recrify"
        text = (f"مرحباً،\n\nطلب أحدهم إعادة تعيين كلمة المرور لحساب {name} في Recrify.\n"
                f"لتعيين كلمة مرور جديدة، افتح هذا الرابط خلال 30 دقيقة:\n{link}\n\n"
                "إذا لم تطلب ذلك، فتجاهل هذه الرسالة وستبقى كلمة مرورك كما هي.\n\nRecrify")
        html = (f'<div dir="rtl" style="font-family:Arial,sans-serif;line-height:1.6">'
                f"<p>مرحباً،</p><p>طلب أحدهم إعادة تعيين كلمة المرور لحساب <b>{_esc(name)}</b> في Recrify.</p>"
                f'<p><a href="{link}" style="background:#b45309;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none">تعيين كلمة مرور جديدة</a></p>'
                "<p>ينتهي الرابط بعد 30 دقيقة ويعمل مرة واحدة. إذا لم تطلب ذلك، فتجاهل هذه الرسالة وستبقى كلمة مرورك كما هي.</p><p>Recrify</p></div>")
    else:
        subject = "Reset your Recrify password"
        text = (f"Hello,\n\nSomeone asked to reset the password for {name} on Recrify.\n"
                f"To set a new password, open this link within 30 minutes:\n{link}\n\n"
                "If this wasn't you, ignore this email and your password stays the same.\n\nRecrify")
        html = ('<div style="font-family:Arial,sans-serif;line-height:1.6">'
                f"<p>Hello,</p><p>Someone asked to reset the password for <b>{_esc(name)}</b> on Recrify.</p>"
                f'<p><a href="{link}" style="background:#b45309;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none">Set a new password</a></p>'
                "<p>The link works once and expires in 30 minutes. If this wasn't you, ignore this email and your password stays the same.</p><p>Recrify</p></div>")
    return subject, html, text


def _esc(s):
    return str(s).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace('"', "&quot;")


def _pw_fingerprint(row):
    return hashlib.sha256(row["password_hash"].encode()).hexdigest()[:12]


@router.post("/auth/forgot")
def forgot_password(body: ForgotBody, request: Request):
    if not mailer.configured():
        raise HTTPException(status_code=503, detail="Password reset by email isn't set up yet. Please contact us and we'll help you get back in.")
    email = (body.email or "").strip().lower()
    if not EMAIL_RE.match(email):
        raise HTTPException(status_code=400, detail="Please enter a valid email address.")
    _too_many(forgot_ip_limiter, client_ip(request), "reset requests")
    # The same answer whether or not the account exists, so this can't be used to find out who has one.
    if forgot_email_limiter.allow(email):
        row = store.get_company_by_email(email)
        member = None if row else store.get_member_by_email(email)
        if member:
            row = store.get_company(member["company_id"])
        if row:
            payload = {"cid": row["id"], "pv": _pw_fingerprint(member or row)}
            if member:
                payload["mid"] = member["id"]
            token = sign("reset", payload, RESET_TTL)
            link = f"{_site_base(request)}/#/reset/{token}"
            subject, html, text = _reset_email(row, link, (body.language or "en").lower())
            if not mailer.send(email, subject, html, text):
                raise HTTPException(status_code=502, detail="We couldn't send the email just now. Please try again in a few minutes.")
    return {"sent": True}


@router.post("/auth/reset")
def reset_password(body: ResetBody, request: Request):
    _too_many(reset_limiter, client_ip(request), "reset attempts")
    data = unsign("reset", body.token.strip())
    if not isinstance(data, dict):
        data = {}
    row = store.get_company(data.get("cid")) if data else None
    member = store.get_member(data["mid"]) if row and data.get("mid") else None
    target = member if data.get("mid") else row
    if not row or not target or _pw_fingerprint(target) != data.get("pv"):
        raise HTTPException(status_code=400, detail="This reset link has expired or was already used. Please ask for a new one.")
    if member:
        member = store.update_member(member["id"], password_hash=hash_password(body.password))
    else:
        row = store.update_company(row["id"], password_hash=hash_password(body.password))
    company = dict(row)
    company["_actor"] = _actor(row, member)
    return {"token": _session_for(row, member), "company": _company_out(company)}


@router.get("/me")
def me(company=Depends(current_company)):
    return {"company": _company_out(company)}


@router.patch("/me")
def patch_me(body: CompanyPatch, company=Depends(owner_only)):
    fields = {}
    if body.name is not None:
        fields["name"] = body.name.strip()
    if body.about is not None:
        fields["about"] = body.about.strip()
    if body.website is not None:
        w = body.website.strip()
        if w and not re.match(r"^https?://[^\s/$.?#].[^\s]*$", w, re.IGNORECASE):
            raise HTTPException(status_code=400, detail="Please enter a full website address, like https://example.com.")
        fields["website"] = w
    if body.defaultLanguage is not None:
        fields["default_language"] = _check_lang(body.defaultLanguage)
    if body.notifyCandidates is not None:
        fields["notify_candidates"] = bool(body.notifyCandidates)
    row = dict(store.update_company(company["id"], **fields))
    row["_actor"] = company["_actor"]
    return {"company": _company_out(row)}


@router.post("/me/password")
def change_password(body: PasswordBody, company=Depends(current_company)):
    member = company.get("_member")
    if not verify_password(body.current, (member or company)["password_hash"]):
        raise HTTPException(status_code=400, detail="Your current password isn't right.")
    if member:
        member = store.update_member(member["id"], password_hash=hash_password(body.new))
        row = store.get_company(company["id"])
    else:
        row = store.update_company(company["id"], password_hash=hash_password(body.new))
    out = dict(row)
    out["_actor"] = _actor(row, member)
    return {"token": _session_for(row, member), "company": _company_out(out)}


@router.post("/me/delete")
def delete_account(body: DeleteAccountBody, company=Depends(owner_only)):
    if not verify_password(body.password, company["password_hash"]):
        raise HTTPException(status_code=400, detail="Your password isn't right.")
    store.delete_company(company["id"])
    return {"deleted": True}


@router.get("/workspace")
def workspace(company=Depends(current_company)):
    cid = company["id"]
    return {
        "company": _company_out(company),
        "team": [store.member_out(m) for m in store.list_members(cid)],
        "jobs": [store.job_out(j) for j in store.list_jobs(cid)],
        "applications": [store.application_out(a, t) for a, t in store.list_applications(cid)],
        "sourced": [store.sourced_out(s) for s in store.list_sourced(cid)],
    }


# ---------- roles ----------

def _job_status(value):
    if value not in store.JOB_STATUSES:
        raise HTTPException(status_code=400, detail="A role is either open or closed.")
    return value


@router.post("/jobs")
def create_job(body: JobBody, company=Depends(current_company)):
    row = store.create_job(company["id"], title=body.title.strip(), requirements=body.requirements.strip(),
                           question_count=body.questionCount, weight_resume=round(body.weightResume, 4),
                           status=_job_status(body.status), criteria=[c.model_dump() for c in body.criteria])
    return {"job": store.job_out(row)}


@router.patch("/jobs/{job_id}")
def patch_job(job_id: str, body: JobPatch, company=Depends(current_company)):
    if not store.get_job(company["id"], job_id):
        raise HTTPException(status_code=404, detail="This role no longer exists.")
    fields = {}
    if body.title is not None:
        fields["title"] = body.title.strip()
    if body.requirements is not None:
        fields["requirements"] = body.requirements.strip()
    if body.questionCount is not None:
        fields["question_count"] = body.questionCount
    if body.weightResume is not None:
        fields["weight_resume"] = round(body.weightResume, 4)
    if body.status is not None:
        fields["status"] = _job_status(body.status)
    if body.criteria is not None:
        fields["criteria"] = [c.model_dump() for c in body.criteria]
    return {"job": store.job_out(store.update_job(company["id"], job_id, **fields))}


@router.delete("/jobs/{job_id}")
def remove_job(job_id: str, company=Depends(current_company)):
    if not store.delete_job(company["id"], job_id):
        raise HTTPException(status_code=404, detail="This role no longer exists.")
    return {"deleted": True}


@router.delete("/jobs/{job_id}/applications")
def remove_job_applications(job_id: str, company=Depends(current_company)):
    return {"deleted": store.delete_applications_for_job(company["id"], job_id)}


# ---------- candidates ----------

def _applied_themselves(row):
    """Only people who applied on the careers page get emails, not CVs a company uploaded."""
    ats = store._loads(row.get("ats"), {})
    return ats.get("source") != "upload" and not (row.get("email") or "").endswith("@no-email.invalid")


@router.patch("/applications/{app_id}")
def patch_application(app_id: str, body: ApplicationPatch, request: Request, tasks: BackgroundTasks, company=Depends(current_company)):
    row, _ = store.get_application(company["id"], app_id)
    if not row:
        raise HTTPException(status_code=404, detail="This candidate no longer exists.")
    old_status = row["status"]
    fields = {}
    if body.status is not None:
        if body.status not in store.APPLICATION_STATUSES:
            raise HTTPException(status_code=400, detail="Unknown decision.")
        fields["status"] = body.status
    if body.notes is not None:
        fields["notes"] = body.notes
    row, title = store.update_application(company["id"], app_id, **fields)
    emailed = False
    new_status = fields.get("status")
    if (new_status and new_status != old_status and new_status != "new" and company.get("notify_candidates", True)
            and _applied_themselves(row) and mailer.configured()):
        link = f"{_site_base(request)}/#/status/{row['public_code']}"
        tasks.add_task(notify.stage_changed, row["email"], row["name"], title, company["name"], new_status, link, row["language"])
        emailed = True
    return {"application": store.application_out(row, title), "emailed": emailed}


@router.delete("/applications/{app_id}")
def remove_application(app_id: str, company=Depends(current_company)):
    if not store.delete_application(company["id"], app_id):
        raise HTTPException(status_code=404, detail="This candidate no longer exists.")
    return {"deleted": True}


# ---------- sourcing ----------

def _clean_sourced(data: dict):
    allowed = ("name", "headline", "location", "profileUrl", "cvUrl", "email", "phone", "source", "notes", "status", "resumeText")
    out = {}
    for k in allowed:
        v = data.get(k)
        if v is None:
            continue
        out[k] = str(v)[:5000]
    return out


@router.post("/sourced")
def add_sourced(body: SourcedBody, company=Depends(current_company)):
    if not store.get_job(company["id"], body.jobId):
        raise HTTPException(status_code=404, detail="This role no longer exists.")
    row = store.create_sourced(company["id"], body.jobId, _clean_sourced(body.data))
    return {"candidate": store.sourced_out(row)}


@router.patch("/sourced/{sid}")
def patch_sourced(sid: str, body: SourcedPatch, company=Depends(current_company)):
    row = store.get_sourced(company["id"], sid)
    if not row:
        raise HTTPException(status_code=404, detail="This candidate no longer exists.")
    data = store.sourced_out(row)
    for k in ("id", "jobId", "createdAt"):
        data.pop(k, None)
    data.update(_clean_sourced(body.data))
    return {"candidate": store.sourced_out(store.update_sourced(company["id"], sid, data))}


@router.delete("/sourced/{sid}")
def remove_sourced(sid: str, company=Depends(current_company)):
    if not store.delete_sourced(company["id"], sid):
        raise HTTPException(status_code=404, detail="This candidate no longer exists.")
    return {"deleted": True}


# ---------- public careers pages ----------

def _public_company(slug):
    row = store.get_company_by_slug((slug or "").lower())
    if not row:
        raise HTTPException(status_code=404, detail="This careers page doesn't exist.")
    return row


@router.get("/public/jobs")
def public_jobs():
    """Every open role on Recrify, for job seekers. Only what a careers page already shows."""
    out = []
    for row in store.list_public_jobs():
        job = store.job_out(row)
        job["company"] = {"name": row["company_name"], "slug": row["company_slug"]}
        out.append(job)
    return {"jobs": out}


@router.get("/public/companies/{slug}")
def public_company(slug: str):
    row = _public_company(slug)
    jobs = store.list_jobs(row["id"], only_open=True) if row.get("email_verified", True) else []
    return {"company": store.company_public(row), "jobs": [store.job_out(j) for j in jobs]}


@router.get("/public/companies/{slug}/jobs/{job_id}")
def public_job(slug: str, job_id: str):
    row = _public_company(slug)
    job = store.get_job(row["id"], job_id)
    if not job or not row.get("email_verified", True):
        raise HTTPException(status_code=404, detail="This role isn't available.")
    return {"company": store.company_public(row), "job": store.job_out(job)}


@router.post("/public/companies/{slug}/jobs/{job_id}/applications")
def public_apply(slug: str, job_id: str, body: ApplyBody, request: Request, tasks: BackgroundTasks):
    _too_many(apply_limiter, client_ip(request), "applications from this network")
    if body.website.strip():  # the hidden field was filled in: a bot
        raise HTTPException(status_code=400, detail="Please try again.")
    row = _public_company(slug)
    job = store.get_job(row["id"], job_id)
    if not job or not row.get("email_verified", True):
        raise HTTPException(status_code=404, detail="This role isn't available.")
    if job["status"] != "open":
        raise HTTPException(status_code=410, detail="This role is no longer accepting applications.")
    if not body.consent:
        raise HTTPException(status_code=400, detail="Please agree to how your application will be used.")
    email = _check_email(body.email)
    resume = unsign("resume", body.resumeToken)
    interview = unsign("interview", body.interviewToken)
    if not isinstance(resume, dict) or not isinstance(interview, dict):
        raise HTTPException(status_code=400, detail="Your application has expired. Please upload your resume again.")
    jh = text_hash(job["requirements"])
    if resume.get("jh") != jh or interview.get("jh") != jh:
        raise HTTPException(status_code=409, detail="This role was updated while you were applying. Please start your application again.")
    if (resume.get("ch") or "") != criteria_hash(store._loads(job.get("criteria"), [])):
        raise HTTPException(status_code=409, detail="This role was updated while you were applying. Please start your application again.")
    if resume.get("rh") != interview.get("rh"):
        raise HTTPException(status_code=400, detail="Your interview doesn't match the uploaded resume. Please start again.")
    wr = float(job["weight_resume"])
    resume_score = max(0, min(100, int(resume.get("score") or 0)))
    interview_score = max(0, min(100, int(interview.get("score") or 0)))
    final_score = max(0, min(100, round(resume_score * wr + interview_score * (1 - wr))))
    try:
        app_row = store.create_application(row["id"], job_id, {
            "name": body.name.strip(), "email": email, "phone": body.phone.strip(),
            "language": _check_lang(body.language),
            "resume_score": resume_score, "interview_score": interview_score, "final_score": final_score,
            "ats": resume.get("ats") or {}, "resume_text": resume.get("text") or "",
            "interviews": interview.get("answers") or [], "interview_summary": interview.get("summary") or "",
        })
    except store.Conflict:
        raise HTTPException(status_code=409, detail="You've already applied for this role with this email address.")
    store.count_usage("applications")
    if mailer.configured() and row.get("notify_candidates", True) is not False:
        link = f"{_site_base(request)}/#/status/{app_row['public_code']}"
        tasks.add_task(notify.application_received, email, body.name.strip(), job["title"], row["name"],
                       app_row["public_code"], link, _check_lang(body.language))
    return {"publicCode": app_row["public_code"], "finalScore": final_score,
            "resumeScore": resume_score, "interviewScore": interview_score}


# Candidates see a gentle status; a hire stays "in progress" until the company contacts them.
STATUS_FOR_CANDIDATE = {"new": "received", "shortlisted": "in_progress", "interview": "in_progress", "offer": "in_progress",
                        "hired": "in_progress", "rejected": "closed"}


@router.get("/public/applications/{code}")
def public_status(code: str, request: Request):
    _too_many(status_limiter, client_ip(request), "status checks")
    if not re.fullmatch(r"[A-Za-z0-9]{6,40}", code or ""):
        raise HTTPException(status_code=404, detail="We couldn't find an application with this reference.")
    row = store.application_status_by_code(code)
    if not row:
        raise HTTPException(status_code=404, detail="We couldn't find an application with this reference.")
    return {
        "status": STATUS_FOR_CANDIDATE.get(row["status"], "received"),
        "jobTitle": row["title"], "companyName": row["company_name"], "companySlug": row["slug"],
        "submittedAt": store._iso(row["created_at"]), "updatedAt": store._iso(row["updated_at"]),
    }


class DeleteApplicationBody(BaseModel):
    email: str = Field(max_length=254)


delete_app_limiter = RateLimiter(10, 3600)


@router.post("/public/applications/{code}/delete")
def delete_my_application(code: str, body: DeleteApplicationBody, request: Request):
    """A candidate deletes their application and everything in it (resume text, answers, scores).
    They need the reference and the email they applied with, so a reference alone isn't enough."""
    _too_many(delete_app_limiter, client_ip(request), "delete requests")
    email = (body.email or "").strip().lower()
    if not re.fullmatch(r"[A-Za-z0-9]{6,40}", code or "") or not EMAIL_RE.match(email):
        raise HTTPException(status_code=404, detail="We couldn't find an application with this reference and email.")
    if not store.delete_application_by_code(code, email):
        raise HTTPException(status_code=404, detail="We couldn't find an application with this reference and email.")
    return {"deleted": True}


# ---------- contact, complaints and feedback ----------

class MessageBody(BaseModel):
    kind: str = "contact"
    name: str = Field(default="", max_length=200)
    email: str = Field(max_length=254)
    subject: str = Field(default="", max_length=200)
    message: str = Field(max_length=5000)
    reference: str = Field(default="", max_length=120)
    companySlug: str = Field(default="", max_length=80)
    language: str = Field(default="en", max_length=10)
    website: str = Field(default="", max_length=200)  # left empty by people; filled by spam bots


class MessageStatusBody(BaseModel):
    status: str


@router.post("/public/messages")
def send_message(body: MessageBody, request: Request):
    """Anyone can send Recrify, or a company on Recrify, a message, a complaint or feedback."""
    _too_many(message_limiter, client_ip(request), "messages from this network")
    if body.website.strip():
        # Looks like a spam bot. Answer as usual so it doesn't try again, and keep nothing.
        return {"ok": True, "reference": "MSG-" + hashlib.sha256(body.email.encode()).hexdigest()[:8].upper()}
    kind = body.kind if body.kind in store.MESSAGE_KINDS else "contact"
    email = _check_email(body.email)
    text = (body.message or "").strip()
    if len(text) < 10:
        raise HTTPException(status_code=400, detail="Please write a little more, at least 10 characters.")
    company_id = None
    slug = (body.companySlug or "").strip().lower()
    if slug and slug != "demo":
        row = store.get_company_by_slug(slug)
        if not row:
            raise HTTPException(status_code=404, detail="This company isn't on Recrify.")
        company_id = row["id"]
    msg = store.create_message(
        company_id=company_id, kind=kind, name=(body.name or "").strip()[:200], email=email,
        subject=(body.subject or "").strip()[:200], body=text[:5000], reference=(body.reference or "").strip()[:120],
        language="ar" if (body.language or "").startswith("ar") else "en",
    )
    return {"ok": True, "reference": msg["id"].split("_", 1)[1][:8].upper()}


@router.get("/messages")
def company_messages(company=Depends(current_company)):
    return {"messages": [store.message_out(r) for r in store.list_messages(company["id"])]}


@router.patch("/messages/{message_id}")
def company_message_status(message_id: str, body: MessageStatusBody, company=Depends(current_company)):
    if body.status not in store.MESSAGE_STATUSES:
        raise HTTPException(status_code=400, detail="Unknown status.")
    row = store.update_message(message_id, company["id"], body.status)
    if not row:
        raise HTTPException(status_code=404, detail="Message not found.")
    return {"message": store.message_out(row)}


@router.delete("/messages/{message_id}")
def company_message_delete(message_id: str, company=Depends(current_company)):
    if not store.delete_message(message_id, company["id"]):
        raise HTTPException(status_code=404, detail="Message not found.")
    return {"ok": True}


def require_admin(request: Request, x_admin_token: str = Header(default="")):
    """Recrify's own inbox. It opens only with the ADMIN_TOKEN set on the server."""
    expected = (os.getenv("ADMIN_TOKEN") or "").strip()
    if len(expected) < 16:
        raise HTTPException(status_code=503, detail="The admin inbox isn't set up on the server yet.")
    ip = client_ip(request)
    # Only wrong keys count, so guessing is slow but the inbox itself is never limited.
    if admin_limiter.blocked(ip):
        raise HTTPException(status_code=429, detail="Too many wrong keys. Please wait 15 minutes and try again.")
    if not hmac.compare_digest(x_admin_token.strip().encode(), expected.encode()):
        admin_limiter.allow(ip)
        raise HTTPException(status_code=401, detail="That admin key isn't right.")
    return True


@router.get("/admin/messages")
def admin_messages(_=Depends(require_admin)):
    return {"messages": [store.message_out(r) for r in store.list_messages(None)]}


@router.patch("/admin/messages/{message_id}")
def admin_message_status(message_id: str, body: MessageStatusBody, _=Depends(require_admin)):
    if body.status not in store.MESSAGE_STATUSES:
        raise HTTPException(status_code=400, detail="Unknown status.")
    row = store.update_message(message_id, None, body.status)
    if not row:
        raise HTTPException(status_code=404, detail="Message not found.")
    return {"message": store.message_out(row)}


@router.delete("/admin/messages/{message_id}")
def admin_message_delete(message_id: str, _=Depends(require_admin)):
    if not store.delete_message(message_id, None):
        raise HTTPException(status_code=404, detail="Message not found.")
    return {"ok": True}


# ---------- team: colleagues who review the same roles ----------

class InviteBody(BaseModel):
    email: str = Field(max_length=254)
    language: str = "en"


class AcceptInviteBody(BaseModel):
    token: str = Field(max_length=2000)
    name: str = Field(min_length=2, max_length=120)
    password: str = Field(min_length=8, max_length=200)


MAX_TEAM = 20


@router.get("/team")
def list_team(company=Depends(current_company)):
    return {"team": [store.member_out(m) for m in store.list_members(company["id"])]}


@router.post("/team/invite")
def invite_member(body: InviteBody, request: Request, company=Depends(owner_only)):
    """The owner invites a colleague by email. Without email set up, the link comes back to share by hand."""
    _too_many(invite_limiter, company["id"], "invites")
    email = _check_email(body.email)
    if store.email_in_use(email):
        raise HTTPException(status_code=409, detail="This email already has a Recrify account.")
    if len(store.list_members(company["id"])) >= MAX_TEAM:
        raise HTTPException(status_code=400, detail=f"A team can have up to {MAX_TEAM} people.")
    token = sign("invite", {"cid": company["id"], "e": email}, INVITE_TTL)
    link = f"{_site_base(request)}/#/join/{token}"
    sent = notify.team_invite(email, company["name"], company["email"], link, body.language) if mailer.configured() else False
    return {"sent": sent, "link": None if sent else link}


@router.get("/auth/invite/{token}")
def read_invite(token: str):
    data = unsign("invite", token.strip())
    row = store.get_company(data.get("cid")) if isinstance(data, dict) else None
    if not row:
        raise HTTPException(status_code=400, detail="This invite has expired. Ask for a new one.")
    return {"companyName": row["name"], "email": data["e"], "taken": store.email_in_use(data["e"])}


@router.post("/auth/accept-invite")
def accept_invite(body: AcceptInviteBody, request: Request):
    _too_many(reset_limiter, client_ip(request), "attempts")
    data = unsign("invite", body.token.strip())
    row = store.get_company(data.get("cid")) if isinstance(data, dict) else None
    if not row:
        raise HTTPException(status_code=400, detail="This invite has expired. Ask for a new one.")
    if store.email_in_use(data["e"]):
        raise HTTPException(status_code=409, detail="This email already has a Recrify account. Try signing in.")
    try:
        member = store.create_member(row["id"], email=data["e"], name=body.name, password_hash=hash_password(body.password))
    except store.Conflict:
        raise HTTPException(status_code=409, detail="This email already has a Recrify account. Try signing in.")
    company = dict(row)
    company["_actor"] = _actor(row, member)
    return {"token": _session_for(row, member), "company": _company_out(company)}


@router.delete("/team/{member_id}")
def remove_member(member_id: str, company=Depends(current_company)):
    """The owner removes anyone; a member can remove only themselves (leave the team)."""
    actor = company["_actor"]
    if actor["kind"] != "owner" and actor["id"] != member_id:
        raise HTTPException(status_code=403, detail="Only the account owner can do this.")
    if not store.delete_member(company["id"], member_id):
        raise HTTPException(status_code=404, detail="This person isn't on the team.")
    return {"removed": True}


# ---------- admin: problems and usage ----------

@router.get("/admin/problems")
def admin_problems(_=Depends(require_admin)):
    return {"problems": store.list_problems(), "alertsTo": bool((os.getenv("ALERT_EMAIL") or "").strip()), "emailReady": mailer.configured()}


@router.delete("/admin/problems")
def admin_clear_problems(_=Depends(require_admin)):
    store.clear_problems()
    return {"cleared": True}


@router.get("/admin/usage")
def admin_usage(_=Depends(require_admin)):
    try:
        limit = int((os.getenv("AI_DAILY_LIMIT") or "2000").strip())
    except ValueError:
        limit = 2000
    return {"usage": store.usage_summary(), "aiDailyLimit": limit}
