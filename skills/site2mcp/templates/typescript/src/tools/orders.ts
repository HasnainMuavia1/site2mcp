import { z } from "zod";
import { defineTool } from "../kit/tool.js";
import { ToolError } from "../kit/errors.js";
import { pageInput, pageOutput, paginate, responseFormat } from "../kit/paging.js";
import { db, mustFind, nextId, type Order, type OrderStatus } from "../domain/store.js";

const STATUS = z.enum(["pending", "paid", "shipped", "delivered", "cancelled", "refunded"]);
/** Allowed status moves. The tool refuses anything else, the same way the app's own UI would. */
const NEXT: Record<OrderStatus, OrderStatus[]> = { pending: ["paid", "cancelled"], paid: ["shipped", "cancelled"], shipped: ["delivered"], delivered: [], cancelled: [], refunded: [] };

const orderConcise = z.object({ id: z.string(), customer: z.string(), total: z.number(), status: STATUS, created_at: z.string() });
const orderDetailed = orderConcise.extend({ customer_id: z.string(), items: z.array(z.object({ sku: z.string(), qty: z.number(), price: z.number() })), note: z.string().nullable() });

function shape(o: Order, customers: { id: string; name: string }[], detailed: boolean) {
  const customer = customers.find((c) => c.id === o.customerId)?.name ?? "Unknown";
  const base = { id: o.id, customer, total: o.total, status: o.status, created_at: o.createdAt };
  return detailed ? { ...base, customer_id: o.customerId, items: o.items, note: o.note ?? null } : base;
}

export const ordersSearch = defineTool({
  name: "orders_search", title: "Search orders", scope: "orders:read", risk: "read",
  description: "Find orders by customer name, status, date range or minimum total. Use this before any order action to get the order id. Returns newest first, paginated. Use orders_get for one order's line items.",
  input: z.object({
    query: z.string().max(100).optional().describe("Part of a customer name or an order id, e.g. 'Priya' or 'lf_o1003'."),
    status: STATUS.optional(),
    from: z.string().date().optional().describe("Earliest order date, YYYY-MM-DD."),
    to: z.string().date().optional().describe("Latest order date, YYYY-MM-DD."),
    min_total: z.number().nonnegative().optional(),
    response_format: responseFormat, ...pageInput,
  }),
  output: z.object({ orders: z.array(orderDetailed.partial().required({ id: true })), ...pageOutput }),
  run(a, p) {
    const t = db(p.tenantId);
    const q = a.query?.toLowerCase();
    const rows = t.orders
      .filter((o) => !a.status || o.status === a.status)
      .filter((o) => !a.from || o.createdAt.slice(0, 10) >= a.from)
      .filter((o) => !a.to || o.createdAt.slice(0, 10) <= a.to)
      .filter((o) => a.min_total === undefined || o.total >= a.min_total)
      .filter((o) => !q || o.id.toLowerCase().includes(q) || (t.customers.find((c) => c.id === o.customerId)?.name.toLowerCase().includes(q) ?? false))
      .sort((x, y) => y.createdAt.localeCompare(x.createdAt));
    const { page, next_cursor, total } = paginate(rows, a.limit, a.cursor);
    return { orders: page.map((o) => shape(o, t.customers, a.response_format === "detailed")), next_cursor, total };
  },
});

export const ordersGet = defineTool({
  name: "orders_get", title: "Get an order", scope: "orders:read", risk: "read",
  description: "Get one order with its line items, customer and invoice status. Needs an order id from orders_search.",
  input: z.object({ order_id: z.string().describe("Order id from orders_search, e.g. lf_o1003.") }),
  output: z.object({ order: orderDetailed, invoice: z.object({ id: z.string(), status: z.string() }).nullable(), allowed_next_status: z.array(STATUS) }),
  run(a, p) {
    const t = db(p.tenantId);
    const o = mustFind(t.orders, a.order_id, "order");
    const inv = t.invoices.find((i) => i.orderId === o.id);
    return { order: shape(o, t.customers, true) as z.infer<typeof orderDetailed>, invoice: inv ? { id: inv.id, status: inv.status } : null, allowed_next_status: NEXT[o.status] };
  },
});

