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
    entries: list[MenuEntryResponse]


class CampMenuResponse(BaseModel):
    camp: CampResponse
    menu_plan: MenuPlanResponse | None
