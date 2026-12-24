import React, { useCallback, useEffect, useState } from "react";
import { FiAlertCircle, FiLock, FiLogOut, FiRefreshCw } from "react-icons/fi";
import MessageInbox from "../components/MessageInbox";
import { PublicLayout } from "../components/SiteLayout";
import { Field, Spinner } from "../components/ui";
import { adminApi } from "../lib/api";
import { t } from "../lib/i18n";

const SS_KEY = "recrify_admin_key";

// Recrify's own inbox for messages sent to the Recrify team. It opens with the ADMIN_TOKEN that
// is set on the server; the key is kept in this browser tab only.
export default function AdminPage() {
  const [key, setKey] = useState(() => { try { return sessionStorage.getItem(SS_KEY) || ""; } catch { return ""; } });
  const [input, setInput] = useState("");
  const [state, setState] = useState({ loading: false, error: "", messages: null });
  const [busyId, setBusyId] = useState("");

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
            <h1>{t("Recrify inbox")}</h1>
            <p className="muted small">{t("Messages, complaints and feedback sent to the Recrify team.")}</p>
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
          <MessageInbox messages={state.messages} onStatus={onStatus} onDelete={onDelete} busyId={busyId} emptyText={t("Messages sent from the Contact page appear here.")} />
        )}
      </div>
    </PublicLayout>
  );
}
