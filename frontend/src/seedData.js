// Sample company for the demo careers page and demo workspace.
// Everything here is made up and generated the same way every time (no AI calls):
// about 20 roles in English and Arabic and 100+ fictional applicants with example.com addresses.

const DAY = 86400000;
const daysAgo = (n) => new Date(Date.now() - n * DAY).toISOString();

// Small deterministic random number generator, so the demo looks the same on every visit.
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let x = a;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (r, list) => list[Math.floor(r() * list.length) % list.length];
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

// ---------- roles ----------
// [id, language, title, location, department, days since posted, status, applicants, skills]
const ROLE_ROWS = [
  ["seed_backend_developer_riyadh", "en", "Backend Developer", "Riyadh, Saudi Arabia", "Engineering", 6, "open", 9, ["Python", "REST APIs", "PostgreSQL", "Docker", "Git", "AWS"]],
  ["seed_civil_engineer_onsite", "en", "Civil Engineer", "Jeddah, Saudi Arabia", "Projects", 12, "open", 7, ["AutoCAD", "Civil 3D", "Site supervision", "Cost estimation", "Primavera P6", "Safety standards"]],
  ["seed_electronics_engineer", "en", "Electronics Engineer", "Dubai, UAE", "Hardware", 20, "open", 6, ["PCB design", "Altium Designer", "Embedded C", "Microcontrollers", "Hardware testing", "Circuit analysis"]],
  ["demo_frontend_developer", "en", "Frontend Developer", "Cairo, Egypt (hybrid)", "Engineering", 3, "open", 10, ["React", "TypeScript", "CSS", "Accessibility", "REST APIs", "Unit testing"]],
  ["demo_data_analyst", "en", "Data Analyst", "Riyadh, Saudi Arabia", "Finance", 9, "open", 8, ["SQL", "Excel", "Power BI", "Python", "Statistics", "Reporting"]],
  ["demo_accountant_ar", "ar", "محاسب", "الرياض، السعودية", "المالية", 5, "open", 8, ["القيود اليومية", "المطابقات البنكية", "ضريبة القيمة المضافة", "Excel", "نظام محاسبي", "التقارير الشهرية"]],
  ["demo_sales_rep_ar", "ar", "مندوب مبيعات", "جدة، السعودية", "المبيعات", 8, "open", 9, ["المبيعات الميدانية", "التفاوض", "نظام CRM", "رخصة قيادة", "تحقيق المستهدف", "خدمة العملاء"]],
  ["demo_customer_support", "en", "Customer Support Agent", "Cairo, Egypt", "Customer Care", 4, "open", 8, ["Arabic and English", "Ticketing systems", "Phone support", "Live chat", "Problem solving", "Patience"]],
  ["demo_nurse_ar", "ar", "ممرض / ممرضة", "الدمام، السعودية", "الرعاية الصحية", 15, "open", 6, ["ترخيص تمريض", "شهادة BLS", "رعاية المرضى", "توثيق السجلات", "إعطاء الأدوية", "العمل بنظام المناوبات"]],
  ["demo_teacher_ar", "ar", "معلم رياضيات", "الدوحة، قطر", "التعليم", 18, "open", 5, ["الرياضيات", "تخطيط الدروس", "إدارة الصف", "تقييم الطلاب", "التعليم الإلكتروني", "التواصل مع أولياء الأمور"]],
  ["demo_marketing", "en", "Digital Marketing Specialist", "Dubai, UAE", "Marketing", 7, "open", 7, ["SEO", "Google Ads", "Social media", "Content writing", "Google Analytics", "Arabic copywriting"]],
  ["demo_hr_officer", "en", "HR Officer", "Riyadh, Saudi Arabia", "People", 11, "open", 6, ["Recruitment", "Saudi Labor Law", "Payroll", "Onboarding", "HR systems", "Employee relations"]],
  ["demo_graphic_designer", "en", "Graphic Designer", "Remote", "Marketing", 30, "closed", 7, ["Adobe Illustrator", "Photoshop", "Figma", "Branding", "Arabic typography", "Motion graphics"]],
  ["demo_pharmacist_ar", "ar", "صيدلي", "القاهرة، مصر", "الصيدلية", 10, "open", 6, ["ترخيص مزاولة المهنة", "صرف الوصفات", "استشارات المرضى", "إدارة المخزون", "معرفة الأدوية", "نظام نقاط البيع"]],
  ["demo_logistics", "en", "Logistics Coordinator", "Jeddah, Saudi Arabia", "Operations", 14, "open", 6, ["Shipment tracking", "Customs clearance", "ERP systems", "Inventory control", "Excel", "Supplier communication"]],
  ["demo_mechanical", "en", "Mechanical Engineer", "Abu Dhabi, UAE", "Facilities", 35, "closed", 6, ["HVAC", "SolidWorks", "Maintenance planning", "AutoCAD", "Pumps and compressors", "Safety standards"]],
  ["demo_receptionist_ar", "ar", "موظف استقبال", "دبي، الإمارات", "الإدارة", 26, "closed", 5, ["استقبال الزوار", "الرد على الهاتف", "جدولة المواعيد", "العربية والإنجليزية", "Microsoft Office", "اللباقة في التعامل"]],
  ["demo_devops", "en", "DevOps Engineer", "Remote", "Engineering", 2, "open", 7, ["Kubernetes", "Docker", "CI/CD", "Linux", "Terraform", "Monitoring"]],
  ["demo_project_manager", "en", "Project Manager", "Riyadh, Saudi Arabia", "PMO", 16, "open", 6, ["PMP", "Agile", "Budgeting", "Stakeholder management", "Risk management", "MS Project"]],
  ["demo_mobile_dev", "en", "Mobile Developer (Flutter)", "Cairo, Egypt", "Engineering", 5, "open", 8, ["Flutter", "Dart", "Firebase", "REST APIs", "App Store publishing", "Git"]],
];

