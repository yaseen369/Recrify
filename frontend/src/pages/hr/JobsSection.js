import React, { useState } from "react";
import { FiBriefcase, FiEye, FiPlus, FiTrash2, FiUsers } from "react-icons/fi";
import { ConfirmDialog, EmptyState, Field, Modal } from "../../components/ui";
import { useToast } from "../../components/Toasts";
import { clamp, uid } from "../../lib/core";
import { formatDate, jobLocation } from "../../lib/jobs";

const EMPTY = { title: "", location: "", requirements: "", questionCount: 4, resumeWeight: 60 };

export default function JobsSection({ store, counts, go, openNew = false }) {
  const { jobs, setJobs, setApplications, setSourcedCandidates } = store;
  const toast = useToast();
  const [formOpen, setFormOpen] = useState(openNew);
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [toDelete, setToDelete] = useState(null);

  function closeForm() {
    setFormOpen(false);
    if (openNew) go("jobs");
  }

  function createJob(e) {
    e.preventDefault();
    const nextErrors = {
      title: form.title.trim() ? "" : "Enter a job title.",
      requirements: form.requirements.trim().length >= 30 ? "" : "Describe the role and its requirements (at least a few sentences).",
    };
    setErrors(nextErrors);
    if (nextErrors.title || nextErrors.requirements) return;
    const wR = clamp(Number(form.resumeWeight), 0, 100) / 100;
    const location = form.location.trim();
    const body = form.requirements.trim();
    const requirements = location && !/^location\s*:/im.test(body) ? `Location: ${location}\n\n${body}` : body;
    const job = {
      id: uid("job"),
      title: form.title.trim(),
      requirements,
      questionCount: clamp(Math.round(Number(form.questionCount) || 4), 1, 20),
      weightResume: wR,
      weightInterview: 1 - wR,
      createdAt: new Date().toISOString(),
    };
    setJobs((prev) => [job, ...prev]);
    setForm(EMPTY);
    closeForm();
    toast.success(`"${job.title}" is now live on your careers page.`, { title: "Role published" });
  }

  function confirmDelete() {
    const job = toDelete;
    setJobs((prev) => prev.filter((j) => j.id !== job.id));
    setApplications((prev) => prev.filter((a) => a.jobId !== job.id));
    setSourcedCandidates((prev) => prev.filter((c) => c.jobId !== job.id));
    setToDelete(null);
    toast.success(`"${job.title}" and its applicants were removed.`);
  }

  return (
    <div className="stack-lg">
      <div className="section-toolbar">
        <p className="muted">Roles listed here appear on your public careers page.</p>
        <button className="btn btn-primary" onClick={() => { setErrors({}); setFormOpen(true); }}><FiPlus /> New role</button>
      </div>

      {jobs.length === 0 ? (
        <EmptyState icon={<FiBriefcase />} title="No roles yet" action={<button className="btn btn-primary" onClick={() => setFormOpen(true)}><FiPlus /> New role</button>}>
          Create a role to start receiving applications.
        </EmptyState>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Role</th>
                <th className="hide-mobile">Interview</th>
                <th className="hide-mobile">Scoring</th>
                <th>Applicants</th>
                <th><span className="visually-hidden">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {jobs.map((job) => (
                <tr key={job.id}>
                  <td>
                    <strong>{job.title}</strong>
                    <div className="muted small">{jobLocation(job) || "Location not set"} · Posted {formatDate(job.createdAt)}</div>
                  </td>
                  <td className="hide-mobile">{job.questionCount} questions</td>
                  <td className="hide-mobile">Resume {Math.round(job.weightResume * 100)}% · Interview {Math.round(job.weightInterview * 100)}%</td>
                  <td><button className="link-btn" onClick={() => go("candidates", job.id)}><FiUsers /> {counts[job.id] || 0}</button></td>
                  <td className="row-actions">
                    <a className="icon-btn" href={`#/jobs/${encodeURIComponent(job.id)}`} target="_blank" rel="noreferrer" aria-label={`View ${job.title} on careers page`} title="View on careers page"><FiEye /></a>
                    <button className="icon-btn danger" onClick={() => setToDelete(job)} aria-label={`Delete ${job.title}`} title="Delete role"><FiTrash2 /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={formOpen}
        onClose={closeForm}
        title="New role"
        description="Candidates see this on your careers page. The AI uses the description to score resumes and write interview questions."
        size="lg"
        labelledBy="new-role-title"
      >
        <form onSubmit={createJob} noValidate className="stack">
          <div className="grid-2">
            <Field label="Job title" htmlFor="job-title" error={errors.title}>
              <input id="job-title" className="input" value={form.title} onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))} placeholder="e.g. Frontend Developer" />
            </Field>
            <Field label="Location" htmlFor="job-location" optional>
              <input id="job-location" className="input" value={form.location} onChange={(e) => setForm((p) => ({ ...p, location: e.target.value }))} placeholder="e.g. Cairo, Egypt or Remote" />
            </Field>
          </div>
          <Field
            label="Description and requirements"
            htmlFor="job-requirements"
            error={errors.requirements}
            hint="Tip: use headings like “Responsibilities:” and “Requirements:” with a dash before each point. They show as clean sections on the careers page."
          >
            <textarea
              id="job-requirements"
              className="textarea"
              rows={10}
              value={form.requirements}
              onChange={(e) => setForm((p) => ({ ...p, requirements: e.target.value }))}
              placeholder={"Job Summary:\nWe're looking for…\n\nResponsibilities:\n- …\n\nRequirements:\n- …"}
            />
          </Field>
          <div className="grid-2">
            <Field label="Interview questions" htmlFor="job-questions" hint="Between 1 and 20. Four to six works well.">
              <input id="job-questions" className="input" type="number" min={1} max={20} value={form.questionCount} onChange={(e) => setForm((p) => ({ ...p, questionCount: e.target.value }))} />
            </Field>
            <Field label={`Score weighting: resume ${form.resumeWeight}% · interview ${100 - form.resumeWeight}%`} htmlFor="job-weight" hint="How much each part counts toward the final score.">
              <input id="job-weight" type="range" min={0} max={100} step={5} value={form.resumeWeight} onChange={(e) => setForm((p) => ({ ...p, resumeWeight: Number(e.target.value) }))} className="range" />
            </Field>
          </div>
          <div className="modal-foot inline">
            <button type="button" className="btn btn-ghost" onClick={closeForm}>Cancel</button>
            <button type="submit" className="btn btn-primary">Publish role</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(toDelete)}
        title="Delete this role?"
        message={toDelete ? `"${toDelete.title}" will be removed from your careers page, along with its ${counts[toDelete.id] || 0} applicants and sourced candidates. This can't be undone.` : ""}
        confirmLabel="Delete role"
        onConfirm={confirmDelete}
        onCancel={() => setToDelete(null)}
      />
    </div>
  );
}
