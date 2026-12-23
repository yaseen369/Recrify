import React, { useMemo, useState } from "react";
import { FiBarChart2, FiBriefcase, FiExternalLink, FiGrid, FiLogOut, FiMenu, FiSearch, FiX } from "react-icons/fi";
import { Logo } from "../../components/ui";
import { navigate } from "../../lib/router";
import Overview from "./Overview";
import JobsSection from "./JobsSection";
import CandidatesSection from "./CandidatesSection";
import SourcingSection from "./SourcingSection";

const NAV = [
  { key: "overview", label: "Overview", icon: <FiGrid /> },
  { key: "jobs", label: "Jobs", icon: <FiBriefcase /> },
  { key: "candidates", label: "Candidates", icon: <FiBarChart2 /> },
  { key: "sourcing", label: "Sourcing", icon: <FiSearch /> },
];

export default function HrApp({ route, store, onSignOut }) {
  const { jobs, applications } = store;
  const [menuOpen, setMenuOpen] = useState(false);
  const section = NAV.some((n) => n.key === route.section) ? route.section : "overview";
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

  return (
    <div className={`hr-shell ${menuOpen ? "menu-open" : ""}`}>
      <aside className="hr-sidebar" aria-label="Hiring workspace">
        <div className="hr-sidebar-top">
          <Logo onClick={() => go("overview")} subtitle="Hiring" />
          <button className="icon-btn hr-menu-close" aria-label="Close menu" onClick={() => setMenuOpen(false)}><FiX /></button>
        </div>
        <nav className="hr-nav">
          {NAV.map((item) => (
            <button
              key={item.key}
              className={`hr-nav-item ${section === item.key ? "is-active" : ""}`}
              aria-current={section === item.key ? "page" : undefined}
              onClick={() => go(item.key, item.key === "candidates" || item.key === "sourcing" ? selectedJob?.id : "")}
            >
              {item.icon}<span>{item.label}</span>
              {item.key === "jobs" && <span className="nav-count">{jobs.length}</span>}
              {item.key === "candidates" && <span className="nav-count">{applications.filter((a) => jobs.some((j) => j.id === a.jobId)).length}</span>}
            </button>
          ))}
        </nav>
        <div className="hr-sidebar-foot">
          <a className="hr-nav-item" href="#/" target="_blank" rel="noreferrer"><FiExternalLink /><span>View careers site</span></a>
          <button className="hr-nav-item" onClick={onSignOut}><FiLogOut /><span>Sign out</span></button>
        </div>
      </aside>
      {menuOpen && <div className="hr-scrim" onClick={() => setMenuOpen(false)} aria-hidden="true" />}

      <div className="hr-main">
        <header className="hr-topbar">
          <button className="icon-btn hr-menu-btn" aria-label="Open menu" onClick={() => setMenuOpen(true)}><FiMenu /></button>
          <h1>{NAV.find((n) => n.key === section)?.label}</h1>
          <div className="hr-topbar-right">
            <span className="avatar" aria-hidden="true">HR</span>
            <span className="hide-mobile small">Hiring team</span>
          </div>
        </header>
        <div className="hr-content">
          {section === "overview" && <Overview store={store} counts={counts} go={go} />}
          {section === "jobs" && <JobsSection key={route.jobId === "new" ? "new" : "list"} store={store} counts={counts} go={go} openNew={route.jobId === "new"} />}
          {section === "candidates" && <CandidatesSection store={store} job={selectedJob} onSelectJob={selectJob} />}
          {section === "sourcing" && <SourcingSection store={store} job={selectedJob} onSelectJob={selectJob} />}
        </div>
      </div>
    </div>
  );
}
