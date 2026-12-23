import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import App, { isValidHrLogin, parseRoute } from "./App";
import { buildApplicationRecord } from "./pages/ApplyPage";
import { mergeSeedRecords } from "./lib/core";
import { parseJobText } from "./lib/jobs";
import { RETIRED_SEED_APP_IDS, SEEDED_APPLICATIONS, SEEDED_JOBS } from "./seedData";
import { LS_APPS_KEY, LS_JOBS_KEY, LS_SOURCED_KEY } from "./lib/config";
import { TIMEOUT_ANSWER } from "./hooks/useInterview";

// ---------- fake interview server over WebSocket ----------
class FakeWebSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  static instances = [];
  static behavior = "ok"; // ok | fail-connect | error-first | repeat

  constructor(url) {
    this.url = url;
    this.readyState = FakeWebSocket.CONNECTING;
    this.sent = [];
    this.listeners = {};
    this.asked = 0;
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

  send(raw) {
    const msg = JSON.parse(raw);
    this.sent.push(msg);
    if (msg.type === "start_interview") {
      this.limit = msg.data.questionCount || 4;
      if (FakeWebSocket.behavior === "error-first" && !this.erroredOnce) {
        this.erroredOnce = true;
        this.emit({ type: "error", data: "AI response timed out for first question. Please try again." });
        return;
      }
      this.asked = 1;
      this.emit({ type: "question", data: "Question 1: tell me about an API you built." });
    } else if (msg.type === "text_answer") {
      if (this.asked < this.limit) {
        this.asked += 1;
        const next = FakeWebSocket.behavior === "repeat" ? "Question 2: same wording every time." : `Question ${this.asked}: describe a hard bug you fixed.`;
        this.emit({ type: "feedback", feedback: "Good answer with a specific example.", next_question: next });
      } else {
        this.emit({ type: "feedback", feedback: "Good answer with a specific example.", next_question: null });
        this.emit({ type: "summary", data: "## Overall Performance\nSolid answers.\n- Clear examples" });
        this.emit({ type: "interview_complete" });
      }
    } else if (msg.type === "audio_blob") {
      this.emit({ type: "transcription", data: "No discernible speech detected. Please speak clearly." });
    }
  }

  close() {
    this.readyState = FakeWebSocket.CLOSED;
  }
}

// ---------- fetch mock ----------
const ATS = {
  match_score: 80,
  strengths: ["Python and FastAPI", "REST APIs"],
  weaknesses: ["No Kubernetes"],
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

let fetchCalls;
let uploadMode;
function installFetch() {
  fetchCalls = [];
  uploadMode = "ok";
  global.fetch = jest.fn(async (url, opts = {}) => {
    fetchCalls.push({ url, opts });
    if (url.endsWith("/health")) return jsonResponse({ status: "ok" });
    if (url.endsWith("/upload_resume")) {
      if (uploadMode === "503") return jsonResponse({ detail: "The AI service is not configured correctly on the server: HF_API_URL is not a valid web address." }, 503);
      if (uploadMode === "network") throw new TypeError("Failed to fetch");
      return jsonResponse({ evaluation: ATS, extracted_resume_text: "Jane Tester. Python, FastAPI, PostgreSQL. Built Recrify." });
    }
    if (url.endsWith("/generate_summary_document")) return fileResponse("Jane_Tester_report.docx");
    if (url.endsWith("/generate_ranking_report")) return fileResponse("Backend_Developer_ranking.docx");
    return jsonResponse({ detail: "not found" }, 404);
  });
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  window.location.hash = "";
  FakeWebSocket.instances = [];
  FakeWebSocket.behavior = "ok";
  global.WebSocket = FakeWebSocket;
  installFetch();
  window.scrollTo = jest.fn();
  window.confirm = jest.fn(() => true);
  window.URL.createObjectURL = jest.fn(() => "blob:report");
  window.URL.revokeObjectURL = jest.fn();
  HTMLAnchorElement.prototype.click = jest.fn();
  Object.assign(navigator, { clipboard: { writeText: jest.fn(async () => {}) } });
});

