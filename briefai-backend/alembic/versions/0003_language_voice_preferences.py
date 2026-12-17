"""Add language, voice, and idempotency_key columns for user customization.

Revision ID: 0003_language_voice_preferences
Revises: 0002_rls_policies
Create Date: 2026-11-13 08:10:00

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0003_language_voice_preferences"
down_revision: str | None = "0002_rls_policies"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("profile") as batch_op:
        batch_op.add_column(
            sa.Column("language", sa.String(16), nullable=False, server_default="en")
        )
        batch_op.add_column(
            sa.Column(
                "voice",
                sa.String(64),
                nullable=False,
                server_default="en-US-AndrewNeural",
            )
        )

    with op.batch_alter_table("preference") as batch_op:
        batch_op.add_column(
            sa.Column("language", sa.String(16), nullable=False, server_default="en")
        )
        batch_op.add_column(
            sa.Column(
                "voice",
                sa.String(64),
                nullable=False,
                server_default="en-US-AndrewNeural",
            )
        )

    with op.batch_alter_table("briefing") as batch_op:
        batch_op.add_column(
            sa.Column("language", sa.String(16), nullable=False, server_default="en")
        )
        batch_op.add_column(
            sa.Column(
                "voice",
                sa.String(64),
                nullable=False,
                server_default="en-US-AndrewNeural",
            )
        )
        batch_op.add_column(
            sa.Column("idempotency_key", sa.String(128), nullable=True)
        )
        batch_op.create_unique_constraint(
            "uq_briefing_idempotency_key", ["idempotency_key"]
        )
        batch_op.create_index("idx_briefing_idempotency_key", ["idempotency_key"])

    with op.batch_alter_table("audio_asset") as batch_op:
        batch_op.add_column(
            sa.Column("language", sa.String(16), nullable=False, server_default="en")
        )
        batch_op.add_column(
            sa.Column(
                "voice",
                sa.String(64),
                nullable=False,
                server_default="en-US-AndrewNeural",
            )
        )
        batch_op.add_column(
            sa.Column("idempotency_key", sa.String(128), nullable=True)
        )
        batch_op.create_index("idx_audio_asset_idempotency_key", ["idempotency_key"])


def downgrade() -> None:
    with op.batch_alter_table("audio_asset") as batch_op:
        batch_op.drop_index("idx_audio_asset_idempotency_key")
        batch_op.drop_column("idempotency_key")
        batch_op.drop_column("voice")
        batch_op.drop_column("language")

    with op.batch_alter_table("briefing") as batch_op:
        batch_op.drop_index("idx_briefing_idempotency_key")
        batch_op.drop_constraint("uq_briefing_idempotency_key", type_="unique")
        batch_op.drop_column("idempotency_key")
        batch_op.drop_column("voice")
        batch_op.drop_column("language")

    with op.batch_alter_table("preference") as batch_op:
        batch_op.drop_column("voice")
        batch_op.drop_column("language")

    with op.batch_alter_table("profile") as batch_op:
        batch_op.drop_column("voice")
        batch_op.drop_column("language")
