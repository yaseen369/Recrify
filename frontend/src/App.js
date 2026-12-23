import React, { useCallback, useEffect, useMemo, useState } from "react";
import "./App.css";
import { ToastProvider } from "./components/Toasts";
import { LS_APPS_KEY, LS_JOBS_KEY, LS_SOURCED_KEY, SS_HR_SESSION_KEY, isValidHrLogin } from "./lib/config";
import { loadJson, mergeSeedRecords, saveJson } from "./lib/core";
import { RETIRED_SEED_APP_IDS, SEEDED_APPLICATIONS, SEEDED_JOBS } from "./seedData";
import { pingBackend } from "./lib/api";
import CareersPage from "./pages/CareersPage";
import JobPage from "./pages/JobPage";
import ApplyPage from "./pages/ApplyPage";
import HrLoginPage from "./pages/HrLoginPage";
import HrApp from "./pages/hr/HrApp";
import NotFound from "./pages/NotFound";
import { navigate, parseRoute } from "./lib/router";

export { isValidHrLogin, HR_USERNAME, HR_PASSWORD } from "./lib/config";
export { parseRoute, navigate } from "./lib/router";

function useHashRoute() {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const onChange = () => {
      setHash(window.location.hash);
      window.scrollTo?.(0, 0);
    };
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return useMemo(() => parseRoute(hash), [hash]);
}

function readHrSession() {
  try { return window.sessionStorage.getItem(SS_HR_SESSION_KEY) === "1"; } catch { return false; }
}

export default function App() {
  const route = useHashRoute();

  const [jobs, setJobs] = useState(() => mergeSeedRecords(loadJson(LS_JOBS_KEY, []), SEEDED_JOBS));
  const [applications, setApplications] = useState(() => mergeSeedRecords(loadJson(LS_APPS_KEY, []), SEEDED_APPLICATIONS, RETIRED_SEED_APP_IDS));
  const [sourcedCandidates, setSourcedCandidates] = useState(() => loadJson(LS_SOURCED_KEY, []));
  const [hrAuthed, setHrAuthed] = useState(readHrSession);

  useEffect(() => saveJson(LS_JOBS_KEY, jobs), [jobs]);
  useEffect(() => saveJson(LS_APPS_KEY, applications), [applications]);
  useEffect(() => saveJson(LS_SOURCED_KEY, sourcedCandidates), [sourcedCandidates]);

  // Wake the server early (free hosting sleeps when idle) so the first upload is quicker.
  useEffect(() => { pingBackend(); }, []);

  useEffect(() => {
    try {
      if (hrAuthed) window.sessionStorage.setItem(SS_HR_SESSION_KEY, "1");
      else window.sessionStorage.removeItem(SS_HR_SESSION_KEY);
    } catch {}
  }, [hrAuthed]);

  const signIn = useCallback((username, password) => {
    if (!isValidHrLogin(username, password)) return false;
    setHrAuthed(true);
    return true;
  }, []);

  const signOut = useCallback(() => {
    setHrAuthed(false);
    navigate("/");
  }, []);

  // One application per email per job; a new attempt replaces the old one.
  const submitApplication = useCallback((record) => {
    setApplications((prev) => {
      const next = [...prev];
      const email = (record.candidateEmail || "").toLowerCase();
      const idx = next.findIndex((a) => a.jobId === record.jobId && (a.candidateEmail || "").toLowerCase() === email);
      if (idx >= 0) next[idx] = { ...record, id: next[idx].id, userEdited: true };
      else next.unshift(record);
      return next;
    });
  }, []);

  const store = {
    jobs, setJobs,
    applications, setApplications,
    sourcedCandidates, setSourcedCandidates,
    submitApplication,
  };

  let page;
  if (route.name === "careers") page = <CareersPage jobs={jobs} />;
  else if (route.name === "job") page = <JobPage job={jobs.find((j) => j.id === route.jobId)} />;
  else if (route.name === "apply") page = <ApplyPage job={jobs.find((j) => j.id === route.jobId)} onSubmit={submitApplication} />;
  else if (route.name === "hr-login") page = <HrLoginPage authed={hrAuthed} onSignIn={signIn} />;
  else if (route.name === "hr") {
    page = hrAuthed
      ? <HrApp route={route} store={store} onSignOut={signOut} />
      : <HrLoginPage authed={false} onSignIn={signIn} />;
  } else page = <NotFound />;

  return <ToastProvider>{page}</ToastProvider>;
}
