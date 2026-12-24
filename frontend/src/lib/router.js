// Hash routes keep the site working on any static host without server rewrites.
//   #/                         main page: job seekers and companies
//   #/jobs                     every open role on Recrify (the job board)
//   #/c/:slug                  a company's careers page (slug "demo" is the sample company)
//   #/c/:slug/jobs/:id         one role
//   #/c/:slug/jobs/:id/apply   the application
//   #/status/:code             a candidate checks where their application stands
//   #/signup, #/login          company accounts
//   #/hr/:section/:jobId       the hiring workspace
//   #/jobs/:id/...             older links to the sample company, still supported
export function parseRoute(hash) {
  const path = String(hash || "").replace(/^#/, "").split("?")[0].replace(/\/+$/, "") || "/";
  const parts = path.split("/").filter(Boolean).map((p) => { try { return decodeURIComponent(p); } catch { return p; } });
  if (parts.length === 0) return { name: "home" };
  const [a, b, c, d] = parts;
  if (a === "c" && b) {
    const slug = b.toLowerCase();
    if (c === "jobs" && d && parts[4] === "apply") return { name: "apply", slug, jobId: d };
    if (c === "jobs" && d) return { name: "job", slug, jobId: d };
    return { name: "careers", slug };
  }
  if (a === "jobs" && b && c === "apply") return { name: "apply", slug: "demo", jobId: b };
  if (a === "jobs" && b) return { name: "job", slug: "demo", jobId: b };
  if (a === "jobs" || a === "find-jobs") return { name: "board" };
  if (a === "careers") return { name: "careers", slug: "demo" };
  if (a === "status") return { name: "status", code: b || "" };
  if (a === "signup") return { name: "signup" };
  if (a === "login") return { name: "login" };
  if (a === "hr" && b === "login") return { name: "login" };
  if (a === "hr" && b === "welcome") return { name: "welcome" };
  if (a === "hr") return { name: "hr", section: b || "overview", jobId: c || "" };
  return { name: "not-found" };
}

export function navigate(path) {
  const target = `#${path.startsWith("/") ? path : `/${path}`}`;
  if (window.location.hash !== target) window.location.hash = target;
  else window.dispatchEvent(new HashChangeEvent("hashchange"));
}

export function careersPath(slug, jobId, apply = false) {
  const base = `/c/${encodeURIComponent(slug || "demo")}`;
  if (!jobId) return base;
  return `${base}/jobs/${encodeURIComponent(jobId)}${apply ? "/apply" : ""}`;
}
