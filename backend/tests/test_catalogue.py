from decimal import Decimal
from uuid import UUID

import pytest
from examples import CAMP, OWNER, RECIPE
from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.models import Ingredient, MenuEntry, MenuPlan, Recipe, RecipeIngredient, User
from app.schemas.recipe import RecipeCreate
from app.services import recipe_service

OWNER_HEADERS = {"Authorization": "Bearer owner"}
OTHER_HEADERS = {"Authorization": "Bearer other"}
RECIPES = "/api/v1/recipes"
CATALOGUE = "/api/v1/ingredients"
CAMPS = "/api/v1/camps"
FLOUR = {"name": "Mehl", "category": "Getreide", "amount": "500", "unit": "g"}


async def test_name_conflict_rolls_back_entire_recipe(db):
    owner_id = UUID(OWNER)
    first = await recipe_service.create(
        db, RecipeCreate(**{**RECIPE, "ingredients": [FLOUR]}), owner_id
    )
    first_id = first.id
    data = RecipeCreate(
        **{
            **RECIPE,
            "ingredients": [
                {"name": "Salz", "amount": "1", "unit": "Prise"},
                {**FLOUR, "name": "  Mehl ", "unit": "kg"},
            ],
        }
    )
    with pytest.raises(HTTPException) as error:
        await recipe_service.create(db, data, owner_id)
    assert error.value.status_code == 409
    assert (await db.scalars(select(Recipe.id).where(Recipe.user_id == owner_id))).all() == [
        first_id
    ]
    assert (
        await db.scalars(select(Ingredient.name).where(Ingredient.user_id == owner_id))
    ).all() == ["Mehl"]


async def test_catalogue_requires_auth_and_reads_do_not_create_users(client, db):
    assert (await client.get(CATALOGUE)).status_code == 401
    for path in (CATALOGUE, RECIPES, CAMPS):
        response = await client.get(path, headers=OWNER_HEADERS)
        assert response.status_code == 200
        assert response.json() == []
    assert await db.get(User, UUID(OWNER)) is None


async def test_private_catalogue_and_explicit_reuse_in_multiple_units(client):
    first = await client.post(
        RECIPES,
        headers=OWNER_HEADERS,
        json={
            **RECIPE,
            "title": "  Brot  ",
            "ingredients": [{**FLOUR, "name": " Mehl ", "category": " Getreide "}],
        },
    )
    assert first.status_code == 201
    assert first.json()["title"] == "Brot"
    ingredient_id = first.json()["ingredients"][0]["ingredient_id"]
    catalogue = [{"id": ingredient_id, "name": "Mehl", "category": "Getreide", "unit_default": "g"}]
    assert (await client.get(CATALOGUE, headers=OWNER_HEADERS)).json() == catalogue
    assert (await client.get(CATALOGUE, headers=OTHER_HEADERS)).json() == []
    other = await client.post(
        RECIPES, headers=OTHER_HEADERS, json={**RECIPE, "ingredients": [FLOUR]}
    )
    assert other.status_code == 201
    assert other.json()["ingredients"][0]["ingredient_id"] != ingredient_id

    reuse = {"ingredient_id": ingredient_id, "amount": "0.001", "unit": "kg"}
    next_recipe = await client.post(
        RECIPES,
        headers=OWNER_HEADERS,
        json={
            **RECIPE,
            "ingredients": [
                reuse,
                {**reuse, "amount": 9999999.999, "unit": "g"},
            ],
        },
    )
    assert next_recipe.status_code == 201
    rows = next_recipe.json()["ingredients"]
    assert [(row["ingredient_id"], row["unit"], row["amount"]) for row in rows] == [
        (ingredient_id, "kg", "0.001"),
        (ingredient_id, "g", "9999999.999"),
    ]
    assert (await client.get(CATALOGUE, headers=OWNER_HEADERS)).json() == catalogue
    duplicate = await client.post(
        RECIPES, headers=OWNER_HEADERS, json={**RECIPE, "ingredients": [reuse, reuse]}
    )
    assert duplicate.status_code == 422
    conflict = await client.post(
        RECIPES, headers=OWNER_HEADERS, json={**RECIPE, "ingredients": [FLOUR]}
    )
    assert conflict.status_code == 409
    similar = await client.post(
        RECIPES,
        headers=OWNER_HEADERS,
        json={
            **RECIPE,
            "ingredients": [
                reuse,
                {**FLOUR, "name": "mehl"},
            ],
        },
    )
    assert similar.status_code == 201
    assert similar.json()["ingredients"][1]["ingredient_id"] != ingredient_id


