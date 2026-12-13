import { z } from "zod";
import { defineTool } from "../kit/tool.js";
import { ToolError } from "../kit/errors.js";
import { pageInput, pageOutput, paginate } from "../kit/paging.js";
import { db, mustFind, nextId } from "../domain/store.js";

const ticket = z.object({ id: z.string(), customer: z.string(), subject: z.string(), status: z.enum(["open", "pending", "closed"]), priority: z.enum(["low", "normal", "high"]), last_message: z.string().optional() });

export const ticketsSearch = defineTool({
  name: "tickets_search", title: "Search support tickets", scope: "tickets:read", risk: "read",
  description: "List support tickets by status, priority or words in the subject. Open high-priority tickets come first.",
  input: z.object({ status: z.enum(["open", "pending", "closed"]).optional(), priority: z.enum(["low", "normal", "high"]).optional(), query: z.string().max(100).optional().describe("Words in the ticket subject."), ...pageInput }),
  output: z.object({ tickets: z.array(ticket), ...pageOutput }),
  run(a, p) {
    const t = db(p.tenantId);
    const rank = { high: 0, normal: 1, low: 2 } as const;
    const rows = t.tickets
      .filter((k) => (!a.status || k.status === a.status) && (!a.priority || k.priority === a.priority) && (!a.query || k.subject.toLowerCase().includes(a.query.toLowerCase())))
      .sort((x, y) => rank[x.priority] - rank[y.priority]);
    const { page, next_cursor, total } = paginate(rows, a.limit, a.cursor);
    return { tickets: page.map((k) => ({ id: k.id, customer: t.customers.find((c) => c.id === k.customerId)?.name ?? "Unknown", subject: k.subject, status: k.status, priority: k.priority, last_message: k.messages.at(-1)?.body })), next_cursor, total };
  },
});

export const ticketsCreate = defineTool({
  name: "tickets_create", title: "Open a support ticket", scope: "tickets:write", risk: "write",
  description: "Open a ticket for a customer, e.g. to track a problem they reported by phone. Needs approval.",
  input: z.object({ customer_id: z.string().describe("Customer id from customers_search."), subject: z.string().min(3).max(150).describe("Short summary of the problem."), body: z.string().min(1).max(4000).describe("What the customer reported, in full."), priority: z.enum(["low", "normal", "high"]).default("normal") }),
  output: z.object({ ticket }),
  preview(a, p) { return `Open a ${a.priority} ticket for ${mustFind(db(p.tenantId).customers, a.customer_id, "customer").name}: "${a.subject}".`; },
  run(a, p) {
    const t = db(p.tenantId);
    const c = mustFind(t.customers, a.customer_id, "customer");
    const k = { id: nextId("lf_t"), tenantId: p.tenantId, customerId: c.id, subject: a.subject, status: "open" as const, priority: a.priority, messages: [{ from: p.userId, body: a.body, at: new Date().toISOString() }] };
    t.tickets.push(k);
    return { ticket: { id: k.id, customer: c.name, subject: k.subject, status: k.status, priority: k.priority } };
  },
});

export const ticketsReply = defineTool({
  name: "tickets_reply", title: "Reply to a ticket", scope: "tickets:write", risk: "external",
  description: "Send a reply to the customer on a ticket and optionally close it. The customer receives this message, so it always needs approval. Write in the shop's voice; do not promise refunds unless one was approved.",
  input: z.object({ ticket_id: z.string().describe("Ticket id from tickets_search."), body: z.string().min(1).max(4000).describe("The message the customer will receive."), close: z.boolean().default(false) }),
  output: z.object({ ticket }),
  preview(a, p) { const k = mustFind(db(p.tenantId).tickets, a.ticket_id, "ticket"); return `Reply on "${k.subject}"${a.close ? " and close it" : ""}:\n"${a.body}"`; },
  run(a, p) {
    const t = db(p.tenantId);
    const k = mustFind(t.tickets, a.ticket_id, "ticket");
    if (k.status === "closed") throw new ToolError("conflict", "That ticket is closed.", "Open a new ticket instead.");
    k.messages.push({ from: p.userId, body: a.body, at: new Date().toISOString() });
    k.status = a.close ? "closed" : "pending";
    return { ticket: { id: k.id, customer: t.customers.find((c) => c.id === k.customerId)?.name ?? "Unknown", subject: k.subject, status: k.status, priority: k.priority, last_message: a.body } };
  },
});
