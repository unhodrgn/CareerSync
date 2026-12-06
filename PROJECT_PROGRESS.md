# CareerSync — Project Progress Tracker

> **Mục đích:** Theo dõi các phase, milestone, task, kết quả kiểm thử, quyết định và blockers của dự án CareerSync.  
> **Last updated:** 04/12/2026 (KST)  
> **Repository:** `D:\dev\project\CareerSync`  
> **Branch (last reported):** `main` (after PR #46)  
> **Product:** CareerSync — Criteria-Based Hiring & Job Matching Platform

---

## 1. Project Overview

| Thông tin | Nội dung |
|---|---|
| Project | CareerSync |
| Product scope | Criteria-Based Hiring & Job Matching Platform |
| Frontend | React 19, TypeScript 6, Vite 8 |
| Backend | FastAPI 0.142 |
| Database | PostgreSQL 16 target; SQLite used for local tests |
| ORM / migrations | SQLAlchemy 2.1, Alembic |
| AI interview core | Rules engine + optional LLM integration + evidence-grounded feedback |
| Main feature tracks | Hiring/job matching, AI Practice Interview |
| Repository documentation | `PRODUCT.md`, `docs/DECISIONS.md`, `PROJECT_DOCUMENTATION.md` |

### Overall Progress

- [x] Product and architecture documentation baseline — see M0
- [x] AI Interview rules engine and lifecycle — M1
- [x] LLM turn integration and deterministic fallback — M2
- [x] CV privacy and architecture/serialization guards — M2.1 / M2.1.1
- [x] Evidence-grounded interview feedback — M3
- [x] Interview database and seeker API implementation, S1–S4.5 — M4 *(implemented and locally verified; verified on PostgreSQL: the migrations (D70), the 140 PostgreSQL-gated tests, the JSONB diagnostics and the concurrency tests (D77); not production-ready: Q24, Q35, Q39 and M5 are open)*
- [x] PostgreSQL test safety guards and N1–N9 test additions *(the guards are verified locally and ran in front of every PostgreSQL step; N1–N9 executed and passed on PostgreSQL in Tiers B and C, D77)*
- [x] Unicode surrogate input hardening *(locally verified; the PostgreSQL JSONB diagnostics ran on 21 and 22/11/2026: they found the Feedback and Plan gap, which D73 closes, and they pass)*
- [x] PostgreSQL migration QA (M0 reset and M1 restore) on the approved existing test database *(passed 21/11/2026 and accepted by Long; outcome recorded in D70; the database ends at revision `0012` with no data and no seed)*
- [x] PostgreSQL test tiers, JSONB diagnostics and concurrency verification against the same database *(§4A.5; Tiers A, B and C, the race repeats and the JSONB diagnostics passed on 21 and 22/11/2026 after the fixes of D73 to D75; the schema was restored and `alembic check` passed on 22/11/2026; outcome in D77)*
- [x] Q42 resolved *(the one index `uq_job_criteria_job_name` is filtered out of the comparison in `backend/migrations/env.py`; `alembic check` exits 0 at head; D76)*
- [x] M5 — realtime interview agent *(S0–S5 done; Linux lock frozen and live checklist C1–C8 closed on Compose; not production-ready: Q35 open)*
- [x] Full English conversion before M6 (D94 PR 2/3 & PR 3/3, D95) *(11 `v2` English prompts, English PII tokens, rules outputs, blocklists/resources, `interview_agent/` default `en` + spoken PII + `devclient/`, English `demo_cv.pdf` + `scripts/seed.py`, and synced docs; verified offline via `scripts/run_all_tests.py` + `frontend` build)*
- [ ] Anam Avatar integration on `interview_agent/` + `devclient/` with audio-only fallback (D90) *(implemented, offline tests + Compose Case 1 audio-only + Case 2 error fallback + Case 3 live Anam video/audio session 14 verified; pending user's visual lip-sync & live English voice check on `devclient/`)*
- [x] M6 — full frontend rebuild including AI Interview UI (D88, D96) *(implemented and locally verified offline)*
- [x] M6.1 — SaaS UI/UX standardization & Recruiter Overview API *(WCAG AAA emerald contrast `#06251c` on `#19c38d`, streamlined Company nav, mobile drawer focus trap & search toggle, `pts` + `Math.floor` seeker scores, 100% `en.ts`/`ko.ts` i18n parity, `React.lazy` code-splitting, 2-step `JobEditor` stepper, any-2 `ApplicantComparison`, `GET /api/companies/me/overview` eliminating dashboard N+1 fan-out, 0 CSS hardcoded hexes outside `tokens.css`, synced `DESIGN.md` & `.impeccable/design.json`; verified with Vite build, 16/16 Node unit tests, 93/93 doc/i18n/frontend guard tests, 5/5 Company API tests, and static + live Chrome runtime UI detector)*
- [x] M6.2 — User avatar persistence (`0013_user_avatar.py`) & Universal occupation-independent JD analysis (PR #40, `0014_job_requirement_analyses.py`) *(added `users.avatar_data_url`, `job_requirement_analyses` table, `ai/parsing/universal_jd.py`, `ai/prompts/v2/jd_universal.md`)*
- [x] M7 Audit Waves 1–4 — Contract, AI Rule 6, i18n & documentation sync (`D98`) *(fixed single-job `applicant_count`, interview status `'live'` & `before_id` cursor & TS types, `AppError` mappings, `AiCandidates` tab navigation, removed `SEEKER_ONLY` withdraw action from `CompanyProfile`, added `AI_NOTICE` to `CompanyOverviewOut` & `JobDetail` roadmap, fixed mojibake `쨌`→`·`, synced `RecommendedJobs` filters/sorts & Step 2 publish confirmation, fixed `universal_jd` `PROMPT_DIR` / duplicate unmapped warning / snapshot dedup, surfaced `limited`/`final`/`uncovered`/`notes`, localized remaining strings & `SourceImportPanel` M6 styling, synced `PROJECT_DOCUMENTATION.md`, `PROJECT_PROGRESS.md`, `CLAUDE.md`, and recorded `D98`)*
- [ ] Final integration, end-to-end testing and release readiness

### Latest Local Verification

**Latest full-suite result (30/11/2026, local, SQLite):** **3,764 passed, 152 skipped** (3,916 collected; 370.57 s; exit code 0). The 152 skips are the PostgreSQL-gated tests when `TEST_DATABASE_URL` is absent.

*(Historical baseline on 22/11/2026, local, SQLite: 3,525 passed, 140 skipped; 3,665 collected; 264.96 s; exit code 0.)*

| Test group | Result | Command, from the repository root, and scope |
|---|---:|---|
| Full suite | 3,525 passed, 140 skipped | `pytest`. The 140 skips are the PostgreSQL-gated tests, which skip without a PostgreSQL URL. |
| Dedicated surrogate tests | 127 passed | `backend/tests/test_interview_surrogate.py`: SQLite service-boundary tests. |
| Tests of the D73 and D74 fixes | 59 passed | `backend/tests/test_interview_surrogate_model_text.py` and `backend/tests/test_cv_upload_nul.py`. |
| Test database safety guards | 283 passed | `backend/tests/test_db_safety.py`: guard logic and CLI checks; they do not show PostgreSQL behavior by themselves. |
| Architecture tests | 340 passed | The four files `ai/tests/test_interview_backend_boundary.py`, `test_interview_cv_boundary.py`, `test_interview_model_boundary.py` and `test_interview_transcript_boundary.py`. |
| Documentation tests | 44 passed | `backend/tests/docs`. |

Every row above ran on 22/11/2026 from the repository root with `CAREERSYNC_DOTENV=0` and `AI_MODE=rules`, and with `TEST_DATABASE_URL`, `TEST_DATABASE_EXPECTED_NAME`, `TEST_DATABASE_CONFIRM_DESTRUCTIVE` and `DATABASE_URL` removed from the command, so **these local rows made no PostgreSQL connection**. The gated tests skip in them, and the skips prove nothing about PostgreSQL.

**Verified on PostgreSQL (separate evidence; never merged into the local rows).** Run against `careersync_db` on 21 and 22/11/2026 (§4A.5, D77), each step with every collected test passing and none skipped:

| PostgreSQL step | Result | Time |
|---|---:|---:|
| Tier A, 12 files (S1, second run, before D75) | 194 passed | 156.67 s |
| Race set, five consecutive runs (S2, before D75) | 105 passed in each of 5 runs | 84.10 to 105.52 s per run |
| JSONB surrogate diagnostics (S3, second run) | 16 passed (18 deselected by `-k`) | 13.64 s |
| Tier B, the interview files (S4, second run) | 1,488 passed | 1,081.23 s |
| Tier C, the whole suite (S5) | 3,665 passed | 1,401.33 s |
| Restore and `alembic check` (22/11/2026) | `0012 (head)`, 28 application tables, empty; `alembic check` exit code 0 | |

The PostgreSQL rows ran with the hashing embedder and the fake LLM (no model call, no real CV). The migration QA of 21/11/2026 (§4A.4, D70) is separate evidence for the migrations. Tier A and the race set are now collected as 203 and 114 (D75 added nine tests to the quota file after their runs); that is not a PostgreSQL result. This is not production readiness (Q24, Q35, Q39 open; M5 not started).

---

## 2. Phase 1 — Interview Architecture & Documentation (M0)

**Mục tiêu:** Chốt kiến trúc AI Interview, boundary giữa rules engine và LLM, lifecycle, privacy và các quyết định nền tảng.

- [x] Establish AI Interview architecture and module boundaries
- [x] Document the M0 baseline
- [x] Record decision set D51–D58
- [x] Record subsequent interview architecture decisions, including D63 and related guards
- [x] Keep `ai/interview/` core separate from the future realtime avatar/agent implementation
- [x] Keep model access behind the approved `compose()` / `ask()` flow

**Deliverables:**
- `PRODUCT.md`
- `DECISIONS.md`
- `PROJECT_DOCUMENTATION.md`
- `ai/interview/` architecture and related implementation documents

**Status:** Completed

---

## 3. Phase 2 — AI Interview Core (M1–M3)

**Mục tiêu:** Xây dựng interview logic có thể kiểm thử độc lập, có deterministic behavior và giới hạn rõ ràng khi sử dụng LLM.

### 3.1 M1 — Pure Rules Engine & Lifecycle

- [x] Implement pure interview rules engine
- [x] Implement interview lifecycle handling
- [x] Implement PII scrubbing / safe-text boundary
- [x] Keep the core rules path independent from real model calls
- [x] Add automated tests for deterministic behavior and lifecycle rules

**Status:** Completed — local tests pass.

### 3.2 M2 — LLM Turn Integration

- [x] Build `ModelInput` from `SafeText` through `compose()`
- [x] Route model requests through `ask()`
- [x] Add strict structured-output validation
- [x] Add deterministic fallback when the model path fails or returns invalid output
- [x] Keep normal test runs free from real model calls
- [x] Keep `ai/llm/client.py` as a sensitive boundary; do not modify without explicit review

**Status:** Completed — local tests pass.

### 3.3 M2.1 — CV Privacy Guard

- [x] Add CV privacy guard to the interview flow
- [x] Keep masked/safe text as the model-input boundary
- [x] Add tests for known PII patterns
- [x] Document the limitation of vocabulary-based masking

**Known limitation:** Vocabulary-based masking cannot guarantee removal of every possible PII form. Do not describe it as complete anonymization.

**Status:** Implemented and locally verified, with known limitations.

### 3.4 M2.1.1 — Architecture & Serialization Guards

- [x] Add architecture guards
- [x] Add serialization guards
- [x] Add regression tests for prohibited dependencies / unsafe serialization paths

**Status:** Completed — local architecture tests pass.

### 3.5 M3 — Evidence-Grounded Feedback

- [x] Implement feedback generation based on interview evidence
- [x] Require exact quote evidence for feedback claims
- [x] Restrict recommended resources to an allow-list
- [x] Exclude numeric scores, rankings and hiring verdicts
- [x] Add validation and fallback tests

**Status:** Completed — local tests pass.

---

## 4. Phase 3 — Interview Database & Seeker API (M4)

**Mục tiêu:** Persist interview sessions and turns, expose the seeker-facing API, and enforce transaction, quota, privacy and concurrency rules.

### 4.1 Database & API Implementation

- [x] Implement M4 database models and migration `0012`
- [x] Implement seeker consent endpoint — `GET /api/interview-consent`
- [x] Implement session creation — `POST /api/jobs/{job_id}/interview-sessions`
- [x] Implement session history — `GET /api/interview-sessions`
- [x] Implement session detail — `GET /api/interview-sessions/{session_id}`
- [x] Implement session end — `POST /api/interview-sessions/{session_id}/end`
- [x] Implement session deletion — `DELETE /api/interview-sessions/{session_id}`
- [x] Implement feedback get-or-create — `POST /api/interview-sessions/{session_id}/feedback`
- [x] Implement S1–S4.5 service and route stages
- [x] Implement validation/error sanitization for interview routes (D68)
- [x] Record the route/task staging clarification in D69

**Important API notes:**
- There is no separate `GET` feedback endpoint. The feedback `POST` is get-or-create.
- The End API does not insert the closing turn/agent event. That belongs to the future agent's `record_end` flow.
- Deleting a live session does not itself disconnect a future realtime agent. M5 must detect deletion/404 and stop or disconnect appropriately.

### 4.2 M4 Verification Before PostgreSQL QA

- [x] Verify M4 service and route behavior using local tests
- [x] Verify feedback lease behavior, retry limits and token fencing
- [x] Verify feedback generation occurs outside the transaction
- [x] Verify deletion during generation and lease-loss handling
- [x] Verify retention and logical read-hiding behavior through local tests
- [x] Verify API error sanitization and no-store behavior
- [x] Verify migrations against PostgreSQL *(21/11/2026, D70: upgrade to head, downgrade to `0011`, upgrade again; schema checked; one accepted cosmetic `alembic check` difference, Q42)*
- [x] Verify PostgreSQL JSONB behavior *(the diagnostics and the JSONB tests passed on PostgreSQL after D73; D77)*
- [x] Verify PostgreSQL row-lock and concurrency behavior *(the concurrency tests passed in Tiers A, B and C, and five consecutive runs of the race set passed before D75; the race set was not repeated five times on the code with D75; D77)*

**Earlier local baseline:** 3,088 passed, 57 skipped before Stage 1 guard and surrogate additions. This is historical; the latest full-suite result is recorded in Section 1.

**Status:** Implemented and locally verified; verified on PostgreSQL (migrations, D70; gated tests, JSONB and concurrency, D77). Not production-ready: Q35 and Q39 are open (Q24 closed, D115) and M5 is not started.

### 4.3 M4 Operational Rules and Known Limits

- [x] Session retention uses 30-day logical read hiding plus lazy purge
- [ ] Configure an external scheduler for physical retention purge *(outside the current implementation scope)*
- [ ] Implement realtime-agent reaction to session deletion in M5
- [x] Implement agent-owned closing-turn/event recording in M5 *(S2)*

---

## 4A. Phase 4 — PostgreSQL Safety Hardening & QA

**Mục tiêu:** Verify migrations, JSONB, database behavior and concurrency against the approved existing PostgreSQL test database without connecting to an unintended database.

### 4A.1 Stage 1 — Safety Guards and PostgreSQL-Gated Tests

- [x] W1 — accept only in-memory SQLite URLs for SQLite test mode; reject file-backed SQLite
- [x] W2 — verify `current_database()` against the explicit expected database name after connection
- [x] W3 — reject guarded libpq environment variables when present, including empty values
- [x] W5 — add `backend/tests/db_safety.py` preflight modes `--no-connect` and `--app`
- [x] Require explicit expected database name, port, loopback URL and exact destructive confirmation for approved existing-database mode
- [x] Preserve the existing `_pgtest` disposable-database mode
- [x] Call identity verification before the test fixture's `drop_all`
- [x] Add N1–N9 PostgreSQL-gated tests (80 tests)
- [x] Add safety guard regression tests

**Local verification:**
- `backend/tests/test_db_safety.py`: **283 passed**
- Full suite after Stage 1: **3,329 passed, 137 skipped**
- PostgreSQL-gated N1–N9 tests were added here and were later **run against PostgreSQL** (§4A.5: Tier B and Tier C passed, D77). The numbers above are those of the day Stage 1 ended.

**Status:** Completed locally; executed and passed on PostgreSQL (D77).

### 4A.2 Unicode Surrogate Hardening

- [x] Reject direct surrogate code points U+D800–U+DFFF at the interview ingest boundary
- [x] Return the existing 422 bad-turn error with the fixed text field indicator
- [x] Reject surrogate input before duplicate/gap lookup, guard update or database write
- [x] Preserve valid Unicode scalar values, including Vietnamese, Korean, CJK, emoji and ZWJ sequences
- [x] Accept valid JSON-escaped surrogate pairs after JSON decoding to a valid astral scalar
- [x] Add 127 dedicated SQLite tests using explicit `chr()` fixtures
- [x] Add PostgreSQL JSONB diagnostics for lone surrogate rejection and astral-character storage
- [x] Execute the JSONB diagnostics against PostgreSQL *(21/11/2026: two failed, which led to D73; after D73 they pass; D77)*

**Local verification:**
- Dedicated surrogate tests: **127 passed**
- Full suite: **3,456 passed, 140 skipped**

**Diagnostic outcome (21/11/2026, closed by D73):** the Feedback and Plan services checked only NUL. On PostgreSQL a lone surrogate in a model-written Feedback value reached the caller as a raw database error (two diagnostics failed), so the services now refuse a surrogate as they refuse a NUL (D73). The Anthropic client already refuses a surrogate escape as invalid JSON, so D73 is a guard at the service boundary and not a failure seen in production. The diagnostics pass on PostgreSQL after D73 (D77).

**Status:** Implemented, locally verified and verified on PostgreSQL (D73, D77).

### 4A.3 Stage 3 — Read-Only PostgreSQL Identity & Inventory

- [x] Configure the three required environment variables in the terminal that launches Claude Code *(as reported by Long; the read-only inventory below could not have run otherwise)*
- [x] Pass `python backend/tests/db_safety.py --no-connect` *(as reported by Long; its output was not re-examined in Stage 3.1)*
- [x] Verify exact database identity with `verify_identity()` *(`careersync_db`, user `postgres`; reported by Long)*
- [x] Verify PostgreSQL version is 16.x *(16.15)*
- [x] Verify transaction isolation and loopback connection *(read committed; host binding `127.0.0.1:5434`)*
- [x] Inspect current Alembic revision *(`0011`)*
- [x] Inventory existing tables *(25 application tables + `alembic_version`)* and compare against expected model tables *(source-side comparison done in Stage 3.1, no differences; accepted by Long on 21/11/2026)*
- [ ] Record row counts only; do not read row contents or PII *(waived, not done: Long confirmed that all data in the database are disposable test data, D71; no row counts were recorded)*
- [x] Check other active PostgreSQL sessions *(0 at inventory time)*
- [x] Stop and submit the read-only inventory for review *(reviewed and accepted by Long on 21/11/2026)*

**Verified read-only inventory (reported 21/11/2026; executed inside a `READ ONLY` transaction):**

| Item | Value |
|---|---|
| Compose project / file | `careersync` / `docker-compose.yml` |
| Container / image | `careersync-db-1` / `postgres:16` |
| Database / user | `careersync_db` / `postgres` |
| Docker volume | `careersync_pgdata` |
| Host binding | `127.0.0.1:5434` |
| Server version / isolation | PostgreSQL 16.15 / read committed |
| Alembic revision | `0011` |
| Tables | 25 application tables + `alembic_version` (revision `0011`) |
| Other active connections | 0 |

**Earlier attempt (20/11/2026): BLOCKED before connection** — `TEST_DATABASE_URL` was absent, `python backend/tests/db_safety.py --no-connect` exited with code `2`, and no connection was made. Superseded by the inventory above.

**Stage 3 status:** complete (21/11/2026). Identity, inventory and the Stage 3.1 reconciliation are accepted by Long; the only open item is the waived row count above. This is read-only evidence: nothing destructive had run at that point (M0 and M1 ran later: §4A.4).

### 4A.3a Stage 3.1 — Source–Database Reconciliation (review only)

Static review on 21/11/2026 with `CAREERSYNC_DOTENV=0` and `AI_MODE=rules`: no PostgreSQL or Docker connection, no pytest, no Alembic command, no DDL/DML, no source or migration change. `.env` and `.mcp.json` were not opened. Metadata and the Alembic graph were read from files (lazy engine, `ast` parsing, `ScriptDirectory`).

**Findings**

- `Base.metadata` has **28** tables. **25** are expected at revision `0011` and match the database inventory exactly (no missing, no extra table). The other **3** — `interview_sessions`, `interview_turns`, `interview_quota` — are introduced by migration `0012`; they are expected to be absent now.
- Alembic graph is linear: `0001 → 0002 → … → 0011 → 0012`. One base (`0001`), **one head (`0012`)**, no `branch_labels`, no `depends_on`. `0012` has `down_revision = "0011"`: it is the direct successor.
- `0012` creates 3 tables, 6 explicit indexes (one partial unique, `uq_interview_sessions_active`), 1 unique constraint, 10 check constraints and 5 foreign keys (all `ON DELETE CASCADE`), plus the implicit primary-key indexes and two serial sequences. It changes no existing table and adds no enum, extension or data. `downgrade()` drops the same objects in dependency order.
- Name-level drift: the 80 named indexes/constraints in the migrations equal the 80 in the models. Column-level drift across `0001`–`0011` could not be assessed statically, and no test executes migrations `0001`–`0011`; the first real check is `alembic check` at M1.
- `db` fixture: setup = identity check → `drop_all` → `create_all` (all 28 tables); teardown = `drop_all`. `alembic_version` is not in `Base.metadata`, so the fixture never touches it.

**M0 → M1 verdict:** valid, with conditions. After an M0 test completes, the fixture leaves no application tables (only a stale `alembic_version = 0011`), so `alembic stamp --purge base` and `alembic upgrade head` build from empty without colliding with `create_all`. If M0 teardown does not complete, `0001` fails on an existing table.

**Plan corrections (accepted by Long on 21/11/2026; all applied in §4A.4 and recorded in D71)**

1. The exact M0 test is named, with a check that it ran rather than skipped.
2. The M1 prerequisites are written out: `DATABASE_URL` equal to `TEST_DATABASE_URL`, `CAREERSYNC_DOTENV` set to `0`, `python backend/tests/db_safety.py --app` passing first, and Alembic run from `backend/`. Without `DATABASE_URL`, `config.py` falls back to `localhost:5432`, not the Compose port `5434`, and `env.py` has no identity check of its own.
3. "Do not use Docker" is replaced by the real rule: only the existing container and volume; never `docker compose up` for the whole project, because its `init` service runs `alembic upgrade head` and `scripts/seed.py`.
4. The wipe is confirmed: all data are disposable; no automatic backup; no automatic seed.
5. `alembic check` differences are triaged by a fixed rule, and the QA stage is not passed while one is unresolved.

**Status:** Stage 3.1 closed by Long's acceptance. The plan was final at that point and no database-changing operation had run or been authorized; M0 and M1 later ran under it (§4A.4, D70).

### 4A.4–4A.5 PostgreSQL migration QA and test tiers (runbook removed)

The runbook and the full record of the migration QA (21/11/2026) and the PostgreSQL test tiers, restore and `alembic check` (21 and 22/11/2026) were removed on 04/12/2026 in the doc cleanup of D99; they are in the Git history before that date. The outcome is recorded in D70, D73 to D77, the "Verified on PostgreSQL" table above and the progress log (§11).

---

## 5. Phase 5 — Realtime Interview Agent (M5)

**Mục tiêu:** Implement the realtime interview agent and connect it to the M4 session lifecycle.

- [x] Review and approve the M5 implementation plan *(approved by Long, 22/11/2026, with changes: D79, D80, D81, D82)*
- [ ] Implement the planned LiveKit realtime agent *(S4: the worker, the join route and a test page are implemented and tested offline; the worker ran live against LiveKit on 22/11/2026 (session 3) and on the Compose stack on 23/11/2026 (session 6); the live checks C6b to C6d and C8 are still pending, so it is not marked done)*
- [x] Connect the agent to the existing interview session API/services *(S1 and S2: the internal agent API and the runner, locally verified with the text driver; the LiveKit transport is S4)*
- [x] Implement agent-owned `record_end` behavior for closing turn/event persistence *(S2, locally verified; the voice worker reuses the runner)*
- [ ] Detect session deletion/404 and stop or disconnect the agent *(implemented: the controller polls the status about every 5 s, a 404 or an ended session stops it, the speech is interrupted by force and the room is deleted; tested offline against the real application; the live check C6b is pending)*
- [x] Ensure consent and session lifecycle rules are respected *(Q39 / D81 in S3; the join route's consent, ownership, status and join-time checks in S4; tested on SQLite, and the gated tests on PostgreSQL)*
- [x] Add tests for disconnect, deletion and end-of-session behavior *(offline, against the real application: deletion, the seeker's End, leaving, a closed transport, time, consent withdrawal; a real LiveKit disconnect is the live check C6c)*
- [x] Verify model/agent boundaries and avoid bypassing the approved `compose()` / `ask()` flow *(S2: `interview_agent/` is in the architecture scans; D80)*

**Status:** Completed (S0 to S5): the Linux lock is frozen and the live checklist C1 to C8 closed on the Compose stack on 25/11/2026 (§5.9). Not production-ready: Q35 is open (Q24 closed, D115). The plan (§5.1 to §5.8, removed on 04/12/2026) was approved by Long on 22/11/2026 with changes (D79, D80, D81; Q35 widened).

**Milestone order after M5 (Long, 23/11/2026).** (1) The Anam avatar on the interview agent, tested with the developer client (`interview_agent/devclient/`); then (2) M6, which is now a full rebuild of the frontend that includes the interview UI (§6). Neither is planned in detail yet: each gets its own plan, approved before work starts. This is an order, not a decision record: nothing about it is in `docs/DECISIONS.md` (D55 still calls the avatar optional).

### 5.9 Progress of the stages

| Stage | Status | What exists |
|---|---|---|
| S0 — decisions and pins | Done 22/11/2026 | D79 (pinning: `livekit-agents` 1.8.12, exact agent pins and a full lock), D80 (the M5 architecture as approved, including the 3-second configurable per-turn timeout and the display name in the context), D81 (Q39 resolved, option (c), to be implemented in S3), Q35 widened to every party that receives seeker data. `interview_agent/requirements.txt`, `requirements-dev.txt` and `requirements.lock.txt`, resolved in a new Python 3.12 virtual environment (`interview_agent\.venv`, git-ignored) |
| S1 — internal agent API | Done 22/11/2026; locally verified | `core/agent_auth.py` (shared secret of at least 32 characters, room name `HMAC-SHA256(secret, session id)`, constant-time comparisons, 401 before path and body validation, a wrong room is the 404 of an unknown session), `GET /api/internal/interview-sessions/{id}/context` and `POST …/events` (`api/v1/internal_interview.py`, `services/interview_agent_service.py`, `schemas/interview_internal.py`), `INTERVIEW_AGENT_SECRET` and `INTERVIEW_AGENT_SECRET_MIN_CHARS` in `core/config.py`, the no-store and D68 sanitizing path match extended to the internal paths. The ingestion service is unchanged |
| S2 — agent core and text driver | Done 22/11/2026; locally verified; first demo run | `interview_agent/`: `runner.py` (store then speak, one end event, stop on 404 and on the ended or not-active 409, a status check, abort with `agent_error` after a permanent refusal, sequence-gap repair), `backend_client.py` (retries with the same payload), `turn_model.py` (Groq through the LiveKit Groq plugin behind `ask`, only `system` and `user` sent, no retry, cancelled at the timeout), `config.py`, `rooms.py`, `text_cli.py`, `README.md`, offline tests. `scripts/run_all_tests.py` runs both suites. Architecture scans extended to `interview_agent/` |
| Before S3 (Long's instructions of 22/11/2026) | Done | **D82**: `backend/requirements.txt` pins `fastapi==0.142.4`, `starlette==1.7.0` and `pydantic==2.14.4`; the repository venv was reinstalled from it (`pip check` clean); the middleware guard failure is gone with its expected list unchanged. **Consent wording and the Q38 text**: drafted for Long's review, not applied (see the report of that day; nothing in `ko.ts`, `interview_consent_service.py`, `config.py` or `CLAUDE.md` has changed for them) |
| S3 — consent withdrawal (D81, Q39) | Done 22/11/2026; locally verified; PostgreSQL race test not run | `interview_service.abort_for_consent_withdrawal` (no commit; ends the seeker's `planning`, `created` and `live` sessions inside their time with the reason `consent_withdrawn`), called by `consent_service.withdraw_ai` in the same transaction (the new optional `now` is for tests); the import guard names that one use (`CONSENT_WITHDRAWAL_USE`). Agent: in `AI_MODE=llm` the runner reads the context right before every model call (one attempt, no retry delays): an ended session stops it, an active session without consent gets an aborted end (`session_closed`) and a stop, an unreadable context means the rules decide the turn; `check()` names `consent_withdrawn`. The ingestion is unchanged. Tests: `test_interview_consent_withdrawal.py` (18), six new runner tests, one agent client test, and `test_interview_consent_withdrawal_postgres.py` (5, gated) |
| After S3 (Long's instructions of 22/11/2026, second round) | Done | `CLAUDE.md` rule 2 names the Interview Agent's one Groq call and says that it covers LLM text-generation calls only (**D83**, Q38 closed; rules 3 and 8 unchanged). `create_session` answers 409 `AI_CONSENT_REQUIRED` (one shared `interview_service.consent_required_error`, the join route's error too) when a withdrawal ended the session while it was being planned; a seeker who consented again still gets `INTERVIEW_PLANNING_EXPIRED`. The gated tests ran on PostgreSQL (below). The consent drafts were restructured as asked (privacy text: no vendor; AI-analysis consent: Anthropic; per-session consent: all interview recipients) and are **not applied**; they wait for the providers to be confirmed live |
| S4 — voice, audio only | Done 22/11/2026; locally verified; **live checklist C1–C8 closed (25/11/2026)** (C1, C3, C4 passed in session 3; C2 variant, C5, C6a, C7 in session 6 with live Korean speech; C6a timing, C6b–C6d, C8 closed in sessions 8–11 via headless `livekit.rtc`; see §5.9 below) | Backend: `POST /api/interview-sessions/{id}/join` (`interview_join_service`: one room, microphone only, no data, 120 s at most and never past the join deadline, random identity, dispatches the agent with only the session id; 409 consent before status, 503 when unconfigured), the settings `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `INTERVIEW_AGENT_NAME`, `INTERVIEW_JOIN_TOKEN_TTL_SECONDS`, and `livekit-api==1.2.3` pinned. Agent: `voice.py` (a session **with no LLM**, masking in the speech-recognition node, `record=False`, audio only, not interruptible, forced interrupt on a stop), `controller.py` (opening, one answer at a time, silence, status poll, ending), `timing.py` (numbers-only report per session), `devclient/` (test page and a localhost server that never forwards `/api/internal/`), `text_cli --create-only`, and the live checklist in `interview_agent/README.md`. The three guards that name LiveKit in the backend were rewritten on purpose (only `livekit-api`, pinned, only in the join service, never logged) |
| S5 — Compose | Done 23/11/2026; **Phase 1 close-out done 25/11/2026**: `interview_agent/requirements.linux.lock.txt` (79 packages) frozen from container and installed with `--no-deps` + `pip check`; rebuilt `agent` image `(healthy)` with `registered worker`; sessions 6 and 8–11 passed on the stack (`llm` and `rules` modes) | `interview_agent/Dockerfile` (`requirements.linux.lock.txt` with `--no-deps`, `pip check`, `download-files` and a load check of the local models at build time, the worker's health endpoint as the healthcheck, `python -m interview_agent.voice start`); the `agent` service of `docker-compose.yml` (profile `voice`; `INTERVIEW_AGENT_BACKEND_URL=http://backend:8000`; the secret and `LIVEKIT_*` shared with the backend; `GROQ_API_KEY`; its mode is `INTERVIEW_AGENT_AI_MODE`, else `AI_MODE`; `INTERVIEW_AGENT_LLM_TIMEOUT_SECONDS`; no `model-cache` mount); the backend service now also gets the secret and `LIVEKIT_*` (without them the Compose backend answered 503 on join); `.dockerignore` leaves out `**/.venv` and `interview_agent/.runs`; `.env.example` (the voice variables, `DB_HOST=127.0.0.1`); `run-locally.md`, `run-with-docker.md`, `troubleshooting.md` (clock skew; `localhost` on Windows) and `interview_agent/README.md`; the guard `backend/tests/docs/test_compose_agent.py` (updated for `requirements.linux.lock.txt` + `--no-deps`, 17 passed), and the env guard now reads the agent's settings |

**Test results after S4 (22/11/2026, local, `python scripts/run_all_tests.py -q`: SQLite, `AI_MODE=rules`, database, secret and key variables removed; no model, Groq or LiveKit call).**

| Suite | Result |
|---|---|
| `ai/tests` (repository venv) | **1,498 passed**, none skipped (75 s; run on its own, and part of the next row) |
| `backend/tests` (repository venv) | **2,159 passed**, 147 skipped (the 140 earlier PostgreSQL-gated tests, the 2 of `test_interview_internal_postgres.py` and the 5 of `test_interview_consent_withdrawal_postgres.py`); the next row minus the row above |
| `ai/tests` and `backend/tests` together (`pytest` from the root; the first command of the script) | **3,657 passed, 147 skipped, 0 failed** (272 s) |
| Interview Agent (`interview_agent/tests`, agent venv; the second command of the script) | **116 passed** (30 s) |
| `backend/tests/docs` | 44 passed (inside the second row) |

**PostgreSQL (22/11/2026; approved by Long for this run).** Docker Desktop was not running and was started. The project's own container `careersync-db-1` (`careersync_db`, port 5434) came up with it and was **not used**. A throwaway container `careersync-pgtest-m5` (image `postgres:16`, PostgreSQL 16.15, `127.0.0.1:5441`, database `careersync_pgtest`, data in tmpfs, a random password kept out of every file of the repository) ran the 22 test files that mention `TEST_DATABASE_URL` (the safety guard `backend/tests/db_safety.py` passed first, in both modes). The same files on SQLite: 205 passed, 147 skipped, so the 147 skips of the full suite are all inside them. On PostgreSQL: **352 passed, 0 skipped, 0 failed** (143.6 s, before the S4 code; 155.0 s again after it): all 147 gated tests executed, the 140 earlier ones and the 7 of M5. No code or test was changed to make them pass. The race tests allow either order of two requests, so a pass shows that no interleaving that happened broke an invariant, not that both interleavings were seen.

Mutation checks (throwaway plugins outside the repository): with the abort turned into a no-op 9 of 18 backend tests fail; with the withdrawal committed before the sessions are ended the one-transaction test fails; with the agent's check always answering yes 3 runner tests fail; with the speech-recognition masking turned off the pipeline test fails.

**Text-driver demo (22/11/2026).** The backend ran under uvicorn on 127.0.0.1 against a scratch SQLite file with synthetic data (no `.env`, no PostgreSQL), in `AI_MODE=rules`, with a throwaway agent secret; the driver ran in the agent venv. Session 1: 10 scripted inputs (answers, a 25-second silence, "don't know") and `/quit`: 18 turns stored, the seeker's display name masked as `[이름]` in the stored answer, `aborted` with `candidate_left`, feedback (rules) final. Session 2: answers until the plan ended: `completed` with the closing line. No model call (rules mode).

**S3 demo over real HTTP (22/11/2026).** The backend ran on the pinned FastAPI against the same scratch SQLite file. A runner in the model mode (a counting fake model, not Groq) started a session and answered once (1 model call); the seeker then withdrew the consent through `DELETE /api/users/me/consent/ai`: the seeker's detail read `aborted` / `consent_withdrawn` with 3 turns stored; the next `answer()` stopped with `consent_withdrawn`, the model was not called again, and no turn was stored afterwards.

**S4 live run (22/11/2026, 16:27 UTC; session 3, `seeker2@demo.test`, `AI_MODE=llm`).** The first attempt crashed in every job before anything was spoken: the LiveKit Groq plugin was imported inside the job, off the main thread, and LiveKit registers a plugin only on the main thread. Fixed before this run: `turn_model.py` imports the plugin at the top and `voice.py` imports it when the worker starts; a setup failure now ends the job (`setup_failed`) and deletes the room so the seeker can join the same session again (D116). Results, from the timing report (`interview_agent/.runs`, numbers only) and Long's own assessment:

| Item | Result |
|---|---|
| Outcome | `completed`, 177 s, 10 candidate turns, 0 dropped turns, 0 speech failures, 0 nudges |
| C1 dispatch into a new room | **Passed.** The agent joined 0.24 s after the seeker; the first interviewer audio came 1.2 s after the opening line was handed to speech (`opening.say_to_first_audio_s` 1.218) |
| C3 Korean turn detection | **Passed.** `turn-detector-v1` from start to end, no fallback; `endpointing_s` about 2.4 s on eight turns and about 5.4 s on two (the 6.0 s maximum delay: the detector judged those answers incomplete); Long noticed no answer split or interrupted |
| C4 end-to-end latency | **Passed.** `gap_s` (last word to first sound) min 2.74, median 3.55, max 5.75 s; `processing_s` (Groq, engine, two posts) 0.5 to 1.3 s with a model call and about 0.05 s without; `tts_start_s` about 0.27 s. Long judged the wait acceptable and wants no change |
| Groq per-turn model | 6 calls, 6 `ok`, 0.50 to 1.25 s (3 s timeout). The other 4 turns (5, 7, 9, 10) are `skipped`: the rules decided alone and no model was asked (`prepare_turn` returns no request for an answer the rules classify as empty, too short, or a request to repeat or clarify, or one only about age, gender or military service) |
| Korean recognition | Good, by Long's assessment (`deepgram/nova-3` through LiveKit Inference) |
| C7 masking in the live path | **Not confirmed** in this run |
| C2, C5, C6a to C6d, C8 | **Pending.** They need more sessions, and seeker2's daily quota was used up; `seeker3@demo.test` is seeded for them (demo CV confirmed only) |

The report field `stt_delay_s` of this run (10 to 18 s) was wrong: the recognizer finalizes an answer before the voice activity detector declares the stop, so each final transcript was credited to the previous answer's record (the interviewer's line plus the next answer), and the last answer had none. Fixed after the run: the last final before the commit belongs to the answer, and the field is now `stt_final_after_stop_s` (negative when the transcript was final before the stop). The other fields were not affected. The defaults this run used are approved in D84.

**Not verified** (as of session 3; C2, C5, C6a and C7 ran later, in session 6, below). Of the voice stage: what happens when the room already exists (C2; LiveKit's documentation says the token's room settings are then ignored), the masking of spoken personal data in the live path (C7), the Groq timeout fallback live (C5), the stops by the seeker's End, a deletion, a closed tab and a consent withdrawal (C6a to C6d), a second session right after the first (C8), and the console mode. The synthesized Korean voice (the default `cartesia/sonic-3` voice is a sample voice with no Korean claim) was not assessed on its own; Long wanted no change after the run. Groq's share of `ok` over more sessions and its quality of analysis. Which companies actually process the audio behind LiveKit Inference (Q35). The exact wording and the facts of the consent drafts. Not changed: an answer spoken over the interviewer is not heard (the SDK does not deliver it; the controller drops one that arrives while it is busy).

**S5 — Compose (23/11/2026).** The table below is the static checks and the suites, done before anything ran in Docker; the build and the live run follow it ("Live run on the Compose stack").

| Check | Result |
|---|---|
| `docker compose config`, with a synthetic env file (no real `.env` read) | Valid with no voice variable set. Without a profile the services are `db`, `init`, `backend`, `frontend`; with `--profile voice` `agent` is added. The agent's `AI_MODE`: neither variable set gives `rules`; `AI_MODE=llm` alone gives `llm`; `INTERVIEW_AGENT_AI_MODE=llm` with `AI_MODE=rules` gives agent `llm` and backend `rules`; the reverse gives agent `rules` and backend `llm`; an empty `INTERVIEW_AGENT_AI_MODE` follows `AI_MODE`. The backend's `DB_HOST` stays `db` |
| The 79 packages of `requirements.lock.txt` on PyPI | Each has a Linux x86_64 cp312 wheel or a pure-Python wheel (aarch64 not checked) |
| Local models (agent venv) | `python -m livekit.agents download-files` exits 0 and finds nothing to download in livekit-agents 1.8.12 (Silero VAD ships in its wheel; the `v1-mini` fallback is inside `livekit-local-inference`); `silero.VAD.load()` and `EOT()` load. The Dockerfile repeats that load, so a missing model file fails the build |
| `python scripts/run_all_tests.py -q -rs` (after the follow-ups of Long's review) | backend and ai: **3,685 passed, 152 skipped, 0 failed**; agent: **120 passed**. Of the 152 skips, 147 need `TEST_DATABASE_URL` on PostgreSQL (as after S4) and 5 are probes of the body-limit guard that skip by design on the pinned FastAPI 0.142.4 (D82), which has no `max_body_size`; they came in with main's D78 guard, merged on 23/11, after the S4 count |
| `backend/tests/docs` | 63 passed |
| The tree guard | The untracked `graphify-out/` folder first failed `test_doc_tree.py::test_folder_tree_matches_the_files`. Fixed on Long's review: `graphify-out/` is in `.gitignore` and in the guard's `SKIP_DIRS` (the guard walks the files, not git, so the ignore alone is not enough), and not in the §8 tree |
| New tests | `backend/tests/docs/test_compose_agent.py` (17: the profile, the build, the network URL, the shared secret and `LIVEKIT_*`, no default value for a key, the mode variable, each service's own model key, the backend's OCR packages, the agent image's lock and model check, `.dockerignore`), two helper tests for the env guard, and `test_no_personal_data_reaches_the_llm_on_the_company_verification_path` (the recruiter's verification questions send the model only masked text; with the name unmasked in front of the module the test fails) |

**Not verified.** `aarch64` wheels and a Compose host other than this Windows machine were not checked. All live checklist items C1–C8 are now closed (`C1`, `C3`, `C4`, `C5`, `C7` with live Korean speech in sessions 3 and 6; `C2` variant in session 6; `C6a` timing, `C6b`–`C6d`, and `C8` on 25/11/2026 in sessions 8–11 via a headless `livekit.rtc` participant interrupting active TTS speech), and the Linux dependency lock is frozen and built.

**Follow-ups (closed 25/11/2026).** (1) `interview_agent/requirements.linux.lock.txt` (79 packages) frozen from the running `agent` container, installed in `interview_agent/Dockerfile` with `--no-deps` and `pip check`, `test_compose_agent.py` updated (`17 passed`), and `agent` rebuilt cleanly (`No broken requirements found.`, `(healthy)`, `registered worker`). (2) Sessions 8–11 closed `C6a` timing, `C6b`–`C6d`, `C8`, Compose `rules` mode, live backend `GroqClient` plan generation, and PostgreSQL feedback. (3) `INTERVIEW_AGENT_AI_MODE`, the lock approach, and `.env.example` DB host remain recorded in D86.

**Live run on the Compose stack (23/11/2026; session 6, which is session 1 of the four-session plan in `interview_agent/README.md`; `seeker3@demo.test`, the agent in `llm` with `INTERVIEW_AGENT_LLM_TIMEOUT_SECONDS` 0.2).** Results as reported by Long; only the figures below were reported.

| Check | Result |
|---|---|
| Build and stack (S5) | `docker compose --profile voice up --build -d` built both images (backend and agent); all services came up; the agent was `healthy` with `registered worker`. Session 6 ran on this stack (agent `llm`, backend `rules`) |
| C2 dispatch when the room exists | **Variant result; steps (4) and (5) were not done as written.** The worker was stopped when the seeker joined (the room was created, no agent). After the worker restarted, the agent joined **that same existing room 57.6 s after the seeker joined**, with no new tab: a pending dispatch was delivered when the worker registered |
| C5 Groq timeout falls back to the rules | **Passed.** 3 of 3 model calls ended `timeout` at 0.20 s; the interviewer answered every turn from the rules; `gap_s` 2.97 to 3.02 s |
| C6a the seeker's End stops the voice | **Passed functionally:** `aborted` with `seeker_ended`, log line `runner stopped: ended_elsewhere`. Seconds from the click to silence: not measured |
| C7 masking in the live path | The seeker's own name, phone number and email were masked. A third-party name was misrecognized (한도윤 heard as 한도율) and not masked; accepted as a recognizer limit, no change |

**Recognizer limit (known; no change now).** In Korean mode the recognizer drops Latin-script and loanword technical terms: "파이썬과 FastAPI로 REST API를 만들었고, PostgreSQL로 데이터를 관리했습니다" was stored as "과 로 를 만들었고 를 데이터를 관리했습니다". Two such sentences run offline through every masking and cleaning step a candidate line passes (`mask_spoken` in the STT node, the hook, the engine and the backend ingest; `strip_sensitive`, `cut_sensitive`, `for_model`; both `data/` blocklists) came out unchanged, so the loss is the recognizer's. A possible later option is keyword boosting, if LiveKit Inference supports it for the model in use (not checked).

**Phase 1 Compose close-out run (25/11/2026; sessions 8–11, driven by a headless `livekit.rtc` participant on real LiveKit Cloud rooms).** Note: sessions 8–11 interrupted active interviewer TTS audio headlessly (`livekit.rtc`) to measure cutoff timing and end states; `C3`, `C4`, `C5`, and `C7` passed with live Korean human speech in sessions 3 and 6.

| Item | Result |
|---|---|
| Linux lock & rebuild | `interview_agent/requirements.linux.lock.txt` (79 packages) frozen; `interview_agent/Dockerfile` switched to `--no-deps` + `pip check` (`No broken requirements found.`); `test_compose_agent.py`: `17 passed`; `careersync-agent-1` healthy and `registered worker` (`careersync-interviewer`) |
| Session 8 (`seeker3@demo.test`, backend & agent `AI_MODE=llm`, **C6a** + Groq plan) | Backend planned with `GroqClient` (`plan_method = llm:openai/gpt-oss-120b`); `join_to_agent_s = 0.782`, `join_to_first_audio_s = 3.36`, `say_to_first_audio_s = 1.983`; `POST /api/interview-sessions/8/end` mid-speech stopped TTS in `2.093 s` (`trigger_to_disconnect_s = 4.547`); `status = aborted`, `end_reason = seeker_ended`, 1 agent question turn. `POST /api/interview-sessions/8/feedback` returned `200`, `final = true`, `limited = false`, `reason = null`, `method = rules` |
| Session 9 (`seeker3@demo.test`, `AI_MODE=llm`, same worker without restart, **C8** + **C6b**) | Same worker joined immediately after session 8 on first attempt (`join_to_agent_s = 0.703`, `join_to_first_audio_s = 3.312`, `say_to_first_audio_s = 1.789`); `DELETE /api/interview-sessions/9` (`204`, post-delete `GET` `404`) stopped TTS in `1.937 s` (`trigger_to_disconnect_s = 4.64`); agent log recorded `runner stopped: gone` |
| Session 10 (`seeker3@demo.test`, `INTERVIEW_AGENT_AI_MODE=rules`, **C6c** + Compose `rules`) | Verified agent log `ai_mode=rules` and zero `turn analysis` calls; `join_to_agent_s = 1.375`, `join_to_first_audio_s = 3.906`, `say_to_first_audio_s = 1.778`; abrupt `room.disconnect()` mid-speech led to `aborted` / `candidate_left` on backend poll after `0.562 s` with 1 question turn only (no extra closing turn; `.runs` `speech_failures: 1` from mid-speech disconnect) |
| Session 11 (`seeker@demo.test`, `INTERVIEW_AGENT_AI_MODE=llm`, **C6d**) | `join_to_agent_s = 1.296`, `join_to_first_audio_s = 3.5`, `say_to_first_audio_s = 1.622`; `DELETE /api/users/me/consent/ai` (`200`) stopped TTS in `2.359 s` (`trigger_to_disconnect_s = 4.812`); `aborted` / `consent_withdrawn`, 1 question turn; agent log recorded `runner stopped: consent_withdrawn` with zero `turn analysis` calls after withdrawal; consent restored via `POST /api/users/me/consent` |

### 5.1–5.8 M5 plan (removed)

The M5 plan (stack options, scope, architecture, required behaviours, files, stages, risks, dependencies; approved by Long on 22/11/2026 with changes, D79 to D82) was removed on 04/12/2026 in the doc cleanup of D99, because M5 is done; it is in the Git history before that date.

---

## 6. Phase 6 — AI Interview Frontend Integration (M6)

**Mục tiêu:** Integrate the interview experience into CareerSync's frontend after the backend/agent integration path is ready.

- [ ] Review and approve the M6 implementation plan
- [x] Connect the frontend to interview consent and session creation *(D96, `pages/seeker/Interviews.tsx`)*
- [x] Implement the interview session experience *(D96: LiveKit room with the optional Anam avatar)*
- [x] Implement session history and detail views *(D96)*
- [x] Implement session end and deletion flows *(D96)*
- [x] Integrate feedback display *(D96: the D63 rubric feedback view)*
- [ ] Handle loading, errors, expired sessions and unavailable agent states
- [ ] Add frontend tests and end-to-end coverage

**Scope note (Long, 23/11/2026).** M6 is now a full rebuild of the frontend that includes the interview UI, and it comes after the Anam avatar step (§5, milestone order). The items above are the interview part of that rebuild.

**Status:** Implemented and locally verified offline (D96, then M6.1 and M6.2, §1). Loading, error and expired-session states are not separately verified, and end-to-end tests do not exist yet (§7.3).

---

## 7. Phase 7 — Integration, System Testing & Bug Fixing

**Mục tiêu:** Validate the complete CareerSync platform after M5 live close-out, Anam Avatar (D90), and M6 full frontend rebuild (D88) are ready.

### 7.1 Functional Integration

- [ ] Verify AI Interview session creation and lifecycle through the real application flow
- [ ] Verify realtime agent connection, Anam avatar (with audio fallback), and disconnection
- [ ] Verify interview history, detail, deletion and feedback
- [ ] Verify integration with existing job and candidate workflows

### 7.2 Privacy, Security & Reliability

- [x] Resolve Q24 *(D115)*
- [ ] Resolve Q35 before production model use
- [x] Resolve Q39 *(closed 22/11/2026, D81)*
- [ ] Review authentication and authorization for every new route
- [ ] Verify sensitive data is not exposed in responses or logs
- [ ] Verify model failures and invalid outputs fail safely
- [ ] Verify concurrency and race conditions against PostgreSQL
- [ ] Verify retention and deletion behavior

### 7.3 Final Validation

- [ ] Run the complete backend test suite
- [ ] Run PostgreSQL integration and migration tests
- [ ] Run frontend tests
- [ ] Run end-to-end tests for key user and recruiter workflows
- [ ] Fix critical bugs
- [ ] Re-run regression tests
- [ ] Confirm clean startup and setup instructions

**Status:** Not Started as a complete platform-wide validation phase. Component-level local tests have passed as recorded above.

---

## 8. Phase 8 — Documentation & Release Readiness

**Mục tiêu:** Keep project documentation aligned with the actual implementation and prepare the platform for release.

### 8.1 Documentation

- [x] Maintain product and decision documentation baseline
- [x] Maintain technical architecture documentation baseline
- [x] Update PostgreSQL QA runbook after actual database QA *(22/11/2026: `PROJECT_DOCUMENTATION.md` §9, the `TEST_DATABASE_URL` row and the new "PostgreSQL test database" paragraph, and `docs/how-to/run-locally.md` §9)*
- [x] Add D70 after the PostgreSQL migration QA *(21/11/2026)*
- [x] Add D76 (Q42) and D77 (the tier outcome, the restore and `alembic check`) *(22/11/2026)*
- [x] Phase 0 doc/decision sync (D88–D92, Chatbot removed, PR #26/#29/#30 documented) *(25/11/2026)*
- [x] Doc audit and cleanup: three UI languages recorded, obsolete files removed, docs synced with the code *(04/12/2026, D99)*
- [ ] Synchronize M5/Anam/M6 implementation documentation after completion
- [ ] Record final test evidence and known limitations
- [ ] Verify setup instructions against a clean environment

### 8.2 Release Readiness

- [ ] Resolve production blockers Q24 and Q35 *(Q39 closed, D81; Q24 closed, D115)*
- [ ] Review environment variables and deployment configuration
- [ ] Verify no credentials, `.env` files or local secrets are included
- [ ] Review migrations and database restore procedure
- [ ] Verify monitoring, logging and operational retention requirements
- [ ] Complete final regression tests
- [ ] Approve production-readiness status explicitly

**Status:** In Progress — foundational documents exist; the PostgreSQL QA close-out is done, and unresolved decisions remain.

---

## 9. Current Project Status

| Phase / Track | Status | Notes |
|---|---|---|
| M0 — Architecture & documentation | Completed | Baseline docs and D51–D58 recorded. |
| M1 — Pure rules engine | Completed | Local tests pass. |
| M2 — LLM turn integration | Completed | Structured output and deterministic fallback. |
| M2.1 — CV privacy guard | Implemented and locally verified | Vocabulary-based masking has known limits. |
| M2.1.1 — Architecture/serialization guards | Completed | Local architecture tests pass. |
| M3 — Evidence-grounded feedback | Completed | Quote-grounded; no score/ranking/verdict. |
| M4 — Database and seeker API | Implemented, locally verified and verified on PostgreSQL; not production-ready | S1–S4.5 implemented; migration QA passed (D70); the gated tests, the JSONB diagnostics and the concurrency tests passed on PostgreSQL (D77). Q24, Q35, Q39 and M5 are open. |
| PostgreSQL safety hardening | Completed; exercised on PostgreSQL | W1/W2/W3/W5 and 80 N1–N9 tests added; the guards ran in front of every PostgreSQL step and the N1–N9 tests passed on PostgreSQL (D77). |
| PostgreSQL QA | Passed: migration QA (M0 + M1) 21/11/2026; test tiers, restore and `alembic check` 22/11/2026 | Tiers A, B and C passed after the fixes of D73 to D75 (outcome D77); the schema was restored, and `alembic check` exits 0 with the filter of D76. The database is at `0012` (28 application tables), no data, no seed. Scope in D71; procedures and results in §4A.4 and §4A.5. The close-out is complete (CO4, the docstrings of eight test files, done 22/11/2026). |
| M5 — Realtime agent | Implemented, locally verified, and live-verified on Compose (not production-ready: Q35 open) | Internal agent API, the agent core, consent withdrawal (D81), join token route, and LiveKit voice worker/controller/`devclient/` exist; the 147 gated tests (the 7 of M5 included) passed on PostgreSQL; Compose `agent` image uses frozen `requirements.linux.lock.txt` (`--no-deps` + `pip check`); live checklist C1–C8 closed across sessions 3, 6 (live Korean speech), and 8–11 (25/11/2026, headless `livekit.rtc` on Compose). |
| Anam Avatar (D90) | Implemented, locally verified, and live-verified on Compose (`Case 1`–`3` headless; visual lip-sync check on `devclient/` pending) | `livekit-plugins-anam==1.8.12` wired in `voice.py`, `config.py`, `timing.py`, Compose, and `devclient/` (avatar video + local-only muted camera preview + `setTrackSubscriptionPermissions`); rebuilds a fresh `AgentSession` on failure/timeout; verified in offline tests and live Compose sessions 12 (`INTERVIEW_AGENT_AVATAR=off`), 13 (`APIStatusError` 401 -> `avatar=audio_only`), and 14 (live Anam `avatar=anam`, `start_to_join_s=1.301`, `409` video frames, synchronized audio playback, `1.312 s` cutoff on `/end`). Default speech language switched to `en` per D95 (`devclient/` and `interview_agent` offline tests updated). Live English voice + human visual lip-sync check on `devclient/` remains optional before M6. |
| Pre-M6 English completion (D95) | Implemented, doc-synced, and offline-verified | `before_m6` Batches 1–4 complete: `ai/prompts/v2/` (`PROMPT_VERSION` = `v2`), English PII tokens/rules/blocklists/resources, English `interview_agent` (`en` default) + `devclient/`, English `data/demo/demo_cv.pdf` + `scripts/seed.py`, D95 + doc sync. Full offline `run_all_tests.py` + `frontend` build passed. |
| M6 — Frontend rebuild & interview UI | Implemented and locally verified offline | Full frontend rebuild including the interview UI (D88, D96); shell and motion amended by D98. |
| M6.1 / M6.2 — UI standardization, recruiter overview, avatar, universal JD analysis | Implemented and locally verified offline | Migrations `0013` and `0014` (PR #40, PR #41); see §1. |
| M7 — Audit waves 1–4 | Completed (30/11/2026) | Contract, AI rule 6, i18n and documentation fixes (D98). |
| UI languages (D99) | Implemented | English (default), Korean and Vietnamese with a runtime switch (PR #46); doc cleanup 04/12/2026. |
| Platform integration/release | Not Started | Depends on the end-to-end validation of §7, the pending Anam visual check (D90) and open legal/matching decisions (Q14, Q35). |

### Current Blocking Issue

**No technical blocker.** The migration QA (M0 + M1) passed on 21/11/2026 (D70). The PostgreSQL test tiers passed, the schema was restored and `alembic check` exits 0 (22/11/2026; D76, D77). The documentation guards run clean: Q41 is closed by D72, which exempts this tracker from three of them. M5 live checks (C1–C8) and the Linux dependency lock closed on 25/11/2026; Anam Avatar implementation + audio-only fallback (D90) is verified offline and on Compose (sessions 12–13); what remains before M6/release is the visual Case 3 Anam check on `devclient/`, the M6 frontend rebuild (D88), and open legal/matching decisions (Q14, Q35).

### Next Priority

1. Phase 2 Case 3: user visual Anam Avatar lip-sync verification on `interview_agent/devclient/` with real Anam credentials.
2. Phase 7 (§7): platform integration and end-to-end testing. Q14 and Q35 remain open before production use.

### Open Items and Decisions

| Item | Status | Handling |
|---|---|---|
| Q24 | Closed (D115) | Every model input is built from `clean_cv`; the stored masked text keeps the lines. |
| Q35 — processor disclosure / consent | Open — production blocker | Per D52 and Q35, PII-masked text goes to Groq (the Interview Agent's per-turn analysis), and the candidate's raw voice goes to LiveKit Inference for speech recognition and, with the turn detector pinned to `v1` in the PoC, for turn detection. Masking is best effort (D39, D53). Whether these processors need the same legal check as Q29, and a notice that names them to the candidate, is open. Current consent wording does not name the processors (D65). Resolve before production use; do not call current consent legal approval. |
| Q39 — consent withdrawal during a live session | Closed 22/11/2026 (D81) | Option (c): withdrawing the AI consent ends the seeker's active sessions (`consent_withdrawn`), and the agent checks the context before each model call. Implemented in M5 stage S3 and locally verified; the PostgreSQL race test has not been run. |
| Q41 — tracker vs doc-drift guards | Closed 21/11/2026 (D72) | Long excluded this tracker from the English-only, hand-typed-test-count and referenced-ID guards: it is a working tracker, not a source of decisions. One named entry, `TRACKER` in `backend/tests/docs/markdown.py`, applied by those three tests only; every other guard, the folder-tree guard included, still reads it. The tracker's own text is not changed by this. |
| Q42 — `alembic check` false positive on `uq_job_criteria_job_name` | Closed 22/11/2026 (D76) | Cosmetic: PostgreSQL stores `lower(TRIM(BOTH FROM name))`; the model and migration `0002` write `lower(trim(name))`. Long decided (21/11/2026) to filter that one index name out of the comparison in `backend/migrations/env.py` and keep the model expression (SQLite cannot parse the `TRIM(BOTH FROM ...)` form). Applied on 22/11/2026; `alembic check` exits 0 at head and a comparison without `env.py` still shows exactly that pair. The Q42 row was removed from `docs/DECISIONS.md` §3. Limit: a real change to that index is hidden from autogenerate too, so review it by hand. |
| D76 | Recorded 22/11/2026 | The Q42 decision and its implementation (the `include_object` filter, its scope and limit, the `alembic check` result). |
| D77 | Recorded 22/11/2026 | The outcome of the PostgreSQL test tiers, the restore and `alembic check`: the eleven failures with their classes (eight test-only fixes, D73, D75), the passing runs, the JSONB result, the restore, the end state, and what is not covered. D73 to D75 hold the three product fixes. |
| D71 | Recorded 21/11/2026 | Scope of the PostgreSQL QA reset: all data in `careersync_db` disposable, no automatic seed, no automatic backup, existing container and volume only. It is a scope record, not an approval of M0. |
| D70 | Recorded 21/11/2026 | Outcome of the PostgreSQL migration QA (M0 + M1): the results, the eleven-difference comparison at `0011`, the accepted `uq_job_criteria_job_name` drift with the `pg_get_indexdef` evidence, and the end state `0012` with no data and no seed. It does not cover the guard mode, W1/W3/W5, the `_pgtest` documentation discrepancy or the PostgreSQL test tiers, which the earlier plan listed for D70. |
| Feedback/Plan surrogate behavior in PostgreSQL JSONB | Closed (D73) | The diagnostics found it on PostgreSQL (two failed); D73 refuses a surrogate like a NUL at the feedback, the question bank and the sealing of a plan; the diagnostics and the service-level Plan test pass on PostgreSQL (D77). A guard at the service boundary: the Anthropic client already refuses a surrogate escape as invalid JSON. |
| Physical retention purge | Not configured | 30-day logical read hiding and lazy purge exist; physical purge requires an external scheduler. |
| M5 deletion handling | Implemented (S2, S4) and live-verified (session 9, C6b) | The runner and the controller stop on a 404 and on the status poll (about every 5 s), interrupt speech by force and delete the room; verified offline and in live session 9 (`1.937 s` to silence after `DELETE` 204, post-delete `GET` 404, agent log `runner stopped: gone`). |
| M5 closing event | Implemented (S2) | The runner's end event carries the closing line (`ended`) or none (`aborted`); locally verified. |
| Phase 0 decisions & P0 fixes | Completed (25/11/2026) | D88–D92 recorded, `GroqClient` (`LLM_PROVIDER=groq`) added, Compose & `.env.example` defaulted to `AI_MODE=llm`, PR #29/#30 20/day limits & 10 P0 fixes applied, Chatbot removed. |

---

## 10. Git & Change-Control Status

**Last reported Git state — refresh before acting:**

- Branch: `main` (after PR #46, 04/12/2026).
- Uncommitted working-tree changes: the doc cleanup of 04/12/2026 (D99: deleted `interview_poc/`, `ai/prompts/v1/`, `docs/archive/` and the Korean thesis page; docs, doc guards and allowlist synced). Refresh `git status` before acting.
- `.mcp.json` / `.env` / `.claude` stay untracked or excluded; never read, stage or commit secrets/DB config.

Before creating a commit:

- [ ] Refresh `git status`
- [ ] Review the complete diff
- [ ] Verify no credentials, `.env`, `.mcp.json` or local database configuration are staged
- [ ] Confirm the exact files to include
- [ ] Obtain the user's explicit instruction before staging/committing/pushing

**Rule:** Never commit, amend or push merely because an implementation batch or test suite completed.

---

## 11. Progress Update Log

Use this section to record major completed or blocked batches. Record actual outcomes, not planned work.

| Date (KST) | Update | Status / evidence |
|---|---|---|
| 20/11/2026 | M0–M3 AI Interview core | Implemented and locally verified. |
| 20/11/2026 | M4 S1–S4.5 database and seeker API | Implemented; local verification passed; PostgreSQL verification pending. |
| 20/11/2026 | PostgreSQL safety hardening W1/W2/W3/W5 and N1–N9 tests | 283 safety tests passed; full suite after Stage 1: 3,329 passed, 137 skipped. PostgreSQL-gated tests were not run against PostgreSQL. |
| 20/11/2026 | Unicode surrogate hardening | 127 dedicated tests passed; latest full suite: 3,456 passed, 140 skipped. PostgreSQL JSONB diagnostics pending. |
| 20/11/2026 | PostgreSQL Stage 3 preflight attempt | Blocked before connection: `TEST_DATABASE_URL` absent; exit code 2; no connection, read or write occurred. |
| 21/11/2026 | PostgreSQL Stage 3 read-only identity/inventory | Reported by Long: `careersync_db` on PostgreSQL 16.15 (`careersync-db-1`, `127.0.0.1:5434`), Alembic `0011`, 25 application tables, 0 other connections, inside a `READ ONLY` transaction. Stage 3 not marked complete. |
| 21/11/2026 | Stage 3.1 source–database reconciliation (static) | 28 model tables = 25 at `0011` (match the inventory) + 3 from `0012`; linear graph `0001→…→0012`, one head; 80/80 named indexes/constraints match. No DB, Docker, pytest, Alembic or DDL/DML used. Five plan corrections proposed, awaiting Long. |
| 21/11/2026 | Stage 3.1 accepted by Long; QA plan finalized; D71 recorded; Q41 opened | M0 smoke test chosen (`backend/tests/test_matching_models.py::test_seeker_preferences_store_recommendation_inputs`); environment, M0 to M1 sequence, Alembic check triage and readiness checklist written in §4A.4. Documentation only: no database, Docker, pytest or Alembic use. The repo's doc-guard functions were called directly on the two edited files: `docs/DECISIONS.md` clean; `PROJECT_PROGRESS.md` fails the guards named in Q41. |
| 21/11/2026 | PostgreSQL migration QA: M0 reset and M1 restore executed and passed; D70 written; Q42 opened | Preflight P1 to P6 passed. The one M0 smoke test passed with nothing skipped, and the post-check found no application table (`alembic_version` = `0011`). M1: `upgrade head` through `0012`, 28 application tables plus `alembic_version`, the three interview tables checked item by item, no data. The round trip through `0011` was clean. Comparison with the models: at `0011`, the three interview tables and six indexes as additions plus the `uq_job_criteria_job_name` pair; at head, only that pair, accepted by Long as cosmetic drift (Q42). Database left at `0012`, no seed, no backup. Procedure amended in §4A.4 (interpreter, VS Code `env` block, `compare_metadata` at `0011`). Not run: the PostgreSQL-gated test tiers. Documentation guards afterwards: four still fail (the three of Q41 and the folder-tree guard); D70 is no longer undefined. |
| 21/11/2026 | Documentation cleanup | `PROJECT_PROGRESS.md` added to the folder tree of `PROJECT_DOCUMENTATION.md` (the folder-tree guard now passes); the stale "not written yet" wording removed from Q41; the Q35 row aligned with D52 and Q35 (Groq and LiveKit Inference). Documentation guards afterwards: only the three of Q41 still fail (the ID guard on the Unicode-range reference, the language guard, the hand-typed counts); every other guard passes. |
| 21/11/2026 | Q41 decided and closed; D72 written | Long excluded this tracker from the English-only, hand-typed-test-count and referenced-ID guards. Implemented as one named entry (`TRACKER`, with a reason comment) in `backend/tests/docs/markdown.py`, passed as `skip` to `guarded_docs` by those three tests only, plus one helper test that pins the scope (the other guards and the link guard still read the tracker). The Q41 row was removed from `docs/DECISIONS.md` §3. Documentation guards afterwards: all pass; before, the three of Q41 failed. Full suite afterwards (SQLite, PostgreSQL-gated tests skipped): 3457 passed, 140 skipped, exit code 0. |
| 21/11/2026 | §4A.5 plan for the PostgreSQL test tiers written; Q42 decided | Planning only: nothing destructive ran, no pytest against PostgreSQL, no Alembic command that writes. Measured read-only with the database variables removed: Tier A is 12 files, 194 collected, 57 of them PostgreSQL-gated; the six Stage 1 files hold 83 gated tests (80 of N1 to N9 and 3 diagnostics); Tier B is 39 files, 1430 collected, 125 gated; the whole suite is 3597 collected, 140 gated, all in those 19 files. The plan sets the steps, the `env` block states (`DATABASE_URL` absent for pytest, present only for the restore), the proof that gated tests executed, stop conditions, the restore and `alembic check`, a recommendation for Tier C (yes), and the close-out. The Q42 filter for `backend/migrations/env.py` is drafted, not applied. Waiting for Long's approval. |
| 21/11/2026 and 22/11/2026 | PostgreSQL test tiers S1 to S5 run; eleven failures fixed in three groups; D73, D74 and D75 written | First series: Tier A 3 failed and the JSONB diagnostics 2 failed (stop conditions 2 and 3). Remediation: the `jsonb` key-order and NUL tests fixed (test only), D73 (a surrogate refused like a NUL in the feedback and the plan), D74 (the CV upload drops U+0000). Second series: S1 194 passed; S2 five of five runs of 105 clean; S3 16 passed; S4 first run 6 failed (five test assumptions and one race in the daily-quota claim); five test fixes and D75 (one retry in `claim`); S4 second run 1488 passed; S5 (Tier C) 3665 passed, none skipped. Details in §4A.5 and D77. |
| 22/11/2026 | Restore (go-3) and `alembic check`; Q42 change applied; close-out; D76 and D77 written | Guard `--app` passed; `alembic stamp --purge base` and `upgrade head` gave `0012 (head)`, one head, 28 application tables, all empty, the three interview tables as in D70. The Q42 filter was applied to `backend/migrations/env.py`: `alembic check` exit code 0; a comparison without `env.py` still showed exactly the `uq_job_criteria_job_name` pair. Runbook folded into `PROJECT_DOCUMENTATION.md` §9 and `docs/how-to/run-locally.md` §9; Q42 removed from `docs/DECISIONS.md` §3. Local after the edits (SQLite, database variables removed): full suite 3525 passed, 140 skipped; `backend/tests/docs` 44 passed. Not done: CO4. Waiting for Long to remove the `env` block. |
| 22/11/2026 | CO4 done: eight test docstrings updated; `env` block removed by Long | In `test_interview_jsonb_postgres`, `_retention_postgres`, `_planner_race_postgres`, `_ingest_more_postgres`, `_cascade_postgres`, `_migration_postgres`, `_nul_postgres` and `test_interview_create_concurrency`, the sentence that said the tests were written, not run, now says they ran and passed on PostgreSQL on 2026-11-22 (D77). Only those docstring sentences changed. Local SQLite run (database variables removed from the command): the eight files collect 95 tests, all 95 skipped (all PostgreSQL-gated), none failed; `backend/tests/docs` 44 passed. The full suite was not rerun for this docstring-only change; its last result stays 3525 passed, 140 skipped. A presence check found none of the QA variables set in the session (state D). |
| 26/11/2026 | 3-level AI Interview question depth (`1` 기초 / `2` 적용 / `3` 심화, D93) with static seeker choice | Implemented 3-depth question bank (`ai/career/interview.py`: `Question.depth`, `_LlmQuestion.depth` validator, 3-depth `_BY_CATEGORY` templates + `_TIPS_BY_DEPTH`, `MAX_BANK_QUESTIONS = 45`, `max_tokens = 8000`, `ai/prompts/v1/interview_questions.md`), kept `career_service.interview_questions` (D21 seeker text feature) on single-depth mode (`depths=(2,)`, `fill_missing=False`, `max_questions=10`, `single_depth=2`), added ordered depth selection & fallback in `build_plan(..., depth=2)` + `PlanItem.depth`/`InterviewPlan.depth` (`ai/interview/plan.py`, `types.py`, `validate.py`, `views.py`), strict `InterviewCreateIn.depth` + `SessionOut.depth`/`TopicOut.depth` stored only inside plan JSON (`backend/app/schemas/interview.py`, `services/interview_plan_service.py`, `services/interview_service.py`, `api/v1/interview_sessions.py`), optional `interview_agent` CLI/devclient pass-through (`text_cli.py`, `devclient/index.html`, `devclient/app.js`), unit/API/doc tests, D93, and doc updates. Full offline run (`python scripts/run_all_tests.py -q`, SQLite + `AI_MODE=rules`, `TEST_DATABASE_URL` unset): backend+AI **3,743 passed, 152 skipped, 0 failed** (152 skipped are PostgreSQL-gated tests when `TEST_DATABASE_URL` is absent); `interview_agent`: **126 passed, 0 skipped, 0 failed**; `backend/tests/docs`: **65 passed, 0 skipped, 0 failed** (re-run verified after updating this tracker). Not verified: real LLM depth output (`AI_MODE=llm`); PostgreSQL-gated tests against PostgreSQL. |
| 26/11/2026 | Phase 2 (Anam Avatar integration with audio-only fallback, D90 — implementation & Case 1–3 verification) | Added `livekit-plugins-anam==1.8.12` (`requirements.txt`, `requirements.linux.lock.txt` 80 packages, `requirements.lock.txt`), `INTERVIEW_AGENT_AVATAR` (default `auto`), `ANAM_API_KEY`, `ANAM_AVATAR_ID`, `INTERVIEW_AGENT_AVATAR_JOIN_TIMEOUT_SECONDS` (`config.py`), `SessionTiming.avatar` (`timing.py`), clean `AgentSession` rebuild fallback + `aclose()` + avatar-worker disconnect handling (`voice.py`), Compose/env wiring, and `devclient/` (`index.html`/`style.css`/`app.js`: avatar video stage, local-only muted camera preview, `setTrackSubscriptionPermissions` excluding `lk.publish_on_behalf`/`anam-avatar-agent`). Live Compose runs (`headless livekit.rtc`): Session 12 (`seeker3@demo.test`, Case 1, `INTERVIEW_AGENT_AVATAR=off` -> `avatar=audio_only`, `fallback_reason="disabled"`, `say_to_first_audio_s=1.867`), Session 13 (`seeker3@demo.test`, Case 2, `INTERVIEW_AGENT_AVATAR=on` + invalid test key -> `APIStatusError` status 401 caught, clean rebuild -> `avatar=audio_only`, `fallback_reason="avatar_APIStatusError"`, `say_to_first_audio_s=1.689`), Session 14 (`seeker2@demo.test`, Case 3, `.env` live Anam keys -> `avatar=anam`, `avatar_identity="anam-avatar-agent"`, `start_to_join_s=1.301`, `join_to_avatar_s=2.156`, `join_to_first_video_s=2.953`, `409` video frames, `join_to_first_audio_s=4.688`, `say_to_first_audio_s=2.074`, `trigger_to_last_audio_s=1.312`, `/end` -> `aborted / seeker_ended`). Full suite (`scripts/run_all_tests.py -q`, SQLite + `rules`): backend and AI 3,717 passed, 152 skipped, 0 failed; `interview_agent`: 125 passed; `backend/tests/docs`: 65 passed. Pending: user visual lip-sync inspection on `devclient/`. |
| 25/11/2026 | Phase 1 (M5 close-out): `interview_agent/requirements.linux.lock.txt` frozen (79 packages, `--no-deps` + `pip check`); Compose live checks C6a timing, C6b–C6d, C8, Compose `rules` mode, live `GroqClient` plan generation, and PostgreSQL feedback closed (sessions 8–11, headless `livekit.rtc`) | `agent` image rebuilt clean (`healthy`, `registered worker`); session 8 (C6a: `2.093 s` to silence after `/end`, `seeker_ended`; feedback 200 `rules`), session 9 (C8 first-attempt join `0.703 s`; C6b `1.937 s` to silence after `DELETE`, `runner stopped: gone`), session 10 (`rules` mode zero `turn analysis`, C6c disconnect -> `candidate_left` after `0.562 s`), session 11 (C6d `2.359 s` to silence after consent withdrawal, `runner stopped: consent_withdrawn`, consent restored). Full suite (`scripts/run_all_tests.py -q`, SQLite + `rules`): backend and AI 3,715 passed, 152 skipped, 0 failed; `interview_agent`: 120 passed; `backend/tests/docs`: 63 passed. |
| 22/11/2026 | M5 plan written (§5.1 to §5.8), planning only | Compared (A) LiveKit voice and (B) text-first; recommended (B) then (A) in one milestone, six stages S0 to S5, first demo at S2 (text, no keys). Q39 options with a recommendation; ten open questions. No code, test or other document changed; no model, Groq or LiveKit call. Waiting for Long's approval. |
| 22/11/2026 | D83 (Q38 closed, `CLAUDE.md` rule 2); consent error for a withdrawal during planning; the gated tests on PostgreSQL; S4 implemented (voice, audio only); consent drafts restructured, not applied | Full runs: backend and AI 3,657 passed, 147 skipped, 0 failed; agent 116 passed. PostgreSQL (a throwaway Docker container, approved): 352 passed, 0 skipped, twice, no code changed for it. The voice worker was NOT run against LiveKit: the live checklist is in `interview_agent/README.md`. |
| 22/11/2026 | D82 (web framework pinned); S3 implemented (D81, Q39); consent drafts and Q38 text prepared for review | Venv reinstalled from the pinned file; full runs: backend and AI 3,613 passed, 147 skipped, 0 failed; agent 36 passed. S3 demo over real HTTP (a counting fake model, not Groq). Consent wording and CLAUDE.md rule 2 NOT applied. PostgreSQL-gated tests (7 of M5) not run. |
| 22/11/2026 | M5 plan approved with changes; S0, S1 and S2 implemented; D79, D80, D81 written, Q35 widened, Q39 closed | Full run (`scripts/run_all_tests.py`, SQLite, rules): backend and AI 3,588 passed, 1 failed, 142 skipped; agent 35 passed. The failure is the middleware-stack guard, tripped by FastAPI 0.165 installed in the repository venv before this work (§5.9). Text-driver demo against a local backend on a scratch SQLite file: one session `aborted` (`candidate_left`), one `completed`. PostgreSQL-gated tests and a real Groq call not run. |
| 26/11/2026 | English product language, PR 1 of 3 (UI, backend user-facing text, data labels; D94) | `frontend/src/i18n/en.ts` (every `ko.ts` key, plus 20 new keys for text moved out of `SourceImportPanel`, `ApplicantDetail` and `CriteriaSuggestions`), `DEFAULT_LOCALE` `en` with English fallback, `<html lang="en">`, `en-US` dates and numbers; backend messages, `AI_NOTICE`, interview consent text and OpenAPI descriptions in English; importance `core`/`important`/`general` and bands `very_good`/`good`/`reference` in the API, the interview plan and the feedback prompt label list; `CONSENT_VERSION` and `INTERVIEW_CONSENT_VERSION` `2026-11-26` (interview consent digest re-pinned); doc guard `test_doc_constants` gained a `constant_history` allowlist for the two old versions quoted in D16 and D65. No legacy mapping: local databases are reset (`docs/how-to/run-locally.md`, Compose reset row). Full run (`scripts/run_all_tests.py -q`, SQLite, rules): backend and AI 3,747 passed, 152 skipped, 0 failed; agent 126 passed; `npm run build` passed. Not verified: the UI in a browser, a Compose reset, `llm` mode. AI output text, prompts, blocklists and the voice interview are PR 2 and PR 3. |
| 27/11/2026 | Full English AI/voice/seed conversion before M6 (D94 PR 2/3 & PR 3/3, English demo seed; D95) | Completed all 4 Batches on `before_m6`: created 11 English prompts in `ai/prompts/v2/` (`PROMPT_VERSION` = `v2`, `v1/` kept), English PII tokens (`[NAME]`, `[EMAIL]`, `[PHONE]`, `[ADDRESS]`, `[DOB]`, `[URL]`, `[RRN]`), degree outputs, rules outputs/reasons/templates (`MAX_KEYWORDS = 18` for bilingual rubric cues), `data/blocklist.yaml`, `data/interview_blocklist.yaml` (`2026.11.1`), `data/learning_resources.yaml`, `frontend/src/components/seeker/JdText.tsx` headings; switched `interview_agent` default to `en` (`INTERVIEW_AGENT_LANGUAGE`), English `GREETING`, English spoken PII patterns (`ai/interview/spoken_pii.py`), English `devclient/` UI and `text_cli.py`; regenerated English `data/demo/demo_cv.pdf` (`scripts/make_demo_cv.py` using `"helv"`, `Doyun Han`, `B.S. in Computer Science`, `OCJP`) and `scripts/seed.py` (`NextCode`, `CloudLab`, `locations=["Seoul"]`, preserving the 5 demo emails and `demo1234`); recorded D95 and synced docs. Full run (`scripts/run_all_tests.py -q --tb=short` with `CAREERSYNC_DOTENV=0`, `AI_MODE=rules`, `HF_HUB_OFFLINE=1`): backend and AI **3,757 passed, 152 skipped** in 481.87 s (skipped = PostgreSQL-gated tests without `TEST_DATABASE_URL`); `interview_agent`: **126 passed** in 42.19 s; `backend/tests/docs`: **65 passed** in 7.50 s; `frontend` (`tsc -b` + `vite build`): passed in 3.92 s. Not verified in this pass: live English voice + Anam Avatar room run on `devclient/`, Compose database reset, `llm` mode, and PostgreSQL-gated tests against PostgreSQL. |
| 27/11/2026 | M6 — Full Frontend Rebuild & LiveKit/Anam AI Interview UI (D88, D96) | Rebuilt M6 design system (`#f1f3f5` cool gray canvas, `#111315` jet-black pills, `#19c38d` emerald, `#093126`–`#0d3e30` deep forest panels, `#0e1110` dark landing, 5-item pill top nav + bottom-left quick rail), seeker workspace (`Dashboard`, `RecommendedJobs`, `JobDetail`, `Applications`, `Cv`, `Settings`, `Interviews` with `livekit-client` + Anam avatar stage + restricted agent audio subscription + local-only muted camera PiP + D63 rubric feedback), recruiter workspace (`JobList` overview, `AiCandidates` rankings/`Talent`/`SentOffers`, `Applicants` + `ApplicantDetail` 4-tab evaluation, `JobEditor` Criteria studio, `CompanyProfile` settings, `Interviews` Verification & Interviews Hub), and synced `PROJECT_DOCUMENTATION.md`, `DESIGN.md`, and `docs/DECISIONS.md` (D96, closing Q31). Verified offline after final edits: Impeccable mechanical detector `[]` (0 warnings/errors), `frontend` `tsc -b --noEmit` + `vite build` (`121 modules`, `1.25 s`), guard/unit/doc suite **90 passed in 9.47 s** (`test_required_gate_frontend.py`, `test_band_thresholds_frontend.py`, `test_frontend_node_unit.py`, `backend/tests/docs`), `scripts/run_all_tests.py` backend+AI **3,757 passed, 152 skipped** in `461.40 s` (skipped = PostgreSQL-gated tests), and `interview_agent` **126 passed** in `42.25 s`. Pending: live browser visual walkthrough against running backend + live voice/Anam room QA. |
| 30/11/2026 | M7 Audit & Hardening Waves 1–4 (`D98`) | Completed full codebase audit on `m7` (post PR #40 `universal-jd` and PR #41 M6 redesign) and executed Waves 1–4: fixed single-job `applicant_count`, aligned `SessionOut.status` (`'live'`), `JoinOut.room`, `ConsentTextOut.retention_days` & `before_id` cursor pagination, mapped `INVALID_PASSWORD`/`PASSWORD_UNCHANGED`/`INTERVIEW_*` in `errors.ts`, fixed `AiCandidates` `/company/offers` tab switch, removed `SEEKER_ONLY` withdraw flow from `CompanyProfile`, added `AI_NOTICE` to `CompanyOverviewOut` & `JobDetail` roadmap, fixed mojibake (`쨌`→`·`), synced `RecommendedJobs` filters/sorts & Step 2 publish link, fixed `universal_jd` `PROMPT_DIR`/unmapped warning dedup/snapshot dedup, surfaced `limited`/`final`/`uncovered`/`notes`, fixed `AppShell` `/seeker/jobs/:jobId/prep` active match & unused `subtitle`, localized remaining strings/enums (`en.ts`/`ko.ts`), aligned `SourceImportPanel` with M6 cards/buttons, recorded `D98` in `docs/DECISIONS.md`, and synced `PROJECT_DOCUMENTATION.md`, `CLAUDE.md`, and `PROJECT_PROGRESS.md`. Verified offline: `frontend` `tsc -b && vite build` (`562 modules`, `1.36 s`), `backend/tests/docs` (**65 passed**), full `pytest -q` (**3,764 passed, 152 skipped** in `370.57 s`; 152 PostgreSQL-gated skips). |
| 04/12/2026 | Doc audit and cleanup; three UI languages recorded (D99) | D99 written (English, Korean and Vietnamese UI). Deleted `interview_poc/`, `ai/prompts/v1/`, `docs/archive/`, `docs/reference/recruiting-agent-thesis-ko.md` and `docs/reference/figures/`; `AGENTS.md` gitignored and skipped by the tree guard like `CLAUDE.md`. Synced README, PRODUCT, DESIGN, CONTRIBUTING, `docs/index.md`, `how-it-works.md`, `privacy-and-legal.md`, `research-llm-demo.md` and `PROJECT_DOCUMENTATION.md` (§2, §4.2, §7, §8 tree, §10, §11 Fixed rows removed, §12) with the code; this tracker trimmed (§4A.4–4A.5, §5.1–5.8) and its status sections corrected. Local, SQLite, `AI_MODE=rules`: `pytest` 3,776 passed, 152 skipped, exit 0 (475.92 s); `backend/tests/docs` 65 passed; `npm run build` exit 0. |
| 04/12/2026 | DECISIONS reduced to product rules (D100–D102) | `docs/DECISIONS.md` keeps only product rules in current wording under their original numbers, grouped by topic (§2.1–2.8); D101 (responsive layout, replaces D44) and D102 (company dashboard, already in the code) added. The original text of D1–D99 moved to the new `docs/decisions-log.md` (append-only). `test_doc_ids` counts D-ids from both files; `claims.py` patterns follow the new wording; the log is excluded from the other doc guards; CONTRIBUTING, `docs/index.md` and README updated. Local, SQLite, `AI_MODE=rules`: `pytest` 3,777 passed, 152 skipped (381.57 s); `backend/tests/docs` 66 passed. |

Add a new row whenever a coherent implementation, verification, migration, decision or blocker changes the project state.

---

## 12. Rules for Maintaining This Tracker

1. Mark a task `[x]` only after its implementation or deliverable has been verified.
2. Use `[ ]` for tasks that have not started, are blocked or are not yet complete; explain the blocker in the relevant section.
3. Do not mark a milestone or phase Completed while critical acceptance criteria remain.
4. Keep **implemented**, **locally verified**, **verified on PostgreSQL**, and **production-ready** as separate states.
5. Record exact test commands and actual result counts, including skipped tests and why they were skipped.
6. Update the progress log after each coherent completed batch or important blocker.
7. Keep open decision Q35 visible until formally resolved.
8. Do not treat a plan, prompt, code review or skipped PostgreSQL test as proof that PostgreSQL behavior passed.
9. Do not execute destructive database operations until the read-only inventory has been reviewed and the user has explicitly approved the operation.
10. Never bypass database safety guards. Never read `.env` or `.mcp.json` for this QA workflow.
11. Never record passwords, tokens, complete database URLs, connection strings, PII or other secrets in this file.
12. Refresh Git state before describing the branch as clean or synchronized. Do not commit/push without explicit user instruction.
13. When this file conflicts with a newer approved decision or actual test output, update the tracker to match the authoritative source; do not silently change the underlying decision.

---

## 13. Related Project Documents

Use repository source documents for detailed specifications and decision history; this tracker is a progress overview, not a replacement for them.

- `PRODUCT.md` — product context for design work (not a source of decisions).
- `docs/DECISIONS.md` — decision records and unresolved questions.
- `PROJECT_DOCUMENTATION.md` — technical architecture and implementation documentation.
- `backend/tests/db_safety.py` — test database safety enforcement.
- `backend/tests/` — automated tests, including PostgreSQL-gated tests.
- `interview_agent/README.md` — the realtime Interview Agent (M5) and its live checklist.

