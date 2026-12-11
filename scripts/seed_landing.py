"""Seed a showcase data set for the landing page screenshots (D97): CloudLab's senior frontend hire.

Only for the screenshots in frontend/src/assets/landing/. It runs on top of scripts/seed.py (which creates CloudLab,
NextCode and seeker2) and refuses any database whose name does not end in `_landing`, so the demo database is never
filled with it. Run it in its own Compose project (docs/how-to/run-locally.md, "Landing screenshots").

Writes, through the app's services (the scores are the product's own rules scores, never typed in):
- CloudLab's "Senior Frontend Engineer" job with six weighted criteria, plus three more CloudLab jobs (one closed);
- 48 applicants to the frontend job, all fictional with English or Korean names: Mina Kim, Jiho Park and Sarah Lim
  carry the CV lines the landing copy quotes, the other 45 are built from a fixed random seed; statuses are set as a
  recruiter would (AI rule 5 is untouched: the script acts as the recruiter, the AI sets nothing);
- seeker2 (the demo CV) gets applications, job recommendations, a roadmap and interview questions, and a pending offer.

The script never calls the LLM (AI_MODE=rules in its own process), never deletes anything and is safe to run again.

    python scripts/seed_landing.py      # from the repo root, or /app/scripts/seed_landing.py in the backend container
"""
import os
import random
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / "backend"), str(ROOT / "scripts")]

# Before anything asks for the LLM client (it reads AI_MODE on every call); also wins over .env
os.environ["AI_MODE"] = "rules"

from sqlalchemy import select  # noqa: E402

from app.core.errors import AppError  # noqa: E402
from app.db.session import SessionLocal, engine  # noqa: E402
from app.models import Application, Company, Evaluation, JobPosting  # noqa: E402
from app.schemas.criteria import CriterionIn  # noqa: E402
from app.services import criteria_service, cv_service, evaluation_service, preference_service  # noqa: E402
from app.schemas.preference import PreferenceIn  # noqa: E402
from make_demo_cv import missing_lines  # noqa: E402
from seed_test_data import JobSpec, Seed, _latin_pdf  # noqa: E402

CLOUDLAB = "hr@cloudlab.test"
NEXTCODE = "hr@nextcode.test"
SEEKER = "seeker2@demo.test"
APPLICANTS = 48
TODAY = date.today()

FRONTEND = JobSpec(
    key="L1", company="cloudlab", title="Senior Frontend Engineer", min_years=4, location="Seoul, Seongsu",
    deadline=TODAY + timedelta(days=21),
    description="\n".join([
        "CloudLab is hiring a senior frontend engineer to lead the web console of our data and AI agent platform.",
        "",
        "What you will do",
        "- Build product features with React, TypeScript and Next.js",
        "- Shape the frontend architecture and the shared design system used by every squad",
        "- Raise the quality bar with automated testing in CI (Playwright, Vitest)",
        "",
        "Requirements",
        "- 4+ years of frontend development",
        "- Production experience with React and TypeScript",
        "- Bachelor's degree in Computer Science or a related field",
    ]),
    criteria=[
        CriterionIn(name="React & TypeScript", category="skill", weight=25, description="React and TypeScript in production"),
        CriterionIn(name="Frontend experience", category="experience", weight=20, description="4 years of frontend development"),
        CriterionIn(name="Automated testing", category="skill", weight=15, description="Playwright, Vitest or Jest test suites in CI"),
        CriterionIn(name="System architecture", category="project", weight=15, description="Frontend architecture, design system or monorepo work"),
        CriterionIn(name="Next.js", category="skill", weight=10, description="Next.js rendering and performance"),
        CriterionIn(name="Computer Science degree", category="education", weight=15, description="Computer Science major"),
    ],
)

