/* Rauph Sir Physical Academy: new enrollment. Pay online (Razorpay) or in cash at the academy office. */
(() => {
  "use strict";
  const API = "https://test.govjobupdates.com/live-test/academy-api";
  const $ = (s) => document.querySelector(s);
  let settings = null;
  let verified = null; // set once a payment or cash request succeeded, so a retry only re-uploads documents
  const money = (p) => `₹${(Number(p || 0) / 100).toFixed(0)}`;
  const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function msg(t, type = "error") {
    const b = $("#paMessage");
    b.textContent = t || "";
    b.className = `pa-message ${t ? "show" : ""} ${type}`.trim();
  }
  function mode() {
    const r = document.querySelector('input[name="paPayMode"]:checked');
    return r && settings?.cash_enabled ? r.value : "online";
  }
  function total() { return settings ? settings.enrollment_fee_paise + settings.monthly_fee_paise : 0; }
  function setButton(state) {
    const b = $("#paSubmit");
    if (state === "busy") { b.disabled = true; return; }
    b.disabled = false;
    if (verified) { b.innerHTML = '<i class="fas fa-upload"></i> Retry Document Upload'; return; }
    b.innerHTML = mode() === "cash"
      ? '<i class="fas fa-money-bill-wave"></i> Enroll & Get Cash Payment Code'
      : `<i class="fas fa-lock"></i> Pay ${money(total())} & Enroll`;
  }
  function validateFile(f, max, pdf, label) {
    if (!f) throw new Error(`${label} is required.`);
    if (f.size > max) throw new Error(`${label} exceeds the compressed size limit.`);
    if (pdf && f.type !== "application/pdf") throw new Error(`${label} must be PDF only.`);
    if (!pdf && !["image/jpeg", "image/png", "image/webp"].includes(f.type)) throw new Error(`${label} must be JPG, PNG or WEBP.`);
  }
  async function load() {
    const r = await fetch(`${API}/settings.php`, { cache: "no-store" });
    const d = await r.json();
    if (!r.ok || !d.success) throw new Error("Live academy fees could not be loaded.");
    settings = d;
    $("#paEnrollmentFee").textContent = money(d.enrollment_fee_paise);
    $("#paMonthlyFee").textContent = money(d.monthly_fee_paise);
    $("#paInitialTotal").textContent = money(total());
    const cash = $("#paCashOption");
    if (cash) {
      cash.hidden = !d.cash_enabled;
      if (d.cash_note) $("#paCashNote").textContent = d.cash_note;
    }
    setButton();
  }
  async function post(url, body) {
    const r = await fetch(`${API}/${url}`, { method: "POST", headers: { "Content-Type": "application/json", "X-Requested-With": "XMLHttpRequest" }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => null);
    if (!r.ok || !d?.success) throw new Error(d?.message || "Request failed.");
    return d;
  }
  async function upload(info) {
    const fd = new FormData();
    fd.append("enrollment_no", info.enrollment_no);
    fd.append("mobile", info.mobile);
    fd.append("date_of_birth", info.date_of_birth);
    fd.append("aadhaar", $("#paAadhaar").files[0]);
    fd.append("high_school", $("#paHighSchool").files[0]);
    fd.append("intermediate", $("#paIntermediate").files[0]);
    fd.append("photo", $("#paPhoto").files[0]);
    const r = await fetch(`${API}/upload-documents.php`, { method: "POST", body: fd });
    const d = await r.json().catch(() => null);
    if (!r.ok || !d?.success) throw new Error(d?.message || "Document upload failed.");
    return d;
  }
  function showCashResult(c, docsOk) {
    const box = $("#paCashResult");
    box.innerHTML = `
      <div class="pa-cash-head"><i class="fas fa-circle-check" aria-hidden="true"></i><div><strong>Enrollment request received</strong><span>Pay in cash at the academy to confirm your seat.</span></div></div>
      <div class="pa-cash-code"><span>Your payment code</span><strong>${esc(c.request_code)}</strong></div>
      <dl class="pa-cash-facts">
        <div><dt>Amount to pay</dt><dd>${money(c.amount)}</dd></div>
        <div><dt>Enrollment No.</dt><dd>${esc(c.enrollment_no)}</dd></div>
      </dl>
      ${c.cash_note ? `<p class="pa-cash-note"><i class="fas fa-location-dot" aria-hidden="true"></i> ${esc(c.cash_note)}</p>` : ""}
      <ol class="pa-cash-steps">
        <li>Take a screenshot of this code. It has also been emailed to you.</li>
        <li>Pay ${money(c.amount)} in cash at the academy and tell them the code.</li>
        <li>You get a receipt by email as soon as the academy confirms. Always ask for it.</li>
      </ol>
      ${docsOk ? "" : '<p class="pa-message show error">Your documents did not upload. Open Student Profile with your Enrollment No., mobile number and date of birth, and upload them there.</p>'}
      <a class="pa-btn pa-btn-light" href="physical-academy-profile.html"><i class="fas fa-id-card" aria-hidden="true"></i> Open Student Profile</a>`;
    box.hidden = false;
    $("#paEnrollForm").hidden = true;
    box.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function readForm() {
    return { student_name: $("#paStudentName").value, father_name: $("#paFatherName").value, date_of_birth: $("#paDob").value, mobile: $("#paMobile").value, email: $("#paEmail").value, purpose: $("#paPurpose").value };
  }

  document.querySelectorAll('input[name="paPayMode"]').forEach((r) => r.addEventListener("change", () => { msg(""); setButton(); }));

  $("#paEnrollForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    msg("");
    const b = $("#paSubmit");
    try {
      if (!settings) throw new Error("Fees are still loading.");
      validateFile($("#paAadhaar").files[0], 102400, true, "Aadhaar Card");
      validateFile($("#paHighSchool").files[0], 102400, true, "High School Marksheet");
      validateFile($("#paIntermediate").files[0], 102400, true, "Intermediate Marksheet");
      validateFile($("#paPhoto").files[0], 30720, false, "Passport Photo");
      setButton("busy");

      if (verified) { // payment or cash request already done; only the document upload failed last time
        b.textContent = "Uploading documents…";
        const u = await upload(verified);
        if (verified.cash) { showCashResult(verified.cash, true); return; }
        msg(`${u.message} Your Enrollment Number is ${verified.enrollment_no}.`, "success");
        b.innerHTML = '<i class="fas fa-check"></i> Enrollment Completed';
        b.disabled = true;
        return;
      }

      if (mode() === "cash") {
        b.textContent = "Creating your cash payment code…";
        const c = await post("enroll-cash-request.php", readForm());
        verified = { enrollment_no: c.enrollment_no, mobile: c.mobile, date_of_birth: c.date_of_birth, cash: c };
        b.textContent = "Uploading documents…";
        let docsOk = true;
        try { await upload(verified); } catch (err) { docsOk = false; }
        showCashResult(c, docsOk);
        return;
      }

      b.textContent = "Preparing Payment…";
      const o = await post("enroll-create-order.php", readForm());
      const rz = new Razorpay({
        key: o.razorpay_key_id, amount: o.amount, currency: o.currency, name: "Rauph Sir Physical Academy",
        description: "Enrollment + First Month Coaching Fee", order_id: o.razorpay_order_id, prefill: o.prefill, theme: { color: "#0b5d3b" },
        handler: async (res) => {
          try {
            msg("Payment verified. Uploading your compressed documents…", "success");
            const v = await post("verify-enrollment.php", { payment_id: o.payment_id, razorpay_order_id: res.razorpay_order_id, razorpay_payment_id: res.razorpay_payment_id, razorpay_signature: res.razorpay_signature });
            verified = v;
            await upload(v);
            msg(`Enrollment successful! Your Enrollment Number is ${v.enrollment_no}. Receipt ${v.receipt_no} has been emailed to you.`, "success");
            e.target.reset();
            b.disabled = true;
            b.innerHTML = '<i class="fas fa-check"></i> Enrollment Completed';
          } catch (err) {
            msg(verified ? `Payment received (Enrollment No. ${verified.enrollment_no}), but the documents did not upload: ${err.message} Tap Retry, or upload them later from Student Profile.` : err.message);
            setButton();
          }
        },
        modal: { ondismiss: () => { if (!verified) { msg("Payment window closed. You can try again, or choose cash.");setButton(); } } },
      });
      rz.on("payment.failed", () => { msg("Payment was not completed. No enrollment fee has been marked paid."); setButton(); });
      rz.open();
    } catch (err) {
      msg(err.message);
      setButton();
    }
  });

  load().catch((e) => msg(e.message));
})();
