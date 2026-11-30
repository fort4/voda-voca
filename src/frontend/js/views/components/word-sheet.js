/*
 * 2026-11-05 - voda-voca - 단어 미리보기 바텀시트: 단어장의 단어를 페이지씩 보여 주고 표제어·뜻으로 검색하며 단어를 북마크한다. 내 단어장이면 단어를 추가·수정·삭제하고 CSV 로 일괄 등록한다 (Esc·바깥 탭·✕ 로 닫기)
 * 파일 위치: src/frontend/js/views/components/word-sheet.js
 */

import { api } from "../../core/api.js";
import { createBookmarkStore } from "../../core/bookmark-store.js";
import { canEditContent, wordSheetEntry } from "../../core/content-model.js";
import { button, h, icon, refreshIcons } from "../../core/dom.js";
import { INPUT_CLASS } from "../../core/form.js";
import { toast } from "../../core/toast.js";
import { SEARCH_DEBOUNCE_MS, SEARCH_MAX_LENGTH, createWordPager, pagerFooter } from "../../core/word-search-model.js";
import { confirmDeleteWord, openImportForm, openWordForm } from "./content-forms.js";
import { bookmarkButton } from "./bookmark-button.js";
import { phoneticLine } from "./phonetic-line.js";
import { posTag } from "./pos-tag.js";

const PAGE_SIZE = 30;

/**
 * @param {{id: number, title: string, is_mine?: boolean}} vocabulary
 * @param {{onWordsChanged?: () => void}} [options] 단어를 바꾼 뒤 부른다 (단어 수 갱신)
 * @returns {void}
 */
