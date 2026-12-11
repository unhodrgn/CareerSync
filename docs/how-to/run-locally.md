# Run CareerSync locally (manual setup)

PostgreSQL runs in Docker; the backend and the frontend run on your machine. For the one-command demo, use [Docker Compose](run-with-docker.md) instead. Something fails? See [Troubleshooting](troubleshooting.md).

Commands: **bash** (macOS/Linux/Git Bash) and **PowerShell** (Windows) where they differ.

You need **two terminals** in the end: the backend runs in terminal 1 and the frontend in terminal 2, while PostgreSQL runs in Docker in the background.

## 0. Prerequisites

| Tool | Version | Check |
| --- | --- | --- |
| Git | any | `git --version` |
| Python | **3.12** (CI and the Docker images use 3.12; other versions are not tested) | `python --version` (Windows: `py -3.12 --version`) |
| Node.js | **20.19+ (20.x) or 22.12+** (Vite 8 needs it; npm comes with it) | `node --version` |
| Docker Desktop | running | `docker ps` must not print an error |

On Windows, start Docker Desktop and wait until it says "Engine running" before step 2.

## 1. Clone the repository

```bash
git clone https://github.com/unhodrgn/CareerSync.git
cd CareerSync
```

Commands run from the **repo root** unless they `cd backend` / `cd frontend`.

## 2. Start PostgreSQL in Docker (port 5433)

The container listens on **5433** on your machine, so it does not collide with a PostgreSQL already installed on Windows/macOS (which usually holds 5432).

```bash
docker run -d --name careersync-db \
  -e POSTGRES_USER=postgres -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=careersync_db \
  -p 5433:5432 -v careersync-pgdata:/var/lib/postgresql/data pgvector/pgvector:pg16
```

```powershell
docker run -d --name careersync-db `
  -e POSTGRES_USER=postgres -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=careersync_db `
  -p 5433:5432 -v careersync-pgdata:/var/lib/postgresql/data pgvector/pgvector:pg16
```

Check it is up: `docker ps` should show `careersync-db` with `0.0.0.0:5433->5432/tcp`.

You only run `docker run` once. Later (after a reboot) just start the existing container:

```bash
docker start careersync-db
```

The `careersync-pgdata` volume keeps the data when the container stops.

Migration `0016` needs the `pgvector` extension. A `careersync-db` container created from the plain `postgres:16` image fails at `alembic upgrade head`: remove only the container (`docker rm -f careersync-db`, the volume and its data stay) and run `docker run` above again.

## 3. Create the `.env` file (repo root)

```bash
cp .env.example .env
```

```powershell
Copy-Item .env.example .env
```

The file must be **`.env` in the repo root**, not in `backend/`. The backend, `alembic` and `scripts/seed.py` all read it on startup. Variables already set in the shell win over `.env`.

The defaults already match the Docker command above:

```env
DB_HOST=127.0.0.1
DB_PORT=5433
DB_USER=postgres
DB_PASSWORD=postgres
DB_NAME=careersync_db

JWT_SECRET_KEY=replace_with_a_secure_random_secret
TALENT_ID_SECRET=replace_with_another_secure_random_secret

# Optional
AI_MODE=llm
LLM_PROVIDER=groq
LLM_API_KEY=
EMBEDDING_MODEL=intfloat/multilingual-e5-base
```

An empty or whitespace-only value counts as unset (the default is used), except `AI_MODE` (empty = `rules`) and `LLM_API_KEY` (empty = no key, falling back to `GROQ_API_KEY` when `LLM_PROVIDER=groq`).

