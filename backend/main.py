import os
import io
import json
import logging
import httpx
from dotenv import load_dotenv
from datetime import datetime

from fastapi import FastAPI, WebSocket, WebSocketDisconnect, HTTPException, UploadFile, File, Form
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
import speech_recognition as sr
from pydub import AudioSegment, silence

import docx
from docx import Document
from docx.shared import Pt
from docx.enum.text import WD_ALIGN_PARAGRAPH
from PyPDF2 import PdfReader
from pydantic import BaseModel
import base64
import tempfile
import re


load_dotenv()

# --- Configure Logging ---
logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

app = FastAPI(
    title="AI Interview Coach Backend",
    description="Backend API for an AI-powered interview coach application.",
    version="1.0.0"
)

# --- Configure CORS ---
origins = [
    "http://localhost",
    "http://localhost:3000",
    "http://localhost:3001",
    "http://localhost:3002",
    "http://localhost:3003",
    "http://localhost:3004",
    "http://127.0.0.1:3000",
    "http://127.0.0.1:3001",
    "http://127.0.0.1:3002",
    "http://127.0.0.1:3003",
    "http://127.0.0.1:3004",
]

# Extra allowed origins for the deployed frontend, comma separated,
# e.g. ALLOWED_ORIGINS=https://recrify.pages.dev,https://recrify.example.com
_extra_origins = [o.strip().strip("\"'`").rstrip("/") for o in os.getenv("ALLOWED_ORIGINS", "").split(",") if o.strip().strip("\"'`")]
origins += _extra_origins

# Also allow Cloudflare Pages preview links of an allowed *.pages.dev site,
# e.g. https://redesign.recrify.pages.dev when https://recrify.pages.dev is allowed.
_origin_patterns = [r"https?://(localhost|127\.0\.0\.1):\d+"]
for _o in _extra_origins:
    _m = re.match(r"^https://([a-z0-9-]+\.pages\.dev)$", _o, flags=re.IGNORECASE)
    if _m:
        _origin_patterns.append(r"https://[a-z0-9-]+\." + re.escape(_m.group(1).lower()))
ORIGIN_REGEX = "|".join(f"(?:{p})" for p in _origin_patterns)

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_origin_regex=ORIGIN_REGEX,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# --- Speech Recognition Initializer ---
r = sr.Recognizer()

# --- HuggingFace API Configuration (replaces Gemini) ---
DEFAULT_AI_URL = "https://router.huggingface.co/v1/chat/completions"
DEFAULT_AI_MODEL = "HuggingFaceH4/zephyr-7b-beta"


def _clean_env(name: str, default: str | None = None) -> str | None:
    """Read an environment variable, ignoring stray spaces and quotes pasted into host settings."""
    value = os.getenv(name)
    if value is None:
        return default
    value = value.strip()
    # The whole line "NAME=value" was pasted as the value
    value = re.sub(rf"^{re.escape(name)}\s*=\s*", "", value, flags=re.IGNORECASE).strip()
    while len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'`":
        value = value[1:-1].strip()
    value = value.strip("\"'` ")
    return value or default


def _normalize_ai_url(url: str | None) -> str:
    url = (url or "").strip()
    if not url:
        return DEFAULT_AI_URL
    if not re.match(r"^https?://", url, flags=re.IGNORECASE):
        # A host pasted without the scheme, e.g. "api.cloudflare.com/client/v4/..."
        url = "https://" + url.lstrip("/")
    return url


HF_API_KEY = _clean_env("HF_API_KEY")
HF_MODEL_NAME = _clean_env("HF_MODEL_NAME", DEFAULT_AI_MODEL)
HF_API_URL = _normalize_ai_url(_clean_env("HF_API_URL"))
AI_URL_PROBLEM = None
if re.search(r"YOUR_ACCOUNT_ID|<ACCOUNT_ID>|\{account_id\}", HF_API_URL, flags=re.IGNORECASE):
    AI_URL_PROBLEM = "HF_API_URL still contains the account ID placeholder. Replace it with your real Cloudflare Account ID."
elif not re.match(r"^https?://[^/\s]+\.[^/\s]+", HF_API_URL):
    AI_URL_PROBLEM = "HF_API_URL is not a valid web address. It should start with https://"

if not HF_API_KEY:
    logger.critical("HF_API_KEY not found in .env file or environment variables. Please set it correctly.")
else:
    logger.info(f"Using AI model: {HF_MODEL_NAME}")
if AI_URL_PROBLEM:
    logger.critical(f"AI endpoint problem: {AI_URL_PROBLEM}")
else:
    logger.info(f"Using AI endpoint host: {HF_API_URL.split('/')[2]}")

# Used once when the main model is retired or unknown. Defaults to a Cloudflare Workers AI
# model when the endpoint is Cloudflare; set HF_FALLBACK_MODEL to override, or "none" to turn off.
_fallback = _clean_env("HF_FALLBACK_MODEL")
if _fallback is None and "api.cloudflare.com" in HF_API_URL:
    _fallback = "@cf/mistralai/mistral-small-3.1-24b-instruct"
HF_FALLBACK_MODEL = None if (_fallback or "").lower() in ("", "none", "off") or _fallback == HF_MODEL_NAME else _fallback
_ACTIVE_MODEL = {"name": HF_MODEL_NAME}

_MODEL_ERROR_RE = re.compile(
    r"deprecat|retired|no longer (available|supported)|(unknown|invalid|unsupported) model|model[^.]{0,60}(not found|does not exist|not supported|not available)|no such model|No route for that URI",
    re.IGNORECASE,
)


def _is_model_error(status_code: int, body: str) -> bool:
    return status_code in (400, 404, 410, 422) and bool(_MODEL_ERROR_RE.search(body or ""))


async def hf_generate_text(prompt: str, max_new_tokens: int = 512, temperature: float = 0.7) -> str:
    """
    Calls HuggingFace Router (OpenAI-compatible chat endpoint) and returns generated text.
    """
    if not HF_API_KEY:
        raise HTTPException(status_code=503, detail="The AI service is not configured on the server (HF_API_KEY is missing).")
    if AI_URL_PROBLEM:
        raise HTTPException(status_code=503, detail=f"The AI service is not configured correctly on the server: {AI_URL_PROBLEM}")

    headers = {
        "Authorization": f"Bearer {HF_API_KEY}",
        "Content-Type": "application/json"
    }

    payload = {
        "model": _ACTIVE_MODEL["name"],
        "messages": [
            {"role": "user", "content": prompt}
        ],
        "max_tokens": max_new_tokens,
        "temperature": temperature,
    }

    async with httpx.AsyncClient(timeout=60.0) as client:
        response = await client.post(HF_API_URL, headers=headers, json=payload)
        if (
            response.status_code >= 400
            and HF_FALLBACK_MODEL
            and payload["model"] != HF_FALLBACK_MODEL
            and _is_model_error(response.status_code, response.text)
        ):
            logger.error(
                f"AI model '{payload['model']}' was rejected ({response.status_code}): {response.text[:300]}. "
                f"Retrying with fallback model '{HF_FALLBACK_MODEL}'. Update HF_MODEL_NAME to stop this retry."
            )
            payload["model"] = HF_FALLBACK_MODEL
            response = await client.post(HF_API_URL, headers=headers, json=payload)
            if response.status_code < 400:
                _ACTIVE_MODEL["name"] = HF_FALLBACK_MODEL
        if response.status_code >= 400:
            logger.error(f"HuggingFace API error: {response.status_code} - {response.text}")
            raise HTTPException(status_code=500, detail=f"HuggingFace API error: {response.text}")

        data = response.json()
        # OpenAI-style format: {"choices": [{"message": {"content": "..."}}, ...]}
        try:
            generated = data["choices"][0]["message"]["content"]
        except Exception as e:
            logger.error(f"Unexpected HuggingFace router response format: {data} (error: {e})")
            raise HTTPException(status_code=500, detail="Unexpected AI response format from HuggingFace router.")

        return generated.strip()



