"""The sales CRM, Ordo's first business area."""

from fastapi import APIRouter

from ordo.crm import activities, contacts, deals, organizations

router = APIRouter(prefix="/api")
for area in (organizations, contacts, deals, activities):
    router.include_router(area.router)