const EN_SUMMARIES = {
  Engineering: "build and improve the software our customers use every day",
  Projects: "plan, design and supervise our construction projects from start to handover",
  Hardware: "design, build and test the electronic boards in our products",
  Finance: "turn our data into clear reports that help the team decide faster",
  "Customer Care": "help our customers by phone, chat and email, quickly and kindly",
  Marketing: "grow our brand and bring in new customers across our channels",
  People: "look after recruitment, onboarding and everything our employees need",
  Operations: "keep our shipments moving on time, from suppliers to customers",
  Facilities: "keep our buildings' mechanical systems safe and running",
  PMO: "lead our projects to finish on time, on budget and to a high standard",
};

function roleBody(lang, title, location, department, skills) {
  if (lang === "ar") {
    return `الموقع: ${location}
القسم: ${department}

نبذة عن الوظيفة:
نبحث عن ${title} للانضمام إلى فريقنا والمساهمة في تقديم خدمة متميزة لعملائنا.

المهام:
- تنفيذ المهام اليومية للوظيفة بدقة وفي الوقت المحدد.
- التعاون مع الزملاء والإدارات الأخرى.
- رفع التقارير الدورية لمدير القسم.

المتطلبات:
${skills.map((s) => `- ${s}`).join("\n")}

يفضل:
- خبرة سابقة في منطقة الخليج.
- إجادة العربية والإنجليزية.`;
  }
  const aim = EN_SUMMARIES[department] || "join our growing team";
  return `Location: ${location}
Department: ${department}

Job Summary:
We're looking for a ${title} to ${aim}.

Responsibilities:
- Deliver high-quality work in your area and own it from start to finish.
- Work closely with colleagues across teams.
- Share progress and raise problems early.

Requirements:
${skills.map((s) => `- ${s}`).join("\n")}

Preferred:
- Experience in the Gulf region.
- Arabic and English.`;
}

