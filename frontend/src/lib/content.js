// Text for Recrify's information pages (Help, FAQ, Privacy, Terms, About), in English and Arabic.
// Each block is { h: heading, p: [paragraphs], list: [items] }. Keep it true to what the app does:
// if the app changes how it handles data, change the Privacy page in the same commit.
import { getLang } from "./i18n";

export const LAST_UPDATED = { en: "25 December 2026", ar: "25 ديسمبر 2026" };

// Where the Contact form sends people when they pick Email, chosen by the owner (24 Dec 2026).
// It is never shown as text on the page (his wish): the form opens the visitor's mail app with it.
export const SUPPORT_EMAIL = "yassin.freelance.eng@gmail.com";
export const PORTFOLIO_URL = "https://yaseen369.github.io";
// WhatsApp number the Contact form opens, digits only with the country code (confirmed 24 Dec 2026).
// Also never shown as text on the page.
export const SUPPORT_WHATSAPP = "905488665458";

const HELP = {
  en: {
    title: "Help",
    intro: "How Recrify works, for people looking for a job and for companies that are hiring.",
    sections: [
      { id: "seekers", h: "For job seekers" },
      { h: "Find a role", p: ["Open Find a job to see every open role on Recrify. Search by title, skill or company, and filter by place or language. Each company also has its own careers page with only its roles."] },
      { h: "Apply", list: [
        "Open a role and press Apply. No account is needed.",
        "Enter your name and email (a phone number is optional), choose the language for your interview, and agree to how your details are used.",
        "Upload your resume as a PDF, Word (.docx) or text file, or a clear photo or scan of it, up to 5 MB. A file with selectable text gives the most accurate result.",
        "Take a short interview of a few questions about the role. For each question you can type your answer or record it by voice, and switch between the two at any time.",
      ] },
      { h: "Voice answers", p: ["When you record an answer, your browser asks to use the microphone. The recording is turned into text so you can check it before you send. If your microphone doesn't work, type your answer instead. In English, questions are read aloud with a natural voice; in other languages your browser's own voice reads them."] },
      { h: "After you apply", p: ["You get a reference code. Keep it: on the Check an application page it shows whether your application was received, is in review, or is closed. The company contacts you by email if they want to go further.", "You can delete your application there at any time: press Delete my application and enter the email you applied with."] },
      { id: "companies", h: "For companies" },
      { h: "Create your company account", p: ["Press Post a job and create an account with your company's name, a work email and a password. It's free. You can also try the demo workspace first, which keeps sample data in your browser only."] },
      { h: "Post a role", list: [
        "Start from a template or write your own: the title, the place, about the role, and requirements one per line.",
        "Optionally list the key requirements. Mark any must-have and give the important ones more weight. Each CV is checked against this list, and a missing must-have caps the resume score at 35.",
        "Choose how many interview questions to ask (3 to 6) and how much the resume counts against the interview.",
        "Share your careers page link, or the link to one role. Your roles also appear on the Recrify job board.",
      ] },
      { h: "Upload CVs you already have", p: ["In Candidates, press Upload CVs and add up to 100 at a time: PDF, Word, text or photos of a CV. Recrify reads each one (scans included), scores it against the role, finds the name, email and phone where it can, and adds it to the ranking marked CV only. These candidates haven't had an interview; to add one, invite them to apply on your careers page."] },
      { h: "Read the scores", p: ["Each candidate gets a resume score, an interview score and a final score that combines them with the weights you chose. Open a candidate to see why: which requirements their resume meets, with the line that shows it, any must-have they miss, their answers with a reason for each score, strengths and gaps, and a few questions to ask them about those gaps. The AI's view is a suggestion to help you review. Your team makes the decision."] },
      { h: "Your account", p: ["Open the menu with your company's name at the top right of the workspace to reach Account settings, switch to another account or sign out. In Settings you can change your company details and password, or delete your company account and all its data."] },
      { h: "Decide and keep in touch", p: ["Shortlist, hire or turn down each candidate, add notes for your team, and send them an email from a ready-made message. Export the ranking to Excel or CSV, or download a report in Word."] },
      { h: "Messages", p: ["When candidates contact your company, or send a complaint or feedback about your careers page, it arrives in Messages in your workspace. Mark each one as in progress or resolved."] },
      { h: "Still stuck?", p: ["Look through the FAQ, or send us a message from the Contact page."] },
    ],
  },
  ar: {
    title: "المساعدة",
    intro: "كيف يعمل Recrify للباحثين عن عمل وللشركات التي توظّف.",
    sections: [
      { id: "seekers", h: "للباحثين عن عمل" },
      { h: "ابحث عن وظيفة", p: ["افتح «ابحث عن وظيفة» لترى كل الوظائف المتاحة على Recrify. ابحث بالمسمى أو المهارة أو الشركة، وصفِّ النتائج حسب المكان أو اللغة. ولكل شركة أيضاً صفحة وظائف خاصة بها تعرض وظائفها فقط."] },
      { h: "قدّم طلبك", list: [
        "افتح الوظيفة واضغط «قدّم الآن». لا تحتاج إلى حساب.",
        "اكتب اسمك وبريدك الإلكتروني (رقم الهاتف اختياري)، واختر لغة المقابلة، ووافق على طريقة استخدام بياناتك.",
        "ارفع سيرتك الذاتية بصيغة PDF أو Word (.docx) أو ملف نصي، أو صورة واضحة أو نسخة ممسوحة منها، بحجم أقصاه 5 ميغابايت. الملف الذي نصه قابل للتحديد يعطي أدق نتيجة.",
        "أجب عن مقابلة قصيرة من بضعة أسئلة عن الوظيفة. يمكنك في كل سؤال أن تكتب إجابتك أو تسجلها بصوتك، وأن تبدّل بينهما متى شئت.",
      ] },
      { h: "الإجابة بالصوت", p: ["عند تسجيل إجابتك يطلب المتصفح إذناً لاستخدام الميكروفون. يتحول التسجيل إلى نص لتراجعه قبل الإرسال. إذا لم يعمل الميكروفون فاكتب إجابتك. في الإنجليزية تُقرأ الأسئلة بصوت طبيعي، وفي اللغات الأخرى يقرؤها صوت المتصفح نفسه."] },
      { h: "بعد التقديم", p: ["تحصل على رمز مرجعي، فاحتفظ به: صفحة «تابع طلبك» تبيّن إن كان طلبك قد استُلم أو قيد المراجعة أو أُغلق. وتتواصل الشركة معك بالبريد الإلكتروني إن أرادت المتابعة.", "ويمكنك حذف طلبك من هناك في أي وقت: اضغط «احذف طلبي» واكتب البريد الإلكتروني الذي قدّمت به."] },
      { id: "companies", h: "للشركات" },
      { h: "أنشئ حساب شركتك", p: ["اضغط «انشر وظيفة» وأنشئ حساباً باسم شركتك وبريد عمل وكلمة مرور. الخدمة مجانية. ويمكنك أولاً تجربة مساحة العمل التجريبية التي تحفظ بيانات نموذجية في متصفحك فقط."] },
      { h: "انشر وظيفة", list: [
        "ابدأ من قالب أو اكتب وظيفتك: المسمى والمكان ونبذة عن الوظيفة والمتطلبات، كل متطلب في سطر.",
        "يمكنك أيضاً كتابة المتطلبات الرئيسية، وتحديد ما هو أساسي منها، وإعطاء الأهم وزناً أكبر. تُفحص كل سيرة ذاتية مقابل هذه القائمة، ونقص متطلب أساسي يحدّ درجة السيرة الذاتية عند 35.",
        "اختر عدد أسئلة المقابلة (من 3 إلى 6) ووزن السيرة الذاتية مقابل المقابلة.",
        "شارك رابط صفحة وظائفك أو رابط وظيفة واحدة. وتظهر وظائفك أيضاً في لوحة وظائف Recrify.",
      ] },
      { h: "ارفع سيراً ذاتية لديك", p: ["في «المرشحون» اضغط «رفع سير ذاتية» وأضف حتى 100 في المرة الواحدة: PDF أو Word أو نص أو صور لسيرة ذاتية. يقرأ Recrify كل واحدة (حتى النسخ الممسوحة)، ويقيّمها مقابل الوظيفة، ويستخرج الاسم والبريد والهاتف متى أمكن، ويضيفها إلى الترتيب بعلامة «سيرة ذاتية فقط». هؤلاء المرشحون لم يُجروا مقابلة، ولإضافتها ادعهم للتقديم عبر صفحة وظائفك."] },
      { h: "افهم الدرجات", p: ["يحصل كل مرشح على درجة للسيرة الذاتية ودرجة للمقابلة ودرجة نهائية تجمعهما بالأوزان التي اخترتها. افتح المرشح لترى السبب: أي المتطلبات تحققها سيرته مع السطر الذي يثبت ذلك، وأي متطلب أساسي ينقصه، وإجاباته مع سبب كل درجة، ونقاط القوة والفجوات، وبضعة أسئلة لتطرحها عليه حول تلك الفجوات. رأي الذكاء الاصطناعي اقتراح يساعدك في المراجعة، والقرار لفريقك."] },
      { h: "حسابك", p: ["افتح القائمة التي تحمل اسم شركتك أعلى مساحة العمل لتصل إلى إعدادات الحساب أو تبدّل إلى حساب آخر أو تسجّل الخروج. ومن الإعدادات يمكنك تغيير بيانات شركتك وكلمة المرور، أو حذف حساب شركتك وكل بياناته."] },
      { h: "قرّر وتواصل", p: ["أضف المرشح إلى القائمة المختصرة أو وظّفه أو اعتذر منه، واكتب ملاحظات لفريقك، وأرسل له بريداً من رسالة جاهزة. وصدّر الترتيب إلى Excel أو CSV، أو نزّل تقريراً بصيغة Word."] },
      { h: "الرسائل", p: ["عندما يتواصل المرشحون مع شركتك أو يرسلون شكوى أو ملاحظة عن صفحة وظائفك، تصل إلى «الرسائل» في مساحة عملك. حدّد كل رسالة بأنها قيد المتابعة أو تم حلها."] },
      { h: "ما زلت تحتاج مساعدة؟", p: ["اطّلع على الأسئلة الشائعة، أو راسلنا من صفحة «تواصل معنا»."] },
    ],
  },
};

