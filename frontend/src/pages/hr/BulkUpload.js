import React, { useRef, useState } from "react";
import { FiAlertCircle, FiCheckCircle, FiClock, FiRefreshCw, FiUploadCloud } from "react-icons/fi";
import { Modal, Spinner } from "../../components/ui";
import { interviewLangFor, t, useI18n } from "../../lib/i18n";

export const ACCEPT = ".pdf,.docx,.txt,.png,.jpg,.jpeg,.webp";
const OK_EXT = /\.(pdf|docx|txt|png|jpe?g|webp)$/i;
const MAX_MB = 5;
// A few CVs are scored at the same time, so a big batch neither times out nor overloads the AI.
export const GROUP_SIZE = 3;
const RETRY_STATUS = new Set([0, 429, 500, 502, 503, 504]);
// How long to wait before trying a CV again when the server is busy (tests shorten it).
export const retrySettings = { delays: [3000, 8000] };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Runs `work` over the items, `size` at a time, in order of the list.
export async function inGroups(items, size, work) {
  let next = 0;
  async function lane() {
    while (next < items.length) {
      const i = next;
      next += 1;
      await work(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, lane));
}

export default function BulkUpload({ open, onClose, job, scoreCv, limit, demo }) {
  const { lang } = useI18n();
  const [rows, setRows] = useState([]);
  const [running, setRunning] = useState(false);
  const [note, setNote] = useState("");
  const inputRef = useRef(null);

  function pick(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    const room = Math.max(0, limit - rows.length);
    const added = files.slice(0, room).map((file, i) => {
      let error = "";
      if (!OK_EXT.test(file.name)) error = t("Use PDF, Word, text or a photo (JPG, PNG).");
      else if (file.size > MAX_MB * 1024 * 1024) error = t("This file is larger than {n} MB.", { n: MAX_MB });
      return { key: `${Date.now()}-${rows.length + i}-${file.name}`, file, state: error ? "failed" : "waiting", error, score: null, name: "" };
    });
    setRows((prev) => [...prev, ...added]);
    setNote(files.length > room ? t("You can add up to {n} CVs at a time. The rest weren't added.", { n: limit }) : "");
  }

  const update = (key, patch) => setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  async function scoreOne(row) {
    update(row.key, { state: "scoring", error: "" });
    for (let attempt = 0; ; attempt += 1) {
      try {
        const app = await scoreCv(job, row.file, interviewLangFor(lang));
        update(row.key, { state: "done", score: app.resumeScore ?? app.finalScore ?? 0, name: app.candidateName || "" });
        return;
      } catch (e) {
        const status = e?.status ?? -1;
        if (RETRY_STATUS.has(status) && attempt < retrySettings.delays.length) {
          await sleep(retrySettings.delays[attempt]);
          continue;
        }
        update(row.key, { state: "failed", error: e?.message || t("Something went wrong. Please try again.") });
        return;
      }
    }
  }

  async function start(onlyFailed = false) {
    const todo = rows.filter((r) => (onlyFailed ? r.state === "failed" && OK_EXT.test(r.file.name) : r.state === "waiting"));
    if (!todo.length) return;
    setRunning(true);
    await inGroups(todo, GROUP_SIZE, scoreOne);
    setRunning(false);
  }

  function close() {
    if (running) return;
    setRows([]);
    setNote("");
    onClose();
  }

  const done = rows.filter((r) => r.state === "done").length;
  const failed = rows.filter((r) => r.state === "failed").length;
  const waiting = rows.filter((r) => r.state === "waiting").length;
  const finished = rows.length > 0 && !running && waiting === 0;

  return (
    <Modal open={open} onClose={close} title={t("Upload CVs for {title}", { title: job?.title || "" })} size="lg" labelledBy="bulk-title"
      description={t("Add CVs you already have. Each one is read, scored against this role and added to the ranking, without an interview.")}>
      <div className="stack">
        <div
          className="dropzone"
          onDragOver={(e) => { e.preventDefault(); }}
          onDrop={(e) => { e.preventDefault(); if (!running) pick(e.dataTransfer.files); }}
        >
          <FiUploadCloud aria-hidden="true" />
          <p>{t("Drop CVs here, or")} <button type="button" className="link-btn" onClick={() => inputRef.current?.click()} disabled={running}>{t("choose files")}</button></p>
          <p className="small muted">{t("PDF, Word, text or photos of a CV, up to {mb} MB each. Up to {n} at a time; they're scored {g} at a time.", { mb: MAX_MB, n: limit, g: GROUP_SIZE })}</p>
          {demo && <p className="small muted">{t("In the demo, CVs are scored for real but kept only in this browser.")}</p>}
          <input ref={inputRef} type="file" multiple accept={ACCEPT} className="visually-hidden" aria-label={t("Choose CV files")}
            onChange={(e) => { pick(e.target.files); e.target.value = ""; }} />
        </div>
        {note && <div className="alert alert-neutral compact" role="status">{note}</div>}
        {rows.length > 0 && (
          <>
            <p className="small" role="status" aria-live="polite">
              {running ? t("Scoring… {done} of {total} done", { done: done + failed, total: rows.length }) : finished ? t("{done} added, {failed} not added.", { done, failed }) : (waiting === 1 ? t("1 CV ready to score.") : t("{n} CVs ready to score.", { n: waiting }))}
            </p>
            <div className="progress" aria-hidden="true"><span style={{ width: `${Math.round(((done + failed) / rows.length) * 100)}%` }} /></div>
            <ul className="bulk-list">
              {rows.map((r) => (
                <li key={r.key} className={`bulk-row is-${r.state}`}>
                  <span className="bulk-icon" aria-hidden="true">
                    {r.state === "done" ? <FiCheckCircle /> : r.state === "failed" ? <FiAlertCircle /> : r.state === "scoring" ? <Spinner /> : <FiClock />}
                  </span>
                  <span className="bulk-name" dir="auto">{r.name || r.file.name}</span>
                  <span className="bulk-state small">
                    {r.state === "done" ? t("Score {n}", { n: r.score }) : r.state === "failed" ? r.error : r.state === "scoring" ? t("Scoring…") : t("Waiting")}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
        <div className="modal-foot inline">
          {finished && failed > 0 && (
            <button type="button" className="btn btn-ghost" onClick={() => start(true)}><FiRefreshCw /> {t("Try the failed ones again")}</button>
          )}
          <button type="button" className="btn btn-ghost" onClick={close} disabled={running}>{finished ? t("Done") : t("Cancel")}</button>
          {!finished && (
            <button type="button" className="btn btn-primary" onClick={() => start(false)} disabled={running || waiting === 0}>
              {running ? <Spinner /> : <FiUploadCloud />} {waiting === 1 ? t("Score 1 CV") : t("Score {n} CVs", { n: waiting })}
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
