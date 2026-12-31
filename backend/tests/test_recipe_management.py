import asyncio
from datetime import UTC, datetime
from decimal import Decimal

import pytest
from examples import CAMP, RECIPE
from sqlalchemy import event, text
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from alembic import command
from app.core.database import get_db
from app.main import app
from app.models import MenuEntry, MenuPlan, ShoppingList

RECIPES = "/api/v1/recipes"
OWNER = {"Authorization": "Bearer owner"}
OTHER = {"Authorization": "Bearer other"}


async def create_recipe(client, headers=OWNER, **fields):
    response = await client.post(RECIPES, headers=headers, json={**RECIPE, **fields})
    assert response.status_code == 201, response.text
    return response.json()


async def create_plan(client, db):
    response = await client.post("/api/v1/camps", headers=OWNER, json=CAMP)
    assert response.status_code == 201, response.text
    plan = MenuPlan(camp_id=response.json()["id"])
    db.add(plan)
    await db.flush()
    return plan.id


@pytest.mark.asyncio
async def test_recipe_detail_and_mutations_require_ownership(client):
    own = await create_recipe(client)
    other = await create_recipe(client, OTHER)
    path = f"{RECIPES}/{own['id']}"
    assert (await client.get(path, headers=OWNER)).json() == own

    patch = {"json": {"title": "Pesto"}, "params": {"expected_updated_at": own["updated_at"]}}
    for method, fields in (("GET", {}), ("PATCH", patch), ("DELETE", {})):
        assert (await client.request(method, path, **fields)).status_code == 401
        assert (await client.request(method, path, headers=OTHER, **fields)).status_code == 404

    bad_link = await client.patch(
        path,
        headers=OWNER,
        params={"expected_updated_at": own["updated_at"]},
        json={
            "title": "Pesto",
            "ingredients": [
                {
                    "ingredient_id": other["ingredients"][0]["ingredient_id"],
                    "amount": "2",
                    "unit": "g",
                }
            ],
        },
    )
    assert bad_link.status_code == 404
    assert (await client.get(path, headers=OWNER)).json() == own


@pytest.mark.asyncio
async def test_patch_all_fields_replaces_ingredients_and_preserves_omitted_fields(client):
    recipe = await create_recipe(client, description="Alt")
    path = f"{RECIPES}/{recipe['id']}"
    ingredient_id = recipe["ingredients"][0]["ingredient_id"]
    payload = {
        "title": "Pesto",
        "description": None,
        "instructions": "Mischen",
        "base_servings": 8,
        "meal_type": "dinner",
        "allergens": ["nuts", "egg"],
        "dietary_labels": ["vegan"],
    }
    result = await client.patch(
        path,
        headers=OWNER,
        params={"expected_updated_at": recipe["updated_at"]},
        json={
            **payload,
            "ingredients": [
                {"ingredient_id": ingredient_id, "amount": "600", "unit": "g"},
                {"name": "Basilikum", "category": "Gemüse", "amount": "1", "unit": "Bund"},
            ],
        },
    )
    assert result.status_code == 200, result.text
    updated = result.json()
    assert {key: updated[key] for key in payload} == payload
    assert [(i["name"], Decimal(i["amount"]), i["unit"]) for i in updated["ingredients"]] == [
        ("Teigwaren", Decimal("600"), "g"),
        ("Basilikum", Decimal("1"), "Bund"),
    ]
    assert updated["ingredients"][0]["ingredient_id"] == ingredient_id

    revised = await client.patch(
        path,
        headers=OWNER,
        params={"expected_updated_at": updated["updated_at"]},
        json={"instructions": None, "allergens": []},
    )
    assert revised.status_code == 200, revised.text
    unchanged = set(updated) - {"instructions", "allergens", "updated_at"}
    response_data = revised.json()
    assert {key: response_data[key] for key in unchanged} == {
        key: updated[key] for key in unchanged
    }
    assert response_data["instructions"] is None
    assert response_data["allergens"] == []

    reduced = await client.patch(
        path,
        headers=OWNER,
        params={"expected_updated_at": response_data["updated_at"]},
        json={"ingredients": [{"ingredient_id": ingredient_id, "amount": "600", "unit": "g"}]},
    )
    assert reduced.status_code == 200, reduced.text
    assert [i["ingredient_id"] for i in reduced.json()["ingredients"]] == [ingredient_id]
    assert (await client.get(path, headers=OWNER)).json() == reduced.json()


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "patch",
    [
        {"title": None},
        {"base_servings": 0},
        {"ingredients": None},
        {"ingredients": []},
        {"allergens": ["vegan"]},
        {"dietary_labels": ["gluten"]},
    ],
)
async def test_invalid_recipe_patch(client, patch):
    recipe = await create_recipe(client)
    path = f"{RECIPES}/{recipe['id']}"
    response = await client.patch(
        path, headers=OWNER, params={"expected_updated_at": recipe["updated_at"]}, json=patch
    )
    assert response.status_code == 422
    assert (await client.get(path, headers=OWNER)).json() == recipe


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "params",
    [{}, {"expected_updated_at": "invalid"}, {"expected_updated_at": "2026-01-01T10:00:00"}],
)
async def test_recipe_patch_requires_timestamp_with_timezone(client, params):
    recipe = await create_recipe(client)
    path = f"{RECIPES}/{recipe['id']}"
    response = await client.patch(path, headers=OWNER, params=params, json={"title": "Pesto"})
    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"] == ["query", "expected_updated_at"]
    assert (await client.get(path, headers=OWNER)).json() == recipe


