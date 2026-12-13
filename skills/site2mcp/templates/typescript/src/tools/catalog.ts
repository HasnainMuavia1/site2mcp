import { z } from "zod";
import { defineTool } from "../kit/tool.js";
import { ToolError } from "../kit/errors.js";
import { pageInput, pageOutput, paginate } from "../kit/paging.js";
import { db } from "../domain/store.js";

const product = z.object({ sku: z.string(), name: z.string(), price: z.number(), stock: z.number() });

export const productsSearch = defineTool({
  name: "products_search", title: "Search products", scope: "products:read", risk: "read",
  description: "Find products by name or SKU, or only those low on stock. Use it to get SKUs for orders_create and to answer stock questions.",
  input: z.object({ query: z.string().max(100).optional().describe("Part of a product name or SKU."), low_stock_below: z.number().int().min(0).optional().describe("Only products with stock below this number."), ...pageInput }),
  output: z.object({ products: z.array(product), ...pageOutput }),
  run(a, p) {
    const q = a.query?.toLowerCase();
    const rows = db(p.tenantId).products.filter((x) => (!q || x.name.toLowerCase().includes(q) || x.sku.toLowerCase().includes(q)) && (a.low_stock_below === undefined || x.stock < a.low_stock_below));
    const { page, next_cursor, total } = paginate(rows, a.limit, a.cursor);
    return { products: page.map(({ sku, name, price, stock }) => ({ sku, name, price, stock })), next_cursor, total };
  },
});

export const productsAdjustStock = defineTool({
  name: "products_adjust_stock", title: "Adjust stock", scope: "products:write", risk: "write",
  description: "Add or remove stock for one SKU, e.g. after a delivery (+20) or a stock count (-2). Stock never goes below zero. Needs approval.",
  input: z.object({
    sku: z.string().describe("Product SKU from products_search, e.g. LMP-USB."),
    change: z.number().int().min(-1000).max(1000).refine((n) => n !== 0, "change cannot be 0").describe("Units to add (positive) or remove (negative)."),
    reason: z.string().min(3).max(200).describe("Why, e.g. 'Delivery from supplier' or 'Stock count'."),
  }),
  output: z.object({ product }),
  preview(a, p) {
    const pr = db(p.tenantId).products.find((x) => x.sku === a.sku);
    return pr ? `Change stock of ${pr.name} from ${pr.stock} to ${pr.stock + a.change} (${a.reason}).` : `Unknown SKU ${a.sku}.`;
  },
  run(a, p) {
    const pr = db(p.tenantId).products.find((x) => x.sku === a.sku);
    if (!pr) throw new ToolError("not_found", `No product with SKU ${a.sku}.`, "Use products_search to find the SKU.");
    if (pr.stock + a.change < 0) throw new ToolError("conflict", `Stock would go below zero (now ${pr.stock}).`);
    pr.stock += a.change;
    return { product: { sku: pr.sku, name: pr.name, price: pr.price, stock: pr.stock } };
  },
});
