import asyncio
from datetime import UTC, date, datetime
from decimal import Decimal
from uuid import UUID, uuid4

import pytest
from examples import CAMP, OTHER, OWNER, RECIPE
from fastapi import HTTPException
from sqlalchemy import delete, select, text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from alembic import command
from app.models import (
    Camp,
    Ingredient,
    MenuEntry,
    MenuPlan,
    Recipe,
    RecipeIngredient,
    ShoppingItem,
    ShoppingList,
    User,
)
from app.schemas.shopping_list import ShoppingListGenerate
from app.services import shopping_list_service, user_service


@pytest.mark.asyncio
async def test_shopping_lists_are_authenticated_and_owner_scoped(client, db):
    owner = {"Authorization": "Bearer owner"}
    other = {"Authorization": "Bearer other"}
    path = "/api/v1/shopping-lists"
    assert (await client.get(path)).status_code == 401
    assert (await client.get(path, headers={"Authorization": "Bearer invalid"})).status_code == 401
    empty = await client.get(path, headers=owner)
    assert empty.status_code == 200
    assert empty.json() == []

    owner_camp = (await client.post("/api/v1/camps", headers=owner, json=CAMP)).json()
    other_camp = (
        await client.post("/api/v1/camps", headers=other, json={**CAMP, "name": "Fremdes Lager"})
    ).json()
    owner_plan = MenuPlan(camp_id=owner_camp["id"])
    other_plan = MenuPlan(camp_id=other_camp["id"])
    ingredient = Ingredient(
        user_id=UUID(OWNER), name="Teigwaren", category="Getreide", unit_default="g"
    )
    other_ingredient = Ingredient(
        user_id=UUID(OTHER), name="Geheim", category=None, unit_default="Stk"
    )
    db.add_all([owner_plan, other_plan, ingredient, other_ingredient])
    await db.flush()
    owner_list = ShoppingList(
        menu_plan_id=owner_plan.id,
        generated_at=datetime(2026, 6, 1, 12, 0, tzinfo=UTC),
        is_stale=True,
    )
    other_list = ShoppingList(menu_plan_id=other_plan.id, is_stale=False)
    db.add_all([owner_list, other_list])
    await db.flush()
    owner_list_id, other_list_id = owner_list.id, other_list.id
    db.add_all(
        [
            ShoppingItem(
                shopping_list_id=owner_list_id,
                ingredient_id=ingredient.id,
                amount=Decimal("500.000"),
                unit="g",
                amount_override=Decimal("0.000"),
            ),
            ShoppingItem(
                shopping_list_id=other_list_id,
                ingredient_id=other_ingredient.id,
                amount=Decimal("10000000.0000000000001"),
                unit="Stk",
            ),
        ]
    )
    await db.commit()

    response = await client.get(path, headers=owner)
    assert response.status_code == 200
    lists = response.json()
    assert len(lists) == 1
    assert lists[0]["id"] == owner_list_id
    assert lists[0]["camp_id"] == owner_camp["id"]
    assert lists[0]["camp_name"] == CAMP["name"]
    assert lists[0]["generated_at"].startswith("2026-06-01T12:00:00")
    assert lists[0]["is_stale"] is True
    assert lists[0]["items"] == [
        {
            "ingredient_id": ingredient.id,
            "ingredient_name": "Teigwaren",
            "category": "Getreide",
            "amount": "500",
            "unit": "g",
            "amount_override": "0",
        }
    ]

    other_lists = (await client.get(path, headers=other)).json()
    assert len(other_lists) == 1
    assert other_lists[0]["id"] == other_list_id
    assert other_lists[0]["camp_id"] == other_camp["id"]
    assert other_lists[0]["is_stale"] is False
    assert other_lists[0]["items"] == [
        {
            "ingredient_id": other_ingredient.id,
            "ingredient_name": "Geheim",
            "category": None,
            "amount": "10000000.0000000000001",
            "unit": "Stk",
            "amount_override": None,
        }
    ]


@pytest.mark.asyncio
async def test_override_openapi_accepts_only_decimal_strings_or_null(client):
    response = await client.get("/openapi.json")
    schema = response.json()["components"]["schemas"]["ShoppingItemUpdate"]
    assert {option["type"] for option in schema["properties"]["amount_override"]["anyOf"]} == {
        "string",
        "null",
    }


