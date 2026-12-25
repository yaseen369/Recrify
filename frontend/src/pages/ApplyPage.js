import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  FiAlertCircle, FiArrowLeft, FiArrowRight, FiCheckCircle, FiFileText, FiMic, FiEdit3,
  FiRefreshCw, FiUploadCloud, FiVolume2, FiX,
} from "react-icons/fi";
import { PublicLayout } from "../components/SiteLayout";
import { CopyButton, Field, Spinner, Stepper } from "../components/ui";
import { LANGUAGES } from "../lib/config";
import { publicApi, uploadResume } from "../lib/api";
import {
  clamp, ensureArray, normalizeAts, questionLimitFromJob, safeInterviewScoreFromAnswers, scoreFromInterview, uid,
} from "../lib/core";
import { jobLocation } from "../lib/jobs";
import { careersPath, goBack } from "../lib/router";
import { interviewLangFor, t, useI18n } from "../lib/i18n";
import { useInterview } from "../hooks/useInterview";
import InterviewRoom from "./InterviewRoom";
import NotFound from "./NotFound";

const MAX_MB = 5;
const ACCEPTED = ["pdf", "docx", "txt", "png", "jpg", "jpeg", "webp"];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function fileExt(name) {
  return String(name || "").split(".").pop().toLowerCase();
}
function formatBytes(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

// Interview score: the AI's score for each answer when the server sent one, otherwise the older estimate.
export function interviewScoreFrom(interviews, result, job) {
  if (result && Number.isFinite(Number(result.score))) return clamp(Math.round(Number(result.score)), 0, 100);
  const list = ensureArray(interviews);
  if (list.length && list.every((q) => Number.isFinite(Number(q?.score)))) {
    return clamp(Math.round(list.reduce((s, q) => s + Number(q.score), 0) / list.length), 0, 100);
  }
  return safeInterviewScoreFromAnswers(list) ?? scoreFromInterview(list, questionLimitFromJob(job));
}

export function buildApplicationRecord({ job, candidate, ats, resumeText, interviews, summary, startedAt, result }) {
  const atsNormalized = normalizeAts(ats);
  const resumeScore = clamp(Number(atsNormalized.match_score), 0, 100);
  const answers = result?.answers?.length ? result.answers : ensureArray(interviews);
  const interviewScore = interviewScoreFrom(answers, result, job);
  const wr = Number.isFinite(Number(job.weightResume)) ? Number(job.weightResume) : 0.6;
  const finalScore = clamp(Math.round(resumeScore * wr + interviewScore * (1 - wr)), 0, 100);
  const now = new Date().toISOString();
  return {
    id: uid("app"),
    jobId: job.id,
    jobTitle: job.title,
    candidateName: candidate.fullName?.trim() || "Unnamed Applicant",
    candidateEmail: (candidate.email || "").trim().toLowerCase(),
    candidatePhone: (candidate.phone || "").trim(),
    language: candidate.language,
    resumeScore,
    interviewScore,
    finalScore,
    ats: atsNormalized,
    interviewSummary: result?.summary || summary || "",
    interviews: answers,
    resumeExtracted: resumeText || "",
    status: "new",
    notes: "",
    startedAt: startedAt || now,
    completedAt: now,
    createdAt: now,
  };
}

export default function ApplyPage({ company, job, onSubmitDemo }) {
  const { lang } = useI18n();
  const isDemo = !company || company.slug === "demo";
  const [step, setStep] = useState(0);
  const [candidate, setCandidate] = useState(() => ({ fullName: "", email: "", phone: "", language: interviewLangFor(lang), consent: false, website: "" }));
  const [touched, setTouched] = useState({});
  const [file, setFile] = useState(null);
  const [fileError, setFileError] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState(null);
  const [ats, setAts] = useState(null);
  const [resumeText, setResumeText] = useState("");
  const [resumeToken, setResumeToken] = useState("");
  const [readAloud, setReadAloud] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const [submitted, setSubmitted] = useState(null); // { publicCode }
  const fileInputRef = useRef(null);
  const savedRef = useRef(false);

  // Gaps in the CV (missing must-haves first) that the interview checks.
  const focusAreas = useMemo(() => {
    const a = ats || {};
    const list = [...(a.must_have_missing || []), ...(a.requirements || []).filter((r) => r && r.met === "no").map((r) => r.requirement), ...(a.weaknesses || [])];
    return Array.from(new Set(list.filter(Boolean).map(String))).slice(0, 4);
  }, [ats]);
  const interview = useInterview({ job, language: candidate.language, resumeText, readAloud, focusAreas });

  const errors = useMemo(() => ({
    fullName: candidate.fullName.trim().length < 2 ? t("Please enter your full name.") : "",
    email: !candidate.email.trim() ? t("Please enter your email address.") : !EMAIL_RE.test(candidate.email.trim()) ? t("Please enter a valid email address, like name@example.com.") : "",
    phone: candidate.phone.trim() && !/^[+\d][\d\s()-]{6,}$/.test(candidate.phone.trim()) ? t("Please enter a valid phone number, or leave it empty.") : "",
    consent: candidate.consent ? "" : t("Please agree so we can process your application."),
  }), [candidate, lang]); // eslint-disable-line react-hooks/exhaustive-deps

  async function saveApplication() {
    if (!job) return;
    setSaving(true);
    setSaveError(null);
    try {
      if (isDemo) {
        const record = onSubmitDemo(buildApplicationRecord({
          job, candidate, ats, resumeText, interviews: interview.interviews,
          summary: interview.summary, startedAt: interview.startedAt, result: interview.result,
        }));
        setSubmitted({ publicCode: record?.publicCode || "" });
      } else {
        if (!interview.result?.token || !resumeToken) {
          throw new Error(t("Your interview results didn't arrive from the server. Please start the interview again."));
        }
        const res = await publicApi.apply(company.slug, job.id, {
          name: candidate.fullName.trim(), email: candidate.email.trim(), phone: candidate.phone.trim(),
          language: candidate.language, consent: candidate.consent, website: candidate.website,
          resumeToken, interviewToken: interview.result.token,
        });
        setSubmitted({ publicCode: res.publicCode });
      }
      setStep(3);
      window.scrollTo?.(0, 0);
    } catch (e) {
      setSaveError({ message: e.message || t("Your application couldn't be sent. Please try again."), status: e.status || 0 });
      savedRef.current = false;
    } finally {
      setSaving(false);
    }
  }

  // Send the application once the interview finishes.
  useEffect(() => {
    if (interview.phase !== "complete" || savedRef.current || !job) return;
    savedRef.current = true;
    saveApplication();
  }, [interview.phase]); // eslint-disable-line react-hooks/exhaustive-deps

  // Warn before leaving in the middle of an interview.
  const inProgress = step === 2 && ["connecting", "answering", "reviewing", "finishing"].includes(interview.phase);
  useEffect(() => {
    if (!inProgress) return undefined;
    const onBeforeUnload = (e) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [inProgress]);

  if (!job || job.status === "closed") {
    return <NotFound company={company} title={t("This role isn't available")} message={t("It may have been filled or removed. Take a look at the other open roles.")} />;
  }

  const roleHref = `#${careersPath(company.slug, job.id)}`;
  const steps = [t("Your details"), t("Resume"), t("Interview"), t("Done")];

  function chooseFile(f) {
    setUploadError(null);
    if (!f) return;
    if (!ACCEPTED.includes(fileExt(f.name))) {
      setFileError(t("Please choose a PDF, Word (.docx), text (.txt) file or a photo of your CV (JPG, PNG)."));
      return;
    }
    if (f.size > MAX_MB * 1024 * 1024) {
      setFileError(t("This file is {size}. The limit is {max} MB.", { size: formatBytes(f.size), max: MAX_MB }));
      return;
    }
    if (f.size === 0) {
      setFileError(t("This file is empty. Please choose another one."));
      return;
    }
    setFileError("");
    setFile(f);
    setAts(null);
    setResumeText("");
    setResumeToken("");
  }

  function goToResume(e) {
    e?.preventDefault();
    setTouched({ fullName: true, email: true, phone: true, consent: true });
    if (errors.fullName || errors.email || errors.phone || errors.consent) return;
    setStep(1);
  }

  async function analyzeResume() {
    if (!file) {
      setFileError(t("Please choose your resume file first."));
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
      setResumeToken(data?.resume_token || "");
      setStep(2);
      window.scrollTo?.(0, 0);
    } catch (e) {
      setUploadError({ message: e.message, detail: e.detail });
    } finally {
      setUploading(false);
    }
  }

  // Back steps through the application; in a running interview it asks first, like Exit.
  function stepBack() {
    if (inProgress) {
      if (!window.confirm(t("Leave the interview? Your answers so far won't be saved."))) return;
      window.location.hash = roleHref;
      return;
    }
    if (step === 1 || step === 2) {
      setStep(step - 1);
      window.scrollTo?.(0, 0);
      return;
    }
    goBack(careersPath(company.slug, step === 3 ? "" : job.id));
  }

  function leaveInterview() {
    if (inProgress && !window.confirm(t("Leave the interview? Your answers so far won't be saved."))) return;
    window.location.hash = roleHref;
  }

  const questionCount = job.questionCount || 4;
  const statusHref = submitted?.publicCode ? `#/status/${encodeURIComponent(submitted.publicCode)}` : "#/status";
  const statusLink = `${window.location.origin}${window.location.pathname}${statusHref}`;

  return (
    <PublicLayout
      company={company}
      variant="careers"
      minimalHeader
      back={{ onClick: stepBack }}
      headerExtra={step < 3 && (
        <button className="btn btn-ghost btn-sm" onClick={leaveInterview}><FiX /> {t("Exit application")}</button>
      )}
    >
      <div className="container narrow section apply">
        <div className="apply-head">
          <span className="eyebrow">{t("Applying for")}</span>
          <h1>{job.title}</h1>
          <p className="muted">{[company.name, jobLocation(job)].filter(Boolean).join(" · ")}</p>
        </div>
        <Stepper steps={steps} current={step} />

        {step === 0 && (
          <form className="card form-card" onSubmit={goToResume} noValidate>
            <h2>{t("Tell us about yourself")}</h2>
            <p className="muted">{t("We'll use these details to contact you about this role.")}</p>
            <Field label={t("Full name")} htmlFor="fullName" error={touched.fullName && errors.fullName}>
              <input
                id="fullName" className="input" autoComplete="name" dir="auto"
                value={candidate.fullName}
                onChange={(e) => setCandidate((p) => ({ ...p, fullName: e.target.value }))}
                onBlur={() => setTouched((x) => ({ ...x, fullName: true }))}
                placeholder={t("e.g. Sara Ahmed")}
              />
            </Field>
            <Field label={t("Email")} htmlFor="email" error={touched.email && errors.email}>
              <input
                id="email" className="input ltr" type="email" autoComplete="email" inputMode="email"
                value={candidate.email}
                onChange={(e) => setCandidate((p) => ({ ...p, email: e.target.value }))}
                onBlur={() => setTouched((x) => ({ ...x, email: true }))}
                placeholder="name@example.com"
              />
            </Field>
            <Field label={t("Phone or WhatsApp")} htmlFor="phone" optional error={touched.phone && errors.phone}>
              <input
                id="phone" className="input ltr" type="tel" autoComplete="tel" inputMode="tel"
                value={candidate.phone}
                onChange={(e) => setCandidate((p) => ({ ...p, phone: e.target.value }))}
                onBlur={() => setTouched((x) => ({ ...x, phone: true }))}
                placeholder="+966 5x xxx xxxx"
              />
            </Field>
            <Field label={t("Interview language")} htmlFor="language" hint={t("Questions and feedback will be in this language.")}>
              <select
                id="language" className="input"
                value={candidate.language}
                onChange={(e) => setCandidate((p) => ({ ...p, language: e.target.value }))}
              >
                {LANGUAGES.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
              </select>
            </Field>
            <div className="hp-field" aria-hidden="true">
              <label htmlFor="ap-website">Website</label>
              <input id="ap-website" tabIndex={-1} autoComplete="off" value={candidate.website} onChange={(e) => setCandidate((p) => ({ ...p, website: e.target.value }))} />
            </div>
            <div className={`field ${touched.consent && errors.consent ? "has-error" : ""}`}>
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={candidate.consent}
                  onChange={(e) => setCandidate((p) => ({ ...p, consent: e.target.checked }))}
                />
                <span>{t("I agree that {company} may store my resume and interview answers to review my application, and that AI helps prepare a summary for the hiring team, who make the final decision.", { company: company.name })}{" "}
                  <a className="link" href="#/privacy" target="_blank" rel="noreferrer">{t("How your data is used")}</a></span>
              </label>
              {touched.consent && errors.consent && <div className="field-error" role="alert">{errors.consent}</div>}
            </div>
            <div className="form-actions">
              <a className="btn btn-ghost" href={roleHref}><FiArrowLeft className="flip-rtl" /> {t("Back to role")}</a>
              <button className="btn btn-primary" type="submit">{t("Continue")} <FiArrowRight className="flip-rtl" /></button>
            </div>
          </form>
        )}

        {step === 1 && (
          <div className="card form-card">
            <h2>{t("Upload your resume")}</h2>
            <p className="muted">{t("We'll compare it with the role's requirements. PDF, Word (.docx), text or a clear photo, up to {max} MB.", { max: MAX_MB })}</p>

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
                aria-label={t("Choose resume file")}
              >
                <FiUploadCloud className="dropzone-icon" aria-hidden="true" />
                <strong>{t("Drag your resume here, or")} <span className="link">{t("browse")}</span></strong>
                <span className="muted small">{t("PDF, DOCX or TXT · up to {max} MB", { max: MAX_MB })}</span>
              </div>
            ) : (
              <div className="file-pill">
                <FiFileText aria-hidden="true" />
                <div>
                  <strong dir="auto">{file.name}</strong>
                  <span className="muted small">{formatBytes(file.size)}{ats ? ` · ${t("Analyzed")}` : ""}</span>
                </div>
                {!uploading && (
                  <button className="btn btn-ghost btn-sm" onClick={() => { setFile(null); setAts(null); setResumeText(""); setResumeToken(""); setUploadError(null); }}>
                    {t("Replace")}
                  </button>
                )}
              </div>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.docx,.txt,.png,.jpg,.jpeg,.webp"
              className="visually-hidden"
              aria-label={t("Resume file")}
              data-testid="resume-input"
              onChange={(e) => { chooseFile(e.target.files?.[0]); e.target.value = ""; }}
            />
            {fileError && <div className="field-error" role="alert">{fileError}</div>}

            {uploading && (
              <div className="progress-note">
                <Spinner label={t("Reading your resume and comparing it with the role…")} />
                <p className="muted small">{t("This usually takes 10 to 30 seconds. Please keep this page open.")}</p>
              </div>
            )}

            {uploadError && (
              <div className="alert alert-error" role="alert">
                <FiAlertCircle aria-hidden="true" />
                <div>
                  <strong>{uploadError.message}</strong>
                  {uploadError.detail && <details><summary>{t("Technical details")}</summary><code>{uploadError.detail}</code></details>}
                </div>
              </div>
            )}

            <div className="form-actions">
              <button className="btn btn-ghost" onClick={() => setStep(0)} disabled={uploading}><FiArrowLeft className="flip-rtl" /> {t("Back")}</button>
              <button className="btn btn-primary" onClick={analyzeResume} disabled={uploading || !file}>
                {uploading ? t("Analyzing…") : uploadError ? <><FiRefreshCw /> {t("Try again")}</> : <>{t("Continue")} <FiArrowRight className="flip-rtl" /></>}
              </button>
            </div>
          </div>
        )}

        {step === 2 && interview.phase === "idle" && (
          <div className="card form-card">
            <h2>{t("Before you start the interview")}</h2>
            <ul className="check-list">
              <li>{t("{n} questions about your experience and the role.", { n: questionCount })}</li>
              <li>{t("Answer each question by typing or speaking. You can switch any time, and edit spoken answers before sending.")}</li>
              <li>{t("Each question has its own timer, shown on screen. When time runs out, what you've written is sent.")}</li>
              <li>{t("Find a quiet place and keep this page open until you finish.")}</li>
            </ul>
            <div className="mode-hint" aria-hidden="true">
              <span><FiEdit3 /> {t("Type")}</span>
              <span><FiMic /> {t("Speak")}</span>
              <span><FiVolume2 /> {t("Questions read aloud")}</span>
            </div>
            <div className="form-actions">
              <button className="btn btn-ghost" onClick={() => setStep(1)}><FiArrowLeft className="flip-rtl" /> {t("Back")}</button>
              <button className="btn btn-primary btn-lg" onClick={() => interview.start()}>{t("Start interview")} <FiArrowRight className="flip-rtl" /></button>
            </div>
          </div>
        )}

        {step === 2 && interview.phase !== "idle" && interview.phase !== "complete" && (
          <InterviewRoom
            interview={interview}
            total={questionCount}
            readAloud={readAloud}
            onToggleReadAloud={() => {
              setReadAloud((v) => {
                if (v) interview.stopReading();
                return !v;
              });
            }}
          />
        )}

        {step === 2 && interview.phase === "complete" && (
          <div className="card form-card">
            {saving && <Spinner label={t("Sending your application…")} />}
            {saveError && (
              <div className="alert alert-error" role="alert">
                <FiAlertCircle aria-hidden="true" />
                <div><strong>{saveError.message}</strong></div>
                {saveError.status !== 409 && saveError.status !== 410 && (
                  <button className="btn btn-secondary btn-sm" onClick={() => { savedRef.current = true; saveApplication(); }}><FiRefreshCw /> {t("Try again")}</button>
                )}
              </div>
            )}
            {saveError && (saveError.status === 409 || saveError.status === 410) && (
              <a className="btn btn-ghost" href={`#${careersPath(company.slug)}`}>{t("See other roles")}</a>
            )}
          </div>
        )}

        {step === 3 && (
          <div className="card done-card">
            <div className="done-icon"><FiCheckCircle /></div>
            <h2>{t("Application submitted")}</h2>
            <p>{t("Thank you, {name}. Your application for {role} has been sent to the hiring team at {company}.", { name: candidate.fullName.trim().split(/\s+/)[0], role: job.title, company: company.name })}</p>
            {submitted?.publicCode && (
              <div className="reference-box">
                <span className="muted small">{t("Your application reference")}</span>
                <strong className="ltr">{submitted.publicCode}</strong>
                <div className="reference-actions">
                  <a className="btn btn-secondary btn-sm" href={statusHref}>{t("Check status")}</a>
                  <CopyButton text={statusLink} label={t("Copy status link")} className="btn btn-ghost btn-sm" />
                </div>
                <span className="muted small">{t("Save this link to check where your application stands at any time.")}</span>
                <span className="muted small">{t("You can also delete your application there whenever you like.")}</span>
              </div>
            )}
            <div className="next-steps">
              <h3>{t("What happens next")}</h3>
              <ol>
                <li>{t("The hiring team reviews your resume and interview.")}</li>
                <li>{t("If you're shortlisted, they'll contact you at {email}.", { email: candidate.email.trim() })}</li>
              </ol>
            </div>
            <a className="btn btn-primary" href={`#${careersPath(company.slug)}`}>{t("Browse other roles")}</a>
          </div>
        )}
      </div>
    </PublicLayout>
  );
}
