/*
 * 2026-11-10 - voda-voca - 학습 설정 폼: 퀴즈·플래시카드 문항 수와 오늘의 목표를 칩으로 고른다. 계정 메뉴의 설정 모달 안에서 쓴다 (REQ-147)
 * 파일 위치: src/frontend/js/views/components/settings-form.js
 */

import { h } from "../../core/dom.js";
import { SETTING_ROWS } from "../../core/settings-model.js";

/**
 * @param {{settings: {quiz_count: number, flashcard_count: number, daily_goal: number, options: number[]},
 *          onChange: (key: string, value: number) => void}} opts
 * @returns {HTMLElement}
 */
export function renderSettingsForm({ settings, onChange }) {
  return h(
    "div",
    { class: "space-y-3" },
    ...SETTING_ROWS.map((row) =>
      h(
        "div",
        { class: "flex flex-col items-stretch justify-between gap-2 sm:flex-row sm:items-center sm:gap-3", role: "group", "aria-label": row.label },
        h("span", { class: "text-body font-semibold text-zinc-900" }, row.label),
        h(
          "div",
          { class: "grid flex-1 sm:max-w-[15rem] gap-2", style: `grid-template-columns: repeat(${settings.options.length}, minmax(0, 1fr))` },
          ...settings.options.map((value) =>
            h(
              "button",
              {
                type: "button",
                class: "chip focus-ring min-h-[44px] w-full",
                "aria-pressed": String(settings[row.key] === value),
                "data-setting": `${row.key}:${value}`,
                onclick: () => onChange(row.key, value),
              },
              String(value),
            ),
          ),
        ),
      ),
    ),
  );
}