// The first three roles keep their full original descriptions.
const ORIGINAL_BODIES = {
  seed_backend_developer_riyadh: `Location: Riyadh, Saudi Arabia

Job Summary:
We are seeking an experienced Backend Developer to join our software engineering team. The successful candidate will be responsible for developing, maintaining, and optimizing backend services, APIs, and databases that support web and mobile applications.

Responsibilities:
- Design, develop, and maintain secure and scalable backend systems.
- Build and integrate RESTful APIs and third-party services.
- Collaborate with frontend developers, product managers, and system architects.
- Optimize server-side applications for performance, security, and reliability.
- Manage database structures, queries, and performance tuning.
- Troubleshoot, test, and maintain core product software and databases.
- Participate in code reviews, design discussions, and project planning.
- Prepare clear technical documentation and operational procedures.

Requirements:
- Bachelor's degree in Computer Science, Software Engineering, or a related field.
- Minimum of 3 years of professional experience in backend development.
- Proficiency in Python, Node.js, Java, PHP, or C#.
- Strong experience with MySQL, PostgreSQL, MongoDB, or similar databases.
- Solid RESTful API design and integration experience.
- Git version control knowledge.
- Backend security and data protection best practices.
- Strong analytical and problem-solving skills.
- Good command of English; Arabic is a plus.

Preferred:
- AWS, Azure, or Google Cloud.
- Docker and Kubernetes.
- CI/CD pipelines.
- GraphQL, WebSockets, or microservices architecture.
- GCC region experience, preferably Saudi Arabia.`,
  seed_civil_engineer_onsite: `Location: On-site

Job Summary:
We are seeking a qualified Civil Engineer to plan, design, and oversee construction and maintenance projects for infrastructure such as roads, bridges, buildings, and water supply systems.

Responsibilities:
- Prepare detailed designs, drawings, and specifications.
- Conduct feasibility studies, site inspections, and risk assessments.
- Manage and supervise construction projects from inception to completion.
- Ensure adherence to design specifications, safety standards, and local regulations.
- Coordinate with architects, contractors, and other engineers.
- Estimate project costs, prepare budgets, and manage resources.
- Compile progress reports and safety documentation.
- Analyze survey reports, maps, and data.
- Address environmental, safety, and legal risks.
- Review contracts, technical drawings, and reports.

Requirements:
- Bachelor's degree in Civil Engineering or a related field.
- PE license or working toward certification is preferred.
- Minimum of 2 years of relevant experience.
- AutoCAD, Civil 3D, or equivalent drafting software.
- Construction methods, materials, and legal regulations.
- Project management, organization, and leadership skills.
- Strong written and verbal communication.

Preferred:
- Master's degree in Civil Engineering.
- MS Project or Primavera.
- Environmental impact assessments and sustainable design.
- Public and private sector infrastructure experience.`,
  seed_electronics_engineer: `Location: Riyadh, Saudi Arabia
Department: Engineering
Reports To: Engineering Manager

Job Summary:
We are seeking a skilled and detail-oriented Electronics Engineer to design, develop, and maintain electronic components, systems, and equipment.

Responsibilities:
- Design and develop electronic circuits, systems, and products.
- Create schematics and PCB layouts using CAD tools.
- Perform simulation, analysis, and prototyping.
- Test and troubleshoot electronic hardware for quality and safety compliance.
- Collaborate with software, mechanical, and manufacturing engineers.
- Prepare technical documentation, specifications, and reports.
- Support production teams with testing, validation, and quality control.
- Stay updated with electronics engineering best practices.

Qualifications:
- Bachelor's degree in Electronics Engineering, Electrical Engineering, or related field.
- Proven experience in electronic circuit design and development.
- PCB design software such as Altium Designer, Eagle, or KiCad.
- Analog and digital electronics knowledge.
- Microcontrollers, embedded systems, and communication protocols are a plus.
- Strong problem-solving skills and attention to detail.

Preferred:
- Product development lifecycle experience.
- Soldering, oscilloscopes, multimeters, and hardware testing tools.
- EMC compliance and safety regulations.
- C/C++ or Python for embedded systems.`,
};

export const SEEDED_JOBS = ROLE_ROWS.map(([id, lang, title, location, department, posted, status, , skills], i) => ({
  id,
  title,
  requirements: ORIGINAL_BODIES[id] || roleBody(lang, title, location, department, skills),
  questionCount: 4,
  weightResume: [0.6, 0.5, 0.7, 0.6][i % 4],
  weightInterview: 1 - [0.6, 0.5, 0.7, 0.6][i % 4],
  status,
  createdAt: daysAgo(posted),
}));

