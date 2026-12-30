# CareerSync — Decisions and scope (source of truth)

> **The product rules of CareerSync, in their current wording.** Every review checks the code against this file.
> If you find a contradiction or something unclear: record it in [§3 Open questions](#3-open-questions), **do not guess**.
> Only decided product rules go into §2. Technical details (endpoints, limits inside the code, file layout, test
> runs) are not decisions: the code is the reference, described in [PROJECT_DOCUMENTATION.md](../PROJECT_DOCUMENTATION.md) (D87, D129).
> Replaced and technical decision numbers are listed in [§2.9](#29-replaced-and-technical-decisions).
> Created: 2026-10-13. Reduced to product rules: 2026-12-04 (D100).

---

## 1. Demo scope

### 1.1 Required for the demo (decided)

| Item | Decision |
|---|---|
| Viewing jobs without logging in | `GET /api/jobs`, `GET /api/jobs/{job_id}` public — D4 |
| Match score for seekers | Seekers see the match score (Final, rounded down) with its band (`very_good` / `good` / `reference`, shown as Strong / Good / Possible match), plus scores per criterion category and the preference score; each criterion's score on the job detail page; never weights, never on applied jobs — D42, D43 |
| Job recommendation for seekers | Final = 0.5·Fit + 0.5·Pref, threshold 40/40, Pref computed first — D2 |
| AI mode | Rule-based fallback in code and tests; demo defaults (`docker-compose.yml`, `.env.example`) run `AI_MODE=llm` with `LLM_PROVIDER=groq` — D121 |
| Business registration | 사업자등록번호 (business registration number) is not collected — D32 |
| Company's running projects | In scope — D8 |
| How the demo runs | Locally with Docker Compose — D7 |
| Talent recommendation (opt-in, anonymous, offer) | Required for the demo — D29 |
| Deleting a CV / account | A CV, or the whole account with its data — D122 |

### 1.2 In product scope, not yet decided whether required for the demo

- AI practice interview (real-time voice) with a feedback report (D51): built; whether it is required for the demo is not decided.
- Items outside the brief of 2026-10-13 are still undecided (Q11).

### 1.3 Out of demo scope

| Item | Decision |
|---|---|
| Verifying companies by 사업자등록번호 | Later phase, not dropped — D32 |
| Deploying to a server/cloud | Not done in the demo; the demo runs locally — D7 |
| Forgot password, email verification (needs a mail server) | After the service has a domain on the internet — D107 |
| Log in with Kakao / Naver | Later phase, not dropped — D36 |
| Several recruiters for one company | Later phase, not dropped — D36 |

---

## 2. Decisions

Product rules only, each with its original number; numbers of replaced or technical rules are listed in [§2.9](#29-replaced-and-technical-decisions). To add a rule: a new row with the next number and the real decision date. To change one: a new row that says "replaces D#", and the old number moves to §2.9 as one line.

### 2.1 How decisions and docs work

| ID | Date | Rule | Why |
|---|---|---|---|
| D9 | 2026-10-13 | Decisions and scope live in this file; technical documentation (API, schema, how to run) lives in `PROJECT_DOCUMENTATION.md`. | One place to look for each kind of fact |
| D10 | 2026-10-13 | "Decided" means written in this file. `[Recommended]` and `TBD` labels in `PROJECT_DOCUMENTATION.md` are suggestions only. | Suggestions must not be built as if decided |
| D87 | 2026-11-23 | The code and the running stack are the reference for technical docs: when they differ, the doc is updated and the differences are listed for the product owner. Behaviour that looks like a bug, or that contradicts a rule in this file, is reported to the product owner, not documented as correct. The README, the 설계서 (design document), Swagger and code comments are not sources of decisions. | The docs kept drifting from the shipped code |
| D40 | 2026-10-25 | All Markdown docs are in English. Korean product/UI terms and law names stay Korean with an English gloss at first use. Exceptions: the Korean summary of the README; LLM prompts and data files are not docs. | One language for every reader and for the doc guards |
| D125 | 2026-12-09 | **The progress trackers are removed before release** (replaces D72). `PROJECT_PROGRESS.md` and `PRODUCTION_GRADE.md` are deleted; git history keeps them. Every Markdown doc left passes every doc guard, with no tracker exception. | The repository published at release holds only the code and its reference docs |
| D129 | 2026-12-28 | **This file holds only product rules, in their current wording, under their original numbers** (replaces D100). Technical and record rows (implementation details, QA outcomes, dependency pins, internal limits) are not decisions: they follow the code (D87). A replaced or technical number keeps one line in §2.9, so references in the docs and the code still resolve; its full text is not published. Closes Q9 (queue and retry rules stay technical). | The repository holds only the code and its reference docs |

### 2.2 Scope, pages and languages

| ID | Date | Rule | Why |
|---|---|---|---|
| D4 | 2026-10-13 | The job list and job detail are public; no login is needed to browse. | Seekers can look before registering |
| D7 | 2026-10-13 | The demo runs locally with Docker Compose; no server or cloud deployment. | Capstone demo scope |
| D8 | 2026-10-13 | The company's running projects are in scope (details: D23). | In the brief |
| D23 | 2026-10-14 | Running projects: the company keeps a list (name, description, technologies), shown on its public company page and usable as context for AI JD drafts. They are **never used in scoring** and are not linked to jobs. | Context for seekers and drafts without changing Fit |
| D29 | 2026-10-16 | Talent recommendation (anonymous list and offers) is required for the demo. | Shows the second direction of the shared criteria |
| D32 | 2026-10-17 | 사업자등록번호 (business registration number) is not collected, stored or shown; verifying companies is for a later phase. | Real verification is out of demo scope |
| D122 | 2026-12-09 | **A seeker can delete a CV, and any user can delete their account** (replaces D34; resolves Q22). A CV is deleted with every version of it, unless an application uses it (then only deleting the account removes it). An account is deleted after the user types its email again; everything of a seeker goes with it (CVs, applications and their evaluations, offers, practice interviews, preferences). A company member's account goes alone while the company has other members; the last member's takes the company with it (its jobs, their applications and evaluations, its offers and projects). | The right to have one's data deleted (개인정보 보호법, Personal Information Protection Act); a company with no member left has no one to act for it |
| D36 | 2026-10-17 | Later phase, not dropped: log in with Kakao / Naver; several recruiters for one company. (Google login, forgot password and email verification: D107.) | Needs a mail server or more design |
| D88 | 2026-11-25 | The public `/jobs` page keeps its location, experience and employment-type filters. Seekers can save jobs as bookmarks (where they are kept: D108). The chatbot is removed from scope. | Keeps the redesigned UI that was already built |
| D89 | 2026-11-25 | Company AI helpers: suggested criteria from a pasted job text or project specification and from a job poster image (OCR runs locally; nothing is published or stored), and up to 3 verification questions per applicant, each grounded in a quote of the applicant's CV and screened like interview questions. In `AI_MODE=llm` each has a daily limit per company (20). | Help recruiters check claims without inventing facts |
| D101 | 2026-12-04 | **App pages are responsive** (replaces D44, which kept them desktop-only). Desktop-first; on smaller screens grids collapse to one column, tables become stacked cards and the sidebar becomes a drawer. | Product owner, 2026-12-04: keep the responsive M6 UI that is shipped |
| D102 | 2026-12-04 | **Company dashboard.** A company sees one overview of all its jobs: job counts by status, applicants, the active pipeline, strong-fit applicants, evaluations still running, applicants per stage, a six-week trend and recent applications, with the AI notice. It only reads data and changes nothing. | Product owner, 2026-12-04: record the dashboard that is shipped (D33 had ruled out dashboard statistics; D88 replaced D33) |
| D107 | 2026-12-05 | **Log in with Google** is built now (replaces D36 for Google). Forgot password and email verification wait until the service has a domain on the internet; Kakao / Naver login and several recruiters for one company stay a later phase (D36). | Product owner, 2026-12-05 |
| D108 | 2026-12-05 | **Saved jobs of a signed-in seeker are kept in their account** (replaces the browser-only bookmarks of D88). Guests and company users keep them in their browser; when a seeker signs in, bookmarks kept in that browser move to the account. | Product owner, 2026-12-05 (2.9) |
| D109 | 2026-12-05 | **The browser session lives in HttpOnly cookies** (SameSite=Strict, Secure), not in browser storage. The access token lasts 15 minutes and is renewed with a refresh token that lasts 7 days and is replaced on every use. Changing the password logs out every other session; "Log out of all devices" ends them all. Login still returns the access token, and the API still accepts it as a Bearer header, for API clients. | Product owner, 2026-12-05 (3.1) |
| D110 | 2026-12-05 | **Google login links to an existing account with the same email**, when Google says the email is verified, so a user who signed up with a password can also log in with Google. A new Google account still signs up with a role and both consents, and has no password. | Product owner, 2026-12-05 (2.9 plan) |
| D111 | 2026-12-05 | **The site's security policy allows inline styles** so Google's sign-in button displays correctly; scripts stay limited to the site itself and Google's sign-in script. Chosen over a redirect sign-in flow that would keep Google's script off the site. | Product owner, 2026-12-05 |
| D119 | 2026-12-07 | **The product works in English, Korean and Vietnamese** (replaces D94). AI-written text, rules-mode text included, follows a language: text for a seeker follows the seeker's chosen language; text for a company (evaluation reasons, JD analysis and draft, CV verification questions) follows the job's language, which the company sets and which defaults to the recruiter's language when the job is created; the CV summary follows the seeker's language at upload. A practice interview runs in the seeker's language unless they pick another one before it starts; the choice holds for the whole session and its feedback. The consent texts exist in all three languages. API label values stay codes (importance `core` / `important` / `general`, band `very_good` / `good` / `reference`) and backend error messages stay English; the UI shows them in the chosen language (D99). Results already stored keep their language; a result asked for in another language is made again in that language. Korean and Vietnamese CVs and job texts are accepted as input in any language. | Product owner, 2026-12-07: the project ships in all three languages, AI included |
| D99 | 2026-12-04 | **The UI is in English, Korean and Vietnamese.** English is the default; the first language is the stored choice, else the browser language, else English, and the user can switch at any time. Every UI text exists in all three languages; known backend error codes and the standard AI notice are shown in the chosen language. | Product owner, 2026-12-04: the project ships in all three languages |
| D124 | 2026-12-09 | The local research panel follows D99 like every other screen: its text goes through `t()` in English, Korean and Vietnamese (resolves Q44). | One rule for every string of the UI |

### 2.3 AI use

| ID | Date | Rule | Why |
|---|---|---|---|
| D39 | 2026-10-23 | Before anything is sent to the LLM, the CV is masked: email, phone, URLs, 주민번호 (resident registration number), birth date, address and, on a best-effort basis, names (the seeker's own name and its spellings, labeled name lines, the name at the top, labeled referee/contact names). Other people's unlabeled names are not masked. | 개인정보 보호법 (Personal Information Protection Act); deterministic rules, no extra model |
| D103 | 2026-12-04 | Usage and abuse limits. Per KST day: 10 CV uploads per seeker; in `AI_MODE=llm`, 20 new JD analyses per company (a reused saved analysis does not count; over the limit the rules analysis is returned, marked as limited). Rate limits: login 20 per 5 minutes per IP and email; registration 10 per 10 minutes per IP; password change 10 per 15 minutes per account; poster OCR 15 per 10 minutes per company. | Limits API cost, OCR load and password guessing |
| D104 | 2026-12-04 | Dates are Korean calendar dates (KST, UTC+9), whatever the server's time zone: a job accepts applications through the end of its deadline day in KST, and the backend's "today" (experience months, the company dashboard's weeks, daily limits) is the KST date. | The service is for the Korean market, while the Docker server runs in UTC |
| D126 | 2026-12-11 | **With `APP_ENV=production` the backend refuses to start on a weak secret** (replaces D105). While `JWT_SECRET_KEY` or `TALENT_ID_SECRET` is missing, empty, on its built-in dev value or on an `.env.example` placeholder, startup stops with an error naming the secrets (never their values). Any other `APP_ENV`, unset included (local demo, CI), keeps the one startup warning. A secret's length is not checked. | Product owner, 2026-12-11: a production deployment must not run on secrets published in the repository (issue 34) |
| D121 | 2026-12-09 | `AI_MODE` is `rules` or `llm`. The code defaults to `rules`, so tests and seeding need no key; the demo configuration runs `llm` with **Groq (`openai/gpt-oss-120b`)** for every LLM call, the Interview Agent's per-turn analysis included (as in D91), and Anthropic can be selected instead. Gemini is no longer used. The practice interview's optional talking avatar stays **Simli** (as decided in D120; D55, D106). **Every feature also works in `rules` mode.** Replaces D120. | Product owner, 2026-12-09: on the Gemini API free tier `gemini-4-hydrogen` allows 5 requests per minute and its daily quota ran out after a few dozen calls (HTTP 429, also 503 and timeouts), so most calls fell back to rules; the faster `gemini-3.5-flash-lite` wrote 5 of 94 text items in the wrong language (D119). Groq with prompt `v3`: scoring agreement 0.9667 on the offline evaluation (within the measured run-to-run noise), all 37 calls answered, 0 of 118 text items in the wrong language |
| D112 | 2026-12-06 | **AI assistants may run `AI_MODE=llm` (real, paid model calls) whenever a task needs it**, without asking each time: for example the offline AI evaluation (`scripts/run_eval.py --mode llm`) or checking an LLM path on the Compose stack. `rules` stays the default otherwise, and pytest and CI never make real model calls (D121). | Product owner, 2026-12-06: the LLM paths must be checked with the real model, not only with fakes |

### 2.4 Criteria and scoring

| ID | Date | Rule | Why |
|---|---|---|---|
| D13 | 2026-10-13 | An `education` criterion must name at least one major (or 이공계/STEM); otherwise saving and publishing are refused. | A degree with no field cannot be checked fairly |
| D14 | 2026-10-13 | Required years of experience are read from the criterion ("3년" → 3, "3~5년" → 3, "1년 6개월" → 1.5, "신입" (new graduate) → 0); if it states none, the job's minimum experience is used (none = entry level, 0 years). | One clear reading of the requirement |
| D27 | 2026-10-14 | Skill scoring and criteria suggestions do not use embeddings. A required skill the CV lacks gets partial credit (50) when the CV has a skill of the same declared group in `data/skills.yaml`. | Embedding similarity between skill names was unreliable |
| D28 | 2026-10-14 | In `rules` mode a `project` criterion is scored from the CV's projects section (0/25/50/75 by how many entries match); an `other` criterion that rules cannot score gets a neutral 50 with no evidence. | Judgment criteria still get a fair, explainable score without the LLM |
| D48 | 2026-11-08 | When the CV has no employment periods, a total experience the CV states (e.g. "경력: 2년" (experience: 2 years)) is scored with the same formula and reported as stated, not verified. | CVs without dates were scored 0 |
| D50 | 2026-11-08 | **Required criteria gate**, next to Fit and never part of it: PASS / FAIL / REVIEW against the job's minimum experience, read from the masked CV text. FAIL only when the CV clearly shows less; anything unclear is REVIEW. Recommendations and talent leave out FAIL; the applicant list never hides or re-ranks anyone because of it (it shows the status and a filter). | A weighted mean cannot express an unmet minimum |
| D113 | 2026-12-07 | **Experience short of the requirement never counts as strong** (resolves Q46). The `experience` score stays the share of the required years the CV shows, but below the requirement it is at most 74, one below `STRONG_SCORE` (75); meeting it gives 100. Applies to new evaluations; stored ones keep their scores. | Partial credit keeps Fit honest about how close a CV is, while the strong count recruiters see never lists a requirement the CV does not meet; hard minimums stay with the required criteria gate (D50) |
| D114 | 2026-12-07 | **One plain instance of a `project`/`other` criterion is 50, not 75** (resolves Q47). The LLM rubric stays as in `ai/prompts/v2`: 50 for applied once in a concrete project or task, 75 for repeated use or clear scope and results. No prompt change; the offline evaluation labels such CVs as not met. | A one-line mention is real but thin evidence; raising it to 75 would make the model lenient on every one-line CV, and a prompt change drops cached AI content and mixes score versions within a job |
| D117 | 2026-12-07 | **In `rules` mode an `other` criterion always gets the neutral 50** (refines D28). Retrieval only finds where the CV mentions it: the lines it finds are shown as evidence with 50, and nothing found gives 50 without evidence. `llm` mode is unchanged, and its fallback on an LLM failure still uses the retrieval score. | Retrieval cannot judge how strongly a CV shows a judgment criterion (D114): a one-line mention could reach 75, and a weak match scored 25, below a CV where nothing was found |
| D118 | 2026-12-07 | **The retrieval fallback of LLM scoring is at most 50.** When the rubric cannot run for a `project` or `other` criterion (an LLM failure, no quote that survives the check, or a CV that `clean_cv` leaves empty), the retrieval score is used, capped at 50 with its evidence; a lower score stays as it is. | Retrieval cannot judge how strongly a CV shows a judgment criterion (D114), so a model outage must not give more than the model would for one plain instance |
| D22 | 2026-10-14 | Quick applicant filters by status, minimum Fit and evaluation status. Filtering happens after ranking, so ranks do not change. | Recruiters narrow the list without changing it |
| D24 | 2026-10-14 | AI drafts a JD for a draft job (not saved; salary, contact details and blocked sentences are dropped). Criteria the AI suggests from a JD that saving would block are left out. In `AI_MODE=llm` drafts have a daily limit per company (20). | AI easily invents salary or contacts; suggestions must pass the same guardrail |

### 2.5 What seekers see

| ID | Date | Rule | Why |
|---|---|---|---|
| D2 | 2026-10-13 | Job recommendation: **Final = 0.5·Fit + 0.5·Pref**; recommend only when **Fit ≥ 40 and Pref ≥ 40**; compute Pref first and Fit only for jobs that passed it. | Fit for the company and fit for the seeker count equally |
| D15 | 2026-10-13 | Preferences: locations, employment types and role keywords. Each filled field counts 0 or 100 and Pref is the mean of the filled fields; with no field filled Pref = 100. Synonyms are not handled yet (Q25). | Simple, explainable matching |
| D16 | 2026-10-13 | Recommended jobs show only jobs whose evaluation is done; others are counted as "analyzing". Band by Final: 80 or more Strong match, 60–79 Good match, 40–59 Possible match. Each call queues at most 10 new evaluations, and in `AI_MODE=llm` at most 30 per seeker per day. Needs a confirmed CV and the current AI consent. | Cost in LLM mode; using the CV for jobs not applied to needs consent |
| D30 | 2026-10-17 | Signed-in seekers see each criterion with an importance label (Core / Important / General) derived from its weight, never the weight or a number. | Seekers learn what matters without seeing the company's weights |
| D35 | 2026-10-17 | Guests see only the criterion names on a job. | Details are for signed-in seekers |
| D42 | 2026-11-05 | Seekers see the **match score** (Final rounded down) with its band, the preference score, a plain (unweighted) mean per criterion category and, on job detail only, each criterion's score. **Never**: weights, Fit as its own number, a criterion's reason or evidence. Every score carries the AI notice and says it is not a chance of being hired. Replaces D1. | Transparency for seekers without revealing the company's weights |
| D43 | 2026-11-05 | Scores appear on recommended jobs, the job list and job detail, only from evaluations that already exist (these views never start one). **No score for a job the seeker applied to.** Replaces D31. | No new cost path; a score next to an application invites comparison with the result |
| D46 | 2026-11-06 | With no preferences set, the preference score shows "not set" instead of 100; if preferences cannot be loaded it shows "unavailable", never 100. | 100 from empty preferences would mislead |
| D47 | 2026-11-06 | The match score is shown in points, never as a percentage (the unit follows the UI language, e.g. pts in English and 점 in Korean). | A percentage reads like a chance of being hired |
| D21 | 2026-10-13 | Job preparation: the skills and certificates a job names that the CV text lacks (computed by code, not from the company's scores), a learning plan for them with links only from the verified resource list, and interview practice questions screened against discriminatory topics. | Help without revealing scores; AI-written links are often wrong |
| D25 | 2026-10-14 | AI self-check of a CV version: strengths and improvements with CV quotes, no score. Improvements that affect scoring always come first. | Seekers fix what code can see is missing |

### 2.6 Talent recommendation and offers

| ID | Date | Rule | Why |
|---|---|---|---|
| D3 | 2026-10-13 | Talent recommendation includes only seekers who opted in; the company sees an anonymous profile until the seeker accepts an offer. | Privacy; the seeker controls being contacted |
| D18 | 2026-10-13 | Talent recommendation may run only because scoring evidence comes from the masked CV text, stuck evaluations are re-queued, and its cost is limited: at most 10 new evaluations per call and, in `AI_MODE=llm`, 30 per company per day. | Conditions that had to hold before turning it on |
| D19 | 2026-10-13 | The talent list of a published job: opted-in seekers with the current AI consent and a confirmed CV, Pref ≥ 40 then Fit ≥ 40, sorted by Fit. Not shown: seekers who applied, who have a pending or accepted offer from the company, or who rejected its offer for this job. The company sees an anonymous ID, Fit, per-criterion scores and facts checked against the CV text; never name, contact, school, employer or project names, dates or CV text. | Useful to the company with low re-identification risk |
| D20 | 2026-10-13 | Offers: one pending or accepted offer per company and seeker; after a rejection no new offer for the same job; at most 20 offers per company per day; a pending offer expires after 14 days. Accepting reveals only the seeker's name and email. | Prevents spam; anonymous until accepted (closes Q10) |

### 2.7 Consent and privacy

| ID | Date | Rule | Why |
|---|---|---|---|
| D17 | 2026-10-13 | Registration needs privacy and AI consent. A user who consented to an older text consents again. A seeker can withdraw AI consent at any time: every new AI use of their data stops (CV upload, apply, recommendation, a company's re-analyze) and they leave the talent pool; stored data stays. | 개인정보 보호법 allows withdrawing consent |
| D81 | 2026-11-22 | Withdrawing AI consent also ends any practice interview in progress at once; nothing said after that is processed (closes Q39). | Withdrawal must take effect immediately |
| D115 | 2026-12-07 | **Gender, age and military-service lines of a CV never go to a model as they are** (resolves Q24). `mask_pii` stays as it is, so the stored masked text keeps these lines and the seeker sees their CV as uploaded. Every model input built from CV text uses `clean_cv` (`ai/guardrails/cv_clean.py`: personal and military blocks, personal labels and the age, gender and military vocabulary are removed; best effort, its limits are in `PROJECT_DOCUMENTATION.md`), tested end to end on every seeker path and on the recruiter verification path. `data/blocklist.yaml` also blocks criteria on military service (`military.service`: 군필 (service completed), 병역 필/미필/면제 (completed/not completed/exempt), 군 복무 (military service), "military service") as indirect gender discrimination; its `law_ref` needs the same legal check as the others (Q14). | One cut on every model path instead of a second, weaker masking of the stored text; a criterion asking for completed service excludes almost all women |
| D127 | 2026-12-11 | **Every consent text names the parties that receive the user's data** (replaces D123). The AI-analysis consent names Groq, the provider of the AI model; the practice-interview consent names LiveKit (relay, speech recognition through Deepgram, speech synthesis through Cartesia, turn detection), Simli (the avatar) and Groq (the masked answers), and says the voice itself cannot be masked. A changed text gets a new version, so users consent again (D17). The wording is final and the screens show no draft label; it is not a legal approval. | A user must know who receives their data before agreeing; Product owner, 2026-12-11: the consent texts are no longer drafts |

### 2.8 Practice interview

| ID | Date | Rule | Why |
|---|---|---|---|
| D51 | 2026-11-16 | A signed-in seeker practices for one open job in a real-time voice interview with an AI interviewer. **Practice only: no score, ranking, pass/fail or hiring verdict anywhere.** Needs the current AI consent and a confirmed CV. It uses the job's criteria with importance labels only, never weights. | Learning tool, never a hiring tool |
| D53 | 2026-11-16 | Only masked transcript text is stored, never audio or video. Only the seeker can read their transcript and feedback; companies never can. | Privacy of spoken answers |
| D55 | 2026-11-16 | The talking avatar (Simli since D120, Anam before) is optional; interviews work with audio only. | No paid avatar plan |
| D57 | 2026-11-16 | Limits: at most 5 questions and 10 minutes per interview, 3 interviews per seeker per day. | Cost and a focused practice session |
| D63 | 2026-11-16 | The feedback report lists topics covered, strengths with exact quotes of the seeker's answers, knowledge gaps, areas to improve and practice questions. No number, verdict or hiring advice. | Evidence-based, never a judgment |
| D65 | 2026-11-17 | Storing a transcript needs the seeker's consent for each interview. A session can be deleted at any time and expires 30 days after it was created. | Consent and retention for spoken data |
| D106 | 2026-12-05 | No overall cap on simultaneous avatar (Simli, D120) interviews. The limits are the per-seeker ones (one session at a time, D57's daily count and time budget; the agent closes the avatar when the session ends) and the Simli account's own limit; when Simli refuses or fails, the interview continues with audio only. | Product owner, 2026-12-05: the demo runs locally (D7); an overall cap would need a change to the agent's internal API |
| D93 | 2026-11-26 | The seeker picks the question depth before starting: introductory, applied (default) or advanced. | Practice at the right level |
| D116 | 2026-12-07 | **A practice interview whose agent fails before the first question is not refunded** (resolves Q43). The agent deletes the room on a setup failure, so the seeker joins the same session again within its join time (a new dispatch, no new quota). A session that still ends `not_joined` keeps its reservation: the quota ledger never gives one back (D57, `interview_quota_service`). | Rejoining already covers the failure; a refund would need a decrement in a ledger built without one, a same-day check and a failure event from the agent |

### 2.9 Replaced and technical decisions

Numbers that are no longer product rules. "now D#" names the current rule; a row without it is a technical decision that follows the code (D87).

| ID | Date | Topic |
|---|---|---|
| D1 | 2026-10-13 | Seekers see only a match band, no scores (now D42, D43) |
| D5 | 2026-10-13 | Rule-based scoring in development, LLM only by flag (now D121) |
| D6 | 2026-10-13 | Format check of the business registration number (now D32) |
| D11 | 2026-10-13 | Docs take priority over code (now D87) |
| D12 | 2026-10-13 | `AI_MODE` values and key handling (now D121) |
| D26 | 2026-10-14 | Demo embedding `intfloat/multilingual-e5-base`, tests `hashing-ngram-v1` |
| D31 | 2026-10-17 | Bands only on recommended jobs (now D43) |
| D33 | 2026-10-17 | No search filters, saved jobs or dashboard statistics (now D88, D102, D108) |
| D34 | 2026-10-17 | CV and account deletion in a later phase (now D122) |
| D37 | 2026-10-23 | Early backend progress file archived |
| D38 | 2026-10-23 | Empty environment variables count as unset |
| D41 | 2026-10-25 | Version of the course design document |
| D44 | 2026-11-05 | App pages desktop-only (now D101) |
| D45 | 2026-11-06 | Job card is one link to the job (now D88) |
| D49 | 2026-11-08 | Combined Korean and Vietnamese CV section headings |
| D52 | 2026-11-16 | LLM architecture of the practice interview |
| D54 | 2026-11-16 | A failing model call degrades one interview turn, not the session |
| D56 | 2026-11-16 | Interview Agent as a separate runtime with its own dependencies |
| D58 | 2026-11-16 | API architecture of the practice interview |
| D59 | 2026-11-16 | Turn analysis, clarification budgets and short answers |
| D60 | 2026-11-16 | First CV boundary of the practice interview (now D62) |
| D61 | 2026-11-16 | Interview data boundary: one plan validator, one model-input boundary |
| D62 | 2026-11-16 | Current statement of the interview data boundary |
| D64 | 2026-11-16 | Feedback service of the practice interview |
| D66 | 2026-11-17 | U+0000 in model-written feedback; logging of dropped questions |
| D67 | 2026-11-17 | Seeker API of the practice interview |
| D68 | 2026-11-19 | Validation errors never repeat the submitted input |
| D69 | 2026-11-19 | Staging of the interview history and detail routes |
| D70 | 2026-11-21 | Outcome of the PostgreSQL migration QA |
| D71 | 2026-11-21 | Scope of the PostgreSQL QA reset |
| D72 | 2026-11-21 | Progress tracker exempt from doc guards (now D125) |
| D73 | 2026-11-21 | Surrogate code points in model output refused like U+0000 |
| D74 | 2026-11-21 | CV upload drops U+0000 from the file name and text |
| D75 | 2026-11-22 | A quota claim retries its increment once after a race |
| D76 | 2026-11-21 | One index filtered out of the Alembic comparison |
| D77 | 2026-11-22 | Outcome of the PostgreSQL test tiers |
| D78 | 2026-11-22 | FastAPI body-limit layer in front of the no-store middleware |
| D79 | 2026-11-22 | Pinning of the Interview Agent dependencies |
| D80 | 2026-11-22 | Architecture of the Interview Agent |
| D82 | 2026-11-22 | Backend web framework pinned |
| D83 | 2026-11-22 | The Interview Agent's one Groq call named in the assistant rules |
| D84 | 2026-11-23 | Defaults of the voice stage |
| D85 | 2026-11-23 | CV cleaner and sensitive vocabulary shared in `ai/guardrails/` |
| D86 | 2026-11-23 | Compose runs the voice interview agent |
| D90 | 2026-11-25 | Avatar with audio-only fallback (provider now per D121) |
| D91 | 2026-11-25 | Groq as the demo LLM provider (now D121) |
| D92 | 2026-11-25 | Log hygiene and early AI, data and backend fixes |
| D94 | 2026-11-26 | English as the product language (now D99, D119) |
| D95 | 2026-11-27 | English prompts, AI outputs and demo seed (now D119) |
| D96 | 2026-11-27 | M6 frontend rebuild and design system |
| D97 | 2026-11-28 | Landing page direction, animated with Motion |
| D98 | 2026-11-30 | Collapsible workspace sidebar |
| D100 | 2026-12-04 | This file holds only product rules; full history in a separate log (now D129) |
| D105 | 2026-12-05 | Dev secrets only log a warning (now D126) |
| D120 | 2026-12-07 | Gemini as the demo LLM (now D121) |
| D123 | 2026-12-09 | Consent texts name the receiving parties; closes Q35 (now D127) |
| D128 | 2026-12-11 | Landing backgrounds are our own generated images |

---

## 3. Open questions

Only what is not decided yet. Once decided, turn it into a row in §2 and delete it here.

### 3.1 Differences between the 설계서 / `PROJECT_DOCUMENTATION.md` / code and this file

A rule here that the code contradicts goes into this table (D87).

| # | Question | Where |
|---|---|---|

### 3.2 Undecided scope

| # | Question | Source |
|---|---|---|
| Q11 | Items in the 설계서 / Figma but not in the brief: the “경력 수준” (experience level) and “보유 기술 스택” (tech stack) fields in the seeker profile; a 기업 탐색 (company browsing) page. In or out of scope? (Saved jobs and dashboard statistics are decided in D33; `/jobs` public filters are kept per D88.) | 설계서 p. 9, 10, 12, 15, 18; D88 |
| Q14 | The legal validity of the `law_ref` values in the blocklist needs to be rechecked before the demo: based on which source, and should it become a required item in §1.1? | `PROJECT_DOCUMENTATION.md` issue 21 (the old question there moved here); `data/blocklist.yaml` |
| Q20 | **#14 — `experience` criteria count only relevant experience** (after the demo; currently total months are counted). To decide: (a) does unrelated experience count 0 or 50%? (b) for every `experience` criterion, or only when the criterion says “관련” (related) or names skills? (c) re-score old evaluations or not — without re-scoring, people who applied to the same job before and after are scored by two different rules (job recommendation and talent also reuse old evaluations); with re-scoring, scores the company has already seen change? (d) an entry with only a job title (e.g. “ABC 백엔드 개발자” (ABC backend developer)) and no technologies would count as **unrelated** if matching only on the skills in `data/skills.yaml` — accept that, or add a list of role words (백엔드, 프론트엔드, 데이터… — backend, frontend, data)? Proposal at planning time: (a) 0; (b) every criterion, counting the total when neither the job nor the criterion names any skill; (c) no re-scoring; (d) accept and record an issue. Impact: changes the scores of new evaluations; no change to the Fit formula, `load_for_scoring`, `cv_profile.v1`; still reads only `masked_text` (AI rule 14) | `docs/archive/PROGRESS_BACKEND_AI.md` #14; `ai/scoring/scorers.py` `score_experience`; `PROJECT_DOCUMENTATION.md` §6 |
| Q21 | The **number of hires (모집 인원)** field in the job form: build it or not? If yes, it needs a new column in `job_postings` (migration) and a change to the create/edit job contract. | The Figma job form in the 설계서; an old question in `PROJECT_DOCUMENTATION.md` (deleted) |
| Q25 | Pref beyond normalization and containment: synonyms for locations and role keywords (e.g. "강남" vs "서울 강남구", "백엔드" vs "Backend")? Should a role mismatch alone exclude a job? (Formula: docs/DECISIONS.md D2; field rules: D15) | Moved from `PROJECT_DOCUMENTATION.md` §12 on 2026-10-23; blocks: Recommendation quality; `PROJECT_DOCUMENTATION.md` issue 17 |
| Q26 | Issue 15: allow applying with an older confirmed CV version? | Moved from `PROJECT_DOCUMENTATION.md` §12 on 2026-10-23; blocks: Apply, recommendation; `PROJECT_DOCUMENTATION.md` issue 15, issue 39 |
| Q27 | **Demo performance targets (proposed, not measured).** The README used to list, at demo scale (≤ 100 seekers, ≤ 50 jobs): CRUD p95 < 500 ms · CV analysis ≤ 60 s · evaluation after applying ≤ 30 s · every criterion score has evidence · no email or phone, and on a best-effort basis no seeker name or labeled reference name, sent to the LLM. They have no source (not in the 설계서, the 과제계획서 or the market research report) and nothing measures them. Adopt them as demo targets and measure them (e.g. in the AI quality plan of `PROJECT_DOCUMENTATION.md` §6.1), change them, or drop them? | Removed from the README on 2026-10-25; `PROJECT_DOCUMENTATION.md` §6.1 (AI quality plan) |
| Q29 | **Legal check of seeker match scores (D42) before the demo.** Hiring is a high-impact use under the 인공지능 기본법 (AI Basic Act). Does showing seekers a score, category scores and per-criterion scores add transparency or explanation duties, and are `AI_NOTICE` and the disclaimer “점수는 합격 가능성을 뜻하지 않습니다” enough? The UI now marks every AI feature in a blue used only for AI (labels, boxes, tab and menu marks, working states; `DESIGN.md` AI markers). | D42, D43; `docs/explanation/privacy-and-legal.md`; `DESIGN.md` AI markers |
| Q30 | **Probing the weights through match scores (D42).** With Final, the preference score, per-criterion scores and importance labels (D30), a seeker can estimate how a company weights its criteria, more precisely by editing and re-confirming the CV and watching the scores change. Limit how often new scores are shown (e.g. per day), coarsen them, or accept the risk for the demo? | D42, D43; D1 (the reason it was decided); D16 limits |
| Q32 | **The band without preferences.** With no preference set, Pref = 100 (D15), so up to half of Final comes from preferences nobody chose and the band (D16) can rise (e.g. 참고 → 매우 적합) on that alone; D46 only shows 미설정 and explains it. Keep the band as it is, compute it from Fit alone when no preference is set, or show no band then? Any change other than keeping it changes D15/D16 and the recommendation filter. | D15, D16, D46; design critique of 2026-11-05 (87 매우 적합 without preferences vs 62 적합 with them) |
| Q33 | **Can anonymous talent be re-identified?** The talent card (D19) shows Fit, each criterion's score and level, and verified facts. Combined, these may single out a seeker the same company already knows by name — e.g. as an applicant to another of its jobs, whose evaluation it sees with the same verified facts. Coarsen what the talent card shows, or accept the risk for the demo? Talent stays anonymous until acceptance (D3, D19, D20) either way. | D3, D19, D20; design critique of 2026-11-05 |
| Q48 | **Vietnamese words that scoring does not read (D119).** `scorers.required_years` reads "3 years" and "3년" in a criterion, but not the Vietnamese year word ("nam" with its tone mark); the period reader (`extract._RANGE`) ends an open period on 현재 (present), "present" or "now", but not on the Vietnamese words for now ("hien tai", "nay", with tone marks). A Vietnamese criterion or CV is then scored as if it gave no years or no open period, and the experience months the company sees miss that period. Adding the words changes the scores of new evaluations (old ones are not re-scored). Add them, or keep scoring as it is? Until then the Vietnamese CV check tells seekers to end a current period with "present"; the JD analysis already reads the Vietnamese year word, because it changes no score. | D119; `ai/scoring/scorers.py` `required_years`; `ai/parsing/extract.py` `_RANGE`; `ai/career/cv_review.py` `TEXTS["dates_detail"]` |

### 3.3 Documents and rules to keep in sync

| # | Question | Source |
|---|---|---|
| Q17 | Should the 설계서 be updated to match this file, and when (p. 5, 12–13, 21, 26–27 — the key that turns on the LLM, fit scores for seekers)? | The course design document (not in the repository) |
