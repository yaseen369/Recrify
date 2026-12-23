import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  FiAlertCircle, FiArrowLeft, FiArrowRight, FiCheckCircle, FiEdit3, FiFileText, FiMic,
  FiRefreshCw, FiUploadCloud, FiVolume2, FiX,
} from "react-icons/fi";
import { PublicLayout } from "../components/SiteLayout";
import { Field, Spinner, Stepper } from "../components/ui";
import { LANGUAGES } from "../lib/config";
import { uploadResume } from "../lib/api";
import {
  clamp, ensureArray, normalizeAts, questionLimitFromJob, safeInterviewScoreFromAnswers, scoreFromInterview, uid,
} from "../lib/core";
import { jobLocation } from "../lib/jobs";
import { useInterview } from "../hooks/useInterview";
import InterviewRoom from "./InterviewRoom";
import NotFound from "./NotFound";

const STEPS = ["Your details", "Resume", "Interview", "Done"];
const MAX_MB = 5;
const ACCEPTED = ["pdf", "docx", "txt"];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function fileExt(name) {
  return String(name || "").split(".").pop().toLowerCase();
}
function formatBytes(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export function buildApplicationRecord({ job, candidate, ats, resumeText, interviews, summary, startedAt }) {
  const atsNormalized = normalizeAts(ats);
  const resumeScore = clamp(Number(atsNormalized.match_score), 0, 100);
  const interviewScore = safeInterviewScoreFromAnswers(interviews) ?? scoreFromInterview(interviews, questionLimitFromJob(job));
  const finalScore = clamp(Math.round(resumeScore * job.weightResume + interviewScore * job.weightInterview), 0, 100);
  const now = new Date().toISOString();
  return {
    id: uid("app"),
    jobId: job.id,
    jobTitle: job.title,
    candidateName: candidate.fullName?.trim() || "Unnamed Applicant",
    candidateEmail: (candidate.email || "").trim().toLowerCase(),
    language: candidate.language,
    resumeScore,
    interviewScore,
    finalScore,
    ats: atsNormalized,
    interviewSummary: summary || "",
    interviews: ensureArray(interviews),
    resumeExtracted: resumeText || "",
    startedAt: startedAt || now,
    completedAt: now,
    createdAt: now,
  };
}

export default function ApplyPage({ job, onSubmit }) {
  const [step, setStep] = useState(0);
  const [candidate, setCandidate] = useState({ fullName: "", email: "", language: "en-US" });
  const [touched, setTouched] = useState({});
  const [file, setFile] = useState(null);
  const [fileError, setFileError] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState(null);
  const [ats, setAts] = useState(null);
  const [resumeText, setResumeText] = useState("");
  const [answerMode, setAnswerMode] = useState("text");
  const [readAloud, setReadAloud] = useState(true);
  const fileInputRef = useRef(null);
  const savedRef = useRef(false);

  const interview = useInterview({
    job,
    language: candidate.language,
    resumeText,
    answerMode,
    readAloud,
  });

  const errors = useMemo(() => ({
    fullName: candidate.fullName.trim().length < 2 ? "Please enter your full name." : "",
    email: !candidate.email.trim() ? "Please enter your email address." : !EMAIL_RE.test(candidate.email.trim()) ? "Please enter a valid email address, like name@example.com." : "",
  }), [candidate]);

  // Save the application once the interview finishes.
  useEffect(() => {
    if (interview.phase !== "complete" || savedRef.current || !job) return;
    savedRef.current = true;
    onSubmit(buildApplicationRecord({
      job, candidate, ats, resumeText,
      interviews: interview.interviews,
      summary: interview.summary,
      startedAt: interview.startedAt,
    }));
    setStep(3);
    window.scrollTo?.(0, 0);
  }, [interview.phase, interview.interviews, interview.summary, interview.startedAt, job, candidate, ats, resumeText, onSubmit]);

  // Warn before leaving in the middle of an interview.
  const inProgress = step === 2 && ["connecting", "answering", "reviewing", "finishing"].includes(interview.phase);
  useEffect(() => {
    if (!inProgress) return undefined;
    const onBeforeUnload = (e) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [inProgress]);

  if (!job) return <NotFound title="This role isn't available" message="It may have been filled or removed. Take a look at the other open roles." />;

  function chooseFile(f) {
    setUploadError(null);
    if (!f) return;
    if (!ACCEPTED.includes(fileExt(f.name))) {
      setFileError("Please choose a PDF, Word (.docx) or text (.txt) file.");
      return;
    }
    if (f.size > MAX_MB * 1024 * 1024) {
      setFileError(`This file is ${formatBytes(f.size)}. The limit is ${MAX_MB} MB.`);
      return;
    }
    if (f.size === 0) {
      setFileError("This file is empty. Please choose another one.");
      return;
    }
    setFileError("");
    setFile(f);
    setAts(null);
    setResumeText("");
  }

  function goToResume(e) {
    e?.preventDefault();
    setTouched({ fullName: true, email: true });
    if (errors.fullName || errors.email) return;
    setStep(1);
  }

  async function analyzeResume() {
    if (!file) {
      setFileError("Please choose your resume file first.");
      return;
    }
    if (ats) {
      setStep(2);
      return;
    }
    setUploading(true);
    setUploadError(null);
    try {
      const data = await uploadResume({ file, job, language: candidate.language });
      setAts(data?.evaluation || null);
      setResumeText(data?.extracted_resume_text || "");
      setStep(2);
      window.scrollTo?.(0, 0);
    } catch (e) {
      setUploadError({ message: e.message, detail: e.detail });
    } finally {
      setUploading(false);
    }
  }

  function leaveInterview() {
    if (inProgress && !window.confirm("Leave the interview? Your answers so far won't be saved.")) return;
    window.location.hash = `#/jobs/${encodeURIComponent(job.id)}`;
  }

  const questionCount = job.questionCount || 4;

  return (
    <PublicLayout
      minimalHeader
      headerExtra={step < 3 && (
        <button className="btn btn-ghost btn-sm" onClick={leaveInterview}><FiX /> Exit application</button>
      )}
    >
      <div className="container narrow section apply">
        <div className="apply-head">
          <span className="eyebrow">Applying for</span>
          <h1>{job.title}</h1>
          {jobLocation(job) && <p className="muted">{jobLocation(job)}</p>}
        </div>
        <Stepper steps={STEPS} current={step} />

        {step === 0 && (
          <form className="card form-card" onSubmit={goToResume} noValidate>
            <h2>Tell us about yourself</h2>
            <p className="muted">We'll use these details to contact you about this role.</p>
            <Field label="Full name" htmlFor="fullName" error={touched.fullName && errors.fullName}>
              <input
                id="fullName"
                className="input"
                autoComplete="name"
                value={candidate.fullName}
                onChange={(e) => setCandidate((p) => ({ ...p, fullName: e.target.value }))}
                onBlur={() => setTouched((t) => ({ ...t, fullName: true }))}
                placeholder="e.g. Sara Ahmed"
              />
            </Field>
            <Field label="Email" htmlFor="email" error={touched.email && errors.email}>
              <input
                id="email"
                className="input"
                type="email"
                autoComplete="email"
                inputMode="email"
                value={candidate.email}
                onChange={(e) => setCandidate((p) => ({ ...p, email: e.target.value }))}
                onBlur={() => setTouched((t) => ({ ...t, email: true }))}
                placeholder="name@example.com"
              />
            </Field>
            <Field label="Interview language" htmlFor="language" hint="Questions and feedback will be in this language.">
              <select
                id="language"
                className="input"
                value={candidate.language}
                onChange={(e) => setCandidate((p) => ({ ...p, language: e.target.value }))}
              >
                {LANGUAGES.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
              </select>
            </Field>
            <div className="form-actions">
              <a className="btn btn-ghost" href={`#/jobs/${encodeURIComponent(job.id)}`}><FiArrowLeft /> Back to role</a>
              <button className="btn btn-primary" type="submit">Continue <FiArrowRight /></button>
            </div>
          </form>
        )}

        {step === 1 && (
          <div className="card form-card">
            <h2>Upload your resume</h2>
            <p className="muted">We'll compare it with the role's requirements. PDF, Word (.docx) or text, up to {MAX_MB} MB.</p>

            {!file ? (
              <div
                className={`dropzone ${dragOver ? "is-over" : ""} ${fileError ? "has-error" : ""}`}
                onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => { e.preventDefault(); setDragOver(false); chooseFile(e.dataTransfer.files?.[0]); }}
                onClick={() => fileInputRef.current?.click()}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fileInputRef.current?.click(); } }}
                role="button"
                tabIndex={0}
                aria-label="Choose resume file"
              >
                <FiUploadCloud className="dropzone-icon" aria-hidden="true" />
                <strong>Drag your resume here, or <span className="link">browse</span></strong>
                <span className="muted small">PDF, DOCX or TXT · up to {MAX_MB} MB</span>
              </div>
            ) : (
              <div className="file-pill">
                <FiFileText aria-hidden="true" />
                <div>
                  <strong>{file.name}</strong>
                  <span className="muted small">{formatBytes(file.size)}{ats ? " · Analyzed" : ""}</span>
                </div>
                {!uploading && (
                  <button className="btn btn-ghost btn-sm" onClick={() => { setFile(null); setAts(null); setResumeText(""); setUploadError(null); }}>
                    Replace
                  </button>
                )}
              </div>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.docx,.txt"
              className="visually-hidden"
              aria-label="Resume file"
              data-testid="resume-input"
              onChange={(e) => { chooseFile(e.target.files?.[0]); e.target.value = ""; }}
            />
            {fileError && <div className="field-error" role="alert">{fileError}</div>}

            {uploading && (
              <div className="progress-note">
                <Spinner label="Reading your resume and comparing it with the role…" />
                <p className="muted small">This usually takes 10 to 30 seconds. Please keep this page open.</p>
              </div>
            )}

            {uploadError && (
              <div className="alert alert-error" role="alert">
                <FiAlertCircle aria-hidden="true" />
                <div>
                  <strong>{uploadError.message}</strong>
                  {uploadError.detail && <details><summary>Technical details</summary><code>{uploadError.detail}</code></details>}
                </div>
              </div>
            )}

            <div className="form-actions">
              <button className="btn btn-ghost" onClick={() => setStep(0)} disabled={uploading}><FiArrowLeft /> Back</button>
              <button className="btn btn-primary" onClick={analyzeResume} disabled={uploading || !file}>
                {uploading ? "Analyzing…" : uploadError ? <><FiRefreshCw /> Try again</> : <>Continue <FiArrowRight /></>}
              </button>
            </div>
          </div>
        )}

        {step === 2 && interview.phase === "idle" && (
          <div className="card form-card">
            <h2>Before you start the interview</h2>
            <ul className="check-list">
              <li>{questionCount} questions about your experience and the role.</li>
              <li>Each question has its own timer, shown on screen. When time runs out, what you've written is sent.</li>
              <li>Find a quiet place and keep this page open until you finish.</li>
            </ul>

            <fieldset className="choice-group">
              <legend>How would you like to answer?</legend>
              <label className={`choice ${answerMode === "text" ? "is-selected" : ""}`}>
                <input type="radio" name="mode" value="text" checked={answerMode === "text"} onChange={() => setAnswerMode("text")} />
                <FiEdit3 aria-hidden="true" />
                <span><strong>Type my answers</strong><span className="muted small">Write each answer in a text box.</span></span>
              </label>
              <label className={`choice ${answerMode === "voice" ? "is-selected" : ""}`}>
                <input type="radio" name="mode" value="voice" checked={answerMode === "voice"} onChange={() => setAnswerMode("voice")} />
                <FiMic aria-hidden="true" />
                <span><strong>Speak my answers</strong><span className="muted small">Recording starts after each question. You can edit the text before sending.</span></span>
              </label>
            </fieldset>

            <label className="switch-row">
              <input type="checkbox" checked={readAloud} onChange={(e) => setReadAloud(e.target.checked)} />
              <span className="switch" aria-hidden="true" />
              <span><FiVolume2 aria-hidden="true" /> Read each question aloud</span>
            </label>

            <div className="form-actions">
              <button className="btn btn-ghost" onClick={() => setStep(1)}><FiArrowLeft /> Back</button>
              <button className="btn btn-primary btn-lg" onClick={() => interview.start()}>Start interview <FiArrowRight /></button>
            </div>
          </div>
        )}

        {step === 2 && interview.phase !== "idle" && interview.phase !== "complete" && (
          <InterviewRoom interview={interview} total={questionCount} answerMode={answerMode} />
        )}

        {step === 3 && (
          <div className="card done-card">
            <div className="done-icon"><FiCheckCircle /></div>
            <h2>Application submitted</h2>
            <p>Thank you, {candidate.fullName.trim().split(/\s+/)[0] || "and good luck"}. Your application for <strong>{job.title}</strong> has been sent to the hiring team.</p>
            <div className="next-steps">
              <h3>What happens next</h3>
              <ol>
                <li>The hiring team reviews your resume and interview.</li>
                <li>If you're shortlisted, they'll contact you at <strong>{candidate.email.trim()}</strong>.</li>
              </ol>
            </div>
            <a className="btn btn-primary" href="#/">Browse other roles</a>
          </div>
        )}
      </div>
    </PublicLayout>
  );
}
