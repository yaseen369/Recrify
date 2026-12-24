"""Bad AI replies: the resume review must still come back, or fail with a clear message.
usage: json_test.py <server> <mock> <pdf>"""
import sys, json, httpx, os
B, MOCK, PDF = sys.argv[1], sys.argv[2], sys.argv[3]
res = []
def check(name, ok, info=""):
    res.append(ok); print(("PASS " if ok else "FAIL ") + name + ("" if ok else f" :: {str(info)[:400]}"))

# --- direct checks of the repair code ---
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
os.environ.setdefault("HF_API_KEY", "x"); os.environ.setdefault("HF_API_URL", "http://127.0.0.1:1/client/v4/accounts/0123456789abcdef0123456789abcdef/ai/v1/chat/completions")
os.environ.setdefault("SQLITE_PATH", "/tmp/jsontest.db")
import main
P = main.parse_ai_json
full = {"match_score": 70, "summary": "يستوفي \"معظم\" المتطلبات", "requirements": [{"requirement": "Python", "met": "yes", "evidence": "3 سنوات"}, {"requirement": "AWS", "met": "no", "evidence": ""}], "keywords_matched": ["Python"]}
txt = json.dumps(full, ensure_ascii=False)
check("parse: plain JSON", P(txt) == full)
check("parse: fenced with words around it", P("Sure!\n```json\n" + txt + "\n```\nHope this helps") == full)
check("parse: words after the object", P(txt + "\n\nNote: the score is approximate {not json}") == full)
check("parse: trailing commas", P(txt[:-1] + ",}") == full and P('{"a": [1, 2,], "b": 3,}') == {"a": [1, 2], "b": 3})
check("parse: no JSON at all -> None", P("The candidate is good.") is None and P("") is None)
ok_cut = True
for frac in [0.3, 0.45, 0.5, 0.62, 0.8, 0.95, 0.99]:
    cut = txt[: int(len(txt) * frac)]
    out = P(cut)
    if not isinstance(out, dict) or "match_score" not in out:
        ok_cut = False; print("   cut at", frac, "->", out, "|", cut[-60:])
check("parse: cut-off replies at many points are repaired (Arabic text, escaped quotes)", ok_cut)
check("parse: cut inside a string keeps what came before", P('{"match_score": 81, "summary": "Strong backend expe')["match_score"] == 81)
check("parse: cut after a key drops the key", P('{"match_score": 81, "summary":') == {"match_score": 81})
check("parse: list of objects cut mid-item", P('{"a": 1, "requirements": [{"requirement": "x", "met": "yes"}, {"requirement": "y", "me')["requirements"][0]["requirement"] == "x")

# --- through the real server, with the stand-in AI sending bad replies ---
c = httpx.Client(base_url=B, timeout=120)
m = httpx.Client(base_url=MOCK, timeout=10)
def upload():
    with open(PDF, "rb") as f:
        return c.post("/upload_resume", data={"job_role": "Backend Developer", "job_description": "Python, FastAPI, PostgreSQL, AWS", "language": "ar-SA"}, files={"file": ("cv.pdf", f, "application/pdf")})
def run(mode):
    m.post("/mode", json={"mode": mode}); r = upload(); seen = m.get("/seen").json()["seen"]; return r, seen
r, seen = run("prose"); ev = r.json().get("evaluation", {})
check("server: reply wrapped in words and fences", r.status_code == 200 and ev.get("match_score") == 74 and len(ev.get("requirements", [])) >= 4, r.text)
check("server: asks for JSON mode on the main model", seen and seen[0]["rf"] == {"type": "json_object"} and seen[0]["max_tokens"] >= 1800, seen)
r, seen = run("object"); check("server: reply given as an object, not text", r.status_code == 200 and r.json()["evaluation"]["match_score"] == 74, r.text)
r, seen = run("trailing_comma"); check("server: trailing comma", r.status_code == 200, r.text)
r, seen = run("truncated"); ev = r.json().get("evaluation", {})
check("server: reply cut off by the length limit -> asks again with more room, and the repaired part is used if it's cut again", r.status_code == 200 and ev.get("match_score") == 74 and len(seen) == 3 and seen[1]["max_tokens"] > seen[0]["max_tokens"], (r.text, seen))
r, seen = run("bad_then_good")
check("server: unreadable first reply -> asks again, stricter and with more room", r.status_code == 200 and len(seen) == 2 and seen[1]["max_tokens"] > seen[0]["max_tokens"], (r.text, seen))
r, seen = run("reject_format")
check("server: endpoint that refuses JSON mode -> asks again without it", r.status_code == 200 and len(seen) == 2 and seen[0]["rf"] and not seen[1]["rf"], (r.text, seen))
r, seen = run("reject_format")
check("server: ...and doesn't ask for JSON mode again on the next upload", r.status_code == 200 and len(seen) == 1 and not seen[0]["rf"], (r.text, seen))
r, seen = run("main_bad")
models = [s["model"] for s in seen]
check("server: main model keeps failing -> backup model answers", r.status_code == 200 and "mistral" in models[-1] and r.json()["evaluation"]["match_score"] == 74, (r.text, models))
r, seen = run("always_bad")
check("server: nothing readable -> clear error after 3 tries, not a crash", r.status_code == 502 and "not valid JSON" in r.text and len(seen) == 3, (r.status_code, r.text, len(seen)))
m.post("/mode", json={"mode": ""})
r = upload(); check("server: normal reply still works", r.status_code == 200, r.text)
log = open(os.environ.get("SERVER_LOG", "server.log")).read()
check("server log shows the start of a bad reply", "First 500 chars: 'no json here'" in log, log[-600:])
print(f"\n{sum(res)} passed, {len(res) - sum(res)} failed")
