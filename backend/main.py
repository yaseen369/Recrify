import os
import io
import json
import logging
import httpx
from dotenv import load_dotenv
from datetime import datetime

from fastapi import Depends, FastAPI, WebSocket, WebSocketDisconnect, HTTPException, UploadFile, File, Form, Request
from starlette.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
import speech_recognition as sr
from pydub import AudioSegment, silence

import docx
from docx import Document
from docx.shared import Pt
from docx.enum.text import WD_ALIGN_PARAGRAPH
from PyPDF2 import PdfReader
from pydantic import BaseModel, Field
import base64
import tempfile
import re
import hashlib
import unicodedata

from security import AUTH_SECRET_SET, RateLimiter, client_ip, sign
import mailer
import ocr
import store
from accounts import router as accounts_router, text_hash, criteria_hash, current_company, confirm_required
import mailer
import notify


load_dotenv()

# --- Configure Logging ---
logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

app = FastAPI(
    title="AI Interview Coach Backend",
    description="Backend API for an AI-powered interview coach application.",
    version="1.0.0"
)

# --- Configure CORS ---
origins = [
    "http://localhost",
    "http://localhost:3000",
    "http://localhost:3001",
    "http://localhost:3002",
    "http://localhost:3003",
    "http://localhost:3004",
    "http://127.0.0.1:3000",
    "http://127.0.0.1:3001",
    "http://127.0.0.1:3002",
    "http://127.0.0.1:3003",
    "http://127.0.0.1:3004",
]

# Extra allowed origins for the deployed frontend, comma separated,
# e.g. ALLOWED_ORIGINS=https://recrify.pages.dev,https://recrify.example.com
_extra_origins = [o.strip().strip("\"'`").rstrip("/") for o in os.getenv("ALLOWED_ORIGINS", "").split(",") if o.strip().strip("\"'`")]
origins += _extra_origins

# Also allow Cloudflare Pages preview links of an allowed *.pages.dev site,
# e.g. https://redesign.recrify.pages.dev when https://recrify.pages.dev is allowed.
_origin_patterns = [r"https?://(localhost|127\.0\.0\.1):\d+"]
for _o in _extra_origins:
    _m = re.match(r"^https://([a-z0-9-]+\.pages\.dev)$", _o, flags=re.IGNORECASE)
    if _m:
        _origin_patterns.append(r"https://[a-z0-9-]+\." + re.escape(_m.group(1).lower()))
ORIGIN_REGEX = "|".join(f"(?:{p})" for p in _origin_patterns)

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_origin_regex=ORIGIN_REGEX,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(accounts_router)


# --- Problems: unexpected errors are counted for the admin page, and emailed to ALERT_EMAIL ---
def alert_email() -> str:
    v = (os.getenv("ALERT_EMAIL") or "").strip().strip("\"'`")
    return v if "@" in v else ""


def report_problem(where: str, message: str, key: str | None = None):
    """Never raises: a problem while reporting a problem must not hide the first one."""
    try:
        first = store.record_problem(key or f"{where}|{message[:120]}", where, message)
        to = alert_email()
        if first and to and mailer.configured():
            count = next((p["count"] for p in store.list_problems(200) if p["where"] == where[:200]), 1)
            notify.problem_alert(to, where, message, count)
    except Exception as e:  # pragma: no cover
        logging.getLogger(__name__).warning("Could not record a problem: %s", e)


@app.exception_handler(Exception)
async def unexpected_error(request: Request, exc: Exception):
    import traceback
    where = f"{request.method} {request.url.path}"
    detail = "".join(traceback.format_exception_only(type(exc), exc)).strip()
    logging.getLogger(__name__).exception("Unexpected error at %s", where)
    await run_in_threadpool(report_problem, where, detail)
    return JSONResponse(status_code=500, content={"detail": "Something went wrong on our side. Please try again in a moment."})

# --- Speech Recognition Initializer ---
r = sr.Recognizer()

# --- HuggingFace API Configuration (replaces Gemini) ---
DEFAULT_AI_URL = "https://router.huggingface.co/v1/chat/completions"
try:
    AI_DAILY_LIMIT = max(1, int((os.getenv("AI_DAILY_LIMIT") or "2000").strip()))
except ValueError:
    AI_DAILY_LIMIT = 2000
DEFAULT_AI_MODEL = "HuggingFaceH4/zephyr-7b-beta"


def _clean_env(name: str, default: str | None = None) -> str | None:
    """Read an environment variable, ignoring stray spaces and quotes pasted into host settings."""
    value = os.getenv(name)
    if value is None:
        return default
    value = value.strip()
    # The whole line "NAME=value" was pasted as the value
    value = re.sub(rf"^{re.escape(name)}\s*=\s*", "", value, flags=re.IGNORECASE).strip()
    while len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'`":
        value = value[1:-1].strip()
    value = value.strip("\"'` ")
    return value or default


def _normalize_ai_url(url: str | None) -> str:
    url = (url or "").strip()
    if not url:
        return DEFAULT_AI_URL
    if not re.match(r"^https?://", url, flags=re.IGNORECASE):
        # A host pasted without the scheme, e.g. "api.cloudflare.com/client/v4/..."
        url = "https://" + url.lstrip("/")
    return url


HF_API_KEY = _clean_env("HF_API_KEY")
HF_MODEL_NAME = _clean_env("HF_MODEL_NAME", DEFAULT_AI_MODEL)
HF_API_URL = _normalize_ai_url(_clean_env("HF_API_URL"))
AI_URL_PROBLEM = None
if re.search(r"YOUR_ACCOUNT_ID|<ACCOUNT_ID>|\{account_id\}", HF_API_URL, flags=re.IGNORECASE):
    AI_URL_PROBLEM = "HF_API_URL still contains the account ID placeholder. Replace it with your real Cloudflare Account ID."
elif not re.match(r"^https?://[^/\s]+\.[^/\s]+", HF_API_URL):
    AI_URL_PROBLEM = "HF_API_URL is not a valid web address. It should start with https://"

if not HF_API_KEY:
    logger.critical("HF_API_KEY not found in .env file or environment variables. Please set it correctly.")
else:
    logger.info(f"Using AI model: {HF_MODEL_NAME}")
if AI_URL_PROBLEM:
    logger.critical(f"AI endpoint problem: {AI_URL_PROBLEM}")
else:
    logger.info(f"Using AI endpoint host: {HF_API_URL.split('/')[2]}")

# Used once when the main model is retired or unknown. Defaults to a Cloudflare Workers AI
# model when the endpoint is Cloudflare; set HF_FALLBACK_MODEL to override, or "none" to turn off.
_fallback = _clean_env("HF_FALLBACK_MODEL")
if _fallback is None and "api.cloudflare.com" in HF_API_URL:
    _fallback = "@cf/mistralai/mistral-small-3.1-24b-instruct"
HF_FALLBACK_MODEL = None if (_fallback or "").lower() in ("", "none", "off") or _fallback == HF_MODEL_NAME else _fallback
_ACTIVE_MODEL = {"name": HF_MODEL_NAME}

_MODEL_ERROR_RE = re.compile(
    r"deprecat|retired|no longer (available|supported)|(unknown|invalid|unsupported) model|model[^.]{0,60}(not found|does not exist|not supported|not available)|no such model|No route for that URI",
    re.IGNORECASE,
)


def _is_model_error(status_code: int, body: str) -> bool:
    return status_code in (400, 404, 410, 422) and bool(_MODEL_ERROR_RE.search(body or ""))


class AIReply:
    """What the model sent back: its text, why it stopped ("stop", or "length" when cut off) and which model answered."""

    def __init__(self, text: str, finish_reason: str, model: str):
        self.text = text
        self.finish_reason = (finish_reason or "").lower()
        self.model = model


_JSON_MODE_OFF = {"off": _clean_env("AI_JSON_MODE", "on").lower() in ("off", "0", "false", "no")}
_NO_JSON_MODE = set()  # models whose endpoint refused JSON mode once; not asked again until restart


async def _chat(prompt: str, max_new_tokens: int, temperature: float, model: str | None = None, json_mode: bool = False) -> AIReply:
    """One call to the OpenAI-compatible chat endpoint (Cloudflare Workers AI or Hugging Face)."""
    if not HF_API_KEY:
        raise HTTPException(status_code=503, detail="The AI service is not configured on the server (HF_API_KEY is missing).")
    if AI_URL_PROBLEM:
        raise HTTPException(status_code=503, detail=f"The AI service is not configured correctly on the server: {AI_URL_PROBLEM}")
    # A daily cap keeps a flood of requests (or a bot) from using up the free AI allowance.
    try:
        if store.usage_today("ai_calls") >= AI_DAILY_LIMIT:
            raise HTTPException(status_code=503, detail="Recrify has used today's AI allowance. Please try again tomorrow.")
        store.count_usage("ai_calls")
    except HTTPException:
        raise
    except Exception as e:  # counting must never stop the interview
        logger.warning(f"Could not count AI use: {e}")

    headers = {"Authorization": f"Bearer {HF_API_KEY}", "Content-Type": "application/json"}
    payload = {
        "model": model or _ACTIVE_MODEL["name"],
        "messages": [{"role": "user", "content": prompt}],
        "max_tokens": max_new_tokens,
        "temperature": temperature,
    }
    if json_mode and not _JSON_MODE_OFF["off"] and payload["model"] not in _NO_JSON_MODE:
        payload["response_format"] = {"type": "json_object"}

    async with httpx.AsyncClient(timeout=90.0) as client:
        response = await client.post(HF_API_URL, headers=headers, json=payload)
        # Not every model or endpoint takes JSON mode; ask again without it rather than fail.
        if response.status_code >= 400 and "response_format" in payload and not _is_model_error(response.status_code, response.text):
            logger.warning(f"JSON mode was not accepted by '{payload['model']}' ({response.status_code}): {response.text[:300]}. Asking again without it.")
            payload.pop("response_format")
            response = await client.post(HF_API_URL, headers=headers, json=payload)
            if response.status_code < 400:
                _NO_JSON_MODE.add(payload["model"])
        if (
            response.status_code >= 400
            and model is None
            and HF_FALLBACK_MODEL
            and payload["model"] != HF_FALLBACK_MODEL
            and _is_model_error(response.status_code, response.text)
        ):
            logger.error(
                f"AI model '{payload['model']}' was rejected ({response.status_code}): {response.text[:300]}. "
                f"Retrying with fallback model '{HF_FALLBACK_MODEL}'. Update HF_MODEL_NAME to stop this retry."
            )
            payload["model"] = HF_FALLBACK_MODEL
            payload.pop("response_format", None)
            response = await client.post(HF_API_URL, headers=headers, json=payload)
            if response.status_code < 400:
                _ACTIVE_MODEL["name"] = HF_FALLBACK_MODEL
        if response.status_code >= 400:
            logger.error(f"AI API error: {response.status_code} - {response.text[:1000]}")
            raise HTTPException(status_code=500, detail=f"HuggingFace API error: {response.text[:500]}")

        data = response.json()
        try:
            choice = data["choices"][0]
            content = choice["message"]["content"]
        except Exception as e:
            logger.error(f"Unexpected AI response format: {str(data)[:500]} (error: {e})")
            raise HTTPException(status_code=500, detail="Unexpected AI response format from HuggingFace router.")
        # Some endpoints return JSON mode output as an object rather than a string.
        if isinstance(content, (dict, list)):
            content = json.dumps(content, ensure_ascii=False)
        return AIReply(str(content or "").strip(), choice.get("finish_reason") or "", payload["model"])


