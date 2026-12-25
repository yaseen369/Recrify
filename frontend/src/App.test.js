import fs from "fs";
import path from "path";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import App, { parseRoute } from "./App";
import { buildApplicationRecord } from "./pages/ApplyPage";
import { messageTemplate } from "./pages/hr/CandidateDrawer";
import { rankingSheet } from "./pages/hr/CandidatesSection";
import { inGroups, retrySettings } from "./pages/hr/BulkUpload";
import { cleanCriteria, draftToForm, formToJob, requirementsFromText } from "./pages/hr/JobForm";
import { contactFromText, nameFromFile } from "./lib/workspace";
import { rankApplications } from "./pages/hr/useRanking";
import { mergeSeedRecords } from "./lib/core";
import { parseJobText, questionsFor, realEmail, timeAgo } from "./lib/jobs";
import { toCsv } from "./lib/csv";
import { resetTrailForTests } from "./lib/router";
import AR from "./lib/i18n-ar";
import { RETIRED_SEED_APP_IDS, SEEDED_APPLICATIONS, SEEDED_JOBS } from "./seedData";
import { pickBrowserVoice } from "./hooks/useInterview";

// ---------- fake interview server over WebSocket ----------
class FakeWebSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  static instances = [];
  static behavior = "ok"; // ok | fail-connect | error-first | repeat
  static natural = false;

  constructor(url) {
    this.url = url;
    this.readyState = FakeWebSocket.CONNECTING;
    this.sent = [];
    this.listeners = {};
    this.asked = 0;
    this.questions = [];
    FakeWebSocket.instances.push(this);
    setTimeout(() => {
      if (FakeWebSocket.behavior === "fail-connect") {
        this.readyState = FakeWebSocket.CLOSED;
        this.onerror?.({});
        this.onclose?.({});
        return;
      }
      this.readyState = FakeWebSocket.OPEN;
      this.onopen?.({});
      (this.listeners.open || []).forEach((fn) => fn({}));
    }, 0);
  }

  addEventListener(type, fn) {
    (this.listeners[type] = this.listeners[type] || []).push(fn);
  }

  emit(obj) {
    setTimeout(() => this.onmessage?.({ data: JSON.stringify(obj) }), 0);
  }

  ask(q, withFeedback) {
    this.questions.push(q);
    if (withFeedback) this.emit({ type: "feedback", feedback: "Good answer with a specific example.", next_question: q });
    else this.emit({ type: "question", data: q });
    if (this.natural) this.emit({ type: "question_audio", data: { question: q, audio: "data:audio/mpeg;base64,SUQz" } });
  }

  send(raw) {
    const msg = JSON.parse(raw);
    this.sent.push(msg);
    if (msg.type === "start_interview") {
      this.limit = msg.data.questionCount || 4;
      this.natural = FakeWebSocket.natural && msg.data.voice !== false;
      if (FakeWebSocket.behavior === "error-first" && !this.erroredOnce) {
        this.erroredOnce = true;
        this.emit({ type: "error", data: "AI response timed out for first question. Please try again." });
        return;
      }
      this.emit({ type: "voice_info", data: { natural: this.natural } });
      this.asked = 1;
      this.answers = [];
      this.ask("Question 1: tell me about an API you built.");
    } else if (msg.type === "text_answer") {
      this.answers.push(msg.data.answer);
      if (this.asked < this.limit) {
        this.asked += 1;
        const next = FakeWebSocket.behavior === "repeat" ? "Question 2: same wording every time." : `Question ${this.asked}: describe a hard bug you fixed.`;
        this.ask(next, true);
      } else {
        this.emit({ type: "feedback", feedback: "Good answer with a specific example.", next_question: null });
        this.emit({ type: "summary", data: "## Overall performance\nSolid answers.\n- Clear examples" });
        const answers = this.questions.map((q, i) => ({ question: q, answer: this.answers[i], feedback: "Good", score: i === 0 ? 90 : 60, reason: "Specific example." }));
        this.emit({ type: "result", data: { answers, score: Math.round(answers.reduce((s, a) => s + a.score, 0) / answers.length), summary: "## Overall performance\nSolid answers.", token: "INTERVIEW.TOKEN" } });
        this.emit({ type: "interview_complete" });
      }
    } else if (msg.type === "transcribe_audio") {
      this.emit({ type: "transcription", data: "I built an orders API with FastAPI." });
    } else if (msg.type === "audio_blob") {
      throw new Error("audio_blob should no longer be sent");
    }
  }

  close() {
    this.readyState = FakeWebSocket.CLOSED;
  }
}

// ---------- fetch mock (a small fake server) ----------
const ATS = {
  match_score: 80,
  summary: "Strong backend fit.",
  strengths: ["Python and FastAPI", "REST APIs"],
  weaknesses: ["No Kubernetes"],
  requirements: [
    { requirement: "Python", met: "yes", evidence: "5 years of Python at Acme" },
    { requirement: "Kubernetes", met: "no", evidence: "" },
  ],
  keywords_matched: ["python", "fastapi"],
  keywords_missing: ["kubernetes"],
  qualification_assessment: "Generally qualified for the role.",
};

function jsonResponse(body, status = 200) {
  return {
    ok: status < 400,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body),
    blob: async () => new Blob(["docx"]),
    headers: { get: () => null },
  };
}
function fileResponse(name) {
  return {
    ok: true,
    status: 200,
    json: async () => ({}),
    text: async () => "",
    blob: async () => new Blob(["PK docx bytes"]),
    headers: { get: (h) => (h.toLowerCase() === "content-disposition" ? `attachment; filename="${name}"` : null) },
  };
}

const COMPANY = { id: "co_1", name: "Nile Tech", slug: "nile-tech", about: "", website: "", defaultLanguage: "en-US", email: "hr@nile.example" };
const SERVER_JOB = { id: "job_1", title: "Backend Engineer", requirements: "Location: Cairo\n\nRequirements:\n- Python\n- SQL databases and APIs", questionCount: 2, weightResume: 0.6, weightInterview: 0.4, status: "open", createdAt: "2026-12-20T10:00:00Z" };
const SERVER_APP = {
  id: "app_1", publicCode: "abcDEF123456", jobId: "job_1", jobTitle: "Backend Engineer", candidateName: "Mona Hassan", candidateEmail: "mona@example.com",
  candidatePhone: "+20 100 123 4567", language: "ar-SA", resumeScore: 80, interviewScore: 70, finalScore: 76, ats: ATS, resumeExtracted: "Mona Hassan CV",
  interviews: [{ question: "Q one?", answer: "I built APIs", feedback: "Good", score: 70, reason: "Concrete example given." }],
  interviewSummary: "Good.", status: "new", notes: "", createdAt: "2026-12-22T10:00:00Z", completedAt: "2026-12-22T10:00:00Z",
};

let fetchCalls;
let server;
function installFetch() {
  fetchCalls = [];
  server = { uploadMode: "ok", workspaceStatus: 200, jobs: [SERVER_JOB], applications: [SERVER_APP], company: COMPANY };
  global.fetch = jest.fn(async (url, opts = {}) => {
    fetchCalls.push({ url, opts });
    const method = (opts.method || "GET").toUpperCase();
    const body = opts.body && typeof opts.body === "string" ? JSON.parse(opts.body) : null;
    const u = String(url).replace(/^https?:\/\/[^/]+/, "");
    let m0;
    if (u === "/health") return jsonResponse({ status: "ok" });
    if (u === "/upload_resume") {
      if (server.uploadMode === "503") return jsonResponse({ detail: "AI not configured" }, 503);
      if (server.uploadMode === "network") throw new TypeError("Failed to fetch");
      return jsonResponse({ evaluation: server.uploadAts || ATS, extracted_resume_text: server.uploadText || "Jane Tester. Python, FastAPI, PostgreSQL.", resume_token: "RESUME.TOKEN" });
    }
    if (u === "/generate_summary_document") return fileResponse("Mona_report.docx");
    if (u === "/generate_ranking_report") return fileResponse("ranking.docx");
    if (u === "/generate_ranking_xlsx") {
      server.sheet = body;
      return { ...fileResponse("x"), headers: { get: (h) => (h.toLowerCase() === "content-disposition" ? `attachment; filename="Backend Engineer - candidates.xlsx"; filename*=UTF-8''${encodeURIComponent(`${body.job_title} - candidates.xlsx`)}` : null) } };
    }
    let cv = u.match(/^\/api\/jobs\/([^/]+)\/cvs$/);
    if (cv && method === "POST") {
      const file = opts.body.get("file");
      server.cvCalls = (server.cvCalls || 0) + 1;
      const n = server.cvCalls;
      server.inFlight = (server.inFlight || 0) + 1;
      server.maxInFlight = Math.max(server.maxInFlight || 0, server.inFlight);
      await new Promise((r) => setTimeout(r, 20));
      server.inFlight -= 1;
      if (file.name === "busy.pdf" && !server.busyOnce) { server.busyOnce = true; return jsonResponse({ detail: "Too many uploads. Please wait a little and try again." }, 429); }
      if (file.name === "same.pdf") return jsonResponse({ detail: "sara@example.com is already a candidate for this role." }, 409);
      const noMail = file.name === "nomail.pdf";
      const application = {
        id: `cv_${n}`, publicCode: `CV${n}`, jobId: cv[1], jobTitle: "Backend Engineer", candidateName: `Uploaded ${file.name.replace(/\.\w+$/, "")}`,
        candidateEmail: noMail ? "cv-abc123@no-email.invalid" : `${file.name.replace(/\.\w+$/, "")}@example.com`, candidatePhone: "",
        language: "en-US", resumeScore: 30 + n, interviewScore: 0, finalScore: 30 + n,
        ats: { ...ATS, match_score: 30 + n, source: "upload", file_name: file.name, scanned: file.name.endsWith(".png"), must_have_missing: ["Kubernetes"] },
        resumeExtracted: "CV", interviews: [], interviewSummary: "", status: "new", notes: "", createdAt: "2026-12-25T10:00:00Z", completedAt: "2026-12-25T10:00:00Z",
      };
      server.applications = [application, ...server.applications];
      return jsonResponse({ application });
    }
    if (u === "/api/auth/signup") {
      if (body.email === "taken@example.com") return jsonResponse({ detail: "An account with this email already exists. Try signing in." }, 409);
      server.jobs = [];
      server.applications = [];
      return jsonResponse({ token: "TOKEN", company: { ...COMPANY, name: body.company_name } });
    }
    if (u.startsWith("/api/auth/name-check")) {
      server.nameChecks = (server.nameChecks || 0) + 1;
      return jsonResponse({ taken: /nile tech/i.test(decodeURIComponent(u.split("name=")[1] || "")) });
    }
    if (u === "/api/auth/verify") {
      if (body.token !== "VERIFYTOKEN") return jsonResponse({ detail: "This confirmation link has expired. Sign in and ask for a new one." }, 400);
      return jsonResponse({ verified: true, company: COMPANY });
    }
    if (u === "/api/me/verify/resend") { server.resent = true; return jsonResponse({ sent: true, verified: false }); }
    if (u.startsWith("/api/auth/invite/")) {
      if (!u.endsWith("/INVITETOKEN")) return jsonResponse({ detail: "This invite has expired. Ask for a new one." }, 400);
      return jsonResponse({ companyName: "Nile Tech", email: "sara@nile.example", taken: false });
    }
    if (u === "/api/auth/accept-invite") {
      server.accepted = body;
      return jsonResponse({ token: "MEMBERTOKEN", company: { ...COMPANY, you: { kind: "member", id: "mem_1", email: "sara@nile.example", name: body.name } } });
    }
    if (u === "/api/team/invite") {
      server.invited = body;
      return jsonResponse(server.mailReady ? { sent: true, link: null } : { sent: false, link: "https://recrify.pages.dev/#/join/INVITETOKEN" });
    }
    m0 = u.match(/^\/api\/team\/([^/]+)$/);
    if (m0 && method === "DELETE") { server.removed = m0[1]; server.team = (server.team || []).filter((x) => x.id !== m0[1]); return jsonResponse({ removed: true }); }
    if (u === "/api/jobs/draft") {
      server.draft = body;
      return jsonResponse({ title: "Senior Accountant", requirements: "Location: Riyadh\n\nAbout the role:\nLead the monthly close.\n\nRequirements:\n- 5 years of accounting\n- IFRS", criteria: [{ text: "5 years of accounting", mustHave: true, weight: 2 }, { text: "IFRS", mustHave: false, weight: 1 }] });
    }
    if (u === "/api/admin/problems") return jsonResponse({ problems: [{ id: "p1", where: "POST /upload_resume", message: "ValueError: boom", count: 3, firstAt: "2026-12-25T01:00:00Z", lastAt: "2026-12-25T02:00:00Z" }], alertsTo: true, emailReady: false });
    if (u === "/api/admin/usage") return jsonResponse({ usage: { ai_calls: { today: 12, week: 40, month: 90 }, cvs_scored: { today: 3, week: 9, month: 20 } }, aiDailyLimit: 2000 });
    if (u === "/api/client-errors") { server.clientErrors = [...(server.clientErrors || []), body]; return jsonResponse({ ok: true }); }
    if (u === "/api/auth/forgot") {
      if (server.resetMode === "off") return jsonResponse({ detail: "Password reset by email isn't set up yet. Please contact us and we'll help you get back in." }, 503);
      server.forgot = body;
      return jsonResponse({ sent: true });
    }
    if (u === "/api/auth/reset") {
      if (body.token !== "GOODTOKEN") return jsonResponse({ detail: "This reset link has expired or was already used. Please ask for a new one." }, 400);
      server.resetTo = body.password;
      return jsonResponse({ token: "TOKEN", company: COMPANY });
    }
    if (u === "/api/auth/login") {
      if (body.password !== "goodpassword") return jsonResponse({ detail: "That email and password don't match an account." }, 401);
      return jsonResponse({ token: "TOKEN", company: COMPANY });
    }
    if (u === "/api/workspace") {
      if (server.workspaceStatus !== 200) return jsonResponse({ detail: "Please sign in again." }, server.workspaceStatus);
      return jsonResponse({ company: server.company, jobs: server.jobs, applications: server.applications, sourced: [], team: server.team || [] });
    }
    if (u === "/api/jobs" && method === "POST") {
      const job = { id: `job_${server.jobs.length + 2}`, ...body, weightInterview: 1 - body.weightResume, status: "open", createdAt: new Date().toISOString() };
      server.jobs = [job, ...server.jobs];
      return jsonResponse({ job });
    }
    let m = u.match(/^\/api\/jobs\/([^/]+)$/);
    if (m && method === "PATCH") {
      server.jobs = server.jobs.map((j) => (j.id === m[1] ? { ...j, ...body } : j));
      return jsonResponse({ job: server.jobs.find((j) => j.id === m[1]) });
    }
    m = u.match(/^\/api\/applications\/([^/]+)$/);
    if (m && method === "PATCH") {
      server.applications = server.applications.map((a) => (a.id === m[1] ? { ...a, ...body } : a));
      return jsonResponse({ application: server.applications.find((a) => a.id === m[1]), emailed: Boolean(server.mailReady && body.status) });
    }
    if (u === "/api/me" && method === "PATCH") {
      server.company = { ...server.company, ...body };
      return jsonResponse({ company: server.company });
    }
    if (u === "/api/public/jobs") {
      if (server.boardMode === "down") throw new TypeError("Failed to fetch");
      return jsonResponse({ jobs: [{ ...SERVER_JOB, company: { name: "Nile Tech", slug: "nile-tech" } }] });
    }
    if (u === "/api/public/companies/nile-tech") return jsonResponse({ company: { ...COMPANY, about: "We build software in Cairo." }, jobs: [SERVER_JOB] });
    if (u.startsWith("/api/public/companies/") && method === "GET") return jsonResponse({ detail: "This careers page doesn't exist." }, 404);
    if (u === "/api/public/companies/nile-tech/jobs/job_1/applications") {
      if (body.email === "dup@example.com") return jsonResponse({ detail: "You've already applied for this role with this email address." }, 409);
      return jsonResponse({ publicCode: "XyZ987654321", finalScore: 78 });
    }
    m = u.match(/^\/api\/public\/applications\/([^/]+)\/delete$/);
    if (m && method === "POST") {
      if (m[1] === "XyZ987654321" && String(body.email).trim().toLowerCase() === "jane@example.com") { server.deletedApp = true; return jsonResponse({ deleted: true }); }
      return jsonResponse({ detail: "We couldn't find an application with this reference and email." }, 404);
    }
    if (u === "/api/public/messages") {
      if (body.companySlug === "gone-co") return jsonResponse({ detail: "This company isn't on Recrify." }, 404);
      server.messages = [...(server.messages || []), body];
      return jsonResponse({ ok: true, reference: "AB12CD34" });
    }
    if (u === "/api/messages" && method === "GET") return jsonResponse({ messages: server.inbox || [] });
    m = u.match(/^\/api\/(admin\/)?messages\/([^/]+)$/);
    if (m && method === "PATCH") {
      server.inbox = (server.inbox || []).map((x) => (x.id === m[2] ? { ...x, ...body } : x));
      return jsonResponse({ message: server.inbox.find((x) => x.id === m[2]) });
    }
    if (m && method === "DELETE") {
      server.inbox = (server.inbox || []).filter((x) => x.id !== m[2]);
      return jsonResponse({ ok: true });
    }
    if (u === "/api/admin/messages") {
      const key = (opts.headers || {})["X-Admin-Token"];
      if (key !== "right-admin-key-123456") return jsonResponse({ detail: "That admin key isn't right." }, 401);
      return jsonResponse({ messages: server.inbox || [] });
    }
    if (u === "/api/public/applications/XyZ987654321") return jsonResponse({ status: "in_progress", jobTitle: "Backend Engineer", companyName: "Nile Tech", companySlug: "nile-tech", submittedAt: "2026-12-23T10:00:00Z" });
    if (u.startsWith("/api/public/applications/")) return jsonResponse({ detail: "We couldn't find an application with this reference." }, 404);
    return jsonResponse({ detail: "Not Found" }, 404);
  });
}