@pytest.mark.asyncio
async def test_generation_preserves_only_matching_overrides_and_rejects_obsolete_previews(client):
    owner = {"Authorization": "Bearer owner"}
    other = {"Authorization": "Bearer other"}
    root = "/api/v1"
    shopping = f"{root}/shopping-lists"
    camp = (await client.post(f"{root}/camps", headers=owner, json=CAMP)).json()
    camp_path = f"{root}/camps/{camp['id']}"
    preview_path = f"{shopping}/camps/{camp['id']}/preview"
    generate_path = f"{shopping}/camps/{camp['id']}/generate"
    assert (await client.get(preview_path)).status_code == 401
    assert (await client.post(generate_path, headers=owner, json={})).status_code == 404
    created_menu = await client.post(f"{camp_path}/menu", headers=owner)
    assert created_menu.status_code == 200
    menu_revision = created_menu.json()["menu_plan"]["updated_at"]
    recipe_path = f"{root}/recipes"
    recipe_response = await client.post(recipe_path, headers=owner, json=RECIPE)
    assert recipe_response.status_code == 201
    recipe = recipe_response.json()
    ingredient = recipe["ingredients"][0]["ingredient_id"]
    recipe_path = f"{recipe_path}/{recipe['id']}"
    slot = f"{camp_path}/menu/entries/1/lunch"
    assignment = {"recipe_id": recipe["id"], "headcount": 8}
    assigned = await client.patch(
        slot, headers=owner, params={"expected_updated_at": menu_revision}, json=assignment
    )
    assert assigned.status_code == 200
    menu_revision = assigned.json()["menu_plan"]["updated_at"]
    recipe_revision = recipe["updated_at"]

    async def update_ingredients(ingredients):
        nonlocal recipe_revision
        response = await client.patch(
            recipe_path,
            headers=owner,
            params={"expected_updated_at": recipe_revision},
            json={"ingredients": ingredients},
        )
        assert response.status_code == 200
        recipe_revision = response.json()["updated_at"]

    async def get_saved():
        response = await client.get(shopping, headers=owner)
        assert response.status_code == 200
        return response.json()[0]

    async def preview():
        response = await client.get(preview_path, headers=owner)
        assert response.status_code == 200
        return response.json()

    assert (await client.get(preview_path, headers=other)).status_code == 404
    assert (await client.post(generate_path, headers=other, json={})).status_code == 404
    first = await preview()
    assert first == await preview()
    assert first["items"][0]["amount"] == "1000"
    generated = await client.post(generate_path, headers=owner)
    assert generated.status_code == 200
    original = generated.json()
    base_item = f"{shopping}/{original['id']}/items/{ingredient}"
    item_path = f"{base_item}/g"
    assert (
        await client.patch(item_path, headers=other, json={"amount_override": "0"})
    ).status_code == 404
    assert (await client.patch(item_path, json={"amount_override": "0"})).status_code == 401
    for invalid in (0, 1.25, True, "1e1", "-1", "NaN", "0.00000000000001"):
        response = await client.patch(item_path, headers=owner, json={"amount_override": invalid})
        assert response.status_code == 422
    patch = await client.patch(item_path, headers=owner, json={"amount_override": "0"})
    assert patch.status_code == 200
    assert patch.json()["amount_override"] == "0"

    before_round_trip = await preview()
    unchanged = await client.patch(item_path, headers=owner, json={"amount_override": "0.000"})
    assert unchanged.status_code == 200
    assert await preview() == before_round_trip
    for value in (None, "0"):
        changed = await client.patch(item_path, headers=owner, json={"amount_override": value})
        assert changed.status_code == 200
        assert changed.json()["amount_override"] == value
    after_round_trip = await preview()
    assert after_round_trip["items"] == before_round_trip["items"]
    assert after_round_trip["revision"] != before_round_trip["revision"]
    assert (
        await client.post(
            generate_path, headers=owner, json={"revision": before_round_trip["revision"]}
        )
    ).status_code == 409

    before_menu_edit = after_round_trip
    assert (
        await client.patch(
            slot,
            headers=owner,
            params={"expected_updated_at": menu_revision},
            json={**assignment, "headcount": 12},
        )
    ).status_code == 200
    assert (
        await client.post(
            generate_path, headers=owner, json={"revision": before_menu_edit["revision"]}
        )
    ).status_code == 409
    staged = await preview()
    assert (await get_saved())["is_stale"]
    assert staged["items"][0]["amount"] == "1500"
    assert staged["items"][0]["amount_override"] == "0"
    assert staged["removed_overrides"] == []

    # The raw recipe amount and unit change even though normalization gives the same total.
    new_ingredients = [
        {"ingredient_id": ingredient, "amount": "0.5", "unit": "kg"},
        {"ingredient_id": ingredient, "amount": "1", "unit": "Dose"},
    ]
    await update_ingredients(new_ingredients[:1])
    stored = await get_saved()
    assert stored["generated_at"] == original["generated_at"]
    assert (
        await client.post(generate_path, headers=owner, json={"revision": staged["revision"]})
    ).status_code == 409
    assert (await client.post(generate_path, headers=owner, json={})).status_code == 409
    assert await get_saved() == stored

    await update_ingredients(new_ingredients)
    current = await preview()
    saved = await client.post(generate_path, headers=owner, json={"revision": current["revision"]})
    assert saved.status_code == 200
    assert not saved.json()["is_stale"]
    assert {
        item["unit"]: (item["amount"], item["amount_override"]) for item in saved.json()["items"]
    } == {"g": ("1500", "0"), "Dose": ("3", None)}

    await update_ingredients(new_ingredients[1:])
    staged = await preview()
    assert [(item["unit"], item["amount_override"]) for item in staged["removed_overrides"]] == [
        ("g", "0")
    ]
    stored = await get_saved()
    assert (
        await client.post(generate_path, headers=owner, json={"revision": staged["revision"]})
    ).status_code == 409
    assert await get_saved() == stored

    saved = await client.post(
        generate_path,
        headers=owner,
        json={"revision": staged["revision"], "confirm_removals": True},
    )
    assert saved.status_code == 200
    assert [item["unit"] for item in saved.json()["items"]] == ["Dose"]
    assert (
        await client.patch(item_path, headers=owner, json={"amount_override": None})
    ).status_code == 404
    dose_path = f"{base_item}/Dose"
    precise = "1234567890123456789012345678901.0000000000001"
    assert (await client.patch(dose_path, headers=owner, json={"amount_override": precise})).json()[
        "amount_override"
    ] == precise
    assert (await get_saved())["items"][0]["amount_override"] == precise
    assert (await client.patch(dose_path, headers=owner, json={"amount_override": None})).json()[
        "amount_override"
    ] is None


