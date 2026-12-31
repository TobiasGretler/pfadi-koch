from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict

from app.schemas.camp import CampResponse
from app.schemas.common import PositiveInt32
from app.schemas.recipe import MealType


class MenuEntryUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    recipe_id: PositiveInt32
    headcount: PositiveInt32


class MenuEntryResponse(BaseModel):
    id: int
    recipe_id: int
    recipe_title: str
    day: int
    meal_type: MealType
    headcount: int


class MenuPlanResponse(BaseModel):
    id: int
    name: str
    updated_at: datetime
    entries: list[MenuEntryResponse]


class CampMenuResponse(BaseModel):
    camp: CampResponse
    menu_plan: MenuPlanResponse | None


class MenuRevisionConflictDetail(BaseModel):
    code: Literal["menu_revision_conflict"]
    message: str


class MenuRevisionConflictResponse(BaseModel):
    detail: MenuRevisionConflictDetail