async def test_foreign_ids_are_rejected_on_write_and_hidden_on_read(client, db):
    other = await client.post(
        RECIPES, headers=OTHER_HEADERS, json={**RECIPE, "ingredients": [FLOUR]}
    )
    foreign_id = other.json()["ingredients"][0]["ingredient_id"]
    rejected = await client.post(
        RECIPES,
        headers=OWNER_HEADERS,
        json={
            **RECIPE,
            "ingredients": [
                *RECIPE["ingredients"],
                {"ingredient_id": foreign_id, "unit": "kg", "amount": 1},
            ],
        },
    )
    assert rejected.status_code == 404
    assert (await client.get(CATALOGUE, headers=OWNER_HEADERS)).json() == []
    assert (await client.get(RECIPES, headers=OWNER_HEADERS)).json() == []

    own = (await client.post(RECIPES, headers=OWNER_HEADERS, json=RECIPE)).json()
    db.add(
        RecipeIngredient(
            recipe_id=own["id"], ingredient_id=foreign_id, unit="kg", amount=Decimal("1")
        )
    )
    with pytest.raises(IntegrityError, match="Invalid ownership for recipe_ingredients"):
        await db.commit()
    await db.rollback()
    recipes = (await client.get(RECIPES, headers=OWNER_HEADERS)).json()
    assert recipes[0]["ingredients"] == own["ingredients"]


@pytest.mark.parametrize(
    "changes",
    [
        {"title": "  "},
        {"title": "a" * 256},
        {"base_servings": 2147483648},
        {"base_servings": True},
        {"ingredients": []},
        {"ingredients": [FLOUR, {**FLOUR, "name": " Mehl "}]},
        {"ingredients": [{**FLOUR, "ingredient_id": 1}]},
        {"ingredients": [{"ingredient_id": 1, "category": None, "amount": 1, "unit": "g"}]},
        {"ingredients": [{"ingredient_id": 0, "amount": 1, "unit": "g"}]},
        {"ingredients": [{"ingredient_id": 2147483648, "amount": 1, "unit": "g"}]},
        {"ingredients": [{**FLOUR, "name": " "}]},
        {"ingredients": [{**FLOUR, "name": "a" * 256}]},
        {"ingredients": [{**FLOUR, "category": "a" * 101}]},
        *(
            {"ingredients": [{**FLOUR, "amount": value}]}
            for value in ("-1", "0.0001", "10000000", "NaN", "Infinity")
        ),
    ],
)
async def test_invalid_recipe_inputs(client, changes):
    response = await client.post(RECIPES, headers=OWNER_HEADERS, json={**RECIPE, **changes})
    assert response.status_code == 422


async def test_ingredients_required_and_inline_names_unique(client):
    missing = {key: value for key, value in RECIPE.items() if key != "ingredients"}
    assert (await client.post(RECIPES, headers=OWNER_HEADERS, json=missing)).status_code == 422
    duplicate = {**RECIPE, "ingredients": [FLOUR, {**FLOUR, "unit": "kg"}]}
    assert (await client.post(RECIPES, headers=OWNER_HEADERS, json=duplicate)).status_code == 409
    assert (await client.get(CATALOGUE, headers=OWNER_HEADERS)).json() == []


@pytest.mark.parametrize(
    "changes",
    [
        {"name": " "},
        {"name": "a" * 256},
        {"location": "a" * 256},
        {"headcount": 2147483648},
        {"headcount": True},
        {"start_date": "2026-02-30"},
        {"start_date": 0},
    ],
)
async def test_invalid_camp_inputs(client, changes):
    response = await client.post(CAMPS, headers=OWNER_HEADERS, json={**CAMP, **changes})
    assert response.status_code == 422


async def test_recent_camps_apply_limit_after_owner_filter(client):
    for name in ("Eins", "Zwei", "Drei", "Vier"):
        response = await client.post(
            CAMPS, headers=OWNER_HEADERS, json={**CAMP, "name": f" {name} ", "location": " Chur "}
        )
        assert response.status_code == 201
        assert response.json()["location"] == "Chur"
    await client.post(CAMPS, headers=OTHER_HEADERS, json=CAMP)
    recent = await client.get(CAMPS, headers=OWNER_HEADERS, params={"limit": 3})
    assert [camp["name"] for camp in recent.json()] == ["Vier", "Drei", "Zwei"]
    assert len((await client.get(CAMPS, headers=OWNER_HEADERS)).json()) == 4
    for value in (0, 2147483648):
        assert (
            await client.get(CAMPS, headers=OWNER_HEADERS, params={"limit": value})
        ).status_code == 422
        assert (await client.get(f"{CAMPS}/{value}/menu", headers=OWNER_HEADERS)).status_code == 422


async def test_menu_entries_ordered_by_day_then_meal_time(client, db):
    camp = (await client.post(CAMPS, headers=OWNER_HEADERS, json=CAMP)).json()
    recipe = (await client.post(RECIPES, headers=OWNER_HEADERS, json=RECIPE)).json()
    plan = MenuPlan(camp_id=camp["id"])
    db.add(plan)
    await db.flush()
    meals = ["breakfast", "snack_am", "lunch", "snack_pm", "dinner"]
    for day in (2, 1):
        for meal in reversed(meals):
            db.add(
                MenuEntry(
                    menu_plan_id=plan.id,
                    recipe_id=recipe["id"],
                    day=day,
                    meal_type=meal,
                    headcount=10,
                )
            )
    await db.commit()
    response = await client.get(f"{CAMPS}/{camp['id']}/menu", headers=OWNER_HEADERS)
    entries = response.json()["menu_plan"]["entries"]
    assert [(entry["day"], entry["meal_type"]) for entry in entries] == [
        (day, meal) for day in (1, 2) for meal in meals
    ]
