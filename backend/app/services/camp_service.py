from collections.abc import Sequence
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy import update as update_row
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Camp, MenuEntry, MenuPlan
from app.schemas.camp import INVALID_CAMP_DATES, CampCreate, CampDatesConflictDetail, CampUpdate
from app.services import user_service


async def get_all(db: AsyncSession, user_id: UUID, limit: int | None = None) -> Sequence[Camp]:
    result = await db.scalars(
        select(Camp)
        .where(Camp.user_id == user_id)
        .order_by(Camp.created_at.desc(), Camp.id.desc())
        .limit(limit)
    )
    return result.all()


async def get_by_id(db: AsyncSession, camp_id: int, user_id: UUID) -> Camp:
    camp = await db.scalar(select(Camp).where(Camp.id == camp_id, Camp.user_id == user_id))
    if camp is None:
        raise HTTPException(status_code=404, detail="Lager nicht gefunden")
    return camp


async def create(db: AsyncSession, data: CampCreate, user_id: UUID) -> Camp:
    await user_service.ensure_user(db, user_id)
    camp = Camp(**data.model_dump(), user_id=user_id)
    db.add(camp)
    await db.flush()
    await db.commit()
    return camp


async def update(db: AsyncSession, camp_id: int, data: CampUpdate, user_id: UUID) -> Camp:
    await user_service.lock_user(db, user_id)
    camp = await get_by_id(db, camp_id, user_id)
    changes = data.model_dump(exclude_unset=True)
    start_date = changes.get("start_date", camp.start_date)
    end_date = changes.get("end_date", camp.end_date)
    if end_date < start_date:
        raise HTTPException(status_code=422, detail=INVALID_CAMP_DATES)
    duration = (end_date - start_date).days + 1
    if duration < (camp.end_date - camp.start_date).days + 1:
        orphaned = (
            select(MenuEntry.id)
            .join(MenuPlan, MenuPlan.id == MenuEntry.menu_plan_id)
            .where(MenuPlan.camp_id == camp.id, MenuEntry.day > duration)
        )
        if await db.scalar(select(orphaned.exists())):
            conflict = CampDatesConflictDetail(
                code="camp_dates_conflict",
                message="Der neue Lagerzeitraum ist zu kurz für bestehende Zuweisungen. "
                "Entferne zuerst die Mahlzeiten ausserhalb des neuen Zeitraums.",
            )
            raise HTTPException(status_code=409, detail=conflict.model_dump())

    if start_date != camp.start_date or end_date != camp.end_date:
        await db.execute(
            update_row(MenuPlan)
            .where(MenuPlan.camp_id == camp.id)
            .values(updated_at=func.clock_timestamp())
        )

    for name, value in changes.items():
        setattr(camp, name, value)
    await db.commit()
    return camp


async def delete(db: AsyncSession, camp_id: int, user_id: UUID) -> None:
    await user_service.lock_user(db, user_id)
    camp = await get_by_id(db, camp_id, user_id)
    await db.delete(camp)
    await db.commit()
