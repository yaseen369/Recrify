// Where the hiring workspace keeps its data.
//  - demo:    sample company kept in this browser only (no account needed)
//  - company: a real company account; data lives on the server, on every device
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LS_APPS_KEY, LS_JOBS_KEY, LS_SOURCED_KEY } from "./config";
import { loadJson, mergeSeedRecords, saveJson, uid } from "./core";
import { accountApi, addCvToRole, uploadResume } from "./api";
import { t } from "./i18n";
import { RETIRED_SEED_APP_IDS, SEEDED_APPLICATIONS, SEEDED_JOBS } from "../seedData";

const LS_SESSION = "recrify_session_v1";
const SS_DEMO = "recrify_demo_session";

export const DEMO_COMPANY = { id: "demo", name: "Recrify Demo Company", slug: "demo", about: "", website: "", defaultLanguage: "en-US" };

export function readSession() {
  try {
    const raw = window.localStorage.getItem(LS_SESSION);
    const s = raw ? JSON.parse(raw) : null;
    if (s && s.kind === "company" && typeof s.token === "string") return s;
  } catch {}
  try {
    if (window.sessionStorage.getItem(SS_DEMO) === "1") return { kind: "demo" };
  } catch {}
  return null;
}

export function writeSession(session) {
  try {
    if (session?.kind === "company") window.localStorage.setItem(LS_SESSION, JSON.stringify(session));
    else window.localStorage.removeItem(LS_SESSION);
  } catch {}
  try {
    if (session?.kind === "demo") window.sessionStorage.setItem(SS_DEMO, "1");
    else window.sessionStorage.removeItem(SS_DEMO);
  } catch {}
}

