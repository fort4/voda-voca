/*
 * 2026-11-05 - voda-voca - 복습함 화면: 북마크·오답 단어 목록(탭, 5·10·20개씩 쪽 넘기기)과 복습 전용 세션 시작
 * 파일 위치: src/frontend/js/views/review-view.js
 */

import { api } from "../core/api.js";
import { createBookmarkStore } from "../core/bookmark-store.js";
import { appendNodes, button, clear, h, icon, refreshIcons } from "../core/dom.js";
import { loadMode, saveMode } from "../core/home-model.js";
import { REVIEW_PAGE_SIZES, createPagedGroup, loadPageSize, pagerModel, savePageSize, showPageSizeChoice } from "../core/paged-list.js";
import { bookmarkRow, dueSource, initialReviewTab, reviewSources } from "../core/review-model.js";
import { toast } from "../core/toast.js";
import { bookmarkButton } from "./components/bookmark-button.js";
import { cardHeading, iconBadge } from "./components/card-heading.js";
import { mountLoader } from "./components/loader.js";
import { renderModeToggle } from "./components/mode-toggle.js";
import { phoneticLine } from "./components/phonetic-line.js";
import { posTag } from "./components/pos-tag.js";
import { openSession } from "./components/study-nav.js";

const TABS = [
  { id: "bookmarks", label: "북마크", path: "/bookmarks", iconName: "bookmark", tone: "tone-activity" },
  { id: "wrong", label: "틀린 단어", path: "/study/wrong-words", iconName: "rotate-ccw", tone: "tone-wrong" },
];

const PAGE_SIZE_SELECT_ID = "review-page-size";

/** 두 목록의 첫 페이지와 오늘 복습 개수를 함께 읽는다. 총 개수가 곧 시작 가능 여부의 기준이다. 통계 실패는 카드만 "불러오는 중"으로 둔다. */
async function loadFirstPages() {
  const size = loadPageSize(globalThis.localStorage);
  const [bookmarks, wrong] = await Promise.all(TABS.map((tab) => api(tab.path, { query: { page: 1, size } })));
  const stats = await api("/study/stats").catch(() => null);
  return { bookmarks, wrong, size, dueCount: stats ? stats.due_review_count : null };
}

/**
 * @param {HTMLElement} root
 * @param {{navigate: (path: string, query?: Record<string, string>) => void, query?: Record<string, string>}} ctx
 * @returns {() => void}
 */
export function reviewView(root, ctx) {
  let panel = null;
  const dispose = mountLoader(root, loadFirstPages, (pages) => {
    panel = new ReviewPanel(pages, ctx);
    root.append(panel.element);
  });
  return () => {
    dispose();
    panel?.dispose();
  };
}

class ReviewPanel {
  constructor(pages, ctx) {
    this.ctx = ctx;
    this.active = initialReviewTab(ctx.query);
    this.mode = loadMode(globalThis.localStorage);
    // 탭마다 보던 쪽을 따로 기억하고, 한 쪽의 단어 수는 함께 쓴다
    this.lists = createPagedGroup({
      first: { bookmarks: pages.bookmarks, wrong: pages.wrong },
      size: pages.size,
      fetchPage: (id, page, size) => api(TABS.find((tab) => tab.id === id).path, { query: { page, size } }),
      onChange: (id, change) => this.onListChange(id, change),
      onResize: () => this.onResize(),
      onError: (error) => toast(error?.detail ?? "목록을 불러오지 못했어요.", "error"),
    });
    this.dueCount = pages.dueCount;
    this.bookmarks = createBookmarkStore({ api });
    this.body = h("div", { class: "space-y-4" });
    this.element = h("div", { class: "stack pb-4" }, h("h1", { class: "text-title tracking-tight text-zinc-900" }, "복습함"), this.body);
    this.paint();
  }

  setMode(next) {
    this.mode = next;
    saveMode(globalThis.localStorage, next);
  }

