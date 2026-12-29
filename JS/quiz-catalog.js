/*
 * Shared quiz catalogue for the quiz hub, the four exam pages and the subject pages.
 *
 * Used in two places so the page Google reads and the page a visitor filters look the same:
 *   - scripts/hydrate-quiz-pages.js (Node) writes the lists into the HTML from the published quiz index;
 *   - JS/quiz-pages.js (browser) re-renders them with the visitor's scores, filters and pages.
 *
 * Quiz keys stay `admin-<subject>-<quiz slug>` so saved attempts, ranks and challenges keep working.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.GJUQuizCatalog = api;
}(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const NEW_DAYS = 7;

  // Icons are drawn here (under 1 KB each) instead of photos or official logos.
  const ICONS = {
    ssc: '<rect x="11" y="7" width="22" height="30" rx="3"/><path d="M16 15h12M16 21h12M16 27h7"/><path d="M30 41l1.6-5.4 9-9 3.8 3.8-9 9z"/>',
    banking: '<path d="M7 19 24 9l17 10z"/><path d="M11 23v11M19 23v11M29 23v11M37 23v11"/><path d="M7 38h34"/><circle cx="24" cy="15.5" r="1.6"/>',
    police: '<path d="M24 6l14 5v11c0 9-6 16-14 20-8-4-14-11-14-20V11z"/><path d="m24 16 2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/>',
    maths: '<rect x="7" y="7" width="34" height="34" rx="8"/><path d="M13 17h8M17 13v8M28 17h8M14 29l6 6M20 29l-6 6M28 32h8"/><circle cx="32" cy="28.3" r=".9"/><circle cx="32" cy="35.7" r=".9"/>',
    reasoning: '<path d="M18 31c-3.2-2.2-5.2-5.8-5.2-9.8a11.2 11.2 0 0 1 22.4 0c0 4-2 7.6-5.2 9.8V35H18z"/><path d="M19 39.5h10M21.5 43.5h5"/><path d="M21 19.5a3.2 3.2 0 1 1 4.6 2.9c-1 .5-1.6 1.3-1.6 2.4v.9"/><circle cx="24" cy="29.3" r=".9"/>',
    english: '<path d="M7 35 14.5 13 22 35M9.8 28h9.4"/><circle cx="32" cy="29.5" r="5.5"/><path d="M37.5 23.5V35"/><path d="M7 40.5h34"/>',
    hindi: '<rect x="7" y="7" width="34" height="34" rx="8"/><text x="24" y="34" text-anchor="middle" font-size="27" font-weight="800" fill="currentColor" stroke="none" font-family="Mukta, Noto Sans Devanagari, sans-serif">अ</text>',
    "general-awareness": '<circle cx="24" cy="24" r="16"/><path d="M8 24h32M24 8c4.4 4.7 6.6 10 6.6 16S28.4 35.3 24 40c-4.4-4.7-6.6-10-6.6-16S19.6 12.7 24 8z"/>',
    "general-science": '<path d="M19 7h10M21 7v12L12 35.5A4 4 0 0 0 15.5 41.5h17A4 4 0 0 0 36 35.5L27 19V7"/><path d="M15.5 31h17"/><circle cx="21.5" cy="36" r="1"/><circle cx="27" cy="34.5" r="1"/>',
    computer: '<rect x="6" y="8" width="36" height="25" rx="3"/><path d="M17 41h14M24 33v8"/><path d="m18 16.5-4.5 4 4.5 4M30 16.5l4.5 4-4.5 4M26.2 14.5l-4.4 12"/>',
    "mool-vidhi": '<path d="M24 8v32M15 40h18M11 13h26"/><path d="m11 13-5 11a5 5 0 0 0 10 0zM37 13l-5 11a5 5 0 0 0 10 0z"/><circle cx="24" cy="9" r="1.6"/>',
    "current-affairs": '<path d="M8 10h24v27a3.5 3.5 0 0 0 3.5 3.5h-24A3.5 3.5 0 0 1 8 37z"/><path d="M32 17h7v20a3.5 3.5 0 0 1-7 0"/><path d="M13 16h14M13 22h14M13 28h14M13 34h8"/>',
    rrb: '<rect x="12" y="6" width="24" height="29" rx="6"/><rect x="16" y="10" width="16" height="9" rx="2"/><path d="M12 23h24"/><circle cx="18" cy="29" r="1.8"/><circle cx="30" cy="29" r="1.8"/><path d="m17 35-4 6M31 35l4 6M14.5 41h19"/>'
  };
  const icon = (key) => `<svg class="qz-icon" viewBox="0 0 48 48" width="48" height="48" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${ICONS[key] || ""}</svg>`;

  const FAMILIES = {
    ssc: { name: "SSC", title: "SSC quizzes", page: "ssc-quizzes.html", short: "CGL, CHSL, MTS, CPO" },
    banking: { name: "Banking", title: "Banking quizzes", page: "banking-quizzes.html", short: "IBPS, SBI, RRB bank exams" },
    police: { name: "Police", title: "Police quizzes", page: "police-quizzes.html", short: "UP Police and state police" },
    rrb: { name: "Railway", title: "Railway quizzes", page: "rrb-quizzes.html", short: "RRB NTPC, Group D, ALP" }
  };
  const FAMILY_ALIASES = { railway: "rrb", rrb: "rrb" };

  // Subject pages: `subjects` are subject slugs; `exams` are topic-wise exam slugs (older quizzes).
  const SUBJECTS = {
    maths: { name: "Maths", page: "maths-quizzes.html", subjects: ["maths", "mathematics", "quant"], exams: ["maths"], icon: "fa-square-root-variable", short: "Arithmetic, algebra, geometry, trigonometry" },
    reasoning: { name: "Reasoning", page: "reasoning-quizzes.html", subjects: ["reasoning"], exams: ["reasoning"], icon: "fa-puzzle-piece", short: "Series, coding, puzzles, syllogism" },
    english: { name: "English", page: "english-quizzes.html", subjects: ["english"], exams: ["english"], icon: "fa-spell-check", short: "Grammar, voice, vocabulary" },
    hindi: { name: "Hindi", page: "hindi-quizzes.html", subjects: ["hindi"], exams: ["hindi"], icon: "fa-language", short: "व्याकरण, शब्द शुद्धि, विराम चिह्न" },
    "general-awareness": { name: "General Awareness", page: "general-awareness-quizzes.html", subjects: ["gk-gs", "general-awareness", "gk", "general-knowledge"], exams: ["gk-gs", "general-awareness"], icon: "fa-landmark", short: "History, polity, geography, economy" },
    "general-science": { name: "General Science", page: "general-science-quizzes.html", subjects: ["general-science", "science"], exams: ["general-science"], icon: "fa-flask", short: "Physics, chemistry, biology" },
    computer: { name: "Computer", page: "computer-quizzes.html", subjects: ["computer", "computer-awareness"], exams: ["computer"], icon: "fa-microchip", short: "Hardware, networks, MS Office" },
    // Mool Vidhi sets are published under an exam (UP Police) but each covers one law, so they are listed on their own topic-wise page instead of the exam page.
    "mool-vidhi": { name: "Mool Vidhi", page: "mool-vidhi-quizzes.html", subjects: ["mool-vidhi"], exams: ["mool-vidhi"], anyFamily: true, icon: "fa-scale-balanced", short: "BNS, BNSS, IT Act, protection laws" },
    "current-affairs": { name: "Current Affairs", page: "current-affairs-quizzes.html", subjects: ["current-affairs"], exams: ["current-affairs"], icon: "fa-newspaper", short: "National, international, schemes" }
  };

  const text = (v, f = "") => (v === undefined || v === null || String(v).trim() === "" ? f : String(v).trim());
  const esc = (v) => text(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[c]));
  const slugify = (v) => text(v).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  const num = (v, f = 0) => { const n = Number(v); return Number.isFinite(n) ? n : f; };

  function rawList(payload) {
    if (Array.isArray(payload)) return payload;
    if (payload && Array.isArray(payload.quizzes)) return payload.quizzes;
    if (payload && Array.isArray(payload.items)) return payload.items;
    if (payload && Array.isArray(payload.data)) return payload.data;
    return [];
  }

  function parseDate(v) {
    if (!v) return 0;
    const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(String(v));
    if (m) return Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
    const t = Date.parse(v);
    return Number.isFinite(t) ? t : 0;
  }

  function fmtDate(ms) {
    if (!ms) return "";
    const d = new Date(ms);
    return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  }

  function level(title) {
    const t = text(title).toLowerCase();
    if (/medium\s*(to|-)\s*hard/.test(t)) return { key: "hard", label: "Medium to hard", dots: 3 };
    if (/easy\s*(to|-)\s*medium/.test(t)) return { key: "medium", label: "Easy to medium", dots: 2 };
    if (/\bhard\b/.test(t)) return { key: "hard", label: "Hard", dots: 3 };
    if (/\bmedium\b|\bmoderate\b/.test(t)) return { key: "medium", label: "Medium", dots: 2 };
    if (/\beasy\b|\bbasic\b/.test(t)) return { key: "easy", label: "Easy", dots: 1 };
    return null;
  }

  function cleanTopicName(name) {
    const fixes = { "Computer Abbrebiations": "Computer Abbreviations", "Venn Daigram": "Venn Diagram", "Shabd Suddhi": "Shabd Shuddhi", "Vakya Suddhi": "Vakya Shuddhi", "Odd one Out": "Odd One Out", "computer fundamental terminology": "Computer Fundamentals Terminology" };
    const n = text(name);
    return fixes[n] || n;
  }

  function normalize(item, index) {
    const subjectSlug = slugify(item.subjectSlug || (item.subject && item.subject.slug) || item.subject || "practice") || "practice";
    const subjectName = text((item.subject && item.subject.name) || item.subjectName, subjectSlug);
    const quizSlug = slugify(item.quizSlug || item.slug || item.id || item.title) || "quiz";
    let family = slugify(item.examFamilySlug || (item.examFamily && item.examFamily.slug));
    family = FAMILY_ALIASES[family] || family;
    const examSlug = slugify(item.examSlug || (item.exam && item.exam.slug));
    const seen = new Set();
    const topics = (Array.isArray(item.topics) ? item.topics : [])
      .map((t) => (typeof t === "string" ? { slug: slugify(t), name: t } : { slug: slugify(t && t.slug), name: cleanTopicName((t && (t.name || t.slug)) || "") }))
      .filter((t) => t.slug && !seen.has(t.slug) && seen.add(t.slug));
    const title = text(item.title, quizSlug);
    return {
      id: `admin-${subjectSlug}-${quizSlug}`.replace(/-+/g, "-"),
      title,
      description: text(item.description),
      subjectSlug,
      subjectName,
      family,
      examSlug,
      examName: text(item.exam && item.exam.name),
      topics,
      questions: num(item.totalQuestions || item.targetQuestions, 0),
      duration: num(item.durationMinutes, 0) || 15,
      marks: num(item.marksPerQuestion, 1) || 1,
      negative: num(item.negativeMarks, 0),
      published: parseDate(item.publishedAt),
      level: level(title),
      order: index
    };
  }

  // Subject pages list the topic-wise quizzes only, as published in the admin under that subject.
  // (Exam sets such as "SSC Maths Quiz 3" mix many topics and stay on their exam page.)
  function pageSubject(q) {
    for (const [key, s] of Object.entries(SUBJECTS)) {
      if (s.anyFamily && s.subjects.includes(q.subjectSlug)) return key;
    }
    if (q.family !== "topic-wise") return "";
    for (const [key, s] of Object.entries(SUBJECTS)) {
      if (s.exams.includes(q.examSlug) || s.subjects.includes(q.subjectSlug)) return key;
    }
    return "";
  }

  // Which subject a quiz is about, for labels and the subject filter on exam pages.
  function subjectKey(q) {
    for (const [key, s] of Object.entries(SUBJECTS)) {
      if (s.subjects.includes(q.subjectSlug)) return key;
      if (q.family === "topic-wise" && s.exams.includes(q.examSlug)) return key;
    }
    return "";
  }

  const naturalKey = (title) => text(title).toLowerCase().replace(/(\d+)/g, (_, n) => n.padStart(6, "0"));
  function sortNewest(list) {
    return list.slice().sort((a, b) => (b.published - a.published) || naturalKey(b.title).localeCompare(naturalKey(a.title)));
  }

  // Newest quizzes, taking turns between subjects so one busy subject does not fill the list.
  function newestMixed(list, n) {
    const groups = new Map();
    sortNewest(list).forEach((q) => {
      const k = subjectKey(q) || q.subjectSlug;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(q);
    });
    const queues = Array.from(groups.values()).sort((a, b) => b[0].published - a[0].published);
    const out = [];
    while (out.length < n && queues.some((g) => g.length)) queues.forEach((g) => { if (g.length && out.length < n) out.push(g.shift()); });
    return out;
  }

  function all(payload) {
    return rawList(payload).filter((x) => x && typeof x === "object").map(normalize);
  }

  // Subjects with their own page for every exam (such as Mool Vidhi) are listed only on that page.
  function ownPage(q) { const k = pageSubject(q); return !!(k && SUBJECTS[k].anyFamily); }
  function forFamily(list, family) { return sortNewest(list.filter((q) => q.family === family && !ownPage(q))); }
  function forSubject(list, key) { return sortNewest(list.filter((q) => pageSubject(q) === key)); }

  // Where the attempt page should send the visitor back to.
  function attemptHref(q, page) {
    const base = `quiz-attempt.html?quiz=${encodeURIComponent(q.id)}`;
    if (ownPage(q)) return `${base}&family=topic-wise&subject=${encodeURIComponent(SUBJECTS[pageSubject(q)].exams[0])}`;
    if (page && page.type === "family") return `${base}&family=${encodeURIComponent(page.key)}`;
    if (page && page.type === "subject") return `${base}&family=topic-wise&subject=${encodeURIComponent(SUBJECTS[page.key].exams[0])}`;
    if (q.family && q.family !== "topic-wise" && FAMILIES[q.family]) return `${base}&family=${encodeURIComponent(q.family)}`;
    const sk = pageSubject(q);
    return sk ? `${base}&family=topic-wise&subject=${encodeURIComponent(SUBJECTS[sk].exams[0])}` : base;
  }

  function marking(q) {
    const neg = q.negative ? `−${q.negative}` : "no negative";
    return `+${q.marks} / ${neg}`;
  }

  function familyLabel(q) {
    if (FAMILIES[q.family]) return FAMILIES[q.family].name;
    return "";
  }

  // One row. `ctx`: { page, now (ms), progress (optional record), loggedIn }
  function rowHtml(q, ctx) {
    const c = ctx || {};
    const page = c.page || {};
    const isNew = c.now && q.published && (c.now - q.published) < NEW_DAYS * 86400000;
    const lv = q.level;
    const subjectChip = page.type === "subject" ? (familyLabel(q) ? `<span class="qz-tag">${esc(familyLabel(q))}</span>` : "") : `<span class="qz-tag">${esc(subjectDisplay(q))}</span>`;
    const topicNames = q.topics.map((t) => t.name);
    const topicLine = topicNames.length
      ? `<p class="qz-topics">${esc(topicNames.slice(0, 3).join(" · "))}${topicNames.length > 3 ? ` <span>+${topicNames.length - 3} more</span>` : ""}</p>`
      : "";
    const p = c.progress;
    const attempted = !!(p && num(p.attemptCount, 0) > 0);
    const best = attempted ? Math.max(0, Math.min(100, Math.round(num(p.bestPercentage, p.percentage)))) : null;
    const rank = attempted && num(p.rank) > 0 && num(p.rankedUsers) > 0 ? `Rank #${num(p.rank)} of ${num(p.rankedUsers)}` : "";
    const status = attempted
      ? `<span class="qz-score" data-tone="${best >= 70 ? "good" : best >= 40 ? "mid" : "low"}"><b>${best}%</b> best${rank ? ` · ${esc(rank)}` : ""}</span>`
      : (isNew ? '<span class="qz-new">New</span>' : "");
    const challenge = attempted && c.loggedIn && q.questions > 0
      ? (() => {
        const max = Number.isFinite(Number(p.bestMaxScore)) ? Number(p.bestMaxScore) : q.questions * q.marks;
        const score = Number.isFinite(Number(p.bestScore)) ? Number(p.bestScore) : Math.round((best / 100) * max * 100) / 100;
        return `<button type="button" class="qz-challenge" data-challenge data-quiz-id="${esc(q.id)}" data-quiz-title="${esc(q.title)}" data-score="${score}" data-max-score="${max}" data-percent="${best}" data-href="${esc(attemptHref(q, page))}"><i class="fas fa-user-group" aria-hidden="true"></i><span>Challenge a friend</span></button>`;
      })()
      : "";
    const lastLine = attempted ? lastAttemptedHtml(p, c.now) : "";
    const resultLink = attempted && c.loggedIn
      ? `<a class="qz-result" href="${esc(attemptHref(q, page))}&amp;view=result" aria-label="View your last result: ${esc(q.title)}"><i class="fas fa-chart-bar" aria-hidden="true"></i><span>View result</span></a>`
      : "";
    const facetAttr = page.type ? ` data-facets="${esc(facetKeysOf(q, page).join(" "))}"` : "";
    const searchText = [q.title, subjectDisplay(q), familyLabel(q), ...topicNames].join(" ").toLowerCase();
    return `<article class="qz-row${attempted ? " is-done" : ""}" data-quiz="${esc(q.id)}"${facetAttr} data-search="${esc(searchText)}" data-published="${q.published || 0}">
  <div class="qz-row-head">${subjectChip}${lv ? `<span class="qz-level" data-level="${lv.key}" title="${esc(lv.label)}"><i></i><i></i><i></i><span>${esc(lv.label)}</span></span>` : ""}${status}</div>
  <h3 class="qz-title"><a href="${esc(attemptHref(q, page))}">${esc(q.title)}</a></h3>
  <p class="qz-meta"><span>${q.questions || "—"} questions</span><span>${q.duration} min</span><span>${esc(marking(q))}</span></p>
  ${topicLine}${lastLine}
  <div class="qz-row-foot">${challenge}${resultLink}<a class="qz-start" href="${esc(attemptHref(q, page))}" aria-label="${attempted ? "Try again" : "Start"}: ${esc(q.title)}">${attempted ? "Try again" : "Start"}<i class="fas fa-arrow-right" aria-hidden="true"></i></a></div>
</article>`;
  }

  // "Last attempt: 40% · Yesterday" for quizzes the student has taken (best % is shown in the card head).
  // Server dates come as "YYYY-MM-DD HH:MM:SS" (site time, IST); local ones as ISO.
  function lastAttemptedHtml(p, nowMs) {
    const raw = p && p.completedAt;
    const when = raw ? new Date(/^\d{4}-\d{2}-\d{2} \d/.test(String(raw)) ? String(raw).replace(" ", "T") : raw) : null;
    if (!when || Number.isNaN(when.getTime())) return "";
    const now = new Date(nowMs || Date.now());
    const dayStart = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const days = Math.round((dayStart(now) - dayStart(when)) / 86400000);
    let label;
    if (days <= 0) label = "Today";
    else if (days === 1) label = "Yesterday";
    else if (days < 7) label = `${days} days ago`;
    else label = `${when.getDate()} ${MONTHS[when.getMonth()]}${when.getFullYear() !== now.getFullYear() ? ` ${when.getFullYear()}` : ""}`;
    const title = `${when.getDate()} ${MONTHS[when.getMonth()]} ${when.getFullYear()}`;
    const lastPct = Number.isFinite(Number(p.lastPercentage)) ? Math.max(0, Math.min(100, Math.round(Number(p.lastPercentage)))) : null;
    return `<p class="qz-last"><i class="far fa-clock" aria-hidden="true"></i><span>Last attempt: ${lastPct !== null ? `<b>${lastPct}%</b> · ` : ""}<time datetime="${esc(when.toISOString())}" title="${esc(title)}">${esc(label)}</time></span></p>`;
  }

  function subjectDisplay(q) {
    const key = subjectKey(q);
    return key ? SUBJECTS[key].name : (q.subjectName || "Practice");
  }

  // Filter chips: subjects on exam pages, topics on subject pages. Counts include every quiz on the page.
  function facets(list, page) {
    const map = new Map();
    if (page.type === "family") {
      list.forEach((q) => {
        const key = subjectKey(q) || q.subjectSlug;
        const cur = map.get(key) || { key, name: subjectDisplay(q), count: 0 };
        cur.count++;
        map.set(key, cur);
      });
    } else {
      list.forEach((q) => q.topics.forEach((t) => {
        const cur = map.get(t.slug) || { key: t.slug, name: t.name, count: 0 };
        cur.count++;
        map.set(t.slug, cur);
      }));
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }

  function facetKeysOf(q, page) {
    if (page.type === "family") return [subjectKey(q) || q.subjectSlug];
    return q.topics.map((t) => t.slug);
  }

  function chipsHtml(list, page, active) {
    const f = facets(list, page);
    if (!f.length) return "";
    const label = page.type === "family" ? "Subjects" : "Topics";
    const chip = (key, name, count, on) => `<button type="button" class="qz-chip" data-facet="${esc(key)}" aria-pressed="${on ? "true" : "false"}">${esc(name)}<span>${count}</span></button>`;
    return `<div class="qz-chips" role="group" aria-label="${label}">${chip("", "All", list.length, !active)}${f.map((x) => chip(x.key, x.name, x.count, active === x.key)).join("")}</div>`;
  }

  function totals(list) {
    return {
      quizzes: list.length,
      questions: list.reduce((a, q) => a + (q.questions || 0), 0),
      latest: list.reduce((a, q) => Math.max(a, q.published || 0), 0)
    };
  }

  function statsHtml(list, extra) {
    const t = totals(list);
    if (!t.quizzes) return '<p class="qz-stats"><span>New practice sets are being added</span></p>';
    const parts = [`<span><b>${t.quizzes.toLocaleString("en-IN")}</b> ${t.quizzes === 1 ? "quiz" : "quizzes"}</span>`, `<span><b>${t.questions.toLocaleString("en-IN")}</b> questions</span>`];
    if (extra) parts.push(extra);
    if (t.latest) parts.push(`<span>Updated <time datetime="${new Date(t.latest).toISOString().slice(0, 10)}">${fmtDate(t.latest)}</time></span>`);
    return `<p class="qz-stats">${parts.join("")}</p>`;
  }

  return { FAMILIES, SUBJECTS, NEW_DAYS, newestMixed, icon, esc, slugify, normalize, all, subjectKey, pageSubject, subjectDisplay, forFamily, forSubject, sortNewest, attemptHref, rowHtml, facets, facetKeysOf, chipsHtml, totals, statsHtml, fmtDate, level };
}));
