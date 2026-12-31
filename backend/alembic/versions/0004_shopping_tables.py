"""Persist shopping lists and items.

Revision ID: 0004
Revises: 0003
"""

import sqlalchemy as sa

from alembic import op

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "shopping_lists",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column(
            "menu_plan_id",
            sa.Integer,
            sa.ForeignKey("menu_plans.id", ondelete="CASCADE"),
            nullable=False,
            unique=True,
        ),
        sa.Column(
            "generated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column("is_stale", sa.Boolean, nullable=False, server_default=sa.false()),
    )
    op.create_table(
        "shopping_items",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column(
            "shopping_list_id",
            sa.Integer,
            sa.ForeignKey("shopping_lists.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "ingredient_id",
            sa.Integer,
            sa.ForeignKey("ingredients.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("amount", sa.Numeric(10, 3), nullable=False),
        sa.Column("unit", sa.String(20), nullable=False),
        sa.Column("amount_override", sa.Numeric(10, 3), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.CheckConstraint("amount > 0"),
        sa.CheckConstraint("amount_override >= 0"),
        sa.CheckConstraint("unit IN ('g', 'ml', 'Stk', 'Dose', 'Bund', 'Prise', 'Pkg')"),
        sa.UniqueConstraint(
            "shopping_list_id", "ingredient_id", "unit", name="shopping_items_group_unique"
        ),
    )
    op.create_index("ix_shopping_items_shopping_list_id", "shopping_items", ["shopping_list_id"])


def downgrade():
    op.drop_table("shopping_items")
    op.drop_table("shopping_lists")
