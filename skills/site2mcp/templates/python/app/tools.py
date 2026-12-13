"""Tools for the demo shop. Each one: area_verb name, a description that says when to use it,
typed input and output, a risk class that sets annotations and approval, and the caller's own permissions."""
from __future__ import annotations

import json
import time
from typing import Annotated, Any, Awaitable, Callable, Literal

from pydantic import BaseModel, Field
from mcp.server.mcpserver import MCPServer
from mcp_types import CallToolResult, TextContent

from . import store
from .kit import ANNOTATIONS, AUDIT, PER_MINUTE, Principal, Risk, ToolError, allow, approval_required, audit, check_approval, paginate, principal

Status = Literal["pending", "paid", "shipped", "delivered", "cancelled", "refunded"]
ApprovalToken = Annotated[str | None, Field(description="Leave empty on the first call. The reply holds a preview and a token; after the person approves, call again with the same arguments plus this token.")]
Limit = Annotated[int, Field(ge=1, le=100, description="How many items to return (1-100).")]
Cursor = Annotated[str | None, Field(description="next_cursor from the previous call.")]


def guarded(name: str, scope: str, risk: Risk, args: dict[str, Any], run: Callable[[Principal], Any],
            preview: Callable[[Principal], str] | None = None, approval_token: str | None = None) -> Any:
    """Runs every check in the same order as the TypeScript kit: sign-in, permission, rate limit, approval, run, audit."""
    started, p = time.time(), None
    try:
        p = principal()
        if not p.can(scope):
            raise ToolError("forbidden", f"Your role cannot use {name} (needs {scope}).", "Tell the person this needs a teammate with more access.")
        if not allow(f"{p.tenant_id}:{p.user_id}:{risk}", PER_MINUTE[risk]):
            raise ToolError("rate_limited", "Too many calls in the last minute.", "Wait a minute, or combine requests.")
        if risk != "read":
            if not approval_token:
                audit(name, p, risk, "dry_run", args, started)
                return approval_required(name, p, args, preview(p) if preview else f"{name} {args}", risk)
            verdict = check_approval(approval_token, p, name, args)
            if verdict != "ok":
                raise ToolError("approval_required", f"The approval token is {verdict}.", "Call again without approval_token for a fresh preview.")
        out = run(p)
        audit(name, p, risk, "ok", args, started)
        data = out.model_dump(mode="json") if isinstance(out, BaseModel) else out
        return CallToolResult(content=[TextContent(type="text", text=json.dumps(data))], structured_content=data)
    except ToolError as e:
        # Return the error as a tool result (not an exception) so the model reads "code: message. Hint: ..." verbatim.
        audit(name, p, risk, "denied" if e.code == "forbidden" else "error", args, started)
        return CallToolResult(is_error=True, content=[TextContent(type="text", text=str(e))],
                              structured_content={"error": {"code": e.code, "message": str(e), "hint": e.hint}})


class Order(BaseModel):
    id: str
    customer: str
    total: float
    status: Status
    created_at: str


class OrderPage(BaseModel):
    orders: list[Order]
    next_cursor: str | None
    total: int


class Whoami(BaseModel):
    user_id: str
    workspace: str
    roles: list[str]


class StatusChange(BaseModel):
    updated: list[str]
    skipped: list[dict[str, str]]


class Refund(BaseModel):
    order_id: str
    refunded: float
    status: Status


class AuditPage(BaseModel):
    entries: list[dict[str, Any]]


class SalesSummary(BaseModel):
    revenue: float
    orders: int
    average_order_value: float
    by_status: dict[str, int]


