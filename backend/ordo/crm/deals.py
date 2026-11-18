"""Deals: stages, money, rules, the pipeline move, and the routes."""

from fastapi import APIRouter

router = APIRouter()

STAGES = [
    {"key": "new", "name": "New", "probability": 10, "open": True},
    {"key": "qualified", "name": "Qualified", "probability": 30, "open": True},
    {"key": "proposal", "name": "Proposal", "probability": 60, "open": True},
    {"key": "negotiation", "name": "Negotiation", "probability": 80, "open": True},
    {"key": "won", "name": "Won", "probability": 100, "open": False},
    {"key": "lost", "name": "Lost", "probability": 0, "open": False},
]
STAGE_KEYS = [s["key"] for s in STAGES]
OPEN_STAGES = [s["key"] for s in STAGES if s["open"]]
STAGE_NAME = {s["key"]: s["name"] for s in STAGES}
DEFAULT_PROBABILITY = {s["key"]: s["probability"] for s in STAGES}


def expected_cents(value_cents: int, probability: int) -> int:
    """Value × probability ÷ 100 in whole cents, halves rounded up. Integers only, never round()."""
    return (value_cents * probability + 50) // 100


@router.get("/stages")
def list_stages():
    return STAGES