async function go(hash) {
  await act(async () => {
    window.location.hash = hash;
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  });
}

function bodyOf(call) {
  return JSON.parse(call.opts.body);
}

async function signInAsHr() {
  await go("#/hr");
  fireEvent.change(screen.getByLabelText(/username/i), { target: { value: "hr" } });
  fireEvent.change(screen.getByLabelText(/password/i), { target: { value: "123456" } });
  fireEvent.click(screen.getByRole("button", { name: /^sign in/i }));
  await screen.findByRole("heading", { name: "Overview" });
}

// ======================================================================
describe("pure helpers", () => {
  test("HR login check is unchanged", () => {
    expect(isValidHrLogin(" HR ", " 123456 ")).toBe(true);
    expect(isValidHrLogin("candidate", "123456")).toBe(false);
  });

  test("routes are parsed from the address", () => {
    expect(parseRoute("")).toEqual({ name: "careers" });
    expect(parseRoute("#/jobs/abc")).toEqual({ name: "job", jobId: "abc" });
    expect(parseRoute("#/jobs/abc/apply")).toEqual({ name: "apply", jobId: "abc" });
    expect(parseRoute("#/hr")).toEqual({ name: "hr", section: "overview", jobId: "" });
    expect(parseRoute("#/hr/candidates/j1")).toEqual({ name: "hr", section: "candidates", jobId: "j1" });
    expect(parseRoute("#/hr/login")).toEqual({ name: "hr-login" });
    expect(parseRoute("#/nope")).toEqual({ name: "not-found" });
    expect(parseRoute("#/jobs/%E0%A4%A")).toEqual({ name: "job", jobId: "%E0%A4%A" });
  });

  test("job text is split into location and sections", () => {
    const info = parseJobText(SEEDED_JOBS[0].requirements);
    expect(info.location).toBe("Riyadh, Saudi Arabia");
    expect(info.sections.map((s) => s.title)).toEqual(["Job Summary", "Responsibilities", "Requirements", "Preferred"]);
    expect(info.sections[1].items.length).toBeGreaterThan(3);
    expect(info.summary).toMatch(/experienced Backend Developer/);
    expect(parseJobText("Just one line").sections).toEqual([]);
  });

  test("sample data: no real email addresses, old test records are dropped", () => {
    for (const a of SEEDED_APPLICATIONS) expect(a.candidateEmail).toMatch(/@example\.com$/);
    const stale = [{ id: RETIRED_SEED_APP_IDS[0], candidateName: "old" }, { id: "app_user_1", candidateName: "Mine" }];
    const merged = mergeSeedRecords(stale, SEEDED_APPLICATIONS, RETIRED_SEED_APP_IDS);
    expect(merged.find((a) => a.id === RETIRED_SEED_APP_IDS[0])).toBeUndefined();
    expect(merged.find((a) => a.id === "app_user_1")).toBeTruthy();
    expect(merged.length).toBe(SEEDED_APPLICATIONS.length + 1);
  });

  test("application scoring matches the original formula", () => {
    const job = { ...SEEDED_JOBS[0] };
    const interviews = [
      { question: "Tell me about a backend API you built", answer: "I built a FastAPI service at my company with PostgreSQL, designed the endpoints, tested them with Postman, fixed a slow query and deployed it with Docker so the team could use it in production.", feedback: "Good answer with a specific example and demonstrates understanding." },
      { question: "Q2", answer: "idk", feedback: "Weak answer." },
    ];
    const rec = buildApplicationRecord({ job, candidate: { fullName: " Jane ", email: "Jane@Example.com ", language: "en-US" }, ats: ATS, resumeText: "cv", interviews, summary: "s", startedAt: "2026-01-01T00:00:00Z" });
    expect(rec.candidateName).toBe("Jane");
    expect(rec.candidateEmail).toBe("jane@example.com");
    expect(rec.resumeScore).toBe(80);
    expect(rec.finalScore).toBe(Math.round(80 * job.weightResume + rec.interviewScore * job.weightInterview));
    expect(rec.interviewScore).toBeGreaterThan(0);
    expect(rec.interviewScore).toBeLessThan(100);
  });
});

