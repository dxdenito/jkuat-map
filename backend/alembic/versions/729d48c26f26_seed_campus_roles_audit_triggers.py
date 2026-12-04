"""seed campus roles audit triggers

Revision ID: 729d48c26f26
Revises: dec6616f1bb6
Create Date: 2026-12-04 09:19:02.419406

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
import geoalchemy2


# revision identifiers, used by Alembic.
revision: str = '729d48c26f26'
down_revision: Union[str, Sequence[str], None] = 'dec6616f1bb6'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("UPDATE users SET role = 'super_admin' WHERE role = 'admin'")
    op.execute(
        "INSERT INTO campuses (slug, name, is_default, is_active, map_width, map_height) "
        "VALUES ('main', 'Main Campus (Juja)', true, true, 1000, 1000)"
    )
    op.execute(
        "CREATE FUNCTION audit_logs_immutable() RETURNS trigger AS $$ "
        "BEGIN RAISE EXCEPTION 'audit_logs is append-only'; END; "
        "$$ LANGUAGE plpgsql"
    )
    op.execute(
        "CREATE TRIGGER audit_logs_no_change BEFORE UPDATE OR DELETE ON audit_logs "
        "FOR EACH ROW EXECUTE FUNCTION audit_logs_immutable()"
    )
    op.execute(
        "CREATE TRIGGER audit_logs_no_truncate BEFORE TRUNCATE ON audit_logs "
        "FOR EACH STATEMENT EXECUTE FUNCTION audit_logs_immutable()"
    )


def downgrade() -> None:
    op.execute("DROP TRIGGER audit_logs_no_truncate ON audit_logs")
    op.execute("DROP TRIGGER audit_logs_no_change ON audit_logs")
    op.execute("DROP FUNCTION audit_logs_immutable()")
    op.execute("DELETE FROM campuses WHERE slug = 'main'")
    op.execute("UPDATE users SET role = 'admin' WHERE role = 'super_admin'")