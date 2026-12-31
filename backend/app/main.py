import json
import logging
from asyncio import timeout
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from typing import Annotated

import httpx
from asyncpg import PostgresError
from fastapi import Depends, FastAPI, Response
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.routes import camps, ingredients, recipes, shopping_lists
from app.core.config import get_settings
from app.core.database import engine, get_db
from app.core.security import get_auth_client

READINESS_TIMEOUT = 2


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        payload = {
            "timestamp": datetime.now(UTC).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
        }
        if record.exc_info:
            payload["exception"] = self.formatException(record.exc_info)
        return json.dumps(payload, ensure_ascii=False)


handler = logging.StreamHandler()
handler.setFormatter(JsonFormatter())
logging.basicConfig(level=logging.INFO, handlers=[handler], force=True)


@asynccontextmanager
async def lifespan(application: FastAPI):
    async with httpx.AsyncClient(timeout=10) as client:
        application.state.auth_client = client
        try:
            yield
        finally:
            await engine.dispose()


app = FastAPI(title="Pfadi Koch API", lifespan=lifespan)
app.include_router(ingredients.router, prefix="/api/v1")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        origin.strip() for origin in get_settings().cors_origins.split(",") if origin.strip()
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(camps.router, prefix="/api/v1")
app.include_router(recipes.router, prefix="/api/v1")
app.include_router(shopping_lists.router, prefix="/api/v1")


@app.get("/health", tags=["health"])
async def health() -> dict[str, str]:
    return {"status": "ok"}


async def _auth_is_ready(client: httpx.AsyncClient, url: str, key: str) -> bool:
    response = await client.get(
        f"{url.rstrip('/')}/auth/v1/settings",
        headers={"apikey": key},
    )
    if response.status_code != 200:
        return False
    try:
        payload = response.json()
    except ValueError:
        return False
    return isinstance(payload, dict) and isinstance(payload.get("external"), dict)


@app.get("/ready", tags=["health"], responses={503: {"description": "Not ready"}})
async def ready(
    response: Response,
    db: Annotated[AsyncSession, Depends(get_db)],
    client: Annotated[httpx.AsyncClient, Depends(get_auth_client)],
) -> dict[str, str]:
    response.headers["Cache-Control"] = "no-store"
    settings = get_settings()
    if settings.supabase_url.strip() and settings.supabase_anon_key.strip():
        try:
            async with timeout(READINESS_TIMEOUT):
                await db.execute(text("SELECT 1"))
                if await _auth_is_ready(client, settings.supabase_url, settings.supabase_anon_key):
                    return {"status": "ready"}
        except (SQLAlchemyError, PostgresError, OSError, httpx.RequestError, httpx.InvalidURL):
            pass

    response.status_code = 503
    return {"status": "not_ready"}