// ======================================================================
describe("careers site", () => {
  test("lists open roles, filters by search, and opens a role", async () => {
    render(<App />);
    expect(screen.getByRole("heading", { name: /find a role/i })).toBeInTheDocument();
    for (const j of SEEDED_JOBS) expect(screen.getByRole("heading", { name: j.title })).toBeInTheDocument();
    expect(screen.getByText(/3 positions/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/search jobs/i), { target: { value: "pcb" } });
    expect(screen.getByText(/1 position$/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Electronics Engineer" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Civil Engineer" })).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/search jobs/i), { target: { value: "zzzz" } });
    expect(screen.getByText(/no roles match/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /clear search/i }));
    expect(screen.getByText(/3 positions/)).toBeInTheDocument();

    await go("#/jobs/seed_backend_developer_riyadh");
    expect(screen.getByRole("heading", { level: 1, name: "Backend Developer" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Responsibilities" })).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /apply now/i })[0]).toHaveAttribute("href", "#/jobs/seed_backend_developer_riyadh/apply");
  });

  test("unknown role and unknown page show a helpful message", async () => {
    render(<App />);
    await go("#/jobs/does-not-exist");
    expect(screen.getByText(/this role isn't available/i)).toBeInTheDocument();
    await go("#/something/else");
    expect(screen.getByText(/page not found/i)).toBeInTheDocument();
  });

  test("the server is woken up when the site opens", () => {
    render(<App />);
    expect(fetchCalls.some((c) => c.url.endsWith("/health"))).toBe(true);
  });
});

// ======================================================================
describe("applying", () => {
  async function fillDetails() {
    fireEvent.change(screen.getByLabelText(/full name/i), { target: { value: "Jane Tester" } });
    fireEvent.change(screen.getByLabelText(/^email/i), { target: { value: "jane@test.dev" } });
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));
    await screen.findByRole("heading", { name: /upload your resume/i });
  }
  function chooseResume(name = "cv.pdf", content = "resume") {
    fireEvent.change(screen.getByTestId("resume-input"), { target: { files: [new File([content], name, { type: "application/pdf" })] } });
  }
  async function toInterviewIntro(jobId = "seed_civil_engineer_onsite") {
    render(<App />);
    await go(`#/jobs/${jobId}/apply`);
    await fillDetails();
    chooseResume();
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));
    await screen.findByRole("heading", { name: /before you start the interview/i });
  }

  test("details are validated before moving on", async () => {
    render(<App />);
    await go("#/jobs/seed_backend_developer_riyadh/apply");
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));
    expect(screen.getByText(/please enter your full name/i)).toBeInTheDocument();
    expect(screen.getByText(/please enter your email address/i)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/^email/i), { target: { value: "not-an-email" } });
    expect(screen.getByText(/valid email address/i)).toBeInTheDocument();
  });

  test("wrong file types and empty files are refused before upload", async () => {
    render(<App />);
    await go("#/jobs/seed_backend_developer_riyadh/apply");
    await fillDetails();
    chooseResume("photo.png");
    expect(screen.getByText(/please choose a pdf, word/i)).toBeInTheDocument();
    chooseResume("empty.pdf", "");
    expect(screen.getByText(/this file is empty/i)).toBeInTheDocument();
    expect(fetchCalls.some((c) => c.url.endsWith("/upload_resume"))).toBe(false);
  });

  test("a server problem during upload shows a clear message, and retry works", async () => {
    render(<App />);
    await go("#/jobs/seed_backend_developer_riyadh/apply");
    await fillDetails();
    chooseResume();
    uploadMode = "503";
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));
    expect(await screen.findByText(/resume analysis is temporarily unavailable/i)).toBeInTheDocument();
    expect(screen.getByText(/HF_API_URL is not a valid web address/)).toBeInTheDocument();

    uploadMode = "network";
    fireEvent.click(screen.getByRole("button", { name: /try again/i }));
    expect(await screen.findByText(/couldn't reach the recrify service/i)).toBeInTheDocument();

    uploadMode = "ok";
    fireEvent.click(screen.getByRole("button", { name: /try again/i }));
    expect(await screen.findByRole("heading", { name: /before you start the interview/i })).toBeInTheDocument();
  });

  test("full application: details, resume, 4-question interview, then the recruiter sees it ranked and downloads reports", async () => {
    render(<App />);
    await go("#/jobs/seed_backend_developer_riyadh/apply");
    expect(screen.getByRole("heading", { level: 1, name: "Backend Developer" })).toBeInTheDocument();
    await fillDetails();
    chooseResume();
    expect(screen.getByText("cv.pdf")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));
    await screen.findByRole("heading", { name: /before you start the interview/i });

    const upload = fetchCalls.find((c) => c.url.endsWith("/upload_resume"));
    expect(upload.url).toBe("http://127.0.0.1:8000/upload_resume");
    expect(upload.opts.method).toBe("POST");
    const fd = upload.opts.body;
    expect(fd.get("job_role")).toBe("Backend Developer");
    expect(fd.get("language")).toBe("en-US");
    expect(fd.get("job_description")).toMatch(/Responsibilities/);
    expect(fd.get("file").name).toBe("cv.pdf");

    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: /start interview/i }));

    const answers = [];
    for (let i = 1; i <= 4; i += 1) {
      // eslint-disable-next-line no-await-in-loop
      await screen.findByText(new RegExp(`^Question ${i}:`));
      expect(screen.getByText(`Question ${i} of 4`)).toBeInTheDocument();
      const box = screen.getByLabelText(/your answer/i);
      const sendBtn = screen.getByRole("button", { name: i === 4 ? /send final answer/i : /send answer/i });
      expect(sendBtn).toBeDisabled();
      const answer = `In my project I built and tested a FastAPI endpoint with PostgreSQL and Docker, and I fixed a slow query, answer number ${i}.`;
      answers.push(answer);
      fireEvent.change(box, { target: { value: answer } });
      expect(screen.getByText(/2[0-9] words/)).toBeInTheDocument();
      fireEvent.click(sendBtn);
    }

    expect(await screen.findByRole("heading", { name: /application submitted/i })).toBeInTheDocument();
    expect(screen.getByText(/jane@test.dev/)).toBeInTheDocument();

    const ws = FakeWebSocket.instances[0];
    expect(ws.url).toBe("ws://127.0.0.1:8000/ws/interview");
    expect(ws.sent[0]).toEqual({ type: "start_interview", data: expect.objectContaining({ jobRole: "Backend Developer", language: "en-US", questionCount: 4, resumeContent: expect.stringMatching(/Jane Tester/) }) });
    expect(ws.sent.filter((m) => m.type === "text_answer").map((m) => m.data.answer)).toEqual(answers);

    const saved = JSON.parse(localStorage.getItem(LS_APPS_KEY)).find((a) => a.candidateEmail === "jane@test.dev");
    expect(saved).toBeTruthy();
    expect(saved.interviews).toHaveLength(4);
    expect(saved.interviews[0]).toEqual(expect.objectContaining({ answer: answers[0], feedback: expect.stringMatching(/good answer/i) }));
    expect(saved.interviewSummary).toMatch(/Overall Performance/);
    expect(saved.resumeScore).toBe(80);
    expect(saved.language).toBe("en-US");

    // Recruiter side
    await signInAsHr();
    expect(screen.getByText("Jane Tester")).toBeInTheDocument();
    await go("#/hr/candidates/seed_backend_developer_riyadh");
    const row = await screen.findByRole("row", { name: /open jane tester/i });
    expect(within(row).getByText("jane@test.dev")).toBeInTheDocument();
    fireEvent.click(row);
    const drawer = await screen.findByRole("dialog", { name: "Candidate" });
    expect(within(drawer).getByText("Generally qualified for the role.")).toBeInTheDocument();
    expect(within(drawer).getByText("kubernetes")).toBeInTheDocument();
    fireEvent.click(within(drawer).getByRole("tab", { name: /interview \(4\)/i }));
    expect(within(drawer).getByText(answers[2])).toBeInTheDocument();

    fireEvent.click(within(drawer).getByRole("button", { name: /download report/i }));
    expect(await screen.findByText(/saved jane_tester_report.docx/i)).toBeInTheDocument();
    const docCall = fetchCalls.find((c) => c.url.endsWith("/generate_summary_document"));
    const body = bodyOf(docCall);
    expect(body).toEqual(expect.objectContaining({ applicant_name: "Jane Tester", job_role: "Backend Developer", language: "en-US", resume_score: 80 }));
    expect(body.interview_questions).toHaveLength(4);
    expect(window.URL.createObjectURL).toHaveBeenCalled();
    expect(HTMLAnchorElement.prototype.click).toHaveBeenCalled();
  });

  test("the interview keeps going when the AI repeats the same question wording", async () => {
    FakeWebSocket.behavior = "repeat";
    await toInterviewIntro();
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: /start interview/i }));
    for (let i = 1; i <= 4; i += 1) {
      // eslint-disable-next-line no-await-in-loop
      await waitFor(() => {
        expect(screen.getByText(`Question ${i} of 4`)).toBeInTheDocument();
        expect(screen.getByLabelText(/your answer/i)).toHaveValue("");
      });
      fireEvent.change(screen.getByLabelText(/your answer/i), { target: { value: `answer ${i}` } });
      fireEvent.click(screen.getByRole("button", { name: /send (final )?answer/i }));
    }
    expect(await screen.findByRole("heading", { name: /application submitted/i })).toBeInTheDocument();
    const saved = JSON.parse(localStorage.getItem(LS_APPS_KEY)).find((a) => a.candidateEmail === "jane@test.dev");
    expect(saved.interviews.map((q) => q.answer)).toEqual(["answer 1", "answer 2", "answer 3", "answer 4"]);
  });

  test("interview start failure shows retry, and retry continues", async () => {
    FakeWebSocket.behavior = "error-first";
    await toInterviewIntro();
    fireEvent.click(screen.getByRole("button", { name: /start interview/i }));
    expect(await screen.findByText(/taking longer than usual/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /try again/i }));
    expect(await screen.findByText(/^Question 1:/)).toBeInTheDocument();
  });

  test("lost connection explains that retrying restarts the interview", async () => {
    FakeWebSocket.behavior = "fail-connect";
    await toInterviewIntro();
    fireEvent.click(screen.getByRole("button", { name: /start interview/i }));
    expect(await screen.findByText(/couldn't connect to the interview service/i)).toBeInTheDocument();
    FakeWebSocket.behavior = "ok";
    fireEvent.click(screen.getByRole("button", { name: /try again/i }));
    expect(await screen.findByText(/^Question 1:/)).toBeInTheDocument();
  });

  test("voice answers explain clearly when the browser can't record", async () => {
    await toInterviewIntro();
    fireEvent.click(screen.getByLabelText(/speak my answers/i));
    fireEvent.click(screen.getByRole("button", { name: /start interview/i }));
    await screen.findByText(/^Question 1:/);
    expect(await screen.findByText(/voice answers aren't supported in this browser/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/your answer/i)).not.toBeDisabled();
  });

  test("read-aloud: the timer still starts if the browser never reports the end of speech", async () => {
    const spoken = [];
    window.SpeechSynthesisUtterance = function Utterance(text) { this.text = text; };
    window.speechSynthesis = { speak: (u) => { spoken.push(u.text); u.onstart?.(); }, cancel: jest.fn() };
    try {
      await toInterviewIntro();
      jest.useFakeTimers();
      fireEvent.click(screen.getByRole("button", { name: /start interview/i }));
      await act(async () => { jest.advanceTimersByTime(10); });
      await act(async () => { jest.advanceTimersByTime(10); });
      expect(spoken[0]).toMatch(/^Question 1:/);
      expect(screen.getByText(/timer starts when the question has been read/i)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /stop reading/i })).toBeInTheDocument();
      const before = screen.getByLabelText("Time remaining").textContent;
      await act(async () => { jest.advanceTimersByTime(12000); });
      await act(async () => { jest.advanceTimersByTime(3000); });
      expect(screen.queryByText(/timer starts when the question has been read/i)).not.toBeInTheDocument();
      expect(screen.getByLabelText("Time remaining").textContent).not.toBe(before);
    } finally {
      jest.useRealTimers();
      delete window.speechSynthesis;
      delete window.SpeechSynthesisUtterance;
    }
  });

  test("when time runs out the answer is sent automatically", async () => {
    await toInterviewIntro();
    jest.useFakeTimers();
    try {
      fireEvent.click(screen.getByRole("checkbox"));
      fireEvent.click(screen.getByRole("button", { name: /start interview/i }));
      await act(async () => { jest.advanceTimersByTime(10); });
      await act(async () => { jest.advanceTimersByTime(10); });
      expect(screen.getByText(/^Question 1:/)).toBeInTheDocument();
      fireEvent.change(screen.getByLabelText(/your answer/i), { target: { value: "partial answer" } });
      const ws = FakeWebSocket.instances[0];
      const answersSent = () => ws.sent.filter((m) => m.type === "text_answer");
      let seconds = 0;
      while (answersSent().length < 1 && seconds < 300) {
        // eslint-disable-next-line no-await-in-loop
        await act(async () => { jest.advanceTimersByTime(1000); });
        seconds += 1;
      }
      expect(seconds).toBeGreaterThanOrEqual(45);
      expect(answersSent()[0].data.answer).toBe("partial answer");
      await act(async () => { jest.advanceTimersByTime(10); });
      await act(async () => { jest.advanceTimersByTime(10); });
      expect(screen.getByText(/^Question 2:/)).toBeInTheDocument();
      expect(screen.getByLabelText(/your answer/i)).toHaveValue("");
      seconds = 0;
      while (answersSent().length < 2 && seconds < 300) {
        // eslint-disable-next-line no-await-in-loop
        await act(async () => { jest.advanceTimersByTime(1000); });
        seconds += 1;
      }
      expect(answersSent()[1].data.answer).toBe(TIMEOUT_ANSWER);
    } finally {
      jest.useRealTimers();
    }
  });
});

