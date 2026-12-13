# WebMCP (optional)

[WebMCP](https://github.com/webmachinelearning/webmcp) is a W3C Web Machine Learning Community Group draft that lets a web page offer tools to AI agents running in the browser. Chrome documents an experimental implementation ([imperative API](https://developer.chrome.com/docs/ai/webmcp/imperative-api)); the API has changed during incubation and may change again, so check the current draft before shipping.

## When to use it
- The person is already on your site, signed in, and uses a browser-based agent.
- For read tools and low-risk UI actions. Changes still go through your server's approval flow; WebMCP is a second front end to the same backend, not a bypass.

## Shape (verify against the current draft)
```js
if ("modelContext" in document) {
  document.modelContext.registerTool({
    name: "orders_search",
    description: "Find orders by customer name or status. Returns id, customer, total and status.",
    inputSchema: { type: "object", properties: { query: { type: "string" }, status: { type: "string", enum: ["pending", "paid", "shipped"] } } },
    async execute(input) {
      // The browser does not validate input against the schema; validate here.
      const res = await fetch("/api/orders?" + new URLSearchParams(input), { credentials: "same-origin" });
      return { content: [{ type: "text", text: JSON.stringify(await res.json()) }] };
    },
  });
}
```
Reuse the same names, descriptions and schemas as your MCP tools (generate both from one definition) so agents see one consistent surface. Feature-detect, and treat it as progressive enhancement.
