from datetime import datetime
from typing import get_args
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import case, delete, func, or_, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Camp, MenuEntry, MenuPlan, Recipe, ShoppingList
from app.schemas.camp import CampResponse
from app.schemas.menu import (
    CampMenuResponse,
    MenuEntryResponse,
    MenuEntryUpdate,
    MenuPlanResponse,
    MenuRevisionConflictDetail,
)
from app.schemas.recipe import MealType
from app.services import camp_service, user_service

_MEAL_ORDER = {meal: index for index, meal in enumerate(get_args(MealType))}


async def _get_plan(db: AsyncSession, camp_id: int) -> MenuPlan | None:
    return await db.scalar(select(MenuPlan).where(MenuPlan.camp_id == camp_id))


async def _render_menu(db: AsyncSession, camp: Camp, plan: MenuPlan | None) -> CampMenuResponse:
    camp_response = CampResponse.model_validate(camp)
    if plan is None:
        return CampMenuResponse(camp=camp_response, menu_plan=None)
    rows = await db.execute(
        select(
            MenuEntry.id,
            MenuEntry.recipe_id,
            Recipe.title.label("recipe_title"),
            MenuEntry.day,
            MenuEntry.meal_type,
            MenuEntry.headcount,
        )
        .join(Recipe, Recipe.id == MenuEntry.recipe_id)
        .where(MenuEntry.menu_plan_id == plan.id, Recipe.user_id == camp.user_id)
        .order_by(MenuEntry.day, case(_MEAL_ORDER, value=MenuEntry.meal_type))
    )
    entries = [MenuEntryResponse(**row) for row in rows.mappings()]
    return CampMenuResponse(
        camp=camp_response,
        menu_plan=MenuPlanResponse(
            id=plan.id, name=plan.name, updated_at=plan.updated_at, entries=entries
        ),
    )


async def get_camp_menu(db: AsyncSession, camp_id: int, user_id: UUID) -> CampMenuResponse:
    await user_service.lock_user(db, user_id, shared=True)
    camp = await camp_service.get_by_id(db, camp_id, user_id)
    return await _render_menu(db, camp, await _get_plan(db, camp.id))


async def create_plan(db: AsyncSession, camp_id: int, user_id: UUID) -> CampMenuResponse:
    await user_service.lock_user(db, user_id)
    camp = await camp_service.get_by_id(db, camp_id, user_id)
    plan = await _get_plan(db, camp.id)
    if plan is None:
        plan = await db.scalar(
            insert(MenuPlan)
            .values(camp_id=camp.id, updated_at=func.clock_timestamp())
            .returning(MenuPlan)
        )
    response = await _render_menu(db, camp, plan)
    await db.commit()
    return response


async def _get_slot_plan(
    db: AsyncSession, camp: Camp, day: int, expected_updated_at: datetime
) -> MenuPlan:
    plan = await _get_plan(db, camp.id)
    if plan is not None and plan.updated_at != expected_updated_at:
        conflict = MenuRevisionConflictDetail(
            code="menu_revision_conflict",
            message="Der Menüplan hat sich geändert. Prüfe den aktuellen Stand.",
        )
        raise HTTPException(status_code=409, detail=conflict.model_dump())
    if not 1 <= day <= (camp.end_date - camp.start_date).days + 1:
        raise HTTPException(status_code=422, detail="Der Tag liegt ausserhalb des Lagerzeitraums")
    if plan is None:
        raise HTTPException(status_code=404, detail="Menüplan nicht gefunden")
    return plan


async def _mark_menu_changed(db: AsyncSession, plan: MenuPlan) -> None:
    await db.execute(
        update(MenuPlan)
        .where(MenuPlan.id == plan.id)
        .values(updated_at=func.clock_timestamp())
        .returning(MenuPlan)
        .execution_options(populate_existing=True, synchronize_session=False)
    )
    await db.execute(
        update(ShoppingList)
        .where(ShoppingList.menu_plan_id == plan.id, ShoppingList.is_stale.is_(False))
        .values(is_stale=True)
    )


async def assign_entry(
    db: AsyncSession,
    camp_id: int,
    day: int,
    meal_type: MealType,
    data: MenuEntryUpdate,
    user_id: UUID,
    expected_updated_at: datetime,
) -> CampMenuResponse:
    await user_service.lock_user(db, user_id)
    camp = await camp_service.get_by_id(db, camp_id, user_id)
    plan = await _get_slot_plan(db, camp, day, expected_updated_at)
    recipe_id = await db.scalar(
        select(Recipe.id).where(Recipe.id == data.recipe_id, Recipe.user_id == user_id)
    )
    if recipe_id is None:
        raise HTTPException(status_code=404, detail="Rezept nicht gefunden")

    changed = await db.scalar(
        insert(MenuEntry)
        .values(
            menu_plan_id=plan.id,
            day=day,
            meal_type=meal_type,
            recipe_id=recipe_id,
            headcount=data.headcount,
        )
        .on_conflict_do_update(
            constraint="menu_entries_unique",
            set_={"recipe_id": recipe_id, "headcount": data.headcount},
            where=or_(MenuEntry.recipe_id != recipe_id, MenuEntry.headcount != data.headcount),
        )
        .returning(MenuEntry.id)
    )
    if changed is not None:
        await _mark_menu_changed(db, plan)
    response = await _render_menu(db, camp, plan)
    await db.commit()
    return response


async def remove_entry(
    db: AsyncSession,
    camp_id: int,
    day: int,
    meal_type: MealType,
    user_id: UUID,
    expected_updated_at: datetime,
) -> CampMenuResponse:
    await user_service.lock_user(db, user_id)
    camp = await camp_service.get_by_id(db, camp_id, user_id)
    plan = await _get_slot_plan(db, camp, day, expected_updated_at)
    removed = await db.scalar(
        delete(MenuEntry)
        .where(
            MenuEntry.menu_plan_id == plan.id,
            MenuEntry.day == day,
            MenuEntry.meal_type == meal_type,
        )
        .returning(MenuEntry.id)
    )
    if removed is None:
        raise HTTPException(status_code=404, detail="Menüeintrag nicht gefunden")
    await _mark_menu_changed(db, plan)
    response = await _render_menu(db, camp, plan)
    await db.commit()
    return response
