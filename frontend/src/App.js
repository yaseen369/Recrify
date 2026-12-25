import React, { useCallback, useEffect, useMemo, useState } from "react";
import "./App.css";
import { ToastProvider } from "./components/Toasts";
import { Spinner } from "./components/ui";
import { PublicLayout } from "./components/SiteLayout";
import { pingBackend, publicApi } from "./lib/api";
import { I18nProvider, t, useI18n } from "./lib/i18n";
import { navigate, parseRoute, notePage } from "./lib/router";
import { DEMO_COMPANY, readSession, useCompanyWorkspace, useDemoStore, writeSession } from "./lib/workspace";
import JobBoardPage from "./pages/JobBoardPage";
import LandingPage from "./pages/LandingPage";
import CareersPage from "./pages/CareersPage";
import JobPage from "./pages/JobPage";
import ApplyPage from "./pages/ApplyPage";
import StatusPage from "./pages/StatusPage";
import InfoPage from "./pages/InfoPage";
import ContactPage from "./pages/ContactPage";
import AdminPage from "./pages/AdminPage";
import WelcomePage from "./pages/WelcomePage";
import { ForgotPasswordPage, JoinTeamPage, LoginPage, ResetPasswordPage, SignupPage, VerifyEmailPage } from "./pages/AuthPages";
import HrApp from "./pages/hr/HrApp";
import NotFound from "./pages/NotFound";

export { parseRoute, navigate } from "./lib/router";

