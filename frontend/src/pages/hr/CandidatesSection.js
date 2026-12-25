import React, { useMemo, useState } from "react";
import { FiAlertTriangle, FiColumns, FiDownload, FiFileText, FiGrid, FiList, FiSearch, FiTrash2, FiUploadCloud, FiUsers } from "react-icons/fi";
import { ConfirmDialog, EmptyState, ScoreBar, StatusBadge, TierBadge } from "../../components/ui";
import { useToast } from "../../components/Toasts";
import { downloadDocument } from "../../lib/api";
import { ensureArray } from "../../lib/core";
import { downloadCsv } from "../../lib/csv";
import { STAGES, formatDate, initials, questionsFor, realEmail, stageLabel } from "../../lib/jobs";
import { useMoveStage } from "./stages";
import { t, useI18n } from "../../lib/i18n";
import BulkUpload from "./BulkUpload";
import { useRanking } from "./useRanking";
import CandidateDrawer from "./CandidateDrawer";
import JobPicker from "./JobPicker";

export function rankingReportBody(job, ranked) {
  return {
    job_title: job.title,
    job_description: job.requirements,
    generated_at: new Date().toISOString(),
    applicants: ranked.map((a, idx) => ({
      rank: idx + 1,
      candidate_name: a.candidateName,
      candidate_email: realEmail(a),
      final_score: a.computedFinalScore ?? a.finalScore ?? 0,
      resume_score: a.resumeScore ?? 0,
      interview_score: a.computedInterviewScore ?? a.interviewScore ?? 0,
      qualification_assessment: a.ats?.summary || a.ats?.qualification_assessment || "",
      strengths: ensureArray(a.ats?.strengths),
      weaknesses: ensureArray(a.ats?.weaknesses),
      interview_summary: a.interviewSummary || "",
      applied_at: a.createdAt || a.completedAt || "",
      completed_at: a.completedAt || "",
    })),
  };
}

const STATUS_FILTERS = ["all", ...STAGES];

// One row per candidate, for Excel and CSV.
export function rankingSheet(job, list) {
  const headers = [t("Rank"), t("Name"), t("Email"), t("Phone"), t("Stage"), t("Final score"), t("Resume"), t("Interview"),
    t("Requirements met"), t("Missing must-haves"), t("Strengths"), t("Gaps"), t("Questions to ask"), t("Source"), t("Applied"), t("Notes")];
  const rows = list.map((a) => {
    const reqs = ensureArray(a.ats?.requirements);
    const met = reqs.filter((r) => r.met === "yes").length;
    return [
      a.rank, a.candidateName, realEmail(a), a.candidatePhone || "", stageLabel(a.status || "new"),
      a.computedFinalScore, Math.round(a.resumeScore ?? 0), a.cvOnly ? t("Not yet") : a.computedInterviewScore,
      reqs.length ? `${met}/${reqs.length}` : "", ensureArray(a.ats?.must_have_missing).join("; "),
      ensureArray(a.ats?.strengths).join("; "), ensureArray(a.ats?.weaknesses).join("; "), questionsFor(a).join(" | "),
      a.cvOnly ? t("Uploaded CV") : t("Applied with interview"), formatDate(a.completedAt || a.createdAt), a.notes || "",
    ];
  });
  return { headers, rows };
}

const BULK_LIMIT = { company: 100, demo: 10 };