// ======================================================================
describe("recruiter workspace", () => {
  test("wrong password is refused; sample account button fills the form", async () => {
    render(<App />);
    await go("#/hr/candidates");
    fireEvent.change(screen.getByLabelText(/username/i), { target: { value: "hr" } });
    fireEvent.change(screen.getByLabelText(/password/i), { target: { value: "nope" } });
    fireEvent.click(screen.getByRole("button", { name: /^sign in/i }));
    expect(screen.getByText(/don't match/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /sample recruiter account/i }));
    expect(screen.getByLabelText(/password/i)).toHaveValue("123456");
    fireEvent.click(screen.getByRole("button", { name: /^sign in/i }));
    expect(await screen.findByRole("heading", { name: "Candidates" })).toBeInTheDocument();
  });

  test("overview shows totals, sign out returns to the careers site", async () => {
    render(<App />);
    await signInAsHr();
    expect(screen.getByText("Open roles")).toBeInTheDocument();
    const applicantsStat = screen.getByText("Applicants").closest(".stat");
    expect(within(applicantsStat).getByText(String(SEEDED_APPLICATIONS.length))).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /sign out/i }));
    expect(await screen.findByRole("heading", { name: /find a role/i })).toBeInTheDocument();
    await go("#/hr");
    expect(screen.getByRole("heading", { name: /sign in to your hiring workspace/i })).toBeInTheDocument();
  });

  test("New role on the overview opens the form; cancelling returns to the jobs list", async () => {
    render(<App />);
    await signInAsHr();
    fireEvent.click(screen.getByRole("button", { name: /new role/i }));
    expect(await screen.findByRole("dialog", { name: "New role" })).toBeInTheDocument();
    expect(window.location.hash).toBe("#/hr/jobs/new");
    fireEvent.click(within(screen.getByRole("dialog", { name: "New role" })).getByRole("button", { name: /cancel/i }));
    await waitFor(() => expect(window.location.hash).toBe("#/hr/jobs"));
    expect(screen.queryByRole("dialog", { name: "New role" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Jobs" })).toBeInTheDocument();
  });

  test("create a role (with validation), see it on the careers page, then delete it", async () => {
    render(<App />);
    await signInAsHr();
    await go("#/hr/jobs");
    fireEvent.click(screen.getAllByRole("button", { name: /new role/i })[0]);
    const dialog = screen.getByRole("dialog", { name: "New role" });
    fireEvent.click(within(dialog).getByRole("button", { name: /publish role/i }));
    expect(within(dialog).getByText(/enter a job title/i)).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText(/job title/i), { target: { value: "Frontend Developer" } });
    fireEvent.change(within(dialog).getByLabelText(/^location/i), { target: { value: "Cairo, Egypt" } });
    fireEvent.change(within(dialog).getByLabelText(/description and requirements/i), { target: { value: "Responsibilities:\n- Build React interfaces\n- Work with designers\n\nRequirements:\n- React and CSS" } });
    fireEvent.change(within(dialog).getByLabelText(/interview questions/i), { target: { value: "5" } });
    fireEvent.change(within(dialog).getByLabelText(/score weighting/i), { target: { value: "70" } });
    fireEvent.click(within(dialog).getByRole("button", { name: /publish role/i }));
    expect(await screen.findByText(/is now live on your careers page/i)).toBeInTheDocument();
    expect(screen.getByText("Resume 70% · Interview 30%")).toBeInTheDocument();

    const stored = JSON.parse(localStorage.getItem(LS_JOBS_KEY)).find((j) => j.title === "Frontend Developer");
    expect(stored).toEqual(expect.objectContaining({ questionCount: 5, weightResume: 0.7 }));
    expect(stored.weightInterview).toBeCloseTo(0.3);
    expect(stored.requirements.startsWith("Location: Cairo, Egypt")).toBe(true);

    await go("#/");
    expect(screen.getByRole("heading", { name: "Frontend Developer" })).toBeInTheDocument();
    expect(screen.getAllByText("Cairo, Egypt").length).toBeGreaterThan(0);

    await go("#/hr/jobs");
    fireEvent.click(screen.getByRole("button", { name: /delete frontend developer/i }));
    const confirm = screen.getByRole("dialog", { name: /delete this role/i });
    fireEvent.click(within(confirm).getByRole("button", { name: /delete role/i }));
    await waitFor(() => expect(screen.queryByText("Resume 70% · Interview 30%")).not.toBeInTheDocument());
    expect(JSON.parse(localStorage.getItem(LS_JOBS_KEY)).some((j) => j.title === "Frontend Developer")).toBe(false);
  });

  test("candidates are ranked by final score; shortlist report sends the top N", async () => {
    render(<App />);
    await signInAsHr();
    await go("#/hr/candidates/seed_backend_developer_riyadh");
    const rows = screen.getAllByRole("row").slice(1);
    const scores = rows.map((r) => Number(within(r).getByRole("meter").getAttribute("aria-valuenow")));
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
    expect(rows.length).toBe(SEEDED_APPLICATIONS.filter((a) => a.jobId === "seed_backend_developer_riyadh").length);

    fireEvent.change(screen.getByLabelText(/shortlist size/i), { target: { value: "3" } });
    expect(screen.getAllByRole("row").length).toBe(4);
    fireEvent.click(screen.getByRole("button", { name: /download shortlist/i }));
    expect(await screen.findByText(/saved backend_developer_ranking.docx/i)).toBeInTheDocument();
    const body = bodyOf(fetchCalls.find((c) => c.url.endsWith("/generate_ranking_report")));
    expect(body.job_title).toBe("Backend Developer");
    expect(body.applicants).toHaveLength(3);
    expect(body.applicants.map((a) => a.rank)).toEqual([1, 2, 3]);

    fireEvent.change(screen.getByLabelText(/search candidates/i), { target: { value: "zzz" } });
    expect(screen.getByText(/no candidates match/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/select role/i), { target: { value: "seed_civil_engineer_onsite" } });
    await waitFor(() => expect(window.location.hash).toBe("#/hr/candidates/seed_civil_engineer_onsite"));
  });

  test("a report download failure is shown, and removing a candidate works", async () => {
    render(<App />);
    await signInAsHr();
    await go("#/hr/candidates/seed_electronics_engineer");
    const before = screen.getAllByRole("row").length;
    fireEvent.click(screen.getAllByRole("row")[1]);
    const drawer = await screen.findByRole("dialog", { name: "Candidate" });
    global.fetch.mockImplementationOnce(async () => jsonResponse({ detail: "boom" }, 500));
    fireEvent.click(within(drawer).getByRole("button", { name: /download report/i }));
    expect(await screen.findByText(/report couldn't be generated/i)).toBeInTheDocument();
    fireEvent.click(within(drawer).getByRole("button", { name: /^remove$/i }));
    fireEvent.click(within(screen.getByRole("dialog", { name: /remove this candidate/i })).getByRole("button", { name: /remove candidate/i }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Candidate" })).not.toBeInTheDocument());
    expect(screen.getAllByRole("row").length).toBe(before - 1);
  });

  test("sourcing: searches, copy, add with validation, change status, remove", async () => {
    render(<App />);
    await signInAsHr();
    await go("#/hr/sourcing/seed_backend_developer_riyadh");
    const linkedin = screen.getByRole("link", { name: /linkedin/i });
    expect(linkedin.getAttribute("href")).toMatch(/^https:\/\/www\.linkedin\.com\/search\/results\/people\/\?keywords=Backend%20Developer/);
    fireEvent.click(screen.getAllByRole("button", { name: /copy/i })[0]);
    expect(await screen.findByText(/search string copied/i)).toBeInTheDocument();
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(expect.stringMatching(/^"Backend Developer"/));

    fireEvent.click(screen.getAllByRole("button", { name: /add candidate/i })[0]);
    const dialog = screen.getByRole("dialog", { name: /add a sourced candidate/i });
    fireEvent.click(within(dialog).getByRole("button", { name: /add candidate/i }));
    expect(within(dialog).getByText(/enter the candidate's name/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/add an email or a profile link/i)).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText(/^name/i), { target: { value: "Ali Hassan" } });
    fireEvent.change(within(dialog).getByLabelText(/profile link/i), { target: { value: "linkedin.com/in/ali" } });
    fireEvent.change(within(dialog).getByLabelText(/skills summary/i), { target: { value: "Python, Docker, AWS backend developer" } });
    fireEvent.click(within(dialog).getByRole("button", { name: /add candidate/i }));
    expect(await screen.findByText("Ali Hassan")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^profile$/i })).toHaveAttribute("href", "https://linkedin.com/in/ali");
    expect(screen.getByText(/% match/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/status for ali hassan/i), { target: { value: "Contacted" } });
    expect(JSON.parse(localStorage.getItem(LS_SOURCED_KEY))[0].status).toBe("Contacted");

    fireEvent.click(screen.getByRole("button", { name: /remove ali hassan/i }));
    fireEvent.click(within(screen.getByRole("dialog", { name: /remove from pipeline/i })).getByRole("button", { name: /^remove$/i }));
    await waitFor(() => expect(screen.queryByText("Ali Hassan")).not.toBeInTheDocument());
  });
});
