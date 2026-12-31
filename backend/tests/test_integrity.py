from datetime import date
from pathlib import Path
from uuid import UUID

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from alembic.script import ScriptDirectory
from sqlalchemy import delete, insert, select, text, update
from sqlalchemy.exc import IntegrityError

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


@pytest.fixture
async def catalog(db):
    owner = User(id=UUID(int=1))
    db.add(owner)
    await db.flush()
    ingredient = Ingredient(user_id=owner.id, name="Mehl", unit_default="g")
    recipe = Recipe(user_id=owner.id, title="Brot", base_servings=2, meal_type="breakfast")
    camp = Camp(
        user_id=owner.id,
        name="Pfingstlager",
        start_date=date(2026, 5, 23),
        end_date=date(2026, 5, 25),
        headcount=20,
    )
    db.add_all([ingredient, recipe, camp])
    await db.flush()
    plan = MenuPlan(camp_id=camp.id)
    db.add(plan)
    await db.flush()
    db.add_all(
        [
            RecipeIngredient(
                recipe_id=recipe.id, ingredient_id=ingredient.id, amount=500, unit="g"
            ),
            MenuEntry(
                menu_plan_id=plan.id,
                recipe_id=recipe.id,
                day=1,
                meal_type="breakfast",
                headcount=20,
            ),
        ]
    )
    await db.flush()
    return owner, ingredient, recipe, camp, plan


async def assert_rejected(db, statement, constraint):
    with pytest.raises(IntegrityError) as error:
        async with db.begin_nested():
            await db.execute(statement)
    assert error.value.orig.__cause__.constraint_name == constraint


async def test_catalog_identity_is_scoped_to_owner_and_recipe_unit(db, catalog):
    owner, ingredient, recipe, _, _ = catalog
    assert owner.created_at.tzinfo and ingredient.created_at.tzinfo
    other_id = UUID(int=2)
    await db.execute(insert(User).values(id=other_id))
    same_name = insert(Ingredient).values(name=ingredient.name, unit_default="kg")
    await db.execute(same_name.values(user_id=other_id))
    await assert_rejected(db, same_name.values(user_id=owner.id), "ingredients_name_unique")

    same_ingredient = insert(RecipeIngredient).values(
        recipe_id=recipe.id, ingredient_id=ingredient.id, amount=1
    )
    await db.execute(same_ingredient.values(unit="kg"))
    await assert_rejected(db, same_ingredient.values(unit="g"), "recipe_ingredients_unique")


async def test_owner_fks_and_cascade_keep_direct_deletion_protection(db, catalog):
    owner, ingredient, recipe, camp, plan = catalog
    shopping = ShoppingList(menu_plan_id=plan.id)
    db.add(shopping)
    await db.flush()
    item = ShoppingItem(
        shopping_list_id=shopping.id, ingredient_id=ingredient.id, amount=5000, unit="g"
    )
    db.add(item)
    await db.flush()

    # Updates cannot transfer ownership at all; exercise the owner FK on insertion.
    for model, values in (
        (Camp, dict(name="Sola", headcount=1, start_date=camp.start_date, end_date=camp.end_date)),
        (Recipe, dict(title="Suppe", base_servings=1, meal_type="lunch")),
        (Ingredient, dict(name="Salz", unit_default="g")),
    ):
        await assert_rejected(
            db,
            insert(model).values(user_id=UUID(int=3), **values),
            f"{model.__tablename__}_user_id_fkey",
        )
    await assert_rejected(
        db, delete(Recipe).where(Recipe.id == recipe.id), "menu_entries_recipe_id_fkey"
    )
    await assert_rejected(
        db,
        delete(Ingredient).where(Ingredient.id == ingredient.id),
        "recipe_ingredients_ingredient_id_fkey",
    )
    await db.execute(delete(User).where(User.id == owner.id))
    for entity in (camp, plan, recipe, ingredient, shopping, item):
        model = type(entity)
        assert await db.scalar(select(model.id).where(model.id == entity.id)) is None