@pytest.mark.asyncio
async def test_stale_edit_cannot_restore_removed_ingredient_or_overwrite_recipe(client, db):
    original = await create_recipe(
        client,
        ingredients=[
            {"name": "Teigwaren", "amount": "500", "unit": "g"},
            {"name": "Basilikum", "amount": "1", "unit": "Bund"},
        ],
    )
    pasta, basil = original["ingredients"]
    path = f"{RECIPES}/{original['id']}"
    version = {"expected_updated_at": original["updated_at"]}

    first = await client.patch(
        path,
        headers=OWNER,
        params=version,
        json={
            "title": "Pasta ohne Basilikum",
            "ingredients": [
                {"ingredient_id": pasta["ingredient_id"], "amount": "750", "unit": "g"}
            ],
        },
    )
    assert first.status_code == 200, first.text
    current = first.json()

    # Make the stale draft refer to an ingredient that no longer exists in the catalogue.
    await db.execute(text("DELETE FROM ingredients WHERE id = :id"), {"id": basil["ingredient_id"]})
    await db.commit()

    second = await client.patch(
        path,
        headers=OWNER,
        params=version,
        json={
            "title": "Pasta mit Basilikum",
            "ingredients": [
                {"ingredient_id": pasta["ingredient_id"], "amount": "500", "unit": "g"},
                {"ingredient_id": basil["ingredient_id"], "amount": "2", "unit": "Bund"},
            ],
        },
    )
    assert second.status_code == 409, second.text
    detail = second.json()["detail"]
    assert detail["code"] == "recipe_changed"
    assert detail["message"]
    assert (await client.get(path, headers=OWNER)).json() == current


@pytest.mark.asyncio
async def test_recipe_search_uses_literal_title_and_meal_type(client):
    titles = [("Pasta 50%_/A", "lunch"), ("PASTA 50%_/B", "dinner"), ("Pasta 500XA", "lunch")]
    for index, (title, meal_type) in enumerate(titles):
        await create_recipe(
            client,
            title=title,
            meal_type=meal_type,
            ingredients=[{"name": f"Zutat {index}", "amount": "1", "unit": "g"}],
        )
    await create_recipe(client, OTHER, title="Pasta 50%_/C")

    async def search(**params):
        response = await client.get(RECIPES, headers=OWNER, params=params)
        assert response.status_code == 200, response.text
        return {recipe["title"] for recipe in response.json()}

    assert await search(q=" pAsTa 50%_/ ") == {titles[0][0], titles[1][0]}
    assert await search(meal_type="lunch") == {titles[0][0], titles[2][0]}
    assert await search(q="pasta 50%_/", meal_type="dinner") == {titles[1][0]}


