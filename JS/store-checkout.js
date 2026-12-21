/* Aspirant Store checkout (Dec 2026). Online (Razorpay, store V2) or Cash on Delivery.
   Needs JS/store-core.js. Login is optional: if Firebase cannot load (blocked network), checkout still works. */
(() => {
"use strict";
let authMod = null;
const authReady = import("./store-account-auth.js").then((m) => { authMod = m; return m; }).catch(() => null);
async function storeAuthHeaders() { const m = await Promise.race([authReady, new Promise((r) => setTimeout(() => r(null), 4000))]); try { return m ? await m.storeAuthHeaders(false) : {}; } catch (e) { return {}; } }
async function getStoreUser() { const m = await Promise.race([authReady, new Promise((r) => setTimeout(() => r(null), 4000))]); return m ? m.getStoreUser() : null; }

const S = window.GJUStore;
const $ = (s) => document.querySelector(s);
const esc = S.esc, money = S.money;
const PROFILE_KEY = "gjuStoreCheckoutProfile";
const CHECKOUT_KEY = "gjuStoreCheckoutKey";
const LAST_ORDER_KEY = "gjuStoreLastOrder";
const PENDING_V2_KEY = "gjuStorePendingV2Payment";
const ls = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} },
};
const state = { v: null, method: null, placing: false, pinTimer: null };

/* ---------------- idempotency key: same cart + method => same key (no double orders) ---------------- */
function cartHash() { return JSON.stringify([S.cart.payload(), state.method]); }
function checkoutKey() {
  const want = cartHash();
  try {
    const saved = JSON.parse(ls.get(CHECKOUT_KEY) || "null");
    if (saved && saved.h === want && typeof saved.k === "string") return saved.k;
  } catch (e) {}
  const rand = (crypto.randomUUID ? crypto.randomUUID().replace(/-/g, "") : Date.now().toString(36) + Math.random().toString(36).slice(2, 14));
  const k = (state.method === "online" ? "gju_v2_" : "gju_cod_") + rand.slice(0, 32);
  ls.set(CHECKOUT_KEY, JSON.stringify({ h: want, k }));
  return k;
}

