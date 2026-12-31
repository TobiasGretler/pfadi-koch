from decimal import Decimal

import pytest
from examples import CAMP, RECIPE
from sqlalchemy import func, select, update

from app.models import MenuEntry, MenuPlan, ShoppingItem, ShoppingList

OWNER = {"Authorization": "Bearer owner"}
OTHER = {"Authorization": "Bearer other"}
CAMPS = "/api/v1/camps"
RECIPES = "/api/v1/recipes"


@pytest.fixture
async def camp_path(client):
    camp = await client.post(CAMPS, headers=OWNER, json={**CAMP, "location": "Berghaus"})
    assert camp.status_code == 201
    return f"{CAMPS}/{camp.json()['id']}"


@pytest.fixture
async def recipe(client):
    created = await client.post(RECIPES, headers=OWNER, json=RECIPE)
    assert created.status_code == 201
    return created.json()


async def test_camp_detail_and_partial_update(client, camp_path):
    assert (await client.get(camp_path)).status_code == 401
    assert (await client.get(camp_path, headers=OTHER)).status_code == 404
    assert (await client.patch(camp_path, headers=OTHER, json={"name": "Fremd"})).status_code == 404
    assert (await client.delete(camp_path, headers=OTHER)).status_code == 404

    original = await client.get(camp_path, headers=OWNER)
    assert original.status_code == 200
    updated = await client.patch(camp_path, headers=OWNER, json={"headcount": 24, "location": None})
    assert updated.status_code == 200
    assert updated.json() == {**original.json(), "headcount": 24, "location": None}

    for invalid in (
        {"name": None},
        {"headcount": False},
        {"start_date": "2026-07-01T00:00:00Z"},
        {"start_date": "2026-07-11"},
    ):
        response = await client.patch(camp_path, headers=OWNER, json=invalid)
        assert response.status_code == 422
    assert (await client.get(camp_path, headers=OWNER)).json() == updated.json()


async def test_date_edits_keep_offsets_and_reject_orphaning_entries(client, camp_path, recipe):
    menu = f"{camp_path}/menu"
    await client.post(menu, headers=OWNER)
    meal = {"recipe_id": recipe["id"], "headcount": 24}
    endpoint = f"{menu}/entries/10/dinner"
    assigned = await client.patch(endpoint, headers=OWNER, json=meal)
    assert assigned.status_code == 200

    conflict = await client.patch(camp_path, headers=OWNER, json={"end_date": "2026-07-09"})
    assert conflict.status_code == 409
    assert conflict.json()["detail"]["code"] == "camp_dates_conflict"
    assert (await client.get(menu, headers=OWNER)).json() == assigned.json()

    shifted = await client.patch(
        camp_path, headers=OWNER, json={"start_date": "2026-08-01", "end_date": "2026-08-10"}
    )
    assert shifted.status_code == 200
    assert (await client.get(menu, headers=OWNER)).json() == {
        "camp": shifted.json(),
        "menu_plan": assigned.json()["menu_plan"],
    }
    assert (await client.delete(endpoint, headers=OWNER)).status_code == 200
    shortened = await client.patch(camp_path, headers=OWNER, json={"end_date": "2026-08-01"})
    assert shortened.status_code == 200
    first_day = await client.patch(f"{menu}/entries/1/dinner", headers=OWNER, json=meal)
    assert first_day.status_code == 200
    past_end = await client.patch(f"{menu}/entries/2/dinner", headers=OWNER, json=meal)
    assert past_end.status_code == 422