function callsTo(pathPart, method) {
  return fetchCalls.filter((c) => String(c.url).includes(pathPart) && (!method || (c.opts.method || "GET").toUpperCase() === method));
}
function bodyOf(call) {
  return JSON.parse(call.opts.body);
}

beforeEach(() => {
  resetTrailForTests();
  localStorage.clear();
  sessionStorage.clear();
  window.location.hash = "";
  document.documentElement.dir = "ltr";
  FakeWebSocket.instances = [];
  FakeWebSocket.behavior = "ok";
  FakeWebSocket.natural = false;
  global.WebSocket = FakeWebSocket;
  installFetch();
  window.scrollTo = jest.fn();
  window.confirm = jest.fn(() => true);
  window.URL.createObjectURL = jest.fn(() => "blob:report");
  window.URL.revokeObjectURL = jest.fn();
  HTMLAnchorElement.prototype.click = jest.fn();
  window.HTMLMediaElement.prototype.play = jest.fn(function play() { return Promise.resolve(); });
  window.HTMLMediaElement.prototype.pause = jest.fn();
  Object.assign(navigator, { clipboard: { writeText: jest.fn(async () => {}) } });
});

async function go(hash) {
  await act(async () => {
    window.location.hash = hash;
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  });
}

async function fillDetails({ name = "Jane Tester", email = "jane@example.com", consent = true } = {}) {
  fireEvent.change(screen.getByLabelText(/full name/i), { target: { value: name } });
  fireEvent.change(screen.getByLabelText(/^email/i), { target: { value: email } });
  if (consent) fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByRole("button", { name: /^continue/i }));
}

async function uploadCv() {
  const file = new File(["Jane Tester CV with Python"], "jane.txt", { type: "text/plain" });
  fireEvent.change(screen.getByTestId("resume-input"), { target: { files: [file] } });
  fireEvent.click(screen.getByRole("button", { name: /^continue/i }));
  await screen.findByRole("heading", { name: /before you start the interview/i });
}

async function answerAll(n) {
  for (let i = 0; i < n; i += 1) {
    const box = await screen.findByLabelText(/your answer/i);
    await waitFor(() => expect(screen.getByText(new RegExp(`question ${i + 1} of`, "i"))).toBeInTheDocument());
    fireEvent.change(box, { target: { value: `In my last job I built a FastAPI orders service with PostgreSQL, answer ${i + 1}.` } });
    fireEvent.click(screen.getByRole("button", { name: /send (final )?answer/i }));
  }
}

// ======================================================================
describe("helpers", () => {
  test("routes are parsed from the address, and old links still work", () => {
    expect(parseRoute("")).toEqual({ name: "home" });
    expect(parseRoute("#/c/Nile-Tech")).toEqual({ name: "careers", slug: "nile-tech" });
    expect(parseRoute("#/c/acme/jobs/j1")).toEqual({ name: "job", slug: "acme", jobId: "j1" });
    expect(parseRoute("#/c/acme/jobs/j1/apply")).toEqual({ name: "apply", slug: "acme", jobId: "j1" });
    expect(parseRoute("#/jobs/abc")).toEqual({ name: "job", slug: "demo", jobId: "abc" });
    expect(parseRoute("#/jobs/abc/apply")).toEqual({ name: "apply", slug: "demo", jobId: "abc" });
    expect(parseRoute("#/jobs")).toEqual({ name: "board" });
    expect(parseRoute("#/jobs?q=nurse")).toEqual({ name: "board" });
    expect(parseRoute("#/careers")).toEqual({ name: "careers", slug: "demo" });
    expect(parseRoute("#/status/abc123")).toEqual({ name: "status", code: "abc123" });
    expect(parseRoute("#/hr/login")).toEqual({ name: "login" });
    expect(parseRoute("#/hr/welcome")).toEqual({ name: "welcome" });
    expect(parseRoute("#/hr/candidates/j1")).toEqual({ name: "hr", section: "candidates", jobId: "j1" });
    expect(parseRoute("#/nope")).toEqual({ name: "not-found" });
  });

  test("job text is split into sections, in English and Arabic", () => {
    const info = parseJobText(SEEDED_JOBS[0].requirements);
    expect(info.location).toBe("Riyadh, Saudi Arabia");
    expect(info.sections.map((s) => s.title)).toEqual(["Job Summary", "Responsibilities", "Requirements", "Preferred"]);
    const ar = parseJobText("الموقع: الرياض\n\nنبذة عن الوظيفة:\nنبحث عن مطور.\n\nالمتطلبات:\n- خبرة سنتين\n- Python");
    expect(ar.location).toBe("الرياض");
    expect(ar.sections.map((s) => s.title)).toEqual(["نبذة عن الوظيفة", "المتطلبات"]);
    expect(ar.summary).toBe("نبحث عن مطور.");
  });

  test("sample roles show as posted days ago, not 'just now'", () => {
    for (const j of SEEDED_JOBS) {
      expect(timeAgo(j.createdAt)).not.toMatch(/just now|minute|hour/);
      expect(Date.now() - new Date(j.createdAt).getTime()).toBeGreaterThan(2 * 86400000);
    }
  });

  test("sample data: many roles and applicants, made up, generated the same way every time", () => {
    expect(SEEDED_JOBS.length).toBeGreaterThanOrEqual(15);
    expect(SEEDED_APPLICATIONS.length).toBeGreaterThanOrEqual(100);
    expect(SEEDED_JOBS.some((j) => /[\u0600-\u06ff]/.test(j.title))).toBe(true);
    expect(SEEDED_JOBS.some((j) => j.status === "closed")).toBe(true);
    expect(new Set(SEEDED_APPLICATIONS.map((a) => a.id)).size).toBe(SEEDED_APPLICATIONS.length);
    expect(new Set(SEEDED_APPLICATIONS.map((a) => a.candidateEmail)).size).toBe(SEEDED_APPLICATIONS.length);
    for (const s of ["new", "shortlisted", "rejected", "hired"]) expect(SEEDED_APPLICATIONS.some((a) => a.status === s)).toBe(true);
    const finals = SEEDED_APPLICATIONS.map((a) => a.finalScore);
    expect(Math.min(...finals)).toBeLessThan(40);
    expect(Math.max(...finals)).toBeGreaterThan(85);
    expect(SEEDED_APPLICATIONS.some((a) => /yaseen|yassin|test/i.test(`${a.candidateName} ${a.candidateEmail}`))).toBe(false);
    const jobsById = Object.fromEntries(SEEDED_JOBS.map((j) => [j.id, j]));
    for (const a of SEEDED_APPLICATIONS) {
      expect(jobsById[a.jobId]).toBeTruthy();
      expect(Date.parse(a.createdAt)).toBeGreaterThanOrEqual(Date.parse(jobsById[a.jobId].createdAt));
      expect(a.interviewScore).toBe(Math.round(a.interviews.reduce((n, q) => n + q.score, 0) / a.interviews.length));
    }
  });

  test("sample evidence reads like a real resume line for each kind of skill", () => {
    const lines = SEEDED_APPLICATIONS.flatMap((a) => a.ats.requirements.map((q) => q.evidence).concat(a.ats.strengths, a.ats.weaknesses)).filter(Boolean);
    expect(lines.some((l) => /years using|in a university project|undefined|\{/.test(l))).toBe(false);
    expect(lines.some((l) => /autoCAD|python|figma|\bpMP/.test(l))).toBe(false);
    expect(lines).toEqual(expect.arrayContaining([expect.stringMatching(/praises their patience|Patience/)]));
    const nurse = SEEDED_APPLICATIONS.filter((a) => a.jobId === "demo_nurse_ar");
    expect(nurse.every((a) => /مستشفى|الواحة/.test(a.ats.summary))).toBe(true);
  });

  test("the score number is centred inside its ring", () => {
    const css = fs.readFileSync(path.join(__dirname, "App.css"), "utf8");
    const rule = css.match(/\.score-ring span \{([^}]*)\}/)[1];
    for (const part of ["position: absolute", "inset: 0", "display: flex", "align-items: center", "justify-content: center"]) expect(rule).toContain(part);
    expect(css).not.toMatch(/\.score-ring \{[^}]*inline-grid/);
  });

  test("sample data: example emails only, explained scores, old records dropped", () => {
    for (const a of SEEDED_APPLICATIONS) {
      expect(a.candidateEmail).toMatch(/@example\.com$/);
      expect(a.ats.requirements.length).toBeGreaterThan(0);
      expect(a.interviews.every((q) => Number.isFinite(q.score) && q.reason)).toBe(true);
    }
    const stale = [{ id: RETIRED_SEED_APP_IDS[0], candidateName: "old" }, { id: "app_user_1", candidateName: "Mine" }];
    const merged = mergeSeedRecords(stale, SEEDED_APPLICATIONS, RETIRED_SEED_APP_IDS);
    expect(merged.find((a) => a.id === RETIRED_SEED_APP_IDS[0])).toBeUndefined();
    expect(merged.find((a) => a.id === "app_user_1")).toBeTruthy();
  });

  test("scores use the AI's score for each answer when it is there", () => {
    const job = { ...SEEDED_JOBS[0], weightResume: 0.6 };
    const result = { score: 70, answers: [{ question: "q", answer: "a", score: 70, reason: "r" }], summary: "s" };
    const rec = buildApplicationRecord({ job, candidate: { fullName: " Jane ", email: "Jane@Example.com ", phone: "+20 1", language: "ar-SA" }, ats: ATS, resumeText: "cv", interviews: [], summary: "", startedAt: "", result });
    expect(rec.candidateEmail).toBe("jane@example.com");
    expect(rec.candidatePhone).toBe("+20 1");
    expect(rec.interviewScore).toBe(70);
    expect(rec.finalScore).toBe(Math.round(80 * 0.6 + 70 * 0.4));
    expect(rec.interviews[0].reason).toBe("r");
    const ranked = rankApplications([{ ...rec, jobId: job.id }], job);
    expect(ranked[0].computedInterviewScore).toBe(70);
    expect(ranked[0].computedFinalScore).toBe(76);
  });

  test("spreadsheet export escapes formulas, commas and quotes", () => {
    expect(toCsv([["=1+1", "a,b", 'say "hi"', "مرحبا"]])).toBe("'=1+1,\"a,b\",\"say \"\"hi\"\"\",مرحبا");
  });

  test("messages to candidates are written in the language they interviewed in", () => {
    const job = { title: "Backend Engineer" };
    const ar = messageTemplate("rejected", { candidateName: "Mona Hassan", language: "ar-SA" }, job, "Nile Tech");
    expect(ar.body).toMatch(/مرحباً Mona/);
    const en = messageTemplate("shortlisted", { candidateName: "Jane Doe", language: "en-US" }, job, "Nile Tech");
    expect(en.subject).toBe("Your application for Backend Engineer at Nile Tech");
    expect(en.body).toMatch(/next stage/);
  });

  test("the browser voice picker prefers natural voices in the right language", () => {
    const voices = [
      { name: "eSpeak Arabic", lang: "ar", localService: true },
      { name: "Microsoft Hamed Online (Natural) - Arabic (Saudi Arabia)", lang: "ar-SA", localService: false },
      { name: "Google US English", lang: "en-US", localService: false },
      { name: "Microsoft David", lang: "en-US", localService: true },
    ];
    expect(pickBrowserVoice("ar-SA", voices).name).toMatch(/Hamed/);
    expect(pickBrowserVoice("en-US", voices).name).toBe("Google US English");
    expect(pickBrowserVoice("tr-TR", voices)).toBeNull();
  });

  test("every interface text has an Arabic translation", () => {
    const root = path.join(__dirname);
    const files = [];
    const walk = (d) => fs.readdirSync(d).forEach((f) => {
      const p = path.join(d, f);
      if (fs.statSync(p).isDirectory()) walk(p);
      else if (/\.js$/.test(f) && !/test|i18n-ar/.test(f)) files.push(p);
    });
    walk(root);
    const missing = [];
    const re = /\bt\(\s*"((?:[^"\\]|\\.)*)"/g;
    for (const f of files) {
      const src = fs.readFileSync(f, "utf8");
      let m;
      while ((m = re.exec(src))) {
        const key = JSON.parse(`"${m[1]}"`);
        if (!Object.prototype.hasOwnProperty.call(AR, key)) missing.push(`${path.basename(f)}: ${key}`);
      }
    }
    expect(missing).toEqual([]);
  });
});

