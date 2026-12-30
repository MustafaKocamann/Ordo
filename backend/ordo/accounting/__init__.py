"""Accounting: the books, a journal of balanced entries that billing writes as it happens."""

from fastapi import APIRouter

from ordo.accounting import aged_balances, balance_sheet, profit_loss, reports

router = APIRouter(prefix="/api")
router.include_router(reports.router)
router.include_router(profit_loss.router)
router.include_router(balance_sheet.router)
router.include_router(aged_balances.router)
