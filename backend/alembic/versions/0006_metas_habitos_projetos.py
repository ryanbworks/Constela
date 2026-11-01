"""projetos e áreas, tarefas, metas, hábitos e frequência de contato

Revision ID: 0006
Revises: 0005
Create Date: 2026-11-01 13:00:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
import app.database


revision: str = '0006'
down_revision: Union[str, None] = '0005'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table('projects',
    sa.Column('id', sa.String(length=32), nullable=False),
    sa.Column('description', sa.Text(), nullable=False, server_default=''),
    sa.Column('kind', sa.String(length=16), nullable=False, server_default='project'),
    sa.Column('status', sa.String(length=16), nullable=False, server_default='active'),
    sa.Column('life_area', sa.String(length=80), nullable=True),
    sa.Column('due_on', sa.Date(), nullable=True),
    sa.Column('completed_at', app.database.UTCDateTime(), nullable=True),
    sa.ForeignKeyConstraint(['id'], ['entities.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id')
    )
    with op.batch_alter_table('projects', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_projects_kind'), ['kind'], unique=False)
        batch_op.create_index(batch_op.f('ix_projects_status'), ['status'], unique=False)

    op.create_table('goals',
    sa.Column('id', sa.String(length=32), nullable=False),
    sa.Column('description', sa.Text(), nullable=False, server_default=''),
    sa.Column('why', sa.Text(), nullable=False, server_default=''),
    sa.Column('status', sa.String(length=16), nullable=False, server_default='active'),
    sa.Column('life_area', sa.String(length=80), nullable=True),
    sa.Column('target_date', sa.Date(), nullable=True),
    sa.Column('progress', sa.Integer(), nullable=False, server_default='0'),
    sa.Column('project_id', sa.String(length=32), nullable=True),
    sa.Column('achieved_at', app.database.UTCDateTime(), nullable=True),
    sa.ForeignKeyConstraint(['id'], ['entities.id'], ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['project_id'], ['projects.id'], ondelete='SET NULL'),
    sa.PrimaryKeyConstraint('id')
    )
    with op.batch_alter_table('goals', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_goals_status'), ['status'], unique=False)

    op.create_table('tasks',
    sa.Column('id', sa.String(length=32), nullable=False),
    sa.Column('title', sa.String(length=300), nullable=False),
    sa.Column('notes', sa.Text(), nullable=False, server_default=''),
    sa.Column('project_id', sa.String(length=32), nullable=True),
    sa.Column('due_on', sa.Date(), nullable=True),
    sa.Column('done', sa.Boolean(), nullable=False, server_default=sa.false()),
    sa.Column('done_at', app.database.UTCDateTime(), nullable=True),
    sa.Column('source', sa.String(length=16), nullable=False, server_default='manual'),
    sa.Column('created_at', app.database.UTCDateTime(), nullable=False),
    sa.Column('updated_at', app.database.UTCDateTime(), nullable=False),
    sa.ForeignKeyConstraint(['project_id'], ['projects.id'], ondelete='SET NULL'),
    sa.PrimaryKeyConstraint('id')
    )
    with op.batch_alter_table('tasks', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_tasks_project_id'), ['project_id'], unique=False)
        batch_op.create_index(batch_op.f('ix_tasks_due_on'), ['due_on'], unique=False)
        batch_op.create_index(batch_op.f('ix_tasks_done'), ['done'], unique=False)

    op.create_table('habits',
    sa.Column('id', sa.String(length=32), nullable=False),
    sa.Column('name', sa.String(length=200), nullable=False),
    sa.Column('description', sa.Text(), nullable=False, server_default=''),
    sa.Column('cadence', sa.String(length=16), nullable=False, server_default='daily'),
    sa.Column('target', sa.Integer(), nullable=False, server_default='1'),
    sa.Column('goal_id', sa.String(length=32), nullable=True),
    sa.Column('active', sa.Boolean(), nullable=False, server_default=sa.true()),
    sa.Column('created_at', app.database.UTCDateTime(), nullable=False),
    sa.Column('updated_at', app.database.UTCDateTime(), nullable=False),
    sa.ForeignKeyConstraint(['goal_id'], ['goals.id'], ondelete='SET NULL'),
    sa.PrimaryKeyConstraint('id')
    )
    with op.batch_alter_table('habits', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_habits_active'), ['active'], unique=False)

    op.create_table('habit_checks',
    sa.Column('id', sa.String(length=32), nullable=False),
    sa.Column('habit_id', sa.String(length=32), nullable=False),
    sa.Column('day', sa.Date(), nullable=False),
    sa.Column('note', sa.String(length=300), nullable=True),
    sa.Column('created_at', app.database.UTCDateTime(), nullable=False),
    sa.ForeignKeyConstraint(['habit_id'], ['habits.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id'),
    sa.UniqueConstraint('habit_id', 'day', name='uq_habit_check_day')
    )
    with op.batch_alter_table('habit_checks', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_habit_checks_habit_id'), ['habit_id'], unique=False)
        batch_op.create_index(batch_op.f('ix_habit_checks_day'), ['day'], unique=False)

    with op.batch_alter_table('people', schema=None) as batch_op:
        batch_op.add_column(sa.Column('contact_every_days', sa.Integer(), nullable=True))
        batch_op.add_column(sa.Column('last_contact_on', sa.Date(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table('people', schema=None) as batch_op:
        batch_op.drop_column('last_contact_on')
        batch_op.drop_column('contact_every_days')
    with op.batch_alter_table('habit_checks', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_habit_checks_day'))
        batch_op.drop_index(batch_op.f('ix_habit_checks_habit_id'))
    op.drop_table('habit_checks')
    with op.batch_alter_table('habits', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_habits_active'))
    op.drop_table('habits')
    with op.batch_alter_table('tasks', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_tasks_done'))
        batch_op.drop_index(batch_op.f('ix_tasks_due_on'))
        batch_op.drop_index(batch_op.f('ix_tasks_project_id'))
    op.drop_table('tasks')
    with op.batch_alter_table('goals', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_goals_status'))
    op.drop_table('goals')
    with op.batch_alter_table('projects', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_projects_status'))
        batch_op.drop_index(batch_op.f('ix_projects_kind'))
    op.drop_table('projects')
