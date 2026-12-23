import React, { useState } from "react";
import { FiAlertTriangle, FiDownload, FiMail, FiTrash2 } from "react-icons/fi";
import { ConfirmDialog, Drawer, RichText, ScoreRing, TierBadge } from "../../components/ui";
import { useToast } from "../../components/Toasts";
import { downloadDocument } from "../../lib/api";
import { detectLikelyAiAnswer, ensureArray } from "../../lib/core";
import { formatDate, initials } from "../../lib/jobs";
import { languageLabel } from "../../lib/config";

export function candidateReportBody(app, job) {
  return {
    applicant_name: app.candidateName,
    job_role: job.title,
    job_description: job.requirements,
    resume_content: app.resumeExtracted || "",
    ats_evaluation: app.ats,
    interview_questions: app.interviews,
    interview_summary: app.interviewSummary,
    language: app.language || "en-US",
    final_score: app.computedFinalScore ?? app.finalScore,
    resume_score: app.resumeScore,
    interview_score: app.computedInterviewScore ?? app.interviewScore,
    weight_resume: job.weightResume,
    weight_interview: job.weightInterview,
    interview_started_at: app.startedAt,
    interview_completed_at: app.completedAt,
  };
}

export default function CandidateDrawer({ application: app, job, rank, onClose, store }) {
  const toast = useToast();
  const [downloading, setDownloading] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [tab, setTab] = useState("summary");
  if (!app || !job) return null;

  async function download() {
    setDownloading(true);
    try {
      const name = await downloadDocument("/generate_summary_document", candidateReportBody(app, job), "candidate_report.docx");
      toast.success(`Saved ${name}`, { title: "Report downloaded" });
    } catch (e) {
      toast.error(e.message, { title: "Download failed" });
    } finally {
      setDownloading(false);
    }
  }

  function remove() {
    store.setApplications((prev) => prev.filter((a) => a.id !== app.id));
    setConfirmRemove(false);
    toast.success(`${app.candidateName} was removed from ${job.title}.`);
    onClose();
  }

  const ats = app.ats || {};
  const qas = ensureArray(app.interviews);

  return (
    <Drawer
      open
      onClose={onClose}
      title="Candidate"
      footer={(
        <>
          <button className="btn btn-ghost danger-text" onClick={() => setConfirmRemove(true)}><FiTrash2 /> Remove</button>
          <button className="btn btn-primary" onClick={download} disabled={downloading}>
            <FiDownload /> {downloading ? "Preparing report…" : "Download report (Word)"}
          </button>
        </>
      )}
    >
      <div className="cand-head">
        <span className="avatar avatar-lg" aria-hidden="true">{initials(app.candidateName)}</span>
        <div>
          <h3>{app.candidateName}</h3>
          {app.candidateEmail && <a className="muted small" href={`mailto:${app.candidateEmail}`}><FiMail /> {app.candidateEmail}</a>}
          <div className="muted small">{job.title}{rank ? ` · Ranked #${rank}` : ""} · Applied {formatDate(app.completedAt || app.createdAt)}{app.language ? ` · ${languageLabel(app.language)}` : ""}</div>
        </div>
      </div>

      <div className="score-panel">
        <div className="score-main">
          <ScoreRing score={app.computedFinalScore ?? app.finalScore} size={84} label="Final score" />
          <div>
            <span className="small muted">Final score</span>
            <TierBadge score={app.computedFinalScore ?? app.finalScore} />
          </div>
        </div>
        <div className="score-parts">
          <div><span className="muted small">Resume ({Math.round(job.weightResume * 100)}%)</span><strong>{Math.round(app.resumeScore ?? 0)}</strong></div>
          <div><span className="muted small">Interview ({Math.round(job.weightInterview * 100)}%)</span><strong>{Math.round(app.computedInterviewScore ?? app.interviewScore ?? 0)}</strong></div>
        </div>
      </div>

      <div className="tabs" role="tablist">
        {[["summary", "Summary"], ["interview", `Interview (${qas.length})`], ["resume", "Resume"]].map(([key, label]) => (
          <button key={key} role="tab" aria-selected={tab === key} className={`tab ${tab === key ? "is-active" : ""}`} onClick={() => setTab(key)}>{label}</button>
        ))}
      </div>

      {tab === "summary" && (
        <div className="stack">
          {ats.qualification_assessment && (
            <section>
              <h4>Resume assessment</h4>
              <p>{ats.qualification_assessment}</p>
            </section>
          )}
          <div className="grid-2 tight">
            <section>
              <h4>Strengths</h4>
              {ensureArray(ats.strengths).length ? <ul className="plain-list good">{ensureArray(ats.strengths).map((s, i) => <li key={i}>{String(s)}</li>)}</ul> : <p className="muted">—</p>}
            </section>
            <section>
              <h4>Gaps</h4>
              {ensureArray(ats.weaknesses).length ? <ul className="plain-list warn">{ensureArray(ats.weaknesses).map((s, i) => <li key={i}>{String(s)}</li>)}</ul> : <p className="muted">—</p>}
            </section>
          </div>
          {(ensureArray(ats.keywords_matched).length > 0 || ensureArray(ats.keywords_missing).length > 0) && (
            <section>
              <h4>Keywords</h4>
              <div className="chips">
                {ensureArray(ats.keywords_matched).map((k, i) => <span key={`m${i}`} className="chip chip-good">{String(k)}</span>)}
                {ensureArray(ats.keywords_missing).map((k, i) => <span key={`x${i}`} className="chip chip-missing" title="Missing from resume">{String(k)}</span>)}
              </div>
            </section>
          )}
          <section>
            <h4>Interview summary</h4>
            <RichText text={app.interviewSummary} />
          </section>
        </div>
      )}

      {tab === "interview" && (
        <ol className="qa-list">
          {qas.length === 0 && <p className="muted">No interview answers recorded.</p>}
          {qas.map((qa, i) => {
            const ai = detectLikelyAiAnswer(qa.answer);
            return (
              <li key={i} className="qa-card">
                <div className="qa-q"><span className="qa-num">Q{i + 1}</span>{qa.question}</div>
                <div className="qa-a">{qa.answer || <span className="muted">No answer</span>}</div>
                {ai.detected && <div className="qa-flag"><FiAlertTriangle /> This answer reads like AI-generated text ({ai.reasons.slice(0, 2).join(", ")}).</div>}
                {qa.feedback && <div className="qa-f"><span className="small muted">Interviewer notes</span>{qa.feedback}</div>}
              </li>
            );
          })}
        </ol>
      )}

      {tab === "resume" && (
        <div className="resume-text">{app.resumeExtracted || <span className="muted">No resume text available.</span>}</div>
      )}

      <ConfirmDialog
        open={confirmRemove}
        title="Remove this candidate?"
        message={`${app.candidateName}'s application for ${job.title} will be deleted. This can't be undone.`}
        confirmLabel="Remove candidate"
        onConfirm={remove}
        onCancel={() => setConfirmRemove(false)}
      />
    </Drawer>
  );
}
