import React, { useState } from "react";
import {
  FiArrowRight, FiBriefcase, FiCheckCircle, FiGlobe, FiLink, FiMessageCircle, FiSearch, FiShield, FiSliders, FiUsers,
} from "react-icons/fi";
import { PublicLayout } from "../components/SiteLayout";
import { Spinner } from "../components/ui";
import { navigate } from "../lib/router";
import { t } from "../lib/i18n";
import { RoleCard, usePublicRoles } from "./JobBoardPage";

// The main page serves both people looking for work and companies that are hiring.
export default function LandingPage({ onTryDemo, demoJobs }) {
  const { roles, loading } = usePublicRoles(demoJobs);
  const [query, setQuery] = useState("");
  const search = (e) => {
    e.preventDefault();
    const q = query.trim();
    navigate(q ? `/jobs?q=${encodeURIComponent(q)}` : "/jobs");
  };
  const features = [
    { icon: <FiGlobe />, title: t("Interviews in their language"), text: t("Each candidate picks the language for their interview and resume. Your team reviews everyone in one place.") },
    { icon: <FiMessageCircle />, title: t("A first interview for every applicant"), text: t("Each candidate answers a short interview about their own resume, by typing or speaking, at a time that suits them.") },
    { icon: <FiSliders />, title: t("Scores you can check"), text: t("See why each candidate scored as they did: which requirements they meet, the evidence from their resume, and how each answer was judged.") },
    { icon: <FiUsers />, title: t("You make the decision"), text: t("Shortlist, reject or hire with one click, keep notes, and email candidates. The AI suggests; your team decides.") },
    { icon: <FiLink />, title: t("Your own careers page"), text: t("Share one link on LinkedIn, WhatsApp or your website. Candidates see your open roles and apply from any phone.") },
    { icon: <FiShield />, title: t("Fair and private"), text: t("The AI is told to ignore name, gender, age, nationality and religion. Candidates agree before applying and can check their status.") },
  ];
  return (
    <PublicLayout>
      <section className="hero landing-hero">
        <div className="container">
          <span className="hero-eyebrow">{t("AI hiring, explained")}</span>
          <h1>{t("Jobs")} <span className="hl">{t("and hiring")}</span></h1>
          <p className="hero-lead">{t("Find a job and apply in minutes, or hire the right people faster.")}</p>
          <ul className="trust">
            <li>{t("Free to apply and to post")}</li>
            <li>{t("A score with reasons for every applicant")}</li>
            <li>{t("People make the decision")}</li>
          </ul>
          <div className="path-grid">
            <div className="path-card">
              <span className="how-icon"><FiSearch /></span>
              <h2>{t("Looking for a job?")}</h2>
              <p className="muted">{t("Browse open roles and apply with your resume and a short interview. No account needed.")}</p>
              <form className="search-input path-search" role="search" onSubmit={search}>
                <FiSearch aria-hidden="true" />
                <input type="search" placeholder={t("Job title, skill or company")} aria-label={t("Search jobs")} value={query} onChange={(e) => setQuery(e.target.value)} />
              </form>
              <div className="path-actions">
                <a className="btn btn-primary" href="#/jobs">{t("Browse open roles")} <FiArrowRight className="flip-rtl" /></a>
                <a className="btn btn-ghost" href="#/status">{t("Check an application")}</a>
              </div>
            </div>
            <div className="path-card">
              <span className="how-icon"><FiBriefcase /></span>
              <h2>{t("Hiring?")}</h2>
              <p className="muted">{t("Post a job for free. Recrify reads every resume, interviews every applicant and ranks them with clear reasons.")}</p>
              <div className="path-actions">
                <a className="btn btn-primary" href="#/signup">{t("Post a job")} <FiArrowRight className="flip-rtl" /></a>
                <button className="btn btn-secondary" onClick={onTryDemo}>{t("Try the demo workspace")}</button>
              </div>
              <p className="muted small">{t("No card needed. You can post your first role in about two minutes.")}</p>
            </div>
          </div>
          <ul className="hero-stats">
            <li><b>{roles.length}</b><span>{t("open roles")}</span></li>
            <li><b>{new Set(roles.map((r) => r.company.slug)).size}</b><span>{t("companies hiring")}</span></li>
            <li><b>{t("Free")}</b><span>{t("for job seekers and companies")}</span></li>
          </ul>
        </div>
      </section>

      <section className="container section">
        <div className="section-head">
          <h2>{t("Latest open roles")}</h2>
          {loading ? <Spinner size={16} label={t("Loading more roles…")} /> : <a className="link" href="#/jobs">{t("See all {n} roles", { n: roles.length })} <FiArrowRight className="flip-rtl" /></a>}
        </div>
        <div className="job-grid">
          {roles.slice(0, 6).map((job) => <RoleCard key={`${job.company.slug}:${job.id}`} job={job} />)}
        </div>
      </section>

      <section className="container section">
        <h2>{t("For companies")}</h2>
        <div className="feature-grid">
          {features.map((f) => (
            <div key={f.title} className="feature">
              <span className="how-icon">{f.icon}</span>
              <h3>{f.title}</h3>
              <p className="muted">{f.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="how-band"><div className="container section how-it-works">
        <h2>{t("How hiring works")}</h2>
        <div className="how-grid">
          <div className="how-step">
            <span className="how-icon"><FiCheckCircle /></span>
            <h3>{t("1. Post a role")}</h3>
            <p className="muted">{t("Pick a ready-made description, adjust it and publish.")}</p>
          </div>
          <div className="how-step">
            <span className="how-icon"><FiLink /></span>
            <h3>{t("2. Share your link")}</h3>
            <p className="muted">{t("Candidates apply and take a short interview from your careers page.")}</p>
          </div>
          <div className="how-step">
            <span className="how-icon"><FiUsers /></span>
            <h3>{t("3. Review the best first")}</h3>
            <p className="muted">{t("Candidates arrive ranked, with the reasons. Shortlist and contact them.")}</p>
          </div>
        </div>
        <div className="center-actions">
          <a className="btn btn-primary btn-lg" href="#/signup">{t("Get started")} <FiArrowRight className="flip-rtl" /></a>
          <a className="btn btn-ghost btn-lg" href="#/c/demo">{t("See a sample careers page")}</a>
        </div>
      </div></section>
    </PublicLayout>
  );
}
