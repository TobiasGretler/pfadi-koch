from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import CurrentUser, get_current_user
from app.schemas.shopping_list import ShoppingListResponse
from app.services import shopping_list_service

router = APIRouter(prefix="/shopping-lists", tags=["shopping-lists"])


@router.get("", response_model=list[ShoppingListResponse])
async def list_shopping_lists(
    user: CurrentUser = Depends(get_current_user), db: AsyncSession = Depends(get_db)
):
    return await shopping_list_service.get_all(db, user.id)
