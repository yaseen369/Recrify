import json, os, re
from fastapi import FastAPI, Request
from fastapi.responses import Response, JSONResponse
app = FastAPI()
CALLS = []; TTS = []; QN = {"n": 0}; MODE = {"mode": "", "n": 0}; SEEN = []
REPEAT = os.getenv("MOCK_REPEAT") == "1"
@app.post("/client/v4/accounts/{acct}/ai/v1/chat/completions")
async def chat(acct: str, req: Request):
    body = await req.json(); p = body["messages"][0]["content"]; CALLS.append(p[:4000])
    SEEN.append({"model": body.get("model"), "rf": body.get("response_format"), "max_tokens": body.get("max_tokens")})
    arabic = "in Arabic" in p
    mode = MODE["mode"]
    if mode and '"match_score"' in p:
        MODE["n"] += 1; n = MODE["n"]
        if mode == "reject_format" and body.get("response_format"):
            return Response(status_code=400, content=b'{"errors":[{"message":"response_format is not supported"}],"success":false}', media_type="application/json")
        long_ar = {"match_score": 74, "summary": "المرشح يستوفي معظم المتطلبات الأساسية، مع خبرة واضحة في \"Python\" وقواعد البيانات، لكنه يفتقر إلى الخبرة السحابية.",
                   "strengths": ["خبرة ثلاث سنوات في تطوير الواجهات الخلفية باستخدام FastAPI", "إتقان PostgreSQL", "العمل ضمن فريق"],
                   "weaknesses": ["لا خبرة في AWS", "لا يذكر Docker"],
                   "requirements": [{"requirement": f"متطلب رقم {i}", "met": ["yes", "partly", "no"][i % 3], "evidence": "عمل كمطور في شركة النيل للبرمجيات من 2021 إلى 2024 وبنى واجهات برمجية للطلبات" if i % 3 != 2 else ""} for i in range(8)],
                   "keywords_matched": ["Python", "FastAPI", "PostgreSQL"], "keywords_missing": ["AWS", "Docker"],
                   "qualification_assessment": "مؤهل بشكل جزئي ويستحق مقابلة."}
        full = json.dumps(long_ar, ensure_ascii=False)
        if mode == "prose":
            return {"choices": [{"message": {"content": "Here is the evaluation you asked for:\n```json\n" + full + "\n```\nLet me know if you need more."}, "finish_reason": "stop"}]}
        if mode == "trailing_comma":
            return {"choices": [{"message": {"content": full[:-1] + ",}"}, "finish_reason": "stop"}]}
        if mode == "object":
            return {"choices": [{"message": {"content": long_ar}, "finish_reason": "stop"}]}
        if mode == "truncated":
            cut = full[: int(len(full) * 0.62)]
            return {"choices": [{"message": {"content": cut}, "finish_reason": "length"}]}
        if mode == "bad_then_good":
            if n == 1:
                return {"choices": [{"message": {"content": "I think the candidate is a good fit overall, score 74."}, "finish_reason": "stop"}]}
            return {"choices": [{"message": {"content": full}, "finish_reason": "stop"}]}
        if mode == "main_bad":
            if "mistral" in body.get("model", ""):
                if body.get("response_format"):
                    return Response(status_code=400, content=b'{"errors":[{"message":"JSON Mode is not supported for this model"}]}', media_type="application/json")
                return {"choices": [{"message": {"content": full}, "finish_reason": "stop"}]}
            return {"choices": [{"message": {"content": "Sorry, I cannot do that."}, "finish_reason": "stop"}]}
        if mode == "always_bad":
            return {"choices": [{"message": {"content": "no json here"}, "finish_reason": "stop"}]}
        if mode == "reject_format":
            return {"choices": [{"message": {"content": full}, "finish_reason": "stop"}]}
    if '"match_score"' in p and "check exactly these requirements" in p:
        # The company's key requirements: "met" when the requirement's first word is in the resume.
        resume = p.split("Resume:", 1)[1].split("Return a JSON object", 1)[0].lower()
        block = p.split("check exactly these requirements", 1)[1].split("Give each as", 1)[0]
        items = [re.sub(r" \(must-have\)$", "", m.group(1).strip()) for m in re.finditer(r"^\s*\d+\. (.+)$", block, re.M)]
        reqs = []
        for it in items:
            word = it.split()[0].lower()
            met = "yes" if word in resume else ("partly" if word[:3] in resume else "no")
            reqs.append({"requirement": it, "met": met, "evidence": it if met != "no" else ""})
        name = re.search(r"^\s*([A-Z][a-z]+ [A-Z][a-z]+)\s*$", p.split("Resume:", 1)[1], re.M)
        out = {"match_score": 66, "summary": "Checked against the company's list.", "strengths": ["Python"], "weaknesses": ["Some gaps"],
               "requirements": reqs, "keywords_matched": [], "keywords_missing": [], "qualification_assessment": "Partly.",
               "interview_questions": ["How have you used AWS in a real project?", "Tell us about a time you led a team."],
               "candidate_name": name.group(1) if name else ""}
        return {"choices": [{"message": {"content": json.dumps(out, ensure_ascii=False)}}]}
    if '"match_score"' in p:
        out = {"match_score": "78%", "summary": "يناسب الدور" if arabic else "Fits most requirements.",
               "strengths": ["Python", "FastAPI"], "weaknesses": ["No AWS"], "gaps": [],
               "requirements": [{"requirement": "Python", "met": "yes", "evidence": "Python, FastAPI, PostgreSQL"},
                                {"requirement": "AWS", "met": "false", "evidence": ""},
                                {"requirement": "SQL", "met": "Partially", "evidence": "PostgreSQL"},
                                "junk"],
               "keywords_matched": ["python"], "keywords_missing": ["aws"], "qualification_assessment": "Qualified.",
               "interview_questions": ["How would you set up AWS for this service?"]}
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
    if "experienced recruiter writing a clear, honest job post" in p:
        ar = "written in Arabic" in p
        if ar:
            out = {"title": "محاسب أول", "location": "الرياض", "about": "نبحث عن محاسب لإدارة الحسابات الشهرية.",
                   "responsibilities": ["إعداد التقارير الشهرية", "مطابقة الحسابات البنكية", "متابعة الفواتير", "دعم التدقيق السنوي"],
                   "requirements": ["خبرة 3 سنوات في المحاسبة", "إجادة Excel", "معرفة بنظام SAP", "العربية والإنجليزية"],
                   "nice_to_have": ["شهادة SOCPA"], "must_have": ["خبرة 3 سنوات في المحاسبة"]}
        else:
            out = {"title": "Senior Accountant", "location": "Riyadh", "about": "We need an accountant to run the monthly close.",
                   "responsibilities": ["Prepare monthly reports", "Reconcile bank accounts", "Track invoices", "Support the yearly audit"],
                   "requirements": ["3+ years in accounting", "Advanced Excel", "SAP experience", "Arabic and English"],
                   "nice_to_have": ["SOCPA certificate"], "must_have": ["3+ years in accounting", "Advanced Excel"]}
        return {"choices": [{"message": {"content": json.dumps(out, ensure_ascii=False)}, "finish_reason": "stop"}]}
    if "short report for the hiring manager" in p:
        return {"choices": [{"message": {"content": "## Overall performance\nSolid.\n## Recommendation\nInterview further."}}]}
    return {"choices": [{"message": {"content": "?"}}]}
