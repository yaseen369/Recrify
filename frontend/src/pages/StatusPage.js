import React, { useEffect, useState } from "react";
import { FiCheckCircle, FiClock, FiSearch, FiXCircle, FiLoader, FiTrash2 } from "react-icons/fi";
import { PublicLayout } from "../components/SiteLayout";
import { ConfirmDialog, Field, Spinner } from "../components/ui";
import { publicApi } from "../lib/api";
import { formatDate } from "../lib/jobs";
import { navigate } from "../lib/router";
import { t } from "../lib/i18n";

const CANDIDATE_STATUS = {
  new: "received", shortlisted: "in_progress", hired: "in_progress", rejected: "closed",
};

// A candidate deletes their own application. They need the email they applied with, so the
// reference alone (which can be shared) isn't enough.
function DeleteMine({ code, onDeleted }) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const confirm = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setError(t("Please enter a valid email address.")); return; }
    setBusy(true); setError("");
    try {
      await publicApi.deleteApplication(code, { email: email.trim() });
      setOpen(false);
      onDeleted();
    } catch (e) {
      setError(e.status === 404 ? t("That email doesn't match this application. Use the email you applied with.") : e.message);
    } finally { setBusy(false); }
  };
  return (
    <div className="delete-mine">
      <button type="button" className="btn btn-ghost btn-sm danger-text" onClick={() => { setEmail(""); setError(""); setOpen(true); }}><FiTrash2 aria-hidden="true" /> {t("Delete my application")}</button>
      <ConfirmDialog
        open={open}
        busy={busy}
        title={t("Delete your application?")}
        message={(
          <span className="stack">
            <span>{t("Your application, resume text, interview answers and scores will be deleted for good, and the company won't see them any more. Enter the email you applied with to confirm.")}</span>
            <input className="input ltr" type="email" aria-label={t("Your email")} placeholder="name@example.com" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
            {error && <span className="field-error" role="alert">{error}</span>}
          </span>
        )}
        confirmLabel={t("Delete my application")}
        onConfirm={confirm}
        onCancel={() => setOpen(false)}
      />
    </div>
  );
}

function StatusView({ data, code, onDeleted }) {
  const steps = [
    { key: "received", label: t("Received"), icon: <FiCheckCircle /> },
    { key: "in_progress", label: t("In review with the team"), icon: <FiLoader /> },
  ];
  const reached = data.status === "received" ? 0 : 1;
  return (
    <div className="card status-card">
      <span className="eyebrow">{data.companyName}</span>
      <h2>{data.jobTitle}</h2>
      <p className="muted small">{t("Submitted {date}", { date: formatDate(data.submittedAt) })}</p>
      {data.status === "closed" ? (
        <div className="alert alert-neutral">
          <FiXCircle aria-hidden="true" />
          <div>
            <strong>{t("This application is closed")}</strong>
            <p className="small">{t("The team has decided to move forward with other candidates for this role. Thank you for your time, and we wish you the best.")}</p>
          </div>
        </div>
      ) : (
        <ol className="status-steps">
          {steps.map((s, i) => (
            <li key={s.key} className={i <= reached ? "is-done" : ""}>
              <span className="status-dot">{i <= reached ? s.icon : <FiClock />}</span>
              <span>{s.label}</span>
            </li>
          ))}
        </ol>
      )}
      {data.status !== "closed" && (
        <p className="muted small">{t("If you're shortlisted, the team will contact you by email or phone.")}</p>
      )}
      <div className="row-actions">
        {data.companySlug && <a className="btn btn-ghost" href={`#/c/${encodeURIComponent(data.companySlug)}`}>{t("See other roles at {company}", { company: data.companyName })}</a>}
        {data.companySlug && <a className="btn btn-ghost" href={`#/contact?company=${encodeURIComponent(data.companySlug)}&ref=${encodeURIComponent(code || "")}`}>{t("Ask {company} about it", { company: data.companyName })}</a>}
      </div>
      {code && !code.startsWith("demo") && <DeleteMine code={code} onDeleted={onDeleted} />}
    </div>
  );
}

export default function StatusPage({ code, demo }) {
  const [input, setInput] = useState(code || "");
  const [inputError, setInputError] = useState("");
  const [again, setAgain] = useState(0);
  const [state, setState] = useState({ loading: false, data: null, error: "" });

  useEffect(() => {
    setInput(code || "");
    if (!code) { setState({ loading: false, data: null, error: "" }); return; }
    if (code.startsWith("demo")) {
      const app = (demo?.applications || []).find((a) => a.publicCode === code);
      const job = app && (demo?.jobs || []).find((j) => j.id === app.jobId);
      setState(app
        ? { loading: false, error: "", data: { status: CANDIDATE_STATUS[app.status] || "received", jobTitle: job?.title || app.jobTitle, companyName: t("Recrify Demo Company"), companySlug: "demo", submittedAt: app.createdAt } }
        : { loading: false, data: null, error: t("We couldn't find an application with this reference.") });
      return;
    }
    let alive = true;
    setState({ loading: true, data: null, error: "" });
    publicApi.status(code)
      .then((data) => { if (alive) setState({ loading: false, data, error: "" }); })
      .catch((e) => { if (alive) setState({ loading: false, data: null, error: e.message }); });
    return () => { alive = false; };
  }, [code, demo, again]);

  return (
    <PublicLayout back="/">
      <div className="container narrow section">
        <div className="apply-head">
          <span className="eyebrow">{t("Application status")}</span>
          <h1>{t("Where does my application stand?")}</h1>
          <p className="muted">{t("Enter the reference you received after applying.")}</p>
        </div>
        <form
          className="card form-card status-form"
          onSubmit={(e) => {
            e.preventDefault();
            const c = input.trim();
            if (!c) { setInputError(t("Enter the reference you received after applying.")); return; }
            setInputError("");
            // Checking the same reference again looks it up again.
            if (c === code) setAgain((n) => n + 1);
            else navigate(`/status/${encodeURIComponent(c)}`);
          }}
        >
          <Field label={t("Application reference")} htmlFor="ref" error={inputError}>
            <div className="inline-input">
              <input id="ref" className="input ltr" value={input} onChange={(e) => { setInput(e.target.value); setInputError(""); }} placeholder="e.g. a1B2c3D4e5F6" autoComplete="off" />
              <button className="btn btn-primary" type="submit"><FiSearch /> {t("Check")}</button>
            </div>
          </Field>
        </form>
        {state.loading && <Spinner label={t("Looking it up…")} />}
        {state.error && <div className="alert alert-error" role="alert"><FiXCircle aria-hidden="true" /><div><strong>{state.error}</strong></div></div>}
        {state.deleted && (
          <div className="card done-card" role="status">
            <FiCheckCircle className="done-icon" aria-hidden="true" />
            <h2>{t("Your application was deleted")}</h2>
            <p>{t("Your resume text, interview answers and scores are gone, and the company can no longer see them.")}</p>
            <div className="center-actions"><a className="btn btn-primary" href="#/jobs">{t("Browse open roles")}</a></div>
          </div>
        )}
        {state.data && <StatusView data={state.data} code={code} onDeleted={() => setState({ loading: false, data: null, error: "", deleted: true })} />}
      </div>
    </PublicLayout>
  );
}
