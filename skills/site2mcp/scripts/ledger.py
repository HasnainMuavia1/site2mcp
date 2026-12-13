#!/usr/bin/env python3
"""site2mcp ledger: the work list that makes the loop finish. Every capability the app has becomes a planned
tool; the loop builds them one at a time until `next` prints ALL TOOLS DONE.

  python3 ledger.py init    --root <app>            # from .site2mcp/map.json (run map.py build first); keeps earlier statuses
  python3 ledger.py next    --root <app>            # the next tool to build, with its routes, handlers, risk and checklist
  python3 ledger.py mark    <tool> done|skip|issue|pending [--note "..."] --root <app>
  python3 ledger.py rename  <tool> <new_name> --root <app>
  python3 ledger.py merge   <tool> <tool>... --into <name> --root <app>
  python3 ledger.py add     <tool> --risk read|write|destructive|external --note "why" --root <app>
  python3 ledger.py status  --root <app>
  python3 ledger.py verify  --root <app> --tools tools.json   # compare with the server's real tool list (conformance.py --dump)
"""
from __future__ import annotations

import argparse, json, re, sys
from collections import defaultdict
from pathlib import Path

DESTRUCTIVE = re.compile(r"(refund|delete|destroy|remove|cancel|void|purge|revoke|terminate|wipe|reset|archive|deactivate|disable|reject|close)", re.I)
EXTERNAL = re.compile(r"(send|email|mail|notify|invite|publish|sms|whatsapp|share|webhook|post_to|broadcast|remind|charge|payout|checkout)", re.I)
PLUMBING = re.compile(r"^/?(?:api/)?(?:v\d+/)?(auth|login|logout|signup|register|oauth|callback|webhooks?|health|healthz|ready|metrics|static|assets|favicon|csrf|sso|saml|\.well-known)\b", re.I)
PARAM = re.compile(r"^(?::\w+|\{[^}]+\}|\[[^\]]+\]|<[^>]+>|\*)$")
STATUSES = ("pending", "done", "skip", "issue")


def snake(s: str) -> str:
    return re.sub(r"_+", "_", re.sub(r"[^a-z0-9]+", "_", s.lower())).strip("_")


ACTION_VERBS = {"cancel", "refund", "archive", "unarchive", "restore", "join", "leave", "send", "pin", "unpin", "export", "import", "merge",
                "approve", "reject", "assign", "unassign", "invite", "forward", "close", "reopen", "complete", "start", "stop", "resume", "pause",
                "publish", "duplicate", "clone", "move", "convert", "promote", "transfer", "submit", "verify", "sync", "upload", "download", "read",
                "react", "reactions", "save", "hide", "withdraw", "transcribe", "check_in", "check_out", "checkin", "checkout", "answer", "keep",
                "search", "summary", "summarize", "preview", "count", "stats", "report", "enhance", "draft", "generate", "ask", "feedback", "decisions"}
READ_WORDS = re.compile(r"(^|_)(search|list|get|preview|count|stats|summary|report|lookup|find|browse|mentionables|presence)($|_)")


def singular(w: str) -> str:
    if w.endswith("ies"):
        return w[:-3] + "y"
    return w[:-1] if w.endswith("s") and not w.endswith(("ss", "us", "as", "is")) else w


def plan_tool(method: str, path: str, area: str) -> tuple[str, str]:
    """Suggest a tool name (area_verb_object) and a risk for one route. Routes that land on the same name share one tool."""
    segs = [s for s in re.sub(r"^/?(?:api/)?(?:v\d+/)?", "", path.strip("/")).split("/") if s]
    idx = next((i for i, s in enumerate(segs) if snake(s) == area), 0)
    after = segs[idx + 1:]
    words = [snake(s) for s in after if not PARAM.match(s)]
    ends_with_param = bool(after) and bool(PARAM.match(after[-1]))
    m = method.upper().split(",")[0]
    if words and words[-1] in ACTION_VERBS:           # /orders/{id}/refund -> orders_refund
        obj = [singular(w) for w in words[:-1]]
        name = "_".join([area, words[-1], *obj])
    else:
        obj = words
        verb = {"GET": "get" if ends_with_param else ("search" if not obj else "list"), "ANY": "get" if ends_with_param else "search",
                "POST": "create" if obj or not ends_with_param else "update", "PUT": "update", "PATCH": "update", "DELETE": "delete" if not obj else "remove"}.get(m, m.lower())
        if obj and verb in ("get", "create", "update", "remove") and not ends_with_param:
            obj = [*obj[:-1], singular(obj[-1])] if verb != "list" else obj
        elif obj and verb in ("get", "update", "remove"):
            obj = [*obj[:-1], singular(obj[-1])]
        name = "_".join([area, verb, *obj])
    name = snake(name)[:60]
    if m in ("GET", "HEAD") or READ_WORDS.search(name.split("_", 1)[-1]) and not DESTRUCTIVE.search(name):
        risk = "read"
    elif DESTRUCTIVE.search(name) or m == "DELETE":
        risk = "destructive"
    elif EXTERNAL.search(name):
        risk = "external"
    else:
        risk = "write"
    return name, risk