// ---------- demo: browser-only sample company ----------
export function useDemoStore() {
  const [jobs, setJobs] = useState(() => mergeSeedRecords(loadJson(LS_JOBS_KEY, []), SEEDED_JOBS));
  const [applications, setApplications] = useState(() => mergeSeedRecords(loadJson(LS_APPS_KEY, []), SEEDED_APPLICATIONS, RETIRED_SEED_APP_IDS));
  const [sourced, setSourced] = useState(() => loadJson(LS_SOURCED_KEY, []));

  useEffect(() => saveJson(LS_JOBS_KEY, jobs), [jobs]);
  useEffect(() => saveJson(LS_APPS_KEY, applications), [applications]);
  const appsRef = useRef(applications);
  useEffect(() => { appsRef.current = applications; }, [applications]);
  useEffect(() => saveJson(LS_SOURCED_KEY, sourced), [sourced]);

  // One application per email per job; a new attempt replaces the old one.
  const submitApplication = useCallback((record) => {
    const publicCode = `demo${Math.random().toString(36).slice(2, 10)}`;
    const full = { status: "new", notes: "", publicCode, ...record };
    setApplications((prev) => {
      const next = [...prev];
      const email = (full.candidateEmail || "").toLowerCase();
      const idx = next.findIndex((a) => a.jobId === full.jobId && (a.candidateEmail || "").toLowerCase() === email);
      if (idx >= 0) next[idx] = { ...full, id: next[idx].id, userEdited: true };
      else next.unshift(full);
      return next;
    });
    return full;
  }, []);

  const actions = useMemo(() => ({
    async createJob(fields) {
      const now = new Date().toISOString();
      const job = { id: uid("job"), status: "open", createdAt: now, updatedAt: now, ...fields, weightInterview: 1 - fields.weightResume, userEdited: true };
      setJobs((prev) => [job, ...prev]);
      return job;
    },
    async updateJob(id, patch) {
      setJobs((prev) => prev.map((j) => (j.id === id ? {
        ...j, ...patch,
        ...(patch.weightResume !== undefined ? { weightInterview: 1 - patch.weightResume } : {}),
        updatedAt: new Date().toISOString(), userEdited: true,
      } : j)));
    },
    // A CV added from the workspace (scored in this browser's demo, no interview yet).
    addApplication(record) {
      setApplications((prev) => [record, ...prev]);
      return record;
    },
    async scoreCv(job, file, language) {
      const data = await uploadResume({ file, job, language });
      const ev = data.evaluation || {};
      const text = data.extracted_resume_text || "";
      const { email, phone } = contactFromText(text);
      const now = new Date().toISOString();
      const record = {
        id: uid("app"), publicCode: `demo${Math.random().toString(36).slice(2, 10)}`, jobId: job.id,
        candidateName: ev.candidate_name || nameFromFile(file.name) || t("Candidate"), candidateEmail: email, candidatePhone: phone,
        language, resumeScore: ev.match_score || 0, interviewScore: 0, finalScore: ev.match_score || 0,
        ats: { ...ev, source: "upload", file_name: file.name }, resumeExtracted: text, interviews: [], interviewSummary: "",
        status: "new", notes: "", createdAt: now, completedAt: now, userEdited: true,
      };
      if (email && appsRef.current.some((a) => a.jobId === job.id && (a.candidateEmail || "").toLowerCase() === email)) {
        throw new Error(t("This person is already a candidate for this role."));
      }
      appsRef.current = [record, ...appsRef.current];
      setApplications((prev) => [record, ...prev]);
      return record;
    },
    async deleteJob(id) {
      setJobs((prev) => prev.filter((j) => j.id !== id));
      setApplications((prev) => prev.filter((a) => a.jobId !== id));
      setSourced((prev) => prev.filter((c) => c.jobId !== id));
    },
    async updateApplication(id, patch) {
      setApplications((prev) => prev.map((a) => (a.id === id ? { ...a, ...patch, updatedAt: new Date().toISOString(), userEdited: true } : a)));
    },
    async deleteApplication(id) {
      setApplications((prev) => prev.filter((a) => a.id !== id));
    },
    async deleteApplicationsForJob(jobId) {
      setApplications((prev) => prev.filter((a) => a.jobId !== jobId));
    },
    async addSourced(jobId, data) {
      const record = { id: uid("src"), jobId, createdAt: new Date().toISOString(), ...data };
      setSourced((prev) => [record, ...prev]);
      return record;
    },
    async updateSourced(id, patch) {
      setSourced((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
    },
    async deleteSourced(id) {
      setSourced((prev) => prev.filter((c) => c.id !== id));
    },
    // Back to the sample roles and applicants only; anything added or changed in this browser goes.
    async resetDemo() {
      setJobs(SEEDED_JOBS);
      setApplications(SEEDED_APPLICATIONS);
      setSourced([]);
    },
  }), []);

  return { jobs, applications, sourced, submitApplication, actions };
}

// ---------- company account: data on the server ----------
export function useCompanyWorkspace(session, onSignedOut) {
  const token = session?.token;
  const [state, setState] = useState({ loading: Boolean(token), error: null, company: session?.company || null, jobs: [], applications: [], sourced: [], team: [] });
  const signedOutRef = useRef(onSignedOut);
  useEffect(() => { signedOutRef.current = onSignedOut; }, [onSignedOut]);

  const handleError = useCallback((e) => {
    if (e?.status === 401) signedOutRef.current?.("expired");
    throw e;
  }, []);

  const reload = useCallback(async () => {
    if (!token) return;
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const data = await accountApi.workspace(token);
      setState({ loading: false, error: null, company: data.company, jobs: data.jobs || [], applications: data.applications || [], sourced: data.sourced || [], team: data.team || [] });
    } catch (e) {
      if (e?.status === 401) { signedOutRef.current?.("expired"); return; }
      setState((s) => ({ ...s, loading: false, error: e }));
    }
  }, [token]);

  useEffect(() => {
    if (!token) setState({ loading: false, error: null, company: null, jobs: [], applications: [], sourced: [], team: [] });
    else reload();
  }, [token, reload]);

  // Quiet refresh so new applicants show up without reloading the page.
  const refresh = useCallback(async () => {
    if (!token) return;
    try {
      const data = await accountApi.workspace(token);
      setState((s) => ({ ...s, loading: false, error: null, company: data.company, jobs: data.jobs || [], applications: data.applications || [], sourced: data.sourced || [], team: data.team || [] }));
    } catch (e) {
      if (e?.status === 401) signedOutRef.current?.("expired");
    }
  }, [token]);

  useEffect(() => {
    if (!token) return undefined;
    const onVisible = () => { if (document.visibilityState !== "hidden") refresh(); };
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    const timer = setInterval(() => { if (document.visibilityState !== "hidden") refresh(); }, 60000);
    return () => {
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(timer);
    };
  }, [token, refresh]);

  const actions = useMemo(() => ({
    async createJob(fields) {
      const { job } = await accountApi.createJob(token, fields).catch(handleError);
      setState((s) => ({ ...s, jobs: [job, ...s.jobs] }));
      return job;
    },
    async updateJob(id, patch) {
      const { job } = await accountApi.updateJob(token, id, patch).catch(handleError);
      setState((s) => ({ ...s, jobs: s.jobs.map((j) => (j.id === id ? job : j)) }));
      return job;
    },
    // A CV the server has just scored and saved for a role.
    addApplication(application) {
      setState((s) => ({ ...s, applications: [application, ...s.applications.filter((x) => x.id !== application.id)] }));
      return application;
    },
    async scoreCv(job, file, language) {
      const { application } = await addCvToRole({ token, jobId: job.id, file, language }).catch(handleError);
      setState((s) => ({ ...s, applications: [application, ...s.applications.filter((x) => x.id !== application.id)] }));
      return application;
    },
    async deleteJob(id) {
      await accountApi.deleteJob(token, id).catch(handleError);
      setState((s) => ({
        ...s,
        jobs: s.jobs.filter((j) => j.id !== id),
        applications: s.applications.filter((a) => a.jobId !== id),
        sourced: s.sourced.filter((c) => c.jobId !== id),
      }));
    },
    async updateApplication(id, patch) {
      // Show the change at once; put it back if the server refuses.
      let before = null;
      setState((s) => ({ ...s, applications: s.applications.map((a) => { if (a.id !== id) return a; before = a; return { ...a, ...patch }; }) }));
      try {
        const { application, emailed } = await accountApi.updateApplication(token, id, patch);
        setState((s) => ({ ...s, applications: s.applications.map((a) => (a.id === id ? application : a)) }));
        return { ...application, emailed: Boolean(emailed) };
      } catch (e) {
        if (before) setState((s) => ({ ...s, applications: s.applications.map((a) => (a.id === id ? before : a)) }));
        return handleError(e);
      }
    },
    async deleteApplication(id) {
      await accountApi.deleteApplication(token, id).catch(handleError);
      setState((s) => ({ ...s, applications: s.applications.filter((a) => a.id !== id) }));
    },
    async deleteApplicationsForJob(jobId) {
      await accountApi.deleteJobApplications(token, jobId).catch(handleError);
      setState((s) => ({ ...s, applications: s.applications.filter((a) => a.jobId !== jobId) }));
    },
    async addSourced(jobId, data) {
      const { candidate } = await accountApi.addSourced(token, { jobId, data }).catch(handleError);
      setState((s) => ({ ...s, sourced: [candidate, ...s.sourced] }));
      return candidate;
    },
    async updateSourced(id, patch) {
      setState((s) => ({ ...s, sourced: s.sourced.map((c) => (c.id === id ? { ...c, ...patch } : c)) }));
      const { candidate } = await accountApi.updateSourced(token, id, { data: patch }).catch(handleError);
      setState((s) => ({ ...s, sourced: s.sourced.map((c) => (c.id === id ? candidate : c)) }));
    },
    async deleteSourced(id) {
      await accountApi.deleteSourced(token, id).catch(handleError);
      setState((s) => ({ ...s, sourced: s.sourced.filter((c) => c.id !== id) }));
    },
    async updateCompany(patch) {
      const { company } = await accountApi.updateCompany(token, patch).catch(handleError);
      setState((s) => ({ ...s, company }));
      return company;
    },
    async resendVerification() {
      const res = await accountApi.resendVerification(token).catch(handleError);
      if (res.verified) setState((s) => ({ ...s, company: s.company ? { ...s.company, emailVerified: true } : s.company }));
      return res;
    },
    async invite(email, language) {
      const res = await accountApi.invite(token, { email, language }).catch(handleError);
      return res;
    },
    async removeMember(id) {
      await accountApi.removeMember(token, id).catch(handleError);
      setState((s) => ({ ...s, team: (s.team || []).filter((m) => m.id !== id) }));
    },
    async draftJob(notes, language) {
      return accountApi.draftJob(token, { notes, language }).catch(handleError);
    },
  }), [token, handleError]);

  return { ...state, reload, refresh, actions };
}

// Careers link people can share, e.g. https://recrify.pages.dev/#/c/nile-tech
export function careersUrl(slug, jobId) {
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}#/c/${encodeURIComponent(slug)}${jobId ? `/jobs/${encodeURIComponent(jobId)}` : ""}`;
}