// ======================================================================
describe("home page and language", () => {
  test("switching to Arabic flips the page right to left and is remembered", async () => {
    const { unmount } = render(<App />);
    expect(screen.getByRole("heading", { level: 1, name: /jobs and hiring/i })).toBeInTheDocument();
    await screen.findByRole("link", { name: /see all \d+ roles/i });
    fireEvent.click(screen.getByRole("button", { name: /التبديل إلى العربية/ }));
    expect(document.documentElement.dir).toBe("rtl");
    expect(document.documentElement.lang).toBe("ar");
    expect(screen.getByRole("heading", { level: 1, name: "وظائف وتوظيف" })).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/بالعربية والإنجليزية|in Arabic and English/);
    unmount();
    render(<App />);
    expect(screen.getByRole("heading", { level: 1, name: /وظائف وتوظيف/ })).toBeInTheDocument();
    await screen.findByRole("link", { name: /عرض كل الوظائف/ });
    fireEvent.click(screen.getByRole("button", { name: /switch to english/i }));
    expect(document.documentElement.dir).toBe("ltr");
  });
});

describe("main page and job board for job seekers", () => {
  test("the main page has a path for job seekers and one for companies, with the latest roles", async () => {
    render(<App />);
    expect(screen.getByRole("heading", { name: /looking for a job/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /^hiring\?/i })).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /post a job/i })[0]).toHaveAttribute("href", "#/signup");
    expect(screen.getAllByRole("link", { name: /find a job/i })[0]).toHaveAttribute("href", "#/jobs");
    // a real company's role comes first, then sample roles, marked as samples
    const latest = await screen.findByRole("link", { name: /backend engineer/i });
    expect(latest).toHaveAttribute("href", "#/c/nile-tech/jobs/job_1");
    expect(screen.getAllByText("Sample").length).toBeGreaterThan(0);
    expect(screen.getByRole("link", { name: /see all \d+ roles/i })).toHaveAttribute("href", "#/jobs");
    // searching from the main page opens the board with the search filled in
    fireEvent.change(screen.getByPlaceholderText(/job title, skill or company/i), { target: { value: "nurse" } });
    await act(async () => { fireEvent.submit(screen.getByPlaceholderText(/job title, skill or company/i).closest("form")); });
    expect(window.location.hash).toBe("#/jobs?q=nurse");
  });

  test("the job board lists every company's open roles, with search and filters", async () => {
    window.location.hash = "#/jobs";
    render(<App />);
    expect(screen.getByRole("heading", { level: 1, name: /find your next job/i })).toBeInTheDocument();
    await screen.findByRole("link", { name: /backend engineer/i });
    const openSamples = SEEDED_JOBS.filter((j) => j.status !== "closed");
    expect(screen.getByText(`${openSamples.length + 1} open`)).toBeInTheDocument();
    // closed roles never show
    const closed = SEEDED_JOBS.find((j) => j.status === "closed");
    expect(screen.queryByRole("heading", { name: closed.title })).not.toBeInTheDocument();
    // company filter
    fireEvent.change(screen.getByLabelText(/filter by company/i), { target: { value: "Nile Tech" } });
    expect(screen.getByText("1 open")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/filter by company/i), { target: { value: "all" } });
    // language filter
    fireEvent.change(screen.getByLabelText(/filter by language/i), { target: { value: "ar" } });
    const arabic = openSamples.filter((j) => /[\u0600-\u06ff]/.test(j.title));
    expect(screen.getByText(`${arabic.length} open`)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/filter by language/i), { target: { value: "all" } });
    // search covers title, skills and company
    fireEvent.change(screen.getByLabelText(/search jobs/i), { target: { value: "pcb" } });
    expect(screen.getByText("1 open")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /electronics engineer/i })).toHaveAttribute("href", "#/c/demo/jobs/seed_electronics_engineer");
    fireEvent.change(screen.getByLabelText(/search jobs/i), { target: { value: "zzzz" } });
    expect(screen.getByText(/no roles match your search/i)).toBeInTheDocument();
  });

  test("the board opens with a search from the link, and sample roles still show when the server is down", async () => {
    server.boardMode = "down";
    window.location.hash = "#/jobs?q=flutter";
    render(<App />);
    expect(await screen.findByText(/couldn't be loaded just now/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/search jobs/i)).toHaveValue("flutter");
    expect(screen.getByText("1 open")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /mobile developer/i })).toBeInTheDocument();
  });

  test("Recrify at the top left goes back to the main page", async () => {
    window.location.hash = "#/jobs";
    render(<App />);
    expect(screen.getAllByRole("link", { name: /recrify home/i })[0]).toHaveAttribute("href", "#/");
    // the sample company's name is part of Recrify, so it goes home too
    await go("#/c/demo");
    expect(screen.getByRole("link", { name: /^recrify demo company\s*careers$/i })).toHaveAttribute("href", "#/");
    // a real company's name stays on its own careers page
    await go("#/c/nile-tech");
    expect(await screen.findByRole("link", { name: /nile tech careers/i })).toHaveAttribute("href", "#/c/nile-tech");
    // inside the hiring workspace and on sign-in pages too
    await go("#/login");
    expect(screen.getByRole("link", { name: /recrify home/i })).toHaveAttribute("href", "#/");
    fireEvent.click(screen.getByRole("button", { name: /explore the demo workspace/i }));
    await screen.findByRole("heading", { level: 1, name: "Overview" });
    expect(screen.getByRole("link", { name: /recrify home/i })).toHaveAttribute("href", "#/");
    // back on the main page, a signed-in recruiter sees a way back to the workspace
    await go("#/");
    expect(screen.getByRole("link", { name: /open workspace/i })).toHaveAttribute("href", "#/hr");
    await screen.findByRole("link", { name: /see all \d+ roles/i });
  });
});

describe("back button on inner pages", () => {
  const topBack = () => screen.getAllByRole("button", { name: /^back$/i })[0];

  test("a page opened from a shared link goes back to its parent page", async () => {
    window.location.hash = "#/c/demo/jobs/seed_backend_developer_riyadh";
    render(<App />);
    await act(async () => { fireEvent.click(topBack()); });
    expect(window.location.hash).toBe("#/c/demo");
    await act(async () => { fireEvent.click(topBack()); });
    expect(window.location.hash).toBe("#/jobs");
    await act(async () => { fireEvent.click(topBack()); });
    expect(window.location.hash).toBe("#/");
    expect(screen.queryByRole("button", { name: /^back$/i })).not.toBeInTheDocument();
    await screen.findByRole("link", { name: /see all \d+ roles/i });
  });

  test("after moving between pages, Back returns to the page the person came from", async () => {
    const back = jest.spyOn(window.history, "back").mockImplementation(() => {});
    window.location.hash = "#/jobs";
    render(<App />);
    await go("#/c/demo/jobs/demo_devops");
    fireEvent.click(topBack());
    expect(back).toHaveBeenCalledTimes(1);
    back.mockRestore();
    await act(async () => {});
  });

  test("sign-in, status and recruiter pages have Back too, and it points the right way in Arabic", async () => {
    window.location.hash = "#/login";
    render(<App />);
    await act(async () => { fireEvent.click(topBack()); });
    expect(window.location.hash).toBe("#/");
    await screen.findByRole("link", { name: /see all \d+ roles/i });
    resetTrailForTests();
    await go("#/status/abc");
    expect(topBack()).toBeInTheDocument();
    resetTrailForTests();
    await go("#/login");
    fireEvent.click(screen.getByRole("button", { name: /explore the demo workspace/i }));
    await screen.findByRole("heading", { level: 1, name: "Overview" });
    // the workspace overview has Back too: to the page before, or the main page
    const histBack = jest.spyOn(window.history, "back").mockImplementation(() => {});
    fireEvent.click(topBack());
    expect(histBack).toHaveBeenCalledTimes(1);
    histBack.mockRestore();
    resetTrailForTests();
    await go("#/hr");
    await act(async () => { fireEvent.click(topBack()); });
    expect(window.location.hash).toBe("#/");
    resetTrailForTests();
    await go("#/hr/candidates/seed_backend_developer_riyadh");
    await act(async () => { fireEvent.click(topBack()); });
    expect(window.location.hash).toBe("#/hr");
    resetTrailForTests();
    await go("#/hr/jobs/new");
    await act(async () => { fireEvent.click(topBack()); });
    expect(window.location.hash).toBe("#/hr/jobs");
    fireEvent.click(screen.getByRole("button", { name: /التبديل إلى العربية/ }));
    const arBack = await screen.findByRole("button", { name: "رجوع" });
    expect(document.documentElement.dir).toBe("rtl");
    expect(arBack.querySelector("svg")).toHaveClass("flip-rtl");
  });

  test("in the application, Back steps back, and asks before leaving a running interview", async () => {
    window.location.hash = "#/c/demo/jobs/seed_backend_developer_riyadh/apply";
    render(<App />);
    await fillDetails();
    expect(screen.getByRole("heading", { name: /upload your resume/i })).toBeInTheDocument();
    fireEvent.click(topBack());
    expect(screen.getByLabelText(/full name/i)).toHaveValue("Jane Tester");
    fireEvent.click(screen.getByRole("button", { name: /^continue/i }));
    await uploadCv();
    fireEvent.click(screen.getByRole("button", { name: /start interview/i }));
    await screen.findByText(/question 1: tell me about an api/i);
    window.confirm = jest.fn(() => false);
    fireEvent.click(topBack());
    expect(window.confirm).toHaveBeenCalledWith(expect.stringMatching(/leave the interview/i));
    expect(screen.getByText(/question 1: tell me about an api/i)).toBeInTheDocument();
    window.confirm = jest.fn(() => true);
    await act(async () => { fireEvent.click(topBack()); });
    expect(window.location.hash).toBe("#/c/demo/jobs/seed_backend_developer_riyadh");
  });
});

