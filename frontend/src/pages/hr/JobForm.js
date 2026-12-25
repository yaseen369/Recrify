import React, { useState } from "react";
import { FiAlertCircle, FiPlus, FiTrash2, FiZap } from "react-icons/fi";
import { Field, Spinner } from "../../components/ui";
import { clamp } from "../../lib/core";
import { jobLocation } from "../../lib/jobs";
import { jobTemplates, withLocation } from "../../lib/templates";
import { interviewLangFor, t, useI18n } from "../../lib/i18n";

export function emptyJobForm() {
  return { title: "", location: "", requirements: "", questionCount: 4, resumeWeight: 60, criteria: [] };
}

export function jobToForm(job) {
  const loc = jobLocation(job);
  const body = String(job.requirements || "").replace(/^(Location|الموقع)\s*:.*\n*/i, "").trim();
  return { title: job.title, location: loc, requirements: body, questionCount: job.questionCount || 4, resumeWeight: Math.round((job.weightResume ?? 0.6) * 100), criteria: (job.criteria || []).map((c) => ({ ...c })) };
}

export function validateJobForm(form) {
  return {
    title: form.title.trim().length >= 2 ? "" : t("Enter a job title."),
    requirements: form.requirements.trim().length >= 30 ? "" : t("Describe the role and its requirements (at least a few sentences)."),
  };
}

export function formToJob(form, lang) {
  const wR = clamp(Number(form.resumeWeight), 0, 100) / 100;
  return {
    title: form.title.trim(),
    requirements: withLocation(form.requirements, form.location, lang),
    questionCount: clamp(Math.round(Number(form.questionCount) || 4), 1, 20),
    weightResume: wR,
    criteria: cleanCriteria(form.criteria),
  };
}

export const MAX_CRITERIA = 12;

// Key requirements in the shape the server keeps: text, must-have, weight 1 to 3. Empty rows are dropped.
export function cleanCriteria(rows) {
  const seen = new Set();
  const out = [];
  for (const r of rows || []) {
    const text = String(r?.text || "").replace(/\s+/g, " ").trim().slice(0, 200);
    if (text.length < 2 || seen.has(text.toLowerCase())) continue;
    seen.add(text.toLowerCase());
    out.push({ text, mustHave: Boolean(r.mustHave), weight: Math.min(3, Math.max(1, Number(r.weight) || 1)) });
  }
  return out.slice(0, MAX_CRITERIA);
}

// Bullet points under a "Requirements" heading, to start the list from the description.
export function requirementsFromText(text) {
  const lines = String(text || "").split(/\r?\n/);
  const out = [];
  let inReq = false;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (/:\s*$/.test(line) && !/^[-•*]/.test(line)) {
      inReq = /requirement|qualification|must have|skills|المتطلبات|المؤهلات|الشروط|المهارات/i.test(line);
      continue;
    }
    const m = line.match(/^[-•*]\s*(.+)$/);
    if (inReq && m) out.push(m[1].replace(/[.;]+$/, "").trim());
  }
  return out.slice(0, MAX_CRITERIA);
}

