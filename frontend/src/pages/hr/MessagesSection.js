import React, { useCallback, useEffect, useState } from "react";
import { FiAlertCircle, FiRefreshCw } from "react-icons/fi";
import MessageInbox from "../../components/MessageInbox";
import { Spinner } from "../../components/ui";
import { useToast } from "../../components/Toasts";
import { accountApi } from "../../lib/api";
import { t } from "../../lib/i18n";

// Made-up messages so the demo shows what the inbox looks like. Kept in memory only.
function demoMessages() {
  const day = 24 * 3600 * 1000;
  return [
    { id: "demo_m1", kind: "contact", name: "Huda Al-Shehri", email: "huda.alshehri53@example.com", subject: t("Interview in Arabic"), body: t("Hello, can I take the interview for the sales role in Arabic? Thank you."), reference: "", status: "new", createdAt: new Date(Date.now() - day).toISOString() },
    { id: "demo_m2", kind: "complaint", name: "Omar Bakri", email: "omar.bakri57@example.com", subject: t("No answer yet"), body: t("I applied for the Backend Developer role two weeks ago and haven't heard back. Could you tell me where my application stands?"), reference: "demoA1B2C3", status: "in_progress", createdAt: new Date(Date.now() - 3 * day).toISOString() },
    { id: "demo_m3", kind: "feedback", name: "", email: "sara.k@example.com", subject: t("Easy to apply"), body: t("Applying took ten minutes and the voice questions were clear. Thanks."), reference: "", status: "resolved", createdAt: new Date(Date.now() - 6 * day).toISOString() },
  ];
}

export default function MessagesSection({ session, company }) {
  const toast = useToast();
  const isDemo = session?.kind !== "company";
  const [state, setState] = useState(() => (isDemo ? { loading: false, error: "", messages: demoMessages() } : { loading: true, error: "", messages: [] }));
  const [busyId, setBusyId] = useState("");

  const load = useCallback(async () => {
    if (isDemo) return;
    setState((s) => ({ ...s, loading: true, error: "" }));
    try {
      const res = await accountApi.messages(session.token);
      setState({ loading: false, error: "", messages: res.messages || [] });
    } catch (e) {
      setState((s) => ({ ...s, loading: false, error: e.message }));
    }
  }, [isDemo, session?.token]);
  useEffect(() => { load(); }, [load]);

  const onStatus = async (m, status) => {
    setBusyId(m.id);
    try {
      const updated = isDemo ? { ...m, status } : (await accountApi.updateMessage(session.token, m.id, { status })).message;
      setState((s) => ({ ...s, messages: s.messages.map((x) => (x.id === m.id ? updated : x)) }));
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusyId("");
    }
  };
  const onDelete = async (m) => {
    setBusyId(m.id);
    try {
      if (!isDemo) await accountApi.deleteMessage(session.token, m.id);
      setState((s) => ({ ...s, messages: s.messages.filter((x) => x.id !== m.id) }));
      toast.success(t("Message deleted."));
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusyId("");
    }
  };

  const contactLink = `#/contact?company=${encodeURIComponent(company.slug || "demo")}`;
  return (
    <div className="stack-lg">
      <div className="section-head">
        <div>
          <h2>{t("Messages")}</h2>
          <p className="muted small">{t("Questions, complaints and feedback that people send to your company from your careers page.")}</p>
        </div>
        {!isDemo && <button type="button" className="btn btn-secondary btn-sm" onClick={load} disabled={state.loading}><FiRefreshCw aria-hidden="true" /> {t("Refresh")}</button>}
      </div>
      {isDemo && <p className="small muted">{t("These are sample messages. In your own workspace, real messages appear here.")}</p>}
      {state.loading && !state.messages.length && <Spinner label={t("Loading messages…")} />}
      {state.error && (
        <div className="alert alert-error" role="alert">
          <FiAlertCircle aria-hidden="true" />
          <div><strong>{t("Messages couldn't be loaded.")}</strong><span className="small">{state.error}</span></div>
          <button className="btn btn-secondary btn-sm" onClick={load}><FiRefreshCw /> {t("Try again")}</button>
        </div>
      )}
      {!state.loading && !state.error && (
        <MessageInbox
          messages={state.messages}
          onStatus={onStatus}
          onDelete={onDelete}
          busyId={busyId}
          emptyText={<>{t("When someone writes to your company from your careers page, it appears here.")} <a className="link" href={contactLink} target="_blank" rel="noreferrer">{t("See the form people use")}</a></>}
        />
      )}
    </div>
  );
}
