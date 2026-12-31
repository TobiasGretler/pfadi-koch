import asyncio

import pytest
from examples import OWNER
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy.pool import NullPool

from alembic import command


def test_legacy_catalogue_survives_upgrade_and_migrations_are_reversible(migration_config):
    engine = create_async_engine(migration_config.attributes["database_url"], poolclass=NullPool)

    async def seed():
        async with engine.begin() as connection:
            await connection.execute(
                text("""
                INSERT INTO ingredients (id, user_id, name, unit_default)
                VALUES (1, :owner, 'Mehl', 'g'), (2, :owner, 'Mehl', 'kg')
            """),
                {"owner": OWNER},
            )

    async def check_catalogue():
        async with engine.connect() as connection:
            rows = (
                await connection.execute(
                    text(
                        "SELECT i.id, i.name FROM ingredients i JOIN users u ON u.id=i.user_id WHERE u.id=:owner ORDER BY i.id"
                    ),
                    {"owner": OWNER},
                )
            ).all()
            assert [r.id for r in rows] == [1, 2]
            assert rows[0].name == "Mehl"
            assert rows[0].name != rows[1].name

    command.upgrade(migration_config, "0004")
    asyncio.run(seed())
    command.upgrade(migration_config, "head")
    asyncio.run(check_catalogue())
    command.downgrade(migration_config, "0004")
    command.upgrade(migration_config, "head")
    asyncio.run(check_catalogue())
    command.downgrade(migration_config, "base")
    command.upgrade(migration_config, "head")
    command.check(migration_config)


def test_preflight_reports_all_invalid_legacy_rows_without_changing_them(migration_config):
    command.upgrade(migration_config, "0004")
    engine = create_async_engine(migration_config.attributes["database_url"], poolclass=NullPool)

    async def seed():
        async with engine.begin() as connection:
            for sql in (
                """INSERT INTO camps (id, user_id, name, start_date, end_date, headcount)
                   VALUES (11, :owner, ' ', CURRENT_DATE, CURRENT_DATE, 1)""",
                "INSERT INTO menu_plans (id, camp_id, name) VALUES (22, 11, '')",
                """INSERT INTO ingredients (id, user_id, name, unit_default)
                   VALUES (31, :owner, '', 'g'), (32, :owner, '', 'Liter')""",
                """INSERT INTO recipes
                   (id, user_id, title, base_servings, meal_type, allergens, dietary_labels)
                   VALUES (41, :owner, ' ', 1, 'brunch', '["unknown"]', '{}')""",
                """INSERT INTO recipe_ingredients (id, recipe_id, ingredient_id, amount, unit)
                   VALUES (51, 41, 31, 1, 'g'), (52, 41, 31, 2, 'g'), (53, 41, 31, 3, 'Liter')""",
            ):
                await connection.execute(text(sql), {"owner": OWNER})

    async def check_unchanged():
        async with engine.connect() as connection:
            assert (
                await connection.scalar(text("SELECT version_num FROM alembic_version")) == "0004"
            )
            assert await connection.scalar(text("SELECT to_regclass('users')")) is None
            assert (await connection.scalars(text("SELECT name FROM ingredients"))).all() == [
                "",
                "",
            ]
            assert (
                await connection.scalars(text("SELECT id FROM recipe_ingredients ORDER BY id"))
            ).all() == [51, 52, 53]

    asyncio.run(seed())
    with pytest.raises(DBAPIError) as error:
        command.upgrade(migration_config, "0005")
    for problem in (
        "camps.name_nonblank IDs: 11",
        "menu_plans.name_nonblank IDs: 22",
        "ingredients.name_nonblank IDs: 31, 32",
        "ingredients.unit_default_valid IDs: 32",
        "recipes.title_nonblank IDs: 41",
        "recipes.meal_type_valid IDs: 41",
        "recipes.allergens_valid IDs: 41",
        "recipes.dietary_labels_valid IDs: 41",
        "recipe_ingredients.unit_valid IDs: 53",
        "recipe_ingredients.recipe_ingredients_unique IDs: 51, 52",
    ):
        assert problem in str(error.value.orig)
    asyncio.run(check_unchanged())
