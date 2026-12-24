# The live site's older pages must keep working with the new server.
import asyncio, base64, json, sys, httpx, websockets
B = "http://127.0.0.1:8102"; WS = "ws://127.0.0.1:8102/ws/interview"
ok = True
def check(name, cond, info=""):
    global ok
    ok &= bool(cond); print(("PASS " if cond else "FAIL ") + name, "" if cond else str(info)[:300])
r = httpx.post(B + "/upload_resume", data={"job_role": "Dev", "language": "en-US", "job_description": "Python FastAPI " * 4},
               files={"file": ("cv.txt", b"Jane. Python FastAPI.")}, timeout=60)
ev = r.json()["evaluation"]
check("old page: upload still returns the fields it reads", all(k in ev for k in ("match_score", "strengths", "weaknesses", "keywords_matched", "keywords_missing", "qualification_assessment")) and "extracted_resume_text" in r.json(), ev)
async def run():
    seen = []
    async with websockets.connect(WS, max_size=None) as ws:
        await ws.send(json.dumps({"type": "start_interview", "data": {"jobRole": "Dev", "language": "en-US", "jobDescription": "Python", "resumeContent": "CV", "questionCount": 2}}))
        while True:
            m = json.loads(await asyncio.wait_for(ws.recv(), 30)); seen.append(m["type"])
            if m["type"] in ("question",) or (m["type"] == "feedback" and m.get("next_question")):
                await ws.send(json.dumps({"type": "text_answer", "data": {"answer": "I used FastAPI."}}))
            if m["type"] in ("interview_complete", "error"):
                break
        # legacy voice answer path on a new interview
        await ws.send(json.dumps({"type": "start_interview", "data": {"jobRole": "Dev", "language": "en-US", "jobDescription": "Python", "resumeContent": "CV", "questionCount": 1}}))
        while json.loads(await ws.recv())["type"] != "question":
            pass
        webm = open(sys.argv[1] if len(sys.argv) > 1 else "silence.webm", "rb").read()
        await ws.send(json.dumps({"type": "audio_blob", "data": "data:audio/webm;base64," + base64.b64encode(webm).decode()}))
        m = json.loads(await asyncio.wait_for(ws.recv(), 30))
    return seen, m
seen, m = asyncio.run(run())
check("old page: no voice messages unless asked for", "question_audio" not in seen, seen)
check("old page: message order it understands", seen[seen.index("question"):] == ["question", "feedback", "feedback", "summary", "result", "interview_complete"], seen)
check("old page: spoken answer (silence) handled as before", m["type"] == "transcription" and "No discernible" in m["data"], m)
tts = httpx.get("http://127.0.0.1:8101/calls").json()["tts"]
check("old page: no voice service calls made", len(tts) == 0, tts)
sys.exit(0 if ok else 1)