// ---------- applicants ----------
// [Latin spelling, Arabic spelling]
const FIRST = [
  ["Ahmed", "أحمد"], ["Sara", "سارة"], ["Omar", "عمر"], ["Layla", "ليلى"], ["Khalid", "خالد"], ["Mariam", "مريم"],
  ["Youssef", "يوسف"], ["Nour", "نور"], ["Hassan", "حسن"], ["Aisha", "عائشة"], ["Faisal", "فيصل"], ["Huda", "هدى"],
  ["Tariq", "طارق"], ["Rania", "رانيا"], ["Ibrahim", "إبراهيم"], ["Salma", "سلمى"], ["Mazen", "مازن"], ["Dina", "دينا"],
  ["Hamza", "حمزة"], ["Lina", "لينا"], ["Karim", "كريم"], ["Reem", "ريم"], ["Bilal", "بلال"], ["Yasmin", "ياسمين"],
  ["Ziad", "زياد"], ["Hala", "هالة"], ["Anas", "أنس"], ["Malak", "ملك"], ["Saeed", "سعيد"], ["Amal", "أمل"],
  ["Majed", "ماجد"], ["Noura", "نورة"], ["Adel", "عادل"], ["Ghada", "غادة"], ["Sami", "سامي"], ["Farah", "فرح"],
];
const LAST = [
  ["Al-Harbi", "الحربي"], ["Mansour", "منصور"], ["Haddad", "حداد"], ["Al-Qahtani", "القحطاني"], ["Saleh", "صالح"],
  ["Nasser", "ناصر"], ["Khoury", "خوري"], ["Al-Otaibi", "العتيبي"], ["Farouk", "فاروق"], ["Osman", "عثمان"],
  ["El-Sayed", "السيد"], ["Bakri", "بكري"], ["Hamdan", "حمدان"], ["Zaki", "زكي"], ["Al-Shehri", "الشهري"],
  ["Rashed", "راشد"], ["Abbas", "عباس"], ["Fadel", "فاضل"], ["Idris", "إدريس"], ["Al-Mutairi", "المطيري"],
  ["Suleiman", "سليمان"], ["Kamal", "كمال"], ["Taha", "طه"], ["Al-Amin", "الأمين"],
];
const EN_COMPANIES = ["Gulf Systems", "Nile Digital", "Desert Rose Trading", "Blue Coast Logistics", "Oasis Health", "Falcon Engineering", "Red Sea Retail", "Crescent Labs"];
const AR_COMPANIES = ["شركة الخليج للأنظمة", "مؤسسة النيل الرقمية", "مجموعة الواحة الطبية", "شركة الصقر للهندسة", "مؤسسة البحر الأحمر للتجارة", "شركة الهلال"];
const EN_UNIS = ["King Saud University", "Cairo University", "American University of Sharjah", "Qatar University", "University of Khartoum", "Near East University"];
const AR_UNIS = ["جامعة الملك سعود", "جامعة القاهرة", "جامعة قطر", "جامعة الخرطوم", "جامعة الملك عبدالعزيز"];

