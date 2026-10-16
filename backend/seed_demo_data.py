import json
from datetime import datetime, timedelta, timezone

from database_updated import Applicant, Base, InterviewRecord, Job, SessionLocal, engine
from sqlalchemy import text


JOBS = [
    {
        "key": "seed_backend_developer_riyadh",
        "title": "Backend Developer",
        "location": "Riyadh, Saudi Arabia",
        "summary": "Develop, maintain, and optimize backend services, APIs, and databases for web and mobile applications.",
        "requirements": "3+ years backend development; Python, Node.js, Java, PHP, or C#; MySQL, PostgreSQL, or MongoDB; RESTful APIs; Git; backend security; English communication.",
        "responsibilities": "Design scalable backend systems; build REST APIs; integrate third-party services; optimize performance and security; manage databases; participate in reviews and planning.",
        "preferred_qualifications": "AWS, Azure, or Google Cloud; Docker; Kubernetes; CI/CD; GraphQL; WebSockets; microservices; GCC experience.",
        "benefits": "Competitive salary, health insurance, social security, annual bonus, paid leave, professional development, collaborative environment.",
    },
    {
        "key": "seed_civil_engineer_onsite",
        "title": "Civil Engineer",
        "location": "On-site",
        "summary": "Plan, design, and oversee construction and maintenance projects for roads, bridges, buildings, and water supply systems.",
        "requirements": "Bachelor's in Civil Engineering; 2+ years relevant experience; AutoCAD or Civil 3D; construction methods; safety regulations; project management.",
        "responsibilities": "Prepare designs and specifications; conduct site inspections; supervise projects; coordinate with contractors; estimate costs; manage reports and safety documentation.",
        "preferred_qualifications": "Master's degree; MS Project or Primavera; environmental impact assessments; sustainable design; public and private infrastructure experience.",
        "benefits": "Competitive salary, incentives, health insurance, retirement benefits, paid leave, training, and career growth.",
    },
    {
        "key": "seed_electronics_engineer",
        "title": "Electronics Engineer",
        "location": "Company Location",
        "summary": "Design, develop, and maintain electronic components, systems, circuits, PCB layouts, and hardware test processes.",
        "requirements": "Bachelor's in Electronics or Electrical Engineering; circuit design; PCB tools such as Altium, Eagle, or KiCad; analog and digital electronics.",
        "responsibilities": "Design circuits; create schematics and PCB layouts; prototype and test hardware; troubleshoot systems; prepare documentation; support validation and quality control.",
        "preferred_qualifications": "Product lifecycle experience; soldering; oscilloscopes and multimeters; EMC compliance; C/C++ or Python for embedded systems.",
        "benefits": "Full-time role with engineering team collaboration, technical development, and product delivery exposure.",
    },
]


