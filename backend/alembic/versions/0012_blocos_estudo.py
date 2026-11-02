"""blocos de estudo planejados (sincronizados com o Google Agenda)

Revision ID: 0012
Revises: 0011
Create Date: 2026-11-02 03:30:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
import app.database


revision: str = '0012'
down_revision: Union[str, None] = '0011'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table('study_blocks',
    sa.Column('id', sa.String(length=32), nullable=False),
    sa.Column('subject_id', sa.String(length=32), nullable=False),
    sa.Column('starts_at', app.database.UTCDateTime(), nullable=False),
    sa.Column('ends_at', app.database.UTCDateTime(), nullable=False),
    sa.Column('status', sa.String(length=16), nullable=False, server_default='planned'),
    sa.Column('session_id', sa.String(length=32), nullable=True),
    sa.Column('google_event_id', sa.String(length=200), nullable=True),
    sa.Column('google_etag', sa.String(length=200), nullable=True),
    sa.Column('synced_at', app.database.UTCDateTime(), nullable=True),
    sa.Column('created_at', app.database.UTCDateTime(), nullable=False),
    sa.Column('updated_at', app.database.UTCDateTime(), nullable=False),
    sa.ForeignKeyConstraint(['subject_id'], ['subjects.id'], ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['session_id'], ['study_sessions.id'], ondelete='SET NULL'),
    sa.PrimaryKeyConstraint('id')
    )
    with op.batch_alter_table('study_blocks', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_study_blocks_subject_id'), ['subject_id'], unique=False)
        batch_op.create_index(batch_op.f('ix_study_blocks_starts_at'), ['starts_at'], unique=False)
        batch_op.create_index(batch_op.f('ix_study_blocks_status'), ['status'], unique=False)
        batch_op.create_index(batch_op.f('ix_study_blocks_google_event_id'), ['google_event_id'], unique=False)


def downgrade() -> None:
    with op.batch_alter_table('study_blocks', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_study_blocks_google_event_id'))
        batch_op.drop_index(batch_op.f('ix_study_blocks_status'))
        batch_op.drop_index(batch_op.f('ix_study_blocks_starts_at'))
        batch_op.drop_index(batch_op.f('ix_study_blocks_subject_id'))
    op.drop_table('study_blocks')