OTHER_JOBS = [
    JobSpec(
        key="L2", company="cloudlab", title="Platform Engineer (Kubernetes)", min_years=3, location="Seongnam, Pangyo",
        deadline=TODAY + timedelta(days=30),
        description="Run the Kubernetes platform behind our data pipelines.\n\nRequirements\n- Kubernetes and Docker in production\n"
                    "- Terraform on AWS\n- 3+ years of infrastructure work",
        criteria=[
            CriterionIn(name="Kubernetes & Docker", category="skill", weight=35),
            CriterionIn(name="AWS & Terraform", category="skill", weight=25),
            CriterionIn(name="Infrastructure experience", category="experience", weight=25, description="3 years of infrastructure work"),
            CriterionIn(name="Platform projects", category="project", weight=15),
        ],
    ),
    JobSpec(
        key="L3", company="cloudlab", title="Product Designer (Design Systems)", min_years=2, location="Seoul, Seongsu",
        description="Own the CloudLab design system together with the frontend team.\n\nRequirements\n- Figma component libraries\n"
                    "- Accessibility reviews\n- 2+ years of product design",
        criteria=[
            CriterionIn(name="Figma", category="skill", weight=40),
            CriterionIn(name="Design experience", category="experience", weight=30, description="2 years of product design"),
            CriterionIn(name="Design system projects", category="project", weight=30),
        ],
    ),
    JobSpec(
        key="L4", company="cloudlab", title="QA Automation Engineer", min_years=2, location="Seoul, Seongsu", closed=True,
        description="Automate end-to-end tests for the CloudLab console.\n\nRequirements\n- Playwright or Cypress\n- 2+ years of QA work",
        criteria=[
            CriterionIn(name="Test automation", category="skill", weight=50, description="Playwright or Cypress"),
            CriterionIn(name="QA experience", category="experience", weight=50, description="2 years of QA work"),
        ],
    ),
]


# A second fictional company whose backend jobs fit seeker2's Java CV, so the seeker workspace shows strong matches
BRIGHTWAVE = ("hr-brightwave@landing.test", "Brightwave Commerce",
              "An online marketplace for independent brands, processing two million orders a month.")
BRIGHTWAVE_JOBS = [
    JobSpec(
        key="B1", company="brightwave", title="Backend Engineer (Java/Spring)", min_years=3, location="Seoul, Gangnam-gu",
        deadline=TODAY + timedelta(days=18),
        description="Build the order and settlement APIs of the marketplace.\n\nRequirements\n- Java 17 and Spring Boot with JPA\n"
                    "- PostgreSQL query tuning\n- Redis caching\n- 3+ years of backend development",
        criteria=[
            CriterionIn(name="Java", category="skill", weight=30, description="Java 17 in production"),
            CriterionIn(name="Spring Boot & JPA", category="skill", weight=25),
            CriterionIn(name="PostgreSQL", category="skill", weight=20, description="Query tuning and index design"),
            CriterionIn(name="Backend experience", category="experience", weight=15, description="3 years of backend development"),
            CriterionIn(name="Redis caching", category="skill", weight=10, description="Redis"),
        ],
    ),
    JobSpec(
        key="B2", company="brightwave", title="Settlement Systems Engineer", min_years=2, location="Seongnam, Pangyo",
        deadline=TODAY + timedelta(days=35),
        description="Own the daily settlement batch and its APIs.\n\nRequirements\n- Java and Spring Boot\n- PostgreSQL\n- Docker\n"
                    "- 2+ years of backend development",
        criteria=[
            CriterionIn(name="Java & Spring Boot", category="skill", weight=35),
            CriterionIn(name="PostgreSQL", category="skill", weight=25),
            CriterionIn(name="Docker", category="skill", weight=15),
            CriterionIn(name="Settlement API projects", category="project", weight=25, description="Settlement or payment API servers"),
        ],
    ),
    JobSpec(
        key="B3", company="brightwave", title="Platform API Engineer", min_years=2, location="Seoul, Gangnam-gu",
        description="Build the partner API platform.\n\nRequirements\n- Java and Spring Boot\n- Redis and PostgreSQL\n- Docker",
        criteria=[
            CriterionIn(name="Spring Boot", category="skill", weight=35),
            CriterionIn(name="Redis & PostgreSQL", category="skill", weight=35),
            CriterionIn(name="Docker", category="skill", weight=30),
        ],
    ),
]


def ym(d: date) -> str:
    return f"{d.year}.{d.month:02d}"


def months_ago(months: int) -> date:
    y, m = divmod(TODAY.year * 12 + TODAY.month - 1 - months, 12)
    return date(y, m + 1, 1)


