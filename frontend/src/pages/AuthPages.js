import React, { useEffect, useRef, useState } from "react";
import { FiAlertCircle, FiAlertTriangle, FiArrowLeft, FiArrowRight, FiCheckCircle } from "react-icons/fi";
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
  const [form, setForm] = useState({ companyName: "", email: "", password: "", website: "" });
  const [touched, setTouched] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [nameTaken, setNameTaken] = useState("");
  const checkSeq = useRef(0);
  // Warn early when a company with this name already has an account (someone may be signing up twice).
  useEffect(() => {
    const name = form.companyName.trim();
    if (name.length < 2) { setNameTaken(""); return undefined; }
    const seq = ++checkSeq.current;
    const timer = setTimeout(() => {
      accountApi.nameCheck(name)
        .then((r) => { if (seq === checkSeq.current) setNameTaken(r?.taken ? name : ""); })
        .catch(() => { if (seq === checkSeq.current) setNameTaken(""); });
    }, 450);
    return () => clearTimeout(timer);
  }, [form.companyName]);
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
      const res = await accountApi.signup({ company_name: form.companyName.trim(), email: form.email.trim(), password: form.password, language: interviewLangFor(lang), website: form.website });
      onSignedIn({ kind: "company", token: res.token, company: res.company, verificationSent: Boolean(res.verificationSent) }, "/hr/welcome");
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
        {nameTaken && nameTaken === form.companyName.trim() && (
          <div className="alert alert-warn compact" role="status">
            <FiAlertTriangle aria-hidden="true" /> <span>{t("A company called {name} already has a Recrify account. If it's yours, sign in instead, or ask its owner to add you to the team.", { name: nameTaken })} <a href="#/login">{t("Sign in")}</a></span>
          </div>
        )}
        <div className="hp-field" aria-hidden="true">
          <label htmlFor="su-website">Website</label>
          <input id="su-website" tabIndex={-1} autoComplete="off" value={form.website} onChange={(e) => setForm((p) => ({ ...p, website: e.target.value }))} />
        </div>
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


// Opened from the confirmation email: #/verify/<token>
export function VerifyEmailPage({ token, signedIn }) {
  const [state, setState] = useState({ busy: true, ok: false, error: "", company: null });
  useEffect(() => {
    let alive = true;
    accountApi.verifyEmail({ token })
      .then((r) => { if (alive) setState({ busy: false, ok: true, error: "", company: r.company }); })
      .catch((e) => { if (alive) setState({ busy: false, ok: false, error: e.message, company: null }); });
    return () => { alive = false; };
  }, [token]);
  return (
    <AuthShell title={state.busy ? t("Confirming your email…") : state.ok ? t("Your email is confirmed") : t("This link didn't work")}>
      {state.busy && <div className="center-block"><Spinner size={24} label={t("Loading…")} /></div>}
      {state.ok && (
        <>
          <div className="alert alert-success compact" role="status"><FiCheckCircle aria-hidden="true" /> {t("Thanks. Your roles now show on the job board and your careers page.")}</div>
          <a className="btn btn-primary btn-block" href={signedIn ? "#/hr" : "#/login"}>{signedIn ? t("Go to your workspace") : t("Sign in")}</a>
        </>
      )}
      {!state.busy && !state.ok && (
        <>
          <div className="alert alert-error compact" role="alert"><FiAlertCircle aria-hidden="true" /> {state.error}</div>
          <p className="small muted">{t("Sign in, and you can send yourself a new confirmation link from the banner at the top of your workspace.")}</p>
          <a className="btn btn-primary btn-block" href={signedIn ? "#/hr" : "#/login"}>{signedIn ? t("Go to your workspace") : t("Sign in")}</a>
        </>
      )}
    </AuthShell>
  );
}

// Opened from a team invite: #/join/<token>
export function JoinTeamPage({ token, onSignedIn }) {
  const [info, setInfo] = useState({ busy: true, error: "", companyName: "", email: "", taken: false });
  const [form, setForm] = useState({ name: "", password: "" });
  const [touched, setTouched] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let alive = true;
    accountApi.readInvite(token)
      .then((r) => { if (alive) setInfo({ busy: false, error: "", companyName: r.companyName, email: r.email, taken: Boolean(r.taken) }); })
      .catch((e) => { if (alive) setInfo({ busy: false, error: e.message, companyName: "", email: "", taken: false }); });
    return () => { alive = false; };
  }, [token]);
  const errors = {
    name: form.name.trim().length < 2 ? t("Enter your name.") : "",
    password: form.password.length >= 8 ? "" : t("Use at least 8 characters."),
  };
  async function submit(e) {
    e.preventDefault();
    setTouched({ name: true, password: true });
    if (errors.name || errors.password) return;
    setBusy(true);
    setError("");
    try {
      const res = await accountApi.acceptInvite({ token, name: form.name.trim(), password: form.password });
      onSignedIn({ kind: "company", token: res.token, company: res.company }, "/hr");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  if (info.busy) return <AuthShell title={t("Opening your invite…")}><div className="center-block"><Spinner size={24} label={t("Loading…")} /></div></AuthShell>;
  if (info.error || info.taken) {
    return (
      <AuthShell title={info.taken ? t("You already have an account") : t("This invite didn't work")}>
        <div className="alert alert-error compact" role="alert"><FiAlertCircle aria-hidden="true" /> {info.taken ? t("This email already has a Recrify account. Sign in with it.") : info.error}</div>
        <a className="btn btn-primary btn-block" href="#/login">{t("Sign in")}</a>
      </AuthShell>
    );
  }
  return (
    <AuthShell title={t("Join {company} on Recrify", { company: info.companyName })} subtitle={t("You'll review candidates with your team. Choose your name and a password to finish.")}>
      <form onSubmit={submit} noValidate>
        <Field label={t("Email")} htmlFor="jn-email">
          <input id="jn-email" className="input ltr" value={info.email} readOnly />
        </Field>
        <Field label={t("Your name")} htmlFor="jn-name" error={touched.name && errors.name}>
          <input id="jn-name" className="input" dir="auto" autoComplete="name" autoFocus value={form.name}
            onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} onBlur={() => setTouched((x) => ({ ...x, name: true }))} />
        </Field>
        <Field label={t("Password")} htmlFor="jn-password" hint={t("At least 8 characters.")} error={touched.password && errors.password}>
          <input id="jn-password" className="input ltr" type="password" autoComplete="new-password" value={form.password}
            onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))} onBlur={() => setTouched((x) => ({ ...x, password: true }))} />
        </Field>
        {error && <div className="alert alert-error compact" role="alert"><FiAlertCircle aria-hidden="true" /> {error}</div>}
        <button className="btn btn-primary btn-block btn-lg" type="submit" disabled={busy}>
          {busy ? <Spinner /> : <>{t("Join the team")} <FiArrowRight className="flip-rtl" /></>}
        </button>
        <p className="small muted center">
          {t("By joining you agree to the")} <a className="link" href="#/terms" target="_blank" rel="noreferrer">{t("Terms of use")}</a>{" "}
          {t("and the")} <a className="link" href="#/privacy" target="_blank" rel="noreferrer">{t("Privacy policy")}</a>.
        </p>
      </form>
    </AuthShell>
  );
}
