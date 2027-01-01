/*
 * Quiz hub, exam pages and subject pages (v2).
 * The lists arrive already written into the HTML (scripts/hydrate-quiz-pages.js). This script:
 *   - filters them by subject or topic, searches, sorts and pages through them;
 *   - refreshes them from the live quiz index (window.GJU_QUIZ_INDEX) when it loads;
 *   - adds the visitor's best score, rank and the Challenge button.
 * If the live index cannot load, filtering and paging still work on the rows in the page.
 */
(function () {
  "use strict";

  const C = window.GJUQuizCatalog;
  const root = document.querySelector("[data-qz-page]");
  if (!C || !root) return;

  const type = root.dataset.qzPage; // hub | family | subject
  const key = root.dataset.qzKey || "";
  const page = type === "hub" ? {} : { type, key };
  const PAGE_SIZE = 20;
  const PROGRESS_API = "https://test.govjobupdates.com/live-test/practice-quiz-api/progress.php";
  const LOCAL_ATTEMPTS_KEY = "GovJobUpdatesQuiz.attempts";
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));

  const list = $("[data-qz-list]");
  const chipsBox = $("[data-qz-chips]");
  const search = $("[data-qz-search]");
  const sortSel = $("[data-qz-sort]");
  const countEl = $("[data-qz-count]");
  const pager = $("[data-qz-pager]");
  const emptyEl = $("[data-qz-empty]");
  const loginBar = $("[data-qz-login]");

  const params = new URLSearchParams(location.search);
  const state = { facet: params.get("topic") || params.get("subject") || "", query: params.get("q") || "", page: 1, sort: "new" };
  let items = null; // live, normalised quizzes for this page (null until the index loads)
  let progress = new Map();
  let firebaseImport = null;

  const isLoggedIn = () => Boolean(window.GJU_AUTH_USER);
  const num = (v, f = 0) => { const n = Number(v); return Number.isFinite(n) ? n : f; };

  // ---------- progress ----------
  function readLocalProgress() {
    const map = new Map();
    let rows = [];
    try { rows = JSON.parse(localStorage.getItem(LOCAL_ATTEMPTS_KEY) || "[]"); } catch (_e) { rows = []; }
    (Array.isArray(rows) ? rows : []).forEach((a) => {
      const id = String(a.quizId || a.quizKey || "").trim();
      if (!id) return;
      const when = new Date(a.completedAt || a.timestamp || 0).getTime() || 0;
      const best = num(a.bestPercentage, num(a.percentage));
      const cur = map.get(id);
      if (!cur) {
        map.set(id, { completedAt: a.completedAt || a.timestamp, lastPercentage: num(a.percentage, best), bestPercentage: best, bestScore: num(a.score, NaN), bestMaxScore: num(a.maxScore, NaN), attemptCount: 1, rank: null, rankedUsers: null, _t: when });
        return;
      }
      cur.attemptCount += 1;
      if (best > cur.bestPercentage) { cur.bestPercentage = best; cur.bestScore = num(a.score, NaN); cur.bestMaxScore = num(a.maxScore, NaN); }
      if (when > cur._t) { cur.completedAt = a.completedAt || a.timestamp; cur.lastPercentage = num(a.percentage, best); cur._t = when; }
    });
    return map;
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      if (window.GJU_FIREBASE_CONFIG && window.GJU_FIREBASE_CONFIG.apiKey) { resolve(); return; }
      const s = document.createElement("script");
      s.src = src; s.onload = resolve; s.onerror = reject;
      document.head.appendChild(s);
    });
  }

  async function getIdToken() {
    try {
      await loadScript("../JS/firebase-config.js");
      if (!window.GJU_FIREBASE_CONFIG || !window.GJU_FIREBASE_CONFIG.apiKey) return "";
      firebaseImport = firebaseImport || Promise.all([
        import("https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js"),
        import("https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js")
      ]);
      const [appMod, authMod] = await firebaseImport;
      const app = appMod.getApps().length ? appMod.getApps()[0] : appMod.initializeApp(window.GJU_FIREBASE_CONFIG);
      const auth = authMod.getAuth(app);
      let user = auth.currentUser;
      if (!user) {
        user = await new Promise((resolve) => {
          let done = false;
          let unsub = () => {};
          const timer = setTimeout(() => { if (!done) { done = true; unsub(); resolve(auth.currentUser || null); } }, 2500);
          unsub = authMod.onAuthStateChanged(auth, (next) => { if (!done) { done = true; clearTimeout(timer); unsub(); resolve(next || null); } });
        });
      }
      return user ? user.getIdToken() : "";
    } catch (_e) { return ""; }
  }

  async function loadProgress() {
    progress = readLocalProgress();
    if (items && progress.size) renderRows();
    const token = await getIdToken();
    if (!token) return;
    try {
      const res = await fetch(PROGRESS_API, { mode: "cors", cache: "no-store", headers: { Accept: "application/json", Authorization: `Bearer ${token}` } });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data || data.success !== true || !Array.isArray(data.progress)) return;
      const local = readLocalProgress();
      const map = new Map();
      data.progress.forEach((row) => {
        const id = String(row.quizKey || row.quizId || "").trim();
        if (!id) return;
        const l = local.get(id);
        const pct = num(row.bestPercentage, num(row.percentage));
        const same = l && Math.abs(num(l.bestPercentage) - pct) < 0.01;
        map.set(id, {
          completedAt: row.completedAt,
          lastPercentage: num(row.percentage, pct),
          bestPercentage: pct,
          bestScore: num(row.bestScore, num(row.score, same ? l.bestScore : NaN)),
          bestMaxScore: num(row.bestMaxScore, num(row.maxScore, same ? l.bestMaxScore : NaN)),
          attemptCount: Math.max(1, num(row.attemptCount, 1)),
          rank: row.rank == null ? null : num(row.rank),
          rankedUsers: row.rankedUsers == null ? null : num(row.rankedUsers)
        });
      });
      progress = map.size ? map : local;
      if (items) renderRows();
    } catch (_e) { /* keep local progress */ }
  }

  // ---------- rows ----------
  function rowsFor(listItems) {
    const now = Date.now();
    return listItems.map((q) => C.rowHtml(q, { page, now, progress: progress.get(q.id), loggedIn: isLoggedIn() })).join("\n");
  }

  function renderRows() {
    if (!list || !items) return;
    if (type === "hub") {
      list.innerHTML = rowsFor(C.newestMixed(items, 8));
      return;
    }
    const sorted = state.sort === "title"
      ? items.slice().sort((a, b) => a.title.localeCompare(b.title, "en", { numeric: true, sensitivity: "base" }))
      : C.sortNewest(items);
    list.innerHTML = rowsFor(sorted);
    if (chipsBox && !chipsBox.dataset.live) {
      chipsBox.innerHTML = C.chipsHtml(items, page, state.facet);
      chipsBox.dataset.live = "1";
    }
    apply();
  }

  // Filter, search and page through the rows that are in the list.
  function apply() {
    if (!list || type === "hub") return;
    const q = state.query.trim().toLowerCase();
    const rows = $$(".qz-row", list);
    const matches = rows.filter((r) => {
      const facetOk = !state.facet || (r.dataset.facets || "").split(" ").includes(state.facet);
      const textOk = !q || (r.dataset.search || r.textContent.toLowerCase()).includes(q);
      return facetOk && textOk;
    });
    const pages = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));
    state.page = Math.min(Math.max(1, state.page), pages);
    const start = (state.page - 1) * PAGE_SIZE;
    const visible = new Set(matches.slice(start, start + PAGE_SIZE));
    rows.forEach((r) => { r.hidden = !visible.has(r); });
    if (countEl) {
      countEl.textContent = !matches.length
        ? "No quiz matches"
        : matches.length <= PAGE_SIZE
          ? `${matches.length} ${matches.length === 1 ? "quiz" : "quizzes"}`
          : `${start + 1}–${Math.min(start + PAGE_SIZE, matches.length)} of ${matches.length} quizzes`;
    }
    if (emptyEl) emptyEl.hidden = matches.length > 0 || rows.length === 0;
    $$("[data-facet]", chipsBox || document).forEach((b) => b.setAttribute("aria-pressed", String((b.dataset.facet || "") === state.facet)));
    renderPager(matches.length, pages);
  }

  function renderPager(total, pages) {
    if (!pager) return;
    if (pages <= 1) { pager.innerHTML = ""; pager.hidden = true; return; }
    pager.hidden = false;
    const btn = (p, label, attrs = "") => `<button type="button" class="qz-page" data-page="${p}" ${attrs}>${label}</button>`;
    const nums = [];
    for (let p = 1; p <= pages; p++) {
      if (p === 1 || p === pages || Math.abs(p - state.page) <= 1) nums.push(p);
      else if (nums[nums.length - 1] !== "…") nums.push("…");
    }
    pager.innerHTML = btn(state.page - 1, '<i class="fas fa-chevron-left" aria-hidden="true"></i><span class="sr-only">Previous page</span>', state.page === 1 ? "disabled" : "")
      + nums.map((p) => (p === "…" ? '<span class="qz-page-gap">…</span>' : btn(p, String(p), p === state.page ? 'aria-current="page"' : ""))).join("")
      + btn(state.page + 1, '<span class="sr-only">Next page</span><i class="fas fa-chevron-right" aria-hidden="true"></i>', state.page === pages ? "disabled" : "");
  }

  // ---------- hub search ----------
  function hubSearch() {
    const box = $("[data-qz-results]");
    const head = $("[data-qz-results-head]");
    if (!box) return;
    const q = state.query.trim().toLowerCase();
    if (q.length < 2) { box.hidden = true; if (head) head.hidden = true; return; }
    if (!items) {
      box.hidden = false;
      box.innerHTML = '<p class="qz-empty-note">Loading the quiz list, try again in a moment.</p>';
      return;
    }
    const words = q.split(/\s+/).filter(Boolean);
    const hits = C.sortNewest(items).filter((it) => {
      const hay = [it.title, C.subjectDisplay(it), C.FAMILIES[it.family] ? C.FAMILIES[it.family].name : "", ...it.topics.map((t) => t.name)].join(" ").toLowerCase();
      return words.every((w) => hay.includes(w));
    });
    box.hidden = false;
    if (head) {
      head.hidden = false;
      head.querySelector("span").textContent = hits.length ? `${hits.length} ${hits.length === 1 ? "quiz" : "quizzes"} for “${state.query.trim()}”` : `No quiz found for “${state.query.trim()}”`;
    }
    box.innerHTML = hits.length
      ? rowsFor(hits.slice(0, 24)) + (hits.length > 24 ? `<p class="qz-empty-note">Showing the newest 24. Add another word to narrow the search.</p>` : "")
      : '<p class="qz-empty-note">Try a topic such as “algebra”, “वर्तनी” or “SSC computer”, or pick a subject below.</p>';
  }

  // ---------- challenge ----------
  async function shareChallenge(btn) {
    const title = btn.dataset.quizTitle || "this quiz";
    const url = new URL(btn.dataset.href || "quiz.html", location.href).href;
    const text = `🏆 Challenge Accepted? 😏\nMaine "${title}" mein ${btn.dataset.score}/${btn.dataset.maxScore} Marks (${btn.dataset.percent}%) score kiye!\n\nAb tumhari baari 😎\nKya tum mera score beat kar sakte ho? 🔥\n\n👉 Take the Quiz & Prove It:`;
    if (navigator.share) {
      try { await navigator.share({ title: `Challenge: ${title}`, text, url }); return; } catch (err) { if (err && err.name === "AbortError") return; }
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(`${text}\n${url}`)}`, "_blank", "noopener,noreferrer");
  }

  function syncLoginBar() {
    if (!loginBar) return;
    loginBar.hidden = isLoggedIn();
  }

  // ---------- live index ----------
  function loadIndex() {
    const all = C.all(window.GJU_QUIZ_INDEX || window.GJU_ADMIN_QUIZ_INDEX || window.GJU_PUBLISHED_QUIZ_INDEX);
    if (!all.length) return false;
    items = type === "family" ? C.forFamily(all, key) : type === "subject" ? C.forSubject(all, key) : all;
    if (type !== "hub" && chipsBox) delete chipsBox.dataset.live;
    renderRows();
    if (type === "hub" && state.query) hubSearch();
    return true;
  }

  // ---------- wire ----------
  if (search) {
    search.value = state.query;
    search.addEventListener("input", () => {
      state.query = search.value;
      state.page = 1;
      if (type === "hub") hubSearch(); else apply();
    });
  }
  if (sortSel) sortSel.addEventListener("change", () => { state.sort = sortSel.value; state.page = 1; if (items) renderRows(); else apply(); });
  document.addEventListener("click", (e) => {
    const chip = e.target.closest("[data-facet]");
    if (chip && root.contains(chip)) {
      state.facet = chip.dataset.facet || "";
      state.page = 1;
      apply();
      const url = new URL(location.href);
      if (state.facet) url.searchParams.set(type === "family" ? "subject" : "topic", state.facet);
      else { url.searchParams.delete("topic"); url.searchParams.delete("subject"); }
      history.replaceState(null, "", url);
      return;
    }
    const pg = e.target.closest("[data-page]");
    if (pg && pager && pager.contains(pg) && !pg.disabled) {
      state.page = Number(pg.dataset.page) || 1;
      apply();
      const anchor = $("#quizzes") || list;
      if (anchor) anchor.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    const ch = e.target.closest("[data-challenge]");
    if (ch) { e.preventDefault(); shareChallenge(ch); return; }
    const login = e.target.closest("[data-qz-login-btn]");
    if (login) {
      e.preventDefault();
      location.href = `login.html?redirect=${encodeURIComponent(location.pathname + location.search)}`;
      return;
    }
    if (e.target.closest("[data-qz-clear]")) {
      state.facet = ""; state.query = ""; state.page = 1;
      if (search) search.value = "";
      if (type === "hub") hubSearch(); else apply();
    }
  });
  window.addEventListener("gju:auth-state", (event) => {
    if (!event.detail || !event.detail.user) progress = readLocalProgress();
    syncLoginBar();
    if (items) renderRows();
    if (event.detail && event.detail.user) loadProgress();
  });
  document.addEventListener("gju:admin-quiz-index-ready", loadIndex);

  syncLoginBar();
  apply();
  if (type === "hub" && state.query) hubSearch();
  if (!loadIndex()) {
    const indexScript = document.querySelector('script[src*="quiz-index.js"]');
    if (indexScript) indexScript.addEventListener("load", loadIndex, { once: true });
    setTimeout(() => { if (!items) loadIndex(); }, 1500);
    setTimeout(() => { if (!items) loadIndex(); }, 6000);
  }
  loadProgress();
  setTimeout(syncLoginBar, 2500);

  // Display ads on the category pages only (not on the hub).
  if (type !== "hub" && !document.querySelector("script[data-adcash-quiz-category]")) {
    const el = document.createElement("script");
    el.src = "../JS/adcash-quiz-category.js?v=ha-20270101a";
    el.defer = true;
    el.dataset.adcashQuizCategory = "1";
    document.body.appendChild(el);
  }
}());
