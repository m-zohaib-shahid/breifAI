"""Structured JSON logging configuration using structlog with request_id context."""

import contextvars
import logging
import sys
from collections.abc import MutableMapping
from typing import Literal, cast

import structlog

# Context variable for tracking request_id across async coroutines and pipeline stages
request_id_ctx: contextvars.ContextVar[str | None] = contextvars.ContextVar(
    "request_id",
    default=None,
)


def set_request_id(request_id: str | None) -> contextvars.Token[str | None]:
    """Store the active request_id in the current async context."""
    return request_id_ctx.set(request_id)


def get_request_id() -> str | None:
    """Retrieve the current request_id or None if unassigned."""
    return request_id_ctx.get()


def reset_request_id(token: contextvars.Token[str | None]) -> None:
    """Reset the request_id context variable to its previous token state."""
    request_id_ctx.reset(token)


def add_request_id_processor(
    logger: object,
    method_name: str,
    event_dict: MutableMapping[str, object],
) -> MutableMapping[str, object]:
    """Structlog processor injecting request_id into JSON event payloads."""
    del logger, method_name  # unused in processor
    req_id = request_id_ctx.get()
    if req_id is not None:
        event_dict["request_id"] = req_id
    return event_dict


def configure_logging(
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"] = "INFO",
) -> None:
    """Configure standard logging and structlog to output structured JSON."""
    numeric_level = getattr(logging, log_level.upper(), logging.INFO)

    logging.basicConfig(
        format="%(message)s",
        stream=sys.stdout,
        level=numeric_level,
    )

    processors: list[structlog.types.Processor] = [
        structlog.contextvars.merge_contextvars,
        structlog.processors.add_log_level,
        structlog.processors.TimeStamper(fmt="iso", utc=True),
        add_request_id_processor,
        structlog.processors.JSONRenderer(),
    ]

    structlog.configure(
        processors=processors,
        wrapper_class=structlog.make_filtering_bound_logger(numeric_level),
        context_class=dict,
        logger_factory=structlog.PrintLoggerFactory(),
        cache_logger_on_first_use=True,
    )


def get_logger(name: str | None = None) -> structlog.stdlib.BoundLogger:
    """Return a bound structlog logger."""
    return cast(structlog.stdlib.BoundLogger, structlog.get_logger(name))