async def hf_generate_json(prompt: str, max_new_tokens: int = 512, temperature: float = 0.3) -> dict:
    """
    Asks the model to return ONLY JSON, then parses it.
    """
    json_prompt = f"""{prompt}

Important:
- Respond ONLY with a valid JSON object.
- Do not add any explanation, comments, or backticks.
- Do not include markdown fences.
"""
    text = await hf_generate_text(json_prompt, max_new_tokens=max_new_tokens, temperature=temperature)

    cleaned = text.strip()
    # Clean common ```json ... ``` patterns
    if cleaned.startswith("```"):
        cleaned = cleaned.strip("`")
        if cleaned.lower().startswith("json"):
            cleaned = cleaned[4:].strip()

    try:
        return json.loads(cleaned)
    except json.JSONDecodeError:
        pass

    # Smaller models sometimes wrap the JSON in extra text; parse the outermost {...} block
    start, end = cleaned.find("{"), cleaned.rfind("}")
    try:
        if start == -1 or end <= start:
            raise json.JSONDecodeError("No JSON object found", cleaned, 0)
        return json.loads(cleaned[start:end + 1])
    except json.JSONDecodeError as e:
        logger.error(f"Failed to parse JSON from HuggingFace response: {e}. Raw text: {text}")
        raise HTTPException(status_code=500, detail="AI response was not valid JSON. Please try again.")


# --- Health check (used by hosting platforms) ---
@app.get("/")
@app.get("/health")
async def health():
    return {
        "status": "ok",
        "service": "recrify-backend",
        "ai_configured": bool(HF_API_KEY) and not AI_URL_PROBLEM,
        "ai_key_set": bool(HF_API_KEY),
        "ai_url_problem": AI_URL_PROBLEM,
        "ai_model": _ACTIVE_MODEL["name"],
    }


# Largest resume upload accepted, in megabytes
MAX_UPLOAD_MB = float(os.getenv("MAX_UPLOAD_MB", "5"))


# --- Helper functions for text extraction from resume files ---
def extract_text_from_docx(file_path):
    """Extracts text from a .docx file."""
    try:
        doc = docx.Document(file_path)
        full_text = []
        for para in doc.paragraphs:
            full_text.append(para.text)
        return '\n'.join(full_text)
    except Exception as e:
        logger.error(f"Error extracting text from DOCX: {e}")
        raise ValueError(f"Could not extract text from DOCX file: {e}")


def extract_text_from_pdf(file_path):
    """Extracts text from a .pdf file."""
    try:
        reader = PdfReader(file_path)
        full_text = []
        for page in reader.pages:
            text = page.extract_text()
            if text:
                full_text.append(text)
        return '\n'.join(full_text)
    except Exception as e:
        logger.error(f"Error extracting text from PDF: {e}")
        raise ValueError(f"Could not extract text from PDF file: {e}")


# --- New Endpoint for Resume Upload and ATS Evaluation ---
@app.post("/upload_resume")
async def upload_resume(
    file: UploadFile = File(...),
    job_role: str = Form(...),
    language: str = Form(...),
    job_description: str = Form(...)
):
    """
    Receives a resume file (PDF, DOCX, TXT), extracts text,
    and uses AI (HuggingFace model) to perform an ATS-like evaluation against a job description.
    """
    logger.info(f"Received resume upload for job role: '{job_role}', language: '{language}', filename: '{file.filename}'")
    logger.info(f"Job Description (first 200 chars): {job_description[:200]}...")
    file_extension = file.filename.split('.')[-1].lower()
    extracted_text = ""
    temp_file_path = None

    try:
        if file_extension not in ("pdf", "docx", "txt"):
            raise HTTPException(status_code=400, detail="Unsupported file type. Please upload PDF, DOCX, or TXT.")
        file_bytes = await file.read()
        if len(file_bytes) > MAX_UPLOAD_MB * 1024 * 1024:
            raise HTTPException(status_code=413, detail=f"Resume file is too large. The limit is {MAX_UPLOAD_MB:g} MB.")
        temp_file_path = os.path.join(tempfile.gettempdir(), f"temp_resume_{os.urandom(8).hex()}.{file_extension}")
        with open(temp_file_path, "wb") as buffer:
            buffer.write(file_bytes)
        logger.info(f"Temporary file saved at: {temp_file_path}")

        if file_extension == "pdf":
            extracted_text = extract_text_from_pdf(temp_file_path)
        elif file_extension == "docx":
            extracted_text = extract_text_from_docx(temp_file_path)
        elif file_extension == "txt":
            with open(temp_file_path, "r", encoding="utf-8") as f:
                extracted_text = f.read()
        else:
            raise HTTPException(status_code=400, detail="Unsupported file type. Please upload PDF, DOCX, or TXT.")

        if not extracted_text.strip():
            raise HTTPException(status_code=400, detail="Could not extract text from the resume. The file might be empty, image-based, or corrupted.")

        logger.info(f"Extracted text from resume (first 500 chars): {extracted_text[:500]}...")

        prompt = f"""
You are an ATS (Applicant Tracking System) expert. Your task is to evaluate a candidate's resume against a specific job description.
Provide a concise, structured evaluation in JSON format. The response should be in the language: {language}.

Job Role: {job_role}
Job Description:
{job_description}

Resume Content:
{extracted_text}

Please provide the following:
1.  "match_score": An integer percentage (0-100) indicating how well the resume matches the job description.
2.  "strengths": A list of 3-5 key strengths of the resume relevant to the job description.
3.  "weaknesses": A list of 3-5 key areas where the resume could be improved to better match the job description.
4.  "keywords_matched": A list of important keywords from the job description found in the resume.
5.  "keywords_missing": A list of important keywords from the job description that are missing or underrepresented in the resume.
6.  "qualification_assessment": A brief text assessment (2-3 sentences) on whether the candidate is generally qualified for the role based on the resume and job description.

Ensure the response is valid JSON and nothing else.
"""
        logger.info("Calling HuggingFace API for ATS evaluation.")
        ats_evaluation = await hf_generate_json(prompt, max_new_tokens=512, temperature=0.3)
        logger.info(f"ATS Evaluation from HuggingFace: {ats_evaluation}")

        return {
            "message": "Resume uploaded and evaluated successfully",
            "evaluation": ats_evaluation,
            "extracted_resume_text": extracted_text
        }

    except HTTPException as e:
        logger.error(f"HTTP Error during resume upload: {e.detail}")
        raise e
    except ValueError as e:
        logger.error(f"Text extraction error: {e}")
        raise HTTPException(status_code=400, detail=f"File processing error: {e}")
    except httpx.TimeoutException:
        logger.error("HuggingFace API call for ATS evaluation timed out (httpx.TimeoutException).")
        raise HTTPException(status_code=504, detail="AI response timed out during resume evaluation. Please try again.")
    except Exception as e:
        logger.critical(f"An unhandled error occurred during resume processing: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Internal server error during resume processing: {e}")
    finally:
        if temp_file_path and os.path.exists(temp_file_path):
            os.remove(temp_file_path)
            logger.info(f"Cleaned up temporary file: {temp_file_path}")


# Global dictionary to store session states for each connected client
session_states = {}


