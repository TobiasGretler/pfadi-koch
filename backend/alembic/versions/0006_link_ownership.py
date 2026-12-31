"""Keep catalogue, menu and shopping links within one account."""

from alembic import op

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None

_IMMUTABLE = {
    "camps": "user_id",
    "recipes": "user_id",
    "ingredients": "user_id",
    "menu_plans": "camp_id",
    "shopping_lists": "menu_plan_id",
}
_LINKS = {
    "recipe_ingredients": ("recipe_id", "ingredient_id", "recipes parent", "ingredients"),
    "menu_entries": (
        "menu_plan_id",
        "recipe_id",
        "menu_plans parent JOIN camps ON camps.id = parent.camp_id",
        "recipes",
    ),
    "shopping_items": (
        "shopping_list_id",
        "ingredient_id",
        "shopping_lists parent JOIN menu_plans ON menu_plans.id = parent.menu_plan_id "
        "JOIN camps ON camps.id = menu_plans.camp_id",
        "ingredients",
    ),
}


def upgrade():
    # Exclude writes between the legacy audit and trigger installation.
    tables = ", ".join((*_IMMUTABLE, *_LINKS))
    op.execute(f"LOCK TABLE {tables} IN SHARE ROW EXCLUSIVE MODE")
    op.execute("""
        CREATE FUNCTION reject_owner_change() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
            RAISE EXCEPTION 'Cannot change %.% on id=%', TG_TABLE_NAME, TG_ARGV[0], OLD.id
                USING ERRCODE = '23514';
        END $$
    """)
    for table, column in _IMMUTABLE.items():
        op.execute(f"""
            CREATE TRIGGER immutable_owner BEFORE UPDATE OF {column} ON {table}
            FOR EACH ROW WHEN (NEW.{column} IS DISTINCT FROM OLD.{column})
            EXECUTE FUNCTION reject_owner_change('{column}')
        """)

    for table, (left, right, parents, target) in _LINKS.items():
        owner = "parent" if table == "recipe_ingredients" else "camps"
        sources = f"{parents} CROSS JOIN {target} item"
        op.execute(f"""
            DO $$
            DECLARE bad record;
            BEGIN
                SELECT link.* INTO bad FROM {table} link, {sources}
                WHERE parent.id = link.{left} AND item.id = link.{right}
                  AND {owner}.user_id <> item.user_id
                ORDER BY link.id LIMIT 1;
                IF FOUND THEN
                    RAISE EXCEPTION 'Repair cross-owner {table} id=% ({left}=%, {right}=%) before upgrading',
                        bad.id, bad.{left}, bad.{right} USING ERRCODE = '23514';
                END IF;
            END $$
        """)
        # Ownership paths are immutable. Pin every row on the path against
        # concurrent deletion and replacement until the foreign keys take over.
        op.execute(f"""
            CREATE FUNCTION check_{table}_owner() RETURNS trigger LANGUAGE plpgsql AS $$
            BEGIN
                PERFORM 1 FROM {sources}
                WHERE parent.id = NEW.{left} AND item.id = NEW.{right}
                  AND {owner}.user_id = item.user_id FOR KEY SHARE;
                IF NOT FOUND THEN
                    RAISE EXCEPTION 'Invalid ownership for {table} ({left}=%, {right}=%)',
                        NEW.{left}, NEW.{right} USING ERRCODE = '23514';
                END IF;
                RETURN NEW;
            END $$
        """)
        op.execute(f"""
            CREATE TRIGGER same_owner BEFORE INSERT OR UPDATE OF {left}, {right} ON {table}
            FOR EACH ROW EXECUTE FUNCTION check_{table}_owner()
        """)


def downgrade():
    for table in _LINKS:
        op.execute(f"DROP TRIGGER same_owner ON {table}")
        op.execute(f"DROP FUNCTION check_{table}_owner()")
    for table in _IMMUTABLE:
        op.execute(f"DROP TRIGGER immutable_owner ON {table}")
    op.execute("DROP FUNCTION reject_owner_change()")
