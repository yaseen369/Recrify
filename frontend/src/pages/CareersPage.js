import React, { useMemo, useState } from "react";
import { FiArrowRight, FiBriefcase, FiClock, FiMapPin, FiSearch, FiUploadCloud, FiMessageCircle, FiCheckCircle } from "react-icons/fi";
import { PublicLayout } from "../components/SiteLayout";
import { EmptyState } from "../components/ui";
import { jobLocation, jobSummary, parseJobText, timeAgo } from "../lib/jobs";

export default function CareersPage({ jobs }) {
  const [query, setQuery] = useState("");
  const [location, setLocation] = useState("all");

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
    <PublicLayout>
      <section className="hero">
        <div className="container">
          <span className="eyebrow">We're hiring</span>
          <h1>Find a role where your work matters</h1>
          <p className="hero-lead">Apply in minutes. Upload your resume, answer a short interview at your own pace, and we'll take it from there.</p>
          <div className="search-bar" role="search">
            <div className="search-input">
              <FiSearch aria-hidden="true" />
              <input
                type="search"
                placeholder="Search by job title or skill"
                aria-label="Search jobs"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            {locations.length > 1 && (
              <select className="input" aria-label="Filter by location" value={location} onChange={(e) => setLocation(e.target.value)}>
                <option value="all">All locations</option>
                {locations.map((l) => <option key={l} value={l}>{l}</option>)}
              </select>
            )}
          </div>
        </div>
      </section>

      <section className="container section">
        <div className="section-head">
          <h2>Open roles</h2>
          <span className="muted">{visible.length} {visible.length === 1 ? "position" : "positions"}</span>
        </div>

        {jobs.length === 0 ? (
          <EmptyState icon={<FiBriefcase />} title="No open roles right now">
            New positions are posted here as soon as they open. Please check back soon.
          </EmptyState>
        ) : visible.length === 0 ? (
          <EmptyState icon={<FiSearch />} title="No roles match your search" action={<button className="btn btn-ghost" onClick={() => { setQuery(""); setLocation("all"); }}>Clear search</button>}>
            Try a different job title or skill.
          </EmptyState>
        ) : (
          <div className="job-grid">
            {visible.map((job) => {
              const meta = parseJobText(job.requirements);
              return (
                <a key={job.id} className="job-card" href={`#/jobs/${encodeURIComponent(job.id)}`}>
                  <div className="job-card-top">
                    <span className="job-icon" aria-hidden="true"><FiBriefcase /></span>
                    {job.createdAt && <span className="muted small">Posted {timeAgo(job.createdAt)}</span>}
                  </div>
                  <h3>{job.title}</h3>
                  <div className="job-meta">
                    {jobLocation(job) && <span><FiMapPin /> {jobLocation(job)}</span>}
                    {meta.department && <span><FiBriefcase /> {meta.department}</span>}
                    <span><FiClock /> {job.questionCount || 4}-question interview</span>
                  </div>
                  <p className="job-summary">{jobSummary(job) || "See the full description for details."}</p>
                  <span className="job-card-link">View role <FiArrowRight /></span>
                </a>
              );
            })}
          </div>
        )}
      </section>

      <section className="container section how-it-works">
        <h2>How applying works</h2>
        <div className="how-grid">
          <div className="how-step">
            <span className="how-icon"><FiUploadCloud /></span>
            <h3>1. Share your resume</h3>
            <p className="muted">Add your details and upload a PDF, Word or text resume.</p>
          </div>
          <div className="how-step">
            <span className="how-icon"><FiMessageCircle /></span>
            <h3>2. Short interview</h3>
            <p className="muted">Answer a few questions about your experience, by typing or speaking.</p>
          </div>
          <div className="how-step">
            <span className="how-icon"><FiCheckCircle /></span>
            <h3>3. We review</h3>
            <p className="muted">The hiring team reviews every application and contacts shortlisted candidates.</p>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
