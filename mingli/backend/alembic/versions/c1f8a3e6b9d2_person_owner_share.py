"""多用户隔离：person.owner_username + personshare 亲属共享表

Revision ID: c1f8a3e6b9d2
Revises: b9e6f2c4d8a7
Create Date: 2026-08-30 13:10:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
import sqlmodel


revision: str = 'c1f8a3e6b9d2'
down_revision: Union[str, None] = 'b9e6f2c4d8a7'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    insp = sa.inspect(op.get_bind())
    cols = [c["name"] for c in insp.get_columns("person")]
    if "owner_username" not in cols:
        op.add_column('person', sa.Column('owner_username', sqlmodel.sql.sqltypes.AutoString(),
                                          nullable=False, server_default=''))
    if not insp.get_indexes("person") or not any(i["name"] == "ix_person_owner_username" for i in insp.get_indexes("person")):
        op.create_index('ix_person_owner_username', 'person', ['owner_username'], unique=False)
    # 存量档案回填给初始管理员（原单用户时期的全部数据归 master）
    op.execute("UPDATE person SET owner_username = 'master' WHERE owner_username = ''")
    if not insp.get_table_names() or "personshare" not in insp.get_table_names():
        op.create_table('personshare',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('person_id', sa.Integer(), nullable=False),
        sa.Column('username', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.PrimaryKeyConstraint('id'),
        )
    insp2 = sa.inspect(op.get_bind())
    share_idx = [i["name"] for i in insp2.get_indexes("personshare")] if "personshare" in insp2.get_table_names() else []
    if "ix_personshare_person_id" not in share_idx:
        op.create_index('ix_personshare_person_id', 'personshare', ['person_id'], unique=False)
    if "ix_personshare_username" not in share_idx:
        op.create_index('ix_personshare_username', 'personshare', ['username'], unique=False)
    # 唯一性由应用层保证（授权前查重）；SQLite 不支持对已有表后加唯一约束


def downgrade() -> None:
    op.drop_index('ix_personshare_username', table_name='personshare')
    op.drop_index('ix_personshare_person_id', table_name='personshare')
    op.drop_table('personshare')
    op.drop_index('ix_person_owner_username', 'person')
    op.drop_column('person', 'owner_username')
