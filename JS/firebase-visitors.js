(function loadTypingCardCompetition() {
  "use strict";
  if (!/^\/typing-test\//i.test(window.location.pathname) || /\/app\.html$/i.test(window.location.pathname)) return;
  if (document.querySelector('script[data-gju-typing-card-competition]')) return;
  const script = document.createElement("script");
  script.src = new URL("typing-card-competition.js?v=20260908a", window.location.href).href;
  script.defer = true;
  script.dataset.gjuTypingCardCompetition = "1";
  document.head.appendChild(script);
}());

(function () {
  "use strict";

  const API_BASE = "https://test.govjobupdates.com/live-test/visitor-api";
  // Visitor ID is shared by govjobupdates.com and test.govjobupdates.com through a
  // .govjobupdates.com cookie, so one person is one visitor on both. The old
  // localStorage key is kept so existing browsers keep their ID.
  const VISITOR_ID_KEY = "gju:firebase-visitor-id";
  const VISITOR_COOKIE = "gju_vid";
  const SESSION_KEY = "gju:tab-session";
  const HUMAN_KEY = "gju:tab-human";
  const HEARTBEAT_MS = 20000;      // presence ping while the tab is visible
  const STATS_REFRESH_MS = 30000;
  const HUMAN_VISIBLE_MS = 12000;  // 12 s on a visible page also proves a human

  let visitorId = "";
  let sessionId = "";
  let isHuman = false;
  let humanSent = false;
  let heartbeatTimer = null;
  let statsTimer = null;
  let visibleTimer = null;
  let started = false;
  let trackDone = Promise.resolve();
  // Declared before start() runs: start() can run synchronously below, and watchFooter() uses it.
  let footerObserver = null;

  const statsState = {
    liveVisitors: "--",
    totalUniqueVisitors: "--",
    totalPageViews: "--",
    todayUniqueVisitors: "--",
    todayPageViews: "--",
    state: "loading"
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else {
    start();
  }

  function isAutomated() {
    try {
      return navigator.webdriver === true || /HeadlessChrome|PhantomJS|Puppeteer|Playwright/i.test(navigator.userAgent || "");
    } catch {
      return false;
    }
  }

  function start() {
    if (started) return;
    started = true;
    ensureVisitorWidget();
    refreshStats();
    startStatsRefresh();
    watchFooter();
    if (isAutomated()) return; // automation tools are never counted

    visitorId = getOrCreateVisitorId();
    sessionId = getOrCreateSessionId();
    try { isHuman = sessionStorage.getItem(HUMAN_KEY) === "1"; } catch { isHuman = false; }
    humanSent = isHuman;

    trackDone = trackPageView();
    startHeartbeat();
    watchForHuman();

    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        sendHeartbeat("ping");
        refreshStats();
        armVisibleTimer();
      } else {
        sendLeave();
        if (visibleTimer) window.clearTimeout(visibleTimer);
      }
    });
    window.addEventListener("pagehide", sendLeave);
    window.addEventListener("pageshow", (event) => {
      if (event.persisted) sendHeartbeat("ping"); // back/forward cache restore
    });
  }

  /* ---------- IDs ---------- */

  function readCookie(name) {
    const match = document.cookie.match(new RegExp("(?:^|; )" + name + "=([^;]*)"));
    return match ? decodeURIComponent(match[1]) : "";
  }

  function writeVisitorCookie(id) {
    const base = `${VISITOR_COOKIE}=${encodeURIComponent(id)}; Max-Age=${60 * 60 * 24 * 400}; Path=/; SameSite=Lax; Secure`;
    const shared = /(^|\.)govjobupdates\.com$/i.test(location.hostname) ? "; Domain=.govjobupdates.com" : "";
    try { document.cookie = base + shared; } catch { /* ignore */ }
  }

  function getOrCreateVisitorId() {
    const valid = (v) => typeof v === "string" && /^[A-Za-z0-9_-]{16,80}$/.test(v);
    let fromCookie = "";
    let fromStore = "";
    try { fromCookie = readCookie(VISITOR_COOKIE); } catch { /* ignore */ }
    try { fromStore = localStorage.getItem(VISITOR_ID_KEY) || ""; } catch { /* ignore */ }

    const id = valid(fromCookie) ? fromCookie : (valid(fromStore) ? fromStore : createSafeId("v"));
    writeVisitorCookie(id);
    try { localStorage.setItem(VISITOR_ID_KEY, id); } catch { /* ignore */ }
    return id;
  }

  function getOrCreateSessionId() {
    try {
      const saved = sessionStorage.getItem(SESSION_KEY);
      if (saved && /^[A-Za-z0-9_-]{8,64}$/.test(saved)) return saved;
      const next = createSafeId("s");
      sessionStorage.setItem(SESSION_KEY, next);
      return next;
    } catch {
      return createSafeId("s");
    }
  }

  function createSafeId(prefix) {
    const timePart = Date.now().toString(36);
    let randomPart = "";
    try {
      const bytes = new Uint32Array(2);
      crypto.getRandomValues(bytes);
      randomPart = `${bytes[0].toString(36)}${bytes[1].toString(36)}`;
    } catch {
      randomPart = Math.random().toString(36).slice(2, 14);
    }
    return `${prefix}_${timePart}_${randomPart}`.replace(/[^a-zA-Z0-9_-]/g, "");
  }

  function currentPage() {
    return `${window.location.pathname || "/"}${window.location.search || ""}`.slice(0, 500);
  }

  function signals() {
    let tz = "";
    try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch { /* ignore */ }
    return { tz, webdriver: navigator.webdriver === true };
  }

  function basePayload(extra) {
    return Object.assign({
      v: 2,
      visitorId,
      sessionId,
      page: currentPage(),
      host: location.hostname,
      human: isHuman,
      signals: signals()
    }, extra || {});
  }

  async function api(path, options = {}) {
    const response = await fetch(`${API_BASE}/${path}`, {
      mode: "cors",
      credentials: "omit",
      cache: "no-store",
      ...options,
      headers: {
        Accept: "application/json",
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...(options.headers || {})
      }
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  }

  /* ---------- Page view ---------- */

  async function trackPageView() {
    try {
      const result = await api("track.php", {
        method: "POST",
        body: JSON.stringify(basePayload({
          title: String(document.title || "").slice(0, 255),
          referrer: String(document.referrer || "").slice(0, 500)
        }))
      });
      // The server already knows this visitor is human (returning visitor).
      if (result && result.human === true && !isHuman) markHuman(false);
      refreshStats();
    } catch (error) {
      console.warn("[GovJobUpdates] Visitor tracking unavailable:", error.message);
    }
  }

  /* ---------- Human proof ---------- */

  function watchForHuman() {
    if (isHuman) return;
    const opts = { passive: true, capture: true };
    const onAct = () => markHuman(true);
    const onScroll = () => { if ((window.scrollY || 0) > 40) markHuman(true); };
    ["pointerdown", "touchstart", "keydown", "wheel"].forEach((t) => window.addEventListener(t, onAct, opts));
    window.addEventListener("scroll", onScroll, opts);
    armVisibleTimer();

    function cleanup() {
      ["pointerdown", "touchstart", "keydown", "wheel"].forEach((t) => window.removeEventListener(t, onAct, opts));
      window.removeEventListener("scroll", onScroll, opts);
    }
    watchForHuman.cleanup = cleanup;
  }

  function armVisibleTimer() {
    if (isHuman || document.visibilityState !== "visible") return;
    if (visibleTimer) window.clearTimeout(visibleTimer);
    visibleTimer = window.setTimeout(() => {
      if (document.visibilityState === "visible") markHuman(true);
    }, HUMAN_VISIBLE_MS);
  }

  function markHuman(notifyServer) {
    if (isHuman && humanSent) return;
    isHuman = true;
    try { sessionStorage.setItem(HUMAN_KEY, "1"); } catch { /* ignore */ }
    if (watchForHuman.cleanup) watchForHuman.cleanup();
    if (visibleTimer) window.clearTimeout(visibleTimer);
    if (notifyServer && !humanSent) {
      humanSent = true;
      // Wait for the page view to be stored first, so the server can upgrade it.
      trackDone.then(() => sendHeartbeat("human")).then(refreshStats);
    } else {
      humanSent = true;
    }
  }

  /* ---------- Presence ---------- */

  function startHeartbeat() {
    heartbeatTimer = window.setInterval(() => {
      if (document.visibilityState === "visible") sendHeartbeat("ping");
    }, HEARTBEAT_MS);
  }

  async function sendHeartbeat(event) {
    if (!visitorId || (event === "ping" && document.visibilityState !== "visible")) return;
    try {
      await api("heartbeat.php", {
        method: "POST",
        body: JSON.stringify(basePayload({ event }))
      });
    } catch {
      // Presence is best-effort and must never interfere with page use.
    }
  }

  function sendLeave() {
    if (!visitorId) return;
    const body = JSON.stringify(basePayload({ event: "leave" }));
    try {
      if (navigator.sendBeacon) {
        // text/plain keeps it a simple request (no CORS preflight).
        navigator.sendBeacon(`${API_BASE}/heartbeat.php`, new Blob([body], { type: "text/plain;charset=UTF-8" }));
        return;
      }
    } catch { /* fall through */ }
    try {
      fetch(`${API_BASE}/heartbeat.php`, { method: "POST", mode: "cors", credentials: "omit", keepalive: true,
        headers: { "Content-Type": "text/plain;charset=UTF-8" }, body });
    } catch { /* ignore */ }
  }

  /* ---------- Footer stats ---------- */

  function startStatsRefresh() {
    statsTimer = window.setInterval(() => {
      if (document.visibilityState === "visible") refreshStats();
    }, STATS_REFRESH_MS);
  }

  async function refreshStats() {
    try {
      const data = await api("stats.php");
      if (!data || data.success !== true) throw new Error("Invalid stats response");
      updateStatsUi({
        liveVisitors: Number(data.liveVisitors || 0),
        totalUniqueVisitors: Number(data.totalVisitors || 0),
        totalPageViews: Number(data.totalPageViews || 0),
        todayUniqueVisitors: Number(data.todayVisitors || 0),
        todayPageViews: Number(data.todayPageViews || 0),
        state: "ready"
      });
    } catch (error) {
      console.warn("[GovJobUpdates] Visitor stats unavailable:", error.message);
      updateStatsUi({ state: "offline" });
    }
  }

  function watchFooter() {
    if (!("MutationObserver" in window)) return;
    if (footerObserver) footerObserver.disconnect();

    footerObserver = new MutationObserver(() => {
      if (!document.querySelector("footer .footer-live-visitors")) {
        ensureVisitorWidget();
        updateStatsUi(statsState);
      }
    });

    footerObserver.observe(document.body, { childList: true, subtree: true });
  }

  function ensureVisitorWidget() {
    const footer = document.querySelector("footer");
    if (!footer) return null;
    let widget = footer.querySelector(".footer-live-visitors");
    if (!widget) {
      widget = document.createElement("div");
      widget.className = "footer-live-visitors";
      widget.setAttribute("aria-live", "polite");
      widget.innerHTML = `
        <div class="footer-live-pill footer-live-pill-expanded">
          <div class="footer-visitor-metric footer-visitor-live">
            <span class="footer-live-dot" aria-hidden="true"></span>
            <span class="footer-live-label">Live</span>
            <strong data-firebase-live-visitors>--</strong>
            <span class="footer-live-caption">online now</span>
          </div>
          <div class="footer-visitor-metric">
            <span class="footer-live-label">Visitors</span>
            <strong data-firebase-total-visitors>--</strong>
          </div>
          <div class="footer-visitor-metric">
            <span class="footer-live-label">Visits</span>
            <strong data-firebase-total-visits>--</strong>
          </div>
          <div class="footer-visitor-metric footer-visitor-today">
            <span class="footer-live-label">Today</span>
            <strong data-firebase-today-visitors>--</strong>
          </div>
        </div>`;
      const copyright = footer.querySelector(".copyright");
      if (copyright) footer.insertBefore(widget, copyright);
      else footer.appendChild(widget);
    }
    return widget;
  }

  function updateStatsUi(nextStats) {
    Object.assign(statsState, nextStats || {});
    const widget = ensureVisitorWidget();
    if (!widget) return;
    widget.dataset.visitorState = statsState.state || "ready";
    setMetric("[data-firebase-live-visitors]", statsState.liveVisitors);
    setMetric("[data-firebase-total-visitors]", statsState.totalUniqueVisitors);
    setMetric("[data-firebase-total-visits]", statsState.totalPageViews);
    setMetric("[data-firebase-today-visitors]", statsState.todayUniqueVisitors);
  }

  function setMetric(selector, value) {
    if (value === undefined || value === null) return;
    const node = document.querySelector(selector);
    if (!node) return;
    node.textContent = value === "--" ? "--" : formatNumber(value);
  }

  // ========== UPDATED: 2 Decimal Compact Format (1.01k, 5.05k style) ==========
  function formatNumber(value) {
    const num = Math.floor(Number(value) || 0);

    if (num < 1000) {
      return String(num);
    }

    // 1,000 – 9,999 → 1k, 1.01k, 1.1k, 5.05k
    if (num < 10000) {
      const val = num / 1000;
      return parseFloat(val.toFixed(2)).toString().replace(/\.?0+$/, "") + "k";
    }

    // 10,000 – 99,999 → 10k, 12.5k, 12.55k
    if (num < 100000) {
      const val = num / 1000;
      return parseFloat(val.toFixed(2)).toString().replace(/\.?0+$/, "") + "k";
    }

    // 1 Lakh – 9.99 Lakh → 1L, 1.01L, 1.25L
    if (num < 1000000) {
      const val = num / 100000;
      return parseFloat(val.toFixed(2)).toString().replace(/\.?0+$/, "") + "L";
    }

    // 10 Lakh – 99.99 Lakh
    if (num < 10000000) {
      const val = num / 100000;
      return parseFloat(val.toFixed(2)).toString().replace(/\.?0+$/, "") + "L";
    }

    // 1 Crore+
    const val = num / 10000000;
    return parseFloat(val.toFixed(2)).toString().replace(/\.?0+$/, "") + "Cr";
  }
  // ===========================================================================

  window.addEventListener("pagehide", (event) => {
    if (event.persisted) return; // kept in back/forward cache: timers resume on return
    if (footerObserver) footerObserver.disconnect();
  });
}());