import React, { useEffect, useRef } from "react";
import { FiAlertCircle, FiClock, FiMic, FiRefreshCw, FiSend, FiSquare, FiVolume2, FiVolumeX } from "react-icons/fi";
import { Spinner } from "../components/ui";
import { formatSeconds } from "../lib/core";
import { t } from "../lib/i18n";

function countWords(text) {
  return (String(text || "").trim().match(/\S+/g) || []).length;
}

export default function InterviewRoom({ interview, total, readAloud, onToggleReadAloud }) {
  const {
    phase, currentQuestion, questionNumber, currentAnswer, setCurrentAnswer, timeRemaining, questionTimeLimit,
    timerActive, isListening, isTranscribing, isReadingQuestion, speechNote, error,
    submit, retry, startRecording, stopRecording, replayQuestion, stopReading,
  } = interview;
  const textRef = useRef(null);

  useEffect(() => {
    if (phase === "answering" && !isReadingQuestion && !isListening) textRef.current?.focus({ preventScroll: true });
  }, [phase, questionNumber, isReadingQuestion, isListening]);

  const progress = Math.min(100, Math.round(((Math.max(0, questionNumber - (phase === "answering" ? 1 : 0))) / Math.max(1, total)) * 100));
  const lowTime = timerActive && timeRemaining <= 15;
  const timePct = questionTimeLimit ? Math.round((timeRemaining / questionTimeLimit) * 100) : 0;
  const busy = isListening || isTranscribing;
  const canSubmit = phase === "answering" && currentAnswer.trim().length > 0 && !busy;

  return (
    <section className="interview card" aria-label={t("Interview")}>
      <div className="interview-top">
        <div>
          <span className="eyebrow">{t("Question {n} of {total}", { n: Math.max(1, questionNumber), total })}</span>
          <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} aria-label={t("Interview progress")}>
            <span style={{ width: `${progress}%` }} />
          </div>
        </div>
        <div className="interview-top-right">
          <button
            type="button"
            className={`btn btn-ghost btn-sm voice-toggle ${readAloud ? "is-on" : ""}`}
            onClick={onToggleReadAloud}
            aria-pressed={readAloud}
            title={readAloud ? t("Questions are read aloud") : t("Questions are not read aloud")}
          >
            {readAloud ? <FiVolume2 /> : <FiVolumeX />}<span className="hide-mobile"> {readAloud ? t("Voice on") : t("Voice off")}</span>
          </button>
          {phase === "answering" && (
            <div className={`timer ${lowTime ? "is-low" : ""} ${timerActive ? "" : "is-paused"}`} aria-live="off">
              <FiClock aria-hidden="true" />
              <span className="timer-value" aria-label={t("Time remaining")}>{formatSeconds(timeRemaining)}</span>
              <span className="timer-track" aria-hidden="true"><span style={{ width: `${timePct}%` }} /></span>
            </div>
          )}
        </div>
      </div>

      {error && (
        <div className="alert alert-error" role="alert">
          <FiAlertCircle aria-hidden="true" />
          <div>
            <strong>{error.message}</strong>
            {error.restart && <span className="small">{t("Trying again will restart the interview from the first question.")}</span>}
            {error.detail && <details><summary>{t("Technical details")}</summary><code>{error.detail}</code></details>}
          </div>
          {error.canRetry && <button className="btn btn-secondary btn-sm" onClick={retry}><FiRefreshCw /> {t("Try again")}</button>}
        </div>
      )}

      {phase === "connecting" && !error && (
        <div className="interview-wait">
          <Spinner size={28} />
          <h2>{t("Preparing your first question…")}</h2>
          <p className="muted">{t("The interviewer is reading your resume. This can take up to a minute.")}</p>
        </div>
      )}

      {(phase === "answering" || phase === "reviewing") && currentQuestion && (
        <>
          <div className="question-card">
            <p className="question-text" dir="auto">{currentQuestion}</p>
            <div className="question-tools">
              {isReadingQuestion ? (
                <button className="btn btn-ghost btn-sm" onClick={stopReading}><FiVolumeX /> {t("Stop reading")}</button>
              ) : (
                <button className="btn btn-ghost btn-sm" onClick={replayQuestion} disabled={phase !== "answering"}><FiVolume2 /> {t("Listen again")}</button>
              )}
              {phase === "answering" && !timerActive && <span className="muted small">{t("The timer starts when the question has been read.")}</span>}
            </div>
          </div>

          {phase === "answering" ? (
            <div className="answer-area">
              <div className="answer-label-row">
                <label htmlFor="answer" className="answer-label">{t("Your answer")}</label>
                <span className="muted small">{t("Type, speak, or both")}</span>
              </div>
              <textarea
                id="answer"
                ref={textRef}
                dir="auto"
                className="textarea answer-input"
                rows={7}
                value={currentAnswer}
                onChange={(e) => setCurrentAnswer(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && canSubmit) {
                    e.preventDefault();
                    submit(false);
                  }
                }}
                placeholder={t("Type your answer, or press the microphone and speak. Specific examples from your experience work best.")}
                disabled={isTranscribing}
              />
              <div className="answer-meta">
                <span className="muted small">{t("{n} words", { n: countWords(currentAnswer) })}</span>
                <span className="muted small hide-mobile">{t("Ctrl + Enter to send")}</span>
              </div>

              {(speechNote || isListening || isTranscribing) && (
                <div className={`voice-note ${isListening ? "is-live" : ""}`} role="status">
                  {isListening ? <><span className="rec-dot" aria-hidden="true" /> {t("Recording… press Stop when you finish speaking. You can edit the text before sending.")}</>
                    : isTranscribing ? <Spinner label={t("Turning your recording into text…")} />
                      : speechNote}
                </div>
              )}

              <div className="answer-actions">
                {isListening ? (
                  <button className="btn btn-danger" onClick={() => stopRecording({ sendAudio: true })}><FiSquare /> {t("Stop")}</button>
                ) : (
                  <button className="btn btn-secondary mic-btn" onClick={startRecording} disabled={isTranscribing}>
                    <FiMic /> {currentAnswer.trim() ? t("Speak more") : t("Speak your answer")}
                  </button>
                )}
                <button className="btn btn-primary" onClick={() => submit(false)} disabled={!canSubmit}>
                  {questionNumber >= total ? t("Send final answer") : t("Send answer")} <FiSend className="flip-rtl" />
                </button>
              </div>
            </div>
          ) : (
            <div className="interview-wait small-wait">
              <Spinner label={questionNumber >= total ? t("Saving your answer…") : t("Saving your answer and preparing the next question…")} />
            </div>
          )}
        </>
      )}

      {phase === "finishing" && !error && (
        <div className="interview-wait">
          <Spinner size={28} />
          <h2>{t("Wrapping up your interview…")}</h2>
          <p className="muted">{t("Submitting your application. Please keep this page open.")}</p>
        </div>
      )}
    </section>
  );
}
