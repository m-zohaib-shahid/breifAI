"""Unit tests for structured logging and request context handling."""

from briefai.core.logging import (
    add_request_id_processor,
    configure_logging,
    get_logger,
    get_request_id,
    reset_request_id,
    set_request_id,
)


def test_request_id_lifecycle() -> None:
    """Validate request_id contextvar setting, getting, and resetting."""
    assert get_request_id() is None

    token = set_request_id("test-req-123")
    assert get_request_id() == "test-req-123"

    reset_request_id(token)
    assert get_request_id() is None


def test_add_request_id_processor_injects_when_present() -> None:
    """Processor must inject request_id into event_dict when active."""
    token = set_request_id("req_abc_789")
    try:
        event_dict: dict[str, object] = {"event": "user_logged_in"}
        processed = add_request_id_processor(object(), "info", event_dict)
        assert processed["request_id"] == "req_abc_789"
    finally:
        reset_request_id(token)


def test_add_request_id_processor_noop_when_absent() -> None:
    """Processor must leave event_dict untouched when request_id is None."""
    event_dict: dict[str, object] = {"event": "startup"}
    processed = add_request_id_processor(object(), "info", event_dict)
    assert "request_id" not in processed


def test_configure_logging_initialization() -> None:
    """configure_logging and get_logger must run without error."""
    configure_logging(log_level="DEBUG")
    logger = get_logger("test")
    assert logger is not None
