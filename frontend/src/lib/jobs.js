import { locale, t } from "./i18n";

// Reads the structured parts out of a job's free-text description.
const SECTION_RE = /^([A-Z\u0600-\u06FF][A-Za-z\u0600-\u06FF /&'-]{2,40})\s*[:：]\s*$/;
const META_RE = /^(Location|Department|Reports To|Employment Type|Type|Salary|Experience|الموقع|القسم|نوع الوظيفة|الراتب|الخبرة)\s*:\s*(.+)$/i;
const META_ALIASES = { "الموقع": "location", "القسم": "department", "نوع الوظيفة": "employment type", "الراتب": "salary", "الخبرة": "experience" };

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
      meta[META_ALIASES[metaMatch[1]] || metaMatch[1].toLowerCase()] = metaMatch[2].trim();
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

  const summarySection = sections.find((s) => /summary|about|overview|نبذة|ملخص|عن الوظيفة/i.test(s.title));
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
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return "";
  const diff = Math.max(0, now - ts);
  const min = Math.round(diff / 60000);
  if (min < 1) return t("just now");
  let rtf = null;
  try { rtf = new Intl.RelativeTimeFormat(locale(), { numeric: "auto" }); } catch {}
  const fmt = (n, unit) => (rtf ? rtf.format(-n, unit) : `${n} ${unit}${n === 1 ? "" : "s"} ago`);
  if (min < 60) return fmt(min, "minute");
  const h = Math.round(min / 60);
  if (h < 24) return fmt(h, "hour");
  const d = Math.round(h / 24);
  if (d < 30) return fmt(d, "day");
  return formatDate(iso);
}

export function formatDate(iso) {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "—";
  try {
    return d.toLocaleDateString(locale(), { year: "numeric", month: "short", day: "numeric" });
  } catch {
    return d.toDateString();
  }
}

export function scoreTier(score) {
  const s = Number(score) || 0;
  if (s >= 75) return { key: "strong", label: t("Strong match") };
  if (s >= 50) return { key: "fair", label: t("Possible match") };
  return { key: "low", label: t("Low match") };
}

export function initials(name) {
  return String(name || "?")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("") || "?";
}

// A CV added without an email address is saved with a placeholder; show nothing for it.
export function realEmail(app) {
  const e = String(app?.candidateEmail || "");
  return /@no-email\.invalid$/i.test(e) ? "" : e;
}

// Questions to ask a candidate: the AI's suggestions, or ones built from the requirements they don't show.
export function questionsFor(app) {
  const ats = app?.ats || {};
  const fromAi = Array.isArray(ats.interview_questions) ? ats.interview_questions.filter(Boolean).map(String) : [];
  if (fromAi.length) return fromAi.slice(0, 5);
  const reqs = Array.isArray(ats.requirements) ? ats.requirements : [];
  const gaps = reqs.filter((r) => r && r.met !== "yes").sort((a, b) => Number(Boolean(b.mustHave)) - Number(Boolean(a.mustHave)));
  return gaps.slice(0, 4).map((r) => (r.met === "partly"
    ? t("Can you tell us more about your experience with {x}?", { x: r.requirement })
    : t("Have you worked with {x}? Tell us about a time you did.", { x: r.requirement })));
}

// The hiring stages a candidate moves through, in order. "rejected" can be picked at any point.
export const STAGES = ["new", "shortlisted", "interview", "offer", "hired", "rejected"];
export function stageLabel(stage) {
  return {
    new: t("New"), shortlisted: t("Shortlisted"), interview: t("Interview"), offer: t("Offer"), hired: t("Hired"), rejected: t("Rejected"),
  }[stage] || t("New");
}
