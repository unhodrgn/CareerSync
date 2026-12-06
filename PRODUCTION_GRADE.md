# CareerSync — Production-Grade Roadmap & Tracker

This document tracks all engineering work required to bring CareerSync to a 10/10 production-grade standard across three pillars and three prioritized execution stages.

## Pillars Overview

1. **Architecture & Code Quality (7.8 -> 10/10)** — Lifecycle safety and leak elimination in `interview_agent/`, frontend modularization and styling consistency, static analysis and E2E verification, and dead-code cleanup.
2. **AI Integration Quality (7.5 -> 10/10)** — Unified prompt-injection and PII boundaries across every LLM call site, embedding/cache efficiency, standardized PII-free AI observability, retry/circuit-breaker resilience, and automated offline AI evaluation.
3. **Feature Completeness & Scalability (6.5 -> 10/10)** — Durable asynchronous job execution, horizontal multi-worker readiness (zero in-memory quotas/locks), SQL query and index optimization, production-hardened auth/Docker/retention operations, and complete user-facing UX flows.

---

## Stage 1 — High-Risk Quick Fixes (~8.3/10)

Scope: eliminate secret leaks, connection pool leaks, async race conditions, prompt-injection/PII boundary gaps, DB locks held across LLM calls, and per-criterion CV re-embedding.

- [x] **1.1 Mask secrets & remove traceback logging in `interview_agent/`**
  - Add `field(repr=False)` on `AgentSettings.secret` and `AgentSettings.groq_api_key` in `interview_agent/config.py`.
  - Replace `log.exception` / `exc_info=True` in `interview_agent/voice.py` with exception-type-only logging (`type(error).__name__`).
- [x] **1.2 Close `GroqTurnClient._llm` on shutdown**
  - Add `aclose()` on `GroqTurnClient` in `interview_agent/turn_model.py`.
  - Close both `http` and `model` independently in `interview_agent/voice.py` (`on_shutdown`) and `interview_agent/text_cli.py`.
- [x] **1.3 Synchronize `run_opening`, `tick`, `_turn`, and `candidate_left` in `interview_agent/controller.py`**
  - Guard all `runner` state mutations and `_flush()` calls under a unified `asyncio.Lock`.
  - Track active opening/tick/turn tasks in one cancellation group so `candidate_left()` / `finish()` interrupts speech, cancels in-flight tasks, and waits for clean unwind before `runner.leave()`.
  - Prevent greeting or first question playout after the candidate has left.
- [x] **1.4 Unify `clean_cv()` and `</>` tag escaping across all remaining LLM call sites**
  - Share `escape_tags()` and quote unescaping from `ai/guardrails/cv_clean.py` (reused by `ai/career/verification.py`).
  - Route `score_llm` (`ai/scoring/scorers.py`), `structure_cv` (`ai/parsing/extract.py`), `review_llm` (`ai/career/cv_review.py`), and `cv_excerpts` (`ai/career/interview.py`) through `clean_cv()` with fail-closed fallback when cleaned CV content is empty.
  - Escape `</>` tags in `score_llm`, `structure_cv`, `review_llm`, `analyze_jd`, `make_draft` (`ai/jd/draft.py`), `interview_questions`, and `roadmap` (`ai/career/roadmap.py`).
- [x] **1.5 Fix Compose secret defaults & fail-closed production check**
  - Remove hardcoded fallback secret strings in `docker-compose.yml` (`${JWT_SECRET_KEY:-}`, `${TALENT_ID_SECRET:-}`) so `dev_secrets_in_use()` fires accurately.
  - Add `APP_ENV` (`development` default) in `backend/app/core/config.py`, detect `.env.example` placeholder strings in `dev_secrets_in_use()`, and fail closed in `backend/app/main.py` (`lifespan`) when `APP_ENV=production` with missing, placeholder, or short secrets.
  - Superseded (2026-12-05, D105): the startup refusal and `APP_ENV` were removed; the backend only warns (names, never values) while a dev or placeholder secret is in use.
- [x] **1.6 Release `FOR UPDATE` locks before LLM calls in `career_service.py` and `cv_review_service.py`**
  - Add `career_llm_leases` table (`backend/app/models/career.py`, migration `0015`) and `CAREER_LLM_LEASE_SECONDS`.
  - Refactor `career_service._serve` and `cv_review_service.review` to use short T1 (claim lease + quota check + commit) -> transaction-free LLM call -> short T3 (store result + delete lease), with `finally` lease release on failure.