def cv_text(name: str, role: str, skills: list[str], jobs: list[tuple[str, str, int, int | None, list[str]]],
            projects: list[tuple[str, int, list[str]]], degree: str) -> str:
    """CV in the layout the parser reads: jobs are (company, title, start months ago, end months ago or None, bullets),
    projects are (name, months ago, bullets)."""
    lines = [f"Name: {name}", f"Target role: {role}", "", "Skills", ", ".join(skills), "", "Experience"]
    for company, title, start, end, bullets in jobs:
        lines.append(f"{company} | {title} {ym(months_ago(start))} ~ {'present' if end is None else ym(months_ago(end))}")
        lines += [f"- {b}" for b in bullets]
    lines += ["", "Projects"]
    for project, ago, bullets in projects:
        lines.append(f"{project} {ym(months_ago(ago + 5))} ~ {ym(months_ago(ago))}")
        lines += [f"- {b}" for b in bullets]
    lines += ["", "Education", degree]
    return "\n".join(lines)


# The three candidates the landing copy names (landingSaas.preview.cand1..3), with the CV line it quotes.
NAMED = [
    ("Mina Kim", "interview", cv_text(
        "Mina Kim", "Senior Frontend Engineer",
        ["React", "TypeScript", "Next.js", "Vitest", "Playwright", "GraphQL", "Storybook"],
        [("Brightwave Commerce", "Senior Frontend Engineer", 62, None, [
            "Led the migration of a 140k-line React codebase to strict TypeScript across 4 product squads",
            "Moved the storefront to Next.js server rendering and cut LCP from 3.1s to 1.4s",
            "Set up Vitest and Playwright suites that gate every pull request in CI"])],
        [("Edge Rendering Rollout", 18, ["Moved product pages to Next.js streaming with React Server Components"]),
         ("Checkout Design System", 8, ["Built the React and TypeScript component library and its architecture docs"]),
         ("Monorepo Migration", 26, ["Split the web app into a Next.js monorepo with shared TypeScript packages"])],
        "Hanbit University | B.S. in Computer Science | 2014.03 ~ 2018.02")),
    ("Jiho Park", "reviewing", cv_text(
        "Jiho Park", "Frontend Engineer",
        ["React", "TypeScript", "Playwright", "Vitest", "Redux"],
        [("Northline Pay", "Frontend Engineer", 50, None, [
            "Raised Playwright and Vitest integration coverage from 35% to 78% before release",
            "Built the merchant dashboard in React and TypeScript"])],
        [("Payments Console Architecture", 14, ["Designed the React state architecture for the merchant console"])],
        "Seoul Tech | B.S. in Computer Science | 2015.03 ~ 2019.02")),
    ("Sarah Lim", "passed", cv_text(
        "Sarah Lim", "Staff Frontend Engineer",
        ["React", "TypeScript", "Next.js", "Jest", "Storybook", "Figma"],
        [("Orbit Labs", "Staff Frontend Engineer", 40, None, [
            "Maintained shared React UI tokens and accessibility checks used by 5 product teams",
            "Built Next.js landing pages and Jest test suites for the design system"]),
         ("Pixel Harbor", "Frontend Engineer", 74, 40, ["Shipped React and TypeScript features for the editor"])],
        [("Design Token Pipeline", 6, ["Built the design system token architecture shared by React and Next.js apps"]),
         ("Accessibility Audit Tooling", 20, ["Automated accessibility checks in Jest for the React component library"])],
        "Ewha Institute | B.S. in Computer Science | 2012.03 ~ 2016.02")),
]

FIRST_EN = ["Emily", "James", "Olivia", "Daniel", "Hannah", "Ryan", "Grace", "Ethan", "Chloe", "Lucas", "Sophie", "Nathan",
            "Ava", "Owen", "Lily", "Henry", "Zoe", "Caleb", "Ella", "Isaac", "Nora", "Leo"]
LAST_EN = ["Carter", "Walker", "Bennett", "Hughes", "Foster", "Reed", "Morgan", "Brooks", "Hayes", "Price", "Ward", "Cole"]
FIRST_KO = ["Seojun", "Yuna", "Minjae", "Jiwoo", "Haneul", "Dohyun", "Subin", "Eunji", "Taeyang", "Hyejin", "Junho", "Sora",
            "Woojin", "Areum", "Siwoo"]
LAST_KO = ["Lee", "Choi", "Jung", "Kang", "Yoon", "Jang", "Oh", "Seo", "Shin", "Kwon", "Hwang", "Song", "Baek"]
COMPANIES = ["Bluepeak", "Lumen Retail", "Harbor Health", "Sunline Media", "Quarry Games", "Maple Mobility", "Nova Ledger",
             "Tidal Travel", "Cedar Learning", "Atlas Logistics"]
SCHOOLS = ["Hanbit University", "Seoul Tech", "Gaon University", "Riverside College", "Daehan University"]

