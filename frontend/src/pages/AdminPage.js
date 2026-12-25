import React, { useCallback, useEffect, useState } from "react";
import { FiActivity, FiAlertCircle, FiAlertTriangle, FiInbox, FiLock, FiLogOut, FiRefreshCw, FiTrash2 } from "react-icons/fi";
import MessageInbox from "../components/MessageInbox";
import { PublicLayout } from "../components/SiteLayout";
import { Field, Spinner } from "../components/ui";
import { adminApi } from "../lib/api";
import { t } from "../lib/i18n";
import { formatDate } from "../lib/jobs";

const SS_KEY = "recrify_admin_key";

// Recrify's own inbox for messages sent to the Recrify team. It opens with the ADMIN_TOKEN that
// is set on the server; the key is kept in this browser tab only.
const USAGE_KINDS = [
  ["ai_calls", "AI requests"],
  ["cvs_scored", "CVs scored"],
  ["interviews", "Interviews started"],
  ["applications", "Applications sent"],
];

function ProblemsPanel({ adminKey }) {
  const [state, setState] = useState({ loading: true, error: "", problems: [], alertsTo: false, emailReady: false });
  const [clearing, setClearing] = useState(false);
  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: "" }));
    try {
      const r = await adminApi.problems(adminKey);
      setState({ loading: false, error: "", problems: r.problems || [], alertsTo: Boolean(r.alertsTo), emailReady: Boolean(r.emailReady) });
    } catch (e) {
      setState((s) => ({ ...s, loading: false, error: e.message }));
    }
  }, [adminKey]);
  useEffect(() => { load(); }, [load]);
  async function clear() {
    setClearing(true);
    try { await adminApi.clearProblems(adminKey); await load(); } catch (e) { setState((s) => ({ ...s, error: e.message })); } finally { setClearing(false); }
  }
  return (
    <div className="stack">
      <div className={`alert ${state.alertsTo && state.emailReady ? "alert-success" : "alert-warn"} compact`} role="status">
        {state.alertsTo && state.emailReady ? t("Error alerts are on: the first time a new problem happens, an email goes to the ALERT_EMAIL address set on the server.")
          : !state.alertsTo ? t("Error alerts are off. To get an email when something breaks, add ALERT_EMAIL (your email) in the server's settings on Railway.")
          : t("Error alerts are waiting for email to be set up (BREVO_API_KEY and MAIL_FROM_EMAIL on Railway). Problems are still listed here.")}
      </div>
      <div className="row-actions">
        <button type="button" className="btn btn-secondary btn-sm" onClick={load} disabled={state.loading}><FiRefreshCw aria-hidden="true" /> {t("Refresh")}</button>
        <button type="button" className="btn btn-ghost btn-sm danger-text" onClick={clear} disabled={clearing || !state.problems.length}><FiTrash2 aria-hidden="true" /> {t("Clear the list")}</button>
      </div>
      {state.error && <div className="alert alert-error compact" role="alert"><FiAlertCircle aria-hidden="true" /> {state.error}</div>}
      {state.loading ? <Spinner size={22} label={t("Loading…")} /> : state.problems.length === 0 ? (
        <p className="muted">{t("No problems recorded. Server errors and errors people hit on the site show up here.")}</p>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>{t("Where")}</th><th>{t("What happened")}</th><th>{t("Times")}</th><th>{t("Last seen")}</th></tr></thead>
            <tbody>
              {state.problems.map((p) => (
                <tr key={p.id}><td className="small ltr-inline">{p.where}</td><td className="small ltr-inline problem-msg">{p.message}</td><td>{p.count}</td><td className="small muted">{formatDate(p.lastAt)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function UsagePanel({ adminKey }) {
  const [state, setState] = useState({ loading: true, error: "", usage: {}, limit: 0 });
  useEffect(() => {
    let alive = true;
    adminApi.usage(adminKey)
      .then((r) => { if (alive) setState({ loading: false, error: "", usage: r.usage || {}, limit: r.aiDailyLimit || 0 }); })
      .catch((e) => { if (alive) setState({ loading: false, error: e.message, usage: {}, limit: 0 }); });
    return () => { alive = false; };
  }, [adminKey]);
  const ai = state.usage.ai_calls || { today: 0 };
  return (
    <div className="stack">
      {state.error && <div className="alert alert-error compact" role="alert"><FiAlertCircle aria-hidden="true" /> {state.error}</div>}
      {state.loading ? <Spinner size={22} label={t("Loading…")} /> : (
        <>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>{t("What")}</th><th>{t("Today")}</th><th>{t("Last 7 days")}</th><th>{t("Last 31 days")}</th></tr></thead>
              <tbody>
                {USAGE_KINDS.map(([k, label]) => {
                  const u = state.usage[k] || { today: 0, week: 0, month: 0 };
                  return <tr key={k}><td>{t(label)}</td><td>{u.today}</td><td>{u.week}</td><td>{u.month}</td></tr>;
                })}
              </tbody>
            </table>
          </div>
          <p className="small muted">{t("Days are counted in UTC. AI requests today: {n} of the daily limit of {limit}. Past the limit, the AI pauses until tomorrow so a flood of requests can't run up a bill.", { n: ai.today, limit: state.limit })}</p>
        </>
      )}
      <section className="panel stack usage-note">
        <h3>{t("About Railway's plans")}</h3>
        <p className="small">{t("New Railway accounts get a one-time $5 credit for 30 days. After that, the Free plan gives $5 of usage each month, with each service limited to 1 vCPU and 0.5 GB of memory. When the month's credit runs out, the server stops until the next month, and the site can't score CVs or run interviews until then.")}</p>
        <p className="small">{t("The Hobby plan costs $5 a month and includes $5 of usage; anything above that is billed on top. Memory is the main cost: about $10 per GB for a whole month.")}</p>
        <p className="small muted">{t("Railway's own Usage page shows the exact amount used and what's left. This page never changes your plan. Figures from Railway's pricing pages, checked 25 December 2026.")}</p>
      </section>
    </div>
  );
}

export default function AdminPage() {
  const [key, setKey] = useState(() => { try { return sessionStorage.getItem(SS_KEY) || ""; } catch { return ""; } });
  const [input, setInput] = useState("");
  const [state, setState] = useState({ loading: false, error: "", messages: null });
  const [busyId, setBusyId] = useState("");
  const [tab, setTab] = useState("inbox");

  const load = useCallback(async (k) => {
    if (!k) return;
    setState((s) => ({ ...s, loading: true, error: "" }));
    try {
      const res = await adminApi.messages(k);
      try { sessionStorage.setItem(SS_KEY, k); } catch {}
      setKey(k);
      setState({ loading: false, error: "", messages: res.messages || [] });
    } catch (e) {
      if (e.status === 401) { try { sessionStorage.removeItem(SS_KEY); } catch {} setKey(""); }
      setState({ loading: false, error: e.message, messages: null });
    }
  }, []);
  useEffect(() => { if (key) load(key); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const signOut = () => { try { sessionStorage.removeItem(SS_KEY); } catch {} setKey(""); setInput(""); setState({ loading: false, error: "", messages: null }); };
  const onStatus = async (m, status) => {
    setBusyId(m.id);
    try {
      const res = await adminApi.updateMessage(key, m.id, { status });
      setState((s) => ({ ...s, messages: s.messages.map((x) => (x.id === m.id ? res.message : x)) }));
    } catch (e) {
      setState((s) => ({ ...s, error: e.message }));
    } finally { setBusyId(""); }
  };
  const onDelete = async (m) => {
    setBusyId(m.id);
    try {
      await adminApi.deleteMessage(key, m.id);
      setState((s) => ({ ...s, messages: s.messages.filter((x) => x.id !== m.id) }));
    } catch (e) {
      setState((s) => ({ ...s, error: e.message }));
    } finally { setBusyId(""); }
  };

  return (
    <PublicLayout back="/">
      <div className="container section">
        <div className="section-head">
          <div>
            <h1>{t("Recrify admin")}</h1>
            <p className="muted small">{t("Messages sent to the Recrify team, problems on the site, and how much it's being used.")}</p>
          </div>
          {state.messages && (
            <div className="row-actions">
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => load(key)} disabled={state.loading}><FiRefreshCw aria-hidden="true" /> {t("Refresh")}</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={signOut}><FiLogOut aria-hidden="true" /> {t("Lock")}</button>
            </div>
          )}
        </div>
        {state.error && <div className="alert alert-error" role="alert"><FiAlertCircle aria-hidden="true" /><div><strong>{state.error}</strong></div></div>}
        {!state.messages && (
          <form className="card form-card narrow-card" onSubmit={(e) => { e.preventDefault(); if (input.trim()) load(input.trim()); }}>
            <Field label={t("Admin key")} htmlFor="admin-key" hint={t("The ADMIN_TOKEN value set on the server.")}>
              <input id="admin-key" className="input ltr" type="password" value={input} onChange={(e) => setInput(e.target.value)} autoComplete="current-password" />
            </Field>
            <div className="form-actions">
              <button type="submit" className="btn btn-primary" disabled={state.loading || !input.trim()}>
                {state.loading ? <Spinner size={16} /> : <FiLock aria-hidden="true" />} {t("Open inbox")}
              </button>
            </div>
          </form>
        )}
        {state.messages && (
          <div className="filter-tabs admin-tabs" role="tablist" aria-label={t("Admin sections")}>
            <button role="tab" aria-selected={tab === "inbox"} className={`filter-tab ${tab === "inbox" ? "is-active" : ""}`} onClick={() => setTab("inbox")}><FiInbox aria-hidden="true" /> {t("Inbox")}</button>
            <button role="tab" aria-selected={tab === "problems"} className={`filter-tab ${tab === "problems" ? "is-active" : ""}`} onClick={() => setTab("problems")}><FiAlertTriangle aria-hidden="true" /> {t("Problems")}</button>
            <button role="tab" aria-selected={tab === "usage"} className={`filter-tab ${tab === "usage" ? "is-active" : ""}`} onClick={() => setTab("usage")}><FiActivity aria-hidden="true" /> {t("Usage")}</button>
          </div>
        )}
        {state.messages && tab === "problems" && <ProblemsPanel adminKey={key} />}
        {state.messages && tab === "usage" && <UsagePanel adminKey={key} />}
        {state.messages && tab === "inbox" && (
          <MessageInbox messages={state.messages} onStatus={onStatus} onDelete={onDelete} busyId={busyId} emptyText={t("Messages sent from the Contact page appear here.")} />
        )}
      </div>
    </PublicLayout>
  );
}
