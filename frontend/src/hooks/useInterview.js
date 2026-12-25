import { useCallback, useEffect, useRef, useState } from "react";
import { WS_URL } from "../lib/config";
import { blobToDataUrl, estimateQuestionTimeSec } from "../lib/core";
import { t } from "../lib/i18n";

const NO_SPEECH_RE = /no discernible speech/i;
// A tiny silent sound used to allow audio playback on phones.
const SILENT_WAV = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";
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
// Picks the most natural-sounding voice the browser has for a language
// (Edge's "Natural" voices, Google voices, Apple's enhanced voices).
export function pickBrowserVoice(lang, voices) {
  const list = voices || (typeof window !== "undefined" && window.speechSynthesis?.getVoices?.()) || [];
  const want = String(lang || "en-US").toLowerCase().replace("_", "-");
  const base = want.split("-")[0];
  let best = null;
  let bestScore = -Infinity;
  for (const v of list) {
    const vl = String(v.lang || "").toLowerCase().replace("_", "-");
    if (!vl.startsWith(base)) continue;
    const name = String(v.name || "");
    let score = 0;
    if (vl === want) score += 3;
    if (/natural|neural/i.test(name)) score += 8;
    if (/online/i.test(name)) score += 3;
    if (/google/i.test(name)) score += 4;
    if (/premium|enhanced|siri/i.test(name)) score += 5;
    if (/compact|espeak|robot/i.test(name)) score -= 6;
    if (v.localService === false) score += 1;
    if (score > bestScore) { best = v; bestScore = score; }
  }
  return best;
}

