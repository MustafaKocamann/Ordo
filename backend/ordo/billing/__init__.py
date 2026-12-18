"""Billing: quotes and invoices to customers, and bills from suppliers."""

from fastapi import APIRouter

from ordo.billing import bills, invoices, quotes

router = APIRouter(prefix="/api")
for area in (quotes, invoices, bills):
    router.include_router(area.router)
