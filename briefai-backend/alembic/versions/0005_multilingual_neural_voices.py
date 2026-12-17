"""Upgrade default neural voices to expressive Multilingual neural models.

Revision ID: 0005_multilingual_neural_voices
Revises: 0004_region_filtering
Create Date: 2026-11-13 08:52:00

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0005_multilingual_neural_voices"
down_revision: str | None = "0004_region_filtering"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_OLD_DEFAULT = "en-US-AndrewNeural"
_NEW_DEFAULT = "en-US-AndrewMultilingualNeural"


def upgrade() -> None:
    with op.batch_alter_table("profile") as batch_op:
        batch_op.alter_column(
            "voice",
            existing_type=sa.String(64),
            existing_nullable=False,
            server_default=_NEW_DEFAULT,
        )

    with op.batch_alter_table("preference") as batch_op:
        batch_op.alter_column(
            "voice",
            existing_type=sa.String(64),
            existing_nullable=False,
            server_default=_NEW_DEFAULT,
        )
        batch_op.alter_column(
            "voice_id",
            existing_type=sa.String(64),
            existing_nullable=False,
            server_default=_NEW_DEFAULT,
        )

    with op.batch_alter_table("briefing") as batch_op:
        batch_op.alter_column(
            "voice",
            existing_type=sa.String(64),
            existing_nullable=False,
            server_default=_NEW_DEFAULT,
        )

    with op.batch_alter_table("audio_asset") as batch_op:
        batch_op.alter_column(
            "voice",
            existing_type=sa.String(64),
            existing_nullable=False,
            server_default=_NEW_DEFAULT,
        )

    for table in ("profile", "preference", "briefing", "audio_asset"):
        op.execute(
            sa.text(
                f"UPDATE {table} SET voice = :new_v WHERE voice = :old_v"
            ).bindparams(new_v=_NEW_DEFAULT, old_v=_OLD_DEFAULT)
        )
    op.execute(
        sa.text(
            "UPDATE preference SET voice_id = :new_v WHERE voice_id = :old_v"
        ).bindparams(new_v=_NEW_DEFAULT, old_v=_OLD_DEFAULT)
    )


def downgrade() -> None:
    for table in ("profile", "preference", "briefing", "audio_asset"):
        op.execute(
            sa.text(
                f"UPDATE {table} SET voice = :old_v WHERE voice = :new_v"
            ).bindparams(old_v=_OLD_DEFAULT, new_v=_NEW_DEFAULT)
        )
    op.execute(
        sa.text(
            "UPDATE preference SET voice_id = :old_v WHERE voice_id = :new_v"
        ).bindparams(old_v=_OLD_DEFAULT, new_v=_NEW_DEFAULT)
    )

    with op.batch_alter_table("audio_asset") as batch_op:
        batch_op.alter_column(
            "voice",
            existing_type=sa.String(64),
            existing_nullable=False,
            server_default=_OLD_DEFAULT,
        )

    with op.batch_alter_table("briefing") as batch_op:
        batch_op.alter_column(
            "voice",
            existing_type=sa.String(64),
            existing_nullable=False,
            server_default=_OLD_DEFAULT,
        )

    with op.batch_alter_table("preference") as batch_op:
        batch_op.alter_column(
            "voice_id",
            existing_type=sa.String(64),
            existing_nullable=False,
            server_default=_OLD_DEFAULT,
        )
        batch_op.alter_column(
            "voice",
            existing_type=sa.String(64),
            existing_nullable=False,
            server_default=_OLD_DEFAULT,
        )

    with op.batch_alter_table("profile") as batch_op:
        batch_op.alter_column(
            "voice",
            existing_type=sa.String(64),
            existing_nullable=False,
            server_default=_OLD_DEFAULT,
        )
