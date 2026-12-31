/*
 * Shared rows for the four listing pages: Latest Jobs, Admit Card, Answer Key, Results.
 *
 * One file decides, for every record: its status, the single date that matters most,
 * the order of the list and the HTML of the row. It is used in two places, so the page
 * Google reads and the page a visitor filters always look the same:
 *   - scripts/hydrate-listing-pages.js (Node) writes the rows into the HTML on every publish;
 *   - the page scripts (JS/latest-jobs.js, admit-cards.js, answer-key.js, results.js)
 *     render the same rows after a search, filter or "Load more".
 *
 * Dates are calendar days. Pass `today` as a Date at UTC midnight (see todayLocal / todayIST).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.GJUListing = api;
}(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const DAY = 86400000;

  const text = (v, f = "") => (v === undefined || v === null || String(v).trim() === "" ? f : String(v).trim());
  const esc = (v) => text(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[c]));
  const hasUrl = (v) => /^https?:\/\//i.test(text(v)) || /^[a-z0-9.-]+\.[a-z]{2,}(?:[/:?#].*)?$/i.test(text(v));

  function parse(v) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(text(v));
    return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null;
  }
  const iso = (d) => (d ? d.toISOString().slice(0, 10) : "");
  function fmt(d, withYear = true) {
    if (!d) return "";
    const s = `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
    return withYear ? `${s} ${d.getUTCFullYear()}` : s;
  }
  const daysFrom = (a, b) => Math.round((b - a) / DAY);

  function todayLocal() {
    const n = new Date();
    return new Date(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()));
  }
  function todayIST() {
    const d = new Date(Date.now() + 5.5 * 3600 * 1000);
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  }

  /* Detail page link, relative to a page in /HTML/. Only this site's pages are allowed. */
  function detailHref(value) {
    let url = text(value).replace(/\\/g, "/");
    if (!url || url === "#") return "";
    url = url.replace(/^https?:\/\/(www\.)?govjobupdates\.com\//i, "../");
    url = url.replace(/^\.\//, "../").replace(/^\//, "../");
    if (!/^\.\.\//.test(url)) url = `../${url}`;
    const m = /^\.\.\/(jobs|Job_Details\/HTML|AdmitCard_Details\/HTML|AnswerKey_Details\/HTML|Result_Details\/HTML)\/([^?#]+?)(\.html)?([?#].*)?$/i.exec(url);
    if (!m) return "";
    return `../${m[1]}/${m[2]}.html${m[4] || ""}`;
  }

  /* Days-left note. data-date lets the page refresh it between nightly rebuilds. */
  function countdown(target, today, verb) {
    const n = daysFrom(today, target);
    if (n < 0) return null;
    // Red and amber are for deadlines ("left"). Something starting soon is not a warning.
    const tone = verb === "left" ? (n <= 3 ? "urgent" : n <= 7 ? "soon" : "calm") : n === 0 ? "soon" : "info";
    const textFor = n === 0 ? (verb === "left" ? "Last day today" : "Today") : verb === "left" ? `${n} day${n === 1 ? "" : "s"} left` : `In ${n} day${n === 1 ? "" : "s"}`;
    return { text: textFor, tone, date: iso(target), verb };
  }

  const KINDS = {
    jobs: {
      noun: "jobs",
      status(r, t) {
        const last = parse(r.lastDate), start = parse(r.startDate);
        if (last && t > last) return "closed";
        if (start && t < start) return "upcoming";
        return r.status === "upcoming" ? "upcoming" : "active";
      },
      chip: { active: "Apply open", upcoming: "Opening soon", closed: "Closed" },
      past: (s) => s === "closed",
      posted: (r) => parse(r.startDate) || parse(r.updatedAt),
      key(r, s, t) {
        const last = parse(r.lastDate), start = parse(r.startDate);
        if (s === "closed") return { label: "Closed on", value: fmt(last) || "–", muted: true };
        if (s === "upcoming") return { label: "Opens", value: fmt(start) || "Soon", note: start ? countdown(start, t, "in") : null };
        return { label: "Last date", value: fmt(last) || "See notice", note: last ? countdown(last, t, "left") : null };
      },
      // Long qualification notes ("as per official notification") add noise; the detail page has them.
      facts: (r) => [text(r.organization) || text(r.department), text(r.totalPosts) && /\d/.test(r.totalPosts) ? `${text(r.totalPosts)} posts` : "", text(r.qualification).length <= 28 ? text(r.qualification) : ""],
    },
    admit: {
      noun: "admit cards",
      status(r, t) {
        const end = parse(r.examEndDate) || parse(r.examDate), rel = parse(r.releaseDate);
        if (end && end < t) return "exam-over";
        if (rel && rel > t) return "upcoming";
        if (hasUrl(r.downloadLink) && rel && rel <= t) return "available";
        return ["available", "upcoming"].includes(r.status) ? r.status : "upcoming";
      },
      chip: { available: "Out now", upcoming: "Coming soon", "exam-over": "Exam over" },
      past: (s) => s === "exam-over",
      posted: (r) => parse(r.releaseDate) || parse(r.updatedAt),
      key(r, s, t) {
        const start = parse(r.examDate), end = parse(r.examEndDate);
        const range = start ? (end && end - start ? `${fmt(start, false)} – ${fmt(end)}` : fmt(start)) : "";
        if (s === "exam-over") return { label: "Exam held", value: range || "–", muted: true };
        if (s === "upcoming") {
          const rel = parse(r.releaseDate);
          return { label: "Admit card from", value: fmt(rel) || "Soon", note: rel ? countdown(rel, t, "in") : null };
        }
        return { label: "Exam", value: range || "See notice", note: start ? countdown(start, t, "in") : null };
      },
      facts(r, s) {
        const rel = parse(r.releaseDate), start = parse(r.examDate);
        return [
          text(r.organization) || text(r.department),
          s === "available" && rel ? `Released ${fmt(rel, false)}` : "",
          s === "upcoming" && start ? `Exam ${fmt(start, false)}` : "",
        ];
      },
    },
    key: {
      noun: "answer keys",
      status(r, t) {
        const obj = parse(r.objectionLastDate), rel = parse(r.releaseDate);
        if (obj && t > obj) return "objection-closed";
        if (rel && rel > t) return "upcoming";
        if (hasUrl(r.downloadLink) && rel && rel <= t) return "available";
        return ["available", "upcoming", "objection-closed"].includes(r.status) ? r.status : "upcoming";
      },
      chip: { available: "Out now", upcoming: "Coming soon", "objection-closed": "Objection closed" },
      chipFor(r, s, t) {
        const obj = parse(r.objectionLastDate);
        return s === "available" && obj && obj >= t ? "Objection open" : this.chip[s];
      },
      past: (s) => s === "objection-closed",
      posted: (r) => parse(r.releaseDate) || parse(r.updatedAt),
      key(r, s, t) {
        const obj = parse(r.objectionLastDate), rel = parse(r.releaseDate);
        if (s === "objection-closed") return { label: "Objection closed", value: fmt(obj) || "–", muted: true };
        if (s === "upcoming") return { label: "Expected", value: fmt(rel) || "Soon", note: rel ? countdown(rel, t, "in") : null };
        if (obj && obj >= t) return { label: "Objection till", value: fmt(obj), note: countdown(obj, t, "left") };
        return { label: "Released", value: fmt(rel) || "See notice" };
      },
      facts(r) {
        const start = parse(r.examDate), end = parse(r.examEndDate);
        const exam = start ? (end && end - start ? `Exam ${fmt(start, false)} – ${fmt(end, false)}` : `Exam ${fmt(start, false)}`) : "";
        return [text(r.organization) || text(r.department), exam];
      },
    },
    result: {
      noun: "results",
      status(r, t) {
        const d = parse(r.resultDate);
        if (d && d > t) return "upcoming";
        if (hasUrl(r.resultLink) && d && d <= t) return "released";
        return r.status === "released" ? "released" : "upcoming";
      },
      chip: { released: "Declared", upcoming: "Coming soon" },
      past: () => false,
      posted: (r) => parse(r.resultDate) || parse(r.updatedAt),
      key(r, s, t) {
        const d = parse(r.resultDate);
        if (s === "upcoming") return { label: "Expected", value: fmt(d) || "Soon", note: d ? countdown(d, t, "in") : null };
        return { label: "Declared", value: fmt(d) || "See notice" };
      },
      facts: (r) => [text(r.organization) || text(r.department), text(r.category)],
    },
  };

  const kindOf = (k) => {
    const def = KINDS[k];
    if (!def) throw new Error(`Unknown listing kind: ${k}`);
    return def;
  };

  function status(kind, r, t) { return kindOf(kind).status(r, t); }

  /* "New" means published in the last 3 days (start/release/result date), not merely edited. */
  function isNew(kind, r, t) {
    const d = kindOf(kind).posted(r);
    if (!d) return false;
    const n = daysFrom(d, t);
    return n >= 0 && n <= 3;
  }

  /* The day the thing really came out. An old result whose row was only edited today must not look like today's news.
     Jobs keep the day of their last update; a date that is still ahead does not count yet. */
  function newsDay(kind, r, t) {
    const up = parse(r.updatedAt), d = kindOf(kind).posted(r);
    return kind !== "jobs" && d && d <= t ? d : up || d || new Date(0);
  }

  /* Default order: anything still useful first, newest first; finished items go last. */
  function sortLatest(kind, items, t) {
    const k = kindOf(kind);
    const updated = (r) => newsDay(kind, r, t);
    return [...items].sort((a, b) => (k.past(k.status(a, t)) - k.past(k.status(b, t))) || (updated(b) - updated(a)));
  }

  function row(kind, r, t, href) {
    const k = kindOf(kind);
    const s = k.status(r, t);
    const link = href === undefined ? detailHref(r.detailPage) : href;
    const key = k.key(r, s, t);
    const chip = k.chipFor ? k.chipFor(r, s, t) : k.chip[s];
    const [org, ...rest] = k.facts(r, s);
    const facts = (org ? `<span class="lr-org">${esc(org)}</span>` : "") + rest.filter(Boolean).map((f) => `<span>${esc(f)}</span>`).join("");
    const title = link ? `<a href="${esc(link)}">${esc(r.title)}</a>` : esc(r.title);
    const note = key.note
      ? `<em class="lr-note lr-note--${key.note.tone}" data-date="${key.note.date}" data-verb="${key.note.verb}">${esc(key.note.text)}</em>`
      : "";
    return `<li class="lr${key.muted ? " is-past" : ""}" data-status="${esc(s)}">
<div class="lr-main"><h3 class="lr-title">${title}${isNew(kind, r, t) ? '<span class="lr-new">New</span>' : ""}</h3><p class="lr-facts">${facts}</p></div>
<div class="lr-side"><span class="lr-chip lr-chip--${esc(s)}">${esc(chip)}</span><p class="lr-key"><span>${esc(key.label)}</span> <b>${esc(key.value)}</b>${note}</p></div>
</li>`;
  }

  /* Recompute "N days left" notes for today's date (static rows are rebuilt nightly). */
  function refreshNotes(container, t = todayLocal()) {
    if (!container) return;
    container.querySelectorAll(".lr-note[data-date]").forEach((el) => {
      const c = countdown(parse(el.getAttribute("data-date")), t, el.getAttribute("data-verb"));
      if (!c) { el.remove(); return; }
      el.textContent = c.text;
      el.className = `lr-note lr-note--${c.tone}`;
    });
  }

  /* ItemList structured data for the rows written into the HTML. */
  function itemListJson(items, pageUrl, name) {
    const base = new URL(pageUrl);
    return JSON.stringify({
      "@context": "https://schema.org",
      "@type": "ItemList",
      name,
      url: pageUrl,
      numberOfItems: items.length,
      itemListElement: items.map(({ r, href }, i) => ({ "@type": "ListItem", position: i + 1, name: text(r.title), url: new URL(href, base).href })),
    }).replace(/</g, "\\u003c");
  }

  return { KINDS, parse, fmt, iso, esc, text, todayLocal, todayIST, detailHref, status, isNew, newsDay, sortLatest, row, refreshNotes, itemListJson };
}));
