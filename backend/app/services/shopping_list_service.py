from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Camp, Ingredient, MenuPlan, ShoppingItem, ShoppingList


async def get_all(db: AsyncSession, user_id: UUID) -> list[dict]:
    rows = await db.execute(
        select(ShoppingList, Camp.id, Camp.name)
        .join(MenuPlan, ShoppingList.menu_plan_id == MenuPlan.id)
        .join(Camp, MenuPlan.camp_id == Camp.id)
        .where(Camp.user_id == user_id)
        .order_by(ShoppingList.id)
    )
    lists = {
        shopping_list.id: {
            "id": shopping_list.id,
            "camp_id": camp_id,
            "camp_name": camp_name,
            "generated_at": shopping_list.generated_at,
            "is_stale": shopping_list.is_stale,
            "items": [],
        }
        for shopping_list, camp_id, camp_name in rows
    }
    if not lists:
        return []
    items = await db.execute(
        select(ShoppingItem, Ingredient.name, Ingredient.category)
        .join(Ingredient, ShoppingItem.ingredient_id == Ingredient.id)
        .join(ShoppingList, ShoppingItem.shopping_list_id == ShoppingList.id)
        .join(MenuPlan, ShoppingList.menu_plan_id == MenuPlan.id)
        .join(Camp, MenuPlan.camp_id == Camp.id)
        .where(Camp.user_id == user_id, Ingredient.user_id == user_id, ShoppingList.id.in_(lists))
        .order_by(ShoppingItem.id)
    )
    for item, name, category in items:
        lists[item.shopping_list_id]["items"].append(
            {
                "ingredient_id": item.ingredient_id,
                "ingredient_name": name,
                "category": category,
                "amount": item.amount,
                "unit": item.unit,
                "amount_override": item.amount_override,
            }
        )
    return list(lists.values())
