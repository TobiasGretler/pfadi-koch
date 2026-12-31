from collections.abc import Sequence
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models import Ingredient, Recipe, RecipeIngredient
from app.schemas.recipe import IngredientReuse, RecipeCreate
from app.services import ingredient_service, user_service


async def get_all(db: AsyncSession, user_id: UUID) -> Sequence[Recipe]:
    result = await db.scalars(
        select(Recipe)
        .where(Recipe.user_id == user_id)
        .options(
            selectinload(Recipe.ingredients).joinedload(
                RecipeIngredient.ingredient.and_(Ingredient.user_id == user_id), innerjoin=True
            )
        )
        .order_by(Recipe.created_at.desc(), Recipe.id.desc())
    )
    return result.all()


async def create(db: AsyncSession, data: RecipeCreate, user_id: UUID) -> Recipe:
    ids = {item.ingredient_id for item in data.ingredients if isinstance(item, IngredientReuse)}
    existing = await ingredient_service.get_for_recipe(db, user_id, ids)
    recipe = Recipe(**data.model_dump(exclude={"ingredients"}), user_id=user_id)
    for item in data.ingredients:
        if isinstance(item, IngredientReuse):
            ingredient = existing[item.ingredient_id]
        else:
            ingredient = Ingredient(
                user_id=user_id, name=item.name, category=item.category, unit_default=item.unit
            )
        recipe.ingredients.append(
            RecipeIngredient(ingredient=ingredient, amount=item.amount, unit=item.unit)
        )

    await user_service.ensure_user(db, user_id)
    db.add(recipe)
    try:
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
    await db.refresh(recipe)
    return recipe
