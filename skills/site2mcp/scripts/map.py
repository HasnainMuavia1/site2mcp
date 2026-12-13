#!/usr/bin/env python3
"""site2mcp map: build a compact map of an app's codebase once, so agents read one small file
instead of the whole repository. Standard library only; works on any OS.

  python3 map.py build  --root <app>      # writes <app>/.site2mcp/map.json and MAP.md
  python3 map.py show   --root <app>      # prints MAP.md
  python3 map.py routes --root <app> [--area orders]   # route lines, optionally one area

What it finds: the stack(s), every HTTP route or RPC (method, path, file:line, handler, auth hints),
OpenAPI / GraphQL specs, data models, permission checks, background jobs, and any MCP server already present.
If a graphify graph (graphify-out/) exists it is linked so agents can query it for deeper questions.
On large codebases with no graph it recommends offering graphify (see references/codemap.md).
"""
from __future__ import annotations

import argparse, json, os, re, shutil, sys
from collections import Counter, defaultdict
from pathlib import Path

# A codebase this size or bigger benefits from a knowledge graph (see references/codemap.md).
LARGE = {"routes": 150, "files": 1500, "lines": 150_000}
GRAPHIFY_PIN = "graphifyy==0.9.129"

SKIP_DIRS = {".git", "node_modules", ".next", "dist", "build", "out", "vendor", ".venv", "venv", "__pycache__", "target", "bin", "obj",
             ".site2mcp", "coverage", ".turbo", ".cache", "storage", "public", "static", "graphify-out", ".idea", ".vscode", "migrations"}