  paint() {
    const sizeHadFocus = Boolean(this.sizeSelect) && document.activeElement === this.sizeSelect;
    clear(this.body);
    const sources = reviewSources({ bookmarkCount: this.lists.state("bookmarks").total, wrongCount: this.lists.state("wrong").total });
    const source = sources.find((s) => s.id === this.active);
    const due = dueSource(this.dueCount);
    const { iconName, tone } = TABS.find((t) => t.id === this.active);
    this.listElement = h("div", { id: `review-panel-${this.active}`, role: "tabpanel", "aria-labelledby": `review-tab-${this.active}`, class: `scroll-mt-20 space-y-2 ${tone}` });
    this.pager = pagerModel(this.pagerState()).show ? this.createPager() : null;
    const sizeChoice = showPageSizeChoice(this.lists.state(this.active).total) ? this.createSizeChoice() : null;
    this.sizeSelect = sizeChoice?.select ?? null;
    this.paintList();
    // 개수 고르기가 필요 없거나 한 쪽에 다 들어가면 그 자리는 null 이다. 네이티브 append 는 null 을 "null" 글자로 그리므로 appendNodes 로 거른다.
    appendNodes(
      this.body,
      renderModeToggle({ value: this.mode, onChange: (next) => this.setMode(next) }),
      this.dueCard(),
      h("div", { class: "segmented grid-cols-2", role: "tablist" }, TABS.map((tab) => this.tab(tab, sources))),
      h("section", { class: `card ${tone} space-y-3` }, h("div", { class: "flex items-center gap-3" }, iconBadge(iconName), h("p", { class: "min-w-0 text-sm text-zinc-700" }, source.message)), button({ variant: due.ready ? "secondary" : "primary", full: true, disabled: !source.ready, onClick: () => openSession(this.ctx.navigate, this.mode, this.active) }, icon("play", "h-5 w-5"), "복습 시작")),
      sizeChoice?.element ?? null,
      this.listElement,
      this.pager?.element ?? null,
    );
    // 다시 그려도 드롭다운을 쓰던 키보드 사용자가 위치를 잃지 않게 한다
    if (sizeHadFocus) this.sizeSelect?.focus({ preventScroll: true });
    refreshIcons();
  }

  /** 보고 있는 탭의 쪽 상태. 개수를 바꾸는 중이면 새 개수가 반영되기 전의 값이다. */
  pagerState() {
    return { ...this.lists.state(this.active), size: this.lists.size };
  }

  /** 목록 위의 "한 쪽에" 드롭다운. 받는 중에는 방금 고른 값을 보여 준다. */
  createSizeChoice() {
    const selected = this.lists.pendingSize ?? this.lists.size;
    const select = h(
      "select",
      { id: PAGE_SIZE_SELECT_ID, class: "min-h-[44px] rounded-xl border border-zinc-300 bg-[var(--control)] px-3 text-base text-zinc-900 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-4 focus:ring-indigo-500/15", onchange: (event) => this.lists.setSize(Number(event.target.value)) },
      REVIEW_PAGE_SIZES.map((size) => h("option", { value: size, selected: size === selected }, `${size}개`)),
    );
    const element = h("div", { class: "flex items-center justify-end gap-2" }, h("label", { for: PAGE_SIZE_SELECT_ID, class: "text-sm font-medium text-zinc-700" }, "한 쪽에"), select);
    return { element, select };
  }

  /** 개수 바꾸기가 시작되거나 끝났다. 실패하면 저장값은 이전 개수 그대로다. */
  onResize() {
    savePageSize(globalThis.localStorage, this.lists.size);
    this.paint();
  }

  /** 오늘 복습(SRS) 카드: 복습 예정 시각이 도래한 단어로 바로 세션을 시작한다. */
  dueCard() {
    const due = dueSource(this.dueCount);
    return h("section", { class: "card tone-accent space-y-3" }, cardHeading({ iconName: "calendar-clock", title: "오늘 복습" }), h("p", { class: "text-sm text-zinc-700" }, due.message), button({ variant: "primary", full: true, disabled: !due.ready, onClick: () => openSession(this.ctx.navigate, this.mode, "due") }, icon("play", "h-5 w-5"), "오늘 복습 시작"));
  }

  tab(tab, sources) {
    const on = tab.id === this.active;
    const count = sources.find((s) => s.id === tab.id).count;
    return h(
      "button",
      {
        id: `review-tab-${tab.id}`,
        type: "button",
        role: "tab",
        "aria-selected": String(on),
        "aria-controls": `review-panel-${tab.id}`,
        class: "segment press focus-ring",
        onclick: () => {
          this.active = tab.id;
          this.paint();
          this.body.querySelector('[role="tab"][aria-selected="true"]')?.focus();
        },
      },
      `${tab.label} ${count ?? ""}`.trim(),
    );
  }

