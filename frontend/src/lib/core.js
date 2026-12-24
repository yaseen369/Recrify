// Shared helpers: storage, scoring and timing.
// The scoring functions are unchanged from the original app so existing scores stay the same.
export function loadJson(key, fallback) {
  try {
    const v = localStorage.getItem(key);
    if (!v) return fallback;
    return JSON.parse(v);
  } catch {
    return fallback;
  }
}
export function saveJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage can be full or blocked (private mode); the app keeps working in memory.
  }
}
// Adds sample records that are missing, refreshes sample records to their latest wording,
// and drops sample records that no longer exist. Records people created are kept as they are.
export function mergeSeedRecords(existing, seeded, retiredIds = []) {
  const records = Array.isArray(existing) ? existing : [];
  const seedById = new Map(seeded.map((item) => [item.id, item]));
  const retired = new Set(retiredIds);
  const kept = records
    .filter((item) => item && !retired.has(item.id))
    .map((item) => (seedById.has(item.id) && !item.userEdited ? seedById.get(item.id) : item));
  const seen = new Set(kept.map((item) => item.id));
  const missing = seeded.filter((item) => !seen.has(item.id));
  return missing.length ? [...kept, ...missing] : kept;
}
export function uid(prefix = "id") {
  return `${prefix}_${Math.random().toString(16).slice(2)}_${Date.now()}`;
}
export function clamp(n, min, max) {
  const x = Number.isFinite(n) ? n : 0;
  return Math.max(min, Math.min(max, x));
}
export function ensureArray(v) {
  return Array.isArray(v) ? v : [];
}
export function buildSearchUrl(base, query) {
  return `${base}${encodeURIComponent(query)}`;
}
export function roleKeywords(job) {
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
export function scoreSourcedCandidate(candidate, job) {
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
export function normalizeAts(evaluation) {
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
export function scoreFromInterview(interviews, totalLimit) {
  const answered = ensureArray(interviews).filter((x) => (x?.answer || "").trim().length > 0).length;
  const qLimit = Number(totalLimit);
  const denom = Number.isFinite(qLimit) && qLimit > 0
    ? qLimit
    : Math.max(1, ensureArray(interviews).length || 1);
  return clamp(Math.round((answered / denom) * 100), 0, 100);
}
export function detectLikelyAiAnswer(answer) {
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
export function scoreInterviewAnswer(answer, feedback = "", question = "") {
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
export function safeInterviewScoreFromAnswers(interviews) {
  const qas = ensureArray(interviews);
  const total = qas.length;
  if (!total) return null;
  let scoreTotal = 0;
  for (const qa of qas) {
    scoreTotal += scoreInterviewAnswer(qa?.answer, qa?.feedback, qa?.question);
  }
  return clamp(Math.round(scoreTotal / total), 0, 100);
}
export function estimateQuestionTimeSec(question) {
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
export function formatSeconds(totalSeconds) {
  const safe = Math.max(0, Number(totalSeconds) || 0);
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}
export function questionLimitFromJob(job) {
  const q = Number(job?.questionCount);
  return Number.isFinite(q) && q > 0 ? q : 4;
}
export function computeFinalScore(resumeScore, interviewScore, job) {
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
export function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}
