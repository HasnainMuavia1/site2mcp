"""Tests for map.py and ledger.py on a small two-stack sample app. Standard library only.

Run: python3 -m unittest discover -s skills/site2mcp/scripts/tests -v
"""
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
FILES = {
    "api/package.json": '{"name":"shop-api","dependencies":{"express":"^5"}}',
    "api/src/orders.ts": """
import { Router } from "express";
const r = Router();
r.get("/api/orders", requireAuth, list);
r.get("/api/orders/:id", requireAuth, get);
r.post("/api/orders/:id/refund", requireAuth, refund);
r.delete("/api/orders/:id", requireAuth, remove);
r.post("/api/webhooks/stripe", stripeHook);
export default r;
""",
    "svc/pyproject.toml": '[project]\nname="svc"\ndependencies=["fastapi"]\n',
    "svc/app/tickets.py": """
from fastapi import APIRouter, Depends
router = APIRouter(prefix="/tickets")
@router.get("/")
def list_tickets(user=Depends(current_user)): ...
@router.post("/{ticket_id}/reply")
def reply(ticket_id: str, user=Depends(current_user)): ...
""",
    "svc/app/models.py": "class Ticket(Base):\n    __tablename__ = 'tickets'\n",
}


def run(script: str, *args: str, root: Path) -> str:
    out = subprocess.run([sys.executable, str(HERE / script), *args, "--root", str(root)], capture_output=True, text=True)
    if out.returncode != 0:
        raise AssertionError(f"{script} {args} failed: {out.stderr or out.stdout}")
    return out.stdout


class ScriptsTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        for rel, body in FILES.items():
            p = self.root / rel
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_text(body)
        run("map.py", "build", root=self.root)

    def tearDown(self):
        self.tmp.cleanup()

    def test_map_finds_routes_stacks_and_models(self):
        m = json.loads((self.root / ".site2mcp/map.json").read_text())
        paths = {(r["method"], r["path"]) for r in m["routes"]}
        self.assertIn(("GET", "/api/orders"), paths)
        self.assertIn(("POST", "/api/orders/:id/refund"), paths)
        self.assertIn(("POST", "/tickets/{ticket_id}/reply"), paths, "FastAPI router prefix applied")
        self.assertTrue({"node", "python"} <= set(m["stacks"]), m["stacks"])
        self.assertIn("MAP.md", [p.name for p in (self.root / ".site2mcp").iterdir()])

    def test_graphify_advice_follows_size_and_graph(self):
        m = json.loads((self.root / ".site2mcp/map.json").read_text())
        self.assertFalse(m["size"]["large"])
        self.assertEqual(m["graphify_advice"], "skip")
        (self.root / "graphify-out").mkdir()
        run("map.py", "build", root=self.root)
        self.assertEqual(json.loads((self.root / ".site2mcp/map.json").read_text())["graphify_advice"], "use")

    def test_large_codebase_gets_graphify_offer(self):
        big = self.root / "api/src/many.ts"
        big.write_text("\n".join(f'r.get("/api/thing{i}/:id", requireAuth, h);' for i in range(160)))
        run("map.py", "build", root=self.root)
        m = json.loads((self.root / ".site2mcp/map.json").read_text())
        self.assertTrue(m["size"]["large"])
        self.assertIn(m["graphify_advice"], ("offer", "run"))  # "run" when graphify is installed here
        self.assertIn("graphifyy==", (self.root / ".site2mcp/MAP.md").read_text() + "graphifyy==" * (m["graphify_advice"] == "run"))

    def test_ledger_plans_names_and_risks(self):
        run("ledger.py", "init", root=self.root)
        led = json.loads((self.root / ".site2mcp/ledger.json").read_text())
        tools = {t["name"]: t for t in led["tools"]}
        self.assertIn("account_whoami", tools)
        self.assertFalse(any("webhook" in n or "stripe" in n for n in tools), "webhooks are skipped")
        risks = {t["risk"] for t in tools.values()}
        self.assertTrue({"read", "destructive"} <= risks, risks)
        self.assertTrue(all(n == n.lower() and " " not in n for n in tools))

    def test_ledger_loop_merge_survives_rescan(self):
        run("ledger.py", "init", root=self.root)
        led = json.loads((self.root / ".site2mcp/ledger.json").read_text())
        orders = [t["name"] for t in led["tools"] if t["area"] == "orders"]
        self.assertGreaterEqual(len(orders), 2)
        run("ledger.py", "merge", *orders[:2], "--into", "orders_manage", root=self.root)
        run("ledger.py", "mark", "orders_manage", "done", root=self.root)
        run("ledger.py", "init", root=self.root)  # rescan keeps curation
        led = json.loads((self.root / ".site2mcp/ledger.json").read_text())
        names = {t["name"]: t for t in led["tools"]}
        self.assertEqual(names["orders_manage"]["status"], "done")
        for n in orders[:2]:
            self.assertNotIn(n, names)
        for t in led["tools"]:
            if t["status"] == "pending":
                run("ledger.py", "mark", t["name"], "done", root=self.root)
        self.assertIn("ALL TOOLS DONE", run("ledger.py", "next", root=self.root))


if __name__ == "__main__":
    unittest.main()
