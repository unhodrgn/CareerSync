# Contributing to CareerSync

## Run the tests

- `pytest` from the repository root: the whole suite, with no database, network or API key needed (in-memory SQLite, hashing embedder, a fake LLM). It must pass before every commit.
- `pytest backend/tests/docs -q`: only the doc-drift guards (links and anchors, D/Q/issue IDs, API and env tables, constants and claims, demo accounts, the folder tree, English-only docs).
- After a frontend change, in `frontend/`: `npm run lint`, `npm run format:check` (`npm run format` fixes it), `npm test` (Vitest) and `npm run build` (type check and build).
- `pytest interview_agent/tests -q` after a change to the Interview Agent, in an environment with its own dependencies (`interview_agent/requirements.linux.lock.txt` and `requirements-dev.txt`).
- CI (`.github/workflows/ci.yml`) runs on every push to `main` and on every pull request: `pytest`, the four frontend checks above, the agent tests, the Playwright flows (`npm run e2e`) against the Compose stack in rules mode, dependency audits (`pip-audit`, `npm audit`) and a build of the three Docker images.

Setup and the full command list: [Run locally](docs/how-to/run-locally.md).

## Doc rules

- **The code is the reference (D87).** If the code differs from `PROJECT_DOCUMENTATION.md` or another technical doc, update the doc to match how the project really works. If the code's behaviour looks like a bug rather than a deliberate change, report it instead of documenting it as correct. `docs/DECISIONS.md` records what Long decided and is not updated this way: code that contradicts a decision looks like a bug.
- **Product rules live only in `docs/DECISIONS.md`.** A new rule gets the next number and the real decision date; a rule that changes gets a new row that says "replaces D#", and the old row moves to the end of `docs/decisions-log.md`, which is append-only. Technical details are not decisions: they follow the code (D87, D100). Open questions go to its §3.
- **Keep the docs current.** A change that adds or changes a table, endpoint, page, env variable, constant or file updates the matching section of `PROJECT_DOCUMENTATION.md` (including the §8 tree) in the same commit.
- **Guards and the allowlist.** A failing doc guard names the doc place and the code place. A known, intended difference goes into `backend/tests/docs/allowlist.yaml` with a reason; an entry that is no longer needed fails, so remove it then.
- **English only (D40).** All Markdown docs are in English. Korean product/UI terms and law names stay Korean, with an English gloss at first use (glossary: `PROJECT_DOCUMENTATION.md` §12). User-facing text in the app is English first; the UI also ships Korean and Vietnamese, so every UI string goes through `t()` and exists in `en.ts`, `ko.ts` and `vi.ts` (D94, D99).
- **No hand-typed test counts** in docs: describe what must pass, and count with `pytest --collect-only -q | tail -1`.

## Commits

- Imperative, capitalized English sentence, e.g. "Add talent offer expiry" or "Fix the README demo steps".
- One reviewable change per commit; docs and the guards they need change in the same commit.
- Never commit `.env`, API keys or real CVs; use synthetic data only.

## AI coding assistants

Follow the development rules in [PROJECT_DOCUMENTATION.md §10](PROJECT_DOCUMENTATION.md#10-development-rules) and the decisions in [docs/DECISIONS.md](docs/DECISIONS.md). Assistant-specific instructions live in local CLAUDE.md and AGENTS.md files that are not tracked in Git.
