/*
 * 2026-11-05 - voda-voca - 세션 완료 화면: 요약 문구, 통계 칸, 틀린 단어 목록, 다음 행동 버튼
 * 파일 위치: src/frontend/js/views/components/session-result.js
 */

import { button, h, icon } from "../../core/dom.js";
import { completeCopy } from "../../core/session-view-model.js";
import { iconBadge } from "./card-heading.js";

/** 지표 이름별 아이콘과 의미 색 */
const STAT_STYLES = {
  "정답률": ["target", "tone-accent"],
  "맞힌 문제": ["check", "tone-ok"],
  "최대 콤보": ["flame", "tone-activity"],
  "새로 숙련": ["sparkles", "tone-words"],
};

function statCell({ label, value }) {
  const [iconName, tone] = STAT_STYLES[label] ?? ["circle", "tone-accent"];
  return h("div", { class: `stat-cell ${tone}` }, iconBadge(iconName), h("div", { class: "stat-value" }, value), h("div", { class: "stat-label" }, label));
}

/**
 * @param {{summary: object, onRestart: () => void, onHome: () => void, onReviewWrong?: () => void}} opts
 * @returns {HTMLElement}
 */
export function renderSessionResult({ summary, onRestart, onHome, onReviewWrong }) {
  const copy = completeCopy(summary);
  const gridClass = copy.stats.length === 4 ? "stat-grid stat-grid--4" : "stat-grid";
  return h(
    "section",
    { class: "session-card rise-in" },
    h("div", { class: "trophy-badge" }, icon("trophy", "h-7 w-7")),
    h("h2", { class: "text-title tracking-tight" }, copy.title),
    h("p", { class: "session-context" }, copy.subtitle),
    summary.answered
      ? h(
          "div",
          { class: gridClass },
          copy.stats.map(statCell),
        )
      : null,
    copy.showWrongList
      ? h(
          "div",
          { class: "wrong-list tone-wrong" },
          h("p", { class: "text-sm font-semibold" }, "다시 볼 단어"),
          summary.wrongItems.map((item) => h("div", { class: "wrong-row" }, h("strong", { class: "shrink-0" }, item.term), h("span", { class: "min-w-0 text-right break-words" }, item.meaning))),
        )
      : null,
    h(
      "div",
      { class: "flex w-full flex-col gap-2 pt-2" },
      button({ variant: "primary", full: true, onClick: onRestart }, "한 번 더 하기"),
      copy.showWrongList && onReviewWrong
        ? button({ variant: "secondary", full: true, onClick: onReviewWrong }, icon("rotate-ccw", "h-4 w-4"), "복습함에서 오답 확인")
        : null,
      button({ variant: "secondary", full: true, onClick: onHome }, "홈으로"),
    ),
  );
}