const EN_ANSWERS = {
  high: [
    "At {company} I used {skill} to rebuild a process that was slowing the team down. I planned it, tested it with real cases and we cut the time by about 40%.",
    "In my last role I was responsible for {skill}. One example: a deadline was at risk, so I split the work, fixed the main problem first and we delivered on time.",
    "I've used {skill} for {years} years. Most recently I led a small project where I set it up from scratch, documented it and trained two colleagues.",
  ],
  mid: [
    "I have some experience with {skill} from a project at {company}, mostly supporting a senior colleague. I would like to take on more of it.",
    "I used {skill} during my studies and a little at work. I understand the basics and I learn quickly when I have a real task.",
  ],
  low: [
    "I haven't really used {skill}, but I think I could learn it.",
    "Not sure, I would need to check.",
    "I know about {skill} in general.",
  ],
};
const AR_ANSWERS = {
  high: [
    "في {company} استخدمت {skill} لتحسين عملية كانت تؤخر الفريق. خططت للتغيير واختبرته، وانخفض الوقت المستغرق بنحو 40٪.",
    "لدي خبرة {years} سنوات في {skill}. مثلاً، عندما تأخر أحد المشاريع قسمت العمل وحللت المشكلة الأساسية أولاً وسلمنا في الموعد.",
  ],
  mid: [
    "عملت على {skill} في مشروع لدى {company} بمساعدة زميل أقدم مني، وأرغب في تطوير خبرتي فيه.",
    "درست {skill} في الجامعة واستخدمته قليلاً في العمل، وأتعلم بسرعة عند وجود مهمة حقيقية.",
  ],
  low: [
    "لم أستخدم {skill} من قبل، لكن يمكنني تعلمه.",
    "لست متأكداً، أحتاج إلى التحقق.",
  ],
};
const EN_QUESTIONS = [
  "Your resume mentions {skill}. Can you walk me through a time you used it at work?",
  "Tell me about a project where {skill} made a real difference. What was your part?",
  "How would you handle {skill} in your first month with us?",
  "Describe a difficult problem you solved recently. What did you do, and what was the result?",
];
const AR_QUESTIONS = [
  "ذكرت في سيرتك الذاتية {skill}. هل يمكنك أن تحدثني عن موقف استخدمته فيه في العمل؟",
  "حدثني عن مشروع أحدث فيه {skill} فرقاً حقيقياً. ما كان دورك؟",
  "كيف ستتعامل مع {skill} خلال شهرك الأول معنا؟",
  "صف مشكلة صعبة حللتها مؤخراً. ماذا فعلت وما النتيجة؟",
];
const REASONS = {
  en: { high: "Specific example with a clear result.", mid: "Relevant, but light on detail and results.", low: "No real example given." },
  ar: { high: "مثال محدد بنتيجة واضحة.", mid: "إجابة مرتبطة بالسؤال لكنها تفتقر إلى التفاصيل والنتائج.", low: "لم يقدّم مثالاً حقيقياً." },
};
const FEEDBACK = {
  en: { high: "Good answer with a specific example and a measurable result.", mid: "A relevant answer. Adding a concrete example and its outcome would make it stronger.", low: "The answer didn't show direct experience. Try to describe a real situation." },
  ar: { high: "إجابة جيدة بمثال محدد ونتيجة قابلة للقياس.", mid: "إجابة مرتبطة بالسؤال، وإضافة مثال واقعي ونتيجته ستقويها.", low: "لم تُظهر الإجابة خبرة مباشرة. حاول وصف موقف حقيقي." },
};
const NOTES_EN = [
  "Strong on the technical side. Book a second interview with the team lead.",
  "Good communication. Check salary expectations before the next step.",
  "Available to start in a month. Ask for two references.",
  "Answers were short; worth a quick phone screen before deciding.",
  "Relocating from Cairo next month.",
];
const NOTES_AR = [
  "قوي في الجانب العملي. حدد مقابلة ثانية مع مدير القسم.",
  "تواصل ممتاز. تأكد من الراتب المتوقع قبل الخطوة التالية.",
  "متاح للبدء بعد شهر. اطلب مرجعين.",
];

const fill = (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => v[k]);
const tier = (score) => (score >= 75 ? "high" : score >= 50 ? "mid" : "low");

