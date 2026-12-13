# Credits

site2mcp stands on the work of others. Thank you.

## Standards and specifications
- [Model Context Protocol specification](https://modelcontextprotocol.io/specification/2026-07-28), including the [authorization](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization) and [security best practices](https://modelcontextprotocol.io/specification/2026-07-28/basic/security_best_practices) pages. MCP is an open protocol originally created by Anthropic.
- IETF: [OAuth 2.1 (draft)](https://datatracker.ietf.org/doc/draft-ietf-oauth-v2-1/), [RFC 9728 Protected Resource Metadata](https://datatracker.ietf.org/doc/html/rfc9728), [RFC 8707 Resource Indicators](https://datatracker.ietf.org/doc/html/rfc8707), [RFC 8693 Token Exchange](https://datatracker.ietf.org/doc/html/rfc8693).
- [WebMCP](https://github.com/webmachinelearning/webmcp), W3C Web Machine Learning Community Group draft, and Chrome's [WebMCP documentation](https://developer.chrome.com/docs/ai/webmcp/imperative-api).
- [Agent Skills](https://agentskills.io) open format.

## Libraries used by the templates
| Library | License | Used in |
|---|---|---|
| [MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk) (`@modelcontextprotocol/server`, `client`, `node`) | Apache-2.0 | typescript, agent |
| [MCP Python SDK](https://github.com/modelcontextprotocol/python-sdk) (`mcp`) | MIT | python, conformance.py |
| [Anthropic TypeScript SDK](https://github.com/anthropics/anthropic-sdk-typescript) | MIT | agent |
| [Zod](https://github.com/colinhacks/zod) | MIT | typescript |
| [jose](https://github.com/panva/jose) | MIT | typescript |
| [PyJWT](https://github.com/jpadilla/pyjwt), [Uvicorn](https://github.com/encode/uvicorn), [Starlette](https://github.com/encode/starlette) (via the MCP SDK) | MIT / BSD-3-Clause | python |
| [tsx](https://github.com/privatenumber/tsx), [TypeScript](https://github.com/microsoft/TypeScript) | MIT / Apache-2.0 | dev only |

Licenses are those published by each project; check them before redistributing.

## Guidance and ideas
- Anthropic engineering: [Writing effective tools for agents](https://www.anthropic.com/engineering/writing-tools-for-agents) and [Building effective agents](https://www.anthropic.com/engineering/building-effective-agents), the basis of `references/tool-design.md` and `references/agent-practices.md` (summarised in our own words).
- [OWASP Top 10 for LLM Applications](https://genai.owasp.org/llm-top-10/), for the threat list in `references/security.md`.
- The MCP community's OpenAPI-to-MCP generators, content converters and hosting guides, which showed what a site-to-MCP tool should and should not do.
- [graphify](https://github.com/Graphify-Labs/graphify) (Apache-2.0) and [REA](https://github.com/morluto/rea) (MIT), referenced as optional companions for code mapping. site2mcp does not bundle or modify them.
- [Contributor Covenant](https://www.contributor-covenant.org) 2.1, adopted as our Code of Conduct.

## Artwork and demo
All SVG artwork and the demo GIF were made for this project. The GIF records `templates/widget/demo.html` in demo mode. "Zimbrel" (the assistant) and "Larkfield Supply" (the shop) are invented names; the people and orders in the demo data are fictional. The fonts are your system's UI fonts; no font files are bundled.