async def hf_generate_text(prompt: str, max_new_tokens: int = 512, temperature: float = 0.7) -> str:
    """
    Calls the OpenAI-compatible chat endpoint and returns the generated text.
    """
    reply = await _chat(prompt, max_new_tokens, temperature)
    return reply.text


_FENCE_RE = re.compile(r"```(?:json|JSON)?\s*")
_TRAILING_COMMA_RE = re.compile(r",\s*([}\]])")


def _close_truncated_json(s: str) -> str:
    """Closes a JSON object that was cut off part-way: ends an open string, drops a dangling key or
    comma, and adds the missing closing brackets. Returns "" when there is nothing to save."""
    stack, in_str, esc, last_safe = [], False, False, -1
    for i, ch in enumerate(s):
        if in_str:
            if esc:
                esc = False
            elif ch == "\\":
                esc = True
            elif ch == '"':
                in_str = False
            continue
        if ch == '"':
            in_str = True
        elif ch in "{[":
            stack.append("}" if ch == "{" else "]")
        elif ch in "}]":
            if stack:
                stack.pop()
            if not stack:
                return s[: i + 1]
        elif ch == ",":
            last_safe = i
    if not stack:
        return ""
    body = s
    if in_str:
        body += '"'
    candidates = [body]
    if last_safe > 0:
        candidates.append(s[:last_safe])  # drop the unfinished last item
    for cand in candidates:
        cand = cand.rstrip().rstrip(",").rstrip()
        if cand.endswith(":"):
            continue
        # Re-count what is still open in this candidate.
        st, ins, es = [], False, False
        for ch in cand:
            if ins:
                if es:
                    es = False
                elif ch == "\\":
                    es = True
                elif ch == '"':
                    ins = False
                continue
            if ch == '"':
                ins = True
            elif ch in "{[":
                st.append("}" if ch == "{" else "]")
            elif ch in "}]" and st:
                st.pop()
        if ins:
            continue
        fixed = cand + "".join(reversed(st))
        try:
            json.loads(_TRAILING_COMMA_RE.sub(r"\1", fixed))
            return fixed
        except json.JSONDecodeError:
            continue
    return ""


def parse_ai_json(text: str):
    """Reads the JSON object out of a model reply: handles code fences, words before or after it,
    trailing commas, and a reply that was cut off before the end. Returns None when it can't."""
    if not text:
        return None
    cleaned = _FENCE_RE.sub("", text).replace("```", "").strip()
    start = cleaned.find("{")
    if start == -1:
        return None
    body = cleaned[start:]
    decoder = json.JSONDecoder()
    for attempt in (body, _TRAILING_COMMA_RE.sub(r"\1", body)):
        try:
            obj, _ = decoder.raw_decode(attempt)
            if isinstance(obj, dict):
                return obj
        except json.JSONDecodeError:
            pass
    repaired = _close_truncated_json(body)
    if repaired:
        try:
            obj = json.loads(_TRAILING_COMMA_RE.sub(r"\1", repaired))
            if isinstance(obj, dict):
                return obj
        except json.JSONDecodeError:
            pass
    return None


async def hf_generate_json(prompt: str, max_new_tokens: int = 512, temperature: float = 0.3) -> dict:
    """
    Asks the model for a JSON object and reads it back, repairing small problems.
    If the reply still can't be read, asks once more with stricter wording and more room,
    then tries the fallback model, before giving up.
    """
    json_prompt = f"""{prompt}

Important:
- Respond ONLY with a valid JSON object.
- Do not add any explanation, comments, or backticks.
- Do not include markdown fences.
- Keep every text value short so the whole object fits.
"""
    strict_prompt = f"""{prompt}

Your previous answer could not be read. Reply with ONE JSON object and nothing else:
- Start with {{ and end with }}.
- Use double quotes for every key and string, and escape any double quote inside a value as \\".
- No markdown, no comments, no text before or after the object.
- Keep each text value under 25 words.
"""
    attempts = [
        (json_prompt, max_new_tokens, temperature, None),
        (strict_prompt, min(int(max_new_tokens * 1.8) + 200, 3000), 0.0, None),
    ]
    if HF_FALLBACK_MODEL and HF_FALLBACK_MODEL != _ACTIVE_MODEL["name"]:
        attempts.append((strict_prompt, min(int(max_new_tokens * 1.8) + 200, 3000), 0.0, HF_FALLBACK_MODEL))

    partial = None  # a reply that was cut off and repaired; used if no later try does better
    for n, (p, tokens, temp, model) in enumerate(attempts, start=1):
        try:
            reply = await _chat(p, tokens, temp, model=model, json_mode=True)
        except HTTPException as e:
            if any(later[3] for later in attempts[n:]):
                logger.error(f"AI call {n} failed ({e.detail}); trying the fallback model.")
                continue
            if partial is not None:
                return partial
            raise
        data = parse_ai_json(reply.text)
        if data is not None and reply.finish_reason == "length" and n < len(attempts):
            # Cut off by the length limit: keep the repaired part, but ask again with more room for the rest.
            logger.warning(f"AI reply {n} was cut off at {tokens} tokens (model {reply.model}); asking again with more room.")
            if partial is None or len(data) >= len(partial):
                partial = data
            continue
        if data is not None:
            if n > 1 or reply.finish_reason == "length":
                logger.warning(f"AI JSON read on attempt {n} (model {reply.model}, finish_reason={reply.finish_reason or 'n/a'}).")
            return data
        logger.error(
            f"AI reply {n} of {len(attempts)} was not valid JSON (model {reply.model}, finish_reason={reply.finish_reason or 'n/a'}, "
            f"{len(reply.text)} chars). First 500 chars: {reply.text[:500]!r}"
        )
    if partial is not None:
        return partial
    raise HTTPException(status_code=502, detail="AI response was not valid JSON. Please try again.")


# --- Health check (used by hosting platforms) ---
@app.get("/")
@app.get("/health")
async def health():
    return {
        "status": "ok",
        "service": "recrify-backend",
        "ai_configured": bool(HF_API_KEY) and not AI_URL_PROBLEM,
        "ai_key_set": bool(HF_API_KEY),
        "ai_url_problem": AI_URL_PROBLEM,
        "ai_model": _ACTIVE_MODEL["name"],
        "database": store.database_kind(),
        "database_ok": store.check_connection()[0],
        "auth_secret_set": AUTH_SECRET_SET,
        "natural_voice": TTS_ENABLED,
        "natural_voice_model": TTS_MODEL if TTS_ENABLED else None,
        "admin_inbox": len((os.getenv("ADMIN_TOKEN") or "").strip()) >= 16,
        "password_reset_email": mailer.configured(),
        "scanned_cvs": ocr.available(),
        "email_confirmation": confirm_required(),
        "error_alerts": bool(alert_email()) and mailer.configured(),
        "ai_daily_limit": AI_DAILY_LIMIT,
    }


# Largest resume upload accepted, in megabytes
MAX_UPLOAD_MB = float(os.getenv("MAX_UPLOAD_MB", "5"))


# --- Helper functions for text extraction from resume files ---
def extract_text_from_docx(file_path):
    """Extracts text from a .docx file."""
    try:
        doc = docx.Document(file_path)
        full_text = []
        for para in doc.paragraphs:
            full_text.append(para.text)
        return '\n'.join(full_text)
    except Exception as e:
        logger.error(f"Error extracting text from DOCX: {e}")
        raise ValueError(f"Could not extract text from DOCX file: {e}")


def extract_text_from_pdf(file_path):
    """Extracts text from a .pdf file."""
    try:
        reader = PdfReader(file_path)
        full_text = []
        for page in reader.pages:
            text = page.extract_text()
            if text:
                full_text.append(text)
        return '\n'.join(full_text)
    except Exception as e:
        logger.error(f"Error extracting text from PDF: {e}")
        raise ValueError(f"Could not extract text from PDF file: {e}")


LANGUAGE_NAMES = {"en-US": "English", "ar-SA": "Arabic", "tr-TR": "Turkish", "fr-FR": "French"}


def language_name(code: str) -> str:
    return LANGUAGE_NAMES.get(code or "", "English")


FAIRNESS_RULE = (
    "Judge only job-related skills, experience and the content of answers. Ignore name, gender, age, "
    "nationality, religion, marital status, photos, accent and grammar mistakes, and never mention them."
)

upload_limiter = RateLimiter(int(os.getenv("UPLOADS_PER_HOUR", "20")), 3600)
interview_limiter = RateLimiter(int(os.getenv("INTERVIEWS_PER_HOUR", "20")), 3600)

RESUME_TOKEN_TTL = 6 * 3600
MAX_RESUME_CHARS = 30000


def _clip(value, n):
    s = str(value if value is not None else "").strip()
    return s[:n]


def _str_list(value, limit=8, n=300):
    if isinstance(value, str):
        value = [value]
    if not isinstance(value, list):
        return []
    out = []
    for item in value:
        if isinstance(item, dict):
            item = item.get("text") or item.get("point") or item.get("name") or ""
        s = _clip(item, n)
        if s:
            out.append(s)
    return out[:limit]


def _score(value):
    try:
        if isinstance(value, str):
            m = re.search(r"-?\d+(?:\.\d+)?", value)
            value = float(m.group(0)) if m else 0
        v = float(value)
        if 0 < v <= 1 and not float(v).is_integer():
            v *= 100
        return max(0, min(100, int(round(v))))
    except Exception:
        return 0


