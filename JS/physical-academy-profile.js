/* Rauph Sir Physical Academy: student profile, fee status, online or cash fee payment, document upload. */
(() => {
  "use strict";
  const API = "https://test.govjobupdates.com/live-test/academy-api";
  const $ = (s) => document.querySelector(s);
  let token = sessionStorage.getItem("rspa_token") || "";
  let student = null;
  const money = (p) => `₹${(Number(p || 0) / 100).toFixed(2)}`;
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const DOCS = {
    aadhaar: ["Aadhaar Card", "PDF only • max 100 KB", "application/pdf,.pdf", 102400, true],
    high_school: ["High School Marksheet", "PDF only • max 100 KB", "application/pdf,.pdf", 102400, true],
    intermediate: ["Intermediate Marksheet", "PDF only • max 100 KB", "application/pdf,.pdf", 102400, true],
    photo: ["Passport Photo", "JPG/PNG/WEBP • max 30 KB", "image/jpeg,image/png,image/webp", 30720, false],
  };

  function msg(t, type = "error") {
    const b = $("#paProfileMessage");
    if (!b) return;
    b.textContent = t || "";
    b.className = `pa-message ${t ? "show" : ""} ${type}`.trim();
  }
  async function api(path, opt = {}) {
    const headers = { "X-Requested-With": "XMLHttpRequest", ...(opt.headers || {}) };
    if (token) headers.Authorization = `Bearer ${token}`;
    const r = await fetch(`${API}/${path}`, { ...opt, headers });
    const d = await r.json().catch(() => null);
    if (!r.ok || !d?.success) throw new Error(d?.message || "Request failed.");
    return d;
  }
  function cashBox(c, note) {
    const what = c.payment_type === "enrollment" ? "Enrollment fee + first month" : "Monthly coaching fee";
    return `<div class="pa-cash-result is-inline">
      <div class="pa-cash-code"><span>Cash payment code</span><strong>${esc(c.request_code)}</strong></div>
      <dl class="pa-cash-facts"><div><dt>Amount to pay</dt><dd>${money(c.amount_paise)}</dd></div><div><dt>For</dt><dd>${what}</dd></div></dl>
      ${note ? `<p class="pa-cash-note"><i class="fas fa-location-dot" aria-hidden="true"></i> ${esc(note)}</p>` : ""}
      <p class="pa-cash-wait">Waiting for the academy to confirm your cash. You get a receipt by email once it is confirmed.</p>
    </div>`;
  }
  function renderDocs(missing) {
    const box = $("#paDocsPanel");
    if (!box) return;
    if (!missing || !missing.length) { box.hidden = true; box.innerHTML = ""; return; }
    box.hidden = false;
    box.innerHTML = `<div class="pa-section-head compact"><span>Documents</span><h2>Upload your documents</h2><p>Your enrollment becomes active after all four documents are uploaded${student?.status === "payment_pending" ? " and your cash payment is confirmed" : ""}.</p></div>
      <form id="paDocsForm" class="pa-form"><div class="pa-doc-grid">${Object.entries(DOCS).map(([k, d]) => `<label><span>${d[0]}${missing.includes(k) ? ' <em class="pa-missing">missing</em>' : ""}</span><small>${d[1]}</small><input type="file" name="${k}" accept="${d[2]}" required></label>`).join("")}</div>
      <div id="paDocsMessage" class="pa-message"></div><button class="pa-btn pa-btn-primary"><i class="fas fa-upload"></i> Upload Documents</button></form>`;
    $("#paDocsForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const out = $("#paDocsMessage");
      const btn = e.target.querySelector("button");
      try {
        const fd = new FormData();
        fd.append("enrollment_no", student.enrollment_no);
        fd.append("mobile", student.mobile);
        fd.append("date_of_birth", student.date_of_birth);
        for (const [k, d] of Object.entries(DOCS)) {
          const f = e.target.elements[k].files[0];
          if (!f) throw new Error(`${d[0]} is required.`);
          if (f.size > d[3]) throw new Error(`${d[0]} exceeds the compressed size limit.`);
          if (d[4] && f.type !== "application/pdf") throw new Error(`${d[0]} must be PDF only.`);
          if (!d[4] && !["image/jpeg", "image/png", "image/webp"].includes(f.type)) throw new Error(`${d[0]} must be JPG, PNG or WEBP.`);
          fd.append(k, f);
        }
        btn.disabled = true;
        btn.textContent = "Uploading…";
        const r = await fetch(`${API}/upload-documents.php`, { method: "POST", body: fd });
        const d = await r.json().catch(() => null);
        if (!r.ok || !d?.success) throw new Error(d?.message || "Document upload failed.");
        await loadProfile();
        msg(d.message, "success");
      } catch (err) {
        out.textContent = err.message;
        out.className = "pa-message show error";
        btn.disabled = false;
        btn.innerHTML = '<i class="fas fa-upload"></i> Upload Documents';
      }
    });
  }
  async function loadProfile() {
    const d = await api("profile.php");
    const s = (student = d.student);
    $("#paLoginCard").hidden = true;
    $("#paDashboard").hidden = false;
    $("#paProfileName").textContent = s.student_name;
    $("#paProfileEnrollment").textContent = s.enrollment_no;
    $("#paProfileFather").textContent = s.father_name;
    $("#paProfileMobile").textContent = s.mobile;
    $("#paProfileEmail").textContent = s.email;
    $("#paProfileJoin").textContent = s.join_date || "-";
    $("#paProfileStatus").textContent = s.status === "payment_pending" ? "cash payment pending" : s.status.replaceAll("_", " ");
    if (s.photo_url) $("#paProfilePhoto").src = s.photo_url;

    const c = d.current_fee;
    const actions = document.querySelector(".pa-payment-actions");
    const cash = d.cash_request;
    const offlineBtn = $("#paPayOffline");
    offlineBtn.hidden = !d.cash_enabled;
    $("#paPayOnline").disabled = false;
    offlineBtn.disabled = false;
    msg("");
    let cashInfo = $("#paCashInfo");
    if (!cashInfo) {
      cashInfo = document.createElement("div");
      cashInfo.id = "paCashInfo";
      $("#paFeeDetails").after(cashInfo);
    }
    cashInfo.innerHTML = cash ? cashBox(cash, d.cash_note) : "";

    if (cash && cash.payment_type === "enrollment") {
      $("#paFeeHeadline").textContent = "Cash payment pending";
      $("#paFeeDetails").innerHTML = "";
      actions.hidden = true;
    } else if (!c) {
      $("#paFeeHeadline").textContent = s.status === "cancelled" ? "Enrollment Cancelled" : "No fee currently due";
      $("#paFeeDetails").innerHTML = `<div><span>Next Fee Date</span><strong>${esc(s.next_fee_date || "-")}</strong></div>`;
      actions.hidden = true;
    } else {
      $("#paFeeHeadline").textContent = `${money(c.payable_paise)} payable`;
      $("#paFeeDetails").innerHTML = `<div><span>Due Date</span><strong>${esc(c.due_date)}</strong></div><div><span>Monthly Fee</span><strong>${money(c.monthly_fee_paise)}</strong></div><div><span>Late Days</span><strong>${c.late_days}</strong></div><div><span>Late Fee</span><strong>${money(c.late_fee_paise)}</strong></div><div><span>Admin Waiver</span><strong>-${money(c.waiver_paise)}</strong></div><div><span>Total Due</span><strong>${money(c.payable_paise)}</strong></div>`;
      actions.hidden = false;
      if (c.status === "offline_pending") {
        $("#paPayOnline").disabled = true;
        offlineBtn.disabled = true;
      }
    }
    $("#paPaymentHistory").innerHTML = d.payments.length
      ? d.payments.map((p) => `<div class="pa-history-row"><strong>${esc(p.receipt_no || "Receipt pending")}</strong><span>${esc(p.payment_type)}</span><span>${p.payment_mode === "offline" ? "cash" : "online"}</span><span>${money(p.amount_paise)}</span></div>`).join("")
      : "<p>No paid fee receipts yet.</p>";
    renderDocs(d.missing_documents);
  }

  $("#paLoginForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const b = $("#paLoginMessage");
    b.textContent = "";
    try {
      const d = await api("login.php", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enrollment_no: $("#paLoginEnrollment").value, mobile: $("#paLoginMobile").value, date_of_birth: $("#paLoginDob").value }) });
      token = d.token;
      sessionStorage.setItem("rspa_token", token);
      await loadProfile();
    } catch (err) {
      b.textContent = err.message;
      b.className = "pa-message show error";
    }
  });

  $("#paPayOnline")?.addEventListener("click", async () => {
    try {
      msg("");
      const o = await api("monthly-create-order.php", { method: "POST" });
      const rz = new Razorpay({
        key: o.razorpay_key_id, amount: o.amount, currency: o.currency, name: "Rauph Sir Physical Academy", description: "Monthly Coaching Fee",
        order_id: o.razorpay_order_id, prefill: o.prefill, theme: { color: "#0b5d3b" },
        handler: async (r) => {
          try {
            const v = await api("monthly-verify.php", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ payment_id: o.payment_id, razorpay_order_id: r.razorpay_order_id, razorpay_payment_id: r.razorpay_payment_id, razorpay_signature: r.razorpay_signature }) });
            await loadProfile();
            msg(`Payment successful. Receipt ${v.receipt_no} has been emailed to you.`, "success");
          } catch (e) { msg(e.message); }
        },
      });
      rz.open();
    } catch (e) { msg(e.message); }
  });

  $("#paPayOffline")?.addEventListener("click", async () => {
    if (!confirm("Pay this fee in cash at the academy? You will get a payment code to show at the office.")) return;
    try {
      await api("offline-request.php", { method: "POST" });
      await loadProfile();
      msg("Cash payment code created. Show it at the academy office when you pay.", "success");
    } catch (e) { msg(e.message); }
  });

  if (token) loadProfile().catch(() => { sessionStorage.removeItem("rspa_token"); token = ""; });
})();
