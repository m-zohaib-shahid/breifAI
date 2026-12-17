"""Add country_code to profile/preference and region to source/story/article.

Revision ID: 0004_region_filtering
Revises: 0003_language_voice_preferences
Create Date: 2026-11-13 08:32:00

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0004_region_filtering"
down_revision: str | None = "0003_language_voice_preferences"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("profile") as batch_op:
        batch_op.add_column(
            sa.Column(
                "country_code",
                sa.String(16),
                nullable=False,
                server_default="global",
            )
        )

    with op.batch_alter_table("preference") as batch_op:
        batch_op.add_column(
            sa.Column(
                "country_code",
                sa.String(16),
                nullable=False,
                server_default="global",
            )
        )

    with op.batch_alter_table("source") as batch_op:
        batch_op.add_column(
            sa.Column(
                "region",
                sa.String(16),
                nullable=False,
                server_default="global",
            )
        )
        batch_op.create_index("idx_source_region", ["region"])

    with op.batch_alter_table("story") as batch_op:
        batch_op.add_column(
            sa.Column(
                "region",
                sa.String(16),
                nullable=False,
                server_default="global",
            )
        )

    with op.batch_alter_table("article") as batch_op:
        batch_op.add_column(
            sa.Column(
                "region",
                sa.String(16),
                nullable=False,
                server_default="global",
            )
        )


def downgrade() -> None:
    with op.batch_alter_table("article") as batch_op:
        batch_op.drop_column("region")

    with op.batch_alter_table("story") as batch_op:
        batch_op.drop_column("region")

    with op.batch_alter_table("source") as batch_op:
        batch_op.drop_index("idx_source_region")
        batch_op.drop_column("region")

    with op.batch_alter_table("preference") as batch_op:
        batch_op.drop_column("country_code")

    with op.batch_alter_table("profile") as batch_op:
        batch_op.drop_column("country_code")
