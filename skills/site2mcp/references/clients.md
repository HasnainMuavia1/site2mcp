# Connecting clients

Give people the server URL (for example `https://app.example.com/mcp`). Clients that support remote MCP with OAuth discover sign-in from the 401 challenge and the protected resource metadata. Menus and file formats change; check each client's current docs.

- **Claude (web, desktop, mobile)**: add a custom connector with the server URL in the connectors settings (organisation admins can add it for everyone).
- **Claude Code**: `claude mcp add --transport http your-app https://app.example.com/mcp`
- **Cursor**: `.cursor/mcp.json` → `{ "mcpServers": { "your-app": { "url": "https://app.example.com/mcp" } } }`
- **VS Code (Copilot agent mode)**: `.vscode/mcp.json` → `{ "servers": { "your-app": { "type": "http", "url": "https://app.example.com/mcp" } } }`
- **ChatGPT and other assistants**: add the URL as a connector or app where the product supports remote MCP servers.
- **Your own agents**: the official SDK clients (`@modelcontextprotocol/client`, Python `mcp`) or Claude's MCP connector in the Messages API.

For local testing use the [MCP Inspector](https://github.com/modelcontextprotocol/inspector) with a dev token.
