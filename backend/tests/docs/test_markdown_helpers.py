"""The doc guards' parsers and comparisons on small samples, broken ones included: each guard is shown to fail, with
a message that names the doc place, the code place and the side to fix. The IDs and names here are made up."""
from .claims import Claim
from .markdown import TRACKER, Allowlist, Doc, anchors, guarded_docs, link_docs, tables
from .test_doc_api import Route, api_problems, public_sentence_problems, row_operations, who_kinds
from .test_doc_constants import claim_problems, constant_problems
from .test_doc_env import UNKNOWN, Compose, Reader, compose_vars, env_block_problems, env_problems, example_vars, readers_in
from .test_doc_ids import code_reference_problems, collect_ids, issue_numbers, reference_problems
from .test_doc_language import language_problems, vietnamese_words
from .test_doc_links import link_problems, path_problems
from .test_doc_numbers import account_problems, count_problems, migration_problems
from .test_doc_tree import Entry, parse_tree, repo_paths, tree_problems, trees

REFERENCE = "The code is the reference (D87)"


def doc(rel: str, text: str) -> Doc:
    return Doc.from_text(rel, text)


def empty(section: str, key: str) -> Allowlist:
    return Allowlist(section, key, data={})


# ── Markdown ──


def test_github_anchors_keep_the_emoji_variation_selector_and_number_duplicates():
    d = doc("a.md", "# ⚙️ Run It Locally\n## 6. AI / ML\n## 3. Câu hỏi còn mở\n## Setup\n## Setup\n```\n# not a heading\n```")
    assert anchors(d) == {"️-run-it-locally", "6-ai--ml", "3-câu-hỏi-còn-mở", "setup", "setup-1"}


def test_table_cells_keep_escaped_pipes_and_code_blocks_are_not_tables():
    d = doc("a.md", "| A | B |\n|---|---|\n| `x`\\|`y` | 2 |\n\n```\n| C | D |\n|---|---|\n```")
    [table] = tables(d)
    assert table.header == ("A", "B") and table.rows == ((3, ("`x`|`y`", "2")),)


def test_skip_drops_only_the_named_docs_from_the_guarded_set(tmp_path):
    for name in ("README.md", "PROJECT_PROGRESS.md"):
        (tmp_path / name).write_text("# Title\n", encoding="utf-8")
    names = lambda docs: [d.rel for d in docs]  # noqa: E731
    assert names(guarded_docs(tmp_path)) == ["PROJECT_PROGRESS.md", "README.md"]
    assert names(guarded_docs(tmp_path, skip=TRACKER)) == ["README.md"]
    assert names(link_docs(tmp_path)) == ["PROJECT_PROGRESS.md", "README.md"]  # links stay checked


def test_allowlist_entries_need_a_reason_and_must_still_be_needed():
    allowed = Allowlist("ids", "ref", {"ids": [{"ref": "Q5"}, {"ref": "Q8", "reason": "history"}]})
    allowed.covers("Q5")
    assert allowed.problems() == [
        "allowlist.yaml [ids] 'Q5' has no reason. Add one or remove the entry.",
        "allowlist.yaml [ids] 'Q8' no longer matches any difference. Remove the entry.",
    ]


# ── Links ──


def test_link_guard_reports_a_missing_anchor_and_a_missing_file():
    a = doc("a.md", "# Top\nSee [b](b.md#setup), [gone](missing.md), [ok](b.md#intro), `[code](x.md)` and [web](https://example.com).")
    b = doc("b.md", "# Intro\n## Set-up")
    docs = {d.rel: d for d in (a, b)}
    assert link_problems([a], exists=lambda rel: rel in docs, doc_for=docs.get) == [
        "a.md:2 links to #setup in b.md, which has no such heading. Closest: #set-up. Fix the link or the heading.",
        "a.md:2 links to 'missing.md', but missing.md does not exist. Fix the link or restore the file.",
    ]


def test_path_guard_reports_a_missing_repo_path():
    d = doc("a.md", "Edit `backend/app/main.py:12`, `backend/app/gone.py` and `ai/prompts/vN/`; `services/x.py` is relative.")
    allowed = Allowlist("paths", "path", {"paths": [{"path": "ai/prompts/vN", "reason": "placeholder"}]})
    problems = path_problems([d], allowed, exists=lambda p: p == "backend/app/main.py") + allowed.problems()
    assert len(problems) == 1
    assert problems[0].startswith("a.md:1 names `backend/app/gone.py`, but backend/app/gone.py does not exist. Fix the path")


