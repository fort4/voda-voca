# 2026-11-26 - voda-voca - 인증 라우터: 가입, 닉네임 중복 확인, 로그인(세션 쿠키, 무차별 대입 방어 REQ-121), 로그아웃, 내 정보, 비밀번호 변경·찾기, 회원 탈퇴 (REQ-001, REQ-002, REQ-158, REQ-159, REQ-164, REQ-175)
# 파일 위치: src/backend/routers/auth.py

from typing import Annotated

from pydantic import AfterValidator
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from backend.core.config import get_settings
from backend.core.deps import SESSION_COOKIE_NAME, get_current_user
from backend.core.rate_limit import (
    availability_rate_limiter,
    login_rate_limiter,
    password_change_rate_limiter,
    password_recovery_rate_limiter,
)
from backend.db.session import get_db_session
from backend.models import User
from backend.schemas.auth import (
    AvailabilityOut,
    LoginRequest,
    PasswordChangeRequest,
    PasswordResetRequest,
    SecurityQuestionRequest,
    SignupRequest,
    UserOut,
    check_nickname_rule,
)
from backend.services import auth as auth_service
from backend.services.session import create_session, delete_session

router = APIRouter(prefix="/api/auth", tags=["auth"])

LOGIN_RATE_LIMITED_DETAIL = "로그인 시도가 너무 많습니다. 잠시 후 다시 시도해 주세요."
AVAILABILITY_RATE_LIMITED_DETAIL = "확인 요청이 너무 많습니다. 잠시 후 다시 시도해 주세요."

# 화면이 detail 문구가 아니라 이 값으로 어느 입력의 중복인지 가린다 (X-Error-Code 규약, study_session.py 와 같다).
ERROR_CODE_HEADER = "X-Error-Code"
NICKNAME_TAKEN = "NICKNAME_TAKEN"
CURRENT_PASSWORD_MISMATCH = "CURRENT_PASSWORD_MISMATCH"
PASSWORD_CHANGE_RATE_LIMITED_DETAIL = "비밀번호 변경 시도가 너무 많습니다. 잠시 후 다시 시도해 주세요."
SECURITY_QUESTION_RATE_LIMITED_DETAIL = "비밀번호 확인 시도가 너무 많습니다. 잠시 후 다시 시도해 주세요."
RECOVERY_MISMATCH = "RECOVERY_MISMATCH"
RECOVERY_MISMATCH_DETAIL = "닉네임, 질문, 답 중에서 맞지 않는 것이 있습니다."
RECOVERY_RATE_LIMITED_DETAIL = "비밀번호 찾기 시도가 너무 많습니다. 잠시 후 다시 시도해 주세요."


def _client_ip(request: Request) -> str:
    """X-Forwarded-For 는 신뢰하지 않는다. 역방향 프록시 뒤에서는 프록시 IP로 집계된다."""
    return request.client.host if request.client else "unknown"


def _login_keys(request: Request, nickname: str) -> tuple[str, str]:
    """로그인 집계 키: (IP 키, 계정 키). 계정 키는 닉네임 기준이다 (REQ-121)."""
    return f"ip:{_client_ip(request)}", f"acct:{nickname.strip().lower()}"


def _limit_availability_checks(request: Request) -> None:
    """닉네임 중복 확인은 계정 존재 여부를 드러내므로 IP 당 1분 30회로 제한한다. 호출마다 한 번 센다."""
    key = f"avail:{_client_ip(request)}"
    retry_after = availability_rate_limiter.retry_after([key])
    if retry_after is not None:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=AVAILABILITY_RATE_LIMITED_DETAIL,
            headers={"Retry-After": str(retry_after)},
        )
    availability_rate_limiter.record_failure([key])


def _cookie_options() -> dict[str, object]:
    """세션 쿠키 공통 속성. set 과 delete 가 같은 속성을 써야 브라우저가 쿠키를 지운다."""
    return {
        "path": "/",
        "httponly": True,  # 자바스크립트에서 읽을 수 없다 (XSS 로 인한 토큰 탈취 방지)
        "samesite": "lax",
        "secure": get_settings().cookie_secure,
    }


@router.post("/signup", status_code=status.HTTP_201_CREATED, response_model=UserOut)
async def signup(
    body: SignupRequest,
    db: AsyncSession = Depends(get_db_session),
) -> User:
    try:
        return await auth_service.signup(
            db, body.password, body.nickname, body.security_question, body.security_answer
        )
    except auth_service.NicknameAlreadyExistsError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="이미 사용 중인 닉네임입니다.",
            headers={ERROR_CODE_HEADER: NICKNAME_TAKEN},
        ) from exc


@router.get("/check-nickname", response_model=AvailabilityOut)
async def check_nickname(
    request: Request,
    nickname: Annotated[str, Query(description="확인할 닉네임"), AfterValidator(check_nickname_rule)],
    db: AsyncSession = Depends(get_db_session),
) -> AvailabilityOut:
    """닉네임 사용 가능 여부. 로그인 없이 부른다. 규칙(2~30자)이 틀리면 422."""
    _limit_availability_checks(request)
    return AvailabilityOut(available=await auth_service.is_nickname_available(db, nickname))


