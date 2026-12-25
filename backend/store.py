"""Storage for company accounts, roles, applications and sourced candidates.

Uses the database in DATABASE_URL (for example a free Supabase Postgres).
Without DATABASE_URL it falls back to a local SQLite file, which is fine for
local runs and tests but is wiped whenever the host rebuilds the server.
"""
import json
import os
import secrets
import tempfile
import uuid
from datetime import datetime, timezone

from sqlalchemy import (
    Boolean, Column, DateTime, Float, ForeignKey, Integer, MetaData, String, Table, Text,
    UniqueConstraint, create_engine, delete, func, insert, select, update,
)
from sqlalchemy.exc import IntegrityError

metadata = MetaData()

companies = Table(
    "recrify_companies", metadata,
    Column("id", String(40), primary_key=True),
    Column("name", String(120), nullable=False),
    Column("slug", String(80), nullable=False, unique=True),
    Column("email", String(254), nullable=False, unique=True),
    Column("password_hash", String(255), nullable=False),
    Column("about", Text, nullable=False, default=""),
    Column("website", String(255), nullable=False, default=""),
    Column("default_language", String(10), nullable=False, default="en-US"),
    Column("created_at", DateTime(timezone=True), nullable=False),
    # Accounts from before email confirmation count as confirmed.
    Column("email_verified", Boolean, nullable=False, default=True, server_default="1"),
    Column("notify_candidates", Boolean, nullable=False, default=True, server_default="1"),
)

jobs = Table(
    "recrify_jobs", metadata,
    Column("id", String(40), primary_key=True),
    Column("company_id", String(40), ForeignKey("recrify_companies.id", ondelete="CASCADE"), nullable=False, index=True),
    Column("title", String(200), nullable=False),
    Column("requirements", Text, nullable=False),
    Column("question_count", Integer, nullable=False, default=4),
    Column("weight_resume", Float, nullable=False, default=0.6),
    Column("status", String(20), nullable=False, default="open"),
    Column("created_at", DateTime(timezone=True), nullable=False),
    Column("updated_at", DateTime(timezone=True), nullable=False),
    # Key requirements the company picked: [{"text", "mustHave", "weight"}], as JSON.
    Column("criteria", Text, nullable=False, default="[]", server_default="[]"),
)

applications = Table(
    "recrify_applications", metadata,
    Column("id", String(40), primary_key=True),
    Column("public_code", String(40), nullable=False, unique=True),
    Column("company_id", String(40), ForeignKey("recrify_companies.id", ondelete="CASCADE"), nullable=False, index=True),
    Column("job_id", String(40), ForeignKey("recrify_jobs.id", ondelete="CASCADE"), nullable=False, index=True),
    Column("name", String(200), nullable=False),
    Column("email", String(254), nullable=False),
    Column("phone", String(40), nullable=False, default=""),
    Column("language", String(10), nullable=False, default="en-US"),
    Column("resume_score", Integer, nullable=False, default=0),
    Column("interview_score", Integer, nullable=False, default=0),
    Column("final_score", Integer, nullable=False, default=0),
    Column("ats", Text, nullable=False, default="{}"),
    Column("resume_text", Text, nullable=False, default=""),
    Column("interviews", Text, nullable=False, default="[]"),
    Column("interview_summary", Text, nullable=False, default=""),
    Column("status", String(20), nullable=False, default="new"),
    Column("notes", Text, nullable=False, default=""),
    Column("started_at", DateTime(timezone=True), nullable=True),
    Column("completed_at", DateTime(timezone=True), nullable=True),
    Column("created_at", DateTime(timezone=True), nullable=False),
    Column("updated_at", DateTime(timezone=True), nullable=False),
    UniqueConstraint("job_id", "email", name="uq_recrify_application_job_email"),
)

sourced = Table(
    "recrify_sourced", metadata,
    Column("id", String(40), primary_key=True),
    Column("company_id", String(40), ForeignKey("recrify_companies.id", ondelete="CASCADE"), nullable=False, index=True),
    Column("job_id", String(40), nullable=False, index=True),
    Column("data", Text, nullable=False, default="{}"),
    Column("created_at", DateTime(timezone=True), nullable=False),
    Column("updated_at", DateTime(timezone=True), nullable=False),
)

