"""Add Stage 2A scalability tables: pgvector CV chunks, durable worker lease, DB quotas, rate limits, talent aliases."""
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0016"
down_revision = "0015"
branch_labels = None
depends_on = None


class _VectorCol(sa.types.UserDefinedType):
    cache_ok = True

    def get_col_spec(self, **_kw):
        return "vector"


def upgrade() -> None:
    bind = op.get_bind()
    is_pg = bind.dialect.name == "postgresql"
    if is_pg:
        op.execute("CREATE EXTENSION IF NOT EXISTS vector")

    embedding_col_type = _VectorCol() if is_pg else sa.JSON()

    op.create_table(
        "cv_document_chunks",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("cv_document_id", sa.Integer(), sa.ForeignKey("cv_documents.id", ondelete="CASCADE"), nullable=False),
        sa.Column("chunk_index", sa.SmallInteger(), nullable=False),
        sa.Column("section", sa.String(30), nullable=False),
        sa.Column("text", sa.Text(), nullable=False),
        sa.Column("embedding_model", sa.String(100), nullable=False),
        sa.Column("embedding", embedding_col_type, nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("cv_document_id", "embedding_model", "chunk_index", name="uq_cv_document_chunks_doc_model_idx"),
    )
    op.create_index("ix_cv_document_chunks_cv_document_id", "cv_document_chunks", ["cv_document_id"])

    op.add_column("evaluations", sa.Column("worker_lease_until", sa.DateTime(timezone=True), nullable=True))
    op.create_index("ix_evaluations_status_queued_at", "evaluations", ["status", "queued_at"])

    op.create_table(
        "daily_quotas",
        sa.Column("scope_type", sa.String(20), nullable=False),
        sa.Column("scope_id", sa.Integer(), nullable=False),
        sa.Column("kst_day", sa.Date(), nullable=False),
        sa.Column("kind", sa.String(40), nullable=False),
        sa.Column("used", sa.Integer(), server_default="0", nullable=False),
        sa.Column("quota_limit", sa.Integer(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint("scope_type", "scope_id", "kst_day", "kind"),
        sa.CheckConstraint("scope_type IN ('company', 'seeker')", name="ck_daily_quotas_scope_type"),
        sa.CheckConstraint("used >= 0 AND used <= quota_limit", name="ck_daily_quotas_bounds"),
    )

    op.create_table(
        "rate_limit_buckets",
        sa.Column("bucket_key", sa.String(160), primary_key=True),
        sa.Column("window_start", sa.DateTime(timezone=True), nullable=False),
        sa.Column("count", sa.Integer(), server_default="0", nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("count >= 0", name="ck_rate_limit_buckets_count"),
    )

    op.create_table(
        "talent_aliases",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("company_id", sa.Integer(), sa.ForeignKey("companies.id", ondelete="CASCADE"), nullable=False),
        sa.Column("seeker_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("anonymous_id", sa.String(32), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("company_id", "seeker_id", name="uq_talent_aliases_company_seeker"),
        sa.UniqueConstraint("company_id", "anonymous_id", name="uq_talent_aliases_company_anon"),
    )
    op.create_index("ix_talent_aliases_company_id", "talent_aliases", ["company_id"])
    op.create_index("ix_talent_aliases_seeker_id", "talent_aliases", ["seeker_id"])


def downgrade() -> None:
    op.drop_index("ix_talent_aliases_seeker_id", table_name="talent_aliases")
    op.drop_index("ix_talent_aliases_company_id", table_name="talent_aliases")
    op.drop_table("talent_aliases")
    op.drop_table("rate_limit_buckets")
    op.drop_table("daily_quotas")
    op.drop_index("ix_evaluations_status_queued_at", table_name="evaluations")
    op.drop_column("evaluations", "worker_lease_until")
    op.drop_index("ix_cv_document_chunks_cv_document_id", table_name="cv_document_chunks")
    op.drop_table("cv_document_chunks")
    _ = postgresql  # keep import available if extended
