"""Demo data for the fictional shop "Larkfield Supply", in two workspaces to prove isolation.
Replace with calls into your own service layer when you embed site2mcp."""
from __future__ import annotations

from .kit import ToolError

ORDERS = {
    "larkfield": [
        {"id": f"lf_o{1001 + i}", "customer": c, "total": t, "status": s, "created_at": f"2026-11-{10 + i:02d}"}
        for i, (c, t, s) in enumerate([("Amara Okafor", 263, "pending"), ("Jonas Lindqvist", 133, "paid"), ("Priya Raman", 98, "shipped"),
                                       ("Mateo Alvarez", 248, "delivered"), ("Hana Sato", 74, "paid"), ("Elif Demir", 189, "shipped")])
    ],
    "otherco": [{"id": "oc_o1001", "customer": "Noah Brooks", "total": 59, "status": "paid", "created_at": "2026-11-12"}],
}
TICKETS = {
    "larkfield": [{"id": "lf_t1", "customer": "Jonas Lindqvist", "subject": "Tent arrived with a bent pole", "status": "open", "priority": "high", "messages": []}],
    "otherco": [],
}
NEXT = {"pending": ["paid", "cancelled"], "paid": ["shipped", "cancelled"], "shipped": ["delivered"], "delivered": [], "cancelled": [], "refunded": []}


def orders(tenant: str) -> list[dict]:
    if tenant not in ORDERS:
        raise ToolError("forbidden", "Your account is not linked to a workspace.")
    return ORDERS[tenant]


def find(rows: list[dict], id_: str, what: str) -> dict:
    for r in rows:
        if r["id"] == id_:
            return r
    raise ToolError("not_found", f'No {what} with id "{id_}" in your workspace.', f"Search {what}s first to get a valid id.")
