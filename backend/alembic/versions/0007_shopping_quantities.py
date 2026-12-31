"""Allow converted and scaled shopping quantities without losing existing values."""

from alembic import op

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
        ALTER TABLE shopping_items
            ALTER COLUMN amount TYPE NUMERIC(44, 13),
            ALTER COLUMN amount_override TYPE NUMERIC(44, 13)
    """)


def downgrade() -> None:
    # Prevent concurrent edits between the loss check and PostgreSQL's rounding cast.
    op.execute("LOCK TABLE shopping_items IN ACCESS EXCLUSIVE MODE")
    op.execute("""
        DO $$
        DECLARE incompatible_id INTEGER;
        BEGIN
            SELECT id INTO incompatible_id FROM shopping_items
            WHERE amount > 9999999.999 OR amount <> trunc(amount, 3)
               OR amount_override > 9999999.999 OR amount_override <> trunc(amount_override, 3)
            LIMIT 1;
            IF FOUND THEN
                RAISE EXCEPTION 'shopping_items.id=%: amount or amount_override cannot be represented losslessly as NUMERIC(10,3)', incompatible_id;
            END IF;
        END $$
    """)
    op.execute("""
        ALTER TABLE shopping_items
            ALTER COLUMN amount TYPE NUMERIC(10, 3),
            ALTER COLUMN amount_override TYPE NUMERIC(10, 3)
    """)