def ledger_path(root: Path) -> Path:
    return root / ".site2mcp" / "ledger.json"


def load(root: Path) -> dict:
    p = ledger_path(root)
    if not p.exists():
        sys.exit("No ledger yet. Run: ledger.py init --root " + str(root))
    return json.loads(p.read_text())


def save(root: Path, led: dict) -> None:
    ledger_path(root).write_text(json.dumps(led, indent=1))


def init(root: Path) -> dict:
    mp = root / ".site2mcp" / "map.json"
    if not mp.exists():
        sys.exit("No map yet. Run: map.py build --root " + str(root))
    m = json.loads(mp.read_text())
    prev = json.loads(ledger_path(root).read_text()) if ledger_path(root).exists() else {"tools": [], "merged": []}
    old = {t["name"]: t for t in prev["tools"]}
    merged_away = {x["name"]: x["merged_into"] for x in prev.get("merged", [])}
    tools: dict[str, dict] = {}
    for r in m["routes"]:
        if PLUMBING.search(r["path"]) or re.search(r"(^|/)(webhooks?|callback|oauth)(/|$)", r["path"], re.I):
            continue
        name, risk = plan_tool(r["method"], r["path"], r["area"])
        t = tools.setdefault(name, {"name": name, "area": r["area"], "risk": risk, "status": "pending", "note": "", "routes": []})
        t["routes"].append(f"{r['method']} {r['path']}  {r['file']}:{r['line']}")
        order = ["read", "write", "external", "destructive"]
        t["risk"] = max(t["risk"], risk, key=order.index)
    for a in m.get("server_actions", []):
        name = snake(re.sub(r"(?<!^)(?=[A-Z])", "_", a["name"]))
        area = name.split("_")[-1] if "_" in name else "actions"
        _, risk = plan_tool("POST", f"/{area}/{name}", area)
        tools.setdefault(name, {"name": name, "area": area, "risk": risk, "status": "pending", "note": "server action", "routes": []})["routes"].append(f"ACTION {a['name']}  {a['file']}:{a['line']}")
    for g in m.get("graphql", []):
        name = snake(re.sub(r"(?<!^)(?=[A-Z])", "_", g["name"]))
        risk = "read" if g["kind"] == "query" else plan_tool("POST", f"/x/{name}", "x")[1]
        tools.setdefault(name, {"name": name, "area": name.split("_")[0], "risk": risk, "status": "pending", "note": "graphql", "routes": []})["routes"].append(f"GRAPHQL {g['kind']} {g['name']}  {g['file']}")
    # Platform tools every enterprise server should have.
    tools.setdefault("account_whoami", {"name": "account_whoami", "area": "account", "risk": "read", "status": "pending", "note": "platform: who is signed in, their workspace, role and allowed scopes", "routes": []})
    for name, t in old.items():  # keep decisions from earlier runs (renames, merges, done, skip)
        if name in tools:
            tools[name].update({k: t[k] for k in ("status", "note", "risk") if k in t})
        elif t.get("status") in ("done", "skip", "issue") or t.get("added") or t.get("curated"):
            tools[name] = t
    for name in merged_away:  # merged tools stay merged; their routes already live on the target
        tools.pop(name, None)
    led = {"version": 1, "tools": sorted(tools.values(), key=lambda t: (t["area"], t["name"])), "merged": prev.get("merged", [])}
    save(root, led)
    return led


