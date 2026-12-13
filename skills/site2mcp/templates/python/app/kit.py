"""The site2mcp contract in Python: permissions, approval, audit, rate limits, paging, errors.
Same rules as the TypeScript template, so both stacks behave the same for agents."""
from __future__ import annotations

import base64, hashlib, hmac, json, os, secrets, sys, time
from dataclasses import dataclass, field
from typing import Any, Literal

from mcp.server.auth.middleware.auth_context import get_access_token
from mcp.server.mcpserver.exceptions import ToolError as _SdkToolError
from mcp_types import CallToolResult, TextContent, ToolAnnotations

Risk = Literal["read", "write", "destructive", "external"]

ANNOTATIONS: dict[str, ToolAnnotations] = {
    "read": ToolAnnotations(read_only_hint=True, destructive_hint=False, idempotent_hint=True, open_world_hint=False),
    "write": ToolAnnotations(read_only_hint=False, destructive_hint=False, idempotent_hint=False, open_world_hint=False),
    "destructive": ToolAnnotations(read_only_hint=False, destructive_hint=True, idempotent_hint=False, open_world_hint=False),
    "external": ToolAnnotations(read_only_hint=False, destructive_hint=False, idempotent_hint=False, open_world_hint=True),
}
PER_MINUTE = {"read": 120, "write": 30, "destructive": 10, "external": 10}

ROLE_SCOPES: dict[str, set[str]] = {
    "owner": {"account:read", "orders:read", "orders:write", "orders:refund", "tickets:read", "tickets:write", "reports:read"},
    "support": {"account:read", "orders:read", "tickets:read", "tickets:write"},
    "finance": {"account:read", "orders:read", "orders:refund", "reports:read"},
    "viewer": {"account:read", "orders:read", "tickets:read", "reports:read"},
}


class ToolError(_SdkToolError):
    """A failure the agent can act on: stable code, plain message, a hint for what to do next."""

    def __init__(self, code: str, message: str, hint: str | None = None):
        self.code, self.hint = code, hint
        super().__init__(f"{code}: {message}" + (f" Hint: {hint}" if hint else ""))


@dataclass
class Principal:
    user_id: str
    tenant_id: str
    roles: list[str]
    scopes: list[str] = field(default_factory=list)
    client_id: str = "-"

    def can(self, scope: str) -> bool:
        by_role = any(scope in ROLE_SCOPES.get(r, set()) for r in self.roles)
        return by_role and (scope in self.scopes or "*" in self.scopes)


def principal() -> Principal:
    tok = get_access_token()
    claims = (tok.claims or {}) if tok else {}
    if not tok or not claims.get("tenant_id"):
        raise ToolError("forbidden", "You are not signed in.", "Reconnect and sign in again.")
    return Principal(user_id=tok.subject or "?", tenant_id=claims["tenant_id"], roles=list(claims.get("roles", [])), scopes=tok.scopes, client_id=tok.client_id)


# --- rate limit (per user and risk class; use Redis when you run several processes) ---
_buckets: dict[str, tuple[float, float]] = {}


def allow(key: str, per_minute: int) -> bool:
    now = time.time()
    tokens, at = _buckets.get(key, (float(per_minute), now))
    tokens = min(per_minute, tokens + (now - at) / 60 * per_minute)
    if tokens < 1:
        _buckets[key] = (tokens, now)
        return False
    _buckets[key] = (tokens - 1, now)
    return True


# --- audit: one JSON line per call; arguments hashed, never logged raw ---
AUDIT: list[dict[str, Any]] = []


def audit(tool: str, p: Principal | None, risk: str, outcome: str, args: dict[str, Any], started: float) -> None:
    row = {"at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "type": "mcp.tool_call", "tool": tool,
           "user_id": p.user_id if p else "anonymous", "tenant_id": p.tenant_id if p else "-", "kind": risk, "outcome": outcome,
           "ms": round((time.time() - started) * 1000), "args_hash": hashlib.sha256(json.dumps(args, sort_keys=True, default=str).encode()).hexdigest()[:16]}
    AUDIT.append(row)
    print(json.dumps(row), file=sys.stderr)


# --- approval: preview first, then a single-use token bound to user, tool and exact arguments ---
_SECRET = os.environ.get("APPROVAL_SECRET", "").encode() or secrets.token_bytes(32)
_used: set[str] = set()


def _sign(body: str) -> str:
    return base64.urlsafe_b64encode(hmac.new(_SECRET, body.encode(), hashlib.sha256).digest()).decode().rstrip("=")


def issue_approval(p: Principal, tool: str, args: dict[str, Any]) -> str:
    claim = {"u": p.user_id, "t": p.tenant_id, "tool": tool, "a": json.dumps(args, sort_keys=True, default=str), "exp": time.time() + 600, "n": secrets.token_hex(8)}
    body = base64.urlsafe_b64encode(json.dumps(claim).encode()).decode()
    return f"{body}.{_sign(body)}"


def check_approval(token: str, p: Principal, tool: str, args: dict[str, Any]) -> str:
    body, _, mac = token.partition(".")
    if not mac or not hmac.compare_digest(mac, _sign(body)):
        return "invalid"
    c = json.loads(base64.urlsafe_b64decode(body))
    if (c["u"], c["t"], c["tool"], c["a"]) != (p.user_id, p.tenant_id, tool, json.dumps(args, sort_keys=True, default=str)):
        return "invalid"
    if time.time() > c["exp"]:
        return "expired"
    if c["n"] in _used:
        return "used"
    _used.add(c["n"])
    return "ok"


def approval_required(tool: str, p: Principal, args: dict[str, Any], summary: str, risk: str) -> CallToolResult:
    token = issue_approval(p, tool, args)
    text = f"approval_required: Nothing has changed yet. Show this to the person and ask them to approve:\n{summary}\nAfter they approve, call {tool} again with the same arguments and approval_token."
    return CallToolResult(is_error=True, content=[TextContent(type="text", text=text)],
                          structured_content={"error": {"code": "approval_required", "message": "A person must approve this change first.", "hint": None}, "preview": summary, "approval_token": token, "risk": risk})


# --- paging ---
def paginate(rows: list[Any], limit: int, cursor: str | None) -> tuple[list[Any], str | None, int]:
    start = int(base64.urlsafe_b64decode(cursor.encode()).decode()) if cursor else 0
    page = rows[start:start + limit]
    nxt = base64.urlsafe_b64encode(str(start + limit).encode()).decode() if start + limit < len(rows) else None
    return page, nxt, len(rows)
