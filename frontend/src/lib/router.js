// Hash routes keep the site working on any static host without server rewrites.
export function parseRoute(hash) {
  const path = String(hash || "").replace(/^#/, "").replace(/\/+$/, "") || "/";
  const parts = path.split("/").filter(Boolean).map((p) => { try { return decodeURIComponent(p); } catch { return p; } });
  if (parts.length === 0) return { name: "careers" };
  if (parts[0] === "jobs" && parts[1] && parts[2] === "apply") return { name: "apply", jobId: parts[1] };
  if (parts[0] === "jobs" && parts[1]) return { name: "job", jobId: parts[1] };
  if (parts[0] === "jobs") return { name: "careers" };
  if (parts[0] === "hr" && parts[1] === "login") return { name: "hr-login" };
  if (parts[0] === "hr") {
    const section = parts[1] || "overview";
    return { name: "hr", section, jobId: parts[2] || "" };
  }
  return { name: "not-found" };
}

export function navigate(path) {
  const target = `#${path.startsWith("/") ? path : `/${path}`}`;
  if (window.location.hash !== target) window.location.hash = target;
  else window.dispatchEvent(new HashChangeEvent("hashchange"));
}
