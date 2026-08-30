"""shareall 表（亲属共享·全部档案模式）

Revision ID: d2a9b5c7e1f3
Revises: c1f8a3e6b9d2
Create Date: 2026-08-30 14:30:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
import sqlmodel


revision: str = 'd2a9b5c7e1f3'
down_revision: Union[str, None] = 'c1f8a3e6b9d2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    insp = sa.inspect(op.get_bind())
    if "shareall" not in insp.get_table_names():
        op.create_table('shareall',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('owner_username', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
        sa.Column('username', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.PrimaryKeyConstraint('id'),
        )
    idx = [i["name"] for i in sa.inspect(op.get_bind()).get_indexes("shareall")]
    if "ix_shareall_owner_username" not in idx:
        op.create_index('ix_shareall_owner_username', 'shareall', ['owner_username'], unique=False)
    if "ix_shareall_username" not in idx:
        op.create_index('ix_shareall_username', 'shareall', ['username'], unique=False)


def downgrade() -> None:
    op.drop_index('ix_shareall_username', table_name='shareall')
    op.drop_index('ix_shareall_owner_username', table_name='shareall')
    op.drop_table('shareall')
