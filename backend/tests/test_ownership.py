import asyncio

import pytest
from examples import OTHER, OWNER
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy.pool import NullPool

from alembic import command


async def seed(connection):
    for statement in (
        "INSERT INTO users (id) VALUES (:owner), (:other)",
        """INSERT INTO camps (id, user_id, name, start_date, end_date, headcount)
           VALUES (1, :owner, 'A', CURRENT_DATE, CURRENT_DATE, 10),
                  (2, :other, 'B', CURRENT_DATE, CURRENT_DATE, 10)""",
        """INSERT INTO recipes (id, user_id, title, base_servings, meal_type, allergens, dietary_labels)
           VALUES (1, :owner, 'A', 1, 'lunch', '[]', '[]'),
                  (2, :other, 'B', 1, 'lunch', '[]', '[]')""",
        """INSERT INTO ingredients (id, user_id, name, unit_default)
           VALUES (1, :owner, 'A', 'g'), (2, :other, 'B', 'g')""",
        "INSERT INTO menu_plans (id, camp_id) VALUES (1, 1), (2, 2)",
        "INSERT INTO shopping_lists (id, menu_plan_id) VALUES (1, 1), (2, 2)",
    ):
        await connection.execute(text(statement), {"owner": OWNER, "other": OTHER})


LINKS = [
    ("recipe_ingredients", "recipe_id", "ingredient_id", "amount, unit", "10, 'g'"),
    ("menu_entries", "menu_plan_id", "recipe_id", "day, meal_type, headcount", "1, 'lunch', 10"),
    ("shopping_items", "shopping_list_id", "ingredient_id", "amount, unit", "10, 'g'"),
]


@pytest.mark.parametrize("table,parent,target,columns,values", LINKS)
async def test_links_require_same_owner(db, table, parent, target, columns, values):
    await seed(db)
    insert = text(f"INSERT INTO {table} ({parent}, {target}, {columns}) VALUES (1, :id, {values})")
    with pytest.raises(IntegrityError, match=f"Invalid ownership for {table}"):
        async with db.begin_nested():
            await db.execute(insert, {"id": 2})
    await db.execute(insert, {"id": 1})
    for column in (parent, target):
        with pytest.raises(IntegrityError, match=f"Invalid ownership for {table}"):
            async with db.begin_nested():
                await db.execute(text(f"UPDATE {table} SET {column} = 2"))
    await db.execute(text(f"UPDATE {table} SET {parent} = 2, {target} = 2"))
    await db.execute(text("DELETE FROM users WHERE id = :id"), {"id": OTHER})
    assert await db.scalar(text(f"SELECT count(*) FROM {table}")) == 0
    assert await db.scalar(text("SELECT count(*) FROM camps WHERE id = 1")) == 1


async def test_cannot_reparent_ownership_paths(db):
    await seed(db)
    for table, parent in (
        ("camps", "user_id"),
        ("recipes", "user_id"),
        ("ingredients", "user_id"),
        ("menu_plans", "camp_id"),
        ("shopping_lists", "menu_plan_id"),
    ):
        with pytest.raises(IntegrityError, match=f"Cannot change {table}.{parent}"):
            async with db.begin_nested():
                await db.execute(
                    text(f"UPDATE {table} SET {parent} = :id WHERE id = 1"),
                    {"id": OTHER if parent == "user_id" else 2},
                )


@pytest.mark.parametrize("table,parent,target,columns,values", LINKS)
def test_upgrade_identifies_legacy_cross_owner_link(
    migration_config, table, parent, target, columns, values
):
    async def insert_legacy_link():
        engine = create_async_engine(
            migration_config.attributes["database_url"], poolclass=NullPool
        )
        async with engine.begin() as connection:
            await seed(connection)
            await connection.execute(
                text(
                    f"INSERT INTO {table} (id, {parent}, {target}, {columns}) VALUES (42, 1, 2, {values})"
                )
            )
        await engine.dispose()

    command.upgrade(migration_config, "0005")
    asyncio.run(insert_legacy_link())
    with pytest.raises(IntegrityError, match=rf"{table} id=42 .*{parent}=1, {target}=2"):
        command.upgrade(migration_config, "0006")
