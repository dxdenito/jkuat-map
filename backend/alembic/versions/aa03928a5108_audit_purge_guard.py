"""audit purge guard

Revision ID: aa03928a5108
Revises: 2d0a39b94bda
Create Date: 2026-12-07 17:06:57.656299

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
import geoalchemy2


# revision identifiers, used by Alembic.
revision: str = 'aa03928a5108'
down_revision: Union[str, Sequence[str], None] = '2d0a39b94bda'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute(
        "CREATE OR REPLACE FUNCTION audit_logs_immutable() RETURNS trigger AS $$ "
        "BEGIN "
        "IF TG_OP = 'DELETE' AND current_setting('app.audit_purge', true) = 'on' THEN "
        "RETURN OLD; "
        "END IF; "
        "RAISE EXCEPTION 'audit_logs is append-only'; "
        "END; "
        "$$ LANGUAGE plpgsql"
    )


def downgrade() -> None:
    op.execute(
        "CREATE OR REPLACE FUNCTION audit_logs_immutable() RETURNS trigger AS $$ "
        "BEGIN RAISE EXCEPTION 'audit_logs is append-only'; END; "
        "$$ LANGUAGE plpgsql"
    )
