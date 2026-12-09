"""Migration 0021 (docs/DECISIONS.md D119): a language on users, jobs, cached AI results and practice interviews. The PostgreSQL DDL is
rendered as text, as in test_interview_migration.py; the language columns of the models are compared with it."""
import importlib.util
import io
from pathlib import Path

from alembic.migration import MigrationContext
from alembic.operations import Operations

import app.models  # noqa: F401  (registers every table on Base.metadata)
from app.db.session import Base

FILE = Path(__file__).resolve().parents[1] / "migrations" / "versions" / "0021_languages.py"
COLUMNS = {
    "users": "locale",
    "job_postings": "language",
    "job_requirement_analyses": "language",
    "career_contents": "language",
    "cv_reviews": "language",
    "interview_sessions": "language",
}


def load():
    spec = importlib.util.spec_from_file_location("migration_0021", FILE)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def render(step: str) -> str:
    out = io.StringIO()
    with Operations.context(MigrationContext.configure(dialect_name="postgresql", opts={"as_sql": True, "output_buffer": out})):
        getattr(load(), step)()
    return " ".join(out.getvalue().split())


def test_the_revision_follows_0020():
    module = load()
    assert (module.revision, module.down_revision) == ("0021", "0020")


def test_upgrade_adds_each_language_column_with_its_check_as_the_models_have_them():
    sql = render("upgrade")
    for table, column in COLUMNS.items():
        assert f"ALTER TABLE {table} ADD COLUMN {column} VARCHAR(2) DEFAULT 'en' NOT NULL" in sql
        assert f"ALTER TABLE {table} ADD CONSTRAINT ck_{table}_{column} CHECK ({column} IN ('en', 'ko', 'vi'))" in sql
        model = Base.metadata.tables[table]
        assert model.c[column].server_default.arg == "en" and not model.c[column].nullable
        assert f"ck_{table}_{column}" in {c.name for c in model.constraints}


def test_the_cache_keys_include_the_language_and_the_downgrade_drops_other_languages_first():
    up, down = render("upgrade"), render("downgrade")
    assert "ADD CONSTRAINT uq_career_contents_key UNIQUE (seeker_id, job_id, cv_profile_id, kind, prompt_version, method, language)" in up
    assert "ADD CONSTRAINT uq_cv_reviews_key UNIQUE (cv_document_id, prompt_version, method, language)" in up
    for table in ("career_contents", "cv_reviews"):
        key = next(c for c in Base.metadata.tables[table].constraints if c.name == f"uq_{table}_key")
        assert [c.name for c in key.columns][-1] == "language"
        assert down.index(f"DELETE FROM {table} WHERE language <> 'en'") < down.index(f"ALTER TABLE {table} ADD CONSTRAINT uq_{table}_key")
    for table, column in COLUMNS.items():
        assert f"ALTER TABLE {table} DROP COLUMN {column}" in down
