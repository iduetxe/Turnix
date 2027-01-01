"""Create services and service_memberships tables (design D2 of back-services-crud).

Written and reviewed by hand. Only adds tables, so it is compatible with the deployed
version. `services.name` is plain `text` without UNIQUE (repeated names are allowed);
normalization happens in the application (`ServiceNameType`). The membership role is
`text` with a CHECK instead of a native ENUM, so values change with a regular migration.

Revision ID: 8b1e4c2d9a6f
Revises: 3f2a9c1d7b4e
Create Date: 2027-01-01 00:00:00+00:00

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "8b1e4c2d9a6f"
down_revision: str | Sequence[str] | None = "3f2a9c1d7b4e"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "services",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_services"),
    )
    op.create_table(
        "service_memberships",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("service_id", sa.Uuid(), nullable=False),
        sa.Column("role", sa.Text(), nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("role IN ('admin', 'worker')", name="ck_service_memberships_role"),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name="fk_service_memberships_user_id_users"
        ),
        sa.ForeignKeyConstraint(
            ["service_id"], ["services.id"], name="fk_service_memberships_service_id_services"
        ),
        sa.PrimaryKeyConstraint("user_id", "service_id", name="pk_service_memberships"),
    )
    op.create_index("ix_service_memberships_service_id", "service_memberships", ["service_id"])


def downgrade() -> None:
    op.drop_index("ix_service_memberships_service_id", table_name="service_memberships")
    op.drop_table("service_memberships")
    op.drop_table("services")
