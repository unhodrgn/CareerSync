# CareerSync

**Explainable, criteria-based hiring and job matching.** Companies define what they evaluate; the same criteria rank their applicants and recommend their jobs to the right seekers.

[![CI](https://github.com/unhodrgn/CareerSync/actions/workflows/ci.yml/badge.svg)](https://github.com/unhodrgn/CareerSync/actions/workflows/ci.yml)
![Python 3.12](https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white)
![React 19 · TypeScript](https://img.shields.io/badge/React_19-TypeScript-3178C6?logo=react&logoColor=white)
![Docker Compose](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)

[Features](#features) · [Quick Start](#quick-start) · [Architecture](#architecture) · [Documentation](#documentation) · [한국어](#한국어-요약)

## Screenshots

| Seeker workspace | Match detail |
| --- | --- |
| ![Seeker workspace with recommended jobs](frontend/src/assets/landing/seeker-workspace.webp) | ![Job detail match score breakdown](frontend/src/assets/landing/match-detail.webp) |

| Applicant ranking | CV evidence |
| --- | --- |
| ![Company applicant ranking by Fit](frontend/src/assets/landing/applicant-ranking.webp) | ![Per-criterion score and quoted CV evidence](frontend/src/assets/landing/cv-evidence.webp) |

## Features

**For companies**

- Define weighted criteria per job; a guardrail blocks discriminatory criteria and names the law that forbids them.
- See applicants ranked by Fit, with a score, a comment and evidence quoted from the CV for every criterion. Changing weights re-ranks without new AI calls.
- Draft job descriptions and criteria with AI.
- Discover anonymous seekers who opted in to the talent pool; contact details appear only after they accept an offer.

**For job seekers**

- Upload a text PDF CV (≤ 5 pages, ≤ 5 MB), then check and confirm what was extracted.
- Get recommended jobs with a match score that combines the company's criteria with your own preferences.
- Prepare for a job: missing skills with a learning plan, a CV self-check and practice questions.
- Practice in a live voice interview with an optional avatar and get written feedback.

**By design**

- **The AI never accepts or rejects anyone.** An application's status changes only when a recruiter changes it.
- Personal data is masked before any text reaches the LLM, and LLM quotes are checked against the CV.
- AI features also work without an LLM, in a rule-based mode (`AI_MODE=rules`).
- Sessions live in HttpOnly cookies: a 15 min access token renewed by a 7-day refresh token.
- The UI is available in English, Korean and Vietnamese.

## Quick Start

With [Docker Desktop](https://www.docker.com/products/docker-desktop/) running, from the repository root:

**Windows (PowerShell):**

```powershell
if (!(Test-Path .env)) { Copy-Item .env.example .env }
# Fill LLM_API_KEY (or GROQ_API_KEY) in .env, or set AI_MODE=rules to run without an API key:
docker compose up --build -d
```

**macOS / Linux (Bash):**

```bash
cp -n .env.example .env 2>/dev/null || true
# Fill LLM_API_KEY (or GROQ_API_KEY) in .env, or set AI_MODE=rules to run without an API key:
docker compose up --build -d
```

Open http://localhost:3000. The first build takes several minutes. The demo embedding model `intfloat/multilingual-e5-base` (about 1 GB) downloads in the background when the backend first starts and is kept in the `hf-cache` volume; set `EMBEDDING_MODEL=hashing-ngram-v1` in `.env` only for a quick try. Ports, logs, stopping and which `.env` variables Compose passes on: [Run with Docker Compose](docs/how-to/run-with-docker.md).

Demo accounts (password `demo1234` for all):

| Role | Email | Start with |
| --- | --- | --- |
| Company | `hr@nextcode.test` | NextCode: one published backend job with criteria and one draft job: edit criteria, try a blocked one, open 지원자 순위 (Applicant ranking) and 인재 추천 (Talent recommendation) |
| Company | `hr@cloudlab.test` | CloudLab: one published data engineer job |
| Seeker | `seeker@demo.test` | No CV yet: upload `data/demo/demo_cv.pdf`, confirm it, set preferences, apply |
| Seeker | `seeker2@demo.test` | Ready-made: demo CV confirmed, preferences set, in the talent pool |
| Seeker | `seeker3@demo.test` | Demo CV confirmed only (no preferences, not in the talent pool): a second account for the practice interview's live checks |

To run the backend and frontend on your machine instead, see [Run locally](docs/how-to/run-locally.md); if something fails, see [Troubleshooting](docs/how-to/troubleshooting.md).

## Architecture

```mermaid
flowchart LR
    Browser --> Web["Frontend<br/>React, Nginx"]
    Web -->|/api| API["Backend<br/>FastAPI"]
    API --> DB[("PostgreSQL<br/>pgvector")]
    Worker["Scoring worker"] --> DB
    API --> AI["ai/<br/>parsing, masking, scoring, guardrails"]
    Worker --> AI
    AI -.->|masked text only| LLM["LLM API<br/>(optional)"]
    Agent["Interview agent<br/>(optional)"] --> API
    Browser <-.-> LiveKit
    LiveKit <-.-> Agent
```

Rule-based scorers grade each criterion on the masked CV text; judgment criteria, such as projects, use an LLM rubric when `AI_MODE=llm`. Fit is the weighted average of the criterion scores. Read more in [How CareerSync works](docs/explanation/how-it-works.md) and [Privacy and legal](docs/explanation/privacy-and-legal.md).

| Layer | Technologies |
| --- | --- |
| Frontend | React 19 · TypeScript · Vite · React Router · Motion (UI in English, Korean and Vietnamese with a language switch, D99; desktop-first) |
| Backend | Python 3.12 · FastAPI · SQLAlchemy 2 · Alembic · Pydantic 2 |
| AI | Groq (`openai/gpt-oss-120b`, demo default) or Anthropic API behind `LLMClient` (`LLM_PROVIDER`, D91) · sentence-transformers (multilingual-e5-base) · PyMuPDF · Tesseract (local poster OCR) |
| Database | PostgreSQL 16 with `pgvector` (tests use in-memory SQLite) |
| Auth | JWT (PyJWT) · Argon2id |
| Infrastructure | Docker Compose (full demo: database, backend, scoring worker, interview retention job, frontend, optional `agent` voice service) · Docker (PostgreSQL only, for the manual setup) · GitHub Actions (CI) |

## Project structure

| Folder | Contents |
| --- | --- |
| `backend/` | FastAPI app, models, services, Alembic migrations and API tests |
| `ai/` | Parsing, PII masking, embeddings, scoring, guardrails, LLM client and prompts |
| `frontend/` | React + TypeScript + Vite app |
| `interview_agent/` | LiveKit voice and avatar worker for practice interviews |
| `data/` | Blocklists, skill dictionary, learning resources and the synthetic demo CV |
| `scripts/` | Demo seed, evaluation, maintenance and smoke-test scripts |
| `docs/` | How-to guides, explanations and product decisions |

## Documentation

| Document | What it is for |
| --- | --- |
| [Documentation map](docs/index.md) | Every guide and reference |
| [Run with Docker Compose](docs/how-to/run-with-docker.md) · [Run locally](docs/how-to/run-locally.md) | Setup, configuration and tests |
| [Technical reference](PROJECT_DOCUMENTATION.md) | Database, API, AI, configuration and known issues |
| [Product decisions](docs/DECISIONS.md) | Product rules, scope and open questions |
| [Design system](DESIGN.md) | Colors, typography and components of the frontend |
| [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) | Development workflow and vulnerability reporting |

The API is documented in Swagger at http://localhost:8000/docs while the backend runs.

## Testing

```bash
pytest                                # repository root; no database, network or API key needed
cd frontend && npm test && npm run build
```

CI also runs linting, end-to-end browser tests, dependency audits and Docker image builds. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Project status

CareerSync is a working prototype that runs locally with Docker Compose. It is not deployed. Known limitations:

- **Scoring runs inside the backend process outside Compose**: Compose scores in its `worker` service (`EVALUATION_QUEUE_MODE=worker`), but the code default `inline` (a backend started by hand) still uses `BackgroundTasks`, where a restart leaves evaluations `pending` until they are re-queued (D18, issue 6).
- **Rate limits are partial**: daily limits and per-route rate limits cover the costly routes (D103), but there is no general rate limit on every route that can call the LLM (issue 22).
- **Name masking is best effort**: the seeker's own name and its spellings, labeled name lines and the name at the top of the CV are masked; other people's unlabeled names are not (D39, issue 33).
- **Public dev secrets**: the built-in dev secrets are in the repository; with `APP_ENV=production` the backend refuses to start on one, otherwise it only warns (D126). Change `JWT_SECRET_KEY` and `TALENT_ID_SECRET` before sharing a deployment (issue 34).
- **The privacy consent states no retention period yet**: it says "to be confirmed".
- **LLM mode quality is measured offline only**, on the 12 synthetic cases of `data/eval/scoring_cases.json` (`scripts/run_eval.py`, reports in `data/eval/baselines/`), not on real CVs.

Every known issue with its status: [PROJECT_DOCUMENTATION.md §11](PROJECT_DOCUMENTATION.md#11-known-issues-and-risks).

## 한국어 요약

CareerSync는 기업이 직접 정한 평가 기준 하나로 지원자 평가와 공고 추천을 함께 처리하는 채용 매칭 플랫폼입니다.

- **기업**: 공고마다 평가 기준과 가중치를 정하면, 지원자를 적합도 순으로 보고 기준별 점수와 근거(이력서에서 인용한 문장)를 확인할 수 있습니다. 차별적인 기준은 입력 단계에서 차단됩니다.
- **구직자**: 이력서(PDF)를 올리고 희망 조건을 정하면 추천 공고를 적합도 점수 및 구간(매우 적합 / 적합 / 참고)과 함께 받고, 취업 준비 화면에서 부족한 역량의 학습 계획과 면접 연습 질문을 볼 수 있습니다. 기업의 평가 가중치는 공개되지 않습니다.
- **인재 추천**: 인재풀 공개에 동의한 구직자만 익명으로 기업에 보이며, 구직자가 제안을 수락한 뒤에만 연락처가 공개됩니다.
- **AI는 합격·불합격을 결정하지 않습니다.** 지원 상태는 채용 담당자가 직접 변경할 때만 바뀝니다.
- 이메일, 전화번호, 본인 이름(가능한 범위에서) 등 개인정보는 LLM에 보내기 전에 가립니다. 데모 기본값은 Groq LLM(`AI_MODE=llm`)이며, `AI_MODE=rules`로 설정하면 규칙 기반 폴백으로 동작합니다.

숭실대학교 캡스톤 프로젝트이며, 로컬에서 실행하는 데모용 프로토타입입니다.

## Acknowledgements

Built as a Capstone Design project at Soongsil University.
