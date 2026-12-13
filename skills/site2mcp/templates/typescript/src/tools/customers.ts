import { z } from "zod";
import { defineTool } from "../kit/tool.js";
import { pageInput, pageOutput, paginate, responseFormat } from "../kit/paging.js";
import { db, mustFind } from "../domain/store.js";

const customer = z.object({ id: z.string(), name: z.string(), email: z.string().optional(), tier: z.enum(["standard", "gold"]).optional(), city: z.string().optional(), orders: z.number().optional(), lifetime_value: z.number().optional() });

export const customersSearch = defineTool({
  name: "customers_search", title: "Search customers", scope: "customers:read", risk: "read",
  description: "Find customers by name, email or city, optionally only gold tier. Returns ids for use with other tools. concise returns id and name; detailed adds email, tier, city, order count and lifetime value.",
  input: z.object({ query: z.string().max(100).optional().describe("Part of a name, email or city."), tier: z.enum(["standard", "gold"]).optional(), response_format: responseFormat, ...pageInput }),
  output: z.object({ customers: z.array(customer), ...pageOutput }),
  run(a, p) {
    const t = db(p.tenantId);
    const q = a.query?.toLowerCase();
    const rows = t.customers.filter((c) => (!a.tier || c.tier === a.tier) && (!q || [c.name, c.email, c.city].some((v) => v.toLowerCase().includes(q))));
    const { page, next_cursor, total } = paginate(rows, a.limit, a.cursor);
    return {
      customers: page.map((c) => {
        if (a.response_format === "concise") return { id: c.id, name: c.name };
        const mine = t.orders.filter((o) => o.customerId === c.id && o.status !== "cancelled" && o.status !== "refunded");
        return { id: c.id, name: c.name, email: c.email, tier: c.tier, city: c.city, orders: mine.length, lifetime_value: mine.reduce((s, o) => s + o.total, 0) };
      }),
      next_cursor, total,
    };
  },
});

export const customersGet = defineTool({
  name: "customers_get", title: "Get a customer", scope: "customers:read", risk: "read",
  description: "Get one customer with their recent orders and open support tickets, for a full picture before you reply or act.",
  input: z.object({ customer_id: z.string().describe("Customer id from customers_search.") }),
  output: z.object({ customer, recent_orders: z.array(z.object({ id: z.string(), total: z.number(), status: z.string() })), open_tickets: z.array(z.object({ id: z.string(), subject: z.string(), priority: z.string() })) }),
  run(a, p) {
    const t = db(p.tenantId);
    const c = mustFind(t.customers, a.customer_id, "customer");
    const orders = t.orders.filter((o) => o.customerId === c.id).sort((x, y) => y.createdAt.localeCompare(x.createdAt));
    return {
      customer: { id: c.id, name: c.name, email: c.email, tier: c.tier, city: c.city, orders: orders.length, lifetime_value: orders.filter((o) => o.status !== "cancelled" && o.status !== "refunded").reduce((s, o) => s + o.total, 0) },
      recent_orders: orders.slice(0, 5).map((o) => ({ id: o.id, total: o.total, status: o.status })),
      open_tickets: t.tickets.filter((k) => k.customerId === c.id && k.status !== "closed").map((k) => ({ id: k.id, subject: k.subject, priority: k.priority })),
    };
  },
});

export const customersUpdate = defineTool({
  name: "customers_update", title: "Update a customer", scope: "customers:write", risk: "write",
  description: "Change a customer's tier or city. Only the fields you pass change. Needs approval.",
  input: z.object({ customer_id: z.string().describe("Customer id from customers_search."), tier: z.enum(["standard", "gold"]).optional(), city: z.string().min(1).max(80).optional() }),
  output: z.object({ customer }),
  preview(a, p) {
    const c = mustFind(db(p.tenantId).customers, a.customer_id, "customer");
    const changes = [a.tier && `tier ${c.tier} → ${a.tier}`, a.city && `city ${c.city} → ${a.city}`].filter(Boolean);
    return `Update ${c.name}: ${changes.join(", ") || "no changes"}.`;
  },
  run(a, p) {
    const c = mustFind(db(p.tenantId).customers, a.customer_id, "customer");
    if (a.tier) c.tier = a.tier;
    if (a.city) c.city = a.city;
    return { customer: { id: c.id, name: c.name, email: c.email, tier: c.tier, city: c.city } };
  },
});
