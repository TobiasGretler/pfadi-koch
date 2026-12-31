import json
from collections.abc import Iterator
from dataclasses import dataclass
from decimal import Decimal
from hashlib import sha256
from typing import cast
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import and_, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import (
    Camp,
    Ingredient,
    MenuEntry,
    MenuPlan,
    Recipe,
    RecipeIngredient,
    ShoppingItem,
    ShoppingList,
)
from app.schemas.recipe import Unit
from app.schemas.shopping_list import (
    ShoppingItemResponse,
    ShoppingListGenerate,
    ShoppingListPreviewResponse,
    ShoppingListResponse,
)
from app.services import user_service
from app.services.quantity_service import MealQuantity, aggregate_quantities


def _item_response(item: ShoppingItem, name: str, category: str | None) -> ShoppingItemResponse:
    return ShoppingItemResponse(
        ingredient_id=item.ingredient_id,
        ingredient_name=name,
        category=category,
        amount=item.amount,
        unit=item.unit,
        amount_override=item.amount_override,
    )


def _list_response(shopping: ShoppingList, camp_id: int, name: str) -> ShoppingListResponse:
    return ShoppingListResponse(
        id=shopping.id,
        camp_id=camp_id,
        camp_name=name,
        generated_at=shopping.generated_at,
        is_stale=shopping.is_stale,
        items=[],
    )


async def get_all(db: AsyncSession, user_id: UUID) -> list[ShoppingListResponse]:
    rows = await db.execute(
        select(ShoppingList, Camp.id, Camp.name, ShoppingItem, Ingredient.name, Ingredient.category)
        .select_from(ShoppingList)
        .join(MenuPlan, ShoppingList.menu_plan_id == MenuPlan.id)
        .join(Camp, MenuPlan.camp_id == Camp.id)
        .outerjoin(ShoppingItem, ShoppingList.id == ShoppingItem.shopping_list_id)
        .outerjoin(
            Ingredient,
            and_(ShoppingItem.ingredient_id == Ingredient.id, Ingredient.user_id == user_id),
        )
        .where(Camp.user_id == user_id)
        .order_by(ShoppingList.id, ShoppingItem.id)
        .execution_options(populate_existing=True)
    )
    lists: dict[int, ShoppingListResponse] = {}
    for shopping, camp_id, camp_name, item, name, category in rows:
        if shopping.id not in lists:
            lists[shopping.id] = _list_response(shopping, camp_id, camp_name)
        if item is not None and name is not None:
            lists[shopping.id].items.append(_item_response(item, name, category))
    return list(lists.values())


@dataclass(slots=True)
class _Snapshot:
    camp: Camp
    plan_id: int
    shopping: ShoppingList | None
    saved: dict[tuple[int, str], ShoppingItem]
    preview: ShoppingListPreviewResponse


async def _snapshot(db: AsyncSession, camp_id: int, user_id: UUID) -> _Snapshot:
    result = await db.execute(
        select(Camp, MenuPlan, ShoppingList)
        .select_from(Camp)
        .outerjoin(MenuPlan, Camp.id == MenuPlan.camp_id)
        .outerjoin(ShoppingList, MenuPlan.id == ShoppingList.menu_plan_id)
        .where(Camp.id == camp_id, Camp.user_id == user_id)
        .execution_options(populate_existing=True)
    )
    match = result.one_or_none()
    if match is None:
        raise HTTPException(status_code=404, detail="Lager nicht gefunden.")
    camp, plan, shopping = match
    if plan is None:
        raise HTTPException(status_code=404, detail="Bitte erstelle zuerst einen Menüplan.")

    duration = (camp.end_date - camp.start_date).days + 1
    invalid_entries = (
        await db.scalars(
            select(MenuEntry.id)
            .where(MenuEntry.menu_plan_id == plan.id, ~MenuEntry.day.between(1, duration))
            .order_by(MenuEntry.id)
        )
    ).all()
    if invalid_entries:
        ids = ", ".join(map(str, invalid_entries))
        raise HTTPException(
            status_code=422,
            detail=(
                f"Menüeinträge ausserhalb des Lagerzeitraums: {len(invalid_entries)} (IDs: {ids}). "
                "Korrigiere zuerst die Lagerdaten oder die betroffenen Menüeinträge."
            ),
        )

    # Include the raw inputs (not just the sums), persisted overrides and state in the ETag.
    digest = sha256()

    def include(*values: object) -> None:
        digest.update(json.dumps(values, default=str, separators=(",", ":")).encode())
        digest.update(b"\n")

    include(
        camp.id,
        camp.name,
        camp.location,
        camp.start_date,
        camp.end_date,
        camp.headcount,
        camp.created_at,
        plan.id,
        plan.name,
        plan.created_at,
        plan.updated_at,
    )
    rows = await db.execute(
        select(
            MenuEntry.id,
            MenuEntry.day,
            MenuEntry.meal_type,
            MenuEntry.headcount,
            MenuEntry.created_at,
            Recipe.id,
            Recipe.base_servings,
            Recipe.updated_at,
            RecipeIngredient.id,
            RecipeIngredient.amount,
            RecipeIngredient.unit,
            Ingredient.id.label("ingredient_id"),
            Ingredient.name,
            Ingredient.category,
            Ingredient.unit_default,
            Ingredient.created_at,
        )
        .select_from(MenuEntry)
        .join(Recipe, and_(Recipe.id == MenuEntry.recipe_id, Recipe.user_id == user_id))
        .outerjoin(RecipeIngredient, RecipeIngredient.recipe_id == Recipe.id)
        .outerjoin(
            Ingredient,
            and_(Ingredient.id == RecipeIngredient.ingredient_id, Ingredient.user_id == user_id),
        )
        .where(MenuEntry.menu_plan_id == plan.id)
        .order_by(MenuEntry.id, RecipeIngredient.id)
    )
    ingredients: dict[int, tuple[str, str | None]] = {}

    def quantities() -> Iterator[MealQuantity]:
        for row in rows:
            include(*row)
            if row.ingredient_id is not None:
                ingredients[row.ingredient_id] = row.name, row.category
                yield MealQuantity(
                    row.ingredient_id,
                    row.amount,
                    cast(Unit, row.unit),
                    row.base_servings,
                    row.headcount,
                )

    try:
        totals = aggregate_quantities(quantities())
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    saved: dict[tuple[int, str], ShoppingItem] = {}
    removed_overrides: list[ShoppingItemResponse] = []
    if shopping is not None:
        include(shopping.id, shopping.generated_at, shopping.is_stale)
        persisted = await db.execute(
            select(ShoppingItem, Ingredient.name, Ingredient.category)
            .join(Ingredient, ShoppingItem.ingredient_id == Ingredient.id)
            .where(ShoppingItem.shopping_list_id == shopping.id, Ingredient.user_id == user_id)
            .order_by(ShoppingItem.id)
            .execution_options(populate_existing=True)
        )
        for item, name, category in persisted:
            key = item.ingredient_id, item.unit
            saved[key] = item
            include(
                item.id,
                *key,
                item.amount,
                item.amount_override,
                item.override_revision,
                item.created_at,
                name,
                category,
            )
            if item.amount_override is not None and key not in totals:
                removed_overrides.append(_item_response(item, name, category))

    items = []
    for (ingredient_id, unit), amount in sorted(totals.items()):
        name, category = ingredients[ingredient_id]
        previous = saved.get((ingredient_id, unit))
        items.append(
            ShoppingItemResponse(
                ingredient_id=ingredient_id,
                ingredient_name=name,
                category=category,
                amount=amount,
                unit=unit,
                amount_override=previous.amount_override if previous is not None else None,
            )
        )
    return _Snapshot(
        camp,
        plan.id,
        shopping,
        saved,
        ShoppingListPreviewResponse(
            camp_id=camp.id,
            revision=digest.hexdigest(),
            items=items,
            removed_overrides=removed_overrides,
        ),
    )


