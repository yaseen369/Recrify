import React, { useState } from "react";
import {
  FiAlertTriangle, FiCheck, FiCheckCircle, FiDownload, FiInfo, FiMail, FiMessageCircle, FiMinusCircle,
  FiHelpCircle, FiPhone, FiStar, FiTrash2, FiUpload, FiXCircle,
} from "react-icons/fi";
import { ConfirmDialog, Drawer, RichText, ScoreRing, Spinner, StatusBadge, TierBadge } from "../../components/ui";
import { useToast } from "../../components/Toasts";
import { downloadDocument } from "../../lib/api";
import { detectLikelyAiAnswer, ensureArray } from "../../lib/core";
import { STAGES, formatDate, initials, questionsFor, realEmail, stageLabel } from "../../lib/jobs";
import { useMoveStage } from "./stages";
import { languageLabel } from "../../lib/config";
import { t } from "../../lib/i18n";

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
    weight_interview: 1 - job.weightResume,
    interview_started_at: app.startedAt,
    interview_completed_at: app.completedAt,
  };
}

// Ready-to-send messages, written in the language the candidate interviewed in.
export function messageTemplate(kind, app, job, companyName) {
  const first = String(app.candidateName || "").trim().split(/\s+/)[0] || "";
  const ar = /^ar/i.test(app.language || "");
  if (ar) {
    const subject = `طلبك لوظيفة ${job.title} لدى ${companyName}`;
    const body = kind === "interview"
      ? `مرحباً ${first}،\n\nشكراً لتقديمك على وظيفة ${job.title}. نود دعوتك إلى مقابلة مع فريقنا.\n\nيرجى إخبارنا بالأوقات المناسبة لك خلال الأيام القادمة.\n\nمع التحية،\n${companyName}`
      : kind === "offer"
        ? `مرحباً ${first}،\n\nيسعدنا أن نقدم لك عرضاً لوظيفة ${job.title}. سنرسل لك تفاصيل العرض قريباً، ويسعدنا الإجابة عن أي سؤال.\n\nمع التحية،\n${companyName}`
      : kind === "shortlisted"
      ? `مرحباً ${first}،\n\nشكراً لتقديمك على وظيفة ${job.title}. يسعدنا إبلاغك بأنك انتقلت إلى المرحلة التالية، ونود تحديد موعد لمقابلة.\n\nيرجى إخبارنا بالأوقات المناسبة لك خلال الأيام القادمة.\n\nمع التحية،\n${companyName}`
      : kind === "hired"
        ? `مرحباً ${first}،\n\nيسعدنا أن نقدم لك عرضاً لوظيفة ${job.title}. سنتواصل معك قريباً بتفاصيل العرض والخطوات التالية.\n\nمع التحية،\n${companyName}`
        : `مرحباً ${first}،\n\nشكراً لاهتمامك بوظيفة ${job.title} وللوقت الذي خصصته للتقديم. بعد مراجعة دقيقة، قررنا المضي قدماً مع مرشحين آخرين لهذه الوظيفة.\n\nنتمنى لك التوفيق، ونرحب بتقديمك على وظائفنا القادمة.\n\nمع التحية،\n${companyName}`;
    return { subject, body };
  }
  const subject = `Your application for ${job.title} at ${companyName}`;
  const body = kind === "interview"
    ? `Hi ${first},\n\nThank you for applying for the ${job.title} role. We'd like to invite you to an interview with our team.\n\nPlease reply with a few times that suit you over the coming days.\n\nBest regards,\n${companyName}`
    : kind === "offer"
      ? `Hi ${first},\n\nWe're delighted to offer you the ${job.title} role. We'll send the details of the offer shortly, and we're happy to answer any questions.\n\nBest regards,\n${companyName}`
    : kind === "shortlisted"
    ? `Hi ${first},\n\nThank you for applying for the ${job.title} role. We're pleased to let you know you've moved to the next stage, and we'd like to arrange an interview.\n\nPlease reply with a few times that suit you over the coming days.\n\nBest regards,\n${companyName}`
    : kind === "hired"
      ? `Hi ${first},\n\nWe're delighted to offer you the ${job.title} role. We'll be in touch shortly with the details of the offer and next steps.\n\nBest regards,\n${companyName}`
      : `Hi ${first},\n\nThank you for your interest in the ${job.title} role and for the time you put into your application. After careful review, we've decided to move forward with other candidates for this position.\n\nWe wish you the very best, and you're welcome to apply for future roles with us.\n\nBest regards,\n${companyName}`;
  return { subject, body };
}

