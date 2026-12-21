/* Aspirant Store catalog (Dec 2026). Needs JS/store-core.js. */
(() => {
  "use strict";
  const S = window.GJUStore;
  if (!S || !document.getElementById("storeApp")) return;
  const $ = (s) => document.querySelector(s);
  const params = new URLSearchParams(location.search);
  const state = {
    products: [],
    categories: [],
    category: params.get("category") || "",
    q: params.get("q") || "",
    usedOnly: params.get("used") === "1",
    inStock: params.get("stock") === "1",
    sort: params.get("sort") || "featured",
  };
  const grid = $("#gsGrid");

  function syncUrl() {
    const p = new URLSearchParams();
    if (state.category) p.set("category", state.category);
    if (state.q) p.set("q", state.q);
    if (state.usedOnly) p.set("used", "1");
    if (state.inStock) p.set("stock", "1");
    if (state.sort !== "featured") p.set("sort", state.sort);
    const qs = p.toString();
    history.replaceState(null, "", location.pathname + (qs ? "?" + qs : ""));
  }

  const norm = (t) => String(t || "").toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}\s]/gu, " ");
  function filtered() {
    const words = norm(state.q).split(/\s+/).filter(Boolean);
    const list = state.products.filter((p) => {
      if (state.category && p.category?.slug !== state.category) return false;
      if (state.usedOnly && String(p.condition || "new") === "new") return false;
      if (state.inStock && Number(p.available_qty) <= 0) return false;
      if (words.length) {
        const hay = norm([p.title, p.category?.name, p.brand?.name, p.short_description, p.condition === "new" ? "naya new" : "purana used second hand"].join(" "));
        if (!words.every((w) => hay.includes(w))) return false;
      }
      return true;
    });
    const inStockFirst = (a, b) => (Number(b.available_qty) > 0) - (Number(a.available_qty) > 0);
    const by = {
      featured: (a, b) => inStockFirst(a, b) || (b.is_featured - a.is_featured),
      price_asc: (a, b) => inStockFirst(a, b) || (a.min_price_paise - b.min_price_paise),
      price_desc: (a, b) => inStockFirst(a, b) || (b.min_price_paise - a.min_price_paise),
      new: (a, b) => inStockFirst(a, b) || String(b.created_at || "").localeCompare(String(a.created_at || "")) || (b.id - a.id),
    }[state.sort] || (() => 0);
    return list.map((p, i) => [p, i]).sort((x, y) => by(x[0], y[0]) || x[1] - y[1]).map((x) => x[0]);
  }

  function renderCats() {
    const counts = {};
    state.products.forEach((p) => { const s = p.category?.slug; if (s) counts[s] = (counts[s] || 0) + 1; });
    const cats = state.categories.filter((c) => counts[c.slug]);
    $("#gsCats").innerHTML = [`<button type="button" class="gs-chip" data-cat="" aria-pressed="${!state.category}">Sab <small>${state.products.length}</small></button>`]
      .concat(cats.map((c) => `<button type="button" class="gs-chip" data-cat="${S.esc(c.slug)}" aria-pressed="${state.category === c.slug}">${S.esc(c.name)} <small>${counts[c.slug]}</small></button>`)).join("");
    $("#gsCats").hidden = cats.length < 2;
  }

  function render() {
    const list = filtered();
    grid.setAttribute("aria-busy", "false");
    const empty = $("#gsEmpty");
    if (!state.products.length) {
      grid.hidden = true;
      $("#gsTools").hidden = true;
      empty.hidden = false;
      empty.innerHTML = `<div class="gs-empty-art" aria-hidden="true"><span></span></div>
        <h2>Store mein saamaan jaldi aa raha hai</h2>
        <p>Kitaabein, study material aur fitness ka saamaan list ho raha hai. Tab tak Print Service se notes aur forms print karwa sakte hain.</p>
        <a class="gs-btn gs-btn-ink" href="print-service.html"><i class="fas fa-print" aria-hidden="true"></i> Print Service dekhein</a>`;
      $("#gsCount").textContent = "";
      return;
    }
    $("#gsCount").textContent = list.length === state.products.length ? `${list.length} cheezein` : `${list.length} mein se ${state.products.length} dikh rahi hain`;
    if (!list.length) {
      grid.hidden = true;
      empty.hidden = false;
      empty.innerHTML = `<h2>Is filter mein kuch nahi mila</h2><p>${state.q ? `"${S.esc(state.q)}" ke liye koi product nahi. Spelling badal kar ya chhota shabd likh kar dekhein.` : "Filter hata kar dekhein."}</p>
        <button type="button" class="gs-btn gs-btn-line" id="gsReset">Saare filter hatayein</button>`;
      return;
    }
    empty.hidden = true;
    grid.hidden = false;
    grid.innerHTML = list.map(S.productCard).join("");
  }

  async function load() {
    try {
      const j = await S.api("products.php?limit=120");
      state.products = j.products || [];
      state.categories = j.categories || [];
      if (state.category && !state.categories.some((c) => c.slug === state.category)) state.category = "";
      renderCats();
      render();
    } catch (e) {
      grid.hidden = true;
      const empty = $("#gsEmpty");
      empty.hidden = false;
      empty.innerHTML = `<h2>Products load nahi hue</h2><p>${S.esc(e.message)}</p><button type="button" class="gs-btn gs-btn-ink" id="gsRetry">Dobara try karein</button>`;
      $("#gsCount").textContent = "";
    }
  }

  $("#gsCats").addEventListener("click", (e) => {
    const b = e.target.closest("[data-cat]");
    if (!b) return;
    state.category = b.dataset.cat;
    renderCats(); render(); syncUrl();
  });
  let t;
  $("#gsSearch").value = state.q;
  $("#gsSearchClear").hidden = !state.q;
  $("#gsSearch").addEventListener("input", (e) => {
    clearTimeout(t);
    $("#gsSearchClear").hidden = !e.target.value;
    t = setTimeout(() => { state.q = e.target.value.trim(); render(); syncUrl(); }, 160);
  });
  $("#gsSearchForm").addEventListener("submit", (e) => { e.preventDefault(); state.q = $("#gsSearch").value.trim(); render(); syncUrl(); $("#gsSearch").blur(); });
  $("#gsSearchClear").addEventListener("click", () => { $("#gsSearch").value = ""; $("#gsSearchClear").hidden = true; state.q = ""; render(); syncUrl(); $("#gsSearch").focus(); });
  const toggle = (id, key) => {
    const b = $(id);
    b.setAttribute("aria-pressed", String(state[key]));
    b.addEventListener("click", () => { state[key] = !state[key]; b.setAttribute("aria-pressed", String(state[key])); render(); syncUrl(); });
  };
  toggle("#gsUsedOnly", "usedOnly");
  toggle("#gsInStock", "inStock");
  $("#gsSort").value = state.sort;
  $("#gsSort").addEventListener("change", (e) => { state.sort = e.target.value; render(); syncUrl(); });
  document.addEventListener("click", (e) => {
    if (e.target.closest("#gsReset")) {
      Object.assign(state, { category: "", q: "", usedOnly: false, inStock: false });
      $("#gsSearch").value = ""; $("#gsSearchClear").hidden = true;
      $("#gsUsedOnly").setAttribute("aria-pressed", "false"); $("#gsInStock").setAttribute("aria-pressed", "false");
      renderCats(); render(); syncUrl();
    }
    if (e.target.closest("#gsRetry")) { grid.hidden = false; load(); }
    const add = e.target.closest("[data-quick-add]");
    if (add) {
      const card = add.closest(".gs-card");
      const p = state.products.find((x) => x.slug === card.dataset.slug);
      if (!p) return;
      const added = S.cart.add({ product_id: p.id, variant_id: Number(add.dataset.quickAdd), slug: p.slug, title: p.title, brand: p.brand?.name || "", category: p.category?.name || "", size: "", color: "", sku: "", image: p.image || "" }, 1, Math.min(Number(add.dataset.max) || 3, Number(p.available_qty) || 1));
      if (added > 0) S.openDrawer(); else S.toast("Ye cheez pehle se cart mein hai (limit poori).", "bad");
    }
  });

  load();
})();