# ── IDs ──

DECISIONS = """## 2
| ID | Date | Decision | Reason |
|---|---|---|---|
| D1 | 2026-10-13 | decides Q2 | x |
| D2 | 2026-10-13 | y | z |
| D2 | 2026-10-14 | again | z |

## 3
| # | Question | Source |
|---|---|---|
| Q5 | open? | D1 |
"""
ISSUES = """| # | Type | Issue | Where | Status |
|---|---|---|---|---|
| 1 | Config | x | y | Open |
| 2 | Tests | x | y | Fixed |
"""


def test_issue_reference_ranges_and_lists():
    assert issue_numbers("33–39") == list(range(33, 40))
    assert issue_numbers("3, 6 and 26") == [3, 6, 26]


def test_id_guard_reports_a_duplicate_and_unknown_references():
    ids = collect_ids(doc("docs/DECISIONS.md", DECISIONS), doc("PROJECT_DOCUMENTATION.md", ISSUES))
    assert ids.problems == ["docs/DECISIONS.md:6 defines D2 again (first at line 5). Renumber one of them."]
    text = "Per D1 and D9 (Q2 closed, Q5 open, Q7 unknown); see issues 1–3."
    assert reference_problems([doc("README.md", text)], ids, empty("ids", "ref")) == [
        "README.md:1 refers to D9, which docs/DECISIONS.md §2 does not define. Fix the reference or add the decision row.",
        "README.md:1 refers to Q7, which is neither open in docs/DECISIONS.md §3 nor closed by a §2 row. Fix the reference, "
        "or add the question to docs/DECISIONS.md §3.",
        "README.md:1 refers to issue 3, but the issues table in PROJECT_DOCUMENTATION.md has issues up to 2 and no 3. "
        "Fix the reference or restore the issue row.",
    ]
    assert code_reference_problems({"ai/x.py": "# see D2\n# and D42"}, ids) == [
        "ai/x.py:2 refers to D42, which docs/DECISIONS.md §2 does not define. Fix the comment."
    ]


def test_id_guard_counts_the_decision_log():
    history = "| ID | Date | Decision | Reason |\n|---|---|---|---|\n| D1 | 2026-10-13 | old | x |\n| D9 | 2026-10-13 | closes Q7 | x |\n"
    decisions = DECISIONS.replace("| D2 | 2026-10-14 | again | z |\n", "")
    ids = collect_ids(doc("docs/DECISIONS.md", decisions), doc("PROJECT_DOCUMENTATION.md", ISSUES), doc("docs/decisions-log.md", history))
    assert ids.problems == []  # D1 in both files is not a duplicate
    assert reference_problems([doc("README.md", "Per D9 (Q7 closed).")], ids, empty("ids", "ref")) == []


# ── API ──


def test_endpoint_rows_expand_methods_relative_suffixes_and_drop_query_strings():
    [table] = tables(doc(
        "PROJECT_DOCUMENTATION.md",
        "| Method | Path | Who |\n|---|---|---|\n| GET / PUT | `/api/cv/{id}` | Seeker |\n"
        "| POST | `/api/o/{id}/accept` · `/reject` | Seeker |\n| GET | `/api/r?limit=20` | Anyone |\n"
        "| POST / PUT | `/api/a`, `/api/a/{id}` | Company |",
    ))
    rows = [row_operations(table, line, cells) for line, cells in table.rows]
    assert [d.op for d in rows[0][0]] == [("GET", "/api/cv/{id}"), ("PUT", "/api/cv/{id}")]
    assert [d.op for d in rows[1][0]] == [("POST", "/api/o/{id}/accept"), ("POST", "/api/o/{id}/reject")]
    assert [d.op for d in rows[2][0]] == [("GET", "/api/r")]
    assert rows[3] == ([], ["PROJECT_DOCUMENTATION.md:6: 2 methods with 2 paths is ambiguous. Split the row into one row per path."])


def test_who_cells():
    assert who_kinds("Anyone (token optional)") == {"optional"}
    assert who_kinds("Anyone") == {"public", "optional"}
    assert who_kinds("Company (own job)") == {"company"}
    assert who_kinds("Logged in. Filters by seeker") == {"login"}
    assert who_kinds("Recruiter") is None