function makeApplicants() {
  const r = rng(20261224);
  const out = [];
  const used = new Set();
  ROLE_ROWS.forEach(([jobId, lang, title, , , posted, status, count, skills], roleIdx) => {
    const ar = lang === "ar";
    const job = SEEDED_JOBS[roleIdx];
    const roleApps = [];
    for (let i = 0; i < count; i += 1) {
      // A different person for each application.
      let fi; let li; let key;
      do {
        fi = Math.floor(r() * FIRST.length);
        li = Math.floor(r() * LAST.length);
        key = `${fi}-${li}`;
      } while (used.has(key) && used.size < FIRST.length * LAST.length);
      used.add(key);
      const [firstEn, firstAr] = FIRST[fi];
      const [lastEn, lastAr] = LAST[li];
      const name = ar ? `${firstAr} ${lastAr}` : `${firstEn} ${lastEn}`;
      const email = `${firstEn}.${lastEn}`.toLowerCase().replace(/[^a-z.]/g, "") + `${(roleIdx * 7 + i) % 90 + 10}@example.com`;
      const company = pick(r, ar ? AR_COMPANIES : EN_COMPANIES);
      const quality = clamp(0.25 + r() * 0.65 + (r() - 0.5) * 0.2, 0.05, 0.98);
      const years = 2 + Math.floor(quality * 8);

      // Requirements check with evidence
      const requirements = skills.map((skill) => {
        const x = r();
        const met = x < quality ? "yes" : x < quality + 0.25 ? "partly" : "no";
        const evidence = met === "no" ? "" : ar
          ? (met === "yes" ? `${years} سنوات خبرة في ${skill} لدى ${company}.` : `استخدام محدود لـ ${skill} في مشروع جامعي.`)
          : (met === "yes" ? `${years} years using ${skill} at ${company}.` : `Some ${skill} in a university project.`);
        return { requirement: skill, met, evidence };
      });
      const metPts = requirements.reduce((s, q) => s + (q.met === "yes" ? 1 : q.met === "partly" ? 0.5 : 0), 0);
      const resumeScore = clamp(Math.round((metPts / skills.length) * 100 + (r() - 0.5) * 10), 5, 98);

      // Interview
      const answers = [];
      const qBank = ar ? AR_QUESTIONS : EN_QUESTIONS;
      for (let q = 0; q < job.questionCount; q += 1) {
        const skill = skills[(i + q) % skills.length];
        const s = clamp(Math.round(quality * 100 + (r() - 0.5) * 36), 0, 96);
        const t = tier(s);
        const bank = (ar ? AR_ANSWERS : EN_ANSWERS)[t];
        answers.push({
          question: fill(qBank[q % qBank.length], { skill }),
          answer: fill(pick(r, bank), { skill, company, years }),
          feedback: FEEDBACK[lang][t],
          score: s,
          reason: REASONS[lang][t],
        });
      }
      const interviewScore = Math.round(answers.reduce((sum, a) => sum + a.score, 0) / answers.length);
      const finalScore = Math.round(resumeScore * job.weightResume + interviewScore * (1 - job.weightResume));

      const strengths = requirements.filter((q) => q.met === "yes").slice(0, 4).map((q) => (ar ? `خبرة واضحة في ${q.requirement}` : `Clear ${q.requirement} experience`));
      const weaknesses = requirements.filter((q) => q.met !== "yes").slice(0, 3).map((q) => (ar ? `لا يظهر دليل كافٍ على ${q.requirement}` : `Little evidence of ${q.requirement}`));
      const metCount = requirements.filter((q) => q.met === "yes").length;
      const summary = ar
        ? `يستوفي ${metCount} من ${skills.length} متطلبات رئيسية، مع خبرة ${years} سنوات لدى ${company}.`
        : `Meets ${metCount} of ${skills.length} key requirements, with ${years} years of experience at ${company}.`;
      const resume = ar
        ? `${name}\n${title} | ${company}\n\nالخبرة:\n${requirements.filter((q) => q.evidence).map((q) => `- ${q.evidence}`).join("\n")}\n\nالتعليم:\n- بكالوريوس، ${pick(r, AR_UNIS)}\n\nاللغات: العربية، الإنجليزية`
        : `${name}\n${title} | ${company}\n\nExperience:\n${requirements.filter((q) => q.evidence).map((q) => `- ${q.evidence}`).join("\n")}\n\nEducation:\n- Bachelor's degree, ${pick(r, EN_UNIS)}\n\nLanguages: Arabic, English`;
      const interviewSummary = ar
        ? `## الأداء العام\n${tier(interviewScore) === "high" ? "إجابات محددة ومرتبطة بالوظيفة." : tier(interviewScore) === "mid" ? "إجابات مرتبطة بالوظيفة لكنها تحتاج إلى تفاصيل أكثر." : "إجابات قصيرة دون أمثلة حقيقية."}\n## التوصية\n${finalScore >= 70 ? "يستحق مقابلة ثانية." : finalScore >= 50 ? "مقابلة هاتفية قصيرة قبل اتخاذ القرار." : "لا يبدو مناسباً لهذه الوظيفة حالياً."}`
        : `## Overall performance\n${tier(interviewScore) === "high" ? "Specific, relevant answers with real examples." : tier(interviewScore) === "mid" ? "Relevant answers that needed more detail." : "Short answers without real examples."}\n## Recommendation\n${finalScore >= 70 ? "Worth a second interview." : finalScore >= 50 ? "A short phone screen before deciding." : "Not a fit for this role right now."}`;

      const applied = clamp(posted - 1 - Math.floor(r() * Math.max(1, posted - 1)), 0, posted);
      const createdAt = new Date(Date.now() - applied * DAY - Math.floor(r() * 10) * 3600000).toISOString();
      roleApps.push({
        id: `demo_app_${jobId}_${i + 1}`,
        jobId,
        jobTitle: title,
        candidateName: name,
        candidateEmail: email,
        candidatePhone: "",
        language: ar ? "ar-SA" : "en-US",
        resumeScore,
        interviewScore,
        finalScore,
        status: "new",
        notes: "",
        ats: {
          match_score: resumeScore,
          summary,
          qualification_assessment: summary,
          strengths,
          weaknesses,
          requirements,
          keywords_matched: requirements.filter((q) => q.met === "yes").map((q) => q.requirement),
          keywords_missing: requirements.filter((q) => q.met === "no").map((q) => q.requirement),
        },
        interviewSummary,
        interviews: answers,
        resumeExtracted: resume,
        startedAt: createdAt,
        completedAt: createdAt,
        createdAt,
        _status: status,
      });
    }
    // Decisions: the best are shortlisted (one hired on closed roles), the weakest are turned down.
    const ranked = [...roleApps].sort((a, b) => b.finalScore - a.finalScore);
    ranked.forEach((a, idx) => {
      const closed = a._status === "closed";
      if (closed && idx === 0) a.status = "hired";
      else if (idx < 2 && a.finalScore >= 65) a.status = "shortlisted";
      else if (a.finalScore < 40 || (closed && idx >= 2)) a.status = "rejected";
      if (a.status === "shortlisted" || a.status === "hired") {
        a.notes = a.language === "ar-SA" ? pick(r, NOTES_AR) : pick(r, NOTES_EN);
      }
      delete a._status;
    });
    out.push(...roleApps);
  });
  return out;
}

