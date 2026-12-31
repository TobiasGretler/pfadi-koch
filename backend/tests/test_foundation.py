from uuid import UUID

import pytest
from examples import CAMP, OWNER, RECIPE


@pytest.mark.asyncio
async def test_health_and_authentication(client):
    assert (await client.get("/health")).json() == {"status": "ok"}
    assert (await client.get("/api/v1/camps")).status_code == 401
    for token in ("invalid", "unconfirmed"):
        assert (
            await client.get("/api/v1/camps", headers={"Authorization": f"Bearer {token}"})
        ).status_code == 401
    for token in ("down", "offline", "malformed"):
        assert (
            await client.get("/api/v1/camps", headers={"Authorization": f"Bearer {token}"})
        ).status_code == 503
    assert (
        await client.get("/api/v1/camps", headers={"Authorization": "Bearer owner"})
    ).status_code == 200


@pytest.mark.asyncio
async def test_camps_are_persisted_ordered_and_owner_isolated(client):
    owner = {"Authorization": "Bearer owner"}
    other = {"Authorization": "Bearer other"}
    first = await client.post("/api/v1/camps", headers=owner, json=CAMP)
    assert first.status_code == 201
    second = await client.post("/api/v1/camps", headers=owner, json={**CAMP, "name": "Winterlager"})
    assert second.status_code == 201
    assert [camp["name"] for camp in (await client.get("/api/v1/camps", headers=owner)).json()] == [
        "Winterlager",
        "Sommerlager",
    ]
    assert (await client.get("/api/v1/camps", headers=other)).json() == []
    assert (
        await client.post("/api/v1/camps", headers=owner, json={**CAMP, "headcount": 0})
    ).status_code == 422
    assert (
        await client.post("/api/v1/camps", headers=owner, json={**CAMP, "end_date": "2026-06-01"})
    ).status_code == 422


@pytest.mark.asyncio
async def test_recipe_creation_and_isolation(client):
    owner = {"Authorization": "Bearer owner"}
    other = {"Authorization": "Bearer other"}
    response = await client.post("/api/v1/recipes", headers=owner, json=RECIPE)
    assert response.status_code == 201
    data = response.json()
    assert UUID(data["user_id"]) == UUID(OWNER)
    assert data["ingredients"][0]["name"] == "Teigwaren"
    assert data["ingredients"][0]["ingredient_id"] > 0
    assert (await client.get("/api/v1/recipes", headers=owner)).json()[0]["id"] == data["id"]
    assert (await client.get("/api/v1/recipes", headers=other)).json() == []
    invalid = {**RECIPE, "ingredients": [{**RECIPE["ingredients"][0], "amount": 0}]}
    assert (await client.post("/api/v1/recipes", headers=owner, json=invalid)).status_code == 422
    invalid["ingredients"][0] = {**RECIPE["ingredients"][0], "unit": "pack"}
    assert (await client.post("/api/v1/recipes", headers=owner, json=invalid)).status_code == 422


@pytest.mark.asyncio
async def test_camp_menu_reads_stored_entries_and_hides_other_owners(client, db):
    from app.models import MenuEntry, MenuPlan

    owner = {"Authorization": "Bearer owner"}
    other = {"Authorization": "Bearer other"}
    camp = (await client.post("/api/v1/camps", headers=owner, json=CAMP)).json()
    recipe = (await client.post("/api/v1/recipes", headers=owner, json=RECIPE)).json()
    path = f"/api/v1/camps/{camp['id']}/menu"
    response = await client.get(path, headers=owner)
    assert response.status_code == 200
    assert response.json() == {"camp": camp, "menu_plan": None}
    assert (await client.get(path, headers=other)).status_code == 404
    assert (await client.get(path)).status_code == 401
    assert (await client.get("/api/v1/camps/9999/menu", headers=owner)).status_code == 404

    plan = MenuPlan(camp_id=camp["id"], name="Lagerküche")
    db.add(plan)
    await db.flush()
    entry = MenuEntry(
        menu_plan_id=plan.id, recipe_id=recipe["id"], day=1, meal_type="lunch", headcount=25
    )
    db.add(entry)
    await db.commit()

    result = (await client.get(path, headers=owner)).json()
    assert result["camp"] == camp
    assert result["menu_plan"]["name"] == "Lagerküche"
    assert result["menu_plan"]["entries"] == [
        {
            "id": entry.id,
            "recipe_id": recipe["id"],
            "recipe_title": "Pasta",
            "day": 1,
            "meal_type": "lunch",
            "headcount": 25,
        }
    ]
    assert (await client.get(path, headers=other)).status_code == 404