@app.websocket("/ws/interview")
async def websocket_endpoint(websocket: WebSocket):
    client_id = id(websocket)
    session_states[client_id] = {
        "chat_history": [],
        "job_role": None,
        "language": "en-US",
        "job_description": None,
        "resume_content": None,
        "interview_questions": [],
        "current_question_index": 0,
        "interview_summary": None,
        "interview_started": False,
        "interview_complete": False,
        "cv_questions_asked": 0,
        "general_questions_asked": 0,
        "total_questions_limit": 4
    }
    logger.info(f"WebSocket connection established: {client_id}")
    await websocket.accept()
    logger.info("connection open")

    try:
        while True:
            message = await websocket.receive_json()
            logger.info(f"Received WebSocket message from client {client_id}, type: {message['type']}")

            session_state = session_states[client_id]

            if message["type"] == "start_interview":
                session_state["job_role"] = message["data"]["jobRole"]
                session_state["language"] = message["data"]["language"]
                session_state["job_description"] = message["data"].get("jobDescription", "")
                session_state["resume_content"] = message["data"].get("resumeContent", "")
                try:
                    q_count = int(message["data"].get("questionCount") or 0)
                    session_state["total_questions_limit"] = max(1, min(20, q_count)) if q_count > 0 else 4
                except Exception:
                    session_state["total_questions_limit"] = 4
                session_state["interview_started"] = True
                session_state["interview_complete"] = False
                session_state["interview_questions"] = []
                session_state["current_question_index"] = 0
                session_state["chat_history"] = []
                session_state["interview_summary"] = None
                session_state["cv_questions_asked"] = 0
                session_state["general_questions_asked"] = 0

                initial_prompt = f"""
You are an AI Interview Coach for a {session_state['job_role']} position.
The job description is: {session_state['job_description']}
The candidate's resume content is: {session_state['resume_content']}

Your first task is to ask a question to verify a *personal detail or general experience* mentioned in their resume.
Make the conversation personal and engaging. Start the question with a phrase like 'I noticed on your resume...' or 'Could you tell me more about...'
The question should be concise and professional. Please respond in {session_state['language']}.
""".strip()

                session_state["chat_history"].append({"role": "user", "parts": [{"text": initial_prompt}]})

                try:
                    logger.info(f"Calling HuggingFace API for first question (personal CV) for client {client_id}...")
                    question_prompt = initial_prompt + "\n\nReturn only the question as plain text."
                    question = await hf_generate_text(question_prompt, max_new_tokens=128, temperature=0.7)
                    logger.info(f"Received first question from HuggingFace for client {client_id}.")
                    session_state["chat_history"].append({"role": "model", "parts": [{"text": question}]})
                    session_state["interview_questions"].append({"question": question, "answer": "", "feedback": ""})
                    session_state["cv_questions_asked"] += 1
                    await websocket.send_json({"type": "question", "data": question})
                    logger.info(f"Sent first personalized CV question to client {client_id}")
                except httpx.TimeoutException:
                    logger.error(f"HuggingFace API call for first question timed out for client {client_id}.")
                    await websocket.send_json({"type": "error", "data": "AI response timed out for first question. Please try again."})
                except Exception as e:
                    logger.error(f"Error generating first question for client {client_id}: {e}", exc_info=True)
                    await websocket.send_json({"type": "error", "data": f"Failed to generate first question: {e}"})

            elif message["type"] == "audio_chunk":
                logger.warning("Received 'audio_chunk' type, which is not expected for continuous streaming.")
                await websocket.send_json({"type": "error", "data": "Unexpected audio chunk received. Please ensure full audio blob is sent on stop."})

            elif message["type"] == "audio_blob":
                audio_data = message["data"]
                audio_bytes = base64.b64decode(audio_data.split(",")[1])

                try:
                    # Load the audio from bytes
                    audio_segment = AudioSegment.from_file(io.BytesIO(audio_bytes), format="webm")
                except Exception as e:
                    logger.error(f"Error loading audio blob for client {client_id}: {e}", exc_info=True)
                    await websocket.send_json({"type": "error", "data": f"Audio loading error: {e}"})
                    continue

                # If no audio detected at all
                if len(audio_segment) <= 0:
                    logger.warning("Received audio blob but it was empty or contained no discernible sound.")
                    await websocket.send_json({"type": "transcription", "data": "No discernible speech detected. Please speak clearly."})
                    continue

                # Remove silence and convert to wav for STT
                audio_chunks_list = silence.split_on_silence(
                    audio_segment,
                    min_silence_len=500,
                    silence_thresh=-35,
                    keep_silence=100
                )

                trimmed_audio = AudioSegment.empty()
                if audio_chunks_list:
                    for chunk in audio_chunks_list:
                        trimmed_audio += chunk
                else:
                    logger.warning("No non-silent audio detected after splitting.")
                    await websocket.send_json({"type": "transcription", "data": "No discernible speech detected."})
                    continue

                if len(trimmed_audio) == 0:
                    logger.warning("Trimmed audio is empty after silence removal.")
                    await websocket.send_json({"type": "transcription", "data": "No discernible speech detected."})
                    continue

                wav_audio_bytes_io = io.BytesIO()
                trimmed_audio.export(wav_audio_bytes_io, format="wav")
                wav_audio_bytes_io.seek(0)

                # Speech-to-text and interview logic
                try:
                    with sr.AudioFile(wav_audio_bytes_io) as source:
                        audio_listened = r.record(source)
                    try:
                        transcription = r.recognize_google(audio_listened, language=session_state["language"])
                    except sr.UnknownValueError:
                        logger.warning(f"Speech recognition could not understand audio for client {client_id}.")
                        await websocket.send_json({"type": "transcription", "data": "No discernible speech detected. Please speak clearly."})
                        continue
                    except sr.RequestError as e:
                        logger.error(f"Speech recognition service request failed for client {client_id}: {e}", exc_info=True)
                        await websocket.send_json({"type": "error", "data": "Speech-to-text service is unavailable. Please type your answer or try dictation again later."})
                        continue

                    logger.info(f"Transcription for client {client_id}: {transcription}")
                    await websocket.send_json({"type": "transcription", "data": transcription})

                    if session_state["interview_questions"]:
                        session_state["interview_questions"][session_state["current_question_index"]]["answer"] = transcription

                    # --- Determine Next Question Type and Generate Prompt ---
                    next_question_prompt = ""
                    current_total_questions = len(session_state["interview_questions"])

                    if current_total_questions < session_state["total_questions_limit"]:
                        if session_state["cv_questions_asked"] == 1:
                            next_question_prompt = f"""
You are an AI Interview Coach for a {session_state['job_role']} position.
The job description is: {session_state['job_description']}
The candidate's resume content is: {session_state['resume_content']}
The candidate just answered the question: "{session_state['interview_questions'][session_state['current_question_index']]['question']}"
Candidate's answer: "{transcription}"

Now, your next task is to ask a question to verify a *specific skill or project experience* mentioned in their resume.
Make the conversation personal and engaging. Start the question with a phrase like 'As you mentioned in your CV, you have experience with...' or 'Regarding your project on X, could you elaborate on...'.
Ensure this question is different from the previous CV question.
The question should be concise and professional. Please respond in {session_state['language']}.
""".strip()
                            session_state["cv_questions_asked"] += 1
                        elif session_state["cv_questions_asked"] == 2 and session_state["general_questions_asked"] < 2:
                            next_question_prompt = f"""
You are an AI Interview Coach for a {session_state['job_role']} position.
The job description is: {session_state['job_description']}
The candidate's resume content is: {session_state['resume_content']}
The candidate just answered the question: "{session_state['interview_questions'][session_state['current_question_index']]['question']}"
Candidate's answer: "{transcription}"

Now, ask a *general interview question* relevant to the {session_state['job_role']} role and the job description.
This question should not be directly about their resume content.
Make the conversation personal and engaging.
The question should be concise and professional. Please respond in {session_state['language']}.
""".strip()
                            session_state["general_questions_asked"] += 1
                        else:
                            next_question_prompt = f"""
You are an AI Interview Coach for a {session_state['job_role']} position.
The job description is: {session_state['job_description']}
The candidate's resume content is: {session_state['resume_content']}
The candidate just answered the question: "{session_state['interview_questions'][session_state['current_question_index']]['question']}"
Candidate's answer: "{transcription}"

Ask the next relevant interview question for a {session_state['job_role']} role,
considering the job description and resume.
Make the conversation personal and engaging.
The question should be concise and professional. Please respond in {session_state['language']}.
""".strip()
                    else:
                        next_question_prompt = None

                    feedback_and_next_question_prompt = f"""
You are an AI Interview Coach for a {session_state['job_role']} position.
The job description is: {session_state['job_description']}
The candidate's resume content is: {session_state['resume_content']}
The candidate just answered the question: "{session_state['interview_questions'][session_state['current_question_index']]['question']}"
Candidate's answer: "{transcription}"

Provide constructive feedback on their answer. Focus on clarity, completeness, relevance, and impact.
""".strip()

                    if next_question_prompt:
                        feedback_and_next_question_prompt += f"""

After the feedback, ask the next question based on the following instruction:
{next_question_prompt}
"""
                    else:
                        feedback_and_next_question_prompt += """

This is the final question of the interview. Do not ask a new question.
"""

                    feedback_and_next_question_prompt += f"""

The feedback and question should be concise and professional.
Please respond in {session_state['language']}.

Your response should be a JSON object with the following structure:
{{
    "feedback": "string",
    "next_question": "string | null"
}}
"""

                    session_state["chat_history"].append({"role": "user", "parts": [{"text": feedback_and_next_question_prompt}]})

                    try:
                        logger.info(f"Calling HuggingFace API for feedback/next question for client {client_id} (audio input).")
                        feedback_data = await hf_generate_json(feedback_and_next_question_prompt, max_new_tokens=256, temperature=0.4)
                        logger.info(f"Received feedback/next question from HuggingFace for client {client_id} (audio input).")

                        feedback_text = feedback_data.get("feedback", "No feedback provided.")
                        next_question_text = feedback_data.get("next_question")

                        if next_question_prompt and (not next_question_text or not str(next_question_text).strip()):
                            try:
                                fallback_prompt = next_question_prompt + "\n\nReturn only the question as plain text."
                                next_question_text = await hf_generate_text(fallback_prompt, max_new_tokens=128, temperature=0.6)
                            except Exception:
                                next_question_text = None

                        session_state["interview_questions"][session_state["current_question_index"]]["feedback"] = feedback_text
                        session_state["chat_history"].append({"role": "model", "parts": [{"text": feedback_text}]})

                        if next_question_text:
                            session_state["chat_history"].append({"role": "model", "parts": [{"text": next_question_text}]})
                            session_state["current_question_index"] += 1
                            session_state["interview_questions"].append(
                                {"question": next_question_text, "answer": "", "feedback": ""}
                            )
                            await websocket.send_json({"type": "feedback", "feedback": feedback_text, "next_question": next_question_text})
                            logger.info(f"Sent feedback and next question to client {client_id}")
                        else:
                            session_state["interview_complete"] = True
                            await websocket.send_json({"type": "feedback", "feedback": feedback_text, "next_question": None})
                            logger.info(f"Sent final feedback to client {client_id}, interview complete.")

                            summary_prompt = f"""
Based on the following interview transcript for a {session_state['job_role']} position,
considering the job description: {session_state['job_description']}
and the candidate's resume: {session_state['resume_content']},
provide a comprehensive summary of the candidate's performance and key areas for improvement.
Structure the summary with clear headings like "Overall Performance", "Strengths", "Areas for Improvement", and "Actionable Tips".
Use Markdown formatting for readability.
The summary should be in {session_state['language']}.

Interview Transcript:
""".strip()

                            for i, item in enumerate(session_state["interview_questions"]):
                                summary_prompt += f"\nQ{i+1}: {item['question']}\nAnswer: {item['answer']}\nFeedback: {item['feedback']}\n"

                            session_state["chat_history"].append({"role": "user", "parts": [{"text": summary_prompt}]})

                            try:
                                logger.info(f"Calling HuggingFace API for interview summary for client {client_id}.")
                                summary_text = await hf_generate_text(summary_prompt, max_new_tokens=512, temperature=0.5)
                                logger.info(f"Received interview summary from HuggingFace for client {client_id}.")
                                session_state["interview_summary"] = summary_text
                                await websocket.send_json({"type": "summary", "data": summary_text})
                                logger.info(f"Sent interview summary to client {client_id}")
                                await websocket.send_json({"type": "interview_complete"})
                            except httpx.TimeoutException:
                                logger.error(f"HuggingFace API call for interview summary timed out for client {client_id}.")
                                await websocket.send_json({"type": "error", "data": "AI response timed out. Please try again."})
                            except Exception as e:
                                logger.error(f"Error generating interview summary for client {client_id}: {e}", exc_info=True)
                                await websocket.send_json({"type": "error", "data": f"Failed to generate summary: {e}"})

                    except httpx.TimeoutException:
                        logger.error(f"HuggingFace API call for feedback/next question timed out for client {client_id} (audio input).")
                        await websocket.send_json({"type": "error", "data": "AI response timed out. Please try again."})
                    except Exception as e:
                        logger.error(f"Error during transcription or feedback generation for client {client_id}: {e}", exc_info=True)
                        await websocket.send_json({"type": "error", "data": f"Processing error: {e}"})

                except Exception as e:
                    logger.error(f"Error processing audio blob for client {client_id}: {e}", exc_info=True)
                    await websocket.send_json({"type": "error", "data": f"Audio processing error: {e}"})

            elif message["type"] == "text_answer":
                text_answer = message["data"]["answer"]
                logger.info(f"Received text answer from client {client_id}: {text_answer}")

                if session_state["interview_questions"]:
                    session_state["interview_questions"][session_state["current_question_index"]]["answer"] = text_answer

                next_question_prompt = ""
                current_total_questions = len(session_state["interview_questions"])

                if current_total_questions < session_state["total_questions_limit"]:
                    if session_state["cv_questions_asked"] == 1:
                        next_question_prompt = f"""
You are an AI Interview Coach for a {session_state['job_role']} position.
The job description is: {session_state['job_description']}
The candidate's resume content is: {session_state['resume_content']}
The candidate just answered the question: "{session_state['interview_questions'][session_state['current_question_index']]['question']}"
Candidate's answer: "{text_answer}"

Now, your next task is to ask a question to verify a *specific skill or project experience* mentioned in their resume.
Make the conversation personal and engaging. Start the question with a phrase like 'As you mentioned in your CV, you have experience with...' or 'Regarding your project on X, could you elaborate on...'.
Ensure this question is different from the previous CV question.
The question should be concise and professional. Please respond in {session_state['language']}.
""".strip()
                        session_state["cv_questions_asked"] += 1
                    elif session_state["cv_questions_asked"] == 2 and session_state["general_questions_asked"] < 2:
                        next_question_prompt = f"""
You are an AI Interview Coach for a {session_state['job_role']} position.
The job description is: {session_state['job_description']}
The candidate's resume content is: {session_state['resume_content']}
The candidate just answered the question: "{session_state['interview_questions'][session_state['current_question_index']]['question']}"
Candidate's answer: "{text_answer}"

Now, ask a *general interview question* relevant to the {session_state['job_role']} role and the job description.
This question should not be directly about their resume content.
Make the conversation personal and engaging.
The question should be concise and professional. Please respond in {session_state['language']}.
""".strip()
                        session_state["general_questions_asked"] += 1
                    else:
                        next_question_prompt = f"""
You are an AI Interview Coach for a {session_state['job_role']} position.
The job description is: {session_state['job_description']}
The candidate's resume content is: {session_state['resume_content']}
The candidate just answered the question: "{session_state['interview_questions'][session_state['current_question_index']]['question']}"
Candidate's answer: "{text_answer}"

Ask the next relevant interview question for a {session_state['job_role']} role,
considering the job description and resume.
Make the conversation personal and engaging.
The question should be concise and professional. Please respond in {session_state['language']}.
""".strip()
                else:
                    next_question_prompt = None

                feedback_and_next_question_prompt = f"""
You are an AI Interview Coach for a {session_state['job_role']} position.
The job description is: {session_state['job_description']}
The candidate's resume content is: {session_state['resume_content']}
The candidate just answered the question: "{session_state['interview_questions'][session_state['current_question_index']]['question']}"
Candidate's answer: "{text_answer}"

Provide constructive feedback on their answer. Focus on clarity, completeness, relevance, and impact.
""".strip()

                if next_question_prompt:
                    feedback_and_next_question_prompt += f"""

After the feedback, ask the next question based on the following instruction:
{next_question_prompt}
"""
                else:
                    feedback_and_next_question_prompt += """

This is the final question of the interview. Do not ask a new question.
"""

                feedback_and_next_question_prompt += f"""

The feedback and question should be concise and professional.
Please respond in {session_state['language']}.

Your response should be a JSON object with the following structure:
{{
    "feedback": "string",
    "next_question": "string | null"
}}
"""

                session_state["chat_history"].append({"role": "user", "parts": [{"text": feedback_and_next_question_prompt}]})

                try:
                    logger.info(f"Calling HuggingFace API for feedback/next question for client {client_id} (text input).")
                    feedback_data = await hf_generate_json(feedback_and_next_question_prompt, max_new_tokens=256, temperature=0.4)
                    logger.info(f"Received feedback/next question from HuggingFace for client {client_id} (text input).")

                    feedback_text = feedback_data.get("feedback", "No feedback provided.")
                    next_question_text = feedback_data.get("next_question")

                    if next_question_prompt and (not next_question_text or not str(next_question_text).strip()):
                        try:
                            fallback_prompt = next_question_prompt + "\n\nReturn only the question as plain text."
                            next_question_text = await hf_generate_text(fallback_prompt, max_new_tokens=128, temperature=0.6)
                        except Exception:
                            next_question_text = None

                    session_state["interview_questions"][session_state["current_question_index"]]["feedback"] = feedback_text
                    session_state["chat_history"].append({"role": "model", "parts": [{"text": feedback_text}]})

                    if next_question_text:
                        session_state["chat_history"].append({"role": "model", "parts": [{"text": next_question_text}]})
                        session_state["current_question_index"] += 1
                        session_state["interview_questions"].append(
                            {"question": next_question_text, "answer": "", "feedback": ""}
                        )
                        await websocket.send_json({"type": "feedback", "feedback": feedback_text, "next_question": next_question_text})
                        logger.info(f"Sent feedback and next question (text) to client {client_id}")
                    else:
                        session_state["interview_complete"] = True
                        await websocket.send_json({"type": "feedback", "feedback": feedback_text, "next_question": None})
                        logger.info(f"Sent final feedback (text) to client {client_id}, interview complete.")

                        summary_prompt = f"""
Based on the following interview transcript for a {session_state['job_role']} position,
considering the job description: {session_state['job_description']},
and the candidate's resume: {session_state['resume_content']},
provide a comprehensive summary of the candidate's performance and key areas for improvement.
Structure the summary with clear headings like "Overall Performance", "Strengths", "Areas for Improvement", and "Actionable Tips".
Use Markdown formatting for readability.
The summary should be in {session_state['language']}.

Interview Transcript:
""".strip()

                        for i, item in enumerate(session_state["interview_questions"]):
                            summary_prompt += f"\nQ{i+1}: {item['question']}\nAnswer: {item['answer']}\nFeedback: {item['feedback']}\n"

                        session_state["chat_history"].append({"role": "user", "parts": [{"text": summary_prompt}]})

                        try:
                            logger.info(f"Calling HuggingFace API for interview summary for client {client_id}.")
                            summary_text = await hf_generate_text(summary_prompt, max_new_tokens=512, temperature=0.5)
                            logger.info(f"Received interview summary from HuggingFace for client {client_id}.")
                            session_state["interview_summary"] = summary_text
                            await websocket.send_json({"type": "summary", "data": summary_text})
                            logger.info(f"Sent interview summary (text) to client {client_id}")
                            await websocket.send_json({"type": "interview_complete"})
                        except httpx.TimeoutException:
                            logger.error(f"HuggingFace API call for interview summary timed out for client {client_id}.")
                            await websocket.send_json({"type": "error", "data": "AI response timed out. Please try again."})
                        except Exception as e:
                            logger.error(f"Error generating interview summary for client {client_id}: {e}", exc_info=True)
                            await websocket.send_json({"type": "error", "data": f"Failed to generate summary: {e}"})

                except httpx.TimeoutException:
                    logger.error(f"HuggingFace API call for feedback/next question timed out for client {client_id} (text input).")
                    await websocket.send_json({"type": "error", "data": "AI response timed out. Please try again."})
                except Exception as e:
                    logger.error(f"Error during text answer processing or feedback generation for client {client_id}: {e}", exc_info=True)
                    await websocket.send_json({"type": "error", "data": f"Processing error: {e}"})

            else:
                logger.warning(f"Unexpected WebSocket message type: {message['type']}")
                await websocket.send_json({"type": "error", "data": f"Unexpected WebSocket message type: {message['type']}"})

    except WebSocketDisconnect:
        logger.info(f"Client disconnected from WebSocket. ID: {client_id}")
        if client_id in session_states:
            del session_states[client_id]
            logger.info(f"Cleaned up session state for disconnected client: {client_id}")
    except RuntimeError as e:
        logger.warning(f"RuntimeError in websocket endpoint (likely connection closed): {e}")
    except Exception as e:
        logger.critical(f"An unhandled error occurred in WebSocket endpoint: {e}", exc_info=True)
    finally:
        logger.info("WebSocket connection handler exiting.")


