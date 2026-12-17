# ==============================================================================
# Multi-Stage Dockerfile for BriefAI Backend (Python 3.12)
# Runs as non-root user for security compliance
# ==============================================================================

# Stage 1: Build stage
FROM python:3.12-slim-bookworm AS builder

WORKDIR /build

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    curl \
    && rm -rf /var/lib/apt/lists/*

# Create virtual environment
RUN python -m venv /opt/venv
ENV PATH="/opt/venv/bin:$PATH"

# Copy package configuration and install production dependencies
COPY pyproject.toml README.md* /build/
RUN pip install --upgrade pip setuptools wheel hatchling && \
    pip install .

# ==============================================================================
# Stage 2: Runtime stage
# ==============================================================================
FROM python:3.12-slim-bookworm AS runner

WORKDIR /app

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PATH="/opt/venv/bin:$PATH" \
    PORT=8000

# Create dedicated non-root user and group
RUN groupadd --system --gid 1001 appgroup && \
    useradd --system --uid 1001 --gid appgroup --no-create-home appuser

# Copy virtual environment from builder
COPY --from=builder --chown=appuser:appgroup /opt/venv /opt/venv

# Copy application source
COPY --chown=appuser:appgroup src/ /app/src/

# Set working directory and non-root execution
WORKDIR /app/src
USER appuser

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:8000/health')" || exit 1

ENTRYPOINT ["uvicorn", "briefai.api.main:create_app", "--factory", "--host", "0.0.0.0", "--port", "8000"]
