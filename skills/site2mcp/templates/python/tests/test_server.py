"""Drives the server through the official MCP Python client over real HTTP."""
import asyncio, os, socket, threading, time

import httpx2
import pytest
import uvicorn

PORT = (lambda s: (s.bind(("127.0.0.1", 0)), s.getsockname()[1], s.close())[1])(socket.socket())
os.environ.update(MCP_PUBLIC_URL=f"http://127.0.0.1:{PORT}/mcp", SITE2MCP_DEV_TOKENS="1")

from mcp.client.client import Client  # noqa: E402
from mcp.client.streamable_http import streamable_http_client  # noqa: E402
from app.server import asgi_app  # noqa: E402

URL = f"http://127.0.0.1:{PORT}/mcp"


@pytest.fixture(scope="module", autouse=True)
def server():
    srv = uvicorn.Server(uvicorn.Config(asgi_app(), host="127.0.0.1", port=PORT, log_level="warning"))
    t = threading.Thread(target=srv.run, daemon=True)
    t.start()
    for _ in range(100):
        if srv.started:
            break
        time.sleep(0.05)
    yield
    srv.should_exit = True


def run(coro):
    return asyncio.run(coro)


async def with_client(token, fn):
    http = httpx2.AsyncClient(headers={"authorization": f"Bearer {token}"})
    async with Client(streamable_http_client(URL, http_client=http)) as c:
        return await fn(c)


def test_no_token_is_401_with_metadata_pointer():
    r = httpx2.post(URL, json={}, headers={"accept": "application/json, text/event-stream"})
    assert r.status_code == 401
    assert "resource_metadata" in r.headers.get("www-authenticate", "")


def test_tools_are_annotated_and_typed():
    async def go(c):
        tools = (await c.list_tools()).tools
        assert len(tools) == 7
        for t in tools:
            assert t.annotations is not None and t.annotations.read_only_hint is not None, t.name
            assert len(t.description or "") >= 60, t.name
            if not t.annotations.read_only_hint:
                assert "approval_token" in t.input_schema["properties"], t.name
    run(with_client("dev-maya.owner@larkfield", go))


def test_write_needs_approval_then_token_once():
    async def go(c):
        args = {"order_ids": ["lf_o1002"], "status": "shipped"}
        first = await c.call_tool("orders_update_status", args)
        assert first.is_error and first.structured_content["error"]["code"] == "approval_required"
        token = first.structured_content["approval_token"]
        ok = await c.call_tool("orders_update_status", {**args, "approval_token": token})
        assert not ok.is_error, ok.content
        assert ok.structured_content["updated"] == ["lf_o1002"]
        again = await c.call_tool("orders_update_status", {**args, "approval_token": token})
        assert again.is_error
    run(with_client("dev-maya.owner@larkfield", go))


def test_tenant_isolation_and_roles():
    async def other(c):
        r = await c.call_tool("orders_get", {"order_id": "lf_o1001"})
        assert r.is_error and "not_found" in r.content[0].text
    run(with_client("dev-omar.owner@otherco", other))

    async def support(c):
        r = await c.call_tool("orders_refund", {"order_id": "lf_o1003", "reason": "Damaged"})
        assert r.is_error and "forbidden" in r.content[0].text
    run(with_client("dev-sam.support@larkfield", support))
