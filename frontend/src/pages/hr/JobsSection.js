import React, { useState } from "react";
import { FiBriefcase, FiEdit2, FiEye, FiPause, FiPlay, FiPlus, FiShare2, FiTrash2, FiUsers } from "react-icons/fi";
import { ConfirmDialog, EmptyState, Modal } from "../../components/ui";
import ShareButtons from "../../components/ShareButtons";
import { useToast } from "../../components/Toasts";
import { formatDate, jobLocation } from "../../lib/jobs";
import { careersPath } from "../../lib/router";
import { shareUrl } from "../../lib/workspace";
import { t } from "../../lib/i18n";
import JobForm, { jobToForm } from "./JobForm";

export default function JobsSection({ ws, company, counts, go, openNew = false }) {
  const { jobs, actions } = ws;
  const toast = useToast();
  const [formOpen, setFormOpen] = useState(openNew);
  const [editing, setEditing] = useState(null);
  const [toDelete, setToDelete] = useState(null);
  const [busy, setBusy] = useState(false);
  const [sharing, setSharing] = useState(null);

  function closeForm() {
    setFormOpen(false);
    setEditing(null);
    if (openNew) go("jobs");
  }

  async function create(fields) {
    const job = await actions.createJob(fields);
    closeForm();
    toast.success(t("\"{title}\" is now live on your careers page.", { title: job.title }), { title: t("Role published") });
  }

  async function saveEdit(fields) {
    await actions.updateJob(editing.id, fields);
    toast.success(t("Changes saved."));
    closeForm();
  }

  async function toggleOpen(job) {
    const next = job.status === "closed" ? "open" : "closed";
    try {
      await actions.updateJob(job.id, { status: next });
      toast.success(next === "closed" ? t("\"{title}\" is closed. It no longer accepts applications.", { title: job.title }) : t("\"{title}\" is open again.", { title: job.title }));
    } catch (e) {
      toast.error(e.message);
    }
  }

  async function confirmDelete() {
    const job = toDelete;
    setBusy(true);
    try {
      await actions.deleteJob(job.id);
      toast.success(t("\"{title}\" and its applicants were removed.", { title: job.title }));
      setToDelete(null);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack-lg">
      <div className="section-toolbar">
        <p className="muted">{t("Open roles appear on your careers page. Close a role to stop new applications.")}</p>
        <button className="btn btn-primary" onClick={() => { setEditing(null); setFormOpen(true); }}><FiPlus /> {t("New role")}</button>
      </div>

      {jobs.length === 0 ? (
        <EmptyState icon={<FiBriefcase />} title={t("No roles yet")} action={<button className="btn btn-primary" onClick={() => setFormOpen(true)}><FiPlus /> {t("New role")}</button>}>
          {t("Create a role to start receiving applications.")}
        </EmptyState>
      ) : (
        <div className="table-wrap">
          <table className="table roles-table">
            <thead>
              <tr>
                <th>{t("Role")}</th>
                <th className="hide-mobile">{t("Status")}</th>
                <th className="hide-mobile">{t("Scoring")}</th>
                <th>{t("Applicants")}</th>
                <th><span className="visually-hidden">{t("Actions")}</span></th>
              </tr>
            </thead>
            <tbody>
              {jobs.map((job) => (
                <tr key={job.id} className={job.status === "closed" ? "is-closed" : ""}>
                  <td>
                    <strong dir="auto">{job.title}</strong>
                    <div className="muted small">{jobLocation(job) || t("Location not set")} · {t("Posted {date}", { date: formatDate(job.createdAt) })}</div>
                  </td>
                  <td className="hide-mobile">
                    <span className={`badge ${job.status === "closed" ? "badge-neutral" : "badge-strong"}`}>{job.status === "closed" ? t("Closed") : t("Open")}</span>
                  </td>
                  <td className="hide-mobile small">{t("Resume {r}% · Interview {i}%", { r: Math.round(job.weightResume * 100), i: Math.round((1 - job.weightResume) * 100) })}<div className="muted">{t("{n} questions", { n: job.questionCount })}</div></td>
                  <td><button className="link-btn" onClick={() => go("candidates", job.id)}><FiUsers /> {counts[job.id] || 0}</button></td>
                  <td className="row-actions">
                    {/* A closed role is off the careers page, so there's no link to share or open. */}
                    {job.status !== "closed" && <button className="icon-btn" onClick={() => setSharing(job)} aria-label={t("Share {title}", { title: job.title })} title={t("Share role")}><FiShare2 /><span className="act-label">{t("Share")}</span></button>}
                    {job.status !== "closed" && <a className="icon-btn" href={`#${careersPath(company.slug, job.id)}`} target="_blank" rel="noreferrer" aria-label={t("View {title} on careers page", { title: job.title })} title={t("View on careers page")}><FiEye /><span className="act-label">{t("View")}</span></a>}
                    <button className="icon-btn" onClick={() => { setEditing(job); setFormOpen(true); }} aria-label={t("Edit {title}", { title: job.title })} title={t("Edit role")}><FiEdit2 /><span className="act-label">{t("Edit")}</span></button>
                    <button className="icon-btn" onClick={() => toggleOpen(job)} aria-label={job.status === "closed" ? t("Reopen {title}", { title: job.title }) : t("Close {title}", { title: job.title })} title={job.status === "closed" ? t("Reopen role") : t("Close role")}>
                      {job.status === "closed" ? <FiPlay /> : <FiPause />}<span className="act-label">{job.status === "closed" ? t("Reopen role") : t("Close role")}</span>
                    </button>
                    <button className="icon-btn danger" onClick={() => setToDelete(job)} aria-label={t("Delete {title}", { title: job.title })} title={t("Delete role")}><FiTrash2 /><span className="act-label">{t("Delete")}</span></button>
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
        title={editing ? t("Edit role") : t("New role")}
        description={editing
          ? t("Changes apply to new applicants. People who are in the middle of applying will be asked to start again.")
          : t("Candidates see this on your careers page. The AI uses the description to score resumes and write interview questions.")}
        size="lg"
        labelledBy="role-form-title"
      >
        <JobForm
          key={editing?.id || "new"}
          initial={editing ? jobToForm(editing) : undefined}
          showTemplates={!editing}
          submitLabel={editing ? t("Save changes") : t("Publish role")}
          onSubmit={editing ? saveEdit : create}
          onCancel={closeForm}
          onDraft={editing ? undefined : ws.kind === "company" ? actions.draftJob : null}
        />
      </Modal>

      <Modal open={Boolean(sharing)} onClose={() => setSharing(null)} title={t("Share {title}", { title: sharing?.title || "" })}
        description={t("Post the role where candidates will see it. The link shows the role's title and your company name in the preview.")}>
        {sharing && (
          <div className="stack">
            <input className="input ltr" readOnly value={shareUrl(company.slug, sharing.id)} aria-label={t("Role link")} />
            <ShareButtons url={shareUrl(company.slug, sharing.id)} jobTitle={sharing.title} companyName={company.name} size="lg" />
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(toDelete)}
        busy={busy}
        title={t("Delete this role?")}
        message={toDelete ? t("\"{title}\" will be removed from your careers page, along with its {n} applicants and sourced candidates. This can't be undone.", { title: toDelete.title, n: counts[toDelete.id] || 0 }) : ""}
        confirmLabel={t("Delete role")}
        onConfirm={confirmDelete}
        onCancel={() => setToDelete(null)}
      />
    </div>
  );
}
