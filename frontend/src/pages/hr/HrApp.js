import React, { useMemo, useState } from "react";
import { FiAlertCircle, FiAlertTriangle, FiBarChart2, FiBriefcase, FiExternalLink, FiGrid, FiHelpCircle, FiInbox, FiLogOut, FiMenu, FiRefreshCw, FiSearch, FiSettings, FiX } from "react-icons/fi";
import { Logo, Spinner } from "../../components/ui";
import { useToast } from "../../components/Toasts";
import { LanguageSwitch } from "../../components/SiteLayout";
import { navigate, careersPath } from "../../lib/router";
import { t } from "../../lib/i18n";
import Overview from "./Overview";
import JobsSection from "./JobsSection";
import CandidatesSection from "./CandidatesSection";
import SourcingSection from "./SourcingSection";
import SettingsSection from "./SettingsSection";
import MessagesSection from "./MessagesSection";
import { BackButton } from "../../components/BackButton";
import AccountMenu from "../../components/AccountMenu";

const NAV_KEYS = ["overview", "jobs", "candidates", "sourcing", "messages", "settings"];

export default function HrApp({ route, ws, session, onSessionChange, onSignOut }) {
  const { jobs, applications } = ws;
  const company = ws.company || session?.company || {};
  const isDemo = session?.kind === "demo";
  const [menuOpen, setMenuOpen] = useState(false);
  const toast = useToast();
  const [resending, setResending] = useState(false);
  const isOwner = (company.you?.kind || "owner") === "owner";
  const needsConfirm = !isDemo && company.emailVerified === false;
  async function resend() {
    setResending(true);
    try {
      const r = await ws.actions.resendVerification();
      if (r.verified) toast.success(t("Your email is already confirmed."));
      else if (r.sent) toast.success(t("We sent a new link to {email}.", { email: company.email }));
      else toast.error(t("The email couldn't be sent right now. Please try again later."));
    } catch (e) {
      toast.error(e.message);
    } finally {
      setResending(false);
    }
  }
  const section = NAV_KEYS.includes(route.section) ? route.section : "overview";
  const selectedJob = useMemo(() => jobs.find((j) => j.id === route.jobId) || jobs[0] || null, [jobs, route.jobId]);
  const selectJob = (jobId) => navigate(`/hr/${section}/${encodeURIComponent(jobId)}`);
  const go = (key, jobId) => {
    setMenuOpen(false);
    navigate(jobId ? `/hr/${key}/${encodeURIComponent(jobId)}` : `/hr/${key}`);
  };

  const counts = useMemo(() => {
    const byJob = {};
    for (const a of applications) byJob[a.jobId] = (byJob[a.jobId] || 0) + 1;
    return byJob;
  }, [applications]);
  const toReview = applications.filter((a) => (a.status || "new") === "new" && jobs.some((j) => j.id === a.jobId)).length;

  const nav = [
    { key: "overview", label: t("Overview"), icon: <FiGrid /> },
    { key: "jobs", label: t("Roles"), icon: <FiBriefcase />, count: jobs.length },
    { key: "candidates", label: t("Candidates"), icon: <FiBarChart2 />, count: toReview, countTitle: t("To review") },
    { key: "sourcing", label: t("Sourcing"), icon: <FiSearch /> },
    { key: "messages", label: t("Messages"), icon: <FiInbox /> },
    { key: "settings", label: t("Settings"), icon: <FiSettings /> },
  ];

  let content;
  if (ws.loading && !jobs.length) {
    content = <div className="center-block"><Spinner size={28} label={t("Loading your workspace…")} /></div>;
  } else if (ws.error && !jobs.length) {
    content = (
      <div className="alert alert-error" role="alert">
        <FiAlertCircle aria-hidden="true" />
        <div><strong>{t("Your workspace couldn't be loaded.")}</strong><span className="small">{ws.error.message}</span></div>
        <button className="btn btn-secondary btn-sm" onClick={ws.reload}><FiRefreshCw /> {t("Try again")}</button>
      </div>
    );
  } else if (section === "overview") content = <Overview ws={ws} company={company} counts={counts} go={go} />;
  else if (section === "jobs") content = <JobsSection key={route.jobId === "new" ? "new" : "list"} ws={ws} company={company} counts={counts} go={go} openNew={route.jobId === "new"} />;
  else if (section === "candidates") content = <CandidatesSection ws={{ ...ws, company }} job={selectedJob} onSelectJob={selectJob} />;
  else if (section === "sourcing") content = <SourcingSection ws={ws} company={company} job={selectedJob} onSelectJob={selectJob} />;
  else if (section === "messages") content = <MessagesSection session={session} company={company} />;
  else content = <SettingsSection ws={ws} company={company} session={session} onSessionChange={onSessionChange} onSignOut={onSignOut} />;

  return (
    <div className={`hr-shell ${menuOpen ? "menu-open" : ""}`}>
      <aside className="hr-sidebar" aria-label={t("Hiring workspace")}>
        <div className="hr-sidebar-top">
          <Logo subtitle={t("Hiring")} />
          <button className="icon-btn hr-menu-close" aria-label={t("Close menu")} onClick={() => setMenuOpen(false)}><FiX /></button>
        </div>
        <nav className="hr-nav">
          {nav.map((item) => (
            <button
              key={item.key}
              className={`hr-nav-item ${section === item.key ? "is-active" : ""}`}
              aria-current={section === item.key ? "page" : undefined}
              onClick={() => go(item.key, item.key === "candidates" || item.key === "sourcing" ? selectedJob?.id : "")}
            >
              {item.icon}<span>{item.label}</span>
              {item.count > 0 && <span className="nav-count" title={item.countTitle}>{item.count}</span>}
            </button>
          ))}
        </nav>
        <div className="hr-sidebar-foot">
          <a className="hr-nav-item" href={`#${careersPath(company.slug || "demo")}`} target="_blank" rel="noreferrer"><FiExternalLink /><span>{t("View careers page")}</span></a>
          <a className="hr-nav-item" href="#/help" target="_blank" rel="noreferrer"><FiHelpCircle /><span>{t("Help")}</span></a>
          <button className="hr-nav-item" onClick={() => onSignOut()}><FiLogOut /><span>{isDemo ? t("Leave demo") : t("Sign out")}</span></button>
        </div>
      </aside>
      {menuOpen && <div className="hr-scrim" onClick={() => setMenuOpen(false)} aria-hidden="true" />}

      <div className="hr-main">
        {isDemo && (
          <div className="demo-banner">
            {t("You're in the demo workspace. Data stays in this browser.")} <a href="#/signup">{t("Create your company account")}</a>
          </div>
        )}
        <header className="hr-topbar">
          <button className="icon-btn hr-menu-btn" aria-label={t("Open menu")} onClick={() => setMenuOpen(true)}><FiMenu /></button>
          <h1>{nav.find((n) => n.key === section)?.label}</h1>
          <div className="hr-topbar-right">
            <LanguageSwitch compact />
            <AccountMenu company={company} session={session} onSettings={() => go("settings")} onSwitch={() => onSignOut("switch")} onSignOut={() => onSignOut()} />
          </div>
        </header>
        <div className="hr-content">
          {needsConfirm && (
            <div className="verify-banner" role="status">
              <span><FiAlertTriangle aria-hidden="true" /> {isOwner
                ? t("Confirm your email: we sent a link to {email}. Until then, your roles don't show to applicants.", { email: company.email })
                : t("The account owner still needs to confirm their email. Until then, roles don't show to applicants.")}</span>
              {isOwner && <button className="btn btn-secondary btn-sm" onClick={resend} disabled={resending}>{resending ? <Spinner /> : t("Send the link again")}</button>}
            </div>
          )}
          <div className="hr-back"><BackButton fallback={section === "overview" ? "/" : section === "jobs" && route.jobId ? "/hr/jobs" : "/hr"} /></div>
          {content}
        </div>
      </div>
    </div>
  );
}
