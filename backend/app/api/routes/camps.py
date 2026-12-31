from typing import Annotated

from fastapi import APIRouter, Depends, Path, Query
from pydantic import AwareDatetime
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import CurrentUser, get_current_user
from app.schemas.camp import CampCreate, CampDatesConflictResponse, CampResponse, CampUpdate
from app.schemas.common import MAX_INT
from app.schemas.menu import CampMenuResponse, MenuEntryUpdate, MenuRevisionConflictResponse
from app.schemas.recipe import MealType
from app.services import camp_service, menu_service

router = APIRouter(prefix="/camps", tags=["camps"])

CampID = Annotated[int, Path(gt=0, le=MAX_INT)]
CampDay = Annotated[int, Path(gt=0, le=MAX_INT, description="Lagertag, beginnend bei 1")]
MenuRevision = Annotated[AwareDatetime, Query(description="Zuletzt geladener Stand des Menüplans")]


@router.get("", response_model=list[CampResponse])
async def list_camps(
    limit: Annotated[int | None, Query(gt=0, le=MAX_INT)] = None,
    user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await camp_service.get_all(db, user.id, limit)


@router.post("", response_model=CampResponse, status_code=201)
async def create_camp(
    data: CampCreate,
    user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await camp_service.create(db, data, user.id)


@router.get("/{camp_id}", response_model=CampResponse)
async def get_camp(
    camp_id: CampID,
    user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await camp_service.get_by_id(db, camp_id, user.id)


@router.patch(
    "/{camp_id}",
    response_model=CampResponse,
    responses={409: {"model": CampDatesConflictResponse}},
)
async def update_camp(
    camp_id: CampID,
    data: CampUpdate,
    user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await camp_service.update(db, camp_id, data, user.id)


@router.delete("/{camp_id}", status_code=204)
async def delete_camp(
    camp_id: CampID,
    user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await camp_service.delete(db, camp_id, user.id)


@router.get("/{camp_id}/menu", response_model=CampMenuResponse)
async def get_camp_menu(
    camp_id: CampID,
    user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await menu_service.get_camp_menu(db, camp_id, user.id)


@router.post("/{camp_id}/menu", response_model=CampMenuResponse)
async def create_menu_plan(
    camp_id: CampID,
    user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await menu_service.create_plan(db, camp_id, user.id)


@router.patch(
    "/{camp_id}/menu/entries/{day}/{meal_type}",
    response_model=CampMenuResponse,
    responses={409: {"model": MenuRevisionConflictResponse}},
)
async def assign_menu_entry(
    camp_id: CampID,
    day: CampDay,
    meal_type: MealType,
    data: MenuEntryUpdate,
    expected_updated_at: MenuRevision,
    user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await menu_service.assign_entry(
        db, camp_id, day, meal_type, data, user.id, expected_updated_at
    )


@router.delete(
    "/{camp_id}/menu/entries/{day}/{meal_type}",
    response_model=CampMenuResponse,
    responses={409: {"model": MenuRevisionConflictResponse}},
)
async def remove_menu_entry(
    camp_id: CampID,
    day: CampDay,
    meal_type: MealType,
    expected_updated_at: MenuRevision,
    user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    return await menu_service.remove_entry(
        db, camp_id, day, meal_type, user.id, expected_updated_at
    )