function useHashRoute() {
  const [hash, setHash] = useState(() => { notePage(window.location.hash); return window.location.hash; });
  useEffect(() => {
    const onChange = () => {
      notePage(window.location.hash);
      setHash(window.location.hash);
      window.scrollTo?.(0, 0);
    };
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return useMemo(() => parseRoute(hash), [hash]);
}

// A company's public careers page data, loaded from the server.
function usePublicCompany(slug) {
  const [state, setState] = useState({ slug: "", loading: false, error: null, company: null, jobs: [] });
  const load = useCallback(() => {
    if (!slug || slug === "demo") return undefined;
    let alive = true;
    setState({ slug, loading: true, error: null, company: null, jobs: [] });
    publicApi.company(slug)
      .then((data) => { if (alive) setState({ slug, loading: false, error: null, company: data.company, jobs: data.jobs || [] }); })
      .catch((e) => { if (alive) setState({ slug, loading: false, error: e, company: null, jobs: [] }); });
    return () => { alive = false; };
  }, [slug]);
  useEffect(() => load(), [load]);
  return { ...state, loading: state.loading || (slug && slug !== "demo" && state.slug !== slug), reload: load };
}

function CareersLoading() {
  return (
    <PublicLayout variant="product" minimalHeader>
      <div className="container narrow section center-block"><Spinner size={28} label={t("Loading…")} /></div>
    </PublicLayout>
  );
}

function Routes() {
  useI18n(); // re-render everything when the language changes
  const route = useHashRoute();
  const demo = useDemoStore();
  const [session, setSessionState] = useState(readSession);
  const [notice, setNotice] = useState("");

  const setSession = useCallback((s) => {
    writeSession(s);
    setSessionState(s);
  }, []);

  const signOut = useCallback((reason) => {
    setSession(null);
    if (reason === "expired") {
      setNotice(t("You were signed out. Please sign in again."));
      navigate("/login");
    } else if (reason === "switch") {
      setNotice(t("You're signed out. Sign in with another account."));
      navigate("/login");
    } else if (reason === "deleted") {
      setNotice(t("Your company account and all its data were deleted."));
      navigate("/login");
    } else {
      setNotice("");
      navigate("/");
    }
  }, [setSession]);

  // The Sign out button in the site's top bar (outside the workspace) asks for this.
  useEffect(() => {
    const onSignOutEvent = () => signOut();
    window.addEventListener("recrify:signout", onSignOutEvent);
    return () => window.removeEventListener("recrify:signout", onSignOutEvent);
  }, [signOut]);

  const companyWs = useCompanyWorkspace(session?.kind === "company" ? session : null, signOut);

  // Keep the saved session's company details current (name changes and so on).
  useEffect(() => {
    if (session?.kind === "company" && companyWs.company && companyWs.company !== session.company) {
      const same = JSON.stringify(companyWs.company) === JSON.stringify(session.company);
      if (!same) setSession({ ...session, company: companyWs.company });
    }
  }, [companyWs.company, session, setSession]);

  // Fetch the latest applicants whenever the recruiter comes back to the workspace.
  const inWorkspace = route.name === "hr";
  const refreshWs = companyWs.refresh;
  useEffect(() => {
    if (inWorkspace && session?.kind === "company") refreshWs();
  }, [inWorkspace, route.section, session?.kind, refreshWs]);

  // Wake the server early (free hosting sleeps when idle) so the first upload is quicker.
  useEffect(() => { pingBackend(); }, []);

  const demoCompany = { ...DEMO_COMPANY, name: t("Recrify Demo Company") };
  const demoWs = {
    kind: "demo",
    company: demoCompany,
    jobs: demo.jobs,
    applications: demo.applications,
    sourced: demo.sourced,
    loading: false,
    error: null,
    reload: () => {},
    actions: { ...demo.actions, updateCompany: async () => demoCompany },
  };
  const ws = session?.kind === "company" ? { kind: "company", ...companyWs } : demoWs;

  const tryDemo = useCallback(() => {
    setSession({ kind: "demo" });
    navigate("/hr");
  }, [setSession]);

  const signedIn = useCallback((s, path) => {
    setNotice("");
    setSession(s);
    navigate(path || "/hr");
  }, [setSession]);

  const publicSlug = ["careers", "job", "apply"].includes(route.name) ? route.slug : "";
  const pub = usePublicCompany(publicSlug);

  // Signed in to a company: login and signup go straight to the workspace.
  // In the demo, they open as usual, so "Create your company account" works; signing up or in
  // replaces the demo session, and Back returns to the demo.
  useEffect(() => {
    if ((route.name === "login" || route.name === "signup") && session?.kind === "company") navigate("/hr");
  }, [route.name, session]);

  if (route.name === "home") return <LandingPage onTryDemo={tryDemo} demoJobs={demo.jobs} />;
  if (route.name === "board") return <JobBoardPage demoJobs={demo.jobs} />;
  if (route.name === "signup") return <SignupPage onSignedIn={signedIn} onTryDemo={tryDemo} />;
  if (route.name === "login") return <LoginPage onSignedIn={signedIn} onTryDemo={tryDemo} notice={notice} />;
  if (route.name === "forgot") return <ForgotPasswordPage />;
  if (route.name === "reset") return <ResetPasswordPage token={route.token} onSignedIn={signedIn} />;
  if (route.name === "verify") return <VerifyEmailPage token={route.token} signedIn={session?.kind === "company"} />;
  if (route.name === "join") return <JoinTeamPage token={route.token} onSignedIn={signedIn} />;
  if (route.name === "info") return <InfoPage name={route.page} />;
  if (route.name === "contact") return <ContactPage kind={route.kind} companySlug={route.company} reference={route.ref} demoCompanyName={demoCompany.name} />;
  if (route.name === "admin") return <AdminPage />;
  if (route.name === "status") return <StatusPage code={route.code} demo={{ applications: demo.applications, jobs: demo.jobs }} />;

  if (publicSlug) {
    let company;
    let jobs;
    if (publicSlug === "demo") {
      company = demoCompany;
      jobs = demo.jobs.filter((j) => j.status !== "closed");
    } else {
      if (pub.loading) return <CareersLoading />;
      if (pub.error || !pub.company) {
        return <NotFound title={pub.error?.status === 404 ? t("This careers page doesn't exist") : t("This careers page couldn't be loaded")} message={pub.error?.status === 404 ? t("Check the link, or ask the company for their current careers page.") : pub.error?.message} />;
      }
      company = pub.company;
      jobs = pub.jobs;
    }
    const job = route.jobId ? jobs.find((j) => j.id === route.jobId) : null;
    if (route.name === "careers") return <CareersPage company={company} jobs={jobs} />;
    if (route.name === "job") return <JobPage company={company} job={job} />;
    return <ApplyPage key={`${company.slug}/${route.jobId}`} company={company} job={job} onSubmitDemo={demo.submitApplication} />;
  }

  if (route.name === "welcome") {
    if (session?.kind !== "company") return <LoginPage onSignedIn={signedIn} onTryDemo={tryDemo} notice={notice} />;
    if (companyWs.loading && !companyWs.company) return <CareersLoading />;
    return <WelcomePage ws={companyWs} company={companyWs.company || session.company} />;
  }

  if (route.name === "hr") {
    if (!session) return <LoginPage onSignedIn={signedIn} onTryDemo={tryDemo} notice={notice} />;
    return <HrApp route={route} ws={ws} session={session} onSessionChange={setSession} onSignOut={signOut} />;
  }

  return <NotFound />;
}

export default function App() {
  return (
    <I18nProvider>
      <ToastProvider>
        <Routes />
      </ToastProvider>
    </I18nProvider>
  );
}
