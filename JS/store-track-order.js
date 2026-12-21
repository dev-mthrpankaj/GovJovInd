/* Aspirant Store order tracking (Dec 2026). Needs JS/store-core.js. */
(() => {
  "use strict";
  const S = window.GJUStore;
  if (!S || !document.getElementById("trApp")) return;
  const $ = (s) => document.querySelector(s);
  const esc = S.esc, money = S.money;
  const LAST_ORDER_KEY = "gjuStoreLastOrder";

  const LABEL = {
    placed: "Order mila", confirmed: "Confirm", packed: "Pack ho gaya", shipped: "Raste mein", out_for_delivery: "Delivery ke liye nikla",
    delivered: "Deliver ho gaya", cancelled: "Cancel", delivery_failed: "Delivery nahi ho payi", rto_in_transit: "Wapas aa raha hai",
    rto_received: "Wapas aa gaya", lost_in_transit: "Raste mein kho gaya", returned: "Return ho gaya", refunded: "Refund ho gaya",
  };
  const STEPS = [["placed", "placed_at"], ["confirmed", "confirmed_at"], ["packed", "packed_at"], ["shipped", "shipped_at"], ["delivered", "delivered_at"]];
  const fmt = (d) => { if (!d) return ""; const t = new Date(String(d).replace(" ", "T") + "+05:30"); return isNaN(t) ? "" : t.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }); };

  function render(j) {
    const o = j.order, items = j.items || [], hist = j.history || [];
    const st = o.order_status;
    const bad = ["cancelled", "delivery_failed", "rto_in_transit", "rto_received", "lost_in_transit"].includes(st);
    const order = ["placed", "confirmed", "packed", "shipped", "out_for_delivery", "delivered"];
    let idx = order.indexOf(st);
    if (st === "out_for_delivery") idx = 3;
    const tl = STEPS.map(([k, at], i) => {
      const doneStep = idx > i || (idx === i && st === "delivered") || (o[at] && idx >= i);
      const now = !bad && idx === i && st !== "delivered";
      const label = k === "shipped" && st === "out_for_delivery" ? LABEL.out_for_delivery : LABEL[k];
      return `<li class="${doneStep && !now ? "is-done" : ""}${now ? " is-now" : ""}">${label}<small>${esc(fmt(o[at]))}</small></li>`;
    }).join("");
    const pay = o.payment_status === "paid" ? "Paid" : o.payment_method === "cod" ? "Cash on Delivery" : o.payment_status === "pending" ? "Payment pending" : esc(o.payment_status);
    const eta = o.delivery_eta_label ? (/^\d+$/.test(String(o.delivery_eta_label)) ? `${o.delivery_eta_label} din` : o.delivery_eta_label) : "";
    const ship = o.courier_partner || o.tracking_number || o.tracking_url;
    $("#trRes").innerHTML = `
      <div class="gs-track-head"><strong>${esc(o.order_number)}</strong><span class="gs-status ${bad ? "is-bad" : st === "delivered" ? "is-good" : ""}">${esc(LABEL[st] || st)}</span></div>
      ${bad ? `<p class="gs-note gs-note-bad">${st === "cancelled" ? "Ye order cancel ho chuka hai." : "Delivery mein dikkat aayi hai."} Madad ke liye support se baat karein.</p>` : `<ol class="gs-tl">${tl}</ol>`}
      ${o.payment_method !== "cod" && o.payment_status === "pending" && st === "placed" ? `<p class="gs-note gs-note-warn">Payment abhi confirm nahi hua. Paisa kat gaya ho to dobara pay na karein, kuch minute mein ye apne aap update hoga.</p>` : ""}
      ${ship ? `<p class="gs-note">${o.courier_partner ? `Courier: <strong>${esc(o.courier_partner)}</strong>. ` : ""}${o.tracking_number ? `Tracking no.: <strong>${esc(o.tracking_number)}</strong>. ` : ""}${o.tracking_url && /^https?:\/\//i.test(o.tracking_url) ? `<a href="${esc(o.tracking_url)}" target="_blank" rel="noopener">Courier par dekhein</a>` : ""}${o.shipment_note ? `<br>${esc(o.shipment_note)}` : ""}</p>` : ""}
      <div class="gs-track-grid" style="margin-top:16px">
        <div><h3>Saamaan</h3><ul>${items.map((i) => `<li><span>${esc(i.product_title_snapshot)}${i.quantity > 1 ? ` × ${Number(i.quantity)}` : ""}</span><b>${money(i.line_total_paise)}</b></li>`).join("")}<li style="border-top:1px dashed var(--rule);padding-top:8px"><span>Kul (delivery samet)</span><b>${money(o.grand_total_paise)}</b></li></ul></div>
        <div><h3>Delivery</h3><ul><li><span>Jagah</span><b>${esc([o.city, o.pin_code].filter(Boolean).join(" "))}</b></li>${eta ? `<li><span>Andazan samay</span><b>${esc(eta)}</b></li>` : ""}<li><span>Payment</span><b>${pay}</b></li></ul></div>
      </div>
      ${hist.length ? `<h3 style="margin:18px 0 8px;font-size:1rem">Order ki kahani</h3><ol class="gs-history">${hist.map((h) => `<li>${esc(LABEL[h.new_status] || h.new_status)}${h.note ? `: ${esc(h.note)}` : ""} <small style="color:var(--muted)">${esc(fmt(h.created_at))}</small></li>`).join("")}</ol>` : ""}`;
    $("#trRes").hidden = false;
  }

  async function track(no, mobile) {
    const err = $("#trError");
    err.hidden = true;
    $("#trBtn").disabled = true;
    try {
      const j = await S.api("track-order.php", { order_number: no, mobile });
      try { localStorage.setItem(LAST_ORDER_KEY, JSON.stringify({ order_number: no, mobile })); } catch (e) {}
      render(j);
    } catch (e) {
      $("#trRes").hidden = true;
      err.textContent = e.status === 404 ? "Is order number aur mobile ka koi order nahi mila. Dono dobara check karein." : e.message;
      err.hidden = false;
    } finally {
      $("#trBtn").disabled = false;
    }
  }

  $("#trMobile").addEventListener("input", (e) => { e.target.value = e.target.value.replace(/\D/g, "").slice(0, 10); });
  $("#trForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const no = $("#trNo").value.trim().toUpperCase(), m = $("#trMobile").value.trim();
    const err = $("#trError");
    if (!/^GJU-PS-\d{6}-[A-Z0-9]{6}$/.test(no)) { err.textContent = "Order number poora likhein, jaise GJU-PS-261221-AB3CD7."; err.hidden = false; return; }
    if (!/^[6-9]\d{9}$/.test(m)) { err.textContent = "Wahi 10 digit mobile likhein jo order mein diya tha."; err.hidden = false; return; }
    track(no, m);
  });

  const q = new URLSearchParams(location.search);
  let no = (q.get("order") || "").toUpperCase(), m = (q.get("mobile") || "").replace(/\D/g, "");
  if (!no) { try { const last = JSON.parse(localStorage.getItem(LAST_ORDER_KEY) || "null"); if (last) { no = last.order_number || ""; m = m || last.mobile || ""; } } catch (e) {} }
  if (no) $("#trNo").value = no;
  if (m) $("#trMobile").value = m;
  if (no && /^[6-9]\d{9}$/.test(m)) track(no, m);
})();
