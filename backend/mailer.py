"""Sends Recrify's own emails (for now, password reset links) through Brevo's email API.

Railway's free plans block outgoing SMTP, so email goes over HTTPS instead.
Settings (in the host's environment, never in the code):
  BREVO_API_KEY     the API key from Brevo (Settings > SMTP & API > API keys)
  MAIL_FROM_EMAIL   the sender address you verified in Brevo (Senders, domains & IPs)
  MAIL_FROM_NAME    optional, defaults to "Recrify"
"""
import logging
import os

import httpx

log = logging.getLogger("recrify.mailer")

BREVO_URL = os.getenv("BREVO_API_URL", "https://api.brevo.com/v3/smtp/email")


def _key():
    return (os.getenv("BREVO_API_KEY") or "").strip().strip("\"'`")


def _sender():
    return (os.getenv("MAIL_FROM_EMAIL") or "").strip().strip("\"'`")


def configured() -> bool:
    return bool(_key()) and "@" in _sender()


def send(to: str, subject: str, html: str, text: str) -> bool:
    """Returns True when Brevo accepted the email."""
    if not configured():
        return False
    body = {
        "sender": {"name": (os.getenv("MAIL_FROM_NAME") or "Recrify").strip() or "Recrify", "email": _sender()},
        "to": [{"email": to}],
        "subject": subject,
        "htmlContent": html,
        "textContent": text,
    }
    try:
        r = httpx.post(BREVO_URL, json=body, headers={"api-key": _key(), "accept": "application/json"}, timeout=15)
        if r.status_code >= 300:
            log.warning("Brevo refused the email: %s %s", r.status_code, r.text[:300])
            return False
        return True
    except Exception as e:  # network trouble: report it, never crash the request
        log.warning("Could not reach Brevo: %s", e)
        return False
