// Reads the structured parts out of a job's free-text description.
const SECTION_RE = /^([A-Z][A-Za-z /&'-]{2,40}):\s*$/;
const META_RE = /^(Location|Department|Reports To|Employment Type|Type|Salary|Experience)\s*:\s*(.+)$/i;

export function parseJobText(text) {
  const lines = String(text || "").replace(/\r\n/g, "\n").split("\n");
  const meta = {};
  const sections = [];
  let current = null;
  const intro = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    const metaMatch = !current && line.match(META_RE);
    if (metaMatch) {
      meta[metaMatch[1].toLowerCase()] = metaMatch[2].trim();
      continue;
    }
    const sectionMatch = line.match(SECTION_RE);
    if (sectionMatch) {
      current = { title: sectionMatch[1].trim(), items: [], paragraphs: [] };
      sections.push(current);
      continue;
    }
    const bullet = line.match(/^[-*•]\s+(.*)$/);
    const target = current || null;
    if (target) {
      if (bullet) target.items.push(bullet[1].trim());
      else target.paragraphs.push(line);
    } else if (bullet) {
      intro.push(`• ${bullet[1].trim()}`);
    } else {
      intro.push(line);
    }
  }

  const summarySection = sections.find((s) => /summary|about|overview/i.test(s.title));
  const summary = (summarySection?.paragraphs.join(" ") || intro.join(" ") || "").trim();
  return {
    location: meta.location || "",
    department: meta.department || "",
    reportsTo: meta["reports to"] || "",
    meta,
    intro,
    summary,
    sections: sections.filter((s) => s.items.length || s.paragraphs.length),
  };
}

export function jobSummary(job, max = 170) {
  const { summary } = parseJobText(job?.requirements);
  if (!summary) return "";
  return summary.length > max ? `${summary.slice(0, max).replace(/\s+\S*$/, "")}…` : summary;
}

export function jobLocation(job) {
  return job?.location || parseJobText(job?.requirements).location || "";
}

export function timeAgo(iso, now = Date.now()) {
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return "";
  const diff = Math.max(0, now - t);
  const min = Math.round(diff / 60000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} hour${h === 1 ? "" : "s"} ago`;
  const d = Math.round(h / 24);
  if (d < 30) return `${d} day${d === 1 ? "" : "s"} ago`;
  return new Date(t).toLocaleDateString();
}

export function formatDate(iso) {
  const t = new Date(iso);
  if (!Number.isFinite(t.getTime())) return "—";
  return t.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

export function scoreTier(score) {
  const s = Number(score) || 0;
  if (s >= 75) return { key: "strong", label: "Strong match" };
  if (s >= 50) return { key: "fair", label: "Possible match" };
  return { key: "low", label: "Low match" };
}

export function initials(name) {
  return String(name || "?")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("") || "?";
}