CODE_EXT = {".py", ".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".rb", ".php", ".java", ".kt", ".cs", ".go", ".rs", ".graphql", ".gql", ".ex", ".exs", ".sql", ".prisma"}
MAX_FILE = 600_000

# (stack, regex, method-group, path-group); patterns are line based and deliberately conservative.
ROUTE_PATTERNS: list[tuple[str, re.Pattern[str], int | str, int]] = [
    ("express/fastify/hono/koa", re.compile(r"""\b(?:app|router|server|api|r|route|fastify|hono)\.(get|post|put|patch|delete)\(\s*['"`]([^'"`]+)['"`]"""), 1, 2),
    ("fastapi/flask/starlette", re.compile(r"""@\w+\.(get|post|put|patch|delete)\(\s*['"]([^'"]+)['"]"""), 1, 2),
    ("flask", re.compile(r"""@\w+\.route\(\s*['"]([^'"]+)['"](?:.*methods\s*=\s*\[([^\]]+)\])?"""), 2, 1),
    ("django", re.compile(r"""\b(?:re_)?path\(\s*r?['"]([^'"]*)['"]\s*,\s*([\w.]+)"""), "ANY", 1),
    ("laravel", re.compile(r"""Route::(get|post|put|patch|delete|any|resource|apiResource)\(\s*['"]([^'"]+)['"]"""), 1, 2),
    ("rails", re.compile(r"""^\s*(get|post|put|patch|delete|resources|resource)\s+[:'"]([\w/:.\-]+)"""), 1, 2),
    ("spring", re.compile(r"""@(Get|Post|Put|Patch|Delete|Request)Mapping\(\s*(?:value\s*=\s*|path\s*=\s*)?\{?\s*"([^"]*)\""""), 1, 2),
    ("aspnet", re.compile(r"""\[Http(Get|Post|Put|Patch|Delete)\(\s*"([^"]*)"\s*\)\]"""), 1, 2),
    ("aspnet-minimal", re.compile(r"""\.Map(Get|Post|Put|Patch|Delete)\(\s*"([^"]+)\""""), 1, 2),
    ("go", re.compile(r"""\.(GET|POST|PUT|PATCH|DELETE|Get|Post|Put|Patch|Delete)\(\s*"(/[^"]*)\""""), 1, 2),
    ("go-mux", re.compile(r"""HandleFunc\(\s*"((?:(?:GET|POST|PUT|PATCH|DELETE)\s+)?/[^"]*)\""""), "SPLIT", 1),
    ("nestjs", re.compile(r"""@(Get|Post|Put|Patch|Delete)\(\s*['"]?([^'")]*)['"]?\s*\)"""), 1, 2),
    ("phoenix", re.compile(r"""^\s*(get|post|put|patch|delete|resources)\s+"([^"]+)\""""), 1, 2),
]
NEXT_ROUTE_EXPORT = re.compile(r"""export\s+(?:async\s+)?(?:function|const)\s+(GET|POST|PUT|PATCH|DELETE)\b""")
SERVER_ACTION = re.compile(r"""^\s*['"]use server['"]""", re.M)
EXPORTED_FN = re.compile(r"""export\s+(?:async\s+)?function\s+(\w+)""")
GRAPHQL_OP = re.compile(r"""^\s*type\s+(Query|Mutation)\s*\{([^}]*)\}""", re.M | re.S)
AUTH_HINT = re.compile(r"""(login_required|permission_required|IsAuthenticated|has_perm|require[_A-Z]?(?:role|perm|auth|user|scope)\w*|authorize\w*|@PreAuthorize|\[Authorize|can\(|cannot\(|abilit|policy|Gate::|before_action\s+:authenticate|auth\(\)|middleware\(['"]auth|getServerSession|currentUser|current_user|Depends\(\s*(?:get_current|require)\w*)""", re.I)
MODEL_HINT = [
    re.compile(r"""^\s*class\s+(\w+)\((?:[\w.]*Model|Base|db\.Model|SQLModel|Document)\b"""),   # Django, SQLAlchemy, SQLModel
    re.compile(r"""^\s*model\s+(\w+)\s*\{"""),                                                    # Prisma
    re.compile(r"""@Entity\b.*\n?\s*(?:export\s+)?class\s+(\w+)"""),                              # TypeORM / JPA (same line case)
    re.compile(r"""^\s*class\s+(\w+)\s*<\s*(?:ApplicationRecord|ActiveRecord::Base)"""),         # Rails
    re.compile(r"""^\s*class\s+(\w+)\s+extends\s+(?:Model|Authenticatable)\b"""),               # Laravel
    re.compile(r"""(?:pgTable|mysqlTable|sqliteTable)\(\s*['"](\w+)['"]"""),                     # Drizzle
    re.compile(r"""mongoose\.model\(\s*['"](\w+)['"]"""),
    re.compile(r"""CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?[`"\[]?(?:\w+[`"\]]?\.)?[`"\[]?(\w+)""", re.I),  # SQL schemas
]
JOB_HINT = re.compile(r"""(@shared_task|@celery|@app\.task|cron\(|schedule\.|BullMQ|new\s+Queue\(|perform_later|dispatch\(new|@Scheduled|sidekiq_options|inngest|trigger\.dev)""")
MCP_HINT = re.compile(r"""(@modelcontextprotocol/|from\s+mcp[.\s]|import\s+mcp\b|McpServer|MCPServer|FastMCP|mcp\.server)""")
STACK_FILES = {"package.json": "node", "next.config.js": "nextjs", "next.config.mjs": "nextjs", "next.config.ts": "nextjs", "pyproject.toml": "python",
               "requirements.txt": "python", "manage.py": "django", "composer.json": "php", "artisan": "laravel", "Gemfile": "ruby",
               "config/routes.rb": "rails", "pom.xml": "java", "build.gradle": "java", "build.gradle.kts": "kotlin", "go.mod": "go",
               "Cargo.toml": "rust", "mix.exs": "elixir"}

API_PREFIX = re.compile(r"^/?(?:api/)?(?:v\d+/)?")


def area_of(path: str) -> str:
    p = API_PREFIX.sub("", path.strip("/"))
    seg = next((s for s in p.split("/") if s and not s.startswith((":", "{", "[", "<", "*"))), "root")
    return re.sub(r"[^a-z0-9]+", "_", seg.lower()).strip("_") or "root"


def walk(root: Path):
    for dp, dns, fns in os.walk(root):
        dns[:] = [d for d in dns if d not in SKIP_DIRS and not d.startswith(".")]
        for fn in fns:
            p = Path(dp) / fn
            if p.suffix in CODE_EXT or fn in ("routes.rb",):
                try:
                    if p.stat().st_size <= MAX_FILE:
                        yield p
                except OSError:
                    pass


def next_route_path(rel: str) -> str | None:
    """app/api/orders/[id]/route.ts -> /api/orders/[id]; pages/api/x.ts -> /api/x"""
    parts = Path(rel).parts
    for anchor in ("app", "pages"):
        if anchor in parts:
            seg = list(parts[parts.index(anchor) + 1:])
            if anchor == "app" and seg and seg[-1].startswith("route."):
                seg = seg[:-1]
            elif anchor == "pages" and seg and seg[0] == "api":
                seg[-1] = Path(seg[-1]).stem
                if seg[-1] == "index":
                    seg = seg[:-1]
            else:
                return None
            seg = [s for s in seg if not (s.startswith("(") and s.endswith(")"))]
            return "/" + "/".join(seg)
    return None


def build(root: Path) -> dict:
    root = root.resolve()
    stacks = Counter()
    bases = [root] + [d for d in sorted(root.iterdir()) if d.is_dir() and d.name not in SKIP_DIRS and not d.name.startswith(".")]
    for base in bases:  # the root and one level down, for monorepos
        for f, s in STACK_FILES.items():
            if (base / f).exists():
                stacks[s] += 1
    for pkg in [b / "package.json" for b in bases if (b / "package.json").exists()]:
        try:
            pj = json.loads(pkg.read_text())
            deps = {**pj.get("dependencies", {}), **pj.get("devDependencies", {})}
            for name, s in [("next", "nextjs"), ("express", "express"), ("fastify", "fastify"), ("hono", "hono"), ("@nestjs/core", "nestjs"), ("koa", "koa"), ("@remix-run/node", "remix"), ("@sveltejs/kit", "sveltekit"), ("nuxt", "nuxt")]:
                if name in deps:
                    stacks[s] += 1
        except (json.JSONDecodeError, OSError):
            pass

    routes, models, auth_files, jobs, mcp_files, specs, gql, actions = [], set(), Counter(), [], [], [], [], []
    controller_prefix: dict[str, str] = {}
    n_files = n_lines = 0
    for p in walk(root):
        rel = str(p.relative_to(root))
        try:
            text = p.read_text(errors="ignore")
        except OSError:
            continue
        lines = text.splitlines()
        n_files += 1
        n_lines += len(lines)
        if AUTH_HINT.search(text):
            auth_files[rel] = len(AUTH_HINT.findall(text))
        if MCP_HINT.search(text):
            mcp_files.append(rel)
        if JOB_HINT.search(text):
            jobs.append(rel)
        for rx in MODEL_HINT:
            for m in rx.finditer(text):
                models.add(m.group(1))
        if p.suffix in (".graphql", ".gql") or "gql`" in text or "typeDefs" in text:
            for m in GRAPHQL_OP.finditer(text):
                for field in re.findall(r"^\s*(\w+)\s*[(:]", m.group(2), re.M):
                    gql.append({"kind": m.group(1).lower(), "name": field, "file": rel})
        # Next.js route handlers and server actions
        np_ = next_route_path(rel) if p.suffix in (".ts", ".tsx", ".js", ".jsx") else None
        if np_ is not None:
            for i, line in enumerate(lines, 1):
                m = NEXT_ROUTE_EXPORT.search(line)
                if m:
                    routes.append({"method": m.group(1), "path": np_, "file": rel, "line": i, "stack": "nextjs", "auth": bool(AUTH_HINT.search(text))})
        if SERVER_ACTION.search(text):
            for m in EXPORTED_FN.finditer(text):
                actions.append({"name": m.group(1), "file": rel, "line": text[:m.start()].count("\n") + 1})
        fa = re.search(r"""APIRouter\([^)]*prefix\s*=\s*['"]([^'"]+)['"]""", text)
        file_prefix = fa.group(1).rstrip("/") if fa else ""
        if "@Controller(" in text:
            cm = re.search(r"""@Controller\(\s*['"]([^'"]*)['"]""", text)
            controller_prefix[rel] = "/" + cm.group(1).strip("/") if cm else ""
        for i, line in enumerate(lines, 1):
            for stack, rx, mg, pg in ROUTE_PATTERNS:
                m = rx.search(line)
                if not m:
                    continue
                if stack == "nestjs" and rel not in controller_prefix:
                    continue
                if stack == "rails" and not rel.endswith("routes.rb"):
                    continue
                if stack == "phoenix" and not rel.endswith("router.ex"):
                    continue
                if stack == "django" and "urls" not in rel:
                    continue
                path = m.group(pg)
                if mg == "ANY":
                    method = "ANY"
                elif mg == "SPLIT":
                    method, _, path = path.partition(" ") if " " in path else ("ANY", "", path)
                else:
                    method = (m.group(mg) or "GET") if isinstance(mg, int) else "ANY"
                    if stack == "flask":
                        method = ",".join(x.strip(" '\"").upper() for x in (m.group(2) or "GET").split(","))
                method = method.upper()
                if stack == "nestjs":
                    path = (controller_prefix.get(rel, "") + "/" + path.strip("/")).rstrip("/") or "/"
                if file_prefix and p.suffix == ".py" and not path.startswith(file_prefix):
                    path = file_prefix + ("/" + path.lstrip("/") if path.strip("/") else "")
                if stack == "django":
                    path = "/" + path.lstrip("^").rstrip("$")
                window = "\n".join(lines[max(0, i - 4): i + 6])
                routes.append({"method": method, "path": path if path.startswith("/") else "/" + path, "file": rel, "line": i, "stack": stack, "auth": bool(AUTH_HINT.search(window))})
                break
    for spec in list(root.glob("**/openapi*.json"))[:5] + list(root.glob("**/openapi*.y*ml"))[:5] + list(root.glob("**/swagger*.json"))[:5]:
        if not any(part in SKIP_DIRS for part in spec.parts):
            specs.append(str(spec.relative_to(root)))

    seen, uniq = set(), []
    for r in routes:
        k = (r["method"], r["path"], r["file"])
        if k not in seen:
            seen.add(k)
            r["area"] = area_of(r["path"])
            uniq.append(r)
    graphify = root / "graphify-out"
    large = len(uniq) >= LARGE["routes"] or n_files >= LARGE["files"] or n_lines >= LARGE["lines"]
    if graphify.exists():
        advice = "use"
    elif large:
        advice = "run" if shutil.which("graphify") else "offer"
    else:
        advice = "skip"
    return {
        "root": str(root), "stacks": [s for s, _ in stacks.most_common()],
        "routes": sorted(uniq, key=lambda r: (r["area"], r["path"], r["method"])),
        "server_actions": actions, "graphql": gql, "openapi": specs, "models": sorted(models),
        "auth_files": [f for f, _ in auth_files.most_common(25)], "jobs": sorted(set(jobs))[:40], "existing_mcp": sorted(set(mcp_files))[:20],
        "graphify": str(graphify.relative_to(root)) if graphify.exists() else None,
        "size": {"files": n_files, "lines": n_lines, "large": large},
        "graphify_advice": advice,
    }


GRAPHIFY_ADVICE = {
    "use": "A graphify graph exists at `{path}`: query it for call chains and cross-file questions instead of reading files.",
    "run": "Large codebase and graphify is installed: build a graph of the code folders (`/graphify <code dir>`) before the loop. See references/codemap.md.",
    "offer": "Large codebase, no graph: ask the user once whether to install graphify (`uv tool install {pin}`) to save tokens. If they decline, this map is enough. See references/codemap.md.",
    "skip": "This map is enough for a codebase this size; no knowledge graph needed.",
}


def render(m: dict) -> str:
    by = defaultdict(list)
    for r in m["routes"]:
        by[r["area"]].append(r)
    out = [f"# Code map: {Path(m['root']).name}", "",
           f"Stacks: {', '.join(m['stacks']) or 'unknown'}  |  Routes: {len(m['routes'])}  |  Areas: {len(by)}  |  Models: {len(m['models'])}", ""]
    size = m.get("size", {})
    out += [f"Size: {size.get('files', '?')} source files, {size.get('lines', '?')} lines{' (large)' if size.get('large') else ''}", ""]
    out += [GRAPHIFY_ADVICE[m.get("graphify_advice", "skip")].format(path=m["graphify"], pin=GRAPHIFY_PIN), ""]
    if m["existing_mcp"]:
        out += ["Existing MCP code (extend it, don't start a second server):"] + [f"- {f}" for f in m["existing_mcp"]] + [""]
    if m["openapi"]:
        out += ["OpenAPI specs (use them as the source of truth for inputs and outputs):"] + [f"- {f}" for f in m["openapi"]] + [""]
    out += ["## Routes by area", "Legend: 🔒 auth check seen near the handler.", ""]
    for area, rs in sorted(by.items()):
        out.append(f"### {area} ({len(rs)})")
        for r in rs:
            out.append(f"- {r['method']:6} {r['path']}  {'🔒 ' if r['auth'] else ''}`{r['file']}:{r['line']}`")
        out.append("")
    if m["server_actions"]:
        out += ["## Server actions"] + [f"- {a['name']}  `{a['file']}:{a['line']}`" for a in m["server_actions"][:200]] + [""]
    if m["graphql"]:
        out += ["## GraphQL"] + [f"- {g['kind']} {g['name']}  `{g['file']}`" for g in m["graphql"][:200]] + [""]
    if m["models"]:
        out += ["## Data models", ", ".join(m["models"][:300]), ""]
    if m["auth_files"]:
        out += ["## Where permissions are checked (most first)"] + [f"- {f}" for f in m["auth_files"]] + [""]
    if m["jobs"]:
        out += ["## Background jobs / schedulers"] + [f"- {f}" for f in m["jobs"]] + [""]
    return "\n".join(out)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("cmd", choices=["build", "show", "routes"])
    ap.add_argument("--root", default=".")
    ap.add_argument("--area")
    a = ap.parse_args()
    root = Path(a.root)
    out = root / ".site2mcp"
    if a.cmd == "build":
        m = build(root)
        out.mkdir(exist_ok=True)
        (out / "map.json").write_text(json.dumps(m, indent=1))
        (out / "MAP.md").write_text(render(m))
        areas = len({r["area"] for r in m["routes"]})
        print(f"Mapped {len(m['routes'])} routes in {areas} areas, {len(m['server_actions'])} server actions, {len(m['graphql'])} GraphQL fields, {len(m['models'])} models.")
        print(f"Stacks: {', '.join(m['stacks']) or 'unknown'}. Wrote {out / 'MAP.md'} ({len((out / 'MAP.md').read_text()) // 4} tokens approx).")
        print(f"Size: {m['size']['files']} files, {m['size']['lines']} lines. graphify: {m['graphify_advice']}"
              + (f" (ask the user, then: uv tool install {GRAPHIFY_PIN})" if m["graphify_advice"] == "offer" else ""))
        if not (root / ".gitignore").exists() or ".site2mcp" not in (root / ".gitignore").read_text():
            print("Tip: add .site2mcp/ to .gitignore.")
        return 0
    if not (out / "map.json").exists():
        print("No map yet. Run: map.py build --root", root, file=sys.stderr)
        return 1
    m = json.loads((out / "map.json").read_text())
    if a.cmd == "show":
        print((out / "MAP.md").read_text())
    else:
        for r in m["routes"]:
            if not a.area or r["area"] == a.area:
                print(f"{r['method']:6} {r['path']:50} {r['file']}:{r['line']}{'  auth' if r['auth'] else ''}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
