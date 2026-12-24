import React, { useEffect, useState } from "react";
import { FiCheckCircle, FiClock, FiSearch, FiXCircle, FiLoader } from "react-icons/fi";
import { PublicLayout } from "../components/SiteLayout";
import { Field, Spinner } from "../components/ui";
import { publicApi } from "../lib/api";
import { formatDate } from "../lib/jobs";
import { navigate } from "../lib/router";
import { t } from "../lib/i18n";

const CANDIDATE_STATUS = {
  new: "received", shortlisted: "in_progress", hired: "in_progress", rejected: "closed",
};

function StatusView({ data, code }) {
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
        {state.data && <StatusView data={state.data} code={code} />}
      </div>
    </PublicLayout>
  );
}