async def test_menu_assigns_and_replaces_only_valid_owned_recipes(client, camp_path, recipe):
    menu = f"{camp_path}/menu"
    slot = f"{menu}/entries/1/lunch"
    assert (await client.get(menu, headers=OWNER)).json()["menu_plan"] is None
    assert (await client.post(menu)).status_code == 401
    assert (await client.post(menu, headers=OTHER)).status_code == 404
    first = await client.post(menu, headers=OWNER)
    assert first.status_code == 200
    assert first.json()["menu_plan"]["entries"] == []

    foreign = await client.post(RECIPES, headers=OTHER, json=RECIPE)
    foreign_meal = {"recipe_id": foreign.json()["id"], "headcount": 24}
    assert (await client.patch(slot, headers=OWNER, json=foreign_meal)).status_code == 404
    for invalid in (0, -1, True, 2_147_483_648):
        response = await client.patch(
            slot, headers=OWNER, json={"recipe_id": recipe["id"], "headcount": invalid}
        )
        assert response.status_code == 422
    assert (await client.delete(f"{menu}/entries/11/lunch", headers=OWNER)).status_code == 422
    assert (await client.delete(f"{menu}/entries/0/lunch", headers=OWNER)).status_code == 422
    assert (await client.delete(f"{menu}/entries/1/invalid", headers=OWNER)).status_code == 422

    meal = {"recipe_id": recipe["id"], "headcount": 24}
    assert (await client.patch(slot, headers=OTHER, json=meal)).status_code == 404
    assert (await client.delete(slot, headers=OTHER)).status_code == 404
    assigned = await client.patch(slot, headers=OWNER, json=meal)
    assert assigned.status_code == 200
    entry = assigned.json()["menu_plan"]["entries"][0]
    assert entry["day"] == 1
    assert entry["meal_type"] == "lunch"
    assert entry["recipe_title"] == "Pasta"
    assert entry["recipe_id"] == meal["recipe_id"]
    assert entry["headcount"] == meal["headcount"]
    repeated = await client.post(menu, headers=OWNER)
    assert repeated.status_code == 200
    assert repeated.json() == assigned.json()

    second = await client.post(
        RECIPES,
        headers=OWNER,
        json={
            **RECIPE,
            "title": "Reis",
            "ingredients": [{"name": "Reis", "amount": "150", "unit": "g"}],
        },
    )
    assert second.status_code == 201, second.text
    replacement = {"recipe_id": second.json()["id"], "headcount": 12}
    changed = await client.patch(slot, headers=OWNER, json=replacement)
    assert changed.status_code == 200
    assert changed.json()["menu_plan"]["entries"] == [
        {**entry, "recipe_title": "Reis", **replacement}
    ]


async def test_menu_changes_invalidate_list_and_camp_deletion_cascades(
    client, db, camp_path, recipe
):
    menu = f"{camp_path}/menu"
    created = await client.post(menu, headers=OWNER)
    plan_id = created.json()["menu_plan"]["id"]
    shopping = ShoppingList(menu_plan_id=plan_id, is_stale=False)
    db.add(shopping)
    await db.flush()
    shopping_id = shopping.id
    item = ShoppingItem(
        shopping_list_id=shopping_id,
        ingredient_id=recipe["ingredients"][0]["ingredient_id"],
        amount=Decimal("500"),
        unit="g",
    )
    db.add(item)
    await db.commit()
    item_id = item.id
    transaction_started = await db.scalar(select(func.now()))

    slot = f"{menu}/entries/1/lunch"
    meal = {"recipe_id": recipe["id"], "headcount": 24}
    assigned = await client.patch(slot, headers=OWNER, json=meal)
    assert assigned.status_code == 200
    assert await db.scalar(select(ShoppingList.is_stale).where(ShoppingList.id == shopping_id))
    assigned_at = await db.scalar(select(MenuPlan.updated_at).where(MenuPlan.id == plan_id))
    assert assigned_at > transaction_started

    reset_freshness = (
        update(ShoppingList).where(ShoppingList.id == shopping_id).values(is_stale=False)
    )
    await db.execute(reset_freshness)
    await db.commit()
    changed = await client.patch(slot, headers=OWNER, json={**meal, "headcount": 18})
    assert changed.status_code == 200
    assert await db.scalar(select(ShoppingList.is_stale).where(ShoppingList.id == shopping_id))
    changed_at = await db.scalar(select(MenuPlan.updated_at).where(MenuPlan.id == plan_id))
    assert changed_at > assigned_at

    await db.execute(reset_freshness)
    await db.commit()
    removed = await client.delete(slot, headers=OWNER)
    assert removed.status_code == 200
    assert removed.json()["menu_plan"]["entries"] == []
    assert await db.scalar(select(ShoppingList.is_stale).where(ShoppingList.id == shopping_id))
    removed_at = await db.scalar(select(MenuPlan.updated_at).where(MenuPlan.id == plan_id))
    assert removed_at > changed_at

    assigned_again = await client.patch(slot, headers=OWNER, json=meal)
    entry_id = assigned_again.json()["menu_plan"]["entries"][0]["id"]
    deleted = await client.delete(camp_path, headers=OWNER)
    assert deleted.status_code == 204
    assert not deleted.content
    assert (await client.get(camp_path, headers=OWNER)).status_code == 404
    assert (await client.get(menu, headers=OWNER)).status_code == 404
    assert await db.scalar(select(MenuPlan.id).where(MenuPlan.id == plan_id)) is None
    assert await db.scalar(select(MenuEntry.id).where(MenuEntry.id == entry_id)) is None
    assert await db.scalar(select(ShoppingList.id).where(ShoppingList.id == shopping_id)) is None
    assert await db.scalar(select(ShoppingItem.id).where(ShoppingItem.id == item_id)) is None
    assert (await client.get(f"{RECIPES}/{recipe['id']}", headers=OWNER)).status_code == 200
