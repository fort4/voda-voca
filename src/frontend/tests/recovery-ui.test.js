/*
 * 2026-11-30 - voda-voca - 비밀번호 찾기 화면 배선 검사: 질문 드롭다운, 가입·로그인·찾기·마이페이지, 라우트 (REQ-175)
 * 파일 위치: src/frontend/tests/recovery-ui.test.js
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { matchRoute } from "../js/core/router.js";
import { isTabbarVisible } from "../js/core/nav.js";
import { buildRoutes } from "../js/routes.js";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("질문 칸: 질문 하나만 보이는 드롭다운이고, 처음에는 안내 문구가 선택돼 있다", () => {
  const src = read("js/views/components/security-question-field.js");
  assert.match(src, /h\(\s*"select"/);
  assert.match(src, /SECURITY_QUESTIONS\.map\(/);
  // selected 속성이 있어야 form.reset() 뒤에도 첫 질문이 아니라 안내 문구로 돌아간다
  assert.match(src, /"option",\s*\{\s*value:\s*"",\s*disabled:\s*true,\s*selected:\s*true\s*\},\s*"질문을 골라 주세요"/);
  assert.match(src, /INPUT_CLASS/, "다른 입력 칸과 같은 모양(44px, 다크 모드)");
  assert.match(src, /for:\s*selectId/, "라벨이 드롭다운에 연결된다");
  assert.match(src, /role:\s*"alert"/, "질문을 고르지 않았을 때의 오류");
  assert.match(src, /"aria-invalid"/);
  assert.match(src, /autocomplete:\s*"off"/, "답 칸에 닉네임·비밀번호가 자동 입력되지 않게 한다");
  assert.doesNotMatch(src, /chip|aria-pressed/, "토글 버튼은 쓰지 않는다");
});

test("가입 화면: 질문 칸을 쓰고 질문·답을 보낸다", () => {
  const src = read("js/views/signup.js");
  assert.match(src, /securityQuestionField\(/);
  assert.match(src, /security_question:/);
  assert.match(src, /security_answer:/);
});

test("로그인 화면: 44px 의 비밀번호 찾기 링크가 있고, 재설정 뒤 안내한다", () => {
  const src = read("js/views/login.js");
  const link = src.split("\n").find((line) => line.includes('h("a", { href: "#/reset-password"')) ?? "";
  assert.match(link, /min-h-\[44px\]/);
  assert.match(src, /비밀번호를 잊으셨나요\?/);
  assert.match(src, /query\.reset === "done"/);
});

test("찾기 라우트는 비로그인 전용이고 탭바를 숨긴다", () => {
  const names = ["login", "signup", "reset", "home", "explore", "session", "review", "stats", "ranking", "mypage"];
  const routes = buildRoutes(Object.fromEntries(names.map((name) => [name, () => name])));
  const match = matchRoute(routes, "/reset-password");
  assert.equal(match?.route.access, "guest");
  assert.equal(match?.route.view(), "reset");
  assert.equal(isTabbarVisible("/reset-password", { id: 1 }), false);
  assert.match(read("js/app.js"), /reset:\s*resetPasswordView/);
});

test("찾기 화면: 닉네임·질문·답·새 비밀번호·확인을 받아 로그인 없이 보낸다", () => {
  const src = read("js/views/reset-password-view.js");
  assert.match(src, /id:\s*"nickname"/);
  assert.match(src, /securityQuestionField\(/);
  assert.equal((src.match(/passwordField\(/g) ?? []).length, 2);
  assert.match(src, /"\/auth\/password-reset"/);
  for (const key of ["security_question", "security_answer", "new_password", "new_password_confirm"]) {
    assert.ok(src.includes(key), key);
  }
  assert.match(src, /skipAuthRedirect:\s*true/);
  assert.match(src, /submit\.disabled/, "중복 제출을 막는다");
  assert.match(src, /navigate\("\/login",\s*\{\s*reset:\s*"done"\s*\}\)/);
  assert.match(src, /href:\s*"#\/login"/);
});

test("마이페이지: 질문 카드에서 현재 비밀번호를 확인해 PUT 으로 저장하고 상태를 갱신한다", () => {
  const src = read("js/views/mypage-view.js");
  assert.match(src, /securityQuestionCard\(user\)/);
  assert.match(src, /"\/auth\/me\/security-question"/);
  assert.match(src, /securityQuestionField\(/);
  assert.match(src, /registrationText\(/);
  assert.match(src, /setUser\(/);
});