export const SEEDED_APPLICATIONS = makeApplicants();

// Sample records from earlier versions; removed from browsers that still have them.
export const RETIRED_SEED_APP_IDS = [
  ["ahmed_ali", "seed_backend_developer_riyadh"],
  ["sara_mohamed", "seed_backend_developer_riyadh"],
  ["yaseen_abdelrhman", "seed_backend_developer_riyadh"],
  ["john_doe", "seed_backend_developer_riyadh"],
  ["omer_abdelrhman", "seed_civil_engineer_onsite"],
  ["lina_hassan", "seed_civil_engineer_onsite"],
  ["emre_can", "seed_civil_engineer_onsite"],
  ["ahmed_zuhair", "seed_electronics_engineer"],
  ["fatima_noor", "seed_electronics_engineer"],
  ["omar_khaled", "seed_electronics_engineer"],
  ["test2_yaseen_backend", "seed_backend_developer_riyadh"],
  ["test2_ahmed_ali_backend", "seed_backend_developer_riyadh"],
  ["test2_sara_backend", "seed_backend_developer_riyadh"],
  ["test2_john_backend", "seed_backend_developer_riyadh"],
  ["test2_omer_civil", "seed_civil_engineer_onsite"],
  ["test2_lina_civil", "seed_civil_engineer_onsite"],
  ["test2_emre_civil", "seed_civil_engineer_onsite"],
  ["test2_ahmed_siddig_electronics", "seed_electronics_engineer"],
  ["test2_fatima_electronics", "seed_electronics_engineer"],
  ["test2_omar_electronics", "seed_electronics_engineer"],
].map(([candidateId, jobId]) => `seed_app_${candidateId}_${jobId}`);