  row(r) {
    if (this.active === "bookmarks") this.bookmarks.seed([{ word_id: r.wordId, bookmarked: true }]);
    const star = this.active === "bookmarks"
      ? bookmarkButton({ wordId: r.wordId, term: r.term, store: this.bookmarks, onError: () => toast("북마크를 바꾸지 못했어요. 잠시 후 다시 시도해 주세요.", "error") })
      : null;
    return h(
      "div",
      { class: "surface word-row flex items-center justify-between gap-2 px-4 py-3" },
      h(
        "div",
        { class: "min-w-0 flex-1" },
        h("div", { class: "flex items-baseline justify-between gap-2" }, h("p", { class: "flex min-w-0 flex-wrap items-baseline gap-x-2" }, h("span", { class: "text-base font-semibold text-zinc-900 break-words" }, r.term), posTag(r.pos), phoneticLine(r.phonetic)), h("p", { class: "shrink-0 text-xs text-zinc-500" }, r.source)),
        h("p", { class: "text-sm text-zinc-700" }, r.meaning),
      ),
      star,
    );
  }

  /** 이전·다음 줄. 버튼은 다시 만들지 않고 상태만 바꿔 키보드 포커스를 지킨다. */
  createPager() {
    const id = this.active;
    const move = (step) => this.lists.goTo(id, this.lists.state(id).page + step);
    const prev = button({ variant: "secondary", onClick: () => move(-1) }, icon("chevron-left", "h-4 w-4"), "이전");
    const next = button({ variant: "secondary", onClick: () => move(1) }, "다음", icon("chevron-right", "h-4 w-4"));
    const label = h("p", { class: "text-sm font-semibold text-zinc-700", "aria-live": "polite" });
    const element = h("nav", { class: "flex items-center justify-between gap-3", "aria-label": `${TABS.find((t) => t.id === this.active).label} 목록 쪽 넘기기` }, prev, label, next);
    return { element, prev, next, label };
  }

  /** 보고 있는 탭의 목록이 비었을 때의 안내와 홈으로 가는 버튼. 홈에서 학습해야 두 목록이 채워진다. */
  emptyCard() {
    const message = this.active === "bookmarks" ? "북마크한 단어가 없어요. 학습 중 ★ 를 눌러 모아 보세요." : "틀린 단어가 없어요. 잘하고 있어요!";
    return h("div", { class: "card flex flex-col items-center gap-3 text-center" }, h("p", { class: "text-sm text-zinc-600" }, message), button({ variant: "secondary", onClick: () => this.ctx.navigate("/") }, "홈으로"));
  }

  /** 보고 있는 탭의 목록과 쪽 상태만 다시 그린다. */
  paintList() {
    const { items, busy } = this.lists.state(this.active);
    this.listElement.setAttribute("aria-busy", String(busy));
    this.listElement.replaceChildren(...(items.length === 0 ? [this.emptyCard()] : items.map((item) => this.row(bookmarkRow(item)))));
    if (!this.pager) return;
    const model = pagerModel(this.pagerState());
    // disabled 는 포커스를 잃게 하므로 aria-disabled 로 잠근다. 잠긴 동안의 누름은 목록 상태 관리가 무시한다.
    this.pager.prev.setAttribute("aria-disabled", String(model.prevDisabled));
    this.pager.next.setAttribute("aria-disabled", String(model.nextDisabled));
    this.pager.label.textContent = model.label;
  }

  /** 다른 탭의 늦은 응답은 그 탭의 상태에만 남긴다. 전체 개수가 달라지면 탭 숫자와 시작 카드까지 다시 그린다. */
  onListChange(tabId, { moved, totalChanged }) {
    if (totalChanged) this.paint();
    if (tabId !== this.active) return;
    if (!totalChanged) this.paintList();
    // 아래의 버튼으로 넘겼으면 새 쪽의 첫 줄이 화면 위로 벗어나 있을 수 있다 (상단 헤더 높이만큼 여유)
    if (moved && this.listElement.getBoundingClientRect().top < 80) this.listElement.scrollIntoView({ block: "start" });
  }

  dispose() {
    this.lists.dispose();
  }
}
