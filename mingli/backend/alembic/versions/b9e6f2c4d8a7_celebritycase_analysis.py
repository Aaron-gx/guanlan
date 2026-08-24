"""celebritycase 加 analysis 缓存列（AI 全量分析）

Revision ID: b9e6f2c4d8a7
Revises: a7c4e9f1b3d5
Create Date: 2026-08-23 19:40:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'b9e6f2c4d8a7'
down_revision: Union[str, None] = 'a7c4e9f1b3d5'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('celebritycase', sa.Column('analysis', sa.JSON(), nullable=True))
    op.add_column('celebritycase', sa.Column('analysis_version', sa.Integer(), nullable=False, server_default='0'))


def downgrade() -> None:
    op.drop_column('celebritycase', 'analysis_version')
    op.drop_column('celebritycase', 'analysis')
