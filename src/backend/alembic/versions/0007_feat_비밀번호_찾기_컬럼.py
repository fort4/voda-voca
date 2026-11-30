# 2026-11-30 - voda-voca - 비밀번호 찾기 컬럼 추가: 사용자가 고른 질문과 답의 해시 (#46, REQ-175)
# 파일 위치: src/backend/alembic/versions/0007_feat_비밀번호_찾기_컬럼.py
"""feat_비밀번호_찾기_컬럼

Revision ID: 0007
Revises: 0006
Create Date: 2026-11-30 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op


# revision identifiers, used by Alembic.
revision: str = '0007'
down_revision: Union[str, Sequence[str], None] = '0006'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema. 기존 계정은 두 열이 모두 NULL(미등록)이다.

    batch_alter_table(테이블 재작성)을 쓰지 않는다. users 를 다시 만들면 nickname 의 COLLATE NOCASE 를 잃고,
    부모 테이블을 지우는 과정에서 ON DELETE CASCADE 가 학습 기록을 지울 수 있다.
    """
    op.execute("ALTER TABLE users ADD COLUMN security_question VARCHAR(20)")
    op.execute("ALTER TABLE users ADD COLUMN security_answer_hash VARCHAR(255)")


def downgrade() -> None:
    """Downgrade schema. 열만 지운다 (SQLite 3.35 이상)."""
    op.execute("ALTER TABLE users DROP COLUMN security_answer_hash")
    op.execute("ALTER TABLE users DROP COLUMN security_question")
