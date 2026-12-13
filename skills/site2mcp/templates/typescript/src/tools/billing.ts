import { z } from "zod";
import { defineTool } from "../kit/tool.js";
import { ToolError } from "../kit/errors.js";
import { pageInput, pageOutput, paginate } from "../kit/paging.js";
import { db, mustFind } from "../domain/store.js";

const invoice = z.object({ id: z.string(), order_id: z.string(), customer: z.string(), amount: z.number(), status: z.enum(["draft", "sent", "paid"]) });

export const invoicesSearch = defineTool({
  name: "invoices_search", title: "Search invoices", scope: "invoices:read", risk: "read",
  description: "List invoices by status (draft, sent, paid) or customer name. Use it to find unpaid invoices or one to send.",
  input: z.object({ status: z.enum(["draft", "sent", "paid"]).optional(), customer: z.string().max(100).optional().describe("Part of the customer's name."), ...pageInput }),
  output: z.object({ invoices: z.array(invoice), total_amount: z.number(), ...pageOutput }),
  run(a, p) {
    const t = db(p.tenantId);
    const name = (orderId: string) => t.customers.find((c) => c.id === t.orders.find((o) => o.id === orderId)?.customerId)?.name ?? "Unknown";
    const rows = t.invoices.filter((i) => (!a.status || i.status === a.status) && (!a.customer || name(i.orderId).toLowerCase().includes(a.customer.toLowerCase())));
    const { page, next_cursor, total } = paginate(rows, a.limit, a.cursor);
    return { invoices: page.map((i) => ({ id: i.id, order_id: i.orderId, customer: name(i.orderId), amount: i.amount, status: i.status })), total_amount: rows.reduce((s, i) => s + i.amount, 0), next_cursor, total };
  },
});

export const invoicesSend = defineTool({
  name: "invoices_send", title: "Email an invoice", scope: "invoices:send", risk: "external",
  description: "Email a draft invoice to the customer and mark it sent. This reaches a real person outside the app, so it always needs approval.",
  input: z.object({ invoice_id: z.string().describe("Invoice id from invoices_search (must be a draft)."), message: z.string().max(1000).optional().describe("Optional short note added above the invoice.") }),
  output: z.object({ invoice_id: z.string(), sent_to: z.string(), status: z.literal("sent") }),
  preview(a, p) {
    const t = db(p.tenantId);
    const inv = mustFind(t.invoices, a.invoice_id, "invoice");
    const c = t.customers.find((x) => x.id === t.orders.find((o) => o.id === inv.orderId)?.customerId);
    return `Email invoice ${inv.id} (${inv.amount.toFixed(2)}) to ${c?.name} <${c?.email}>.${a.message ? ` Note: "${a.message}"` : ""}`;
  },
  run(a, p) {
    const t = db(p.tenantId);
    const inv = mustFind(t.invoices, a.invoice_id, "invoice");
    if (inv.status !== "draft") throw new ToolError("conflict", `Invoice ${inv.id} is already ${inv.status}.`);
    const c = t.customers.find((x) => x.id === t.orders.find((o) => o.id === inv.orderId)?.customerId);
    // Hand off to your mail service here. Never put the user's access token in that call.
    inv.status = "sent"; inv.sentAt = new Date().toISOString();
    return { invoice_id: inv.id, sent_to: c?.email ?? "unknown", status: "sent" as const };
  },
});
