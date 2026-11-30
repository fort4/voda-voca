# 2026-11-30 - voda-voca - 비밀번호 찾기 통합 테스트: 가입 질문 등록, 닉네임·질문·답으로 재설정, 세션 만료, 시도 제한, 마이페이지 등록 (REQ-175)
# 파일 위치: src/backend/tests/test_password_recovery_api.py

from collections.abc import AsyncIterator

import httpx
import pytest
import pytest_asyncio
from sqlalchemy import select, update

from backend.core.rate_limit import password_recovery_rate_limiter
from backend.db.session import get_session_factory
from backend.main import app
from backend.models import User
from backend.tests.helpers import (
    PASSWORD,
    SECURITY_ANSWER,
    SECURITY_QUESTION,
    auth_headers,
    login_payload,
    signup_and_login,
    signup_payload,
    unique_nickname,
)

RESET_URL = "/api/auth/password-reset"
QUESTION_URL = "/api/auth/me/security-question"
NEW_PASSWORD = "brand-new-pass-2"
MISMATCH = "닉네임, 질문, 답 중에서 맞지 않는 것이 있습니다."


@pytest_asyncio.fixture
async def client() -> AsyncIterator[httpx.AsyncClient]:
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as c:
        yield c


def reset_body(nickname: str, **overrides: str) -> dict[str, str]:
    body = {
        "nickname": nickname,
        "security_question": SECURITY_QUESTION,
        "security_answer": SECURITY_ANSWER,
        "new_password": NEW_PASSWORD,
        "new_password_confirm": NEW_PASSWORD,
    }
    return body | overrides


async def reset(client: httpx.AsyncClient, nickname: str, **overrides: str) -> httpx.Response:
    return await client.post(RESET_URL, json=reset_body(nickname, **overrides))


async def login(client: httpx.AsyncClient, nickname: str, password: str) -> httpx.Response:
    response = await client.post("/api/auth/login", json=login_payload(nickname, password))
    client.cookies.clear()
    return response


async def alive(client: httpx.AsyncClient, token: str) -> bool:
    return (await client.get("/api/auth/me", headers=auth_headers(token))).status_code == 200


async def stored(nickname: str) -> User:
    async with get_session_factory()() as db:
        return (await db.execute(select(User).where(User.nickname == nickname))).scalar_one()


async def forget_question(nickname: str) -> None:
    """이 기능 이전에 가입한 계정의 상태를 만든다."""
    async with get_session_factory()() as db:
        await db.execute(
            update(User).where(User.nickname == nickname).values(security_question=None, security_answer_hash=None)
        )
        await db.commit()


# --- 가입 ---


@pytest.mark.asyncio
async def test_signup_stores_the_question_and_only_a_hash_of_the_answer(client: httpx.AsyncClient) -> None:
    nickname = unique_nickname()

    response = await client.post("/api/auth/signup", json=signup_payload(nickname))

    assert response.status_code == 201, response.text
    assert response.json()["security_question"] == SECURITY_QUESTION
    assert "security_answer" not in response.text
    user = await stored(nickname)
    assert user.security_question == SECURITY_QUESTION
    assert user.security_answer_hash.startswith("$2")
    assert SECURITY_ANSWER not in user.security_answer_hash


@pytest.mark.asyncio
@pytest.mark.parametrize("missing", ["security_question", "security_answer"])
async def test_signup_requires_question_and_answer(client: httpx.AsyncClient, missing: str) -> None:
    body = signup_payload(unique_nickname())
    del body[missing]

    response = await client.post("/api/auth/signup", json=body)

    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"][-1] == missing


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("field", "value"),
    [("security_question", "mother_name"), ("security_answer", "   "), ("security_answer", "가" * 25)],
)
async def test_signup_rejects_bad_question_or_answer(client: httpx.AsyncClient, field: str, value: str) -> None:
    response = await client.post("/api/auth/signup", json=signup_payload(unique_nickname()) | {field: value})

    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"][-1] == field


# --- 재설정 ---


@pytest.mark.asyncio
async def test_correct_answer_replaces_the_password(client: httpx.AsyncClient) -> None:
    nickname, _ = await signup_and_login(client)

    response = await reset(client, nickname)

    assert response.status_code == 204, response.text
    assert "set-cookie" not in response.headers  # 재설정이 로그인을 대신하지 않는다
    assert (await login(client, nickname, PASSWORD)).status_code == 401
    assert (await login(client, nickname, NEW_PASSWORD)).status_code == 200


@pytest.mark.asyncio
async def test_answer_ignores_spaces_and_case(client: httpx.AsyncClient) -> None:
    nickname = unique_nickname()
    body = signup_payload(nickname) | {"security_answer": "New York"}
    assert (await client.post("/api/auth/signup", json=body)).status_code == 201

    response = await reset(client, f" {nickname.upper()} ", security_answer="  newyork ")

    assert response.status_code == 204, response.text


@pytest.mark.asyncio
async def test_success_ends_every_session_of_that_account_only(client: httpx.AsyncClient) -> None:
    nickname, first = await signup_and_login(client)
    second = (await login(client, nickname, PASSWORD)).cookies["voda_session"]
    _, other = await signup_and_login(client)

    assert (await reset(client, nickname)).status_code == 204

    assert not await alive(client, first)
    assert not await alive(client, second)
    assert await alive(client, other)