def normalize_evaluation(ev) -> dict:
    """Keeps the AI's resume review in one predictable shape, whatever it sent back."""
    ev = ev if isinstance(ev, dict) else {}
    reqs = []
    for item in ev.get("requirements") or []:
        if not isinstance(item, dict):
            continue
        name = _clip(item.get("requirement") or item.get("name"), 200)
        if not name:
            continue
        met = str(item.get("met", "")).strip().lower()
        met = {"true": "yes", "false": "no", "partial": "partly", "partially": "partly"}.get(met, met)
        if met not in ("yes", "partly", "no"):
            met = "no"
        reqs.append({"requirement": name, "met": met, "evidence": _clip(item.get("evidence"), 240)})
    return {
        "match_score": _score(ev.get("match_score")),
        "summary": _clip(ev.get("summary") or ev.get("qualification_assessment"), 800),
        "qualification_assessment": _clip(ev.get("qualification_assessment") or ev.get("summary"), 800),
        "strengths": _str_list(ev.get("strengths")),
        "weaknesses": _str_list(ev.get("weaknesses") or ev.get("gaps")),
        "requirements": reqs[:12],
        "keywords_matched": _str_list(ev.get("keywords_matched"), 15, 60),
        "keywords_missing": _str_list(ev.get("keywords_missing"), 15, 60),
        "interview_questions": _str_list(ev.get("interview_questions") or ev.get("questions"), 5, 300),
        "candidate_name": _clip(ev.get("candidate_name"), 120),
    }


MET_VALUE = {"yes": 1.0, "partly": 0.5, "no": 0.0}
MUST_HAVE_CAP = 35


def apply_criteria(evaluation: dict, criteria: list) -> dict:
    """Works out the resume score from the requirement checks, so the same CV gets the same score.

    With the company's key requirements: a weighted share of what's met (met = 1, partly = 0.5),
    and a missing must-have caps the score at 35. Without them: the AI's overall score and the
    share of its own requirement checks, half each.
    """
    ev = dict(evaluation)
    reqs = list(ev.get("requirements") or [])
    ai_score = int(ev.get("match_score") or 0)
    ev["ai_score"] = ai_score
    if criteria:
        by_text = {r["requirement"].strip().lower(): r for r in reqs}
        checked = []
        for i, c in enumerate(criteria):
            r = by_text.get(c["text"].strip().lower()) or (reqs[i] if i < len(reqs) else None) or {}
            checked.append({"requirement": c["text"], "met": r.get("met", "no"), "evidence": r.get("evidence", ""),
                            "mustHave": bool(c.get("mustHave")), "weight": int(c.get("weight") or 1)})
        total = sum(r["weight"] for r in checked) or 1
        score = round(100 * sum(r["weight"] * MET_VALUE.get(r["met"], 0) for r in checked) / total)
        missing = [r["requirement"] for r in checked if r["mustHave"] and r["met"] == "no"]
        if missing:
            score = min(score, MUST_HAVE_CAP)
        ev.update({"requirements": checked, "must_have_missing": missing, "score_method": "criteria", "match_score": score})
    else:
        if reqs:
            share = 100 * sum(MET_VALUE.get(r.get("met"), 0) for r in reqs) / len(reqs)
            ev["match_score"] = max(0, min(100, round(0.5 * ai_score + 0.5 * share)))
        ev.update({"must_have_missing": [], "score_method": "blend"})
    return ev


def _parse_criteria(raw) -> list:
    try:
        items = json.loads(raw) if isinstance(raw, str) and raw.strip() else (raw or [])
    except Exception:
        items = []
    return store.clean_criteria(items)


async def review_resume(text: str, job_role: str, job_description: str, criteria: list, language: str) -> dict:
    """Asks the AI to check a resume against a role and returns the review with a steady score."""
    lang_name = language_name(language)
    job_description = (job_description or "")[:20000]
    if criteria:
        lines = "\n".join(f'{i + 1}. {c["text"]}' + (" (must-have)" if c["mustHave"] else "") for i, c in enumerate(criteria))
        req_rule = (
            '- "requirements": check exactly these requirements set by the company, in this order, copying each requirement\'s text exactly:\n'
            f"{lines}\n"
            '  Give each as {"requirement": the text, "met": "yes" or "partly" or "no", "evidence": a short quote or fact from the resume that shows it, or "" if none}.'
        )
    else:
        req_rule = ('- "requirements": the 4-8 most important requirements from the job, each as {"requirement": short text, '
                    '"met": "yes" or "partly" or "no", "evidence": a short quote or fact from the resume that shows it, or "" if none}.')
    prompt = f"""
You are an experienced recruiter. Compare the candidate's resume with the job below and explain your judgement so a hiring manager can check it.
The resume may be written in any language (for example Arabic or English); read it in its own language.
Write every text value in {lang_name}. {FAIRNESS_RULE}
Be consistent: judge each requirement only by clear evidence in the resume, so the same resume always gets the same result.

Job title: {job_role[:200]}
Job description:
{job_description}

Resume:
{text}

Return a JSON object with exactly these keys:
- "match_score": integer 0-100, how well the resume fits the job's requirements. 80+ means most key requirements are clearly met with evidence; 50-79 means some are met; below 50 means few are met.
- "summary": 2-3 sentences explaining the score.
- "strengths": 3-5 short points about what fits the job.
- "weaknesses": 2-5 short points about gaps or missing requirements.
{req_rule}
- "keywords_matched": important job keywords found in the resume.
- "keywords_missing": important job keywords not found in the resume.
- "qualification_assessment": one sentence on whether the candidate looks qualified.
- "interview_questions": 3-5 short interview questions for this candidate that check their gaps or anything the resume leaves unclear.
- "candidate_name": the candidate's name as written at the top of the resume, or "" if none (used only to label the record, never for judging).
Only use evidence that is really in the resume. Return valid JSON only.
"""
    raw = await hf_generate_json(prompt, max_new_tokens=2000, temperature=0)
    return apply_criteria(normalize_evaluation(raw), criteria)


SCAN_HINT = "This looks like a scanned CV, and the server can't read scans right now. Please upload a PDF or Word file with selectable text."


def extract_resume_text(path: str, ext: str, data: bytes) -> tuple[str, bool]:
    """Returns the resume's text and whether it was read from a scan (OCR)."""
    if ext in ocr.IMAGE_TYPES:
        return ocr.image_bytes_to_text(data), True
    if ext == "pdf":
        text = extract_text_from_pdf(path)
        if len(re.sub(r"\s+", "", text or "")) < 80:
            scanned = ocr.pdf_to_text(path)
            if len(scanned.strip()) > len((text or "").strip()):
                return scanned, True
        return text, False
    if ext == "docx":
        return extract_text_from_docx(path), False
    return read_text_file(path), False


def read_text_file(path):
    raw = open(path, "rb").read()
    for enc in ("utf-8-sig", "utf-16", "cp1256", "latin-1"):
        try:
            text = raw.decode(enc)
            if enc == "utf-16" and not raw[:2] in (b"\xff\xfe", b"\xfe\xff"):
                continue
            return text
        except UnicodeDecodeError:
            continue
    return raw.decode("utf-8", errors="ignore")


def tidy_extracted_text(text: str) -> str:
    # PDFs often store Arabic as "presentation forms"; NFKC turns them back into normal letters.
    if re.search(r"[\uFB50-\uFDFF\uFE70-\uFEFF]", text):
        text = unicodedata.normalize("NFKC", text)
    text = text.replace("\x00", "")
    text = re.sub(r"[ \t]+\n", "\n", text)
    return re.sub(r"\n{3,}", "\n\n", text).strip()


# --- Resume upload and review ---
@app.post("/upload_resume")
async def upload_resume(
    request: Request,
    file: UploadFile = File(...),
    job_role: str = Form(...),
    language: str = Form(...),
    job_description: str = Form(...),
    criteria: str = Form(""),
):
    """
    Receives a resume (PDF, DOCX, TXT), extracts the text and asks the AI to compare it with the role.
    Returns the review, the text and a signed token that the careers page sends back with the application.
    """
    ip = client_ip(request)
    if not upload_limiter.allow(ip):
        raise HTTPException(status_code=429, detail="Too many resume uploads from this network. Please try again later.")
    filename = file.filename or "resume"
    logger.info(f"Received resume upload for job role: '{job_role[:80]}', language: '{language}'")
    file_extension = filename.split('.')[-1].lower() if "." in filename else ""
    extracted_text = ""
    temp_file_path = None

    try:
        if file_extension not in ("pdf", "docx", "txt") + ocr.IMAGE_TYPES:
            raise HTTPException(status_code=400, detail="Unsupported file type. Please upload PDF, DOCX, TXT or a photo (JPG, PNG).")
        file_bytes = await file.read()
        if len(file_bytes) > MAX_UPLOAD_MB * 1024 * 1024:
            raise HTTPException(status_code=413, detail=f"Resume file is too large. The limit is {MAX_UPLOAD_MB:g} MB.")
        temp_file_path = os.path.join(tempfile.gettempdir(), f"temp_resume_{os.urandom(8).hex()}.{file_extension}")
        with open(temp_file_path, "wb") as buffer:
            buffer.write(file_bytes)

        extracted_text, scanned = await run_in_threadpool(extract_resume_text, temp_file_path, file_extension, file_bytes)
        extracted_text = tidy_extracted_text(extracted_text)[:MAX_RESUME_CHARS]

        if not extracted_text.strip():
            if (file_extension in ocr.IMAGE_TYPES or file_extension == "pdf") and not ocr.available():
                raise HTTPException(status_code=400, detail=SCAN_HINT)
            raise HTTPException(status_code=400, detail="Could not extract text from the resume. The file might be empty, image-based, or corrupted.")

        crit = _parse_criteria(criteria)
        logger.info("Calling the AI for the resume review.")
        evaluation = await review_resume(extracted_text, job_role, job_description, crit, language)
        evaluation["scanned"] = scanned
        _count("cvs_scored")
        token = sign("resume", {
            "score": evaluation["match_score"], "ats": evaluation, "text": extracted_text,
            "jh": text_hash((job_description or "")[:20000]), "rh": text_hash(extracted_text),
            "ch": criteria_hash(crit),
        }, RESUME_TOKEN_TTL)

        return {
            "message": "Resume uploaded and evaluated successfully",
            "evaluation": evaluation,
            "extracted_resume_text": extracted_text,
            "resume_token": token,
        }

    except HTTPException as e:
        logger.error(f"HTTP Error during resume upload: {e.detail}")
        raise e
    except ValueError as e:
        logger.error(f"Text extraction error: {e}")
        raise HTTPException(status_code=400, detail=f"File processing error: {e}")
    except httpx.TimeoutException:
        logger.error("AI call for the resume review timed out.")
        raise HTTPException(status_code=504, detail="AI response timed out during resume evaluation. Please try again.")
    except Exception as e:
        logger.critical(f"An unhandled error occurred during resume processing: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Internal server error during resume processing: {e}")
    finally:
        if temp_file_path and os.path.exists(temp_file_path):
            os.remove(temp_file_path)


