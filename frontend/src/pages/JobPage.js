import React from "react";
import { FiArrowLeft, FiArrowRight, FiBriefcase, FiClock, FiMapPin, FiUser } from "react-icons/fi";
import { PublicLayout } from "../components/SiteLayout";
import { parseJobText, formatDate } from "../lib/jobs";
import NotFound from "./NotFound";

export default function JobPage({ job }) {
  if (!job) return <NotFound title="This role isn't available" message="It may have been filled or removed. Take a look at the other open roles." />;
  const info = parseJobText(job.requirements);
  const applyHref = `#/jobs/${encodeURIComponent(job.id)}/apply`;
  return (
    <PublicLayout>
      <div className="container section">
        <a className="back-link" href="#/"><FiArrowLeft /> All roles</a>
        <div className="job-layout">
          <article className="job-article">
            <h1>{job.title}</h1>
            <div className="job-meta job-meta-lg">
              {info.location && <span><FiMapPin /> {info.location}</span>}
              {info.department && <span><FiBriefcase /> {info.department}</span>}
              {info.reportsTo && <span><FiUser /> Reports to {info.reportsTo}</span>}
            </div>

            {info.sections.length === 0 ? (
              <div className="prose"><p className="pre-wrap">{job.requirements}</p></div>
            ) : (
              <div className="prose">
                {info.intro.length > 0 && info.intro.map((p, i) => <p key={i}>{p}</p>)}
                {info.sections.map((section) => (
                  <section key={section.title}>
                    <h2>{section.title}</h2>
                    {section.paragraphs.map((p, i) => <p key={i}>{p}</p>)}
                    {section.items.length > 0 && <ul>{section.items.map((it, i) => <li key={i}>{it}</li>)}</ul>}
                  </section>
                ))}
              </div>
            )}
          </article>

          <aside className="job-aside">
            <div className="card sticky">
              <h3>Interested?</h3>
              <p className="muted">The application takes about 15 minutes.</p>
              <ul className="check-list">
                <li>Your contact details</li>
                <li>Your resume (PDF, Word or text)</li>
                <li>A {job.questionCount || 4}-question interview, typed or spoken</li>
              </ul>
              <a className="btn btn-primary btn-block btn-lg" href={applyHref}>Apply now <FiArrowRight /></a>
              <div className="aside-meta">
                <span><FiClock /> About {Math.max(5, (job.questionCount || 4) * 3)} minutes for the interview</span>
                {job.createdAt && <span>Posted {formatDate(job.createdAt)}</span>}
              </div>
            </div>
          </aside>
        </div>
      </div>
      <div className="mobile-apply-bar">
        <a className="btn btn-primary btn-block btn-lg" href={applyHref}>Apply now <FiArrowRight /></a>
      </div>
    </PublicLayout>
  );
}
