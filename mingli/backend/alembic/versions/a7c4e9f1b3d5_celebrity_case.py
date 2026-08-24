"""celebrity_case 表（人生K线名人案例库）

Revision ID: a7c4e9f1b3d5
Revises: c8e2f6a9b4d1
Create Date: 2026-08-23 17:30:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
import sqlmodel


revision: str = 'a7c4e9f1b3d5'
down_revision: Union[str, None] = 'c8e2f6a9b4d1'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table('celebritycase',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('slug', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
    sa.Column('name', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
    sa.Column('name_en', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
    sa.Column('category', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
    sa.Column('birth_date', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
    sa.Column('birth_place', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
    sa.Column('longitude', sa.Float(), nullable=True),
    sa.Column('latitude', sa.Float(), nullable=True),
    sa.Column('gender', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
    sa.Column('accuracy', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
    sa.Column('four_pillars', sa.JSON(), nullable=False),
    sa.Column('chart_digest', sa.JSON(), nullable=False),
    sa.Column('kline_summary', sa.JSON(), nullable=False),
    sa.Column('description', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
    sa.Column('tags', sa.JSON(), nullable=False),
    sa.Column('created_at', sa.DateTime(), nullable=False),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('slug'),
    )
    op.create_index('ix_celebritycase_slug', 'celebritycase', ['slug'], unique=False)
    op.create_index('ix_celebritycase_name', 'celebritycase', ['name'], unique=False)


def downgrade() -> None:
    op.drop_index('ix_celebritycase_name', table_name='celebritycase')
    op.drop_index('ix_celebritycase_slug', table_name='celebritycase')
    op.drop_table('celebritycase')