@app.post("/client/v4/accounts/{acct}/ai/run/{model:path}")
async def run(acct: str, model: str, req: Request):
    body = await req.json(); TTS.append({"model": model, "body": body, "auth": req.headers.get("authorization")})
    if os.getenv("MOCK_TTS_FAIL") == "1":
        return Response(status_code=429, content=b'{"errors":[{"message":"daily limit"}]}', media_type="application/json")
    return Response(content=b"ID3" + b"\x00" * 400, media_type="audio/mpeg")
@app.post("/mode")
async def set_mode(req: Request):
    MODE["mode"] = (await req.json()).get("mode", ""); MODE["n"] = 0; SEEN.clear(); return {}
@app.get("/seen")
def seen(): return {"seen": SEEN}
@app.get("/calls")
def calls(): return {"calls": CALLS, "tts": TTS}
@app.post("/reset")
def reset(): CALLS.clear(); TTS.clear(); QN["n"] = 0; return {}


# Stand-in for Brevo's email API: keeps every email so tests can read the reset link.
MAIL = []


@app.post("/v3/smtp/email")
async def brevo_send(request: Request):
    if request.headers.get("api-key") != "test-brevo-key":
        return JSONResponse({"code": "unauthorized"}, status_code=401)
    MAIL.append(await request.json())
    return JSONResponse({"messageId": f"<m{len(MAIL)}@test>"}, status_code=201)


@app.get("/mail")
def brevo_mail():
    return MAIL
