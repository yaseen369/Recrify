import React, { useState } from "react";
import { FiAlertCircle, FiArrowLeft, FiArrowRight } from "react-icons/fi";
import { Field, Logo, Spinner } from "../components/ui";
import { BackButton } from "../components/BackButton";
import { LanguageSwitch } from "../components/SiteLayout";
import { accountApi } from "../lib/api";
import { interviewLangFor, t, useI18n } from "../lib/i18n";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function AuthShell({ title, subtitle, children, footer }) {
  return (
    <div className="auth-shell">
      <div className="auth-top"><BackButton fallback="/" /><LanguageSwitch /></div>
      <div className="auth-card card">
        <Logo />
        <h1>{title}</h1>
        {subtitle && <p className="muted">{subtitle}</p>}
        {children}
        {footer}
      </div>
      <nav className="auth-links small" aria-label={t("More from Recrify")}>
        <a href="#/help">{t("Help")}</a>
        <a href="#/contact">{t("Contact us")}</a>
        <a href="#/privacy">{t("Privacy policy")}</a>
        <a href="#/terms">{t("Terms of use")}</a>
      </nav>
    </div>
  );
}

export function SignupPage({ onSignedIn, onTryDemo }) {
  const { lang } = useI18n();
  const [form, setForm] = useState({ companyName: "", email: "", password: "" });
  const [touched, setTouched] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const errors = {
    companyName: form.companyName.trim().length < 2 ? t("Enter your company's name.") : "",
    email: EMAIL_RE.test(form.email.trim()) ? "" : t("Enter a valid work email."),
    password: form.password.length >= 8 ? "" : t("Use at least 8 characters."),
  };

  async function submit(e) {
    e.preventDefault();
    setTouched({ companyName: true, email: true, password: true });
    if (errors.companyName || errors.email || errors.password) return;
    setBusy(true);
    setError("");
    try {
      const res = await accountApi.signup({ company_name: form.companyName.trim(), email: form.email.trim(), password: form.password, language: interviewLangFor(lang) });
      onSignedIn({ kind: "company", token: res.token, company: res.company }, "/hr/welcome");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell
      title={t("Create your company account")}
      subtitle={t("Free to start. Post a role and share your careers page in minutes.")}
      footer={(
        <>
          <p className="center small">{t("Already have an account?")} <a href="#/login">{t("Sign in")}</a></p>
          <div className="sample-account">
            <span className="muted small">{t("Just looking?")}</span>
            <button type="button" className="link-btn" onClick={onTryDemo}>{t("Explore the demo workspace")}</button>
          </div>
        </>
      )}
    >
      <form onSubmit={submit} noValidate>
        <Field label={t("Company name")} htmlFor="su-company" error={touched.companyName && errors.companyName}>
          <input id="su-company" className="input" dir="auto" autoComplete="organization" autoFocus value={form.companyName}
            onChange={(e) => setForm((p) => ({ ...p, companyName: e.target.value }))} onBlur={() => setTouched((x) => ({ ...x, companyName: true }))} />
        </Field>
        <Field label={t("Work email")} htmlFor="su-email" error={touched.email && errors.email}>
          <input id="su-email" className="input ltr" type="email" autoComplete="email" inputMode="email" value={form.email}
            onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))} onBlur={() => setTouched((x) => ({ ...x, email: true }))} />
        </Field>
        <Field label={t("Password")} htmlFor="su-password" hint={t("At least 8 characters.")} error={touched.password && errors.password}>
          <input id="su-password" className="input ltr" type="password" autoComplete="new-password" value={form.password}
            onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))} onBlur={() => setTouched((x) => ({ ...x, password: true }))} />
        </Field>
        {error && <div className="alert alert-error compact" role="alert"><FiAlertCircle aria-hidden="true" /> {error}</div>}
        <button className="btn btn-primary btn-block btn-lg" type="submit" disabled={busy}>
          {busy ? <Spinner /> : <>{t("Create account")} <FiArrowRight className="flip-rtl" /></>}
        </button>
        <p className="small muted center">
          {t("By creating an account you agree to the")} <a className="link" href="#/terms" target="_blank" rel="noreferrer">{t("Terms of use")}</a>{" "}
          {t("and the")} <a className="link" href="#/privacy" target="_blank" rel="noreferrer">{t("Privacy policy")}</a>.
        </p>
      </form>
    </AuthShell>
  );
}

export function LoginPage({ onSignedIn, onTryDemo, notice }) {
  const [form, setForm] = useState({ email: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e) {
    e.preventDefault();
    if (!form.email.trim() || !form.password) {
      setError(t("Enter your email and password."));
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await accountApi.login({ email: form.email.trim(), password: form.password });
      onSignedIn({ kind: "company", token: res.token, company: res.company }, "/hr");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell
      title={t("Sign in to your hiring workspace")}
      subtitle={t("Manage open roles, review ranked candidates and download reports.")}
      footer={(
        <>
          <p className="center small">{t("New to Recrify?")} <a href="#/signup">{t("Create a company account")}</a></p>
          <div className="sample-account">
            <span className="muted small">{t("Just looking?")}</span>
            <button type="button" className="link-btn" onClick={onTryDemo}>{t("Explore the demo workspace")}</button>
          </div>
          <a className="back-link center" href="#/"><FiArrowLeft className="flip-rtl" /> {t("Back to the home page")}</a>
        </>
      )}
    >
      {notice && <div className="alert alert-neutral compact" role="status">{notice}</div>}
      <form onSubmit={submit} noValidate>
        <Field label={t("Email")} htmlFor="li-email">
          <input id="li-email" className="input ltr" type="email" autoComplete="email" inputMode="email" autoFocus value={form.email}
            onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))} />
        </Field>
        <Field label={t("Password")} htmlFor="li-password" hint={<a className="link" href="#/forgot">{t("Forgot your password?")}</a>}>
          <input id="li-password" className="input ltr" type="password" autoComplete="current-password" value={form.password}
            onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))} />
        </Field>
        {error && <div className="alert alert-error compact" role="alert"><FiAlertCircle aria-hidden="true" /> {error}</div>}
        <button className="btn btn-primary btn-block btn-lg" type="submit" disabled={busy}>
          {busy ? <Spinner /> : <>{t("Sign in")} <FiArrowRight className="flip-rtl" /></>}
        </button>
      </form>
    </AuthShell>
  );
}

