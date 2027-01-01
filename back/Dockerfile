# syntax=docker/dockerfile:1
# Imagen del back de Turnix para Cloud Run (design D6).

ARG PYTHON_IMAGE=python:3.12-slim

FROM ghcr.io/astral-sh/uv:0.14.0 AS uv

FROM ${PYTHON_IMAGE} AS build
COPY --from=uv /uv /usr/local/bin/uv
ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never \
    UV_PROJECT_ENVIRONMENT=/app/.venv
WORKDIR /app
# Dependencias primero (capa cacheable), después el proyecto.
COPY pyproject.toml uv.lock .python-version ./
RUN uv sync --frozen --no-dev --no-install-project
COPY README.md ./
COPY src ./src
RUN uv sync --frozen --no-dev --no-editable

FROM ${PYTHON_IMAGE} AS runtime
ARG APP_VERSION=dev
ENV APP_VERSION=${APP_VERSION} \
    PATH="/app/.venv/bin:${PATH}" \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1
RUN groupadd --system --gid 10001 app \
    && useradd --system --uid 10001 --gid app --no-create-home --shell /usr/sbin/nologin app
WORKDIR /app
COPY --from=build --chown=app:app /app/.venv /app/.venv
COPY --from=build --chown=app:app /app/src /app/src
# Migraciones y CLI de administración en el job (`--args="alembic,upgrade,head"`,
# `--args="turnix-back,create-superadmin,..."`; design D8 de back-auth-users).
COPY --chown=app:app alembic.ini ./
COPY --chown=app:app alembic ./alembic
USER 10001:10001
EXPOSE 8080
# Forma shell para expandir PORT (Cloud Run la fija; 8080 por defecto).
CMD ["sh", "-c", "exec uvicorn turnix_back.main:app --host 0.0.0.0 --port ${PORT:-8080}"]
