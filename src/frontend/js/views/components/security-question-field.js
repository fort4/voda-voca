/*
 * 2026-11-30 - voda-voca - 비밀번호 찾기 질문 칸: 질문 드롭다운(세 개 중 하나)과 답 입력 (가입·찾기·마이페이지 공용, REQ-175)
 * 파일 위치: src/frontend/js/views/components/security-question-field.js
 */

import { h } from "../../core/dom.js";
import { INPUT_CLASS, field } from "../../core/form.js";
import { SECURITY_QUESTIONS } from "../../core/security-question.js";

/**
 * @param {{idPrefix?: string, onChange?: () => void}} [opts] onChange 는 질문을 고르거나 답을 고칠 때 부른다
 * @returns {{wrap: HTMLElement, values: () => {question: string|null, answer: string},
 *   setErrors: (errors: {question?: string, answer?: string}) => void, reset: () => void}}
 */
export function securityQuestionField({ idPrefix = "security", onChange = () => {} } = {}) {
  const selectId = `${idPrefix}-question`;
  const errorId = `${idPrefix}-question-error`;
  const error = h("p", { id: errorId, class: "hidden text-sm text-red-600", role: "alert" });
  const answer = field({
    id: `${idPrefix}-answer`,
    label: "답",
    autocomplete: "off",
    hint: "띄어쓰기와 대소문자는 구분하지 않아요.",
  });

  const select = /** @type {HTMLSelectElement} */ (
    h(
      "select",
      { id: selectId, name: selectId, class: INPUT_CLASS, "aria-describedby": errorId },
      // 첫 항목이 disabled 면 브라우저는 다음 질문을 고른다. selected 를 줘야 처음과 form.reset() 뒤에 안내 문구가 보인다
      h("option", { value: "", disabled: true, selected: true }, "질문을 골라 주세요"),
      SECURITY_QUESTIONS.map((question) => h("option", { value: question.id }, question.label)),
    )
  );

  function setQuestionError(message) {
    error.textContent = message || "";
    error.classList.toggle("hidden", !message);
    select.setAttribute("aria-invalid", message ? "true" : "false");
    select.classList.toggle("border-red-500", Boolean(message));
  }

  select.addEventListener("change", () => {
    setQuestionError(null);
    onChange();
  });

  answer.input.addEventListener("input", () => {
    answer.setError(null);
    onChange();
  });

  const wrap = h(
    "div",
    { class: "space-y-3" },
    h(
      "div",
      { class: "space-y-1" },
      h("label", { for: selectId, class: "block text-sm font-medium text-zinc-700" }, "비밀번호 찾기 질문"),
      select,
      error,
    ),
    answer.wrap,
  );

  return {
    wrap,
    values: () => ({ question: select.value || null, answer: answer.input.value }),
    setErrors: (errors = {}) => {
      if ("question" in errors) setQuestionError(errors.question ?? null);
      if ("answer" in errors) answer.setError(errors.answer ?? null);
    },
    reset: () => {
      select.value = "";
      answer.input.value = "";
      setQuestionError(null);
      answer.setError(null);
    },
  };
}
