from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import CurrentUser, get_current_user
from app.schemas.camp import CampCreate, CampResponse
from app.schemas.common import MAX_INT
from app.schemas.menu import CampMenuResponse
from app.services import camp_service, menu_service

router = APIRouter(prefix="/camps", tags=["camps"])


@router.get("", response_model=list[CampResponse])
async def list_camps(
    limit: Annotated[int | None, Query(gt=0, le=MAX_INT)] = None,
    user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await camp_service.get_all(db, user.id, limit)


@router.get("/{camp_id}/menu", response_model=CampMenuResponse)
async def get_camp_menu(
    camp_id: Annotated[int, Path(gt=0, le=MAX_INT)],
    user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await menu_service.get_camp_menu(db, camp_id, user.id)


@router.post("", response_model=CampResponse, status_code=201)
async def create_camp(
    data: CampCreate,
    user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await camp_service.create(db, data, user.id)
