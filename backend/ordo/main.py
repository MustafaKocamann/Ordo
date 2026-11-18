"""The app: routes, the error handler, and the first-start check."""

from contextlib import asynccontextmanager

from fastapi import FastAPI

from ordo import crm, db, errors, seed, settings


@asynccontextmanager
async def lifespan(_: FastAPI):
    db.ensure_initialized(db.engine(), seed.build)
    yield


def create_app() -> FastAPI:
    app = FastAPI(title="Ordo", lifespan=lifespan)
    errors.install(app)
    app.include_router(crm.router)

    @app.get("/api/health")
    def health():
        return {"ok": True, "today": settings.today().isoformat()}

    return app


app = create_app()
