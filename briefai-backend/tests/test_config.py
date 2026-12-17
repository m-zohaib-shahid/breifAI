"""Unit tests for core configuration and settings validation."""

import pytest
from pydantic import ValidationError

from briefai.core.config import Settings


def test_settings_fails_fast_when_database_url_is_missing(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Settings must fail fast with ValidationError if DATABASE_URL is missing."""
    monkeypatch.delenv("DATABASE_URL", raising=False)
    # Clear any potential dotenv lookup by passing empty env_file
    with pytest.raises(ValidationError) as exc_info:
        Settings(_env_file=None)  # type: ignore[call-arg]

    errors = exc_info.value.errors()
    missing_fields = [str(err["loc"][0]) for err in errors if err["type"] == "missing"]
    assert "database_url" in missing_fields


def test_settings_succeeds_with_valid_database_url() -> None:
    """Settings must successfully parse when required secrets are supplied."""
    test_db_url = "postgresql+asyncpg://user:secret@localhost:5432/briefai"
    settings = Settings(
        database_url=test_db_url,
        app_name="BriefAI",
        app_env="production",
    )
    assert settings.database_url == test_db_url
    assert settings.app_name == "BriefAI"
    assert settings.app_env == "production"
    assert settings.api_v1_prefix == "/api/v1"
    assert settings.log_level == "INFO"


def test_settings_rejects_invalid_log_level() -> None:
    """Settings must reject invalid log level literal."""
    with pytest.raises(ValidationError):
        Settings(
            database_url="postgresql+asyncpg://user:secret@localhost:5432/briefai",
            log_level="INVALID_LEVEL",  # type: ignore[arg-type]
        )
