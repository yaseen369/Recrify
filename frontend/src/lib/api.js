import { API_BASE } from "./config";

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
  if (status === 413) return d || "This file is too large. Please upload a smaller resume.";
  if (status === 400) {
    if (/unsupported file type/i.test(d)) return "Please upload your resume as a PDF, Word (.docx) or text (.txt) file.";
    if (/could not extract text/i.test(d)) return "We couldn't read any text in this file. If it's a scanned image, please upload a PDF or Word file with selectable text.";
    return d || "This file couldn't be processed. Please try a different file.";
  }
  if (status === 503) return "Resume analysis is temporarily unavailable. Please try again later.";
  if (status === 504) return "Resume analysis took too long. Please try again.";
  if (/not valid JSON/i.test(d)) return "The analysis didn't come back in the expected format. Please try again.";
  return "We couldn't analyze your resume right now. Please try again in a moment.";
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

  let res;
  try {
    res = await fetch(`${API_BASE}/upload_resume`, { method: "POST", body: fd });
  } catch {
    throw new ApiError("We couldn't reach the Recrify service. Check your internet connection and try again.", { status: 0 });
  }
  if (!res.ok) {
    const detail = await readErrorDetail(res);
    throw new ApiError(friendlyUploadError(res.status, detail), { status: res.status, detail });
  }
  return res.json();
}

function filenameFrom(res, fallback) {
  const cd = res.headers.get("Content-Disposition") || res.headers.get("content-disposition");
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
    throw new ApiError("We couldn't reach the Recrify service. Check your internet connection and try again.");
  }
  if (!res.ok) {
    const detail = await readErrorDetail(res);
    throw new ApiError("The report couldn't be generated. Please try again.", { status: res.status, detail });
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