const FAQ = {
  en: {
    title: "Frequently asked questions",
    intro: "Short answers to what people ask most.",
    items: [
      { q: "Is Recrify free?", a: "Yes. Applying is free, and companies can post roles and review candidates for free." },
      { q: "Do I need an account to apply?", a: "No. Candidates apply with a name, an email and a resume. Only companies create accounts." },
      { q: "Who decides if I get the job?", a: "The company you applied to. AI scores your resume and answers to help their team review, but people at the company make every decision." },
      { q: "How does the AI score me?", a: "It compares your resume with the role's requirements and points to the line that shows each one. In the interview it scores each answer and gives a reason. It is told to judge only job-related skills and answers, and to ignore your name, gender, age, nationality and similar details." },
      { q: "Can I answer in Arabic?", a: "Yes. Choose Arabic for your interview when you apply. You can type or speak your answers in Arabic." },
      { q: "My resume can't be read. What can I do?", a: "Upload a PDF or Word file with selectable text, under 5 MB. A photo or scan works too if it's sharp, straight and well lit. If it still fails, try again in a minute: the server may have been waking up." },
      { q: "The microphone doesn't work.", a: "Allow microphone access when your browser asks, or check your browser's site settings. You can always type your answer instead." },
      { q: "How do I check my application?", a: "Use the reference code you got after applying on the Check an application page." },
      { q: "Can I apply again for the same role?", a: "Each email can apply once to a role. If something went wrong, contact the company from the Contact page and give your reference code." },
      { q: "How do I delete my data?", a: "Candidates: open Check an application, enter your reference, press Delete my application and type the email you applied with. Companies: in the workspace, open Settings and use Delete account, which removes your company, roles and candidates." },
      { q: "How do I sign out or use another account?", a: "In the workspace, open the menu with your company's name at the top right and choose Sign out or Switch account." },
      { q: "I forgot my password. What do I do?", a: "On the sign-in page, choose Forgot your password? and enter the email you signed up with. We email you a link to set a new password. It works once and expires after 30 minutes." },
      { q: "What does a must-have requirement do?", a: "When a company marks a requirement as a must-have and a CV doesn't show it, that CV's resume score can't go above 35, so it falls down the ranking. Weights (×2, ×3) make a requirement count more in the score." },
      { q: "Can a company add CVs it already has?", a: "Yes. In Candidates, Upload CVs adds up to 100 at a time, scores each against the role and adds it to the ranking marked CV only, without an interview." },
      { q: "What's the demo workspace?", a: "A sample company with made-up roles and candidates, so you can see how hiring works. It keeps everything in your browser only. Leave it any time, or create a real company account." },
      { q: "Does Recrify work on a phone?", a: "Yes. Every page works on phones, tablets and computers." },
    ],
  },
  ar: {
    title: "الأسئلة الشائعة",
    intro: "إجابات قصيرة عن أكثر ما يسأل عنه الناس.",
    items: [
      { q: "هل Recrify مجاني؟", a: "نعم. التقديم مجاني، ويمكن للشركات نشر الوظائف ومراجعة المرشحين مجاناً." },
      { q: "هل أحتاج إلى حساب لأقدّم؟", a: "لا. يقدّم المرشح باسمه وبريده الإلكتروني وسيرته الذاتية. الحسابات للشركات فقط." },
      { q: "من يقرر إن كنت سأحصل على الوظيفة؟", a: "الشركة التي قدّمت إليها. يقيّم الذكاء الاصطناعي سيرتك وإجاباتك ليساعد فريقها في المراجعة، لكن موظفي الشركة هم من يتخذون كل قرار." },
      { q: "كيف يقيّمني الذكاء الاصطناعي؟", a: "يقارن سيرتك بمتطلبات الوظيفة ويشير إلى السطر الذي يثبت كل متطلب. وفي المقابلة يقيّم كل إجابة ويذكر السبب. وهو موجّه للحكم على المهارات والإجابات المتعلقة بالعمل فقط، وتجاهل الاسم والجنس والعمر والجنسية وما شابهها." },
      { q: "هل يمكنني الإجابة بالعربية؟", a: "نعم. اختر العربية لغةً للمقابلة عند التقديم، ويمكنك كتابة إجاباتك أو قولها بالعربية." },
      { q: "لا يمكن قراءة سيرتي الذاتية. ماذا أفعل؟", a: "ارفع ملف PDF أو Word نصه قابل للتحديد وحجمه أقل من 5 ميغابايت. وتصلح أيضاً الصورة أو النسخة الممسوحة إذا كانت واضحة ومستقيمة وجيدة الإضاءة. وإن استمرت المشكلة فحاول بعد دقيقة، فقد يكون الخادم في طور التشغيل." },
      { q: "الميكروفون لا يعمل.", a: "اسمح باستخدام الميكروفون عندما يطلب المتصفح ذلك، أو راجع إعدادات الموقع في متصفحك. ويمكنك دائماً كتابة إجابتك بدلاً من ذلك." },
      { q: "كيف أتابع طلبي؟", a: "استخدم الرمز المرجعي الذي حصلت عليه بعد التقديم في صفحة «تابع طلبك»." },
      { q: "هل يمكنني التقديم مرة أخرى على الوظيفة نفسها؟", a: "يمكن لكل بريد إلكتروني التقديم مرة واحدة على الوظيفة. وإن حدث خطأ فراسل الشركة من صفحة «تواصل معنا» واذكر رمزك المرجعي." },
      { q: "كيف أحذف بياناتي؟", a: "المرشحون: افتح «تابع طلبك» واكتب رمزك المرجعي ثم اضغط «احذف طلبي» واكتب البريد الإلكتروني الذي قدّمت به. الشركات: افتح «الإعدادات» في مساحة العمل واستخدم «حذف الحساب»، فيُحذف حساب شركتك ووظائفها ومرشحوها." },
      { q: "كيف أسجّل الخروج أو أستخدم حساباً آخر؟", a: "في مساحة العمل افتح القائمة التي تحمل اسم شركتك في الأعلى واختر «تسجيل الخروج» أو «تبديل الحساب»." },
      { q: "نسيت كلمة المرور، ماذا أفعل؟", a: "في صفحة تسجيل الدخول اختر «نسيت كلمة المرور؟» وأدخل البريد الإلكتروني الذي سجّلت به. سنرسل لك رابطاً لتعيين كلمة مرور جديدة، يعمل مرة واحدة وينتهي بعد 30 دقيقة." },
      { q: "ماذا يعني المتطلب الأساسي؟", a: "عندما تحدد الشركة متطلباً بأنه أساسي ولا تُظهره السيرة الذاتية، لا تتجاوز درجة تلك السيرة 35، فتنزل في الترتيب. والأوزان (×2 و×3) تجعل المتطلب يُحتسب أكثر في الدرجة." },
      { q: "هل يمكن للشركة إضافة سير ذاتية لديها؟", a: "نعم. في «المرشحون» يضيف زر «رفع سير ذاتية» حتى 100 في المرة الواحدة، ويقيّم كل واحدة مقابل الوظيفة ويضيفها إلى الترتيب بعلامة «سيرة ذاتية فقط» دون مقابلة." },
      { q: "ما مساحة العمل التجريبية؟", a: "شركة نموذجية بوظائف ومرشحين غير حقيقيين لترى كيف يعمل التوظيف. تحفظ كل شيء في متصفحك فقط. يمكنك الخروج منها في أي وقت أو إنشاء حساب شركة حقيقي." },
      { q: "هل يعمل Recrify على الهاتف؟", a: "نعم. كل الصفحات تعمل على الهواتف والأجهزة اللوحية والحواسيب." },
    ],
  },
};

