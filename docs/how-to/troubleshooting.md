# Troubleshooting

Problems with the [manual setup](run-locally.md) and how to fix them. For Docker Compose, see [its guide](run-with-docker.md). The last two entries came out of the first live run of the voice interview ([how to run it](run-locally.md#voice-interview-with-docker-compose)).

## `password authentication failed for user "postgres"` or `connection ... port 5432 failed`

The backend is talking to the wrong PostgreSQL. With `DB_PORT=5432` it reaches a PostgreSQL installed on your machine (with a different password) or nothing at all.

- Make sure `.env` exists **in the repo root** (not `backend/.env`) and says `DB_PORT=5433`, `DB_PASSWORD=postgres`.
- Make sure no `DB_PORT`, `DB_PASSWORD` or `DATABASE_URL` is left over in the shell, since shell variables win over `.env`. PowerShell: `Get-ChildItem Env:DB_*`, then `Remove-Item Env:DB_PORT`. bash: `env | grep DB_`, then `unset DB_PORT`.
- If you started the container with a different password, either fix `.env` or reset the database (see the [command reference](run-locally.md#command-reference)). Changing `POSTGRES_PASSWORD` later has no effect on an existing volume.

## `Connection refused` on port 5433

The container is not running. `docker ps -a` shows it; start it with `docker start careersync-db`. If `docker` itself errors, Docker Desktop is not started.

## `port is already allocated` when running `docker run`

Something else uses 5433. Either stop it, or publish another port (`-p 5434:5432`) and set `DB_PORT=5434` in `.env`. If the error is `name "/careersync-db" is already in use`, the container already exists: use `docker start careersync-db`.

## `No 'script_location' key found` or `Path doesn't exist: migrations`

`alembic` was run from the repo root. Run it from `backend/`: `cd backend`, then `alembic upgrade head`.

## `ModuleNotFoundError: No module named 'app'`

`uvicorn` was run from the repo root. Run it from `backend/`.

## `ModuleNotFoundError` for `dotenv`, `fitz`, `sentence_transformers`, `argon2` ... (often right after `git pull`)

Either the venv is not active (no `(.venv)` in the prompt) or new dependencies were added. Activate the venv and run `pip install -r backend/requirements.txt` again from the repo root.

## `relation "..." does not exist` or `column ... does not exist`

A migration has not been applied, usually after a pull. `cd backend`, then `alembic upgrade head`.

## PowerShell says `running scripts is disabled on this system` when activating the venv

Allow local scripts once for your user, then activate again:

```powershell
Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
.\.venv\Scripts\Activate.ps1
```

## The first CV upload or evaluation is very slow or fails offline

The backend starts downloading the `multilingual-e5-base` model (about 1 GB) in the background when it first starts; a CV upload or evaluation that comes before the download has finished waits for it. Set `EMBEDDING_MODEL=hashing-ngram-v1` in `.env` and restart the backend to skip it. If the model cannot be loaded, the backend also falls back to the hashing embedder on its own. The backend logs which model scores: `Embedding model ready: …`, or a line saying the configured model is not available and which one is used instead (an error with `AI_MODE=llm`, a warning otherwise). The startup log also shows `AI_MODE` and, in `llm` mode, `LLM_MODEL` and `LLM_PROVIDER` (never the key).

## CV analysis or project criteria look basic

That is the rules mode (`AI_MODE=rules`, the code fallback): CV extraction uses rules, `project` criteria are scored from the CV's 프로젝트 (projects) entries and `other` criteria by keyword retrieval (D28; see [How it works](../explanation/how-it-works.md#how-scoring-works)). Set `AI_MODE=llm` (`LLM_PROVIDER=groq` with `GROQ_API_KEY` or `LLM_API_KEY`, or `LLM_PROVIDER=anthropic` with `LLM_API_KEY`) in `.env` and restart the backend for LLM-refined results; with `AI_MODE=llm` and no key the backend does not start. A wrong or expired key does not stop it: every model call fails (`ai_call ... outcome=http_401` in the backend log, then `ai_fallback ... reason=llm_error`) and the features fall back to their rules or retrieval path, so the results look like rules mode. An evaluation still ends `done`: a `project` or `other` criterion gets the retrieval score, at most 50 (D118). Fixing the key does not re-score it: an evaluation is made once per job and CV version, and 다시 분석 (Re-analyze) re-runs only a `failed` or stuck `pending` one. A CV version confirmed after the fix is scored with the model.

## The frontend shows network errors or "Authentication required"

- Network errors: the backend is not running on port 8000. Start it first. If it runs elsewhere, start Vite with `VITE_API_TARGET`, e.g. `VITE_API_TARGET=http://127.0.0.1:8001 npm run dev` (PowerShell: `$env:VITE_API_TARGET="http://127.0.0.1:8001"; npm run dev`).
- "Authentication required" (401): the session ended (7 days after the last sign-in or refresh, a password change, or "Log out of all devices"), or the database was reset. Log in again.
- "This request did not come from the CareerSync site" (403 `ORIGIN_NOT_ALLOWED`): the page is open on an address that is not in `APP_ORIGINS` (by default `http://localhost:3000` and `http://127.0.0.1:3000`; Compose follows `COMPOSE_FRONTEND_PORT`). Open the site on one of them, or set `APP_ORIGINS`.
- Login works but you are signed out at once on a LAN address such as `http://192.168.x.x`: the session cookies are Secure, which browsers accept over plain HTTP only on localhost. Use localhost, HTTPS, or set `COOKIE_SECURE=false` for that test.

## `npm run dev` fails with a syntax or engine error

Node is too old for Vite 8. Check `node --version` and install Node 22 LTS (or 20.19+ on the 20.x line).

## LiveKit answers `401` in the voice interview although the keys are right

LiveKit rejects a signed token whose time is too far from its own clock. The backend signs the seeker's join token, and the agent signs its requests to LiveKit, with the clock of the machine they run on. A clock that is off by more than about a minute gives a `401` from LiveKit, in the worker's log or when the page joins the room, with correct keys. A Windows clock that has drifted caused it in the live run.

- Compare the time: PowerShell `(Get-Date).ToUniversalTime()` against any time source, or `w32tm /stripchart /computer:time.windows.com /samples:1 /dataonly` (it prints the offset).
- Fix: sync the Windows clock (Settings, Time & language, Date & time, **Sync now**; or `w32tm /resync` in an administrator PowerShell). Then try again; the backend signs a new token on every join.
- Under Docker Compose the containers use the clock of Docker Desktop's virtual machine, which can lag behind Windows, for example after sleep. Compare `docker compose --profile voice exec agent date -u` with `(Get-Date).ToUniversalTime()`. If they still differ after the sync, restart Docker Desktop.

## The backend hangs on the database connection on Windows with `DB_HOST=localhost`

The backend (or `alembic`, or the seed script) does not answer and does not fail. On Windows `localhost` resolves to `::1` (IPv6) first, and Docker publishes PostgreSQL only on `127.0.0.1` (IPv4), so the first connection attempt waits instead of being refused.

Set `DB_HOST=127.0.0.1` in `.env` (`.env.example` has it), or use `127.0.0.1` in `DATABASE_URL`, and start again. The code default is still `localhost`, so a `.env` copied before this change needs the edit. A shell variable wins over `.env`: check `Get-ChildItem Env:DB_*` as in the first entry. Docker Compose is not affected: its backend connects to the service name `db`.