- [x] **1.7 Cache CV chunk embeddings inside `ScoringContext`**
  - Support precomputed `chunk_vectors` in `ai/scoring/retrieval.py` (`retrieve`).
  - Cache CV chunks and passage vectors (raw and cleaned) in `ScoringContext` (`ai/scoring/scorers.py`) and pre-warm before `ThreadPoolExecutor` in `ai/scoring/fit.py`.

---

## Stage 2 — Scalability & Production Standardization (~9.3/10)

Scope: horizontal scaling readiness, durable workers, persistent vector storage, DB/Redis quotas & rate limits, SQL query optimization, container/ops hardening, and core UX completeness.

- [x] **2.1 Durable evaluation queue & worker separation**
  - Replace FastAPI `BackgroundTasks` in `backend/app/services/evaluation_service.py` with a persistent queue (Redis + ARQ/Celery or PostgreSQL `SKIP LOCKED` dedicated worker) supporting parallel execution, crash recovery, and independent horizontal scaling.
  - Done: `EVALUATION_QUEUE_MODE=worker` persists the queue and the Compose `worker` service (`python -m app.worker`) leases evaluations with `SKIP LOCKED` (`claim_next_pending`), `EVALUATION_WORKER_CONCURRENCY` in parallel; `inline` (BackgroundTasks) stays the default outside Compose.
- [x] **2.2 Persistent CV chunk embeddings (`pgvector`)**
  - Persist `multilingual-e5-base` chunk vectors per `CvDocument` in PostgreSQL (`pgvector`) at upload time so scoring and retrieval reuse stored vectors instead of recomputing per criterion or evaluation.
  - Done: `cv_document_chunks` (migration `0016`) is filled at upload; `evaluation_service` passes the stored vectors to scoring (`load_precomputed_vectors` → `precomputed_vectors`).
- [ ] **2.3 Async LLM I/O & HTTP client non-blocking routes** — *dropped*
  - Migrate heavy LLM-calling routes/clients to async I/O (`httpx.AsyncClient`) to avoid saturating Starlette's 40-thread sync pool.
  - Dropped (Long, 2026-12-05): the async LLM functions had no caller and were removed; routes stay synchronous, and evaluations run in the worker.
- [x] **2.4 Move all in-memory quotas to DB/Redis & add abuse rate limits**
  - Move daily caps in `jd_service.py` and `verification_service.py` from process memory to DB/Redis; enforce quotas on `POST /api/cv` and `POST /api/jobs/{id}/analyze`.
  - Add IP/account rate limiting (Redis / reverse proxy) on `/api/auth/login`, `/api/auth/register`, `/api/users/me/password`, and `/api/jobs/poster-text` (OCR CPU protection).
  - Done (D103): daily caps live in `daily_quotas` and rate limits in `rate_limit_buckets` (PostgreSQL, migration `0016`); 10 CV uploads per seeker and 20 new JD analyses per company per KST day; login, registration, password change and poster OCR are rate limited. Per-IP keys use the socket address (no `X-Forwarded-For`), so behind a proxy all callers share its address.
- [x] **2.5 Eliminate N+1 queries, full-pool scans & unify ID/timezone bounds**
  - Use `selectinload` and SQL-level filtering/joins in `talent_service.public_pool`, `application_service.ranked`, `recommendation_service.recommend`, and `offer_service.sent` / `mine`.
  - Remove O(N) full-pool scan in `offer_service.create` (store/index `anonymous_id` mapping per `(company_id, seeker_id)`).
  - Enforce signed 32-bit integer path bounds across all routers (not only interview routes) and unify UTC/KST handling instead of mixing `date.today()`.
  - Done: preloads in those services (query-count tests in `backend/tests/test_query_counts.py`); `offer_service.create` matches the anonymous ID over the pool's seeker IDs only, and the unused `talent_aliases` table was dropped (migration `0017`) instead of storing a mapping; every `*_id` path/query parameter is bounded to int32 (`Int32Path`/`Int32Query`, 422 outside); dates are KST (D104, `core/time.py`).
- [x] **2.6 JD analysis cache hit & Groq client resilience**
  - Check `job_requirement_analyses` cache by `source_sha256` before calling the LLM in `POST /api/jobs/{id}/analyze`.
  - Add `Retry-After` header handling, exponential backoff with jitter, and a circuit breaker in `ai/llm/client.py` (`GroqClient`).
  - Done: a saved analysis with the same `source_sha256` is reused without an LLM call (and does not count toward the daily limit); `ai/llm/client.py` honours `Retry-After`, backs off exponentially with jitter, and has a consecutive-failure circuit breaker.
