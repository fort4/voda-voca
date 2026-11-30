# 2026-11-02 - voda-voca - users 테이블 모델: 닉네임 고유 키 기반 계정, 비밀번호 찾기 질문 (REQ-001~003, REQ-110, REQ-175, 회원 체계 단순화)
# 파일 위치: src/backend/models/user.py

from datetime import datetime

from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, Integer, String, UniqueConstraint, text
from sqlalchemy.orm import Mapped, mapped_column

from backend.models.base import NOCASE, UTC_NOW_DEFAULT, Base, utcnow


class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        UniqueConstraint("nickname", name="uk_users_nickname"),
        CheckConstraint("length(trim(nickname)) > 0", name="ck_users_nickname_not_blank"),
        # 허용 값(10/20/30)은 앱이 검증한다. DB 는 양수만 보장해 옵션을 늘려도 마이그레이션이 필요 없다 (REQ-147).
        CheckConstraint("quiz_count > 0", name="ck_users_quiz_count_positive"),
        CheckConstraint("flashcard_count > 0", name="ck_users_flashcard_count_positive"),
        CheckConstraint("daily_goal > 0", name="ck_users_daily_goal_positive"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    # bcrypt 해시 문자열 (ADR-002). 평문은 저장하지 않는다.
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    nickname: Mapped[str] = mapped_column(String(50, collation=NOCASE), nullable=False)
    # 비밀번호 찾기 (REQ-175): 고른 질문의 코드와, 정규화한 답의 bcrypt 해시. 이 기능 전에 가입한 계정은 둘 다 NULL 이다.
    security_question: Mapped[str | None] = mapped_column(String(20), nullable=True)
    security_answer_hash: Mapped[str | None] = mapped_column(String(255), nullable=True)
    # 사용자가 지금 집중해서 학습하는 표준 단어장. 단어장이 지워지면 NULL 로 돌아간다.
    active_vocabulary_id: Mapped[int | None] = mapped_column(
        Integer,
        ForeignKey("system_vocabularies.id", ondelete="SET NULL", name="fk_users_active_vocabulary"),
        nullable=True,
    )
    # 학습 개수 설정 (REQ-147): 퀴즈·플래시카드 1회 문항 수와 하루 목표. 기본 10.
    quiz_count: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("10"))
    flashcard_count: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("10"))
    daily_goal: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("10"))
    # 학습 순위에 내 닉네임과 지표를 보일지 (REQ-173, VOCA-FR-052). 기본은 비공개다.
    ranking_public: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("0"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=UTC_NOW_DEFAULT
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=UTC_NOW_DEFAULT, onupdate=utcnow
    )
