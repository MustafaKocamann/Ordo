"""The sales CRM, Ordo's first business area."""

from fastapi import APIRouter

from ordo.crm import activities, contacts, dashboard, deals, organizations, products, search

router = APIRouter(prefix="/api")
for area in (organizations, contacts, deals, products, activities, dashboard, search):
    router.include_router(area.router)