async def preview(db: AsyncSession, camp_id: int, user_id: UUID) -> ShoppingListPreviewResponse:
    # A shared owner lock gives all reads the same committed state while allowing other previews.
    await user_service.lock_user(db, user_id, shared=True)
    return (await _snapshot(db, camp_id, user_id)).preview


async def generate(
    db: AsyncSession, camp_id: int, user_id: UUID, data: ShoppingListGenerate
) -> ShoppingListResponse:
    await user_service.lock_user(db, user_id)
    snapshot = await _snapshot(db, camp_id, user_id)
    shopping = snapshot.shopping
    first_without_preview = shopping is None and data.revision is None
    if not first_without_preview and data.revision != snapshot.preview.revision:
        raise HTTPException(
            status_code=409,
            detail="Die Grundlagen der Einkaufsliste wurden geändert. Bitte lade eine neue Vorschau.",
        )
    if snapshot.preview.removed_overrides and not data.confirm_removals:
        raise HTTPException(
            status_code=409,
            detail="Bitte bestätige, dass die entfallenden manuellen Anpassungen verworfen werden.",
        )

    if shopping is None:
        shopping = ShoppingList(menu_plan_id=snapshot.plan_id)
        db.add(shopping)
    shopping.generated_at = func.clock_timestamp()
    shopping.is_stale = False
    await db.flush()
    await db.refresh(shopping, attribute_names=["generated_at"])

    for item in snapshot.preview.items:
        previous = snapshot.saved.pop((item.ingredient_id, item.unit), None)
        if previous is None:
            db.add(
                ShoppingItem(
                    shopping_list_id=shopping.id,
                    ingredient_id=item.ingredient_id,
                    unit=item.unit,
                    amount=item.amount,
                )
            )
        else:
            previous.amount = item.amount
    for removed in snapshot.saved.values():
        await db.delete(removed)

    response = _list_response(shopping, snapshot.camp.id, snapshot.camp.name)
    response.items = snapshot.preview.items
    await db.commit()
    return response


async def update_override(
    db: AsyncSession,
    list_id: int,
    ingredient_id: int,
    unit: str,
    user_id: UUID,
    amount_override: Decimal | None,
) -> ShoppingItemResponse:
    await user_service.lock_user(db, user_id)
    result = await db.execute(
        select(ShoppingItem, Ingredient.name, Ingredient.category)
        .join(Ingredient, ShoppingItem.ingredient_id == Ingredient.id)
        .join(ShoppingList, ShoppingItem.shopping_list_id == ShoppingList.id)
        .join(MenuPlan, ShoppingList.menu_plan_id == MenuPlan.id)
        .join(Camp, MenuPlan.camp_id == Camp.id)
        .where(
            Camp.user_id == user_id,
            Ingredient.user_id == user_id,
            ShoppingItem.shopping_list_id == list_id,
            ShoppingItem.ingredient_id == ingredient_id,
            ShoppingItem.unit == unit,
        )
        .execution_options(populate_existing=True)
    )
    match = result.one_or_none()
    if match is None:
        raise HTTPException(status_code=404, detail="Position nicht gefunden.")
    item, name, category = match
    if item.amount_override != amount_override:
        item.amount_override = amount_override
        item.override_revision += 1
    response = _item_response(item, name, category)
    await db.commit()
    return response
