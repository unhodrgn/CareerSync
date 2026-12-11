# Run the demo with Docker Compose

Install and start Docker Desktop (Linux containers). From the repository root:

```powershell
# Create .env only if it does not exist:
if (!(Test-Path .env)) { Copy-Item .env.example .env }
# Fill LLM_API_KEY (or GROQ_API_KEY) in .env, or set AI_MODE=rules to run without an API key.
# The demo embedding is intfloat/multilingual-e5-base (default; ~1 GB on the first run).
# For a quick try without the download, set EMBEDDING_MODEL=hashing-ngram-v1 in .env.
docker compose up --build -d
docker compose ps -a
```

Open http://localhost:3000. API health: http://localhost:8000/health.
Swagger: http://localhost:8000/docs.

Demo accounts: `seeker@demo.test` (no CV yet; upload `data/demo/demo_cv.pdf`),
`seeker2@demo.test` (demo CV confirmed, preferences set, in the talent pool),
`seeker3@demo.test` (demo CV confirmed only, used for practice interview checks),
`hr@nextcode.test`, `hr@cloudlab.test`. All demo passwords: `demo1234`.
The seed runs on every `docker compose up`, so an existing demo database gets
seeker2@demo.test on the next start without a reset.

The first build downloads Python/Node dependencies and can take several minutes.
Compose waits for PostgreSQL, runs Alembic and the idempotent seed script,
then starts the backend, the evaluation `worker`, the hourly interview `retention` job and the frontend. The init container exiting with code 0 is normal.
No host Python or Node installation is needed.

Stop any locally running uvicorn/Vite processes (Ctrl+C) first: they use ports
8000 and 3000. The database uses host port 5434, so the manually created
careersync-db container on port 5433 can stay running. Compose uses a separate
database volume; existing local data is not imported.

Inside Compose, the backend always connects to db:5432. Host DB_HOST,
DB_PORT and DATABASE_URL settings do not override that internal connection.
DB_USER, DB_PASSWORD and DB_NAME are shared by the database and backend.
Changing credentials after the database volume is initialized does not change
the credentials already stored in PostgreSQL.

The containers do not read .env themselves (CAREERSYNC_DOTENV=0). Compose takes
only these variables from .env or the shell and passes them on: DB_USER,
DB_PASSWORD, DB_NAME, JWT_SECRET_KEY, TALENT_ID_SECRET, APP_ENV, AI_MODE, LLM_PROVIDER,
LLM_API_KEY (falling back to GROQ_API_KEY under Compose, D91),
LLM_MODEL, EMBEDDING_MODEL, the browser session variables (APP_ORIGINS, CORS_ALLOW_ORIGINS,
COOKIE_SECURE), GOOGLE_CLIENT_ID, the voice interview variables (INTERVIEW_AGENT_SECRET,
LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET, and for the optional `agent`
service GROQ_API_KEY, INTERVIEW_AGENT_AI_MODE, INTERVIEW_AGENT_LLM_TIMEOUT_SECONDS,
INTERVIEW_AGENT_AVATAR, SIMLI_API_KEY, SIMLI_FACE_ID;
see "Voice interview with Docker Compose" in run-locally.md), and the COMPOSE_*
ports below. Anything else in .env,
such as LLM_EFFORT, JWT_EXPIRE_MINUTES, DATABASE_URL or the *_PATH overrides, has
no effect under Compose (see docker-compose.yml).

Optional .env variables: COMPOSE_DB_PORT (5434), COMPOSE_BACKEND_PORT (8000),
COMPOSE_FRONTEND_PORT (3000). Access the corresponding port if changed.
AI_MODE defaults to llm in Compose and .env.example (with LLM_PROVIDER=groq, model
openai/gpt-oss-120b, using LLM_API_KEY or GROQ_API_KEY fallback); Python code still
keeps rules as its unset fallback. With AI_MODE=llm and no key, the backend does not
start; in rules mode the key is ignored.
EMBEDDING_MODEL defaults to intfloat/multilingual-e5-base (docs/DECISIONS.md D26); the
model is downloaded once into the hf-cache volume and kept across restarts. The containers run as a
non-root user; the older `model-cache` volume (owned by root) is no longer used, so the model downloads
once more, and `docker volume rm careersync_model-cache` frees its space.

```powershell
docker compose logs --tail=100 init backend frontend
docker compose down
# Start again, preserving data:
docker compose up --build -d
```

Log in with Google is off until GOOGLE_CLIENT_ID is set. To turn it on: in Google Cloud
Console, create an OAuth client ID of type "Web application", add the site's origin
(http://localhost:3000, or the port you use) to its Authorized JavaScript origins, put
the client ID in .env as GOOGLE_CLIENT_ID and run `docker compose up -d` again. No
client secret is needed. The login and sign-up pages then show "Continue with Google".

The practice interview by voice is an optional extra service, `agent`, in the
`voice` profile: a plain `docker compose up` does not start it and needs no LiveKit
or Groq key. How to run it is in [run-locally.md](run-locally.md#voice-interview-with-docker-compose).

For demo verification: log in as seeker, upload and confirm a text PDF CV,
apply to the Nextcode job, then log in as hr@nextcode.test and view applicants.
Job recommendations are real (`GET /api/recommendations/jobs`): the seeker's 추천 공고 (Recommended jobs)
page shows the match score and band (Strong match / Good match / Possible match; API `very_good` / `good` / `reference`), preference score, and unweighted category scores (never company weights). Jobs still being
analyzed are counted as pending and appear on their own (the page checks every 5 seconds while any is pending; Refresh still works).

Local demo setup, not production: the frontend container serves the built app with Nginx (no hot reload; use
`npm run dev` in `frontend/` for that) over plain HTTP. Ports bind to localhost
only. `docker compose down -v` deletes the demo database and model cache.
