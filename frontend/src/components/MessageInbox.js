import React, { useState } from "react";
import { FiInbox, FiMail, FiTrash2 } from "react-icons/fi";
import { ConfirmDialog, EmptyState } from "./ui";
import { formatDate } from "../lib/jobs";
import { t } from "../lib/i18n";

const FILTERS = ["all", "new", "in_progress", "resolved"];

export function kindLabel(kind) {
  return { complaint: t("Complaint"), feedback: t("Feedback") }[kind] || t("Question");
}

export function statusLabel(status) {
  return { in_progress: t("In progress"), resolved: t("Resolved") }[status] || t("New");
}

// A list of contact, complaint and feedback messages with filters, status changes and delete.
// Used by a company's workspace and by Recrify's own admin inbox.
export default function MessageInbox({ messages, onStatus, onDelete, busyId, emptyText }) {
  const [filter, setFilter] = useState("all");
  const [toDelete, setToDelete] = useState(null);
  const shown = messages.filter((m) => filter === "all" || m.status === filter);
  const count = (f) => messages.filter((m) => f === "all" || m.status === f).length;
  const label = { all: t("All"), new: t("New"), in_progress: t("In progress"), resolved: t("Resolved") };

  if (!messages.length) {
    return <EmptyState icon={<FiInbox />} title={t("No messages yet")}>{emptyText}</EmptyState>;
  }
  return (
    <div className="stack">
      <div className="filter-tabs" role="tablist" aria-label={t("Filter by status")}>
        {FILTERS.map((f) => (
          <button key={f} type="button" role="tab" aria-selected={filter === f} className={`filter-tab ${filter === f ? "is-active" : ""}`} onClick={() => setFilter(f)}>
            {label[f]} <span className="nav-count">{count(f)}</span>
          </button>
        ))}
      </div>
      {!shown.length && <p className="muted">{t("No messages here.")}</p>}
      {shown.map((m) => (
        <article key={m.id} className={`card inbox-item kind-${m.kind}`}>
          <header className="inbox-head">
            <span className={`badge ${m.kind === "complaint" ? "badge-low" : m.kind === "feedback" ? "badge-strong" : "badge-neutral"}`}>{kindLabel(m.kind)}</span>
            <strong dir="auto">{m.subject || t("(no subject)")}</strong>
            <span className="small muted">{formatDate(m.createdAt)}</span>
          </header>
          <p className="small muted" dir="auto">
            {m.name ? `${m.name} · ` : ""}<a className="link ltr-inline" href={`mailto:${m.email}?subject=${encodeURIComponent(`Re: ${m.subject || "Recrify"}`)}`}>{m.email}</a>
            {m.reference ? ` · ${t("Reference")}: ${m.reference}` : ""}
          </p>
          <p className="pre-wrap" dir="auto">{m.body}</p>
          <div className="inbox-actions">
            <label className="small">
              {t("Status")}{" "}
              <select className="select-sm" value={m.status} disabled={busyId === m.id} onChange={(e) => onStatus(m, e.target.value)}>
                {["new", "in_progress", "resolved"].map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
              </select>
            </label>
            <a className="btn btn-secondary btn-sm" href={`mailto:${m.email}?subject=${encodeURIComponent(`Re: ${m.subject || "Recrify"}`)}`}><FiMail aria-hidden="true" /> {t("Reply by email")}</a>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setToDelete(m)} disabled={busyId === m.id}><FiTrash2 aria-hidden="true" /> {t("Delete")}</button>
          </div>
        </article>
      ))}
      <ConfirmDialog
        open={Boolean(toDelete)}
        title={t("Delete this message?")}
        message={t("It will be removed for good.")}
        confirmLabel={t("Delete")}
        onConfirm={async () => { const m = toDelete; setToDelete(null); await onDelete(m); }}
        onCancel={() => setToDelete(null)}
      />
    </div>
  );
}
