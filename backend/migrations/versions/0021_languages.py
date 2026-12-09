"""Product languages (docs/DECISIONS.md D119): the user's language, the job's language, and the language of each cached AI result
and practice interview. Existing rows were made in English, so every column starts as `en`."""
import sqlalchemy as sa
from alembic import op

revision = "0021"
down_revision = "0020"
branch_labels = None
depends_on = None

_CHECK = "{} IN ('en', 'ko', 'vi')"
# (table, column): every one is a two-letter code, `en` by default
_COLUMNS = (
    ("users", "locale"),
    ("job_postings", "language"),
    ("job_requirement_analyses", "language"),
    ("career_contents", "language"),
    ("cv_reviews", "language"),
    ("interview_sessions", "language"),
)
# The cache keys that now include the language: (table, constraint, columns before)
_KEYS = (
    ("career_contents", "uq_career_contents_key", ["seeker_id", "job_id", "cv_profile_id", "kind", "prompt_version", "method"]),
    ("cv_reviews", "uq_cv_reviews_key", ["cv_document_id", "prompt_version", "method"]),
)


def upgrade() -> None:
    for table, column in _COLUMNS:
        op.add_column(table, sa.Column(column, sa.String(2), nullable=False, server_default="en"))
        op.create_check_constraint(f"ck_{table}_{column}", table, _CHECK.format(column))
    for table, name, columns in _KEYS:
        op.drop_constraint(name, table, type_="unique")
        op.create_unique_constraint(name, table, [*columns, "language"])


def downgrade() -> None:
    for table, name, columns in _KEYS:
        # Cached results in another language would collide on the old key; they are only a cache, and are made again
        op.execute(sa.text(f"DELETE FROM {table} WHERE language <> 'en'"))
        op.drop_constraint(name, table, type_="unique")
        op.create_unique_constraint(name, table, columns)
    for table, column in reversed(_COLUMNS):
        op.drop_constraint(f"ck_{table}_{column}", table, type_="check")
        op.drop_column(table, column)
