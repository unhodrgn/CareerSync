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
- [x] **1.6 Release `FOR UPDATE` locks before LLM calls in `career_service.py` and `cv_review_service.py`**
  - Add `career_llm_leases` table (`backend/app/models/career.py`, migration `0015`) and `CAREER_LLM_LEASE_SECONDS`.
  - Refactor `career_service._serve` and `cv_review_service.review` to use short T1 (claim lease + quota check + commit) -> transaction-free LLM call -> short T3 (store result + delete lease), with `finally` lease release on failure.
- [x] **1.7 Cache CV chunk embeddings inside `ScoringContext`**
  - Support precomputed `chunk_vectors` in `ai/scoring/retrieval.py` (`retrieve`).
  - Cache CV chunks and passage vectors (raw and cleaned) in `ScoringContext` (`ai/scoring/scorers.py`) and pre-warm before `ThreadPoolExecutor` in `ai/scoring/fit.py`.

---

## Stage 2 — Scalability & Production Standardization (~9.3/10)

Scope: horizontal scaling readiness, durable workers, persistent vector storage, DB/Redis quotas & rate limits, SQL query optimization, container/ops hardening, and core UX completeness.

- [ ] **2.1 Durable evaluation queue & worker separation**
  - Replace FastAPI `BackgroundTasks` in `backend/app/services/evaluation_service.py` with a persistent queue (Redis + ARQ/Celery or PostgreSQL `SKIP LOCKED` dedicated worker) supporting parallel execution, crash recovery, and independent horizontal scaling.
- [ ] **2.2 Persistent CV chunk embeddings (`pgvector`)**
  - Persist `multilingual-e5-base` chunk vectors per `CvDocument` in PostgreSQL (`pgvector`) at upload time so scoring and retrieval reuse stored vectors instead of recomputing per criterion or evaluation.
- [ ] **2.3 Async LLM I/O & HTTP client non-blocking routes**
  - Migrate heavy LLM-calling routes/clients to async I/O (`httpx.AsyncClient`) to avoid saturating Starlette's 40-thread sync pool.
- [ ] **2.4 Move all in-memory quotas to DB/Redis & add abuse rate limits**
  - Move daily caps in `jd_service.py` and `verification_service.py` from process memory to DB/Redis; enforce quotas on `POST /api/cv` and `POST /api/jobs/{id}/analyze`.
  - Add IP/account rate limiting (Redis / reverse proxy) on `/api/auth/login`, `/api/auth/register`, `/api/users/me/password`, and `/api/jobs/poster-text` (OCR CPU protection).
- [ ] **2.5 Eliminate N+1 queries, full-pool scans & unify ID/timezone bounds**
  - Use `selectinload` and SQL-level filtering/joins in `talent_service.public_pool`, `application_service.ranked`, `recommendation_service.recommend`, and `offer_service.sent` / `mine`.
  - Remove O(N) full-pool scan in `offer_service.create` (store/index `anonymous_id` mapping per `(company_id, seeker_id)`).
  - Enforce signed 32-bit integer path bounds across all routers (not only interview routes) and unify UTC/KST handling instead of mixing `date.today()`.
- [ ] **2.6 JD analysis cache hit & Groq client resilience**
  - Check `job_requirement_analyses` cache by `source_sha256` before calling the LLM in `POST /api/jobs/{id}/analyze`.
  - Add `Retry-After` header handling, exponential backoff with jitter, and a circuit breaker in `ai/llm/client.py` (`GroqClient`).
- [ ] **2.7 Remove private LiveKit SDK coupling & clean dead/PoC code**
  - Remove or wrap the private `_ParticipantAudioOutput` dependency in `interview_agent/voice.py` with automated disconnect-recovery coverage.
  - Decide and resolve dead/write-only paths: wire or remove `rubric_request()` / `parse_rubric()` (`ai/interview/llm.py`) and read or prune `job_requirement_analyses` cache (`jd_service.py`).
  - Archive `interview_poc/` to a separate repository/branch and extract `research_llm_demo.py` out of `backend/app/services/`.
- [ ] **2.8 Production containers, scheduled retention & CI security checks**
  - Switch `frontend/Dockerfile` to multi-stage build + Nginx/Caddy with CSP, HSTS, and gzip; run containers under a non-root `USER`.
  - Schedule `scripts/purge_interviews.py` via cron/periodic worker to enforce 30-day retention, enforce Anam concurrent session / duration caps, and add Docker build + `pip-audit` / `npm audit` to `.github/workflows/ci.yml`.
  - Note (2026-12-05): HSTS is added once there is an HTTPS deployment (the demo is local over plain HTTP, D7); Anam limits are decided in D106 (no overall cap).
- [ ] **2.9 Complete core user workflows & client data lifecycle**
  - Add real cursor/offset pagination for jobs, interview history, and applicants.
  - Persist Saved Jobs in PostgreSQL instead of `localStorage`.
  - Add auto-polling or SSE for `pending` evaluations instead of manual Refresh.
  - Add forgot-password and email-verification flows, plus client-side caching and request cancellation (`AbortController` / TanStack Query).

---

## Stage 3 — 10/10 Production-Grade

Scope: browser-hardened auth, maintainable frontend architecture with automated E2E coverage, and full AI observability & regression benchmarking.

- [ ] **3.1 Hardened cookie auth, token revocation & strict origin/URL checks**
  - Move JWT from `sessionStorage` to `HttpOnly; Secure; SameSite` cookies with refresh tokens and revocation (`token_version` / blocklist) on logout and password change.
  - Configure strict `CORSMiddleware` and validate `https?://` scheme on all external links rendered by the frontend.
- [ ] **3.2 Frontend decomposition, CSS Modules & error/a11y hardening**
  - Split oversized pages (`JobEditor.tsx`, `Interviews.tsx`, `Cv.tsx`, `AppShell.tsx`) into domain hooks and smaller components; replace inline `style={{ ... }}` with consistent CSS Modules.
  - Add a root React `ErrorBoundary` and `errorElement` on the `/` route; fix remaining accessibility gaps (focus trap in `OriginalCvDrawer`, arrow-key navigation for tablists, clean up stray `<audio>` nodes on LiveKit track detach).
- [ ] **3.3 Frontend tooling & full E2E pipeline in CI**
  - Add ESLint + Prettier, Vitest + React Testing Library component coverage, and Playwright E2E flows (`login -> CV upload -> apply -> scoring -> interview`) executed in `.github/workflows/ci.yml`.
- [ ] **3.4 AI observability & automated offline quality evaluation**
  - Add standardized PII-free AI telemetry logs (latency, input/output tokens, estimated cost, rules fallback rate, dropped-quote rate per feature/model).
  - Build an automated offline AI evaluation suite to benchmark scoring and quote accuracy across prompt (`v2 -> v3`) and model upgrades.

---

## Stage Completion Log

- **2026-12-04 — Stage 1 completed:** Hardened `interview_agent` secret representation, shutdown cleanup, and controller concurrency; unified `clean_cv()` and `</>` tag escaping across all LLM call sites; removed hardcoded Compose secret defaults and added production fail-closed startup checks; moved `career_service` and `cv_review_service` off `FOR UPDATE` locks during LLM calls via `career_llm_leases` (migration `0015`); cached CV passage embeddings inside `ScoringContext`. Verified with the root `pytest` suite (doc-drift guards included) and the `interview_agent` test suite.