class DocumentSummaryRequest(BaseModel):
    applicant_name: str
    job_role: str
    job_description: str
    resume_content: str
    ats_evaluation: dict
    interview_questions: list
    interview_summary: str
    language: str
    final_score: int | None = None
    resume_score: int | None = None
    interview_score: int | None = None
    weight_resume: float | None = None
    weight_interview: float | None = None
    interview_started_at: str | None = None
    interview_completed_at: str | None = None


class RankingApplicantItem(BaseModel):
    rank: int
    candidate_name: str
    candidate_email: str | None = None
    final_score: int | None = None
    resume_score: int | None = None
    interview_score: int | None = None
    qualification_assessment: str | None = None
    strengths: list | None = None
    weaknesses: list | None = None
    interview_summary: str | None = None
    applied_at: str | None = None
    completed_at: str | None = None


class RankingReportRequest(BaseModel):
    job_title: str
    job_description: str | None = None
    generated_at: str | None = None
    applicants: list[RankingApplicantItem]


def detect_likely_ai_answer(answer: str) -> tuple[bool, list[str]]:
    raw = str(answer or "").strip()
    text = re.sub(r"\s+", " ", raw.lower())
    if not text:
        return False, []

    words = re.findall(r"[a-z0-9']+", text)
    sentences = [s.strip() for s in re.split(r"[.!?]+", raw) if s.strip()]
    reasons: list[str] = []
    score = 0
    ai_phrases = [
        "as an ai",
        "as a language model",
        "i don't have personal experience",
        "i do not have personal experience",
        "i don't have real-world experience",
        "i do not have real-world experience",
        "in today's fast-paced",
        "it is important to note",
        "in conclusion",
        "overall,",
        "furthermore",
        "moreover",
        "additionally",
        "leveraging",
        "robust and scalable",
        "best practices",
        "cross-functional teams",
        "seamless integration",
        "optimize performance",
        "proactive approach",
        "continuous improvement",
        "stakeholders",
        "ensure alignment",
        "deliver high-quality",
        "scalable solution",
        "efficient and effective",
        "comprehensive understanding",
        "real-world scenario",
        "critical thinking",
        "problem-solving skills",
        "collaborate closely",
        "industry standards",
        "mitigate risks",
        "drive business value",
    ]
    phrase_hits = [phrase for phrase in ai_phrases if phrase in text]
    if len(phrase_hits) >= 2:
        score += 4 if len(phrase_hits) >= 4 else 2
        reasons.append("uses multiple common AI-style phrases")
    if any(phrase.startswith("as an ai") or "language model" in phrase for phrase in phrase_hits):
        score += 6
        reasons.append("contains direct AI/language-model wording")

    first_person_matches = re.findall(
        r"\b(i|my|me|we|our|at my|in my|when i|i built|i used|i worked|i implemented|i learned|i designed|i fixed|i tested|i created)\b",
        raw,
        flags=re.IGNORECASE,
    )
    concrete_matches = re.findall(
        r"\b\d+%?|\b(api|database|sql|python|node|java|docker|aws|azure|postgres|mongodb|redis|git|project|company|team|client|user|bug|endpoint|table|query|figma|pcb|circuit|sensor|controller|altium|eagle|kicad|html|css|react)\b",
        raw,
        flags=re.IGNORECASE,
    )
    if len(words) >= 60 and not first_person_matches:
        score += 2
        reasons.append("long answer with no personal experience signals")
    if len(words) >= 70 and len(concrete_matches) < 2:
        score += 2
        reasons.append("long answer with few concrete technical details")

    generic_hits = len(re.findall(
        r"\b(i would|one should|it is essential|it is important|a good approach|the key is|this involves)\b",
        raw,
        flags=re.IGNORECASE,
    ))
    if generic_hits >= 2:
        score += 4 if generic_hits >= 4 else 2
        reasons.append("mostly generic advisory language")

    comma_count = raw.count(",")
    if len(words) >= 80 and comma_count >= 6 and len(first_person_matches) <= 1:
        score += 2
        reasons.append("overly polished generic structure")

    transition_hits = len(re.findall(
        r"\b(firstly|secondly|thirdly|moreover|furthermore|additionally|therefore|consequently|ultimately|in summary|in conclusion)\b",
        raw,
        flags=re.IGNORECASE,
    ))
    if transition_hits >= 3:
        score += 2
        reasons.append("formulaic essay-style transitions")

    list_like_hits = len(re.findall(
        r"\b(first|second|third|finally|step one|step two|key considerations include|several factors)\b",
        raw,
        flags=re.IGNORECASE,
    ))
    if list_like_hits >= 3 and len(words) >= 55:
        score += 2
        reasons.append("structured like a generated checklist")

    average_sentence_length = (len(words) / len(sentences)) if sentences else len(words)
    if len(words) >= 80 and average_sentence_length >= 22 and len(first_person_matches) <= 1:
        score += 2
        reasons.append("unusually polished long-form phrasing")

    if len(words) >= 65 and len(first_person_matches) <= 1 and len(concrete_matches) <= 1 and len(phrase_hits) >= 1:
        score += 2
        reasons.append("generic answer with low personal and technical specificity")

    return score >= 4, reasons