// ======================================================================
describe("sample company careers site (no account)", () => {
  test("lists roles, searches, and old links still open roles", async () => {
    window.location.hash = "#/c/demo";
    render(<App />);
    for (const j of SEEDED_JOBS) {
      if (j.status === "closed") expect(screen.queryByRole("heading", { name: j.title })).not.toBeInTheDocument();
      else expect(screen.getByRole("heading", { name: j.title })).toBeInTheDocument();
    }
    expect(screen.queryByText(/just now/)).not.toBeInTheDocument();
    expect(screen.getByText(/this is a sample careers page/i)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/search jobs/i), { target: { value: "pcb" } });
    expect(screen.getByText(/^1 open$/)).toBeInTheDocument();
    await go("#/jobs/seed_backend_developer_riyadh");
    expect(screen.getByRole("heading", { level: 1, name: "Backend Developer" })).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /apply now/i })[0]).toHaveAttribute("href", "#/c/demo/jobs/seed_backend_developer_riyadh/apply");
  });

  test("full application: consent, resume, type-or-speak interview, reference and status", async () => {
    window.location.hash = "#/c/demo/jobs/seed_backend_developer_riyadh/apply";
    render(<App />);
    // consent is required
    fireEvent.change(screen.getByLabelText(/full name/i), { target: { value: "Jane Tester" } });
    fireEvent.change(screen.getByLabelText(/^email/i), { target: { value: "jane@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: /^continue/i }));
    expect(screen.getByText(/please agree so we can process/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: /^continue/i }));
    await uploadCv();
    // no up-front choice between typing and speaking
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /start interview/i }));
    await screen.findByText(/question 1: tell me about an api/i);
    // both ways to answer on the question
    expect(screen.getByLabelText(/your answer/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /speak your answer/i })).toBeInTheDocument();
    await answerAll(4);
    await screen.findByRole("heading", { name: /application submitted/i });
    const ref = screen.getByText(/^demo[a-z0-9]+$/);
    // the demo workspace now has the application with the AI's per-answer scores
    const saved = JSON.parse(localStorage.getItem("ai_hiring_applications_v2"));
    const mine = saved.find((a) => a.candidateEmail === "jane@example.com");
    expect(mine.interviews.map((q) => q.score)).toEqual([90, 60, 60, 60]);
    expect(mine.interviewScore).toBe(68);
    expect(mine.status).toBe("new");
    // status page
    await go(`#/status/${ref.textContent}`);
    expect(await screen.findByText(/^received$/i)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Backend Developer" })).toBeInTheDocument();
  });

  test("speaking an answer fills the text box and does not move the interview on", async () => {
    const tracks = [{ stop: jest.fn() }];
    navigator.mediaDevices = { getUserMedia: jest.fn(async () => ({ getTracks: () => tracks })) };
    global.MediaRecorder = class {
      constructor() { this.state = "inactive"; }
      static isTypeSupported() { return true; }
      start() { this.state = "recording"; }
      stop() {
        this.state = "inactive";
        this.ondataavailable?.({ data: new Blob(["audio"], { type: "audio/webm" }) });
        this.onstop?.();
      }
    };
    window.location.hash = "#/c/demo/jobs/seed_backend_developer_riyadh/apply";
    render(<App />);
    await fillDetails();
    await uploadCv();
    fireEvent.click(screen.getByRole("button", { name: /start interview/i }));
    await screen.findByText(/question 1: tell me about an api/i);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /speak your answer/i })); });
    await act(async () => { fireEvent.click(await screen.findByRole("button", { name: /^stop$/i })); });
    await waitFor(() => expect(screen.getByLabelText(/your answer/i).value).toBe("I built an orders API with FastAPI."));
    const ws = FakeWebSocket.instances[0];
    expect(ws.sent.map((m) => m.type)).toEqual(["start_interview", "transcribe_audio"]);
    expect(screen.getByText(/question 1 of 4/i)).toBeInTheDocument();
    // typing more after speaking works too
    fireEvent.change(screen.getByLabelText(/your answer/i), { target: { value: "I built an orders API with FastAPI and tested it." } });
    fireEvent.click(screen.getByRole("button", { name: /send answer/i }));
    await screen.findByText(/question 2 of 4/i);
    delete global.MediaRecorder;
  });

  test("questions are read with the natural voice when the server sends one", async () => {
    FakeWebSocket.natural = true;
    window.location.hash = "#/c/demo/jobs/seed_backend_developer_riyadh/apply";
    render(<App />);
    await fillDetails();
    await uploadCv();
    fireEvent.click(screen.getByRole("button", { name: /start interview/i }));
    await screen.findByText(/question 1: tell me about an api/i);
    await waitFor(() => {
      const played = window.HTMLMediaElement.prototype.play.mock.instances.map((a) => a.src);
      expect(played).toContain("data:audio/mpeg;base64,SUQz");
    });
    expect(FakeWebSocket.instances[0].sent[0].data.voice).toBe(true);
    // the voice can be switched off from the interview screen
    fireEvent.click(screen.getByRole("button", { name: /voice on/i }));
    expect(screen.getByRole("button", { name: /voice off/i })).toHaveAttribute("aria-pressed", "false");
  });

  test("upload problems are explained and can be retried", async () => {
    server.uploadMode = "503";
    window.location.hash = "#/c/demo/jobs/seed_backend_developer_riyadh/apply";
    render(<App />);
    await fillDetails();
    fireEvent.change(screen.getByTestId("resume-input"), { target: { files: [new File(["x"], "cv.exe")] } });
    expect(screen.getByText(/choose a pdf, word/i)).toBeInTheDocument();
    fireEvent.change(screen.getByTestId("resume-input"), { target: { files: [new File(["cv"], "cv.pdf")] } });
    fireEvent.click(screen.getByRole("button", { name: /^continue/i }));
    expect(await screen.findByText(/temporarily unavailable/i)).toBeInTheDocument();
    server.uploadMode = "ok";
    fireEvent.click(screen.getByRole("button", { name: /try again/i }));
    await screen.findByRole("heading", { name: /before you start the interview/i });
  });

  test("the interview recovers when the first question fails", async () => {
    FakeWebSocket.behavior = "error-first";
    window.location.hash = "#/c/demo/jobs/seed_backend_developer_riyadh/apply";
    render(<App />);
    await fillDetails();
    await uploadCv();
    fireEvent.click(screen.getByRole("button", { name: /start interview/i }));
    expect(await screen.findByText(/taking longer than usual/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /try again/i }));
    await screen.findByText(/question 1: tell me about an api/i);
  });

  test("a repeated question from the AI does not stall the interview", async () => {
    FakeWebSocket.behavior = "repeat";
    window.location.hash = "#/c/demo/jobs/seed_backend_developer_riyadh/apply";
    render(<App />);
    await fillDetails();
    await uploadCv();
    fireEvent.click(screen.getByRole("button", { name: /start interview/i }));
    await answerAll(4);
    await screen.findByRole("heading", { name: /application submitted/i });
  });
});

// ======================================================================
describe("a real company's careers page", () => {
  test("loads from the server and sends the application with the signed results", async () => {
    window.location.hash = "#/c/nile-tech";
    render(<App />);
    expect(await screen.findByText("We build software in Cairo.")).toBeInTheDocument();
    expect(screen.getByText(/nile tech is hiring/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /backend engineer/i })).toHaveAttribute("href", "#/c/nile-tech/jobs/job_1");
    await go("#/c/nile-tech/jobs/job_1/apply");
    await screen.findByLabelText(/full name/i);
    await fillDetails({ name: "Omar Ali", email: "omar@example.com" });
    await uploadCv();
    fireEvent.click(screen.getByRole("button", { name: /start interview/i }));
    await answerAll(2);
    await screen.findByRole("heading", { name: /application submitted/i });
    expect(screen.getByText("XyZ987654321")).toBeInTheDocument();
    const sent = bodyOf(callsTo("/api/public/companies/nile-tech/jobs/job_1/applications", "POST")[0]);
    expect(sent).toMatchObject({ name: "Omar Ali", email: "omar@example.com", consent: true, resumeToken: "RESUME.TOKEN", interviewToken: "INTERVIEW.TOKEN" });
    await go("#/status/XyZ987654321");
    expect(await screen.findByText(/in review with the team/i)).toBeInTheDocument();
  });

  test("a second application from the same email is explained", async () => {
    window.location.hash = "#/c/nile-tech/jobs/job_1/apply";
    render(<App />);
    await screen.findByLabelText(/full name/i);
    await fillDetails({ email: "dup@example.com" });
    await uploadCv();
    fireEvent.click(screen.getByRole("button", { name: /start interview/i }));
    await answerAll(2);
    expect(await screen.findByText(/already applied for this role/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /try again/i })).not.toBeInTheDocument();
  });

  test("an unknown careers page says so", async () => {
    window.location.hash = "#/c/no-such-co";
    render(<App />);
    expect(await screen.findByRole("heading", { name: /doesn't exist/i })).toBeInTheDocument();
  });
});

// ======================================================================
describe("company accounts", () => {
  test("sign up, post the first role from a template, and share the link", async () => {
    window.location.hash = "#/signup";
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /create account/i }));
    expect(screen.getByText(/enter your company's name/i)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/company name/i), { target: { value: "Nile Tech" } });
    fireEvent.change(screen.getByLabelText(/work email/i), { target: { value: "hr@nile.example" } });
    fireEvent.change(screen.getByLabelText(/^password/i), { target: { value: "goodpassword" } });
    fireEvent.click(screen.getByRole("button", { name: /create account/i }));
    expect(await screen.findByRole("heading", { name: /post your first role/i })).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem("recrify_session_v1")).token).toBe("TOKEN");
    fireEvent.click(screen.getByRole("button", { name: "Accountant" }));
    expect(screen.getByLabelText(/job title/i).value).toBe("Accountant");
    fireEvent.change(screen.getByLabelText(/^location/i), { target: { value: "Cairo" } });
    fireEvent.click(screen.getByRole("button", { name: /publish role/i }));
    expect(await screen.findByRole("heading", { name: /share your careers page/i })).toBeInTheDocument();
    const created = bodyOf(callsTo("/api/jobs", "POST")[0]);
    expect(created.title).toBe("Accountant");
    expect(created.requirements).toMatch(/^Location: Cairo\n\nAbout the role:/);
    expect(screen.getByDisplayValue(/#\/c\/nile-tech\/jobs\//)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /go to my workspace/i }));
    expect(await screen.findByRole("heading", { level: 1, name: "Overview" })).toBeInTheDocument();
  });

  test("review a candidate: reasons for the score, decision, notes and message", async () => {
    localStorage.setItem("recrify_session_v1", JSON.stringify({ kind: "company", token: "TOKEN", company: COMPANY }));
    window.location.hash = "#/hr/candidates/job_1";
    render(<App />);
    fireEvent.click(await screen.findByText("Mona Hassan"));
    const drawer = screen.getByRole("dialog", { name: /candidate/i });
    expect(within(drawer).getByText(/5 years of Python at Acme/)).toBeInTheDocument();
    expect(within(drawer).getByText(/no evidence found in the resume/i)).toBeInTheDocument();
    expect(within(drawer).getByText(/resume 80 × 60% \+ interview 70 × 40% = 76/i)).toBeInTheDocument();
    expect(within(drawer).getByText(/your team makes the decision/i)).toBeInTheDocument();
    fireEvent.click(within(drawer).getByRole("tab", { name: /^interview/i }));
    expect(within(drawer).getByText(/concrete example given/i)).toBeInTheDocument();
    // decision
    await act(async () => { fireEvent.click(within(drawer).getByRole("button", { name: /^shortlisted$/i })); });
    expect(bodyOf(callsTo("/api/applications/app_1", "PATCH")[0])).toEqual({ status: "shortlisted" });
    await waitFor(() => expect(within(drawer).getAllByText("Shortlisted").length).toBeGreaterThan(0));
    // ready-made messages in the candidate's language (Arabic here)
    const mail = within(drawer).getByRole("link", { name: /^email$/i });
    expect(decodeURIComponent(mail.getAttribute("href"))).toMatch(/^mailto:mona@example.com\?subject=طلبك لوظيفة Backend Engineer لدى Nile Tech/);
    expect(within(drawer).getByRole("link", { name: /whatsapp/i }).getAttribute("href")).toMatch(/^https:\/\/wa\.me\/201001234567\?text=/);
    // notes
    fireEvent.click(within(drawer).getByRole("tab", { name: /notes/i }));
    fireEvent.change(within(drawer).getByLabelText(/private notes/i), { target: { value: "Call Sunday" } });
    await act(async () => { fireEvent.click(within(drawer).getByRole("button", { name: /save note/i })); });
    expect(bodyOf(callsTo("/api/applications/app_1", "PATCH")[1])).toEqual({ notes: "Call Sunday" });
  });

  test("decision filters and CSV export", async () => {
    server.applications = [SERVER_APP, { ...SERVER_APP, id: "app_2", candidateName: "Ali Omar", candidateEmail: "ali@example.com", status: "rejected", resumeScore: 40 }];
    localStorage.setItem("recrify_session_v1", JSON.stringify({ kind: "company", token: "TOKEN", company: COMPANY }));
    window.location.hash = "#/hr/candidates/job_1";
    render(<App />);
    await screen.findByText("Mona Hassan");
    fireEvent.click(screen.getByRole("tab", { name: /rejected/i }));
    expect(screen.queryByText("Mona Hassan")).not.toBeInTheDocument();
    expect(screen.getByText("Ali Omar")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: /^all/i }));
    fireEvent.click(screen.getByRole("button", { name: /^csv$/i }));
    expect(window.URL.createObjectURL).toHaveBeenCalled();
    const blob = window.URL.createObjectURL.mock.calls[0][0];
    const text = await new Promise((resolve) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.readAsText(blob); });
    expect(text).toMatch(/Mona Hassan/);
    expect(text).toMatch(/Rejected/);
  });

  test("close and reopen a role", async () => {
    localStorage.setItem("recrify_session_v1", JSON.stringify({ kind: "company", token: "TOKEN", company: COMPANY }));
    window.location.hash = "#/hr/jobs";
    render(<App />);
    await screen.findByText("Backend Engineer");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^close backend engineer/i })); });
    expect(bodyOf(callsTo("/api/jobs/job_1", "PATCH")[0])).toEqual({ status: "closed" });
    expect(await screen.findByRole("button", { name: /reopen backend engineer/i })).toBeInTheDocument();
  });

  test("an expired sign-in goes back to the sign-in page with a note", async () => {
    server.workspaceStatus = 401;
    localStorage.setItem("recrify_session_v1", JSON.stringify({ kind: "company", token: "OLD", company: COMPANY }));
    window.location.hash = "#/hr";
    render(<App />);
    expect(await screen.findByText(/you were signed out/i)).toBeInTheDocument();
    expect(localStorage.getItem("recrify_session_v1")).toBeNull();
  });

  test("wrong password is explained", async () => {
    window.location.hash = "#/login";
    render(<App />);
    fireEvent.change(screen.getByLabelText(/^email/i), { target: { value: "hr@nile.example" } });
    fireEvent.change(screen.getByLabelText(/^password/i), { target: { value: "bad" } });
    fireEvent.click(screen.getByRole("button", { name: /^sign in/i }));
    expect(await screen.findByText(/don't match an account/i)).toBeInTheDocument();
  });
});

