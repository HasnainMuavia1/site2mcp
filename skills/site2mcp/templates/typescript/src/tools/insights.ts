import { z } from "zod";
import { defineTool } from "../kit/tool.js";
import { pageInput, pageOutput, paginate } from "../kit/paging.js";
import { auditLog, db } from "../domain/store.js";

export const accountWhoami = defineTool({
  name: "account_whoami", title: "Who am I", scope: "account:read", risk: "read",
  description: "Show the signed-in user, their workspace, role and which kinds of actions they may take. Call it first when unsure what is allowed.",
  input: z.object({}),
  output: z.object({ user_id: z.string(), workspace: z.string(), roles: z.array(z.string()), scopes: z.array(z.string()) }),
  run(_a, p) { return { user_id: p.userId, workspace: p.tenantId, roles: p.roles, scopes: p.scopes }; },
});

export const reportsSalesSummary = defineTool({
  name: "reports_sales_summary", title: "Sales summary", scope: "reports:read", risk: "read",
  description: "Revenue, order count, average order value, top products and status breakdown for a date range. Use it for 'how are sales' questions instead of paging through orders. Cancelled and refunded orders are excluded from revenue.",
  input: z.object({
    from: z.string().date().optional().describe("Start date, YYYY-MM-DD. Omit for all time."),
    to: z.string().date().optional().describe("End date, YYYY-MM-DD."),
    top: z.number().int().min(1).max(20).default(5).describe("How many top products to return."),
  }),
  output: z.object({ revenue: z.number(), orders: z.number(), average_order_value: z.number(), by_status: z.record(z.string(), z.number()), top_products: z.array(z.object({ sku: z.string(), units: z.number(), revenue: z.number() })) }),
  run(a, p) {
    const rows = db(p.tenantId).orders.filter((o) => (!a.from || o.createdAt.slice(0, 10) >= a.from) && (!a.to || o.createdAt.slice(0, 10) <= a.to));
    const counted = rows.filter((o) => o.status !== "cancelled" && o.status !== "refunded");
    const revenue = counted.reduce((s, o) => s + o.total, 0);
    const by_status: Record<string, number> = {};
    for (const o of rows) by_status[o.status] = (by_status[o.status] ?? 0) + 1;
    const prod = new Map<string, { units: number; revenue: number }>();
    for (const o of counted) for (const i of o.items) { const x = prod.get(i.sku) ?? { units: 0, revenue: 0 }; x.units += i.qty; x.revenue += i.qty * i.price; prod.set(i.sku, x); }
    const top_products = [...prod].map(([sku, v]) => ({ sku, ...v })).sort((x, y) => y.revenue - x.revenue).slice(0, a.top);
    return { revenue, orders: counted.length, average_order_value: counted.length ? Math.round((revenue / counted.length) * 100) / 100 : 0, by_status, top_products };
  },
});

export const reportsExport = defineTool({
  name: "reports_export", title: "Export as CSV", scope: "reports:read", risk: "read",
  description: "Export orders, customers or invoices as CSV text (max 500 rows) for a spreadsheet. Prefer the search tools for questions; use this only when the person asks for a file.",
  input: z.object({ entity: z.enum(["orders", "customers", "invoices"]), max_rows: z.number().int().min(1).max(500).default(200) }),
  output: z.object({ filename: z.string(), rows: z.number(), csv: z.string() }),
  run(a, p) {
    const t = db(p.tenantId);
    const esc = (v: unknown) => { const s = String(v ?? ""); return /^[=+\-@]/.test(s) ? `'${s}` : /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const table: Record<string, unknown>[] =
      a.entity === "orders" ? t.orders.map((o) => ({ id: o.id, customer_id: o.customerId, total: o.total, status: o.status, created_at: o.createdAt }))
      : a.entity === "customers" ? t.customers.map((c) => ({ id: c.id, name: c.name, email: c.email, tier: c.tier, city: c.city }))
      : t.invoices.map((i) => ({ id: i.id, order_id: i.orderId, amount: i.amount, status: i.status }));
    const rows = table.slice(0, a.max_rows);
    const head = Object.keys(rows[0] ?? {});
    const csv = [head.join(","), ...rows.map((r) => head.map((h) => esc(r[h])).join(","))].join("\n");
    return { filename: `${a.entity}-${new Date().toISOString().slice(0, 10)}.csv`, rows: rows.length, csv };
  },
});

export const auditSearch = defineTool({
  name: "audit_search", title: "Search the audit log", scope: "audit:read", risk: "read",
  description: "See which tools were called in this workspace, by whom, and the outcome (ok, error, denied, dry_run). Owners only. Arguments are not stored.",
  input: z.object({ tool: z.string().optional().describe("Only calls to this tool."), user_id: z.string().optional().describe("Only calls by this user."), ...pageInput }),
  output: z.object({ entries: z.array(z.object({ at: z.string(), user_id: z.string(), tool: z.string(), outcome: z.string() })), ...pageOutput }),
  run(a, p) {
    const rows = auditLog.filter((r) => r.tenantId === p.tenantId && (!a.tool || r.tool === a.tool) && (!a.user_id || r.userId === a.user_id)).slice().reverse();
    const { page, next_cursor, total } = paginate(rows, a.limit, a.cursor);
    return { entries: page.map((r) => ({ at: r.at, user_id: r.userId, tool: r.tool, outcome: r.outcome })), next_cursor, total };
  },
});