def test_api_guard_reports_a_wrong_who_a_phantom_and_an_undocumented_endpoint():
    docs = [
        doc("PROJECT_DOCUMENTATION.md", "| Method | Path | Who |\n|---|---|---|\n| GET | `/api/a` | Company |\n| GET | `/api/gone` | Anyone |"),
        doc("README.md", "| Method | Endpoint | Description |\n|---|---|---|\n| GET | `/api/a` | x |"),
    ]
    routes = {("GET", "/api/a"): Route("optional", "backend/app/api/v1/a.py:10"), ("POST", "/api/b"): Route("login", "backend/app/api/v1/b.py:20")}
    assert api_problems(docs, routes, empty("api_undocumented", "endpoint")) == [
        "PROJECT_DOCUMENTATION.md:3 says GET /api/a is for 'Company' (needs a company user (CompanyUser)); the route takes an "
        "optional token (OptionalUser) (backend/app/api/v1/a.py:10). The code is the reference (D87): update the doc to match the route, "
        "unless the route looks like a bug (then report it to Long).",
        "PROJECT_DOCUMENTATION.md:4 documents GET /api/gone, which no route serves. Remove the row from the doc, or report the missing route to Long if its absence looks like a bug (D87).",
        "Undocumented endpoint POST /api/b (backend/app/api/v1/b.py:20). Add a row to the Method/Path/Who table in "
        "PROJECT_DOCUMENTATION.md §4.1, or allowlist it in backend/tests/docs/allowlist.yaml [api_undocumented] with a reason.",
    ]


def test_public_sentence_guard_names_what_is_missing_and_what_is_wrong():
    routes = {
        ("POST", "/api/auth/register"): Route("public", "x.py:1"),
        ("POST", "/api/auth/login"): Route("public", "x.py:2"),
        ("GET", "/health"): Route("public", "x.py:3"),
        ("GET", "/api/jobs"): Route("optional", "x.py:4"),
        ("GET", "/api/jobs/{job_id}/criteria"): Route("optional", "x.py:5"),
        ("GET", "/api/cv/me"): Route("login", "x.py:6"),
    }
    text = "All endpoints except register, login, `/health`, `GET /api/jobs` and `GET /api/cv/me` need `Authorization: Bearer <token>`."
    [problem] = public_sentence_problems([doc("README.md", text)], routes)
    assert problem.startswith("README.md:1 lists the endpoints that need no token.")
    assert "Not listed but tokenless in code: GET /api/jobs/{job_id}/criteria (x.py:5)" in problem
    assert "listed but needing a token in code: GET /api/cv/me (x.py:6)" in problem


# ── Env ──

SOURCE = '''
import os
from pathlib import Path

DEFAULT = "d"
REPO_ROOT = Path(".")
a = env_or_default("A", "1")
b = os.getenv("B", "x")
c = (os.getenv("C") or "").strip() or DEFAULT
d = os.environ["D"]
os.environ["E"] = "written, not read"
f = Path(env_or_default("F", str(REPO_ROOT / "data" / "f.yaml")))
g = os.environ.get("G", compute())
'''
COMPOSE = """x-backend: &backend
  build: .
  environment:
    APP_PORT: ${APP_PORT:-8000}
    FIXED: "1"
services:
  db:
    image: postgres:16
    environment:
      POSTGRES_USER: ${DB_USER:-postgres}
  app:
    <<: *backend
    ports:
      - "${COMPOSE_PORT:-3000}:3000"
"""


def test_env_readers_and_their_defaults_from_the_ast():
    got = {(r.name, "?" if r.default is UNKNOWN else r.default) for r in readers_in(SOURCE, "x.py")}
    assert got == {("A", "1"), ("B", "x"), ("C", "d"), ("D", None), ("F", "data/f.yaml"), ("G", "?")}


def test_agent_readers_use_the_get_helper_and_only_in_the_agent_folder():
    source = """
def f(env):
    a = _get(env, "A_ONE", "x")
    b = _get(env, "B_TWO")
    c = _number(env, "C_THREE", 3.0, 1, 5)
    d = _get(env, name)
"""
    got ={(r.name, "?" if r.default is UNKNOWN else r.default) for r in readers_in(source, "interview_agent/config.py")}
    assert got == {("A_ONE", "x"), ("B_TWO", None), ("C_THREE", "?")}
    assert readers_in(source, "backend/app/x.py") == []  # `_get` means something else elsewhere