CANDIDATES = [
    ("Ahmed Ali", "ahmed.ali@example.com", "seed_backend_developer_riyadh", 82, 86, "FastAPI, Flask, PostgreSQL, MySQL, Docker, Git, REST APIs, JWT authentication, query optimization."),
    ("Sara Mohamed", "sara.mohamed@example.com", "seed_backend_developer_riyadh", 74, 78, "Python, Java, Flask, MySQL, Git, CRUD applications, relational schemas, student registration system."),
    ("Yaseen Abdelrhman", "yaseenhakeem199@gmail.com", "seed_backend_developer_riyadh", 86, 88, "Backend developer with Python, Java, C++, SQL databases, RESTful APIs, Git/GitHub, OOP, SDLC, and system design."),
    ("John Doe", "john.doe@example.com", "seed_backend_developer_riyadh", 39, 42, "General IT support, HTML, CSS, basic Python, MS Office, and no major backend projects listed."),
    ("Omer Abdelrhman", "omer.abdelrhman2939@gmail.com", "seed_civil_engineer_onsite", 84, 83, "Civil Engineering graduate with leadership, reporting, stakeholder communication, and civil department representative experience."),
    ("Lina Hassan", "lina.hassan@example.com", "seed_civil_engineer_onsite", 42, 46, "Statistics graduate with Excel, SQL, Power BI, regression, reporting, and dashboards."),
    ("Emre Can", "emre.can@example.com", "seed_civil_engineer_onsite", 31, 35, "Frontend profile with HTML, CSS, JavaScript, Git, web internship, and no major civil engineering projects."),
    ("Ahmed Siddig", "atrezer1@gmail.com", "seed_electronics_engineer", 83, 82, "Electrical and Electronics Engineering student with IoT, solar mobile heart monitor, optical sensors, filters, MATLAB, AutoCAD, and circuit analysis."),
    ("Fatima Noor", "fatima.noor@example.com", "seed_electronics_engineer", 34, 38, "UI/UX designer with Figma, Adobe XD, basic HTML and CSS, prototypes, and developer collaboration."),
    ("Omar Khaled", "omar.khaled@example.com", "seed_electronics_engineer", 30, 34, "Data analyst intern profile with Excel, SQL, data cleaning, reporting, and sales reports."),
    ("Yaseen Abdelrhman", "yaseenhakeem199+test2@gmail.com", "seed_backend_developer_riyadh", 91, 84, "Second seeded backend interview focused on API design, SQL, OOP, system design, Git/GitHub, and software engineering project leadership."),
    ("Ahmed Ali", "ahmed.ali+test2@example.com", "seed_backend_developer_riyadh", 78, 81, "Second seeded backend interview covering FastAPI, Flask, PostgreSQL, MySQL, Docker, Postman, JWT authentication, and query optimization."),
    ("Sara Mohamed", "sara.mohamed+test2@example.com", "seed_backend_developer_riyadh", 68, 72, "Second seeded backend interview for Python, Java, Flask, MySQL, Git, CRUD systems, and relational schema fundamentals."),
    ("John Doe", "john.doe+test2@example.com", "seed_backend_developer_riyadh", 36, 49, "Second seeded backend interview for a junior IT support profile with basic Python, documentation habits, and limited production API experience."),
    ("Omer Abdelrhman", "omer.abdelrhman2939+test2@gmail.com", "seed_civil_engineer_onsite", 79, 87, "Second seeded civil interview focused on stakeholder communication, construction reporting, department representation, leadership, and site coordination readiness."),
    ("Lina Hassan", "lina.hassan+test2@example.com", "seed_civil_engineer_onsite", 45, 41, "Second seeded civil interview for an analytical data profile with Excel, SQL, Power BI, reporting, and weak construction-specific experience."),
    ("Emre Can", "emre.can+test2@example.com", "seed_civil_engineer_onsite", 29, 38, "Second seeded civil interview for a frontend profile with documentation, teamwork, Git, and no civil engineering design or site supervision background."),
    ("Ahmed Siddig", "atrezer1+test2@gmail.com", "seed_electronics_engineer", 88, 79, "Second seeded electronics interview covering electrical and electronics engineering, IoT monitoring, optical sensors, filtering, MATLAB, AutoCAD, and circuit analysis."),
    ("Fatima Noor", "fatima.noor+test2@example.com", "seed_electronics_engineer", 37, 44, "Second seeded electronics interview for a UI/UX profile with Figma, Adobe XD, prototypes, HTML/CSS, and limited hardware design experience."),
    ("Omar Khaled", "omar.khaled+test2@example.com", "seed_electronics_engineer", 33, 40, "Second seeded electronics interview for a data analyst profile with Excel, SQL, reporting, data cleaning, and minimal circuit or PCB experience."),
]


QUESTIONS = {
    "seed_backend_developer_riyadh": [
        "Tell me about a backend API you built and how you structured it.",
        "How do you approach database performance tuning?",
        "What security practices do you apply in backend development?",
        "How would you collaborate with frontend and product teams?",
    ],
    "seed_civil_engineer_onsite": [
        "Walk me through how you would plan an infrastructure project from design to delivery.",
        "How do you ensure construction work follows safety and regulatory standards?",
        "What tools or documents do you use to manage project execution?",
        "Tell me about a time you had to communicate with multiple stakeholders.",
    ],
    "seed_electronics_engineer": [
        "Describe an electronics project where you designed or tested a circuit.",
        "How do you troubleshoot hardware that is not behaving as expected?",
        "What PCB or electronics design tools are you familiar with?",
        "How would you work with software or manufacturing teams?",
    ],
}


def answer_for(name: str, profile: str, score: int) -> str:
    if score >= 75:
        return f"{name} gave a specific answer connected to their CV: {profile} They explained the work clearly, described practical tradeoffs, and connected the example to the job requirements."
    if score >= 50:
        return f"{name} gave a partially relevant answer based on transferable experience: {profile} They would need support on deeper role-specific tasks but showed learning ability."
    return f"{name} had limited direct experience for this question. Their closest related background is: {profile} The answer shows a need for training before independent ownership."


