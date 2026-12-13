#!/usr/bin/env python3
"""site2mcp conformance: checks a live MCP server against the site2mcp contract with the official MCP Python SDK.

  uv run --with "mcp==2.3.0" conformance.py --url http://localhost:3333/mcp --token <user token> \\
      [--other-token <token from another workspace> --probe 'orders_get:{"order_id":"lf_o1001"}'] \\
      [--limited-token <token for a low-privilege role> --forbidden 'orders_refund:{"order_id":"lf_o1002","reason":"test"}'] \\
      [--dump tools.json] [--json]

Exit code 0 when every MUST check passes. SHOULD findings are printed as warnings.
Never point it at production with a real user's token: it calls read tools, and write tools only up to the approval step
(no change is ever confirmed).
"""
from __future__ import annotations

import argparse, asyncio, json, re, sys

import httpx2
from mcp.client.client import Client
from mcp.client.streamable_http import streamable_http_client

NAME = re.compile(r"^[a-z][a-z0-9]*_[a-z0-9_]+$")
results: list[tuple[str, str, str]] = []  # (level, check, detail)


def must(ok: bool, check: str, detail: str = "") -> None:
    results.append(("PASS" if ok else "FAIL", check, detail))


def should(ok: bool, check: str, detail: str = "") -> None:
    results.append(("PASS" if ok else "WARN", check, detail))


def connect(url: str, token: str) -> Client:
    return Client(streamable_http_client(url, http_client=httpx2.AsyncClient(headers={"authorization": f"Bearer {token}"}, timeout=30)))


def parse_probe(s: str | None) -> tuple[str, dict] | None:
    if not s:
        return None
    name, _, args = s.partition(":")
    return name, json.loads(args or "{}")