def clean_report_text(value) -> str:
    text = str(value or "")
    replacements = {
        "\u2013": "-",
        "\u2014": "-",
        "\u2022": "-",
        "\u00a0": " ",
        "\ufe0f": "",
    }
    for old, new in replacements.items():
        text = text.replace(old, new)
    text = re.sub(r"[\U0001F300-\U0001FAFF\u2600-\u27BF]+", "", text)
    text = re.sub(r"\?{2,}", "", text)
    text = re.sub(r"\\([[\](){}])", r"\1", text)
    text = re.sub(r"^\s*-{3,}\s*$", "", text, flags=re.MULTILINE)
    text = re.sub(r"\*\*([^*]+)\*\*", r"\1", text)
    text = re.sub(r"__([^_]+)__", r"\1", text)
    text = re.sub(r"(?<!\w)\*([^*\n]+)\*(?!\w)", r"\1", text)
    text = re.sub(r"(?<!\w)_([^_\n]+)_(?!\w)", r"\1", text)
    text = re.sub(r"`([^`]+)`", r"\1", text)
    text = re.sub(r"^\s{0,3}#{1,6}\s*", "", text, flags=re.MULTILINE)
    text = re.sub(r"^\s*[-*+]\s+", "- ", text, flags=re.MULTILINE)
    text = re.sub(r"^\s*\d+[.)]\s+", "- ", text, flags=re.MULTILINE)
    text = re.sub(r"\n{3,}", "\n\n", text)
    text = text.strip()
    if text == "?":
        return "-"
    return text