/* ---------------- form helpers ---------------- */
const F = { name: "#coName", mobile: "#coMobile", email: "#coEmail", pin: "#coPin", locality: "#coLocality", address: "#coAddress", address2: "#coAddress2", landmark: "#coLandmark", note: "#coNote" };
const val = (k) => $(F[k]).value.trim();
function prefill() {
  let p = {};
  try { p = JSON.parse(ls.get(PROFILE_KEY) || "{}") || {}; } catch (e) {}
  Object.keys(F).forEach((k) => { if (k !== "note" && p[k] && !$(F[k]).value) $(F[k]).value = p[k]; });
  if (!val("pin") && S.pin.get()) $(F.pin).value = S.pin.get();
}
function saveProfile() {
  const p = {};
  Object.keys(F).forEach((k) => { if (k !== "note") p[k] = val(k); });
  ls.set(PROFILE_KEY, JSON.stringify(p));
}
function invalid(k, msg) {
  const el = $(F[k]);
  el.setAttribute("aria-invalid", "true");
  el.addEventListener("input", () => el.removeAttribute("aria-invalid"), { once: true });
  showError(msg);
  el.scrollIntoView({ behavior: "smooth", block: "center" });
  setTimeout(() => el.focus({ preventScroll: true }), 300);
  return false;
}
function checkForm() {
  if (val("name").length < 2) return invalid("name", "Apna poora naam likhein.");
  if (!/^[6-9]\d{9}$/.test(val("mobile"))) return invalid("mobile", "Sahi 10 digit mobile number likhein.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(val("email"))) return invalid("email", "Sahi email likhein. Order confirmation isi par aayega.");
  if (!/^\d{6}$/.test(val("pin"))) return invalid("pin", "Sahi 6 digit PIN code likhein.");
  if (!state.v?.delivery?.serviceable) return invalid("pin", "Is PIN code par abhi delivery nahi hai.");
  if (val("locality").length < 2) return invalid("locality", "Mohalla / area likhein.");
  if (val("address").length < 4) return invalid("address", "Makaan no. aur gali likhein.");
  if (!state.method) { showError("Payment ka tareeka chunein."); $("#coPay").scrollIntoView({ behavior: "smooth", block: "center" }); return false; }
  return true;
}
function showError(msg) { const e = $("#coError"); e.textContent = msg || ""; e.hidden = !msg; }

/* ---------------- validate cart + delivery ---------------- */
async function refresh() {
  const items = S.cart.items();
  if (!items.length) { emptyCart(); return; }
  const body = { items: S.cart.payload() };
  if (/^\d{6}$/.test(val("pin"))) body.pin_code = val("pin");
  try {
    state.v = await S.api("cart-validate.php", body);
    showError("");
  } catch (e) {
    state.v = null;
    showError(e.status === 409 ? "Cart mein kuch badla hai (stock ya daam). Cart dekh kar theek karein." : e.message);
    renderSummary(true);
    return;
  }
  const d = state.v.delivery, msg = $("#coPinMsg");
  if (d) {
    msg.textContent = d.serviceable ? `${d.city}${d.eta ? ", " + (/^\d+$/.test(String(d.eta)) ? d.eta + " din mein delivery" : d.eta) : ""}` : "Is PIN par abhi delivery nahi hai.";
    msg.style.color = d.serviceable ? "var(--ok)" : "var(--bad)";
    if (d.serviceable) S.pin.set(d.pin_code);
  } else { msg.textContent = ""; }
  renderPay();
  renderSummary(false);
}
function renderPay() {
  // Older backend (before the Dec 2026 update) has no payment_options: COD only, as before.
  const po = state.v?.payment_options || { online: false, cod: !state.v?.delivery || !!state.v.delivery.cod_available };
  const d = state.v?.delivery;
  const codOk = po.cod && (!d || d.cod_available);
  if (state.method === "online" && !po.online) state.method = null;
  if (state.method === "cod" && !codOk) state.method = null;
  if (!state.method) state.method = po.online ? "online" : codOk ? "cod" : null;
  const opts = [];
  opts.push(`<label class="gs-pay-opt${po.online ? "" : " is-off"}"><input type="radio" name="pay" value="online" ${state.method === "online" ? "checked" : ""} ${po.online ? "" : "disabled"}>
    <i class="fas fa-mobile-screen" aria-hidden="true"></i><span><strong>Online payment</strong><small>${po.online ? "UPI, card, net banking (Razorpay). Order turant confirm." : "Cart ki kuch cheezein abhi online payment ke liye taiyaar nahi."}</small></span>${po.online ? "<em>Fast</em>" : ""}</label>`);
  opts.push(`<label class="gs-pay-opt${codOk ? "" : " is-off"}"><input type="radio" name="pay" value="cod" ${state.method === "cod" ? "checked" : ""} ${codOk ? "" : "disabled"}>
    <i class="fas fa-money-bill-wave" aria-hidden="true"></i><span><strong>Cash on Delivery</strong><small>${codOk ? "Delivery par nakad ya UPI se dein." : "Is order / PIN par COD uplabdh nahi."}</small></span></label>`);
  $("#coPay").innerHTML = opts.join("");
  $("#coPayHelp").textContent = !po.online && !codOk ? "Abhi koi payment tareeka uplabdh nahi. Support se baat karein." : "Jo aapke liye aasaan ho.";
}
function renderSummary(broken) {
  const v = state.v, items = S.cart.items();
  const byV = {}; (v?.items || []).forEach((it) => { byV[it.variant_id] = it; });
  $("#coItems").innerHTML = items.map((i) => {
    const it = byV[i.variant_id];
    return `<div class="gs-mini"><img src="${esc(i.image || "")}" alt="" loading="lazy" onerror="this.style.visibility='hidden'"><div><strong>${esc(it?.product_title || i.title)}</strong><small>${esc([i.size, i.color].filter(Boolean).join(", "))}${i.size || i.color ? " · " : ""}Qty ${Number(i.quantity)}</small></div><span>${it ? money(it.line_total_paise) : "…"}</span></div>`;
  }).join("");
  const rows = []; let total = null, hint = "", ready = false;
  if (v && !broken) {
    rows.push(["Saamaan", money(v.subtotal_paise)]);
    const d = v.delivery;
    if (d?.serviceable) {
      rows.push(["Delivery", d.delivery_fee_paise ? money(d.delivery_fee_paise) : "Free", d.delivery_fee_paise ? "" : "is-save"]);
      total = d.grand_total_paise;
      ready = !!d.minimum_order_met;
      if (!d.minimum_order_met) hint = `Minimum order ${money(d.minimum_order_paise)} ka hai. Cart mein aur saamaan jodein.`;
    } else {
      rows.push(["Delivery", d ? "Is PIN par nahi" : "PIN code daalein"]);
      total = v.subtotal_paise;
      if (!d) hint = "PIN code daalte hi delivery charge dikhega.";
    }
  }
  if (broken) hint = "Cart theek karne ke liye cart page par jaayein.";
  $("#coRows").innerHTML = rows.map(([k, x, c]) => `<div class="${c || ""}"><dt>${k}</dt><dd>${x}</dd></div>`).join("");
  $("#coTotal").textContent = total === null ? "—" : money(total);
  const h = $("#coHint");
  h.hidden = !hint;
  h.innerHTML = broken ? `${esc(hint)} <a href="store-cart.html">Cart kholen</a>` : esc(hint);
  // Keep the button usable so a tap shows which field is missing; block only a broken cart or an unmet minimum.
  const d = v?.delivery;
  const minBlocked = !!(d && d.serviceable && !d.minimum_order_met);
  const can = !!v && !broken && !!state.method && !state.placing && !minBlocked;
  $("#coPlace").disabled = !can;
  const bar = $("#coBar");
  bar.hidden = !v || broken;
  $("#coBarTotal").textContent = total === null ? "—" : money(total);
  $("#coBarMeta").textContent = state.method === "online" ? "Online payment" : state.method === "cod" ? "Cash on Delivery" : "";
  $("#coBarPlace").disabled = !can;
  $("#coBarPlace").textContent = state.placing ? "Ho raha hai…" : state.method === "online" ? "Pay karein" : "Order karein";
  $("#coPlaceLabel").textContent = state.placing ? "Ho raha hai…" : state.method === "online" ? (ready && total ? `${money(total)} pay karein` : "Pay karein") : "Order confirm karein (COD)";
}
function emptyCart() {
  $("#coWrap").innerHTML = `<div class="gs-empty" style="grid-column:1/-1"><div class="gs-empty-art" aria-hidden="true"><span></span></div><h2>Cart khaali hai</h2><p>Checkout ke liye pehle kuch cart mein daalein.</p><a class="gs-btn gs-btn-ink" href="store.html">Store dekhein</a></div>`;
}

/* ---------------- place order ---------------- */
function payload() {
  return {
    idempotency_key: checkoutKey(), customer_name: val("name"), mobile: val("mobile"), email: val("email"),
    address: val("address"), address_line2: val("address2"), landmark: val("landmark"), locality: val("locality"),
    pin_code: val("pin"), delivery_notes: val("note"), payment_method: state.method === "online" ? "online" : "cod",
    items: S.cart.payload(),
  };
}
async function authHeaders() { try { return await storeAuthHeaders(); } catch (e) { return {}; } }

async function place() {
  showError("");
  if (state.placing || !checkForm()) return;
  saveProfile();
  state.placing = true; renderSummary(false);
  const data = payload();
  try {
    const headers = { ...(await authHeaders()), "X-Checkout-Idempotency-Key": data.idempotency_key };
    if (state.method === "cod") {
      const j = await S.api("create-order.php", data, headers);
      done(j.order || {}, data.mobile, "cod");
    } else {
      const [j] = await Promise.all([S.api("v2-create-order.php", data, headers), loadRazorpay()]);
      const c = j.checkout || {};
      if (c.payment_status === "paid") { done({ order_number: c.order_number, grand_total_paise: c.grand_total_paise, eta: c.eta, payment_status: "paid" }, data.mobile, "online"); return; }
      if (!c.razorpay_order_id || !c.razorpay_key_id) throw new Error("Payment shuru nahi ho paya. Thodi der baad try karein.");
      await openRazorpay(c, data);
    }
  } catch (e) {
    const map = { too_many_open_cod: e.message, rate_limited: e.message, duplicate_checkout: "Ye order pehle hi ban chuka hai. Neeche 'Order track' se dekhein.", insufficient_exact_units: "Ye piece abhi kisi aur ke checkout mein hai ya bik gaya. Thodi der baad try karein.", v2_unit_tracking_required: "Ek cheez online payment ke liye taiyaar nahi. Cash on Delivery chunein." };
    showError(map[e.code] || e.message);
    if (e.status === 409) refresh();
  } finally {
    state.placing = false;
    if ($("#coDone").hidden) renderSummary(false);
  }
}

function loadRazorpay() {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = resolve;
    s.onerror = () => reject(new Error("Payment page load nahi hua. Internet check karke dobara try karein."));
    document.head.appendChild(s);
  });
}
function openRazorpay(c, data) {
  return new Promise((resolve) => {
    let finished = false;
    const holdSec = Math.max(300, (Number(c.reservation_hold_minutes) || 15) * 60 - 90);
    const rzp = new window.Razorpay({
      key: c.razorpay_key_id, amount: Number(c.amount_paise), currency: c.currency || "INR", order_id: c.razorpay_order_id,
      name: "GovJobUpdates Store", description: `Order ${c.order_number}`,
      prefill: { name: data.customer_name, email: data.email, contact: data.mobile },
      notes: { order_number: c.order_number }, theme: { color: "#15171c" },
      timeout: holdSec, // close the payment window before the stock hold is released
      modal: { ondismiss: () => { if (!finished) { showError("Payment poora nahi hua. Saamaan thodi der ke liye aapke liye ruka hai, dobara pay kar sakte hain."); resolve(); } } },
      handler: async (resp) => {
        finished = true;
        const v = { order_number: c.order_number, razorpay_order_id: resp.razorpay_order_id, razorpay_payment_id: resp.razorpay_payment_id, razorpay_signature: resp.razorpay_signature, mobile: data.mobile, total: c.amount_paise, eta: c.eta };
        ls.set(PENDING_V2_KEY, JSON.stringify(v));
        ls.set(LAST_ORDER_KEY, JSON.stringify({ order_number: c.order_number, mobile: data.mobile }));
        await verify(v);
        resolve();
      },
    });
    rzp.on("payment.failed", (r) => showError((r && r.error && r.error.description) || "Payment fail ho gaya. Dobara try karein."));
    rzp.open();
  });
}
async function verify(v) {
  try {
    await S.api("v2-verify-payment.php", { order_number: v.order_number, razorpay_order_id: v.razorpay_order_id, razorpay_payment_id: v.razorpay_payment_id, razorpay_signature: v.razorpay_signature });
    ls.del(PENDING_V2_KEY);
    done({ order_number: v.order_number, grand_total_paise: v.total, eta: v.eta, payment_status: "paid" }, v.mobile, "online");
  } catch (e) {
    if (e.code === "payment_not_captured") {
      showError("Payment bank se confirm ho raha hai. Dobara pay na karein, 10-15 minute mein order apne aap confirm ho jayega.");
    } else {
      showError(`${e.message} Paisa kat gaya ho to dobara pay na karein. Order number ${v.order_number} se 'Order track' karein, kuch minute mein apne aap update hoga.`);
    }
    renderTrackLink(v.order_number, v.mobile);
  }
}
function renderTrackLink(no, mobile) {
  const e = $("#coError");
  e.insertAdjacentHTML("beforeend", ` <a href="store-track-order.html?order=${encodeURIComponent(no)}&mobile=${encodeURIComponent(mobile)}">Order track karein</a>`);
}

