// Checks functions/j/[slug]/[job].js against a running API: node scripts/test-share-function.mjs http://127.0.0.1:8102
import { onRequestGet, renderPage } from "../functions/j/[slug]/[job].js";

const api = process.argv[2] || "http://127.0.0.1:8102";
let pass = 0; let fail = 0;
const check = (name, ok, extra = "") => { if (ok) pass += 1; else fail += 1; console.log(`${ok ? "PASS" : "FAIL"} ${name} ${ok ? "" : extra}`); };
const run = Date.now().toString(36);
const post = (path, body, token) => fetch(api + path, { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) }).then((r) => r.json());

const su = await post("/api/auth/signup", { company_name: `Share Co ${run}`, email: `share${run}@x.example`, password: "longenough1" });
const job = (await post("/api/jobs", { title: "Senior Accountant <Riyadh>", requirements: "Location: Riyadh\n\nAbout the role:\nLead monthly closing & IFRS reporting for a growing team. We value clear \"numbers\".\n\nRequirements:\n- 5 years of accounting\n- IFRS", questionCount: 3, weightResume: 0.6 }, su.token)).job;
const slug = su.company.slug;
const call = (s, j) => onRequestGet({ params: { slug: s, job: j }, env: { API_BASE: api }, request: new Request(`https://recrify.pages.dev/j/${s}/${j}`) });

let res = await call(slug, job.id);
let html = await res.text();
check("answers with HTML", res.headers.get("content-type").startsWith("text/html"));
check("the preview title has the company and the role", html.includes(`property="og:title" content="Share Co ${run} is hiring: Senior Accountant &lt;Riyadh&gt;"`), html.slice(0, 600));
check("the description has the location and the start of the post", /og:description" content="Riyadh · Lead monthly closing &amp; IFRS reporting/.test(html));
check("headings are left out of the description", !/About the role:|Requirements:/.test(html.match(/og:description" content="([^"]*)"/)[1]));
check("the image is the site's preview image", html.includes('property="og:image" content="https://recrify.pages.dev/og-image.png"'));
check("it sends people on to the role page", html.includes(`url=https://recrify.pages.dev/#/c/${slug}/jobs/${job.id}`) && html.includes("location.replace("));
check("the role's title can't break out of the page", !html.includes("<Riyadh>"));
check("it may be cached for 5 minutes", res.headers.get("cache-control") === "public, max-age=300");

res = await call(slug, "no-such-role"); html = await res.text();
check("an unknown role still works, with the general preview", html.includes("<title>Recrify · Jobs and AI hiring</title>") && html.includes(`/#/c/${slug}/jobs/no-such-role`));
res = await onRequestGet({ params: { slug, job: job.id }, env: { API_BASE: "http://127.0.0.1:9" }, request: new Request(`https://recrify.pages.dev/j/${slug}/${job.id}`) });
check("when the API is down the page still sends people on", (await res.text()).includes("location.replace("));
check("Arabic roles get an Arabic preview", renderPage({ origin: "https://x.dev", shareUrl: "https://x.dev/j/a/b", target: "https://x.dev/#/c/a/jobs/b", company: { name: "شركة النيل" }, job: { title: "محاسب أول", requirements: "الموقع: الرياض\n\nالمتطلبات:\n- خبرة خمس سنوات" } }).includes('content="شركة النيل توظّف: محاسب أول"'));
const evil = renderPage({ origin: "https://x.dev", shareUrl: "https://x.dev/j/a/b", target: "https://x.dev/#/c/a/jobs/</script><script>alert(1)</script>", company: null, job: null });
check("a crafted link can't add a script", !evil.includes("</script><script>alert(1)"));
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