function whatsappLink(phone, text) {
  const digits = String(phone || "").replace(/[^\d]/g, "");
  if (digits.length < 8) return "";
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

const MET_ICON = { yes: <FiCheckCircle />, partly: <FiMinusCircle />, no: <FiXCircle /> };

export default function CandidateDrawer({ application: app, job, rank, onClose, ws, companyName }) {
  const toast = useToast();
  const [downloading, setDownloading] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [tab, setTab] = useState("summary");
  const [notes, setNotes] = useState(app?.notes || "");
  const [savingNotes, setSavingNotes] = useState(false);
  const [deciding, setDeciding] = useState("");
  const { move } = useMoveStage(ws);
  if (!app || !job) return null;
  const company = companyName || ws?.company?.name || t("Our team");
  const status = app.status || "new";

  async function download() {
    setDownloading(true);
    try {
      const name = await downloadDocument("/generate_summary_document", candidateReportBody(app, job), "candidate_report.docx");
      toast.success(t("Saved {name}", { name }), { title: t("Report downloaded") });
    } catch (e) {
      toast.error(e.message, { title: t("Download failed") });
    } finally {
      setDownloading(false);
    }
  }

  async function decide(next) {
    setDeciding(next);
    await move(app, next);
    setDeciding("");
  }

  async function saveNotes() {
    setSavingNotes(true);
    try {
      await ws.actions.updateApplication(app.id, { notes });
      toast.success(t("Note saved."));
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSavingNotes(false);
    }
  }

  async function remove() {
    setRemoving(true);
    try {
      await ws.actions.deleteApplication(app.id);
      setConfirmRemove(false);
      toast.success(t("{name} was removed from {title}.", { name: app.candidateName, title: job.title }));
      onClose();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setRemoving(false);
    }
  }

  const ats = app.ats || {};
  const qas = ensureArray(app.interviews);
  const reqs = ensureArray(ats.requirements);
  const final = app.computedFinalScore ?? app.finalScore ?? 0;
  const interviewScore = app.computedInterviewScore ?? app.interviewScore ?? 0;
  const wr = Math.round((job.weightResume ?? 0.6) * 100);
  const msgKind = status === "new" ? "" : status;
  const msg = msgKind ? messageTemplate(msgKind, app, job, company) : null;
  const email = realEmail(app);
  const cvOnly = Boolean(app.cvOnly);
  const mustMissing = ensureArray(ats.must_have_missing);
  const questions = questionsFor(app);
  const mailHref = msg && email ? `mailto:${email}?subject=${encodeURIComponent(msg.subject)}&body=${encodeURIComponent(msg.body)}` : "";
  const waHref = msg && app.candidatePhone ? whatsappLink(app.candidatePhone, msg.body) : "";
  const summaryText = ats.summary || ats.qualification_assessment;

  return (
    <Drawer
      open
      onClose={onClose}
      title={t("Candidate")}
      footer={(
        <>
          <button className="btn btn-ghost danger-text" onClick={() => setConfirmRemove(true)}><FiTrash2 /> {t("Remove")}</button>
          <button className="btn btn-secondary" onClick={download} disabled={downloading}>
            <FiDownload /> {downloading ? t("Preparing report…") : t("Download report (Word)")}
          </button>
        </>
      )}
    >
      <div className="cand-head">
        <span className="avatar avatar-lg" aria-hidden="true">{initials(app.candidateName)}</span>
        <div>
          <h3 dir="auto">{app.candidateName} <StatusBadge status={status} /></h3>
          <div className="contact-row">
            {email ? <a className="muted small ltr-inline" href={`mailto:${email}`}><FiMail /> {email}</a> : <span className="muted small">{t("No email found in the CV")}</span>}
            {app.candidatePhone && <a className="muted small ltr-inline" href={`tel:${app.candidatePhone.replace(/\s+/g, "")}`}><FiPhone /> {app.candidatePhone}</a>}
          </div>
          <div className="muted small">
            {job.title}{rank ? ` · ${t("Ranked #{n}", { n: rank })}` : ""} · {cvOnly ? t("Added {date}", { date: formatDate(app.createdAt) }) : t("Applied {date}", { date: formatDate(app.completedAt || app.createdAt) })}{app.language ? ` · ${languageLabel(app.language)}` : ""}
          </div>
          {cvOnly && (
            <div className="muted small"><FiUpload aria-hidden="true" /> {t("Added from a CV")}{ats.file_name ? <> · <span dir="auto">{ats.file_name}</span></> : null}{ats.scanned ? ` · ${t("read from a scan")}` : ""}</div>
          )}
        </div>
      </div>

      <div className="stage-bar" role="group" aria-label={t("Hiring stage")}>
        <span className="small muted stage-bar-label">{t("Hiring stage")}</span>
        <div className="stage-steps">
          {STAGES.filter((s) => s !== "rejected").map((s) => (
            <button key={s} type="button" className={`stage-step ${status === s ? "is-current" : ""} ${STAGES.indexOf(s) < STAGES.indexOf(status) && status !== "rejected" ? "is-done" : ""}`}
              aria-pressed={status === s} onClick={() => decide(s)} disabled={Boolean(deciding)}>
              {deciding === s ? <Spinner /> : s === "hired" ? <FiCheck aria-hidden="true" /> : s === "shortlisted" ? <FiStar aria-hidden="true" /> : null} {stageLabel(s)}
            </button>
          ))}
          <button type="button" className={`stage-step stage-reject ${status === "rejected" ? "is-current" : ""}`} aria-pressed={status === "rejected"} onClick={() => decide("rejected")} disabled={Boolean(deciding)}>
            {deciding === "rejected" ? <Spinner /> : <FiXCircle aria-hidden="true" />} {t("Not moving forward")}
          </button>
        </div>
        {ws?.kind === "company" && ws?.company?.notifyCandidates !== false && !cvOnly && (
          <p className="small muted stage-note">{t("Applicants get an email when you move them, if email is set up. You can turn this off in Settings.")}</p>
        )}
      </div>
      {msg && (mailHref || waHref) && (
        <div className="message-row">
          <span className="small muted">{t("Let the candidate know:")}</span>
          {mailHref && <a className="btn btn-ghost btn-sm" href={mailHref}><FiMail /> {t("Email")}</a>}
          {waHref && <a className="btn btn-ghost btn-sm" href={waHref} target="_blank" rel="noreferrer noopener"><FiMessageCircle /> {t("WhatsApp")}</a>}
        </div>
      )}

      <div className="score-panel">
        <div className="score-main">
          <ScoreRing score={final} size={84} label={t("Final score")} />
          <div>
            <span className="small muted">{t("Final score")}</span>
            <TierBadge score={final} />
          </div>
        </div>
        <div className="score-parts">
          <div><span className="muted small">{cvOnly ? t("Resume") : t("Resume ({w}%)", { w: wr })}</span><strong>{Math.round(app.resumeScore ?? 0)}</strong></div>
          <div><span className="muted small">{cvOnly ? t("Interview") : t("Interview ({w}%)", { w: 100 - wr })}</span><strong>{cvOnly ? t("Not yet") : Math.round(interviewScore)}</strong></div>
        </div>
      </div>
      {cvOnly ? (
        <p className="formula small muted">{t("Scored from the CV only. To add an interview, invite them to apply on your careers page.")}</p>
      ) : (
        <p className="formula small muted ltr-inline">
          {t("How it's worked out: resume {r} × {wr}% + interview {i} × {wi}% = {f}", { r: Math.round(app.resumeScore ?? 0), wr, i: Math.round(interviewScore), wi: 100 - wr, f: final })}
        </p>
      )}
      {mustMissing.length > 0 && (
        <div className="alert alert-warn compact" role="status">
          <FiAlertTriangle aria-hidden="true" /> <span>{t("Missing a must-have: {list}. The resume score is capped at 35.", { list: mustMissing.join(", ") })}</span>
        </div>
      )}

      <div className="tabs" role="tablist">
        {[["summary", t("Why this score")], ["interview", t("Interview ({n})", { n: qas.length })], ["resume", t("Resume")], ["notes", t("Notes")]].map(([key, label]) => (
          <button key={key} role="tab" aria-selected={tab === key} className={`tab ${tab === key ? "is-active" : ""}`} onClick={() => setTab(key)}>{label}{key === "notes" && app.notes ? " •" : ""}</button>
        ))}
      </div>

      {tab === "summary" && (
        <div className="stack">
          <div className="ai-note small"><FiInfo aria-hidden="true" /> {t("These are AI suggestions to help you review. Check the evidence; your team makes the decision.")}</div>
          {summaryText && (
            <section>
              <h4>{t("Resume assessment")}</h4>
              <p dir="auto">{summaryText}</p>
            </section>
          )}
          {reqs.length > 0 && (
            <section>
              <h4>{t("Requirements")}</h4>
              <ul className="req-list">
                {reqs.map((r, i) => (
                  <li key={i} className={`req req-${r.met}`}>
                    <span className="req-icon" aria-label={{ yes: t("Met"), partly: t("Partly met"), no: t("Not shown") }[r.met]}>{MET_ICON[r.met] || MET_ICON.no}</span>
                    <div>
                      <strong dir="auto">{r.requirement}</strong>
                      {(r.mustHave || r.weight > 1) && (
                        <span className="req-tags">
                          {r.mustHave && <span className="chip chip-must">{t("Must-have")}</span>}
                          {r.weight > 1 && <span className="chip chip-weight">{t("Weight ×{n}", { n: r.weight })}</span>}
                        </span>
                      )}
                      {r.evidence ? <q dir="auto">{r.evidence}</q> : <span className="muted small req-none">{t("No evidence found in the resume.")}</span>}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {questions.length > 0 && (
            <section>
              <h4><FiHelpCircle aria-hidden="true" /> {t("Questions to ask")}</h4>
              <ol className="question-list">{questions.map((q, i) => <li key={i} dir="auto">{q}</li>)}</ol>
            </section>
          )}
          <div className="grid-2 tight">
            <section>
              <h4>{t("Strengths")}</h4>
              {ensureArray(ats.strengths).length ? <ul className="plain-list good">{ensureArray(ats.strengths).map((s, i) => <li key={i} dir="auto">{String(s)}</li>)}</ul> : <p className="muted">—</p>}
            </section>
            <section>
              <h4>{t("Gaps")}</h4>
              {ensureArray(ats.weaknesses).length ? <ul className="plain-list warn">{ensureArray(ats.weaknesses).map((s, i) => <li key={i} dir="auto">{String(s)}</li>)}</ul> : <p className="muted">—</p>}
            </section>
          </div>
          {(ensureArray(ats.keywords_matched).length > 0 || ensureArray(ats.keywords_missing).length > 0) && (
            <section>
              <h4>{t("Keywords")}</h4>
              <div className="chips">
                {ensureArray(ats.keywords_matched).map((k, i) => <span key={`m${i}`} className="chip chip-good">{String(k)}</span>)}
                {ensureArray(ats.keywords_missing).map((k, i) => <span key={`x${i}`} className="chip chip-missing" title={t("Missing from resume")}>{String(k)}</span>)}
              </div>
            </section>
          )}
          <section>
            <h4>{t("Interview summary")}</h4>
            <RichText text={app.interviewSummary} />
          </section>
        </div>
      )}

      {tab === "interview" && (
        <ol className="qa-list">
          {qas.length === 0 && <p className="muted">{t("No interview answers recorded.")}</p>}
          {qas.map((qa, i) => {
            const ai = detectLikelyAiAnswer(qa.answer);
            const hasScore = qa.score !== undefined && qa.score !== null && Number.isFinite(Number(qa.score));
            return (
              <li key={i} className="qa-card">
                <div className="qa-q">
                  <span className="qa-num">{t("Q{n}", { n: i + 1 })}</span>
                  <span dir="auto">{qa.question}</span>
                  {hasScore && <span className={`qa-score tier-${Number(qa.score) >= 75 ? "strong" : Number(qa.score) >= 50 ? "fair" : "low"}`}>{Math.round(Number(qa.score))}</span>}
                </div>
                <div className="qa-a" dir="auto">{qa.answer || <span className="muted">{t("No answer")}</span>}</div>
                {qa.reason && <div className="qa-reason small" dir="auto"><strong>{t("Why this score:")}</strong> {qa.reason}</div>}
                {ai.detected && <div className="qa-flag"><FiAlertTriangle /> {t("This answer reads like AI-generated text.")}</div>}
                {qa.feedback && <div className="qa-f"><span className="small muted">{t("Interviewer notes")}</span><span dir="auto">{qa.feedback}</span></div>}
              </li>
            );
          })}
        </ol>
      )}

      {tab === "resume" && (
        <div className="resume-text" dir="auto">{app.resumeExtracted || <span className="muted">{t("No resume text available.")}</span>}</div>
      )}

      {tab === "notes" && (
        <div className="stack">
          <label className="small muted" htmlFor="cand-notes">{t("Private notes for your team. Candidates never see these.")}</label>
          <textarea id="cand-notes" className="textarea" dir="auto" rows={7} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={5000}
            placeholder={t("e.g. Strong on databases. Call on Sunday to arrange a second interview.")} />
          <div className="form-actions end">
            <button className="btn btn-primary" onClick={saveNotes} disabled={savingNotes || notes === (app.notes || "")}>{savingNotes ? <Spinner /> : t("Save note")}</button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmRemove}
        busy={removing}
        title={t("Remove this candidate?")}
        message={t("{name}'s application for {title} will be deleted. This can't be undone.", { name: app.candidateName, title: job.title })}
        confirmLabel={t("Remove candidate")}
        onConfirm={remove}
        onCancel={() => setConfirmRemove(false)}
      />
    </Drawer>
  );
}
