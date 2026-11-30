/*
 * 2026-11-26 - voda-voca - 마이페이지 화면: 계정 정보, 순위 공개 설정, 비밀번호 변경, 비밀번호 찾기 질문, 회원 탈퇴 (계정 메뉴에서 연다, REQ-122, REQ-164, REQ-173, REQ-175)
 * 파일 위치: src/frontend/js/views/mypage-view.js
 */

import { api } from "../core/api.js";
import { button, h, icon } from "../core/dom.js";
import { alertBox, passwordField } from "../core/form.js";
import { passwordChangeErrors, passwordChangeFailure, profileView } from "../core/mypage-model.js";
import { RANKING_VISIBILITY_NOTE, createRankingVisibility } from "../core/ranking-model.js";
import { registrationText, securityQuestionErrors, securityQuestionFailure } from "../core/security-question.js";
import { getUser, setUser } from "../core/state.js";
import { toast } from "../core/toast.js";
import { passwordConfirmState } from "../core/validate.js";
import { cardHeading } from "./components/card-heading.js";
import { securityQuestionField } from "./components/security-question-field.js";

const CONFIRM_TONE_CLASS = { match: "text-emerald-700", mismatch: "text-red-600", empty: "text-zinc-500" };

/**
 * @param {HTMLElement} root
 * @param {{withdraw: () => void}} ctx withdraw 는 확인 두 단계를 거쳐 탈퇴한다 (app.js)
 */
export function myPageView(root, { withdraw }) {
  const user = getUser();
  if (!user) return; // 라우터가 로그인 사용자만 들여보낸다
  root.append(
    h(
      "div",
      { class: "stack pb-4" },
      h("h1", { class: "text-title tracking-tight text-zinc-900" }, "마이페이지"),
      profileCard(profileView(user)),
      rankingCard(),
      passwordCard(user),
      securityQuestionCard(user),
      withdrawCard(withdraw),
    ),
  );
}

/** @param {ReturnType<typeof profileView>} view */
function profileCard(view) {
  return h(
    "section",
    { class: "card tone-accent flex items-center gap-3", "aria-label": "계정 정보" },
    h("span", { class: "avatar-badge", "aria-hidden": "true" }, view.initial),
    h(
      "div",
      { class: "min-w-0" },
      h("p", { class: "break-all text-base font-bold text-zinc-900" }, view.nickname),
      view.joined ? h("p", { class: "text-xs text-zinc-500" }, `가입일 ${view.joined}`) : null,
    ),
  );
}

/** 순위 공개 스위치. 누르는 즉시 저장한다 (REQ-173). */
function rankingCard() {
  const status = h("span", { class: "block text-xs text-zinc-500", "aria-live": "polite" }, "불러오는 중");
  const row = /** @type {HTMLButtonElement} */ (
    h(
      "button",
      { type: "button", role: "switch", "aria-checked": "false", class: "pref-row focus-ring min-h-[44px]", disabled: true, onclick: onToggle },
      h("span", { class: "min-w-0 flex-1" }, h("span", { class: "block text-body font-semibold text-zinc-900" }, "순위에 공개"), status),
      h("span", { class: "switch-track", "aria-hidden": "true" }, h("span", { class: "switch-thumb" })),
    )
  );
  const visibility = createRankingVisibility({ api, onChange: paint });

  /** @param {{value: boolean|null, busy: boolean, failed: boolean}} state */
  function paint({ value, busy, failed }) {
    // 저장 중에는 비활성화하지 않는다 (키보드 포커스를 잃는다). 중복 입력은 저장소가 무시한다.
    row.disabled = value === null && !failed;
    row.setAttribute("aria-checked", String(value === true));
    row.setAttribute("aria-busy", String(busy));
    if (failed) status.textContent = "설정을 불러오지 못했어요. 눌러서 다시 시도해 주세요.";
    else if (value === null) status.textContent = "불러오는 중";
    else status.textContent = value ? "공개 중이에요" : "비공개예요";
  }

  async function onToggle() {
    if (!(await visibility.toggle())) toast("저장하지 못했어요. 다시 시도해 주세요.", "error");
  }

  visibility.load();
  return h(
    "section",
    { class: "card tone-accent space-y-3" },
    cardHeading({ iconName: "trophy", title: "학습 순위" }),
    h("p", { class: "text-xs text-zinc-500" }, RANKING_VISIBILITY_NOTE),
    row,
    h("a", { href: "#/stats/ranking", class: "btn btn-secondary btn-full focus-ring" }, "순위 보기"),
  );
}

/** @param {() => void} withdraw */
function withdrawCard(withdraw) {
  return h(
    "section",
    { class: "card tone-wrong space-y-3" },
    cardHeading({ iconName: "user-x", title: "회원 탈퇴" }),
    h("p", { class: "text-sm text-zinc-700" }, "계정과 북마크, 학습 기록이 영구 삭제됩니다. 되돌릴 수 없습니다."),
    button({ variant: "danger-soft", full: true, onClick: withdraw }, "회원 탈퇴"),
  );
}

