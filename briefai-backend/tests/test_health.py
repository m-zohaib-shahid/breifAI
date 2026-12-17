"""Unit tests for the /health endpoint and RequestIdMiddleware."""

import pytest
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_health_returns_200_with_generated_request_id(
    async_client: AsyncClient,
) -> None:
    """GET /health must return 200 OK and include an x-request-id header."""
    response = await async_client.get("/health")

    assert response.status_code == 200
    assert "x-request-id" in response.headers
    req_id = response.headers["x-request-id"]
    assert req_id.startswith("req_")
    assert len(req_id) > 8

    data = response.json()
    assert data["status"] == "ok"
    assert data["app"] == "BriefAI"
    assert data["environment"] == "testing"


@pytest.mark.asyncio
async def test_health_preserves_incoming_request_id(
    async_client: AsyncClient,
) -> None:
    """Incoming x-request-id header must be preserved in the response."""
    custom_id = "trace-custom-uuid-98765"
    response = await async_client.get(
        "/health",
        headers={"x-request-id": custom_id},
    )

    assert response.status_code == 200
    assert response.headers["x-request-id"] == custom_id


@pytest.mark.asyncio
async def test_health_method_not_allowed_for_post(
    async_client: AsyncClient,
) -> None:
    """POST /health must return 405 Method Not Allowed."""
    response = await async_client.post("/health")
    assert response.status_code == 405