export function ForgotPasswordPage() {
  const { lang } = useI18n();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sentTo, setSentTo] = useState("");

  async function submit(e) {
    e.preventDefault();
    const value = email.trim();
    if (!EMAIL_RE.test(value)) {
      setError(t("Enter the email you signed up with."));
      return;
    }
    setBusy(true);
    setError("");
    try {
      await accountApi.forgotPassword({ email: value, language: lang });
      setSentTo(value);
    } catch (err) {
      if (err.status === 503) setError(t("Password reset by email isn't set up yet. Please contact us and we'll help you get back in."));
      else if (err.status === 502) setError(t("We couldn't send the email just now. Please try again in a few minutes."));
      else setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell
      title={t("Reset your password")}
      subtitle={sentTo ? "" : t("Enter the email you signed up with, and we'll send you a link to set a new password.")}
      footer={<a className="back-link center" href="#/login"><FiArrowLeft className="flip-rtl" /> {t("Back to sign in")}</a>}
    >
      {sentTo ? (
        <div className="alert alert-neutral" role="status">
          <p><strong>{t("Check your email")}</strong></p>
          <p>{t("If an account uses {email}, a link to set a new password is on its way. It works once and expires in 30 minutes.", { email: sentTo })}</p>
          <p className="small muted">{t("Nothing after a few minutes? Check your spam folder, or try again.")}</p>
          <button type="button" className="link-btn" onClick={() => setSentTo("")}>{t("Send another link")}</button>
        </div>
      ) : (
        <form onSubmit={submit} noValidate>
          <Field label={t("Email")} htmlFor="fp-email">
            <input id="fp-email" className="input ltr" type="email" autoComplete="email" inputMode="email" autoFocus value={email}
              onChange={(e) => setEmail(e.target.value)} />
          </Field>
          {error && <div className="alert alert-error compact" role="alert"><FiAlertCircle aria-hidden="true" /> {error}</div>}
          <button className="btn btn-primary btn-block btn-lg" type="submit" disabled={busy}>
            {busy ? <Spinner /> : <>{t("Send reset link")} <FiArrowRight className="flip-rtl" /></>}
          </button>
        </form>
      )}
    </AuthShell>
  );
}

export function ResetPasswordPage({ token, onSignedIn }) {
  const [form, setForm] = useState({ password: "", confirm: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [expired, setExpired] = useState(!token);

  async function submit(e) {
    e.preventDefault();
    if (form.password.length < 8) {
      setError(t("Use at least 8 characters."));
      return;
    }
    if (form.password !== form.confirm) {
      setError(t("The two passwords don't match."));
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await accountApi.resetPassword({ token, password: form.password });
      onSignedIn({ kind: "company", token: res.token, company: res.company }, "/hr");
    } catch (err) {
      if (err.status === 400 && /expired|already used/i.test(err.detail || "")) setExpired(true);
      else setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell
      title={t("Set a new password")}
      subtitle={expired ? "" : t("Choose a new password for your company account. You'll be signed in right after.")}
      footer={<a className="back-link center" href="#/login"><FiArrowLeft className="flip-rtl" /> {t("Back to sign in")}</a>}
    >
      {expired ? (
        <div className="alert alert-neutral" role="status">
          <p><strong>{t("This link has expired or was already used")}</strong></p>
          <p>{t("Reset links work once and expire after 30 minutes.")}</p>
          <a className="btn btn-primary" href="#/forgot">{t("Send a new link")}</a>
        </div>
      ) : (
        <form onSubmit={submit} noValidate>
          <Field label={t("New password")} htmlFor="rp-password" hint={t("At least 8 characters.")}>
            <input id="rp-password" className="input ltr" type="password" autoComplete="new-password" autoFocus value={form.password}
              onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))} />
          </Field>
          <Field label={t("Repeat the new password")} htmlFor="rp-confirm">
            <input id="rp-confirm" className="input ltr" type="password" autoComplete="new-password" value={form.confirm}
              onChange={(e) => setForm((p) => ({ ...p, confirm: e.target.value }))} />
          </Field>
          {error && <div className="alert alert-error compact" role="alert"><FiAlertCircle aria-hidden="true" /> {error}</div>}
          <button className="btn btn-primary btn-block btn-lg" type="submit" disabled={busy}>
            {busy ? <Spinner /> : <>{t("Save and sign in")} <FiArrowRight className="flip-rtl" /></>}
          </button>
        </form>
      )}
    </AuthShell>
  );
}
