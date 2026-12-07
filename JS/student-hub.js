/* Student Hub page: search, topic and collection filters, load more.
   The first 18 cards, topic tiles and collections are already in the HTML (scripts/hydrate-student-hub.js);
   this script only takes over the article list. Filter state lives in the URL (?topic=, ?collection=, ?q=). */
(function () {
  "use strict";

  function init() {
    const C = window.GJUStudentHub;
    const all = C ? C.sortBlogs(window.GOVJOB_BLOGS) : [];
    const grid = document.getElementById("blogGrid");
    const count = document.getElementById("blogResultCount");
    const empty = document.getElementById("blogEmpty");
    const more = document.getElementById("blogLoadMore");
    const search = document.getElementById("hubSearch");
    const heroForm = document.getElementById("hubHeroSearch");
    const heroInput = document.getElementById("hubHeroQuery");
    const chips = document.getElementById("blogCategoryFilters");
    const activeBar = document.getElementById("hubActiveFilter");
    const section = document.getElementById("articles");
    if (!C || !all.length || !grid || !count || !chips) return;

    const index = all.map((b) => ({ b, text: C.searchText(b), topic: C.topicOf(b).key }));
    const state = { topic: "all", collection: "", query: "", visible: C.PAGE_SIZE };

    // Read filters from the URL (links from topic tiles, collections and the no-JS search form).
    const params = new URLSearchParams(window.location.search);
    if (C.topicByKey(params.get("topic"))) state.topic = params.get("topic");
    if (C.collectionByKey(params.get("collection"))) state.collection = params.get("collection");
    state.query = String(params.get("q") || "").trim().slice(0, 80);
    if (search) search.value = state.query;
    if (heroInput) heroInput.value = state.query;

    function matches() {
      const words = state.query.toLowerCase().split(/\s+/).filter(Boolean);
      const collection = C.collectionByKey(state.collection);
      return index.filter((item) => (state.topic === "all" || item.topic === state.topic)
        && (!collection || C.inCollection(item.b, collection))
        && words.every((w) => item.text.includes(w))).map((item) => item.b);
    }

    function syncUrl() {
      const p = new URLSearchParams(window.location.search);
      ["topic", "collection", "q"].forEach((k) => p.delete(k));
      if (state.topic !== "all") p.set("topic", state.topic);
      if (state.collection) p.set("collection", state.collection);
      if (state.query) p.set("q", state.query);
      const qs = p.toString();
      const url = `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`;
      try { window.history.replaceState(null, "", url); } catch (error) { /* file:// or sandboxed */ }
    }

    function render() {
      const list = matches();
      const shown = Math.min(state.visible, list.length);
      grid.innerHTML = list.slice(0, shown).map(C.cardHtml).join("\n");
      count.textContent = C.countText(shown, list.length);
      if (empty) empty.hidden = list.length > 0;
      if (more) {
        more.hidden = shown >= list.length;
        more.textContent = `Show ${Math.min(C.PAGE_SIZE, list.length - shown)} more`;
      }
      chips.querySelectorAll("[data-filter-topic]").forEach((chip) => {
        chip.setAttribute("aria-pressed", String(chip.dataset.filterTopic === state.topic));
      });
      if (activeBar) {
        const collection = C.collectionByKey(state.collection);
        const parts = [];
        if (collection) parts.push(`<button type="button" class="sh-active" data-clear="collection">${C.esc(collection.label)}<span aria-hidden="true">×</span><span class="sr-only">Remove this filter</span></button>`);
        if (state.query) parts.push(`<button type="button" class="sh-active" data-clear="q">“${C.esc(state.query)}”<span aria-hidden="true">×</span><span class="sr-only">Clear search</span></button>`);
        activeBar.innerHTML = parts.join("");
        activeBar.hidden = !parts.length;
      }
      syncUrl();
    }

    function setFilter(patch, scroll) {
      Object.assign(state, patch, { visible: C.PAGE_SIZE });
      render();
      if (scroll && section) section.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    }

    chips.addEventListener("click", (event) => {
      const chip = event.target.closest("[data-filter-topic]");
      if (!chip) return;
      setFilter({ topic: chip.dataset.filterTopic });
    });

    activeBar?.addEventListener("click", (event) => {
      const btn = event.target.closest("[data-clear]");
      if (!btn) return;
      if (btn.dataset.clear === "collection") setFilter({ collection: "" });
      else {
        if (search) search.value = "";
        if (heroInput) heroInput.value = "";
        setFilter({ query: "" });
        search?.focus();
      }
    });

    // Topic tiles and "See all" links filter in place instead of reloading the page.
    // stopPropagation keeps the site-wide page-transition handler (JS/script.js) from navigating.
    document.addEventListener("click", (event) => {
      const link = event.target.closest("[data-topic-link], [data-collection-link]");
      if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      if (link.dataset.topicLink) setFilter({ topic: link.dataset.topicLink, collection: "" }, true);
      else setFilter({ collection: link.dataset.collectionLink, topic: "all" }, true);
    }, true);

    let timer = 0;
    search?.addEventListener("input", () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const q = search.value.trim().slice(0, 80);
        if (heroInput) heroInput.value = search.value;
        if (q !== state.query) setFilter({ query: q });
      }, 150);
    });

    heroForm?.addEventListener("submit", (event) => {
      event.preventDefault();
      const q = String(heroInput?.value || "").trim().slice(0, 80);
      if (search) search.value = q;
      // A search from the top of the page looks through every article.
      setFilter({ query: q, topic: "all", collection: "" }, true);
    });

    more?.addEventListener("click", () => {
      const before = state.visible;
      state.visible += C.PAGE_SIZE;
      render();
      // Move focus to the first new card so keyboard users continue where they were.
      grid.querySelectorAll(".sh-card h3 a")[before]?.focus({ preventScroll: true });
    });

    empty?.querySelector("[data-reset]")?.addEventListener("click", () => {
      if (search) search.value = "";
      if (heroInput) heroInput.value = "";
      setFilter({ topic: "all", collection: "", query: "" });
    });

    const filtered = state.topic !== "all" || state.collection || state.query;
    render();
    if (filtered && section && !window.location.hash) section.scrollIntoView({ block: "start" });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