# Tier → (share of the 45, years range, status choices); what a CV of each tier contains is in generated_cv()
TIERS = [("strong", 3, (5, 7), ["interview", "reviewing"]), ("good", 12, (2, 4), ["reviewing", "submitted", "interview"]),
         ("mid", 16, (1, 3), ["submitted", "reviewing", "on_hold"]), ("weak", 14, (0, 2), ["submitted", "rejected"])]


def generated_cv(rnd: random.Random, name: str, tier: str, years: int) -> str:
    company, other = rnd.sample(COMPANIES, 2)
    school = rnd.choice(SCHOOLS)
    major = "Computer Science" if tier == "strong" or rnd.random() < {"good": 0.6, "mid": 0.35}.get(tier, 0.2) else rnd.choice(["Visual Design", "Business"])
    start = TODAY.year - years - 5 - rnd.randint(0, 2)
    degree = f"{school} | B.S. in {major} | {start}.03 ~ {start + 4}.02"
    months = max(6, years * 12 + rnd.randint(-4, 6))
    if tier == "weak":  # a different stack: Vue, Angular or backend
        stack = rnd.choice([["Vue", "JavaScript", "Sass"], ["Angular", "RxJS", "JavaScript"], ["Java", "Spring Boot", "MySQL"]])
        jobs = [(company, "Web Developer", months, None, [f"Built internal tools with {stack[0]} and {stack[1]}"])]
        projects = [("Team Portal", 10, [f"Built a portal with {stack[0]}"])] if rnd.random() < 0.6 else []
        return cv_text(name, "Web Developer", stack + ["Git"], jobs, projects, degree)
    skills = ["React", "TypeScript"] if tier != "mid" or rnd.random() < 0.6 else ["React", "JavaScript"]
    if tier == "strong" or rnd.random() < 0.5:
        skills.append("Next.js")
    tests = {"strong": ["Playwright", "Vitest"], "good": [rnd.choice(["Jest", "Vitest", "Playwright"])] if rnd.random() < 0.6 else [], "mid": []}[tier]
    skills += tests + rnd.sample(["GraphQL", "Redux", "Storybook", "Tailwind CSS", "Figma"], 2)
    main = ", ".join(s for s in skills[:3])
    bullets = [f"Built customer-facing features with {main}"]
    if tests:
        bullets.append(f"Added {' and '.join(tests)} tests to the CI pipeline")
    jobs = [(company, "Frontend Engineer" if tier != "strong" else "Senior Frontend Engineer", min(months, 40), None, bullets)]
    if months > 40:
        jobs.append((other, "Frontend Developer", months, 40, [f"Shipped {skills[0]} screens for the mobile web"]))
    projects = []
    if tier == "strong" or (tier == "good" and rnd.random() < 0.6):
        projects.append(("Design System Rollout", 9, [f"Built a shared {skills[0]} component architecture"]))
    if tier == "strong":
        projects.append(("Frontend Monorepo", 24, ["Moved the apps into a TypeScript monorepo with shared packages"]))
    if tier == "mid" and rnd.random() < 0.5:
        projects.append(("Marketing Site Refresh", 12, ["Rebuilt the marketing pages"]))
    return cv_text(name, "Frontend Engineer", skills, jobs, projects, degree)


def applicants() -> list[tuple[str, str, str, str]]:
    """(email, name, status, CV text) of the 48 applicants, the same on every run."""
    rnd = random.Random(97)
    names = [f"{f} {l}" for f in FIRST_EN for l in LAST_EN] + [f"{f} {l}" for f in FIRST_KO for l in LAST_KO]
    taken = {n for n, _, _ in NAMED} | {"Doyun Han"}
    pool = [n for n in rnd.sample(names, len(names)) if n not in taken]
    out = [(f"cand-{i:02d}@landing.test", name, status, text) for i, (name, status, text) in enumerate(NAMED, 1)]
    for tier, count, (lo, hi), statuses in TIERS:
        for _ in range(count):
            name = pool.pop()
            out.append((f"cand-{len(out) + 1:02d}@landing.test", name, rnd.choice(statuses),
                        generated_cv(rnd, name, tier, rnd.randint(lo, hi))))
    return out


def cv_pdf(text: str) -> bytes:
    wrapped, pdf = _latin_pdf(text)
    if missing := missing_lines(pdf, wrapped):
        raise ValueError(f"the PDF does not read back these lines: {missing}")
    return pdf