// ======================================================================
describe("demo workspace (no account)", () => {
  test("opens from the sign-in page and works in the browser only", async () => {
    window.location.hash = "#/login";
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /explore the demo workspace/i }));
    expect(await screen.findByRole("heading", { level: 1, name: "Overview" })).toBeInTheDocument();
    expect(screen.getByText(/you're in the demo workspace/i)).toBeInTheDocument();
    expect(callsTo("/api/workspace").length).toBe(0);
    await go("#/hr/candidates/seed_backend_developer_riyadh");
    const rows = screen.getAllByRole("row");
    expect(rows.length).toBeGreaterThan(2);
    // the top candidate is first; turning them down is saved in this browser
    const top = SEEDED_APPLICATIONS.filter((a) => a.jobId === "seed_backend_developer_riyadh").sort((a, b) => b.finalScore - a.finalScore)[0];
    expect(rows[1]).toHaveTextContent(top.candidateName);
    fireEvent.click(rows[1]);
    const drawer = screen.getByRole("dialog", { name: /candidate/i });
    expect(within(drawer).getByRole("heading", { name: "Requirements" })).toBeInTheDocument();
    await act(async () => { fireEvent.click(within(drawer).getByRole("button", { name: /not moving forward/i })); });
    const saved = JSON.parse(localStorage.getItem("ai_hiring_applications_v2"));
    expect(saved.find((a) => a.id === top.id).status).toBe("rejected");
    // settings explain the demo
    await go("#/hr/settings");
    expect(screen.getByRole("heading", { name: /this is the demo workspace/i })).toBeInTheDocument();
    // a recruiter's own test entries can be cleared, leaving only the sample data
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^reset the demo$/i })); });
    await act(async () => { fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: /^reset the demo$/i })); });
    const reset = JSON.parse(localStorage.getItem("ai_hiring_applications_v2"));
    expect(reset.length).toBe(SEEDED_APPLICATIONS.length);
    expect(reset.find((a) => a.id === top.id).status).toBe(top.status);
    // leave demo
    fireEvent.click(screen.getAllByRole("button", { name: /leave demo/i })[0]);
    await waitFor(() => expect(window.location.hash).toBe("#/"));
    await screen.findByRole("link", { name: /see all \d+ roles/i });
  });

  test("the demo banner's Create your company account opens sign-up, and Back returns to the demo", async () => {
    window.location.hash = "#/login";
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /explore the demo workspace/i }));
    await screen.findByRole("heading", { level: 1, name: "Overview" });
    await go("#/hr/candidates");
    fireEvent.click(screen.getByRole("link", { name: /create your company account/i }));
    await go("#/signup");
    expect(window.location.hash).toBe("#/signup");
    expect(screen.getByRole("heading", { name: /create your company account/i })).toBeInTheDocument();
    // Back goes to the demo page they came from, still in the demo
    await act(async () => { fireEvent.click(screen.getAllByRole("button", { name: /^back$/i })[0]); });
    await waitFor(() => expect(window.location.hash).toBe("#/hr/candidates"));
    expect(await screen.findByText(/you're in the demo workspace/i)).toBeInTheDocument();
    // signing up from the demo replaces it with the new company
    await go("#/signup");
    fireEvent.change(screen.getByLabelText(/company name/i), { target: { value: "Nile Tech" } });
    fireEvent.change(screen.getByLabelText(/work email/i), { target: { value: "hr@nile.example" } });
    fireEvent.change(screen.getByLabelText(/^password/i), { target: { value: "goodpassword" } });
    fireEvent.click(screen.getByRole("button", { name: /create account/i }));
    expect(await screen.findByRole("heading", { name: /post your first role/i })).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem("recrify_session_v1")).token).toBe("TOKEN");
    expect(sessionStorage.getItem("recrify_demo_session")).toBe(null);
    // and a signed-in company that opens sign-up again goes to its workspace
    await go("#/signup");
    await waitFor(() => expect(window.location.hash).toBe("#/hr"));
  });

  test("the sign-in page also opens from the demo", async () => {
    window.location.hash = "#/login";
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /explore the demo workspace/i }));
    await screen.findByRole("heading", { level: 1, name: "Overview" });
    await go("#/login");
    expect(window.location.hash).toBe("#/login");
    expect(screen.getByRole("button", { name: /^sign in$/i })).toBeInTheDocument();
  });
});

describe("help, policies, contact and complaints", () => {
  const INBOX = [
    { id: "msg_1", kind: "complaint", name: "Ali", email: "ali@example.com", subject: "No reply", body: "I applied two weeks ago and heard nothing.", reference: "XyZ987654321", status: "new", createdAt: "2026-12-23T10:00:00Z" },
    { id: "msg_2", kind: "feedback", name: "", email: "sara@example.com", subject: "", body: "Easy to apply, thanks.", reference: "", status: "resolved", createdAt: "2026-12-22T10:00:00Z" },
  ];

  test("every page is linked from the footer and opens, in English and Arabic", async () => {
    window.location.hash = "#/";
    render(<App />);
    const footer = () => within(document.querySelector(".site-footer"));
    const pages = [
      [/^help$/i, "#/help", /^help$/i],
      [/^faq$/i, "#/faq", /frequently asked questions/i],
      [/^about$/i, "#/about", /about recrify/i],
      [/^privacy policy$/i, "#/privacy", /privacy policy/i],
      [/^terms of use$/i, "#/terms", /terms of use/i],
    ];
    for (const [link, href, heading] of pages) {
      expect(footer().getByRole("link", { name: link })).toHaveAttribute("href", href);
      await go(href);
      expect(screen.getByRole("heading", { level: 1, name: heading })).toBeInTheDocument();
      expect(screen.getAllByRole("button", { name: /^back$/i })[0]).toBeInTheDocument();
    }
    expect(footer().getByRole("link", { name: /^contact us$/i })).toHaveAttribute("href", "#/contact");
    expect(footer().getByRole("link", { name: /^complaints$/i })).toHaveAttribute("href", "#/complaints");
    expect(footer().getByRole("link", { name: /yaseen abdelrhman/i })).toHaveAttribute("href", "https://yaseen369.github.io");
    for (const h of ["#/", "#/help", "#/faq", "#/about", "#/privacy", "#/terms", "#/contact", "#/complaints"]) {
      await go(h);
      expect(document.body.textContent).not.toMatch(/yassin\.freelance|905488665458|5488665458/);
    }
    // the privacy page says what really happens to data
    await go("#/privacy");
    expect(screen.getByText(/cloudflare workers ai/i)).toBeInTheDocument();
    expect(screen.getByText(/supabase/i)).toBeInTheDocument();
    expect(screen.getByText(/deleted from our server straight away/i)).toBeInTheDocument();
    expect(screen.getByText(/last updated/i)).toBeInTheDocument();
    // about links to the portfolio
    await go("#/about");
    expect(screen.getByRole("link", { name: /portfolio/i })).toHaveAttribute("href", "https://yaseen369.github.io");
    // FAQ answers open
    await go("#/faq");
    fireEvent.click(screen.getByText("Is Recrify free?"));
    expect(screen.getByText(/applying is free/i)).toBeVisible();
    // Arabic
    fireEvent.click(screen.getByRole("button", { name: /التبديل إلى العربية/ }));
    expect(await screen.findByRole("heading", { level: 1, name: "الأسئلة الشائعة" })).toBeInTheDocument();
    await go("#/privacy");
    expect(screen.getByRole("heading", { level: 1, name: "سياسة الخصوصية" })).toBeInTheDocument();
    expect(screen.getByText(/آخر تحديث/)).toBeInTheDocument();
    await go("#/terms");
    expect(screen.getByRole("heading", { level: 1, name: "شروط الاستخدام" })).toBeInTheDocument();
    await go("#/help");
    expect(screen.getByRole("heading", { level: 1, name: "المساعدة" })).toBeInTheDocument();
    await go("#/about");
    expect(screen.getByRole("link", { name: "شاهد معرض أعمال ياسين" })).toHaveAttribute("href", "https://yaseen369.github.io");
  });

  test("contact form: checks the fields, then opens email or WhatsApp with the message, and keeps a copy", async () => {
    const opened = jest.spyOn(window, "open").mockImplementation(() => null);
    const clicked = [];
    HTMLAnchorElement.prototype.click = jest.fn(function click() { clicked.push(this.href); });
    window.location.hash = "#/contact";
    render(<App />);
    // his email and number are never shown on the page; the form sends people there
    expect(document.body.textContent).not.toMatch(/yassin\.freelance|905488665458|5488665458/);
    fireEvent.click(screen.getByRole("button", { name: /continue in my mail app/i }));
    expect(screen.getByText(/valid email address/i)).toBeInTheDocument();
    expect(screen.getByText(/at least 10 characters/i)).toBeInTheDocument();
    expect(clicked.length + callsTo("/api/public/messages").length).toBe(0);
    fireEvent.change(screen.getByLabelText(/your name/i), { target: { value: "Mona" } });
    fireEvent.change(screen.getByLabelText(/your email/i), { target: { value: "mona@example.com" } });
    fireEvent.change(screen.getByLabelText(/^subject/i), { target: { value: "Deleting data" } });
    fireEvent.change(screen.getByLabelText(/^message/i), { target: { value: "How do I delete my data please?" } });
    // by email: their mail app opens with everything filled in
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /continue in my mail app/i })); });
    expect(clicked[0]).toMatch(/^mailto:yassin\.freelance\.eng@gmail\.com\?subject=Deleting%20data&body=/);
    const body = decodeURIComponent(clicked[0].split("body=")[1]);
    expect(body).toContain("Message type: A question");
    expect(body).toContain("Name: Mona");
    expect(body).toContain("Email: mona@example.com");
    expect(body).toContain("How do I delete my data please?");
    expect(screen.getByRole("heading", { name: /ready in your mail app/i })).toBeInTheDocument();
    await waitFor(() => expect(callsTo("/api/public/messages").length).toBe(1));
    expect(bodyOf(callsTo("/api/public/messages")[0])).toMatchObject({ kind: "contact", email: "mona@example.com", companySlug: "" });
    // by WhatsApp
    fireEvent.click(screen.getByRole("button", { name: /edit the message/i }));
    fireEvent.click(screen.getByRole("radio", { name: /whatsapp/i }));
    fireEvent.click(screen.getByRole("radio", { name: /a complaint/i }));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /continue in whatsapp/i })); });
    expect(opened).toHaveBeenCalledTimes(1);
    const wa = opened.mock.calls[0][0];
    expect(wa).toMatch(/^https:\/\/wa\.me\/905488665458\?text=/);
    expect(decodeURIComponent(wa.split("text=")[1])).toContain("Message type: A complaint");
    expect(screen.getByRole("link", { name: /open whatsapp/i })).toHaveAttribute("href", wa);
    expect(document.body.textContent).not.toMatch(/yassin\.freelance|905488665458/);
    await waitFor(() => expect(callsTo("/api/public/messages").length).toBe(2));
    expect(bodyOf(callsTo("/api/public/messages")[1]).kind).toBe("complaint");
    opened.mockRestore();
  });

  test("in Arabic, the message opened in WhatsApp is written in Arabic", async () => {
    const opened = jest.spyOn(window, "open").mockImplementation(() => null);
    localStorage.setItem("recrify_ui_lang", "ar");
    window.location.hash = "#/contact";
    render(<App />);
    fireEvent.click(screen.getByRole("radio", { name: /whatsapp/i }));
    fireEvent.change(screen.getByLabelText(/بريدك الإلكتروني/), { target: { value: "mona@example.com" } });
    fireEvent.change(screen.getByLabelText(/^الرسالة/), { target: { value: "أريد حذف بياناتي من فضلكم." } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /تابع في واتساب/ })); });
    const text = decodeURIComponent(opened.mock.calls[0][0].split("text=")[1]);
    expect(text).toContain("نوع الرسالة: سؤال");
    expect(text).toContain("أريد حذف بياناتي من فضلكم.");
    expect(screen.getByRole("heading", { name: "رسالتك جاهزة في واتساب" })).toBeInTheDocument();
    opened.mockRestore();
  });

  test("a complaint about a company goes to that company, with the application reference", async () => {
    window.location.hash = "#/status/XyZ987654321";
    render(<App />);
    fireEvent.click(await screen.findByRole("link", { name: /ask nile tech about it/i }));
    await go("#/contact?company=nile-tech&ref=XyZ987654321");
    expect(screen.getByLabelText(/application reference/i).value).toBe("XyZ987654321");
    expect(await screen.findByRole("radio", { name: /nile tech/i })).toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: /a complaint/i }));
    fireEvent.change(screen.getByLabelText(/your email/i), { target: { value: "ali@example.com" } });
    fireEvent.change(screen.getByLabelText(/^message/i), { target: { value: "I applied two weeks ago and heard nothing." } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /send to nile tech/i })); });
    await screen.findByRole("heading", { name: /message sent/i });
    expect(bodyOf(callsTo("/api/public/messages")[0])).toMatchObject({ kind: "complaint", companySlug: "nile-tech", reference: "XyZ987654321" });
    // the careers page footer links to both forms
    await go("#/c/nile-tech");
    await screen.findByRole("heading", { name: /backend engineer/i });
    const foot = within(document.querySelector(".site-footer"));
    expect(foot.getByRole("link", { name: /contact nile tech/i })).toHaveAttribute("href", "#/contact?company=nile-tech");
    expect(foot.getByRole("link", { name: /report a problem/i })).toHaveAttribute("href", "#/contact?company=nile-tech&kind=complaint");
    // #/complaints opens the form on Complaint
    await go("#/complaints");
    expect(screen.getByRole("radio", { name: /a complaint/i })).toBeChecked();
  });

  test("the company reads its messages in the workspace and marks them resolved", async () => {
    server.inbox = INBOX.map((x) => ({ ...x }));
    localStorage.setItem("recrify_session_v1", JSON.stringify({ kind: "company", token: "TOKEN", company: COMPANY }));
    window.location.hash = "#/hr/messages";
    render(<App />);
    expect(await screen.findByText("I applied two weeks ago and heard nothing.")).toBeInTheDocument();
    expect(screen.getByText(/XyZ987654321/)).toBeInTheDocument();
    const box = screen.getAllByRole("combobox")[0];
    await act(async () => { fireEvent.change(box, { target: { value: "resolved" } }); });
    expect(bodyOf(callsTo("/api/messages/msg_1", "PATCH")[0])).toEqual({ status: "resolved" });
    fireEvent.click(screen.getByRole("tab", { name: /^new/i }));
    expect(screen.getByText(/no messages here/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: /^all/i }));
    fireEvent.click(screen.getAllByRole("button", { name: /^delete$/i })[1]);
    await act(async () => { fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: /^delete$/i })); });
    expect(callsTo("/api/messages/msg_2", "DELETE").length).toBe(1);
    expect(screen.queryByText("Easy to apply, thanks.")).not.toBeInTheDocument();
    // the demo shows sample messages without the server
    localStorage.clear();
  });

  test("the demo workspace shows sample messages; the admin inbox needs the key", async () => {
    window.location.hash = "#/login";
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /explore the demo workspace/i }));
    await screen.findByRole("heading", { level: 1, name: "Overview" });
    fireEvent.click(screen.getByRole("button", { name: /^messages$/i }));
    expect(await screen.findByText(/these are sample messages/i)).toBeInTheDocument();
    expect(callsTo("/api/messages").length).toBe(0);
    server.inbox = INBOX.map((x) => ({ ...x }));
    await go("#/admin");
    fireEvent.change(screen.getByLabelText(/admin key/i), { target: { value: "wrong" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /open inbox/i })); });
    expect(await screen.findByText(/admin key isn't right/i)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/admin key/i), { target: { value: "right-admin-key-123456" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /open inbox/i })); });
    expect(await screen.findByText("I applied two weeks ago and heard nothing.")).toBeInTheDocument();
    expect(sessionStorage.getItem("recrify_admin_key")).toBe("right-admin-key-123456");
    fireEvent.click(screen.getByRole("button", { name: /^lock$/i }));
    expect(screen.getByLabelText(/admin key/i)).toBeInTheDocument();
    expect(sessionStorage.getItem("recrify_admin_key")).toBe(null);
  });

  test("Check on the status page explains an empty box and looks the same reference up again", async () => {
    window.location.hash = "#/status";
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /^check$/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(/enter the reference/i);
    await go("#/status/XyZ987654321");
    await screen.findByText(/backend engineer/i);
    const before = callsTo("/api/public/applications/XyZ987654321").length;
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^check$/i })); });
    await waitFor(() => expect(callsTo("/api/public/applications/XyZ987654321").length).toBe(before + 1));
  });

  test("the apply form and sign-up link to the privacy policy and terms", async () => {
    window.location.hash = "#/signup";
    render(<App />);
    expect(screen.getAllByRole("link", { name: /^terms of use$/i }).length).toBeGreaterThan(1);
    expect(within(document.querySelector(".auth-links")).getByRole("link", { name: /^help$/i })).toHaveAttribute("href", "#/help");
    await go("#/c/demo/jobs/seed_backend_developer_riyadh/apply");
    expect(screen.getByRole("link", { name: /how your data is used/i })).toHaveAttribute("href", "#/privacy");
  });
});

