import React, { useMemo, useState } from "react";
import { FiCopy, FiExternalLink, FiLink, FiMail, FiMapPin, FiPhone, FiPlus, FiSearch, FiTrash2, FiUserPlus } from "react-icons/fi";
import { ConfirmDialog, EmptyState, Field, Modal } from "../../components/ui";
import { useToast } from "../../components/Toasts";
import { buildSearchUrl, roleKeywords, scoreSourcedCandidate, uid } from "../../lib/core";
import { initials, jobLocation } from "../../lib/jobs";
import JobPicker from "./JobPicker";

const STATUSES = ["Prospect", "Contacted", "Interested", "Not interested", "Invited to apply"];
const EMPTY = { name: "", email: "", phone: "", headline: "", location: "", profileUrl: "", cvUrl: "", resumeText: "", notes: "", status: "Prospect" };

function safeLink(url) {
  const u = String(url || "").trim();
  if (!u) return "";
  return /^https?:\/\//i.test(u) ? u : `https://${u}`;
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function sourcingFor(job) {
  const keywords = roleKeywords(job);
  const role = job?.title || "role";
  const location = jobLocation(job) || "Riyadh Saudi Arabia";
  const booleanSearch = `"${role}" (${keywords.map((w) => `"${w}"`).join(" OR ") || "\"experience\""}) ("${location}" OR remote) (CV OR resume OR profile)`;
  const links = [
    { label: "LinkedIn", note: "Public profiles. Contact people through LinkedIn or the details they share publicly.", url: buildSearchUrl("https://www.linkedin.com/search/results/people/?keywords=", `${role} ${keywords.join(" ")} ${location}`) },
    { label: "Google (public resumes)", note: "Publicly indexed resumes and portfolios.", url: buildSearchUrl("https://www.google.com/search?q=", `("${role}" OR "${role} resume") (${keywords.join(" OR ")}) ("${location}" OR Saudi) filetype:pdf OR filetype:docx`) },
    { label: "Indeed", note: "Recruiter tools and public candidate pages.", url: buildSearchUrl("https://www.indeed.com/resumes?q=", `${role} ${keywords.join(" ")}`) },
    { label: "Bayt", note: "Strong for GCC and Saudi Arabia.", url: buildSearchUrl("https://www.bayt.com/en/international/jobs/search/?keyword=", `${role} ${location}`) },
    { label: "GulfTalent", note: "Regional professional profiles.", url: buildSearchUrl("https://www.gulftalent.com/search/jobs?q=", `${role} ${location}`) },
  ];
  const outreach = `Subject: ${role} opportunity at our company

Hello [Candidate Name],

I came across your professional profile and your background appears relevant to our ${role} opening in ${location}.

We are looking for experience around ${keywords.slice(0, 5).join(", ") || "the role requirements"}. If you are open to discussing the opportunity, please reply with your updated CV or apply here: ${window.location.origin}${window.location.pathname}#/jobs/${encodeURIComponent(job?.id || "")}

Best regards,
HR Team`;
  return { keywords, booleanSearch, links, outreach, location };
}

export default function SourcingSection({ store, job, onSelectJob }) {
  const { jobs, sourcedCandidates, setSourcedCandidates } = store;
  const toast = useToast();
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [toRemove, setToRemove] = useState(null);

  const counts = useMemo(() => {
    const c = {};
    for (const s of sourcedCandidates) c[s.jobId] = (c[s.jobId] || 0) + 1;
    return c;
  }, [sourcedCandidates]);

  const list = useMemo(() => (job
    ? sourcedCandidates
      .filter((c) => c.jobId === job.id)
      .map((c) => ({ ...c, sourcingScore: scoreSourcedCandidate(c, job) }))
      .sort((a, b) => b.sourcingScore - a.sourcingScore)
    : []), [sourcedCandidates, job]);

  if (!job) return <EmptyState icon={<FiSearch />} title="No roles yet">Create a role first to get sourcing searches for it.</EmptyState>;

  const { keywords, booleanSearch, links, outreach } = sourcingFor(job);

  function add(e) {
    e.preventDefault();
    const next = {
      name: form.name.trim() ? "" : "Enter the candidate's name.",
      contact: form.email.trim() || form.profileUrl.trim() ? "" : "Add an email or a profile link so you can reach them.",
    };
    setErrors(next);
    if (next.name || next.contact) return;
    const record = {
      id: uid("source"),
      jobId: job.id,
      jobTitle: job.title,
      ...form,
      name: form.name.trim(),
      email: form.email.trim(),
      profileUrl: form.profileUrl.trim(),
      cvUrl: form.cvUrl.trim(),
      createdAt: new Date().toISOString(),
    };
    setSourcedCandidates((prev) => [record, ...prev]);
    setForm(EMPTY);
    setFormOpen(false);
    toast.success(`${record.name} was added to your pipeline.`);
  }

  function setStatus(id, status) {
    setSourcedCandidates((prev) => prev.map((c) => (c.id === id ? { ...c, status } : c)));
  }

  async function copy(text, what) {
    if (await copyText(text)) toast.success(`${what} copied to clipboard.`);
    else toast.error("Copying isn't allowed in this browser. Select the text and copy it manually.");
  }

  return (
    <div className="stack-lg">
      <div className="section-toolbar wrap">
        <JobPicker jobs={jobs} job={job} onSelect={onSelectJob} counts={counts} />
        <button className="btn btn-primary" onClick={() => { setErrors({}); setFormOpen(true); }}><FiUserPlus /> Add candidate</button>
      </div>

      <div className="two-col">
        <section className="panel">
          <div className="panel-head"><h2>Find candidates</h2></div>
          <p className="muted small">Searches built from this role's skills. Use only public or consented contact details, and invite people to apply through your careers page.</p>
          <div className="chips">
            {(keywords.length ? keywords : ["resume", "experience", "portfolio"]).map((w) => <span key={w} className="chip">{w}</span>)}
          </div>
          <ul className="link-list">
            {links.map((l) => (
              <li key={l.label}>
                <a href={l.url} target="_blank" rel="noreferrer" className="link-row">
                  <div><strong>{l.label}</strong><span className="muted small">{l.note}</span></div>
                  <FiExternalLink aria-hidden="true" />
                </a>
              </li>
            ))}
          </ul>
          <div className="copy-block">
            <div className="copy-head"><strong>Boolean search</strong><button className="btn btn-ghost btn-sm" onClick={() => copy(booleanSearch, "Search string")}><FiCopy /> Copy</button></div>
            <code>{booleanSearch}</code>
          </div>
          <div className="copy-block">
            <div className="copy-head"><strong><FiMail /> Outreach email</strong><button className="btn btn-ghost btn-sm" onClick={() => copy(outreach, "Email template")}><FiCopy /> Copy</button></div>
            <pre>{outreach}</pre>
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <h2>Pipeline</h2>
            <span className="muted small">{list.length} {list.length === 1 ? "person" : "people"}</span>
          </div>
          {list.length === 0 ? (
            <EmptyState icon={<FiUserPlus />} title="No sourced candidates yet" action={<button className="btn btn-secondary" onClick={() => setFormOpen(true)}><FiPlus /> Add candidate</button>}>
              Keep track of people you find and invite to apply.
            </EmptyState>
          ) : (
            <ul className="pipeline">
              {list.map((c) => (
                <li key={c.id} className="pipeline-card">
                  <div className="pipeline-top">
                    <span className="avatar avatar-sm" aria-hidden="true">{initials(c.name)}</span>
                    <div className="person-main">
                      <strong>{c.name}</strong>
                      <span className="muted small">{c.headline || "No headline"}</span>
                    </div>
                    <span className="badge" title="Keyword match with this role">{c.sourcingScore}% match</span>
                  </div>
                  <div className="pipeline-meta">
                    {c.email && <a href={`mailto:${c.email}`}><FiMail /> {c.email}</a>}
                    {c.phone && <span><FiPhone /> {c.phone}</span>}
                    {c.location && <span><FiMapPin /> {c.location}</span>}
                    {c.profileUrl && <a href={safeLink(c.profileUrl)} target="_blank" rel="noreferrer"><FiLink /> Profile</a>}
                    {c.cvUrl && <a href={safeLink(c.cvUrl)} target="_blank" rel="noreferrer"><FiLink /> CV</a>}
                  </div>
                  {(c.notes || c.resumeText) && (
                    <details className="pipeline-notes">
                      <summary>Notes</summary>
                      {c.resumeText && <p>{c.resumeText}</p>}
                      {c.notes && <p>{c.notes}</p>}
                    </details>
                  )}
                  <div className="pipeline-actions">
                    <select className="input select-sm" value={c.status} onChange={(e) => setStatus(c.id, e.target.value)} aria-label={`Status for ${c.name}`}>
                      {STATUSES.map((s) => <option key={s}>{s}</option>)}
                    </select>
                    <button className="icon-btn danger" onClick={() => setToRemove(c)} aria-label={`Remove ${c.name}`}><FiTrash2 /></button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <Modal open={formOpen} onClose={() => setFormOpen(false)} title="Add a sourced candidate" description={`For ${job.title}`} size="lg" labelledBy="add-source-title">
        <form onSubmit={add} noValidate className="stack">
          <div className="grid-2">
            <Field label="Name" htmlFor="src-name" error={errors.name}>
              <input id="src-name" className="input" value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} />
            </Field>
            <Field label="Current role or headline" htmlFor="src-headline" optional>
              <input id="src-headline" className="input" value={form.headline} onChange={(e) => setForm((p) => ({ ...p, headline: e.target.value }))} />
            </Field>
            <Field label="Email" htmlFor="src-email" error={errors.contact}>
              <input id="src-email" className="input" type="email" value={form.email} onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))} />
            </Field>
            <Field label="Profile link" htmlFor="src-profile" hint="LinkedIn or similar. An email or a profile link is required.">
              <input id="src-profile" className="input" value={form.profileUrl} onChange={(e) => setForm((p) => ({ ...p, profileUrl: e.target.value }))} />
            </Field>
            <Field label="Phone" htmlFor="src-phone" optional>
              <input id="src-phone" className="input" value={form.phone} onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))} />
            </Field>
            <Field label="Location" htmlFor="src-location" optional>
              <input id="src-location" className="input" value={form.location} onChange={(e) => setForm((p) => ({ ...p, location: e.target.value }))} />
            </Field>
            <Field label="CV or portfolio link" htmlFor="src-cv" optional>
              <input id="src-cv" className="input" value={form.cvUrl} onChange={(e) => setForm((p) => ({ ...p, cvUrl: e.target.value }))} />
            </Field>
            <Field label="Status" htmlFor="src-status">
              <select id="src-status" className="input" value={form.status} onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}>
                {STATUSES.map((s) => <option key={s}>{s}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Skills summary" htmlFor="src-skills" optional hint="Used to estimate how well they match this role.">
            <textarea id="src-skills" className="textarea" rows={3} value={form.resumeText} onChange={(e) => setForm((p) => ({ ...p, resumeText: e.target.value }))} />
          </Field>
          <Field label="Notes" htmlFor="src-notes" optional>
            <textarea id="src-notes" className="textarea" rows={2} value={form.notes} onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))} />
          </Field>
          <div className="modal-foot inline">
            <button type="button" className="btn btn-ghost" onClick={() => setFormOpen(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary">Add candidate</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(toRemove)}
        title="Remove from pipeline?"
        message={toRemove ? `${toRemove.name} will be removed from your sourcing list for ${job.title}.` : ""}
        confirmLabel="Remove"
        onConfirm={() => { setSourcedCandidates((prev) => prev.filter((c) => c.id !== toRemove.id)); setToRemove(null); }}
        onCancel={() => setToRemove(null)}
      />
    </div>
  );
}