export function useInterview({ job, language, resumeText, readAloud = true, focusAreas = [] }) {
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
  const [result, setResult] = useState(null); // { answers, score, summary, token } from the server
  const [naturalVoice, setNaturalVoice] = useState(false);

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
  const settingsRef = useRef({ readAloud, language });
  const audioRef = useRef(null);
  const audioByQuestionRef = useRef(new Map());
  const naturalRef = useRef(false);
  const waitingAudioRef = useRef({ question: "", timer: null });
  const intentionalCloseRef = useRef(false);

  useEffect(() => { currentAnswerRef.current = currentAnswer; }, [currentAnswer]);
  useEffect(() => { phaseRef.current = phase; }, [phase]);
  useEffect(() => { settingsRef.current = { readAloud, language }; }, [readAloud, language]);
  // Load the browser's voice list early (some browsers fill it in later).
  useEffect(() => {
    try {
      window.speechSynthesis?.getVoices?.();
      const handler = () => window.speechSynthesis?.getVoices?.();
      window.speechSynthesis?.addEventListener?.("voiceschanged", handler);
      return () => window.speechSynthesis?.removeEventListener?.("voiceschanged", handler);
    } catch { return undefined; }
  }, []);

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
      setSpeechNote(t("The connection was lost before your recording could be sent. Please type your answer."));
      return;
    }
    if (!blob || blob.size === 0) {
      setSpeechNote(t("No audio was recorded. Try again or type your answer."));
      return;
    }
    try {
      setIsTranscribing(true);
      setSpeechNote(t("Turning your recording into text…"));
      const dataUrl = await blobToDataUrl(blob);
      ws.send(JSON.stringify({ type: "transcribe_audio", data: dataUrl }));
    } catch {
      setIsTranscribing(false);
      setSpeechNote(t("Your recording couldn't be sent. Try again or type your answer."));
    }
  }, []);

  const startRecording = useCallback(async () => {
    readingCancelledRef.current = true;
    try { window.speechSynthesis?.cancel(); } catch {}
    setIsReadingQuestion(false);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setSpeechNote(t("Voice answers aren't supported in this browser. Please type your answer."));
      return;
    }
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      setSpeechNote(t("The interview connection isn't ready yet. Please wait a moment."));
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
        setSpeechNote(t("Recording stopped unexpectedly. Check your microphone or type your answer."));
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
        setSpeechNote(t("Microphone access is blocked. Allow it in your browser settings, or type your answer."));
      } else if (e?.name === "NotFoundError") {
        setSpeechNote(t("No microphone was found. Connect one, or type your answer."));
      } else {
        setSpeechNote(t("Recording couldn't start. Check your microphone, or type your answer."));
      }
      setIsListening(false);
    }
  }, [sendRecordedAudio, stopMediaTracks, stopRecording]);

  // ---------- read aloud ----------
  const clearAudioWait = useCallback(() => {
    clearTimeout(waitingAudioRef.current.timer);
    waitingAudioRef.current = { question: "", timer: null };
  }, []);

  const stopAllSpeech = useCallback(() => {
    try { window.speechSynthesis?.cancel(); } catch {}
    try { if (audioRef.current) { audioRef.current.onended = null; audioRef.current.onerror = null; audioRef.current.pause(); } } catch {}
  }, []);

  // The browser's own voice: used for languages without a natural server voice, or as a fallback.
  const speakWithBrowser = useCallback((text, finish) => {
    if (!("speechSynthesis" in window) || typeof window.SpeechSynthesisUtterance === "undefined") {
      finish();
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const u = new window.SpeechSynthesisUtterance(text);
      const lang = settingsRef.current.language || "en-US";
      u.lang = lang;
      const voice = pickBrowserVoice(lang);
      if (voice) u.voice = voice;
      u.rate = voice && /natural|neural|google|enhanced|premium/i.test(voice.name) ? 1 : 0.95;
      u.onstart = () => setIsReadingQuestion(true);
      u.onend = finish;
      u.onerror = finish;
      window.speechSynthesis.speak(u);
    } catch {
      finish();
    }
  }, []);

  // Reads a question. Uses the natural recording from the server when there is one.
  const speak = useCallback((text, onDone, audioUrl) => {
    let finished = false;
    let fallbackTimer = null;
    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(fallbackTimer);
      setIsReadingQuestion(false);
      if (!readingCancelledRef.current) onDone?.();
    };
    stopRecording({ sendAudio: false });
    stopAllSpeech();
    readingCancelledRef.current = false;
    // Some browsers never report the end of speech; don't let that hold up the timer.
    const words = String(text || "").split(/\s+/).filter(Boolean).length;
    fallbackTimer = setTimeout(finish, Math.max(8000, words * 600 + 4000));
    if (audioUrl) {
      try {
        const audio = audioRef.current || new Audio();
        audioRef.current = audio;
        audio.onended = finish;
        audio.onerror = () => speakWithBrowser(text, finish);
        audio.src = audioUrl;
        setIsReadingQuestion(true);
        const p = audio.play();
        if (p && typeof p.catch === "function") p.catch(() => speakWithBrowser(text, finish));
        return;
      } catch {
        // fall through to the browser voice
      }
    }
    speakWithBrowser(text, finish);
  }, [stopRecording, stopAllSpeech, speakWithBrowser]);

  const stopReading = useCallback(() => {
    readingCancelledRef.current = true;
    clearAudioWait();
    stopAllSpeech();
    setIsReadingQuestion(false);
    if (lastQuestionRef.current && phaseRef.current === "answering") setTimerActive(true);
  }, [clearAudioWait, stopAllSpeech]);

  const beginAnswering = useCallback(() => {
    setTimerActive(true);
  }, []);

  // With the natural voice, the recording follows the question by a second or two.
  const readQuestion = useCallback((qText) => {
    clearAudioWait();
    const cached = audioByQuestionRef.current.get(qText);
    if (cached || !naturalRef.current) {
      speak(qText, beginAnswering, cached);
      return;
    }
    const timer = setTimeout(() => {
      if (waitingAudioRef.current.question !== qText) return;
      waitingAudioRef.current = { question: "", timer: null };
      speak(qText, beginAnswering);
    }, 7000);
    waitingAudioRef.current = { question: qText, timer };
  }, [clearAudioWait, speak, beginAnswering]);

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
    phaseRef.current = "answering";
    if (settingsRef.current.readAloud) readQuestion(qText);
    else beginAnswering();
  }, [readQuestion, beginAnswering]);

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
      voice: settingsRef.current.readAloud !== false,
      focusAreas: (focusAreas || []).slice(0, 4),
    },
  }), [job, resumeText, focusAreas]);

  const handleMessage = useCallback((event) => {
    let message;
    try { message = JSON.parse(event.data); } catch { return; }

    if (message.type === "voice_info") {
      naturalRef.current = Boolean(message.data?.natural);
      setNaturalVoice(naturalRef.current);
      return;
    }
    if (message.type === "question_audio") {
      const q = String(message.data?.question || "").trim();
      const url = message.data?.audio || null;
      if (q && url) audioByQuestionRef.current.set(q, url);
      if (q && waitingAudioRef.current.question === q) {
        clearTimeout(waitingAudioRef.current.timer);
        waitingAudioRef.current = { question: "", timer: null };
        if (phaseRef.current === "answering" && lastQuestionRef.current === q) speak(q, beginAnswering, url || undefined);
      }
      return;
    }
    if (message.type === "result") {
      setResult(message.data || null);
      return;
    }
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
        setSpeechNote(t("We couldn't hear anything in that recording. Try again a little closer to the microphone, or type your answer."));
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
        setSpeechNote(t("Your recording couldn't be processed. Please try again or type your answer."));
        return;
      }
      setError({
        message: /timed out/i.test(detail)
          ? t("The interviewer is taking longer than usual to respond.")
          : t("Something went wrong while preparing the next step of your interview."),
        detail,
        canRetry: true,
        restart: false,
      });
    }
  }, [addQuestion, stopRecording, speak, beginAnswering]);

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
      setError({ message: t("We couldn't connect to the interview service."), canRetry: true, restart: true });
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
          ? t("We couldn't connect to the interview service. It may be starting up, so please try again in a few seconds.")
          : t("The connection to the interview was lost."),
        canRetry: true,
        restart: true,
      });
    };
  }, [handleMessage, stopRecording]);

  const resetForStart = useCallback(() => {
    stopRecording({ sendAudio: false });
    stopAllSpeech();
    clearAudioWait();
    audioByQuestionRef.current = new Map();
    naturalRef.current = false;
    setNaturalVoice(false);
    setResult(null);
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
  }, [stopRecording, stopAllSpeech, clearAudioWait]);

  const start = useCallback(() => {
    if (!job) return;
    resetForStart();
    // Phones only let a page play sound after a tap, so prepare the player during this tap.
    try {
      if (!audioRef.current && typeof Audio !== "undefined") audioRef.current = new Audio();
      const a = audioRef.current;
      if (a) {
        a.muted = true;
        a.src = SILENT_WAV;
        const p = a.play();
        const unmute = () => { a.muted = false; };
        if (p && typeof p.then === "function") p.then(unmute, unmute); else unmute();
      }
    } catch {}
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
      setError({ message: t("The connection to the interview was lost."), canRetry: true, restart: true });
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
    clearAudioWait();
    stopAllSpeech();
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
  }, [interviews, send, stopRecording, clearAudioWait, stopAllSpeech]);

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
    try { audioRef.current?.pause(); } catch {}
    clearTimeout(waitingAudioRef.current.timer);
    try { wsRef.current?.close(); } catch {}
  }, []);

  const replayQuestion = useCallback(() => {
    if (!lastQuestionRef.current) return;
    const q = lastQuestionRef.current;
    speak(q, () => {}, audioByQuestionRef.current.get(q));
  }, [speak]);

  return {
    phase,
    interviews,
    currentQuestion: interviews.length ? interviews[interviews.length - 1].question : "",
    questionNumber: interviews.length,
    currentAnswer,
    setCurrentAnswer,
    summary,
    result,
    naturalVoice,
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
