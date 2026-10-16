const now = new Date().toISOString();

export const SEEDED_JOBS = [
  {
    id: "seed_backend_developer_riyadh",
    title: "Backend Developer",
    requirements: `Location: Riyadh, Saudi Arabia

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
    questionCount: 4,
    weightResume: 0.6,
    weightInterview: 0.4,
    createdAt: now,
  },
  {
    id: "seed_civil_engineer_onsite",
    title: "Civil Engineer",
    requirements: `Location: On-site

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
    questionCount: 4,
    weightResume: 0.6,
    weightInterview: 0.4,
    createdAt: now,
  },
  {
    id: "seed_electronics_engineer",
    title: "Electronics Engineer",
    requirements: `Location: Company Location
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
    questionCount: 4,
    weightResume: 0.6,
    weightInterview: 0.4,
    createdAt: now,
  },
];

const jobById = Object.fromEntries(SEEDED_JOBS.map((job) => [job.id, job]));

const interviewBank = {
  seed_backend_developer_riyadh: [
    ["Tell me about a backend API you built and how you structured it.", "I built REST APIs using FastAPI and Flask patterns, separating routing, validation, business logic, and database access. I used clear request and response models, tested endpoints with Postman, and kept the API contract documented so frontend developers could integrate without ambiguity."],
    ["How do you approach database performance tuning?", "I start by checking the query plan and indexes, then look for repeated queries, unnecessary joins, and large payloads. On PostgreSQL or MySQL I would add indexes around high-cardinality lookup fields, avoid selecting unused columns, and measure response time before and after each change."],
    ["What security practices do you apply in backend development?", "I avoid storing plain-text secrets, validate incoming data, use authentication and authorization checks, and protect sensitive endpoints with least-privilege access. For APIs I also consider rate limiting, proper error messages, secure password hashing, and careful handling of tokens."],
    ["How would you collaborate with frontend and product teams?", "I would clarify requirements early, agree on API payloads, share sample responses, and keep communication open when constraints change. I also prefer short feedback loops through code reviews, API documentation, and staging tests before release."],
  ],
  seed_civil_engineer_onsite: [
    ["Walk me through how you would plan an infrastructure project from design to delivery.", "I would begin with site information, survey data, regulatory requirements, and stakeholder constraints. Then I would prepare design drawings, review feasibility and safety risks, estimate resources and costs, coordinate with contractors, and track progress through documented inspections."],
    ["How do you ensure construction work follows safety and regulatory standards?", "I use approved drawings, method statements, safety checklists, and site inspections to compare actual work against standards. I would document non-conformities, coordinate corrections with supervisors, and escalate safety risks before they affect schedule or quality."],
    ["What tools or documents do you use to manage project execution?", "I rely on drawings, BOQs, progress reports, inspection records, and schedule tools such as MS Project or Primavera when available. For technical design and review, AutoCAD or Civil 3D helps keep drawings consistent and easier to coordinate."],
    ["Tell me about a time you had to communicate with multiple stakeholders.", "In academic and student leadership settings, I coordinated with faculty, committees, and external representatives. I learned to summarize technical details clearly, keep written records, and align people around deadlines and responsibilities."],
  ],
  seed_electronics_engineer: [
    ["Describe an electronics project where you designed or tested a circuit.", "I worked on a biometric monitoring device that measured heart rate and oxygen saturation using optical sensors. The project required circuit understanding, filtering techniques, and validation of readings before displaying data in a mobile interface."],
    ["How do you troubleshoot hardware that is not behaving as expected?", "I break the system into blocks, confirm power and grounding first, then test signals stage by stage with available tools. I compare measured values against the schematic, check component orientation, inspect soldering or connections, and isolate whether the issue is hardware, firmware, or integration."],
    ["What PCB or electronics design tools are you familiar with?", "I am familiar with circuit analysis concepts and design tools such as AutoCAD, and I understand the role of PCB tools like KiCad, Eagle, or Altium for schematics and layouts. I would use design rules and peer review before fabrication."],
    ["How would you work with software or manufacturing teams?", "I would provide clear specifications, pin maps, test procedures, and known constraints. During integration I would communicate expected electrical behavior, document test results, and work with the team to resolve firmware, enclosure, or production issues."],
  ],
};

const candidates = [
  {
    id: "ahmed_ali",
    name: "Ahmed Ali",
    email: "ahmed.ali@example.com",
    jobId: "seed_backend_developer_riyadh",
    resumeScore: 82,
    interviewScore: 86,
    finalScore: 84,
    resume: "Junior Backend Developer - Python. FastAPI, Flask, PostgreSQL, MySQL, Docker, Git, Postman. Backend Developer Intern at TechNova Solutions building RESTful APIs, JWT authentication, role-based access control, and query optimization.",
    strengths: ["FastAPI and Python backend experience", "PostgreSQL and MySQL exposure", "REST API and JWT authentication practice", "Docker and Git familiarity"],
    weaknesses: ["Less than 3 years professional experience", "Cloud and Kubernetes experience not shown", "Limited GCC work history"],
    matched: ["Python", "FastAPI", "REST APIs", "PostgreSQL", "MySQL", "Docker", "Git"],
    missing: ["AWS", "Kubernetes", "CI/CD", "3 years experience"],
  },
  {
    id: "sara_mohamed",
    name: "Sara Mohamed",
    email: "sara.mohamed@example.com",
    jobId: "seed_backend_developer_riyadh",
    resumeScore: 74,
    interviewScore: 78,
    finalScore: 76,
    resume: "Junior Backend Developer. Computer Engineering student with Python, Java, Flask, MySQL, Git, CRUD web applications, relational schemas, and a student registration system project.",
    strengths: ["Python and Flask fundamentals", "MySQL schema design", "Git collaboration", "CRUD application project"],
    weaknesses: ["No production backend ownership shown", "No Docker or cloud experience listed", "English level is intermediate"],
    matched: ["Python", "Java", "Flask", "MySQL", "Git", "API development"],
    missing: ["PostgreSQL", "Docker", "Cloud", "Microservices"],
  },
  {
    id: "yaseen_abdelrhman",
    name: "Yaseen Abdelrhman",
    email: "yaseenhakeem199@gmail.com",
    jobId: "seed_backend_developer_riyadh",
    resumeScore: 86,
    interviewScore: 88,
    finalScore: 87,
    resume: "Backend Developer. Software Engineering student with Python, Java, C++, SQL databases, RESTful APIs, Git/GitHub, OOP, SDLC, requirements engineering, system design, teamwork, and leadership.",
    strengths: ["Strong backend development alignment", "Python, Java, and C++", "REST API and SQL database knowledge", "Git and system design awareness"],
    weaknesses: ["Still completing degree", "Cloud and CI/CD not clearly listed", "Professional employment history is limited"],
    matched: ["Backend Development", "Python", "Java", "RESTful APIs", "SQL", "Git", "System Design"],
    missing: ["AWS", "Docker", "Kubernetes", "CI/CD"],
  },
  {
    id: "john_doe",
    name: "John Doe",
    email: "john.doe@example.com",
    jobId: "seed_backend_developer_riyadh",
    resumeScore: 39,
    interviewScore: 42,
    finalScore: 40,
    resume: "Entry-level candidate with general IT support experience, HTML, CSS, basic Python, MS Office, and no major backend projects listed.",
    strengths: ["Basic Python exposure", "IT support background", "Documentation habits"],
    weaknesses: ["No database depth", "No REST API project", "No CS or software engineering degree", "No professional backend experience"],
    matched: ["Basic Python", "Documentation"],
    missing: ["REST APIs", "PostgreSQL", "Docker", "Git", "Backend security"],
  },
  {
    id: "omer_abdelrhman",
    name: "Omer Abdelrhman",
    email: "omer.abdelrhman2939@gmail.com",
    jobId: "seed_civil_engineer_onsite",
    resumeScore: 84,
    interviewScore: 83,
    finalScore: 84,
    resume: "Civil Engineering graduate from Near East University. Leadership roles as Sudanese Association Vice President, General Secretary, Foreign Affairs Secretary, and Civil Engineering Department Representative. Strong coordination, reporting, communication, and stakeholder engagement.",
    strengths: ["Civil Engineering degree", "Civil department representation", "Leadership and stakeholder communication", "Reporting and coordination experience"],
    weaknesses: ["Professional site engineering experience is limited", "AutoCAD/Civil 3D not explicit in extracted resume", "PE certification not listed"],
    matched: ["Civil Engineering", "Reports", "Coordination", "Leadership", "Stakeholder communication"],
    missing: ["AutoCAD", "Civil 3D", "Primavera", "PE license"],
  },
  {
    id: "lina_hassan",
    name: "Lina Hassan",
    email: "lina.hassan@example.com",
    jobId: "seed_civil_engineer_onsite",
    resumeScore: 42,
    interviewScore: 46,
    finalScore: 44,
    resume: "Statistics graduate and Data Analyst Intern with Excel, SQL, Power BI, regression, reporting, and dashboarding experience.",
    strengths: ["Analytical reporting", "SQL and data handling", "Dashboard communication"],
    weaknesses: ["No civil engineering degree", "No construction or site inspection experience", "No AutoCAD or Civil 3D"],
    matched: ["Reports", "Data analysis", "Communication"],
    missing: ["Civil Engineering", "Construction methods", "AutoCAD", "Safety standards"],
  },
  {
    id: "emre_can",
    name: "Emre Can",
    email: "emre.can@example.com",
    jobId: "seed_civil_engineer_onsite",
    resumeScore: 31,
    interviewScore: 35,
    finalScore: 33,
    resume: "Frontend Engineer profile with HTML, CSS, JavaScript, Git, web development internship, and no major civil engineering projects listed.",
    strengths: ["Basic technical documentation mindset", "Git familiarity", "Some software project exposure"],
    weaknesses: ["No civil engineering education", "No infrastructure project experience", "No design or drafting tools", "No site supervision background"],
    matched: ["Documentation", "Teamwork"],
    missing: ["Civil Engineering", "AutoCAD", "Construction", "Project management"],
  },
  {
    id: "ahmed_zuhair",
    name: "Ahmed Siddig",
    email: "atrezer1@gmail.com",
    jobId: "seed_electronics_engineer",
    resumeScore: 83,
    interviewScore: 82,
    finalScore: 83,
    resume: "Final-year Electrical and Electronics Engineering student with power systems, control systems, IoT, solar-powered mobile heart monitoring system, biometric optical sensors, Kalman/IIR/Butterworth filters, React Native interface, circuit analysis, MATLAB, AutoCAD, project management, and leadership.",
    strengths: ["Electrical and electronics engineering background", "Circuit analysis and IoT project", "Sensor-based biometric monitoring project", "MATLAB and AutoCAD exposure"],
    weaknesses: ["Internship-level rather than full-time engineering experience", "Specific PCB tools not listed", "Embedded C/C++ not clearly listed"],
    matched: ["Electronics Engineering", "Circuit Analysis", "Sensors", "IoT", "MATLAB", "AutoCAD", "Testing"],
    missing: ["Altium", "KiCad", "EMC compliance", "Embedded C/C++"],
  },
  {
    id: "fatima_noor",
    name: "Fatima Noor",
    email: "fatima.noor@example.com",
    jobId: "seed_electronics_engineer",
    resumeScore: 34,
    interviewScore: 38,
    finalScore: 36,
    resume: "UI/UX designer transitioning into frontend development with Figma, Adobe XD, basic HTML and CSS, and experience designing interfaces and prototypes.",
    strengths: ["Design documentation", "Prototype thinking", "Cross-functional collaboration with developers"],
    weaknesses: ["No electronics degree", "No circuit design", "No PCB tools", "No hardware testing experience"],
    matched: ["Documentation", "Cross-functional collaboration"],
    missing: ["Electronics Engineering", "PCB layout", "Analog electronics", "Testing tools"],
  },
  {
    id: "omar_khaled",
    name: "Omar Khaled",
    email: "omar.khaled@example.com",
    jobId: "seed_electronics_engineer",
    resumeScore: 30,
    interviewScore: 34,
    finalScore: 32,
    resume: "Data Analyst Intern profile with Excel, SQL, data cleaning, reporting, and sales report preparation.",
    strengths: ["Reporting discipline", "Basic SQL and data cleaning", "Attention to organized records"],
    weaknesses: ["No electronics engineering background", "No circuit or PCB experience", "No hardware testing tools", "No embedded systems"],
    matched: ["Reports", "Data organization"],
    missing: ["Circuit design", "PCB layout", "Microcontrollers", "Oscilloscope"],
  },
  {
    id: "test2_yaseen_backend",
    name: "Yaseen Abdelrhman",
    email: "yaseenhakeem199+test2@gmail.com",
    jobId: "seed_backend_developer_riyadh",
    resumeScore: 89,
    interviewScore: 91,
    finalScore: 90,
    resume: "Second test interview generated from Yaseen's CV: backend developer profile with Python, Java, C++, REST APIs, SQL databases, Git/GitHub, OOP, SDLC, requirements engineering, and system design.",
    strengths: ["Backend development focus", "REST API and SQL knowledge", "Python, Java, and C++", "System design awareness"],
    weaknesses: ["Cloud deployment evidence is limited", "CI/CD and Kubernetes are not explicit"],
    matched: ["Backend Development", "Python", "Java", "RESTful APIs", "SQL", "Git", "System Design"],
    missing: ["AWS", "Kubernetes", "CI/CD"],
  },
  {
    id: "test2_ahmed_ali_backend",
    name: "Ahmed Ali",
    email: "ahmed.ali+test2@example.com",
    jobId: "seed_backend_developer_riyadh",
    resumeScore: 84,
    interviewScore: 83,
    finalScore: 84,
    resume: "Second test interview generated from Ahmed Ali's CV: Python backend intern with FastAPI, Flask, PostgreSQL, MySQL, Docker, Git, Postman, JWT authentication, RBAC, and query optimization.",
    strengths: ["FastAPI practical experience", "Database query optimization", "JWT and RBAC exposure", "Docker and Git tools"],
    weaknesses: ["Professional experience is still internship-level", "Cloud and GCC experience not shown"],
    matched: ["Python", "FastAPI", "REST APIs", "PostgreSQL", "MySQL", "Docker", "Git"],
    missing: ["AWS", "Kubernetes", "3 years experience"],
  },
  {
    id: "test2_sara_backend",
    name: "Sara Mohamed",
    email: "sara.mohamed+test2@example.com",
    jobId: "seed_backend_developer_riyadh",
    resumeScore: 76,
    interviewScore: 73,
    finalScore: 75,
    resume: "Second test interview generated from Sara Mohamed's CV: Computer Engineering student with Python, Java, Flask, MySQL, Git collaboration, CRUD applications, and database schema design.",
    strengths: ["Flask CRUD development", "MySQL schema design", "Git collaboration", "Python and Java"],
    weaknesses: ["No Docker or cloud listed", "Limited production backend scale"],
    matched: ["Python", "Java", "Flask", "MySQL", "Git", "API development"],
    missing: ["Docker", "Cloud", "Microservices"],
  },
  {
    id: "test2_john_backend",
    name: "John Doe",
    email: "john.doe+test2@example.com",
    jobId: "seed_backend_developer_riyadh",
    resumeScore: 36,
    interviewScore: 39,
    finalScore: 37,
    resume: "Second test interview generated from John Doe's CV: general IT support assistant with HTML, CSS, basic Python, MS Office, and documentation experience.",
    strengths: ["Basic Python awareness", "IT support discipline", "Documentation"],
    weaknesses: ["No REST API project", "No database depth", "No backend professional experience"],
    matched: ["Basic Python", "Documentation"],
    missing: ["REST APIs", "PostgreSQL", "Docker", "Backend security"],
  },
  {
    id: "test2_omer_civil",
    name: "Omer Abdelrhman",
    email: "omer.abdelrhman2939+test2@gmail.com",
    jobId: "seed_civil_engineer_onsite",
    resumeScore: 87,
    interviewScore: 85,
    finalScore: 86,
    resume: "Second test interview generated from Omer Abdelrhman's CV: Civil Engineering graduate with department representative experience, reporting, stakeholder communication, leadership, event coordination, and administrative planning.",
    strengths: ["Civil Engineering degree", "Stakeholder communication", "Leadership and coordination", "Reporting experience"],
    weaknesses: ["Site engineering experience is early-career", "AutoCAD/Civil 3D not strongly shown"],
    matched: ["Civil Engineering", "Reports", "Coordination", "Leadership", "Stakeholder communication"],
    missing: ["AutoCAD", "Civil 3D", "Primavera"],
  },
  {
    id: "test2_lina_civil",
    name: "Lina Hassan",
    email: "lina.hassan+test2@example.com",
    jobId: "seed_civil_engineer_onsite",
    resumeScore: 45,
    interviewScore: 48,
    finalScore: 46,
    resume: "Second test interview generated from Lina Hassan's CV: Statistics graduate with SQL, Excel, Power BI, regression, dashboarding, and management reporting.",
    strengths: ["Data analysis and reporting", "SQL skills", "Dashboard communication"],
    weaknesses: ["No civil engineering degree", "No construction methods", "No site supervision"],
    matched: ["Reports", "Data analysis", "Communication"],
    missing: ["Civil Engineering", "AutoCAD", "Construction", "Safety standards"],
  },
  {
    id: "test2_emre_civil",
    name: "Emre Can",
    email: "emre.can+test2@example.com",
    jobId: "seed_civil_engineer_onsite",
    resumeScore: 29,
    interviewScore: 32,
    finalScore: 30,
    resume: "Second test interview generated from Emre Can's CV: Frontend Engineer profile with HTML, CSS, JavaScript, Git, and static web development experience.",
    strengths: ["Technical learning ability", "Git familiarity", "Basic documentation"],
    weaknesses: ["No civil engineering background", "No construction or design software", "No site experience"],
    matched: ["Documentation", "Teamwork"],
    missing: ["Civil Engineering", "AutoCAD", "Construction", "Project management"],
  },
  {
    id: "test2_ahmed_siddig_electronics",
    name: "Ahmed Siddig",
    email: "atrezer1+test2@gmail.com",
    jobId: "seed_electronics_engineer",
    resumeScore: 86,
    interviewScore: 84,
    finalScore: 85,
    resume: "Second test interview generated from Ahmed Siddig's CV: Electrical and Electronics Engineering student with IoT, solar-powered monitoring system, optical sensors, digital filters, MATLAB, AutoCAD, circuit analysis, and leadership.",
    strengths: ["Electronics engineering background", "Sensor-based project", "Circuit analysis", "MATLAB and AutoCAD"],
    weaknesses: ["Specific PCB software not explicit", "Embedded programming depth unclear"],
    matched: ["Electronics Engineering", "Circuit Analysis", "Sensors", "IoT", "MATLAB", "AutoCAD", "Testing"],
    missing: ["Altium", "KiCad", "EMC compliance"],
  },
  {
    id: "test2_fatima_electronics",
    name: "Fatima Noor",
    email: "fatima.noor+test2@example.com",
    jobId: "seed_electronics_engineer",
    resumeScore: 32,
    interviewScore: 36,
    finalScore: 34,
    resume: "Second test interview generated from Fatima Noor's CV: UI/UX designer with Figma, Adobe XD, HTML, CSS, prototypes, and collaboration with developers.",
    strengths: ["Prototype documentation", "Cross-functional collaboration", "Attention to UI detail"],
    weaknesses: ["No electronics degree", "No circuit design", "No PCB layout or testing"],
    matched: ["Documentation", "Cross-functional collaboration"],
    missing: ["Electronics Engineering", "PCB layout", "Analog electronics", "Testing tools"],
  },
  {
    id: "test2_omar_electronics",
    name: "Omar Khaled",
    email: "omar.khaled+test2@example.com",
    jobId: "seed_electronics_engineer",
    resumeScore: 28,
    interviewScore: 33,
    finalScore: 30,
    resume: "Second test interview generated from Omar Khaled's CV: Data analyst intern with Excel, SQL, data cleaning, reporting, and retail sales reporting.",
    strengths: ["Structured reporting", "SQL basics", "Data organization"],
    weaknesses: ["No electronics engineering background", "No hardware testing", "No embedded systems"],
    matched: ["Reports", "Data organization"],
    missing: ["Circuit design", "PCB layout", "Microcontrollers", "Oscilloscope"],
  },
];

function buildInterviews(candidate) {
  const bank = interviewBank[candidate.jobId];
  const isStrong = candidate.interviewScore >= 75;
  const isMedium = candidate.interviewScore >= 50;
  return bank.map(([question, answer], index) => ({
    question,
    answer: isStrong
      ? answer
      : isMedium
        ? `${answer} I would need support on the deeper specialist parts, but I can explain my related experience and learn the required tools quickly.`
        : `I have limited direct experience with this area. My closest experience is ${candidate.resume.toLowerCase()}, so I would need training before owning this responsibility independently.`,
    feedback: isStrong
      ? "Good answer. The candidate gave a relevant answer with a specific example and demonstrated practical understanding."
      : isMedium
        ? "Partially relevant answer. The candidate shows some transferable experience but needs more role-specific depth."
        : "Weak answer. The candidate did not demonstrate enough direct experience for this responsibility.",
  }));
}

export const SEEDED_APPLICATIONS = candidates.map((candidate, index) => {
  const job = jobById[candidate.jobId];
  const interviews = buildInterviews(candidate);
  return {
    id: `seed_app_${candidate.id}_${job.id}`,
    jobId: candidate.jobId,
    jobTitle: job.title,
    candidateName: candidate.name,
    candidateEmail: candidate.email,
    resumeScore: candidate.resumeScore,
    interviewScore: candidate.interviewScore,
    finalScore: candidate.finalScore,
    ats: {
      match_score: candidate.resumeScore,
      qualification_assessment: `${candidate.name} has a ${candidate.resumeScore >= 75 ? "strong" : candidate.resumeScore >= 50 ? "partial" : "low"} match for the ${job.title} role based on the supplied CV. The profile was seeded for testing resume screening, interview scoring, and ranking reports.`,
      strengths: candidate.strengths,
      weaknesses: candidate.weaknesses,
      keywords_matched: candidate.matched,
      keywords_missing: candidate.missing,
    },
    interviewSummary: `${candidate.name} completed a seeded ${job.title} interview. Resume score: ${candidate.resumeScore}/100, interview score: ${candidate.interviewScore}/100, final score: ${candidate.finalScore}/100. ${candidate.interviewScore >= 75 ? "The answers were specific and aligned with the role." : candidate.interviewScore >= 50 ? "The answers showed some transferable knowledge but gaps remain." : "The answers showed limited direct alignment with the role."}`,
    interviews,
    resumeExtracted: candidate.resume,
    startedAt: new Date(Date.now() - (index + 2) * 86400000).toISOString(),
    completedAt: new Date(Date.now() - (index + 2) * 86400000 + 1800000).toISOString(),
    createdAt: new Date(Date.now() - (index + 2) * 86400000 + 1810000).toISOString(),
  };
});
