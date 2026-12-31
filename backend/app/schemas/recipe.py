from datetime import datetime
from decimal import Decimal
from typing import Annotated, Literal, Self
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from app.schemas.common import Name, PositiveInt32, Text

Unit = Literal["g", "kg", "ml", "dl", "l", "EL", "TL", "Stk", "Dose", "Bund", "Prise", "Pkg"]
MealType = Literal["breakfast", "snack_am", "lunch", "snack_pm", "dinner"]
Allergen = Literal["gluten", "lactose", "nuts", "egg"]
DietaryLabel = Literal["vegan", "vegetarian"]


class _IngredientAmount(BaseModel):
    model_config = ConfigDict(extra="forbid")
    amount: Decimal = Field(gt=0, le=Decimal("9999999.999"), max_digits=10, decimal_places=3)
    unit: Unit


class IngredientCreate(_IngredientAmount):
    name: Name
    category: Annotated[Text, StringConstraints(strip_whitespace=True, max_length=100)] | None = (
        None
    )


class IngredientReuse(_IngredientAmount):
    ingredient_id: PositiveInt32


class CatalogIngredientResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    category: str | None
    unit_default: Unit


class IngredientResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    ingredient_id: int
    name: str
    category: str | None
    amount: Decimal
    unit: Unit


class _RecipeBase(BaseModel):
    title: Name
    description: Text | None = None
    instructions: Text | None = None
    base_servings: PositiveInt32
    meal_type: MealType
    allergens: list[Allergen] = Field(default_factory=list)
    dietary_labels: list[DietaryLabel] = Field(default_factory=list)


class RecipeCreate(_RecipeBase):
    ingredients: list[IngredientCreate | IngredientReuse] = Field(min_length=1)

    @model_validator(mode="after")
    def distinct_ingredients(self) -> Self:
        seen: set[tuple[str | int, Unit]] = set()
        for item in self.ingredients:
            key = (
                item.ingredient_id if isinstance(item, IngredientReuse) else item.name,
                item.unit,
            )
            if key in seen:
                raise ValueError("Eine Zutat darf pro Einheit nur einmal vorkommen")
            seen.add(key)
        return self


class RecipeResponse(_RecipeBase):
    model_config = ConfigDict(from_attributes=True)
    id: int
    user_id: UUID
    created_at: datetime
    updated_at: datetime
    ingredients: list[IngredientResponse]
