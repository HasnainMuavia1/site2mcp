import { ToolError } from "../kit/errors.js";

/** Demo data for a fictional shop, "Larkfield Supply". Two tenants prove that one tenant never sees another's data.
 *  When you embed site2mcp in a real app, delete this file and call your existing service layer instead. */
export type Customer = { id: string; tenantId: string; name: string; email: string; tier: "standard" | "gold"; city: string; createdAt: string };
export type Product = { id: string; tenantId: string; sku: string; name: string; price: number; stock: number };
export type OrderStatus = "pending" | "paid" | "shipped" | "delivered" | "cancelled" | "refunded";
export type Order = { id: string; tenantId: string; customerId: string; items: { sku: string; qty: number; price: number }[]; total: number; status: OrderStatus; createdAt: string; note?: string };
export type Invoice = { id: string; tenantId: string; orderId: string; amount: number; status: "draft" | "sent" | "paid"; sentAt?: string };
export type Ticket = { id: string; tenantId: string; customerId: string; subject: string; status: "open" | "pending" | "closed"; priority: "low" | "normal" | "high"; messages: { from: string; body: string; at: string }[] };
export type AuditRow = { at: string; tenantId: string; userId: string; tool: string; outcome: string };

const day = (n: number) => new Date(Date.UTC(2026, 10, 1 + n, 10)).toISOString();

function seed(tenantId: string, prefix: string) {
  const names = ["Amara Okafor", "Jonas Lindqvist", "Priya Raman", "Mateo Alvarez", "Hana Sato", "Elif Demir", "Noah Brooks", "Lena Fischer"];
  const cities = ["Lagos", "Malmo", "Chennai", "Bogota", "Osaka", "Izmir", "Denver", "Leipzig"];
  const customers: Customer[] = names.map((name, i) => ({
    id: `${prefix}c${i + 1}`, tenantId, name, email: `${name.split(" ")[0]!.toLowerCase()}@example.com`,
    tier: i % 3 === 0 ? "gold" : "standard", city: cities[i]!, createdAt: day(i),
  }));
  const catalog: [string, string, number][] = [["TNT-2P", "Trail tent, 2 person", 189], ["BAG-30L", "Day pack 30 L", 74], ["STV-MINI", "Camp stove mini", 39], ["LMP-USB", "USB lantern", 24], ["MAT-AIR", "Air sleeping mat", 59], ["BTL-1L", "Steel bottle 1 L", 19]];
  const products: Product[] = catalog.map(([sku, name, price], i) => ({ id: `${prefix}p${i + 1}`, tenantId, sku, name, price, stock: [12, 40, 3, 0, 18, 75][i]! }));
  const statuses: OrderStatus[] = ["pending", "paid", "shipped", "delivered", "paid", "shipped", "delivered", "cancelled", "paid", "pending", "delivered", "shipped"];
  const orders: Order[] = statuses.map((status, i) => {
    const a = products[i % products.length]!, b = products[(i + 2) % products.length]!;
    const items = [{ sku: a.sku, qty: 1 + (i % 2), price: a.price }, { sku: b.sku, qty: 1, price: b.price }];
    return { id: `${prefix}o${1001 + i}`, tenantId, customerId: customers[i % customers.length]!.id, items, total: items.reduce((s, x) => s + x.qty * x.price, 0), status, createdAt: day(i + 8) };
  });
  const invoices: Invoice[] = orders.filter((o) => o.status !== "cancelled").map((o, i) => ({ id: `${prefix}inv${i + 1}`, tenantId, orderId: o.id, amount: o.total, status: o.status === "delivered" ? "paid" : o.status === "pending" ? "draft" : "sent" }));
  const tickets: Ticket[] = [
    { id: `${prefix}t1`, tenantId, customerId: customers[1]!.id, subject: "Tent arrived with a bent pole", status: "open", priority: "high", messages: [{ from: "customer", body: "One pole is bent. Can you send a replacement?", at: day(20) }] },
    { id: `${prefix}t2`, tenantId, customerId: customers[4]!.id, subject: "Change delivery address", status: "pending", priority: "normal", messages: [{ from: "customer", body: "Please ship to my office instead.", at: day(21) }] },
    { id: `${prefix}t3`, tenantId, customerId: customers[6]!.id, subject: "Invoice copy", status: "closed", priority: "low", messages: [{ from: "customer", body: "Could I get a PDF invoice?", at: day(18) }] },
  ];
  return { customers, products, orders, invoices, tickets };
}

const tenants = { larkfield: seed("larkfield", "lf_"), otherco: seed("otherco", "oc_") } as const;
type TenantData = ReturnType<typeof seed>;
export const auditLog: AuditRow[] = [];

/** Every read and write goes through here, so tenant isolation lives in one place. */
export function db(tenantId: string): TenantData {
  const t = (tenants as Record<string, TenantData>)[tenantId];
  if (!t) throw new ToolError("forbidden", "Your account is not linked to a workspace.");
  return t;
}

export function mustFind<T extends { id: string }>(rows: T[], id: string, what: string): T {
  const row = rows.find((r) => r.id === id);
  if (!row) throw new ToolError("not_found", `No ${what} with id "${id}" in your workspace.`, `Search ${what}s first to get a valid id.`);
  return row;
}

let seq = 5000;
export const nextId = (prefix: string) => `${prefix}${++seq}`;
