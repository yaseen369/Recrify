import React, { useState } from "react";
import { FiAlertTriangle, FiArrowRight, FiCheckCircle } from "react-icons/fi";
import { CopyButton, Logo, Stepper } from "../components/ui";
import { LanguageSwitch } from "../components/SiteLayout";
import { careersUrl, shareUrl } from "../lib/workspace";
import ShareButtons from "../components/ShareButtons";
import { navigate } from "../lib/router";
import { t } from "../lib/i18n";
import JobForm from "./hr/JobForm";

// The first few minutes after sign-up: post a role, then share the careers link.
export default function WelcomePage({ ws, company }) {
  const [step, setStep] = useState(ws.jobs.length ? 1 : 0);
  const [job, setJob] = useState(ws.jobs[0] || null);
  const url = careersUrl(company.slug, job?.id);
  const share = job ? shareUrl(company.slug, job.id) : url;

  return (
    <div className="welcome-shell">
      <header className="welcome-top">
        <Logo />
        <LanguageSwitch compact />
      </header>
      <div className="container narrow section">
        <div className="apply-head">
          <span className="eyebrow">{t("Welcome, {company}", { company: company.name })}</span>
          <h1>{step === 0 ? t("Post your first role") : t("Share your careers page")}</h1>
          <p className="muted">{step === 0 ? t("Pick a template, adjust it, and publish. You can change everything later.") : t("Send this link to candidates or post it anywhere. They apply and take the interview from their phone.")}</p>
        </div>
        <Stepper steps={[t("Post a role"), t("Share the link")]} current={step} />

        {step === 0 && (
          <div className="card form-card">
            <JobForm
              compact
              submitLabel={t("Publish role")}
              onDraft={ws.actions.draftJob}
              onSubmit={async (fields) => {
                const created = await ws.actions.createJob(fields);
                setJob(created);
                setStep(1);
                window.scrollTo?.(0, 0);
              }}
            />
            <div className="center small"><button className="link-btn" onClick={() => navigate("/hr")}>{t("Skip for now")}</button></div>
          </div>
        )}

        {step === 1 && (
          <div className="card form-card stack">
            <div className="done-icon"><FiCheckCircle /></div>
            {job && <p className="center">{t("\"{title}\" is live.", { title: job.title })}</p>}
            <div className="inline-input">
              <input className="input ltr" readOnly value={url} aria-label={t("Careers page link")} />
              <CopyButton text={url} label={t("Copy link")} className="btn btn-primary" />
            </div>
            {company.emailVerified === false && (
              <div className="alert alert-warn compact" role="status"><FiAlertTriangle aria-hidden="true" /> {t("Confirm your email first: we sent a link to {email}. Your roles show to applicants once it's confirmed.", { email: company.email })}</div>
            )}
            <ShareButtons url={share} jobTitle={job?.title || company.name} companyName={company.name} size="lg" className="center-actions" />
            <div className="share-actions center-actions">
              <a className="btn btn-ghost" href={url} target="_blank" rel="noreferrer">{t("Preview the page")}</a>
            </div>
            <div className="form-actions end">
              <button className="btn btn-primary btn-lg" onClick={() => navigate("/hr")}>{t("Go to my workspace")} <FiArrowRight className="flip-rtl" /></button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
