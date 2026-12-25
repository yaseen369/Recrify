"""Recrify's emails to companies and applicants, in English or Arabic.

Every email goes through mailer.send (Brevo). When email isn't set up, nothing is sent and
the caller decides what to do instead (for example, show the invite link to copy).
"""
import logging

import mailer

log = logging.getLogger("recrify.notify")

BRAND = "#b45309"


def _esc(s):
    return str(s).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace('"', "&quot;")


def _wrap(paragraphs, button=None, ar=False):
    """paragraphs: plain-text lines (escaped here); button: (label, url)."""
    d = ' dir="rtl"' if ar else ""
    parts = [f'<div{d} style="font-family:Arial,sans-serif;line-height:1.6;color:#1f2937">']
    for p in paragraphs:
        parts.append(f"<p>{_esc(p)}</p>")
    if button:
        parts.append(f'<p><a href="{_esc(button[1])}" style="background:{BRAND};color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none">{_esc(button[0])}</a></p>')
    parts.append("<p>Recrify</p></div>")
    return "".join(parts)


def _text(paragraphs, link=None):
    body = "\n\n".join(paragraphs)
    if link:
        body += f"\n\n{link}"
    return body + "\n\nRecrify"


def _send(to, subject, paragraphs, button=None, ar=False):
    if not to or to.endswith("@no-email.invalid"):
        return False
    return mailer.send(to, subject, _wrap(paragraphs, button, ar), _text(paragraphs, button[1] if button else None))


def is_ar(lang):
    return (lang or "").lower().startswith("ar")


# ---------- to companies ----------

def verify_email(to, company_name, link, lang):
    if is_ar(lang):
        return _send(to, "أكّد بريدك الإلكتروني في Recrify", [
            "مرحباً،",
            f"أنشأت حساب {company_name} في Recrify. أكّد أن هذا بريدك لتظهر وظائفك للمتقدمين.",
            "ينتهي الرابط بعد 3 أيام. إذا لم تنشئ هذا الحساب فتجاهل هذه الرسالة.",
        ], ("تأكيد البريد الإلكتروني", link), ar=True)
    return _send(to, "Confirm your email for Recrify", [
        "Hello,",
        f"You created an account for {company_name} on Recrify. Confirm this is your email so your roles go live for applicants.",
        "The link expires in 3 days. If you didn't create this account, ignore this email.",
    ], ("Confirm my email", link))


def team_invite(to, company_name, inviter, link, lang):
    if is_ar(lang):
        return _send(to, f"دعوة للانضمام إلى {company_name} في Recrify", [
            "مرحباً،",
            f"دعاك {inviter} لمراجعة المرشحين مع فريق {company_name} في Recrify.",
            "افتح الرابط لتختار اسمك وكلمة مرورك. ينتهي الرابط بعد 7 أيام.",
        ], ("قبول الدعوة", link), ar=True)
    return _send(to, f"Join {company_name} on Recrify", [
        "Hello,",
        f"{inviter} invited you to review candidates with the {company_name} team on Recrify.",
        "Open the link to choose your name and password. It expires in 7 days.",
    ], ("Accept the invite", link))


# ---------- to applicants ----------

def application_received(to, name, job_title, company_name, code, status_link, lang):
    if is_ar(lang):
        return _send(to, f"استلمنا طلبك لوظيفة {job_title}", [
            f"مرحباً {name}،",
            f"شكراً لتقديمك على وظيفة {job_title} لدى {company_name}. وصل طلبك وسيراجعه فريق الشركة.",
            f"رمزك المرجعي: {code}. يمكنك متابعة حالة طلبك في أي وقت من الرابط أدناه.",
        ], ("متابعة طلبي", status_link), ar=True)
    return _send(to, f"We received your application for {job_title}", [
        f"Hello {name},",
        f"Thank you for applying for {job_title} at {company_name}. Your application arrived and the team will review it.",
        f"Your reference is {code}. You can check where it stands at any time with the link below.",
    ], ("Check my application", status_link))


# What the applicant hears at each stage. "new" sends nothing.
_STAGE_EN = {
    "shortlisted": ("Your application for {job} moved forward",
                    "Good news: {company} has shortlisted your application for {job}. They'll be in touch about next steps."),
    "interview": ("Interview stage for {job}",
                  "{company} would like to move you to the interview stage for {job}. Expect a message from them soon with the details."),
    "offer": ("An update on {job}",
              "{company} is preparing an offer for you for {job}. They'll contact you directly with the details."),
    "hired": ("Welcome aboard: {job}",
              "Congratulations! {company} has marked you as hired for {job}. They'll contact you about what happens next."),
    "rejected": ("An update on your application for {job}",
                 "Thank you for your interest in {job} at {company}. After reviewing the applications, they've decided not to move forward with yours this time. We wish you the best in your search."),
}
_STAGE_AR = {
    "shortlisted": ("تقدّم طلبك لوظيفة {job}",
                    "أخبار سارة: أضافت {company} طلبك لوظيفة {job} إلى القائمة المختصرة، وستتواصل معك بشأن الخطوات التالية."),
    "interview": ("مرحلة المقابلة لوظيفة {job}",
                  "تودّ {company} نقلك إلى مرحلة المقابلة لوظيفة {job}. ستصلك رسالة منها قريباً بالتفاصيل."),
    "offer": ("تحديث بشأن وظيفة {job}",
              "تُعدّ {company} عرضاً وظيفياً لك لوظيفة {job}، وستتواصل معك مباشرة بالتفاصيل."),
    "hired": ("مرحباً بك في الفريق: {job}",
              "تهانينا! سجّلتك {company} موظفاً في وظيفة {job}، وستتواصل معك بشأن الخطوات التالية."),
    "rejected": ("تحديث بشأن طلبك لوظيفة {job}",
                 "شكراً لاهتمامك بوظيفة {job} لدى {company}. بعد مراجعة الطلبات قررت الشركة عدم المضي في طلبك هذه المرة. نتمنى لك التوفيق في بحثك."),
}


def stage_changed(to, name, job_title, company_name, stage, status_link, lang):
    ar = is_ar(lang)
    table = _STAGE_AR if ar else _STAGE_EN
    if stage not in table:
        return False
    subject, line = table[stage]
    subject = subject.format(job=job_title, company=company_name)
    line = line.format(job=job_title, company=company_name)
    hello = f"مرحباً {name}،" if ar else f"Hello {name},"
    button = ("متابعة طلبي", status_link) if ar else ("Check my application", status_link)
    return _send(to, subject, [hello, line], button, ar=ar)


# ---------- to the site owner ----------

def problem_alert(to, where, message, count):
    return _send(to, f"Recrify problem: {where}"[:150], [
        f"Something went wrong on the Recrify server at {where}.",
        f"It has happened {count} time(s) so far. Details: {message[:1500]}",
        "You'll get at most one email for the same problem every 15 minutes. The admin page lists all of them.",
    ])