function CriteriaEditor({ rows, onChange, description }) {
  const set = (i, patch) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const add = () => rows.length < MAX_CRITERIA && onChange([...rows, { text: "", mustHave: false, weight: 1 }]);
  const fromDescription = () => {
    const found = requirementsFromText(description);
    const have = new Set(rows.map((r) => r.text.trim().toLowerCase()));
    const next = [...rows.filter((r) => r.text.trim())];
    for (const text of found) if (!have.has(text.toLowerCase()) && next.length < MAX_CRITERIA) next.push({ text, mustHave: false, weight: 1 });
    onChange(next);
  };
  return (
    <div className="criteria">
      <div className="criteria-head">
        <span className="field-label" id="criteria-label">{t("Key requirements")}</span>
        <span className="small muted">{t("Optional. Recrify checks each CV against this list. A missing must-have caps the resume score at 35, and a higher weight counts more.")}</span>
      </div>
      {rows.length > 0 && (
        <ul className="criteria-list" aria-labelledby="criteria-label">
          {rows.map((r, i) => (
            <li key={i} className="criteria-row">
              <input className="input" dir="auto" value={r.text} maxLength={200} aria-label={t("Requirement {n}", { n: i + 1 })}
                placeholder={t("e.g. 3+ years with Python")} onChange={(e) => set(i, { text: e.target.value })} />
              <label className="check-inline small">
                <input type="checkbox" checked={Boolean(r.mustHave)} onChange={(e) => set(i, { mustHave: e.target.checked })} /> {t("Must-have")}
              </label>
              <select className="input select-sm" value={r.weight || 1} aria-label={t("Weight of requirement {n}", { n: i + 1 })} onChange={(e) => set(i, { weight: Number(e.target.value) })}>
                <option value={1}>{t("Normal")}</option>
                <option value={2}>{t("Important (×2)")}</option>
                <option value={3}>{t("Very important (×3)")}</option>
              </select>
              <button type="button" className="icon-btn danger" aria-label={t("Remove requirement {n}", { n: i + 1 })} onClick={() => onChange(rows.filter((_, j) => j !== i))}><FiTrash2 /></button>
            </li>
          ))}
        </ul>
      )}
      <div className="chip-row">
        <button type="button" className="btn btn-ghost btn-sm" onClick={add} disabled={rows.length >= MAX_CRITERIA}><FiPlus /> {t("Add a requirement")}</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={fromDescription} disabled={!requirementsFromText(description).length || rows.length >= MAX_CRITERIA}>{t("Fill from the description")}</button>
      </div>
    </div>
  );
}

// Splits the AI's draft into the form's fields: a first "Location:" line goes to the location box.
export function draftToForm(draft, form) {
  let body = String(draft?.requirements || "").trim();
  let location = form.location;
  const m = body.match(/^(?:Location|الموقع)\s*:\s*(.+)\n*/i);
  if (m) { location = location || m[1].trim(); body = body.slice(m[0].length).trim(); }
  return { ...form, title: draft?.title || form.title, location, requirements: body, criteria: cleanCriteria(draft?.criteria || []).length ? cleanCriteria(draft.criteria) : form.criteria };
}

function JobWriter({ onDraft, form, setForm }) {
  const { lang } = useI18n();
  const [open, setOpen] = useState(false);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [postLang, setPostLang] = useState(() => (interviewLangFor(lang).startsWith("ar") ? "ar" : "en"));
  if (!open) {
    return (
      <div className="writer-cta">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOpen(true)}><FiZap aria-hidden="true" /> {t("Write it with AI")}</button>
        <span className="small muted">{t("Give a few notes and the AI writes the post and its key requirements for you to edit.")}</span>
      </div>
    );
  }
  async function write() {
    if (notes.trim().length < 15) { setError(t("Add a few more words about the role (at least a sentence).")); return; }
    if (form.requirements.trim() && !window.confirm(t("Replace what's in the form with the AI's draft?"))) return;
    setBusy(true);
    setError("");
    try {
      const draft = await onDraft(notes.trim(), postLang);
      setForm((p) => draftToForm(draft, p));
      setOpen(false);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="writer panel-inset">
      <Field label={t("Notes about the role")} htmlFor="writer-notes" hint={t("For example: senior accountant in Riyadh, 5 years, IFRS, SAP, Arabic and English, hybrid. The AI won't invent salary or benefits.")}>
        <textarea id="writer-notes" className="textarea" dir="auto" rows={3} maxLength={3000} value={notes} onChange={(e) => setNotes(e.target.value)} autoFocus />
      </Field>
      <div className="writer-actions">
        <label className="small muted" htmlFor="writer-lang">{t("Write it in")}</label>
        <select id="writer-lang" className="input select-sm" value={postLang} onChange={(e) => setPostLang(e.target.value)}>
          <option value="en">English</option>
          <option value="ar">العربية</option>
        </select>
        <button type="button" className="btn btn-primary btn-sm" onClick={write} disabled={busy}>{busy ? <><Spinner /> {t("Writing…")}</> : <><FiZap aria-hidden="true" /> {t("Write the post")}</>}</button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)} disabled={busy}>{t("Cancel")}</button>
      </div>
      {error && <div className="alert alert-error compact" role="alert"><FiAlertCircle aria-hidden="true" /> {error}</div>}
      <p className="small muted">{t("Check the draft before you publish: you're responsible for what the post says.")}</p>
    </div>
  );
}