# Contact, complaint and feedback messages. A message about one company's careers page or
# role goes to that company's inbox (company_id set); the rest go to Recrify's own inbox.
messages = Table(
    "recrify_messages",
    metadata,
    Column("id", String(40), primary_key=True),
    Column("company_id", String(40), ForeignKey("recrify_companies.id", ondelete="CASCADE"), nullable=True, index=True),
    Column("kind", String(20), nullable=False, default="contact"),
    Column("name", String(200), nullable=False, default=""),
    Column("email", String(254), nullable=False),
    Column("subject", String(200), nullable=False, default=""),
    Column("body", Text, nullable=False),
    Column("reference", String(120), nullable=False, default=""),
    Column("language", String(10), nullable=False, default="en"),
    Column("status", String(20), nullable=False, default="new"),
    Column("created_at", DateTime(timezone=True), nullable=False),
    Column("updated_at", DateTime(timezone=True), nullable=False),
)

# Colleagues a company invited to review its roles. They sign in with their own email and password.
members = Table(
    "recrify_members",
    metadata,
    Column("id", String(40), primary_key=True),
    Column("company_id", String(40), ForeignKey("recrify_companies.id", ondelete="CASCADE"), nullable=False, index=True),
    Column("email", String(254), nullable=False, unique=True),
    Column("name", String(120), nullable=False, default=""),
    Column("password_hash", String(255), nullable=False),
    Column("created_at", DateTime(timezone=True), nullable=False),
)

# Server problems, grouped by where they happened, for the admin page and alert emails.
problems = Table(
    "recrify_problems",
    metadata,
    Column("id", String(40), primary_key=True),
    Column("key", String(200), nullable=False, unique=True),
    Column("where", String(200), nullable=False, default=""),
    Column("message", Text, nullable=False, default=""),
    Column("count", Integer, nullable=False, default=1),
    Column("first_at", DateTime(timezone=True), nullable=False),
    Column("last_at", DateTime(timezone=True), nullable=False),
)

# How much the site is used each day (AI calls, applications, uploads), to keep an eye on free limits.
usage = Table(
    "recrify_usage",
    metadata,
    Column("day", String(10), primary_key=True),
    Column("kind", String(30), primary_key=True),
    Column("count", Integer, nullable=False, default=0),
)

MESSAGE_KINDS = ("contact", "complaint", "feedback")
MESSAGE_STATUSES = ("new", "in_progress", "resolved")

APPLICATION_STATUSES = ("new", "shortlisted", "interview", "offer", "hired", "rejected")
JOB_STATUSES = ("open", "closed")


class Conflict(Exception):
    """A unique value (email, careers link, application) is already taken."""


def _clean(value):
    v = (value or "").strip().strip("\"'`")
    return v


def database_url() -> str:
    url = _clean(os.getenv("DATABASE_URL"))
    if url.startswith("DATABASE_URL="):
        url = url.split("=", 1)[1].strip()
    if not url:
        path = _clean(os.getenv("SQLITE_PATH"))
        if not path:
            here = os.path.dirname(os.path.abspath(__file__))
            # Some hosts run the app from a folder it can't write to; use the temporary folder then.
            folder = here if os.access(here, os.W_OK) else tempfile.gettempdir()
            path = os.path.join(folder, "recrify_local.db")
        return f"sqlite:///{path}"
    # Supabase and Heroku style addresses start with postgres://
    if url.startswith("postgres://"):
        url = "postgresql+psycopg2://" + url[len("postgres://"):]
    elif url.startswith("postgresql://"):
        url = "postgresql+psycopg2://" + url[len("postgresql://"):]
    return url


def database_kind(url: str | None = None) -> str:
    u = url or database_url()
    if u.startswith("sqlite"):
        return "sqlite"
    if u.startswith("postgresql"):
        return "postgres"
    return u.split(":", 1)[0]


_engine = None


def engine():
    global _engine
    if _engine is None:
        url = database_url()
        kwargs = {"pool_pre_ping": True, "future": True}
        if url.startswith("sqlite"):
            kwargs["connect_args"] = {"check_same_thread": False}
        else:
            kwargs.update(pool_size=3, max_overflow=2, pool_recycle=300)
        _engine = create_engine(url, **kwargs)
        if url.startswith("sqlite"):
            from sqlalchemy import event

            @event.listens_for(_engine, "connect")
            def _fk_on(dbapi_conn, _):
                cur = dbapi_conn.cursor()
                cur.execute("PRAGMA foreign_keys=ON")
                cur.close()
        metadata.create_all(_engine)
        _add_missing_columns(_engine)
    return _engine


