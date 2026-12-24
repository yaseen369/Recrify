import React, { useMemo, useState } from "react";
import { FiArrowRight, FiBriefcase, FiClock, FiExternalLink, FiMapPin, FiSearch, FiUploadCloud, FiMessageCircle, FiCheckCircle } from "react-icons/fi";
import { PublicLayout } from "../components/SiteLayout";
import { EmptyState } from "../components/ui";
import { jobLocation, jobSummary, parseJobText, timeAgo } from "../lib/jobs";
import { careersPath } from "../lib/router";
import { t } from "../lib/i18n";

export default function CareersPage({ company, jobs }) {
  const [query, setQuery] = useState("");
  const [location, setLocation] = useState("all");
  const isDemo = company?.slug === "demo";

  const locations = useMemo(() => {
    const set = new Set(jobs.map((j) => jobLocation(j)).filter(Boolean));
    return [...set].sort();
  }, [jobs]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return jobs.filter((job) => {
      if (location !== "all" && jobLocation(job) !== location) return false;
      if (!q) return true;
      return `${job.title} ${job.requirements}`.toLowerCase().includes(q);
    });
  }, [jobs, query, location]);

  return (
    <PublicLayout company={company} variant="careers" back="/jobs">
      {isDemo && (
        <div className="demo-banner">
          <div className="container">
            {t("This is a sample careers page.")} <a href="#/signup">{t("Create your own in two minutes")} <FiArrowRight /></a>
          </div>
        </div>
      )}
      <section className="hero">
        <div className="container">
          <span className="eyebrow">{t("{company} is hiring", { company: company.name })}</span>
          <h1>{t("Find a role where your work matters")}</h1>
          {company.about
            ? <p className="hero-lead pre-wrap">{company.about}</p>
            : <p className="hero-lead">{t("Apply in minutes. Upload your resume, answer a short interview at your own pace, and we'll take it from there.")}</p>}
          {company.website && (
            <p><a className="link" href={company.website} target="_blank" rel="noreferrer noopener">{t("Visit our website")} <FiExternalLink /></a></p>
          )}
          <div className="search-bar" role="search">
            <div className="search-input">
              <FiSearch aria-hidden="true" />
              <input
                type="search"
                placeholder={t("Search by job title or skill")}
                aria-label={t("Search jobs")}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            {locations.length > 1 && (
              <select className="input" aria-label={t("Filter by location")} value={location} onChange={(e) => setLocation(e.target.value)}>
                <option value="all">{t("All locations")}</option>
                {locations.map((l) => <option key={l} value={l}>{l}</option>)}
              </select>
            )}
          </div>
        </div>
      </section>

      <section className="container section">
        <div className="section-head">
          <h2>{t("Open roles")}</h2>
          <span className="muted">{t("{n} open", { n: visible.length })}</span>
        </div>

        {jobs.length === 0 ? (
          <EmptyState icon={<FiBriefcase />} title={t("No open roles right now")}>
            {t("New positions are posted here as soon as they open. Please check back soon.")}
          </EmptyState>
        ) : visible.length === 0 ? (
          <EmptyState icon={<FiSearch />} title={t("No roles match your search")} action={<button className="btn btn-ghost" onClick={() => { setQuery(""); setLocation("all"); }}>{t("Clear search")}</button>}>
            {t("Try a different job title or skill.")}
          </EmptyState>
        ) : (
          <div className="job-grid">
            {visible.map((job) => {
              const meta = parseJobText(job.requirements);
              return (
                <a key={job.id} className="job-card" href={`#${careersPath(company.slug, job.id)}`}>
                  <div className="job-card-top">
                    <span className="job-icon" aria-hidden="true"><FiBriefcase /></span>
                    {job.createdAt && <span className="muted small">{t("Posted {time}", { time: timeAgo(job.createdAt) })}</span>}
                  </div>
                  <h3>{job.title}</h3>
                  <div className="job-meta">
                    {jobLocation(job) && <span><FiMapPin /> {jobLocation(job)}</span>}
                    {meta.department && <span><FiBriefcase /> {meta.department}</span>}
                    <span><FiClock /> {t("{n}-question interview", { n: job.questionCount || 4 })}</span>
                  </div>
                  <p className="job-summary">{jobSummary(job) || t("See the full description for details.")}</p>
                  <span className="job-card-link">{t("View role")} <FiArrowRight className="flip-rtl" /></span>
                </a>
              );
            })}
          </div>
        )}
      </section>

      <section className="container section how-it-works">
        <h2>{t("How applying works")}</h2>
        <div className="how-grid">
          <div className="how-step">
            <span className="how-icon"><FiUploadCloud /></span>
            <h3>{t("1. Share your resume")}</h3>
            <p className="muted">{t("Add your details and upload a PDF, Word or text resume, in Arabic or English.")}</p>
          </div>
          <div className="how-step">
            <span className="how-icon"><FiMessageCircle /></span>
            <h3>{t("2. Short interview")}</h3>
            <p className="muted">{t("Answer a few questions about your experience. Type or speak, whichever suits you.")}</p>
          </div>
          <div className="how-step">
            <span className="how-icon"><FiCheckCircle /></span>
            <h3>{t("3. We review")}</h3>
            <p className="muted">{t("The hiring team reviews every application. You get a reference to check where yours stands.")}</p>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