export default function JobForm({ initial, submitLabel, onSubmit, onCancel, showTemplates = true, compact = false, onDraft }) {
  const { lang } = useI18n();
  const [form, setForm] = useState(initial || emptyJobForm());
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const templates = jobTemplates(lang);

  function applyTemplate(tpl) {
    setForm((p) => ({ ...p, title: p.title.trim() ? p.title : tpl.title, requirements: tpl.body }));
    setErrors({});
  }

  async function submit(e) {
    e.preventDefault();
    const next = validateJobForm(form);
    setErrors(next);
    if (next.title || next.requirements) return;
    setBusy(true);
    setError("");
    try {
      await onSubmit(formToJob(form, lang));
    } catch (err) {
      setError(err.message || t("Something went wrong. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="stack">
      {onDraft ? <JobWriter onDraft={onDraft} form={form} setForm={setForm} /> : onDraft === null ? (
        <div className="writer-cta"><span className="small muted"><FiZap aria-hidden="true" /> {t("In a company account, the AI can write the post from your notes.")} <a href="#/signup">{t("Create a company account")}</a></span></div>
      ) : null}
      {showTemplates && (
        <div className="template-picker">
          <span className="small muted">{t("Start from a template")}</span>
          <div className="chip-row">
            {templates.map((tpl) => (
              <button type="button" key={tpl.key} className="chip" onClick={() => applyTemplate(tpl)}>{tpl.title}</button>
            ))}
          </div>
        </div>
      )}
      <div className="grid-2">
        <Field label={t("Job title")} htmlFor="job-title" error={errors.title}>
          <input id="job-title" className="input" dir="auto" value={form.title} onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))} placeholder={t("e.g. Frontend Developer")} />
        </Field>
        <Field label={t("Location")} htmlFor="job-location" optional>
          <input id="job-location" className="input" dir="auto" value={form.location} onChange={(e) => setForm((p) => ({ ...p, location: e.target.value }))} placeholder={t("e.g. Riyadh, or Remote")} />
        </Field>
      </div>
      <Field
        label={t("Description and requirements")}
        htmlFor="job-requirements"
        error={errors.requirements}
        hint={t("Tip: use headings like “Responsibilities:” and “Requirements:” with a dash before each point. They show as clean sections on the careers page.")}
      >
        <textarea
          id="job-requirements"
          className="textarea"
          dir="auto"
          rows={compact ? 8 : 10}
          value={form.requirements}
          onChange={(e) => setForm((p) => ({ ...p, requirements: e.target.value }))}
          placeholder={t("About the role:\nWe're looking for…\n\nResponsibilities:\n- …\n\nRequirements:\n- …")}
        />
      </Field>
      <CriteriaEditor rows={form.criteria || []} description={form.requirements} onChange={(criteria) => setForm((p) => ({ ...p, criteria }))} />
      <details className="advanced" open={!compact}>
        <summary>{t("Interview and scoring")}</summary>
        <div className="grid-2">
          <Field label={t("Interview questions")} htmlFor="job-questions" hint={t("Between 1 and 20. Four to six works well.")}>
            <input id="job-questions" className="input" type="number" min={1} max={20} value={form.questionCount} onChange={(e) => setForm((p) => ({ ...p, questionCount: e.target.value }))} />
          </Field>
          <Field label={t("Score weighting: resume {r}% · interview {i}%", { r: form.resumeWeight, i: 100 - form.resumeWeight })} htmlFor="job-weight" hint={t("How much each part counts toward the final score.")}>
            <input id="job-weight" type="range" min={0} max={100} step={5} value={form.resumeWeight} onChange={(e) => setForm((p) => ({ ...p, resumeWeight: Number(e.target.value) }))} className="range" />
          </Field>
        </div>
      </details>
      {error && <div className="alert alert-error compact" role="alert">{error}</div>}
      <div className="modal-foot inline">
        {onCancel && <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={busy}>{t("Cancel")}</button>}
        <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? <Spinner /> : submitLabel || t("Publish role")}</button>
      </div>
    </form>
  );
}