def test_env_guard_wants_a_reference_row_for_an_agent_setting_only_when_compose_sets_it():
    readers = [Reader("AGENT_ONLY", "interview_agent/config.py:3", None), Reader("AGENT_PASSED", "interview_agent/config.py:4", None)]
    compose = Compose({"AGENT_PASSED": ("", "docker-compose.yml:9"), "INTERVIEW_AGENT_AI_MODE": ("x", "docker-compose.yml:10")}, {})
    example = {"INTERVIEW_AGENT_AI_MODE": ("", 7, True)}  # a Compose-only name is known to .env.example as well
    table = "| Variable | Default | Notes |\n|---|---|---|\n| `INTERVIEW_AGENT_AI_MODE` | — | |"
    assert env_problems([doc("PROJECT_DOCUMENTATION.md", table)], readers, compose, example, empty("env_undocumented", "name")) == [
        "AGENT_PASSED is read or set at interview_agent/config.py:4 but has no row in an env table with a Default column "
        "(PROJECT_DOCUMENTATION.md §9). Add the row, or allowlist it in backend/tests/docs/allowlist.yaml [env_undocumented] with a reason.",
    ]


def test_compose_substitutions_and_the_environment_of_built_services_only():
    compose = compose_vars(COMPOSE)
    assert {k: v[0] for k, v in compose.substitutions.items()} == {"APP_PORT": "8000", "DB_USER": "postgres", "COMPOSE_PORT": "3000"}
    assert compose.environment == {"APP_PORT": "docker-compose.yml:4", "FIXED": "docker-compose.yml:5"}


def test_env_guard_reports_a_wrong_default_a_phantom_an_undocumented_and_a_stale_example_variable():
    readers = [Reader("ALPHA", "backend/app/x.py:3", "1"), Reader("BETA", "backend/app/x.py:4", None)]
    compose = Compose({"COMPOSE_PORT": ("3000", "docker-compose.yml:9")}, {})
    example = {"ALPHA": ("1", 5, False), "OLD_VAR": ("x", 6, False)}
    table = "| Variable | Default | Notes |\n|---|---|---|\n| `ALPHA` | `2` | |\n| `COMPOSE_PORT` | `3000` | |\n| `GHOST` | — | |"
    assert env_problems([doc("PROJECT_DOCUMENTATION.md", table)], readers, compose, example, empty("env_undocumented", "name")) == [
        "PROJECT_DOCUMENTATION.md:3 says ALPHA defaults to '2'; it defaults to '1' at backend/app/x.py:3. "
        "The code is the reference (D87): update the doc, unless the code looks like a bug (then report it to Long).",
        "PROJECT_DOCUMENTATION.md:5 documents GHOST, which no code or Compose reads. Remove it from the doc, or report it to Long if the missing reader looks like a bug (D87).",
        "BETA is read or set at backend/app/x.py:4 but has no row in an env table with a Default column (PROJECT_DOCUMENTATION.md §9). "
        "Add the row, or allowlist it in backend/tests/docs/allowlist.yaml [env_undocumented] with a reason.",
        ".env.example:6 lists OLD_VAR, which no code reads. Remove it from .env.example or read it in the code.",
    ]


def test_env_code_block_must_mirror_env_example():
    example = example_vars("DB_PORT=5433\n# LLM_MODEL=x\n")
    assert env_block_problems([doc("README.md", "```env\nDB_PORT=5432\nLLM_MODEL=x\n```")], example) == [
        "README.md:2 shows DB_PORT=5432; .env.example:1 has DB_PORT=5433. Make the doc match .env.example.",
        "README.md:3 shows LLM_MODEL=x, but .env.example has no LLM_MODEL= line. Show the .env.example line, or add it there.",
    ]


# ── Constants and claims ──


