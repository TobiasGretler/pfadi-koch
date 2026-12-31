from datetime import UTC, datetime
from decimal import Decimal
from uuid import UUID

import pytest
from examples import CAMP, OTHER, OWNER

from app.models import Ingredient, MenuPlan, ShoppingItem, ShoppingList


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
