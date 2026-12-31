from datetime import date, datetime
from decimal import Decimal
from uuid import UUID

from sqlalchemy import (
    JSON,
    BigInteger,
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    Uuid,
    false,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base

_UNITS = "('g', 'kg', 'ml', 'dl', 'l', 'EL', 'TL', 'Stk', 'Dose', 'Bund', 'Prise', 'Pkg')"


class User(Base):
    __tablename__ = "users"

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Camp(Base):
    __tablename__ = "camps"
    __table_args__ = (
        CheckConstraint("headcount > 0"),
        CheckConstraint("end_date >= start_date"),
        CheckConstraint(r"name ~ '\S'", name="camps_name_nonblank"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(255))
    location: Mapped[str | None] = mapped_column(String(255))
    start_date: Mapped[date] = mapped_column(Date)
    end_date: Mapped[date] = mapped_column(Date)
    headcount: Mapped[int]
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Recipe(Base):
    __tablename__ = "recipes"
    __table_args__ = (
        CheckConstraint("base_servings > 0"),
        CheckConstraint(r"title ~ '\S'", name="recipes_title_nonblank"),
        CheckConstraint(
            "meal_type IN ('breakfast', 'lunch', 'dinner', 'snack_am', 'snack_pm')",
            name="recipes_meal_type_valid",
        ),
        CheckConstraint(
            """json_typeof(allergens) = 'array' AND allergens::jsonb <@ '["gluten","lactose","nuts","egg"]'::jsonb""",
            name="recipes_allergens_valid",
        ),
        CheckConstraint(
            """json_typeof(dietary_labels) = 'array' AND dietary_labels::jsonb <@ '["vegan","vegetarian"]'::jsonb""",
            name="recipes_dietary_labels_valid",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(255))
    description: Mapped[str | None] = mapped_column(Text)
    instructions: Mapped[str | None] = mapped_column(Text)
    base_servings: Mapped[int]
    meal_type: Mapped[str] = mapped_column(String(20))
    allergens: Mapped[list[str]] = mapped_column(JSON, default=list)
    dietary_labels: Mapped[list[str]] = mapped_column(JSON, default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
    ingredients: Mapped[list["RecipeIngredient"]] = relationship(
        cascade="all, delete-orphan", lazy="selectin", order_by="RecipeIngredient.id"
    )


class Ingredient(Base):
    __tablename__ = "ingredients"
    __table_args__ = (
        CheckConstraint(r"name ~ '\S'", name="ingredients_name_nonblank"),
        CheckConstraint(f"unit_default IN {_UNITS}", name="ingredients_unit_default_valid"),
        UniqueConstraint("user_id", "name", name="ingredients_name_unique"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(255))
    category: Mapped[str | None] = mapped_column(String(100))
    unit_default: Mapped[str] = mapped_column(String(20))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    # Restore only unchanged migration-generated names on downgrade.
    _legacy_name: Mapped[str | None] = mapped_column(String(255), deferred=True)
    _assigned_name: Mapped[str | None] = mapped_column(String(255), deferred=True)


class RecipeIngredient(Base):
    __tablename__ = "recipe_ingredients"
    __table_args__ = (
        CheckConstraint("amount > 0"),
        CheckConstraint(f"unit IN {_UNITS}", name="recipe_ingredients_unit_valid"),
        UniqueConstraint("recipe_id", "ingredient_id", "unit", name="recipe_ingredients_unique"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    recipe_id: Mapped[int] = mapped_column(ForeignKey("recipes.id", ondelete="CASCADE"), index=True)
    ingredient_id: Mapped[int] = mapped_column(ForeignKey("ingredients.id", ondelete="RESTRICT"))
    amount: Mapped[Decimal] = mapped_column(Numeric(10, 3))
    unit: Mapped[str] = mapped_column(String(20))
    ingredient: Mapped[Ingredient] = relationship(lazy="joined", cascade="save-update")

    @property
    def name(self) -> str:
        return self.ingredient.name

    @property
    def category(self) -> str | None:
        return self.ingredient.category


class MenuPlan(Base):
    __tablename__ = "menu_plans"
    __table_args__ = (CheckConstraint(r"name ~ '\S'", name="menu_plans_name_nonblank"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    camp_id: Mapped[int] = mapped_column(ForeignKey("camps.id", ondelete="CASCADE"), unique=True)
    name: Mapped[str] = mapped_column(String(255), server_default="Menüplan")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class ShoppingList(Base):
    __tablename__ = "shopping_lists"

    id: Mapped[int] = mapped_column(primary_key=True)
    menu_plan_id: Mapped[int] = mapped_column(
        ForeignKey("menu_plans.id", ondelete="CASCADE"), unique=True
    )
    generated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    is_stale: Mapped[bool] = mapped_column(Boolean, server_default=false())


class ShoppingItem(Base):
    __tablename__ = "shopping_items"
    __table_args__ = (
        CheckConstraint("amount > 0"),
        CheckConstraint("amount_override >= 0"),
        CheckConstraint("unit IN ('g', 'ml', 'Stk', 'Dose', 'Bund', 'Prise', 'Pkg')"),
        UniqueConstraint(
            "shopping_list_id", "ingredient_id", "unit", name="shopping_items_group_unique"
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    shopping_list_id: Mapped[int] = mapped_column(
        ForeignKey("shopping_lists.id", ondelete="CASCADE"), index=True
    )
    ingredient_id: Mapped[int] = mapped_column(ForeignKey("ingredients.id", ondelete="RESTRICT"))
    amount: Mapped[Decimal] = mapped_column(Numeric(44, 13))
    unit: Mapped[str] = mapped_column(String(20))
    amount_override: Mapped[Decimal | None] = mapped_column(Numeric(44, 13))
    override_revision: Mapped[int] = mapped_column(BigInteger, server_default=text("0"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class MenuEntry(Base):
    __tablename__ = "menu_entries"
    __table_args__ = (
        CheckConstraint("day >= 1"),
        CheckConstraint("headcount > 0"),
        CheckConstraint("meal_type IN ('breakfast', 'lunch', 'dinner', 'snack_am', 'snack_pm')"),
        UniqueConstraint("menu_plan_id", "day", "meal_type", name="menu_entries_unique"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    menu_plan_id: Mapped[int] = mapped_column(
        ForeignKey("menu_plans.id", ondelete="CASCADE"), index=True
    )
    recipe_id: Mapped[int] = mapped_column(ForeignKey("recipes.id", ondelete="RESTRICT"))
    day: Mapped[int]
    meal_type: Mapped[str] = mapped_column(String(20))
    headcount: Mapped[int]
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
