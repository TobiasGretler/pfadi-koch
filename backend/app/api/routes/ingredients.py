from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import CurrentUser, get_current_user
from app.schemas.common import MAX_INT
from app.schemas.recipe import CatalogIngredientResponse
from app.services import ingredient_service

router = APIRouter(prefix="/ingredients", tags=["ingredients"])


@router.get("", response_model=list[CatalogIngredientResponse])
async def list_ingredients(
    q: str = Query("", max_length=255, pattern=r"^[^\x00]*$"),
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0, le=MAX_INT),
    user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await ingredient_service.search(db, user.id, q, limit, offset)
