"""Passwords, signed tokens and simple rate limits (standard library only)."""
import base64
import hashlib
import hmac
import json
import logging
import os
import secrets
import threading
import time
from collections import deque

from dotenv import load_dotenv

load_dotenv()

logger = logging.getLogger(__name__)

_PBKDF2_ROUNDS = 240_000


def _clean(value):
    v = (value or "").strip().strip("\"'`")
    if v.startswith("AUTH_SECRET="):
        v = v.split("=", 1)[1].strip()
    return v


_SECRET = _clean(os.getenv("AUTH_SECRET"))
AUTH_SECRET_SET = len(_SECRET) >= 16
if not AUTH_SECRET_SET:
    # Without a fixed secret, sign-ins and half-finished applications stop working
    # whenever the server restarts. Fine for local runs; set AUTH_SECRET in production.
    _SECRET = secrets.token_urlsafe(48)
    logger.warning("AUTH_SECRET is not set (or shorter than 16 characters); using a temporary one.")
_KEY = hashlib.sha256(_SECRET.encode()).digest()


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, _PBKDF2_ROUNDS)
    return f"pbkdf2_sha256${_PBKDF2_ROUNDS}${base64.b64encode(salt).decode()}${base64.b64encode(digest).decode()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        algo, rounds, salt_b64, digest_b64 = stored.split("$")
        if algo != "pbkdf2_sha256":
            return False
        digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), base64.b64decode(salt_b64), int(rounds))
        return hmac.compare_digest(digest, base64.b64decode(digest_b64))
    except Exception:
        return False


def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode().rstrip("=")


def _unb64(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def sign(kind: str, payload: dict, ttl_seconds: int) -> str:
    body = {"k": kind, "exp": int(time.time()) + int(ttl_seconds), "d": payload}
    raw = _b64(json.dumps(body, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))
    sig = _b64(hmac.new(_KEY, raw.encode(), hashlib.sha256).digest())
    return f"{raw}.{sig}"


def unsign(kind: str, token: str):
    """Returns the payload, or None when the token is forged, of another kind or expired."""
    try:
        raw, sig = str(token).split(".", 1)
        expected = _b64(hmac.new(_KEY, raw.encode(), hashlib.sha256).digest())
        if not hmac.compare_digest(sig, expected):
            return None
        body = json.loads(_unb64(raw).decode("utf-8"))
        if body.get("k") != kind or int(body.get("exp", 0)) < time.time():
            return None
        return body.get("d")
    except Exception:
        return None


class RateLimiter:
    """Allows at most `limit` events per `window` seconds for each key (kept in memory)."""

    def __init__(self, limit: int, window: float):
        self.limit = limit
        self.window = window
        self._hits = {}
        self._lock = threading.Lock()

    def allow(self, key: str) -> bool:
        t = time.monotonic()
        with self._lock:
            q = self._hits.setdefault(key, deque())
            while q and q[0] <= t - self.window:
                q.popleft()
            if len(q) >= self.limit:
                return False
            q.append(t)
            if len(self._hits) > 20_000:  # keep memory bounded
                for k in list(self._hits)[:5_000]:
                    if not self._hits[k]:
                        del self._hits[k]
            return True

    def blocked(self, key: str) -> bool:
        """True when `key` has used up its allowance, without counting a new event."""
        t = time.monotonic()
        with self._lock:
            q = self._hits.get(key)
            while q and q[0] <= t - self.window:
                q.popleft()
            return bool(q) and len(q) >= self.limit

    def retry_after(self, key: str) -> int:
        with self._lock:
            q = self._hits.get(key)
            if not q:
                return 0
            return max(1, int(self.window - (time.monotonic() - q[0])) + 1)

    def reset(self):
        with self._lock:
            self._hits.clear()


def client_ip(request_or_ws) -> str:
    headers = getattr(request_or_ws, "headers", {}) or {}
    real = (headers.get("x-real-ip") or "").strip()
    if real:
        return real
    # The hosting proxy adds the address it saw at the end; earlier entries can be faked.
    fwd = headers.get("x-forwarded-for") or ""
    if fwd:
        return fwd.split(",")[-1].strip()
    client = getattr(request_or_ws, "client", None)
    return getattr(client, "host", "") or "unknown"
