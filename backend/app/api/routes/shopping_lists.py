from typing import Annotated

from fastapi import APIRouter, Body, Depends, Path
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import CurrentUser, get_current_user
from app.schemas.common import MAX_INT
from app.schemas.shopping_list import (
    ShoppingItemResponse,
    ShoppingItemUpdate,
    ShoppingListGenerate,
    ShoppingListPreviewResponse,
    ShoppingListResponse,
)
from app.services import shopping_list_service

router = APIRouter(prefix="/shopping-lists", tags=["shopping-lists"])

_ResourceId = Annotated[int, Path(gt=0, le=MAX_INT)]


@router.get("", response_model=list[ShoppingListResponse])
async def list_shopping_lists(
    user: CurrentUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)
):
    return await shopping_list_service.get_all(db, user.id)


@router.get("/camps/{camp_id}/preview", response_model=ShoppingListPreviewResponse)
async def preview_shopping_list(
    camp_id: _ResourceId,
    user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await shopping_list_service.preview(db, camp_id, user.id)


@router.post("/camps/{camp_id}/generate", response_model=ShoppingListResponse)
async def generate_shopping_list(
    camp_id: _ResourceId,
    data: ShoppingListGenerate = Body(default_factory=ShoppingListGenerate),
    user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await shopping_list_service.generate(db, camp_id, user.id, data)


@router.patch("/{list_id}/items/{ingredient_id}/{unit}", response_model=ShoppingItemResponse)
async def update_shopping_item(
    list_id: _ResourceId,
    ingredient_id: _ResourceId,
    unit: str,
    data: ShoppingItemUpdate,
    user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await shopping_list_service.update_override(
        db, list_id, ingredient_id, unit, user.id, data.amount_override
    )
