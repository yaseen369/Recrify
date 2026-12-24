import React from "react";
import { FiArrowLeft, FiArrowRight, FiBriefcase, FiClock, FiMapPin, FiShare2, FiUser } from "react-icons/fi";
import { PublicLayout } from "../components/SiteLayout";
import { CopyButton } from "../components/ui";
import { parseJobText, formatDate } from "../lib/jobs";
import { careersPath } from "../lib/router";
import { careersUrl } from "../lib/workspace";
import { t } from "../lib/i18n";
import NotFound from "./NotFound";

export default function JobPage({ company, job }) {
  if (!job || job.status === "closed") {
    return <NotFound company={company} title={t("This role isn't available")} message={t("It may have been filled or removed. Take a look at the other open roles.")} />;
  }
  const info = parseJobText(job.requirements);
  const applyHref = `#${careersPath(company.slug, job.id, true)}`;
  const shareUrl = careersUrl(company.slug, job.id);
  return (
    <PublicLayout company={company} variant="careers">
      <div className="container section">
        <a className="back-link" href={`#${careersPath(company.slug)}`}><FiArrowLeft className="flip-rtl" /> {t("All roles")}</a>
        <div className="job-layout">
          <article className="job-article">
            <h1>{job.title}</h1>
            <div className="job-meta job-meta-lg">
              <span><FiBriefcase /> {company.name}</span>
              {info.location && <span><FiMapPin /> {info.location}</span>}
              {info.department && <span><FiBriefcase /> {info.department}</span>}
              {info.reportsTo && <span><FiUser /> {t("Reports to {name}", { name: info.reportsTo })}</span>}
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
              <h3>{t("Interested?")}</h3>
              <p className="muted">{t("The application takes about 15 minutes.")}</p>
              <ul className="check-list">
                <li>{t("Your contact details")}</li>
                <li>{t("Your resume (PDF, Word or text)")}</li>
                <li>{t("A {n}-question interview, typed or spoken", { n: job.questionCount || 4 })}</li>
              </ul>
              <a className="btn btn-primary btn-block btn-lg" href={applyHref}>{t("Apply now")} <FiArrowRight className="flip-rtl" /></a>
              <div className="aside-meta">
                <span><FiClock /> {t("About {n} minutes for the interview", { n: Math.max(5, (job.questionCount || 4) * 3) })}</span>
                {job.createdAt && <span>{t("Posted {date}", { date: formatDate(job.createdAt) })}</span>}
              </div>
              <div className="share-row">
                <span className="muted small"><FiShare2 /> {t("Know someone who'd fit?")}</span>
                <CopyButton text={shareUrl} label={t("Copy link")} className="btn btn-ghost btn-sm" />
              </div>
            </div>
          </aside>
        </div>
      </div>
      <div className="mobile-apply-bar">
        <a className="btn btn-primary btn-block btn-lg" href={applyHref}>{t("Apply now")} <FiArrowRight className="flip-rtl" /></a>
      </div>
    </PublicLayout>
  );
}
