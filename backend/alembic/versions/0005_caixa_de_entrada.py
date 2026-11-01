"""caixa de entrada para capturas rápidas e compartilhamentos

Revision ID: 0005
Revises: 0004
Create Date: 2026-11-01 12:00:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
import app.database


revision: str = '0005'
down_revision: Union[str, None] = '0004'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table('inbox_items',
    sa.Column('id', sa.String(length=32), nullable=False),
    sa.Column('content', sa.Text(), nullable=False, server_default=''),
    sa.Column('title', sa.String(length=300), nullable=True),
    sa.Column('url', sa.String(length=500), nullable=True),
    sa.Column('source', sa.String(length=16), nullable=False, server_default='manual'),
    sa.Column('status', sa.String(length=16), nullable=False, server_default='open'),
    sa.Column('suggestion', sa.JSON(), nullable=True),
    sa.Column('processed_type', sa.String(length=16), nullable=True),
    sa.Column('processed_id', sa.String(length=32), nullable=True),
    sa.Column('created_at', app.database.UTCDateTime(), nullable=False),
    sa.Column('processed_at', app.database.UTCDateTime(), nullable=True),
    sa.PrimaryKeyConstraint('id')
    )
    with op.batch_alter_table('inbox_items', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_inbox_items_status'), ['status'], unique=False)
        batch_op.create_index(batch_op.f('ix_inbox_items_created_at'), ['created_at'], unique=False)


def downgrade() -> None:
    with op.batch_alter_table('inbox_items', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_inbox_items_created_at'))
        batch_op.drop_index(batch_op.f('ix_inbox_items_status'))
    op.drop_table('inbox_items')
