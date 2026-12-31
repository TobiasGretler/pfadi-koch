"""Track manual shopping edits and preflight legacy menu slots."""

from alembic import op

revision = "0008"
down_revision = "0007"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Prevent edits to dates and slots between the audit and the schema change.
    op.execute("LOCK TABLE camps, menu_plans, menu_entries IN SHARE ROW EXCLUSIVE MODE")
    op.execute("""
        DO $$
        DECLARE
            invalid_count BIGINT;
            invalid_ids TEXT;
        BEGIN
            SELECT count(*), string_agg(entry.id::text, ', ' ORDER BY entry.id)
                INTO invalid_count, invalid_ids
            FROM menu_entries entry
            JOIN menu_plans plan ON plan.id = entry.menu_plan_id
            JOIN camps camp ON camp.id = plan.camp_id
            WHERE entry.day NOT BETWEEN 1 AND camp.end_date - camp.start_date + 1;
            IF invalid_count > 0 THEN
                RAISE EXCEPTION 'Repair % out-of-range menu_entries before upgrading; IDs: %',
                    invalid_count, invalid_ids USING ERRCODE = '23514';
            END IF;
        END $$
    """)
    op.execute("ALTER TABLE shopping_items ADD COLUMN override_revision BIGINT NOT NULL DEFAULT 0")


def downgrade() -> None:
    op.drop_column("shopping_items", "override_revision")