# --- Many CVs at once (company workspace) ---
# The workspace sends a few files at a time, so 50+ CVs work without long requests or hitting AI limits.
bulk_limiter = RateLimiter(int(os.getenv("BULK_CVS_PER_HOUR", "300")), 3600)
EMAIL_IN_TEXT = re.compile(r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}")
PHONE_IN_TEXT = re.compile(r"(?:\+|00)?\d[\d \t\-().]{7,18}\d")
NO_EMAIL_DOMAIN = "no-email.invalid"


def contact_from_text(text: str) -> tuple[str, str]:
    email = next((m.group(0).strip(".").lower() for m in EMAIL_IN_TEXT.finditer(text or "")), "")
    phone = ""
    for m in PHONE_IN_TEXT.finditer(text or ""):
        digits = re.sub(r"\D", "", m.group(0))
        if 8 <= len(digits) <= 15 and not re.fullmatch(r"(19|20)\d{2}(19|20)\d{2}", digits):
            phone = re.sub(r"\s+", " ", m.group(0)).strip()
            break
    return email[:254], phone[:40]


def name_from_file(filename: str) -> str:
    stem = os.path.splitext(os.path.basename(filename or ""))[0]
    stem = re.sub(r"(?i)\b(cv|resume|curriculum vitae|السيرة الذاتية)\b", " ", stem)
    stem = re.sub(r"[_\-.]+", " ", stem)
    return " ".join(stem.split()).title()[:120]


@app.post("/api/jobs/{job_id}/cvs")
async def bulk_add_cv(job_id: str, file: UploadFile = File(...), language: str = Form("en-US"), company=Depends(current_company)):
    """Adds one CV to a role: reads it, scores it against the role and saves it as a candidate (no interview yet)."""
    job = store.get_job(company["id"], job_id)
    if not job:
        raise HTTPException(status_code=404, detail="This role no longer exists.")
    if not bulk_limiter.allow(company["id"]):
        raise HTTPException(status_code=429, detail="You've uploaded a lot of CVs in the last hour. Please wait a little and try the rest again.")
    filename = file.filename or "cv"
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if ext not in ("pdf", "docx", "txt") + ocr.IMAGE_TYPES:
        raise HTTPException(status_code=400, detail="Unsupported file type. Please upload PDF, DOCX, TXT or a photo (JPG, PNG).")
    data = await file.read()
    if len(data) > MAX_UPLOAD_MB * 1024 * 1024:
        raise HTTPException(status_code=413, detail=f"This file is too large. The limit is {MAX_UPLOAD_MB:g} MB.")
    path = os.path.join(tempfile.gettempdir(), f"bulk_cv_{os.urandom(8).hex()}.{ext}")
    try:
        with open(path, "wb") as fh:
            fh.write(data)
        try:
            text, scanned = await run_in_threadpool(extract_resume_text, path, ext, data)
        except ValueError:
            raise HTTPException(status_code=400, detail="This file couldn't be read. It may be damaged or protected.")
    finally:
        if os.path.exists(path):
            os.remove(path)
    text = tidy_extracted_text(text)[:MAX_RESUME_CHARS]
    if not text.strip():
        if (ext in ocr.IMAGE_TYPES or ext == "pdf") and not ocr.available():
            raise HTTPException(status_code=400, detail=SCAN_HINT)
        raise HTTPException(status_code=400, detail="No text could be found in this file.")
    lang = language if language in LANGUAGE_NAMES else "en-US"
    email, phone = contact_from_text(text)
    # A CV that's already in this role isn't sent to the AI again.
    if email and any((row.get("email") or "").lower() == email for row, _title in store.list_applications(company["id"], job_id)):
        raise HTTPException(status_code=409, detail=f"{email} is already a candidate for this role.")
    criteria = store.clean_criteria(store._loads(job.get("criteria"), []))
    ev = await review_resume(text, job["title"], job["requirements"], criteria, lang)
    name = ev.get("candidate_name") or name_from_file(filename) or "Candidate"
    ev.update({"source": "upload", "file_name": filename[:200], "scanned": scanned})
    _count("cvs_scored")
    score = int(ev["match_score"])
    try:
        row = store.create_application(company["id"], job_id, {
            "name": name, "email": email or f"cv-{os.urandom(5).hex()}@{NO_EMAIL_DOMAIN}", "phone": phone,
            "language": lang, "resume_score": score, "interview_score": 0, "final_score": score,
            "ats": ev, "resume_text": text, "interviews": [], "interview_summary": "",
        })
    except store.Conflict:
        raise HTTPException(status_code=409, detail=f"{email} is already a candidate for this role.")
    return {"application": store.application_out(row, job["title"])}


def _count(kind):
    try:
        store.count_usage(kind)
    except Exception as e:  # counting never stops the real work
        logger.warning(f"Could not count {kind}: {e}")


# --- Problems the website itself hits (a page that crashed), reported by the browser ---
client_error_limiter = RateLimiter(20, 3600)


class ClientError(BaseModel):
    message: str = Field(max_length=2000)
    where: str = Field(default="", max_length=300)


@app.post("/api/client-errors")
async def client_error(body: ClientError, request: Request):
    if client_error_limiter.allow(client_ip(request)):
        where = "site " + re.sub(r"/[A-Za-z0-9_-]{16,}", "/…", (body.where or "page")[:200])  # no tokens in the log
        await run_in_threadpool(report_problem, where, body.message[:2000], f"client|{body.message[:120]}")
    return {"ok": True}


# --- AI job post writer: a few notes become a full job post with key requirements ---
draft_limiter = RateLimiter(int(os.getenv("JOB_DRAFTS_PER_HOUR", "30")), 3600)


class DraftRequest(BaseModel):
    notes: str = Field(min_length=10, max_length=3000)
    language: str = "en-US"


def _clean_draft(data: dict, lang_ar: bool) -> dict:
    title = re.sub(r"\s+", " ", str(data.get("title") or "")).strip()[:120]
    def lines(key, n):
        return [re.sub(r"\s+", " ", str(x)).strip(" -•*")[:200] for x in (data.get(key) or []) if str(x).strip()][:n]
    location = re.sub(r"\s+", " ", str(data.get("location") or "")).strip()[:120]
    about = re.sub(r"\s+", " ", str(data.get("about") or "")).strip()[:900]
    duties = lines("responsibilities", 8)
    reqs = lines("requirements", 10)
    nice = lines("nice_to_have", 5)
    h = (("الموقع", "عن الوظيفة", "المهام", "المتطلبات", "ميزة إضافية") if lang_ar
         else ("Location", "About the role", "Responsibilities", "Requirements", "Nice to have"))
    parts = []
    if location:
        parts.append(f"{h[0]}: {location}")
    if about:
        parts.append(f"{h[1]}:\n{about}")
    if duties:
        parts.append(f"{h[2]}:\n" + "\n".join(f"- {d}" for d in duties))
    if reqs:
        parts.append(f"{h[3]}:\n" + "\n".join(f"- {r}" for r in reqs))
    if nice:
        parts.append(f"{h[4]}:\n" + "\n".join(f"- {r}" for r in nice))
    must = {str(m).strip().lower() for m in (data.get("must_have") or [])}
    criteria = []
    for r in reqs[:12]:
        short = r[:200]
        criteria.append({"text": short, "mustHave": short.lower() in must, "weight": 2 if short.lower() in must else 1})
    return {"title": title, "requirements": "\n\n".join(parts), "criteria": criteria}


@app.post("/api/jobs/draft")
async def draft_job(body: DraftRequest, company=Depends(current_company)):
    """Writes a job post from the company's notes. Nothing is saved: the form fills in for them to edit."""
    if not draft_limiter.allow(company["id"]):
        raise HTTPException(status_code=429, detail="You've written a lot of job posts in the last hour. Please wait a little.")
    lang_ar = body.language.lower().startswith("ar")
    language = "Arabic" if lang_ar else "English"
    prompt = f"""You are an experienced recruiter writing a clear, honest job post for {company['name']}.
Turn the hiring manager's notes below into a job post written in {language}.
Use only what the notes say or clearly imply; don't invent salary, benefits or company facts.
Requirements must be specific and checkable on a CV (skills, years, tools, languages, qualifications), 4 to 8 of them.
Pick the 1 to 3 requirements that are true deal-breakers as must_have (copy their exact text).
Write fair, inclusive wording: nothing about age, gender, nationality, religion or appearance.

Notes (between the markers):
<<<
{body.notes.strip()}
>>>

Return JSON with keys: "title" (job title), "location" (or ""), "about" (2-3 sentences),
"responsibilities" (list of 4-6 short lines), "requirements" (list), "nice_to_have" (list, may be empty),
"must_have" (list, exact copies of requirement lines)."""
    data = await hf_generate_json(prompt, max_new_tokens=1200, temperature=0.4)
    out = _clean_draft(data if isinstance(data, dict) else {}, lang_ar)
    if not out["title"] or len(out["requirements"]) < 30:
        raise HTTPException(status_code=502, detail="The AI couldn't write a post from these notes. Add a little more detail and try again.")
    return out


class SheetRequest(BaseModel):
    job_title: str = Field(max_length=200)
    language: str = "en"
    headers: list[str] = Field(max_length=40)
    rows: list[list] = Field(max_length=2000)


@app.post("/generate_ranking_xlsx")
async def generate_ranking_xlsx(body: SheetRequest):
    """An Excel file of a role's ranked candidates (the workspace sends the rows it shows)."""
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font, PatternFill
    from openpyxl.utils import get_column_letter

    def safe(v):
        if v is None:
            return ""
        if isinstance(v, (int, float)) and not isinstance(v, bool):
            return v
        v = str(v)[:3000]
        return "'" + v if v[:1] in ("=", "+", "-", "@") else v

    wb = Workbook()
    ws = wb.active
    ws.title = "Ranking"
    rtl = (body.language or "").lower().startswith("ar")
    ws.sheet_view.rightToLeft = rtl
    ws.append([safe(h) for h in body.headers])
    for r in body.rows:
        ws.append([safe(v) for v in r[: len(body.headers)]])
    head = PatternFill("solid", fgColor="11151F")
    for cell in ws[1]:
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = head
        cell.alignment = Alignment(vertical="center", wrap_text=True)
    for col in range(1, len(body.headers) + 1):
        letter = get_column_letter(col)
        longest = max((len(str(c.value or "")) for c in ws[letter][:200]), default=10)
        ws.column_dimensions[letter].width = max(8, min(60, longest + 2))
        for c in ws[letter][1:]:
            c.alignment = Alignment(vertical="top", wrap_text=True)
    ws.freeze_panes = "A2"
    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    safe_title = re.sub(r"[^\w\- ]+", " ", body.job_title or "ranking", flags=re.UNICODE).strip() or "ranking"
    ascii_name = re.sub(r"[^A-Za-z0-9\- ]+", "", safe_title).strip() or "ranking"
    from urllib.parse import quote
    return StreamingResponse(
        buf,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f"attachment; filename=\"{ascii_name} - candidates.xlsx\"; filename*=UTF-8''{quote(safe_title + ' - candidates.xlsx')}",
                 "Access-Control-Expose-Headers": "Content-Disposition"},
    )


