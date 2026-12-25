import React, { useEffect, useRef } from "react";
import { FiCheck, FiCopy, FiX } from "react-icons/fi";
import { scoreTier } from "../lib/jobs";
import { t } from "../lib/i18n";

// "Recrify" at the top left always goes back to the main page.
export function Logo({ subtitle }) {
  return (
    <a className="logo" href="#/" aria-label={t("Recrify home")}>
      <span className="logo-mark" aria-hidden="true">
        <svg viewBox="0 0 32 32" width="32" height="32">
          <rect width="32" height="32" rx="9" fill="currentColor" />
          <path d="M10 22V10h6.2c2.7 0 4.5 1.6 4.5 4 0 1.8-1 3.1-2.6 3.7L21.5 22h-3.2l-3-4h-2.4v4H10zm2.9-6.6h3.1c1.1 0 1.8-.6 1.8-1.5s-.7-1.5-1.8-1.5h-3.1v3z" fill="#fff" />
        </svg>
      </span>
      <span className="logo-text">
        Recrify
        {subtitle && <small>{subtitle}</small>}
      </span>
    </a>
  );
}

export function Spinner({ size = 18, label }) {
  return (
    <span className="spinner-wrap" role={label ? "status" : undefined}>
      <span className="spinner" style={{ width: size, height: size }} aria-hidden="true" />
      {label && <span>{label}</span>}
    </span>
  );
}

export function Modal({ open, onClose, title, description, children, footer, size = "md", labelledBy }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === "Escape") onClose?.(); };
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onClose]);
  if (!open) return null;
  const titleId = labelledBy || "modal-title";
  return (
    <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
      <div className={`modal modal-${size}`} role="dialog" aria-modal="true" aria-labelledby={titleId} ref={ref}>
        <div className="modal-head">
          <div>
            <h2 id={titleId}>{title}</h2>
            {description && <p className="muted">{description}</p>}
          </div>
          <button className="icon-btn" aria-label={t("Close")} onClick={onClose}><FiX /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function ConfirmDialog({ open, title, message, confirmLabel, tone = "danger", onConfirm, onCancel, busy = false }) {
  return (
    <Modal
      open={open}
      onClose={onCancel}
      title={title}
      size="sm"
      labelledBy="confirm-title"
      footer={(
        <>
          <button className="btn btn-ghost" onClick={onCancel} disabled={busy}>{t("Cancel")}</button>
          <button className={`btn ${tone === "danger" ? "btn-danger" : "btn-primary"}`} onClick={onConfirm} disabled={busy}>{busy ? <Spinner /> : (confirmLabel || t("Confirm"))}</button>
        </>
      )}
    >
      <p>{message}</p>
    </Modal>
  );
}

export function Drawer({ open, onClose, title, children, footer }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === "Escape") onClose?.(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="overlay overlay-drawer" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
      <aside className="drawer" role="dialog" aria-modal="true" aria-label={title}>
        <div className="drawer-head">
          <h2>{title}</h2>
          <button className="icon-btn" aria-label={t("Close")} onClick={onClose}><FiX /></button>
        </div>
        <div className="drawer-body">{children}</div>
        {footer && <div className="drawer-foot">{footer}</div>}
      </aside>
    </div>
  );
}

export function ScoreRing({ score, size = 64, label }) {
  const s = Math.max(0, Math.min(100, Math.round(Number(score) || 0)));
  const tier = scoreTier(s);
  const r = 15.9155;
  return (
    <div className={`score-ring tier-${tier.key}`} style={{ width: size, height: size }} aria-label={t("{label} {score} out of 100", { label: label || t("Score"), score: s })} role="img">
      <svg viewBox="0 0 36 36">
        <circle className="ring-bg" cx="18" cy="18" r={r} />
        <circle className="ring-fg" cx="18" cy="18" r={r} strokeDasharray={`${s} ${100 - s}`} strokeDashoffset="25" />
      </svg>
      <span style={{ fontSize: Math.round(size * 0.3) }}>{s}</span>
    </div>
  );
}

export function ScoreBar({ score, label }) {
  const s = Math.max(0, Math.min(100, Math.round(Number(score) || 0)));
  const tier = scoreTier(s);
  return (
    <div className="score-bar-wrap">
      {label && <span className="score-bar-label">{label}</span>}
      <div className={`score-bar tier-${tier.key}`} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={s} aria-label={label || t("Score")}>
        <span style={{ width: `${s}%` }} />
      </div>
      <span className="score-bar-value">{s}</span>
    </div>
  );
}

