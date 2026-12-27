"""The app: routes behind sign-in, the error handler, the first start, and the built frontend."""

from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import Depends, FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from starlette.convertors import Convertor, register_url_convertor

from ordo import (
    accounting,
    auth,
    billing,
    companies,
    copilot,
    crm,
    db,
    errors,
    imports,
    seed,
    settings,
)
from ordo.accounting import journal

DIST = settings.ROOT / "frontend" / "dist"


class _AppPage(Convertor[str]):
    """A path that isn't /api, /assets or under them. An unknown API path never gets the app's
    page and is the JSON 404 whatever its method, and a missing built file is a 404 too."""

    regex = r"(?!(?:api|assets)(?:/|$)).*"

    def convert(self, value: str) -> str:
        return value

    def to_string(self, value: str) -> str:
        return value


register_url_convertor("app_page", _AppPage())


@asynccontextmanager
async def lifespan(_: FastAPI):
    # A missing sign-in setting stops the start here, before anything is written to the database.
    auth.health_auth()
    db.upgrade()
    db.ensure_initialized(db.engine(), seed.build)
    with db.write() as conn:
        journal.open_books_if_new(conn)
    yield


def _serve_frontend(app: FastAPI, dist: Path) -> None:
    """Serve the built frontend: its files under /assets, and index.html for any other GET
    outside /api/, so reloading /deals/12 opens that deal. In dev there's no build; Vite serves it.
    """
    index = dist / "index.html"
    if not index.is_file():
        return
    if (dist / "assets").is_dir():
        app.mount("/assets", StaticFiles(directory=dist / "assets"), name="assets")

    @app.api_route("/{path:app_page}", methods=["GET", "HEAD"], include_in_schema=False)
    def frontend(path: str):
        return FileResponse(index)


def create_app(frontend: Path = DIST) -> FastAPI:
    # No /docs, /redoc or /openapi.json: on the public address they'd be open without signing in,
    # and /docs loads its scripts from a CDN. With a build, those paths get the app like any other.
    app = FastAPI(title="Ordo", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
    errors.install(app)
    app.include_router(auth.router)
    # Setting up a company and its settings need a signed-in person only.
    app.include_router(companies.router, dependencies=[Depends(auth.current_user)])
    # Everything else needs a company too: someone with none reads nothing and spends no model
    # calls. current_company signs the person in first.
    member = [Depends(auth.current_user), Depends(companies.current_company)]
    for area in (crm, billing, accounting, copilot, imports):
        app.include_router(area.router, dependencies=member)

    @app.get("/api/health")
    def health():
        return {"ok": True, "today": settings.today().isoformat(), "auth": auth.health_auth()}

    _serve_frontend(app, frontend)
    return app


app = create_app()