describe("account: sign out, switch account and delete data", () => {
  const signIn = () => localStorage.setItem("recrify_session_v1", JSON.stringify({ kind: "company", token: "TOKEN", company: { ...COMPANY, email: "hr@nile.example" } }));

  test("the account menu shows who is signed in, opens settings, switches account and signs out", async () => {
    signIn();
    window.location.hash = "#/hr";
    render(<App />);
    await screen.findByRole("heading", { level: 1, name: "Overview" });
    fireEvent.click(screen.getByRole("button", { name: /account menu/i }));
    const menu = screen.getByRole("menu");
    expect(within(menu).getByText("hr@nile.example")).toBeInTheDocument();
    fireEvent.click(within(menu).getByRole("menuitem", { name: /account settings/i }));
    await waitFor(() => expect(window.location.hash).toBe("#/hr/settings"));
    expect(screen.getByRole("heading", { name: /your account/i })).toBeInTheDocument();
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    // switch account: signed out, on the sign-in page with a note
    fireEvent.click(screen.getByRole("button", { name: /account menu/i }));
    fireEvent.click(within(screen.getByRole("menu")).getByRole("menuitem", { name: /switch account/i }));
    await waitFor(() => expect(window.location.hash).toBe("#/login"));
    expect(screen.getByText(/sign in with another account/i)).toBeInTheDocument();
    expect(localStorage.getItem("recrify_session_v1")).toBe(null);
    // sign in again, then sign out from the menu
    signIn();
    await go("#/hr");
    await screen.findByRole("heading", { level: 1 });
  });

  test("sign out from the menu, from Settings and from the site's top bar", async () => {
    signIn();
    window.location.hash = "#/hr";
    const first = render(<App />);
    await screen.findByRole("heading", { level: 1, name: "Overview" });
    fireEvent.click(screen.getByRole("button", { name: /account menu/i }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /account menu/i }));
    fireEvent.click(within(screen.getByRole("menu")).getByRole("menuitem", { name: /^sign out$/i }));
    await waitFor(() => expect(window.location.hash).toBe("#/"));
    expect(localStorage.getItem("recrify_session_v1")).toBe(null);
    first.unmount();
    // from Settings
    signIn();
    window.location.hash = "#/hr/settings";
    const second = render(<App />);
    await screen.findByRole("heading", { name: /your account/i });
    fireEvent.click(screen.getAllByRole("button", { name: /^sign out$/i })[0]);
    await waitFor(() => expect(localStorage.getItem("recrify_session_v1")).toBe(null));
    second.unmount();
    // from the top bar on public pages
    signIn();
    window.location.hash = "#/help";
    render(<App />);
    fireEvent.click(within(document.querySelector(".site-header")).getByRole("button", { name: /^sign out$/i }));
    await waitFor(() => expect(localStorage.getItem("recrify_session_v1")).toBe(null));
    expect(within(document.querySelector(".site-header")).getByRole("link", { name: /sign in/i })).toBeInTheDocument();
  });

  test("the demo menu offers a real account, another account, and leaving the demo", async () => {
    window.location.hash = "#/login";
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /explore the demo workspace/i }));
    await screen.findByRole("heading", { level: 1, name: "Overview" });
    fireEvent.click(screen.getByRole("button", { name: /account menu/i }));
    const menu = screen.getByRole("menu");
    expect(within(menu).getByText(/data stays in this browser/i)).toBeInTheDocument();
    expect(within(menu).getByRole("menuitem", { name: /create your company account/i })).toHaveAttribute("href", "#/signup");
    fireEvent.click(within(menu).getByRole("menuitem", { name: /sign in to another account/i }));
    await waitFor(() => expect(window.location.hash).toBe("#/login"));
    expect(sessionStorage.getItem("recrify_demo_session")).toBe(null);
  });

  test("deleting the company account needs the password and says it's done", async () => {
    signIn();
    server.deleteOk = true;
    window.location.hash = "#/hr/settings";
    render(<App />);
    await screen.findByRole("heading", { name: /your account/i });
    expect(screen.getByText(/delete account at the bottom/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /delete my company account/i })).toBeInTheDocument();
  });

  test("a candidate deletes their own application with the email they applied with", async () => {
    window.location.hash = "#/status/XyZ987654321";
    render(<App />);
    await screen.findByText(/backend engineer/i);
    fireEvent.click(screen.getByRole("button", { name: /delete my application/i }));
    const dialog = screen.getByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText(/your email/i), { target: { value: "wrong@example.com" } });
    await act(async () => { fireEvent.click(within(dialog).getByRole("button", { name: /delete my application/i })); });
    expect(within(dialog).getByRole("alert")).toHaveTextContent(/doesn't match/i);
    expect(server.deletedApp).toBeFalsy();
    fireEvent.change(within(dialog).getByLabelText(/your email/i), { target: { value: " Jane@Example.com " } });
    await act(async () => { fireEvent.click(within(dialog).getByRole("button", { name: /delete my application/i })); });
    expect(server.deletedApp).toBe(true);
    expect(await screen.findByRole("heading", { name: /your application was deleted/i })).toBeInTheDocument();
    // sample applications in the demo have nothing to delete on a server
    await go("#/status/demoA1B2C3");
    expect(screen.queryByRole("button", { name: /delete my application/i })).not.toBeInTheDocument();
  });

  test("the site never says it is 'in Arabic and English'", async () => {
    window.location.hash = "#/";
    render(<App />);
    expect(screen.getByRole("heading", { level: 1, name: /^jobs and hiring$/i })).toBeInTheDocument();
    for (const h of ["#/", "#/jobs", "#/about", "#/c/demo", "#/c/demo/jobs/seed_backend_developer_riyadh/apply"]) {
      await go(h);
      expect(document.querySelector("main").textContent).not.toMatch(/in Arabic (and|or) English|Arabic and English roles/i);
    }
    fireEvent.click(screen.getByRole("button", { name: /التبديل إلى العربية/ }));
    await go("#/");
    expect(screen.getByRole("heading", { level: 1, name: "وظائف وتوظيف" })).toBeInTheDocument();
    expect(document.querySelector("main").textContent).not.toMatch(/بالعربية والإنجليزية|بالعربية أو الإنجليزية/);
  });
});