def register(mcp: MCPServer) -> None:
    @mcp.tool(name="account_whoami", title="Who am I", annotations=ANNOTATIONS["read"],
              description="Show the signed-in user, their workspace and role. Call it first when unsure what is allowed.")
    def account_whoami() -> Annotated[CallToolResult, Whoami]:
        return guarded("account_whoami", "account:read", "read", {}, lambda p: Whoami(user_id=p.user_id, workspace=p.tenant_id, roles=p.roles))

    @mcp.tool(name="orders_search", title="Search orders", annotations=ANNOTATIONS["read"],
              description="Find orders by customer name or status. Use this before any order action to get the order id. Newest first, paginated.")
    def orders_search(query: Annotated[str | None, Field(description="Part of a customer name or an order id.")] = None, status: Status | None = None, limit: Limit = 20, cursor: Cursor = None) -> Annotated[CallToolResult, OrderPage]:
        def run(p: Principal) -> Annotated[CallToolResult, OrderPage]:
            rows = [o for o in store.orders(p.tenant_id) if (not status or o["status"] == status) and (not query or query.lower() in o["customer"].lower() or query.lower() in o["id"])]
            rows.sort(key=lambda o: o["created_at"], reverse=True)
            page, nxt, total = paginate(rows, limit, cursor)
            return OrderPage(orders=[Order(**o) for o in page], next_cursor=nxt, total=total)
        return guarded("orders_search", "orders:read", "read", {"query": query, "status": status}, run)

    @mcp.tool(name="orders_get", title="Get an order", annotations=ANNOTATIONS["read"],
              description="Get one order and the statuses it may move to next. Needs an order id from orders_search.")
    def orders_get(order_id: Annotated[str, Field(description="Order id from orders_search, e.g. lf_o1003.")]) -> Annotated[CallToolResult, Order]:
        return guarded("orders_get", "orders:read", "read", {"order_id": order_id}, lambda p: Order(**store.find(store.orders(p.tenant_id), order_id, "order")))

    @mcp.tool(name="orders_update_status", title="Move orders to a new status", annotations=ANNOTATIONS["write"],
              description="Move up to 50 orders to a new status (pending→paid/cancelled, paid→shipped/cancelled, shipped→delivered). Invalid moves are skipped and reported. Needs approval.")
    def orders_update_status(order_ids: Annotated[list[str], Field(min_length=1, max_length=50, description="Order ids from orders_search (1-50).")], status: Status, approval_token: ApprovalToken = None) -> Annotated[CallToolResult, StatusChange]:
        args = {"order_ids": order_ids, "status": status}

        def run(p: Principal) -> StatusChange:
            updated, skipped = [], []
            for oid in order_ids:
                o = next((x for x in store.orders(p.tenant_id) if x["id"] == oid), None)
                if not o:
                    skipped.append({"id": oid, "reason": "not found"})
                elif status not in store.NEXT[o["status"]]:
                    skipped.append({"id": oid, "reason": f"cannot go from {o['status']} to {status}"})
                else:
                    o["status"] = status
                    updated.append(oid)
            return StatusChange(updated=updated, skipped=skipped)
        return guarded("orders_update_status", "orders:write", "write", args, run, lambda p: f"Mark {len(order_ids)} order(s) as {status}: {', '.join(order_ids)}.", approval_token)

    @mcp.tool(name="orders_refund", title="Refund an order", annotations=ANNOTATIONS["destructive"],
              description="Refund a paid, shipped or delivered order, in full or in part. Moves money back to the customer and cannot be undone. Always needs approval; the reason is kept in the audit log.")
    def orders_refund(order_id: Annotated[str, Field(description="Order id from orders_search.")], reason: Annotated[str, Field(min_length=3, max_length=300, description="Why the refund is given; kept in the audit log.")], amount: Annotated[float | None, Field(gt=0, description="Leave empty for a full refund.")] = None, approval_token: ApprovalToken = None) -> Annotated[CallToolResult, Refund]:
        args = {"order_id": order_id, "reason": reason, "amount": amount}

        def run(p: Principal) -> Refund:
            o = store.find(store.orders(p.tenant_id), order_id, "order")
            if o["status"] not in ("paid", "shipped", "delivered"):
                raise ToolError("conflict", f"Order {order_id} is {o['status']} and cannot be refunded.")
            o["status"] = "refunded"
            return Refund(order_id=order_id, refunded=amount or o["total"], status="refunded")

        def preview(p: Principal) -> str:
            o = store.find(store.orders(p.tenant_id), order_id, "order")
            return f"Refund {amount or o['total']:.2f} of {o['total']:.2f} on order {order_id}. Reason: {reason}. This cannot be undone."
        return guarded("orders_refund", "orders:refund", "destructive", args, run, preview, approval_token)

    @mcp.tool(name="reports_sales_summary", title="Sales summary", annotations=ANNOTATIONS["read"],
              description="Revenue, order count, average order value and status breakdown. Use it for 'how are sales' questions instead of paging through orders.")
    def reports_sales_summary() -> Annotated[CallToolResult, SalesSummary]:
        def run(p: Principal) -> Annotated[CallToolResult, SalesSummary]:
            rows = store.orders(p.tenant_id)
            counted = [o for o in rows if o["status"] not in ("cancelled", "refunded")]
            revenue = sum(o["total"] for o in counted)
            by: dict[str, int] = {}
            for o in rows:
                by[o["status"]] = by.get(o["status"], 0) + 1
            return SalesSummary(revenue=revenue, orders=len(counted), average_order_value=round(revenue / len(counted), 2) if counted else 0, by_status=by)
        return guarded("reports_sales_summary", "reports:read", "read", {}, run)

    @mcp.tool(name="audit_search", title="Recent tool calls", annotations=ANNOTATIONS["read"],
              description="See the latest tool calls in this workspace with their outcome (ok, error, denied, dry_run). Arguments are hashed, never stored.")
    def audit_search(limit: Limit = 20) -> Annotated[CallToolResult, AuditPage]:
        return guarded("audit_search", "reports:read", "read", {}, lambda p: AuditPage(entries=[r for r in AUDIT if r["tenant_id"] == p.tenant_id][-limit:]))