Use `127.0.0.1` for `DB_HOST`, not `localhost`: on Windows `localhost` resolves to `::1` first, Docker publishes PostgreSQL only on `127.0.0.1`, and the connection hangs ([troubleshooting](troubleshooting.md#the-backend-hangs-on-the-database-connection-on-windows-with-db_hostlocalhost)). The code default is still `localhost`.

The variables you are most likely to set are below. Every variable the code reads, with its default (also `LLM_EFFORT`, `JWT_EXPIRE_MINUTES` and the data file paths), is in [PROJECT_DOCUMENTATION.md §9](../../PROJECT_DOCUMENTATION.md#9-environment-and-configuration).

| Variable | Required | Notes |
| --- | --- | --- |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | yes | Must match the Docker container. Or set one `DATABASE_URL=postgresql+psycopg://postgres:postgres@127.0.0.1:5433/careersync_db` instead |
| `JWT_SECRET_KEY` | for anything shared | Any long random string. A built-in dev value is used if it is missing or empty; while this or `TALENT_ID_SECRET` uses its dev value, the backend logs one warning at startup (names only, never values), and with `APP_ENV=production` it refuses to start instead (D126). Generate one with `python -c "import secrets; print(secrets.token_urlsafe(48))"` |
| `TALENT_ID_SECRET` | for anything shared | Another long random string: key for the anonymous IDs companies see in talent recommendation. Changing it changes those IDs. A dev default is used if missing or empty |
| `AI_MODE` | no | `rules` (code default when unset/empty) or `llm` (`.env.example` sets `llm` for demo, D91). In `rules`, CV analysis uses rules, `project` criteria are scored from the CV's 프로젝트 entries and `other` criteria by keyword retrieval (D28); no LLM is called, even with a key. Any other value stops the backend at startup |
| `LLM_PROVIDER` | no | `groq` (default) or `anthropic` (`DEFAULT_PROVIDER = "groq"`, D91) |
| `LLM_API_KEY` | only with `AI_MODE=llm` | API key for the active `LLM_PROVIDER` (`GROQ_API_KEY` is used as fallback when `LLM_PROVIDER=groq` and `LLM_API_KEY` is blank). With `AI_MODE=llm` and no key the backend does not start. `ANTHROPIC_API_KEY` is not read |
| `LLM_MODEL` | no | Provider default when unset/empty (`openai/gpt-oss-120b` for `groq`, `claude-sonnet-5-5` for `anthropic`) |
| `GROQ_API_KEY` | with Groq `llm` mode | Used directly by the voice `agent`, and by the backend as fallback when `LLM_PROVIDER=groq` and `LLM_API_KEY` is blank |
| `EMBEDDING_MODEL` | no | `intfloat/multilingual-e5-base` (about 1 GB) downloads in the background when the backend first starts; until it is loaded, the first CV upload or evaluation waits for it. Set **`hashing-ngram-v1`** to skip the download (faster, but matches spelling, not meaning). Empty also means e5 now; an empty value used to fall back to the hashing embedder |

> 🔒 Never commit `.env`. It is in `.gitignore`; only `.env.example` with placeholders is committed.

## 4. Backend: virtual environment and dependencies

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install --upgrade pip
pip install -r backend/requirements.txt
```

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r backend/requirements.txt
```

**Activate the venv again in every new terminal** before running `alembic`, `uvicorn`, `pytest` or the seed script.

`sentence-transformers` pulls in PyTorch, so the first install takes a few minutes and several GB. On Linux, installing the CPU build first keeps it much smaller: `pip install torch --index-url https://download.pytorch.org/whl/cpu`, then the requirements.

## 5. Create the tables and load demo data

```bash
cd backend
alembic upgrade head
python ../scripts/seed.py
cd ..
```

PowerShell is the same (`cd backend`, `alembic upgrade head`, `python ..\scripts\seed.py`, `cd ..`).

`alembic` **must run inside `backend/`** (that is where `alembic.ini` is). On an empty database the seed then prints:

```
job   NextCode · Backend Developer (Java/Spring) (published)
job   NextCode · Frontend Developer (React) (draft)
added hr@nextcode.test
job   CloudLab · Data Engineer (published)
added hr@cloudlab.test
added seeker@demo.test
added seeker2@demo.test
cv    seeker2@demo.test · demo_cv.pdf (rules)
cv    seeker2@demo.test · confirmed as version 2
pref  seeker2@demo.test · Seoul, full_time, talent pool on
added seeker3@demo.test
cv    seeker3@demo.test · demo_cv.pdf (rules)
cv    seeker3@demo.test · confirmed as version 2

All demo accounts use the password: demo1234
```

The seed is safe to run again; existing accounts are skipped (`seeker2@demo.test` only gets the steps it is still missing). It never calls the LLM: it runs in `AI_MODE=rules` whatever `.env` says, so no API key is needed.

### 5b. Optional: load the synthetic test data

`scripts/seed_test_data.py` loads the synthetic data of `test_data/` (20 CVs, 12 jobs and 33 more Vietnamese-market jobs) so that every feature has varied data to show. Everything it seeds is English. `test_data/` is gitignored, `test_data/en/` included: copy the package into the repository root first, otherwise the script stops and says so.

Where the data comes from:

- **`test_data/en/` (default).** An English translation of the package with the same IDs, file names and folder structure: `en/01_model_input/` (CV texts and CSVs, job summaries) and `en/04_old_VN_33_NOT_IN_TEST/vietnam_jobs_33.csv`. Skills, years, requirements, locations, employment types and dates are kept exactly; the CVs use the section headings and the `Years of experience: N` line that the CV parser reads in English (`ai/parsing/sections.py`, `ai/parsing/extract.py`).
- **`--source original`.** The untranslated files of `test_data/01_model_input/` and `test_data/04_old_VN_33_NOT_IN_TEST/`. The Vietnamese CVs then lose their diacritics (the PDF font cannot write them), which the parser does not read, so all ten show required gate REVIEW. The talent offers of the script are chosen for the English data; with the original files a pair that is not eligible is reported and skipped.
- **`--check-source`** (no database): compares `test_data/en/` with the originals: same IDs and rows, same skills (as the app's skill dictionary finds them), numbers, stated years and criterion categories, criteria names within 50 characters, and no Hangul or Vietnamese letters left. It accepts exactly one deliberate difference, the two CVs listed in `NO_YEARS_LINE` in the script (see below). Run it after editing a translated file.

The script never reads `02_expected_results_HUMAN_ONLY/`, `03_source_reference_REVIEW_ONLY/` or any expected label or note.

What it creates, all through the app's services (so the guardrails and derived fields stay correct):

- 15 fictional companies with one recruiter each (`hr-<slug>@sample.test`, with the slug `starlight-pay` for Starlight Pay and so on; `--dry-run` prints the list). The real company names of the data are replaced inside titles and job text, and source URLs are not loaded.
- 45 jobs, all published and five of them closed. The criteria of the 12 core jobs come from `job_criteria_staging.csv` (category from the text, required items weigh three times a preferred one, at most 10 per job); the 33 Vietnamese-market jobs get the criteria of the JD analyzer. About a third of the jobs get a deadline 10, 30 or 60 days after the run date.
- 20 seekers `seeker-<cv id>@sample.test` (cv id `kr01` … `kr10`, `vn01` … `vn10`), each with a fictional name (for example Minji Kim, Nguyen Van An) that is both the account's display name and the `Name:` line of the CV, so the name is masked before any model call. Each has the CV as a confirmed PDF and the preferences of the CSV; 10 are in the talent pool. Every CV states its years of experience except two on purpose, `KR05` and `VN10` (`NO_YEARS_LINE` in the script): their text has no `Years of experience:` line, so the required gate shows REVIEW ("experience cannot be confirmed") on their applications to jobs with a minimum number of years.
- About 66 applications with their evaluations (high, medium and low Fit; required gate PASS, FAIL and REVIEW) and statuses from 검토 전 (submitted) to 합격 (passed), job recommendations for six seekers, 8 talent offers (pending, accepted, declined, cancelled), 12 company running projects, and a roadmap and interview questions for six seeker/job pairs.

Every account uses the password `demo1234` and is created with the current consent version (`CONSENT_VERSION`), so nobody meets the re-consent page. The script runs in `AI_MODE=rules` whatever `.env` says (no LLM call, no key), uses the embedder the app is configured with, never deletes anything, and is safe to run again: what exists is skipped, a run that stopped halfway is finished by the next one, and a status a recruiter already set is kept. It checks that every evaluation ends `done` (one retry), and its summary lists any account that still has an older consent version (accounts from an older run: reset the database and seed again). It prints the database it writes to before it does anything. Options: `--dry-run` (print the plan and what already exists, write nothing; run it first), `--skip-vn33`, `--source {en,original}` and `--check-source`.

Texts that the app itself generates in rules mode, such as the reasons of criterion scores, roadmaps, interview questions, the criteria of the 33 Vietnamese-market jobs (from the JD analyzer) and the degree label of a parsed CV, are in whatever language the app writes at the time of seeding. The script does not translate them; reset and seed again after the app's output changes.

Practice interviews are not seeded (they need the live voice agent), and a talent offer in the `expired` state would need an old creation date, so none is made.

**Against the local database of this guide (port 5433):** after step 5, with the venv active, from the repository root:

```bash
python scripts/seed_test_data.py --check-source
python scripts/seed_test_data.py --dry-run
python scripts/seed_test_data.py
```

**Against the Docker Compose PostgreSQL** (the stack of [run with Docker](run-with-docker.md), database published on host port `5434`, or `COMPOSE_DB_PORT`). The tables already exist, because the Compose `init` service ran the migrations. Two ways:

1. *From the host* (venv active, repository root). Set `DATABASE_URL` in the shell; a shell variable wins over `.env`, so `.env` stays untouched and is still read for the other settings, notably `EMBEDDING_MODEL` (use the same value as the Compose backend, `intfloat/multilingual-e5-base`, for the same scores). The user, password and database name are the Compose defaults `postgres`, `postgres` and `careersync_db` unless you set `DB_USER`, `DB_PASSWORD` or `DB_NAME` for Compose:

   ```powershell
   $env:DATABASE_URL = "postgresql+psycopg://postgres:postgres@localhost:5434/careersync_db"
   python scripts\seed_test_data.py --dry-run
   python scripts\seed_test_data.py
   Remove-Item Env:DATABASE_URL    # so later commands go back to the .env database
   ```

   (bash: `export DATABASE_URL=...` and `unset DATABASE_URL`.) The first line the script prints names the database and the data source, so check the port, database name and `source: en` there before the real run; `--dry-run` also shows what already exists. The script never deletes: if the Compose database holds accounts from an earlier seed (for example the Korean data), reset it first (`docker compose down -v` deletes the demo database and the model cache, see [run with Docker](run-with-docker.md)) and then seed. The first run loads the e5 model into the host's Hugging Face cache (about 1 GB), which the Compose containers do not share.

2. *In a container.* `docker compose exec backend` does not work for this: the image has no `test_data/` and was built before the script existed. Run a one-off container with the two folders mounted instead; it gets the Compose database settings and the model cache volume (it also starts `db` and runs `init`, which is safe to repeat):

   ```powershell
   docker compose run --rm -v "${PWD}/test_data:/app/test_data:ro" -v "${PWD}/scripts:/app/scripts:ro" backend python /app/scripts/seed_test_data.py --dry-run
   docker compose run --rm -v "${PWD}/test_data:/app/test_data:ro" -v "${PWD}/scripts:/app/scripts:ro" backend python /app/scripts/seed_test_data.py
   ```

   The Compose `AI_MODE` is ignored by the script (it forces `rules`). Seeded evaluations then show in the running stack at once; log in with any account above.

### 5c. Optional: the landing screenshot data

`scripts/seed_landing.py` builds the data behind the five screenshots in `frontend/src/assets/landing/` (D97): CloudLab's "Senior Frontend Engineer" job with 48 fictional applicants (English and Korean names; three of them carry the CV lines the landing copy quotes), three more CloudLab jobs, a second fictional company with backend jobs that fit the demo CV, and applications, recommendations and an offer for `seeker2@demo.test`. All scores come from the rules scorer. It runs on top of `scripts/seed.py` and refuses any database whose name does not end in `_landing`, so give it its own Compose project (own volume and ports; the demo stack keeps running):

```powershell
$env:AI_MODE='rules'; $env:DB_NAME='careersync_landing'; $env:COMPOSE_DB_PORT='5436'; $env:COMPOSE_BACKEND_PORT='8002'; $env:COMPOSE_FRONTEND_PORT='3002'
docker compose -p careersync-landing up -d --build db init backend frontend
docker compose -p careersync-landing exec backend python /app/scripts/seed_landing.py
```

The applicants' accounts use the domain `landing.test` and the demo password. Open http://localhost:3002, then capture at a 1440 px wide viewport. `docker compose -p careersync-landing down -v` removes this stack and its data.

## 6. Run the backend (terminal 1)

```bash
cd backend
uvicorn app.main:app --reload --port 8000
```

`uvicorn` **must also run inside `backend/`**, otherwise you get `ModuleNotFoundError: No module named 'app'`.

Check it:

- http://localhost:8000/health → `{"status":"ok"}`
- http://localhost:8000/docs → Swagger UI for every endpoint

## 7. Run the frontend (terminal 2)

```bash
cd frontend
npm install
npm run dev
```

Open **http://localhost:3000**. The Vite dev server forwards `/api` to `http://127.0.0.1:8000`, so start the backend first. No CORS setup is needed.

## 8. Log in with a demo account

All passwords are `demo1234`.

| Role | Email | What to try |
| --- | --- | --- |
| Company | `hr@nextcode.test` | NextCode: one published backend job with criteria, one draft frontend job. Edit criteria, try a blocked one (e.g. `"Minimum height 175cm"` or `"키 175cm 이상"`), see 지원자 순위 (Applicant ranking) and 인재 추천 (Talent recommendation) of a job |
| Company | `hr@cloudlab.test` | CloudLab: one published data engineer job |
| Seeker | `seeker@demo.test` | No CV yet. Upload the synthetic demo CV `data/demo/demo_cv.pdf` in 내 이력서 (My CV), confirm it, set 희망 조건 (Preferences), see 추천 공고 (Recommended jobs), apply to a job, check 지원 현황 (My applications) |
| Seeker | `seeker2@demo.test` | Ready-made: the same demo CV uploaded and confirmed, Preferences Seoul · full_time, in the talent pool. Shows 추천 공고 (Recommended jobs), 취업 준비 (Job preparation) and the CV self-check at once, and appears in 인재 추천 for the companies |
| Seeker | `seeker3@demo.test` | Demo CV uploaded and confirmed only (no preferences, not in talent pool): dedicated second seeker account for practice interview checks |

The demo CV is made up (`scripts/make_demo_cv.py` builds it). The seeker accounts carry the CV's name (`Doyun Han`), so the name is masked before any text reaches the LLM.

A typical demo: log in as the seeker, upload and confirm a CV, apply to the NextCode backend job; then log in as `hr@nextcode.test`, open the job in 공고 관리 (Job management) and its 지원자 순위 (Applicant ranking) tab to see the ranked applicant with per-criterion scores and evidence.

## 9. Run the tests

From the **repo root**, with the venv active:

```bash
pytest
```

Every test must pass. Some are skipped: the PostgreSQL tests (see `TEST_DATABASE_URL`), and the tests in `ai/tests/test_e5_quality.py`, which run only when `intfloat/multilingual-e5-base` is already in the Hugging Face cache (they never download it). Tests need no database, no network and no API key: they use in-memory SQLite, the hashing embedder and a fake LLM, and they ignore your `.env`. Running `pytest` inside `backend/` runs only the backend tests (including the doc-drift guards in `backend/tests/docs/`).

To run the tests against PostgreSQL instead, set `TEST_DATABASE_URL`. The tests drop every application table before and after each test, so point it at a database that may be wiped, never at your working database. `backend/tests/db_safety.py` refuses a URL that is not a loopback PostgreSQL before any connection. Two modes pass it: a database whose name ends in `_pgtest`, or any other name that you approve by typing `TEST_DATABASE_EXPECTED_NAME` (the name) and `TEST_DATABASE_CONFIRM_DESTRUCTIVE` (`drop-all-tables-in:` and the name) in the same terminal, with an explicit port in the URL. Run the checker first (`python backend/tests/db_safety.py`), keep the libpq `PG*` variables and `DATABASE_URL` unset while pytest runs, and run one pytest process at a time. A test that is skipped has not run, so a PostgreSQL run counts only when no test is skipped. Afterwards the database has no application tables: rebuild it with `alembic stamp --purge base` and `alembic upgrade head` (see [PostgreSQL test database](../../PROJECT_DOCUMENTATION.md#9-environment-and-configuration) for the full steps).

The Interview Agent (`interview_agent/`, M5) has its own virtual environment and its own tests. `python scripts/run_all_tests.py -q` runs both suites, each in its own environment. Setting up the agent's environment, running its text driver and its voice worker against a local backend, the environment variables of both (the voice interview also needs a LiveKit Cloud project and, for the model mode, a Groq key) and the live checklist are in `interview_agent/README.md`. The backend and the agent need the same `INTERVIEW_AGENT_SECRET` (at least 32 characters).

Frontend type check and production build:

```bash
cd frontend
npm run build
```

## 10. After `git pull`

After every pull:

```bash
source .venv/bin/activate            # PowerShell: .\.venv\Scripts\Activate.ps1
pip install -r backend/requirements.txt
cd backend && alembic upgrade head && cd ..
cd frontend && npm install && cd ..
```

## Voice interview with Docker Compose

The practice interview by voice (M5) runs as the `agent` service of Compose, next to the backend. It needs a LiveKit Cloud project (URL, API key and secret) and, to use the per-turn model, a Groq key. The service is in the `voice` profile, so a plain `docker compose up` does not start it and needs none of these keys. The React interview room lives in the seeker workspace (M6); a small developer page in `interview_agent/devclient/` is also available for direct testing. Every new session counts against the seeker's 3 sessions a day (KST), and a session is never refunded.

1. Add to `.env` (repo root; placeholders are in `.env.example`): `INTERVIEW_AGENT_SECRET` (any random string of at least 32 characters; the backend and the agent get the same value from this one line), `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `GROQ_API_KEY` for the model mode, and optionally `SIMLI_API_KEY` + `SIMLI_FACE_ID` for the AI avatar (Simli, D120) (when omitted or failing, the worker falls back cleanly to audio-only per D90; set `INTERVIEW_AGENT_AVATAR=off` to keep audio-only even with keys set). Without the first four the join route answers 503; the rest of the app is not affected.
2. Choose the agent's mode. `INTERVIEW_AGENT_AI_MODE` (`rules` or `llm`) sets it for the agent only; when it is unset the agent follows `AI_MODE`. Both default to `llm` (Groq) in `.env.example` / `docker-compose.yml` (D91). Shell variables win over `.env`, so override in PowerShell when running only the agent in `llm` mode and keeping backend rules:

   ```powershell
   $env:AI_MODE = "rules"                  # optional override: keep backend in rules mode
   $env:INTERVIEW_AGENT_AI_MODE = "llm"    # the agent: Groq for the per-turn analysis (needs GROQ_API_KEY)
   docker compose --profile voice up --build -d
   docker compose --profile voice ps -a    # agent: healthy once it is registered with LiveKit
   docker compose --profile voice logs -f agent
   ```

   `--profile voice` is needed on every command that should include the agent (`ps`, `logs`, `down`). The first build installs the agent's pinned packages (a few minutes). The log must show `registered worker`; a session then logs `voice session <id>: stt=… detector=turn-detector-v1 …`.
3. Start the test page in a second window, from the repo root. It uses only the standard library, so the repo's `.venv` (or any Python 3.11+) is enough; the agent's own virtual environment is not needed with Compose:

   ```powershell
   python -m interview_agent.devclient.serve        # http://127.0.0.1:8788/ in Chrome
   ```

   The page forwards `/api/` to `http://127.0.0.1:8000` (the published backend port; set `INTERVIEW_AGENT_BACKEND_URL` first if you changed `COMPOSE_BACKEND_PORT`). Log in as `seeker2@demo.test` or `seeker3@demo.test` (password `demo1234`; both have the demo CV confirmed), tick the consent, enter the job id (the NextCode backend job is normally 1) and press **Start interview**. Allow the microphone. Press **End** to stop.
4. Stop with `docker compose --profile voice down`. Name the profile: a plain `docker compose down` names none, so it may leave the agent container (and the network it uses) behind.

To change only the agent (for example its mode, avatar toggle `INTERVIEW_AGENT_AVATAR=off`, or the model timeout) without touching the backend, set the variable and run `docker compose --profile voice up -d --no-deps agent`. `INTERVIEW_AGENT_LLM_TIMEOUT_SECONDS` (default 3) and optional `SIMLI_API_KEY`/`SIMLI_FACE_ID` are passed on the same way.

The agent container reads no `.env` file: Compose passes the variables listed above, and the service sets `INTERVIEW_AGENT_BACKEND_URL` to `http://backend:8000` (the Compose network). The agent's other settings (speech models, voice, endpointing delays, status poll) keep their defaults under Compose; the manual run in [`interview_agent/README.md`](../../interview_agent/README.md) sets them. Timing reports are written inside the container (`/app/interview_agent/.runs`) and lost when it is removed; the same numbers are in `docker compose --profile voice logs agent` (`session summary: {...}`), and `docker compose --profile voice cp agent:/app/interview_agent/.runs/. interview_agent/.runs/` copies the files out first.

The text driver needs no LiveKit or Groq key (rules mode; the shared secret is still needed). With the stack up:

```powershell
docker compose --profile voice run --rm -e INTERVIEW_DEMO_PASSWORD=demo1234 agent python -m interview_agent.text_cli --job-id 1 --email seeker2@demo.test --consent
```

If the agent container keeps restarting, `docker compose --profile voice logs agent` names the missing variable (never its value). For a LiveKit `401` or a hang on the database connection, see [troubleshooting](troubleshooting.md#livekit-answers-401-in-the-voice-interview-although-the-keys-are-right).

## Command reference

| Task | Where | Command |
| --- | --- | --- |
| Start the database | anywhere | `docker start careersync-db` |
| Activate the venv | repo root | `source .venv/bin/activate` / `.\.venv\Scripts\Activate.ps1` |
| Install backend deps | repo root | `pip install -r backend/requirements.txt` |
| Apply migrations | `backend/` | `alembic upgrade head` |
| Load demo data | `backend/` or root | `python ../scripts/seed.py` / `python scripts/seed.py` |
| Load the synthetic test data (optional, needs `test_data/`) | root | `python scripts/seed_test_data.py --dry-run`, then without `--dry-run` ([step 5b](#5b-optional-load-the-synthetic-test-data)) |
| Run the backend | `backend/` | `uvicorn app.main:app --reload --port 8000` |
| Run the frontend | `frontend/` | `npm install` then `npm run dev` → http://localhost:3000 |
| Run all tests | repo root | `pytest` |
| Build the frontend | `frontend/` | `npm run build` |
| Open a SQL shell | anywhere | `docker exec -it careersync-db psql -U postgres -d careersync_db` |
| Reset the database | anywhere | `docker rm -f careersync-db` and `docker volume rm careersync-pgdata`, then step 2 and step 5 again |
| Reset the Compose database | repo root | `docker compose --profile voice down`, `docker volume rm careersync_pgdata` (the database only; the model cache stays), then `docker compose up --build`: the `init` service runs `alembic upgrade head` and `scripts/seed.py` again |
