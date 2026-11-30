/*
 * 2026-11-30 - voda-voca - P2 모바일 UX·동선·아코디언·아이콘 통일 회귀 방지 테스트
 * 파일 위치: src/frontend/tests/ui-p2-ux.test.js
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");

test("P2-4 & 결정 4: 홈과 피드백 시트에서 이모지(🎉, 😅, 👍, 🤔)를 쓰지 않고 Lucide 아이콘으로 통일한다", () => {
  for (const file of ["js/views/home-view.js", "js/core/session-view-model.js", "js/views/components/feedback-sheet.js"]) {
    assert.doesNotMatch(read(file), /🎉|😅|👍|🤔/, `${file} 에 이모지가 남아 있으면 안 된다`);
  }
  assert.match(read("js/views/components/feedback-sheet.js"), /icon\(tone\.iconName/);
});

test("P2-2 & 결정 2 (홈 B안): 퀴즈 출제 설정은 기본 접힘(<details>) 요약 줄로 제공해 첫 화면 CTA 도달성을 높이고, 목표 단위를 '단어'로 통일한다", () => {
  const quizOpts = read("js/views/components/quiz-options.js");
  assert.match(quizOpts, /"details"/, "퀴즈 세부 옵션을 접고 펼칠 수 있는 details 요소를 쓴다");
  assert.match(quizOpts, /"summary"/, "현재 출제 방향·형식 요약을 summary 에 표시한다");
  const home = read("js/views/home-view.js");
  assert.match(home, /단어 남았어요/, "남은 목표 단위를 '단어'로 통일한다");
  assert.doesNotMatch(home, /문항 남았어요/);
});

test("P2-1 & P2-5 & 결정 3 (복습함·완료 동선): 복습함은 주 행동(primary) 1개 원칙을 지키고 북마크 해제 버튼을 제공하며, 완료 화면에서 오답 복습으로 이동할 수 있다", () => {
  const review = read("js/views/review-view.js");
  assert.match(review, /due\.ready\s*\?\s*"secondary"\s*:\s*"primary"/, "오늘 복습이 활성이면 탭 복습 버튼은 secondary 로 낮춘다");
  assert.match(review, /bookmarkButton\(/, "복습함 북마크 탭 행에서 바로 북마크를 해제할 수 있다");
  const studyNav = read("js/views/components/study-nav.js");
  assert.match(studyNav, /loadQuizOptions/, "복습함 세션도 저장된 퀴즈 방향·형식 설정을 따른다");
  const result = read("js/views/components/session-result.js");
  assert.match(result, /onReviewWrong/, "완료 화면에 오답 복습 이동 콜백이 연결된다");
});

test("P2-7 & 결정 3 (마이페이지 아코디언): 비밀번호 변경과 비밀번호 찾기 질문 카드는 접기/펼치기(<details>)로 정리하고 순위 보기는 버튼 스타일을 쓴다", () => {
  const mypage = read("js/views/mypage-view.js");
  const detailsCount = (mypage.match(/h\(\s*"details"/g) ?? []).length;
  assert.equal(detailsCount, 2, "비밀번호 변경·비밀번호 찾기 질문 2개 카드를 아코디언(<details>)으로 접어 둔다");
  assert.match(mypage, /href:\s*"#\/stats\/ranking"[^}]*btn\s+btn-secondary/, "순위 보기 링크를 보조 버튼 스타일로 통일한다");
});

test("P2-3: 360px 좁은 화면에서 3열 세그먼트 줄바꿈 방지, 설정 폼 세로 스택, 완료 통계 4칸 2x2 격자를 지원한다", () => {
  const css = read("css/app.css");
  assert.match(css, /\.segmented\.grid-cols-3\s+\.segment\s*\{[^}]*white-space:\s*nowrap/s);
  assert.match(css, /\.stat-grid--4\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/s);
  const settingsForm = read("js/views/components/settings-form.js");
  assert.match(settingsForm, /flex-col[\s\S]*?sm:flex-row/);
});

test("P2-4 (탐색 UX): 조건에 맞는 단어장이 없을 때 '필터 초기화' 버튼을 제공하고, 최초 렌더링 이후에는 rise-in 깜빡임을 반복하지 않는다", () => {
  const explore = read("js/views/explore-view.js");
  assert.match(explore, /필터 초기화/);
  assert.match(explore, /this\.initialPaint/);
});

test("P2-8: CSV 파일 입력에 file:bg-zinc-100 스타일을 적용하고, 소개 화면 단어장 칩은 호버 테두리 변화를 두지 않는다", () => {
  const forms = read("js/views/components/content-forms.js");
  assert.match(forms, /file:bg-zinc-100/);
  const landing = read("js/views/landing-view.js");
  assert.doesNotMatch(landing, /word-item/, "소개 화면의 안내용 칩에 인터랙티브 .word-item 을 쓰지 않는다");
});