_NEW_COLUMNS = [
    ("recrify_jobs", "criteria", "TEXT NOT NULL DEFAULT '[]'"),
    ("recrify_companies", "email_verified", "BOOLEAN NOT NULL DEFAULT TRUE"),
    ("recrify_companies", "notify_candidates", "BOOLEAN NOT NULL DEFAULT TRUE"),
]


def _add_missing_columns(eng):
    """create_all doesn't change tables that already exist, so new columns are added here."""
    from sqlalchemy import inspect, text
    insp = inspect(eng)
    for table, col, ddl in _NEW_COLUMNS:
        if col not in {c["name"] for c in insp.get_columns(table)}:
            if eng.dialect.name == "sqlite":
                ddl = ddl.replace("TRUE", "1").replace("FALSE", "0")
            with eng.begin() as c:
                c.execute(text(f"ALTER TABLE {table} ADD COLUMN {col} {ddl}"))


def reset_engine_for_tests():
    global _engine
    if _engine is not None:
        _engine.dispose()
    _engine = None


def now():
    return datetime.now(timezone.utc)


def _iso(dt):
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.isoformat()


def _new_id(prefix):
    return f"{prefix}_{uuid.uuid4().hex[:20]}"


def _loads(text, fallback):
    try:
        v = json.loads(text or "")
        return v if v is not None else fallback
    except Exception:
        return fallback


# ---------- shapes returned to the website (camelCase, like the browser data) ----------

def company_public(row):
    return {
        "id": row["id"], "name": row["name"], "slug": row["slug"],
        "about": row["about"] or "", "website": row["website"] or "",
        "defaultLanguage": row["default_language"] or "en-US",
    }


def company_private(row):
    out = company_public(row)
    out.update({"email": row["email"], "createdAt": _iso(row["created_at"]),
                "emailVerified": bool(row.get("email_verified", True)),
                "notifyCandidates": bool(row.get("notify_candidates", True))})
    return out


def job_out(row):
    wr = float(row["weight_resume"])
    return {
        "id": row["id"], "title": row["title"], "requirements": row["requirements"],
        "questionCount": int(row["question_count"]), "weightResume": wr,
        "weightInterview": round(1 - wr, 4), "status": row["status"],
        "criteria": clean_criteria(_loads(row.get("criteria"), [])),
        "createdAt": _iso(row["created_at"]), "updatedAt": _iso(row["updated_at"]),
    }


def application_out(row, job_title=""):
    return {
        "id": row["id"], "publicCode": row["public_code"], "jobId": row["job_id"], "jobTitle": job_title,
        "candidateName": row["name"], "candidateEmail": row["email"], "candidatePhone": row["phone"] or "",
        "language": row["language"], "resumeScore": int(row["resume_score"]),
        "interviewScore": int(row["interview_score"]), "finalScore": int(row["final_score"]),
        "ats": _loads(row["ats"], {}), "resumeExtracted": row["resume_text"] or "",
        "interviews": _loads(row["interviews"], []), "interviewSummary": row["interview_summary"] or "",
        "status": row["status"], "notes": row["notes"] or "",
        "startedAt": _iso(row["started_at"]), "completedAt": _iso(row["completed_at"]),
        "createdAt": _iso(row["created_at"]), "updatedAt": _iso(row["updated_at"]),
    }


def sourced_out(row):
    data = _loads(row["data"], {})
    data.update({"id": row["id"], "jobId": row["job_id"], "createdAt": _iso(row["created_at"])})
    return data


def _one(conn, stmt):
    r = conn.execute(stmt).mappings().first()
    return dict(r) if r else None


# ---------- companies ----------

def get_company_by_email(email):
    with engine().connect() as c:
        return _one(c, select(companies).where(companies.c.email == email.lower()))


def get_company(company_id):
    with engine().connect() as c:
        return _one(c, select(companies).where(companies.c.id == company_id))


