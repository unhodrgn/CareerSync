"""Add career_llm_leases for short-transaction LLM lease coordination."""
import sqlalchemy as sa
from alembic import op

revision = "0015"
down_revision = "0014"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "career_llm_leases",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("seeker_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("resource_key", sa.String(120), nullable=False),
        sa.Column("lease_token", sa.String(64), nullable=False),
        sa.Column("lease_until", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("resource_key", name="uq_career_llm_leases_resource_key"),
    )
    op.create_index("ix_career_llm_leases_seeker_id", "career_llm_leases", ["seeker_id"])
    op.create_index("ix_career_llm_leases_lease_until", "career_llm_leases", ["lease_until"])


def downgrade() -> None:
    op.drop_index("ix_career_llm_leases_lease_until", table_name="career_llm_leases")
    op.drop_index("ix_career_llm_leases_seeker_id", table_name="career_llm_leases")
    op.drop_table("career_llm_leases")