const PRIVACY = {
  en: {
    title: "Privacy policy",
    intro: "This page explains, in plain words, what Recrify collects, why, where it is kept, and how to have it removed.",
    sections: [
      { h: "Who runs Recrify", p: ["Recrify is an independent project built by Yaseen Abdelrhman. It began as a graduation project at Near East University. Companies that post roles on Recrify decide what happens with the applications they receive, and are responsible for using candidates' details lawfully."] },
      { h: "If you apply for a role", list: [
        "Your name, email, optional phone number and the interview language you choose.",
        "Your resume. The file is read to take out its text, then deleted from our server straight away. The text is kept with your application. A photo or scan is read on our own server with Tesseract text recognition; it isn't sent to another service.",
        "Your interview answers, the scores and reasons the AI gives, and the summary for the hiring team.",
        "If you record an answer, the recording is sent to our server, turned into text with Google's speech recognition service, and not kept.",
      ] },
      { h: "If you create a company account", list: [
        "Your company's name, the email you sign in with, and any details you add (about, website, default language).",
        "Your password is never stored as written. We keep only a salted hash of it (PBKDF2).",
        "If you ask to reset your password, your email address goes to Brevo, the service that delivers the reset email.",
        "The roles you post, your decisions and notes on candidates, and messages sent to your company.",
        "CVs you upload yourself: the file is read and deleted straight away, and its text, the name, email and phone found in it, and its scores are kept with the role. Your company is responsible for having the right to process these CVs.",
      ] },
      { h: "If you send us a message", p: ["Your name, email, the message and any reference you add. Messages about a company go to that company's inbox; others go to the Recrify team. If you choose email or WhatsApp, the message is sent from your own mail app or WhatsApp, so that service also handles it, and a copy is saved with us."] },
      { h: "How AI is used", p: ["To score a resume and interview answers, the resume text, the role's description and your answers are sent to Cloudflare Workers AI, which runs the language model (Llama 3.3, with Mistral as a backup). In English, interview questions are read aloud with a voice model on Cloudflare. The AI's output is a suggestion for the hiring team. It is told to ignore names, gender, age, nationality and other details that aren't about the job. It can be wrong, and people at the company make every decision."] },
      { h: "Where your data is kept", list: [
        "Applications, company accounts and messages: in a PostgreSQL database hosted by Supabase.",
        "The Recrify server runs on Railway, and the website is served by Cloudflare Pages.",
        "The demo workspace, your language choice and, for companies, your sign-in: in your own browser, on your device.",
      ] },
      { h: "What we don't do", p: ["Recrify shows no ads, uses no tracking or advertising cookies, and doesn't sell or share your details for marketing."] },
      { h: "Who can see your application", p: ["Only the company you applied to, in its workspace. Anyone with your reference code can see the role, the company, the date and whether your application is received, in review or closed, but not your details or scores."] },
      { h: "How long data is kept", p: ["Applications stay until you delete yours, or the company deletes the candidate, the role or its account. Deleting a company account deletes all of its roles, candidates and messages. Messages to the Recrify team are deleted once they have been dealt with."] },
      { h: "Your choices", list: [
        "To delete your application yourself, open Check an application, enter your reference and press Delete my application. You'll need the email you applied with.",
        "To see or correct your application, contact the company from the Contact page and give your reference code.",
        "Companies can delete candidates, roles or their whole account from their workspace at any time.",
        "For anything else about your data, write to us from the Contact page.",
      ] },
      { h: "Changes", p: ["If this policy changes, we update this page and the date at the top."] },
    ],
  },
  ar: {
    title: "سياسة الخصوصية",
    intro: "توضح هذه الصفحة بكلمات بسيطة ما يجمعه Recrify ولماذا وأين يُحفظ وكيف تطلب حذفه.",
    sections: [
      { h: "من يدير Recrify", p: ["Recrify مشروع مستقل بناه ياسين عبد الرحمن، وبدأ مشروعَ تخرج في جامعة الشرق الأدنى. والشركات التي تنشر وظائفها على Recrify هي التي تقرر ما يحدث للطلبات التي تصلها، وهي مسؤولة عن استخدام بيانات المرشحين بشكل قانوني."] },
      { h: "إذا قدّمت على وظيفة", list: [
        "اسمك وبريدك الإلكتروني ورقم هاتفك الاختياري ولغة المقابلة التي تختارها.",
        "سيرتك الذاتية. يُقرأ الملف لاستخراج نصه ثم يُحذف من خادمنا فوراً، ويُحفظ النص مع طلبك. وتُقرأ الصورة أو النسخة الممسوحة على خادمنا نفسه بأداة Tesseract للتعرف على النص، ولا تُرسل إلى خدمة أخرى.",
        "إجاباتك في المقابلة، والدرجات والأسباب التي يقدمها الذكاء الاصطناعي، والملخص المعدّ لفريق التوظيف.",
        "إذا سجلت إجابة بصوتك، يُرسل التسجيل إلى خادمنا ويحوَّل إلى نص بخدمة التعرف على الكلام من Google، ولا يُحفظ.",
      ] },
      { h: "إذا أنشأت حساب شركة", list: [
        "اسم شركتك والبريد الذي تسجّل الدخول به وأي تفاصيل تضيفها (النبذة والموقع واللغة الافتراضية).",
        "لا تُحفظ كلمة المرور كما كتبتها أبداً، بل نحفظ بصمة مشفّرة منها فقط (PBKDF2 مع قيمة عشوائية).",
        "إذا طلبت إعادة تعيين كلمة المرور، يُرسَل بريدك الإلكتروني إلى Brevo، وهي الخدمة التي توصل رسالة إعادة التعيين.",
        "الوظائف التي تنشرها، وقراراتك وملاحظاتك عن المرشحين، والرسائل المرسلة إلى شركتك.",
        "السير الذاتية التي ترفعها بنفسك: يُقرأ الملف ثم يُحذف فوراً، ويُحفظ نصه والاسم والبريد والهاتف المستخرجة منه ودرجاته مع الوظيفة. وشركتك مسؤولة عن امتلاك الحق في معالجة هذه السير.",
      ] },
      { h: "إذا راسلتنا", p: ["اسمك وبريدك ورسالتك وأي رقم مرجعي تضيفه. الرسائل المتعلقة بشركة تصل إلى بريد تلك الشركة، والباقي يصل إلى فريق Recrify. وإذا اخترت البريد الإلكتروني أو واتساب فإن الرسالة تُرسل من تطبيق البريد أو واتساب لديك، فتتعامل معها تلك الخدمة أيضاً، وتُحفظ نسخة منها لدينا."] },
      { h: "كيف يُستخدم الذكاء الاصطناعي", p: ["لتقييم السيرة الذاتية وإجابات المقابلة، يُرسل نص السيرة ووصف الوظيفة وإجاباتك إلى Cloudflare Workers AI الذي يشغّل النموذج اللغوي (Llama 3.3، وMistral احتياطياً). وفي الإنجليزية تُقرأ أسئلة المقابلة بنموذج صوتي على Cloudflare. ما يقدمه الذكاء الاصطناعي اقتراح لفريق التوظيف، وهو موجّه لتجاهل الأسماء والجنس والعمر والجنسية وكل ما لا يتعلق بالعمل. وقد يخطئ، وموظفو الشركة هم من يتخذون كل قرار."] },
      { h: "أين تُحفظ بياناتك", list: [
        "الطلبات وحسابات الشركات والرسائل: في قاعدة بيانات PostgreSQL تستضيفها Supabase.",
        "يعمل خادم Recrify على Railway، ويُقدَّم الموقع عبر Cloudflare Pages.",
        "مساحة العمل التجريبية واختيار اللغة، وتسجيل دخول الشركات: في متصفحك على جهازك.",
      ] },
      { h: "ما لا نفعله", p: ["لا يعرض Recrify إعلانات، ولا يستخدم ملفات تتبع أو إعلانات، ولا يبيع بياناتك أو يشاركها لأغراض تسويقية."] },
      { h: "من يرى طلبك", p: ["الشركة التي قدّمت إليها فقط، داخل مساحة عملها. ويمكن لمن يملك رمزك المرجعي أن يرى الوظيفة والشركة والتاريخ وحالة الطلب (مستلم أو قيد المراجعة أو مغلق)، دون بياناتك أو درجاتك."] },
      { h: "مدة الاحتفاظ بالبيانات", p: ["تبقى الطلبات حتى تحذف طلبك بنفسك، أو تحذف الشركة المرشح أو الوظيفة أو حسابها. وحذف حساب الشركة يحذف كل وظائفها ومرشحيها ورسائلها. وتُحذف الرسائل المرسلة إلى فريق Recrify بعد الانتهاء منها."] },
      { h: "خياراتك", list: [
        "لحذف طلبك بنفسك افتح «تابع طلبك» واكتب رمزك المرجعي ثم اضغط «احذف طلبي»، وستحتاج إلى البريد الإلكتروني الذي قدّمت به.",
        "لرؤية طلبك أو تصحيحه راسل الشركة من صفحة «تواصل معنا» واذكر رمزك المرجعي.",
        "يمكن للشركات حذف المرشحين أو الوظائف أو الحساب كاملاً من مساحة العمل في أي وقت.",
        "ولأي أمر آخر يخص بياناتك، راسلنا من صفحة «تواصل معنا».",
      ] },
      { h: "التغييرات", p: ["إذا تغيرت هذه السياسة نحدّث هذه الصفحة والتاريخ في أعلاها."] },
    ],
  },
};

