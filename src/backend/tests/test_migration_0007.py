# 2026-11-30 - voda-voca - 마이그레이션 0007 테스트: 비밀번호 찾기 컬럼 추가가 기존 계정을 미등록으로 두고 데이터와 NOCASE 를 보존하는지 확인 (REQ-175)
# 파일 위치: src/backend/tests/test_migration_0007.py

from pathlib import Path

import pytest
from alembic import command

from backend.tests.test_migration_0006 import _clear_caches, _config, _counts, _query

pytestmark = pytest.mark.no_db  # 임시 SQLite 파일만 쓴다

NEW_COLUMNS = {"security_question", "security_answer_hash"}


@pytest.fixture
def database(monkeypatch: pytest.MonkeyPatch, tmp_path: Path):
    """0006 상태의 DB: 사용자 한 명과 그의 학습 기록."""
    db_file = tmp_path / "mig.db"
    monkeypatch.setenv("DB_PATH", str(db_file))
    _clear_caches()
    command.upgrade(_config(), "0006")
    for sql in (
        "INSERT INTO users (id, nickname, password_hash) VALUES (1, 'Minji', 'x')",
        "INSERT INTO system_vocabularies (id, slug, title, category, owner_id, source) VALUES (1, 'u-1', '내 단어장', 'PERSONAL', 1, 'user')",
        "INSERT INTO system_words (id, vocabulary_id, term, meaning) VALUES (1, 1, 'apple', '사과')",
        "INSERT INTO study_logs (user_id, word_id, is_correct, mode) VALUES (1, 1, 1, 'quiz')",
    ):
        _query(db_file, sql)
    yield db_file
    _clear_caches()


def _columns(db_file: Path) -> set[str]:
    return {r[1] for r in _query(db_file, "PRAGMA table_info(users)")}


def test_existing_accounts_have_no_question_and_keep_every_row(database: Path) -> None:
    before = _counts(database)

    command.upgrade(_config(), "0007")

    assert _counts(database) == before
    assert _query(database, "SELECT security_question, security_answer_hash FROM users") == [(None, None)]


def test_upgrade_does_not_rebuild_the_users_table(database: Path) -> None:
    command.upgrade(_config(), "0007")

    sql = _query(database, "SELECT sql FROM sqlite_master WHERE name = 'users'")[0][0]
    for kept in ("NOCASE", "uk_users_nickname", "ck_users_nickname_not_blank", "fk_users_active_vocabulary"):
        assert kept in sql, kept
    assert _query(database, "SELECT id FROM users WHERE nickname = 'minji'") == [(1,)]


def test_downgrade_removes_only_the_columns(database: Path) -> None:
    command.upgrade(_config(), "0007")
    before = _counts(database)

    command.downgrade(_config(), "0006")

    assert _counts(database) == before
    assert not NEW_COLUMNS & _columns(database)