function done(order, mobile, method) {
  ls.set(LAST_ORDER_KEY, JSON.stringify({ order_number: order.order_number || "", mobile }));
  ls.del(CHECKOUT_KEY);
  S.cart.clear();
  $("#coWrap").hidden = true;
  $("#coHead").hidden = true;
  $("#coBar").hidden = true;
  const d = $("#coDone");
  const eta = order.eta ? (/^\d+$/.test(String(order.eta)) ? `${order.eta} din mein` : order.eta) : "";
  d.innerHTML = `<div class="gs-done-mark"><i class="fas fa-check" aria-hidden="true"></i></div>
    <h1>Order ho gaya</h1>
    <p>${method === "online" ? "Payment mil gaya aur order confirm hai." : "Order mil gaya. Delivery par payment karein."}${eta ? ` Delivery ${esc(eta)}.` : ""}</p>
    <p>Jaankari ${esc(val("email") || "aapke email")} par bheji gayi hai.</p>
    <p class="gs-done-no">Order number: ${esc(order.order_number || "")}${order.grand_total_paise ? `, ${money(order.grand_total_paise)}` : ""}</p>
    <div class="gs-done-actions">
      <a class="gs-btn gs-btn-ink" href="store-track-order.html?order=${encodeURIComponent(order.order_number || "")}&mobile=${encodeURIComponent(mobile)}">Order track karein</a>
      <a class="gs-btn gs-btn-line" href="store-my-orders.html">Mere orders</a>
      <a class="gs-btn gs-btn-line" href="store.html">Aur khareedein</a>
    </div>`;
  d.hidden = false;
  window.scrollTo({ top: 0, behavior: "smooth" });
  d.focus({ preventScroll: true });
}

