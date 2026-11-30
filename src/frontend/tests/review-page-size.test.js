/*
 * 2026-11-30 - voda-voca - 복습함 목록 표시 개수 단위 테스트: 5·10·20 선택, 브라우저 저장, 두 탭을 1쪽부터 다시 받기 (REQ-018, REQ-129)
 * 파일 위치: src/frontend/tests/review-page-size.test.js
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  PAGE_SIZE_KEY,
  REVIEW_PAGE_SIZES,
  createPagedGroup,
  loadPageSize,
  pagerModel,
  savePageSize,
  showPageSizeChoice,
} from "../js/core/paged-list.js";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const tick = () => new Promise((resolve) => setImmediate(resolve));

const pageOf = (total, page, size) => ({
  items: Array.from({ length: Math.max(0, Math.min(size, total - (page - 1) * size)) }, (_, i) => (page - 1) * size + i + 1),
  total,
});

const memoryStorage = (initial = {}) => {
  const data = new Map(Object.entries(initial));
  return { data, getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, String(value)) };
};

/** 두 탭(a: 23개, b: 12개)을 10개씩 받은 상태. 응답 시점은 테스트가 정한다 */
function setup() {
  const calls = [];
  const events = [];
  const group = createPagedGroup({
    first: { a: pageOf(23, 1, 10), b: pageOf(12, 1, 10) },
    size: 10,
    fetchPage: (id, page, size) => new Promise((resolve, reject) => calls.push({ id, page, size, resolve, reject })),
    onChange: (id, change) => events.push({ type: "change", id, ...change }),
    onResize: () => events.push({ type: "resize", size: group.size, pending: group.pendingSize }),
    onError: (error) => events.push({ type: "error", error }),
  });
  /** calls[from] 부터의 요청에 두 탭의 정상 응답을 돌려준다 */
  const answer = (from) => {
    for (const call of calls.slice(from, from + 2)) call.resolve(pageOf(call.id === "a" ? 23 : 12, call.page, call.size));
  };
  return { group, calls, events, answer };
}

test("표시 개수는 5·10·20개다", () => {
  assert.deepEqual([...REVIEW_PAGE_SIZES], [5, 10, 20]);
});

test("저장한 개수를 읽고, 없거나 허용하지 않는 값이면 10개다", () => {
  assert.equal(loadPageSize(memoryStorage()), 10);
  assert.equal(loadPageSize(memoryStorage({ [PAGE_SIZE_KEY]: "5" })), 5);
  assert.equal(loadPageSize(memoryStorage({ [PAGE_SIZE_KEY]: "20" })), 20);
  for (const broken of ["30", "0", "abc", "", "10.5"]) assert.equal(loadPageSize(memoryStorage({ [PAGE_SIZE_KEY]: broken })), 10, broken);
  assert.equal(PAGE_SIZE_KEY, "voda.review.page_size");
});

test("저장소가 없거나 막혀 있어도 10개로 동작한다", () => {
  const blocked = {
    getItem() {
      throw new Error("blocked");
    },
    setItem() {
      throw new Error("blocked");
    },
  };
  assert.equal(loadPageSize(undefined), 10);
  assert.equal(loadPageSize(blocked), 10);
  assert.doesNotThrow(() => savePageSize(blocked, 5));
  assert.doesNotThrow(() => savePageSize(undefined, 5));
});

test("허용하는 개수만 저장한다", () => {
  const storage = memoryStorage();
  savePageSize(storage, 20);
  assert.equal(storage.data.get(PAGE_SIZE_KEY), "20");
  savePageSize(storage, 30);
  assert.equal(storage.data.get(PAGE_SIZE_KEY), "10");
});

test("개수 고르기는 단어가 5개를 넘을 때만 보인다", () => {
  assert.equal(showPageSizeChoice(0), false);
  assert.equal(showPageSizeChoice(5), false);
  assert.equal(showPageSizeChoice(6), true);
});

test("쪽 수는 고른 개수를 기준으로 계산한다", () => {
  assert.equal(pagerModel({ page: 1, total: 12, size: 5 }).label, "1 / 3");
  assert.equal(pagerModel({ page: 1, total: 12, size: 20 }).show, false);
  assert.equal(pagerModel({ page: 1, total: 6, size: 5 }).show, true);
});

test("처음에는 받은 첫 쪽과 개수를 그대로 쓰고 서버를 부르지 않는다", () => {
  const { group, calls } = setup();
  assert.equal(group.size, 10);
  assert.equal(group.pendingSize, null);
  assert.deepEqual(group.state("b"), { items: pageOf(12, 1, 10).items, total: 12, page: 1, busy: false });
  assert.equal(calls.length, 0);
});

test("쪽 넘기기는 고른 개수로 해당 탭만 받는다", async () => {
  const { group, calls } = setup();
  const done = group.goTo("a", 2);
  assert.deepEqual(calls.map((c) => [c.id, c.page, c.size]), [["a", 2, 10]]);
  calls[0].resolve(pageOf(23, 2, 10));
  await done;
  assert.equal(group.state("a").page, 2);
  assert.equal(group.state("b").page, 1);
});