@pytest.mark.asyncio
async def test_generation_refuses_out_of_range_slots_without_overwriting_the_saved_list(client, db):
    owner = {"Authorization": "Bearer owner"}
    root = "/api/v1"
    camp = (
        await client.post(
            f"{root}/camps", headers=owner, json={**CAMP, "end_date": CAMP["start_date"]}
        )
    ).json()
    menu = (await client.post(f"{root}/camps/{camp['id']}/menu", headers=owner)).json()["menu_plan"]
    recipe = (await client.post(f"{root}/recipes", headers=owner, json=RECIPE)).json()
    entries = [
        MenuEntry(
            menu_plan_id=menu["id"],
            recipe_id=recipe["id"],
            day=day,
            meal_type="lunch",
            headcount=8,
        )
        for day in (1, 2, 3)
    ]
    db.add(entries[0])
    await db.commit()

    shopping = f"{root}/shopping-lists"
    camp_shopping = f"{shopping}/camps/{camp['id']}"
    saved = await client.post(f"{camp_shopping}/generate", headers=owner)
    assert saved.status_code == 200
    assert saved.json()["items"][0]["amount"] == "1000"

    db.add_all(entries[1:])
    await db.commit()
    ids = ", ".join(str(entry.id) for entry in entries[1:])
    for blocked in (
        await client.get(f"{camp_shopping}/preview", headers=owner),
        await client.post(f"{camp_shopping}/generate", headers=owner),
    ):
        assert blocked.status_code == 422
        assert (
            f"Menüeinträge ausserhalb des Lagerzeitraums: 2 (IDs: {ids})"
            in blocked.json()["detail"]
        )
    assert (await client.get(shopping, headers=owner)).json() == [saved.json()]


