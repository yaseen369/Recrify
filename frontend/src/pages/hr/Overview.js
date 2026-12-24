import React, { useMemo, useState } from "react";
import { FiArrowRight, FiBriefcase, FiCheckCircle, FiCircle, FiLink, FiPlus, FiStar, FiTrendingUp, FiUsers } from "react-icons/fi";
import { CopyButton, EmptyState, ScoreBar, StatusBadge } from "../../components/ui";
import { initials, jobLocation, timeAgo } from "../../lib/jobs";
import { careersUrl } from "../../lib/workspace";
import { t } from "../../lib/i18n";
import { rankAll } from "./useRanking";
import CandidateDrawer from "./CandidateDrawer";

function shareLinks(url, companyName) {
  const text = t("We're hiring at {company}. See our open roles and apply:", { company: companyName });
  return {
    whatsapp: `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`,
    linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`,
  };
}

export default function Overview({ ws, company, counts, go }) {
  const { jobs, applications } = ws;
  const ranked = useMemo(() => rankAll(applications, jobs), [applications, jobs]);
  const [openId, setOpenId] = useState(null);
  const open = ranked.find((a) => a.id === openId) || null;
  const openJobs = jobs.filter((j) => j.status !== "closed");

  const toReview = ranked.filter((a) => (a.status || "new") === "new").length;
  const shortlisted = ranked.filter((a) => a.status === "shortlisted").length;
  const strong = ranked.filter((a) => (a.computedFinalScore || 0) >= 75).length;
  const recent = [...ranked].sort((a, b) => new Date(b.completedAt || b.createdAt || 0) - new Date(a.completedAt || a.createdAt || 0)).slice(0, 6);
  const url = careersUrl(company.slug);
  const share = shareLinks(url, company.name);

  const steps = [
    { done: true, label: t("Create your account") },
    { done: jobs.length > 0, label: t("Post your first role"), action: () => go("jobs", "new") },
    { done: Boolean(company.about), label: t("Add a short description of your company"), action: () => go("settings") },
    { done: ranked.length > 0, label: t("Share your careers link and receive applicants") },
  ];
  const showChecklist = company.slug !== "demo" && steps.some((s) => !s.done);

  return (
    <div className="stack-lg">
      {showChecklist && (
        <section className="panel getting-started">
          <div className="panel-head"><h2>{t("Getting started")}</h2><span className="muted small">{t("{done} of {total} done", { done: steps.filter((s) => s.done).length, total: steps.length })}</span></div>
          <ul className="checklist">
            {steps.map((s) => (
              <li key={s.label} className={s.done ? "is-done" : ""}>
                {s.done ? <FiCheckCircle aria-hidden="true" /> : <FiCircle aria-hidden="true" />}
                {s.action && !s.done ? <button className="link-btn" onClick={s.action}>{s.label}</button> : <span>{s.label}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="panel share-panel">
        <div className="share-text">
          <span className="how-icon"><FiLink /></span>
          <div>
            <strong>{t("Your careers page")}</strong>
            <a className="small ltr-inline break" href={url} target="_blank" rel="noreferrer">{url}</a>
          </div>
        </div>
        <div className="share-actions">
          <CopyButton text={url} label={t("Copy link")} />
          <a className="btn btn-ghost btn-sm" href={share.whatsapp} target="_blank" rel="noreferrer noopener">{t("Share on WhatsApp")}</a>
          <a className="btn btn-ghost btn-sm" href={share.linkedin} target="_blank" rel="noreferrer noopener">{t("Share on LinkedIn")}</a>
        </div>
      </section>

      <div className="stat-grid">
        <div className="stat"><span className="stat-icon"><FiBriefcase /></span><div><strong>{openJobs.length}</strong><span>{t("Open roles")}</span></div></div>
        <div className="stat"><span className="stat-icon"><FiUsers /></span><div><strong>{toReview}</strong><span>{t("To review")}</span></div></div>
        <div className="stat"><span className="stat-icon"><FiStar /></span><div><strong>{shortlisted}</strong><span>{t("Shortlisted")}</span></div></div>
        <div className="stat"><span className="stat-icon"><FiTrendingUp /></span><div><strong>{strong}</strong><span>{t("Strong matches (75+)")}</span></div></div>
      </div>

      <div className="two-col">
        <section className="panel">
          <div className="panel-head">
            <h2>{t("Roles")}</h2>
            <button className="btn btn-secondary btn-sm" onClick={() => go("jobs", "new")}><FiPlus /> {t("New role")}</button>
          </div>
          {jobs.length === 0 ? (
            <EmptyState icon={<FiBriefcase />} title={t("No roles yet")} action={<button className="btn btn-primary" onClick={() => go("jobs", "new")}>{t("Create your first role")}</button>}>
              {t("Create a role to start receiving applications.")}
            </EmptyState>
          ) : (
            <ul className="role-list">
              {jobs.map((job) => {
                const top = ranked.find((a) => a.jobId === job.id);
                return (
                  <li key={job.id}>
                    <button className="role-row" onClick={() => go("candidates", job.id)}>
                      <div>
                        <strong dir="auto">{job.title}</strong> {job.status === "closed" && <span className="badge badge-neutral">{t("Closed")}</span>}
                        <span className="muted small">{jobLocation(job) || t("Location not set")} · {t("{n} applicants", { n: counts[job.id] || 0 })}</span>
                      </div>
                      {top ? <span className="small muted hide-mobile">{t("Top: {name} ({score})", { name: top.candidateName, score: top.computedFinalScore })}</span> : <span className="small muted hide-mobile">{t("No applicants yet")}</span>}
                      <FiArrowRight aria-hidden="true" className="flip-rtl" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="panel">
          <div className="panel-head"><h2>{t("Recent applicants")}</h2></div>
          {recent.length === 0 ? (
            <EmptyState icon={<FiUsers />} title={t("No applicants yet")}>{t("Share your careers page to start receiving applications.")}</EmptyState>
          ) : (
            <ul className="person-list">
              {recent.map((a) => (
                <li key={a.id}>
                  <button className="person-row" onClick={() => setOpenId(a.id)}>
                    <span className="avatar avatar-sm" aria-hidden="true">{initials(a.candidateName)}</span>
                    <div className="person-main">
                      <strong dir="auto">{a.candidateName}</strong>
                      <span className="muted small">{a.job.title} · {timeAgo(a.completedAt || a.createdAt)}</span>
                    </div>
                    {a.status && a.status !== "new" && <StatusBadge status={a.status} />}
                    <div className="person-score"><ScoreBar score={a.computedFinalScore} /></div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <CandidateDrawer key={open?.id || "none"} application={open} job={open?.job} rank={open?.rank} onClose={() => setOpenId(null)} ws={ws} companyName={company.name} />
    </div>
  );
}