test("개수를 바꾸면 두 탭 모두 1쪽부터 다시 받는다", async () => {
  const { group, calls, events, answer } = setup();
  const moved = group.goTo("a", 3);
  calls[0].resolve(pageOf(23, 3, 10));
  await moved;

  const done = group.setSize(5);
  assert.deepEqual(calls.slice(1).map((c) => [c.id, c.page, c.size]), [["a", 1, 5], ["b", 1, 5]]);
  assert.equal(group.size, 10, "받기 전에는 이전 개수");
  assert.equal(group.pendingSize, 5);
  assert.equal(group.state("a").page, 3, "받는 동안은 보던 목록");
  assert.equal(group.state("a").busy, true, "받는 동안은 쪽 넘기기를 잠근다");
  answer(1);
  await done;

  assert.equal(group.size, 5);
  assert.equal(group.pendingSize, null);
  assert.deepEqual(group.state("a"), { items: pageOf(23, 1, 5).items, total: 23, page: 1, busy: false });
  assert.deepEqual(group.state("b"), { items: pageOf(12, 1, 5).items, total: 12, page: 1, busy: false });
  assert.deepEqual(events.filter((e) => e.type === "resize"), [
    { type: "resize", size: 10, pending: 5 },
    { type: "resize", size: 5, pending: null },
  ]);

  group.goTo("a", 5);
  assert.deepEqual([calls.at(-1).page, calls.at(-1).size], [5, 5], "바꾼 뒤의 쪽 넘기기는 새 개수");
});

test("개수를 바꾸는 동안의 쪽 넘기기는 무시한다", () => {
  const { group, calls } = setup();
  group.setSize(20);
  group.goTo("a", 2);
  assert.equal(calls.length, 2);
});

test("같은 개수와 허용하지 않는 개수는 요청하지 않는다", async () => {
  const { group, calls, events } = setup();
  for (const size of [10, 30, 0]) await group.setSize(size);
  assert.equal(calls.length, 0);
  assert.equal(events.length, 0);
});

test("실패하면 이전 개수와 보던 쪽을 유지하고 알린 뒤 다시 고를 수 있다", async () => {
  const { group, calls, events } = setup();
  const moved = group.goTo("a", 2);
  calls[0].resolve(pageOf(23, 2, 10));
  await moved;

  const done = group.setSize(5);
  const error = new Error("offline");
  calls[1].resolve(pageOf(23, 1, 5));
  calls[2].reject(error);
  await done;

  assert.equal(group.size, 10);
  assert.equal(group.pendingSize, null);
  assert.deepEqual(group.state("a"), { items: pageOf(23, 2, 10).items, total: 23, page: 2, busy: false });
  assert.deepEqual(events.slice(-2), [{ type: "resize", size: 10, pending: null }, { type: "error", error }]);
  group.setSize(5);
  assert.equal(calls.length, 5);
});

test("받는 중에 다시 고르면 마지막 선택을 따르고 늦은 응답은 버린다", async () => {
  const { group, events, answer } = setup();
  const first = group.setSize(5);
  const second = group.setSize(20);
  assert.equal(group.pendingSize, 20);
  answer(2);
  await second;
  const settled = events.length;
  answer(0);
  await first;
  assert.equal(group.size, 20);
  assert.equal(group.state("a").items.length, 20);
  assert.equal(events.length, settled);
});

test("받는 중에 지금 개수로 되돌리면 바꾸기를 취소한다", async () => {
  const { group, calls, events, answer } = setup();
  const first = group.setSize(5);
  await group.setSize(10);
  assert.equal(group.pendingSize, null);
  assert.equal(group.state("a").busy, false);
  assert.equal(calls.length, 2);
  const settled = events.length;
  answer(0);
  await first;
  assert.equal(group.size, 10);
  assert.equal(events.length, settled);
});

test("개수를 바꾸기 전에 요청한 쪽이 늦게 와도 새 목록을 덮지 않는다", async () => {
  const { group, calls, events, answer } = setup();
  const moved = group.goTo("a", 2);
  const resized = group.setSize(5);
  answer(1);
  await resized;
  const settled = events.length;
  calls[0].resolve(pageOf(23, 2, 10));
  await moved;
  assert.deepEqual(group.state("a"), { items: pageOf(23, 1, 5).items, total: 23, page: 1, busy: false });
  assert.equal(events.length, settled);
});

test("화면을 떠난 뒤의 응답과 실패는 알리지 않는다", async () => {
  for (const settle of [(call) => call.resolve(pageOf(23, 1, 5)), (call) => call.reject(new Error("late"))]) {
    const { group, calls, events } = setup();
    const done = group.setSize(5);
    const moved = group.setSize(5);
    const before = events.length;
    group.dispose();
    calls.forEach(settle);
    await done;
    await moved;
    await tick();
    assert.equal(events.length, before);
    await group.setSize(20);
    await group.goTo("a", 2);
    assert.equal(calls.length, 2);
  }
});

test("복습함은 저장한 개수로 첫 쪽을 받고, 고른 값을 저장한다", () => {
  const view = read("js/views/review-view.js");
  assert.match(view, /loadPageSize\(globalThis\.localStorage\)/);
  assert.match(view, /savePageSize\(globalThis\.localStorage, this\.lists\.size\)/);
  assert.match(view, /createPagedGroup\(/);
  assert.doesNotMatch(view, /size: REVIEW_PAGE_SIZE/, "고정 개수로 받지 않는다");
});

test("복습함의 개수 고르기는 라벨이 있는 44px 드롭다운이며 다시 그려도 포커스를 지킨다", () => {
  const view = read("js/views/review-view.js");
  assert.match(view, /"label", \{ for: PAGE_SIZE_SELECT_ID/);
  assert.match(view, /"한 쪽에"/);
  assert.match(view, /"select"/);
  assert.match(view, /min-h-\[44px\]/);
  assert.match(view, /REVIEW_PAGE_SIZES\.map\(/);
  assert.match(view, /showPageSizeChoice\(/);
  assert.match(view, /sizeSelect\?\.focus\(\{ preventScroll: true \}\)/);
});