const TERMS = {
  en: {
    title: "Terms of use",
    intro: "The simple rules for using Recrify. By using Recrify you agree to them.",
    sections: [
      { h: "The service", p: ["Recrify helps people find and apply for jobs and helps companies review applicants with the help of AI. It is free to use. It is offered as it is, without promises that it will always be available or free of mistakes."] },
      { h: "For candidates", list: [
        "Give true information in your application, and apply only with your own resume.",
        "Your interview answers should be your own words.",
        "Recrify doesn't decide who is hired and can't promise any result.",
      ] },
      { h: "For companies", list: [
        "Post only real roles that you are hiring for, with honest details. No fees may be asked from candidates.",
        "Don't post roles that are illegal or discriminate against people for their gender, religion, origin, age, disability or similar reasons.",
        "Use candidates' details only to hire for the role they applied to, and follow the data protection laws that apply to you.",
        "AI scores are suggestions. Your team reviews each candidate and makes the decision.",
        "Keep your password safe. You are responsible for what is done with your account.",
      ] },
      { h: "Not allowed", list: [
        "Spam, fake accounts, or collecting people's details for other uses.",
        "Trying to break, overload or get around the security of the service.",
        "Using Recrify to harm, mislead or harass anyone.",
      ] },
      { h: "Removing content", p: ["We may remove roles, messages or accounts that break these terms, and may suspend the service to protect people or the system."] },
      { h: "Limits", p: ["We work to keep Recrify running and accurate, but we aren't responsible for hiring decisions, for what companies or candidates post, or for losses caused by the service being unavailable."] },
      { h: "Changes", p: ["We may update these terms. The date at the top shows the latest version. If you keep using Recrify after a change, the new terms apply."] },
      { h: "Questions", p: ["Write to us from the Contact page."] },
    ],
  },
  ar: {
    title: "شروط الاستخدام",
    intro: "القواعد البسيطة لاستخدام Recrify. باستخدامك Recrify فإنك توافق عليها.",
    sections: [
      { h: "الخدمة", p: ["يساعد Recrify الناس على إيجاد الوظائف والتقديم عليها، ويساعد الشركات على مراجعة المتقدمين بمساعدة الذكاء الاصطناعي. استخدامه مجاني، ويُقدَّم كما هو دون وعود بأن يكون متاحاً دائماً أو خالياً من الأخطاء."] },
      { h: "للمرشحين", list: [
        "قدّم معلومات صحيحة في طلبك، وقدّم بسيرتك الذاتية أنت فقط.",
        "يجب أن تكون إجاباتك في المقابلة بكلماتك أنت.",
        "لا يقرر Recrify من يُوظَّف ولا يضمن أي نتيجة.",
      ] },
      { h: "للشركات", list: [
        "انشر وظائف حقيقية فقط توظّف لها فعلاً وبتفاصيل صادقة، ولا يجوز طلب أي رسوم من المرشحين.",
        "لا تنشر وظائف مخالفة للقانون أو تميّز ضد الناس بسبب الجنس أو الدين أو الأصل أو العمر أو الإعاقة أو ما شابه ذلك.",
        "استخدم بيانات المرشحين للتوظيف في الوظيفة التي قدّموا إليها فقط، والتزم بقوانين حماية البيانات التي تنطبق عليك.",
        "درجات الذكاء الاصطناعي اقتراحات، وفريقك يراجع كل مرشح ويتخذ القرار.",
        "احفظ كلمة المرور في مكان آمن، فأنت مسؤول عما يُفعل بحسابك.",
      ] },
      { h: "غير مسموح", list: [
        "الرسائل المزعجة أو الحسابات المزيفة أو جمع بيانات الناس لأغراض أخرى.",
        "محاولة تعطيل الخدمة أو إثقالها أو تجاوز حمايتها.",
        "استخدام Recrify لإيذاء أي شخص أو تضليله أو مضايقته.",
      ] },
      { h: "إزالة المحتوى", p: ["قد نزيل الوظائف أو الرسائل أو الحسابات التي تخالف هذه الشروط، وقد نوقف الخدمة مؤقتاً لحماية الناس أو النظام."] },
      { h: "الحدود", p: ["نعمل على أن يبقى Recrify متاحاً ودقيقاً، لكننا لسنا مسؤولين عن قرارات التوظيف، ولا عما تنشره الشركات أو المرشحون، ولا عن أي خسارة بسبب توقف الخدمة."] },
      { h: "التغييرات", p: ["قد نحدّث هذه الشروط، والتاريخ في الأعلى يبيّن أحدث نسخة. إذا واصلت استخدام Recrify بعد التغيير فإن الشروط الجديدة تنطبق."] },
      { h: "أسئلة", p: ["راسلنا من صفحة «تواصل معنا»."] },
    ],
  },
};

