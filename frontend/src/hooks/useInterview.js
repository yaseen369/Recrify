import { useCallback, useEffect, useRef, useState } from "react";
import { WS_URL } from "../lib/config";
import { blobToDataUrl, estimateQuestionTimeSec } from "../lib/core";

const NO_SPEECH_RE = /no discernible speech/i;
export const TIMEOUT_ANSWER = "No answer submitted before the timer ended.";

/*
  Runs one live interview over the backend WebSocket.

  phase:
    idle        nothing started
    connecting  opening the connection / waiting for the first question
    answering   a question is on screen
    reviewing   an answer was sent, waiting for the next question
    finishing   last answer sent, waiting for the summary
    complete    interview finished
*/
export function useInterview({ job, language, resumeText, answerMode, readAloud }) {
  const [phase, setPhase] = useState("idle");
  const [interviews, setInterviews] = useState([]); // { question, answer, feedback }
  const [currentAnswer, setCurrentAnswer] = useState("");
  const [summary, setSummary] = useState("");
  const [timeRemaining, setTimeRemaining] = useState(0);
  const [questionTimeLimit, setQuestionTimeLimit] = useState(0);
  const [timerActive, setTimerActive] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [isReadingQuestion, setIsReadingQuestion] = useState(false);
  const [speechNote, setSpeechNote] = useState("");
  const [error, setError] = useState(null); // { message, canRetry, restart }
  const [startedAt, setStartedAt] = useState("");

  const wsRef = useRef(null);
  const lastQuestionRef = useRef("");
  const lastSentRef = useRef(null);
  const submittedKeyRef = useRef("");
  const currentAnswerRef = useRef("");
  const recorderRef = useRef(null);
  const chunksRef = useRef([]);
  const streamRef = useRef(null);
  const sendAudioRef = useRef(false);
  const readingCancelledRef = useRef(false);
  const phaseRef = useRef("idle");
  const settingsRef = useRef({ answerMode, readAloud, language });
  const intentionalCloseRef = useRef(false);

  useEffect(() => { currentAnswerRef.current = currentAnswer; }, [currentAnswer]);
  useEffect(() => { phaseRef.current = phase; }, [phase]);
  useEffect(() => { settingsRef.current = { answerMode, readAloud, language }; }, [answerMode, readAloud, language]);

  // ---------- audio ----------
  const stopMediaTracks = useCallback(() => {
    try { streamRef.current?.getTracks().forEach((t) => t.stop()); } catch {}
    streamRef.current = null;
  }, []);

  const stopRecording = useCallback(({ sendAudio = true } = {}) => {
    sendAudioRef.current = sendAudio;
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      try { recorder.stop(); } catch {
        stopMediaTracks();
        recorderRef.current = null;
        setIsListening(false);
      }
    } else {
      stopMediaTracks();
      recorderRef.current = null;
      setIsListening(false);
    }
  }, [stopMediaTracks]);

  const sendRecordedAudio = useCallback(async (blob) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      setSpeechNote("The connection was lost before your recording could be sent. Please type your answer.");
      return;
    }
    if (!blob || blob.size === 0) {
      setSpeechNote("No audio was recorded. Try again or type your answer.");
      return;
    }
    try {
      setIsTranscribing(true);
      setSpeechNote("Turning your recording into text…");
      const dataUrl = await blobToDataUrl(blob);
      ws.send(JSON.stringify({ type: "audio_blob", data: dataUrl }));
    } catch {
      setIsTranscribing(false);
      setSpeechNote("Your recording couldn't be sent. Try again or type your answer.");
    }
  }, []);

  const startRecording = useCallback(async () => {
    readingCancelledRef.current = true;
    try { window.speechSynthesis?.cancel(); } catch {}
    setIsReadingQuestion(false);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setSpeechNote("Voice answers aren't supported in this browser. Please type your answer.");
      return;
    }
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      setSpeechNote("The interview connection isn't ready yet. Please wait a moment.");
      return;
    }
    stopRecording({ sendAudio: false });
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      const mimeType = MediaRecorder.isTypeSupported?.("audio/webm;codecs=opus") ? "audio/webm;codecs=opus" : "audio/webm";
      const recorder = new MediaRecorder(stream, { mimeType });
      recorder.ondataavailable = (e) => { if (e.data?.size > 0) chunksRef.current.push(e.data); };
      recorder.onstop = () => {
        const shouldSend = sendAudioRef.current;
        sendAudioRef.current = false;
        const blob = new Blob(chunksRef.current, { type: "audio/webm" });
        chunksRef.current = [];
        recorderRef.current = null;
        stopMediaTracks();
        setIsListening(false);
        if (shouldSend) sendRecordedAudio(blob);
      };
      recorder.onerror = () => {
        setSpeechNote("Recording stopped unexpectedly. Check your microphone or type your answer.");
        stopMediaTracks();
        recorderRef.current = null;
        setIsListening(false);
      };
      recorderRef.current = recorder;
      sendAudioRef.current = false;
      recorder.start();
      setIsListening(true);
      setSpeechNote("");
    } catch (e) {
      if (e?.name === "NotAllowedError" || e?.name === "SecurityError") {
        setSpeechNote("Microphone access is blocked. Allow it in your browser settings, or type your answer.");
      } else if (e?.name === "NotFoundError") {
        setSpeechNote("No microphone was found. Connect one, or type your answer.");
      } else {
        setSpeechNote("Recording couldn't start. Check your microphone, or type your answer.");
      }
      setIsListening(false);
    }
  }, [sendRecordedAudio, stopMediaTracks, stopRecording]);

  // ---------- read aloud ----------
  const speak = useCallback((text, onDone) => {
    if (!("speechSynthesis" in window) || typeof window.SpeechSynthesisUtterance === "undefined") {
      onDone?.();
      return;
    }
    let finished = false;
    let fallbackTimer = null;
    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(fallbackTimer);
      setIsReadingQuestion(false);
      if (!readingCancelledRef.current) onDone?.();
    };
    try {
      stopRecording({ sendAudio: false });
      readingCancelledRef.current = false;
      window.speechSynthesis.cancel();
      const u = new window.SpeechSynthesisUtterance(text);
      u.lang = settingsRef.current.language || "en-US";
      u.rate = 0.95;
      u.onstart = () => setIsReadingQuestion(true);
      u.onend = finish;
      u.onerror = finish;
      window.speechSynthesis.speak(u);
      // Some browsers never report the end of speech; don't let that hold up the timer.
      const words = String(text || "").split(/\s+/).filter(Boolean).length;
      fallbackTimer = setTimeout(finish, Math.max(8000, words * 600 + 4000));
    } catch {
      finish();
    }
  }, [stopRecording]);

  const stopReading = useCallback(() => {
    readingCancelledRef.current = true;
    try { window.speechSynthesis?.cancel(); } catch {}
    setIsReadingQuestion(false);
    if (lastQuestionRef.current && phaseRef.current === "answering") {
      setTimerActive(true);
      if (settingsRef.current.answerMode === "voice") startRecording();
    }
  }, [startRecording]);

  const beginAnswering = useCallback(() => {
    setTimerActive(true);
    if (settingsRef.current.answerMode === "voice") startRecording();
  }, [startRecording]);

  const prepareQuestion = useCallback((qText) => {
    const seconds = estimateQuestionTimeSec(qText);
    submittedKeyRef.current = "";
    setCurrentAnswer("");
    setSpeechNote("");
    setIsTranscribing(false);
    setQuestionTimeLimit(seconds);
    setTimeRemaining(seconds);
    setTimerActive(false);
    setPhase("answering");
    if (settingsRef.current.readAloud) speak(qText, beginAnswering);
    else beginAnswering();
  }, [speak, beginAnswering]);

  // `force` is used for the next question that comes with feedback: the server has already
  // moved on, so it is a new question even if the AI repeated the same wording.
  const addQuestion = useCallback((qText, { force = false } = {}) => {
    const q = String(qText || "").trim();
    if (!q) return;
    if (!force && q === (lastQuestionRef.current || "").trim()) return;
    lastQuestionRef.current = q;
    setInterviews((prev) => [...prev, { question: q, answer: "", feedback: "" }]);
    prepareQuestion(q);
  }, [prepareQuestion]);

  // ---------- socket ----------
  const send = useCallback((payload) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    lastSentRef.current = payload;
    ws.send(JSON.stringify(payload));
    return true;
  }, []);

  const startPayload = useCallback(() => ({
    type: "start_interview",
    data: {
      jobRole: job?.title,
      language: settingsRef.current.language,
      jobDescription: job?.requirements,
      resumeContent: resumeText || "",
      questionCount: job?.questionCount,
    },
  }), [job, resumeText]);

  const handleMessage = useCallback((event) => {
    let message;
    try { message = JSON.parse(event.data); } catch { return; }

    if (message.type === "question") {
      setError(null);
      addQuestion(message.data);
      return;
    }
    if (message.type === "feedback") {
      setError(null);
      setInterviews((prev) => {
        const next = [...prev];
        const i = next.length - 1;
        if (i >= 0) next[i] = { ...next[i], feedback: message.feedback || "" };
        return next;
      });
      const nextQ = String(message.next_question || "").trim();
      if (nextQ) addQuestion(nextQ, { force: true });
      else setPhase("finishing");
      return;
    }
    if (message.type === "summary") {
      setSummary(message.data || "");
      return;
    }
    if (message.type === "transcription") {
      setIsTranscribing(false);
      const text = String(message.data || "").trim();
      if (!text) return;
      if (NO_SPEECH_RE.test(text)) {
        setSpeechNote("We couldn't hear anything in that recording. Try again a little closer to the microphone, or type your answer.");
        return;
      }
      setSpeechNote("");
      setCurrentAnswer((prev) => (prev.trim() ? `${prev.trim()} ${text}` : text));
      return;
    }
    if (message.type === "interview_complete") {
      stopRecording({ sendAudio: false });
      setTimeRemaining(0);
      setTimerActive(false);
      setPhase("complete");
      intentionalCloseRef.current = true;
      try { wsRef.current?.close(); } catch {}
      return;
    }
    if (message.type === "error") {
      setIsTranscribing(false);
      const detail = String(message.data || "");
      if (/audio|speech/i.test(detail) && !/timed out/i.test(detail)) {
        setSpeechNote("Your recording couldn't be processed. Please try again or type your answer.");
        return;
      }
      setError({
        message: /timed out/i.test(detail)
          ? "The interviewer is taking longer than usual to respond."
          : "Something went wrong while preparing the next step of your interview.",
        detail,
        canRetry: true,
        restart: false,
      });
    }
  }, [addQuestion, stopRecording]);

  const connect = useCallback((onOpen) => {
    const existing = wsRef.current;
    if (existing && existing.readyState === WebSocket.OPEN) { onOpen?.(); return; }
    if (existing && existing.readyState === WebSocket.CONNECTING) {
      existing.addEventListener("open", () => onOpen?.(), { once: true });
      return;
    }
    intentionalCloseRef.current = false;
    let ws;
    try {
      ws = new WebSocket(WS_URL);
    } catch {
      setError({ message: "We couldn't connect to the interview service.", canRetry: true, restart: true });
      return;
    }
    wsRef.current = ws;
    ws.onopen = () => onOpen?.();
    ws.onmessage = handleMessage;
    ws.onerror = () => {};
    ws.onclose = () => {
      if (wsRef.current === ws) wsRef.current = null;
      if (intentionalCloseRef.current) return;
      const p = phaseRef.current;
      if (p === "idle" || p === "complete") return;
      stopRecording({ sendAudio: false });
      setTimerActive(false);
      setError({
        message: p === "connecting"
          ? "We couldn't connect to the interview service. It may be starting up, so please try again in a few seconds."
          : "The connection to the interview was lost.",
        canRetry: true,
        restart: true,
      });
    };
  }, [handleMessage, stopRecording]);

  const resetForStart = useCallback(() => {
    stopRecording({ sendAudio: false });
    try { window.speechSynthesis?.cancel(); } catch {}
    lastQuestionRef.current = "";
    submittedKeyRef.current = "";
    setInterviews([]);
    setSummary("");
    setCurrentAnswer("");
    setTimeRemaining(0);
    setQuestionTimeLimit(0);
    setTimerActive(false);
    setSpeechNote("");
    setIsTranscribing(false);
    setError(null);
  }, [stopRecording]);

  const start = useCallback(() => {
    if (!job) return;
    resetForStart();
    setStartedAt(new Date().toISOString());
    setPhase("connecting");
    connect(() => send(startPayload()));
  }, [job, resetForStart, connect, send, startPayload]);

  const retry = useCallback(() => {
    if (!error) return;
    if (error.restart || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      start();
      return;
    }
    setError(null);
    if (lastSentRef.current) send(lastSentRef.current);
    else send(startPayload());
  }, [error, start, send, startPayload]);

  const submit = useCallback((auto = false) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      setError({ message: "The connection to the interview was lost.", canRetry: true, restart: true });
      return;
    }
    const activeIdx = interviews.length - 1;
    const activeQuestion = activeIdx >= 0 ? interviews[activeIdx]?.question || "" : "";
    const key = `${activeIdx}:${activeQuestion}`;
    if (submittedKeyRef.current === key) return;

    let answer = currentAnswerRef.current.trim();
    if (!answer && !auto) return;
    if (!answer && auto) answer = TIMEOUT_ANSWER;
    submittedKeyRef.current = key;
    stopRecording({ sendAudio: false });
    readingCancelledRef.current = true;
    try { window.speechSynthesis?.cancel(); } catch {}
    setIsReadingQuestion(false);
    setTimeRemaining(0);
    setTimerActive(false);
    setInterviews((prev) => {
      const next = [...prev];
      const i = next.length - 1;
      if (i >= 0) next[i] = { ...next[i], answer };
      return next;
    });
    setCurrentAnswer("");
    setSpeechNote("");
    setPhase("reviewing");
    send({ type: "text_answer", data: { answer } });
  }, [interviews, send, stopRecording]);

  const submitRef = useRef(submit);
  useEffect(() => { submitRef.current = submit; }, [submit]);

  // Countdown; submits whatever is written when time runs out.
  useEffect(() => {
    if (phase !== "answering" || !timerActive || timeRemaining <= 0) return undefined;
    const t = setTimeout(() => {
      setTimeRemaining((prev) => {
        if (prev <= 1) {
          setTimeout(() => submitRef.current?.(true), 0);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearTimeout(t);
  }, [phase, timerActive, timeRemaining]);

  // Clean up on unmount.
  useEffect(() => () => {
    intentionalCloseRef.current = true;
    sendAudioRef.current = false;
    try { if (recorderRef.current && recorderRef.current.state !== "inactive") recorderRef.current.stop(); } catch {}
    try { streamRef.current?.getTracks().forEach((t) => t.stop()); } catch {}
    try { window.speechSynthesis?.cancel(); } catch {}
    try { wsRef.current?.close(); } catch {}
  }, []);

  const replayQuestion = useCallback(() => {
    if (!lastQuestionRef.current) return;
    speak(lastQuestionRef.current, () => {});
  }, [speak]);

  return {
    phase,
    interviews,
    currentQuestion: interviews.length ? interviews[interviews.length - 1].question : "",
    questionNumber: interviews.length,
    currentAnswer,
    setCurrentAnswer,
    summary,
    startedAt,
    timeRemaining,
    questionTimeLimit,
    timerActive,
    isListening,
    isTranscribing,
    isReadingQuestion,
    speechNote,
    error,
    start,
    retry,
    submit,
    startRecording,
    stopRecording,
    replayQuestion,
    stopReading,
  };
}
