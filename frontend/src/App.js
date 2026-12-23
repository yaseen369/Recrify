  import React, { useEffect, useMemo, useRef, useState } from "react";
  import {
    FiArrowLeft,
    FiArrowRight,
    FiBarChart2,
    FiBriefcase,
    FiCheckCircle,
    FiClock,
    FiDownload,
    FiFileText,
    FiGrid,
    FiLock,
    FiLogOut,
    FiMail,
    FiMic,
    FiPlay,
    FiRefreshCw,
    FiSearch,
    FiShield,
    FiTrash2,
    FiUpload,
    FiUser,
    FiVolume2,
  } from "react-icons/fi";
  import { SEEDED_APPLICATIONS, SEEDED_JOBS } from "./seedData";
  import "./App.css";

  // Backend address. Set REACT_APP_API_BASE at build time for the live site
  // (e.g. https://your-backend.example.com). Defaults to the local backend.
  const API_BASE = (process.env.REACT_APP_API_BASE || "http://127.0.0.1:8000").replace(/\/+$/, "");
  const WS_URL = process.env.REACT_APP_WS_URL || `${API_BASE.replace(/^http/, "ws")}/ws/interview`;

  const LS_JOBS_KEY = "ai_hiring_jobs_v2";
  const LS_APPS_KEY = "ai_hiring_applications_v2";
  const LS_SOURCED_KEY = "ai_hiring_sourced_candidates_v1";

  // Demo credentials (frontend-only). Change these if you want.
  export const HR_USERNAME = "hr";
  export const HR_PASSWORD = "123456";

  export function isValidHrLogin(username, password) {
    const normalizedUsername = String(username || "").trim().toLowerCase();
    const normalizedPassword = String(password || "").trim();
    return normalizedUsername === HR_USERNAME && normalizedPassword === HR_PASSWORD;
  }

  function loadJson(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      if (!v) return fallback;
      return JSON.parse(v);
    } catch {
      return fallback;
    }
  }
  function saveJson(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }
  function mergeSeedRecords(existing, seeded) {
    const records = Array.isArray(existing) ? existing : [];
    const seen = new Set(records.map((item) => item?.id).filter(Boolean));
    const missing = seeded.filter((item) => !seen.has(item.id));
    return missing.length ? [...records, ...missing] : records;
  }
  function uid(prefix = "id") {
    return `${prefix}_${Math.random().toString(16).slice(2)}_${Date.now()}`;
  }
  function clamp(n, min, max) {
    const x = Number.isFinite(n) ? n : 0;
    return Math.max(min, Math.min(max, x));
  }
  function ensureArray(v) {
    return Array.isArray(v) ? v : [];
  }
  function buildSearchUrl(base, query) {
    return `${base}${encodeURIComponent(query)}`;
  }
  function roleKeywords(job) {
    const text = `${job?.title || ""} ${job?.requirements || ""}`.toLowerCase();
    const keywords = [];
    [
      "python",
      "node.js",
      "java",
      "php",
      "c#",
      "postgresql",
      "mysql",
      "mongodb",
      "rest",
      "api",
      "docker",
      "kubernetes",
      "aws",
      "azure",
      "civil 3d",
      "autocad",
      "primavera",
      "pcb",
      "altium",
      "eagle",
      "kicad",
      "microcontroller",
      "embedded",
    ].forEach((word) => {
      if (text.includes(word)) keywords.push(word);
    });
    return [...new Set(keywords)].slice(0, 8);
  }
  function scoreSourcedCandidate(candidate, job) {
    if (!candidate || !job) return 0;
    const haystack = `${candidate.name || ""} ${candidate.headline || ""} ${candidate.location || ""} ${candidate.resumeText || ""} ${candidate.notes || ""}`.toLowerCase();
    const required = roleKeywords(job);
    const titleTerms = String(job.title || "").toLowerCase().split(/\W+/).filter((word) => word.length >= 4);
    const allTerms = [...new Set([...required, ...titleTerms])];
    if (!allTerms.length) return 0;
    const hits = allTerms.filter((term) => haystack.includes(term.toLowerCase())).length;
    const score = Math.round((hits / allTerms.length) * 100);
    return clamp(score, 0, 100);
  }
  function normalizeAts(evaluation) {
    const ev = evaluation || {};
    const match = Number(ev.match_score);
    return {
      match_score: Number.isFinite(match) ? match : 0,
      qualification_assessment: typeof ev.qualification_assessment === "string" ? ev.qualification_assessment : "",
      strengths: ensureArray(ev.strengths),
      weaknesses: ensureArray(ev.weaknesses),
      keywords_matched: ensureArray(ev.keywords_matched),
      keywords_missing: ensureArray(ev.keywords_missing),
    };
  }
  function scoreFromInterview(interviews, totalLimit) {
    const answered = ensureArray(interviews).filter((x) => (x?.answer || "").trim().length > 0).length;
    const qLimit = Number(totalLimit);
    const denom = Number.isFinite(qLimit) && qLimit > 0
      ? qLimit
      : Math.max(1, ensureArray(interviews).length || 1);
    return clamp(Math.round((answered / denom) * 100), 0, 100);
  }
  function detectLikelyAiAnswer(answer) {
    const raw = String(answer || "").trim();
    const text = raw.toLowerCase().replace(/\s+/g, " ");
    if (!text) return { detected: false, reasons: [] };
    const words = text.match(/[a-z0-9']+/g) || [];
    const sentences = raw.split(/[.!?]+/).map((s) => s.trim()).filter(Boolean);
    const reasons = [];
    let score = 0;

    const aiPhrases = [
      "as an ai",
      "as a language model",
      "i don't have personal experience",
      "i do not have personal experience",
      "i don't have real-world experience",
      "i do not have real-world experience",
      "in today's fast-paced",
      "it is important to note",
      "in conclusion",
      "overall,",
      "furthermore",
      "moreover",
      "additionally",
      "leveraging",
      "robust and scalable",
      "best practices",
      "cross-functional teams",
      "seamless integration",
      "optimize performance",
      "proactive approach",
      "continuous improvement",
      "stakeholders",
      "ensure alignment",
      "deliver high-quality",
      "scalable solution",
      "efficient and effective",
      "comprehensive understanding",
      "real-world scenario",
      "critical thinking",
      "problem-solving skills",
      "collaborate closely",
      "industry standards",
      "mitigate risks",
      "drive business value",
    ];
    const phraseHits = aiPhrases.filter((phrase) => text.includes(phrase));
    if (phraseHits.length >= 2) {
      score += phraseHits.length >= 4 ? 4 : 2;
      reasons.push("uses multiple common AI-style phrases");
    }
    if (phraseHits.some((phrase) => phrase.startsWith("as an ai") || phrase.includes("language model"))) {
      score += 6;
      reasons.push("contains direct AI/language-model wording");
    }

    const firstPersonMatches = raw.match(/\b(i|my|me|we|our|at my|in my|when i|i built|i used|i worked|i implemented|i learned|i designed|i fixed|i tested|i created)\b/gi) || [];
    const firstPersonSignals = firstPersonMatches.length > 0;
    const concreteMatches = raw.match(/\b\d+%?|\b(api|database|sql|python|node|java|docker|aws|azure|postgres|mongodb|redis|git|project|company|team|client|user|bug|endpoint|table|query|figma|pcb|circuit|sensor|controller|altium|eagle|kicad|html|css|react)\b/gi) || [];
    if (words.length >= 60 && !firstPersonSignals) {
      score += 2;
      reasons.push("long answer with no personal experience signals");
    }
    if (words.length >= 70 && concreteMatches.length < 2) {
      score += 2;
      reasons.push("long answer with few concrete technical details");
    }

    const genericSentenceHits = (raw.match(/\b(i would|one should|it is essential|it is important|a good approach|the key is|this involves)\b/gi) || []).length;
    if (genericSentenceHits >= 2) {
      score += genericSentenceHits >= 4 ? 4 : 2;
      reasons.push("mostly generic advisory language");
    }

    const commaCount = (raw.match(/,/g) || []).length;
    if (words.length >= 80 && commaCount >= 6 && firstPersonMatches.length <= 1) {
      score += 2;
      reasons.push("overly polished generic structure");
    }

    const transitionHits = (raw.match(/\b(firstly|secondly|thirdly|moreover|furthermore|additionally|therefore|consequently|ultimately|in summary|in conclusion)\b/gi) || []).length;
    if (transitionHits >= 3) {
      score += 2;
      reasons.push("formulaic essay-style transitions");
    }

    const listLikeHits = (raw.match(/\b(first|second|third|finally|step one|step two|key considerations include|several factors)\b/gi) || []).length;
    if (listLikeHits >= 3 && words.length >= 55) {
      score += 2;
      reasons.push("structured like a generated checklist");
    }

    const averageSentenceLength = sentences.length ? words.length / sentences.length : words.length;
    if (words.length >= 80 && averageSentenceLength >= 22 && firstPersonMatches.length <= 1) {
      score += 2;
      reasons.push("unusually polished long-form phrasing");
    }

    if (words.length >= 65 && firstPersonMatches.length <= 1 && concreteMatches.length <= 1 && phraseHits.length >= 1) {
      score += 2;
      reasons.push("generic answer with low personal and technical specificity");
    }

    return { detected: score >= 4, reasons, score };
  }
  function scoreInterviewAnswer(answer, feedback = "", question = "") {
    const raw = String(answer || "").trim();
    const ans = raw.toLowerCase().replace(/\s+/g, " ");
    const fb = String(feedback || "").toLowerCase().replace(/\s+/g, " ");
    const q = String(question || "").toLowerCase().replace(/\s+/g, " ");
    if (!ans) return 0;
    if (detectLikelyAiAnswer(answer).detected) return 0;
    if (ans.includes("no answer submitted before the timer ended")) return 0;
    if (ans.includes("no discernible speech detected")) return 0;
    if ([
      "not relevant",
      "not directly related",
      "unrelated",
      "lacked detail",
      "lack of detail",
      "lacks specific",
      "lacked specific",
      "incomplete",
      "unclear",
      "doesn't seem to address",
      "does not seem to address",
      "didn't address",
      "did not address",
      "didn't provide",
      "did not provide",
      "unable to provide",
      "more detailed and relevant",
      "clear and concise answer",
      "please try to focus",
      "could you try again",
      "mix of unrelated statements",
      "lack of understanding",
      "indicates a lack",
      "not satisfactory",
      "requires significant improvement",
      "does not answer",
      "doesn't answer",
      "could be improved",
      "not enough",
      "doesn't quite fit",
      "does not quite fit",
      "failed to provide",
      "failed to answer",
      "lacks clarity",
      "lack clarity",
      "lacks completeness",
      "lacks relevance",
      "not suitable",
      "poor answer",
      "weak answer",
      "evasive",
      "brief",
      "didn't explain",
      "did not explain",
      "didn't demonstrate",
      "did not demonstrate",
      "would have provided",
      "should have provided",
      "not aligned",
      "no suitable",
      "no appropriate",
    ].some((bad) => fb.includes(bad))) return 0;
    const trivialAnswers = new Set([
      "no",
      "no.",
      "yes",
      "yes.",
      "ok",
      "ok.",
      "okay",
      "n/a",
      "na",
      "none",
      "nothing",
      "i don't know",
      "i dont know",
      "idk",
      "idk.",
    ]);
    if (trivialAnswers.has(ans)) return 0;
    if ([
      "i guess i lied",
      "i lied",
      "no i cannot",
      "no, i cannot",
      "cannot help in this role",
      "cannot",
      "can't",
      "canot",
      "don't know",
      "dont know",
      "didn't happen",
      "did not happen",
      "never happened",
      "by mistake",
      "i don't have",
      "i do not have",
      "no experience",
      "no relevant",
      "nothing to say",
      "i am sorry",
      "im sorry",
      "what do you mean",
      "not sure",
      "no idea",
      "don't even know",
      "dont even know",
      "cannot tell you",
      "can't tell you",
      "cannot walk you through",
      "can't walk you through",
      "i cannot walk",
      "i can't walk",
      "i cannot describe",
      "i can't describe",
      "i cannot explain",
      "i can't explain",
      "i cannot answer",
      "i can't answer",
      "no major projects",
      "my name is postman",
    ].some((bad) => ans.includes(bad))) return 0;

    const words = ans.match(/[a-z0-9']+/g) || [];
    if (words.length < 18) return 0;
    const uniqueWords = new Set(words);
    if (uniqueWords.size < 10) return 0;
    const longestWord = words.reduce((max, word) => Math.max(max, word.length), 0);
    if (longestWord < 4) return 0;
    const repeatedWordCount = words.length - uniqueWords.size;
    if (words.length >= 8 && repeatedWordCount / words.length > 0.55) return 0;

    const positiveFeedbackSignals = [
      "good answer",
      "strong answer",
      "relevant answer",
      "clear answer",
      "specific example",
      "good example",
      "well explained",
      "well-structured",
      "demonstrates",
      "shows understanding",
      "shows your understanding",
      "solid",
      "effective answer",
      "appropriate answer",
    ];
    const positiveHits = positiveFeedbackSignals.filter((good) => fb.includes(good)).length;
    if (positiveHits === 0) return 0;

    const answerTerms = new Set(words.filter((word) => word.length >= 5));
    const questionTerms = (q.match(/[a-z0-9']+/g) || []).filter((word) => word.length >= 5);
    const overlap = questionTerms.filter((word) => answerTerms.has(word)).length;
    const concreteMarkers = raw.match(/\b\d+%?|\b(project|system|tool|api|database|circuit|pcb|sensor|controller|component|testing|debugging|design|implemented|built|created|used|worked|resolved|measured|configured|deployed|prototype|schematic|altium|eagle|kicad|python|sql|docker|git|figma|react|html|css)\b/gi) || [];
    if (overlap < 1 && concreteMarkers.length < 2) return 0;

    let score = 35;
    if (words.length >= 35) score += 10;
    if (words.length >= 70) score += 10;
    if (uniqueWords.size >= 25) score += 10;
    if (overlap >= 2) score += 10;
    if (concreteMarkers.length >= 3) score += 10;
    if (concreteMarkers.length >= 6) score += 10;
    if (/\b(i built|i used|i worked|i implemented|i designed|i fixed|i tested|i created|my project|in my internship|at my)\b/i.test(raw)) score += 10;
    if (positiveHits >= 2) score += 10;
    if (/\b(challenge|problem|issue|bug|constraint|result|outcome|improved|reduced|increased|tested|validated)\b/i.test(raw)) score += 10;

    if ([
      "could improve",
      "could be stronger",
      "needs more detail",
      "more detail",
      "partially",
      "somewhat",
      "limited",
      "missing",
    ].some((weak) => fb.includes(weak))) {
      score = Math.min(score, 60);
    }
    if (words.length < 70) score = Math.min(score, 85);
    if (!/\b(strong answer|excellent answer|outstanding answer|perfect answer|exceptional answer)\b/i.test(fb)) {
      score = Math.min(score, 85);
    }
    if (!/\b(result|outcome|improved|reduced|increased|validated|measured|fixed|resolved)\b/i.test(raw)) {
      score = Math.min(score, 90);
    }

    return clamp(score, 0, 100);
  }
  function safeInterviewScoreFromAnswers(interviews) {
    const qas = ensureArray(interviews);
    const total = qas.length;
    if (!total) return null;
    let scoreTotal = 0;
    for (const qa of qas) {
      scoreTotal += scoreInterviewAnswer(qa?.answer, qa?.feedback, qa?.question);
    }
    return clamp(Math.round(scoreTotal / total), 0, 100);
  }
  function estimateQuestionTimeSec(question) {
    const text = String(question || "");
    const words = text.trim().split(/\s+/).filter(Boolean).length;
    const technicalPrompt = /\b(explain|describe|elaborate|example|project|experience|approach|solve|design|implement|architecture|debug|optimi[sz]e|trade-?off)\b/i.test(text);
    const scenarioPrompt = /\b(situation|scenario|example|project|challenge|conflict|deadline|failure|production|incident)\b/i.test(text);
    const detailPrompt = /\b(why|how|walk me through|tell me about|elaborate|compare|evaluate)\b/i.test(text);
    let estimated = 55 + Math.min(95, words * 2.2);
    if (technicalPrompt) estimated += 35;
    if (scenarioPrompt) estimated += 25;
    if (detailPrompt) estimated += 15;
    return clamp(Math.round(estimated), 45, 240);
  }
  function formatSeconds(totalSeconds) {
    const safe = Math.max(0, Number(totalSeconds) || 0);
    const minutes = Math.floor(safe / 60);
    const seconds = safe % 60;
    return `${minutes}:${String(seconds).padStart(2, "0")}`;
  }
  function questionLimitFromJob(job) {
    const q = Number(job?.questionCount);
    return Number.isFinite(q) && q > 0 ? q : 4;
  }
  function computeFinalScore(resumeScore, interviewScore, job) {
    if (!job) return null;
    const rs = clamp(Number(resumeScore), 0, 100);
    const is = clamp(Number(interviewScore), 0, 100);
    let wr = Number(job.weightResume);
    let wi = Number(job.weightInterview);
    if (!Number.isFinite(wr) || !Number.isFinite(wi)) return null;
    const total = wr + wi;
    if (total <= 0) return null;
    wr /= total;
    wi /= total;
    return clamp(Math.round(rs * wr + is * wi), 0, 100);
  }
  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }
export default function App() {
  const [view, setView] = useState("candidate"); // candidate | hr
  const [candidateStep, setCandidateStep] = useState("application"); // application | interview

    // HR auth (IMPORTANT: not persisted; always requires password)
    const [hrAuthed, setHrAuthed] = useState(false);
    const [showHrLogin, setShowHrLogin] = useState(false);
    const [hrLogin, setHrLogin] = useState({ username: "", password: "" });

    // Jobs + selected job
    const [jobs, setJobs] = useState(() => mergeSeedRecords(loadJson(LS_JOBS_KEY, []), SEEDED_JOBS));
    const [selectedJobId, setSelectedJobId] = useState(() => {
      const initial = mergeSeedRecords(loadJson(LS_JOBS_KEY, []), SEEDED_JOBS);
      return initial?.[0]?.id || "";
    });
    const selectedJob = useMemo(() => jobs.find((j) => j.id === selectedJobId) || null, [jobs, selectedJobId]);

    const [jobForm, setJobForm] = useState({
      title: "",
      requirements: "",
      questionCount: 4,
      weightResume: 0.6,
      weightInterview: 0.4,
    });

    // Applications list (HR)
    const [applications, setApplications] = useState(() => mergeSeedRecords(loadJson(LS_APPS_KEY, []), SEEDED_APPLICATIONS));
    const [topN, setTopN] = useState(15);
    const [sourcedCandidates, setSourcedCandidates] = useState(() => loadJson(LS_SOURCED_KEY, []));
    const [sourceForm, setSourceForm] = useState({
      name: "",
      email: "",
      phone: "",
      headline: "",
      location: "",
      profileUrl: "",
      cvUrl: "",
      resumeText: "",
      notes: "",
      status: "Prospect",
    });

    // Candidate info
    const [candidate, setCandidate] = useState({ fullName: "", email: "", language: "en-US" });
    const [resumeFile, setResumeFile] = useState(null);

    // Hidden to candidate UI; stored for HR/report
    const [ats, setAts] = useState(null);
    const atsNormalized = useMemo(() => normalizeAts(ats), [ats]);
    const extractedResumeTextRef = useRef("");

    // Interview
    const wsRef = useRef(null);
    const lastQuestionRef = useRef("");
    const autoSavedRef = useRef(false);
    const currentAnswerRef = useRef("");
    const mediaRecorderRef = useRef(null);
    const audioChunksRef = useRef([]);
    const audioStreamRef = useRef(null);
    const submittedQuestionRef = useRef("");
    const submitAnswerRef = useRef(null);
    const shouldSendRecordedAudioRef = useRef(false);
    const readingCancelledRef = useRef(false);

    const [wsConnected, setWsConnected] = useState(false);
  const [interviewStarted, setInterviewStarted] = useState(false);
  const [interviewCompleted, setInterviewCompleted] = useState(false);
  const [interviews, setInterviews] = useState([]); // {question, answer, feedback}
  const [currentAnswer, setCurrentAnswer] = useState("");
  const [interviewSummary, setInterviewSummary] = useState("");
  const [interviewStartedAt, setInterviewStartedAt] = useState("");
  const [timeRemaining, setTimeRemaining] = useState(0);
  const [questionTimeLimit, setQuestionTimeLimit] = useState(0);
  const [timerActive, setTimerActive] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isReadingQuestion, setIsReadingQuestion] = useState(false);
  const [speechStatus, setSpeechStatus] = useState("");

    const [status, setStatus] = useState("");
    const [errorStatus, setErrorStatus] = useState("");
    const [downloadingDoc, setDownloadingDoc] = useState(false);
    const [downloadingRankingDoc, setDownloadingRankingDoc] = useState(false);

    // Persist jobs + apps
    useEffect(() => saveJson(LS_JOBS_KEY, jobs), [jobs]);
    useEffect(() => saveJson(LS_APPS_KEY, applications), [applications]);
    useEffect(() => saveJson(LS_SOURCED_KEY, sourcedCandidates), [sourcedCandidates]);

    // Security guard: never allow HR view without auth
    useEffect(() => {
      if (view === "hr" && !hrAuthed) {
        setView("candidate");
      }
    }, [view, hrAuthed]);

    useEffect(() => {
      currentAnswerRef.current = currentAnswer;
    }, [currentAnswer]);

    useEffect(() => {
      return () => {
        shouldSendRecordedAudioRef.current = false;
        try {
          if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
            mediaRecorderRef.current.stop();
          }
        } catch {}
        try {
          audioStreamRef.current?.getTracks().forEach((track) => track.stop());
        } catch {}
        try { window.speechSynthesis?.cancel(); } catch {}
      };
    }, []);

    // ---------------- HR auth ----------------
    function openHr() {
      setShowHrLogin(true);
      setHrLogin({ username: "", password: "" });
      setErrorStatus("");
    }
    function doHrLogin() {
      if (isValidHrLogin(hrLogin.username, hrLogin.password)) {
        setHrAuthed(true);
        setShowHrLogin(false);
        setView("hr");
        setStatus("HR login successful.");
        setErrorStatus("");
      } else {
        setErrorStatus("Wrong HR username/password.");
      }
    }
    function hrLogout() {
      setHrAuthed(false);
      setView("candidate");
      setStatus("Logged out from HR.");
      setErrorStatus("");
    }

    function speakQuestion(questionText, onDone) {
      if (!("speechSynthesis" in window)) {
        setSpeechStatus("Text-to-speech is not supported in this browser.");
        if (typeof onDone === "function") onDone();
        return;
      }
      try {
        stopSpeechRecognition({ sendAudio: false });
        readingCancelledRef.current = false;
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(questionText);
        utterance.lang = candidate.language || "en-US";
        utterance.rate = 0.95;
        utterance.onstart = () => {
          setIsReadingQuestion(true);
          setSpeechStatus("Reading question aloud...");
        };
        utterance.onend = () => {
          setIsReadingQuestion(false);
          setSpeechStatus("");
          if (!readingCancelledRef.current && typeof onDone === "function") onDone();
        };
        utterance.onerror = () => {
          setIsReadingQuestion(false);
          if (readingCancelledRef.current) {
            setSpeechStatus("");
            return;
          }
          setSpeechStatus("Could not read the question aloud.");
          if (typeof onDone === "function") onDone();
        };
        window.speechSynthesis.speak(utterance);
      } catch {
        setIsReadingQuestion(false);
        setSpeechStatus("Could not read the question aloud.");
        if (typeof onDone === "function") onDone();
      }
    }

    function stopQuestionReading(startDictation = false) {
      readingCancelledRef.current = true;
      try { window.speechSynthesis?.cancel(); } catch {}
      setIsReadingQuestion(false);
      setSpeechStatus((prev) => prev === "Reading question aloud..." ? "" : prev);
      if (startDictation && !interviewCompleted && lastQuestionRef.current) {
        setTimerActive(true);
        startSpeechRecognition();
      }
    }

    function stopMediaTracks() {
      try {
        audioStreamRef.current?.getTracks().forEach((track) => track.stop());
      } catch {}
      audioStreamRef.current = null;
    }

    function stopSpeechRecognition(options = {}) {
      const { sendAudio = true } = options;
      shouldSendRecordedAudioRef.current = sendAudio;
      const recorder = mediaRecorderRef.current;
      if (recorder && recorder.state !== "inactive") {
        try {
          recorder.stop();
        } catch {
          stopMediaTracks();
          mediaRecorderRef.current = null;
          setIsListening(false);
        }
      } else {
        stopMediaTracks();
        mediaRecorderRef.current = null;
        setIsListening(false);
      }
    }

    async function sendRecordedAudio(blob) {
      if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
        setErrorStatus("WebSocket not connected.");
        return;
      }
      if (!blob || blob.size === 0) {
        setSpeechStatus("No audio was recorded. Try dictation again or type your answer.");
        return;
      }
      try {
        setSpeechStatus("Processing speech...");
        const dataUrl = await blobToDataUrl(blob);
        wsRef.current.send(JSON.stringify({ type: "audio_blob", data: dataUrl }));
      } catch (e) {
        console.error("Failed to send recorded audio:", e);
        setSpeechStatus("Could not send recorded audio. Try again or type your answer.");
      }
    }

    async function startSpeechRecognition() {
      readingCancelledRef.current = true;
      try { window.speechSynthesis?.cancel(); } catch {}
      setIsReadingQuestion(false);
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
        setSpeechStatus("Audio recording is not supported in this browser. You can type your answer.");
        return;
      }
      if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
        setErrorStatus("WebSocket not connected.");
        return;
      }

      stopSpeechRecognition({ sendAudio: false });
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        audioStreamRef.current = stream;
        audioChunksRef.current = [];
        const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
          ? "audio/webm;codecs=opus"
          : "audio/webm";
        const recorder = new MediaRecorder(stream, { mimeType });

        recorder.ondataavailable = (event) => {
          if (event.data?.size > 0) audioChunksRef.current.push(event.data);
        };
        recorder.onstop = () => {
          const shouldSend = shouldSendRecordedAudioRef.current;
          shouldSendRecordedAudioRef.current = false;
          const blob = new Blob(audioChunksRef.current, { type: "audio/webm" });
          audioChunksRef.current = [];
          mediaRecorderRef.current = null;
          stopMediaTracks();
          setIsListening(false);
          if (shouldSend) sendRecordedAudio(blob);
        };
        recorder.onerror = (event) => {
          console.error("MediaRecorder error:", event.error);
          setSpeechStatus("Could not record audio. Check microphone permissions or type your answer.");
          stopMediaTracks();
          mediaRecorderRef.current = null;
          setIsListening(false);
        };

        mediaRecorderRef.current = recorder;
        shouldSendRecordedAudioRef.current = false;
        recorder.start();
        setIsListening(true);
        setSpeechStatus("Listening...");
      } catch (e) {
        console.error("Failed to start audio recording:", e);
        if (e?.name === "NotAllowedError" || e?.name === "SecurityError") {
          setSpeechStatus("Microphone permission was blocked. Please enable it in browser settings and try again.");
        } else if (e?.name === "NotFoundError") {
          setSpeechStatus("No microphone detected. Please check your microphone is connected and try again.");
        } else {
          setSpeechStatus("Could not start dictation. Check microphone permissions or type your answer.");
        }
        setIsListening(false);
      }
    }

    function prepareQuestion(qText) {
      const seconds = estimateQuestionTimeSec(qText);
      submittedQuestionRef.current = "";
      setCurrentAnswer("");
      setQuestionTimeLimit(seconds);
      setTimeRemaining(seconds);
      setTimerActive(false);
      speakQuestion(qText, () => {
        setTimerActive(true);
        startSpeechRecognition();
      });
    }

    // ---------------- WebSocket ----------------
    function connectWs() {
      if (wsRef.current && (wsRef.current.readyState === WebSocket.OPEN || wsRef.current.readyState === WebSocket.CONNECTING)) return;

      const ws = new WebSocket(WS_URL);
      wsRef.current = ws;

    ws.onopen = () => {
      setWsConnected(true);
      setStatus("Connected to interview service.");
      setErrorStatus("");
      if (interviewStarted && !lastQuestionRef.current) {
        sendStartInterviewPayload();
      }
    };
      ws.onclose = () => {
        setWsConnected(false);
        setStatus("Disconnected.");
      };
      ws.onerror = () => {
        setWsConnected(false);
        setErrorStatus("WebSocket error. Restart backend and refresh.");
      };

      ws.onmessage = (event) => {
        let message;
        try {
          message = JSON.parse(event.data);
        } catch {
          return;
        }

        if (message.type === "question") {
          const qText = (message.data || "").trim();
          if (!qText) return;
          if (qText === (lastQuestionRef.current || "").trim()) return;

          lastQuestionRef.current = qText;
          setInterviews((prev) => [...prev, { question: qText, answer: "", feedback: "" }]);
          prepareQuestion(qText);
          return;
        }

        if (message.type === "feedback") {
          // Store feedback for HR/report only
          setInterviews((prev) => {
            const updated = [...prev];
            const idx = updated.length - 1;
            if (idx >= 0) updated[idx] = { ...updated[idx], feedback: message.feedback || "" };
            return updated;
          });

          // ✅ IMPORTANT FIX:
          // Some backend versions send the next question inside the feedback payload (next_question),
          // and do NOT send a separate "question" event.
          const nextQ = (message.next_question || "").trim();
          if (nextQ && nextQ !== (lastQuestionRef.current || "").trim()) {
            lastQuestionRef.current = nextQ;
            setInterviews((prev) => [...prev, { question: nextQ, answer: "", feedback: "" }]);
            prepareQuestion(nextQ);
          }
          return;
        }

        if (message.type === "summary") {
          setInterviewSummary(message.data || "");
          return;
        }

        if (message.type === "transcription") {
          const transcription = (message.data || "").trim();
          if (!transcription) return;
          setCurrentAnswer(transcription);
          setInterviews((prev) => {
            const updated = [...prev];
            const idx = updated.length - 1;
            if (idx >= 0) updated[idx] = { ...updated[idx], answer: transcription };
            return updated;
          });
          setSpeechStatus("");
          return;
        }

        if (message.type === "interview_complete") {
          setInterviewCompleted(true);
          setStatus("Interview complete.");
          stopSpeechRecognition({ sendAudio: false });
          setTimeRemaining(0);
          setTimerActive(false);
          return;
        }

        if (message.type === "error") {
          setErrorStatus(`Error occurred.: ${message.data}`);
        }
      };
    }

    // ---------------- HR jobs ----------------
    function createJob() {
      if (!jobForm.title.trim()) return setErrorStatus("Please enter a job title.");
      if (!jobForm.requirements.trim()) return setErrorStatus("Please enter job requirements/description.");
      setErrorStatus("");

      const wR = clamp(Number(jobForm.weightResume), 0, 1);
      const wI = clamp(Number(jobForm.weightInterview), 0, 1);
      const sum = wR + wI || 1;

      const newJob = {
        id: uid("job"),
        title: jobForm.title.trim(),
        requirements: jobForm.requirements.trim(),
        questionCount: clamp(Number(jobForm.questionCount), 1, 20),
        weightResume: wR / sum,
        weightInterview: wI / sum,
        createdAt: new Date().toISOString(),
      };

      setJobs((prev) => [newJob, ...prev]);
      setSelectedJobId(newJob.id);
      setJobForm({ title: "", requirements: "", questionCount: 4, weightResume: 0.6, weightInterview: 0.4 });
      setStatus("Job created.");
    }

    function deleteJob(jobId) {
      setJobs((prev) => prev.filter((j) => j.id !== jobId));
      setApplications((prev) => prev.filter((a) => a.jobId !== jobId));
      setSourcedCandidates((prev) => prev.filter((c) => c.jobId !== jobId));
    }

    function addSourcedCandidate() {
      if (!selectedJob) return setErrorStatus("Select a job before adding a sourced candidate.");
      if (!sourceForm.name.trim()) return setErrorStatus("Enter the candidate name.");
      if (!sourceForm.email.trim() && !sourceForm.profileUrl.trim()) {
        return setErrorStatus("Enter at least an email or profile link.");
      }
      const record = {
        id: uid("source"),
        jobId: selectedJob.id,
        jobTitle: selectedJob.title,
        ...sourceForm,
        name: sourceForm.name.trim(),
        email: sourceForm.email.trim(),
        profileUrl: sourceForm.profileUrl.trim(),
        cvUrl: sourceForm.cvUrl.trim(),
        createdAt: new Date().toISOString(),
      };
      setSourcedCandidates((prev) => [record, ...prev]);
      setSourceForm({
        name: "",
        email: "",
        phone: "",
        headline: "",
        location: "",
        profileUrl: "",
        cvUrl: "",
        resumeText: "",
        notes: "",
        status: "Prospect",
      });
      setErrorStatus("");
      setStatus("Sourced candidate added.");
    }

    function deleteSourcedCandidate(candidateId) {
      setSourcedCandidates((prev) => prev.filter((candidate) => candidate.id !== candidateId));
    }

    // ---------------- Candidate: Upload resume ----------------
    async function uploadResumeForAts() {
      if (!selectedJob) throw new Error("HR must create/select a job first.");
      if (!resumeFile) throw new Error("Please choose a resume file (PDF/DOCX/TXT).");

      setErrorStatus("");
      setStatus("Uploading resume...");

      const fd = new FormData();
      fd.append("file", resumeFile);
      fd.append("job_role", selectedJob.title);
      fd.append("language", candidate.language);
      fd.append("job_description", selectedJob.requirements);

      let res;
      try {
        res = await fetch(`${API_BASE}/upload_resume`, { method: "POST", body: fd });
      } catch {
        throw new Error(`Could not connect to the backend at ${API_BASE}. Make sure the backend server is running.`);
      }
      if (!res.ok) throw new Error((await res.text()) || "Failed to upload resume.");

      const data = await res.json();
      setAts(data?.evaluation || null);
      extractedResumeTextRef.current = data?.extracted_resume_text || "";
      setStatus("Resume uploaded. Start the interview.");
    }

  // ---------------- Candidate: Start interview ----------------
  function sendStartInterviewPayload() {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return false;
    wsRef.current.send(JSON.stringify({
      type: "start_interview",
      data: {
        jobRole: selectedJob.title,
        language: candidate.language,
        jobDescription: selectedJob.requirements,
        resumeContent: extractedResumeTextRef.current || "",
        questionCount: selectedJob.questionCount,
      }
    }));
    setStatus("Interview started.");
    return true;
  }

  function startInterview() {
    if (!selectedJob) return setErrorStatus("Select a job first.");
    if (!candidate.fullName.trim()) return setErrorStatus("Please enter your full name.");
    const emailKey = (candidate.email || "").trim().toLowerCase();
    if (!emailKey) return setErrorStatus("Please enter your email.");
    if (!resumeFile) return setErrorStatus("Please upload your resume first.");
    if (!ats) return setErrorStatus("Please upload your resume first (evaluation must be generated).");

    setErrorStatus("");
    setStatus("Starting interview...");
    setInterviewStarted(true);
    setInterviewCompleted(false);
    autoSavedRef.current = false;
    setInterviews([]);
    setInterviewSummary("");
    setCurrentAnswer("");
    setTimeRemaining(0);
    setQuestionTimeLimit(0);
    setTimerActive(false);
    setSpeechStatus("");
    stopSpeechRecognition({ sendAudio: false });
    try { window.speechSynthesis?.cancel(); } catch {}
    lastQuestionRef.current = "";
    submittedQuestionRef.current = "";
    setInterviewStartedAt(new Date().toISOString());

    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      connectWs();
    }

    let attempts = 0;
    const trySend = () => {
      attempts += 1;
      if (sendStartInterviewPayload()) return;
      if (attempts >= 10) {
        setErrorStatus("WebSocket not connected yet. Try again.");
        return;
      }
      setTimeout(trySend, 200);
    };
    trySend();
  }

    function submitAnswer(auto = false) {
      if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return setErrorStatus("WebSocket not connected.");
      const activeIdx = interviews.length - 1;
      const activeQuestion = activeIdx >= 0 ? interviews[activeIdx]?.question || "" : "";
      const submitKey = `${activeIdx}:${activeQuestion}`;
      if (submittedQuestionRef.current === submitKey) return;

      let answer = currentAnswerRef.current.trim();
      if (!answer && !auto) return;
      if (!answer && auto) answer = "No answer submitted before the timer ended.";
      submittedQuestionRef.current = submitKey;
      stopSpeechRecognition({ sendAudio: false });
      setTimeRemaining(0);
      setTimerActive(false);

      setInterviews((prev) => {
        const updated = [...prev];
        const idx = updated.length - 1;
        if (idx >= 0) updated[idx] = { ...updated[idx], answer };
        return updated;
      });

      setCurrentAnswer("");
      wsRef.current.send(JSON.stringify({ type: "text_answer", data: { answer } }));
      setStatus(auto ? "Time ended. Current answer submitted automatically." : "Answer submitted.");
    }

    function sendTextAnswer() {
      submitAnswer(false);
    }
    submitAnswerRef.current = submitAnswer;

    useEffect(() => {
      if (!interviewStarted || interviewCompleted || !timerActive || timeRemaining <= 0) return undefined;
      const timer = setTimeout(() => {
        setTimeRemaining((prev) => {
          if (prev <= 1) {
            setTimeout(() => submitAnswerRef.current?.(true), 0);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
      return () => clearTimeout(timer);
    }, [interviewStarted, interviewCompleted, timerActive, timeRemaining, interviews.length]);

    // ---------------- AUTO record application on interview completion ----------------
    useEffect(() => {
      if (!interviewCompleted) return;
      if (!selectedJob) return;
      if (autoSavedRef.current) return;

      const emailKey = (candidate.email || "").trim().toLowerCase();
      if (!emailKey) return;

      const resumeScore = clamp(Number(atsNormalized.match_score), 0, 100);
      const interviewScore = safeInterviewScoreFromAnswers(interviews) ?? scoreFromInterview(interviews, questionLimitFromJob(selectedJob));
      const finalScore = clamp(Math.round(resumeScore * selectedJob.weightResume + interviewScore * selectedJob.weightInterview), 0, 100);

      const record = {
        id: uid("app"),
        jobId: selectedJob.id,
        jobTitle: selectedJob.title,
        candidateName: candidate.fullName?.trim() || "Unnamed Applicant",
        candidateEmail: emailKey,
        resumeScore,
        interviewScore,
        finalScore,
        ats: atsNormalized,
        interviewSummary: interviewSummary || "",
        interviews: ensureArray(interviews),
        resumeExtracted: extractedResumeTextRef.current || "",
        startedAt: interviewStartedAt || new Date().toISOString(),
        completedAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
      };

      // One record per email per job (upsert)
      setApplications((prev) => {
        const next = [...prev];
        const idx = next.findIndex((a) => a.jobId === selectedJob.id && (a.candidateEmail || "").toLowerCase() === emailKey);
        if (idx >= 0) next[idx] = { ...record, id: next[idx].id };
        else next.unshift(record);
        return next;
      });

      autoSavedRef.current = true;
      setStatus("Application submitted automatically. The ranked applicants report is updated for HR.");
    }, [interviewCompleted, interviewSummary, interviews, atsNormalized, selectedJob, candidate.email, candidate.fullName, interviewStartedAt]);

  const rankedForSelectedJob = useMemo(() => {
    if (!selectedJob) return [];
      return applications
        .filter((a) => a.jobId === selectedJob.id)
        .map((a) => {
          const computedInterviewScore = safeInterviewScoreFromAnswers(a.interviews) ?? scoreFromInterview(a.interviews, questionLimitFromJob(selectedJob));
          const computedFinalScore = computeFinalScore(a.resumeScore, computedInterviewScore, selectedJob);
          return {
            ...a,
            computedInterviewScore,
            computedFinalScore: computedFinalScore ?? a.finalScore ?? 0
          };
        })
      .sort((a, b) => (b.computedFinalScore || 0) - (a.computedFinalScore || 0));
  }, [applications, selectedJob]);

  const isApplicationReady = Boolean(
    selectedJob &&
    (candidate.fullName || "").trim() &&
    (candidate.email || "").trim() &&
    resumeFile &&
    ats
  );

  useEffect(() => {
    if (view !== "candidate") return;
    if (candidateStep === "interview" && !isApplicationReady) {
      setCandidateStep("application");
    }
  }, [view, candidateStep, isApplicationReady]);

  async function downloadDocx(appRecord) {
    if (!appRecord || !selectedJob) return;
    setDownloadingDoc(true);
    setErrorStatus("");
    try {
      const response = await fetch(`${API_BASE}/generate_summary_document`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          applicant_name: appRecord.candidateName,
          job_role: selectedJob.title,
          job_description: selectedJob.requirements,
          resume_content: appRecord.resumeExtracted || "",
          ats_evaluation: appRecord.ats,
          interview_questions: appRecord.interviews,
          interview_summary: appRecord.interviewSummary,
          language: candidate.language,
          final_score: appRecord.computedFinalScore ?? appRecord.finalScore,
          resume_score: appRecord.resumeScore,
          interview_score: appRecord.computedInterviewScore ?? appRecord.interviewScore,
          weight_resume: selectedJob.weightResume,
          weight_interview: selectedJob.weightInterview,
          interview_started_at: appRecord.startedAt,
          interview_completed_at: appRecord.completedAt,
        }),
      });

      if (!response.ok) {
        const text = await response.text();
        throw new Error(`HTTP ${response.status} – ${text || response.statusText}`);
      }

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);

      const cd = response.headers.get("Content-Disposition");
      let filename = "candidate_report.docx";
      if (cd) {
        const m = cd.match(/filename="(.+)"/);
        if (m && m[1]) filename = m[1];
      }

      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      setStatus("DOCX report downloaded.");
    } catch (e) {
      setErrorStatus(`Error occurred.: ${e.message}`);
    } finally {
      setDownloadingDoc(false);
    }
  }

  async function downloadRankingDocx() {
    if (!selectedJob) return;
    setDownloadingRankingDoc(true);
    setErrorStatus("");
    try {
      const response = await fetch(`${API_BASE}/generate_ranking_report`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          job_title: selectedJob.title,
          job_description: selectedJob.requirements,
          generated_at: new Date().toISOString(),
          applicants: rankedForSelectedJob.map((a, idx) => ({
            rank: idx + 1,
            candidate_name: a.candidateName,
            candidate_email: a.candidateEmail,
            final_score: a.computedFinalScore ?? a.finalScore ?? 0,
            resume_score: a.resumeScore ?? 0,
            interview_score: a.computedInterviewScore ?? a.interviewScore ?? 0,
            qualification_assessment: a.ats?.qualification_assessment || "",
            strengths: ensureArray(a.ats?.strengths),
            weaknesses: ensureArray(a.ats?.weaknesses),
            interview_summary: a.interviewSummary || "",
            applied_at: a.createdAt || a.completedAt || "",
            completed_at: a.completedAt || "",
          })),
        }),
      });

      if (!response.ok) {
        const text = await response.text();
        throw new Error(`HTTP ${response.status} - ${text || response.statusText}`);
      }

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const cd = response.headers.get("Content-Disposition");
      let filename = "ranked_applicants_report.docx";
      if (cd) {
        const m = cd.match(/filename="(.+)"/);
        if (m && m[1]) filename = m[1];
      }

      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      setStatus("Ranked applicants report downloaded.");
    } catch (e) {
      setErrorStatus(`Error occurred.: ${e.message}`);
    } finally {
      setDownloadingRankingDoc(false);
    }
  }


  const targetQuestionCount = selectedJob ? questionLimitFromJob(selectedJob) : 0;
  const selectedJobApplicantCount = selectedJob
    ? applications.filter((app) => app.jobId === selectedJob.id).length
    : applications.length;
  const portalSteps = [
    { label: "Select role", done: Boolean(selectedJob), active: candidateStep === "application" },
    { label: "Profile details", done: Boolean((candidate.fullName || "").trim() && (candidate.email || "").trim()), active: candidateStep === "application" },
    { label: "Resume screening", done: Boolean(ats), active: candidateStep === "application" && Boolean(resumeFile) },
    { label: "Structured interview", done: interviewCompleted, active: candidateStep === "interview" },
  ];
  const sourcingKeywords = roleKeywords(selectedJob);
  const sourcingRole = selectedJob?.title || "role";
  const sourcingLocation = selectedJob?.requirements?.match(/Location:\s*([^\n]+)/i)?.[1]?.trim() || "Riyadh Saudi Arabia";
  const booleanSearch = selectedJob
    ? `"${sourcingRole}" (${sourcingKeywords.map((word) => `"${word}"`).join(" OR ") || "\"experience\""}) ("${sourcingLocation}" OR remote) (CV OR resume OR profile)`
    : "";
  const sourcingLinks = selectedJob ? [
    {
      label: "LinkedIn people search",
      note: "Review public profiles and contact candidates through LinkedIn or visible consented contact details.",
      url: buildSearchUrl("https://www.linkedin.com/search/results/people/?keywords=", `${sourcingRole} ${sourcingKeywords.join(" ")} ${sourcingLocation}`),
    },
    {
      label: "Google public resumes",
      note: "Find publicly indexed resumes and portfolios. Do not collect private emails or bypass access controls.",
      url: buildSearchUrl("https://www.google.com/search?q=", `("${sourcingRole}" OR "${sourcingRole} resume") (${sourcingKeywords.join(" OR ")}) ("${sourcingLocation}" OR Saudi) filetype:pdf OR filetype:docx`),
    },
    {
      label: "Indeed candidate search",
      note: "Use platform-approved recruiter tools and public candidate pages.",
      url: buildSearchUrl("https://www.indeed.com/resumes?q=", `${sourcingRole} ${sourcingKeywords.join(" ")}`),
    },
    {
      label: "Bayt candidate search",
      note: "Useful for GCC and Saudi Arabia candidate pools.",
      url: buildSearchUrl("https://www.bayt.com/en/international/jobs/search/?keyword=", `${sourcingRole} ${sourcingLocation}`),
    },
    {
      label: "GulfTalent search",
      note: "Useful for regional professional profiles and hiring-market research.",
      url: buildSearchUrl("https://www.gulftalent.com/search/jobs?q=", `${sourcingRole} ${sourcingLocation}`),
    },
  ] : [];
  const outreachTemplate = selectedJob ? `Subject: ${selectedJob.title} opportunity at our company

Hello [Candidate Name],

I came across your professional profile and your background appears relevant to our ${selectedJob.title} opening in ${sourcingLocation}.

We are looking for experience around ${sourcingKeywords.slice(0, 5).join(", ") || "the role requirements"}. If you are open to discussing the opportunity, please reply with your updated CV or application details.

Best regards,
HR Team` : "";
  const sourcedForSelectedJob = selectedJob
    ? sourcedCandidates
        .filter((candidate) => candidate.jobId === selectedJob.id)
        .map((candidate) => ({
          ...candidate,
          sourcingScore: scoreSourcedCandidate(candidate, selectedJob),
        }))
        .sort((a, b) => b.sourcingScore - a.sourcingScore)
    : [];

    return (
      <div className={`App portal-shell ${view === "hr" ? "hr-mode hr-focus" : "candidate-mode"} ${view === "candidate" && candidateStep === "interview" ? "interview-focus" : ""}`}>
        <aside className="portal-sidebar" aria-label="Recrify overview">
          <div className="brand-lockup">
            <div className="brand-mark"><FiBriefcase /></div>
            <div>
              <div className="brand-name">Recrify</div>
              <div className="brand-subtitle">Candidate application portal</div>
            </div>
          </div>

          <div className="availability-pill">
            <span className="status-dot" />
            Accepting applications
          </div>

          <div className="sidebar-intro">
            <span className="eyebrow"><FiShield /> Secure hiring workspace</span>
            <h1>Manage every job application with clarity.</h1>
            <p>Complete screening details, upload documents, and move through a structured interview in one professional workspace.</p>
          </div>

          <div className="sidebar-stats" aria-label="Portal statistics">
            <div>
              <strong>{jobs.length || 0}</strong>
              <span>Open roles</span>
            </div>
            <div>
              <strong>{selectedJobApplicantCount}</strong>
              <span>Applicants</span>
            </div>
            <div>
              <strong>{targetQuestionCount || "-"}</strong>
              <span>Interview items</span>
            </div>
          </div>

          <div className="process-list" aria-label="Application stages">
            {portalSteps.map((step, idx) => (
              <div
                className={`process-item ${step.done ? "is-complete" : ""} ${step.active ? "is-active" : ""}`}
                key={step.label}
              >
                <span>{step.done ? <FiCheckCircle /> : idx + 1}</span>
                <div>{step.label}</div>
              </div>
            ))}
          </div>

          <div className="sidebar-footer">
            <div><FiCheckCircle /> Portal online</div>
            <span>v2.0</span>
          </div>
        </aside>
        <header className="app-header">
          <div className="app-title">
            <span className="eyebrow">{view === "hr" ? "Hiring team" : "Candidate portal"}</span>
            <h1>{view === "hr" ? "Recruiter Workspace" : "Application Workspace"}</h1>
            <p className="subtitle current-subtitle">
              {view === "hr"
                ? "Create roles, review applicants, and export hiring reports."
                : "Submit your profile, upload your resume, and continue to the structured interview."}
            </p>
            <p className="subtitle">Candidate-first • HR secured • ATS + Timed Interview • Ranked Shortlist</p>
          </div>

          <div className="top-actions">
            {view === "candidate" ? (
              <button className="btn btn-secondary" onClick={openHr}><FiLock /> HR Login</button>
            ) : (
              <>
                <button className="btn btn-secondary" onClick={() => setView("candidate")}><FiArrowLeft /> Candidate View</button>
                <button className="btn btn-danger" onClick={hrLogout}><FiLogOut /> Logout</button>
              </>
            )}
          </div>
        </header>

        {(status || errorStatus) && (
          <div className="status-wrap">
            {status && <div className="status-message"><FiCheckCircle /> {status}</div>}
            {errorStatus && <div className="error-message"><FiShield /> {errorStatus}</div>}
          </div>
        )}

        {showHrLogin && (
          <div className="modal-backdrop" onClick={() => setShowHrLogin(false)}>
            <form
              className="modal auth-modal"
              onClick={(e) => e.stopPropagation()}
              onSubmit={(e) => {
                e.preventDefault();
                doHrLogin();
              }}
            >
              <div className="modal-icon"><FiGrid /></div>
              <span className="eyebrow">Recruiter access</span>
              <h2>Sign in to your workspace</h2>
              <p className="modal-copy">Use the HR account to manage job openings and applicant reports.</p>

              <div className="field">
                <label htmlFor="hr-username"><FiUser /> Username</label>
                <input
                  id="hr-username"
                  name="username"
                  className="input"
                  autoComplete="username"
                  autoFocus
                  value={hrLogin.username}
                  onChange={(e) => setHrLogin((p) => ({ ...p, username: e.target.value }))}
                />
              </div>

              <div className="field">
                <label htmlFor="hr-password"><FiLock /> Password</label>
                <input
                  id="hr-password"
                  name="password"
                  className="input"
                  type="password"
                  autoComplete="current-password"
                  value={hrLogin.password}
                  onChange={(e) => setHrLogin((p) => ({ ...p, password: e.target.value }))}
                />
              </div>

              <div className="row">
                <button className="btn btn-primary" type="submit">Continue <FiArrowRight /></button>
                <button className="btn btn-secondary" type="button" onClick={() => setShowHrLogin(false)}>Cancel</button>
              </div>

              <details className="details">
                <summary>Demo credentials</summary>
                <div className="small">Username: <b>{HR_USERNAME}</b></div>
                <div className="small">Password: <b>{HR_PASSWORD}</b></div>
              </details>
            </form>
          </div>
        )}

        <main className="main-content">
          {view === "candidate" && (
            <>
              {candidateStep === "application" && (
                <div className="grid-2">
                  <section className="panel role-panel">
                    <div className="panel-header"><h2><FiBriefcase /> Job</h2></div>
                    <div className="row">
                      <div className="field">
                        <label>Selected Job</label>
                        <select className="input" value={selectedJobId} onChange={(e) => setSelectedJobId(e.target.value)}>
                          {jobs.length === 0 && <option value="">No jobs yet (HR must create)</option>}
                          {jobs.map((j) => <option key={j.id} value={j.id}>{j.title}</option>)}
                        </select>
                      </div>

                      {selectedJob && (
                        <div className="mini">
                          <div className="mini-pill">Questions: {selectedJob.questionCount}</div>
                        </div>
                      )}
                    </div>

                    {selectedJob && (
                      <details className="details">
                        <summary>View job requirements</summary>
                        <pre className="pre">{selectedJob.requirements}</pre>
                      </details>
                    )}
                  </section>

                  <section className="panel application-panel">
                    <div className="panel-header"><h2><FiFileText /> Application</h2></div>

                    <div className="field">
                      <label>Full Name</label>
                      <input className="input" value={candidate.fullName} onChange={(e) => setCandidate((p) => ({ ...p, fullName: e.target.value }))} />
                    </div>

                    <div className="field">
                      <label>Email</label>
                      <input className="input" value={candidate.email} onChange={(e) => setCandidate((p) => ({ ...p, email: e.target.value }))} />
                    </div>

                    <div className="field">
                      <label>Language</label>
                      <select className="input" value={candidate.language} onChange={(e) => setCandidate((p) => ({ ...p, language: e.target.value }))}>
                        <option value="en-US">English (en-US)</option>
                        <option value="tr-TR">Turkish (tr-TR)</option>
                        <option value="ar-SA">Arabic (ar-SA)</option>
                        <option value="fr-FR">French (fr-FR)</option>
                      </select>
                    </div>

                    <div className="field">
                      <label>Upload Resume (PDF/DOCX/TXT)</label>
                      <input className="input" type="file" accept=".pdf,.docx,.txt" onChange={(e) => setResumeFile(e.target.files?.[0] || null)} />
                    </div>

                    <div className="row">
                      <button className="btn btn-primary" onClick={async () => {
                        try { await uploadResumeForAts(); }
                        catch (e) { setErrorStatus(`Error occurred.: ${e.message}`); }
                      }}><FiUpload /> Upload Resume</button>

                      <button className="btn btn-secondary" onClick={() => {
                        setAts(null);
                        extractedResumeTextRef.current = "";
                        setStatus("Cleared resume.");
                      }}><FiRefreshCw /> Clear</button>
                    </div>

                    <div className="row">
                      <button className="btn btn-success" disabled={!isApplicationReady} onClick={() => setCandidateStep("interview")}>
                        Continue to Interview <FiArrowRight />
                      </button>
                    </div>

                    <p className="hint">
                      Finish the application and upload your resume to unlock the interview.
                    </p>
                  </section>
                </div>
              )}

              {candidateStep === "interview" && (
                <section className="panel interview-panel">
                  <div className="panel-header"><h2><FiMic /> Timed Voice Interview</h2></div>

                  <div className="row interview-context-row">
                    {!interviewStarted && (
                      <button className="btn btn-secondary" onClick={() => setCandidateStep("application")}><FiArrowLeft /> Back to Application</button>
                    )}
                    <div className="mini">
                      {selectedJob && <div className="mini-pill">Job: {selectedJob.title}</div>}
                      {candidate.fullName && <div className="mini-pill">Candidate: {candidate.fullName}</div>}
                      {questionTimeLimit > 0 && <div className="mini-pill">Question time: {formatSeconds(questionTimeLimit)}</div>}
                    </div>
                  </div>

                  <div className="row">
                    <button className="btn btn-success" onClick={startInterview} disabled={!selectedJob || interviewStarted}>
                      <FiPlay /> {interviewStarted ? "Interview Started" : "Start Interview"}
                    </button>
                    {interviewStarted && <div className="mini-pill">Service: {wsConnected ? "Connected" : "Disconnected"}</div>}
                  </div>

                  {interviewStarted && (
                    <>
                      <div className="qa">
                        <h3>Questions</h3>
                        {interviews.length === 0 && <div className="muted">Waiting for first question...</div>}

                        {interviews.map((it, idx) => (
                          <div className="qa-item" key={idx}>
                            <div className="q"><b>Q{idx + 1}:</b> {it.question}</div>
                            <div className="a"><b>Your Answer:</b> {it.answer || <span className="muted">—</span>}</div>
                          </div>
                        ))}
                      </div>

                      {!interviewCompleted && interviews.length > 0 && (
                        <div className={`timer-box ${timeRemaining <= 15 ? "timer-warning" : ""}`}>
                          <div className="timer-label"><FiClock /> Time remaining</div>
                          <div className="timer-value">{formatSeconds(timeRemaining)}</div>
                        </div>
                      )}

                      <div className="field">
                        <label>Your Answer</label>
                        <textarea className="textarea" rows={3} value={currentAnswer} onChange={(e) => setCurrentAnswer(e.target.value)} />
                      </div>

                      <div className="row">
                        <button className="btn btn-primary" onClick={sendTextAnswer} disabled={!currentAnswer.trim()}>Submit Answer <FiArrowRight /></button>
                        {isReadingQuestion ? (
                          <button className="btn btn-danger" onClick={() => stopQuestionReading(true)} disabled={interviewCompleted}>Stop Reading</button>
                        ) : (
                          <button className="btn btn-secondary" onClick={() => speakQuestion(lastQuestionRef.current)} disabled={!lastQuestionRef.current || interviewCompleted}><FiVolume2 /> Read Question</button>
                        )}
                        <button className="btn btn-info" onClick={isListening ? stopSpeechRecognition : startSpeechRecognition} disabled={interviewCompleted}>
                          <FiMic /> {isListening ? "Stop Dictation" : "Start Dictation"}
                        </button>
                      </div>

                      {(speechStatus || isListening) && (
                        <div className="small muted">
                          {speechStatus || "Listening..."}
                          {speechStatus.includes("error") && speechStatus.includes("(") && (
                            <div style={{marginTop: "8px", fontSize: "0.85em"}}>
                              Troubleshooting: Try checking your microphone permissions, reloading the page, or typing your answer instead.
                            </div>
                          )}
                        </div>
                      )}

                      {interviewCompleted && (
                        <div className="success-box">
                          <b>Interview finished.</b> Your application has been submitted automatically.
                        </div>
                      )}

                      {interviewCompleted && (
                        <div className="row interview-finished-actions">
                          <button className="btn btn-primary" onClick={() => setCandidateStep("application")}>
                            <FiArrowLeft /> Back to Main Page
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </section>
              )}
            </>
          )}

          {view === "hr" && hrAuthed && (
            <div className="grid-2">
              <section className="panel recruiter-panel">
                <div className="panel-header"><h2><FiBriefcase /> Create Job</h2></div>

                <div className="field">
                  <label>Job Title</label>
                  <input className="input" value={jobForm.title} onChange={(e) => setJobForm((p) => ({ ...p, title: e.target.value }))} />
                </div>

                <div className="field">
                  <label>Requirements / Description</label>
                  <textarea className="textarea" rows={7} value={jobForm.requirements} onChange={(e) => setJobForm((p) => ({ ...p, requirements: e.target.value }))} />
                </div>

                <div className="row">
                  <div className="field">
                    <label>Question Count</label>
                    <input className="input" type="number" value={jobForm.questionCount} onChange={(e) => setJobForm((p) => ({ ...p, questionCount: e.target.value }))} />
                  </div>
                </div>

                <div className="row">
                  <div className="field">
                    <label>Weight Resume (0..1)</label>
                    <input className="input" type="number" step="0.05" value={jobForm.weightResume} onChange={(e) => setJobForm((p) => ({ ...p, weightResume: e.target.value }))} />
                  </div>
                  <div className="field">
                    <label>Weight Interview (0..1)</label>
                    <input className="input" type="number" step="0.05" value={jobForm.weightInterview} onChange={(e) => setJobForm((p) => ({ ...p, weightInterview: e.target.value }))} />
                  </div>
                </div>

                <div className="row">
                  <button className="btn btn-success" onClick={createJob}><FiCheckCircle /> Create Job</button>
                  {selectedJob && <button className="btn btn-danger" onClick={() => deleteJob(selectedJob.id)}><FiTrash2 /> Delete Selected Job</button>}
                </div>
              </section>

              <section className="panel sourcing-panel">
                <div className="panel-header"><h2><FiSearch /> Recrify Sourcing</h2></div>

                {!selectedJob ? (
                  <div className="muted">Select or create a job first to generate sourcing searches.</div>
                ) : (
                  <>
                    <p className="hint">
                      Open platform-approved searches for qualified candidates. Use only public or consented contact details and ask candidates to apply formally.
                    </p>

                    <div className="sourcing-keywords">
                      {(sourcingKeywords.length ? sourcingKeywords : ["resume", "experience", "portfolio"]).map((word) => (
                        <span key={word}>{word}</span>
                      ))}
                    </div>

                    <div className="sourcing-links">
                      {sourcingLinks.map((link) => (
                        <a className="sourcing-link" key={link.label} href={link.url} target="_blank" rel="noreferrer">
                          <div>
                            <strong>{link.label}</strong>
                            <span>{link.note}</span>
                          </div>
                          <FiArrowRight />
                        </a>
                      ))}
                    </div>

                    <div className="source-form">
                      <h3>Add sourced candidate</h3>
                      <div className="source-grid">
                        <div className="field">
                          <label>Name</label>
                          <input className="input" value={sourceForm.name} onChange={(e) => setSourceForm((p) => ({ ...p, name: e.target.value }))} />
                        </div>
                        <div className="field">
                          <label>Email</label>
                          <input className="input" value={sourceForm.email} onChange={(e) => setSourceForm((p) => ({ ...p, email: e.target.value }))} />
                        </div>
                        <div className="field">
                          <label>Phone</label>
                          <input className="input" value={sourceForm.phone} onChange={(e) => setSourceForm((p) => ({ ...p, phone: e.target.value }))} />
                        </div>
                        <div className="field">
                          <label>Status</label>
                          <select className="input" value={sourceForm.status} onChange={(e) => setSourceForm((p) => ({ ...p, status: e.target.value }))}>
                            <option>Prospect</option>
                            <option>Contacted</option>
                            <option>Interested</option>
                            <option>Not interested</option>
                            <option>Invited to apply</option>
                          </select>
                        </div>
                        <div className="field">
                          <label>Headline / Current role</label>
                          <input className="input" value={sourceForm.headline} onChange={(e) => setSourceForm((p) => ({ ...p, headline: e.target.value }))} />
                        </div>
                        <div className="field">
                          <label>Location</label>
                          <input className="input" value={sourceForm.location} onChange={(e) => setSourceForm((p) => ({ ...p, location: e.target.value }))} />
                        </div>
                        <div className="field">
                          <label>Profile link</label>
                          <input className="input" value={sourceForm.profileUrl} onChange={(e) => setSourceForm((p) => ({ ...p, profileUrl: e.target.value }))} />
                        </div>
                        <div className="field">
                          <label>CV / portfolio link</label>
                          <input className="input" value={sourceForm.cvUrl} onChange={(e) => setSourceForm((p) => ({ ...p, cvUrl: e.target.value }))} />
                        </div>
                      </div>

                      <div className="field">
                        <label>Resume text / skills summary</label>
                        <textarea className="textarea" rows={4} value={sourceForm.resumeText} onChange={(e) => setSourceForm((p) => ({ ...p, resumeText: e.target.value }))} />
                      </div>

                      <div className="field">
                        <label>HR notes</label>
                        <textarea className="textarea" rows={3} value={sourceForm.notes} onChange={(e) => setSourceForm((p) => ({ ...p, notes: e.target.value }))} />
                      </div>

                      <div className="row">
                        <button className="btn btn-success" onClick={addSourcedCandidate}><FiCheckCircle /> Add Candidate</button>
                      </div>
                    </div>

                    <div className="sourced-list">
                      <div className="sourced-list-header">
                        <h3>Sourced candidates for this role</h3>
                        <span>{sourcedForSelectedJob.length} records</span>
                      </div>

                      {sourcedForSelectedJob.length === 0 && (
                        <div className="muted">No sourced candidates added yet.</div>
                      )}

                      {sourcedForSelectedJob.map((candidate) => (
                        <div className="sourced-card" key={candidate.id}>
                          <div className="sourced-card-top">
                            <div>
                              <strong>{candidate.name}</strong>
                              <span>{candidate.headline || "No headline provided"}</span>
                            </div>
                            <div className="source-score">{candidate.sourcingScore}% match</div>
                          </div>

                          <div className="source-contact-row">
                            {candidate.email && <span><FiMail /> {candidate.email}</span>}
                            {candidate.phone && <span>{candidate.phone}</span>}
                            {candidate.location && <span>{candidate.location}</span>}
                            <span>{candidate.status}</span>
                          </div>

                          {(candidate.profileUrl || candidate.cvUrl) && (
                            <div className="row">
                              {candidate.profileUrl && <a className="btn btn-secondary" href={candidate.profileUrl} target="_blank" rel="noreferrer">Profile</a>}
                              {candidate.cvUrl && <a className="btn btn-secondary" href={candidate.cvUrl} target="_blank" rel="noreferrer">CV / Portfolio</a>}
                            </div>
                          )}

                          {(candidate.resumeText || candidate.notes) && (
                            <details className="details">
                              <summary>View details</summary>
                              {candidate.resumeText && <pre className="pre">{candidate.resumeText}</pre>}
                              {candidate.notes && <pre className="pre">{candidate.notes}</pre>}
                            </details>
                          )}

                          <div className="row">
                            <button className="btn btn-danger" onClick={() => deleteSourcedCandidate(candidate.id)}><FiTrash2 /> Remove</button>
                          </div>
                        </div>
                      ))}
                    </div>

                    <details className="details">
                      <summary>Boolean search string</summary>
                      <pre className="pre">{booleanSearch}</pre>
                    </details>

                    <details className="details">
                      <summary><FiMail /> Outreach email template</summary>
                      <pre className="pre">{outreachTemplate}</pre>
                    </details>
                  </>
                )}
              </section>

              <section className="panel ranking-panel">
                <div className="panel-header"><h2><FiBarChart2 /> Ranked Candidates</h2></div>

                <div className="row">
                  <div className="field">
                    <label>Selected Job</label>
                    <select className="input" value={selectedJobId} onChange={(e) => setSelectedJobId(e.target.value)}>
                      {jobs.length === 0 && <option value="">No jobs yet</option>}
                      {jobs.map((j) => <option key={j.id} value={j.id}>{j.title}</option>)}
                    </select>
                  </div>

                  <div className="field">
                    <label>Top N</label>
                    <input className="input" type="number" value={topN} onChange={(e) => setTopN(Number(e.target.value) || 15)} />
                  </div>
                </div>

                <div className="row">
                  <button className="btn btn-primary" disabled={!selectedJob || rankedForSelectedJob.length === 0 || downloadingRankingDoc} onClick={downloadRankingDocx}>
                    <FiDownload /> {downloadingRankingDoc ? "Generating..." : "Download Ranked Applicants Report"}
                  </button>
                  <button className="btn btn-secondary" onClick={() => setApplications([])}><FiTrash2 /> Clear All Candidates</button>
                </div>

                {!selectedJob && <div className="muted">Create/select a job first.</div>}
                {selectedJob && rankedForSelectedJob.length === 0 && <div className="muted">No candidates yet for this job.</div>}

                {selectedJob && rankedForSelectedJob.slice(0, topN).map((a, idx) => (
                  <div key={a.id} className="card">
                    <div className="card-row">
                      <div className="badge">#{idx + 1}</div>
                      <div className="card-title">
                        <div className="name">{a.candidateName}</div>
                        <div className="small">{a.candidateEmail || "—"}</div>
                      </div>
                      <div className="scores">
                        <div className="score">Final: <b>{a.computedFinalScore ?? a.finalScore}</b></div>
                        <div className="score">Resume: {a.resumeScore}</div>
                        <div className="score">Interview: {a.computedInterviewScore ?? a.interviewScore}</div>
                      </div>
                    </div>

                    <details className="details">
                      <summary>Open details</summary>

                      <div className="details-grid">
                        <div>
                          <h4>Resume ATS Evaluation</h4>
                          <div className="small"><b>Match:</b> {a.ats?.match_score ?? 0}%</div>
                          <div className="small"><b>Assessment:</b> {a.ats?.qualification_assessment || "—"}</div>
                          <div className="small"><b>Strengths:</b> {ensureArray(a.ats?.strengths).join(" • ") || "—"}</div>
                          <div className="small"><b>Weaknesses:</b> {ensureArray(a.ats?.weaknesses).join(" • ") || "—"}</div>
                        </div>

                        <div>
                          <h4>Overall Interview Summary</h4>
                          <pre className="pre">{a.interviewSummary || "—"}</pre>
                        </div>
                      </div>

                      <details className="details">
                        <summary>Resume Content (Extracted)</summary>
                        <pre className="pre">{a.resumeExtracted || "—"}</pre>
                      </details>

                      <details className="details">
                        <summary>Interview Questions, Answers, and Feedback</summary>
                        {ensureArray(a.interviews).map((it, i) => (
                          <div key={i} className="qa-item">
                            <div className="q"><b>Q{i + 1}:</b> {it.question}</div>
                            <div className="a"><b>A:</b> {it.answer || "—"}</div>
                            <div className="f"><b>Feedback:</b> {it.feedback || "—"}</div>
                          </div>
                        ))}
                      </details>

                      <div className="row">
                        <button className="btn btn-primary" disabled={downloadingDoc} onClick={() => downloadDocx(a)}>
                          <FiDownload /> {downloadingDoc ? "Generating..." : "Download HR Report (DOCX)"}
                        </button>
                      </div>
                    </details>
                  </div>
                ))}
              </section>
            </div>
          )}
        </main>

        <footer className="footer">
          <div><FiCheckCircle /> Portal online</div>
          <span className="maker-credit"><span className="maker-logo">YA</span> Made by Yaseen Abd-Elrhman</span>
        </footer>
      </div>
    );
  }
