/*
 * 2026-11-30 - voda-voca - P1 접근성(a11y) 및 핵심 인터랙션 결함 7건 회귀 방지 테스트
 * 파일 위치: src/frontend/tests/ui-p1-a11y.test.js
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");

test("P1-1: index.html 의 <main id='app'> 에 전역 aria-live 를 걸지 않는다 (하위 영역과 중복 낭독 방지)", () => {
  const html = read("index.html");
  const mainTag = html.match(/<main[^>]*id="app"[^>]*>/)?.[0] ?? "";
  assert.ok(mainTag, "<main id='app'> 이 있어야 한다");
  assert.doesNotMatch(mainTag, /aria-live/, "<main> 전체에 aria-live 를 두면 작은 DOM 변경마다 전체를 다시 읽는다");
});

test("P1-2: 계정 드롭다운은 닫힐 때 포커스를 복구하고, hashchange·세션 만료 시 닫히며, 화살표 키 탐색을 지원한다", () => {
  const app = read("js/app.js");
  assert.match(app, /ArrowDown[\s\S]*?ArrowUp/, "드롭다운 메뉴 항목 간 화살표 키 이동을 지원한다");
  assert.match(app, /function closeAccountMenu[\s\S]*?anchor\.focus\(\)/, "Esc 등으로 닫을 때 트리거 버튼으로 포커스를 돌려준다");
  assert.match(app, /hashchange[\s\S]*?closeAccountMenu\(\)/, "경로가 바뀌면 열려 있던 계정 메뉴를 닫는다");
  assert.match(app, /function onSessionExpired[\s\S]*?closeAccountMenu\(\)/, "세션 만료 시 열려 있던 계정 메뉴를 닫는다");
});

test("P1-2b: 단어 미리보기 시트는 모달 안에서 Tab 키 포커스 순환(Focus Trap)을 유지한다", () => {
  const sheet = read("js/views/components/word-sheet.js");
  assert.match(sheet, /event\.key === "Tab"/, "Tab 키로 모달 밖으로 포커스가 나가지 않게 가둔다");
  assert.match(sheet, /shiftKey/, "Shift+Tab 역방향 순환도 처리한다");
});

test("P1-3: 플래시카드 컨테이너(.flip-scene)는 role='button' 중첩을 피하고 cursor: pointer 를 제공한다", () => {
  const session = read("js/views/study-session-view.js");
  const css = read("css/app.css");
  const sceneLine = session.split("\n").find((l) => l.includes("flip-scene")) ?? "";
  assert.doesNotMatch(sceneLine, /role:\s*"button"/, "내부에 북마크·발음 <button> 이 있으므로 바깥 컨테이너에 role=button 을 중첩하지 않는다");
  assert.match(css, /\.flip-scene\s*\{[^}]*cursor:\s*pointer/s);
});

test("P1-4: 복습함 탭은 role='tabpanel' 및 aria-controls 로 연결되고 탭 전환 후 선택된 탭에 포커스를 유지한다", () => {
  const review = read("js/views/review-view.js");
  assert.match(review, /"aria-controls":/);
  assert.match(review, /role:\s*"tabpanel"/);
  assert.match(review, /"aria-labelledby":/);
  assert.match(review, /querySelector\('\[role="tab"\]\[aria-selected="true"\]'\)\?\.focus\(\)/);
});

test("P1-6: 세션 카드 상단 힌트는 우상단 북마크 버튼과 겹치지 않게 여백을 두고, 피드백 시트는 작은 화면에서 내부 스크롤된다", () => {
  const css = read("css/app.css");
  const hint = css.match(/\.session-hint\s*\{([^}]*)\}/)?.[1] ?? "";
  const sheet = css.match(/\.feedback-sheet\s*\{([^}]*)\}/)?.[1] ?? "";
  assert.match(hint, /padding-inline:\s*36px/);
  assert.match(sheet, /max-height:\s*75dvh/);
  assert.match(sheet, /overflow-y:\s*auto/);
});

test("P1-7: 로그인 429 안내 줄은 평소에 hidden 이고, 질문 칸 setErrors 는 전달된 필드만 갱신하며, 설정 모달 실패 시 다시 시도 버튼을 제공한다", () => {
  const login = read("js/views/login.js");
  const sq = read("js/views/components/security-question-field.js");
  const modal = read("js/views/settings-modal.js");
  assert.match(login, /note\s*=\s*h\("p",\s*\{\s*class:\s*"hidden\b/, "평소에는 hidden 으로 빈 40px 간격을 만들지 않는다");
  assert.match(sq, /"question"\s+in\s+errors/, "answer 오류만 갱신할 때 question 오류를 지우지 않는다");
  assert.match(modal, /다시 시도/, "설정 로드 실패 시 모달 안에서 다시 시도할 수 있다");
});