/** @param {{nickname: string}} user */
function passwordCard(user) {
  const current = passwordField({ id: "current-password", label: "현재 비밀번호", autocomplete: "current-password" });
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

  const fields = { current, next, confirm };
  const banner = alertBox();
  const submit = button({ type: "submit", full: true }, "비밀번호 변경");

  const values = () => ({ current: current.input.value, next: next.input.value, confirm: confirm.input.value });

  function renderConfirmNote() {
    const { kind, message } = passwordConfirmState(next.input.value, confirm.input.value);
    confirmNote.textContent = message;
    confirmNote.className = `min-h-[1.25rem] text-sm ${CONFIRM_TONE_CLASS[kind]}`;
  }

  /** @param {Record<string, string|undefined>} messages */
  function showErrors(messages) {
    for (const [name, field] of Object.entries(fields)) field.setError(messages[name] ?? null);
    if (messages.banner) banner.show(messages.banner);
  }

  async function onSubmit(event) {
    event.preventDefault();
    if (submit.disabled) return;
    banner.hide();
    const v = values();
    const errors = passwordChangeErrors(v);
    // 확인란이 틀린 것은 바로 아래 안내 줄이 이미 알리므로 같은 문장을 두 번 보이지 않는다
    if (errors.confirm && passwordConfirmState(v.next, v.confirm).kind === "mismatch") delete errors.confirm;
    showErrors(errors);
    if (Object.keys(passwordChangeErrors(v)).length > 0) return;

    submit.disabled = true;
    try {
      await api("/auth/me/password", {
        method: "PUT",
        body: { current_password: v.current, new_password: v.next, new_password_confirm: v.confirm },
      });
      form.reset();
      for (const field of Object.values(fields)) field.hide();
      renderConfirmNote();
      toast("비밀번호를 바꿨어요");
    } catch (error) {
      if (error.status !== 401) showErrors(passwordChangeFailure(error)); // 401 은 공통 처리(로그인 화면)로 간다
    } finally {
      submit.disabled = false;
    }
  }

  for (const [name, field] of Object.entries(fields)) {
    field.input.addEventListener("input", () => {
      field.setError(null);
      if (name !== "current") renderConfirmNote();
    });
  }

  const form = /** @type {HTMLFormElement} */ (
    h(
      "form",
      { class: "space-y-4", novalidate: true, onsubmit: onSubmit },
      // 비밀번호 관리자가 어느 계정의 비밀번호인지 알 수 있게 닉네임을 함께 둔다
      h("input", { type: "text", name: "username", autocomplete: "username", value: user.nickname, class: "hidden", readonly: true, tabindex: "-1", "aria-hidden": "true" }),
      current.wrap,
      next.wrap,
      confirm.wrap,
      banner.el,
      submit,
    )
  );

  return h(
    "details",
    { class: "card tone-accent group" },
    h(
      "summary",
      { class: "focus-ring flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-2" },
      cardHeading({ iconName: "lock", title: "비밀번호 변경" }),
      icon("chevron-down", "h-5 w-5 text-zinc-400 transition-transform group-open:rotate-180"),
    ),
    h(
      "div",
      { class: "space-y-4 pt-3" },
      h("p", { class: "text-xs text-zinc-500" }, "바꾸면 다른 기기에서 로그인한 상태는 해제됩니다."),
      form,
    ),
  );
}

/**
 * 비밀번호 찾기 질문 등록·변경 (REQ-175). 저장한 답은 다시 보여 주지 않는다.
 * @param {{nickname: string, security_question?: string|null}} user
 */
function securityQuestionCard(user) {
  const security = securityQuestionField();
  const current = passwordField({ id: "question-current-password", label: "현재 비밀번호", autocomplete: "current-password" });
  const status = h("p", { class: "text-sm font-semibold text-zinc-900", "aria-live": "polite" }, registrationText(user.security_question));
  const banner = alertBox();
  const submit = button({ type: "submit", full: true }, "질문 저장");

  /** @param {Record<string, string|undefined>} messages */
  function showErrors(messages) {
    security.setErrors(messages);
    current.setError(messages.current ?? null);
    if (messages.banner) banner.show(messages.banner);
  }

  async function onSubmit(event) {
    event.preventDefault();
    if (submit.disabled) return;
    banner.hide();
    const v = { ...security.values(), current: current.input.value };
    const errors = securityQuestionErrors(v);
    showErrors(errors);
    if (Object.keys(errors).length > 0) return;

    submit.disabled = true;
    try {
      await api("/auth/me/security-question", {
        method: "PUT",
        body: { current_password: v.current, security_question: v.question, security_answer: v.answer },
      });
      setUser({ ...getUser(), security_question: v.question });
      status.textContent = registrationText(v.question);
      security.reset();
      form.reset();
      current.hide();
      toast("비밀번호 찾기 질문을 저장했어요");
    } catch (error) {
      if (error.status !== 401) showErrors(securityQuestionFailure(error)); // 401 은 공통 처리(로그인 화면)로 간다
    } finally {
      submit.disabled = false;
    }
  }

  current.input.addEventListener("input", () => current.setError(null));

  const form = /** @type {HTMLFormElement} */ (
    h(
      "form",
      { class: "space-y-4", novalidate: true, onsubmit: onSubmit },
      h("input", { type: "text", name: "username", autocomplete: "username", value: user.nickname, class: "hidden", readonly: true, tabindex: "-1", "aria-hidden": "true" }),
      security.wrap,
      current.wrap,
      banner.el,
      submit,
    )
  );

  return h(
    "details",
    { class: "card tone-accent group" },
    h(
      "summary",
      { class: "focus-ring flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-2" },
      cardHeading({ iconName: "key-round", title: "비밀번호 찾기 질문" }),
      icon("chevron-down", "h-5 w-5 text-zinc-400 transition-transform group-open:rotate-180"),
    ),
    h(
      "div",
      { class: "space-y-4 pt-3" },
      status,
      form,
    ),
  );
}
