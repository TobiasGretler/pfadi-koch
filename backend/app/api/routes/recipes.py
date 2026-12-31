from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query, Response
from pydantic import AwareDatetime
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import CurrentUser, get_current_user
from app.schemas.common import MAX_INT, Text
from app.schemas.recipe import (
    MealType,
    RecipeCreate,
    RecipeResponse,
    RecipeUpdate,
    RecipeUpdateConflictResponse,
)
from app.services import recipe_service

router = APIRouter(prefix="/recipes", tags=["recipes"])
_RecipeId = Annotated[int, Path(gt=0, le=MAX_INT)]


@router.get("", response_model=list[RecipeResponse])
async def list_recipes(
    q: Annotated[Text, Query(max_length=255)] = "",
    meal_type: MealType | None = None,
    user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await recipe_service.get_all(db, user.id, q=q, meal_type=meal_type)


@router.get("/{id}", response_model=RecipeResponse)
async def get_recipe(
    id: _RecipeId,
    user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await recipe_service.get_by_id(db, id, user.id)


@router.post("", response_model=RecipeResponse, status_code=201)
async def create_recipe(
    data: RecipeCreate,
    user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await recipe_service.create(db, data, user.id)


@router.patch(
    "/{id}",
    response_model=RecipeResponse,
    responses={409: {"model": RecipeUpdateConflictResponse}},
)
async def update_recipe(
    id: _RecipeId,
    data: RecipeUpdate,
    expected_updated_at: Annotated[AwareDatetime, Query()],
    user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await recipe_service.update(
        db, id, data, user.id, expected_updated_at=expected_updated_at
    )


@router.delete("/{id}", status_code=204, response_class=Response)
async def delete_recipe(
    id: _RecipeId,
    user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    await recipe_service.delete(db, id, user.id)
