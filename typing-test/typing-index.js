(function () {
  "use strict";

  const searchInput = document.getElementById("typingExamSearch");
  const cards = Array.from(document.querySelectorAll(".tv2-exam, .gju-typing-exam-card"));
  const filters = Array.from(document.querySelectorAll("[data-typing-filter]"));
  const empty = document.getElementById("typingExamEmpty");
  let activeFilter = "all";

  const categoryLabels = {
    ssc: "SSC",
    railway: "Railway",
    up: "UP Govt",
    banking: "Banking",
    general: "Hindi / English"
  };

  const categoryDescriptions = {
    ssc: "Exam-specific typing practice with timed passages and accuracy tracking.",
    railway: "Railway typing practice sets with passage-wise attempt screens.",
    up: "Hindi and English typing practice for UP government skill tests.",
    banking: "Language and typing practice support for banking preparation.",
    general: "Flexible typing practice for speed, accuracy, and consistency."
  };


  function syncLandingTrustCopy() {
    const benefits = document.querySelector(".typing-benefits");
    const first = benefits?.querySelector("span");
    if (first) first.textContent = "No login needed for practice";
  }

  function normalize(value) {
    return String(value || "").trim().toLowerCase();
  }

  function enhanceCards() {
    cards.forEach((card) => {
      if (card.dataset.typingEnhanced === "true") return;
      const category = card.dataset.typingCategory || "general";
      const title = card.querySelector("h3, h2")?.textContent?.trim() || "Typing Test";
      const link = card.querySelector("a");
      const logo = card.querySelector(".gju-typing-exam-logo");
      const href = link?.getAttribute("href") || "#";
      const iconClass = logo?.querySelector("i")?.className || "fas fa-keyboard";
      const logoClass = Array.from(logo?.classList || []).filter((className) => className !== "gju-typing-exam-logo").join(" ");
      const language = getLanguageMeta(title, category);
      const label = categoryLabels[category] || "Typing";
      const description = categoryDescriptions[category] || categoryDescriptions.general;

      card.dataset.typingEnhanced = "true";
      card.innerHTML = `
        <div class="gju-typing-quiz-card-head">
          <span class="gju-typing-card-kicker">${escapeHtml(label)}</span>
          <div class="gju-typing-card-title-row">
            <div class="gju-typing-exam-logo ${escapeHtml(logoClass)}"><i class="${escapeHtml(iconClass)}" aria-hidden="true"></i></div>
            <h3>${escapeHtml(title)}</h3>
          </div>
          <p>${escapeHtml(description)}</p>
          <div class="gju-typing-set-meta">
            <span class="gju-typing-meta-pill">${escapeHtml(language)}</span>
            <span class="gju-typing-meta-pill">Passage wise</span>
            <span class="gju-typing-meta-pill">Timed test</span>
          </div>
        </div>
        <div class="gju-typing-card-foot">
          <a href="${escapeHtml(href)}"><i class="fas fa-play" aria-hidden="true"></i> Start Practice</a>
        </div>
      `;
    });
  }

  function getLanguageMeta(title, category) {
    const value = normalize(title);
    if (value.includes("hindi")) return "Hindi";
    if (value.includes("english") || value.includes("dest")) return "English";
    return category === "general" ? "Typing" : "Hindi + English";
  }

  function syncCards() {
    const query = normalize(searchInput?.value);
    let visibleCount = 0;

    cards.forEach((card) => {
      const category = card.dataset.typingCategory || "";
      const name = card.dataset.typingName || "";
      const matchesCategory = activeFilter === "all" || category === activeFilter;
      const matchesQuery = !query || normalize(`${name} ${card.textContent}`).includes(query);
      const visible = matchesCategory && matchesQuery;
      card.hidden = !visible;
      if (visible) visibleCount += 1;
    });

    if (empty) empty.hidden = visibleCount > 0;
    const count = document.getElementById("typingExamCount");
    if (count) count.textContent = `${visibleCount} ${visibleCount === 1 ? "test" : "tests"}${activeFilter === "all" ? "" : ` in ${categoryLabels[activeFilter] || activeFilter}`}`;
    const reset = document.getElementById("typingResetFilters");
    if (reset) reset.hidden = !query && activeFilter === "all";
  }

  filters.forEach((button) => {
    button.addEventListener("click", () => {
      activeFilter = button.dataset.typingFilter || "all";
      filters.forEach((item) => {
        const selected = item === button;
        item.classList.toggle("is-selected", selected);
        item.setAttribute("aria-pressed", String(selected));
      });
      syncCards();
    });
    button.setAttribute("aria-pressed", String(button.classList.contains("is-selected")));
  });

  document.getElementById("typingResetFilters")?.addEventListener("click", () => {
    activeFilter = "all";
    if (searchInput) searchInput.value = "";
    filters.forEach(button => {
      const selected = button.dataset.typingFilter === "all";
      button.classList.toggle("is-selected", selected);
      button.setAttribute("aria-pressed", String(selected));
    });
    syncCards();
    searchInput?.focus();
  });
  searchInput?.addEventListener("input", syncCards);
  syncCards();

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    }[char]));
  }
})();

// Adcash Display - typing category pages
(() => {
  if (document.querySelector("script[data-adcash-typing-category]")) return;
  const current = document.currentScript;
  const base = current && current.src
    ? current.src.replace(/[^/]+(?:\?.*)?$/, "adcash-typing-category.js")
    : "adcash-typing-category.js";
  const el = document.createElement("script");
  el.src = base.replace(/[?&]v=[^&]*/gi, "").replace(/\?$/, "") + "?v=20260930-hilltop-typing";
  el.defer = true;
  el.dataset.adcashTypingCategory = "1";
  document.body.appendChild(el);
})();
// Hero demo: types one sentence once, lighting each key, then rests.
(function () {
  const text = document.querySelector("[data-demo-text]");
  if (!text) return;
  const full = text.dataset.demoText || "";
  const done = text.querySelector(".tv2-demo-done");
  const cur = text.querySelector(".tv2-demo-cur");
  const rest = text.querySelector(".tv2-demo-rest");
  const wpm = document.querySelector("[data-demo-wpm]");
  const keys = Array.from(document.querySelectorAll(".tv2-demo-keys kbd"));
  const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const show = (i) => {
    done.textContent = full.slice(0, i);
    cur.textContent = full.charAt(i) || "";
    rest.textContent = full.slice(i + 1);
  };
  if (reduce) { show(full.length); if (wpm) wpm.textContent = "38"; return; }
  let i = 0;
  const started = performance.now();
  const step = () => {
    show(i);
    const ch = full.charAt(i).toLowerCase();
    keys.forEach((k) => k.classList.toggle("is-on", k.dataset.k === ch));
    const minutes = (performance.now() - started) / 60000;
    if (wpm && minutes > 0.02) wpm.textContent = String(Math.min(99, Math.round((i / 5) / minutes)));
    i += 1;
    if (i <= full.length) setTimeout(step, ch === " " ? 150 : 95 + Math.random() * 70);
    else keys.forEach((k) => k.classList.remove("is-on"));
  };
  setTimeout(step, 700);
})();
