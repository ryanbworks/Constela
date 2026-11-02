"""flashcards com repetição espaçada e histórico de revisões

Revision ID: 0010
Revises: 0009
Create Date: 2026-11-02 01:30:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
import app.database


revision: str = '0010'
down_revision: Union[str, None] = '0009'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table('flashcards',
    sa.Column('id', sa.String(length=32), nullable=False),
    sa.Column('subject_id', sa.String(length=32), nullable=False),
    sa.Column('front', sa.Text(), nullable=False),
    sa.Column('back', sa.Text(), nullable=False),
    sa.Column('source_type', sa.String(length=16), nullable=False, server_default='manual'),
    sa.Column('source_id', sa.String(length=32), nullable=True),
    sa.Column('source_quote', sa.Text(), nullable=False, server_default=''),
    sa.Column('suspended', sa.Boolean(), nullable=False, server_default=sa.false()),
    sa.Column('due', sa.Date(), nullable=False),
    sa.Column('interval_days', sa.Integer(), nullable=False, server_default='0'),
    sa.Column('ease', sa.Float(), nullable=False, server_default='2.5'),
    sa.Column('reps', sa.Integer(), nullable=False, server_default='0'),
    sa.Column('lapses', sa.Integer(), nullable=False, server_default='0'),
    sa.Column('last_reviewed_at', app.database.UTCDateTime(), nullable=True),
    sa.Column('created_at', app.database.UTCDateTime(), nullable=False),
    sa.Column('updated_at', app.database.UTCDateTime(), nullable=False),
    sa.ForeignKeyConstraint(['subject_id'], ['subjects.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id')
    )
    with op.batch_alter_table('flashcards', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_flashcards_subject_id'), ['subject_id'], unique=False)
        batch_op.create_index(batch_op.f('ix_flashcards_suspended'), ['suspended'], unique=False)
        batch_op.create_index(batch_op.f('ix_flashcards_due'), ['due'], unique=False)

    op.create_table('card_reviews',
    sa.Column('id', sa.String(length=32), nullable=False),
    sa.Column('card_id', sa.String(length=32), nullable=False),
    sa.Column('grade', sa.String(length=8), nullable=False),
    sa.Column('interval_before', sa.Integer(), nullable=False, server_default='0'),
    sa.Column('interval_after', sa.Integer(), nullable=False, server_default='0'),
    sa.Column('reviewed_at', app.database.UTCDateTime(), nullable=False),
    sa.ForeignKeyConstraint(['card_id'], ['flashcards.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id')
    )
    with op.batch_alter_table('card_reviews', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_card_reviews_card_id'), ['card_id'], unique=False)
        batch_op.create_index(batch_op.f('ix_card_reviews_reviewed_at'), ['reviewed_at'], unique=False)


def downgrade() -> None:
    with op.batch_alter_table('card_reviews', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_card_reviews_reviewed_at'))
        batch_op.drop_index(batch_op.f('ix_card_reviews_card_id'))
    op.drop_table('card_reviews')
    with op.batch_alter_table('flashcards', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_flashcards_due'))
        batch_op.drop_index(batch_op.f('ix_flashcards_suspended'))
        batch_op.drop_index(batch_op.f('ix_flashcards_subject_id'))
    op.drop_table('flashcards')