@pytest.mark.asyncio
async def test_every_kind_of_mismatch_looks_the_same(client: httpx.AsyncClient) -> None:
    nickname, token = await signup_and_login(client)
    legacy, _ = await signup_and_login(client)
    await forget_question(legacy)

    responses = [
        await reset(client, unique_nickname()),  # 없는 닉네임
        await reset(client, nickname, security_question="first_pet"),  # 다른 질문
        await reset(client, nickname, security_answer="틀린 답"),
        await reset(client, legacy),  # 질문을 등록하지 않은 계정
    ]

    for response in responses:
        assert response.status_code == 400, response.text
        assert response.json() == {"detail": MISMATCH}
        assert response.headers["X-Error-Code"] == "RECOVERY_MISMATCH"
    assert (await login(client, nickname, PASSWORD)).status_code == 200
    assert await alive(client, token)


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("values", "field"),
    [
        ({"new_password": "short12", "new_password_confirm": "short12"}, "new_password"),
        ({"new_password": "가" * 25, "new_password_confirm": "가" * 25}, "new_password"),
        ({"new_password_confirm": "different-pass-3"}, "new_password_confirm"),
    ],
)
async def test_new_password_follows_the_signup_rules(
    client: httpx.AsyncClient, values: dict[str, str], field: str
) -> None:
    nickname, _ = await signup_and_login(client)

    response = await reset(client, nickname, **values)

    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"][-1] == field
    assert (await login(client, nickname, PASSWORD)).status_code == 200


@pytest.mark.asyncio
async def test_five_failures_block_the_account_for_15_minutes(client: httpx.AsyncClient) -> None:
    nickname, _ = await signup_and_login(client)
    for _ in range(5):
        assert (await reset(client, nickname, security_answer="틀린 답")).status_code == 400

    blocked = await reset(client, nickname.upper())

    assert blocked.status_code == 429
    assert 840 < int(blocked.headers["Retry-After"]) <= 900
    assert (await login(client, nickname, PASSWORD)).status_code == 200  # 로그인 제한과 따로 센다


@pytest.mark.asyncio
async def test_five_failures_block_the_ip_for_other_accounts(client: httpx.AsyncClient) -> None:
    victim, _ = await signup_and_login(client)
    for _ in range(5):
        await reset(client, unique_nickname())

    assert (await reset(client, victim)).status_code == 429


@pytest.mark.asyncio
async def test_success_is_not_counted_as_a_failure(client: httpx.AsyncClient) -> None:
    nickname, _ = await signup_and_login(client)
    for _ in range(4):
        await reset(client, nickname, security_answer="틀린 답")

    assert (await reset(client, nickname)).status_code == 204

    # IP 에는 실패 4건만 남고, 계정 기록은 지워진다
    assert password_recovery_rate_limiter.retry_after([f"acct:{nickname.lower()}"]) is None
    assert (await reset(client, unique_nickname())).status_code == 400
    assert (await reset(client, unique_nickname())).status_code == 429


@pytest.mark.asyncio
async def test_success_unblocks_login_for_that_account(client: httpx.AsyncClient) -> None:
    nickname, _ = await signup_and_login(client)
    transport = httpx.ASGITransport(app=app, client=("10.0.0.9", 1234))
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as elsewhere:
        for _ in range(5):
            await login(elsewhere, nickname, "wrong-password-0")
    assert (await login(client, nickname, PASSWORD)).status_code == 429

    assert (await reset(client, nickname)).status_code == 204

    assert (await login(client, nickname, NEW_PASSWORD)).status_code == 200


# --- 마이페이지 등록·변경 ---


def question_body(**overrides: str) -> dict[str, str]:
    body = {"current_password": PASSWORD, "security_question": "first_pet", "security_answer": "초코"}
    return body | overrides


async def set_question(client: httpx.AsyncClient, token: str, **overrides: str) -> httpx.Response:
    return await client.put(QUESTION_URL, json=question_body(**overrides), headers=auth_headers(token))


@pytest.mark.asyncio
async def test_setting_a_question_requires_login(client: httpx.AsyncClient) -> None:
    assert (await client.put(QUESTION_URL, json=question_body())).status_code == 401


@pytest.mark.asyncio
async def test_existing_account_registers_a_question_and_can_reset(client: httpx.AsyncClient) -> None:
    nickname, token = await signup_and_login(client)
    await forget_question(nickname)
    me = await client.get("/api/auth/me", headers=auth_headers(token))
    assert me.json()["security_question"] is None

    response = await set_question(client, token)

    assert response.status_code == 204, response.text
    me = await client.get("/api/auth/me", headers=auth_headers(token))
    assert me.json()["security_question"] == "first_pet"
    assert await alive(client, token)
    done = await reset(client, nickname, security_question="first_pet", security_answer="초코")
    assert done.status_code == 204, done.text


@pytest.mark.asyncio
async def test_changing_the_question_drops_the_old_answer(client: httpx.AsyncClient) -> None:
    nickname, token = await signup_and_login(client)

    assert (await set_question(client, token)).status_code == 204

    assert (await reset(client, nickname)).status_code == 400


@pytest.mark.asyncio
async def test_wrong_current_password_keeps_the_question(client: httpx.AsyncClient) -> None:
    nickname, token = await signup_and_login(client)

    response = await set_question(client, token, current_password="not-my-password")

    assert response.status_code == 400
    assert response.headers["X-Error-Code"] == "CURRENT_PASSWORD_MISMATCH"
    assert (await stored(nickname)).security_question == SECURITY_QUESTION


@pytest.mark.asyncio
async def test_current_password_guessing_is_limited_together_with_password_change(client: httpx.AsyncClient) -> None:
    _, token = await signup_and_login(client)
    for _ in range(5):
        await set_question(client, token, current_password="not-my-password")

    assert (await set_question(client, token)).status_code == 429
    change = await client.put(
        "/api/auth/me/password",
        json={"current_password": PASSWORD, "new_password": NEW_PASSWORD, "new_password_confirm": NEW_PASSWORD},
        headers=auth_headers(token),
    )
    assert change.status_code == 429
