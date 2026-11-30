/*
 * 2026-11-30 - voda-voca - P0 시각·레이아웃·사양 버그 6건 회귀 방지 테스트
 * 파일 위치: src/frontend/tests/ui-p0-fixes.test.js
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRouter } from "../js/core/router.js";

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");

test("P0-1: 피드백 시트는 다크 모드의 반투명 --ok-soft/--bad-soft 아래에 불투명 --surface 바탕을 깔아 뒤 선택지가 비치지 않는다", () => {
  const css = read("css/app.css");
  const correct = css.match(/\.feedback-sheet--correct\s*\{([^}]*)\}/)?.[1] ?? "";
  const wrong = css.match(/\.feedback-sheet--wrong\s*\{([^}]*)\}/)?.[1] ?? "";
  assert.match(correct, /var\(--surface\)/, "정답 시트에 불투명 표면 바탕이 있어야 한다");
  assert.match(wrong, /var\(--surface\)/, "오답 시트에 불투명 표면 바탕이 있어야 한다");
});

test("P0-2: 플래시카드(.flip-card)는 CSS Grid 겹침(grid-area: 1 / 1)과 position: relative 면을 써서 긴 예문에도 높이가 자동 확장된다", () => {
  const css = read("css/app.css");
  const card = css.match(/\.flip-card\s*\{([^}]*)\}/)?.[1] ?? "";
  const face = css.match(/\.flip-face\s*\{([^}]*)\}/)?.[1] ?? "";
  assert.match(card, /display:\s*grid/);
  assert.match(face, /position:\s*relative/, "북마크 슬롯 기준점은 유지한다");
  assert.match(face, /grid-area:\s*1\s*\/\s*1/);
  assert.doesNotMatch(face, /position:\s*absolute/, "absolute 면은 카드 높이를 고정해 긴 글자가 넘친다");
});

test("P0-3: SweetAlert2 유효성 메시지(.swal2-validation-message), 성공 아이콘 마스크, 다크 확인 버튼이 테마 토큰과 일체화된다", () => {
  const css = read("css/app.css");
  assert.match(css, /\.swal2-validation-message\s*\{[^}]*background:\s*var\(--bad-soft\)/s);
  assert.match(css, /\.swal2-success-circular-line-left[\s\S]*?background-color:\s*transparent\s*!important/);
  assert.match(css, /html\.dark\s+\.swal2-styled\.swal2-confirm:not\(\.swal2-danger\)\s*\{[^}]*background-color:\s*var\(--btn-primary-bg\)\s*!important/s);
});

test("P0-4: 단어 미리보기 시트는 예문 뜻(example_meaning)을 표시하고, 헤더·검색창을 고정한 채 목록만 스크롤한다", () => {
  const sheet = read("js/views/components/word-sheet.js");
  assert.match(sheet, /word\.example_meaning/, "단어 시트 행에 예문 뜻(example_meaning)을 조건부 렌더링해야 한다");
  assert.match(sheet, /flex\s+flex-col\s+overflow-hidden/, "시트 패널은 flex-col + overflow-hidden 으로 상단을 고정한다");
  assert.match(sheet, /overflow-y-auto\s+overscroll-contain/, "단어 목록 영역만 내부 스크롤한다");
});

test("P0-5: 라우터는 화면을 그릴 때 문서 스크롤을 맨 위(0, 0)로 초기화한다", () => {
  const scrolled = [];
  const prevScrollTo = globalThis.scrollTo;
  const prevLocation = globalThis.location;
  globalThis.scrollTo = (x, y) => scrolled.push([x, y]);
  globalThis.location = { hash: "#/explore", replace: () => {} };
  try {
    const root = { replaceChildren: () => {} };
    const router = createRouter({
      routes: [{ pattern: "/explore", access: "any", view: () => {} }],
      root,
      getUser: () => ({ id: 1 }),
    });
    router.render();
    assert.deepEqual(scrolled, [[0, 0]]);
  } finally {
    globalThis.scrollTo = prevScrollTo;
    globalThis.location = prevLocation;
  }
});

test("P0-6: :focus-visible 규칙은 요소 고유의 모서리 반경(알약 칩 999px 등)을 10px 로 덮어쓰지 않는다", () => {
  const css = read("css/app.css");
  const focusRule = css.match(/\.focus-ring:focus-visible[\s\S]*?\{([^}]*)\}/)?.[1] ?? "";
  assert.ok(focusRule.includes("outline:"), "포커스 링 규칙이 존재해야 한다");
  assert.doesNotMatch(focusRule, /border-radius:\s*10px/, "고정 border-radius 가 알약 칩과 원형 버튼을 변형시키면 안 된다");
});
