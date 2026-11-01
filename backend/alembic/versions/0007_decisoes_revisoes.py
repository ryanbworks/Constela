"""registro de decisões e revisões semanais/mensais

Revision ID: 0007
Revises: 0006
Create Date: 2026-11-01 14:00:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
import app.database


revision: str = '0007'
down_revision: Union[str, None] = '0006'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table('decisions',
    sa.Column('id', sa.String(length=32), nullable=False),
    sa.Column('title', sa.String(length=300), nullable=False),
    sa.Column('context', sa.Text(), nullable=False, server_default=''),
    sa.Column('options', sa.Text(), nullable=False, server_default=''),
    sa.Column('choice', sa.Text(), nullable=False, server_default=''),
    sa.Column('reasoning', sa.Text(), nullable=False, server_default=''),
    sa.Column('expected', sa.Text(), nullable=False, server_default=''),
    sa.Column('decided_on', sa.Date(), nullable=False),
    sa.Column('review_on', sa.Date(), nullable=True),
    sa.Column('status', sa.String(length=16), nullable=False, server_default='open'),
    sa.Column('outcome', sa.Text(), nullable=False, server_default=''),
    sa.Column('outcome_rating', sa.String(length=16), nullable=True),
    sa.Column('lesson', sa.Text(), nullable=False, server_default=''),
    sa.Column('reviewed_at', app.database.UTCDateTime(), nullable=True),
    sa.Column('search_text', sa.Text(), nullable=False, server_default=''),
    sa.Column('created_at', app.database.UTCDateTime(), nullable=False),
    sa.Column('updated_at', app.database.UTCDateTime(), nullable=False),
    sa.PrimaryKeyConstraint('id')
    )
    with op.batch_alter_table('decisions', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_decisions_review_on'), ['review_on'], unique=False)
        batch_op.create_index(batch_op.f('ix_decisions_status'), ['status'], unique=False)

    op.create_table('reviews',
    sa.Column('id', sa.String(length=32), nullable=False),
    sa.Column('period', sa.String(length=8), nullable=False),
    sa.Column('start', sa.Date(), nullable=False),
    sa.Column('end', sa.Date(), nullable=False),
    sa.Column('stats', sa.JSON(), nullable=False, server_default='{}'),
    sa.Column('content', sa.Text(), nullable=False, server_default=''),
    sa.Column('facts', sa.JSON(), nullable=False, server_default='[]'),
    sa.Column('status', sa.String(length=16), nullable=False, server_default='pending'),
    sa.Column('error', sa.Text(), nullable=True),
    sa.Column('model', sa.String(length=100), nullable=True),
    sa.Column('created_at', app.database.UTCDateTime(), nullable=False),
    sa.Column('updated_at', app.database.UTCDateTime(), nullable=False),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('period', 'start', name='uq_review_period')
    )


def downgrade() -> None:
    op.drop_table('reviews')
    with op.batch_alter_table('decisions', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_decisions_status'))
        batch_op.drop_index(batch_op.f('ix_decisions_review_on'))
    op.drop_table('decisions')