- [x] **2.7 Remove private LiveKit SDK coupling & clean dead/PoC code**
  - Remove or wrap the private `_ParticipantAudioOutput` dependency in `interview_agent/voice.py` with automated disconnect-recovery coverage.
  - Decide and resolve dead/write-only paths: wire or remove `rubric_request()` / `parse_rubric()` (`ai/interview/llm.py`) and read or prune `job_requirement_analyses` cache (`jd_service.py`).
  - Archive `interview_poc/` to a separate repository/branch and extract `research_llm_demo.py` out of `backend/app/services/`.
  - Done: `_ParticipantAudioOutput` is still LiveKit's class, imported from `livekit.agents.voice` in one wrapper (`restore_direct_audio_output`) with tests for the audio-only fallback; `rubric_request()` / `parse_rubric()` were removed; `interview_poc/` is gone (D99).
  - Kept on purpose (Long, 2026-12-05): `research_llm_demo.py` stays in `backend/app/services/` with its routes and panel, as on `main`, so the research comparison keeps working; its hardcoded English panel text is open question Q44.
- [x] **2.8 Production containers, scheduled retention & CI security checks**
  - Switch `frontend/Dockerfile` to multi-stage build + Nginx/Caddy with CSP, HSTS, and gzip; run containers under a non-root `USER`.
  - Schedule `scripts/purge_interviews.py` via cron/periodic worker to enforce 30-day retention, enforce Anam concurrent session / duration caps, and add Docker build + `pip-audit` / `npm audit` to `.github/workflows/ci.yml`.
  - Done: the frontend image builds the app and serves it with Nginx (CSP, nosniff, Referrer-Policy, Permissions-Policy, gzip, upload and timeout limits matched to the backend); every image runs as a non-root user (model cache in the `hf-cache` volume); the Compose `retention` service runs `purge_interviews.py` every hour; CI runs `pip-audit` and `npm audit` (blocking) and builds the three images.
  - Note (2026-12-05): HSTS is added once there is an HTTPS deployment (the demo is local over plain HTTP, D7); Anam limits are decided in D106 (no overall cap).
- [x] **2.9 Complete core user workflows & client data lifecycle**
  - Add real cursor/offset pagination for jobs, interview history, and applicants.
  - Persist Saved Jobs in PostgreSQL instead of `localStorage`.
  - Add auto-polling or SSE for `pending` evaluations instead of manual Refresh.
  - Add forgot-password and email-verification flows, plus client-side caching and request cancellation (`AbortController` / TanStack Query).
  - Done: paging for the public job list (filters moved to the server), applicants (`limit`/`offset` after ranking) and interview history ("Load more"); saved jobs of signed-in seekers in `saved_jobs` (migration `0018`, D108); pending evaluations reload every 5 s while the tab is visible, for at most 10 minutes; `useApi` aborts superseded requests and keeps an in-memory cache (no TanStack Query).
  - Deferred (D107): forgot password and email verification wait until the service has a domain on the internet. Log in with Google (D107) is next.

---

## Stage 3 — 10/10 Production-Grade

Scope: browser-hardened auth, maintainable frontend architecture with automated E2E coverage, and full AI observability & regression benchmarking.

- [x] **3.1 Hardened cookie auth, token revocation & strict origin/URL checks**
  - Move JWT from `sessionStorage` to `HttpOnly; Secure; SameSite` cookies with refresh tokens and revocation (`token_version` / blocklist) on logout and password change.
  - Configure strict `CORSMiddleware` and validate `https?://` scheme on all external links rendered by the frontend.
  - Done: HttpOnly session cookies with 15-minute access tokens, refresh tokens and `token_version` revocation (D109, migration `0019`), strict CORS and Origin checks, external links through `safeUrl` (http/https only), Log in with Google linked to verified emails (D107, D110, migration `0020`); the CSP allows inline styles for the Google button only (D111).
