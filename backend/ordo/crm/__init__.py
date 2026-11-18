"""The sales CRM, Ordo's first business area."""

from fastapi import APIRouter

from ordo.crm import deals

router = APIRouter(prefix="/api")
router.include_router(deals.router)
