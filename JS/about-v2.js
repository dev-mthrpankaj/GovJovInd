/*
 * About page motion: two moments only.
 *  1. On load, the "GovJobUpdates today" ledger rows arrive one by one and the numbers count up.
 *  2. When "How an update reaches you" scrolls into view, the line draws from step 1 to 4
 *     and each step lights up as the line reaches it.
 * The real numbers stay in the HTML. Nothing is hidden unless this script runs, and
 * nothing moves for people who ask their device for reduced motion.
 */
(function () {
  "use strict";
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduce || !("IntersectionObserver" in window)) return;

  document.documentElement.classList.add("ab-motion");

  function countUp(el, delay) {
    var target = parseInt(String(el.textContent).replace(/[^\d]/g, ""), 10);
    if (!isFinite(target) || target <= 0) return;
    var duration = 900 + Math.min(target, 400);
    el.textContent = "0";
    setTimeout(function () {
      var start = null;
      function frame(t) {
        if (start === null) start = t;
        var p = Math.min(1, (t - start) / duration);
        var eased = 1 - Math.pow(1 - p, 3);
        el.textContent = Math.round(target * eased).toLocaleString("en-IN");
        if (p < 1) requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
    }, delay);
    // Browsers pause animation frames in hidden tabs; never leave a half-counted number behind.
    setTimeout(function () { el.textContent = target.toLocaleString("en-IN"); }, delay + duration + 400);
  }

  function playLedger() {
    var rows = document.querySelectorAll(".ab-ledger-list li");
    rows.forEach(function (li, i) {
      var delay = 150 + i * 110;
      li.style.transitionDelay = delay + "ms";
      var b = li.querySelector("b");
      if (b) countUp(b, delay);
    });
    var ledger = document.querySelector(".ab-ledger");
    if (ledger) ledger.classList.add("is-in");
  }

  function playSteps(list) {
    list.classList.add("is-in");
  }

  function start() {
    playLedger();
    var steps = document.querySelector(".ab-steps");
    if (!steps) return;
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        playSteps(e.target);
        io.disconnect();
      });
    }, { threshold: 0.35 });
    io.observe(steps);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
}());
