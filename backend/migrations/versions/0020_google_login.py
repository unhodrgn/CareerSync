"""Log in with Google (docs/DECISIONS.md D107): the linked Google account, and no password for an account made with Google."""
import sqlalchemy as sa
from alembic import op

revision = "0020"
down_revision = "0019"
branch_labels = None
depends_on = None

# Not an Argon2 hash, so no password matches it: the downgrade keeps Google-only accounts, unable to log in with a password
_NO_PASSWORD = "!google-only"


def upgrade() -> None:
    op.add_column("users", sa.Column("google_sub", sa.String(255), nullable=True))
    op.create_unique_constraint("uq_users_google_sub", "users", ["google_sub"])
    op.alter_column("users", "password_hash", existing_type=sa.String(255), nullable=True)


def downgrade() -> None:
    op.execute(sa.text("UPDATE users SET password_hash = :mark WHERE password_hash IS NULL").bindparams(mark=_NO_PASSWORD))
    op.alter_column("users", "password_hash", existing_type=sa.String(255), nullable=False)
    op.drop_constraint("uq_users_google_sub", "users", type_="unique")
    op.drop_column("users", "google_sub")
