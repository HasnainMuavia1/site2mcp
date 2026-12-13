import { z } from "zod";

/** Cursor pagination shared by every list/search tool. Cursors are opaque to the model. */
export const pageInput = {
  limit: z.number().int().min(1).max(100).default(20).describe("How many items to return (1-100). Start small; ask for more only if needed."),
  cursor: z.string().optional().describe("Pass next_cursor from the previous call to get the next page."),
};

export const pageOutput = {
  next_cursor: z.string().nullable().describe("Cursor for the next page, or null when there are no more results."),
  total: z.number().int().describe("Total matching items."),
};

export function paginate<T>(items: T[], limit: number, cursor?: string) {
  const start = cursor ? Number.parseInt(Buffer.from(cursor, "base64url").toString(), 10) || 0 : 0;
  const page = items.slice(start, start + limit);
  const next = start + limit < items.length ? Buffer.from(String(start + limit)).toString("base64url") : null;
  return { page, next_cursor: next, total: items.length };
}

/** "concise" keeps answers small (ids and names); "detailed" returns every field. Agents choose per call. */
export const responseFormat = z.enum(["concise", "detailed"]).default("concise")
  .describe("concise: ids and key fields only (default, saves tokens). detailed: every field.");
