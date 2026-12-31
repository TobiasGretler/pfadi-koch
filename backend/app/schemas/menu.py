from pydantic import BaseModel

from app.schemas.camp import CampResponse
from app.schemas.recipe import MealType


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
