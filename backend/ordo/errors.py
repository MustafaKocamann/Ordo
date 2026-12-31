"""One error shape for every response: {"error": {"code", "message", "fields"}}."""

import logging
from collections.abc import Mapping
from typing import Annotated, Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BeforeValidator
from starlette.exceptions import HTTPException

log = logging.getLogger("ordo")

CHECK_FIELDS = "Check the highlighted fields."
# What sqlite3 says when a Python int doesn't fit its INTEGER.
DATABASE_INTEGER = "too large to convert to SQLite INTEGER"


class ApiError(Exception):
    def __init__(self, status: int, code: str, message: str, fields: dict[str, str] | None = None):
        super().__init__(message)
        self.status, self.code, self.message, self.fields = status, code, message, fields or {}


def not_found(what: str) -> ApiError:
    return ApiError(404, "not_found", f"This {what} doesn't exist. It may have been deleted.")


def invalid(fields: dict[str, str]) -> ApiError:
    return ApiError(422, "validation_error", CHECK_FIELDS, fields)


def conflict(field: str, message: str) -> ApiError:
    return ApiError(409, "conflict", message, {field: message})


def read_only() -> ApiError:
    return ApiError(403, "read_only", "Stage changes are recorded by Ordo and can't be changed.")


def unauthorized() -> ApiError:
    return ApiError(401, "unauthorized", "Sign in to continue.")


def wrong_password() -> ApiError:
    return ApiError(401, "wrong_password", "Wrong email or password.")


# Input cleaning every area uses: text is trimmed, and blank optional text becomes None.


def _clean(v):
    if v is None:
        return None
    if not isinstance(v, str):
        # Pydantic turns only ValueError into a 422; a TypeError would become a 500.
        raise ValueError("This value isn't valid")  # noqa: TRY004
    return v.strip() or None


Text = Annotated[str | None, BeforeValidator(_clean)]


def required(v, message: str):
    if v is None:
        raise ValueError(message)
    return v


def validated[T](v: T | None) -> T:
    """A field its model's validator has already required, typed as present."""
    if v is None:
        raise AssertionError("A required field was None after validation")
    return v


def _body(code: str, message: str, fields: dict[str, str] | None = None) -> dict:
    return {"error": {"code": code, "message": message, "fields": fields or {}}}


def field_message(err: Mapping[str, Any]) -> str:
    """A field's message from one Pydantic error: the rule's own words, or a general one."""
    if err.get("type") == "value_error":
        return str(err["msg"]).removeprefix("Value error, ")
    return "This value isn't valid"


def install(app: FastAPI) -> None:
    @app.exception_handler(ApiError)
    async def api_error(_: Request, exc: ApiError):
        return JSONResponse(_body(exc.code, exc.message, exc.fields), status_code=exc.status)

    @app.exception_handler(RequestValidationError)
    async def validation_error(_: Request, exc: RequestValidationError):
        fields: dict[str, str] = {}
        for err in exc.errors():
            loc = [str(p) for p in err.get("loc", ()) if p not in ("body", "query", "path")]
            fields.setdefault(loc[0] if loc else "body", field_message(err))
        return JSONResponse(_body("validation_error", CHECK_FIELDS, fields), status_code=422)

    @app.exception_handler(HTTPException)
    async def http_error(_: Request, exc: HTTPException):
        if exc.status_code == 404:
            return JSONResponse(_body("not_found", "Not found."), status_code=404)
        return JSONResponse(_body("http_error", str(exc.detail)), status_code=exc.status_code)

    @app.exception_handler(OverflowError)
    async def too_large_for_the_database(request: Request, exc: OverflowError):
        # SQLite refuses an int past 2**63 - 1 before it looks for the record, so a number no
        # record can have (an id in an address, a query or a body) is a record that isn't there.
        # Any other OverflowError is a bug, and stays a 500.
        if DATABASE_INTEGER not in str(exc):
            return await server_error(request, exc)
        return JSONResponse(_body("not_found", "Not found."), status_code=404)

    @app.exception_handler(Exception)
    async def server_error(_: Request, exc: Exception):
        log.exception("Unexpected error", exc_info=exc)
        return JSONResponse(
            _body("server_error", "Something went wrong on the server."), status_code=500
        )
