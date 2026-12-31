from collections.abc import Sequence
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Camp
from app.schemas.camp import CampCreate
from app.services import user_service


async def get_all(db: AsyncSession, user_id: UUID, limit: int | None = None) -> Sequence[Camp]:
    result = await db.scalars(
        select(Camp)
        .where(Camp.user_id == user_id)
        .order_by(Camp.created_at.desc(), Camp.id.desc())
        .limit(limit)
    )
    return result.all()


async def create(db: AsyncSession, data: CampCreate, user_id: UUID) -> Camp:
    await user_service.ensure_user(db, user_id)
    camp = Camp(**data.model_dump(), user_id=user_id)
    db.add(camp)
    await db.commit()
    await db.refresh(camp)
    return camp
