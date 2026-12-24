// Ready-made role descriptions so a company can post its first job in a minute.
// Each one is a starting point the company edits.
const EN = [
  {
    key: "software", title: "Software Developer",
    body: `About the role:
We're looking for a software developer to build and improve our web and mobile products.

Responsibilities:
- Build new features and fix bugs in our applications.
- Write clean, tested code and review teammates' work.
- Work with designers and product owners to ship on time.

Requirements:
- 2+ years of experience in software development.
- Good knowledge of at least one of: JavaScript/TypeScript, Python, Java, C# or PHP.
- Experience with databases (SQL) and REST APIs.
- Git and teamwork.

Nice to have:
- Cloud experience (AWS, Azure or Google Cloud).
- Arabic and English.`,
  },
  {
    key: "sales", title: "Sales Representative",
    body: `About the role:
We're looking for a sales representative to grow our customer base and look after existing clients.

Responsibilities:
- Find and contact new customers by phone, email and in person.
- Present our products and prepare quotations.
- Follow up on leads and close deals.
- Keep customer records up to date.

Requirements:
- 1+ year of sales or customer-facing experience.
- Clear communication and negotiation skills.
- Comfortable working towards monthly targets.

Nice to have:
- A driving licence.
- Arabic and English.`,
  },
  {
    key: "accountant", title: "Accountant",
    body: `About the role:
We're looking for an accountant to keep our books accurate and on time.

Responsibilities:
- Record daily transactions and reconcile bank accounts.
- Prepare monthly reports and support the yearly audit.
- Handle invoices, payments and VAT returns.

Requirements:
- Bachelor's degree in accounting or finance.
- 2+ years of accounting experience.
- Good Excel skills and experience with an accounting system.

Nice to have:
- A professional certificate (e.g. SOCPA, CMA or ACCA).`,
  },
  {
    key: "support", title: "Customer Support Agent",
    body: `About the role:
We're looking for a friendly customer support agent to help our customers by phone, chat and email.

Responsibilities:
- Answer customer questions quickly and politely.
- Solve problems or pass them to the right team.
- Record each case and follow up until it's solved.

Requirements:
- Excellent communication in Arabic and English.
- Patience and a positive attitude.
- Basic computer skills.

Nice to have:
- Previous call-centre or support experience.`,
  },
  {
    key: "nurse", title: "Registered Nurse",
    body: `About the role:
We're looking for a registered nurse to provide safe, caring treatment to our patients.

Responsibilities:
- Assess patients and give care according to the treatment plan.
- Give medication and keep accurate records.
- Work closely with doctors and the care team.

Requirements:
- Nursing degree and a valid licence.
- 2+ years of clinical experience.
- Basic Life Support (BLS) certificate.

Nice to have:
- Experience in outpatient clinics.`,
  },
  {
    key: "teacher", title: "Teacher",
    body: `About the role:
We're looking for a teacher who makes learning clear and engaging.

Responsibilities:
- Plan and deliver lessons that meet the curriculum.
- Assess students' progress and give useful feedback.
- Communicate with parents and colleagues.

Requirements:
- Degree in the subject or in education.
- 2+ years of teaching experience.
- Good classroom management.

Nice to have:
- Experience with online learning tools.`,
  },
];

