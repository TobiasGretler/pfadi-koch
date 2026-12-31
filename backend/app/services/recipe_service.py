from collections.abc import AsyncIterator, Sequence
from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import Select, select
from sqlalchemy import update as sql_update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload, selectinload

from app.models import Ingredient, MenuEntry, Recipe, RecipeIngredient, ShoppingList
from app.schemas.recipe import (
    IngredientCreate,
    IngredientReuse,
    MealType,
    RecipeChangedDetail,
    RecipeCreate,
    RecipeUpdate,
)
from app.services import ingredient_service, user_service

_DELETE_CONFLICT = "Rezept ist einem Menü zugewiesen. Bitte zuerst alle Zuweisungen entfernen."


def _owned_recipes(user_id: UUID) -> Select[tuple[Recipe]]:
    return (
        select(Recipe)
        .where(Recipe.user_id == user_id)
        .options(
            selectinload(Recipe.ingredients).joinedload(
                RecipeIngredient.ingredient.and_(Ingredient.user_id == user_id), innerjoin=True
            )
        )
    )


async def get_all(
    db: AsyncSession, user_id: UUID, *, q: str = "", meal_type: MealType | None = None
) -> Sequence[Recipe]:
    query = _owned_recipes(user_id)
    if term := q.strip():
        query = query.where(Recipe.title.icontains(term, autoescape=True))
    if meal_type is not None:
        query = query.where(Recipe.meal_type == meal_type)
    result = await db.scalars(query.order_by(Recipe.created_at.desc(), Recipe.id.desc()))
    return result.all()


async def get_by_id(db: AsyncSession, recipe_id: int, user_id: UUID) -> Recipe:
    result = await db.execute(
        select(Recipe)
        .where(Recipe.user_id == user_id, Recipe.id == recipe_id)
        .options(
            joinedload(Recipe.ingredients).joinedload(
                RecipeIngredient.ingredient.and_(Ingredient.user_id == user_id), innerjoin=True
            )
        )
        .execution_options(populate_existing=True)
    )
    recipe = result.unique().scalar_one_or_none()
    if recipe is None:
        raise HTTPException(status_code=404, detail="Rezept nicht gefunden")
    return recipe


async def _ingredient_links(
    db: AsyncSession, user_id: UUID, items: list[IngredientCreate | IngredientReuse]
) -> list[RecipeIngredient]:
    ids = {item.ingredient_id for item in items if isinstance(item, IngredientReuse)}
    existing = await ingredient_service.get_for_recipe(db, user_id, ids)
    links = []
    for item in items:
        if isinstance(item, IngredientReuse):
            ingredient = existing[item.ingredient_id]
        else:
            ingredient = Ingredient(
                user_id=user_id, name=item.name, category=item.category, unit_default=item.unit
            )
        links.append(RecipeIngredient(ingredient=ingredient, amount=item.amount, unit=item.unit))
    return links


def _same_ingredients(
    current: list[RecipeIngredient], items: list[IngredientCreate | IngredientReuse]
) -> bool:
    return len(current) == len(items) and all(
        isinstance(item, IngredientReuse)
        and link.ingredient_id == item.ingredient_id
        and link.unit == item.unit
        and link.amount == item.amount
        for link, item in zip(current, items, strict=True)
    )


@asynccontextmanager
async def _save_recipe(db: AsyncSession, recipe: Recipe) -> AsyncIterator[None]:
    try:
        yield
        await db.flush()
        # Load the final representation while this transaction still owns the write lock.
        await db.refresh(recipe)
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        constraint = getattr(exc.orig.__cause__, "constraint_name", None)
        if constraint == "ingredients_name_unique":
            raise HTTPException(
                status_code=409,
                detail="Die Zutat existiert bereits. Bitte aus dem Katalog auswählen.",
            ) from exc
        if constraint == "recipe_ingredients_unique":
            raise HTTPException(
                status_code=422, detail="Eine Zutat darf pro Einheit nur einmal vorkommen"
            ) from exc
        raise


async def create(db: AsyncSession, data: RecipeCreate, user_id: UUID) -> Recipe:
    recipe = Recipe(**data.model_dump(exclude={"ingredients"}), user_id=user_id)
    recipe.ingredients = await _ingredient_links(db, user_id, data.ingredients)
    await user_service.ensure_user(db, user_id)
    async with _save_recipe(db, recipe):
        db.add(recipe)
    return recipe


async def update(
    db: AsyncSession,
    recipe_id: int,
    data: RecipeUpdate,
    user_id: UUID,
    *,
    expected_updated_at: datetime,
) -> Recipe:
    await user_service.lock_user(db, user_id)
    recipe = await get_by_id(db, recipe_id, user_id)
    if recipe.updated_at != expected_updated_at:
        conflict = RecipeChangedDetail(
            code="recipe_changed", message="Dieses Rezept wurde seit dem Öffnen geändert."
        )
        raise HTTPException(status_code=409, detail=conflict.model_dump())

    fields = data.model_dump(exclude_unset=True, exclude={"ingredients"})
    changes = {field: value for field, value in fields.items() if value != getattr(recipe, field)}
    items = data.ingredients
    if items is not None and _same_ingredients(recipe.ingredients, items):
        items = None
    if not changes and items is None:
        return recipe

    async with _save_recipe(db, recipe):
        if items is not None:
            links = await _ingredient_links(db, user_id, items)
            recipe.ingredients.clear()
            # A reused ingredient/unit pair must be removed before it can be inserted again.
            await db.flush()
            recipe.ingredients.extend(links)
        for field, value in changes.items():
            setattr(recipe, field, value)
        recipe.updated_at = max(datetime.now(UTC), recipe.updated_at + timedelta(microseconds=1))
        await db.execute(
            sql_update(ShoppingList)
            .where(
                ShoppingList.is_stale.is_(False),
                ShoppingList.menu_plan_id.in_(
                    select(MenuEntry.menu_plan_id).where(MenuEntry.recipe_id == recipe_id)
                ),
            )
            .values(is_stale=True)
        )
    return recipe


async def delete(db: AsyncSession, recipe_id: int, user_id: UUID) -> None:
    await user_service.lock_user(db, user_id)
    recipe = await get_by_id(db, recipe_id, user_id)
    assigned = await db.scalar(
        select(MenuEntry.id).where(MenuEntry.recipe_id == recipe_id).limit(1)
    )
    if assigned is not None:
        raise HTTPException(status_code=409, detail=_DELETE_CONFLICT)
    await db.delete(recipe)
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        if getattr(exc.orig.__cause__, "constraint_name", None) == "menu_entries_recipe_id_fkey":
            raise HTTPException(status_code=409, detail=_DELETE_CONFLICT) from exc
        raise
