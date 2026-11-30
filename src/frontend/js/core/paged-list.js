/*
 * 2026-11-27 - voda-voca - 쪽 단위 목록: 한 쪽씩 받아 목록을 바꿔 넣는 상태 관리, 이전·다음 버튼 모델, 표시 개수 고르기 (DOM 없는 순수 로직, REQ-018, REQ-129)
 * 파일 위치: src/frontend/js/core/paged-list.js
 */

/** 복습함 목록 한 쪽의 단어 수로 고를 수 있는 값 */
export const REVIEW_PAGE_SIZES = Object.freeze([5, 10, 20]);

/** 고른 적이 없을 때의 단어 수 */
export const REVIEW_PAGE_SIZE = 10;

/** 고른 단어 수를 브라우저에 저장하는 키 (두 탭이 함께 쓴다) */
export const PAGE_SIZE_KEY = "voda.review.page_size";

const normalizePageSize = (value) => (REVIEW_PAGE_SIZES.includes(Number(value)) ? Number(value) : REVIEW_PAGE_SIZE);

/** @param {{getItem(key: string): string|null}|undefined} storage 조회 실패·깨진 값은 기본값 */
export function loadPageSize(storage) {
  try {
    return normalizePageSize(storage?.getItem(PAGE_SIZE_KEY));
  } catch {
    return REVIEW_PAGE_SIZE;
  }
}

/** @param {{setItem(key: string, value: string): void}|undefined} storage @param {number} size */
export function savePageSize(storage, size) {
  try {
    storage?.setItem(PAGE_SIZE_KEY, String(normalizePageSize(size)));
  } catch {
    // 저장소를 못 써도(비공개 창 등) 화면은 그대로 동작한다
  }
}

/** 개수 고르기가 의미 있는지. 가장 작은 값 이하이면 어느 값을 골라도 목록이 같다. */
export function showPageSizeChoice(total) {
  return total > REVIEW_PAGE_SIZES[0];
}

/** 전체 개수의 쪽 수. 비어 있어도 1쪽이다. */
function pageCountOf(total, size) {
  return Math.max(1, Math.ceil(total / size));
}

/**
 * 이전·다음 줄의 상태. 한 쪽에 다 들어가면 보이지 않는다.
 * @param {{page: number, total: number, size?: number, busy?: boolean}} state
 */
export function pagerModel({ page, total, size = REVIEW_PAGE_SIZE, busy = false }) {
  const count = pageCountOf(total, size);
  return {
    show: total > size,
    label: `${page} / ${count}`,
    prevDisabled: busy || page <= 1,
    nextDisabled: busy || page >= count,
  };
}

/**
 * 받은 첫 쪽에서 시작해 요청한 쪽으로 바꿔 넣는다.
 * 불러오는 동안은 기존 목록을 유지하고 다른 요청을 받지 않아 응답이 뒤섞이지 않는다.
 * dispose() 뒤에 도착한 응답과 실패는 알리지 않는다.
 *
 * @template T
 * @param {{
 *   first: {items: T[], total: number},
 *   fetchPage: (page: number) => Promise<{items: T[], total: number}>,
 *   onChange: (change: {moved: boolean, totalChanged: boolean}) => void,
 *   onError: (error: unknown) => void,
 *   size?: number,
 * }} options
 */
export function createPagedList({ first, fetchPage, onChange, onError, size = REVIEW_PAGE_SIZE }) {
  let state = { items: first.items, total: first.total, page: 1, busy: false };
  let disposed = false;

  /** 요청한 쪽을 받는다. 그 사이 목록이 줄어 없는 쪽이 됐으면 마지막 쪽을 다시 받는다. */
  async function load(page) {
    const result = await fetchPage(page);
    const last = pageCountOf(result.total, size);
    if (result.items.length > 0 || page <= last) return { ...result, page };
    return { ...(await fetchPage(last)), page: last };
  }

  return {
    get state() {
      return state;
    },

    /** @param {number} page */
    async goTo(page) {
      if (disposed || state.busy || page === state.page || page < 1 || page > pageCountOf(state.total, size)) return;
      const before = state;
      state = { ...state, busy: true };
      onChange({ moved: false, totalChanged: false });
      try {
        const next = await load(page);
        if (disposed) return;
        state = { items: next.items, total: next.total, page: next.page, busy: false };
        onChange({ moved: next.page !== before.page, totalChanged: next.total !== before.total });
      } catch (error) {
        if (disposed) return;
        state = before;
        onChange({ moved: false, totalChanged: false });
        onError(error);
      }
    },

    dispose() {
      disposed = true;
    },
  };
}

/**
 * 같은 쪽 크기를 함께 쓰는 목록 묶음(복습함의 탭들). 크기를 바꾸면 모든 목록의 1쪽을 받은 뒤 한꺼번에 바꿔,
 * 일부만 실패해 탭마다 크기가 달라지는 일이 없게 한다. 받는 중에 다시 고르면 마지막 선택만 반영한다.
 *
 * @template T
 * @param {{
 *   first: Record<string, {items: T[], total: number}>,
 *   size: number,
 *   fetchPage: (id: string, page: number, size: number) => Promise<{items: T[], total: number}>,
 *   onChange: (id: string, change: {moved: boolean, totalChanged: boolean}) => void,
 *   onResize: () => void,
 *   onError: (error: unknown) => void,
 * }} options onResize 는 크기 바꾸기가 시작되거나 끝날 때(성공·실패·취소) 부른다
 */
export function createPagedGroup({ first, size, fetchPage, onChange, onResize, onError }) {
  const ids = Object.keys(first);
  let current = size;
  /** @type {number|null} 받는 중인 새 크기 */
  let pending = null;
  /** 가장 최근의 크기 바꾸기 번호. 이보다 앞선 요청의 결과는 버린다 */
  let latest = 0;
  let disposed = false;

  const createLists = (pages, pageSize) =>
    Object.fromEntries(
      ids.map((id) => [
        id,
        createPagedList({
          first: pages[id],
          size: pageSize,
          fetchPage: (page) => fetchPage(id, page, pageSize),
          onChange: (change) => onChange(id, change),
          onError,
        }),
      ]),
    );
  let lists = createLists(first, current);
  const disposeLists = () => Object.values(lists).forEach((list) => list.dispose());

  return {
    get size() {
      return current;
    },

    get pendingSize() {
      return pending;
    },

    /** 크기를 바꾸는 동안은 busy 다. @param {string} id */
    state(id) {
      const { state } = lists[id];
      return pending === null ? state : { ...state, busy: true };
    },

    /** @param {string} id @param {number} page */
    async goTo(id, page) {
      if (pending === null) await lists[id].goTo(page);
    },

    /** @param {number} next */
    async setSize(next) {
      if (disposed || !REVIEW_PAGE_SIZES.includes(next) || next === (pending ?? current)) return;
      const request = ++latest;
      pending = next === current ? null : next;
      onResize();
      if (pending === null) return; // 받는 중에 지금 크기로 되돌렸다
      try {
        const pages = await Promise.all(ids.map((id) => fetchPage(id, 1, next)));
        if (disposed || request !== latest) return;
        disposeLists();
        lists = createLists(Object.fromEntries(ids.map((id, i) => [id, pages[i]])), next);
        current = next;
        pending = null;
        onResize();
      } catch (error) {
        if (disposed || request !== latest) return;
        pending = null;
        onResize();
        onError(error);
      }
    },

    dispose() {
      disposed = true;
      disposeLists();
    },
  };
}