async def run(a: argparse.Namespace) -> None:
    # 1. Transport and authorization (RFC 9728 / OAuth 2.1 resource server)
    r = httpx2.post(a.url, json={"jsonrpc": "2.0", "id": 1, "method": "tools/list"}, headers={"accept": "application/json, text/event-stream"})
    must(r.status_code == 401, "rejects requests without a token (401)", f"got {r.status_code}")
    challenge = r.headers.get("www-authenticate", "")
    must("resource_metadata" in challenge, "401 carries WWW-Authenticate with resource_metadata", challenge[:120])
    m = re.search(r'resource_metadata="([^"]+)"', challenge)
    if m:
        prm = httpx2.get(m.group(1))
        body = prm.json() if prm.status_code == 200 else {}
        must(prm.status_code == 200 and bool(body.get("resource")), "protected resource metadata is served", m.group(1))
        should(bool(body.get("authorization_servers")), "metadata names an authorization server")
    r = httpx2.post(a.url, json={}, headers={"origin": "https://attacker.invalid", "authorization": f"Bearer {a.token}"})
    must(r.status_code in (401, 403), "refuses an unknown browser Origin", f"got {r.status_code}")

    # 2. Tool surface quality
    async with connect(a.url, a.token) as c:
        tools = (await c.list_tools()).tools
        must(len(tools) > 0, "lists tools", f"{len(tools)} tools")
        should(len(tools) <= 80, "keeps the tool list focused (<= 80; consolidate or use tool search above that)", f"{len(tools)} tools")
        names = [t.name for t in tools]
        must(len(names) == len(set(names)), "tool names are unique")
        areas = {n.split("_")[0] for n in names}
        for t in tools:
            ann = t.annotations
            must(bool(NAME.match(t.name)), f"{t.name}: area_verb snake_case name")
            must(len(t.description or "") >= 60, f"{t.name}: description says what, when and returns (>= 60 chars)", f"{len(t.description or '')} chars")
            must(ann is not None and ann.read_only_hint is not None, f"{t.name}: has annotations (readOnlyHint etc.)")
            should(t.output_schema is not None, f"{t.name}: declares outputSchema")
            props = (t.input_schema or {}).get("properties", {})
            undocumented = [k for k, v in props.items() if k != "approval_token" and not (isinstance(v, dict) and v.get("description")) and not (isinstance(v, dict) and ("enum" in v or v.get("type") == "boolean"))]
            should(len(undocumented) <= 2, f"{t.name}: input fields are described", ", ".join(undocumented[:5]))
            if ann is not None and ann.read_only_hint is False:
                must("approval_token" in props or ann.destructive_hint is not None, f"{t.name}: write tool goes through approval (approval_token) or declares destructiveHint")
            if ann is not None and ann.read_only_hint and re.search(r"(delete|remove|refund|cancel|send|create|update)", t.name):
                results.append(("WARN", f"{t.name}: name sounds like a write but readOnlyHint is true", ""))
        should(any(n.endswith(("_search", "_list")) or "_search" in n for n in names), "has search/list tools so agents can find ids")
        should("account_whoami" in names, "has account_whoami so agents can check access")
        if a.dump:
            json.dump([{"name": t.name, "title": t.title, "description": t.description, "annotations": t.annotations.model_dump(exclude_none=True) if t.annotations else None} for t in tools], open(a.dump, "w"), indent=1)

        # 3. Write tools stop at the approval step (nothing changes without approval)
        writes = [t for t in tools if t.annotations and t.annotations.read_only_hint is False and "approval_token" in (t.input_schema or {}).get("properties", {})]
        if writes and a.write_probe:
            name, args = parse_probe(a.write_probe)
            res = await c.call_tool(name, args)
            sc = res.structured_content or {}
            must(res.is_error and (sc.get("error") or {}).get("code") == "approval_required" and bool(sc.get("preview")), f"{name}: first call returns approval_required with a preview")
            bad = await c.call_tool(name, {**args, "approval_token": "forged.token"})
            must(bad.is_error, f"{name}: a forged approval token is refused")

        # 4. Errors are tool results the model can read
        probe = parse_probe(a.probe)
        if probe:
            res = await c.call_tool(probe[0], probe[1])
            must(not res.is_error, f"{probe[0]}: works for its own workspace")
            bogus = await c.call_tool(probe[0], {k: ("does-not-exist-000" if isinstance(v, str) else v) for k, v in probe[1].items()})
            text = " ".join(getattr(b, "text", "") for b in bogus.content)
            must(bogus.is_error and bool(re.match(r"^[a-z_]+:", text)), f"{probe[0]}: unknown id gives an isError result with a code", text[:80])

    # 5. Tenant isolation and least privilege
    if a.other_token and probe:
        async with connect(a.url, a.other_token) as c:
            res = await c.call_tool(probe[0], probe[1])
            must(res.is_error, f"{probe[0]}: another workspace cannot read this record")
    if a.limited_token and a.forbidden:
        name, args = parse_probe(a.forbidden)
        async with connect(a.url, a.limited_token) as c:
            res = await c.call_tool(name, args)
            text = " ".join(getattr(b, "text", "") for b in res.content)
            must(res.is_error and "forbidden" in text, f"{name}: refused for a role without access", text[:80])
    _ = areas


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--url", required=True)
    ap.add_argument("--token", required=True, help="a test user's token (never a real user's)")
    ap.add_argument("--probe", help='a read tool and args that should succeed, e.g. orders_get:{"order_id":"x"}')
    ap.add_argument("--write-probe", help="a write tool and args; only the approval step runs, nothing is confirmed")
    ap.add_argument("--other-token", help="token for a user in another workspace (tenant isolation)")
    ap.add_argument("--limited-token", help="token for a low-privilege role")
    ap.add_argument("--forbidden", help="tool:args the limited role must be refused")
    ap.add_argument("--dump", help="write the tool list as JSON (for ledger.py verify)")
    ap.add_argument("--json", action="store_true", help="print results as JSON")
    a = ap.parse_args()
    asyncio.run(run(a))
    fails = [r for r in results if r[0] == "FAIL"]
    warns = [r for r in results if r[0] == "WARN"]
    if a.json:
        print(json.dumps([{"level": l, "check": c, "detail": d} for l, c, d in results], indent=1))
    else:
        for level, check, detail in results:
            if level != "PASS":
                print(f"{level}  {check}" + (f"  ({detail})" if detail else ""))
        print(f"\n{len(results) - len(fails) - len(warns)} passed, {len(warns)} warnings, {len(fails)} failed")
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
