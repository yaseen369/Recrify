import React, { useMemo, useState } from "react";
import { FiArrowRight, FiBriefcase, FiCheckCircle, FiPlus, FiTrendingUp, FiUsers } from "react-icons/fi";
import { EmptyState, ScoreBar } from "../../components/ui";
import { initials, jobLocation, timeAgo } from "../../lib/jobs";
import { rankAll } from "./useRanking";
import CandidateDrawer from "./CandidateDrawer";

export default function Overview({ store, counts, go }) {
  const { jobs, applications } = store;
  const ranked = useMemo(() => rankAll(applications, jobs), [applications, jobs]);
  const [openId, setOpenId] = useState(null);
  const open = ranked.find((a) => a.id === openId) || null;

  const avg = ranked.length ? Math.round(ranked.reduce((s, a) => s + (a.computedFinalScore || 0), 0) / ranked.length) : 0;
  const strong = ranked.filter((a) => (a.computedFinalScore || 0) >= 75).length;
  const recent = [...ranked].sort((a, b) => new Date(b.completedAt || b.createdAt || 0) - new Date(a.completedAt || a.createdAt || 0)).slice(0, 6);

  return (
    <div className="stack-lg">
      <div className="stat-grid">
        <div className="stat"><span className="stat-icon"><FiBriefcase /></span><div><strong>{jobs.length}</strong><span>Open roles</span></div></div>
        <div className="stat"><span className="stat-icon"><FiUsers /></span><div><strong>{ranked.length}</strong><span>Applicants</span></div></div>
        <div className="stat"><span className="stat-icon"><FiTrendingUp /></span><div><strong>{ranked.length ? avg : "—"}</strong><span>Average score</span></div></div>
        <div className="stat"><span className="stat-icon"><FiCheckCircle /></span><div><strong>{strong}</strong><span>Strong matches (75+)</span></div></div>
      </div>

      <div className="two-col">
        <section className="panel">
          <div className="panel-head">
            <h2>Roles</h2>
            <button className="btn btn-secondary btn-sm" onClick={() => go("jobs", "new")}><FiPlus /> New role</button>
          </div>
          {jobs.length === 0 ? (
            <EmptyState icon={<FiBriefcase />} title="No roles yet" action={<button className="btn btn-primary" onClick={() => go("jobs", "new")}>Create your first role</button>}>
              Create a role to start receiving applications.
            </EmptyState>
          ) : (
            <ul className="role-list">
              {jobs.map((job) => {
                const top = ranked.find((a) => a.jobId === job.id);
                return (
                  <li key={job.id}>
                    <button className="role-row" onClick={() => go("candidates", job.id)}>
                      <div>
                        <strong>{job.title}</strong>
                        <span className="muted small">{jobLocation(job) || "Location not set"} · {counts[job.id] || 0} applicants</span>
                      </div>
                      {top ? <span className="small muted hide-mobile">Top: {top.candidateName} ({top.computedFinalScore})</span> : <span className="small muted hide-mobile">No applicants yet</span>}
                      <FiArrowRight aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="panel">
          <div className="panel-head"><h2>Recent applicants</h2></div>
          {recent.length === 0 ? (
            <EmptyState icon={<FiUsers />} title="No applicants yet">Share your careers page to start receiving applications.</EmptyState>
          ) : (
            <ul className="person-list">
              {recent.map((a) => (
                <li key={a.id}>
                  <button className="person-row" onClick={() => setOpenId(a.id)}>
                    <span className="avatar avatar-sm" aria-hidden="true">{initials(a.candidateName)}</span>
                    <div className="person-main">
                      <strong>{a.candidateName}</strong>
                      <span className="muted small">{a.job.title} · {timeAgo(a.completedAt || a.createdAt)}</span>
                    </div>
                    <div className="person-score"><ScoreBar score={a.computedFinalScore} /></div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <CandidateDrawer key={open?.id || "none"} application={open} job={open?.job} rank={open?.rank} onClose={() => setOpenId(null)} store={store} />
    </div>
  );
}
