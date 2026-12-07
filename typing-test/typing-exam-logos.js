/*
 * Exam icons for the typing pages. Drawn inline (under 1 KB each) in place of official logos,
 * which are government marks and were heavy images.
 */
(function () {
  "use strict";

  const PATHS = {
    ssc: '<rect x="11" y="7" width="22" height="30" rx="3"/><path d="M16 15h12M16 21h12M16 27h7"/><path d="M30 41l1.6-5.4 9-9 3.8 3.8-9 9z"/>',
    railway: '<rect x="12" y="6" width="24" height="29" rx="6"/><rect x="16" y="10" width="16" height="9" rx="2"/><path d="M12 23h24"/><circle cx="18" cy="29" r="1.8"/><circle cx="30" cy="29" r="1.8"/><path d="m17 35-4 6M31 35l4 6M14.5 41h19"/>',
    up: '<path d="M8 40h32M11 40V24h26v16M17 40v-9h14v9"/><path d="M14 24c0-6 4.5-10 10-10s10 4 10 10"/><path d="M24 14V8M21.5 8H26"/>',
    police: '<path d="M24 6l14 5v11c0 9-6 16-14 20-8-4-14-11-14-20V11z"/><path d="m24 16 2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/>',
    banking: '<path d="M7 19 24 9l17 10z"/><path d="M11 23v11M19 23v11M29 23v11M37 23v11"/><path d="M7 38h34"/><circle cx="24" cy="15.5" r="1.6"/>',
    hindi: '<rect x="7" y="7" width="34" height="34" rx="8"/><text x="24" y="34" text-anchor="middle" font-size="27" font-weight="800" fill="currentColor" stroke="none" font-family="Mukta, Noto Sans Devanagari, sans-serif">अ</text>',
    english: '<path d="M7 35 14.5 13 22 35M9.8 28h9.4"/><circle cx="32" cy="29.5" r="5.5"/><path d="M37.5 23.5V35"/><path d="M7 40.5h34"/>',
    steno: '<path d="M10 38c4-10 8-14 11-14s3 6 6 6 5-8 11-8"/><path d="M9 12h30M9 18h18"/>',
    dest: '<rect x="7" y="9" width="34" height="30" rx="3"/><path d="M7 18h34M7 27h34M19 9v30M30 9v30"/>',
    keyboard: '<rect x="5" y="13" width="38" height="22" rx="4"/><path d="M11 20h2M17 20h2M23 20h2M29 20h2M35 20h2M11 26h2M35 26h2M17 29h14"/>'
  };

  const TONES = { ssc: "blue", railway: "red", up: "violet", police: "amber", banking: "green", hindi: "orange", english: "teal", steno: "blue", dest: "blue", keyboard: "slate" };

  function svg(key) {
    return `<svg class="tv2-icon" viewBox="0 0 48 48" width="48" height="48" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${PATHS[key] || PATHS.keyboard}</svg>`;
  }

  function keyFor(text, preset) {
    const v = `${text || ""} ${preset || ""}`.toLowerCase();
    if (v.includes("dest") || v.includes("data entry")) return "dest";
    if (v.includes("steno")) return "steno";
    if (v.includes("police")) return "police";
    if (v.includes("upsssc") || v.includes("up government") || v.includes("up-clerical") || v.includes("clerical") || v.includes("junior assistant")) return "up";
    if (v.includes("rrb") || v.includes("railway")) return "railway";
    if (v.includes("ibps") || v.includes("sbi") || v.includes("rbi") || v.includes("bank")) return "banking";
    if (v.includes("hindi typing") || v.includes("general-hindi")) return "hindi";
    if (v.includes("english typing") || v.includes("general-english")) return "english";
    if (/\bssc\b|ssc-|selection post/.test(v)) return "ssc";
    return "keyboard";
  }

  function apply(box, key) {
    if (!box || box.dataset.tv2Icon === key) return;
    box.innerHTML = svg(key);
    box.dataset.tv2Icon = key;
    box.dataset.tone = TONES[key] || "slate";
    box.classList.remove("has-org-logo");
  }

  function enhance() {
    document.querySelectorAll(".gju-typing-exam-card").forEach((card) => {
      const href = card.querySelector("a[href]")?.getAttribute("href") || "";
      apply(card.querySelector(".gju-typing-exam-logo"), keyFor(card.dataset.typingName || card.textContent, href));
    });
    const page = document.querySelector(".gju-typing-exam-detail-page");
    if (page) {
      apply(page.querySelector(".gju-typing-hero-topline .gju-typing-exam-logo"), keyFor(page.querySelector("h1")?.textContent, page.dataset.typingPreset));
    }
  }

  window.GJUTypingIcons = { svg, keyFor, TONES };

  function init() {
    enhance();
    new MutationObserver(enhance).observe(document.body, { childList: true, subtree: true });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
