import React, { useEffect, useRef } from "react";
import { FiAlertCircle, FiClock, FiMic, FiRefreshCw, FiSend, FiSquare, FiVolume2, FiVolumeX } from "react-icons/fi";
import { Spinner } from "../components/ui";
import { formatSeconds } from "../lib/core";

function countWords(text) {
  return (String(text || "").trim().match(/\S+/g) || []).length;
}

export default function InterviewRoom({ interview, total, answerMode }) {
  const {
    phase, currentQuestion, questionNumber, currentAnswer, setCurrentAnswer, timeRemaining, questionTimeLimit,
    timerActive, isListening, isTranscribing, isReadingQuestion, speechNote, error,
    submit, retry, startRecording, stopRecording, replayQuestion, stopReading,
  } = interview;
  const textRef = useRef(null);

  useEffect(() => {
    if (phase === "answering" && answerMode === "text" && !isReadingQuestion) textRef.current?.focus();
  }, [phase, questionNumber, answerMode, isReadingQuestion]);

  const progress = Math.min(100, Math.round(((Math.max(0, questionNumber - (phase === "answering" ? 1 : 0))) / Math.max(1, total)) * 100));
  const lowTime = timerActive && timeRemaining <= 15;
  const timePct = questionTimeLimit ? Math.round((timeRemaining / questionTimeLimit) * 100) : 0;
  const busy = isListening || isTranscribing;
  const canSubmit = phase === "answering" && currentAnswer.trim().length > 0 && !busy;

  return (
    <section className="interview card" aria-label="Interview">
      <div className="interview-top">
        <div>
          <span className="eyebrow">Question {Math.max(1, questionNumber)} of {total}</span>
          <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} aria-label="Interview progress">
            <span style={{ width: `${progress}%` }} />
          </div>
        </div>
        {phase === "answering" && (
          <div className={`timer ${lowTime ? "is-low" : ""} ${timerActive ? "" : "is-paused"}`} aria-live="off">
            <FiClock aria-hidden="true" />
            <span className="timer-value" aria-label="Time remaining">{formatSeconds(timeRemaining)}</span>
            <span className="timer-track" aria-hidden="true"><span style={{ width: `${timePct}%` }} /></span>
          </div>
        )}
      </div>

      {error && (
        <div className="alert alert-error" role="alert">
          <FiAlertCircle aria-hidden="true" />
          <div>
            <strong>{error.message}</strong>
            {error.restart && <span className="small">Trying again will restart the interview from the first question.</span>}
            {error.detail && <details><summary>Technical details</summary><code>{error.detail}</code></details>}
          </div>
          {error.canRetry && <button className="btn btn-secondary btn-sm" onClick={retry}><FiRefreshCw /> Try again</button>}
        </div>
      )}

      {phase === "connecting" && !error && (
        <div className="interview-wait">
          <Spinner size={28} />
          <h2>Preparing your first question…</h2>
          <p className="muted">The interviewer is reading your resume. This can take up to a minute.</p>
        </div>
      )}

      {(phase === "answering" || phase === "reviewing") && currentQuestion && (
        <>
          <div className="question-card">
            <p className="question-text">{currentQuestion}</p>
            <div className="question-tools">
              {isReadingQuestion ? (
                <button className="btn btn-ghost btn-sm" onClick={stopReading}><FiVolumeX /> Stop reading</button>
              ) : (
                <button className="btn btn-ghost btn-sm" onClick={replayQuestion} disabled={phase !== "answering"}><FiVolume2 /> Listen again</button>
              )}
              {phase === "answering" && !timerActive && <span className="muted small">The timer starts when the question has been read.</span>}
            </div>
          </div>

          {phase === "answering" ? (
            <div className="answer-area">
              <label htmlFor="answer" className="answer-label">Your answer</label>
              <textarea
                id="answer"
                ref={textRef}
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
                placeholder={answerMode === "voice" ? "Your spoken answer will appear here. You can edit it before sending." : "Type your answer here. Specific examples from your experience work best."}
                disabled={isTranscribing}
              />
              <div className="answer-meta">
                <span className="muted small">{countWords(currentAnswer)} words</span>
                <span className="muted small hide-mobile">Ctrl + Enter to send</span>
              </div>

              {(speechNote || isListening || isTranscribing) && (
                <div className={`voice-note ${isListening ? "is-live" : ""}`} role="status">
                  {isListening ? <><span className="rec-dot" aria-hidden="true" /> Recording… press <strong>Stop recording</strong> when you finish speaking.</>
                    : isTranscribing ? <Spinner label="Turning your recording into text…" />
                      : speechNote}
                </div>
              )}

              <div className="answer-actions">
                {isListening ? (
                  <button className="btn btn-danger" onClick={() => stopRecording({ sendAudio: true })}><FiSquare /> Stop recording</button>
                ) : (
                  <button className="btn btn-secondary" onClick={startRecording} disabled={isTranscribing}>
                    <FiMic /> {currentAnswer.trim() ? "Record more" : "Answer by voice"}
                  </button>
                )}
                <button className="btn btn-primary" onClick={() => submit(false)} disabled={!canSubmit}>
                  {questionNumber >= total ? "Send final answer" : "Send answer"} <FiSend />
                </button>
              </div>
            </div>
          ) : (
            <div className="interview-wait small-wait">
              <Spinner label={questionNumber >= total ? "Saving your answer…" : "Saving your answer and preparing the next question…"} />
            </div>
          )}
        </>
      )}

      {phase === "finishing" && !error && (
        <div className="interview-wait">
          <Spinner size={28} />
          <h2>Wrapping up your interview…</h2>
          <p className="muted">Submitting your application. Please keep this page open.</p>
        </div>
      )}
    </section>
  );
}