- [x] **3.2 Frontend decomposition, CSS Modules & error/a11y hardening**
  - Split oversized pages (`JobEditor.tsx`, `Interviews.tsx`, `Cv.tsx`, `AppShell.tsx`) into domain hooks and smaller components; replace inline `style={{ ... }}` with consistent CSS Modules.
  - Add a root React `ErrorBoundary` and `errorElement` on the `/` route; fix remaining accessibility gaps (focus trap in `OriginalCvDrawer`, arrow-key navigation for tablists, clean up stray `<audio>` nodes on LiveKit track detach).
  - Done: `JobEditor`, `Interviews` and `Cv` became folders with a domain hook and subcomponents, `AppShell` was split into sidebar, menus and hooks; inline styles moved to CSS Modules (only data-driven widths and colours stay inline). Root `ErrorBoundary`, arrow/Home/End keys on every tablist, focus traps for the original-CV and mobile drawers, LiveKit audio elements removed on detach. Checked against local screenshot baselines and browser flows.
- [x] **3.3 Frontend tooling & full E2E pipeline in CI**
  - Add ESLint + Prettier, Vitest + React Testing Library component coverage, and Playwright E2E flows (`login -> CV upload -> apply -> scoring -> interview`) executed in `.github/workflows/ci.yml`.
  - Done: ESLint + Prettier, Vitest + React Testing Library, and the Playwright main flow (sign-up → CV upload → apply → scoring → practice interview) as CI jobs.
- [x] **3.4 AI observability & automated offline quality evaluation**
  - Add standardized PII-free AI telemetry logs (latency, input/output tokens, estimated cost, rules fallback rate, dropped-quote rate per feature/model).
  - Build an automated offline AI evaluation suite to benchmark scoring and quote accuracy across prompt (`v2 -> v3`) and model upgrades.
  - Done: `ai/llm/telemetry.py` logs `ai_call` / `ai_fallback` / `ai_quotes` lines with numbers and fixed names only; token prices from `LLM_INPUT_USD_PER_MTOK` / `LLM_OUTPUT_USD_PER_MTOK`. `scripts/run_eval.py` runs `data/eval/scoring_cases.json` through production scoring and compares reports with the baselines in `data/eval/baselines/`; real-model runs are allowed by D112. First results: rules agreement 0.85, `openai/gpt-oss-120b` 0.95. The two findings were decided as D113 (experience short of the requirement capped at 74) and D114 (one plain `project`/`other` instance is 50; no prompt v3), and the labels and baselines updated: rules 0.8667, LLM 0.9833 (2026-12-07). Run-to-run noise, measured over 4 LLM runs on the same cases (2026-12-07): agreement 0.9667–0.9833; 6 of the 13 LLM-scored criteria moved one level at least once, and 2 crossed the 75 bar, so a change of one criterion (±0.017 agreement) between two runs is noise. One CV (1383 input tokens) came back as invalid `cv_structure` output in 2 of 3 runs and fell back to rules.

---

## Stage Completion Log

- **2026-12-04 — Stage 1 completed:** Hardened `interview_agent` secret representation, shutdown cleanup, and controller concurrency; unified `clean_cv()` and `</>` tag escaping across all LLM call sites; removed hardcoded Compose secret defaults and added production fail-closed startup checks; moved `career_service` and `cv_review_service` off `FOR UPDATE` locks during LLM calls via `career_llm_leases` (migration `0015`); cached CV passage embeddings inside `ScoringContext`. Verified with the root `pytest` suite (doc-drift guards included) and the `interview_agent` test suite.
- **2026-12-05 — Stage 2 completed** (2.3 dropped; HSTS and the email flows deferred, see the notes above): worker queue and stored CV vectors (2.1, 2.2); DB quotas and rate limits (2.4); preloads, int32 ID bounds and KST dates (2.5); JD cache reuse and LLM retry/circuit breaker (2.6); LiveKit wrapper and dead-code cleanup (2.7); Nginx frontend with CSP, non-root images, hourly retention and CI audits (2.8); paging, server-side saved jobs, auto-refresh of pending evaluations, request abort and client cache (2.9). Migrations up to `0018`. Verified with the full root `pytest` suite on SQLite (all passing), the new migrations and tests on a disposable PostgreSQL, `npm run build`, and Compose runs in `AI_MODE=rules` checked in headless Chrome.
- **2026-12-06 — Stage 3 completed:** cookie sessions with revocation and Google login (3.1); frontend split into folders with hooks and CSS Modules, error boundary and keyboard/focus fixes (3.2); lint, format, unit tests and the Playwright main flow in CI (3.3); PII-free AI telemetry, token prices as config and the offline scoring evaluation with real-model baselines (3.4). Migrations up to `0020`. Verified with the full root `pytest` suite, `npm run build`, Vitest, the Playwright main flow on a disposable Compose stack in `AI_MODE=rules`, and one real-model evaluation run.