const AR = [
  {
    key: "software", title: "مطور برمجيات",
    body: `نبذة عن الوظيفة:
نبحث عن مطور برمجيات لبناء وتطوير منتجاتنا على الويب والجوال.

المهام:
- تطوير ميزات جديدة وإصلاح الأخطاء في تطبيقاتنا.
- كتابة كود واضح ومختبر ومراجعة عمل الزملاء.
- العمل مع المصممين ومسؤولي المنتج للتسليم في الوقت المحدد.

المتطلبات:
- خبرة لا تقل عن سنتين في تطوير البرمجيات.
- معرفة جيدة بلغة واحدة على الأقل من: JavaScript/TypeScript أو Python أو Java أو C# أو PHP.
- خبرة في قواعد البيانات (SQL) وواجهات REST.
- استخدام Git والعمل ضمن فريق.

يفضل:
- خبرة في الخدمات السحابية (AWS أو Azure أو Google Cloud).
- إجادة العربية والإنجليزية.`,
  },
  {
    key: "sales", title: "مندوب مبيعات",
    body: `نبذة عن الوظيفة:
نبحث عن مندوب مبيعات لزيادة قاعدة عملائنا ومتابعة العملاء الحاليين.

المهام:
- البحث عن عملاء جدد والتواصل معهم هاتفياً وعبر البريد وبشكل مباشر.
- عرض منتجاتنا وإعداد عروض الأسعار.
- متابعة العملاء المحتملين وإتمام الصفقات.
- تحديث بيانات العملاء باستمرار.

المتطلبات:
- خبرة لا تقل عن سنة في المبيعات أو خدمة العملاء.
- مهارات تواصل وتفاوض واضحة.
- القدرة على العمل لتحقيق أهداف شهرية.

يفضل:
- رخصة قيادة.
- إجادة العربية والإنجليزية.`,
  },
  {
    key: "accountant", title: "محاسب",
    body: `نبذة عن الوظيفة:
نبحث عن محاسب للحفاظ على دقة حساباتنا وتسليمها في وقتها.

المهام:
- تسجيل العمليات اليومية ومطابقة الحسابات البنكية.
- إعداد التقارير الشهرية ودعم المراجعة السنوية.
- متابعة الفواتير والمدفوعات وإقرارات ضريبة القيمة المضافة.

المتطلبات:
- بكالوريوس محاسبة أو مالية.
- خبرة لا تقل عن سنتين في المحاسبة.
- مهارة جيدة في Excel وخبرة في نظام محاسبي.

يفضل:
- شهادة مهنية مثل SOCPA أو CMA أو ACCA.`,
  },
  {
    key: "support", title: "موظف خدمة عملاء",
    body: `نبذة عن الوظيفة:
نبحث عن موظف خدمة عملاء ودود لمساعدة عملائنا عبر الهاتف والمحادثة والبريد.

المهام:
- الرد على استفسارات العملاء بسرعة ولباقة.
- حل المشكلات أو تحويلها للفريق المختص.
- تسجيل كل حالة ومتابعتها حتى حلها.

المتطلبات:
- مهارات تواصل ممتازة بالعربية والإنجليزية.
- الصبر والتعامل الإيجابي.
- مهارات أساسية في الحاسب.

يفضل:
- خبرة سابقة في مراكز الاتصال أو الدعم.`,
  },
  {
    key: "nurse", title: "ممرض/ممرضة",
    body: `نبذة عن الوظيفة:
نبحث عن ممرض/ممرضة مرخص لتقديم رعاية آمنة ومتعاطفة لمرضانا.

المهام:
- تقييم المرضى وتقديم الرعاية وفق الخطة العلاجية.
- إعطاء الأدوية وتوثيق السجلات بدقة.
- العمل بشكل وثيق مع الأطباء وفريق الرعاية.

المتطلبات:
- شهادة تمريض وترخيص ساري.
- خبرة سريرية لا تقل عن سنتين.
- شهادة الإنعاش القلبي الأساسي (BLS).

يفضل:
- خبرة في العيادات الخارجية.`,
  },
  {
    key: "teacher", title: "معلم/معلمة",
    body: `نبذة عن الوظيفة:
نبحث عن معلم يجعل التعلم واضحاً وممتعاً.

المهام:
- تخطيط الدروس وتقديمها وفق المنهج.
- تقييم تقدم الطلاب وتقديم ملاحظات مفيدة.
- التواصل مع أولياء الأمور والزملاء.

المتطلبات:
- شهادة في التخصص أو في التربية.
- خبرة تدريس لا تقل عن سنتين.
- إدارة صفية جيدة.

يفضل:
- خبرة في أدوات التعليم الإلكتروني.`,
  },
];

export function jobTemplates(lang) {
  return lang === "ar" ? AR : EN;
}

// Adds "Location: ..." at the top so the careers page can show it.
export function withLocation(body, location, lang) {
  const loc = String(location || "").trim();
  const text = String(body || "").trim();
  if (!loc || /^(location|الموقع)\s*:/im.test(text)) return text;
  return `${lang === "ar" ? "الموقع" : "Location"}: ${loc}\n\n${text}`;
}
