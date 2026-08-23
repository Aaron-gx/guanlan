"""person.birth_profile 档案出生信息快照

Revision ID: c8e2f6a9b4d1
Revises: bdae330e5af1
Create Date: 2026-08-21 23:20:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'c8e2f6a9b4d1'
down_revision: Union[str, None] = 'bdae330e5af1'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table('person', schema=None) as batch_op:
        batch_op.add_column(sa.Column('birth_profile', sa.JSON(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table('person', schema=None) as batch_op:
        batch_op.drop_column('birth_profile')
