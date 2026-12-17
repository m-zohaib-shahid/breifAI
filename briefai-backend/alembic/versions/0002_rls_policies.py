"""Supabase Row Level Security (RLS) policies for user data isolation.

Revision ID: 0002_rls_policies
Revises: 0001_initial_schema
Create Date: 2026-11-03 07:05:00

"""

from collections.abc import Sequence

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0002_rls_policies"
down_revision: str | None = "0001_initial_schema"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

USER_TABLES = [
    "profile",
    "preference",
    "briefing",
    "briefing_item",
    "audio_asset",
    "listen_event",
]

PUBLIC_TABLES = [
    "source",
    "story",
    "article",
    "credibility_score",
]


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name != "postgresql":
        # SQLite / other dialects do not support PostgreSQL RLS syntax
        return

    # 1. Enable RLS on all domain tables
    for table in USER_TABLES + PUBLIC_TABLES:
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY;")

    # 2. Profile RLS: users manage only their own profile
    op.execute("""
        CREATE POLICY "profile_owner_policy" ON profile
        FOR ALL USING (auth.uid() = id);
    """)

    # 3. Preference RLS: users access only their own preferences
    op.execute("""
        CREATE POLICY "preference_owner_policy" ON preference
        FOR ALL USING (auth.uid() = profile_id);
    """)

    # 4. Briefing RLS: users access only their own briefings
    op.execute("""
        CREATE POLICY "briefing_owner_policy" ON briefing
        FOR ALL USING (auth.uid() = profile_id);
    """)

    # 5. BriefingItem RLS: scoped via briefing profile_id
    op.execute("""
        CREATE POLICY "briefing_item_owner_policy" ON briefing_item
        FOR ALL USING (
            EXISTS (
                SELECT 1 FROM briefing
                WHERE briefing.id = briefing_item.briefing_id
                AND briefing.profile_id = auth.uid()
            )
        );
    """)

    # 6. AudioAsset RLS: scoped via briefing profile_id
    op.execute("""
        CREATE POLICY "audio_asset_owner_policy" ON audio_asset
        FOR ALL USING (
            EXISTS (
                SELECT 1 FROM briefing
                WHERE briefing.id = audio_asset.briefing_id
                AND briefing.profile_id = auth.uid()
            )
        );
    """)

    # 7. ListenEvent RLS: users create and view only their own telemetry
    op.execute("""
        CREATE POLICY "listen_event_owner_policy" ON listen_event
        FOR ALL USING (auth.uid() = profile_id);
    """)

    # 8. Public read-only policies for editorial sources, stories, and articles
    for table in PUBLIC_TABLES:
        op.execute(f"""
            CREATE POLICY "{table}_public_read_policy" ON {table}
            FOR SELECT USING (true);
        """)


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name != "postgresql":
        return

    # Drop public read policies
    for table in PUBLIC_TABLES:
        op.execute(f'DROP POLICY IF EXISTS "{table}_public_read_policy" ON {table};')

    # Drop owner policies
    op.execute('DROP POLICY IF EXISTS "listen_event_owner_policy" ON listen_event;')
    op.execute('DROP POLICY IF EXISTS "audio_asset_owner_policy" ON audio_asset;')
    op.execute('DROP POLICY IF EXISTS "briefing_item_owner_policy" ON briefing_item;')
    op.execute('DROP POLICY IF EXISTS "briefing_owner_policy" ON briefing;')
    op.execute('DROP POLICY IF EXISTS "preference_owner_policy" ON preference;')
    op.execute('DROP POLICY IF EXISTS "profile_owner_policy" ON profile;')

    # Disable RLS on all tables
    for table in USER_TABLES + PUBLIC_TABLES:
        op.execute(f"ALTER TABLE {table} DISABLE ROW LEVEL SECURITY;")
