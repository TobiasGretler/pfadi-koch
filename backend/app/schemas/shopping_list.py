from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field, field_serializer


class ShoppingItemResponse(BaseModel):
    ingredient_id: int
    ingredient_name: str
    category: str | None
    amount: Decimal
    unit: str
    amount_override: Decimal | None

    @field_serializer("amount", "amount_override", when_used="json-unless-none")
    def quantity(self, value: Decimal) -> str:
        # Keep the full Decimal value without exposing the database scale.
        if value.is_zero():
            return "0"
        whole, _, fraction = format(value, "f").partition(".")
        fraction = fraction.rstrip("0")
        return f"{whole}.{fraction}" if fraction else whole


class ShoppingListResponse(BaseModel):
    id: int
    camp_id: int
    camp_name: str
    generated_at: datetime
    is_stale: bool
    items: list[ShoppingItemResponse]


class ShoppingListPreviewResponse(BaseModel):
    camp_id: int
    revision: str
    items: list[ShoppingItemResponse]
    removed_overrides: list[ShoppingItemResponse]


class ShoppingListGenerate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    revision: str | None = None
    confirm_removals: bool = Field(default=False, strict=True)


class ShoppingItemUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    amount_override: Decimal | None = Field(ge=0, max_digits=44, decimal_places=13)