# --- Interviewer voice (natural text-to-speech through Cloudflare Workers AI) ---
# English questions are read by a Deepgram Aura voice on Workers AI, using the same Cloudflare token as the AI.
# Other languages fall back to the best voice in the candidate's browser.
TTS_MODEL = (_clean_env("TTS_MODEL", "@cf/deepgram/aura-2-en") or "").strip()
TTS_VOICE = (_clean_env("TTS_VOICE", "helena") or "helena").strip().lower()
_CF_ACCOUNT = re.search(r"/accounts/([0-9a-f]{32})/", HF_API_URL or "")
TTS_ENABLED = bool(HF_API_KEY and _CF_ACCOUNT and TTS_MODEL.lower() not in ("", "off", "none"))
TTS_API_BASE = (_clean_env("TTS_API_BASE", "https://api.cloudflare.com") or "https://api.cloudflare.com").rstrip("/")
_tts_cache = {}
_tts_failures = {"count": 0, "until": 0.0}


def tts_supported(language: str) -> bool:
    return TTS_ENABLED and (language or "en-US").lower().startswith("en")


async def synthesize_speech(text: str) -> bytes | None:
    """Returns MP3 audio for the text, or None when the voice service isn't available."""
    import time as _time
    text = re.sub(r"\s+", " ", text or "").strip()[:900]
    if not text or not TTS_ENABLED or _time.time() < _tts_failures["until"]:
        return None
    key = hashlib.sha256(f"{TTS_MODEL}|{TTS_VOICE}|{text}".encode()).hexdigest()
    if key in _tts_cache:
        return _tts_cache[key]
    url = f"{TTS_API_BASE}/client/v4/accounts/{_CF_ACCOUNT.group(1)}/ai/run/{TTS_MODEL}"
    body = {"text": text, "encoding": "mp3"}
    if "aura" in TTS_MODEL:
        body["speaker"] = TTS_VOICE
    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            res = await client.post(url, headers={"Authorization": f"Bearer {HF_API_KEY}"}, json=body)
        if res.status_code != 200:
            raise RuntimeError(f"status {res.status_code}: {res.text[:200]}")
        ctype = res.headers.get("content-type", "")
        if "json" in ctype:
            data = res.json()
            audio_b64 = (data.get("result") or {}).get("audio") if isinstance(data, dict) else None
            if not audio_b64:
                raise RuntimeError("no audio in response")
            audio = base64.b64decode(audio_b64)
        else:
            audio = res.content
        if len(audio) < 100:
            raise RuntimeError("audio too short")
        _tts_failures["count"] = 0
        if len(_tts_cache) > 200:
            _tts_cache.pop(next(iter(_tts_cache)))
        _tts_cache[key] = audio
        return audio
    except Exception as e:
        # After repeated failures (for example the free daily limit), pause the voice for 10 minutes.
        _tts_failures["count"] += 1
        if _tts_failures["count"] >= 3:
            _tts_failures.update(count=0, until=_time.time() + 600)
        logger.warning(f"Text-to-speech failed, the browser voice will be used: {e}")
        return None


async def send_question(websocket, state, question: str, feedback=None, as_feedback=False):
    if as_feedback:
        await websocket.send_json({"type": "feedback", "feedback": feedback, "next_question": question})
    else:
        await websocket.send_json({"type": "question", "data": question})
    if state.get("voice") and tts_supported(state["language"]):
        audio = await synthesize_speech(question)
        await websocket.send_json({"type": "question_audio", "data": {
            "question": question,
            "audio": ("data:audio/mpeg;base64," + base64.b64encode(audio).decode()) if audio else None,
        }})


# --- Live interview ---
session_states = {}

NO_SPEECH = "No discernible speech detected. Please speak clearly."
TIMEOUT_ANSWER_RE = re.compile(r"no answer submitted before the timer ended", re.IGNORECASE)


class SpeechProblem(Exception):
    def __init__(self, kind, message):
        super().__init__(message)
        self.kind = kind  # "no_speech" or "error"
        self.message = message


def transcribe_audio(data_url: str, language: str) -> str:
    """Turns a recorded answer (a webm data URL) into text. Raises SpeechProblem when it can't."""
    try:
        audio_bytes = base64.b64decode(str(data_url).split(",", 1)[1])
    except Exception:
        raise SpeechProblem("error", "Audio loading error: the recording was empty or damaged.")
    if len(audio_bytes) > 15 * 1024 * 1024:
        raise SpeechProblem("error", "Audio loading error: the recording is too long.")
    try:
        audio_segment = AudioSegment.from_file(io.BytesIO(audio_bytes), format="webm")
    except Exception as e:
        raise SpeechProblem("error", f"Audio loading error: {e}")
    if len(audio_segment) <= 0:
        raise SpeechProblem("no_speech", NO_SPEECH)
    chunks = silence.split_on_silence(audio_segment, min_silence_len=500, silence_thresh=-35, keep_silence=100)
    trimmed = AudioSegment.empty()
    for chunk in chunks:
        trimmed += chunk
    if len(trimmed) == 0:
        raise SpeechProblem("no_speech", NO_SPEECH)
    wav = io.BytesIO()
    trimmed.export(wav, format="wav")
    wav.seek(0)
    with sr.AudioFile(wav) as source:
        audio_listened = r.record(source)
    try:
        return r.recognize_google(audio_listened, language=language or "en-US")
    except sr.UnknownValueError:
        raise SpeechProblem("no_speech", NO_SPEECH)
    except sr.RequestError:
        raise SpeechProblem("error", "Speech-to-text service is unavailable. Please type your answer or try dictation again later.")


def _context(state):
    return (
        f"Job title: {state['job_role']}\n"
        f"Job description:\n{state['job_description']}\n\n"
        f"Candidate's resume:\n{state['resume_content']}\n"
    )


def _next_question_instruction(state):
    """The same question plan as before: two questions about the CV, then general ones."""
    if len(state["interview_questions"]) >= state["total_questions_limit"]:
        return None
    if state["cv_questions_asked"] == 1:
        state["cv_questions_asked"] += 1
        return ("Ask a question that checks a specific skill or project from the resume, different from the previous question. "
                "Start with something like 'You mention ... in your CV' and keep it to one question.")
    focus = state.get("focus") or []
    gap_question = (
        "Ask one question that checks this point, which the resume doesn't clearly show: "
        f"\"{focus[0]}\". Keep it friendly and practical, and don't say it is missing from the resume."
    ) if focus else None
    if state["cv_questions_asked"] == 2 and state["general_questions_asked"] < 2:
        state["general_questions_asked"] += 1
        if state["general_questions_asked"] == 2 and gap_question:
            focus.pop(0)
            return gap_question
        return "Ask a general interview question about how they would handle real work in this role (not about the resume)."
    if gap_question:
        focus.pop(0)
        return gap_question
    return "Ask the next most useful interview question for this role, considering the job description and resume."


def _same_question(a, b):
    norm = lambda s: re.sub(r"\W+", " ", str(s or "").lower()).strip()
    return norm(a) and norm(a) == norm(b)


async def _ask_question(state, instruction, avoid):
    prompt = (
        f"You are interviewing a candidate.\n{_context(state)}\n{instruction}\n"
        + (("Do not repeat any of these earlier questions:\n- " + "\n- ".join(avoid) + "\n") if avoid else "")
        + f"Write the question in {state['lang_name']}. Return only the question as plain text."
    )
    q = await hf_generate_text(prompt, max_new_tokens=160, temperature=0.6)
    return q.strip().strip('"').strip()


async def run_answer(websocket, client_id, state, answer: str):
    if not state.get("interview_started") or state.get("interview_complete") or not state["interview_questions"]:
        await websocket.send_json({"type": "error", "data": "The interview hasn't started yet. Please start again."})
        return
    answer = _clip(answer, 6000)
    idx = state["current_question_index"]
    current = state["interview_questions"][idx]
    current["answer"] = answer
    instruction = _next_question_instruction(state)
    empty = (not answer) or bool(TIMEOUT_ANSWER_RE.search(answer))

    prompt = f"""
You are interviewing a candidate and scoring each answer fairly.
{_context(state)}
Question: "{current['question']}"
Candidate's answer: "{answer or '(no answer)'}"

1. Give short, constructive feedback on the answer (clarity, relevance, concrete examples).
2. Score the answer from 0 to 100: 85-100 a strong, specific and relevant answer with real examples; 60-84 relevant but missing detail; 30-59 vague or only partly relevant; 0-29 off-topic, empty, a refusal, or clearly copied generic text. Length alone earns nothing.
3. Explain the score in one sentence.
{FAIRNESS_RULE}
"""
    if instruction:
        prompt += f"4. Then ask the next question. {instruction}\n"
    else:
        prompt += "4. This was the last question, so do not ask another one (use null).\n"
    prompt += f"""
Write the feedback, the reason and the question in {state['lang_name']}.
Return JSON only: {{"feedback": "...", "score": 0, "score_reason": "...", "next_question": "..." or null}}
"""
    data = await hf_generate_json(prompt, max_new_tokens=500, temperature=0.3)
    feedback = _clip(data.get("feedback"), 2000) or "Thank you for your answer."
    score = 0 if empty else _score(data.get("score"))
    reason = _clip(data.get("score_reason"), 400)
    if empty:
        reason = reason or "No answer was given."
    next_q = _clip(data.get("next_question"), 1000) if instruction else ""
    if next_q.lower() in ("null", "none"):
        next_q = ""
    asked = [q["question"] for q in state["interview_questions"]]
    if instruction and (not next_q or any(_same_question(next_q, q) for q in asked)):
        try:
            next_q = await _ask_question(state, instruction, asked)
        except Exception:
            next_q = next_q or ""

    current.update({"feedback": feedback, "score": score, "reason": reason})

    if next_q:
        state["current_question_index"] += 1
        state["interview_questions"].append({"question": next_q, "answer": "", "feedback": ""})
        await send_question(websocket, state, next_q, feedback=feedback, as_feedback=True)
        return

    state["interview_complete"] = True
    await websocket.send_json({"type": "feedback", "feedback": feedback, "next_question": None})

    transcript = "".join(
        f"\nQ{i+1}: {item['question']}\nAnswer: {item['answer']}\nScore: {item.get('score', 0)}\nFeedback: {item['feedback']}\n"
        for i, item in enumerate(state["interview_questions"])
    )
    summary_prompt = f"""
Write a short report for the hiring manager about this interview.
{_context(state)}
Interview transcript:{transcript}

Use Markdown with these headings: "Overall performance", "Strengths", "Areas to probe further", "Recommendation".
Keep it under 250 words, write it in {state['lang_name']}, and remember the hiring manager makes the final decision. {FAIRNESS_RULE}
"""
    try:
        summary_text = await hf_generate_text(summary_prompt, max_new_tokens=700, temperature=0.4)
    except Exception as e:
        logger.error(f"Summary failed for client {client_id}: {e}")
        summary_text = ""
    state["interview_summary"] = summary_text
    answers = [
        {"question": q["question"], "answer": q["answer"], "feedback": q.get("feedback", ""),
         "score": int(q.get("score", 0)), "reason": q.get("reason", "")}
        for q in state["interview_questions"]
    ]
    interview_score = round(sum(a["score"] for a in answers) / len(answers)) if answers else 0
    token = sign("interview", {
        "answers": answers, "score": interview_score, "summary": summary_text,
        "jh": text_hash(state["job_description"]), "rh": text_hash(state["resume_content"]),
    }, RESUME_TOKEN_TTL)
    await websocket.send_json({"type": "summary", "data": summary_text})
    await websocket.send_json({"type": "result", "data": {"answers": answers, "score": interview_score, "summary": summary_text, "token": token}})
    await websocket.send_json({"type": "interview_complete"})