export function openWordSheet(vocabulary, { onWordsChanged = () => {} } = {}) {
  const editable = canEditContent(vocabulary);
  const previousFocus = document.activeElement;
  const list = h("div", { class: "space-y-2" });
  const footer = h("div", { class: "pt-2", "aria-live": "polite" });
  let searchTimer;
  const bookmarks = createBookmarkStore({ api });
  const bookmarkFor = (word) =>
    bookmarkButton({ wordId: word.word_id, term: word.term, store: bookmarks, onError: () => toast("북마크를 바꾸지 못했어요. 잠시 후 다시 시도해 주세요.", "error") });

  const pager = createWordPager({
    fetchPage: ({ page, query }) => api(`/vocabularies/${vocabulary.id}/words`, { query: { page, size: PAGE_SIZE, q: query || undefined } }),
    onChange: (event) => {
      if (event.type === "reset") list.replaceChildren();
      if (event.type === "page") {
        bookmarks.seed(event.added);
        list.append(...event.added.map((word) => wordRow(word, bookmarkFor(word), editable ? ownerActions(word) : null)));
      }
      paintFooter();
      refreshIcons();
    },
  });

  /** 단어가 바뀌면 지금 검색어로 다시 받고, 바깥 화면에도 알린다. */
  function afterChange() {
    pager.reload();
    onWordsChanged();
  }

  /** 내 단어의 수정·삭제 버튼. */
  function ownerActions(word) {
    const iconButton = (name, props) => h("button", { type: "button", class: "btn btn-ghost btn-icon focus-ring", ...props }, icon(name, "h-5 w-5"));
    return [
      iconButton("pencil", { "aria-label": `${word.term} 수정`, onclick: async () => (await openWordForm({ vocabularyId: vocabulary.id, word })) && afterChange() }),
      iconButton("trash-2", { "aria-label": `${word.term} 삭제`, onclick: async () => (await confirmDeleteWord(word)) && afterChange() }),
    ];
  }

  const addButtons = editable
    ? h(
        "div",
        { class: "grid grid-cols-2 gap-2" },
        button({ variant: "secondary", onClick: async () => (await openWordForm({ vocabularyId: vocabulary.id })) && afterChange() }, icon("plus", "h-4 w-4"), "단어 추가"),
        button({ variant: "secondary", onClick: async () => (await openImportForm({ vocabularyId: vocabulary.id })) && afterChange() }, icon("upload", "h-4 w-4"), "CSV 등록"),
      )
    : null;

  function paintFooter() {
    const { kind, text } = pagerFooter(pager.state);
    if (kind === "more") {
      footer.replaceChildren(button({ variant: "secondary", full: true, onClick: pager.loadMore }, text));
    } else if (kind === "error") {
      footer.replaceChildren(h("p", { class: "text-sm text-red-600" }, text), button({ variant: "secondary", onClick: pager.loadMore }, "다시 시도"));
    } else {
      footer.replaceChildren(h("p", { class: "text-center text-sm text-zinc-500", "aria-busy": kind === "loading" ? "true" : undefined }, text));
    }
  }

  const searchInput = /** @type {HTMLInputElement} */ (
    h("input", {
      type: "search",
      class: INPUT_CLASS,
      placeholder: "표제어 또는 뜻 검색",
      "aria-label": "표제어 또는 뜻 검색",
      autocomplete: "off",
      autocapitalize: "none",
      enterkeyhint: "search",
      maxlength: SEARCH_MAX_LENGTH,
      oninput: () => {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(() => pager.search(searchInput.value), SEARCH_DEBOUNCE_MS);
      },
      onkeydown: (event) => {
        if (event.key !== "Enter" || event.isComposing) return; // 한글 조합을 끝내는 Enter 는 지나친다
        clearTimeout(searchTimer);
        pager.search(searchInput.value);
      },
    })
  );

  const close = () => {
    clearTimeout(searchTimer);
    document.removeEventListener("keydown", onKey);
    overlay.remove();
    previousFocus?.focus?.();
  };
  const onKey = (event) => {
    // 위에 입력·확인 모달이 열려 있으면 Esc·Tab 은 모달이 처리한다 (토스트는 모달이 아니다)
    if (document.querySelector(".swal2-popup:not(.swal2-toast)")) return;
    if (event.key === "Escape") {
      close();
      return;
    }
    if (event.key === "Tab") {
      const focusables = [...panel.querySelectorAll('button:not(:disabled), input:not(:disabled), [tabindex]:not([tabindex="-1"])')];
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  };

  const panel = h(
    "div",
    { class: "surface rise-in flex flex-col overflow-hidden w-full max-w-lg rounded-b-none sm:rounded-2xl p-4 sm:p-6", role: "dialog", "aria-modal": "true", "aria-label": `${vocabulary.title} ${wordSheetEntry(vocabulary).label}`, style: "max-height: 80dvh; padding-bottom: max(1rem, env(safe-area-inset-bottom))" },
    h("div", { class: "mb-3 flex shrink-0 items-center justify-between gap-2" }, h("h2", { class: "min-w-0 truncate text-heading text-zinc-900" }, vocabulary.title), button({ variant: "ghost", "aria-label": "닫기", onClick: close }, icon("x", "h-5 w-5"))),
    h("div", { class: "mb-3 shrink-0 space-y-2" }, searchInput, addButtons),
    h("div", { class: "min-h-0 flex-1 overflow-y-auto overscroll-contain pr-0.5" }, list, footer),
  );
  const overlay = h("div", { class: "fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4", style: "background: rgba(0, 0, 0, 0.45)", onclick: (event) => event.target === overlay && close() }, panel);
  document.body.append(overlay);
  document.addEventListener("keydown", onKey);
  refreshIcons();
  pager.loadMore();
  panel.querySelector("button")?.focus(); // 닫기 버튼. 검색창에 바로 초점을 주면 모바일 키보드가 목록을 가린다
}

/**
 * @param {{term: string, phonetic?: string|null, pos?: string|null, meaning: string, example: string|null, example_meaning?: string|null}} word
 * @param {HTMLButtonElement} bookmark 행 오른쪽의 북마크 토글
 * @param {HTMLElement[]|null} actions 수정·삭제 버튼 (없으면 null)
 */
function wordRow(word, bookmark, actions) {
  return h(
    "div",
    { class: "word-item flex items-start gap-2 px-3.5 py-2.5" },
    h(
      "div",
      { class: "min-w-0 flex-1" },
      h("p", { class: "flex flex-wrap items-baseline gap-x-2" }, h("span", { class: "text-base font-semibold text-zinc-900 break-words" }, word.term), posTag(word.pos), phoneticLine(word.phonetic)),
      h("p", { class: "text-sm text-zinc-700" }, word.meaning),
      word.example ? h("p", { class: "mt-1 text-xs text-zinc-500" }, word.example) : null,
      word.example_meaning ? h("p", { class: "mt-0.5 text-xs text-zinc-500" }, word.example_meaning) : null,
    ),
    h(
      "div",
      { class: "flex shrink-0 items-center" },
      bookmark,
      ...(actions ?? []),
    ),
  );
}
