import React, { useEffect, useMemo, useState } from "react";
import { FiArrowRight, FiBriefcase, FiMapPin, FiSearch } from "react-icons/fi";
import { PublicLayout } from "../components/SiteLayout";
import { EmptyState, Spinner } from "../components/ui";
import { jobLocation, jobSummary, timeAgo } from "../lib/jobs";
import { careersPath } from "../lib/router";
import { publicApi } from "../lib/api";
import { t } from "../lib/i18n";
import { DEMO_COMPANY } from "../lib/workspace";

const ARABIC = /[\u0600-\u06ff]/;
export const roleLanguage = (job) => (ARABIC.test(`${job.title} ${String(job.requirements || "").slice(0, 200)}`) ? "ar" : "en");

function queryFromHash() {
  const q = String(window.location.hash || "").split("?")[1] || "";
  try { return new URLSearchParams(q).get("q") || ""; } catch { return ""; }
}

// Open roles from every company on Recrify. Sample roles always show, even when the server can't be reached,
// and are marked so nobody mistakes them for a real opening.
export function usePublicRoles(demoJobs) {
  const [state, setState] = useState({ loading: true, failed: false, jobs: [] });
  useEffect(() => {
    let alive = true;
    publicApi.jobs()
      .then((data) => { if (alive) setState({ loading: false, failed: false, jobs: Array.isArray(data?.jobs) ? data.jobs : [] }); })
      .catch(() => { if (alive) setState({ loading: false, failed: true, jobs: [] }); });
    return () => { alive = false; };
  }, []);
  const roles = useMemo(() => {
    const real = state.jobs
      .filter((j) => j && j.id && j.company?.slug && j.company.slug !== "demo")
      .map((j) => ({ ...j, sample: false }));
    const samples = (demoJobs || [])
      .filter((j) => j.status !== "closed")
      .map((j) => ({ ...j, company: { name: DEMO_COMPANY.name, slug: "demo" }, sample: true }));
    const newest = (a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || ""));
    return [...real.sort(newest), ...samples.sort(newest)];
  }, [state.jobs, demoJobs]);
  return { ...state, roles };
}

export function RoleCard({ job }) {
  return (
    <a className="job-card" href={`#${careersPath(job.company.slug, job.id)}`}>
      <div className="job-card-top">
        <span className="job-icon" aria-hidden="true"><FiBriefcase /></span>
        {job.sample
          ? <span className="badge badge-neutral">{t("Sample")}</span>
          : job.createdAt && <span className="muted small">{t("Posted {time}", { time: timeAgo(job.createdAt) })}</span>}
      </div>
      <h3 dir="auto">{job.title}</h3>
      <div className="job-meta">
        <span dir="auto"><FiBriefcase /> {job.company.name}</span>
        {jobLocation(job) && <span dir="auto"><FiMapPin /> {jobLocation(job)}</span>}
      </div>
      <p className="job-summary" dir="auto">{jobSummary(job) || t("See the full description for details.")}</p>
      <span className="job-card-link">{t("View and apply")} <FiArrowRight className="flip-rtl" /></span>
    </a>
  );
}

const PAGE = 24;

export default function JobBoardPage({ demoJobs }) {
  const { roles, loading, failed } = usePublicRoles(demoJobs);
  const [query, setQuery] = useState(queryFromHash);
  const [location, setLocation] = useState("all");
  const [company, setCompany] = useState("all");
  const [lang, setLang] = useState("all");
  const [shown, setShown] = useState(PAGE);

  const locations = useMemo(() => [...new Set(roles.map((j) => jobLocation(j)).filter(Boolean))].sort(), [roles]);
  const companies = useMemo(() => [...new Set(roles.map((j) => j.company.name))].sort(), [roles]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return roles.filter((job) => {
      if (location !== "all" && jobLocation(job) !== location) return false;
      if (company !== "all" && job.company.name !== company) return false;
      if (lang !== "all" && roleLanguage(job) !== lang) return false;
      if (!q) return true;
      return `${job.title} ${job.company.name} ${job.requirements}`.toLowerCase().includes(q);
    });
  }, [roles, query, location, company, lang]);

  useEffect(() => { setShown(PAGE); }, [query, location, company, lang]);
  const clear = () => { setQuery(""); setLocation("all"); setCompany("all"); setLang("all"); };
  const hasSamples = visible.some((j) => j.sample);

  return (
    <PublicLayout back="/">
      <section className="hero">
        <div className="container">
          <span className="eyebrow">{t("For job seekers")}</span>
          <h1>{t("Find your next job")}</h1>
          <p className="hero-lead">{t("Browse open roles from companies hiring on Recrify. Apply in minutes with your resume and a short interview, in Arabic or English.")}</p>
          <div className="search-bar board-filters" role="search">
            <div className="search-input">
              <FiSearch aria-hidden="true" />
              <input
                type="search"
                placeholder={t("Job title, skill or company")}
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
            {companies.length > 1 && (
              <select className="input" aria-label={t("Filter by company")} value={company} onChange={(e) => setCompany(e.target.value)}>
                <option value="all">{t("All companies")}</option>
                {companies.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            )}
            <select className="input" aria-label={t("Filter by language")} value={lang} onChange={(e) => setLang(e.target.value)}>
              <option value="all">{t("Arabic and English roles")}</option>
              <option value="en">{t("English roles")}</option>
              <option value="ar">{t("Arabic roles")}</option>
            </select>
          </div>
        </div>
      </section>

      <section className="container section">
        <div className="section-head">
          <h2>{t("Open roles")}</h2>
          <span className="muted">{loading ? <Spinner size={16} label={t("Loading more roles…")} /> : t("{n} open", { n: visible.length })}</span>
        </div>
        {failed && <p className="muted small">{t("Some roles couldn't be loaded just now. Please try again in a minute.")}</p>}
        {hasSamples && <p className="muted small">{t("Roles marked Sample are from a made-up company, so you can try how applying works.")}</p>}

        {roles.length === 0 && !loading ? (
          <EmptyState icon={<FiBriefcase />} title={t("No open roles right now")}>
            {t("New positions are posted here as soon as they open. Please check back soon.")}
          </EmptyState>
        ) : visible.length === 0 && !loading ? (
          <EmptyState icon={<FiSearch />} title={t("No roles match your search")} action={<button className="btn btn-ghost" onClick={clear}>{t("Clear search")}</button>}>
            {t("Try a different job title or skill.")}
          </EmptyState>
        ) : (
          <>
            <div className="job-grid">
              {visible.slice(0, shown).map((job) => <RoleCard key={`${job.company.slug}:${job.id}`} job={job} />)}
            </div>
            {visible.length > shown && (
              <div className="center-actions">
                <button className="btn btn-secondary" onClick={() => setShown((n) => n + PAGE)}>{t("Show more roles")}</button>
              </div>
            )}
          </>
        )}
      </section>

      <section className="container section">
        <div className="cta-card">
          <div>
            <h2>{t("Hiring?")}</h2>
            <p className="muted">{t("Post your roles here for free and get every applicant ranked with clear reasons.")}</p>
          </div>
          <a className="btn btn-primary" href="#/signup">{t("Post a job")} <FiArrowRight className="flip-rtl" /></a>
        </div>
      </section>
    </PublicLayout>
  );
}
