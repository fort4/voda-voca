/*
 * 2026-11-30 - voda-voca - 비밀번호 찾기 화면: 닉네임, 가입 때 고른 질문과 답, 새 비밀번호 (REQ-175)
 * 파일 위치: src/frontend/js/views/reset-password-view.js
 */

import { api } from "../core/api.js";
import { brandLogo, button, h } from "../core/dom.js";
import { alertBox, field, passwordField } from "../core/form.js";
import { recoveryErrors, recoveryFailure } from "../core/security-question.js";
import { passwordConfirmState } from "../core/validate.js";
import { securityQuestionField } from "./components/security-question-field.js";

const CONFIRM_TONE_CLASS = { match: "text-emerald-700", mismatch: "text-red-600", empty: "text-zinc-500" };

/**
 * @param {HTMLElement} root
 * @param {{navigate: (path: string, query?: object) => void}} ctx
 */
export function resetPasswordView(root, { navigate }) {
  const nickname = field({ id: "nickname", label: "닉네임", autocomplete: "username" });
  const security = securityQuestionField();
  const next = passwordField({
    id: "new-password",
    label: "새 비밀번호",
    autocomplete: "new-password",
    hint: "8자 이상, 72바이트 이하 (한글은 한 글자가 3바이트)",
  });
  const confirm = passwordField({ id: "new-password-confirm", label: "새 비밀번호 확인", autocomplete: "new-password" });
  const confirmNote = h("p", { id: "new-password-confirm-status", class: "min-h-[1.25rem] text-sm text-zinc-500", "aria-live": "polite" });
  confirm.wrap.insertBefore(confirmNote, confirm.wrap.lastElementChild);
  confirm.input.setAttribute("aria-describedby", `${confirm.input.getAttribute("aria-describedby")} new-password-confirm-status`);

  const inputs = { nickname, next, confirm };
  const banner = alertBox();
  const submit = button({ type: "submit", full: true }, "비밀번호 재설정");

  function renderConfirmNote() {
    const { kind, message } = passwordConfirmState(next.input.value, confirm.input.value);
    confirmNote.textContent = message;
    confirmNote.className = `min-h-[1.25rem] text-sm ${CONFIRM_TONE_CLASS[kind]}`;
  }

  /** @param {Record<string, string|undefined>} messages */
  function showErrors(messages) {
    for (const [name, input] of Object.entries(inputs)) input.setError(messages[name] ?? null);
    security.setErrors(messages);
    if (messages.banner) banner.show(messages.banner);
  }

  async function onSubmit(event) {
    event.preventDefault();
    if (submit.disabled) return;
    banner.hide();
    const v = {
      nickname: nickname.input.value,
      ...security.values(),
      next: next.input.value,
      confirm: confirm.input.value,
    };
    const errors = recoveryErrors(v);
    const invalid = Object.keys(errors).length > 0;
    // 확인란이 틀린 것은 바로 아래 안내 줄이 이미 알리므로 같은 문장을 두 번 보이지 않는다
    if (errors.confirm && passwordConfirmState(v.next, v.confirm).kind === "mismatch") delete errors.confirm;
    showErrors(errors);
    if (invalid) return;

    submit.disabled = true;
    try {
      await api("/auth/password-reset", {
        method: "POST",
        body: {
          nickname: v.nickname.trim(),
          security_question: v.question,
          security_answer: v.answer,
          new_password: v.next,
          new_password_confirm: v.confirm,
        },
        skipAuthRedirect: true,
      });
      navigate("/login", { reset: "done" });
    } catch (error) {
      showErrors(recoveryFailure(error));
    } finally {
      submit.disabled = false;
    }
  }

  for (const [name, input] of Object.entries(inputs)) {
    input.input.addEventListener("input", () => {
      input.setError(null);
      if (name !== "nickname") renderConfirmNote();
    });
  }

  root.append(
    h(
      "section",
      { class: "mx-auto max-w-sm space-y-6 pt-6 rise-in" },
      h(
        "div",
        { class: "space-y-2 text-center" },
        brandLogo("lg"),
        h("h1", { class: "text-title tracking-tight text-zinc-900" }, "비밀번호 찾기"),
        h("p", { class: "text-sm text-zinc-500" }, "가입할 때 고른 질문에 답하면 새 비밀번호를 정할 수 있어요."),
      ),
      h(
        "div",
        { class: "card tone-accent" },
        h(
          "form",
          { class: "space-y-4", novalidate: true, onsubmit: onSubmit },
          nickname.wrap,
          security.wrap,
          next.wrap,
          confirm.wrap,
          banner.el,
          submit,
        ),
      ),
      h(
        "p",
        { class: "text-center text-sm text-zinc-500" },
        "비밀번호가 기억났나요? ",
        h("a", { href: "#/login", class: "focus-ring inline-flex min-h-[44px] min-w-[44px] items-center justify-center font-semibold text-indigo-600 hover:text-indigo-700" }, "로그인"),
      ),
    ),
  );
  nickname.input.focus();
}
