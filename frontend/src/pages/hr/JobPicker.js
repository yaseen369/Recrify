import React from "react";

export default function JobPicker({ jobs, job, onSelect, counts }) {
  if (!jobs.length) return null;
  return (
    <label className="job-picker">
      <span className="small muted">Role</span>
      <select className="input" value={job?.id || ""} onChange={(e) => onSelect(e.target.value)} aria-label="Select role">
        {jobs.map((j) => <option key={j.id} value={j.id}>{j.title}{counts ? ` (${counts[j.id] || 0})` : ""}</option>)}
      </select>
    </label>
  );
}
