from uuid import UUID

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import User


async def ensure_user(db: AsyncSession, user_id: UUID) -> None:
    await db.execute(
        insert(User).values(id=user_id).on_conflict_do_nothing(index_elements=[User.id])
    )


async def lock_user(db: AsyncSession, user_id: UUID, *, shared: bool = False) -> None:
    # Serializes related writes across recipes, menus and lists for this owner.
    # NO KEY UPDATE still permits reads and foreign-key KEY SHARE locks.
    await db.scalar(
        select(User.id).where(User.id == user_id).with_for_update(read=shared, key_share=not shared)
    )
