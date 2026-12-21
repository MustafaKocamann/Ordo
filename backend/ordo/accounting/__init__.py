"""Accounting: the books, a journal of balanced entries that billing writes as it happens."""

from fastapi import APIRouter

from ordo.accounting import reports

router = APIRouter(prefix="/api")
router.include_router(reports.router)