@pytest.mark.asyncio
async def test_patch_marks_only_linked_shopping_lists_stale_and_delete_requires_unassignment(
    client, db
):
    recipe = await create_recipe(client)
    path = f"{RECIPES}/{recipe['id']}"
    generated_at = datetime(2026, 5, 1, 12, 0, tzinfo=UTC)
    plan_ids = [await create_plan(client, db) for _ in range(3)]
    db.add_all([ShoppingList(menu_plan_id=plan, generated_at=generated_at) for plan in plan_ids])
    for plan in plan_ids[:2]:
        db.add(
            MenuEntry(
                menu_plan_id=plan, recipe_id=recipe["id"], day=1, meal_type="lunch", headcount=10
            )
        )
    await db.commit()

    conflict = await client.delete(path, headers=OWNER)
    assert conflict.status_code == 409
    assert "Zuweisungen entfernen" in conflict.json()["detail"]

    duplicate = await client.patch(
        path,
        headers=OWNER,
        params={"expected_updated_at": recipe["updated_at"]},
        json={
            "title": "Nicht speichern",
            "ingredients": [{"name": "Teigwaren", "amount": "600", "unit": "g"}],
        },
    )
    assert duplicate.status_code == 409
    assert "Zutat existiert bereits" in duplicate.json()["detail"]
    assert (await client.get(path, headers=OWNER)).json() == recipe

    ingredient_id = recipe["ingredients"][0]["ingredient_id"]
    for amount, expected in (("500", [False, False, False]), ("600", [True, True, False])):
        response = await client.patch(
            path,
            headers=OWNER,
            params={"expected_updated_at": recipe["updated_at"]},
            json={"ingredients": [{"ingredient_id": ingredient_id, "amount": amount, "unit": "g"}]},
        )
        assert response.status_code == 200, response.text
        recipe = response.json()
        rows = await db.execute(
            text("SELECT is_stale, generated_at FROM shopping_lists ORDER BY id")
        )
        assert rows.all() == [(stale, generated_at) for stale in expected]

    await db.execute(text("DELETE FROM menu_entries WHERE recipe_id = :id"), {"id": recipe["id"]})
    await db.commit()
    deleted = await client.delete(path, headers=OWNER)
    assert deleted.status_code == 204
    assert (await client.get(path, headers=OWNER)).status_code == 404


@pytest.fixture
def race_database(migration_config):
    command.upgrade(migration_config, "head")
    return migration_config.attributes["database_url"]


@pytest.mark.asyncio
async def test_delete_reports_conflict_for_assignment_committed_during_delete(
    client, monkeypatch, race_database
):
    engine = create_async_engine(race_database, poolclass=NullPool)
    sessions = async_sessionmaker(engine, expire_on_commit=False)

    async def database():
        async with sessions() as session:
            yield session

    monkeypatch.setitem(app.dependency_overrides, get_db, database)
    delete_sent = asyncio.Event()

    @event.listens_for(engine.sync_engine, "before_cursor_execute")
    def on_delete(_connection, _cursor, statement, _params, _context, _executemany):
        if statement.startswith("DELETE FROM recipes "):
            delete_sent.set()

    try:
        recipe = await create_recipe(client)
        path = f"{RECIPES}/{recipe['id']}"
        async with sessions() as writer:
            plan_id = await create_plan(client, writer)
            await writer.commit()
            # Bypass the API's owner lock. The FK must still protect the recipe.
            writer.add(
                MenuEntry(
                    menu_plan_id=plan_id,
                    recipe_id=recipe["id"],
                    day=1,
                    meal_type="lunch",
                    headcount=10,
                )
            )
            await writer.flush()
            async with asyncio.TaskGroup() as group:
                request = group.create_task(client.delete(path, headers=OWNER))
                await asyncio.wait_for(delete_sent.wait(), timeout=5)
                await writer.commit()

        assert request.result().status_code == 409
        assert (await client.get(path, headers=OWNER)).json() == recipe
    finally:
        await engine.dispose()
