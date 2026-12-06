"""add student photo binary storage

Revision ID: 9f4c2e1b8a70
Revises: 73a6bbf7ee73
Create Date: 2026-12-06 23:41:00.000000

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '9f4c2e1b8a70'
down_revision = '73a6bbf7ee73'
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table('students', schema=None) as batch_op:
        batch_op.add_column(sa.Column('profile_photo_data', sa.LargeBinary(), nullable=True))
        batch_op.add_column(sa.Column('profile_photo_mime', sa.String(length=50), nullable=True))


def downgrade():
    with op.batch_alter_table('students', schema=None) as batch_op:
        batch_op.drop_column('profile_photo_mime')
        batch_op.drop_column('profile_photo_data')
