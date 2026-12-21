/* GovJobUpdates Aspirant Store: shared helpers for every store page (Dec 2026).
   Cart lives in localStorage under the same keys the old store used, so existing carts survive. */
(() => {
  "use strict";
  const API = "https://test.govjobupdates.com/live-test/store-api";
  const CART_KEY = "gjuStoreCart";
  const LEGACY_CART_KEY = "gjuPhysicalStoreCart";
  const PIN_KEY = "gjuStoreDeliveryPin";
  const MAX_PER_VARIANT = 3;

  const $ = (s, r = document) => r.querySelector(s);
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[c]));
  const money = (p) => {
    const v = (Number(p) || 0) / 100;
    return "₹" + (Number.isInteger(v) ? v.toLocaleString("en-IN") : v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  };
  const off = (mrp, price) => (mrp > price && price > 0 ? Math.round(((mrp - price) / mrp) * 100) : 0);
  const ls = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
    del(k) { try { localStorage.removeItem(k); } catch (e) {} },
  };

  /* ---------------- api ---------------- */
  const friendly = {
    insufficient_stock: "Itna stock ab nahi bacha. Cart dekh kar quantity kam karein.",
    variant_unavailable: "Ek cheez ab uplabdh nahi hai. Use cart se hata dein.",
    quantity_limit: "Ek cheez ki quantity limit se zyada hai.",
    pincode_not_serviceable: "Is PIN code par abhi delivery nahi hai.",
    minimum_order_not_met: "Minimum order amount poora nahi hua.",
    store_disabled: "Store abhi band hai. Thodi der baad aayein.",
    orders_disabled: "Abhi naye order nahi le rahe. Thodi der baad try karein.",
  };
  async function api(path, body, extraHeaders) {
    const opts = body === undefined
      ? { method: "GET", mode: "cors", credentials: "omit", cache: "no-store" }
      : { method: "POST", mode: "cors", credentials: "omit", cache: "no-store", headers: { "Content-Type": "application/json", "X-Requested-With": "XMLHttpRequest", ...(extraHeaders || {}) }, body: JSON.stringify(body) };
    let r;
    try { r = await fetch(`${API}/${path}`, opts); } catch (e) { throw Object.assign(new Error("Internet connection check karein aur dobara try karein."), { code: "network" }); }
    const j = await r.json().catch(() => null);
    if (!r.ok || !j || j.success === false) {
      const code = (j && j.error) || "error";
      const err = new Error(friendly[code] || (j && j.message) || "Server se jawab nahi aaya. Thodi der baad try karein.");
      err.code = code; err.status = r.status; err.data = j;
      throw err;
    }
    return j;
  }

  /* ---------------- cart ---------------- */
  function read() {
    let raw = ls.get(CART_KEY);
    if (!raw) { raw = ls.get(LEGACY_CART_KEY); if (raw) ls.set(CART_KEY, raw); }
    try {
      const c = JSON.parse(raw || "[]");
      return Array.isArray(c) ? c.filter((i) => Number(i.variant_id) > 0 && Number(i.quantity) > 0) : [];
    } catch (e) { return []; }
  }
  function write(cart) {
    ls.set(CART_KEY, JSON.stringify(cart));
    ls.del(LEGACY_CART_KEY);
    window.dispatchEvent(new CustomEvent("gju-cart-change", { detail: { cart } }));
  }
  const cart = {
    items: read,
    count: () => read().reduce((a, i) => a + Number(i.quantity || 0), 0),
    add(item, qty, maxQty) {
      const c = read();
      const cap = Math.max(1, Math.min(MAX_PER_VARIANT, Number(maxQty) || MAX_PER_VARIANT));
      const ex = c.find((i) => Number(i.variant_id) === Number(item.variant_id));
      let added;
      if (ex) {
        const before = Number(ex.quantity);
        ex.quantity = Math.min(cap, before + qty);
        added = ex.quantity - before;
        Object.assign(ex, { ...item, quantity: ex.quantity });
      } else {
        added = Math.min(cap, qty);
        c.push({ ...item, quantity: added });
      }
      write(c);
      return added;
    },
    setQty(variantId, qty) {
      const c = read();
      const it = c.find((i) => Number(i.variant_id) === Number(variantId));
      if (!it) return;
      it.quantity = Math.max(1, Math.min(MAX_PER_VARIANT, qty));
      write(c);
    },
    remove(variantId) { write(read().filter((i) => Number(i.variant_id) !== Number(variantId))); },
    clear() { write([]); },
    payload: () => read().map((i) => ({ variant_id: Number(i.variant_id), quantity: Number(i.quantity) })),
  };
  window.addEventListener("storage", (e) => { if (e.key === CART_KEY) window.dispatchEvent(new CustomEvent("gju-cart-change", { detail: { cart: read() } })); });

  const pin = {
    get: () => (ls.get(PIN_KEY) || "").replace(/\D/g, "").slice(0, 6),
    set: (p) => ls.set(PIN_KEY, String(p || "")),
  };

  /* ---------------- condition label ---------------- */
  function condition(cond, grade) {
    if (String(cond || "new").toLowerCase() === "new") return { used: false, label: "Naya", grade: "" };
    const g = String(grade || "").split(/\s+[—-]\s+/)[0];
    return { used: true, label: "Purana", grade: g };
  }

  /* ---------------- toast ---------------- */
  let toastTimer;
  function toast(msg, kind) {
    let el = $("#gsToast");
    if (!el) {
      el = document.createElement("div");
      el.id = "gsToast"; el.className = "gs-toast"; el.setAttribute("role", "status"); el.setAttribute("aria-live", "polite");
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.dataset.kind = kind || "";
    el.classList.add("is-on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("is-on"), 2600);
  }

  /* ---------------- cart button + drawer ---------------- */
  function ensureCartUi() {
    if (document.body.dataset.noCartUi === "1" || $("#gsCartFab")) return;
    document.body.insertAdjacentHTML("beforeend", `
      <a class="gs-cart-fab" id="gsCartFab" href="store-cart.html" aria-label="Cart kholen" hidden>
        <i class="fas fa-bag-shopping" aria-hidden="true"></i><span>Cart</span><b id="gsCartCount">0</b>
      </a>
      <div class="gs-drawer" id="gsDrawer" hidden>
        <div class="gs-drawer-backdrop" data-close></div>
        <div class="gs-drawer-panel" role="dialog" aria-modal="true" aria-labelledby="gsDrawerTitle">
          <div class="gs-drawer-head"><h2 id="gsDrawerTitle">Cart mein juda</h2><button type="button" class="gs-icon-btn" data-close aria-label="Band karein"><i class="fas fa-xmark" aria-hidden="true"></i></button></div>
          <div class="gs-drawer-body" id="gsDrawerBody"></div>
          <div class="gs-drawer-foot">
            <div class="gs-drawer-total"><span>Subtotal</span><strong id="gsDrawerTotal">—</strong></div>
            <a class="gs-btn gs-btn-ink gs-btn-block" href="store-checkout.html"><i class="fas fa-lock" aria-hidden="true"></i> Checkout karein</a>
            <a class="gs-btn gs-btn-line gs-btn-block" href="store-cart.html">Poora cart dekhein</a>
          </div>
        </div>
      </div>`);
    const d = $("#gsDrawer");
    d.addEventListener("click", (e) => { if (e.target.closest("[data-close]")) closeDrawer(); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !d.hidden) closeDrawer(); });
    window.addEventListener("gju-cart-change", syncFab);
    syncFab();
  }
  function syncFab() {
    const fab = $("#gsCartFab");
    if (!fab) return;
    const n = cart.count();
    fab.hidden = n === 0;
    $("#gsCartCount").textContent = String(n);
    document.querySelectorAll("[data-cart-count]").forEach((el) => { el.textContent = String(n); el.hidden = n === 0; });
  }
  let lastFocus = null;
  async function openDrawer() {
    const d = $("#gsDrawer");
    if (!d) return;
    lastFocus = document.activeElement;
    d.hidden = false;
    document.body.classList.add("gs-lock");
    requestAnimationFrame(() => d.classList.add("is-open"));
    $(".gs-drawer-panel [data-close]").focus();
    const body = $("#gsDrawerBody");
    const items = cart.items();
    body.innerHTML = items.map((i) => `
      <div class="gs-mini">
        <img src="${esc(i.image || "")}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">
        <div><strong>${esc(i.title)}</strong><small>${esc([i.size, i.color].filter(Boolean).join(", "))}${i.size || i.color ? " · " : ""}Qty ${Number(i.quantity)}</small></div>
        <span data-line="${Number(i.variant_id)}">…</span>
      </div>`).join("");
    try {
      const v = await api("cart-validate.php", { items: cart.payload() });
      v.items.forEach((it) => { const el = body.querySelector(`[data-line="${it.variant_id}"]`); if (el) el.textContent = money(it.line_total_paise); });
      $("#gsDrawerTotal").textContent = money(v.subtotal_paise);
    } catch (e) {
      $("#gsDrawerTotal").textContent = "—";
      body.insertAdjacentHTML("beforeend", `<p class="gs-note gs-note-warn">${esc(e.message)}</p>`);
    }
  }
  function closeDrawer() {
    const d = $("#gsDrawer");
    if (!d || d.hidden) return;
    d.classList.remove("is-open");
    document.body.classList.remove("gs-lock");
    setTimeout(() => { d.hidden = true; }, 220);
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  /* ---------------- product card ---------------- */
  function productCard(p) {
    const c = condition(p.condition, p.condition_grade);
    const price = Number(p.min_price_paise || 0);
    const mrp = Number(p.mrp_paise || 0);
    const pct = off(mrp, price);
    const out = Number(p.available_qty || 0) <= 0;
    const range = p.max_price_paise && p.max_price_paise > price ? `<small>se shuru</small>` : "";
    const lowStock = !out && Number(p.available_qty) <= 2;
    const quick = p.single_variant_id && !out;
    const href = `store-product.html?slug=${encodeURIComponent(p.slug)}`;
    return `
      <article class="gs-card${out ? " is-out" : ""}" data-slug="${esc(p.slug)}">
        <a class="gs-card-media" href="${href}" tabindex="-1" aria-hidden="true">
          ${p.image ? `<img src="${esc(p.image)}" alt="" loading="lazy" decoding="async">` : `<span class="gs-card-ph"><i class="fas fa-box-open"></i></span>`}
          <span class="gs-tag${c.used ? " is-used" : ""}">${c.label}${c.grade ? `<em>${esc(c.grade)}</em>` : ""}</span>
          ${out ? `<span class="gs-card-out">Stock khatam</span>` : ""}
        </a>
        <div class="gs-card-body">
          <p class="gs-card-cat">${esc(p.category?.name || "")}</p>
          <h3 class="gs-card-title"><a href="${href}">${esc(p.title)}</a></h3>
          <div class="gs-price"><strong>${price ? money(price) : "—"}</strong>${range}${pct ? `<s>${money(mrp)}</s><span class="gs-off">${pct}% kam</span>` : ""}</div>
          ${lowStock ? `<p class="gs-low">Sirf ${Number(p.available_qty)} bacha</p>` : ""}
        </div>
        <div class="gs-card-act">
          ${quick
            ? `<button type="button" class="gs-btn gs-btn-ink gs-btn-sm" data-quick-add="${Number(p.single_variant_id)}" data-max="${Number(p.max_order_qty || 3)}">Cart mein daalein</button>`
            : `<a class="gs-btn gs-btn-line gs-btn-sm" href="${href}">${out ? "Dekhein" : (p.variant_count > 1 ? "Size / rang chunein" : "Dekhein")}</a>`}
        </div>
      </article>`;
  }

  window.GJUStore = { API, api, money, esc, off, cart, pin, condition, toast, ensureCartUi, openDrawer, closeDrawer, productCard, MAX_PER_VARIANT };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", ensureCartUi); else ensureCartUi();
})();