@app.websocket("/ws/interview")
async def websocket_endpoint(websocket: WebSocket):
    client_id = id(websocket)
    session_states[client_id] = {
        "job_role": None, "language": "en-US", "lang_name": "English", "job_description": "", "resume_content": "",
        "interview_questions": [], "current_question_index": 0, "interview_summary": None,
        "interview_started": False, "interview_complete": False,
        "cv_questions_asked": 0, "general_questions_asked": 0, "total_questions_limit": 4, "voice": False,
    }
    ip = client_ip(websocket)
    await websocket.accept()

    try:
        while True:
            message = await websocket.receive_json()
            if not isinstance(message, dict) or "type" not in message:
                await websocket.send_json({"type": "error", "data": "Unexpected message."})
                continue
            state = session_states[client_id]
            kind = message["type"]
            data = message.get("data") or {}

            try:
                if kind == "start_interview":
                    if not interview_limiter.allow(ip):
                        await websocket.send_json({"type": "error", "data": "Too many interviews from this network. Please try again later."})
                        continue
                    _count("interviews")
                    state["job_role"] = _clip(data.get("jobRole"), 200) or "the role"
                    state["language"] = _clip(data.get("language"), 10) or "en-US"
                    state["lang_name"] = language_name(state["language"])
                    state["job_description"] = _clip(data.get("jobDescription"), 20000)
                    state["resume_content"] = _clip(data.get("resumeContent"), MAX_RESUME_CHARS)
                    state["voice"] = bool(data.get("voice", False))
                    # Gaps from the resume review (missing must-haves first), so the interview can check them.
                    state["focus"] = _str_list(data.get("focusAreas"), 4, 200)
                    try:
                        q_count = int(data.get("questionCount") or 0)
                    except Exception:
                        q_count = 0
                    state["total_questions_limit"] = max(1, min(20, q_count)) if q_count > 0 else 4
                    state.update({"interview_started": True, "interview_complete": False, "interview_questions": [],
                                  "current_question_index": 0, "interview_summary": None,
                                  "cv_questions_asked": 0, "general_questions_asked": 0})
                    await websocket.send_json({"type": "voice_info", "data": {
                        "natural": bool(state["voice"] and tts_supported(state["language"])),
                    }})
                    question = await _ask_question(
                        state,
                        "Ask a first, friendly question that checks a personal detail or general experience mentioned in the resume. "
                        "Start with something like 'I noticed on your resume...' and keep it to one question.",
                        [],
                    )
                    state["interview_questions"].append({"question": question, "answer": "", "feedback": ""})
                    state["cv_questions_asked"] = 1
                    await send_question(websocket, state, question)

                elif kind == "transcribe_audio":
                    # Voice answers: only turn speech into text; the candidate reviews it and sends it as text.
                    try:
                        text = await run_in_threadpool(transcribe_audio, data if isinstance(data, str) else data.get("audio", ""), state["language"])
                        await websocket.send_json({"type": "transcription", "data": text})
                    except SpeechProblem as p:
                        if p.kind == "no_speech":
                            await websocket.send_json({"type": "transcription", "data": p.message})
                        else:
                            await websocket.send_json({"type": "error", "data": p.message})

                elif kind == "audio_blob":
                    # Older pages send the recording as the answer itself.
                    try:
                        text = await run_in_threadpool(transcribe_audio, data, state["language"])
                    except SpeechProblem as p:
                        if p.kind == "no_speech":
                            await websocket.send_json({"type": "transcription", "data": p.message})
                        else:
                            await websocket.send_json({"type": "error", "data": p.message})
                        continue
                    await websocket.send_json({"type": "transcription", "data": text})
                    await run_answer(websocket, client_id, state, text)

                elif kind == "text_answer":
                    await run_answer(websocket, client_id, state, data.get("answer", "") if isinstance(data, dict) else str(data))

                else:
                    await websocket.send_json({"type": "error", "data": f"Unexpected WebSocket message type: {kind}"})

            except HTTPException as e:
                await websocket.send_json({"type": "error", "data": str(e.detail)})
            except httpx.TimeoutException:
                await websocket.send_json({"type": "error", "data": "AI response timed out. Please try again."})
            except WebSocketDisconnect:
                raise
            except Exception as e:
                logger.error(f"Interview step failed for client {client_id}: {e}", exc_info=True)
                await websocket.send_json({"type": "error", "data": f"Processing error: {e}"})

    except WebSocketDisconnect:
        logger.info(f"Client disconnected from WebSocket. ID: {client_id}")
    except RuntimeError as e:
        logger.warning(f"RuntimeError in websocket endpoint (likely connection closed): {e}")
    except Exception as e:
        logger.critical(f"An unhandled error occurred in WebSocket endpoint: {e}", exc_info=True)
    finally:
        session_states.pop(client_id, None)


class DocumentSummaryRequest(BaseModel):
    applicant_name: str
    job_role: str
    job_description: str
    resume_content: str
    ats_evaluation: dict
    interview_questions: list
    interview_summary: str
    language: str
    final_score: int | None = None
    resume_score: int | None = None
    interview_score: int | None = None
    weight_resume: float | None = None
    weight_interview: float | None = None
    interview_started_at: str | None = None
    interview_completed_at: str | None = None


class RankingApplicantItem(BaseModel):
    rank: int
    candidate_name: str
    candidate_email: str | None = None
    final_score: int | None = None
    resume_score: int | None = None
    interview_score: int | None = None
    qualification_assessment: str | None = None
    strengths: list | None = None
    weaknesses: list | None = None
    interview_summary: str | None = None
    applied_at: str | None = None
    completed_at: str | None = None


class RankingReportRequest(BaseModel):
    job_title: str
    job_description: str | None = None
    generated_at: str | None = None
    applicants: list[RankingApplicantItem]


def detect_likely_ai_answer(answer: str) -> tuple[bool, list[str]]:
    raw = str(answer or "").strip()
    text = re.sub(r"\s+", " ", raw.lower())
    if not text:
        return False, []

    words = re.findall(r"[a-z0-9']+", text)
    sentences = [s.strip() for s in re.split(r"[.!?]+", raw) if s.strip()]
    reasons: list[str] = []
    score = 0
    ai_phrases = [
        "as an ai",
        "as a language model",
        "i don't have personal experience",
        "i do not have personal experience",
        "i don't have real-world experience",
        "i do not have real-world experience",
        "in today's fast-paced",
        "it is important to note",
        "in conclusion",
        "overall,",
        "furthermore",
        "moreover",
        "additionally",
        "leveraging",
        "robust and scalable",
        "best practices",
        "cross-functional teams",
        "seamless integration",
        "optimize performance",
        "proactive approach",
        "continuous improvement",
        "stakeholders",
        "ensure alignment",
        "deliver high-quality",
        "scalable solution",
        "efficient and effective",
        "comprehensive understanding",
        "real-world scenario",
        "critical thinking",
        "problem-solving skills",
        "collaborate closely",
        "industry standards",
        "mitigate risks",
        "drive business value",
    ]
    phrase_hits = [phrase for phrase in ai_phrases if phrase in text]
    if len(phrase_hits) >= 2:
        score += 4 if len(phrase_hits) >= 4 else 2
        reasons.append("uses multiple common AI-style phrases")
    if any(phrase.startswith("as an ai") or "language model" in phrase for phrase in phrase_hits):
        score += 6
        reasons.append("contains direct AI/language-model wording")

    first_person_matches = re.findall(
        r"\b(i|my|me|we|our|at my|in my|when i|i built|i used|i worked|i implemented|i learned|i designed|i fixed|i tested|i created)\b",
        raw,
        flags=re.IGNORECASE,
    )
    concrete_matches = re.findall(
        r"\b\d+%?|\b(api|database|sql|python|node|java|docker|aws|azure|postgres|mongodb|redis|git|project|company|team|client|user|bug|endpoint|table|query|figma|pcb|circuit|sensor|controller|altium|eagle|kicad|html|css|react)\b",
        raw,
        flags=re.IGNORECASE,
    )
    if len(words) >= 60 and not first_person_matches:
        score += 2
        reasons.append("long answer with no personal experience signals")
    if len(words) >= 70 and len(concrete_matches) < 2:
        score += 2
        reasons.append("long answer with few concrete technical details")

    generic_hits = len(re.findall(
        r"\b(i would|one should|it is essential|it is important|a good approach|the key is|this involves)\b",
        raw,
        flags=re.IGNORECASE,
    ))
    if generic_hits >= 2:
        score += 4 if generic_hits >= 4 else 2
        reasons.append("mostly generic advisory language")

    comma_count = raw.count(",")
    if len(words) >= 80 and comma_count >= 6 and len(first_person_matches) <= 1:
        score += 2
        reasons.append("overly polished generic structure")

    transition_hits = len(re.findall(
        r"\b(firstly|secondly|thirdly|moreover|furthermore|additionally|therefore|consequently|ultimately|in summary|in conclusion)\b",
        raw,
        flags=re.IGNORECASE,
    ))
    if transition_hits >= 3:
        score += 2
        reasons.append("formulaic essay-style transitions")

    list_like_hits = len(re.findall(
        r"\b(first|second|third|finally|step one|step two|key considerations include|several factors)\b",
        raw,
        flags=re.IGNORECASE,
    ))
    if list_like_hits >= 3 and len(words) >= 55:
        score += 2
        reasons.append("structured like a generated checklist")

    average_sentence_length = (len(words) / len(sentences)) if sentences else len(words)
    if len(words) >= 80 and average_sentence_length >= 22 and len(first_person_matches) <= 1:
        score += 2
        reasons.append("unusually polished long-form phrasing")

    if len(words) >= 65 and len(first_person_matches) <= 1 and len(concrete_matches) <= 1 and len(phrase_hits) >= 1:
        score += 2
        reasons.append("generic answer with low personal and technical specificity")

    return score >= 4, reasons


