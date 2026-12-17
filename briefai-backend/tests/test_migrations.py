"""Tests for Alembic migration upgrade head and downgrade base lifecycles."""

import os
import tempfile
from collections.abc import Generator

import pytest
from alembic.config import Config
from sqlalchemy import create_engine, inspect

from alembic import command


@pytest.fixture
def temp_alembic_config() -> Generator[tuple[Config, str], None, None]:
    """Provide a temporary throwaway SQLite file database and Alembic config."""
    with tempfile.NamedTemporaryFile(suffix=".db", delete=False) as tmp_file:
        tmp_path = tmp_file.name

    db_url = f"sqlite:///{tmp_path}"
    base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    ini_path = os.path.join(base_dir, "alembic.ini")
    alembic_cfg = Config(ini_path)
    alembic_cfg.set_main_option("sqlalchemy.url", db_url)
    alembic_cfg.set_main_option("script_location", os.path.join(base_dir, "alembic"))

    yield alembic_cfg, db_url

    if os.path.exists(tmp_path):
        os.remove(tmp_path)


def test_alembic_upgrade_head_and_downgrade_base(
    temp_alembic_config: tuple[Config, str],
) -> None:
    """Validate that alembic upgrade head and alembic downgrade base both succeed."""
    alembic_cfg, db_url = temp_alembic_config
    engine = create_engine(db_url)

    # 1. Upgrade to head
    command.upgrade(alembic_cfg, "head")

    inspector = inspect(engine)
    tables = inspector.get_table_names()

    expected_tables = {
        "profile",
        "preference",
        "source",
        "story",
        "article",
        "credibility_score",
        "briefing",
        "briefing_item",
        "audio_asset",
        "listen_event",
    }
    assert expected_tables.issubset(set(tables))

    profile_cols = {col["name"] for col in inspector.get_columns("profile")}
    pref_cols = {col["name"] for col in inspector.get_columns("preference")}
    source_cols = {col["name"] for col in inspector.get_columns("source")}
    story_cols = {col["name"] for col in inspector.get_columns("story")}
    article_cols = {col["name"] for col in inspector.get_columns("article")}
    briefing_cols = {col["name"] for col in inspector.get_columns("briefing")}
    audio_cols = {col["name"] for col in inspector.get_columns("audio_asset")}

    assert {"language", "voice", "country_code"}.issubset(profile_cols)
    assert {"language", "voice", "country_code"}.issubset(pref_cols)
    assert "region" in source_cols
    assert "region" in story_cols
    assert "region" in article_cols
    assert {"language", "voice", "idempotency_key"}.issubset(briefing_cols)
    assert {"language", "voice", "idempotency_key"}.issubset(audio_cols)

    # 2. Downgrade to base
    command.downgrade(alembic_cfg, "base")

    inspector_after_down = inspect(engine)
    remaining_tables = set(inspector_after_down.get_table_names()) - {"alembic_version"}
    assert len(remaining_tables) == 0

    # 3. Upgrade to head once again to guarantee idempotency and re-entry
    command.upgrade(alembic_cfg, "head")

    inspector_reup = inspect(engine)
    assert expected_tables.issubset(set(inspector_reup.get_table_names()))
