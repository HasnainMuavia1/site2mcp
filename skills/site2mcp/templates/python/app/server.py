"""Entry point. Streamable HTTP, stateless, OAuth 2.1 resource server (RFC 9728 metadata, RFC 8707 audience)."""
from __future__ import annotations

import os
import time

import jwt
from mcp.server.auth.provider import AccessToken
from mcp.server.auth.settings import AuthSettings
from mcp.server.mcpserver import MCPServer
from mcp.server.transport_security import TransportSecuritySettings

from .tools import register

PUBLIC_URL = os.environ.get("MCP_PUBLIC_URL", "http://localhost:8000/mcp")
ISSUER = os.environ.get("OAUTH_ISSUER", "https://auth.example.com")
JWKS_URL = os.environ.get("OAUTH_JWKS_URL")
DEV_TOKENS = os.environ.get("SITE2MCP_DEV_TOKENS") == "1" and os.environ.get("ENV") != "production"


class Verifier:
    """Accepts only tokens issued by your authorization server for this exact resource. Never forwards them."""

    def __init__(self) -> None:
        self.jwks = jwt.PyJWKClient(JWKS_URL) if JWKS_URL else None

    async def verify_token(self, token: str) -> AccessToken | None:
        if DEV_TOKENS and token.startswith("dev-"):
            # dev-<user>.<role>@<tenant>, local development only
            try:
                user_role, tenant = token[4:].split("@")
                user, role = user_role.split(".")
            except ValueError:
                return None
            return AccessToken(token=token, client_id="dev", scopes=["*"], expires_at=int(time.time()) + 3600, resource=PUBLIC_URL, subject=user, claims={"tenant_id": tenant, "roles": [role]})
        if not self.jwks:
            return None
        try:
            key = self.jwks.get_signing_key_from_jwt(token).key
            c = jwt.decode(token, key, algorithms=["RS256", "ES256", "EdDSA"], audience=PUBLIC_URL, issuer=ISSUER, options={"require": ["exp", "sub", "aud"]})
        except jwt.PyJWTError:
            return None
        return AccessToken(token=token, client_id=str(c.get("client_id") or c.get("azp") or "unknown"), scopes=str(c.get("scope", "")).split(), expires_at=c["exp"], resource=PUBLIC_URL, subject=c["sub"],
                           claims={"tenant_id": c.get("tenant_id") or c.get("org_id"), "roles": c.get("roles", [])})


def build() -> MCPServer:
    mcp = MCPServer(
        name="larkfield-mcp", version="0.1.0",
        instructions="Tools for the Larkfield Supply back office. Search first to get ids. Any tool that changes data returns approval_required with a preview first: show it to the person and call again with approval_token only after they approve.",
        token_verifier=Verifier(),
        auth=AuthSettings(issuer_url=ISSUER, resource_server_url=PUBLIC_URL, validate_token_resource=True),
    )
    register(mcp)
    return mcp


def asgi_app():
    origins = [o.strip() for o in os.environ.get("ALLOWED_ORIGINS", "").split(",") if o.strip()]
    host = PUBLIC_URL.split("//", 1)[1].split("/", 1)[0]
    security = TransportSecuritySettings(enable_dns_rebinding_protection=True, allowed_hosts=[host, "127.0.0.1:*", "localhost:*"], allowed_origins=origins)
    return build().streamable_http_app(stateless_http=True, json_response=True, transport_security=security)


app = asgi_app

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(asgi_app(), host="127.0.0.1", port=int(os.environ.get("PORT", "8000")))
