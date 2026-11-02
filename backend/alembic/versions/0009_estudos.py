"""estudos: matérias e sessões de estudo

Revision ID: 0009
Revises: 0008
Create Date: 2026-11-02 00:30:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
import app.database


revision: str = '0009'
down_revision: Union[str, None] = '0008'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table('subjects',
    sa.Column('id', sa.String(length=32), nullable=False),
    sa.Column('description', sa.Text(), nullable=False, server_default=''),
    sa.Column('goal_id', sa.String(length=32), nullable=True),
    sa.Column('weekly_target_minutes', sa.Integer(), nullable=False, server_default='0'),
    sa.Column('exam_date', sa.Date(), nullable=True),
    sa.Column('archived', sa.Boolean(), nullable=False, server_default=sa.false()),
    sa.ForeignKeyConstraint(['id'], ['entities.id'], ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['goal_id'], ['goals.id'], ondelete='SET NULL'),
    sa.PrimaryKeyConstraint('id')
    )
    with op.batch_alter_table('subjects', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_subjects_archived'), ['archived'], unique=False)

    op.create_table('study_sessions',
    sa.Column('id', sa.String(length=32), nullable=False),
    sa.Column('subject_id', sa.String(length=32), nullable=False),
    sa.Column('started_at', app.database.UTCDateTime(), nullable=False),
    sa.Column('ended_at', app.database.UTCDateTime(), nullable=True),
    sa.Column('minutes', sa.Integer(), nullable=False, server_default='0'),
    sa.Column('source', sa.String(length=16), nullable=False, server_default='manual'),
    sa.Column('focus', sa.Integer(), nullable=True),
    sa.Column('notes', sa.Text(), nullable=False, server_default=''),
    sa.Column('auto_closed', sa.Boolean(), nullable=False, server_default=sa.false()),
    sa.Column('created_at', app.database.UTCDateTime(), nullable=False),
    sa.ForeignKeyConstraint(['subject_id'], ['subjects.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id')
    )
    with op.batch_alter_table('study_sessions', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_study_sessions_subject_id'), ['subject_id'], unique=False)
        batch_op.create_index(batch_op.f('ix_study_sessions_started_at'), ['started_at'], unique=False)
        batch_op.create_index(batch_op.f('ix_study_sessions_ended_at'), ['ended_at'], unique=False)


def downgrade() -> None:
    with op.batch_alter_table('study_sessions', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_study_sessions_ended_at'))
        batch_op.drop_index(batch_op.f('ix_study_sessions_started_at'))
        batch_op.drop_index(batch_op.f('ix_study_sessions_subject_id'))
    op.drop_table('study_sessions')
    with op.batch_alter_table('subjects', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_subjects_archived'))
    op.drop_table('subjects')