// Contact details and a name for a CV added without an application form.
export function contactFromText(text) {
  const email = ((String(text || "").match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/) || [""])[0]).replace(/\.$/, "").toLowerCase();
  let phone = "";
  for (const m of String(text || "").matchAll(/(?:\+|00)?\d[\d \t\-().]{7,18}\d/g)) {
    const digits = m[0].replace(/\D/g, "");
    if (digits.length >= 8 && digits.length <= 15 && !/^(19|20)\d{2}(19|20)\d{2}$/.test(digits)) { phone = m[0].replace(/\s+/g, " ").trim(); break; }
  }
  return { email, phone };
}

export function nameFromFile(name) {
  const stem = String(name || "").replace(/\.[^.]+$/, "").replace(/\b(cv|resume|curriculum vitae)\b/gi, " ").replace(/[_\-.]+/g, " ");
  return stem.split(/\s+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join(" ").slice(0, 120);
}

// A role link for social sharing. On the hosted site, /j/<company>/<role> answers link-preview bots with the
// role's title and company (a Cloudflare Pages Function), then sends people on to the role page.
export function shareUrl(slug, jobId) {
  const host = window.location.hostname || "";
  if (!jobId || !/\.pages\.dev$|^recrify\./i.test(host)) return careersUrl(slug, jobId);
  return `${window.location.origin}/j/${encodeURIComponent(slug)}/${encodeURIComponent(jobId)}`;
}
