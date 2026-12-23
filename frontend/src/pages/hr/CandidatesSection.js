import React, { useMemo, useState } from "react";
import { FiDownload, FiSearch, FiTrash2, FiUsers } from "react-icons/fi";
import { ConfirmDialog, EmptyState, ScoreBar, TierBadge } from "../../components/ui";
import { useToast } from "../../components/Toasts";
import { downloadDocument } from "../../lib/api";
import { ensureArray } from "../../lib/core";
import { formatDate, initials } from "../../lib/jobs";
import { useRanking } from "./useRanking";
import CandidateDrawer from "./CandidateDrawer";
import JobPicker from "./JobPicker";

export function rankingReportBody(job, ranked) {
  return {
    job_title: job.title,
    job_description: job.requirements,
    generated_at: new Date().toISOString(),
    applicants: ranked.map((a, idx) => ({
      rank: idx + 1,
      candidate_name: a.candidateName,
      candidate_email: a.candidateEmail,
      final_score: a.computedFinalScore ?? a.finalScore ?? 0,
      resume_score: a.resumeScore ?? 0,
      interview_score: a.computedInterviewScore ?? a.interviewScore ?? 0,
      qualification_assessment: a.ats?.qualification_assessment || "",
      strengths: ensureArray(a.ats?.strengths),
      weaknesses: ensureArray(a.ats?.weaknesses),
      interview_summary: a.interviewSummary || "",
      applied_at: a.createdAt || a.completedAt || "",
      completed_at: a.completedAt || "",
    })),
  };
}

export default function CandidatesSection({ store, job, onSelectJob }) {
  const { jobs, applications, setApplications } = store;
  const toast = useToast();
  const ranked = useRanking(applications, job);
  const [query, setQuery] = useState("");
  const [topN, setTopN] = useState("all");
  const [openId, setOpenId] = useState(null);
  const [downloading, setDownloading] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  const counts = useMemo(() => {
    const c = {};
    for (const a of applications) c[a.jobId] = (c[a.jobId] || 0) + 1;
    return c;
  }, [applications]);

  const shortlist = topN === "all" ? ranked : ranked.slice(0, Number(topN));
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return shortlist
      .map((a) => ({ ...a, rank: ranked.indexOf(a) + 1 }))
      .filter((a) => !q || `${a.candidateName} ${a.candidateEmail}`.toLowerCase().includes(q));
  }, [shortlist, ranked, query]);
  const open = visible.find((a) => a.id === openId) || ranked.map((a, i) => ({ ...a, rank: i + 1 })).find((a) => a.id === openId) || null;

  if (!job) {
    return <EmptyState icon={<FiUsers />} title="No roles yet">Create a role first. Its applicants will appear here, ranked by score.</EmptyState>;
  }

  async function downloadRanking() {
    setDownloading(true);
    try {
      const name = await downloadDocument("/generate_ranking_report", rankingReportBody(job, shortlist), "ranked_applicants_report.docx");
      toast.success(`Saved ${name}`, { title: "Shortlist report downloaded" });
    } catch (e) {
      toast.error(e.message, { title: "Download failed" });
    } finally {
      setDownloading(false);
    }
  }

  function clearForJob() {
    setApplications((prev) => prev.filter((a) => a.jobId !== job.id));
    setConfirmClear(false);
    toast.success(`All candidates for ${job.title} were removed.`);
  }

  return (
    <div className="stack-lg">
      <div className="section-toolbar wrap">
        <JobPicker jobs={jobs} job={job} onSelect={onSelectJob} counts={counts} />
        <div className="toolbar-group">
          <div className="search-input small-search">
            <FiSearch aria-hidden="true" />
            <input type="search" placeholder="Search candidates" aria-label="Search candidates" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          <select className="input select-sm" aria-label="Shortlist size" value={topN} onChange={(e) => setTopN(e.target.value)}>
            <option value="all">All candidates</option>
            <option value="3">Top 3</option>
            <option value="5">Top 5</option>
            <option value="10">Top 10</option>
            <option value="15">Top 15</option>
          </select>
          <button className="btn btn-primary" onClick={downloadRanking} disabled={!shortlist.length || downloading}>
            <FiDownload /> {downloading ? "Preparing…" : "Download shortlist"}
          </button>
        </div>
      </div>

      {ranked.length === 0 ? (
        <EmptyState icon={<FiUsers />} title="No applicants yet">
          Applicants for {job.title} appear here as soon as they finish their interview.
        </EmptyState>
      ) : visible.length === 0 ? (
        <EmptyState icon={<FiSearch />} title="No candidates match your search" action={<button className="btn btn-ghost" onClick={() => setQuery("")}>Clear search</button>} />
      ) : (
        <div className="table-wrap">
          <table className="table table-hover">
            <thead>
              <tr>
                <th className="col-rank">#</th>
                <th>Candidate</th>
                <th className="col-score">Final score</th>
                <th className="hide-mobile">Resume</th>
                <th className="hide-mobile">Interview</th>
                <th className="hide-tablet">Applied</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((a) => (
                <tr key={a.id} onClick={() => setOpenId(a.id)} tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter") setOpenId(a.id); }} aria-label={`Open ${a.candidateName}`}>
                  <td className="col-rank"><span className={`rank rank-${a.rank <= 3 ? a.rank : "n"}`}>{a.rank}</span></td>
                  <td>
                    <div className="person-cell">
                      <span className="avatar avatar-sm" aria-hidden="true">{initials(a.candidateName)}</span>
                      <div>
                        <strong>{a.candidateName}</strong>
                        <div className="muted small">{a.candidateEmail || "—"}</div>
                      </div>
                    </div>
                  </td>
                  <td className="col-score">
                    <ScoreBar score={a.computedFinalScore} />
                    <TierBadge score={a.computedFinalScore} />
                  </td>
                  <td className="hide-mobile">{Math.round(a.resumeScore ?? 0)}</td>
                  <td className="hide-mobile">{Math.round(a.computedInterviewScore ?? 0)}</td>
                  <td className="hide-tablet muted small">{formatDate(a.completedAt || a.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {ranked.length > 0 && (
        <div className="danger-zone">
          <button className="btn btn-ghost danger-text btn-sm" onClick={() => setConfirmClear(true)}><FiTrash2 /> Remove all candidates for this role</button>
        </div>
      )}

      <CandidateDrawer key={open?.id || "none"} application={open} job={job} rank={open?.rank} onClose={() => setOpenId(null)} store={store} />

      <ConfirmDialog
        open={confirmClear}
        title="Remove all candidates?"
        message={`All ${ranked.length} applications for ${job.title} will be deleted. This can't be undone.`}
        confirmLabel="Remove all"
        onConfirm={clearForJob}
        onCancel={() => setConfirmClear(false)}
      />
    </div>
  );
}
