import { useMemo } from "react";
import { computeFinalScore, questionLimitFromJob, safeInterviewScoreFromAnswers, scoreFromInterview } from "../../lib/core";

// Same ranking maths as the original dashboard.
export function rankApplications(applications, job) {
  if (!job) return [];
  return applications
    .filter((a) => a.jobId === job.id)
    .map((a) => {
      const computedInterviewScore = safeInterviewScoreFromAnswers(a.interviews) ?? scoreFromInterview(a.interviews, questionLimitFromJob(job));
      const computedFinalScore = computeFinalScore(a.resumeScore, computedInterviewScore, job);
      return { ...a, computedInterviewScore, computedFinalScore: computedFinalScore ?? a.finalScore ?? 0 };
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
  // Applications whose job was removed are not shown.
  return out.filter((a) => byId.has(a.jobId));
}
