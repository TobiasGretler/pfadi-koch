import asyncio

import pytest
from examples import OWNER, RECIPE
from sqlalchemy import text
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from alembic import command
from app.core.database import get_db
from app.main import app


@pytest.fixture
def race_database(migration_config):
    # Independent transactions must really commit, outside the usual test savepoint.
    command.upgrade(migration_config, "head")
    return migration_config.attributes["database_url"]


@pytest.mark.asyncio
async def test_concurrent_recipe_creation_commits_only_the_winner(
    race_database, client, monkeypatch
):
    engine = create_async_engine(race_database, poolclass=NullPool)
    sessions = async_sessionmaker(engine, expire_on_commit=False)
    async with engine.begin() as connection:
        # Don't serialize the requests on creating the owner instead of the ingredient.
        await connection.execute(text("INSERT INTO users (id) VALUES (:id)"), {"id": OWNER})

    ready = asyncio.Barrier(2)

    async def database():
        async with sessions() as session:
            assert await session.scalar(text("SELECT count(*) FROM ingredients")) == 0
            await asyncio.wait_for(ready.wait(), timeout=5)
            yield session

    monkeypatch.setitem(app.dependency_overrides, get_db, database)

    async def create(title, extra):
        return await client.post(
            "/api/v1/recipes",
            headers={"Authorization": "Bearer owner"},
            json={
                **RECIPE,
                "title": title,
                "ingredients": [
                    {"name": extra, "amount": "5", "unit": "g"},
                    *RECIPE["ingredients"],
                ],
            },
        )

    attempts = [("Pesto", "Basilikum"), ("Napoli", "Tomaten")]
    responses = await asyncio.gather(*(create(*attempt) for attempt in attempts))
    statuses = [response.status_code for response in responses]
    assert sorted(statuses) == [201, 409]
    winner = statuses.index(201)
    title, extra = attempts[winner]
    recipe_id = responses[winner].json()["id"]
    expected = sorted([extra, RECIPE["ingredients"][0]["name"]])
    async with sessions() as session:
        assert (await session.execute(text("SELECT id, title FROM recipes"))).all() == [
            (recipe_id, title)
        ]
        assert sorted(await session.scalars(text("SELECT name FROM ingredients"))) == expected
        links = await session.execute(
            text("""
            SELECT ri.recipe_id, i.name FROM recipe_ingredients ri
            JOIN ingredients i ON i.id = ri.ingredient_id
        """)
        )
        assert sorted(links) == [(recipe_id, name) for name in expected]
    await engine.dispose()