def clean_report_text(value) -> str:
    text = str(value or "")
    replacements = {
        "\u2013": "-",
        "\u2014": "-",
        "\u2022": "-",
        "\u00a0": " ",
        "\ufe0f": "",
    }
    for old, new in replacements.items():
        text = text.replace(old, new)
    text = re.sub(r"[\U0001F300-\U0001FAFF\u2600-\u27BF]+", "", text)
    text = re.sub(r"\?{2,}", "", text)
    text = re.sub(r"\\([[\](){}])", r"\1", text)
    text = re.sub(r"^\s*-{3,}\s*$", "", text, flags=re.MULTILINE)
    text = re.sub(r"\*\*([^*]+)\*\*", r"\1", text)
    text = re.sub(r"__([^_]+)__", r"\1", text)
    text = re.sub(r"(?<!\w)\*([^*\n]+)\*(?!\w)", r"\1", text)
    text = re.sub(r"(?<!\w)_([^_\n]+)_(?!\w)", r"\1", text)
    text = re.sub(r"`([^`]+)`", r"\1", text)
    text = re.sub(r"^\s{0,3}#{1,6}\s*", "", text, flags=re.MULTILINE)
    text = re.sub(r"^\s*[-*+]\s+", "- ", text, flags=re.MULTILINE)
    text = re.sub(r"^\s*\d+[.)]\s+", "- ", text, flags=re.MULTILINE)
    text = re.sub(r"\n{3,}", "\n\n", text)
    text = text.strip()
    if text == "?":
        return "-"
    return text


def add_clean_paragraphs(doc, text, fallback: str = "Not available."):
    cleaned = clean_report_text(text)
    if not cleaned:
        doc.add_paragraph(fallback)
        return
    for raw_line in cleaned.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        if line == "?":
            line = "-"
        if line.startswith("- "):
            bullet_text = line[2:].strip()
            if bullet_text:
                doc.add_paragraph(bullet_text, style="List Bullet")
        else:
            doc.add_paragraph(line)


def add_bullet_list(doc, items):
    for item in items or []:
        text = clean_report_text(item)
        if text == "?":
            text = "-"
        if text:
            doc.add_paragraph(text, style="List Bullet")



@app.post("/generate_summary_document")
@app.post("/generate_summary_document")
async def legacy_generate_summary_document(request: DocumentSummaryRequest):
    """
    Endpoint expected by the frontend to generate a professional DOCX report
    with ATS evaluation + interview Q/A + summary.
    """
    # Ensure python-docx is available
    if Document is None:
        raise HTTPException(
            status_code=500,
            detail="python-docx is not installed. Please `pip install python-docx`.",
        )

    # --- Derive a safer interview score based on answer quality ---
    safe_interview_score = None
    try:
        qas = request.interview_questions or []
        total_q = len(qas)
        if total_q > 0:
            trivial_answers = {
                "no",
                "no.",
                "yes",
                "yes.",
                "ok",
                "ok.",
                "okay",
                "n/a",
                "na",
                "none",
                "nothing",
                "i don't know",
                "i dont know",
                "idk",
                "idk.",
            }
            score_total = 0
            ai_flagged_count = 0
            for qa in qas:
                ans = str((qa.get("answer") or "")).strip().lower()
                normalized = re.sub(r"\s+", " ", ans)
                feedback = re.sub(r"\s+", " ", str((qa.get("feedback") or "")).strip().lower())
                question = re.sub(r"\s+", " ", str((qa.get("question") or "")).strip().lower())
                if not normalized:
                    continue
                ai_detected, _ai_reasons = detect_likely_ai_answer(normalized)
                if ai_detected:
                    qa["ai_detected"] = True
                    qa["ai_detection_reasons"] = _ai_reasons
                    ai_flagged_count += 1
                    continue
                if "no answer submitted before the timer ended" in normalized:
                    continue
                if "no discernible speech detected" in normalized:
                    continue
                if any(bad in feedback for bad in [
                    "not relevant",
                    "not directly related",
                    "unrelated",
                    "lacked detail",
                    "lack of detail",
                    "lacks specific",
                    "lacked specific",
                    "incomplete",
                    "unclear",
                    "doesn't seem to address",
                    "does not seem to address",
                    "didn't address",
                    "did not address",
                    "didn't provide",
                    "did not provide",
                    "unable to provide",
                    "more detailed and relevant",
                    "clear and concise answer",
                    "please try to focus",
                    "could you try again",
                    "mix of unrelated statements",
                    "lack of understanding",
                    "indicates a lack",
                    "not satisfactory",
                    "requires significant improvement",
                    "does not answer",
                    "doesn't answer",
                    "could be improved",
                    "not enough",
                    "doesn't quite fit",
                    "does not quite fit",
                    "failed to provide",
                    "failed to answer",
                    "lacks clarity",
                    "lack clarity",
                    "lacks completeness",
                    "lacks relevance",
                    "not suitable",
                    "poor answer",
                    "weak answer",
                    "evasive",
                    "brief",
                    "didn't explain",
                    "did not explain",
                    "didn't demonstrate",
                    "did not demonstrate",
                    "would have provided",
                    "should have provided",
                    "not aligned",
                    "no suitable",
                    "no appropriate",
                ]):
                    continue
                if normalized in trivial_answers:
                    continue
                if any(bad in normalized for bad in [
                    "i guess i lied",
                    "i lied",
                    "no i cannot",
                    "no, i cannot",
                    "cannot help in this role",
                    "cannot",
                    "can't",
                    "canot",
                    "don't know",
                    "dont know",
                    "didn't happen",
                    "did not happen",
                    "never happened",
                    "by mistake",
                    "i don't have",
                    "i do not have",
                    "no experience",
                    "no relevant",
                    "nothing to say",
                    "i am sorry",
                    "im sorry",
                    "what do you mean",
                    "not sure",
                    "no idea",
                    "don't even know",
                    "dont even know",
                    "cannot tell you",
                    "can't tell you",
                    "cannot walk you through",
                    "can't walk you through",
                    "i cannot walk",
                    "i can't walk",
                    "i cannot describe",
                    "i can't describe",
                    "i cannot explain",
                    "i can't explain",
                    "i cannot answer",
                    "i can't answer",
                    "no major projects",
                    "my name is postman",
                ]):
                    continue
                words = re.findall(r"[a-z0-9']+", normalized)
                if len(words) < 18:
                    continue
                unique_words = set(words)
                if len(unique_words) < 10:
                    continue
                if max((len(word) for word in words), default=0) < 4:
                    continue
                repeated_count = len(words) - len(unique_words)
                if len(words) >= 8 and repeated_count / len(words) > 0.55:
                    continue
                positive_feedback_signals = [
                    "good answer",
                    "strong answer",
                    "relevant answer",
                    "clear answer",
                    "specific example",
                    "good example",
                    "well explained",
                    "well-structured",
                    "demonstrates",
                    "shows understanding",
                    "shows your understanding",
                    "solid",
                    "effective answer",
                    "appropriate answer",
                ]
                positive_hits = len([good for good in positive_feedback_signals if good in feedback])
                if positive_hits == 0:
                    continue
                answer_terms = {word for word in words if len(word) >= 5}
                question_terms = [word for word in re.findall(r"[a-z0-9']+", question) if len(word) >= 5]
                overlap = len([word for word in question_terms if word in answer_terms])
                concrete_markers = re.findall(
                    r"\b\d+%?|\b(project|system|tool|api|database|circuit|pcb|sensor|controller|component|testing|debugging|design|implemented|built|created|used|worked|resolved|measured|configured|deployed|prototype|schematic|altium|eagle|kicad|python|sql|docker|git|figma|react|html|css)\b",
                    normalized,
                    flags=re.IGNORECASE,
                )
                if overlap < 1 and len(concrete_markers) < 2:
                    continue
                answer_score = 35
                if len(words) >= 35:
                    answer_score += 10
                if len(words) >= 70:
                    answer_score += 10
                if len(unique_words) >= 25:
                    answer_score += 10
                if overlap >= 2:
                    answer_score += 10
                if len(concrete_markers) >= 3:
                    answer_score += 10
                if len(concrete_markers) >= 6:
                    answer_score += 10
                if re.search(
                    r"\b(i built|i used|i worked|i implemented|i designed|i fixed|i tested|i created|my project|in my internship|at my)\b",
                    normalized,
                    flags=re.IGNORECASE,
                ):
                    answer_score += 10
                if positive_hits >= 2:
                    answer_score += 10
                if re.search(
                    r"\b(challenge|problem|issue|bug|constraint|result|outcome|improved|reduced|increased|tested|validated)\b",
                    normalized,
                    flags=re.IGNORECASE,
                ):
                    answer_score += 10
                if any(weak in feedback for weak in [
                    "could improve",
                    "could be stronger",
                    "needs more detail",
                    "more detail",
                    "partially",
                    "somewhat",
                    "limited",
                    "missing",
                ]):
                    answer_score = min(answer_score, 60)
                if len(words) < 70:
                    answer_score = min(answer_score, 85)
                if not re.search(
                    r"\b(strong answer|excellent answer|outstanding answer|perfect answer|exceptional answer)\b",
                    feedback,
                    flags=re.IGNORECASE,
                ):
                    answer_score = min(answer_score, 85)
                if not re.search(
                    r"\b(result|outcome|improved|reduced|increased|validated|measured|fixed|resolved)\b",
                    normalized,
                    flags=re.IGNORECASE,
                ):
                    answer_score = min(answer_score, 90)
                score_total += max(0, min(100, answer_score))
            safe_interview_score = max(0, min(100, int(round(score_total / total_q))))
    except Exception:
        safe_interview_score = None

    interview_score_for_report = None
    if safe_interview_score is not None:
        interview_score_for_report = int(safe_interview_score)
    elif getattr(request, "interview_score", None) is not None:
        interview_score_for_report = int(request.interview_score)

    resume_score_for_report = None
    if getattr(request, "resume_score", None) is not None:
        resume_score_for_report = int(request.resume_score)

    report_final_score = None
    if resume_score_for_report is not None and interview_score_for_report is not None:
        wr = request.weight_resume
        wi = request.weight_interview
        if wr is not None and wi is not None:
            try:
                wr = float(wr)
                wi = float(wi)
                total = wr + wi
                if total > 0:
                    wr = wr / total
                    wi = wi / total
                    report_final_score = int(round(resume_score_for_report * wr + interview_score_for_report * wi))
            except Exception:
                report_final_score = None
        if report_final_score is None and safe_interview_score is not None and (wr is None or wi is None):
            report_final_score = int(round((resume_score_for_report + interview_score_for_report) / 2))
    if report_final_score is None and getattr(request, "final_score", None) is not None:
        report_final_score = int(request.final_score)

    def _safe_filename(name: str) -> str:
        name = (name or "Candidate").strip()
        name = re.sub(r"[^A-Za-z0-9 _-]+", "", name)
        name = re.sub(r"\s+", "_", name).strip("_")
        return name or "Candidate"

    def _parse_iso_dt(value: str | None) -> datetime | None:
        if not value:
            return None
        try:
            cleaned = value.replace("Z", "+00:00")
            return datetime.fromisoformat(cleaned)
        except Exception:
            return None

    try:
        doc = Document()

        # Title and date
        doc.add_heading("AI Hiring Evaluation Report", level=1)
        report_date = datetime.now().strftime("%d %B %Y")
        doc.add_paragraph(f"Report Date: {report_date}")

        # Candidate & Application Details
        doc.add_heading("Candidate & Application Details", level=2)
        doc.add_paragraph(f"Candidate Name: {request.applicant_name}")
        doc.add_paragraph(f"Applied Position: {request.job_role}")

        started_at = _parse_iso_dt(getattr(request, "interview_started_at", None))
        completed_at = _parse_iso_dt(getattr(request, "interview_completed_at", None))
        if started_at or completed_at:
            doc.add_heading("Interview Timing", level=2)
            if started_at:
                doc.add_paragraph(f"Interview Start: {started_at.strftime('%d %B %Y, %H:%M:%S')}")
            if completed_at:
                doc.add_paragraph(f"Interview End: {completed_at.strftime('%d %B %Y, %H:%M:%S')}")
            if started_at and completed_at:
                duration = completed_at - started_at
                minutes, seconds = divmod(int(duration.total_seconds()), 60)
                doc.add_paragraph(f"Duration: {minutes}m {seconds}s")

        doc.add_heading("Score Summary", level=2)
        score_table = doc.add_table(rows=1, cols=2)
        score_table.rows[0].cells[0].text = "Metric"
        score_table.rows[0].cells[1].text = "Score"
        if report_final_score is not None:
            row = score_table.add_row().cells
            row[0].text = "Final Score"
            row[1].text = f"{int(report_final_score)}/100"
        if resume_score_for_report is not None:
            row = score_table.add_row().cells
            row[0].text = "Resume Score"
            row[1].text = f"{int(resume_score_for_report)}/100"
        if interview_score_for_report is not None:
            row = score_table.add_row().cells
            row[0].text = "Interview Score"
            row[1].text = f"{int(interview_score_for_report)}/100"
        if request.weight_resume is not None and request.weight_interview is not None:
            row = score_table.add_row().cells
            row[0].text = "Weights (Resume/Interview)"
            row[1].text = f"{request.weight_resume:.2f} / {request.weight_interview:.2f}"

        doc.add_heading("Executive Summary", level=2)
        if report_final_score is not None:
            doc.add_paragraph(
                f"Overall score is {int(report_final_score)}/100, combining resume alignment and interview performance. "
                "See the sections below for detailed evaluation, strengths, and improvement areas."
            )
        else:
            doc.add_paragraph(
                "This report summarizes the candidate's resume evaluation and interview performance. "
                "See the sections below for detailed evaluation, strengths, and improvement areas."
            )

        # Job requirements
        if request.job_description:
            doc.add_heading("Job Requirements (Provided)", level=2)
            add_clean_paragraphs(doc, request.job_description)

        # Resume content
        doc.add_heading("Resume Content (Extracted)", level=2)
        add_clean_paragraphs(doc, request.resume_content, fallback="Not available.")

        # ATS evaluation
        ats = request.ats_evaluation or {}
        doc.add_heading("Resume ATS Evaluation", level=2)
        doc.add_paragraph(f"Match Score: {ats.get('match_score', 0)}%")
        assessment = (ats.get("qualification_assessment") or "").strip()
        if assessment:
            doc.add_paragraph(f"Assessment: {clean_report_text(assessment)}")

        strengths = ats.get("strengths") or []
        weaknesses = ats.get("weaknesses") or []
        keywords_matched = ats.get("keywords_matched") or []
        keywords_missing = ats.get("keywords_missing") or []

        if strengths:
            doc.add_paragraph("Strengths:")
            add_bullet_list(doc, strengths)
        if weaknesses:
            doc.add_paragraph("Areas for Improvement:")
            add_bullet_list(doc, weaknesses)
        if keywords_matched:
            doc.add_paragraph("Keywords Matched:")
            doc.add_paragraph(clean_report_text(", ".join(str(k) for k in keywords_matched)))
        if keywords_missing:
            doc.add_paragraph("Keywords Missing:")
            doc.add_paragraph(clean_report_text(", ".join(str(k) for k in keywords_missing)))

        # Interview Q/A
        doc.add_heading("Interview Questions, Answers, and Feedback", level=2)
        qas = request.interview_questions or []
        if qas:
            for idx, qa in enumerate(qas, start=1):
                q_text = (qa.get("question") or "").strip()
                a_text = (qa.get("answer") or "").strip()
                f_text = (qa.get("feedback") or "").strip()
                ai_detected, ai_reasons = detect_likely_ai_answer(a_text)
                if qa.get("ai_detected"):
                    ai_detected = True
                    ai_reasons = qa.get("ai_detection_reasons") or ai_reasons
                doc.add_paragraph(f"Q{idx}: {clean_report_text(q_text) or '-'}")
                doc.add_paragraph(f"Answer: {clean_report_text(a_text) or '-'}")
                if ai_detected:
                    reason_text = "; ".join(str(reason) for reason in ai_reasons) or "likely AI-generated answer pattern"
                    doc.add_paragraph(f"AI Detection: Likely AI-generated. This answer received 0 credit. Reasons: {clean_report_text(reason_text)}")
                else:
                    doc.add_paragraph("AI Detection: No strong AI-generation indicators detected.")
                doc.add_paragraph(f"Feedback: {clean_report_text(f_text) or '-'}")
                doc.add_paragraph("")
        else:
            doc.add_paragraph("No interview responses recorded.")

        # Summary & Recommendations
        doc.add_heading("Overall Interview Summary & Recommendations", level=2)
        summary_text = (request.interview_summary or "").strip()
        add_clean_paragraphs(doc, summary_text, fallback="No summary provided.")

        # Footer
        doc.add_paragraph("")
        footer_para = doc.add_paragraph("Generated automatically by Yaseen's AI Hiring Tool.")
        footer_para.alignment = WD_ALIGN_PARAGRAPH.CENTER

        # Stream as DOCX
        buffer = io.BytesIO()
        doc.save(buffer)
        buffer.seek(0)

        filename = f"{_safe_filename(request.applicant_name)}_Hiring_Report.docx"
        return StreamingResponse(
            buffer,
            media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            headers={"Content-Disposition": f'attachment; filename=\"{filename}\"'},
        )
    except Exception as e:
        logger.error(f"Error generating summary document: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Error generating document: {e}")


