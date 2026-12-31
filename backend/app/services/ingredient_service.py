from collections.abc import Sequence
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Ingredient


async def search(
    db: AsyncSession, user_id: UUID, q: str, limit: int, offset: int
) -> Sequence[Ingredient]:
    query = select(Ingredient).where(Ingredient.user_id == user_id)
    if term := q.strip():
        query = query.where(Ingredient.name.icontains(term, autoescape=True))
    result = await db.scalars(
        query.order_by(Ingredient.name, Ingredient.id).offset(offset).limit(limit)
    )
    return result.all()


async def get_for_recipe(db: AsyncSession, user_id: UUID, ids: set[int]) -> dict[int, Ingredient]:
    if not ids:
        return {}
    rows = await db.scalars(
        select(Ingredient)
        .where(Ingredient.user_id == user_id, Ingredient.id.in_(ids))
        .with_for_update(read=True)
    )
    ingredients = {ingredient.id: ingredient for ingredient in rows}
    if len(ingredients) != len(ids):
        raise HTTPException(status_code=404, detail="Zutat nicht gefunden")
    return ingredients
