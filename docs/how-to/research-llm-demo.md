# Local LLM research case (IT01, v16)

> **Currently not runnable.** The two research endpoints and the Applicants panel are not in the code. The module is in `scripts/research_llm_demo.py` and only its tests use it. The steps below describe the removed setup.

This is an opt-in research-only panel in the company Applicants page. It is not the existing job's applicants/evaluation, not a production scorer, and does not connect to the LiveKit/Anam session. It never changes application status or writes scores to the DB. No private JD/CV or experiment output is stored in Git.

## Zero-cost demo

1. Use the normal local setup, dependencies and database (see [Run locally](run-locally.md)); keep the existing root .env and database. The new endpoints require an authenticated company account owning the job page being opened.
2. Keep the private file CareerSync_IT01_private_v16.json outside the repository. Its byte SHA-256 must be 51a7f2f5e453e4cf35ffd9b0c2d19793743e0920d0eecf3a0a1e2e625958a214. The file contains the actual v14 IT01 B/C outputs, original inputs and prompts; it is not to be published. The original JD permission remains provisional. Do not redistribute or expose the server.
3. In the backend terminal, set the following environment variables before startup (PowerShell; adjust the path).
   - `$env:CAREERSYNC_RESEARCH_UI="1"`
   - `$env:CAREERSYNC_RESEARCH_BUNDLE=(Resolve-Path "$HOME\Downloads\CareerSync_IT01_private_v16.json").Path`
   - `$env:AI_MODE="rules"` (prevents ordinary app LLM usage; recorded research scores are still actual previous LLM outputs)
   - `$env:CAREERSYNC_RESEARCH_LIVE="0"`
   - From backend/: `python -m uvicorn app.main:app --host 127.0.0.1 --port 8000`
4. In frontend/: `$env:VITE_CAREERSYNC_RESEARCH_UI="1"`; `npm run dev -- --host 127.0.0.1`. The research panel is dev-only, and hidden by default.
5. Open http://localhost:3000, log in as a company, open its own published job's applicants page. Click "Load research results (free)". No need to create five accounts or reupload CVs. The panel explicitly identifies the fixed IT01 study, not the current job. Show ranking, top two comparison, candidate detail, criterion evidence and linked questions. The recorded results are reproduced from the original successful calls; not new API executions. The panel uses English UI and translated criterion labels; original Korean JD/CV text and recorded model responses remain unchanged.
6. Capture ranking, B/A comparison, A's gate, C's explicit non-use, E's unknown experience, and one B/C question with verification target. Preserve mode/model/ID. Avoid publishing the private JD text until permission is confirmed.

## Optional paid live run

Only after verifying permission to send the real JD to the model provider, enable backend variables CAREERSYNC_RESEARCH_LIVE=1 and CAREERSYNC_RESEARCH_JD_PERMISSION=confirmed, and set AI_MODE=llm, LLM_PROVIDER=anthropic, LLM_MODEL=claude-sonnet-5-5, LLM_EFFORT=low using the user's existing private API key. Restart loopback backend. The "New run" tab asks for explicit confirmation and runs three logical calls for one fixed candidate. No fallback; no automated repeat in the panel. The API client itself may retry transport failures. Process-local cache/attempt budget resets on restart. No persistent evaluation writes. All five live outputs are needed before displaying the live ranking; never mix with recorded scores. Do not describe a live output as an original v14 result.

## Tests and status

From repo root with normal venv active, remove TEST_DATABASE_URL first (use in-memory SQLite):
`python -m pytest backend/tests/test_research_llm_demo.py -q`
Then `python -m pytest -q` and from frontend/ `npm ci` and `npm run build`.
The research code is additive: the other API paths, the score calculation and the interview engine do not use it. The private bundle is not needed for the synthetic tests, which run in CI with the rest of the suite; the optional live run has no automated test.

## Research reporting

Only the reviewed 8 criteria are used; the qualification gate is for the marked minimum experience criterion, not a comprehensive eligibility decision. Fit ranking is descriptive for five fictional CVs and not a validated hiring ranking. Evidence string match is not semantic verification. Raw measured model judgments are preserved, with warning flags. Evaluation-to-question linkage is checked against exact recorded inputs and criterion IDs; actual voice session linkage is not implemented. All displays require human review.