@app.post("/generate_ranking_report")
async def generate_ranking_report(request: RankingReportRequest):
    """
    Generates a DOCX shortlist report containing all applicants for a job,
    ordered from most qualified to least qualified.
    """
    if Document is None:
        raise HTTPException(
            status_code=500,
            detail="python-docx is not installed. Please `pip install python-docx`.",
        )

    def _safe_filename(name: str) -> str:
        name = (name or "Job").strip()
        name = re.sub(r"[^A-Za-z0-9 _-]+", "", name)
        name = re.sub(r"\s+", "_", name).strip("_")
        return name or "Job"

    def _fmt_score(value) -> str:
        try:
            return f"{int(value)}/100"
        except Exception:
            return "-"

    def _fmt_dt(value: str | None) -> str:
        if not value:
            return "-"
        try:
            parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
            return parsed.strftime("%d %b %Y, %H:%M")
        except Exception:
            return value

    try:
        ranked = sorted(
            request.applicants or [],
            key=lambda a: int(a.final_score or 0),
            reverse=True,
        )

        doc = Document()
        doc.add_heading("Ranked Applicants Report", level=1)
        generated_at = _fmt_dt(request.generated_at) if request.generated_at else datetime.now().strftime("%d %b %Y, %H:%M")
        doc.add_paragraph(f"Generated: {generated_at}")
        doc.add_paragraph(f"Job: {request.job_title}")
        doc.add_paragraph(f"Total applicants: {len(ranked)}")

        if not ranked:
            doc.add_paragraph("No applicants have applied for this job yet.")
        else:
            table = doc.add_table(rows=1, cols=8)
            headers = ["Rank", "Candidate", "Email", "Applied", "Completed", "Final", "Resume", "Interview"]
            for idx, header in enumerate(headers):
                table.rows[0].cells[idx].text = header

            for idx, applicant in enumerate(ranked, start=1):
                row = table.add_row().cells
                row[0].text = str(idx)
                row[1].text = applicant.candidate_name or "-"
                row[2].text = applicant.candidate_email or "-"
                row[3].text = _fmt_dt(applicant.applied_at)
                row[4].text = _fmt_dt(applicant.completed_at)
                row[5].text = _fmt_score(applicant.final_score)
                row[6].text = _fmt_score(applicant.resume_score)
                row[7].text = _fmt_score(applicant.interview_score)

            top = ranked[0]
            doc.add_heading("Conclusion", level=2)
            conclusion = (
                f"The #1 ranked applicant is {top.candidate_name} with a final score of {_fmt_score(top.final_score)}. "
                f"Their resume score is {_fmt_score(top.resume_score)} and their interview score is {_fmt_score(top.interview_score)}."
            )
            assessment = (top.qualification_assessment or "").strip()
            if assessment:
                conclusion += f" Summary: {assessment}"
            elif top.interview_summary:
                conclusion += f" Summary: {top.interview_summary.strip()}"
            doc.add_paragraph(conclusion)

        doc.add_paragraph("")
        footer_para = doc.add_paragraph("Generated automatically by Yaseen's AI Hiring Tool.")
        footer_para.alignment = WD_ALIGN_PARAGRAPH.CENTER

        buffer = io.BytesIO()
        doc.save(buffer)
        buffer.seek(0)

        filename = f"{_safe_filename(request.job_title)}_Ranked_Applicants_Report.docx"
        return StreamingResponse(
            buffer,
            media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            headers={"Content-Disposition": f'attachment; filename="{filename}"'},
        )
    except Exception as e:
        logger.error(f"Error generating ranking report: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Error generating ranking report: {e}")


