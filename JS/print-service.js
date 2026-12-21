/* GovJobUpdates Print Service (Dec 2026)
   Upload -> options -> pickup/delivery -> pay (Razorpay) -> pickup code.
   Prices shown here are a live estimate using the same rules as the server; the server recalculates
   from its own page count before payment, so the amount in Razorpay is always the real one. */
(() => {
  "use strict";
  const API = "https://test.govjobupdates.com/live-test/print-api";
  const PDFJS = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";
  const PDFJS_WORKER = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
  const LS_ORDERS = "gju:print-orders";
  const LS_PENDING = "gju:print-pending-payment";
  const LS_PROFILE = "gju:print-profile";

  const $ = (s, r = document) => r.querySelector(s);
  const app = $("#printApp");
  if (!app) return;

  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[c]));
  const rs = (p) => { const v = (Number(p) || 0) / 100; return "₹" + (Number.isInteger(v) ? v.toLocaleString("en-IN") : v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })); };
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
    del(k) { try { localStorage.removeItem(k); } catch (e) {} },
  };
  const uid = () => (crypto.randomUUID ? crypto.randomUUID().replace(/-/g, "") : Date.now().toString(36) + Math.random().toString(36).slice(2)) + Date.now().toString(36);

  const state = {
    settings: null,
    files: [],
    fulfilment: "pickup",
    idemKey: null,
    paying: false,
  };

  /* ------------------------------------------------------------ api */
  async function api(path, body) {
    const opts = body === undefined
      ? { method: "GET", mode: "cors", credentials: "omit", cache: "no-store" }
      : { method: "POST", mode: "cors", credentials: "omit", cache: "no-store", headers: { "Content-Type": "application/json", "X-Requested-With": "XMLHttpRequest" }, body: JSON.stringify(body) };
    let r;
    try { r = await fetch(`${API}/${path}`, opts); } catch (e) { throw new Error("Internet connection check karein aur dobara try karein."); }
    const j = await r.json().catch(() => null);
    if (!r.ok || !j || !j.success) throw new Error((j && j.message) || "Server se jawab nahi aaya. Thodi der baad try karein.");
    return j;
  }

  /* ------------------------------------------------------------ pricing (mirror of print_price on server) */
  function parseRange(text, pages) {
    const t = String(text || "").trim().toLowerCase();
    if (!t || t === "all") return { count: pages };
    if (!/^[0-9,\-\s]+$/.test(t)) return { error: "Sirf number, comma aur dash likhein. Jaise 1-5, 8" };
    const sel = new Set();
    for (const raw of t.split(",")) {
      const part = raw.trim();
      if (!part) continue;
      let a, b;
      const m = part.match(/^(\d+)\s*-\s*(\d+)$/);
      if (m) { a = +m[1]; b = +m[2]; } else if (/^\d+$/.test(part)) { a = b = +part; } else return { error: "Range sahi nahi. Jaise 1-5, 8, 10-12" };
      if (a < 1 || b < a || b > pages) return { error: `Pages 1 se ${pages} ke beech hone chahiye` };
      for (let p = a; p <= b; p++) sel.add(p);
    }
    if (!sel.size) return { error: "Kam se kam ek page chunein" };
    return { count: sel.size };
  }

  function quote() {
    const s = state.settings;
    if (!s) return null;
    const R = s.rates;
    const ready = state.files.filter((f) => f.status === "ready");
    const lines = [];
    let bwSides = 0, invalid = false;
    for (const f of ready) {
      const o = f.opts;
      const range = o.rangeMode === "custom" ? parseRange(o.range, f.pages) : { count: f.pages };
      if (range.error) { invalid = true; lines.push({ f, error: range.error }); continue; }
      const sides = range.count * o.copies;
      const sheets = (o.sides === "double" ? Math.ceil(range.count / 2) : range.count) * o.copies;
      if (o.color === "bw") bwSides += sides;
      lines.push({ f, selected: range.count, sides, sheets });
    }
    const bulkDouble = R.bw_bulk_double ?? R.bw_bulk;
    const bulk = R.bw_bulk_min_sides > 0 && (R.bw_bulk > 0 || bulkDouble > 0) && bwSides >= R.bw_bulk_min_sides;
    let print = 0, binding = 0, totalSides = 0, totalSheets = 0, bulkSaving = 0;
    for (const l of lines) {
      if (l.error) continue;
      const o = l.f.opts;
      let rate = o.color === "color" ? (o.sides === "double" ? R.color_double : R.color_single) : (o.sides === "double" ? R.bw_double : R.bw_single);
      const base = rate;
      if (o.color === "bw" && bulk) {
        const b = o.sides === "double" ? bulkDouble : R.bw_bulk;
        if (b > 0) rate = Math.min(rate, b);
      }
      bulkSaving += (base - rate) * l.sides;
      l.rate = rate;
      l.print = rate * l.sides;
      l.binding = o.binding === "staple" ? R.staple * o.copies : o.binding === "spiral" ? R.spiral * o.copies : 0;
      l.total = l.print + l.binding;
      print += l.print; binding += l.binding; totalSides += l.sides; totalSheets += l.sheets;
    }
    const subtotal = print + binding;
    let delivery = 0;
    const freeAbove = s.delivery.free_above_paise;
    if (state.fulfilment === "delivery") delivery = freeAbove > 0 && subtotal >= freeAbove ? 0 : s.delivery.fee_paise;
    return { lines, bulk, bulkSaving, print, binding, subtotal, delivery, total: subtotal + delivery, totalSides, totalSheets, invalid };
  }

  /* ------------------------------------------------------------ settings */
  async function loadSettings() {
    try {
      const j = await api("settings.php");
      state.settings = j.settings;
    } catch (e) {
      $("#gpRateFoot").textContent = "Rates load nahi hue. Page refresh karein.";
      $("#gpPickupCard").hidden = true;
      showNotice("Print service se connect nahi ho paya. Internet check karke page refresh karein.", true);
      setUploadEnabled(false);
      return;
    }
    const s = state.settings;
    const per = (p) => (p > 0 ? rs(p) : "—");
    $('[data-rate="bw_single"]').textContent = per(s.rates.bw_single);
    $('[data-rate="bw_double"]').textContent = per(s.rates.bw_double);
    $('[data-rate="color_single"]').textContent = per(s.rates.color_single);
    $('[data-rate="color_double"]').textContent = per(s.rates.color_double);
    // Bulk row only when it actually lowers a price; the other cell shows the normal rate.
    const bd = s.rates.bw_bulk_double ?? s.rates.bw_bulk;
    const bulkS = s.rates.bw_bulk > 0 && s.rates.bw_bulk < s.rates.bw_single;
    const bulkD = bd > 0 && bd < s.rates.bw_double;
    if (s.rates.bw_bulk_min_sides > 0 && (bulkS || bulkD)) {
      $('[data-rate-row="bulk"]').hidden = false;
      $("[data-bulk-label]").textContent = `B/W, ${s.rates.bw_bulk_min_sides}+ side ka order`;
      $('[data-rate="bulk_single"]').textContent = per(bulkS ? s.rates.bw_bulk : s.rates.bw_single);
      $('[data-rate="bulk_double"]').textContent = per(bulkD ? bd : s.rates.bw_double);
    }
    if (s.rates.spiral > 0) {
      $('[data-rate-row="spiral"]').hidden = false;
      $('[data-rate="spiral"]').textContent = `${rs(s.rates.spiral)} har copy`;
    }
    renderPickupCard(s);
    const foot = [];
    foot.push("Dono side = kaagaz ke aage-peeche dono taraf print");
    if (s.delivery.enabled) foot.push(s.delivery.free_above_paise > 0 ? `${rs(s.delivery.free_above_paise)}+ par delivery free` : `Delivery ${rs(s.delivery.fee_paise)}`);
    $("#gpRateFoot").textContent = foot.join(". ") + (foot.length ? "." : "");

    $("#gpPickupLine").textContent = [s.pickup.name, s.pickup.address].filter(Boolean).join(", ");
    $("#gpPickupMeta").textContent = [s.pickup.eta, s.pickup.hours].filter(Boolean).join(". ");
    const areas = s.delivery.areas || [];
    const cities = [...new Set(areas.map((a) => a.city))];
    $("#gpDeliveryLine").textContent = cities.length ? `${cities.join(", ")} mein` : "Abhi uplabdh nahi";
    $("#gpDeliveryMeta").textContent = s.delivery.enabled ? [s.delivery.eta, s.delivery.free_above_paise > 0 ? `${rs(s.delivery.free_above_paise)} se upar free` : ""].filter(Boolean).join(". ") : "";
    $("#gpDeliveryPrice").textContent = s.delivery.enabled ? (s.delivery.fee_paise ? rs(s.delivery.fee_paise) : "Free") : "—";

    const pickupOpt = $('[data-fulfil="pickup"]'), delOpt = $('[data-fulfil="delivery"]');
    if (!s.pickup.enabled) { pickupOpt.classList.add("is-off"); pickupOpt.querySelector("input").disabled = true; }
    if (!s.delivery.enabled) { delOpt.classList.add("is-off"); delOpt.querySelector("input").disabled = true; }
    if (!s.pickup.enabled && s.delivery.enabled) { delOpt.querySelector("input").checked = true; setFulfilment("delivery"); }

    if (s.support_phone) {
      const wa = `https://wa.me/91${encodeURIComponent(s.support_phone)}`;
      $(".gp-ticket-fine").insertAdjacentHTML("beforeend", ` Koi dikkat? <a href="${wa}" target="_blank" rel="noopener">WhatsApp ${esc(s.support_phone)}</a>`);
    }
    if (!s.enabled) {
      showNotice("Print service jaldi shuru ho rahi hai. Abhi order nahi le rahe — rates dekh sakte hain.", true);
      setUploadEnabled(false);
    } else if (s.notice) {
      showNotice(s.notice, false);
    }
    render();
  }

  function renderPickupCard(s) {
    const card = $("#gpPickupCard");
    if (s.pickup.enabled) {
      $("#gpPickupName").textContent = s.pickup.name || "Pickup point";
      $("#gpPickupAddr").textContent = s.pickup.address || "";
      $("#gpPickupHours").textContent = [s.pickup.hours, s.pickup.eta].filter(Boolean).join(". ");
      const q = [s.pickup.name, s.pickup.address].filter(Boolean).join(", ");
      const map = $("#gpPickupMap");
      if (q) { map.href = "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(q); map.hidden = false; }
    } else if (s.delivery.enabled) {
      card.querySelector(".gp-pickup-label").textContent = "Home delivery";
      $("#gpPickupName").textContent = [...new Set((s.delivery.areas || []).map((a) => a.city))].join(", ") || "Chuninda PIN codes";
      $("#gpPickupAddr").textContent = s.delivery.eta || "";
      $("#gpPickupHours").textContent = "";
    } else {
      card.hidden = true;
    }
  }

  function showNotice(text, off) {
    const n = $("#gpNotice");
    n.textContent = text;
    n.classList.toggle("is-off", !!off);
    n.hidden = false;
  }
  function setUploadEnabled(on) {
    $("#gpDrop").classList.toggle("is-disabled", !on);
    $("#gpFileInput").disabled = !on;
    $("#gpCameraInput").disabled = !on;
  }

  /* ------------------------------------------------------------ pdf.js (thumbnail + browser page count) */
  let pdfjsPromise = null;
  function loadPdfJs() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    if (pdfjsPromise) return pdfjsPromise;
    pdfjsPromise = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = PDFJS; s.async = true;
      s.onload = () => { if (window.pdfjsLib) { window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER; resolve(window.pdfjsLib); } else reject(new Error("pdfjs")); };
      s.onerror = () => { pdfjsPromise = null; reject(new Error("pdfjs")); };
      document.head.appendChild(s);
    });
    return pdfjsPromise;
  }
  async function inspectPdf(file) {
    try {
      const lib = await loadPdfJs();
      const doc = await lib.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false }).promise;
      const page = await doc.getPage(1);
      const vp = page.getViewport({ scale: 1 });
      const scale = 180 / vp.width;
      const canvas = document.createElement("canvas");
      const v2 = page.getViewport({ scale });
      canvas.width = Math.ceil(v2.width); canvas.height = Math.ceil(v2.height);
      await page.render({ canvasContext: canvas.getContext("2d"), viewport: v2 }).promise;
      const pages = doc.numPages;
      doc.destroy();
      return { pages, thumb: canvas.toDataURL("image/jpeg", 0.8) };
    } catch (e) {
      return { pages: null, thumb: null, locked: e && e.name === "PasswordException" };
    }
  }

  /* ------------------------------------------------------------ files */
  const MAX_DEFAULT_MB = 20;
  function addFiles(list) {
    const s = state.settings;
    if (!s || !s.enabled) return;
    const max = s.limits.max_files;
    for (const file of list) {
      if (state.files.length >= max) { flashError(`Ek order mein ${max} files tak daal sakte hain.`); break; }
      const f = {
        id: uid().slice(0, 12), file, name: file.name || "photo.jpg", size: file.size, status: "checking", progress: 0,
        pages: null, token: null, thumb: null, error: "", checked: true,
        opts: { color: "bw", sides: "single", copies: 1, rangeMode: "all", range: "", binding: "none" },
      };
      state.files.push(f);
      processFile(f);
    }
    state.idemKey = null;
    renderFiles();
    render();
  }

  async function processFile(f) {
    const s = state.settings;
    const maxMb = (s && s.limits.max_file_mb) || MAX_DEFAULT_MB;
    const isPdf = /pdf$/i.test(f.file.type) || /\.pdf$/i.test(f.name);
    const isImg = /^image\/(jpeg|png|webp)$/i.test(f.file.type) || /\.(jpe?g|png|webp)$/i.test(f.name);
    if (!isPdf && !isImg) return fail(f, "Ye file type nahi chalega. PDF ya photo (JPG/PNG) daalein. Word file ko pehle PDF mein save karein.");
    if (f.size > maxMb * 1048576) return fail(f, `File ${(f.size / 1048576).toFixed(1)} MB ki hai. ${maxMb} MB tak ki file daalein.`);
    let clientPages = null;
    if (isPdf) {
      const info = await inspectPdf(f.file);
      if (info.locked) return fail(f, "Ye PDF password se locked hai. Password hata kar dobara save karein.");
      clientPages = info.pages;
      f.thumb = info.thumb;
      if (clientPages) f.pages = clientPages;
    } else {
      f.thumb = URL.createObjectURL(f.file);
      f.pages = 1;
    }
    f.status = "uploading";
    renderFile(f); render();
    upload(f, clientPages);
  }

  function upload(f, clientPages) {
    const fd = new FormData();
    fd.append("file", f.file, f.name);
    if (clientPages) fd.append("client_pages", String(clientPages));
    const xhr = new XMLHttpRequest();
    f.xhr = xhr;
    xhr.open("POST", `${API}/upload.php`);
    xhr.setRequestHeader("X-Requested-With", "XMLHttpRequest");
    xhr.upload.onprogress = (e) => {
      if (!e.lengthComputable) return;
      f.progress = Math.round((e.loaded / e.total) * 100);
      const bar = document.querySelector(`[data-file="${f.id}"] .gp-progress i`);
      if (bar) bar.style.width = f.progress + "%";
    };
    xhr.onload = () => {
      let j = null;
      try { j = JSON.parse(xhr.responseText); } catch (e) {}
      if (xhr.status >= 200 && xhr.status < 300 && j && j.success) {
        f.status = "ready";
        f.token = j.upload.token;
        f.pages = j.upload.pages;
        f.checked = j.upload.count_checked;
      } else {
        f.status = "error";
        f.error = (j && j.message) || (xhr.status === 413 ? "File bahut badi hai." : "Upload nahi hua. Dobara try karein.");
      }
      state.idemKey = null;
      renderFile(f); render();
    };
    xhr.onerror = () => { f.status = "error"; f.error = "Internet ki wajah se upload ruk gaya."; f.retry = true; renderFile(f); render(); };
    xhr.send(fd);
  }

  function fail(f, msg) { f.status = "error"; f.error = msg; renderFile(f); render(); }

  function removeFile(id) {
    const i = state.files.findIndex((x) => x.id === id);
    if (i < 0) return;
    const f = state.files[i];
    if (f.xhr && f.status === "uploading") f.xhr.abort();
    if (f.thumb && f.thumb.startsWith("blob:")) URL.revokeObjectURL(f.thumb);
    state.files.splice(i, 1);
    state.idemKey = null;
    renderFiles(); render();
  }

  /* ------------------------------------------------------------ rendering: file cards */
  function seg(name, value, choices) {
    return `<div class="gp-seg" role="group" data-opt="${name}">${choices.map(([v, label]) => `<button type="button" data-val="${v}" aria-pressed="${v === value}">${label}</button>`).join("")}</div>`;
  }
  function fileCardHtml(f) {
    const o = f.opts;
    const R = state.settings ? state.settings.rates : null;
    const stack = (f.pages || 0) > 1 ? " has-stack" : "";
    const thumb = f.thumb ? `<img src="${esc(f.thumb)}" alt="">` : `<i class="fas ${/pdf$/i.test(f.name) ? "fa-file-pdf" : "fa-image"} gp-thumb-ph" aria-hidden="true"></i>`;
    const sizeTxt = f.size >= 1048576 ? (f.size / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(f.size / 1024)) + " KB";
    let sub = sizeTxt;
    if (f.pages) sub = `${plural(f.pages, "page", "pages")}, ${sizeTxt}`;
    let body = "";
    if (f.status === "checking") body = `<p class="gp-file-sub">File check ho rahi hai…</p>`;
    else if (f.status === "uploading") body = `<div class="gp-progress" aria-label="Upload progress"><i style="width:${f.progress}%"></i></div><p class="gp-file-sub">Upload ho rahi hai…</p>`;
    else if (f.status === "error") body = `<p class="gp-file-err">${esc(f.error)}</p>${f.retry ? `<div><button type="button" class="gp-btn gp-btn-line" data-retry>Dobara upload karein</button></div>` : ""}`;
    else {
      const bindChoices = [["none", "Nahi"], ["staple", R && R.staple ? `Staple ${rs(R.staple)}` : "Staple"], ["spiral", R ? `Spiral ${rs(R.spiral)}` : "Spiral"]];
      body = `
        <div class="gp-opts">
          <div class="gp-opt"><span>Rang</span>${seg("color", o.color, [["bw", `<span class="gp-ink gp-ink-bw" aria-hidden="true"></span>B/W`], ["color", `<span class="gp-ink gp-ink-color" aria-hidden="true"><i></i><i></i><i></i><i></i></span>Color`]])}</div>
          <div class="gp-opt"><span>Kaagaz ke</span>${seg("sides", o.sides, [["single", "Ek side"], ["double", "Dono side"]])}</div>
          <div class="gp-opt"><span>Copies</span>
            <div class="gp-stepper"><button type="button" data-step="-1" aria-label="Ek copy kam">−</button><input type="number" inputmode="numeric" min="1" max="${state.settings.limits.max_copies}" value="${o.copies}" data-copies aria-label="Copies"><button type="button" data-step="1" aria-label="Ek copy zyada">+</button></div>
          </div>
          ${f.pages > 1 ? `<div class="gp-opt"><span>Pages</span>${seg("rangeMode", o.rangeMode, [["all", `Sab ${f.pages}`], ["custom", "Kuch pages"]])}
            <div data-range-wrap ${o.rangeMode === "custom" ? "" : "hidden"}><input class="gp-range-input" data-range value="${esc(o.range)}" placeholder="Jaise 1-5, 8" aria-label="Page range"><small class="gp-range-msg" data-range-msg></small></div></div>` : ""}
          ${f.pages > 1 || o.binding !== "none" ? `<div class="gp-opt"><span>Binding</span>${seg("binding", o.binding, bindChoices)}</div>` : ""}
        </div>
        <div class="gp-file-foot"><span data-line-meta></span><strong data-line-total></strong></div>`;
    }
    return `
      <div class="gp-thumb${stack}${o.color === "bw" ? " is-bw" : ""}">${stack ? `<div class="gp-thumb-sheet"></div>` : ""}<div class="gp-thumb-sheet">${thumb}</div>${f.pages ? `<span class="gp-thumb-pages">${f.pages}</span>` : ""}</div>
      <div class="gp-file-main">
        <div class="gp-file-top">
          <div style="min-width:0"><p class="gp-file-name">${esc(f.name)}</p><p class="gp-file-sub${f.status === "ready" && !f.checked ? " is-warn" : ""}">${esc(sub)}${f.status === "ready" && !f.checked ? ". Pages print se pehle dobara gine jayenge." : ""}</p></div>
          <button type="button" class="gp-remove" data-remove aria-label="${esc(f.name)} hatayein"><i class="fas fa-xmark" aria-hidden="true"></i></button>
        </div>
        ${body}
      </div>`;
  }
  function renderFile(f) {
    let el = document.querySelector(`[data-file="${f.id}"]`);
    if (!el) { renderFiles(); return; }
    el.className = "gp-file" + (f.status === "error" ? " is-error" : "");
    el.innerHTML = fileCardHtml(f);
  }
  function renderFiles() {
    const wrap = $("#gpFiles");
    const existing = new Map([...wrap.children].map((c) => [c.dataset.file, c]));
    const ids = new Set(state.files.map((f) => f.id));
    existing.forEach((el, id) => { if (!ids.has(id)) el.remove(); });
    state.files.forEach((f) => {
      if (!existing.has(f.id)) {
        const el = document.createElement("article");
        el.dataset.file = f.id;
        el.className = "gp-file";
        el.innerHTML = fileCardHtml(f);
        wrap.appendChild(el);
      }
    });
    $("#gpApplyAll").hidden = state.files.filter((f) => f.status === "ready").length < 2;
  }

  /* ------------------------------------------------------------ rendering: ticket */
  function render() {
    const s = state.settings;
    const q = quote();
    const files = state.files;
    const busy = files.some((f) => f.status === "checking" || f.status === "uploading");
    const ready = files.filter((f) => f.status === "ready");
    $("#gpTicketCount").textContent = files.length ? plural(files.length, "file", "files") : "Koi file nahi";

    // per-file footers
    if (q) q.lines.forEach((l) => {
      const card = document.querySelector(`[data-file="${l.f.id}"]`);
      if (!card) return;
      const meta = card.querySelector("[data-line-meta]"), total = card.querySelector("[data-line-total]"), msg = card.querySelector("[data-range-msg]");
      if (msg) { msg.textContent = l.error || (l.f.opts.rangeMode === "custom" && l.f.opts.range ? `${plural(l.selected, "page", "pages")} chune` : "Jaise 1-5, 8, 10-12"); msg.classList.toggle("is-bad", !!l.error); }
      if (l.error) { if (meta) meta.textContent = "Page range theek karein"; if (total) total.textContent = "—"; return; }
      if (meta) meta.textContent = `${l.sides} side × ${rs(l.rate)}${l.binding ? ` + binding ${rs(l.binding)}` : ""}${l.sheets !== l.sides ? `, ${l.sheets} kaagaz` : ""}`;
      if (total) total.textContent = rs(l.total);
    });

    const lines = $("#gpTicketLines");
    if (!q || !ready.length) {
      lines.innerHTML = `<li class="gp-ticket-empty">${busy ? "Files upload ho rahi hain…" : "File daalte hi yahan hisaab dikhega."}</li>`;
    } else {
      lines.innerHTML = q.lines.map((l) => {
        const o = l.f.opts;
        if (l.error) return `<li><b>${esc(l.f.name)}</b><em>—</em><small>Page range theek karein</small></li>`;
        const bits = [o.color === "color" ? "Color" : "B/W", o.sides === "double" ? "dono side" : "ek side", plural(o.copies, "copy", "copies")];
        if (o.binding !== "none") bits.push(o.binding === "spiral" ? "spiral" : "staple");
        return `<li><b>${esc(l.f.name)}</b><em>${rs(l.total)}</em><small>${bits.join(", ")}. ${l.sides} side</small></li>`;
      }).join("");
    }

    const sums = [];
    if (q && ready.length) {
      sums.push(["Print", rs(q.print)]);
      if (q.binding) sums.push(["Binding", rs(q.binding)]);
      if (q.bulk && q.bulkSaving > 0) sums.push(["Bulk B/W rate laga", "−" + rs(q.bulkSaving), "is-save"]);
      if (state.fulfilment === "delivery") sums.push(["Delivery", q.delivery ? rs(q.delivery) : "Free", q.delivery ? "" : "is-save"]);
    }
    $("#gpTicketSums").innerHTML = sums.map(([k, v, c]) => `<div class="${c || ""}"><dt>${k}</dt><dd>${v}</dd></div>`).join("");
    const total = q && ready.length ? q.total : 0;
    $("#gpTotal").textContent = rs(total);

    // hint: what blocks payment, else nudge to free delivery / bulk rate
    let hint = "", block = false;
    if (s && q && ready.length) {
      if (q.invalid) { hint = "Kisi file ki page range theek karein."; block = true; }
      else if (q.totalSides < s.min_sides) { hint = `Kam se kam ${s.min_sides} side print ka order hona chahiye.`; block = true; }
      else if (q.subtotal < s.min_order_paise) { hint = `Minimum order ${rs(s.min_order_paise)} ka hai. ${rs(s.min_order_paise - q.subtotal)} aur ka print jodein.`; block = true; }
      else if (state.fulfilment === "delivery" && q.delivery && s.delivery.free_above_paise > 0) {
        const need = s.delivery.free_above_paise - q.subtotal;
        hint = `${rs(need)} aur ka print jodein, delivery free ho jayegi.<span class="gp-meter"><i style="width:${Math.min(100, Math.round((q.subtotal / s.delivery.free_above_paise) * 100))}%"></i></span>`;
      } else if (!q.bulk && s.rates.bw_bulk_min_sides > 0 && q.lines.some((l) => !l.error && l.f.opts.color === "bw")) {
        const bw = q.lines.reduce((a, l) => a + (!l.error && l.f.opts.color === "bw" ? l.sides : 0), 0);
        const need = s.rates.bw_bulk_min_sides - bw;
        const bd = s.rates.bw_bulk_double ?? s.rates.bw_bulk;
        const cheaper = (s.rates.bw_bulk > 0 && s.rates.bw_bulk < s.rates.bw_single) || (bd > 0 && bd < s.rates.bw_double);
        if (cheaper && need > 0 && need <= s.rates.bw_bulk_min_sides * 0.4) hint = `${need} B/W side aur jodne par bulk rate lagega, B/W sasta ho jayega.`;
      }
    }
    if (busy && ready.length) { hint = hint || "Baaki files upload hone dein."; block = true; }
    const h = $("#gpHint");
    h.innerHTML = hint; h.hidden = !hint; h.classList.toggle("is-block", block);

    const canPay = !!(s && s.enabled && q && ready.length && !block && !busy && !state.paying && q.total >= 100);
    $("#gpPay").disabled = !canPay;
    $("#gpPayLabel").textContent = state.paying ? "Payment khul raha hai…" : total ? `${rs(total)} pay karein` : "Pay karein";

    // mobile bar
    const bar = $("#gpBar");
    bar.hidden = !files.length || !$("#gpDone").hidden;
    $("#gpBarTotal").textContent = rs(total);
    $("#gpBarMeta").textContent = q && ready.length ? `${q.totalSides} side${state.fulfilment === "delivery" ? (q.delivery ? `, delivery ${rs(q.delivery)}` : ", free delivery") : ", pickup"}` : busy ? "Upload ho raha hai…" : "";
    $("#gpBarPay").disabled = !canPay && !(ready.length && !busy);
    $("#gpBarPay").textContent = canPay ? "Pay karein" : "Aage badhein";
  }

  /* ------------------------------------------------------------ events: files */
  const drop = $("#gpDrop");
  $("#gpFileInput").addEventListener("change", (e) => { addFiles([...e.target.files]); e.target.value = ""; });
  $("#gpCameraInput").addEventListener("change", (e) => { addFiles([...e.target.files]); e.target.value = ""; });
  drop.addEventListener("click", (e) => { if (e.target.closest("label")) return; $("#gpFileInput").click(); });
  drop.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("#gpFileInput").click(); } });
  ["dragenter", "dragover"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add("is-over"); }));
  ["dragleave", "drop"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove("is-over"); }));
  drop.addEventListener("drop", (e) => { if (e.dataTransfer && e.dataTransfer.files) addFiles([...e.dataTransfer.files]); });
  // Avoid the browser opening a file dropped outside the zone.
  window.addEventListener("dragover", (e) => e.preventDefault());
  window.addEventListener("drop", (e) => e.preventDefault());

  const filesEl = $("#gpFiles");
  const fileOf = (el) => state.files.find((f) => f.id === el.closest("[data-file]")?.dataset.file);
  filesEl.addEventListener("click", (e) => {
    const f = fileOf(e.target);
    if (!f) return;
    if (e.target.closest("[data-remove]")) return removeFile(f.id);
    if (e.target.closest("[data-retry]")) { f.status = "uploading"; f.progress = 0; f.error = ""; f.retry = false; renderFile(f); upload(f, f.pages); return; }
    const segBtn = e.target.closest(".gp-seg button");
    if (segBtn) {
      const key = segBtn.parentElement.dataset.opt;
      f.opts[key] = segBtn.dataset.val;
      segBtn.parentElement.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b === segBtn)));
      if (key === "rangeMode") {
        const wrap = segBtn.closest(".gp-opt").querySelector("[data-range-wrap]");
        if (wrap) { wrap.hidden = f.opts.rangeMode !== "custom"; if (!wrap.hidden) wrap.querySelector("input").focus(); }
      }
      if (key === "color") segBtn.closest("[data-file]").querySelector(".gp-thumb").classList.toggle("is-bw", f.opts.color === "bw");
      state.idemKey = null; render(); return;
    }
    const step = e.target.closest("[data-step]");
    if (step) {
      const max = state.settings.limits.max_copies;
      f.opts.copies = Math.max(1, Math.min(max, f.opts.copies + Number(step.dataset.step)));
      step.parentElement.querySelector("input").value = f.opts.copies;
      state.idemKey = null; render();
    }
  });
  filesEl.addEventListener("input", (e) => {
    const f = fileOf(e.target);
    if (!f) return;
    if (e.target.matches("[data-range]")) { f.opts.range = e.target.value; state.idemKey = null; render(); }
    if (e.target.matches("[data-copies]")) {
      const v = parseInt(e.target.value, 10);
      if (v >= 1) { f.opts.copies = Math.min(v, state.settings.limits.max_copies); state.idemKey = null; render(); }
    }
  });
  filesEl.addEventListener("change", (e) => {
    const f = fileOf(e.target);
    if (f && e.target.matches("[data-copies]")) { e.target.value = f.opts.copies; }
  });
  $("#gpApplyAll").addEventListener("click", () => {
    const ready = state.files.filter((f) => f.status === "ready");
    if (ready.length < 2) return;
    const src = ready[0].opts;
    ready.slice(1).forEach((f) => { f.opts = { ...f.opts, color: src.color, sides: src.sides, copies: src.copies, binding: f.pages > 1 ? src.binding : "none" }; renderFile(f); });
    state.idemKey = null; render();
  });

  /* ------------------------------------------------------------ events: fulfilment & details */
  function setFulfilment(v) {
    state.fulfilment = v;
    $("#gpAddress").hidden = v !== "delivery";
    state.idemKey = null;
    render();
  }
  $("#gpFulfil").addEventListener("change", (e) => { if (e.target.name === "fulfilment") setFulfilment(e.target.value); });
  $("#gpPin").addEventListener("input", (e) => {
    e.target.value = e.target.value.replace(/\D/g, "").slice(0, 6);
    const msg = $("#gpPinMsg");
    if (e.target.value.length < 6) { msg.textContent = ""; msg.className = "gp-pin-msg"; return; }
    const area = (state.settings?.delivery.areas || []).find((a) => a.pin === e.target.value);
    msg.textContent = area ? `${area.city} mein delivery hoti hai` : "Is PIN par abhi delivery nahi. Pickup chun sakte hain.";
    msg.className = "gp-pin-msg " + (area ? "is-ok" : "is-bad");
  });
  $("#gpMobile").addEventListener("input", (e) => { e.target.value = e.target.value.replace(/\D/g, "").slice(0, 10); });
  $("#gpTrackMobile").addEventListener("input", (e) => { e.target.value = e.target.value.replace(/\D/g, "").slice(0, 10); });

  const profile = store.get(LS_PROFILE, null);
  if (profile) {
    ["name", "mobile", "email", "address", "landmark", "pin"].forEach((k) => {
      const el = { name: "#gpName", mobile: "#gpMobile", email: "#gpEmail", address: "#gpAddr", landmark: "#gpLandmark", pin: "#gpPin" }[k];
      if (profile[k]) $(el).value = profile[k];
    });
  }

  /* ------------------------------------------------------------ checkout */
  function flashError(msg) { const el = $("#gpError"); el.textContent = msg; el.hidden = !msg; }
  function fieldError(sel, msg) {
    const el = $(sel);
    el.setAttribute("aria-invalid", "true");
    el.addEventListener("input", () => el.removeAttribute("aria-invalid"), { once: true });
    flashError(msg);
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    setTimeout(() => el.focus({ preventScroll: true }), 300);
    return false;
  }
  function validateDetails() {
    const name = $("#gpName").value.trim(), mobile = $("#gpMobile").value.trim(), email = $("#gpEmail").value.trim();
    if (name.length < 2) return fieldError("#gpName", "Apna naam likhein.");
    if (!/^[6-9]\d{9}$/.test(mobile)) return fieldError("#gpMobile", "Sahi 10 digit mobile number likhein.");
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fieldError("#gpEmail", "Email sahi nahi hai (ya khaali chhod dein).");
    if (state.fulfilment === "delivery") {
      if ($("#gpAddr").value.trim().length < 8) return fieldError("#gpAddr", "Poora address likhein.");
      const pin = $("#gpPin").value.trim();
      if (!/^\d{6}$/.test(pin)) return fieldError("#gpPin", "Sahi 6 digit PIN code likhein.");
      if (!(state.settings.delivery.areas || []).some((a) => a.pin === pin)) return fieldError("#gpPin", "Is PIN par abhi delivery nahi hai. Pickup chunein.");
    }
    return true;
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

  async function pay() {
    flashError("");
    if (state.paying) return;
    if (!validateDetails()) return;
    const q = quote();
    if (!q || q.invalid) return;
    const ready = state.files.filter((f) => f.status === "ready");
    if (!state.idemKey) state.idemKey = "pr_" + uid();
    const payload = {
      idempotency_key: state.idemKey,
      name: $("#gpName").value.trim(), mobile: $("#gpMobile").value.trim(), email: $("#gpEmail").value.trim(),
      fulfilment: state.fulfilment,
      address: $("#gpAddr").value.trim(), landmark: $("#gpLandmark").value.trim(), pin_code: $("#gpPin").value.trim(),
      note: $("#gpNote").value.trim(),
      items: ready.map((f) => ({ upload_token: f.token, color: f.opts.color, sides: f.opts.sides, copies: f.opts.copies, binding: f.opts.binding, range: f.opts.rangeMode === "custom" ? f.opts.range : "" })),
    };
    store.set(LS_PROFILE, { name: payload.name, mobile: payload.mobile, email: payload.email, address: payload.address, landmark: payload.landmark, pin: payload.pin_code });
    state.paying = true; render();
    try {
      const [res] = await Promise.all([api("create-order.php", payload), loadRazorpay()]);
      if (res.already_paid) { finish(res.order, payload.mobile); return; }
      const c = res.checkout;
      if (c.amount_paise !== q.total) console.info("Server total", c.amount_paise, "estimate", q.total);
      await openRazorpay(c, payload);
    } catch (e) {
      flashError(e.message || "Payment shuru nahi ho paya.");
    } finally {
      state.paying = false; render();
    }
  }

  function openRazorpay(c, payload) {
    return new Promise((resolve) => {
      const rzp = new window.Razorpay({
        key: c.razorpay_key_id,
        amount: c.amount_paise,
        currency: c.currency || "INR",
        order_id: c.razorpay_order_id,
        name: "GovJobUpdates Print",
        description: `Print order ${c.order_number}`,
        prefill: { name: payload.name, contact: payload.mobile, email: payload.email || undefined },
        notes: { order_number: c.order_number },
        theme: { color: "#15171c" },
        modal: { ondismiss: () => { flashError("Payment poora nahi hua. Jab chahein dobara pay kar sakte hain, files wahi rahengi."); resolve(); } },
        handler: async (resp) => {
          const v = { order_number: c.order_number, razorpay_order_id: resp.razorpay_order_id, razorpay_payment_id: resp.razorpay_payment_id, razorpay_signature: resp.razorpay_signature, mobile: payload.mobile };
          store.set(LS_PENDING, v);
          rememberOrder(c.order_number, payload.mobile);
          await verify(v);
          resolve();
        },
      });
      rzp.on("payment.failed", (r) => { flashError((r && r.error && r.error.description) || "Payment fail ho gaya. Dobara try karein."); });
      rzp.open();
    });
  }

  async function verify(v) {
    try {
      const j = await api("verify-payment.php", v);
      store.del(LS_PENDING);
      if (j.pending) { flashError(j.message); showTrack(v.order_number, v.mobile); return; }
      finish(j.order, v.mobile);
    } catch (e) {
      flashError(`${e.message} Paisa kat gaya ho to dobara pay na karein — neeche "Order ka haal" mein order number daal kar dekhein.`);
      showTrack(v.order_number, v.mobile);
    }
  }

  function rememberOrder(no, mobile) {
    const list = store.get(LS_ORDERS, []).filter((o) => o.n !== no);
    list.unshift({ n: no, m: mobile, at: Date.now() });
    store.set(LS_ORDERS, list.slice(0, 8));
    renderMine();
  }

  function finish(order, mobile) {
    rememberOrder(order.order_number, mobile);
    state.files = []; state.idemKey = null;
    renderFiles();
    const done = $("#gpDone");
    const code = String(order.pickup_code || "");
    const pickup = order.fulfilment === "pickup";
    done.innerHTML = `
      <div class="gp-done-mark"><i class="fas fa-check" aria-hidden="true"></i></div>
      <h2>Order mil gaya</h2>
      <p>${pickup ? `Print ready hote hi ${esc(order.pickup?.name || "pickup point")} se le sakte hain. ${esc(order.pickup?.eta || "")}` : `Print aapke address par aayega. ${esc(order.delivery_eta || "")}`}</p>
      ${code ? `<div class="gp-code" aria-label="Pickup code ${esc(code.split("").join(" "))}">${code.split("").map((d) => `<span>${esc(d)}</span>`).join("")}</div>
      <p><strong>Ye pickup code hai.</strong> ${pickup ? "Print lete waqt batayein." : "Delivery wale ko batayein."} Screenshot le lein.</p>` : ""}
      <p class="gp-done-no">Order number: ${esc(order.order_number)}. Paid ${rs(order.total_paise)}.</p>
      ${state.settings?.support_phone ? `<p>Koi sawaal ho to WhatsApp karein: <a href="https://wa.me/91${encodeURIComponent(state.settings.support_phone)}" target="_blank" rel="noopener">${esc(state.settings.support_phone)}</a></p>` : ""}
      <div class="gp-done-actions">
        <a class="gp-btn gp-btn-ink" href="#track" data-done-track>Order ka haal dekhein</a>
        <a class="gp-btn gp-btn-line" href="https://wa.me/?text=${encodeURIComponent(`Mera print order ${order.order_number}. Pickup code ${code}. Status: https://govjobupdates.com/HTML/print-service.html?order=${order.order_number}#track`)}" target="_blank" rel="noopener"><i class="fab fa-whatsapp" aria-hidden="true"></i> Khud ko WhatsApp karein</a>
        <button type="button" class="gp-btn gp-btn-line" data-new-order>Naya order</button>
      </div>`;
    done.hidden = false;
    document.querySelector(".gp-layout").hidden = true;
    render();
    done.scrollIntoView({ behavior: "smooth", block: "start" });
    done.focus({ preventScroll: true });
    done.querySelector("[data-done-track]").addEventListener("click", () => { $("#gpTrackNo").value = order.order_number; $("#gpTrackMobile").value = mobile; track(order.order_number, mobile); });
    done.querySelector("[data-new-order]").addEventListener("click", () => { done.hidden = true; document.querySelector(".gp-layout").hidden = false; flashError(""); render(); window.scrollTo({ top: $(".gp-layout").offsetTop - 80, behavior: "smooth" }); });
  }

  $("#gpPay").addEventListener("click", pay);
  $("#gpBarPay").addEventListener("click", () => {
    if (!$("#gpPay").disabled) {
      const detailsOk = $("#gpName").value.trim().length >= 2 && /^[6-9]\d{9}$/.test($("#gpMobile").value.trim());
      if (detailsOk) return pay();
    }
    const target = $("#gpName").value.trim() ? $("#gpTicket") : $("#gpStepYou");
    target.scrollIntoView({ behavior: "smooth", block: "start" });
    if (!$("#gpName").value.trim()) setTimeout(() => $("#gpName").focus({ preventScroll: true }), 400);
  });

  /* ------------------------------------------------------------ tracking */
  const steps = [["new", "Order mila"], ["printing", "Print ho raha"], ["ready", "Ready"], ["completed", "Mil gaya"]];
  function showTrack(no, mobile) { $("#gpTrackNo").value = no; $("#gpTrackMobile").value = mobile; track(no, mobile); }
  async function track(no, mobile) {
    const err = $("#gpTrackError"), out = $("#gpTrackResult");
    err.hidden = true;
    out.hidden = false;
    out.innerHTML = `<p>Status la rahe hain…</p>`;
    try {
      const { order: o } = await api("track.php", { order_number: no, mobile });
      const order = ["new", "printing", o.fulfilment === "delivery" ? "out_for_delivery" : "ready", "completed"];
      const idx = order.indexOf(o.status);
      const bad = ["cancelled", "expired"].includes(o.status);
      const tl = steps.map(([k, label], i) => {
        const text = i === 2 && o.fulfilment === "delivery" ? "Raste mein" : label;
        const cls = !bad && idx >= 0 ? (i < idx || (i === idx && o.status === "completed") ? "is-done" : i === idx ? "is-now" : "") : "";
        return `<li class="${cls}">${text}</li>`;
      }).join("");
      const code = o.pickup_code ? `<div class="gp-code" aria-label="Pickup code">${String(o.pickup_code).split("").map((d) => `<span>${esc(d)}</span>`).join("")}</div>` : "";
      out.innerHTML = `
        <div class="gp-track-head"><strong>${esc(o.order_number)}</strong><span class="gp-status ${o.status === "completed" || o.status === "ready" || o.status === "out_for_delivery" ? "is-good" : bad ? "is-bad" : ""}">${esc(o.status_label)}</span></div>
        ${bad ? "" : `<ol class="gp-tl">${tl}</ol>`}
        ${o.status === "awaiting_payment" ? `<p>Payment abhi confirm nahi hua. Paisa kat gaya ho to dobara pay na karein, 10-15 minute mein ye apne aap update hoga.</p>` : ""}
        ${code ? `<p>Pickup code:</p>${code}` : ""}
        <div class="gp-track-grid">
          <div><h3>Files</h3><ul>${o.items.map((i) => `<li>${esc(i.name)}: ${i.color === "color" ? "Color" : "B/W"}, ${i.sides === "double" ? "dono side" : "ek side"}, ${plural(i.copies, "copy", "copies")}</li>`).join("")}</ul></div>
          <div><h3>${o.fulfilment === "pickup" ? "Pickup" : "Delivery"}</h3><p>${o.fulfilment === "pickup" ? esc([o.pickup?.name, o.pickup?.address, o.pickup?.hours].filter(Boolean).join(", ")) : esc(o.address || "")}</p><p>Kul: <strong>${rs(o.total_paise)}</strong> (${o.payment_status === "paid" ? "paid" : o.payment_status === "refunded" ? "refunded" : "payment pending"})</p></div>
        </div>`;
      rememberOrder(o.order_number, mobile);
    } catch (e) {
      out.hidden = true;
      err.textContent = e.message;
      err.hidden = false;
    }
  }
  $("#gpTrackForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const no = $("#gpTrackNo").value.trim().toUpperCase(), mobile = $("#gpTrackMobile").value.trim();
    const err = $("#gpTrackError");
    if (!/^GJU-PR-\d{6}-[A-Z0-9]{6}$/.test(no)) { err.textContent = "Order number poora likhein, jaise GJU-PR-261221-AB3CD7."; err.hidden = false; return; }
    if (!/^[6-9]\d{9}$/.test(mobile)) { err.textContent = "Wahi 10 digit mobile likhein jo order mein diya tha."; err.hidden = false; return; }
    track(no, mobile);
  });
  function renderMine() {
    const list = store.get(LS_ORDERS, []);
    const box = $("#gpMine");
    box.hidden = !list.length;
    box.innerHTML = list.length ? `<p>Is phone se kiye order:</p>` + list.map((o) => `<button type="button" data-no="${esc(o.n)}" data-m="${esc(o.m)}"><span>${esc(o.n)}</span><small>${new Date(o.at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</small></button>`).join("") : "";
  }
  $("#gpMine").addEventListener("click", (e) => { const b = e.target.closest("button[data-no]"); if (b) showTrack(b.dataset.no, b.dataset.m); });

  /* ------------------------------------------------------------ boot */
  if (window.matchMedia && matchMedia("(hover: none) and (pointer: coarse)").matches) {
    $("#gpDrop strong").textContent = "PDF ya photo chunein";
    $("#gpDropHint").textContent = "Phone se file chunein ya seedha photo khinchein";
  }
  renderMine();
  render();
  loadSettings().then(() => {
    const pending = store.get(LS_PENDING, null);
    if (pending) verify(pending);
    const params = new URLSearchParams(location.search);
    const no = (params.get("order") || "").toUpperCase();
    if (no) {
      $("#gpTrackNo").value = no;
      const mine = store.get(LS_ORDERS, []).find((o) => o.n === no);
      if (mine) showTrack(no, mine.m);
    }
  });
  window.addEventListener("beforeunload", (e) => {
    if (state.files.some((f) => f.status === "uploading") || state.paying) { e.preventDefault(); e.returnValue = ""; }
  });
})();
