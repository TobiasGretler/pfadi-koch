from typing import get_args
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import case, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Camp, MenuEntry, MenuPlan, Recipe
from app.schemas.recipe import MealType

_MEAL_ORDER = {meal: index for index, meal in enumerate(get_args(MealType))}


async def get_camp_menu(db: AsyncSession, camp_id: int, user_id: UUID) -> dict:
    camp = await db.scalar(select(Camp).where(Camp.id == camp_id, Camp.user_id == user_id))
    if camp is None:
        raise HTTPException(status_code=404, detail="Lager nicht gefunden")
    plan = await db.scalar(select(MenuPlan).where(MenuPlan.camp_id == camp.id))
    if plan is None:
        return {"camp": camp, "menu_plan": None}
    rows = await db.execute(
        select(MenuEntry, Recipe.title)
        .join(Recipe, Recipe.id == MenuEntry.recipe_id)
        .where(MenuEntry.menu_plan_id == plan.id, Recipe.user_id == user_id)
        .order_by(MenuEntry.day, case(_MEAL_ORDER, value=MenuEntry.meal_type))
    )
    entries = [
        {
            "id": entry.id,
            "recipe_id": entry.recipe_id,
            "recipe_title": title,
            "day": entry.day,
            "meal_type": entry.meal_type,
            "headcount": entry.headcount,
        }
        for entry, title in rows
    ]
    return {"camp": camp, "menu_plan": {"id": plan.id, "name": plan.name, "entries": entries}}
