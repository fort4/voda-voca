/*
 * 2026-11-30 - voda-voca - 비밀번호 찾기 입력 모델 테스트: 질문 목록, 답 검증, 재설정·등록 입력 판정, 서버 오류 배치 (REQ-175)
 * 파일 위치: src/frontend/tests/security-question.test.js
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  SECURITY_QUESTIONS,
  recoveryErrors,
  recoveryFailure,
  registrationText,
  securityQuestionErrors,
  securityQuestionFailure,
  validateSecurityAnswer,
  validateSecurityQuestion,
} from "../js/core/security-question.js";

test("질문은 태어난 도시, 첫 애완동물 이름, 가장 좋아하는 음식 세 개이고 코드가 서버와 같다", () => {
  assert.deepEqual(
    SECURITY_QUESTIONS.map((q) => [q.id, q.label]),
    [
      ["birth_city", "태어난 도시"],
      ["first_pet", "첫 애완동물 이름"],
      ["favorite_food", "가장 좋아하는 음식"],
    ],
  );
});

test("질문은 셋 중 하나를 골라야 한다", () => {
  assert.equal(validateSecurityQuestion("first_pet"), null);
  for (const value of [null, "", "mother_name"]) assert.match(validateSecurityQuestion(value), /질문을 골라/);
});

test("답은 공백을 뺀 값이 1자 이상, 72바이트 이하다", () => {
  assert.equal(validateSecurityAnswer("빵"), null);
  assert.equal(validateSecurityAnswer(" ".concat(Array(24).fill("가").join(" "))), null);
  for (const blank of ["", "   "]) assert.match(validateSecurityAnswer(blank), /답을 입력/);
  assert.match(validateSecurityAnswer("가".repeat(25)), /72바이트/);
});

const RESET = {
  nickname: "학습자",
  question: "birth_city",
  answer: "서울",
  next: "brand-new-pass",
  confirm: "brand-new-pass",
};

test("재설정 입력이 모두 맞으면 오류가 없다", () => {
  assert.deepEqual(recoveryErrors(RESET), {});
});

test("재설정 입력의 빠진 값은 그 칸의 오류다", () => {
  const errors = recoveryErrors({ nickname: " ", question: null, answer: "", next: "short", confirm: "" });
  assert.deepEqual(Object.keys(errors).sort(), ["answer", "confirm", "next", "nickname", "question"]);
  assert.equal(recoveryErrors({ ...RESET, confirm: "another-pass" }).confirm, "비밀번호가 일치하지 않습니다.");
});

test("재설정 실패: 불일치는 칸이 아니라 배너에, 422 는 칸에 보인다", () => {
  const detail = "닉네임, 질문, 답 중에서 맞지 않는 것이 있습니다.";
  assert.deepEqual(recoveryFailure({ status: 400, code: "RECOVERY_MISMATCH", detail }), { banner: detail });
  assert.deepEqual(
    recoveryFailure({
      status: 422,
      detail: "x",
      fields: [
        { field: "new_password", message: "너무 짧아요" },
        { field: "security_answer", message: "답을 입력해 주세요." },
        { field: null, message: "기타" },
      ],
    }),
    { next: "너무 짧아요", answer: "답을 입력해 주세요.", banner: "기타" },
  );
});

test("재설정 429 는 기다릴 시간을 분 단위로 알린다 (1분 미만은 초)", () => {
  assert.deepEqual(recoveryFailure({ status: 429, detail: "많아요.", retryAfter: 899 }), {
    banner: "많아요. (약 15분 뒤에 다시 시도)",
  });
  assert.deepEqual(recoveryFailure({ status: 429, detail: "많아요.", retryAfter: 30 }), {
    banner: "많아요. (30초 뒤에 다시 시도)",
  });
  assert.deepEqual(recoveryFailure({ status: 429, detail: "많아요.", retryAfter: null }), { banner: "많아요." });
});

test("그 밖의 실패는 서버 문구를 배너에 보인다", () => {
  assert.deepEqual(recoveryFailure({ status: 0, detail: "인터넷 연결을 확인해 주세요." }), {
    banner: "인터넷 연결을 확인해 주세요.",
  });
});

test("마이페이지 등록: 질문·답·현재 비밀번호가 모두 필요하다", () => {
  assert.deepEqual(securityQuestionErrors({ question: "first_pet", answer: "초코", current: "pw" }), {});
  assert.deepEqual(Object.keys(securityQuestionErrors({ question: null, answer: "", current: "" })).sort(), [
    "answer",
    "current",
    "question",
  ]);
});

test("마이페이지 등록 실패: 현재 비밀번호 불일치는 그 칸에, 429 는 배너에", () => {
  assert.deepEqual(securityQuestionFailure({ status: 400, code: "CURRENT_PASSWORD_MISMATCH", detail: "틀림" }), {
    current: "틀림",
  });
  assert.deepEqual(securityQuestionFailure({ status: 429, detail: "많아요.", retryAfter: 42 }), {
    banner: "많아요. (42초 뒤에 다시 시도)",
  });
  assert.deepEqual(
    securityQuestionFailure({ status: 422, fields: [{ field: "current_password", message: "필요" }] }),
    { current: "필요" },
  );
});

test("등록 상태 문구: 등록한 질문 이름을 보이고, 없으면 등록을 권한다", () => {
  assert.equal(registrationText("first_pet"), "등록한 질문: 첫 애완동물 이름");
  assert.match(registrationText(null), /아직 등록하지 않았어요/);
  assert.match(registrationText(undefined), /아직 등록하지 않았어요/);
});