/* ---------------- account note ---------------- */
async function showAccount() {
  const box = $("#coAccount");
  try {
    const u = await getStoreUser();
    box.hidden = false;
    box.innerHTML = u
      ? `<span><i class="fas fa-circle-check" aria-hidden="true"></i> Ye order aapke account (${esc(u.email || u.phoneNumber || "login")}) mein judega.</span><a class="gs-link" href="store-my-orders.html">Mere orders</a>`
      : `<span>Login karke order karein to saare orders "Mere orders" mein dikhenge. Bina login bhi order kar sakte hain.</span><a class="gs-link" href="login.html?redirect=${encodeURIComponent("store-checkout.html")}">Login</a>`;
    if (u?.email && !val("email")) $(F.email).value = u.email;
    if (u?.displayName && !val("name")) $(F.name).value = u.displayName;
  } catch (e) { box.hidden = true; }
}

/* ---------------- events & boot ---------------- */
$("#coPay").addEventListener("change", (e) => { if (e.target.name === "pay") { state.method = e.target.value; renderSummary(false); } });
$(F.mobile).addEventListener("input", (e) => { e.target.value = e.target.value.replace(/\D/g, "").slice(0, 10); });
$(F.pin).addEventListener("input", (e) => {
  e.target.value = e.target.value.replace(/\D/g, "").slice(0, 6);
  clearTimeout(state.pinTimer);
  if (e.target.value.length === 6) state.pinTimer = setTimeout(refresh, 250);
  else { $("#coPinMsg").textContent = ""; if (state.v) { state.v.delivery = undefined; renderSummary(false); } }
});
$("#coPlace").addEventListener("click", place);
$("#coBarPlace").addEventListener("click", place);
$("#coForm").addEventListener("submit", (e) => { e.preventDefault(); place(); });

prefill();
showAccount();
(async () => {
  const pending = (() => { try { return JSON.parse(ls.get(PENDING_V2_KEY) || "null"); } catch (e) { return null; } })();
  if (pending && pending.order_number) { await verify(pending); if (!$("#coDone").hidden) return; }
  if (!S.cart.items().length) { emptyCart(); return; }
  renderSummary(false);
  refresh();
})();
})();
