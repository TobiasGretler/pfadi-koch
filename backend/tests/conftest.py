import asyncio
from contextlib import contextmanager
from uuid import uuid4

import httpx
import pytest
from alembic.config import Config
from examples import OTHER, OWNER
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine
from sqlalchemy.pool import NullPool

from alembic import command
from app.core.config import get_settings
from app.core.database import get_db
from app.core.security import get_auth_client
from app.main import app


@contextmanager
def temporary_postgres():
    # Never run migration round trips on the application database, even during local development.
    admin = get_settings().test_dsn
    name = f"pfadi_test_{uuid4().hex}"

    async def execute(sql: str):
        engine = create_async_engine(admin, poolclass=NullPool, isolation_level="AUTOCOMMIT")
        async with engine.connect() as connection:
            await connection.execute(text(sql))
        await engine.dispose()

    asyncio.run(execute(f"CREATE DATABASE {name}"))
    try:
        config = Config("alembic.ini")
        config.attributes["database_url"] = admin.set(database=name)
        yield config
    finally:
        asyncio.run(execute(f"DROP DATABASE {name}"))


@pytest.fixture(scope="session")
def database_url():
    with temporary_postgres() as config:
        command.upgrade(config, "head")
        yield config.attributes["database_url"]


@pytest.fixture
def migration_config():
    with temporary_postgres() as config:
        yield config


@pytest.fixture
async def db(database_url):
    engine = create_async_engine(database_url, poolclass=NullPool)
    async with engine.connect() as connection:
        transaction = await connection.begin()
        async with AsyncSession(
            bind=connection, expire_on_commit=False, join_transaction_mode="create_savepoint"
        ) as session:
            yield session
        await transaction.rollback()
    await engine.dispose()


def auth_response(request: httpx.Request) -> httpx.Response:
    assert request.url.path == "/auth/v1/user"
    assert request.headers["apikey"] == "test-key"
    token = request.headers["authorization"].removeprefix("Bearer ")
    if token == "offline":
        raise httpx.ConnectError("unavailable", request=request)
    if token == "down":
        return httpx.Response(503)
    if token == "malformed":
        return httpx.Response(200, content=b"not json")
    if token == "unconfirmed":
        return httpx.Response(
            200, json={"id": OWNER, "email": "person@example.test", "email_confirmed_at": None}
        )
    user_id = {"owner": OWNER, "other": OTHER}.get(token)
    if not user_id:
        return httpx.Response(401)
    return httpx.Response(
        200,
        json={
            "id": user_id,
            "email": f"{token}@example.test",
            "email_confirmed_at": "2026-01-01T00:00:00Z",
        },
    )


@pytest.fixture
async def client(db, monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "https://auth.example.test")
    monkeypatch.setenv("SUPABASE_ANON_KEY", "test-key")
    get_settings.cache_clear()

    async def database():
        yield db

    async with httpx.AsyncClient(transport=httpx.MockTransport(auth_response)) as auth:
        app.dependency_overrides[get_db] = database
        app.dependency_overrides[get_auth_client] = lambda: auth
        try:
            async with httpx.AsyncClient(
                transport=httpx.ASGITransport(app=app), base_url="http://test"
            ) as test_client:
                yield test_client
        finally:
            app.dependency_overrides.clear()
            get_settings.cache_clear()