def get_company_by_slug(slug):
    with engine().connect() as c:
        return _one(c, select(companies).where(companies.c.slug == slug.lower()))


def slug_taken(slug):
    return get_company_by_slug(slug) is not None


def create_company(*, name, slug, email, password_hash, default_language="en-US", email_verified=True):
    row = {
        "id": _new_id("co"), "name": name, "slug": slug.lower(), "email": email.lower(),
        "password_hash": password_hash, "about": "", "website": "",
        "default_language": default_language, "created_at": now(),
        "email_verified": bool(email_verified), "notify_candidates": True,
    }
    try:
        with engine().begin() as c:
            c.execute(insert(companies).values(**row))
    except IntegrityError as e:
        raise Conflict(str(e.orig)) from e
    return row


def update_company(company_id, **fields):
    allowed = {k: v for k, v in fields.items() if k in ("name", "about", "website", "default_language", "password_hash", "email_verified", "notify_candidates")}
    if allowed:
        with engine().begin() as c:
            c.execute(update(companies).where(companies.c.id == company_id).values(**allowed))
    return get_company(company_id)


def delete_company(company_id):
    with engine().begin() as c:
        c.execute(delete(messages).where(messages.c.company_id == company_id))
        c.execute(delete(sourced).where(sourced.c.company_id == company_id))
        c.execute(delete(applications).where(applications.c.company_id == company_id))
        c.execute(delete(jobs).where(jobs.c.company_id == company_id))
        c.execute(delete(companies).where(companies.c.id == company_id))


# ---------- jobs ----------

def list_jobs(company_id, only_open=False):
    stmt = select(jobs).where(jobs.c.company_id == company_id)
    if only_open:
        stmt = stmt.where(jobs.c.status == "open")
    stmt = stmt.order_by(jobs.c.created_at.desc())
    with engine().connect() as c:
        return [dict(r) for r in c.execute(stmt).mappings().all()]


def list_public_jobs(limit=300):
    """Open roles from every company, newest first, for the public job board."""
    stmt = (
        select(jobs, companies.c.name.label("company_name"), companies.c.slug.label("company_slug"))
        .select_from(jobs.join(companies, jobs.c.company_id == companies.c.id))
        .where(jobs.c.status == "open", companies.c.email_verified == True)  # noqa: E712
        .order_by(jobs.c.created_at.desc())
        .limit(limit)
    )
    with engine().connect() as c:
        return [dict(r) for r in c.execute(stmt).mappings().all()]


def get_job(company_id, job_id):
    with engine().connect() as c:
        return _one(c, select(jobs).where(jobs.c.id == job_id, jobs.c.company_id == company_id))


def clean_criteria(items):
    """Key requirements in one safe shape: at most 12, each with text, mustHave and a weight of 1, 2 or 3."""
    out, seen = [], set()
    for item in items if isinstance(items, list) else []:
        if isinstance(item, str):
            item = {"text": item}
        if not isinstance(item, dict):
            continue
        text_ = " ".join(str(item.get("text") or "").split())[:200]
        if len(text_) < 2 or text_.lower() in seen:
            continue
        seen.add(text_.lower())
        try:
            weight = int(item.get("weight") or 1)
        except (TypeError, ValueError):
            weight = 1
        out.append({"text": text_, "mustHave": bool(item.get("mustHave")), "weight": min(3, max(1, weight))})
    return out[:12]


def create_job(company_id, *, title, requirements, question_count, weight_resume, status="open", criteria=None):
    t = now()
    row = {
        "id": _new_id("job"), "company_id": company_id, "title": title, "requirements": requirements,
        "question_count": question_count, "weight_resume": weight_resume, "status": status,
        "criteria": json.dumps(clean_criteria(criteria or []), ensure_ascii=False),
        "created_at": t, "updated_at": t,
    }
    with engine().begin() as c:
        c.execute(insert(jobs).values(**row))
    return row


def update_job(company_id, job_id, **fields):
    allowed = {k: v for k, v in fields.items() if k in ("title", "requirements", "question_count", "weight_resume", "status", "criteria")}
    if "criteria" in allowed:
        allowed["criteria"] = json.dumps(clean_criteria(allowed["criteria"]), ensure_ascii=False)
    if allowed:
        allowed["updated_at"] = now()
        with engine().begin() as c:
            c.execute(update(jobs).where(jobs.c.id == job_id, jobs.c.company_id == company_id).values(**allowed))
    return get_job(company_id, job_id)