def test_override_revision_migration_preflights_out_of_range_slots(migration_config):
    command.upgrade(migration_config, "0007")
    engine = create_async_engine(migration_config.attributes["database_url"], poolclass=NullPool)

    async def seed():
        async with engine.begin() as connection:
            for sql in (
                "INSERT INTO users (id) VALUES (:owner)",
                """INSERT INTO camps (id, user_id, name, start_date, end_date, headcount)
                   VALUES (1, :owner, 'Lager', CURRENT_DATE, CURRENT_DATE, 1)""",
                """INSERT INTO recipes
                   (id, user_id, title, base_servings, meal_type, allergens, dietary_labels)
                   VALUES (1, :owner, 'Brot', 1, 'lunch', '[]', '[]')""",
                """INSERT INTO ingredients (id, user_id, name, unit_default)
                   VALUES (1, :owner, 'Mehl', 'g')""",
                "INSERT INTO menu_plans (id, camp_id) VALUES (1, 1)",
                """INSERT INTO menu_entries (id, menu_plan_id, recipe_id, day, meal_type, headcount)
                   VALUES (11, 1, 1, 1, 'lunch', 1), (22, 1, 1, 2, 'lunch', 1),
                          (33, 1, 1, 3, 'lunch', 1)""",
                "INSERT INTO shopping_lists (id, menu_plan_id) VALUES (1, 1)",
                """INSERT INTO shopping_items (shopping_list_id, ingredient_id, amount, unit, amount_override)
                   VALUES (1, 1, 100, 'g', 0.0000000000001)""",
            ):
                await connection.execute(text(sql), {"owner": OWNER})

    async def check_and_repair_dates():
        async with engine.begin() as connection:
            assert (
                await connection.scalar(text("SELECT version_num FROM alembic_version")) == "0007"
            )
            assert (
                await connection.execute(text("SELECT id, day FROM menu_entries ORDER BY id"))
            ).all() == [(11, 1), (22, 2), (33, 3)]
            await connection.execute(text("UPDATE camps SET end_date = start_date + 2"))

    async def check_override():
        async with engine.connect() as connection:
            assert (
                await connection.execute(
                    text("SELECT amount_override, override_revision FROM shopping_items")
                )
            ).one() == (Decimal("0.0000000000001"), 0)
        await engine.dispose()

    asyncio.run(seed())
    with pytest.raises(DBAPIError, match="2 out-of-range menu_entries.*IDs: 22, 33"):
        command.upgrade(migration_config, "0008")
    asyncio.run(check_and_repair_dates())
    command.upgrade(migration_config, "0008")
    asyncio.run(check_override())


@pytest.mark.asyncio
async def test_generation_reads_latest_override_after_acquiring_the_owner_lock(
    database_url, monkeypatch
):
    owner = uuid4()
    engine = create_async_engine(database_url, poolclass=NullPool)
    sessions = async_sessionmaker(engine, expire_on_commit=False)
    try:
        async with sessions.begin() as db:
            db.add(User(id=owner))
            await db.flush()
            camp = Camp(
                user_id=owner,
                name="Paralleltest",
                start_date=date(2026, 7, 1),
                end_date=date(2026, 7, 2),
                headcount=1,
            )
            ingredient = Ingredient(user_id=owner, name="Mehl", unit_default="g")
            recipe = Recipe(user_id=owner, title="Brot", base_servings=1, meal_type="lunch")
            db.add_all([camp, ingredient, recipe])
            await db.flush()
            plan = MenuPlan(camp_id=camp.id)
            db.add_all(
                [
                    plan,
                    RecipeIngredient(
                        recipe_id=recipe.id, ingredient_id=ingredient.id, amount=100, unit="g"
                    ),
                ]
            )
            await db.flush()
            db.add(
                MenuEntry(
                    menu_plan_id=plan.id, recipe_id=recipe.id, day=1, meal_type="lunch", headcount=1
                )
            )

        async with sessions() as db:
            generated = await shopping_list_service.generate(
                db, camp.id, owner, ShoppingListGenerate()
            )
        async with sessions() as db:
            preview = await shopping_list_service.preview(db, camp.id, owner)

        locking = asyncio.Event()
        real_lock = user_service.lock_user

        async def observe_lock(db, user_id):
            locking.set()
            await real_lock(db, user_id)

        monkeypatch.setattr(user_service, "lock_user", observe_lock)

        async def generate():
            async with sessions() as db:
                return await shopping_list_service.generate(
                    db, camp.id, owner, ShoppingListGenerate(revision=preview.revision)
                )

        async with sessions() as writer:
            await real_lock(writer, owner)
            item = await writer.scalar(
                select(ShoppingItem).where(ShoppingItem.shopping_list_id == generated.id)
            )
            assert item is not None
            item.amount_override = Decimal("125")
            await writer.flush()
            async with asyncio.TaskGroup() as tasks:
                pending = tasks.create_task(_capture_conflict(generate))
                await asyncio.wait_for(locking.wait(), timeout=3)
                await writer.commit()

        assert pending.result() == 409
        async with sessions() as db:
            stored = (await shopping_list_service.get_all(db, owner))[0]
            assert stored.generated_at == generated.generated_at
            assert stored.items[0].amount_override == Decimal("125")
    finally:
        async with sessions.begin() as db:
            # Recipe and ingredient links use RESTRICT, so remove the camp and recipe first.
            await db.execute(delete(Camp).where(Camp.user_id == owner))
            await db.execute(delete(Recipe).where(Recipe.user_id == owner))
            await db.execute(delete(User).where(User.id == owner))
        await engine.dispose()


async def _capture_conflict(generate):
    with pytest.raises(HTTPException) as error:
        await generate()
    return error.value.status_code
