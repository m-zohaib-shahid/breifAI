"""Application configuration management using Pydantic Settings."""

from functools import lru_cache
from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings validated from environment variables.

    Secrets like DATABASE_URL have no defaults and will fail fast if omitted.
    """

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    # Required secrets with NO default values - fails fast on startup
    database_url: str = Field(
        ...,
        description="Async PostgreSQL connection string (e.g. postgresql+asyncpg://...)",
    )

    # Application settings with safe non-secret defaults
    app_name: str = Field(
        default="BriefAI",
        description="Human-readable application name",
    )
    app_env: Literal["development", "testing", "staging", "production"] = Field(
        default="development",
        description="Runtime environment name",
    )
    api_v1_prefix: str = Field(
        default="/api/v1",
        description="Prefix for version 1 API endpoints",
    )
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"] = Field(
        default="INFO",
        description="Global log level for structured logging",
    )

    # Optional cloud service integration settings (free tiers)
    supabase_url: str | None = Field(
        default=None,
        description="Supabase project URL for Storage and Auth",
    )
    supabase_key: str | None = Field(
        default=None,
        description="Supabase service role or anon key",
    )


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Retrieve cached application settings instance."""
    return Settings()  # type: ignore[call-arg]