def test_constant_guard_reports_a_wrong_value_and_an_unknown_name():
    d = doc(
        "PROJECT_DOCUMENTATION.md",
        "| Constant | Value | Status |\n|---|---|---|\n| `RECO_MIN_FIT` / `RECO_MIN_PREF` | `45` / `40` | Current |\n\n"
        "At most `RECO_MAX_NEW_EVALUATIONS` (10) per call; `NO_SUCH_LIMIT` = `3`.",
    )
    problems = constant_problems([d], empty("constants", "name"), env_names=set())
    assert len(problems) == 2
    assert problems[0].startswith("PROJECT_DOCUMENTATION.md:3 says RECO_MIN_FIT = 45; the code has 40 (backend/app/core/config.py:")
    assert REFERENCE in problems[0]
    assert problems[1].startswith("PROJECT_DOCUMENTATION.md:5 names `NO_SUCH_LIMIT`, which is neither a Settings field")


def test_claim_guard_reports_a_changed_number_and_a_lost_sentence():
    claims = (Claim("fit", r"Fit ≥ (\d+)", lambda: (40,), "config.py RECO_MIN_FIT"), Claim("gone", r"never written (\d+)", lambda: (1,), "x"))
    problems = claim_problems([doc("README.md", "Recommend when Fit ≥ 45.")], claims)
    assert problems[0] == (
        "README.md:1 says 'Fit ≥ 45'; the code has 40 (config.py RECO_MIN_FIT). The code is the reference (D87): update the doc to match the code, "
        "unless the code looks like a bug (then report it to Long)."
    )
    assert problems[1].startswith("Claim 'gone' is not in any doc any more")
    assert len(problems) == 2


# ── Numbers ──


def test_account_and_migration_guards():
    d = doc("README.md", "Log in as `hr@a.test` or `ghost@demo.test`, password `demo9999`.\nMigrations 0001 … 0010; migration `0042`.")
    problems = account_problems([d], {"hr@a.test": 10, "seeker@demo.test": 11}, "demo1234")
    assert problems[0] == "README.md:1 names the demo account ghost@demo.test, which scripts/seed.py does not create. Fix the doc or the seed."
    assert problems[1].startswith("README.md:1 gives the demo password demo9999; scripts/seed.py")
    assert problems[2] == "scripts/seed.py:11 creates seeker@demo.test, which no doc lists. Add it to the demo accounts in the README, or drop it from the seed."
    assert migration_problems([d], ["0001", "0002", "0011"]) == [
        "README.md:2 gives the migrations as 0001 … 0010; backend/migrations/versions runs 0001 … 0011. Fix the doc.",
        "README.md:2 mentions migration 0042, which backend/migrations/versions does not have. Fix the doc.",
    ]


def test_test_count_guard_flags_counts_in_prose_and_code_blocks():
    d = doc(
        "README.md",
        "Expected: `12 passed, 3 skipped`.\nRun the 8 tests in e5.\n```\n40 passed in 2.1s\n```\n"
        "Ask 3–10 questions; 5 pages; connection to port 5432 failed.",
    )
    problems = count_problems([d])
    assert [p.split(" gives")[0] for p in problems] == ["README.md:1", "README.md:1", "README.md:2", "README.md:4"]
    assert problems[0] == (
        "README.md:1 gives a test count ('12 passed'). Counts go stale: describe what must pass instead, "
        "and use `pytest --collect-only -q | tail -1` to count."
    )


# ── Tree ──

TREE = """Intro.
```
CareerSync/
├── README.md, .env.example      # comma list; this is a comment, gone.md
├── app/
│   ├── main.py                  # entry
│   │                            # a continued comment
│   └── api/v1/                  # a/b entry: lists api/ too
│       └── jobs.py
└── web/
    └── src/
```
"""


def test_tree_parser_reads_levels_paths_comma_lists_and_comments():
    d = doc("PROJECT_DOCUMENTATION.md", TREE)
    [(_, fence, body)] = trees([d])
    entries, problems = parse_tree(d, body)
    assert fence == 2 and problems == []
    assert entries == [
        Entry("README.md", False, 4),
        Entry(".env.example", False, 4),
        Entry("app", True, 5),
        Entry("app/main.py", False, 6),
        Entry("app/api/v1", True, 8),
        Entry("app/api/v1/jobs.py", False, 9),
        Entry("web", True, 10),
        Entry("web/src", True, 11),
    ]


