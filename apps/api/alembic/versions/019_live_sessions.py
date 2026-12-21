"""Workspace live preparation sessions."""

import sqlalchemy as sa

from alembic import op

revision = "019"
down_revision = "018"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "live_sessions",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "workspace_id",
            sa.Uuid(),
            sa.ForeignKey("workspaces.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("title", sa.String(120), nullable=False),
        sa.Column("starts_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("product_id", sa.Uuid(), sa.ForeignKey("products.id", ondelete="SET NULL")),
        sa.Column("script_id", sa.Uuid(), sa.ForeignKey("scripts.id", ondelete="SET NULL")),
        sa.Column(
            "confirmed_script_id", sa.Uuid(), sa.ForeignKey("scripts.id", ondelete="SET NULL")
        ),
    )
    op.create_index(
        "ix_live_sessions_workspace_start", "live_sessions", ["workspace_id", "starts_at"]
    )


def downgrade() -> None:
    op.drop_table("live_sessions")
