/* Aspirant Store product page (Dec 2026). Needs JS/store-core.js. */
(() => {
  "use strict";
  const S = window.GJUStore;
  if (!S || !document.getElementById("pdpApp")) return;
  const $ = (s) => document.querySelector(s);
  const esc = S.esc, money = S.money;
  const slug = (new URLSearchParams(location.search).get("slug") || "").trim();
  const state = { product: null, size: null, color: null, qty: 1, delivery: null };

  function setMeta(name, value, attr = "name") {
    let m = document.querySelector(`meta[${attr}="${name}"]`);
    if (!m) { m = document.createElement("meta"); m.setAttribute(attr, name); document.head.appendChild(m); }
    m.setAttribute("content", value);
  }
  function notFound(msg) {
    setMeta("robots", "noindex, follow");
    $("#pdp").innerHTML = `<div class="gs-empty" style="grid-column:1/-1"><h2>Product nahi mila</h2><p>${esc(msg || "Ye product ab store mein nahi hai ya link galat hai.")}</p><a class="gs-btn gs-btn-ink" href="store.html">Store par jaayein</a></div>`;
    $("#pdp").setAttribute("aria-busy", "false");
  }

  const variants = () => state.product?.variants || [];
  const SIZE_ORDER = ["XXS", "XS", "S", "M", "L", "XL", "XXL", "2XL", "3XL", "4XL", "5XL"];
  const sizeRank = (s) => { const u = String(s).toUpperCase().trim(); const i = SIZE_ORDER.indexOf(u); if (i >= 0) return [0, i]; const n = parseFloat(u); return isNaN(n) ? [2, 0] : [1, n]; };
  const sizes = () => [...new Set(variants().map((v) => v.size).filter(Boolean))].sort((a, b) => { const x = sizeRank(a), y = sizeRank(b); return x[0] - y[0] || x[1] - y[1] || String(a).localeCompare(String(b)); });
  const colors = () => [...new Set(variants().map((v) => v.color).filter(Boolean))];
  function selected() {
    const vs = variants();
    if (vs.length === 1) return vs[0];
    const needSize = sizes().length > 0, needColor = colors().length > 0;
    if ((needSize && !state.size) || (needColor && !state.color)) return null;
    return vs.find((v) => (!needSize || v.size === state.size) && (!needColor || v.color === state.color)) || null;
  }
  const inCartQty = (vid) => (S.cart.items().find((i) => Number(i.variant_id) === Number(vid))?.quantity || 0);
  const maxQty = (v) => (v ? Math.max(0, Math.min(v.max_order_qty || 3, v.available_qty, S.MAX_PER_VARIANT - inCartQty(v.id))) : 0);

  /* ---------------- gallery ---------------- */
  function renderGallery(p) {
    const imgs = (p.images || []).filter((i) => i.image_url);
    const track = $("#pdpTrack");
    if (!imgs.length) {
      track.innerHTML = `<div class="gs-card-ph" style="flex:0 0 100%"><i class="fas fa-box-open" aria-hidden="true"></i></div>`;
      return;
    }
    track.innerHTML = imgs.map((i, k) => `<img src="${esc(i.image_url)}" alt="${esc(i.alt_text || p.title)}${imgs.length > 1 ? ` (photo ${k + 1})` : ""}" ${k ? 'loading="lazy"' : 'fetchpriority="high"'} decoding="async">`).join("");
    $("#pdpThumbs").innerHTML = imgs.length > 1 ? imgs.map((i, k) => `<button type="button" data-k="${k}" aria-label="Photo ${k + 1}" aria-current="${k === 0}"><img src="${esc(i.image_url)}" alt="" loading="lazy"></button>`).join("") : "";
    $("#pdpDots").innerHTML = imgs.length > 1 ? imgs.map((_, k) => `<i class="${k === 0 ? "is-on" : ""}"></i>`).join("") : "";
    let raf;
    track.addEventListener("scroll", () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const k = Math.round(track.scrollLeft / track.clientWidth);
        document.querySelectorAll("#pdpDots i").forEach((d, i) => d.classList.toggle("is-on", i === k));
        document.querySelectorAll("#pdpThumbs button").forEach((b, i) => b.setAttribute("aria-current", String(i === k)));
      });
    }, { passive: true });
    $("#pdpThumbs").addEventListener("click", (e) => {
      const b = e.target.closest("[data-k]");
      if (b) track.scrollTo({ left: track.clientWidth * Number(b.dataset.k), behavior: "smooth" });
    });
  }

  /* ---------------- options & price ---------------- */
  function renderOptions() {
    const sz = sizes(), cl = colors(), vs = variants();
    const avail = (v) => v && v.in_stock && v.available_qty > 0;
    const sizeOk = (s) => vs.some((v) => v.size === s && (!state.color || !cl.length || v.color === state.color) && avail(v));
    const colorOk = (c) => vs.some((v) => v.color === c && (!state.size || !sz.length || v.size === state.size) && avail(v));
    let html = "";
    if (sz.length) html += `<div class="gs-opt"><div class="gs-opt-head"><span>Size${state.size ? `: <b>${esc(state.size)}</b>` : ""}</span>${state.product.size_guide ? `<button type="button" class="gs-link" data-open="size">Size chart</button>` : ""}</div>
      <div class="gs-swatches" role="group" aria-label="Size">${sz.map((s) => `<button type="button" class="gs-swatch${sizeOk(s) ? "" : " is-out"}" data-size="${esc(s)}" aria-pressed="${state.size === s}"${sizeOk(s) ? "" : ' aria-label="' + esc(s) + ' (stock khatam)"'}>${esc(s)}</button>`).join("")}</div></div>`;
    if (cl.length) html += `<div class="gs-opt"><div class="gs-opt-head"><span>Rang${state.color ? `: <b>${esc(state.color)}</b>` : ""}</span></div>
      <div class="gs-swatches" role="group" aria-label="Rang">${cl.map((c) => `<button type="button" class="gs-swatch${colorOk(c) ? "" : " is-out"}" data-color="${esc(c)}" aria-pressed="${state.color === c}">${esc(c)}</button>`).join("")}</div></div>`;
    $("#pdpOptions").innerHTML = html;
  }
  function renderPrice() {
    const p = state.product, v = selected();
    const prices = variants().map((x) => x.selling_price_paise);
    let price, mrp, range = false;
    if (v) { price = v.selling_price_paise; mrp = v.mrp_paise; } else { price = Math.min(...prices); mrp = 0; range = Math.max(...prices) > price; }
    const pct = S.off(mrp, price);
    $("#pdpPrice").innerHTML = `<strong>${money(price)}</strong>${range ? `<small style="width:auto">se shuru</small>` : ""}${pct ? `<s>MRP ${money(mrp)}</s><span class="gs-off">${pct}% kam (${money(mrp - price)} bachat)</span>` : ""}<small>Sabhi tax shamil. Delivery charge PIN code ke hisaab se.</small>`;
    $("#pdpBarPrice").textContent = money(price) + (range ? "+" : "");
    // stock + buttons
    const stock = $("#pdpStock");
    const needPick = !v && variants().length > 1;
    const m = maxQty(v);
    if (needPick) { stock.className = "gs-stock"; stock.textContent = sizes().length && !state.size ? "Size chunein" : "Rang chunein"; }
    else if (!v || !v.in_stock || v.available_qty <= 0) { stock.className = "gs-stock is-out"; stock.textContent = "Stock khatam"; }
    else if (m <= 0) { stock.className = "gs-stock is-low"; stock.textContent = "Iski poori limit cart mein hai"; }
    else if (v.available_qty <= 2) { stock.className = "gs-stock is-low"; stock.textContent = `Sirf ${v.available_qty} bacha`; }
    else { stock.className = "gs-stock is-ok"; stock.textContent = "Stock mein hai"; }
    state.qty = Math.max(1, Math.min(state.qty, m || 1));
    $("#pdpQty").textContent = String(state.qty);
    const can = !!v && m > 0;
    $("#pdpBuy").hidden = false;
    $("#pdpAdd").disabled = !can; $("#pdpBuyNow").disabled = !can;
    $("#pdpAdd").setAttribute("aria-disabled", String(!can));
    document.querySelector('[data-qty="-1"]').disabled = state.qty <= 1;
    document.querySelector('[data-qty="1"]').disabled = state.qty >= m;
    $("#pdpBarAdd").disabled = false;
    $("#pdpBarAdd").textContent = needPick ? "Size chunein" : can ? "Cart mein daalein" : "Stock khatam";
    $("#pdpBarMeta").textContent = v ? [v.size, v.color].filter(Boolean).join(", ") : "";
    if (state.delivery) renderPin(state.delivery);
  }

  /* ---------------- delivery check ---------------- */
  function renderPin(d) {
    const res = $("#pdpPinRes");
    if (!d.serviceable) {
      res.innerHTML = `<li class="is-bad"><i class="fas fa-circle-xmark" aria-hidden="true"></i><span>${esc(d.pin_code)} par abhi delivery nahi hai.</span></li>`;
      return;
    }
    const v = selected();
    const online = v ? v.online_ready : variants().every((x) => x.online_ready);
    res.innerHTML = `
      <li class="is-ok"><i class="fas fa-circle-check" aria-hidden="true"></i><span>${esc(d.city)}${d.locality ? ", " + esc(d.locality) : ""} mein delivery${d.eta ? `: ${esc(/^\d+$/.test(String(d.eta)) ? d.eta + " din mein" : d.eta)}` : ""}</span></li>
      <li class="is-ok"><i class="fas fa-truck-fast" aria-hidden="true"></i><span>Delivery charge: ${Number(d.delivery_fee_paise) ? money(d.delivery_fee_paise) : "Free"}${d.free_delivery_threshold_paise ? ` (${money(d.free_delivery_threshold_paise)} se upar free)` : ""}</span></li>
      <li class="${d.cod_available ? "is-ok" : "is-bad"}"><i class="fas ${d.cod_available ? "fa-circle-check" : "fa-circle-xmark"}" aria-hidden="true"></i><span>Cash on Delivery ${d.cod_available ? "uplabdh" : "uplabdh nahi"}</span></li>
      ${online ? `<li class="is-ok"><i class="fas fa-circle-check" aria-hidden="true"></i><span>Online payment (UPI, card) uplabdh</span></li>` : ""}
      ${Number(d.minimum_order_paise) > 0 ? `<li><i class="fas fa-circle-info" aria-hidden="true"></i><span>Minimum order ${money(d.minimum_order_paise)}</span></li>` : ""}`;
  }
  async function checkPin(pin) {
    const res = $("#pdpPinRes");
    if (!/^\d{6}$/.test(pin)) { res.innerHTML = `<li class="is-bad"><i class="fas fa-circle-xmark" aria-hidden="true"></i><span>Sahi 6 digit PIN code likhein.</span></li>`; return; }
    res.innerHTML = `<li>Check ho raha hai…</li>`;
    const v = selected();
    const sub = (v ? v.selling_price_paise : 0) * state.qty;
    try {
      const d = await S.api(`delivery-check.php?pin_code=${encodeURIComponent(pin)}&subtotal_paise=${sub}`);
      S.pin.set(pin);
      state.delivery = d;
      renderPin(d);
    } catch (e) {
      res.innerHTML = `<li class="is-bad"><i class="fas fa-circle-xmark" aria-hidden="true"></i><span>${esc(e.message)}</span></li>`;
    }
  }

  /* ---------------- policy & details ---------------- */
  function renderPolicy(p) {
    const cards = [];
    const c = S.condition(p.condition, p.condition_grade);
    if (c.used) cards.push(["fa-magnifying-glass", "Check ki hui purani cheez", "Halat ka grade aur kami upar likhi hai. Photo asli piece ki hai."]);
    if (p.open_box_required) cards.push(["fa-box-open", "Open-box delivery", "Delivery ke waqt khol kar dekhein. Pasand na aaye to wahin lauta dein."]);
    if (p.return_mode === "open_box_only") cards.push(["fa-rotate-left", "Return", "Delivery ke baad return nahi. Open-box par hi theek se check karein."]);
    else cards.push(["fa-rotate-left", "Return", `Galat ya kharab cheez aaye to ${Number(p.return_window_days) || 7} din mein return request.`]);
    cards.push(["fa-shield-halved", "Daam pakka", "Order se pehle price aur stock server par dobara check hota hai."]);
    $("#pdpPolicy").innerHTML = cards.map(([i, t, d]) => `<div><i class="fas ${i}" aria-hidden="true"></i><strong>${t}</strong><span>${d}</span></div>`).join("");
    const acc = [];
    if (p.description) acc.push(["desc", "Product ke baare mein", p.description, true]);
    if (p.size_guide) acc.push(["size", "Size chart", p.size_guide, false]);
    if (p.care_instructions) acc.push(["care", "Dekhbhaal", p.care_instructions, false]);
    $("#pdpAcc").innerHTML = acc.map(([k, t, b, open]) => `<details id="acc-${k}"${open ? " open" : ""}><summary>${t}</summary><div class="gs-acc-body">${esc(b)}</div></details>`).join("");
  }

  function setSeo(p) {
    const url = `https://govjobupdates.com/HTML/store-product.html?slug=${encodeURIComponent(p.slug)}`;
    document.title = `${p.meta_title || p.title} | Aspirant Store | GovJobUpdates`;
    const desc = p.meta_description || p.short_description || p.title;
    setMeta("description", desc);
    setMeta("og:title", document.title, "property"); setMeta("og:description", desc, "property"); setMeta("og:url", url, "property");
    if (p.images?.[0]?.image_url) setMeta("og:image", p.images[0].image_url, "property");
    const can = document.querySelector('link[rel="canonical"]'); if (can) can.href = url;
    const vs = variants();
    const lowest = Math.min(...vs.map((v) => v.selling_price_paise));
    const ld = {
      "@context": "https://schema.org", "@type": "Product", name: p.title, description: desc, url,
      image: (p.images || []).map((i) => i.image_url).filter(Boolean),
      category: p.category?.name || undefined,
      brand: p.brand?.name ? { "@type": "Brand", name: p.brand.name } : undefined,
      offers: { "@type": "AggregateOffer", priceCurrency: "INR", lowPrice: (lowest / 100).toFixed(2), highPrice: (Math.max(...vs.map((v) => v.selling_price_paise)) / 100).toFixed(2), offerCount: vs.length,
        availability: vs.some((v) => v.in_stock) ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
        itemCondition: p.condition === "new" ? "https://schema.org/NewCondition" : "https://schema.org/UsedCondition" },
    };
    const s = document.createElement("script"); s.type = "application/ld+json"; s.textContent = JSON.stringify(ld); document.head.appendChild(s);
  }

  async function loadRelated(p) {
    if (!p.category?.slug) return;
    try {
      const j = await S.api(`products.php?category=${encodeURIComponent(p.category.slug)}&limit=12`);
      const list = (j.products || []).filter((x) => x.slug !== p.slug && Number(x.available_qty) > 0).slice(0, 4);
      if (!list.length) return;
      $("#pdpRelGrid").innerHTML = list.map(S.productCard).join("");
      $("#pdpRelated").hidden = false;
      $("#pdpRelGrid").addEventListener("click", (e) => {
        const b = e.target.closest("[data-quick-add]");
        if (!b) return;
        const x = list.find((y) => y.slug === b.closest(".gs-card").dataset.slug);
        if (x && S.cart.add({ product_id: x.id, variant_id: Number(b.dataset.quickAdd), slug: x.slug, title: x.title, brand: x.brand?.name || "", category: x.category?.name || "", size: "", color: "", sku: "", image: x.image || "" }, 1, Math.min(Number(b.dataset.max) || 3, Number(x.available_qty) || 1)) > 0) S.openDrawer();
        else S.toast("Ye cheez pehle se cart mein hai (limit poori).", "bad");
      });
    } catch (e) { /* related is optional */ }
  }

  function addToCart() {
    const p = state.product, v = selected();
    const err = $("#pdpError");
    err.hidden = true;
    if (!v) { err.textContent = sizes().length && !state.size ? "Pehle size chunein." : "Pehle rang chunein."; err.hidden = false; $("#pdpOptions").scrollIntoView({ behavior: "smooth", block: "center" }); return 0; }
    const added = S.cart.add({ product_id: p.id, variant_id: v.id, slug: p.slug, title: p.title, brand: p.brand?.name || "", category: p.category?.name || "", size: v.size || "", color: v.color || "", sku: v.sku || "", image: p.images?.[0]?.image_url || "" }, state.qty, Math.min(v.max_order_qty || 3, v.available_qty));
    if (added <= 0) { err.textContent = "Is cheez ki poori limit pehle se cart mein hai."; err.hidden = false; }
    renderPrice();
    return added;
  }

  async function load() {
    if (!slug) { notFound("Link mein product ka naam nahi hai."); return; }
    try {
      const { product: p } = await S.api(`product.php?slug=${encodeURIComponent(slug)}`);
      state.product = p;
      if (colors().length === 1) state.color = colors()[0];
      if (sizes().length === 1) state.size = sizes()[0];
      const c = S.condition(p.condition, p.condition_grade);
      $("#pdpCrumb").innerHTML = `<a href="store.html">Store</a>${p.category?.slug ? ` / <a href="store.html?category=${encodeURIComponent(p.category.slug)}">${esc(p.category.name)}</a>` : ""} / ${esc(p.title)}`;
      const cond = $("#pdpCond");
      cond.hidden = false;
      cond.className = "gs-pdp-cond" + (c.used ? " is-used" : "");
      cond.textContent = c.used ? `Purana${p.condition_grade ? ": " + p.condition_grade : ""}` : "Naya";
      $("#pdpTitle").textContent = p.title;
      $("#pdpShort").textContent = [p.brand?.name, p.short_description].filter(Boolean).join(". ");
      if (c.used && p.condition_disclosure) {
        const d = $("#pdpDisclose");
        d.hidden = false;
        d.innerHTML = `<strong>Halat ke baare mein</strong><p>${esc(p.condition_disclosure)}</p>`;
      }
      renderGallery(p);
      renderOptions();
      renderPrice();
      renderPolicy(p);
      setSeo(p);
      $("#pdp").setAttribute("aria-busy", "false");
      $("#pdpBar").hidden = false;
      const savedPin = S.pin.get();
      if (savedPin.length === 6) { $("#pdpPin").value = savedPin; checkPin(savedPin); }
      loadRelated(p);
    } catch (e) {
      if (e.status === 404 || e.code === "product_not_found") notFound();
      else notFound(e.message);
    }
  }

  /* ---------------- events ---------------- */
  $("#pdpOptions").addEventListener("click", (e) => {
    const s = e.target.closest("[data-size]"), c = e.target.closest("[data-color]"), g = e.target.closest("[data-open]");
    if (s) state.size = state.size === s.dataset.size ? null : s.dataset.size;
    if (c) state.color = state.color === c.dataset.color ? null : c.dataset.color;
    if (g) { const d = document.getElementById("acc-size"); if (d) { d.open = true; d.scrollIntoView({ behavior: "smooth", block: "center" }); } return; }
    if (s || c) { $("#pdpError").hidden = true; renderOptions(); renderPrice(); }
  });
  document.querySelectorAll("[data-qty]").forEach((b) => b.addEventListener("click", () => { state.qty += Number(b.dataset.qty); renderPrice(); }));
  $("#pdpAdd").addEventListener("click", () => { if (addToCart() > 0) S.openDrawer(); });
  $("#pdpBuyNow").addEventListener("click", () => {
    const v = selected();
    if (v && inCartQty(v.id) >= Math.min(v.max_order_qty || 3, S.MAX_PER_VARIANT)) { location.href = "store-checkout.html"; return; }
    if (addToCart() > 0) location.href = "store-checkout.html";
  });
  $("#pdpBarAdd").addEventListener("click", () => {
    if (!selected()) { $("#pdpOptions").scrollIntoView({ behavior: "smooth", block: "center" }); return; }
    if ($("#pdpAdd").disabled) return;
    if (addToCart() > 0) S.openDrawer();
  });
  $("#pdpPin").addEventListener("input", (e) => { e.target.value = e.target.value.replace(/\D/g, "").slice(0, 6); if (e.target.value.length === 6) checkPin(e.target.value); });
  $("#pdpPinForm").addEventListener("submit", (e) => { e.preventDefault(); checkPin($("#pdpPin").value.trim()); });
  window.addEventListener("gju-cart-change", () => { if (state.product) renderPrice(); });

  load();
})();
