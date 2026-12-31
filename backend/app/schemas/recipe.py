from datetime import datetime
from decimal import Decimal
from typing import Annotated, Literal
from uuid import UUID

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    field_validator,
)
from pydantic.json_schema import SkipJsonSchema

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


def _distinct_ingredients(
    ingredients: list[IngredientCreate | IngredientReuse],
) -> list[IngredientCreate | IngredientReuse]:
    seen: set[tuple[str | int, Unit]] = set()
    for item in ingredients:
        key = (item.ingredient_id if isinstance(item, IngredientReuse) else item.name, item.unit)
        if key in seen:
            raise ValueError("Eine Zutat darf pro Einheit nur einmal vorkommen")
        seen.add(key)
    return ingredients


_RecipeIngredients = Annotated[
    list[IngredientCreate | IngredientReuse],
    Field(min_length=1),
    AfterValidator(_distinct_ingredients),
]


class RecipeCreate(_RecipeBase):
    ingredients: _RecipeIngredients


class RecipeUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    title: Name | SkipJsonSchema[None] = None
    description: Text | None = None
    instructions: Text | None = None
    base_servings: PositiveInt32 | SkipJsonSchema[None] = None
    meal_type: MealType | SkipJsonSchema[None] = None
    allergens: list[Allergen] | SkipJsonSchema[None] = None
    dietary_labels: list[DietaryLabel] | SkipJsonSchema[None] = None
    ingredients: _RecipeIngredients | SkipJsonSchema[None] = None

    @field_validator(
        "title", "base_servings", "meal_type", "allergens", "dietary_labels", "ingredients"
    )
    @classmethod
    def _reject_explicit_null(cls, value):
        if value is None:
            raise ValueError("Dieses Feld darf nicht null sein")
        return value


class RecipeChangedDetail(BaseModel):
    code: Literal["recipe_changed"]
    message: str


class RecipeUpdateConflictResponse(BaseModel):
    detail: RecipeChangedDetail | str


class RecipeResponse(_RecipeBase):
    model_config = ConfigDict(from_attributes=True)
    id: int
    user_id: UUID
    created_at: datetime
    updated_at: datetime
    ingredients: list[IngredientResponse]
