import json, os, re
from fastapi import FastAPI, Request
from fastapi.responses import Response
app = FastAPI()
CALLS = []; TTS = []; QN = {"n": 0}
REPEAT = os.getenv("MOCK_REPEAT") == "1"
@app.post("/client/v4/accounts/{acct}/ai/v1/chat/completions")
async def chat(acct: str, req: Request):
    body = await req.json(); p = body["messages"][0]["content"]; CALLS.append(p[:4000])
    arabic = "in Arabic" in p
    if '"match_score"' in p:
        out = {"match_score": "78%", "summary": "يناسب الدور" if arabic else "Fits most requirements.",
               "strengths": ["Python", "FastAPI"], "weaknesses": ["No AWS"], "gaps": [],
               "requirements": [{"requirement": "Python", "met": "yes", "evidence": "Python, FastAPI, PostgreSQL"},
                                {"requirement": "AWS", "met": "false", "evidence": ""},
                                {"requirement": "SQL", "met": "Partially", "evidence": "PostgreSQL"},
                                "junk"],
               "keywords_matched": ["python"], "keywords_missing": ["aws"], "qualification_assessment": "Qualified."}
        return {"choices": [{"message": {"content": "```json\n" + json.dumps(out, ensure_ascii=False) + "\n```"}}]}
    if '"score_reason"' in p:
        last = "do not ask another one" in p
        ans = re.search(r'Candidate\'s answer: "(.*)"', p).group(1)
        score = 82 if "FastAPI" in ans else 35
        nq = None if last else ("Tell me about your first job?" if REPEAT else f"Question number {QN['n']+2}?")
        out = {"feedback": "ملاحظة" if arabic else "Good, specific answer.", "score": score,
               "score_reason": "Concrete example." if score > 50 else "Vague.", "next_question": nq}
        return {"choices": [{"message": {"content": json.dumps(out, ensure_ascii=False)}}]}
    if "Return only the question as plain text" in p:
        QN["n"] += 1
        q = "Tell me about your first job?" if QN["n"] == 1 or not REPEAT else f"A fresh question {QN['n']}?"
        if arabic: q = "حدثني عن أول وظيفة لك؟" if QN["n"] == 1 else f"سؤال جديد {QN['n']}؟"
        return {"choices": [{"message": {"content": q}}]}
    if "short report for the hiring manager" in p:
        return {"choices": [{"message": {"content": "## Overall performance\nSolid.\n## Recommendation\nInterview further."}}]}
    return {"choices": [{"message": {"content": "?"}}]}
@app.post("/client/v4/accounts/{acct}/ai/run/{model:path}")
async def run(acct: str, model: str, req: Request):
    body = await req.json(); TTS.append({"model": model, "body": body, "auth": req.headers.get("authorization")})
    if os.getenv("MOCK_TTS_FAIL") == "1":
        return Response(status_code=429, content=b'{"errors":[{"message":"daily limit"}]}', media_type="application/json")
    return Response(content=b"ID3" + b"\x00" * 400, media_type="audio/mpeg")
@app.get("/calls")
def calls(): return {"calls": CALLS, "tts": TTS}
@app.post("/reset")
def reset(): CALLS.clear(); TTS.clear(); QN["n"] = 0; return {}
