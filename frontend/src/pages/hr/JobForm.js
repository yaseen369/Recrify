import React, { useState } from "react";
import { Field, Spinner } from "../../components/ui";
import { clamp } from "../../lib/core";
import { jobLocation } from "../../lib/jobs";
import { jobTemplates, withLocation } from "../../lib/templates";
import { t, useI18n } from "../../lib/i18n";

export function emptyJobForm() {
  return { title: "", location: "", requirements: "", questionCount: 4, resumeWeight: 60 };
}

export function jobToForm(job) {
  const loc = jobLocation(job);
  const body = String(job.requirements || "").replace(/^(Location|الموقع)\s*:.*\n*/i, "").trim();
  return { title: job.title, location: loc, requirements: body, questionCount: job.questionCount || 4, resumeWeight: Math.round((job.weightResume ?? 0.6) * 100) };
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
  };
}

export default function JobForm({ initial, submitLabel, onSubmit, onCancel, showTemplates = true, compact = false }) {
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
