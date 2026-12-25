import { API_BASE } from "./config";
import { t } from "./i18n";

export class ApiError extends Error {
  constructor(message, { status = 0, detail = "" } = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

async function readErrorDetail(res) {
  let text = "";
  try {
    text = await res.text();
  } catch {
    return "";
  }
  try {
    const data = JSON.parse(text);
    if (typeof data?.detail === "string") return data.detail;
    if (Array.isArray(data?.detail)) return data.detail.map((d) => d?.msg || "").filter(Boolean).join("; ");
  } catch {}
  return text;
}

// Turns a backend problem into a sentence a person can act on.
export function friendlyUploadError(status, detail) {
  const d = String(detail || "");
  if (/already a candidate/i.test(d)) return t("This person is already a candidate for this role.");
  if (status === 413) return t("This file is too large. Please upload a resume under 5 MB.");
  if (status === 429 && /lot of CVs/i.test(d)) return t("You've uploaded a lot of CVs in the last hour. Please wait a little and try the rest again.");
  if (status === 429) return t("Too many attempts from your network. Please wait a while and try again.");
  if (status === 400) {
    if (/unsupported file type/i.test(d)) return t("Please upload your resume as a PDF, Word (.docx), text (.txt) file or a photo (JPG, PNG).");
    if (/scanned CV/i.test(d)) return t("This looks like a scanned CV, and it can't be read right now. Please upload a PDF or Word file with selectable text.");
    if (/could not extract text|no text could be found/i.test(d)) return t("We couldn't read any text in this file. Please check it's a CV and try another copy.");
    return t("This file couldn't be processed. Please try a different file.");
  }
  if (status === 503) return t("Resume analysis is temporarily unavailable. Please try again later.");
  if (status === 504) return t("Resume analysis took too long. Please try again.");
  if (/not valid JSON/i.test(d)) return t("The analysis didn't come back in the expected format. Please try again.");
  return t("We couldn't analyze your resume right now. Please try again in a moment.");
}

const OFFLINE = () => t("We couldn't reach the Recrify service. Check your internet connection and try again.");

// JSON requests to the Recrify API. Throws ApiError with a message people can read.
export async function apiRequest(path, { method = "GET", body, token, adminKey } = {}) {
  const headers = {};
  if (adminKey) headers["X-Admin-Token"] = adminKey;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  let res;
  try {
    res = await fetch(`${API_BASE}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError(OFFLINE(), { status: 0 });
  }
  if (!res.ok) {
    const detail = await readErrorDetail(res);
    let message = detail;
    if (res.status === 404 && /Not Found/i.test(detail)) message = t("This part of Recrify isn't available on the server yet.");
    else if (res.status === 422) message = t("Some details aren't valid. Please check the form.");
    else if (res.status >= 500) message = t("Something went wrong on our side. Please try again.");
    throw new ApiError(t(message || "Something went wrong. Please try again."), { status: res.status, detail });
  }
  try {
    return await res.json();
  } catch {
    return {};
  }
}

export const accountApi = {
  signup: (body) => apiRequest("/api/auth/signup", { method: "POST", body }),
  login: (body) => apiRequest("/api/auth/login", { method: "POST", body }),
  forgotPassword: (body) => apiRequest("/api/auth/forgot", { method: "POST", body }),
  resetPassword: (body) => apiRequest("/api/auth/reset", { method: "POST", body }),
  workspace: (token) => apiRequest("/api/workspace", { token }),
  updateCompany: (token, body) => apiRequest("/api/me", { method: "PATCH", token, body }),
  changePassword: (token, body) => apiRequest("/api/me/password", { method: "POST", token, body }),
  deleteAccount: (token, body) => apiRequest("/api/me/delete", { method: "POST", token, body }),
  createJob: (token, body) => apiRequest("/api/jobs", { method: "POST", token, body }),
  updateJob: (token, id, body) => apiRequest(`/api/jobs/${encodeURIComponent(id)}`, { method: "PATCH", token, body }),
  deleteJob: (token, id) => apiRequest(`/api/jobs/${encodeURIComponent(id)}`, { method: "DELETE", token }),
  deleteJobApplications: (token, id) => apiRequest(`/api/jobs/${encodeURIComponent(id)}/applications`, { method: "DELETE", token }),
  updateApplication: (token, id, body) => apiRequest(`/api/applications/${encodeURIComponent(id)}`, { method: "PATCH", token, body }),
  deleteApplication: (token, id) => apiRequest(`/api/applications/${encodeURIComponent(id)}`, { method: "DELETE", token }),
  addSourced: (token, body) => apiRequest("/api/sourced", { method: "POST", token, body }),
  updateSourced: (token, id, body) => apiRequest(`/api/sourced/${encodeURIComponent(id)}`, { method: "PATCH", token, body }),
  deleteSourced: (token, id) => apiRequest(`/api/sourced/${encodeURIComponent(id)}`, { method: "DELETE", token }),
  messages: (token) => apiRequest("/api/messages", { token }),
  updateMessage: (token, id, body) => apiRequest(`/api/messages/${encodeURIComponent(id)}`, { method: "PATCH", token, body }),
  deleteMessage: (token, id) => apiRequest(`/api/messages/${encodeURIComponent(id)}`, { method: "DELETE", token }),
  nameCheck: (name) => apiRequest(`/api/auth/name-check?name=${encodeURIComponent(name)}`),
  verifyEmail: (body) => apiRequest("/api/auth/verify", { method: "POST", body }),
  resendVerification: (token) => apiRequest("/api/me/verify/resend", { method: "POST", token }),
  team: (token) => apiRequest("/api/team", { token }),
  invite: (token, body) => apiRequest("/api/team/invite", { method: "POST", token, body }),
  removeMember: (token, id) => apiRequest(`/api/team/${encodeURIComponent(id)}`, { method: "DELETE", token }),
  readInvite: (inviteToken) => apiRequest(`/api/auth/invite/${encodeURIComponent(inviteToken)}`),
  acceptInvite: (body) => apiRequest("/api/auth/accept-invite", { method: "POST", body }),
  draftJob: (token, body) => apiRequest("/api/jobs/draft", { method: "POST", token, body }),
};

export const adminApi = {
  messages: (key) => apiRequest("/api/admin/messages", { adminKey: key }),
  updateMessage: (key, id, body) => apiRequest(`/api/admin/messages/${encodeURIComponent(id)}`, { method: "PATCH", adminKey: key, body }),
  deleteMessage: (key, id) => apiRequest(`/api/admin/messages/${encodeURIComponent(id)}`, { method: "DELETE", adminKey: key }),
  problems: (key) => apiRequest("/api/admin/problems", { adminKey: key }),
  clearProblems: (key) => apiRequest("/api/admin/problems", { method: "DELETE", adminKey: key }),
  usage: (key) => apiRequest("/api/admin/usage", { adminKey: key }),
};

export const publicApi = {
  jobs: () => apiRequest("/api/public/jobs"),
  company: (slug) => apiRequest(`/api/public/companies/${encodeURIComponent(slug)}`),
  apply: (slug, jobId, body) => apiRequest(`/api/public/companies/${encodeURIComponent(slug)}/jobs/${encodeURIComponent(jobId)}/applications`, { method: "POST", body }),
  status: (code) => apiRequest(`/api/public/applications/${encodeURIComponent(code)}`),
  message: (body) => apiRequest("/api/public/messages", { method: "POST", body }),
  deleteApplication: (code, body) => apiRequest(`/api/public/applications/${encodeURIComponent(code)}/delete`, { method: "POST", body }),
};

// Sends a site error to the server so the owner hears about it (a few per page, never page contents).
let reported = 0;
export function reportClientError(message, where) {
  if (reported >= 5 || !message) return;
  reported += 1;
  try {
    const body = JSON.stringify({ message: String(message).slice(0, 500), where: String(where || window.location.hash.split("?")[0] || "/").slice(0, 200) });
    fetch(`${API_BASE}/api/client-errors`, { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(() => {});
  } catch { /* reporting must never break the page */ }
}

export async function pingBackend() {
  try {
    const res = await fetch(`${API_BASE}/health`, { method: "GET" });
    return res.ok;
  } catch {
    return false;
  }
}

export async function uploadResume({ file, job, language }) {
  const fd = new FormData();
  fd.append("file", file);
  fd.append("job_role", job.title);
  fd.append("language", language);
  fd.append("job_description", job.requirements);
  if (job.criteria && job.criteria.length) fd.append("criteria", JSON.stringify(job.criteria));

  let res;
  try {
    res = await fetch(`${API_BASE}/upload_resume`, { method: "POST", body: fd });
  } catch {
    throw new ApiError(OFFLINE(), { status: 0 });
  }
  if (!res.ok) {
    const detail = await readErrorDetail(res);
    throw new ApiError(friendlyUploadError(res.status, detail), { status: res.status, detail });
  }
  return res.json();
}

// Adds one CV to a role in a company account: read, scored against the role and saved (no interview yet).
export async function addCvToRole({ token, jobId, file, language }) {
  const fd = new FormData();
  fd.append("file", file);
  fd.append("language", language || "en-US");
  let res;
  try {
    res = await fetch(`${API_BASE}/api/jobs/${encodeURIComponent(jobId)}/cvs`, { method: "POST", body: fd, headers: { Authorization: `Bearer ${token}` } });
  } catch {
    throw new ApiError(OFFLINE(), { status: 0 });
  }
  if (!res.ok) {
    const detail = await readErrorDetail(res);
    const message = res.status === 401 ? t("Please sign in again.") : res.status === 404 ? t("This role no longer exists.") : friendlyUploadError(res.status, detail);
    throw new ApiError(message, { status: res.status, detail });
  }
  return res.json();
}

function filenameFrom(res, fallback) {
  const cd = res.headers.get("Content-Disposition") || res.headers.get("content-disposition");
  const star = cd && cd.match(/filename\*=UTF-8''([^;]+)/i);
  if (star) {
    try { return decodeURIComponent(star[1].trim()); } catch { /* fall back to the plain name */ }
  }
  const m = cd && cd.match(/filename="?([^";]+)"?/);
  return (m && m[1]) || fallback;
}

export async function downloadDocument(path, body, fallbackName) {
  let res;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ApiError(OFFLINE());
  }
  if (!res.ok) {
    const detail = await readErrorDetail(res);
    throw new ApiError(t("The report couldn't be generated. Please try again."), { status: res.status, detail });
  }
  const blob = await res.blob();
  const filename = filenameFrom(res, fallbackName);
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.URL.revokeObjectURL(url);
  return filename;
}