CHECKLIST = """Build checklist (all must hold before `mark done`):
 1. Read the handler(s) above and call the SAME service/function the app uses; never re-implement business rules or query the DB around them.
 2. Name: area_verb[_object], snake_case. Description: what it does, when to use it, what it returns, limits (3-5 sentences).
 3. Input: typed schema with descriptions, enums for fixed values, bounds on numbers and lists; ids come from a search tool.
 4. Output: outputSchema + structuredContent; concise by default (response_format=detailed for more); paginate lists (limit + cursor).
 5. Auth: the caller's own permissions and tenant via the shared guard; never a service account that sees more than the user.
 6. Risk {risk}: annotations from the risk class; anything but read goes through the approval step (preview, then approval_token).
 7. Errors: return isError results with code, message and a hint the model can act on (not_found, forbidden, invalid_input, conflict...).
 8. Test: one happy path, one permission denial, one other-tenant id; run conformance.py after every few tools."""


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("cmd", choices=["init", "next", "mark", "rename", "merge", "add", "status", "verify"])
    ap.add_argument("args", nargs="*")
    ap.add_argument("--root", default=".")
    ap.add_argument("--note", default="")
    ap.add_argument("--into")
    ap.add_argument("--risk", choices=["read", "write", "destructive", "external"])
    ap.add_argument("--tools")
    a = ap.parse_args()
    root = Path(a.root)

    if a.cmd == "init":
        led = init(root)
        areas = len({t["area"] for t in led["tools"]})
        done = sum(t["status"] in ("done", "skip") for t in led["tools"])
        print(f"Ledger: {len(led['tools'])} tools planned across {areas} areas ({done} already done or skipped).")
        print("Review names and merges first (ledger.py status), then loop: ledger.py next")
        return 0

    led = load(root)
    by = {t["name"]: t for t in led["tools"]}

    if a.cmd == "next":
        for t in led["tools"]:
            if t["status"] == "pending":
                left = sum(x["status"] == "pending" for x in led["tools"])
                print(f"NEXT TOOL: {t['name']}   (area {t['area']}, risk {t['risk']}, {left} pending)")
                if t["note"]:
                    print(f"Note: {t['note']}")
                print("Routes / handlers:" if t["routes"] else "No route: build it from the app's existing service layer.")
                for r in t["routes"]:
                    print(f"  - {r}")
                print(CHECKLIST.format(risk=t["risk"]))
                print(f"\nWhen done: ledger.py mark {t['name']} done --root {a.root}")
                return 0
        issues = [t["name"] for t in led["tools"] if t["status"] == "issue"]
        if issues:
            print("ALL TOOLS BUILT, but these need another pass: " + ", ".join(issues))
            return 0
        print("ALL TOOLS DONE. Run conformance.py, then ledger.py verify --tools <dump>.")
        return 0

    if a.cmd == "mark":
        if len(a.args) != 2 or a.args[1] not in STATUSES:
            sys.exit("usage: ledger.py mark <tool> done|skip|issue|pending [--note ...]")
        t = by.get(a.args[0]) or sys.exit(f"No tool {a.args[0]}. See ledger.py status.")
        if a.args[1] in ("skip", "issue") and not a.note:
            sys.exit("skip and issue need --note with the reason.")
        t["status"], t["note"] = a.args[1], a.note or t["note"]
    elif a.cmd == "rename":
        old, new = a.args
        if new in by:
            sys.exit(f"{new} already exists; use merge.")
        t = by.pop(old)
        t["name"], t["curated"] = snake(new), True
        by[t["name"]] = t
        led.setdefault("merged", []).append({"name": old, "merged_into": t["name"]})
    elif a.cmd == "merge":
        if not a.into or not a.args:
            sys.exit("usage: ledger.py merge <tool>... --into <name>")
        name = snake(a.into)
        target = by.get(name) or {"name": name, "area": by[a.args[0]]["area"], "risk": "read", "status": "pending", "note": "", "routes": [], "curated": True}
        order = ["read", "write", "external", "destructive"]
        for n in a.args:
            src = by.pop(n, None) or sys.exit(f"No tool {n}")
            if src is target:
                continue
            target["routes"] += src["routes"]
            target["risk"] = max(target["risk"], src["risk"], key=order.index)
            led.setdefault("merged", []).append({"name": n, "merged_into": name})
        by[name] = target
        led["tools"] = sorted(by.values(), key=lambda t: (t["area"], t["name"]))
    elif a.cmd == "add":
        name = snake(a.args[0])
        by[name] = {"name": name, "area": name.split("_")[0], "risk": a.risk or "read", "status": "pending", "note": a.note, "routes": [], "added": True}
        led["tools"] = sorted(by.values(), key=lambda t: (t["area"], t["name"]))
    elif a.cmd == "status":
        areas = defaultdict(list)
        for t in led["tools"]:
            areas[t["area"]].append(t)
        total = len(led["tools"])
        done = sum(t["status"] in ("done", "skip") for t in led["tools"])
        print(f"{done}/{total} done or skipped\n")
        mark = {"done": "✔", "skip": "–", "issue": "!", "pending": "·"}
        for area, ts in sorted(areas.items()):
            print(f"{area}: " + "  ".join(f"{mark[t['status']]} {t['name']}({t['risk'][0]})" for t in ts))
        return 0
    elif a.cmd == "verify":
        if not a.tools:
            sys.exit("usage: ledger.py verify --tools tools.json (from conformance.py --dump)")
        live = {t["name"] for t in json.loads(Path(a.tools).read_text())}
        want = {t["name"] for t in led["tools"] if t["status"] == "done"}
        missing, extra = sorted(want - live), sorted(live - {t["name"] for t in led["tools"]})
        for n in missing:
            print(f"MISSING on server (marked done): {n}")
        for n in extra:
            print(f"ON SERVER but not in ledger: {n}  (ledger.py add {n} --note ... then mark done)")
        if not missing and not extra:
            print(f"OK: all {len(want)} done tools are live.")
        return 1 if missing else 0
    if a.cmd in ("mark", "rename"):
        led["tools"] = sorted(by.values(), key=lambda t: (t["area"], t["name"]))
    save(root, led)
    print("saved")
    return 0


if __name__ == "__main__":
    sys.exit(main())
