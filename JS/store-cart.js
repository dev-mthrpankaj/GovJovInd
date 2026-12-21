/* Aspirant Store cart page (Dec 2026). Needs JS/store-core.js. */
(() => {
  "use strict";
  const S = window.GJUStore;
  if (!S || !document.getElementById("cartApp")) return;
  const $ = (s) => document.querySelector(s);
  const esc = S.esc, money = S.money;
  const state = { v: null, problem: null, pin: S.pin.get(), busy: false };

  function lineHtml(item, v) {
    const prob = state.problem && Number(state.problem.variant_id) === Number(item.variant_id) ? state.problem : null;
    const href = `store-product.html?slug=${encodeURIComponent(item.slug || v?.product_slug || "")}`;
    const meta = [item.size || v?.size, item.color || v?.color].filter(Boolean).join(", ");
    const max = Math.min(S.MAX_PER_VARIANT, v ? Math.max(1, v.available_qty) : S.MAX_PER_VARIANT);
    return `<article class="gs-line${prob ? " is-problem" : ""}" data-v="${Number(item.variant_id)}">
      <a class="gs-line-img" href="${href}" tabindex="-1" aria-hidden="true">${item.image ? `<img src="${esc(item.image)}" alt="" loading="lazy">` : ""}</a>
      <div>
        <h3><a href="${href}">${esc(v?.product_title || item.title)}</a></h3>
        <p class="gs-line-meta">${meta ? esc(meta) + " · " : ""}${v ? `${money(v.selling_price_paise)} har ek` : ""}</p>
        <div class="gs-line-ctl">
          <div class="gs-qty" role="group" aria-label="Quantity">
            <button type="button" data-dec aria-label="Ek kam" ${Number(item.quantity) <= 1 ? "disabled" : ""}>−</button><output>${Number(item.quantity)}</output><button type="button" data-inc aria-label="Ek zyada" ${Number(item.quantity) >= max ? "disabled" : ""}>+</button>
          </div>
          <button type="button" class="gs-link" data-remove>Hatayein</button>
        </div>
      </div>
      <div class="gs-line-price">${v ? `<strong>${money(v.line_total_paise)}</strong>${v.mrp_paise > v.selling_price_paise ? `<s>${money(v.mrp_paise * v.quantity)}</s>` : ""}` : ""}</div>
      ${prob ? `<p class="gs-line-msg">${esc(prob.text)}</p>` : ""}
    </article>`;
  }

  function render() {
    const items = S.cart.items();
    const count = items.reduce((a, i) => a + Number(i.quantity), 0);
    if (!items.length) {
      $("#cartSub").textContent = "Cart khaali hai";
      $("#cartWrap").innerHTML = `<div class="gs-empty" style="grid-column:1/-1"><div class="gs-empty-art" aria-hidden="true"><span></span></div><h2>Cart khaali hai</h2><p>Kitaabein, study material aur fitness ka saamaan dekhein.</p><a class="gs-btn gs-btn-ink" href="store.html">Store dekhein</a></div>`;
      return;
    }
    $("#cartSub").textContent = `${count} ${count === 1 ? "cheez" : "cheezein"}`;
    const byV = {};
    (state.v?.items || []).forEach((it) => { byV[it.variant_id] = it; });
    $("#cartLines").innerHTML = items.map((i) => lineHtml(i, byV[i.variant_id])).join("");

    const rows = [], v = state.v;
    let total = null, hint = "", ok = false;
    if (v) {
      rows.push(["Saamaan", money(v.subtotal_paise)]);
      const d = v.delivery;
      if (d && d.serviceable) {
        rows.push(["Delivery", d.delivery_fee_paise ? money(d.delivery_fee_paise) : "Free", d.delivery_fee_paise ? "" : "is-save"]);
        total = d.grand_total_paise;
        if (!d.minimum_order_met) hint = `Minimum order ${money(d.minimum_order_paise)} ka hai. ${money(d.minimum_order_paise - v.subtotal_paise)} ka aur saamaan jodein.`;
        ok = d.minimum_order_met;
      } else {
        rows.push(["Delivery", d ? "Is PIN par nahi" : "PIN code daalein"]);
        total = v.subtotal_paise;
        ok = !d; // no PIN yet: checkout will ask for it
      }
      const saved = (v.items || []).reduce((a, it) => a + Math.max(0, (it.mrp_paise - it.selling_price_paise) * it.quantity), 0);
      if (saved > 0) rows.push(["MRP se bachat", money(saved), "is-save"]);
    }
    if (state.problem) { hint = "Upar laal wali cheez theek karein, phir checkout karein."; ok = false; }
    $("#cartRows").innerHTML = rows.map(([k, val, c]) => `<div class="${c || ""}"><dt>${k}</dt><dd>${val}</dd></div>`).join("");
    $("#cartTotal").textContent = total === null ? "—" : money(total);
    const h = $("#cartHint"); h.hidden = !hint; h.textContent = hint;
    const btn = $("#cartCheckout");
    btn.setAttribute("aria-disabled", String(!ok || state.busy));
    btn.classList.toggle("is-disabled", !ok || state.busy);
    const po = v?.payment_options;
    $("#cartPay").textContent = po ? ["Payment:", po.online ? "Online (UPI/card)" : "", po.online && po.cod ? "ya" : "", po.cod ? "Cash on Delivery" : ""].filter(Boolean).join(" ") : "";
  }

  async function validate() {
    const items = S.cart.items();
    if (!items.length) { state.v = null; render(); return; }
    state.busy = true;
    try {
      const body = { items: S.cart.payload() };
      if (/^\d{6}$/.test(state.pin)) body.pin_code = state.pin;
      state.v = await S.api("cart-validate.php", body);
      state.problem = null;
      const d = state.v.delivery;
      $("#cartPinMsg").textContent = d ? (d.serviceable ? `${d.city}${d.eta ? ", " + (/^\d+$/.test(String(d.eta)) ? d.eta + " din mein delivery" : d.eta) : ""}` : `${d.pin_code} par abhi delivery nahi hai.`) : "";
    } catch (e) {
      if (e.status === 409 && e.data?.variant_id) {
        const map = { insufficient_stock: "Itna stock nahi bacha. Quantity kam karein ya hatayein.", variant_unavailable: "Ye cheez ab uplabdh nahi. Ise hatayein.", quantity_limit: "Quantity limit se zyada hai. Kam karein." };
        state.problem = { variant_id: e.data.variant_id, text: map[e.data.error] || e.message };
        state.v = null;
      } else {
        state.problem = null;
        $("#cartPinMsg").textContent = e.message;
      }
    } finally {
      state.busy = false;
      render();
    }
  }

  $("#cartWrap").addEventListener("click", (e) => {
    const line = e.target.closest("[data-v]");
    if (!line) return;
    const id = Number(line.dataset.v);
    const item = S.cart.items().find((i) => Number(i.variant_id) === id);
    if (!item) return;
    if (e.target.closest("[data-remove]")) { S.cart.remove(id); S.toast("Cart se hata diya"); }
    else if (e.target.closest("[data-inc]")) S.cart.setQty(id, Number(item.quantity) + 1);
    else if (e.target.closest("[data-dec]")) S.cart.setQty(id, Number(item.quantity) - 1);
    else return;
    validate();
  });
  $("#cartCheckout").addEventListener("click", (e) => { if ($("#cartCheckout").getAttribute("aria-disabled") === "true") e.preventDefault(); });
  const pinIn = $("#cartPin");
  pinIn.value = state.pin;
  pinIn.addEventListener("input", () => { pinIn.value = pinIn.value.replace(/\D/g, "").slice(0, 6); });
  $("#cartPinForm").addEventListener("submit", (e) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(pinIn.value)) { $("#cartPinMsg").textContent = "Sahi 6 digit PIN code likhein."; return; }
    state.pin = pinIn.value; S.pin.set(state.pin); validate();
  });
  window.addEventListener("storage", (e) => { if (e.key === "gjuStoreCart") validate(); });

  render();
  validate();
})();
