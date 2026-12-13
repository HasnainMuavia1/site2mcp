import { ordersSearch, ordersGet, ordersCreate, ordersUpdateStatus, ordersRefund } from "./orders.js";
import { customersSearch, customersGet, customersUpdate } from "./customers.js";
import { productsSearch, productsAdjustStock } from "./catalog.js";
import { invoicesSearch, invoicesSend } from "./billing.js";
import { ticketsSearch, ticketsCreate, ticketsReply } from "./support.js";
import { accountWhoami, reportsSalesSummary, reportsExport, auditSearch } from "./insights.js";

/** Every tool the server exposes. The ledger (site2mcp ledger.py) checks this list against the capabilities it found. */
export const TOOLS = [
  accountWhoami,
  ordersSearch, ordersGet, ordersCreate, ordersUpdateStatus, ordersRefund,
  customersSearch, customersGet, customersUpdate,
  productsSearch, productsAdjustStock,
  invoicesSearch, invoicesSend,
  ticketsSearch, ticketsCreate, ticketsReply,
  reportsSalesSummary, reportsExport, auditSearch,
];