def delete_job(company_id, job_id):
    with engine().begin() as c:
        c.execute(delete(applications).where(applications.c.job_id == job_id, applications.c.company_id == company_id))
        c.execute(delete(sourced).where(sourced.c.job_id == job_id, sourced.c.company_id == company_id))
        res = c.execute(delete(jobs).where(jobs.c.id == job_id, jobs.c.company_id == company_id))
        return res.rowcount > 0


def count_applications_by_job(company_id):
    stmt = select(applications.c.job_id, func.count()).where(applications.c.company_id == company_id).group_by(applications.c.job_id)
    with engine().connect() as c:
        return {jid: n for jid, n in c.execute(stmt).all()}


# ---------- applications ----------

def list_applications(company_id, job_id=None):
    stmt = select(applications, jobs.c.title.label("job_title")).join(jobs, jobs.c.id == applications.c.job_id).where(applications.c.company_id == company_id)
    if job_id:
        stmt = stmt.where(applications.c.job_id == job_id)
    stmt = stmt.order_by(applications.c.created_at.desc())
    with engine().connect() as c:
        return [(dict(r), r["job_title"]) for r in c.execute(stmt).mappings().all()]


def get_application(company_id, app_id):
    stmt = select(applications, jobs.c.title.label("job_title")).join(jobs, jobs.c.id == applications.c.job_id).where(
        applications.c.id == app_id, applications.c.company_id == company_id)
    with engine().connect() as c:
        r = c.execute(stmt).mappings().first()
        return (dict(r), r["job_title"]) if r else (None, "")


def create_application(company_id, job_id, data):
    t = now()
    row = {
        "id": _new_id("app"), "public_code": secrets.token_urlsafe(9).replace("-", "x").replace("_", "y"),
        "company_id": company_id, "job_id": job_id,
        "name": data["name"], "email": data["email"].lower(), "phone": data.get("phone", ""),
        "language": data.get("language", "en-US"),
        "resume_score": int(data["resume_score"]), "interview_score": int(data["interview_score"]),
        "final_score": int(data["final_score"]),
        "ats": json.dumps(data.get("ats") or {}, ensure_ascii=False),
        "resume_text": data.get("resume_text", ""),
        "interviews": json.dumps(data.get("interviews") or [], ensure_ascii=False),
        "interview_summary": data.get("interview_summary", ""),
        "status": "new", "notes": "",
        "started_at": data.get("started_at"), "completed_at": t, "created_at": t, "updated_at": t,
    }
    try:
        with engine().begin() as c:
            c.execute(insert(applications).values(**row))
    except IntegrityError as e:
        raise Conflict(str(e.orig)) from e
    return row


def update_application(company_id, app_id, **fields):
    allowed = {k: v for k, v in fields.items() if k in ("status", "notes")}
    if allowed:
        allowed["updated_at"] = now()
        with engine().begin() as c:
            c.execute(update(applications).where(applications.c.id == app_id, applications.c.company_id == company_id).values(**allowed))
    return get_application(company_id, app_id)


def delete_application(company_id, app_id):
    with engine().begin() as c:
        res = c.execute(delete(applications).where(applications.c.id == app_id, applications.c.company_id == company_id))
        return res.rowcount > 0


def delete_applications_for_job(company_id, job_id):
    with engine().begin() as c:
        res = c.execute(delete(applications).where(applications.c.job_id == job_id, applications.c.company_id == company_id))
        return res.rowcount


def application_status_by_code(code):
    stmt = select(
        applications.c.status, applications.c.created_at, applications.c.updated_at, applications.c.name,
        jobs.c.title, companies.c.name.label("company_name"), companies.c.slug,
    ).join(jobs, jobs.c.id == applications.c.job_id).join(companies, companies.c.id == applications.c.company_id).where(
        applications.c.public_code == code)
    with engine().connect() as c:
        return _one(c, stmt)


