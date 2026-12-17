"""FastAPI application factory for BriefAI backend."""

import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, Response
from pydantic import BaseModel, ConfigDict
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint

from briefai.api.routes.briefings import router as briefings_router
from briefai.api.routes.preferences import router as preferences_router
from briefai.core.config import Settings, get_settings
from briefai.core.database import create_engine_from_url
from briefai.core.logging import (
    configure_logging,
    get_logger,
    reset_request_id,
    set_request_id,
)

logger = get_logger("briefai.api")


class HealthResponse(BaseModel):
    """Pydantic validated response schema for health check."""

    model_config = ConfigDict(frozen=True)

    status: str
    app: str
    environment: str


class RequestIdMiddleware(BaseHTTPMiddleware):
    """Middleware capturing or generating x-request-id for end-to-end tracing."""

    async def dispatch(
        self,
        request: Request,
        call_next: RequestResponseEndpoint,
    ) -> Response:
        header_request_id = request.headers.get("x-request-id")
        if header_request_id and header_request_id.strip():
            req_id = header_request_id.strip()
        else:
            req_id = f"req_{uuid.uuid4().hex[:16]}"

        token = set_request_id(req_id)
        try:
            response = await call_next(request)
            response.headers["x-request-id"] = req_id
            return response
        finally:
            reset_request_id(token)


def create_app(settings: Settings | None = None) -> FastAPI:
    """Create and configure a new FastAPI application instance."""
    app_settings = settings if settings is not None else get_settings()
    engine = create_engine_from_url(app_settings.database_url)
    session_factory: async_sessionmaker[AsyncSession] = async_sessionmaker(
        engine,
        expire_on_commit=False,
    )

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        del app  # unused in lifespan
        configure_logging(log_level=app_settings.log_level)
        logger.info(
            "briefai_backend_started",
            environment=app_settings.app_env,
            api_prefix=app_settings.api_v1_prefix,
        )
        yield
        await engine.dispose()
        logger.info("briefai_backend_shutdown")

    app = FastAPI(
        title=app_settings.app_name,
        version="0.1.0",
        description="BriefAI - Audio Morning Briefing Service",
        lifespan=lifespan,
    )
    app.state.settings = app_settings
    app.state.session_factory = session_factory

    # Middleware
    app.add_middleware(RequestIdMiddleware)

    # API Routers
    app.include_router(preferences_router)
    app.include_router(briefings_router)

    # Health check endpoint
    @app.get(
        "/health",
        response_model=HealthResponse,
        summary="Service health check",
        description="Returns status and environment with x-request-id",
    )
    async def health_check() -> HealthResponse:
        return HealthResponse(
            status="ok",
            app=app_settings.app_name,
            environment=app_settings.app_env,
        )

    return app


# Default app instance using environment settings for ASGI servers
app = create_app