@router.post("/login", response_model=UserOut)
async def login(
    body: LoginRequest,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db_session),
) -> User:
    """로그인. 1분 내 5회 실패한 IP 또는 계정은 비밀번호와 무관하게 429 로 거부한다 (REQ-121).

    차단 판정은 DB 조회 전에 한다. 차단된 요청은 실패로 집계하지 않는다.
    """
    ip_key, account_key = _login_keys(request, body.nickname)
    retry_after = login_rate_limiter.retry_after([ip_key, account_key])
    if retry_after is not None:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=LOGIN_RATE_LIMITED_DETAIL,
            headers={"Retry-After": str(retry_after)},
        )

    try:
        user = await auth_service.authenticate(db, body.nickname, body.password)
    except auth_service.InvalidCredentialsError as exc:
        login_rate_limiter.record_failure([ip_key, account_key])
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="닉네임 또는 비밀번호가 올바르지 않습니다.",
        ) from exc

    login_rate_limiter.reset(account_key)  # 성공하면 이 계정의 실패 기록을 지운다

    token = await create_session(db, user.id)
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=token,
        max_age=get_settings().session_ttl_days * 24 * 60 * 60,
        **_cookie_options(),
    )
    return user


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db_session),
) -> None:
    """세션을 삭제하고 쿠키를 만료시킨다. 쿠키가 없어도 204 를 반환한다 (멱등)."""
    token = request.cookies.get(SESSION_COOKIE_NAME)
    if token:
        await delete_session(db, token)
    response.delete_cookie(key=SESSION_COOKIE_NAME, **_cookie_options())


@router.get("/me", response_model=UserOut)
async def me(user: User = Depends(get_current_user)) -> User:
    return user


def _count_password_check(user_id: int, detail: str) -> str:
    """현재 비밀번호를 확인하는 요청을 계정별로 센다. 한도를 넘으면 429. 성공하면 호출자가 돌려받은 키를 지운다.

    확인 전에 먼저 센다. 판정과 기록 사이에 await 가 없어 동시에 보낸 요청도 한도를 넘지 못한다.
    """
    key = f"pw:{user_id}"
    retry_after = password_change_rate_limiter.retry_after([key])
    if retry_after is not None:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=detail,
            headers={"Retry-After": str(retry_after)},
        )
    password_change_rate_limiter.record_failure([key])
    return key


def _current_password_mismatch() -> HTTPException:
    """401 은 화면이 세션 만료로 처리하므로 400 이다."""
    return HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail="현재 비밀번호가 올바르지 않습니다.",
        headers={ERROR_CODE_HEADER: CURRENT_PASSWORD_MISMATCH},
    )


@router.post("/password-reset", status_code=status.HTTP_204_NO_CONTENT)
async def reset_password(
    body: PasswordResetRequest,
    request: Request,
    db: AsyncSession = Depends(get_db_session),
) -> None:
    """비밀번호 찾기 (REQ-175). 로그인 없이 부른다. 성공해도 로그인시키지 않는다.

    15분 내 5회 실패한 IP 또는 닉네임은 429 다. 확인 전에 먼저 센다 (동시 요청도 한도를 넘지 못한다).
    """
    ip_key, account_key = _login_keys(request, body.nickname)
    retry_after = password_recovery_rate_limiter.retry_after([ip_key, account_key])
    if retry_after is not None:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=RECOVERY_RATE_LIMITED_DETAIL,
            headers={"Retry-After": str(retry_after)},
        )
    password_recovery_rate_limiter.record_failure([ip_key, account_key])
    try:
        await auth_service.reset_password(
            db, body.nickname, body.security_question, body.security_answer, body.new_password
        )
    except auth_service.RecoveryMismatchError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=RECOVERY_MISMATCH_DETAIL,
            headers={ERROR_CODE_HEADER: RECOVERY_MISMATCH},
        ) from exc
    password_recovery_rate_limiter.forgive(ip_key)  # 이번 시도만 빼고, 같은 IP 의 다른 실패는 남긴다
    password_recovery_rate_limiter.reset(account_key)
    login_rate_limiter.reset(account_key)  # 새 비밀번호로 바로 로그인할 수 있게 한다


@router.put("/me/security-question", status_code=status.HTTP_204_NO_CONTENT)
async def set_my_security_question(
    body: SecurityQuestionRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db_session),
) -> None:
    """비밀번호 찾기 질문 등록·변경 (REQ-175). 현재 비밀번호 확인의 시도 제한은 비밀번호 변경과 함께 센다."""
    key = _count_password_check(user.id, SECURITY_QUESTION_RATE_LIMITED_DETAIL)
    try:
        await auth_service.set_security_question(
            db, user, body.current_password, body.security_question, body.security_answer
        )
    except auth_service.InvalidCredentialsError as exc:
        raise _current_password_mismatch() from exc
    password_change_rate_limiter.reset(key)


@router.put("/me/password", status_code=status.HTTP_204_NO_CONTENT)
async def change_my_password(
    body: PasswordChangeRequest,
    request: Request,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db_session),
) -> None:
    """비밀번호 변경. 성공하면 지금 세션은 유지하고 다른 세션을 만료시킨다.

    현재 비밀번호가 틀리면 401 이 아니라 400 이다 (401 은 화면이 세션 만료로 처리한다).
    """
    key = _count_password_check(user.id, PASSWORD_CHANGE_RATE_LIMITED_DETAIL)
    try:
        await auth_service.change_password(
            db, user, body.current_password, body.new_password, request.cookies[SESSION_COOKIE_NAME]
        )
    except auth_service.InvalidCredentialsError as exc:
        raise _current_password_mismatch() from exc
    password_change_rate_limiter.reset(key)


@router.delete("/me", status_code=status.HTTP_204_NO_CONTENT)
async def delete_me(
    response: Response,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db_session),
) -> None:
    """회원 탈퇴. 계정과 연관 데이터(단어장, 단어, 북마크, 학습 이력, 세션)를 모두 지우고 쿠키를 만료시킨다.

    인증되지 않은 요청은 get_current_user 가 401 로 막는다. 탈퇴 후 같은 쿠키로는 접근할 수 없다.
    """
    await auth_service.delete_account(db, user.id)
    response.delete_cookie(key=SESSION_COOKIE_NAME, **_cookie_options())