export function TierBadge({ score }) {
  const tier = scoreTier(score);
  return <span className={`badge badge-${tier.key}`}>{tier.label}</span>;
}

export function EmptyState({ icon, title, children, action }) {
  return (
    <div className="empty">
      {icon && <div className="empty-icon">{icon}</div>}
      <h3>{title}</h3>
      {children && <p className="muted">{children}</p>}
      {action}
    </div>
  );
}

export function Stepper({ steps, current }) {
  return (
    <ol className="stepper" aria-label={t("Application progress")}>
      {steps.map((label, idx) => {
        const state = idx < current ? "done" : idx === current ? "current" : "todo";
        return (
          <li key={label} className={`step step-${state}`} aria-current={state === "current" ? "step" : undefined}>
            <span className="step-dot">{state === "done" ? <FiCheck /> : idx + 1}</span>
            <span className="step-label">{label}</span>
          </li>
        );
      })}
    </ol>
  );
}

export function Field({ label, htmlFor, hint, error, children, optional }) {
  return (
    <div className={`field ${error ? "has-error" : ""}`}>
      {label && (
        <label htmlFor={htmlFor}>
          {label}
          {optional && <span className="optional"> {t("(optional)")}</span>}
        </label>
      )}
      {children}
      {error ? <div className="field-error" role="alert">{error}</div> : hint ? <div className="field-hint">{hint}</div> : null}
    </div>
  );
}

// Very small Markdown-ish renderer for AI summaries: headings, bullets and bold.
function renderInline(s, key) {
  const parts = String(s).split(/(\*\*[^*]+\*\*)/g);
  return parts.map((p, i) => (p.startsWith("**") && p.endsWith("**") && p.length > 4
    ? <strong key={`${key}-${i}`}>{p.slice(2, -2)}</strong>
    : <React.Fragment key={`${key}-${i}`}>{p}</React.Fragment>));
}

export function RichText({ text }) {
  const lines = String(text || "").replace(/\r\n/g, "\n").split("\n");
  const blocks = [];
  lines.forEach((raw, i) => {
    const line = raw.trim();
    if (!line) { blocks.push({ type: "gap" }); return; }
    const h = line.match(/^#{1,6}\s+(.*)$/) || line.match(/^\*\*([^*]+)\*\*:?$/);
    const b = line.match(/^[-*•]\s+(.*)$/) || line.match(/^\d+[.)]\s+(.*)$/);
    if (h) blocks.push({ type: "h", text: h[1], key: i });
    else if (b) {
      const last = blocks[blocks.length - 1];
      if (last && last.type === "ul") last.items.push({ text: b[1], key: i });
      else blocks.push({ type: "ul", items: [{ text: b[1], key: i }], key: i });
    } else blocks.push({ type: "p", text: line, key: i });
  });
  const out = blocks.filter((b) => b.type !== "gap").map((b) => {
    if (b.type === "h") return <h4 key={b.key}>{renderInline(b.text, b.key)}</h4>;
    if (b.type === "ul") return <ul key={b.key}>{b.items.map((it) => <li key={it.key}>{renderInline(it.text, it.key)}</li>)}</ul>;
    return <p key={b.key}>{renderInline(b.text, b.key)}</p>;
  });
  return <div className="rich-text">{out.length ? out : <p className="muted">—</p>}</div>;
}

export function StatusBadge({ status }) {
  const map = {
    new: { cls: "badge-neutral", label: t("New") },
    shortlisted: { cls: "badge-strong", label: t("Shortlisted") },
    interview: { cls: "badge-stage", label: t("Interview") },
    offer: { cls: "badge-stage", label: t("Offer") },
    rejected: { cls: "badge-low", label: t("Rejected") },
    hired: { cls: "badge-hired", label: t("Hired") },
  };
  const m = map[status] || map.new;
  return <span className={`badge ${m.cls}`}>{m.label}</span>;
}

export function CopyButton({ text, label, className = "btn btn-secondary btn-sm", onCopied }) {
  const [done, setDone] = React.useState(false);
  async function copy() {
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      try {
        const ta = document.createElement("textarea");
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand("copy");
        ta.remove();
      } catch {}
    }
    if (ok) {
      setDone(true);
      onCopied?.();
      setTimeout(() => setDone(false), 1800);
    }
  }
  return (
    <button type="button" className={className} onClick={copy}>
      {done ? <><FiCheck /> {t("Copied")}</> : <><FiCopy /> {label || t("Copy")}</>}
    </button>
  );
}
