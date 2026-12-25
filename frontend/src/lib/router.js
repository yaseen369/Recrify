// Hash routes keep the site working on any static host without server rewrites.
//   #/                         main page: job seekers and companies
//   #/jobs                     every open role on Recrify (the job board)
//   #/c/:slug                  a company's careers page (slug "demo" is the sample company)
//   #/c/:slug/jobs/:id         one role
//   #/c/:slug/jobs/:id/apply   the application
//   #/status/:code             a candidate checks where their application stands
//   #/signup, #/login          company accounts
//   #/forgot, #/reset/:token   ask for a password reset email, and set a new password from its link
//   #/verify/:token            confirm a company's email (link from the sign-up email)
//   #/join/:token              accept a team invite
//   #/help #/faq #/about #/privacy #/terms   information pages
//   #/contact?company=&kind=&ref=           questions, complaints (#/complaints) and feedback
//   #/admin                    Recrify's own inbox (needs the server's admin key)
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
  if (["help", "faq", "privacy", "terms", "about"].includes(a)) return { name: "info", page: a };
  if (a === "contact" || a === "complaints" || a === "feedback") {
    const q = new URLSearchParams(String(hash || "").split("?")[1] || "");
    const kind = a === "complaints" ? "complaint" : a === "feedback" ? "feedback" : q.get("kind") || "contact";
    return { name: "contact", kind, company: (q.get("company") || "").toLowerCase(), ref: q.get("ref") || "" };
  }
  if (a === "admin") return { name: "admin" };
  if (a === "login") return { name: "login" };
  if (a === "forgot") return { name: "forgot" };
  if (a === "reset") return { name: "reset", token: parts.slice(1).join("/") };
  if (a === "verify") return { name: "verify", token: parts.slice(1).join("/") };
  if (a === "join") return { name: "join", token: parts.slice(1).join("/") };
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

// Pages opened in this tab, so a Back button returns to the page the person came from.
// With nothing to go back to (a shared link opened directly), Back goes to a sensible parent page.
const trail = [];
let replacing = false;
export function notePage(hash) {
  const h = hash && hash !== "#" ? hash : "#/";
  if (replacing) {
    // Going up to a parent page replaces the current one, so Back never bounces between the two.
    replacing = false;
    if (trail.length) trail[trail.length - 1] = h;
    else trail.push(h);
    return;
  }
  if (trail.length > 1 && trail[trail.length - 2] === h) trail.pop();
  else if (trail[trail.length - 1] !== h) trail.push(h);
}
export function canGoBack() {
  return trail.length > 1;
}
export function goBack(fallback = "/") {
  if (canGoBack()) {
    window.history.back();
    return;
  }
  const target = `#${fallback.startsWith("/") ? fallback : `/${fallback}`}`;
  if (window.location.hash === target) return;
  replacing = true;
  window.history.replaceState(window.history.state, "", target);
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}
export function resetTrailForTests() {
  trail.length = 0;
  replacing = false;
}