async def test_database_rejects_blank_names_and_invalid_domains(db, catalog):
    _, ingredient, recipe, camp, plan = catalog
    for entity, field in ((camp, "name"), (plan, "name"), (recipe, "title"), (ingredient, "name")):
        model = type(entity)
        await assert_rejected(
            db,
            update(model).where(model.id == entity.id).values({field: " \t\n"}),
            f"{model.__tablename__}_{field}_nonblank",
        )
    await assert_rejected(
        db,
        update(Ingredient).where(Ingredient.id == ingredient.id).values(unit_default="oz"),
        "ingredients_unit_default_valid",
    )
    await assert_rejected(
        db,
        update(RecipeIngredient).where(RecipeIngredient.recipe_id == recipe.id).values(unit="oz"),
        "recipe_ingredients_unit_valid",
    )
    for field, value in (
        ("meal_type", "brunch"),
        ("allergens", ["gluten", "vegan"]),
        ("allergens", "egg"),
        ("dietary_labels", ["vegetarian", "nuts"]),
        ("dietary_labels", None),
    ):
        await assert_rejected(
            db,
            update(Recipe).where(Recipe.id == recipe.id).values({field: value}),
            f"recipes_{field}_valid",
        )


async def test_app_tables_default_deny_data_api_but_allow_table_owner(db):
    protected = await db.scalars(
        text("""
        SELECT relname
        FROM pg_class AS c
        WHERE relnamespace = current_schema()::regnamespace
          AND relrowsecurity AND NOT relforcerowsecurity
          AND NOT EXISTS (SELECT FROM pg_policy WHERE polrelid = c.oid)
    """)
    )
    assert {
        "users",
        "camps",
        "recipes",
        "ingredients",
        "recipe_ingredients",
        "menu_plans",
        "menu_entries",
        "shopping_lists",
        "shopping_items",
    } <= set(protected)


def migrate(session, operation):
    with Operations.context(MigrationContext.configure(session.connection())):
        operation()


async def test_legacy_catalog_round_trip_preserves_ids_names_and_links(db):
    scripts = ScriptDirectory(str(Path(__file__).resolve().parents[1] / "alembic"))
    migration = scripts.get_revision("0005").module
    # Exercise 0005 against its actual predecessor, not a partially downgraded head.
    for revision in scripts.iterate_revisions("head", "0005"):
        await db.run_sync(migrate, revision.module.downgrade)

    await db.run_sync(migrate, migration.downgrade)
    name = "Ä" * 255
    taken = name[:250] + " (#2)"
    await db.execute(
        text("""
        INSERT INTO ingredients (id, user_id, name, unit_default) VALUES
            (1, :owner, :name, 'g'), (2, :owner, :name, 'kg'),
            (3, :owner, :taken, 'g'), (4, :other, :name, 'g')
    """),
        {"name": name, "taken": taken, "owner": UUID(int=1), "other": UUID(int=2)},
    )
    await db.execute(
        text("""
        INSERT INTO recipes (id, user_id, title, base_servings, meal_type, allergens, dietary_labels)
        VALUES (1, :owner, 'Brot', 2, 'breakfast', '["gluten"]', '[]')
    """),
        {"owner": UUID(int=1)},
    )
    await db.execute(
        text("""
        INSERT INTO recipe_ingredients (recipe_id, ingredient_id, amount, unit) VALUES (1, 2, 1, 'kg')
    """)
    )
    await db.run_sync(migrate, migration.upgrade)
    assert set(await db.scalars(select(User.id))) >= {UUID(int=1), UUID(int=2)}
    names = dict((await db.execute(select(Ingredient.id, Ingredient.name))).all())
    assert names[1] == names[4] == name
    assert names[3] == taken
    assert names[2] not in {name, taken}
    assert (
        await db.scalar(
            select(RecipeIngredient.ingredient_id).where(RecipeIngredient.recipe_id == 1)
        )
        == 2
    )
    await db.run_sync(migrate, migration.downgrade)
    assert await db.scalar(text("SELECT name FROM ingredients WHERE id = 2")) == name
    await db.run_sync(migrate, migration.upgrade)
    assert await db.scalar(select(Ingredient.name).where(Ingredient.id == 2)) == names[2]