def delete_application_by_code(code, email):
    """A candidate deletes their own application: the reference and the email they applied with must match."""
    cond = (applications.c.public_code == code) & (func.lower(applications.c.email) == (email or "").strip().lower())
    with engine().begin() as c:
        return c.execute(delete(applications).where(cond)).rowcount > 0


# ---------- sourced candidates ----------

def list_sourced(company_id):
    stmt = select(sourced).where(sourced.c.company_id == company_id).order_by(sourced.c.created_at.desc())
    with engine().connect() as c:
        return [dict(r) for r in c.execute(stmt).mappings().all()]


def create_sourced(company_id, job_id, data):
    t = now()
    row = {"id": _new_id("src"), "company_id": company_id, "job_id": job_id,
           "data": json.dumps(data, ensure_ascii=False), "created_at": t, "updated_at": t}
    with engine().begin() as c:
        c.execute(insert(sourced).values(**row))
    return row


def get_sourced(company_id, sid):
    with engine().connect() as c:
        return _one(c, select(sourced).where(sourced.c.id == sid, sourced.c.company_id == company_id))


def update_sourced(company_id, sid, data):
    with engine().begin() as c:
        c.execute(update(sourced).where(sourced.c.id == sid, sourced.c.company_id == company_id).values(
            data=json.dumps(data, ensure_ascii=False), updated_at=now()))
    return get_sourced(company_id, sid)


def delete_sourced(company_id, sid):
    with engine().begin() as c:
        res = c.execute(delete(sourced).where(sourced.c.id == sid, sourced.c.company_id == company_id))
        return res.rowcount > 0


# ---------- messages ----------

def message_out(row):
    return {
        "id": row["id"], "kind": row["kind"], "name": row["name"], "email": row["email"],
        "subject": row["subject"], "body": row["body"], "reference": row["reference"],
        "language": row["language"], "status": row["status"],
        "toCompany": bool(row["company_id"]),
        "createdAt": _iso(row["created_at"]), "updatedAt": _iso(row["updated_at"]),
    }


def create_message(*, company_id, kind, name, email, subject, body, reference="", language="en"):
    t = now()
    row = {"id": _new_id("msg"), "company_id": company_id, "kind": kind, "name": name, "email": email,
           "subject": subject, "body": body, "reference": reference, "language": language,
           "status": "new", "created_at": t, "updated_at": t}
    with engine().begin() as conn:
        conn.execute(insert(messages).values(**row))
    return row


def list_messages(company_id=None, limit=500):
    """Messages for one company, or with company_id None, the messages for Recrify itself."""
    cond = messages.c.company_id == company_id if company_id else messages.c.company_id.is_(None)
    with engine().connect() as conn:
        rows = conn.execute(select(messages).where(cond).order_by(messages.c.created_at.desc()).limit(limit)).mappings().all()
    return [dict(r) for r in rows]


def list_all_messages(limit=500):
    with engine().connect() as conn:
        rows = conn.execute(select(messages).order_by(messages.c.created_at.desc()).limit(limit)).mappings().all()
    return [dict(r) for r in rows]


def update_message(message_id, company_id, status, any_company=False):
    cond = messages.c.id == message_id
    if not any_company:
        cond = cond & ((messages.c.company_id == company_id) if company_id else messages.c.company_id.is_(None))
    with engine().begin() as conn:
        res = conn.execute(update(messages).where(cond).values(status=status, updated_at=now()))
        if not res.rowcount:
            return None
        return dict(conn.execute(select(messages).where(messages.c.id == message_id)).mappings().first())


def delete_message(message_id, company_id, any_company=False):
    cond = messages.c.id == message_id
    if not any_company:
        cond = cond & ((messages.c.company_id == company_id) if company_id else messages.c.company_id.is_(None))
    with engine().begin() as conn:
        return conn.execute(delete(messages).where(cond)).rowcount > 0


def check_connection():
    try:
        with engine().connect() as c:
            c.execute(select(func.count()).select_from(companies))
        return True, ""
    except Exception as e:  # pragma: no cover - reported on /health
        return False, type(e).__name__


# ---------- company names ----------

def company_name_taken(name):
    """True when another company already uses this name (any case)."""
    with engine().connect() as c:
        return _one(c, select(companies.c.id).where(func.lower(companies.c.name) == (name or "").strip().lower())) is not None


# ---------- team members ----------

