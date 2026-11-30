/*
 * 2026-11-30 - voda-voca - P3 디자인 시스템 일관성·타이포그래피·CSS 위생 회귀 방지 테스트
 * 파일 위치: src/frontend/tests/ui-p3-system.test.js
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");

test("P3-1: index.html 브랜드명은 임의 픽셀(text-[17px]) 대신 text-lead 토큰을 쓰고, 통계·순위 숫자는 tabular-nums 로 정렬한다", () => {
  const html = read("index.html");
  assert.doesNotMatch(html, /text-\[\d+px\]/, "index.html 에도 임의 픽셀 글자 크기를 두지 않는다");
  assert.match(html, /brand-name\s+text-lead/);
  assert.match(read("js/views/stats-view.js"), /tabular-nums/);
  assert.match(read("js/views/ranking-view.js"), /tabular-nums/);
  assert.match(read("js/views/stats-view.js"), /rounded-full\s+bg-indigo-50[^"]*"\s*\},\s*"학습 중"/, "통계의 학습 중 표시도 홈·탐색과 같은 알약 배지로 통일한다");
});

test("P3-2: 하단 탭바는 safe-area-inset-bottom 을 페이지 하단 여백에 반영하고 탭바 숨김 화면에서는 하단 여백을 줄인다", () => {
  const css = read("css/app.css");
  assert.match(css, /\.page\s*\{[^}]*safe-area-inset-bottom/);
  assert.match(css, /body\.no-tabbar\s+\.page\s*\{[^}]*padding-bottom:/);
  assert.match(read("js/views/components/bottom-nav.js"), /no-tabbar/);
});

test("P3-3: 테마 전환 시 모바일 브라우저 상단 주소창 색상(meta[name='theme-color'])도 함께 동기화한다", () => {
  const theme = read("js/core/theme.js");
  assert.match(theme, /theme-color/);
  assert.match(theme, /#0f1115/);
});

test("P3-4 & P3-5: 다크 모드에서 .btn-danger-soft:hover 는 더 밝아지고, 미사용 .choice-selected 규칙은 제거된다", () => {
  const css = read("css/app.css");
  assert.match(css, /html\.dark\s+\.btn-danger-soft:hover:not\(:disabled\)\s*\{[^}]*brightness\(1\.12\)/);
  assert.doesNotMatch(css, /\.choice-selected\b/);
});