def main():
    Base.metadata.create_all(bind=engine)
    with engine.begin() as conn:
        conn.execute(text("ALTER TABLE jobs ADD COLUMN IF NOT EXISTS location VARCHAR"))
        conn.execute(text("ALTER TABLE jobs ADD COLUMN IF NOT EXISTS summary TEXT"))
        conn.execute(text("ALTER TABLE jobs ADD COLUMN IF NOT EXISTS responsibilities TEXT"))
        conn.execute(text("ALTER TABLE jobs ADD COLUMN IF NOT EXISTS requirements TEXT"))
        conn.execute(text("ALTER TABLE jobs ADD COLUMN IF NOT EXISTS preferred_qualifications TEXT"))
        conn.execute(text("ALTER TABLE jobs ADD COLUMN IF NOT EXISTS benefits TEXT"))
        conn.execute(text("ALTER TABLE jobs ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT TRUE"))
        conn.execute(text("ALTER TABLE jobs ADD COLUMN IF NOT EXISTS resume_weight INTEGER DEFAULT 60"))
        conn.execute(text("ALTER TABLE jobs ADD COLUMN IF NOT EXISTS interview_weight INTEGER DEFAULT 40"))
        conn.execute(text("ALTER TABLE jobs ADD COLUMN IF NOT EXISTS per_question_time_limit_sec INTEGER DEFAULT 60"))
        conn.execute(text("ALTER TABLE jobs ADD COLUMN IF NOT EXISTS total_questions_limit INTEGER DEFAULT 6"))
        conn.execute(text("ALTER TABLE jobs ADD COLUMN IF NOT EXISTS created_at TIMESTAMP WITH TIME ZONE DEFAULT now()"))

        conn.execute(text("ALTER TABLE applicants ADD COLUMN IF NOT EXISTS phone_number VARCHAR"))
        conn.execute(text("ALTER TABLE applicants ADD COLUMN IF NOT EXISTS uploaded_resume_path VARCHAR"))
        conn.execute(text("ALTER TABLE applicants ADD COLUMN IF NOT EXISTS resume_text TEXT"))
        conn.execute(text("ALTER TABLE applicants ADD COLUMN IF NOT EXISTS ats_evaluation TEXT"))
        conn.execute(text("ALTER TABLE applicants ADD COLUMN IF NOT EXISTS applied_at TIMESTAMP WITH TIME ZONE DEFAULT now()"))

        conn.execute(text("ALTER TABLE interview_records ADD COLUMN IF NOT EXISTS interview_start_time TIMESTAMP WITH TIME ZONE DEFAULT now()"))
        conn.execute(text("ALTER TABLE interview_records ADD COLUMN IF NOT EXISTS interview_end_time TIMESTAMP WITH TIME ZONE"))
        conn.execute(text("ALTER TABLE interview_records ADD COLUMN IF NOT EXISTS raw_transcript TEXT"))
        conn.execute(text("ALTER TABLE interview_records ADD COLUMN IF NOT EXISTS overall_summary TEXT"))
        conn.execute(text("ALTER TABLE interview_records ADD COLUMN IF NOT EXISTS feedback_details TEXT"))
        conn.execute(text("ALTER TABLE interview_records ADD COLUMN IF NOT EXISTS is_completed BOOLEAN DEFAULT FALSE"))
        conn.execute(text("ALTER TABLE interview_records ADD COLUMN IF NOT EXISTS score INTEGER"))

    db = SessionLocal()
    try:
        job_rows = {}
        for item in JOBS:
            row = db.query(Job).filter(Job.title == item["title"]).first()
            if not row:
                row = Job(
                    title=item["title"],
                    location=item["location"],
                    summary=item["summary"],
                    responsibilities=item["responsibilities"],
                    requirements=item["requirements"],
                    preferred_qualifications=item["preferred_qualifications"],
                    benefits=item["benefits"],
                    is_active=True,
                    resume_weight=60,
                    interview_weight=40,
                    per_question_time_limit_sec=90,
                    total_questions_limit=4,
                )
                db.add(row)
                db.flush()
            job_rows[item["key"]] = row

        for index, (name, email, job_key, resume_score, interview_score, profile) in enumerate(CANDIDATES):
            job = job_rows[job_key]
            applicant = (
                db.query(Applicant)
                .filter(Applicant.email == email, Applicant.job_id == job.id)
                .first()
            )
            ats = {
                "match_score": resume_score,
                "qualification_assessment": f"{name} seeded test profile for {job.title}.",
                "strengths": [profile],
                "weaknesses": ["Seeded test record; review full CV for production use."],
            }
            if not applicant:
                applicant = Applicant(
                    full_name=name,
                    email=email,
                    resume_text=profile,
                    ats_evaluation=json.dumps(ats),
                    job_id=job.id,
                )
                db.add(applicant)
                db.flush()
            else:
                applicant.resume_text = profile
                applicant.ats_evaluation = json.dumps(ats)

            transcript = []
            for q in QUESTIONS[job_key]:
                transcript.append(
                    {
                        "question": q,
                        "answer": answer_for(name, profile, interview_score),
                        "feedback": "Good answer with relevant details." if interview_score >= 75 else "Partial or weak answer; gaps remain.",
                    }
                )

            record = (
                db.query(InterviewRecord)
                .filter(InterviewRecord.applicant_id == applicant.id, InterviewRecord.job_id == job.id)
                .first()
            )
            started = datetime.now(timezone.utc) - timedelta(days=index + 2)
            ended = started + timedelta(minutes=30)
            feedback = {
                "resume_score": resume_score,
                "interview_score": interview_score,
                "final_score": round(resume_score * 0.6 + interview_score * 0.4),
            }
            if not record:
                record = InterviewRecord(
                    applicant_id=applicant.id,
                    job_id=job.id,
                    interview_start_time=started,
                    interview_end_time=ended,
                )
                db.add(record)
            record.raw_transcript = json.dumps(transcript)
            record.overall_summary = f"{name} completed a seeded interview for {job.title}."
            record.feedback_details = json.dumps(feedback)
            record.is_completed = True
            record.score = feedback["final_score"]

        db.commit()
        print(f"Seeded {len(JOBS)} jobs and {len(CANDIDATES)} applicant interview records.")
    finally:
        db.close()


if __name__ == "__main__":
    main()
