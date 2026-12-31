import asyncio
from decimal import Decimal, localcontext

import pytest
from examples import OWNER
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy.pool import NullPool

from alembic import command
from app.schemas.common import MAX_INT
from app.services.quantity_service import MealQuantity, aggregate_quantities


def test_quantities_scale_each_meal_before_grouping_by_id_and_compatible_unit():
    counts = ("Stk", "Dose", "Bund", "Prise", "Pkg")
    items = [
        MealQuantity(1, Decimal(50), "g", 10, 20),
        MealQuantity(1, Decimal(1), "kg", 4, 2),
        MealQuantity(1, Decimal(1), "EL", 1, 1),
        MealQuantity(1, Decimal(1), "TL", 1, 1),
        MealQuantity(2, Decimal(100), "kg", 1, 100),
        MealQuantity(2, Decimal(1), "l", 1, 1),
        MealQuantity(2, Decimal(2), "dl", 1, 1),
        MealQuantity(2, Decimal(3), "ml", 1, 1),
        *(MealQuantity(1, Decimal(1), unit, 2, 3) for unit in counts),
    ]
    assert aggregate_quantities(items) == {
        (1, "g"): Decimal(600),
        (1, "ml"): Decimal(20),
        (2, "g"): Decimal(10_000_000),
        (2, "ml"): Decimal(1203),
        **{(1, unit): Decimal("1.5") for unit in counts},
    }


def test_only_final_total_is_rounded_half_up_even_at_extreme_scales():
    third = MealQuantity(1, Decimal(1), "g", 3, 1)
    largest = MealQuantity(2, Decimal("9999999.999"), "kg", 1, MAX_INT)
    smallest = MealQuantity(2, Decimal("0.001"), "g", MAX_INT, 1)
    tie = MealQuantity(3, Decimal("0.001"), "Stk", 2048, 1)
    expected = {
        (1, "g"): Decimal(1),
        (2, "g"): Decimal(f"{9_999_999_999 * MAX_INT * 2}.0000000000005"),
        (3, "Stk"): Decimal("0.0000004882813"),
    }
    items = [third, third, third, largest, smallest, largest, tie]
    with localcontext() as context:
        context.prec = 8
        assert aggregate_quantities(items) == aggregate_quantities(reversed(items)) == expected


@pytest.mark.parametrize("amount", ["0", "0.0001", "10000000", "NaN", "Infinity"])
def test_invalid_recipe_amount_is_not_silently_rounded(amount):
    with pytest.raises(ValueError, match="Rezeptmenge"):
        aggregate_quantities([MealQuantity(1, Decimal(amount), "g", 1, 1)])


@pytest.mark.parametrize("base,people", [(0, 1), (1, 0), (MAX_INT + 1, 1), (1, MAX_INT + 1)])
def test_invalid_serving_count_is_rejected(base, people):
    with pytest.raises(ValueError, match="Grundportion"):
        aggregate_quantities([MealQuantity(1, Decimal(1), "g", base, people)])


def test_quantity_migration_preserves_values_and_refuses_lossy_downgrade(migration_config):
    engine = create_async_engine(migration_config.attributes["database_url"], poolclass=NullPool)

    async def seed():
        async with engine.begin() as connection:
            for sql in (
                "INSERT INTO users (id) VALUES (:owner)",
                "INSERT INTO camps (id, user_id, name, start_date, end_date, headcount) VALUES (1, :owner, 'Lager', CURRENT_DATE, CURRENT_DATE, 1)",
                "INSERT INTO ingredients (id, user_id, name, unit_default) VALUES (1, :owner, 'Mehl', 'kg')",
                "INSERT INTO menu_plans (id, camp_id) VALUES (1, 1)",
                "INSERT INTO shopping_lists (id, menu_plan_id) VALUES (1, 1)",
                "INSERT INTO shopping_items (shopping_list_id, ingredient_id, amount, unit, amount_override) VALUES (1, 1, 9999999.999, 'g', 0.123)",
            ):
                await connection.execute(text(sql), {"owner": OWNER})

    async def values(update=None):
        async with engine.begin() as connection:
            if update:
                await connection.execute(
                    text("UPDATE shopping_items SET amount=:amount, amount_override=:manual"),
                    {"amount": update[0], "manual": update[1]},
                )
            return (
                await connection.execute(text("SELECT amount, amount_override FROM shopping_items"))
            ).one()

    original = Decimal("9999999.999"), Decimal("0.123")
    command.upgrade(migration_config, "0006")
    asyncio.run(seed())
    command.upgrade(migration_config, "0007")
    assert asyncio.run(values()) == original
    for pair in [(Decimal(10_000_000), Decimal(0)), (Decimal(1), Decimal("0.0000000000005"))]:
        assert asyncio.run(values(pair)) == pair
        with pytest.raises(DBAPIError, match="losslessly"):
            command.downgrade(migration_config, "0006")
        assert asyncio.run(values()) == pair
    asyncio.run(values(original))
    command.downgrade(migration_config, "0006")
    assert asyncio.run(values()) == original
