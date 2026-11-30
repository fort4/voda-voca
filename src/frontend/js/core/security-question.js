/*
 * 2026-11-30 - voda-voca - 비밀번호 찾기 입력 모델: 질문 목록, 답 검증, 재설정·등록 입력 판정, 서버 오류 배치 (DOM 없는 순수 로직, REQ-175)
 * 파일 위치: src/frontend/js/core/security-question.js
 */

import { utf8ByteLength } from "./format.js";
import { LIMITS, passwordConfirmState, validatePassword } from "./validate.js";

/** 질문 코드(서버 schemas/auth.py 의 SecurityQuestion)와 화면 문구. */
export const SECURITY_QUESTIONS = Object.freeze([
  Object.freeze({ id: "birth_city", label: "태어난 도시" }),
  Object.freeze({ id: "first_pet", label: "첫 애완동물 이름" }),
  Object.freeze({ id: "favorite_food", label: "가장 좋아하는 음식" }),
]);

/** 서버 필드 이름 → 화면 입력 이름 */
const FIELD_INPUT = {
  nickname: "nickname",
  security_question: "question",
  security_answer: "answer",
  new_password: "next",
  new_password_confirm: "confirm",
  current_password: "current",
};

/** @param {string|null|undefined} id @returns {string|null} */
export function validateSecurityQuestion(id) {
  return SECURITY_QUESTIONS.some((q) => q.id === id) ? null : "질문을 골라 주세요.";
}

/**
 * 서버처럼 모든 공백을 뺀 값으로 길이를 본다 (답은 공백·대소문자를 구분하지 않는다).
 * @param {string} value
 * @returns {string|null}
 */
export function validateSecurityAnswer(value) {
  const normalized = value.normalize("NFC").toLowerCase().replace(/\s/g, "");
  if (!normalized) return "답을 입력해 주세요.";
  if (utf8ByteLength(normalized) > LIMITS.PASSWORD_MAX_BYTES) {
    return `답은 ${LIMITS.PASSWORD_MAX_BYTES}바이트(한글 약 24자) 이하여야 합니다.`;
  }
  return null;
}

/** 값이 있는 항목만 남긴다. @param {Record<string, string|null>} entries */
const onlyErrors = (entries) => Object.fromEntries(Object.entries(entries).filter(([, message]) => message));

/**
 * 비밀번호 재설정을 보내기 전의 확인. 문제가 없으면 빈 객체.
 * @param {{nickname: string, question: string|null, answer: string, next: string, confirm: string}} values
 * @returns {Record<string, string>}
 */
export function recoveryErrors({ nickname, question, answer, next, confirm }) {
  let confirmError = null;
  if (!confirm) confirmError = "새 비밀번호를 한 번 더 입력해 주세요.";
  else if (passwordConfirmState(next, confirm).kind !== "match") confirmError = "비밀번호가 일치하지 않습니다.";
  return onlyErrors({
    nickname: nickname.trim() ? null : "닉네임을 입력해 주세요.",
    question: validateSecurityQuestion(question),
    answer: validateSecurityAnswer(answer),
    next: validatePassword(next),
    confirm: confirmError,
  });
}

/**
 * 마이페이지의 질문 등록·변경을 보내기 전의 확인.
 * @param {{question: string|null, answer: string, current: string}} values
 * @returns {Record<string, string>}
 */
export function securityQuestionErrors({ question, answer, current }) {
  return onlyErrors({
    question: validateSecurityQuestion(question),
    answer: validateSecurityAnswer(answer),
    current: current ? null : "현재 비밀번호를 입력해 주세요.",
  });
}

/** @param {number|null|undefined} seconds */
function waitText(seconds) {
  if (!seconds) return "";
  return seconds < 60 ? ` (${seconds}초 뒤에 다시 시도)` : ` (약 ${Math.ceil(seconds / 60)}분 뒤에 다시 시도)`;
}

/**
 * 429·422·그 밖의 실패를 어디에 보일지 정한다. 입력 칸에 속하지 않는 오류는 banner.
 * @param {{status: number, detail?: string, retryAfter?: number|null, fields?: Array<{field: string|null, message: string}>}} error
 * @returns {Record<string, string|undefined>}
 */
function placeFailure(error) {
  if (error.status === 429) return { banner: `${error.detail}${waitText(error.retryAfter)}` };
  if (error.status !== 422) return { banner: error.detail };
  const placed = {};
  for (const { field, message } of error.fields ?? []) {
    const key = FIELD_INPUT[field] ?? "banner";
    if (!placed[key]) placed[key] = message;
  }
  return placed;
}

/**
 * 비밀번호 재설정 실패. 닉네임·질문·답의 불일치는 어느 것인지 알 수 없어 배너에 보인다.
 * @param {Parameters<typeof placeFailure>[0] & {code?: string|null}} error
 */
export function recoveryFailure(error) {
  return placeFailure(error);
}

/**
 * 마이페이지의 질문 저장 실패.
 * @param {Parameters<typeof placeFailure>[0] & {code?: string|null}} error
 */
export function securityQuestionFailure(error) {
  if (error.code === "CURRENT_PASSWORD_MISMATCH") return { current: error.detail };
  return placeFailure(error);
}

/** 마이페이지에 보일 등록 상태. @param {string|null|undefined} id @returns {string} */
export function registrationText(id) {
  const question = SECURITY_QUESTIONS.find((q) => q.id === id);
  return question
    ? `등록한 질문: ${question.label}`
    : "아직 등록하지 않았어요. 등록하면 비밀번호를 잊었을 때 다시 정할 수 있어요.";
}
