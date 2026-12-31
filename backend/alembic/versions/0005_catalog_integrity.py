"""Backfill owners, protect application tables and enforce catalogue integrity."""

import sqlalchemy as sa

from alembic import op

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None

_OWNED = ("camps", "recipes", "ingredients")
_TABLES = (
    "users",
    *_OWNED,
    "recipe_ingredients",
    "menu_plans",
    "menu_entries",
    "shopping_lists",
    "shopping_items",
)
_UNITS = "('g', 'kg', 'ml', 'dl', 'l', 'EL', 'TL', 'Stk', 'Dose', 'Bund', 'Prise', 'Pkg')"
_CHECKS = (
    ("camps", "name_nonblank", r"name ~ '\S'"),
    ("menu_plans", "name_nonblank", r"name ~ '\S'"),
    ("ingredients", "name_nonblank", r"name ~ '\S'"),
    ("recipes", "title_nonblank", r"title ~ '\S'"),
    ("ingredients", "unit_default_valid", f"unit_default IN {_UNITS}"),
    ("recipe_ingredients", "unit_valid", f"unit IN {_UNITS}"),
    (
        "recipes",
        "meal_type_valid",
        "meal_type IN ('breakfast', 'lunch', 'dinner', 'snack_am', 'snack_pm')",
    ),
    (
        "recipes",
        "allergens_valid",
        """json_typeof(allergens) = 'array' AND allergens::jsonb <@ '["gluten","lactose","nuts","egg"]'::jsonb""",
    ),
    (
        "recipes",
        "dietary_labels_valid",
        """json_typeof(dietary_labels) = 'array' AND dietary_labels::jsonb <@ '["vegan","vegetarian"]'::jsonb""",
    ),
)


def _preflight():
    # Run inside PostgreSQL so generated offline migration SQL has the same guard.
    # Owners are backfilled from every non-null user_id, and duplicate catalogue
    # names have a reversible mapping below. All other conflicts require a decision.
    checks = [
        f"SELECT '{table}.{suffix}' AS problem, id FROM {table} WHERE NOT ({expression})"
        for table, suffix, expression in _CHECKS
    ]
    checks.append("""
        SELECT 'recipe_ingredients.recipe_ingredients_unique', id
        FROM (
            SELECT id, count(*) OVER (PARTITION BY recipe_id, ingredient_id, unit) AS occurrences
            FROM recipe_ingredients
        ) lines WHERE occurrences > 1
    """)
    op.execute(f"""
        DO $$
        DECLARE
            problems text;
        BEGIN
            SELECT string_agg(problem || ' IDs: ' || ids, '; ' ORDER BY problem)
            INTO problems
            FROM (
                SELECT problem, string_agg(id::text, ', ' ORDER BY id) AS ids
                FROM ({" UNION ALL ".join(checks)}) violations
                GROUP BY problem
            ) grouped;
            IF problems IS NOT NULL THEN
                RAISE EXCEPTION 'Migration 0005: Daten in 0004 korrigieren und erneut migrieren: %', problems;
            END IF;
        END;
        $$
    """)


def upgrade():
    op.execute(
        "LOCK TABLE camps, menu_plans, recipes, ingredients, recipe_ingredients IN SHARE ROW EXCLUSIVE MODE"
    )
    _preflight()
    op.create_table(
        "users",
        sa.Column("id", sa.Uuid, primary_key=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
    )
    op.execute("""
        INSERT INTO users (id)
        SELECT user_id FROM camps UNION SELECT user_id FROM recipes UNION SELECT user_id FROM ingredients
    """)
    for table in _OWNED:
        op.create_foreign_key(
            f"{table}_user_id_fkey", table, "users", ["user_id"], ["id"], ondelete="CASCADE"
        )

    # Finish each dependent cascade before the next parent is removed. Direct
    # recipe and ingredient deletes still encounter the original RESTRICT FKs.
    op.execute("""
        CREATE FUNCTION delete_user_dependents() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
            DELETE FROM camps WHERE user_id = OLD.id;
            DELETE FROM recipes WHERE user_id = OLD.id;
            RETURN OLD;
        END;
        $$
    """)
    op.execute("""
        CREATE TRIGGER delete_user_dependents BEFORE DELETE ON users
        FOR EACH ROW EXECUTE FUNCTION delete_user_dependents()
    """)
    op.add_column(
        "ingredients",
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
    )
    op.add_column("ingredients", sa.Column("_legacy_name", sa.String(255)))
    op.add_column("ingredients", sa.Column("_assigned_name", sa.String(255)))
    # Keep the lowest ID for each spelling. Reserve both real catalogue names
    # and previously generated ones, including collisions after truncation.
    op.execute("""
        DO $$
        DECLARE
            item record;
            suffix text;
            candidate text;
        BEGIN
            FOR item IN
                SELECT * FROM (
                    SELECT id, user_id, name, row_number() OVER (PARTITION BY user_id, name ORDER BY id) AS n
                    FROM ingredients
                ) ranked WHERE n > 1 ORDER BY id
            LOOP
                LOOP
                    suffix := ' (#' || item.n || ')';
                    candidate := left(item.name, 255 - length(suffix)) || suffix;
                    EXIT WHEN NOT EXISTS (SELECT FROM ingredients WHERE user_id = item.user_id AND name = candidate);
                    item.n := item.n + 1;
                END LOOP;
                UPDATE ingredients SET _legacy_name = name, _assigned_name = candidate, name = candidate WHERE id = item.id;
            END LOOP;
        END;
        $$
    """)
    op.create_unique_constraint("ingredients_name_unique", "ingredients", ["user_id", "name"])
    op.create_unique_constraint(
        "recipe_ingredients_unique", "recipe_ingredients", ["recipe_id", "ingredient_id", "unit"]
    )
    for table, suffix, expression in _CHECKS:
        op.create_check_constraint(f"{table}_{suffix}", table, expression)
    for table in _TABLES:
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")


def downgrade():
    for table in _TABLES:
        op.execute(f"ALTER TABLE {table} DISABLE ROW LEVEL SECURITY")
    for table, suffix, _ in _CHECKS:
        op.drop_constraint(f"{table}_{suffix}", table, type_="check")
    op.drop_constraint("recipe_ingredients_unique", "recipe_ingredients", type_="unique")
    op.drop_constraint("ingredients_name_unique", "ingredients", type_="unique")
    op.execute("UPDATE ingredients SET name = _legacy_name WHERE name = _assigned_name")
    for column in ("_assigned_name", "_legacy_name", "created_at"):
        op.drop_column("ingredients", column)
    op.execute("DROP TRIGGER delete_user_dependents ON users")
    op.execute("DROP FUNCTION delete_user_dependents()")
    for table in _OWNED:
        op.drop_constraint(f"{table}_user_id_fkey", table, type_="foreignkey")
    op.drop_table("users")
