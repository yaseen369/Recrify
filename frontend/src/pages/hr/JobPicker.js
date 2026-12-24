import React from "react";
import { t } from "../../lib/i18n";

export default function JobPicker({ jobs, job, onSelect, counts }) {
  if (!jobs.length) return null;
  return (
    <label className="job-picker">
      <span className="small muted">{t("Role")}</span>
      <select className="input" value={job?.id || ""} onChange={(e) => onSelect(e.target.value)} aria-label={t("Select role")}>
        {jobs.map((j) => <option key={j.id} value={j.id}>{j.title}{counts ? ` (${counts[j.id] || 0})` : ""}{j.status === "closed" ? ` · ${t("Closed")}` : ""}</option>)}
      </select>
    </label>
  );
}