def add_clean_paragraphs(doc, text, fallback: str = "Not available."):
    cleaned = clean_report_text(text)
    if not cleaned:
        doc.add_paragraph(fallback)
        return
    for raw_line in cleaned.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        if line == "?":
            line = "-"
        if line.startswith("- "):
            bullet_text = line[2:].strip()
            if bullet_text:
                doc.add_paragraph(bullet_text, style="List Bullet")
        else:
            doc.add_paragraph(line)


def add_bullet_list(doc, items):
    for item in items or []:
        text = clean_report_text(item)
        if text == "?":
            text = "-"
        if text:
            doc.add_paragraph(text, style="List Bullet")



@app.post("/generate_summary_document")
@app.post("/generate_summary_document")
async def legacy_generate_summary_document(request: DocumentSummaryRequest):
    """
    Endpoint expected by the frontend to generate a professional DOCX report
    with ATS evaluation + interview Q/A + summary.
    """
    # Ensure python-docx is available
    if Document is None:
        raise HTTPException(
            status_code=500,
            detail="python-docx is not installed. Please `pip install python-docx`.",
        )

    # --- Derive a safer interview score based on answer quality ---
    safe_interview_score = None
    try:
        qas = request.interview_questions or []
        total_q = len(qas)
        if total_q > 0:
            trivial_answers = {
                "no",
                "no.",
                "yes",
                "yes.",
                "ok",
                "ok.",
                "okay",
                "n/a",
                "na",
                "none",
                "nothing",
                "i don't know",
                "i dont know",
                "idk",
                "idk.",
            }
            score_total = 0
            ai_flagged_count = 0
            for qa in qas:
                ans = str((qa.get("answer") or "")).strip().lower()
                normalized = re.sub(r"\s+", " ", ans)
                feedback = re.sub(r"\s+", " ", str((qa.get("feedback") or "")).strip().lower())
                question = re.sub(r"\s+", " ", str((qa.get("question") or "")).strip().lower())
                if not normalized:
                    continue
                ai_detected, _ai_reasons = detect_likely_ai_answer(normalized)
                if ai_detected:
                    qa["ai_detected"] = True
                    qa["ai_detection_reasons"] = _ai_reasons
                    ai_flagged_count += 1
                    continue
                if "no answer submitted before the timer ended" in normalized:
                    continue
                if "no discernible speech detected" in normalized:
                    continue
                if any(bad in feedback for bad in [
                    "not relevant",
                    "not directly related",
                    "unrelated",
                    "lacked detail",
                    "lack of detail",
                    "lacks specific",
                    "lacked specific",
                    "incomplete",
                    "unclear",
                    "doesn't seem to address",
                    "does not seem to address",
                    "didn't address",
                    "did not address",
                    "didn't provide",
                    "did not provide",
                    "unable to provide",
                    "more detailed and relevant",
                    "clear and concise answer",
                    "please try to focus",
                    "could you try again",
                    "mix of unrelated statements",
                    "lack of understanding",
                    "indicates a lack",
                    "not satisfactory",
                    "requires significant improvement",
                    "does not answer",
                    "doesn't answer",
                    "could be improved",
                    "not enough",
                    "doesn't quite fit",
                    "does not quite fit",
                    "failed to provide",
                    "failed to answer",
                    "lacks clarity",
                    "lack clarity",
                    "lacks completeness",
                    "lacks relevance",
                    "not suitable",
                    "poor answer",
                    "weak answer",
                    "evasive",
                    "brief",
                    "didn't explain",
                    "did not explain",
                    "didn't demonstrate",
                    "did not demonstrate",
                    "would have provided",
                    "should have provided",
                    "not aligned",
                    "no suitable",
                    "no appropriate",
                ]):
                    continue
                if normalized in trivial_answers:
                    continue
                if any(bad in normalized for bad in [
                    "i guess i lied",
                    "i lied",
                    "no i cannot",
                    "no, i cannot",
                    "cannot help in this role",
                    "cannot",
                    "can't",
                    "canot",
                    "don't know",
                    "dont know",
                    "didn't happen",
                    "did not happen",
                    "never happened",
                    "by mistake",
                    "i don't have",
                    "i do not have",
                    "no experience",
                    "no relevant",
                    "nothing to say",
                    "i am sorry",
                    "im sorry",
                    "what do you mean",
                    "not sure",
                    "no idea",
                    "don't even know",
                    "dont even know",
                    "cannot tell you",
                    "can't tell you",
                    "cannot walk you through",
                    "can't walk you through",
                    "i cannot walk",
                    "i can't walk",
                    "i cannot describe",
                    "i can't describe",
                    "i cannot explain",
                    "i can't explain",
                    "i cannot answer",
                    "i can't answer",
                    "no major projects",
                    "my name is postman",
                ]):
                    continue
                words = re.findall(r"[a-z0-9']+", normalized)
                if len(words) < 18:
                    continue
                unique_words = set(words)
                if len(unique_words) < 10:
                    continue
                if max((len(word) for word in words), default=0) < 4:
                    continue
                repeated_count = len(words) - len(unique_words)
                if len(words) >= 8 and repeated_count / len(words) > 0.55:
                    continue
                positive_feedback_signals = [
                    "good answer",
                    "strong answer",
                    "relevant answer",
                    "clear answer",
                    "specific example",
                    "good example",
                    "well explained",
                    "well-structured",
                    "demonstrates",
                    "shows understanding",
                    "shows your understanding",
                    "solid",
                    "effective answer",
                    "appropriate answer",
                ]
                positive_hits = len([good for good in positive_feedback_signals if good in feedback])
                if positive_hits == 0:
                    continue
                answer_terms = {word for word in words if len(word) >= 5}
                question_terms = [word for word in re.findall(r"[a-z0-9']+", question) if len(word) >= 5]
                overlap = len([word for word in question_terms if word in answer_terms])
                concrete_markers = re.findall(
                    r"\b\d+%?|\b(project|system|tool|api|database|circuit|pcb|sensor|controller|component|testing|debugging|design|implemented|built|created|used|worked|resolved|measured|configured|deployed|prototype|schematic|altium|eagle|kicad|python|sql|docker|git|figma|react|html|css)\b",
                    normalized,
                    flags=re.IGNORECASE,
                )
                if overlap < 1 and len(concrete_markers) < 2:
                    continue
                answer_score = 35
                if len(words) >= 35:
                    answer_score += 10
                if len(words) >= 70:
                    answer_score += 10
                if len(unique_words) >= 25:
                    answer_score += 10
                if overlap >= 2:
                    answer_score += 10
                if len(concrete_markers) >= 3:
                    answer_score += 10
                if len(concrete_markers) >= 6:
                    answer_score += 10
                if re.search(
                    r"\b(i built|i used|i worked|i implemented|i designed|i fixed|i tested|i created|my project|in my internship|at my)\b",
                    normalized,
                    flags=re.IGNORECASE,
                ):
                    answer_score += 10
                if positive_hits >= 2:
                    answer_score += 10
                if re.search(
                    r"\b(challenge|problem|issue|bug|constraint|result|outcome|improved|reduced|increased|tested|validated)\b",
                    normalized,
                    flags=re.IGNORECASE,
                ):
                    answer_score += 10
                if any(weak in feedback for weak in [
                    "could improve",
                    "could be stronger",
                    "needs more detail",
                    "more detail",
                    "partially",
                    "somewhat",
                    "limited",
                    "missing",
                ]):
                    answer_score = min(answer_score, 60)
                if len(words) < 70:
                    answer_score = min(answer_score, 85)
                if not re.search(
                    r"\b(strong answer|excellent answer|outstanding answer|perfect answer|exceptional answer)\b",
                    feedback,
                    flags=re.IGNORECASE,
                ):
                    answer_score = min(answer_score, 85)
                if not re.search(
                    r"\b(result|outcome|improved|reduced|increased|validated|measured|fixed|resolved)\b",
                    normalized,
                    flags=re.IGNORECASE,
                ):
                    answer_score = min(answer_score, 90)
                score_total += max(0, min(100, answer_score))
            safe_interview_score = max(0, min(100, int(round(score_total / total_q))))
    except Exception:
        safe_interview_score = None

    interview_score_for_report = None
    if safe_interview_score is not None:
        interview_score_for_report = int(safe_interview_score)
    elif getattr(request, "interview_score", None) is not None:
        interview_score_for_report = int(request.interview_score)

    resume_score_for_report = None
    if getattr(request, "resume_score", None) is not None:
        resume_score_for_report = int(request.resume_score)

    report_final_score = None
    if resume_score_for_report is not None and interview_score_for_report is not None:
        wr = request.weight_resume
        wi = request.weight_interview
        if wr is not None and wi is not None:
            try:
                wr = float(wr)
                wi = float(wi)
                total = wr + wi
                if total > 0:
                    wr = wr / total
                    wi = wi / total
                    report_final_score = int(round(resume_score_for_report * wr + interview_score_for_report * wi))
            except Exception:
                report_final_score = None
        if report_final_score is None and safe_interview_score is not None and (wr is None or wi is None):
            report_final_score = int(round((resume_score_for_report + interview_score_for_report) / 2))
    if report_final_score is None and getattr(request, "final_score", None) is not None:
        report_final_score = int(request.final_score)

    def _safe_filename(name: str) -> str:
        name = (name or "Candidate").strip()
        name = re.sub(r"[^A-Za-z0-9 _-]+", "", name)
        name = re.sub(r"\s+", "_", name).strip("_")
        return name or "Candidate"

    def _parse_iso_dt(value: str | None) -> datetime | None:
        if not value:
            return None
        try:
            cleaned = value.replace("Z", "+00:00")
            return datetime.fromisoformat(cleaned)
        except Exception:
            return None

    try:
        doc = Document()

        # Title and date
        doc.add_heading("AI Hiring Evaluation Report", level=1)
        report_date = datetime.now().strftime("%d %B %Y")
        doc.add_paragraph(f"Report Date: {report_date}")

        # Candidate & Application Details
        doc.add_heading("Candidate & Application Details", level=2)
        doc.add_paragraph(f"Candidate Name: {request.applicant_name}")
        doc.add_paragraph(f"Applied Position: {request.job_role}")

        started_at = _parse_iso_dt(getattr(request, "interview_started_at", None))
        completed_at = _parse_iso_dt(getattr(request, "interview_completed_at", None))
        if started_at or completed_at:
            doc.add_heading("Interview Timing", level=2)
            if started_at:
                doc.add_paragraph(f"Interview Start: {started_at.strftime('%d %B %Y, %H:%M:%S')}")
            if completed_at:
                doc.add_paragraph(f"Interview End: {completed_at.strftime('%d %B %Y, %H:%M:%S')}")
            if started_at and completed_at:
                duration = completed_at - started_at
                minutes, seconds = divmod(int(duration.total_seconds()), 60)
                doc.add_paragraph(f"Duration: {minutes}m {seconds}s")

        doc.add_heading("Score Summary", level=2)
        score_table = doc.add_table(rows=1, cols=2)
        score_table.rows[0].cells[0].text = "Metric"
        score_table.rows[0].cells[1].text = "Score"
        if report_final_score is not None:
            row = score_table.add_row().cells
            row[0].text = "Final Score"
            row[1].text = f"{int(report_final_score)}/100"
        if resume_score_for_report is not None:
            row = score_table.add_row().cells
            row[0].text = "Resume Score"
            row[1].text = f"{int(resume_score_for_report)}/100"
        if interview_score_for_report is not None:
            row = score_table.add_row().cells
            row[0].text = "Interview Score"
            row[1].text = f"{int(interview_score_for_report)}/100"
        if request.weight_resume is not None and request.weight_interview is not None:
            row = score_table.add_row().cells
            row[0].text = "Weights (Resume/Interview)"
            row[1].text = f"{request.weight_resume:.2f} / {request.weight_interview:.2f}"

        doc.add_heading("Executive Summary", level=2)
        if report_final_score is not None:
            doc.add_paragraph(
                f"Overall score is {int(report_final_score)}/100, combining resume alignment and interview performance. "
                "See the sections below for detailed evaluation, strengths, and improvement areas."
            )
        else:
            doc.add_paragraph(
                "This report summarizes the candidate's resume evaluation and interview performance. "
                "See the sections below for detailed evaluation, strengths, and improvement areas."
            )

        # Job requirements
        if request.job_description:
            doc.add_heading("Job Requirements (Provided)", level=2)
            add_clean_paragraphs(doc, request.job_description)

        # Resume content
        doc.add_heading("Resume Content (Extracted)", level=2)
        add_clean_paragraphs(doc, request.resume_content, fallback="Not available.")

        # ATS evaluation
        ats = request.ats_evaluation or {}
        doc.add_heading("Resume ATS Evaluation", level=2)
        doc.add_paragraph(f"Match Score: {ats.get('match_score', 0)}%")
        assessment = (ats.get("qualification_assessment") or "").strip()
        if assessment:
            doc.add_paragraph(f"Assessment: {clean_report_text(assessment)}")

        strengths = ats.get("strengths") or []
        weaknesses = ats.get("weaknesses") or []
        keywords_matched = ats.get("keywords_matched") or []
        keywords_missing = ats.get("keywords_missing") or []

        if strengths:
            doc.add_paragraph("Strengths:")
            add_bullet_list(doc, strengths)
        if weaknesses:
            doc.add_paragraph("Areas for Improvement:")
            add_bullet_list(doc, weaknesses)
        if keywords_matched:
            doc.add_paragraph("Keywords Matched:")
            doc.add_paragraph(clean_report_text(", ".join(str(k) for k in keywords_matched)))
        if keywords_missing:
            doc.add_paragraph("Keywords Missing:")
            doc.add_paragraph(clean_report_text(", ".join(str(k) for k in keywords_missing)))

        # Interview Q/A
        doc.add_heading("Interview Questions, Answers, and Feedback", level=2)
        qas = request.interview_questions or []
        if qas:
            for idx, qa in enumerate(qas, start=1):
                q_text = (qa.get("question") or "").strip()
                a_text = (qa.get("answer") or "").strip()
                f_text = (qa.get("feedback") or "").strip()
                ai_detected, ai_reasons = detect_likely_ai_answer(a_text)
                if qa.get("ai_detected"):
                    ai_detected = True
                    ai_reasons = qa.get("ai_detection_reasons") or ai_reasons
                doc.add_paragraph(f"Q{idx}: {clean_report_text(q_text) or '-'}")
                doc.add_paragraph(f"Answer: {clean_report_text(a_text) or '-'}")
                if ai_detected:
                    reason_text = "; ".join(str(reason) for reason in ai_reasons) or "likely AI-generated answer pattern"
                    doc.add_paragraph(f"AI Detection: Likely AI-generated. This answer received 0 credit. Reasons: {clean_report_text(reason_text)}")
                else:
                    doc.add_paragraph("AI Detection: No strong AI-generation indicators detected.")
                doc.add_paragraph(f"Feedback: {clean_report_text(f_text) or '-'}")
                doc.add_paragraph("")
        else:
            doc.add_paragraph("No interview responses recorded.")

        # Summary & Recommendations
        doc.add_heading("Overall Interview Summary & Recommendations", level=2)
        summary_text = (request.interview_summary or "").strip()
        add_clean_paragraphs(doc, summary_text, fallback="No summary provided.")

        # Footer
        doc.add_paragraph("")
        footer_para = doc.add_paragraph("Generated automatically by Yaseen's AI Hiring Tool.")
        footer_para.alignment = WD_ALIGN_PARAGRAPH.CENTER

        # Stream as DOCX
        buffer = io.BytesIO()
        doc.save(buffer)
        buffer.seek(0)

        filename = f"{_safe_filename(request.applicant_name)}_Hiring_Report.docx"
        return StreamingResponse(
            buffer,
            media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            headers={"Content-Disposition": f'attachment; filename=\"{filename}\"'},
        )
    except Exception as e:
        logger.error(f"Error generating summary document: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Error generating document: {e}")