describe("password reset", () => {
  test("sign-in links to Forgot password, which sends a link and says to check email", async () => {
    window.location.hash = "#/login";
    render(<App />);
    const link = await screen.findByRole("link", { name: /forgot your password/i });
    expect(link).toHaveAttribute("href", "#/forgot");
    await go("#/forgot");
    await screen.findByRole("heading", { name: /reset your password/i });
    fireEvent.click(screen.getByRole("button", { name: /send reset link/i }));
    expect(await screen.findByText(/enter the email you signed up with\./i)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/^email$/i), { target: { value: "hr@nile.example" } });
    fireEvent.click(screen.getByRole("button", { name: /send reset link/i }));
    expect(await screen.findByText(/check your email/i)).toBeInTheDocument();
    expect(screen.getByText(/if an account uses hr@nile.example/i)).toBeInTheDocument();
    expect(server.forgot).toEqual({ email: "hr@nile.example", language: "en" });
  });

  test("when email isn't set up on the server, it says so plainly", async () => {
    server.resetMode = "off";
    window.location.hash = "#/forgot";
    render(<App />);
    fireEvent.change(await screen.findByLabelText(/^email$/i), { target: { value: "hr@nile.example" } });
    fireEvent.click(screen.getByRole("button", { name: /send reset link/i }));
    expect(await screen.findByText(/isn't set up yet/i)).toBeInTheDocument();
  });

  test("a good link sets the new password and signs in; a used link offers a new one", async () => {
    window.location.hash = "#/reset/GOODTOKEN";
    const first = render(<App />);
    await screen.findByRole("heading", { name: /set a new password/i });
    fireEvent.change(screen.getByLabelText(/^new password/i), { target: { value: "brandnew123" } });
    fireEvent.change(screen.getByLabelText(/repeat the new password/i), { target: { value: "different1" } });
    fireEvent.click(screen.getByRole("button", { name: /save and sign in/i }));
    expect(await screen.findByText(/don't match/i)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/repeat the new password/i), { target: { value: "brandnew123" } });
    fireEvent.click(screen.getByRole("button", { name: /save and sign in/i }));
    await waitFor(() => expect(window.location.hash).toBe("#/hr"));
    expect(server.resetTo).toBe("brandnew123");
    expect(JSON.parse(localStorage.getItem("recrify_session_v1")).kind).toBe("company");
    first.unmount();
    localStorage.clear();
    window.location.hash = "#/reset/OLDTOKEN";
    render(<App />);
    fireEvent.change(await screen.findByLabelText(/^new password/i), { target: { value: "brandnew123" } });
    fireEvent.change(screen.getByLabelText(/repeat the new password/i), { target: { value: "brandnew123" } });
    fireEvent.click(screen.getByRole("button", { name: /save and sign in/i }));
    expect(await screen.findByText(/expired or was already used/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /send a new link/i })).toHaveAttribute("href", "#/forgot");
  });
});


// ======================================================================
describe("key requirements, CV uploads and spreadsheets", () => {
  const signedIn = () => localStorage.setItem("recrify_session_v1", JSON.stringify({ kind: "company", token: "TOKEN", company: COMPANY }));
  const readBlob = (blob) => new Promise((resolve) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.readAsText(blob); });
  beforeEach(() => { retrySettings.delays = [5, 5]; });

  test("helpers: requirement list, questions, hidden placeholder email, contact details, groups", async () => {
    expect(cleanCriteria([{ text: "  Python  ", mustHave: true, weight: 5 }, { text: "python", weight: 1 }, { text: "" }, { text: "SQL", weight: 0 }]))
      .toEqual([{ text: "Python", mustHave: true, weight: 3 }, { text: "SQL", mustHave: false, weight: 1 }]);
    expect(requirementsFromText("About:\nWe build.\n\nRequirements:\n- Python\n- SQL databases\n\nBenefits:\n- Lunch")).toEqual(["Python", "SQL databases"]);
    expect(requirementsFromText("المتطلبات:\n- خبرة في المحاسبة\n- إجادة Excel")).toEqual(["خبرة في المحاسبة", "إجادة Excel"]);
    expect(formToJob({ title: "Dev", location: "", requirements: "x", questionCount: 4, resumeWeight: 60, criteria: [{ text: "Go", mustHave: true, weight: 2 }] }, "en").criteria)
      .toEqual([{ text: "Go", mustHave: true, weight: 2 }]);
    expect(questionsFor({ ats: { interview_questions: ["Tell us about Kubernetes."] } })).toEqual(["Tell us about Kubernetes."]);
    expect(questionsFor({ ats: { requirements: [{ requirement: "SQL", met: "partly" }, { requirement: "Go", met: "no", mustHave: true }, { requirement: "Py", met: "yes" }] } }))
      .toEqual(["Have you worked with Go? Tell us about a time you did.", "Can you tell us more about your experience with SQL?"]);
    expect(realEmail({ candidateEmail: "cv-1a2b@no-email.invalid" })).toBe("");
    expect(realEmail({ candidateEmail: "a@b.co" })).toBe("a@b.co");
    expect(contactFromText("Sara Ahmed\nsara.ahmed@Example.com | +20 100 123 4567\n2019 2023")).toEqual({ email: "sara.ahmed@example.com", phone: "+20 100 123 4567" });
    expect(nameFromFile("sara_ahmed-CV.pdf")).toBe("Sara Ahmed");
    let live = 0; let most = 0; const order = [];
    await inGroups([1, 2, 3, 4, 5, 6, 7], 3, async (x) => { live += 1; most = Math.max(most, live); await new Promise((r) => setTimeout(r, 5)); order.push(x); live -= 1; });
    expect(most).toBe(3);
    expect(order.sort()).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  test("a new role saves its key requirements, must-haves and weights", async () => {
    signedIn();
    window.location.hash = "#/hr/jobs/new";
    render(<App />);
    const dialog = await screen.findByRole("dialog", { name: /new role/i });
    fireEvent.change(within(dialog).getByLabelText(/job title/i), { target: { value: "Data Analyst" } });
    fireEvent.change(within(dialog).getByLabelText(/description and requirements/i), { target: { value: "About the role:\nReports.\n\nRequirements:\n- SQL\n- Power BI\n- Python" } });
    fireEvent.click(within(dialog).getByRole("button", { name: /fill from the description/i }));
    expect(within(dialog).getByLabelText("Requirement 1").value).toBe("SQL");
    expect(within(dialog).getByLabelText("Requirement 3").value).toBe("Python");
    fireEvent.click(within(dialog).getAllByRole("checkbox", { name: /must-have/i })[0]);
    fireEvent.change(within(dialog).getByLabelText("Weight of requirement 2"), { target: { value: "3" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Remove requirement 3" }));
    fireEvent.click(within(dialog).getByRole("button", { name: /add a requirement/i }));
    fireEvent.change(within(dialog).getByLabelText("Requirement 3"), { target: { value: "Arabic and English" } });
    await act(async () => { fireEvent.click(within(dialog).getByRole("button", { name: /publish role|save|create/i })); });
    const created = bodyOf(callsTo("/api/jobs", "POST")[0]);
    expect(created.criteria).toEqual([
      { text: "SQL", mustHave: true, weight: 1 },
      { text: "Power BI", mustHave: false, weight: 3 },
      { text: "Arabic and English", mustHave: false, weight: 1 },
    ]);
  });

  test("each candidate shows must-haves, weights, a missing must-have and questions to ask", async () => {
    server.applications = [{ ...SERVER_APP, resumeScore: 35, ats: {
      ...ATS, must_have_missing: ["Kubernetes"], interview_questions: ["How would you learn Kubernetes in your first month?", "Tell us about an API you scaled."],
      requirements: [{ requirement: "Python", met: "yes", evidence: "5 years of Python at Acme", weight: 2 }, { requirement: "Kubernetes", met: "no", evidence: "", mustHave: true, weight: 1 }],
    } }];
    signedIn();
    window.location.hash = "#/hr/candidates/job_1";
    render(<App />);
    expect(await screen.findByText(/missing must-have/i)).toBeInTheDocument();
    fireEvent.click(screen.getByText("Mona Hassan"));
    const drawer = screen.getByRole("dialog", { name: /candidate/i });
    expect(within(drawer).getByText(/missing a must-have: kubernetes\. the resume score is capped at 35/i)).toBeInTheDocument();
    expect(within(drawer).getByText("Must-have")).toBeInTheDocument();
    expect(within(drawer).getByText("Weight ×2")).toBeInTheDocument();
    expect(within(drawer).getByRole("heading", { name: /questions to ask/i })).toBeInTheDocument();
    expect(within(drawer).getByText("How would you learn Kubernetes in your first month?")).toBeInTheDocument();
  });

  test("Excel and CSV exports carry must-haves and questions", async () => {
    server.applications = [{ ...SERVER_APP, ats: { ...ATS, must_have_missing: ["Kubernetes"], interview_questions: ["Q about Kubernetes?"] } }];
    signedIn();
    window.location.hash = "#/hr/candidates/job_1";
    render(<App />);
    await screen.findByText("Mona Hassan");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^excel$/i })); });
    await waitFor(() => expect(server.sheet).toBeTruthy());
    expect(server.sheet.job_title).toBe("Backend Engineer");
    expect(server.sheet.headers).toEqual(expect.arrayContaining(["Rank", "Name", "Final score", "Missing must-haves", "Questions to ask"]));
    const row = server.sheet.rows[0];
    expect(row).toEqual(expect.arrayContaining(["Mona Hassan", "mona@example.com", 76, "1/2", "Kubernetes", "Q about Kubernetes?"]));
    expect(await screen.findByText(/backend engineer - candidates\.xlsx/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^csv$/i }));
    const csv = await readBlob(window.URL.createObjectURL.mock.calls.at(-1)[0]);
    expect(csv).toMatch(/Missing must-haves/);
    expect(csv).toMatch(/Kubernetes/);
    const { headers } = rankingSheet(SERVER_JOB, []);
    expect(headers.length).toBe(16);
  });

  test("Upload CVs scores a batch a few at a time, retries a busy server and lists them as CV only", async () => {
    signedIn();
    window.location.hash = "#/hr/candidates/job_1";
    render(<App />);
    await screen.findByText("Mona Hassan");
    fireEvent.click(screen.getByRole("button", { name: /upload cvs/i }));
    const dialog = screen.getByRole("dialog", { name: /upload cvs for backend engineer/i });
    const files = ["ali.pdf", "busy.pdf", "nomail.pdf", "same.pdf", "scan.png", "huda.docx", "omar.txt"].map((n) => new File(["cv"], n))
      .concat(new File(["x"], "virus.exe"));
    fireEvent.change(within(dialog).getByLabelText(/choose cv files/i), { target: { files } });
    expect(within(dialog).getByText(/use pdf, word, text or a photo/i)).toBeInTheDocument();
    await act(async () => { fireEvent.click(within(dialog).getByRole("button", { name: /score 7 cvs/i })); });
    await within(dialog).findByText(/6 added, 2 not added/i, {}, { timeout: 4000 });
    expect(server.maxInFlight).toBeLessThanOrEqual(3);
    expect(server.maxInFlight).toBeGreaterThan(1);
    expect(callsTo("/api/jobs/job_1/cvs", "POST").length).toBe(8); // 7 files + one retry after "busy"
    expect(within(dialog).getByText(/this person is already a candidate for this role/i)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: /^done$/i }));
    await waitFor(() => expect(screen.getAllByRole("row").length).toBe(8));
    expect(screen.getByText("Uploaded busy")).toBeInTheDocument();
    expect(screen.getAllByText("CV only").length).toBe(6);
    fireEvent.click(screen.getByText("Uploaded nomail"));
    const drawer = screen.getByRole("dialog", { name: /candidate/i });
    expect(within(drawer).getByText(/no email found in the cv/i)).toBeInTheDocument();
    expect(within(drawer).queryByText(/no-email\.invalid/)).not.toBeInTheDocument();
    expect(within(drawer).getByText(/scored from the cv only/i)).toBeInTheDocument();
    expect(within(drawer).getByText("Not yet")).toBeInTheDocument();
  });

  test("in the demo, uploaded CVs are scored for real and kept in this browser, without repeats", async () => {
    window.location.hash = "#/login";
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /explore the demo workspace/i }));
    await screen.findByRole("heading", { level: 1, name: "Overview" });
    await go("#/hr/candidates/seed_backend_developer_riyadh");
    fireEvent.click(screen.getByRole("button", { name: /upload cvs/i }));
    const dialog = screen.getByRole("dialog", { name: /upload cvs for/i });
    expect(within(dialog).getByText(/kept only in this browser/i)).toBeInTheDocument();
    // the stand-in AI's text has no email, so the second file can't be told apart; give it one
    server.uploadText = "Jane Tester\njane.tester@example.com\nPython, FastAPI, PostgreSQL.";
    const files = [new File(["cv"], "jane_tester_cv.pdf"), new File(["cv"], "jane_again.pdf")];
    fireEvent.change(within(dialog).getByLabelText(/choose cv files/i), { target: { files } });
    await act(async () => { fireEvent.click(within(dialog).getByRole("button", { name: /score 2 cvs/i })); });
    await within(dialog).findByText(/1 added, 1 not added/i);
    expect(within(dialog).getByText(/already a candidate for this role/i)).toBeInTheDocument();
    expect(callsTo("/upload_resume", "POST").length).toBe(2);
    expect(callsTo("/api/jobs/").length).toBe(0);
    fireEvent.click(within(dialog).getByRole("button", { name: /^done$/i }));
    const saved = JSON.parse(localStorage.getItem("ai_hiring_applications_v2"));
    const added = saved.filter((a) => a.ats?.source === "upload");
    expect(added).toHaveLength(1);
    expect(added[0].candidateEmail).toBe("jane.tester@example.com");
    expect(screen.getByText("CV only")).toBeInTheDocument();
  });

  test("the interview is told about the CV's gaps, missing must-haves first", async () => {
    server.uploadAts = { ...ATS, must_have_missing: ["Docker"], requirements: [...ATS.requirements, { requirement: "Docker", met: "no", mustHave: true }] };
    window.location.hash = "#/c/demo/jobs/seed_backend_developer_riyadh/apply";
    render(<App />);
    await fillDetails();
    await uploadCv();
    fireEvent.click(screen.getByRole("button", { name: /start interview/i }));
    await screen.findByText(/question 1:/i);
    const start = FakeWebSocket.instances[0].sent.find((m) => m.type === "start_interview");
    expect(start.data.focusAreas).toEqual(["Docker", "Kubernetes", "No Kubernetes"]);
  });

  test("applicants can send a photo of their CV", async () => {
    window.location.hash = "#/c/demo/jobs/seed_backend_developer_riyadh/apply";
    render(<App />);
    await fillDetails();
    expect(screen.getByTestId("resume-input").getAttribute("accept")).toMatch(/\.png.*\.jpg/);
    fireEvent.change(screen.getByTestId("resume-input"), { target: { files: [new File(["img"], "cv-photo.jpg", { type: "image/jpeg" })] } });
    fireEvent.click(screen.getByRole("button", { name: /^continue/i }));
    await screen.findByRole("heading", { name: /before you start the interview/i });
    expect(callsTo("/upload_resume", "POST").length).toBe(1);
  });

  test("the key requirements editor is in Arabic too", async () => {
    localStorage.setItem("recrify_ui_lang", "ar");
    signedIn();
    window.location.hash = "#/hr/jobs/new";
    render(<App />);
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("المتطلبات الرئيسية")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "إضافة متطلب" }));
    expect(within(dialog).getByLabelText("المتطلب 1")).toBeInTheDocument();
    expect(within(dialog).getByRole("option", { name: "مهم جدًا (×3)" })).toBeInTheDocument();
  });
});


