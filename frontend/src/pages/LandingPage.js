import React from "react";
import {
  FiArrowRight, FiCheckCircle, FiGlobe, FiLink, FiMessageCircle, FiShield, FiSliders, FiUsers,
} from "react-icons/fi";
import { PublicLayout } from "../components/SiteLayout";
import { t } from "../lib/i18n";

export default function LandingPage({ onTryDemo }) {
  const features = [
    { icon: <FiGlobe />, title: t("Arabic and English"), text: t("Candidates apply and interview in Arabic or English, with Arabic or English resumes. Your team works in either language.") },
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
          <span className="eyebrow">{t("Hiring for small and growing companies")}</span>
          <h1>{t("Hire the right people faster, in Arabic and English")}</h1>
          <p className="hero-lead">{t("Recrify reads every resume, interviews every applicant and ranks them with clear reasons, so your team spends its time on the best candidates.")}</p>
          <div className="hero-actions">
            <a className="btn btn-primary btn-lg" href="#/signup">{t("Create your free company account")} <FiArrowRight className="flip-rtl" /></a>
            <button className="btn btn-secondary btn-lg" onClick={onTryDemo}>{t("Try the demo workspace")}</button>
          </div>
          <p className="muted small">{t("No card needed. You can post your first role in about two minutes.")}</p>
        </div>
      </section>

      <section className="container section">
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

      <section className="container section how-it-works">
        <h2>{t("How it works")}</h2>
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
      </section>
    </PublicLayout>
  );
}