@app.post("/generate_ranking_report")
async def generate_ranking_report(request: RankingReportRequest):
    """
    Generates a DOCX shortlist report containing all applicants for a job,
    ordered from most qualified to least qualified.
    """
    if Document is None:
        raise HTTPException(
            status_code=500,
            detail="python-docx is not installed. Please `pip install python-docx`.",
        )

    def _safe_filename(name: str) -> str:
        name = (name or "Job").strip()
        name = re.sub(r"[^A-Za-z0-9 _-]+", "", name)
        name = re.sub(r"\s+", "_", name).strip("_")
        return name or "Job"

    def _fmt_score(value) -> str:
        try:
            return f"{int(value)}/100"
        except Exception:
            return "-"

    def _fmt_dt(value: str | None) -> str:
        if not value:
            return "-"
        try:
            parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
            return parsed.strftime("%d %b %Y, %H:%M")
        except Exception:
            return value

    try:
        ranked = sorted(
            request.applicants or [],
            key=lambda a: int(a.final_score or 0),
            reverse=True,
        )

        doc = Document()
        doc.add_heading("Ranked Applicants Report", level=1)
        generated_at = _fmt_dt(request.generated_at) if request.generated_at else datetime.now().strftime("%d %b %Y, %H:%M")
        doc.add_paragraph(f"Generated: {generated_at}")
        doc.add_paragraph(f"Job: {request.job_title}")
        doc.add_paragraph(f"Total applicants: {len(ranked)}")

        if not ranked:
            doc.add_paragraph("No applicants have applied for this job yet.")
        else:
            table = doc.add_table(rows=1, cols=8)
            headers = ["Rank", "Candidate", "Email", "Applied", "Completed", "Final", "Resume", "Interview"]
            for idx, header in enumerate(headers):
                table.rows[0].cells[idx].text = header

            for idx, applicant in enumerate(ranked, start=1):
                row = table.add_row().cells
                row[0].text = str(idx)
                row[1].text = applicant.candidate_name or "-"
                row[2].text = applicant.candidate_email or "-"
                row[3].text = _fmt_dt(applicant.applied_at)
                row[4].text = _fmt_dt(applicant.completed_at)
                row[5].text = _fmt_score(applicant.final_score)
                row[6].text = _fmt_score(applicant.resume_score)
                row[7].text = _fmt_score(applicant.interview_score)

            top = ranked[0]
            doc.add_heading("Conclusion", level=2)
            conclusion = (
                f"The #1 ranked applicant is {top.candidate_name} with a final score of {_fmt_score(top.final_score)}. "
                f"Their resume score is {_fmt_score(top.resume_score)} and their interview score is {_fmt_score(top.interview_score)}."
            )
            assessment = (top.qualification_assessment or "").strip()
            if assessment:
                conclusion += f" Summary: {assessment}"
            elif top.interview_summary:
                conclusion += f" Summary: {top.interview_summary.strip()}"
            doc.add_paragraph(conclusion)

        doc.add_paragraph("")
        footer_para = doc.add_paragraph("Generated automatically by Yaseen's AI Hiring Tool.")
        footer_para.alignment = WD_ALIGN_PARAGRAPH.CENTER

        buffer = io.BytesIO()
        doc.save(buffer)
        buffer.seek(0)

        filename = f"{_safe_filename(request.job_title)}_Ranked_Applicants_Report.docx"
        return StreamingResponse(
            buffer,
            media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            headers={"Content-Disposition": f'attachment; filename="{filename}"'},
        )
    except Exception as e:
        logger.error(f"Error generating ranking report: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Error generating ranking report: {e}")


