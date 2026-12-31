from asyncio import Event, timeout
from unittest.mock import AsyncMock

import httpx
import pytest
from asyncpg import InvalidPasswordError
from sqlalchemy.ext.asyncio import AsyncSession

import app.main as main
from app.core.config import Settings
from app.core.database import get_db
from app.core.security import get_auth_client


@pytest.fixture
async def probes(monkeypatch):
    settings = Settings(
        _env_file=None,
        supabase_url="https://auth.example.test/",
        supabase_anon_key="test-public-key",
    )
    db = AsyncMock(spec=AsyncSession)

    async def auth_response(request):
        if (
            request.method == "GET"
            and request.url == "https://auth.example.test/auth/v1/settings"
            and request.headers.get("apikey") == "test-public-key"
        ):
            return httpx.Response(200, json={"external": {"email": True}})
        return httpx.Response(401)

    auth = AsyncMock(side_effect=auth_response)
    async with (
        httpx.AsyncClient(transport=httpx.MockTransport(auth)) as auth_client,
        httpx.AsyncClient(
            transport=httpx.ASGITransport(app=main.app), base_url="http://api.example.test"
        ) as client,
    ):

        async def override_db():
            return db

        async def override_auth_client():
            return auth_client

        monkeypatch.setattr(main, "get_settings", lambda: settings)
        monkeypatch.setitem(main.app.dependency_overrides, get_db, override_db)
        monkeypatch.setitem(main.app.dependency_overrides, get_auth_client, override_auth_client)
        yield client, db, auth, settings


@pytest.mark.asyncio
async def test_readiness_reports_only_status_and_disables_caching(probes):
    client, _, _, _ = probes
    response = await client.get("/ready")
    assert response.status_code == 200
    assert response.headers["Cache-Control"] == "no-store"
    assert response.json() == {"status": "ready"}


@pytest.mark.asyncio
@pytest.mark.parametrize("setting", ["supabase_url", "supabase_anon_key"])
async def test_readiness_requires_auth_configuration(probes, setting):
    client, _, _, settings = probes
    setattr(settings, setting, " ")
    response = await client.get("/ready")
    assert response.status_code == 503
    assert response.json() == {"status": "not_ready"}


@pytest.mark.asyncio
async def test_database_failure_blocks_readiness_but_not_liveness(probes):
    client, db, _, _ = probes
    db.execute.side_effect = InvalidPasswordError("private database details")
    response = await client.get("/ready")
    assert response.status_code == 503
    assert response.json() == {"status": "not_ready"}
    assert (await client.get("/health")).status_code == 200


@pytest.mark.asyncio
@pytest.mark.parametrize("status_code", [302, 401, 503])
async def test_auth_failure_does_not_expose_upstream_response(probes, status_code):
    client, _, auth, _ = probes
    auth.side_effect = None
    auth.return_value = httpx.Response(status_code, text="private auth response")
    response = await client.get("/ready")
    assert response.status_code == 503
    assert response.headers["Cache-Control"] == "no-store"
    assert response.json() == {"status": "not_ready"}


@pytest.mark.asyncio
@pytest.mark.parametrize("body", ["<!doctype html>", '{"status":"ok"}'])
async def test_readiness_rejects_non_auth_success_responses(probes, body):
    client, _, auth, _ = probes
    auth.side_effect = None
    auth.return_value = httpx.Response(200, text=body)
    response = await client.get("/ready")
    assert response.status_code == 503
    assert response.json() == {"status": "not_ready"}


@pytest.mark.asyncio
async def test_readiness_handles_unreachable_auth(probes):
    client, _, auth, _ = probes
    auth.side_effect = httpx.ConnectError("private connection details")
    response = await client.get("/ready")
    assert response.status_code == 503
    assert response.json() == {"status": "not_ready"}


@pytest.mark.asyncio
@pytest.mark.parametrize("dependency", ["database", "auth"])
async def test_readiness_stops_waiting_for_hung_dependencies(probes, monkeypatch, dependency):
    client, db, auth, _ = probes

    async def hang(*_):
        await Event().wait()

    (db.execute if dependency == "database" else auth).side_effect = hang
    monkeypatch.setattr(main, "READINESS_TIMEOUT", 0)
    async with timeout(1):
        response = await client.get("/ready")
    assert response.status_code == 503
    assert response.json() == {"status": "not_ready"}
