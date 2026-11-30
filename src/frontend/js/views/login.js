/*
 * 2026-11-02 - voda-voca - 로그인 화면: 닉네임 + 비밀번호 단일 폼, 401 안내, 429 시 버튼 비활성화와 초 단위 카운트다운, 비밀번호 찾기 링크 (REQ-001, REQ-121, REQ-175)
 * 파일 위치: src/frontend/js/views/login.js
 */

import { api } from "../core/api.js";
import { formatRetry } from "../core/format.js";
import { field, passwordField, alertBox } from "../core/form.js";
import { brandLogo, button, h } from "../core/dom.js";
import { setUser } from "../core/state.js";
import { toast } from "../core/toast.js";
import { safeNext } from "../core/router.js";
import { mapFieldErrors } from "../core/validate.js";

/**
 * @param {HTMLElement} root
 * @param {{query: Record<string, string>, navigate: (path: string, query?: object) => void}} ctx
 * @returns {() => void} 화면을 떠날 때 타이머를 정리한다
 */
export function loginView(root, { query, navigate }) {
  const nickname = field({ id: "nickname", label: "닉네임", autocomplete: "username" });
  const password = passwordField({ id: "password", label: "비밀번호", autocomplete: "current-password" });
  const banner = alertBox();
  const note = h("p", { class: "hidden text-sm text-zinc-500", "aria-live": "polite" });
  const submit = button({ type: "submit", full: true }, "로그인");

  let timer = null;
  let retryUntil = 0;

  /** 429 대기 중에는 제출 버튼을 막고, 남은 초를 안내한다. */
  function tick() {
    const left = Math.ceil((retryUntil - Date.now()) / 1000);
    if (left <= 0) {
      stopCooldown();
      return;
    }
    note.textContent = formatRetry(left);
    note.classList.remove("hidden");
  }

  function startCooldown(seconds) {
    stopCooldown();
    retryUntil = Date.now() + seconds * 1000;
    submit.disabled = true;
    tick();
    timer = setInterval(tick, 1000);
  }

  function stopCooldown() {
    if (timer !== null) clearInterval(timer);
    timer = null;
    submit.disabled = false;
    note.textContent = "";
    note.classList.add("hidden");
  }

  async function onSubmit(event) {
    event.preventDefault();
    banner.hide();
    const nicknameValue = nickname.input.value.trim();
    const passwordValue = password.input.value;
    nickname.setError(nicknameValue ? null : "닉네임을 입력해 주세요.");
    password.setError(passwordValue ? null : "비밀번호를 입력해 주세요.");
    if (!nicknameValue || !passwordValue) return;

    submit.disabled = true;
    try {
      const user = await api("/auth/login", {
        method: "POST",
        body: { nickname: nicknameValue, password: passwordValue },
        skipAuthRedirect: true,
      });
      setUser(user);
      toast(`${user.nickname}님, 환영합니다!`);
      navigate(safeNext(query.next));
    } catch (error) {
      if (error.status === 429) {
        banner.show("로그인 시도가 너무 많습니다. 잠시 후 다시 시도해 주세요.");
        startCooldown(error.retryAfter ?? 60);
        return;
      }
      if (error.status === 401) {
        password.input.value = "";
        password.hide();
        banner.show(error.detail);
      } else if (error.status === 422) {
        const mapped = mapFieldErrors(error.fields, ["nickname", "password"]);
        nickname.setError(mapped.nickname ?? null);
        password.setError(mapped.password ?? null);
        banner.show(mapped._form ?? "입력값을 확인해 주세요.");
      } else {
        banner.show(error.detail);
      }
    } finally {
      if (timer === null) submit.disabled = false;
    }
  }

  const form = h(
    "form",
    { class: "space-y-4", novalidate: true, onsubmit: onSubmit },
    nickname.wrap,
    password.wrap,
    banner.el,
    note,
    submit,
    h(
      "p",
      { class: "text-center text-sm" },
      h("a", { href: "#/reset-password", class: "focus-ring inline-flex min-h-[44px] items-center justify-center font-semibold text-indigo-600 hover:text-indigo-700" }, "비밀번호를 잊으셨나요?"),
    ),
  );

  root.append(
    h(
      "section",
      { class: "mx-auto max-w-sm space-y-6 pt-6 rise-in" },
      h(
        "div",
        { class: "space-y-2 text-center" },
        brandLogo("lg"),
        h("h1", { class: "text-title tracking-tight text-zinc-900" }, "다시 만나서 반가워요"),
        h("p", { class: "text-sm text-zinc-500" }, "닉네임과 비밀번호로 로그인하세요."),
      ),
      h(
        "div",
        { class: "card tone-accent" },
        form,
      ),
      h(
        "p",
        { class: "text-center text-sm text-zinc-500" },
        "아직 계정이 없나요? ",
        h("a", { href: "#/signup", class: "focus-ring inline-flex min-h-[44px] min-w-[44px] items-center justify-center font-semibold text-indigo-600 hover:text-indigo-700" }, "회원가입"),
      ),
    ),
  );

  if (query.signup === "done") toast("가입이 완료되었습니다. 로그인해 주세요.");
  if (query.reset === "done") toast("비밀번호를 다시 정했어요. 새 비밀번호로 로그인해 주세요.");
  nickname.input.focus();
  return () => stopCooldown();
}