export const ordersCreate = defineTool({
  name: "orders_create", title: "Create an order", scope: "orders:write", risk: "write",
  description: "Create a pending order for an existing customer. Prices come from the catalog, never from the caller. Checks stock. Needs approval.",
  input: z.object({
    customer_id: z.string().describe("Customer id from customers_search."),
    items: z.array(z.object({ sku: z.string(), qty: z.number().int().min(1).max(100) })).min(1).max(50).describe("Products and quantities. Prices come from the catalog."),
    note: z.string().max(500).optional().describe("Internal note shown on the order."),
  }),
  output: z.object({ order: orderDetailed }),
  preview(a, p) {
    const t = db(p.tenantId);
    const c = mustFind(t.customers, a.customer_id, "customer");
    const lines = a.items.map((i) => { const pr = t.products.find((x) => x.sku === i.sku); return `${i.qty} x ${pr?.name ?? i.sku}`; });
    return `Create a pending order for ${c.name}: ${lines.join(", ")}.`;
  },
  run(a, p) {
    const t = db(p.tenantId);
    mustFind(t.customers, a.customer_id, "customer");
    const items = a.items.map((i) => {
      const pr = t.products.find((x) => x.sku === i.sku);
      if (!pr) throw new ToolError("invalid_input", `Unknown SKU ${i.sku}.`, "Use products_search to find valid SKUs.");
      if (pr.stock < i.qty) throw new ToolError("conflict", `Only ${pr.stock} of ${pr.sku} in stock.`, "Lower the quantity or adjust stock first.");
      return { sku: pr.sku, qty: i.qty, price: pr.price };
    });
    const o: Order = { id: nextId("lf_o"), tenantId: p.tenantId, customerId: a.customer_id, items, total: items.reduce((s, x) => s + x.qty * x.price, 0), status: "pending", createdAt: new Date().toISOString(), ...(a.note ? { note: a.note } : {}) };
    t.orders.push(o);
    return { order: shape(o, t.customers, true) as z.infer<typeof orderDetailed> };
  },
});

export const ordersUpdateStatus = defineTool({
  name: "orders_update_status", title: "Move orders to a new status", scope: "orders:write", risk: "write",
  description: "Move one or more orders (up to 50) to a new status, e.g. mark paid orders as shipped. Only valid moves are allowed (pending→paid/cancelled, paid→shipped/cancelled, shipped→delivered). Reports per-order results; invalid ones are skipped, not failed. Needs approval.",
  input: z.object({ order_ids: z.array(z.string()).min(1).max(50).describe("Order ids from orders_search (1-50)."), status: STATUS.exclude(["refunded"]) }),
  output: z.object({ updated: z.array(z.string()), skipped: z.array(z.object({ id: z.string(), reason: z.string() })) }),
  preview(a, p) {
    const t = db(p.tenantId);
    const ok = a.order_ids.filter((id) => { const o = t.orders.find((x) => x.id === id); return o && NEXT[o.status].includes(a.status); });
    return `Mark ${ok.length} order(s) as ${a.status}: ${ok.join(", ") || "none"}.${ok.length < a.order_ids.length ? ` ${a.order_ids.length - ok.length} will be skipped.` : ""}`;
  },
  run(a, p) {
    const t = db(p.tenantId);
    const updated: string[] = [], skipped: { id: string; reason: string }[] = [];
    for (const id of a.order_ids) {
      const o = t.orders.find((x) => x.id === id);
      if (!o) { skipped.push({ id, reason: "not found" }); continue; }
      if (!NEXT[o.status].includes(a.status)) { skipped.push({ id, reason: `cannot go from ${o.status} to ${a.status}` }); continue; }
      o.status = a.status; updated.push(id);
    }
    return { updated, skipped };
  },
});

export const ordersRefund = defineTool({
  name: "orders_refund", title: "Refund an order", scope: "orders:refund", risk: "destructive",
  description: "Refund a paid, shipped or delivered order in full or in part. This moves money back to the customer and cannot be undone. Always needs approval. Give a reason; it is kept in the audit log.",
  input: z.object({ order_id: z.string().describe("Order id from orders_search."), amount: z.number().positive().optional().describe("Leave empty for a full refund."), reason: z.string().min(3).max(300).describe("Why the refund is given; kept in the audit log.") }),
  output: z.object({ order_id: z.string(), refunded: z.number(), status: STATUS }),
  preview(a, p) {
    const o = mustFind(db(p.tenantId).orders, a.order_id, "order");
    return `Refund ${(a.amount ?? o.total).toFixed(2)} of ${o.total.toFixed(2)} on order ${o.id}. Reason: ${a.reason}. This cannot be undone.`;
  },
  run(a, p) {
    const o = mustFind(db(p.tenantId).orders, a.order_id, "order");
    if (!["paid", "shipped", "delivered"].includes(o.status)) throw new ToolError("conflict", `Order ${o.id} is ${o.status} and cannot be refunded.`);
    const amount = a.amount ?? o.total;
    if (amount > o.total) throw new ToolError("invalid_input", `Refund ${amount} is more than the order total ${o.total}.`);
    o.status = "refunded";
    return { order_id: o.id, refunded: amount, status: o.status };
  },
});
