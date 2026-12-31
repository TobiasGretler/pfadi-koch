"""Persist menu plans and entries.

Revision ID: 0003
Revises: 0002
"""

import sqlalchemy as sa

from alembic import op

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "menu_plans",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column(
            "camp_id",
            sa.Integer,
            sa.ForeignKey("camps.id", ondelete="CASCADE"),
            nullable=False,
            unique=True,
        ),
        sa.Column("name", sa.String(255), nullable=False, server_default="Menüplan"),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
    )
    op.create_table(
        "menu_entries",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column(
            "menu_plan_id",
            sa.Integer,
            sa.ForeignKey("menu_plans.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "recipe_id",
            sa.Integer,
            sa.ForeignKey("recipes.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("day", sa.Integer, nullable=False),
        sa.Column("meal_type", sa.String(20), nullable=False),
        sa.Column("headcount", sa.Integer, nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.CheckConstraint("day >= 1"),
        sa.CheckConstraint("headcount > 0"),
        sa.CheckConstraint("meal_type IN ('breakfast', 'lunch', 'dinner', 'snack_am', 'snack_pm')"),
        sa.UniqueConstraint("menu_plan_id", "day", "meal_type", name="menu_entries_unique"),
    )
    op.create_index("ix_menu_entries_menu_plan_id", "menu_entries", ["menu_plan_id"])


def downgrade():
    op.drop_table("menu_entries")
    op.drop_table("menu_plans")