const ABOUT = {
  en: {
    title: "About Recrify",
    intro: "Jobs and hiring, with a fair first interview for everyone.",
    sections: [
      { h: "Why Recrify", p: ["Small companies get many applications and little time, and candidates often hear nothing back. Recrify reads every resume, gives every applicant a short interview, and explains each score, so a team can review everyone fairly and quickly, and candidates always know where they stand."] },
      { h: "What it does", list: [
        "A public job board and a careers page for every company.",
        "A short interview that candidates can type or speak, in the language they choose.",
        "Scores with reasons: the requirements a resume meets, with the evidence, and a reason for each answer's score.",
        "A workspace for hiring teams: rankings, decisions, notes, emails to candidates, exports and messages.",
      ] },
      { h: "Who made it", p: ["Recrify was built by Yaseen Abdelrhman, a software engineer, and began as his graduation project at Near East University, supervised by Prof. Dr. Fadi Al-Turjman. It runs on React, FastAPI, PostgreSQL and Cloudflare Workers AI."], link: { href: "https://yaseen369.github.io", label: "See Yaseen's portfolio" } },
      { h: "Get in touch", p: ["Questions, ideas or problems are welcome from the Contact page."] },
    ],
  },
  ar: {
    title: "عن Recrify",
    intro: "الوظائف والتوظيف، مع مقابلة أولى عادلة للجميع.",
    sections: [
      { h: "لماذا Recrify", p: ["تصل الشركات الصغيرة طلبات كثيرة ووقتها قليل، وكثيراً ما لا يسمع المرشحون أي رد. يقرأ Recrify كل سيرة ذاتية ويجري لكل متقدم مقابلة قصيرة ويشرح كل درجة، ليتمكن الفريق من مراجعة الجميع بعدل وسرعة، ويعرف المرشح دائماً أين وصل طلبه."] },
      { h: "ماذا يقدّم", list: [
        "لوحة وظائف عامة وصفحة وظائف لكل شركة.",
        "مقابلة قصيرة يجيب عنها المرشح كتابةً أو بصوته، باللغة التي يختارها.",
        "درجات مع أسبابها: المتطلبات التي تحققها السيرة مع الدليل، وسبب درجة كل إجابة.",
        "مساحة عمل لفرق التوظيف: ترتيب المرشحين والقرارات والملاحظات ورسائل البريد والتصدير والرسائل.",
      ] },
      { h: "من صنعه", p: ["بنى Recrify المهندس ياسين عبد الرحمن، وبدأ مشروعَ تخرجه في جامعة الشرق الأدنى بإشراف الأستاذ الدكتور فادي الترجمان. ويعمل بتقنيات React وFastAPI وPostgreSQL وCloudflare Workers AI."], link: { href: "https://yaseen369.github.io", label: "شاهد معرض أعمال ياسين" } },
      { h: "تواصل معنا", p: ["نرحّب بأسئلتك وأفكارك والمشكلات التي تواجهك عبر صفحة «تواصل معنا»."] },
    ],
  },
};

const PAGES = { help: HELP, faq: FAQ, privacy: PRIVACY, terms: TERMS, about: ABOUT };

export function pageContent(name) {
  const page = PAGES[name];
  if (!page) return null;
  return getLang() === "ar" ? page.ar : page.en;
}

export function lastUpdated() {
  return getLang() === "ar" ? LAST_UPDATED.ar : LAST_UPDATED.en;
}