def test_tree_parser_reports_bad_indentation_and_children_of_a_file():
    d = doc("a.md", "```\nCareerSync/\n├── a.txt\n│   └── b.txt\n├── c/\n│  └── d.txt\nloose text\n```")
    [(_, _, body)] = trees([d])
    entries, problems = parse_tree(d, body)
    assert [e.path for e in entries] == ["a.txt", "c"]
    assert problems == [
        "a.md:4 is indented below an entry that is not a folder (folders end with /). Fix the tree.",
        "a.md:6 is not indented by 4 characters (│ or spaces) per level. Fix the line.",
        "a.md:7 is not a tree line (├── or └── after 4 characters per level). Fix the line.",
    ]


def test_tree_guard_reports_missing_entries_wrong_kinds_unlisted_folders_and_stale_omissions():
    d = doc("PROJECT_DOCUMENTATION.md", TREE)
    [(_, fence, body)] = trees([d])
    entries, _ = parse_tree(d, body)
    files = {"README.md", ".env.example", "app/main.py", "web", "LICENSE", "tools/x/y.py"}
    dirs = {"app", "app/api", "app/api/v1", "app/models", "app/models/deep", "tools", "tools/x"}
    allowed = Allowlist("tree_omitted", "path", {"tree_omitted": [
        {"path": "tools", "reason": "local helper scripts"}, {"path": "app/main.py", "reason": "old"}
    ]})
    problems = tree_problems(d, fence, entries, files, dirs, allowed) + allowed.problems()
    assert problems == [
        "PROJECT_DOCUMENTATION.md:9 lists app/api/v1/jobs.py, which is not in the repo (missing, or local/generated and "
        "skipped). Fix the tree or restore the file.",
        "PROJECT_DOCUMENTATION.md:10 lists web/ as a folder, but it is a file. Drop the / in the tree.",
        "PROJECT_DOCUMENTATION.md:11 lists web/src/, which is not in the repo (missing, or local/generated and skipped). "
        "Fix the tree or restore the file.",
        "PROJECT_DOCUMENTATION.md:2 the folder tree does not list LICENSE. Add it to the tree, or allowlist it in "
        "backend/tests/docs/allowlist.yaml [tree_omitted] with a reason.",
        "PROJECT_DOCUMENTATION.md:2 the folder tree does not list app/models/. Add it to the tree, or allowlist it in "
        "backend/tests/docs/allowlist.yaml [tree_omitted] with a reason.",
        "allowlist.yaml [tree_omitted] 'app/main.py' no longer matches any difference. Remove the entry.",
    ]


def test_repo_walk_skips_local_generated_and_tool_folders(tmp_path):
    for rel in ("README.md", ".env", ".env.example", "AGENTS.md", ".github/workflows/ci.yml", ".claude/x.json",
                ".venv/lib.py", "frontend/node_modules/m.js", "frontend/dist/i.js", "ai/__pycache__/a.pyc", "ai/a.py"):
        (tmp_path / rel).parent.mkdir(parents=True, exist_ok=True)
        (tmp_path / rel).write_text("x", encoding="utf-8")
    files, dirs = repo_paths(tmp_path)
    assert files == {"README.md", ".env.example", ".github/workflows/ci.yml", "ai/a.py"}
    assert dirs == {".github", ".github/workflows", "frontend", "ai"}


# ── Language ──


def test_language_guard_finds_vietnamese_letters_but_allows_korean_and_french_accents():
    assert vietnamese_words("Đã chốt: “thay D6”, **không** làm.") == ["Đã", "chốt", "không"]
    assert vietnamese_words("chốt") == ["chốt"]  # decomposed marks are normalized first
    assert vietnamese_words("인재 추천 (talent recommendation), résumé, café, 매우 적합") == []
    # Shared accents alone pass: a word such as "và" or "chú" is only caught next to a Vietnamese-specific letter
    assert vietnamese_words("và chú") == []


def test_language_guard_reports_prose_and_code_lines_with_the_words():
    d = doc("README.md", "# Title\nSeekers see bands.\nQuyết định đã chốt.\n```\nghi chú: đã sửa\n```")
    assert language_problems([d]) == [
        "README.md:3 has Vietnamese text: 'Quyết', 'định', 'đã' (+1 more). Markdown docs are English "
        "(docs/DECISIONS.md D40): translate the line; Korean terms stay, with an English gloss at first use.",
        "README.md:5 has Vietnamese text: 'đã', 'sửa'. Markdown docs are English (docs/DECISIONS.md D40): translate "
        "the line; Korean terms stay, with an English gloss at first use.",
    ]
