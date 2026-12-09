"""Drop talent_aliases: no code reads or writes it (offer creation matches the keyed-hash anonymous ID over seeker IDs)."""
import sqlalchemy as sa
from alembic import op

revision = "0017"
down_revision = "0016"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.drop_index("ix_talent_aliases_seeker_id", table_name="talent_aliases")
    op.drop_index("ix_talent_aliases_company_id", table_name="talent_aliases")
    op.drop_table("talent_aliases")


def downgrade() -> None:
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
