import { useMemo } from "react";
import { clamp, computeFinalScore, ensureArray, questionLimitFromJob, safeInterviewScoreFromAnswers, scoreFromInterview } from "../../lib/core";

// Interview score: the average of the AI's score for each answer when every answer has one,
// otherwise the older estimate (used by the sample data and older applications).
export function interviewScoreOf(app, job) {
  const qas = ensureArray(app.interviews);
  if (qas.length && qas.every((q) => q && q.score !== undefined && q.score !== null && Number.isFinite(Number(q.score)))) {
    return clamp(Math.round(qas.reduce((s, q) => s + Number(q.score), 0) / qas.length), 0, 100);
  }
  return safeInterviewScoreFromAnswers(qas) ?? scoreFromInterview(qas, questionLimitFromJob(job));
}

export function isCvOnly(app) {
  return app?.ats?.source === "upload" && ensureArray(app.interviews).length === 0;
}

export function rankApplications(applications, job) {
  if (!job) return [];
  return applications
    .filter((a) => a.jobId === job.id)
    .map((a) => {
      // A CV added by the company has no interview yet: it's ranked on its resume score alone.
      if (isCvOnly(a)) return { ...a, status: a.status || "new", cvOnly: true, computedInterviewScore: 0, computedFinalScore: clamp(Math.round(Number(a.resumeScore) || 0), 0, 100) };
      const computedInterviewScore = interviewScoreOf(a, job);
      const computedFinalScore = computeFinalScore(a.resumeScore, computedInterviewScore, { weightResume: job.weightResume, weightInterview: 1 - job.weightResume });
      return { ...a, status: a.status || "new", computedInterviewScore, computedFinalScore: computedFinalScore ?? a.finalScore ?? 0 };
    })
    .sort((a, b) => (b.computedFinalScore || 0) - (a.computedFinalScore || 0));
}

export function useRanking(applications, job) {
  return useMemo(() => rankApplications(applications, job), [applications, job]);
}

export function rankAll(applications, jobs) {
  const byId = new Map(jobs.map((j) => [j.id, j]));
  const out = [];
  for (const job of jobs) out.push(...rankApplications(applications, job).map((a, i) => ({ ...a, rank: i + 1, job })));
  return out.filter((a) => byId.has(a.jobId));
}
