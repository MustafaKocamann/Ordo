# Ordo's image, the one Render runs (docs/specs/architecture.md, Deploying).
# Stage 1 builds the frontend. Stage 2 runs the backend, which serves that build and the API
# from one address.

FROM node:24-slim AS frontend
WORKDIR /app
COPY package.json package-lock.json ./
COPY frontend/package.json frontend/
# Only the frontend's packages. --ignore-scripts skips the root's `lefthook install`, which needs git.
RUN npm ci --workspace frontend --ignore-scripts
# The frontend's type check reads shared/cases.json through its tests.
COPY shared shared
COPY frontend frontend
RUN npm run build --workspace frontend


FROM python:3.13-slim

# tzdata, so TZ gives the team's "today": Render's servers run in UTC.
RUN apt-get update \
    && apt-get install -y --no-install-recommends tzdata \
    && rm -rf /var/lib/apt/lists/*

COPY --from=ghcr.io/astral-sh/uv:0.11.16 /uv /bin/uv

# TZ is set in render.yaml too; here it makes `docker run` on a developer's computer match Render.
ENV TZ=Europe/Istanbul \
    PYTHONUNBUFFERED=1 \
    UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never \
    PATH="/app/.venv/bin:$PATH"

WORKDIR /app
# The packages first, without the dev ones, so a code change doesn't reinstall them.
COPY pyproject.toml uv.lock .python-version ./
RUN uv sync --locked --no-dev --no-install-project
# Installed as the project (editable, the default), so settings.ROOT is /app and the app finds
# frontend/dist and its migrations where they are in the repo.
COPY backend/ordo backend/ordo
# Copilot's tool list, which the backend reads when it starts and won't start without.
COPY shared shared
RUN uv sync --locked --no-dev
COPY --from=frontend /app/frontend/dist frontend/dist
# UV_COMPILE_BYTECODE covers the packages, not the editable backend. Compiled here, as root, so
# the non-root user below finds the bytecode ready and a cold start on Render doesn't redo it.
RUN python -m compileall -q backend/ordo

RUN useradd --system --no-create-home ordo
USER ordo

EXPOSE 8000
# Render sets PORT. Each start runs the migrations, then the first start if the database is new.
CMD ["sh", "-c", "exec uvicorn ordo.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
