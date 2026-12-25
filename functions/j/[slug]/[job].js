// Cloudflare Pages Function: /j/<company>/<role>
// Link previews (LinkedIn, WhatsApp, X, Slack) don't run the site's JavaScript, so they can't see a role's
// title on the hash-routed page. This answers with the role's title and company in the page's meta tags,
// then sends people on to the real role page.
const DEFAULT_API = "https://recrify-production.up.railway.app";

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function summary(text, max = 180) {
  const lines = String(text || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  let location = "";
  const body = [];
  for (const l of lines) {
    const m = l.match(/^(?:Location|الموقع)\s*:\s*(.+)$/i);
    if (m && !location) { location = m[1].trim(); continue; }
    if (/:\s*$/.test(l)) continue; // headings such as "Responsibilities:"
    body.push(l.replace(/^[-•*]\s*/, ""));
  }
  let out = body.join(" ").replace(/\s+/g, " ").trim();
  if (out.length > max) out = `${out.slice(0, max - 1).replace(/\s+\S*$/, "")}…`;
  return { location, text: out };
}

function isArabic(s) {
  return /[\u0600-\u06FF]/.test(String(s || ""));
}

export function renderPage({ origin, shareUrl, target, company, job }) {
  const title = job && company ? `${job.title} · ${company.name}` : "Recrify · Jobs and AI hiring";
  const info = job ? summary(job.requirements) : { location: "", text: "" };
  const ar = isArabic(job?.title) || isArabic(company?.name);
  const hiring = ar ? `${company?.name || ""} توظّف` : `${company?.name || ""} is hiring`;
  const description = job
    ? [info.location, info.text || (ar ? "قدّم في دقائق على Recrify." : "Apply in minutes on Recrify.")].filter(Boolean).join(" · ")
    : "Apply for open roles and take a short AI interview, or review ranked candidates as a recruiter.";
  const image = `${origin}/og-image.png`;
  return `<!doctype html>
<html lang="${ar ? "ar" : "en"}" dir="${ar ? "rtl" : "ltr"}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Recrify">
<meta property="og:title" content="${esc(job ? `${hiring}: ${job.title}` : title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${esc(shareUrl)}">
<meta property="og:image" content="${esc(image)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Recrify: we're hiring">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(job ? `${hiring}: ${job.title}` : title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${esc(image)}">
<link rel="canonical" href="${esc(shareUrl)}">
<meta http-equiv="refresh" content="0; url=${esc(target)}">
<style>body{font-family:system-ui,sans-serif;background:#11151f;color:#fff;display:grid;place-items:center;min-height:100vh;margin:0}a{color:#fbbf24}</style>
</head>
<body>
<p><a href="${esc(target)}">${esc(job ? (ar ? `افتح وظيفة ${job.title}` : `Open ${job.title}`) : "Open Recrify")}</a></p>
<script>location.replace(${JSON.stringify(target).replace(/</g, "\\u003c")});</script>
</body>
</html>`;
}

export async function onRequestGet({ params, env, request }) {
  const url = new URL(request.url);
  const slug = String(params.slug || "").toLowerCase().slice(0, 120);
  const jobId = String(params.job || "").slice(0, 120);
  const target = `${url.origin}/#/c/${encodeURIComponent(slug)}/jobs/${encodeURIComponent(jobId)}`;
  const api = String(env?.API_BASE || env?.REACT_APP_API_BASE || DEFAULT_API).replace(/\/+$/, "");
  let company = null;
  let job = null;
  try {
    const res = await fetch(`${api}/api/public/companies/${encodeURIComponent(slug)}`, { signal: AbortSignal.timeout(4000), headers: { Accept: "application/json" } });
    if (res.ok) {
      const data = await res.json();
      company = data.company || null;
      job = (data.jobs || []).find((j) => String(j.id) === jobId && j.status !== "closed") || null;
    }
  } catch { /* the page still works: it just has the general preview */ }
  const html = renderPage({ origin: url.origin, shareUrl: url.origin + url.pathname, target, company, job });
  return new Response(html, {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": job ? "public, max-age=300" : "public, max-age=60" },
  });
}