export default function CandidatesSection({ ws, job, onSelectJob }) {
  const { jobs, applications, actions } = ws;
  const toast = useToast();
  const ranked = useRanking(applications, job);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [topN, setTopN] = useState("all");
  const [openId, setOpenId] = useState(null);
  const [downloading, setDownloading] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [busy, setBusy] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [view, setView] = useState(() => { try { return localStorage.getItem("recrify.candidatesView") || "list"; } catch { return "list"; } });
  const [dragId, setDragId] = useState(null);
  const [dropOn, setDropOn] = useState("");
  const { move, moving } = useMoveStage(ws);
  const { lang } = useI18n();
  function pickView(v) {
    setView(v);
    try { localStorage.setItem("recrify.candidatesView", v); } catch { /* private mode */ }
  }

  const counts = useMemo(() => {
    const c = {};
    for (const a of applications) c[a.jobId] = (c[a.jobId] || 0) + 1;
    return c;
  }, [applications]);

  const statusCounts = useMemo(() => {
    const c = { all: ranked.length };
    for (const s of STAGES) c[s] = 0;
    for (const a of ranked) c[a.status || "new"] = (c[a.status || "new"] || 0) + 1;
    return c;
  }, [ranked]);

  const withRank = useMemo(() => ranked.map((a, i) => ({ ...a, rank: i + 1 })), [ranked]);
  const filtered = status === "all" ? withRank : withRank.filter((a) => (a.status || "new") === status);
  const shortlist = topN === "all" ? filtered : filtered.slice(0, Number(topN));
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return shortlist.filter((a) => !q || `${a.candidateName} ${a.candidateEmail} ${a.candidatePhone || ""}`.toLowerCase().includes(q));
  }, [shortlist, query]);
  const open = withRank.find((a) => a.id === openId) || null;

  if (!job) {
    return <EmptyState icon={<FiUsers />} title={t("No roles yet")}>{t("Create a role first. Its applicants will appear here, ranked by score.")}</EmptyState>;
  }

  async function downloadRanking() {
    setDownloading(true);
    try {
      const name = await downloadDocument("/generate_ranking_report", rankingReportBody(job, shortlist), "ranked_applicants_report.docx");
      toast.success(t("Saved {name}", { name }), { title: t("Shortlist report downloaded") });
    } catch (e) {
      toast.error(e.message, { title: t("Download failed") });
    } finally {
      setDownloading(false);
    }
  }

  const safeTitle = job.title.replace(/[\\/:*?"<>|]+/g, " ").trim() || "candidates";

  function exportCsv() {
    const { headers, rows } = rankingSheet(job, shortlist);
    downloadCsv(`${safeTitle} - candidates.csv`, [headers, ...rows]);
  }

  async function exportXlsx() {
    setExporting(true);
    try {
      const { headers, rows } = rankingSheet(job, shortlist);
      const name = await downloadDocument("/generate_ranking_xlsx", { job_title: job.title, language: lang, headers, rows }, `${safeTitle} - candidates.xlsx`);
      toast.success(t("Saved {name}", { name }), { title: t("Excel file downloaded") });
    } catch (e) {
      toast.error(e.message, { title: t("Download failed") });
    } finally {
      setExporting(false);
    }
  }

  async function clearForJob() {
    setBusy(true);
    try {
      await actions.deleteApplicationsForJob(job.id);
      setConfirmClear(false);
      toast.success(t("All candidates for {title} were removed.", { title: job.title }));
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  }

  const statusLabel = (s) => (s === "all" ? t("All") : stageLabel(s));

  return (
    <div className="stack-lg">
      <div className="section-toolbar wrap">
        <JobPicker jobs={jobs} job={job} onSelect={onSelectJob} counts={counts} />
        <div className="toolbar-group">
          <div className="view-toggle" role="group" aria-label={t("View")}>
            <button type="button" className={`btn btn-sm ${view === "list" ? "btn-primary" : "btn-ghost"}`} aria-pressed={view === "list"} onClick={() => pickView("list")}><FiList /> {t("List")}</button>
            <button type="button" className={`btn btn-sm ${view === "board" ? "btn-primary" : "btn-ghost"}`} aria-pressed={view === "board"} onClick={() => pickView("board")}><FiColumns /> {t("Board")}</button>
          </div>
          <div className="search-input small-search">
            <FiSearch aria-hidden="true" />
            <input type="search" placeholder={t("Search candidates")} aria-label={t("Search candidates")} value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          <select className="input select-sm" aria-label={t("Shortlist size")} value={topN} onChange={(e) => setTopN(e.target.value)}>
            <option value="all">{t("All candidates")}</option>
            {[3, 5, 10, 15].map((n) => <option key={n} value={String(n)}>{t("Top {n}", { n })}</option>)}
          </select>
          <button className="btn btn-secondary" onClick={() => setBulkOpen(true)}>
            <FiUploadCloud /> {t("Upload CVs")}
          </button>
          <button className="btn btn-secondary" onClick={exportXlsx} disabled={!shortlist.length || exporting} title={t("An Excel file with scores, must-haves and questions")}>
            <FiGrid /> {exporting ? t("Preparing…") : t("Excel")}
          </button>
          <button className="btn btn-secondary" onClick={exportCsv} disabled={!shortlist.length} title={t("A CSV file that opens in Excel or Google Sheets")}>
            <FiFileText /> {t("CSV")}
          </button>
          <button className="btn btn-primary" onClick={downloadRanking} disabled={!shortlist.length || downloading}>
            <FiDownload /> {downloading ? t("Preparing…") : t("Download shortlist")}
          </button>
        </div>
      </div>

      {ranked.length > 0 && view === "list" && (
        <div className="filter-tabs" role="tablist" aria-label={t("Filter by decision")}>
          {STATUS_FILTERS.map((s) => (
            <button key={s} role="tab" aria-selected={status === s} className={`filter-tab ${status === s ? "is-active" : ""}`} onClick={() => setStatus(s)}>
              {statusLabel(s)} <span className="nav-count">{statusCounts[s] || 0}</span>
            </button>
          ))}
        </div>
      )}

      {ranked.length === 0 ? (
        <EmptyState icon={<FiUsers />} title={t("No applicants yet")} action={<button className="btn btn-primary" onClick={() => setBulkOpen(true)}><FiUploadCloud /> {t("Upload CVs")}</button>}>
          {t("Applicants for {title} appear here as soon as they finish their interview. Share the role's link, or upload CVs you already have.", { title: job.title })}
        </EmptyState>
      ) : view === "board" ? (
        <div className="stage-board" aria-label={t("Hiring board")}>
          {STAGES.map((stage) => {
            const q = query.trim().toLowerCase();
            const cards = withRank.filter((a) => (a.status || "new") === stage && (!q || `${a.candidateName} ${a.candidateEmail} ${a.candidatePhone || ""}`.toLowerCase().includes(q)));
            return (
              <section key={stage} className={`stage-col stage-col-${stage} ${dropOn === stage ? "is-drop" : ""}`} aria-label={stageLabel(stage)}
                onDragOver={(e) => { if (dragId || Array.from(e.dataTransfer?.types || []).includes("text/plain")) { e.preventDefault(); setDropOn(stage); } }}
                onDragLeave={() => setDropOn((d) => (d === stage ? "" : d))}
                onDrop={(e) => {
                  e.preventDefault();
                  let id = dragId;
                  try { id = id || e.dataTransfer.getData("text/plain"); } catch { /* old browsers */ }
                  const app = withRank.find((a) => a.id === id);
                  setDragId(null); setDropOn("");
                  if (app) move(app, stage);
                }}>
                <h3 className="stage-col-head">{stageLabel(stage)} <span className="nav-count">{cards.length}</span></h3>
                <div className="stage-cards">
                  {cards.length === 0 && <p className="muted small stage-empty">{t("No one here yet")}</p>}
                  {cards.map((a) => (
                    <article key={a.id} className={`stage-card ${moving === a.id ? "is-moving" : ""}`} draggable onDragStart={(e) => { setDragId(a.id); e.dataTransfer.effectAllowed = "move"; try { e.dataTransfer.setData("text/plain", a.id); } catch { /* old browsers */ } }} onDragEnd={() => { setDragId(null); setDropOn(""); }}>
                      <button type="button" className="stage-card-open" onClick={() => setOpenId(a.id)} aria-label={t("Open {name}", { name: a.candidateName })}>
                        <span className="avatar avatar-sm" aria-hidden="true">{initials(a.candidateName)}</span>
                        <span className="stage-card-text">
                          <strong dir="auto">{a.candidateName}</strong>
                          <span className="muted small">{t("#{n} · score {s}", { n: a.rank, s: a.computedFinalScore ?? 0 })}{a.cvOnly ? ` · ${t("CV only")}` : ""}</span>
                        </span>
                      </button>
                      <label className="visually-hidden" htmlFor={`stage-${a.id}`}>{t("Move {name} to", { name: a.candidateName })}</label>
                      <select id={`stage-${a.id}`} className="input select-sm stage-select" value={a.status || "new"} onChange={(e) => move(a, e.target.value)} disabled={moving === a.id}>
                        {STAGES.map((s2) => <option key={s2} value={s2}>{stageLabel(s2)}</option>)}
                      </select>
                    </article>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      ) : visible.length === 0 ? (
        <EmptyState icon={<FiSearch />} title={t("No candidates match")} action={<button className="btn btn-ghost" onClick={() => { setQuery(""); setStatus("all"); }}>{t("Show all")}</button>} />
      ) : (
        <div className="table-wrap">
          <table className="table table-hover">
            <thead>
              <tr>
                <th className="col-rank">#</th>
                <th>{t("Candidate")}</th>
                <th className="col-score">{t("Final score")}</th>
                <th className="hide-mobile">{t("Resume")}</th>
                <th className="hide-mobile">{t("Interview")}</th>
                <th className="hide-tablet">{t("Applied")}</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((a) => (
                <tr key={a.id} onClick={() => setOpenId(a.id)} tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter") setOpenId(a.id); }} aria-label={t("Open {name}", { name: a.candidateName })}>
                  <td className="col-rank"><span className={`rank rank-${a.rank <= 3 ? a.rank : "n"}`}>{a.rank}</span></td>
                  <td>
                    <div className="person-cell">
                      <span className="avatar avatar-sm" aria-hidden="true">{initials(a.candidateName)}</span>
                      <div>
                        <strong dir="auto">{a.candidateName}</strong> {a.status && a.status !== "new" && <StatusBadge status={a.status} />}
                        {a.cvOnly && <span className="chip chip-weight">{t("CV only")}</span>}
                        {ensureArray(a.ats?.must_have_missing).length > 0 && <span className="chip chip-must" title={ensureArray(a.ats?.must_have_missing).join(", ")}><FiAlertTriangle aria-hidden="true" /> {t("Missing must-have")}</span>}
                        <div className="muted small ltr-inline">{realEmail(a) || "—"}</div>
                      </div>
                    </div>
                  </td>
                  <td className="col-score">
                    <ScoreBar score={a.computedFinalScore} />
                    <TierBadge score={a.computedFinalScore} />
                  </td>
                  <td className="hide-mobile">{Math.round(a.resumeScore ?? 0)}</td>
                  <td className="hide-mobile">{a.cvOnly ? <span className="muted">—</span> : Math.round(a.computedInterviewScore ?? 0)}</td>
                  <td className="hide-tablet muted small">{formatDate(a.completedAt || a.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {ranked.length > 0 && (
        <div className="danger-zone">
          <button className="btn btn-ghost danger-text btn-sm" onClick={() => setConfirmClear(true)}><FiTrash2 /> {t("Remove all candidates for this role")}</button>
        </div>
      )}

      <BulkUpload open={bulkOpen} onClose={() => setBulkOpen(false)} job={job} scoreCv={ws.actions.scoreCv}
        limit={ws.kind === "company" ? BULK_LIMIT.company : BULK_LIMIT.demo} demo={ws.kind !== "company"} />

      <CandidateDrawer key={open?.id || "none"} application={open} job={job} rank={open?.rank} onClose={() => setOpenId(null)} ws={ws} />

      <ConfirmDialog
        open={confirmClear}
        busy={busy}
        title={t("Remove all candidates?")}
        message={t("All {n} applications for {title} will be deleted. This can't be undone.", { n: ranked.length, title: job.title })}
        confirmLabel={t("Remove all")}
        onConfirm={clearForJob}
        onCancel={() => setConfirmClear(false)}
      />
    </div>
  );
}