def seeker(seed: Seed, email: str, name: str, text: str) -> object:
    db = seed.db
    user = seed.register(email, name, "seeker")
    try:
        profile = cv_service.latest(db, user)
    except AppError:  # CV_NOT_FOUND
        profile = cv_service.upload(db, user, "cv.pdf", cv_pdf(text))
    if profile.confirmed_at is None:
        cv_service.update(db, user, profile.id, cv_service.to_profile_data(profile), confirm=True)
    if preference_service.get_mine(db, user) is None:
        preference_service.replace_mine(db, user, PreferenceIn(locations=["Seoul"], employment_types=["full_time"], profile_public=False))
    return user


def main() -> None:
    if not (engine.url.database or "").endswith("_landing"):
        sys.exit(f"Refusing to write to {engine.url.database!r}: the landing seed only runs on a database named *_landing.")
    print(f"database {engine.url.render_as_string(hide_password=True)}")
    db = SessionLocal()
    try:
        seed = Seed(db, None)
        cloudlab, nextcode = seed.user(CLOUDLAB), seed.user(NEXTCODE)
        if cloudlab is None or nextcode is None:
            sys.exit("Run scripts/seed.py first (CloudLab and NextCode are missing).")
        # Created in reverse so the dashboard's newest-first role list starts with the frontend job, then the platform job.
        others = [seed.job(cloudlab, spec) for spec in reversed(OTHER_JOBS)][::-1]
        frontend = seed.job(cloudlab, FRONTEND)
        for i, (email, name, status, text) in enumerate(applicants()):
            user = seeker(seed, email, name, text)
            seed.apply(user, cloudlab, frontend, status)
            if i % 6 == 0 and others[0].status == "published":  # a few also apply to the platform job
                seed.apply(user, cloudlab, others[0], "submitted")

        # Spread the applications over the last six weeks, more of them recent, so the recruiter dashboard's weekly chart
        # has a shape; the three named candidates applied last. Only timestamps change, never a score or a status.
        rnd, now = random.Random(7), datetime.now(timezone.utc)
        for i, (email, *_) in enumerate(applicants()):
            back = timedelta(hours=2 + i) if i < len(NAMED) else timedelta(days=int(41 * (1 - rnd.random() ** 0.5)), hours=rnd.randint(1, 23))
            for app in db.scalars(select(Application).where(Application.seeker_id == seed.user(email).id)):
                app.created_at = now - back
        db.commit()

        # seeker2: the demo CV (Java backend; no Airflow, so the data job shows a gap)
        doyun = seed.user(SEEKER)
        backend_job = db.scalar(select(JobPosting).where(JobPosting.company_id == nextcode.company_id))
        data_job = db.scalar(select(JobPosting).where(JobPosting.company_id == cloudlab.company_id, JobPosting.title == "Data Engineer"))
        email, name, intro = BRIGHTWAVE
        brightwave = seed.register(email, f"{name} Recruiting", "company", name)
        company = db.get(Company, brightwave.company_id)
        if not company.intro:
            company.intro = intro
            db.commit()
        for spec in BRIGHTWAVE_JOBS:
            seed.job(brightwave, spec)
        seed.apply(doyun, nextcode, backend_job, "interview")
        seed.apply(doyun, cloudlab, data_job, "reviewing")
        seed.recommendations(doyun)
        seed.career(doyun, data_job)
        seed.offer(cloudlab, others[0], doyun, "pending")

        apps = db.scalars(select(Application).where(Application.job_id == frontend.id)).all()
        weights = {c.id: c.effective_weight for c in criteria_service.load_for_scoring(db, frontend.id).items}
        evs = [db.scalar(select(Evaluation).where(Evaluation.job_id == frontend.id, Evaluation.cv_profile_id == a.cv_profile_id))
               for a in apps]
        finals = sorted((evaluation_service.fit_of(ev, weights)[0] or 0 for ev in evs), reverse=True)
        print(f"\n{frontend.title}: {len(apps)} applicants, {sum(f >= 75 for f in finals)} at 75+, top {finals[0] if finals else '-'}")
        print("finals:", ", ".join(f"{f:.0f}" for f in finals))
        for k, v in sorted(seed.stats.items()):
            print(f"  {k}: {v}")
        if seed.problems:
            sys.exit(f"{len(seed.problems)} problems (see warn lines above)")
    finally:
        db.close()


if __name__ == "__main__":
    main()