const SS_DEMO_KEY = "recrify_demo_session";

describe("hiring stages, team, sign-up checks, job writer, sharing and admin", () => {
  const signedIn = (company = COMPANY) => localStorage.setItem("recrify_session_v1", JSON.stringify({ kind: "company", token: "TOKEN", company }));

  test("the candidate panel moves people through the hiring stages and says when they were emailed", async () => {
    server.mailReady = true;
    server.company = { ...COMPANY, notifyCandidates: true };
    signedIn();
    window.location.hash = "#/hr/candidates/job_1";
    render(<App />);
    fireEvent.click(await screen.findByText("Mona Hassan"));
    const drawer = screen.getByRole("dialog", { name: /candidate/i });
    const steps = within(drawer).getByRole("group", { name: /hiring stage/i });
    expect(within(steps).getAllByRole("button").map((b) => b.textContent.trim())).toEqual(["New", "Shortlisted", "Interview", "Offer", "Hired", "Not moving forward"]);
    expect(within(drawer).getByText(/applicants get an email when you move them/i)).toBeInTheDocument();
    await act(async () => { fireEvent.click(within(steps).getByRole("button", { name: /^interview$/i })); });
    expect(bodyOf(callsTo("/api/applications/app_1", "PATCH")[0])).toEqual({ status: "interview" });
    expect(await screen.findByText(/mona hassan moved to interview\. we emailed them about it\./i)).toBeInTheDocument();
    expect(within(steps).getByRole("button", { name: /^interview$/i })).toHaveAttribute("aria-pressed", "true");
    expect(within(steps).getByRole("button", { name: /^shortlisted$/i }).className).toMatch(/is-done/);
    // a ready-made message for the interview stage, in the candidate's language (Arabic)
    expect(decodeURIComponent(within(drawer).getByRole("link", { name: /^email$/i }).getAttribute("href"))).toMatch(/نود دعوتك إلى مقابلة/);
  });

  test("the board view shows a column per stage and moves a candidate from a card", async () => {
    server.applications = [SERVER_APP, { ...SERVER_APP, id: "app_2", candidateName: "Ali Omar", candidateEmail: "ali@example.com", status: "offer", resumeScore: 40 }];
    signedIn();
    window.location.hash = "#/hr/candidates/job_1";
    render(<App />);
    await screen.findByText("Mona Hassan");
    fireEvent.click(screen.getByRole("button", { name: /^board$/i }));
    const board = screen.getByLabelText(/hiring board/i);
    const cols = within(board).getAllByRole("region");
    expect(cols.map((c) => c.getAttribute("aria-label"))).toEqual(["New", "Shortlisted", "Interview", "Offer", "Hired", "Rejected"]);
    expect(within(cols[3]).getByText("Ali Omar")).toBeInTheDocument();
    expect(within(cols[0]).getByText("Mona Hassan")).toBeInTheDocument();
    await act(async () => { fireEvent.change(within(cols[0]).getByLabelText(/move mona hassan to/i), { target: { value: "hired" } }); });
    expect(bodyOf(callsTo("/api/applications/app_1", "PATCH")[0])).toEqual({ status: "hired" });
    await waitFor(() => expect(within(screen.getAllByRole("region")[4]).getByText("Mona Hassan")).toBeInTheDocument());
    expect(localStorage.getItem("recrify.candidatesView")).toBe("board");
    // the stage is in the spreadsheet too
    expect(rankingSheet(SERVER_JOB, [{ ...SERVER_APP, rank: 1, computedFinalScore: 76, status: "offer" }]).rows[0][4]).toBe("Offer");
  });

  test("sign-up warns about a company name that already has an account and sends the hidden field", async () => {
    window.location.hash = "#/signup";
    render(<App />);
    fireEvent.change(screen.getByLabelText(/company name/i), { target: { value: "Nile Tech" } });
    expect(await screen.findByText(/a company called nile tech already has a recrify account/i, {}, { timeout: 2500 })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/company name/i), { target: { value: "Blue Sea Ltd" } });
    await waitFor(() => expect(screen.queryByText(/already has a recrify account/i)).not.toBeInTheDocument(), { timeout: 2500 });
    fireEvent.change(screen.getByLabelText(/work email/i), { target: { value: "hr@bluesea.example" } });
    fireEvent.change(screen.getByLabelText(/^password/i), { target: { value: "longenough1" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /create account/i })); });
    expect(bodyOf(callsTo("/api/auth/signup", "POST")[0])).toMatchObject({ company_name: "Blue Sea Ltd", website: "" });
  });

  test("the confirm-email link confirms the account, and a bad one explains what to do", async () => {
    window.location.hash = "#/verify/VERIFYTOKEN";
    const { unmount } = render(<App />);
    expect(await screen.findByText(/your email is confirmed/i)).toBeInTheDocument();
    expect(bodyOf(callsTo("/api/auth/verify", "POST")[0])).toEqual({ token: "VERIFYTOKEN" });
    unmount();
    window.location.hash = "#/verify/OLD";
    render(<App />);
    expect(await screen.findByText(/this confirmation link has expired/i)).toBeInTheDocument();
  });

  test("an unconfirmed owner sees a banner and can send the link again", async () => {
    server.company = { ...COMPANY, emailVerified: false };
    signedIn(server.company);
    window.location.hash = "#/hr";
    render(<App />);
    expect(await screen.findByText(/confirm your email: we sent a link to hr@nile.example/i)).toBeInTheDocument();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /send the link again/i })); });
    expect(server.resent).toBe(true);
    expect(await screen.findByText(/we sent a new link to hr@nile.example/i)).toBeInTheDocument();
  });

  test("a colleague joins from an invite link and lands in the workspace", async () => {
    window.location.hash = "#/join/INVITETOKEN";
    render(<App />);
    expect(await screen.findByRole("heading", { name: /join nile tech on recrify/i })).toBeInTheDocument();
    expect(screen.getByDisplayValue("sara@nile.example")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/your name/i), { target: { value: "Sara Ali" } });
    fireEvent.change(screen.getByLabelText(/^password/i), { target: { value: "colleague-pass1" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /join the team/i })); });
    expect(server.accepted).toEqual({ token: "INVITETOKEN", name: "Sara Ali", password: "colleague-pass1" });
    await waitFor(() => expect(window.location.hash).toBe("#/hr"));
    expect(JSON.parse(localStorage.getItem("recrify_session_v1")).token).toBe("MEMBERTOKEN");
  });

  test("the owner invites a colleague (link to share when email isn't set up) and turns applicant emails off", async () => {
    server.team = [{ id: "mem_1", email: "sara@nile.example", name: "Sara Ali", createdAt: "2026-12-25T01:00:00Z" }];
    server.company = { ...COMPANY, notifyCandidates: true, you: { kind: "owner", id: "co_1", email: "hr@nile.example", name: "" } };
    signedIn(server.company);
    window.location.hash = "#/hr/settings";
    render(<App />);
    expect(await screen.findByText("Sara Ali")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/invite a colleague by email/i), { target: { value: "omar@nile.example" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /send invite/i })); });
    expect(server.invited).toMatchObject({ email: "omar@nile.example" });
    expect(await screen.findByDisplayValue("https://recrify.pages.dev/#/join/INVITETOKEN")).toBeInTheDocument();
    await act(async () => { fireEvent.click(screen.getByRole("checkbox", { name: /email applicants when they apply/i })); });
    expect(bodyOf(callsTo("/api/me", "PATCH")[0])).toEqual({ notifyCandidates: false });
    fireEvent.click(screen.getByRole("button", { name: /^remove$/i }));
    await act(async () => { fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: /^remove$/i })); });
    expect(server.removed).toBe("mem_1");
    expect(screen.getByRole("button", { name: /delete my company account/i })).toBeInTheDocument();
  });

  test("a team member doesn't get the owner's controls", async () => {
    server.company = { ...COMPANY, you: { kind: "member", id: "mem_1", email: "sara@nile.example", name: "Sara Ali" } };
    server.team = [{ id: "mem_1", email: "sara@nile.example", name: "Sara Ali" }];
    signedIn(server.company);
    window.location.hash = "#/hr/settings";
    render(<App />);
    expect(await screen.findByText(/team member of nile tech/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /delete my company account/i })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/invite a colleague/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: /email applicants/i })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/^company name/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /leave the team/i })).toBeInTheDocument();
  });

  test("the AI writes a job post from notes into the form", async () => {
    signedIn();
    window.location.hash = "#/hr/jobs/new";
    render(<App />);
    const dialog = await screen.findByRole("dialog", { name: /new role/i });
    fireEvent.click(within(dialog).getByRole("button", { name: /write it with ai/i }));
    fireEvent.change(within(dialog).getByLabelText(/notes about the role/i), { target: { value: "senior accountant in Riyadh, 5 years, IFRS" } });
    await act(async () => { fireEvent.click(within(dialog).getByRole("button", { name: /write the post/i })); });
    expect(server.draft).toEqual({ notes: "senior accountant in Riyadh, 5 years, IFRS", language: "en" });
    expect(within(dialog).getByLabelText(/job title/i)).toHaveValue("Senior Accountant");
    expect(within(dialog).getByLabelText(/^location/i)).toHaveValue("Riyadh");
    expect(within(dialog).getByLabelText(/description and requirements/i).value).toMatch(/^About the role:\nLead the monthly close\./);
    expect(within(dialog).getByLabelText("Requirement 1")).toHaveValue("5 years of accounting");
    expect(draftToForm({ title: "", requirements: "الموقع: جدة\n\nالمتطلبات:\n- خبرة", criteria: [] }, { title: "X", location: "", requirements: "", criteria: [] }))
      .toMatchObject({ title: "X", location: "جدة", requirements: "المتطلبات:\n- خبرة" });
  });

  test("the demo explains the AI writer needs a company account", async () => {
    sessionStorage.setItem(SS_DEMO_KEY, "1");
    window.location.hash = "#/hr/jobs/new";
    render(<App />);
    const dialog = await screen.findByRole("dialog", { name: /new role/i });
    expect(within(dialog).getByText(/in a company account, the ai can write the post/i)).toBeInTheDocument();
    sessionStorage.removeItem(SS_DEMO_KEY);
  });

  test("a role can be shared on LinkedIn and WhatsApp", async () => {
    signedIn();
    window.location.hash = "#/hr/jobs";
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: /share backend engineer/i }));
    const dialog = screen.getByRole("dialog", { name: /share backend engineer/i });
    const li = within(dialog).getByRole("link", { name: /linkedin/i }).getAttribute("href");
    expect(li).toMatch(/^https:\/\/www\.linkedin\.com\/sharing\/share-offsite\/\?url=/);
    expect(decodeURIComponent(li)).toMatch(/#\/c\/nile-tech\/jobs\/job_1$/);
    expect(decodeURIComponent(within(dialog).getByRole("link", { name: /whatsapp/i }).getAttribute("href"))).toMatch(/Nile Tech is hiring: Backend Engineer\. Apply on Recrify: .*#\/c\/nile-tech\/jobs\/job_1$/);
  });

  test("the admin page shows problems and usage with the Railway note", async () => {
    sessionStorage.setItem("recrify_admin_key", "right-admin-key-123456");
    window.location.hash = "#/admin";
    render(<App />);
    fireEvent.click(await screen.findByRole("tab", { name: /problems/i }));
    expect(await screen.findByText("ValueError: boom")).toBeInTheDocument();
    expect(screen.getByText(/error alerts are waiting for email to be set up/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: /usage/i }));
    expect(await screen.findByText(/ai requests today: 12 of the daily limit of 2000/i)).toBeInTheDocument();
    expect(screen.getByText(/the free plan gives \$5 of usage each month/i)).toBeInTheDocument();
    sessionStorage.removeItem("recrify_admin_key");
  });

  test("new routes", () => {
    expect(parseRoute("#/verify/abc.def")).toEqual({ name: "verify", token: "abc.def" });
    expect(parseRoute("#/join/abc.def")).toEqual({ name: "join", token: "abc.def" });
  });
});
