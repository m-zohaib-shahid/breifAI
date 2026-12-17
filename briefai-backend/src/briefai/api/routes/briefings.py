"""API router for asynchronous briefing generation & polling (/v1/briefings)."""

import uuid
from typing import Annotated

from fastapi import (
    APIRouter,
    BackgroundTasks,
    Depends,
    HTTPException,
    Request,
    Response,
    status,
)
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from briefai.core.database import get_current_profile_id, get_db_session
from briefai.core.logging import get_logger
from briefai.providers.script_generator import LLMScriptGenerator
from briefai.providers.tts_provider import EdgeTTSProvider
from briefai.repositories.briefing_repository import BriefingRepository
from briefai.repositories.preference_repository import PreferenceRepository
from briefai.schemas.briefing import (
    BriefingAcceptedResponse,
    BriefingGenerateRequest,
    BriefingRead,
)
from briefai.services.briefing_service import (
    BriefingService,
    InMemoryAudioStorageProvider,
)

logger = get_logger("briefai.api.briefings")

router = APIRouter(prefix="/v1/briefings", tags=["briefings"])

_briefing_repo = BriefingRepository()


def get_briefing_service(request: Request) -> BriefingService:
    """Resolve configured BriefingService instance from app state or defaults."""
    configured = getattr(request.app.state, "briefing_service", None)
    if isinstance(configured, BriefingService):
        return configured

    default_service = BriefingService(
        preference_repo=PreferenceRepository(),
        briefing_repo=BriefingRepository(),
        script_generator=LLMScriptGenerator(),
        tts_provider=EdgeTTSProvider(),
        storage_provider=InMemoryAudioStorageProvider(),
    )
    request.app.state.briefing_service = default_service
    return default_service


@router.post(
    "",
    response_model=BriefingAcceptedResponse,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Queue asynchronous briefing generation",
    description=(
        "Immediately queues P4/P6/P7 briefing generation and returns 202 Accepted "
        "with Location header and idempotency_key for client polling."
    ),
)
async def enqueue_briefing_generation(
    request: Request,
    response: Response,
    background_tasks: BackgroundTasks,
    profile_id: Annotated[uuid.UUID, Depends(get_current_profile_id)],
    session: Annotated[AsyncSession, Depends(get_db_session)],
    service: Annotated[BriefingService, Depends(get_briefing_service)],
    payload: BriefingGenerateRequest | None = None,
) -> BriefingAcceptedResponse:
    """Trigger background briefing generation and return HTTP 202 immediately."""
    req_payload = payload if payload is not None else BriefingGenerateRequest()
    queued = await service.enqueue_briefing(
        session=session,
        profile_id=profile_id,
        candidates=req_payload.stories,
        scheduled_for=req_payload.scheduled_for,
        user_name=req_payload.user_name,
        limit=req_payload.limit,
    )
    await session.commit()

    location = f"/v1/briefings/{queued.briefing_id}"
    response.headers["Location"] = location
    response.headers["Idempotency-Key"] = queued.idempotency_key

    if queued.should_run_background:
        session_factory: async_sessionmaker[AsyncSession] = (
            request.app.state.session_factory
        )
        background_tasks.add_task(
            service.execute_queued_briefing,
            session_factory,
            briefing_id=queued.briefing_id,
            profile_id=profile_id,
            stories=queued.selected_stories,
            scheduled_for=queued.scheduled_for,
            user_name=req_payload.user_name,
        )

    logger.info(
        "briefing_generation_accepted",
        briefing_id=str(queued.briefing_id),
        status=queued.status,
        idempotency_key=queued.idempotency_key,
        country_code=queued.country_code,
    )
    return BriefingAcceptedResponse(
        briefing_id=queued.briefing_id,
        status=queued.status,
        idempotency_key=queued.idempotency_key,
        location=location,
        language=queued.language,
        voice=queued.voice,
        country_code=queued.country_code,
    )


@router.get(
    "/{briefing_id}",
    response_model=BriefingRead,
    summary="Poll briefing generation status and retrieve completed briefing",
    description="Returns status (pending, ready, failed), chapters, and audio assets.",
)
async def get_briefing_status(
    briefing_id: uuid.UUID,
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> BriefingRead:
    """Return persisted briefing details for polling clients."""
    briefing = await _briefing_repo.get_by_id(session, briefing_id)
    if briefing is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Briefing '{briefing_id}' not found.",
        )
    return BriefingRead.model_validate(briefing)