def member_out(row):
    return {"id": row["id"], "email": row["email"], "name": row["name"] or "", "createdAt": _iso(row["created_at"])}


def get_member(member_id):
    with engine().connect() as c:
        return _one(c, select(members).where(members.c.id == member_id))


def get_member_by_email(email):
    with engine().connect() as c:
        return _one(c, select(members).where(members.c.email == (email or "").strip().lower()))


def list_members(company_id):
    with engine().connect() as c:
        return [dict(r) for r in c.execute(select(members).where(members.c.company_id == company_id).order_by(members.c.created_at)).mappings().all()]


def create_member(company_id, *, email, name, password_hash):
    row = {"id": _new_id("mem"), "company_id": company_id, "email": email.strip().lower(), "name": name.strip(),
           "password_hash": password_hash, "created_at": now()}
    try:
        with engine().begin() as c:
            c.execute(insert(members).values(**row))
    except IntegrityError as e:
        raise Conflict(str(e.orig)) from e
    return row


def update_member(member_id, **fields):
    allowed = {k: v for k, v in fields.items() if k in ("name", "password_hash")}
    if allowed:
        with engine().begin() as c:
            c.execute(update(members).where(members.c.id == member_id).values(**allowed))
    return get_member(member_id)


def delete_member(company_id, member_id):
    with engine().begin() as c:
        return c.execute(delete(members).where(members.c.id == member_id, members.c.company_id == company_id)).rowcount > 0


def email_in_use(email):
    e = (email or "").strip().lower()
    return bool(get_company_by_email(e) or get_member_by_email(e))


# ---------- problems (server errors) ----------

def record_problem(key, where, message):
    """Counts a problem; returns True the first time it is seen in the last 15 minutes (time to alert)."""
    t = now()
    key = key[:200]
    with engine().begin() as c:
        row = c.execute(select(problems).where(problems.c.key == key)).mappings().first()
        if row is None:
            c.execute(insert(problems).values(id=_new_id("prb"), key=key, where=where[:200], message=message[:4000], count=1, first_at=t, last_at=t))
            return True
        last = row["last_at"] if row["last_at"].tzinfo else row["last_at"].replace(tzinfo=timezone.utc)
        c.execute(update(problems).where(problems.c.key == key).values(count=row["count"] + 1, last_at=t, message=message[:4000]))
        return (t - last).total_seconds() > 900


def list_problems(limit=100):
    with engine().connect() as c:
        rows = c.execute(select(problems).order_by(problems.c.last_at.desc()).limit(limit)).mappings().all()
    return [{"id": r["id"], "where": r["where"], "message": r["message"], "count": int(r["count"]),
             "firstAt": _iso(r["first_at"]), "lastAt": _iso(r["last_at"])} for r in rows]


def clear_problems():
    with engine().begin() as c:
        c.execute(delete(problems))


# ---------- usage ----------

def count_usage(kind, n=1):
    day = now().strftime("%Y-%m-%d")
    with engine().begin() as c:
        res = c.execute(update(usage).where(usage.c.day == day, usage.c.kind == kind).values(count=usage.c.count + n))
        if res.rowcount == 0:
            try:
                c.execute(insert(usage).values(day=day, kind=kind, count=n))
            except IntegrityError:
                pass


def usage_today(kind):
    day = now().strftime("%Y-%m-%d")
    with engine().connect() as c:
        r = c.execute(select(usage.c.count).where(usage.c.day == day, usage.c.kind == kind)).first()
    return int(r[0]) if r else 0


def usage_summary(days=31):
    """Counts per kind for today, the last 7 days and the last `days` days."""
    from datetime import timedelta
    t = now()
    first = (t - timedelta(days=days - 1)).strftime("%Y-%m-%d")
    week = (t - timedelta(days=6)).strftime("%Y-%m-%d")
    today = t.strftime("%Y-%m-%d")
    with engine().connect() as c:
        rows = c.execute(select(usage).where(usage.c.day >= first)).mappings().all()
    out = {}
    for r in rows:
        k = out.setdefault(r["kind"], {"today": 0, "week": 0, "month": 0})
        k["month"] += int(r["count"])
        if r["day"] >= week:
            k["week"] += int(r["count"])
        if r["day"] == today:
            k["today"] += int(r["count"])
    return out
