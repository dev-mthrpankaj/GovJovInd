#!/usr/bin/env node
/*
 * Static hydration for the homepage (index.html) and the rank predictor hub.
 *
 * Reads the Google-Sheet-generated JS data files, the Student Hub article list,
 * the rank predictor folders and the typing test pages, and writes plain HTML
 * lists between HOME markers, so every important page is one crawlable link
 * away from the homepage without needing JavaScript.
 *
 * Re-running regenerates each block. Run it after the listing data or the
 * Student Hub changes (the GitHub workflows do this).
 *
 * Usage: node scripts/hydrate-home.js [--write]
 */
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.resolve(__dirname, "..");
const WRITE = process.argv.includes("--write");

/* ---------- dates (IST) ---------- */
const todayIST = (() => {
  const d = new Date(Date.now() + 5.5 * 3600 * 1000);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
})();
const parseDate = (v) => {
  if (!v || !/^\d{4}-\d{2}-\d{2}/.test(String(v))) return null;
  const [y, m, d] = String(v).slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const fmt = (v, withYear = true) => {
  const d = parseDate(v);
  if (!d) return "";
  const base = `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
  return withYear ? `${base} ${d.getUTCFullYear()}` : base;
};
const iso = (d) => d.toISOString().slice(0, 10);
const daysBetween = (a, b) => Math.round((b - a) / 86400000);

/* ---------- text helpers ---------- */
const text = (v, f = "") => (v === undefined || v === null || String(v).trim() === "" ? f : String(v).trim());
const esc = (v) => text(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[c]));
const decode = (v) => String(v || "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
const hasUrl = (v) => /^https?:\/\//i.test(text(v));
// The day the thing really came out (result / release date). A row that was only edited today is not today's news.
// A job has no such date here and keeps the day of its last update; a date still ahead does not count yet.
const newsDay = (r) => {
  const d = parseDate(r.resultDate) || parseDate(r.releaseDate);
  return d && d <= todayIST ? d : parseDate(r.updatedAt);
};
const isNew = (r) => {
  const u = newsDay(r);
  if (!u) return false;
  const n = daysBetween(u, todayIST);
  return n >= 0 && n <= 2;
};
const dateOf = (r) => newsDay(r) || new Date(0);

/* ---------- data loading ---------- */
function loadGlobal(file, globalName) {
  const code = fs.readFileSync(path.join(ROOT, file), "utf8");
  const sandbox = { window: {} };
  vm.runInNewContext(code, sandbox, { timeout: 5000 });
  const value = sandbox.window[globalName];
  return Array.isArray(value) ? value : [];
}

// "../jobs/x.html" (relative to /HTML/) -> "jobs/x.html" (relative to the site root)
function rootLink(value) {
  let url = text(value).replace(/\\/g, "/");
  if (!url || url === "#") return "";
  url = url.replace(/^https?:\/\/(www\.)?govjobupdates\.com\//i, "");
  url = url.replace(/^(\.\.\/|\.\/)+/, "").replace(/^\//, "");
  if (!/^jobs\/[^?#]+$/i.test(url)) return "";
  if (!/\.html$/i.test(url)) url += ".html";
  return fs.existsSync(path.join(ROOT, url)) ? url : "";
}

/* ---------- status rules (same as scripts/hydrate-listing-pages.js) ---------- */
const jobStatus = (r) => {
  const last = parseDate(r.lastDate), start = parseDate(r.startDate);
  if (last && todayIST > last) return "closed";
  if (start && todayIST < start) return "upcoming";
  return r.status === "upcoming" ? "upcoming" : "active";
};
const admitStatus = (r) => {
  const end = parseDate(r.examEndDate) || parseDate(r.examDate), rel = parseDate(r.releaseDate);
  if (end && end < todayIST) return "exam-over";
  if (rel && rel > todayIST) return "upcoming";
  if (hasUrl(r.downloadLink) && rel && rel <= todayIST) return "available";
  return ["available", "upcoming"].includes(r.status) ? r.status : "upcoming";
};

/* ---------- markup pieces ---------- */
const meta = (parts) => `<span class="hv-meta">${parts.filter(Boolean).map((p) => `<span>${esc(p)}</span>`).join("")}</span>`;
const row = (href, title, parts, fresh) =>
  `<li class="hv-row"><a href="${esc(href)}"><span class="hv-row-title">${esc(title)}</span>${meta(parts)}</a>${fresh ? '<span class="hv-new">New</span>' : ""}</li>`;
const org = (r) => text(r.department) || text(r.organization);

/* ---------- blocks ---------- */
const jobs = loadGlobal("JS/jobs-data.js", "GovJobUpdatesJobs").filter((r) => rootLink(r.detailPage));
const admits = loadGlobal("JS/admitcard-data.js", "GovJobUpdatesAdmitCards").filter((r) => rootLink(r.detailPage));
const results = loadGlobal("JS/results-data.js", "GovJobUpdatesResults").filter((r) => rootLink(r.detailPage));
const keys = loadGlobal("JS/answerkey-data.js", "GovJobUpdatesAnswerKeys").filter((r) => rootLink(r.detailPage));
const rankExams = loadGlobal("JS/rank-predictor-exams-data.js", "GovJobUpdatesRankPredictorExams");
const blogs = loadGlobal("JS/blog-data.js", "GOVJOB_BLOGS");

const blocks = {};

// Latest jobs: open and upcoming first, newest update first
blocks.jobs = jobs
  .filter((r) => jobStatus(r) !== "closed")
  .sort((a, b) => dateOf(b) - dateOf(a))
  .slice(0, 10)
  .map((r) => row(rootLink(r.detailPage), r.title, [org(r), r.totalPosts ? `${r.totalPosts} posts` : "", r.lastDate ? `Last date ${fmt(r.lastDate, false)}` : ""], isNew(r)))
  .join("\n");

// Admit cards: ones still useful (exam not over) first
blocks.admit = admits
  .sort((a, b) => (admitStatus(a) === "exam-over") - (admitStatus(b) === "exam-over") || dateOf(b) - dateOf(a))
  .slice(0, 10)
  .map((r) => {
    const s = admitStatus(r);
    const when = s === "exam-over" ? "Exam over" : r.examDate ? `Exam ${fmt(r.examDate, false)}` : s === "upcoming" ? "Coming soon" : "Download open";
    return row(rootLink(r.detailPage), r.title, [org(r), when], isNew(r));
  })
  .join("\n");

blocks.result = results
  .sort((a, b) => dateOf(b) - dateOf(a))
  .slice(0, 10)
  .map((r) => row(rootLink(r.detailPage), r.title, [org(r), r.resultDate ? `Declared ${fmt(r.resultDate, false)}` : ""], isNew(r)))
  .join("\n");

blocks.answerkey = keys
  .sort((a, b) => dateOf(b) - dateOf(a))
  .slice(0, 8)
  .map((r) => {
    const obj = parseDate(r.objectionLastDate);
    const note = obj && obj >= todayIST ? `Objection till ${fmt(r.objectionLastDate, false)}` : r.releaseDate ? `Released ${fmt(r.releaseDate, false)}` : "";
    return row(rootLink(r.detailPage), r.title, [org(r), note], isNew(r));
  })
  .join("\n");

// Closing soon: open jobs whose last date is today or within the next 14 days
const dueRows = jobs
  .map((r) => ({ r, last: parseDate(r.lastDate) }))
  .filter(({ r, last }) => last && last >= todayIST && daysBetween(todayIST, last) <= 14 && jobStatus(r) === "active")
  .sort((a, b) => a.last - b.last || dateOf(b.r) - dateOf(a.r))
  .slice(0, 6);
blocks.due = dueRows.length
  ? dueRows
      .map(({ r, last }) => {
        const n = daysBetween(todayIST, last);
        const count = n === 0 ? '<b class="is-word">Today</b><small>last day</small>' : `<b>${n}</b><small>${n === 1 ? "day left" : "days left"}</small>`;
        return `<li class="hv-due${n <= 2 ? " is-urgent" : ""}"><a href="${esc(rootLink(r.detailPage))}"><span class="hv-due-count" data-last="${iso(last)}">${count}</span><span class="hv-due-text"><span class="hv-row-title">${esc(r.title)}</span>${meta([org(r), `Last date ${fmt(r.lastDate)}`])}</span></a></li>`;
      })
      .join("\n")
  : '<li class="hv-due-empty">No application is closing in the next two weeks. <a href="HTML/latest-jobs.html">See all open jobs</a></li>';

// Rank predictors: every page under /rank-predictor/, live exams first
const slugify = (v) => text(v).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const PAGE_BY_EXAM_ID = { "rssb-ldc-jra-bb6-2026": "rssb-ldc", "rrb-je-cbt-2-2026": "rrb-je" };
const liveFolders = new Set(
  rankExams.filter((e) => !e.disabled && text(e.status, "active") === "active").map((e) => PAGE_BY_EXAM_ID[e.examId] || slugify(e.examId))
);
const rankPages = fs
  .readdirSync(path.join(ROOT, "rank-predictor"), { withFileTypes: true })
  .filter((d) => d.isDirectory() && fs.existsSync(path.join(ROOT, "rank-predictor", d.name, "index.html")))
  // Retired pages (noindex; the Cloudflare Worker answers them with 410) are never linked.
  .filter((d) => !/<meta[^>]+name=["']robots["'][^>]*content=["'][^"']*noindex/i.test(
    fs.readFileSync(path.join(ROOT, "rank-predictor", d.name, "index.html"), "utf8")))
  .map((d) => {
    const html = fs.readFileSync(path.join(ROOT, "rank-predictor", d.name, "index.html"), "utf8");
    // The h1 tells similar pages apart better than the title (for example "SSC CGL" and "SSC CGL 2026").
    const heading = (/<h1[^>]*>([^<]*)<\/h1>/i.exec(html) || [])[1] || (/<title>([^<]*)<\/title>/i.exec(html) || [])[1] || d.name;
    const name = decode(heading.split("|")[0]).replace(/\s*Rank Predictor\s*/i, " ").replace(/\s+/g, " ").trim();
    return { slug: d.name, name, live: liveFolders.has(d.name) };
  })
  .sort((a, b) => b.live - a.live || a.name.localeCompare(b.name));
const rankItem = (p, prefix) =>
  `<li><a href="${prefix}rank-predictor/${p.slug}/index.html">${esc(p.name)}</a>${p.live ? '<span class="hv-live">Open now</span>' : ""}</li>`;
blocks.rank = rankPages.map((p) => rankItem(p, "")).join("\n");

// Student Hub: newest articles
blocks.articles = blogs
  .filter((b) => text(b.url) && fs.existsSync(path.join(ROOT, "HTML", text(b.url))))
  .sort((a, b) => String(b.date).localeCompare(String(a.date)))
  .slice(0, 6)
  .map((b) => {
    const href = `HTML/${text(b.url)}`;
    const img = text(b.image).replace(/^(\.\.\/)+/, "");
    const thumb = img && fs.existsSync(path.join(ROOT, decodeURIComponent(img)))
      ? `<img src="${esc(img)}" alt="" width="112" height="84" loading="lazy" decoding="async">`
      : "";
    return `<li class="hv-article"><a href="${esc(href)}">${thumb}<span><span class="hv-row-title">${esc(b.title)}</span>${meta([text(b.category), fmt(b.date)])}</span></a></li>`;
  })
  .join("\n");

// Typing tests: every exam page in /typing-test/. Short labels read better in a list;
// a new page without a label falls back to its h1.
const TYPING_LABELS = {
  "banking-typing-language-practice.html": "Banking typing and language",
  "delhi-police-head-constable-ministerial-typing-test.html": "Delhi Police HC Ministerial",
  "english-typing-test.html": "English typing test",
  "hindi-typing-test.html": "Hindi typing test (Unicode)",
  "ibps-clerk-csa-typing-language-practice.html": "IBPS Clerk and CSA",
  "railway-accounts-clerk-typing-test.html": "Railway Accounts Clerk",
  "railway-junior-clerk-typing-test.html": "Railway Junior Clerk",
  "rbi-assistant-language-practice.html": "RBI Assistant",
  "rrb-ntpc-typing-test.html": "RRB NTPC",
  "sbi-clerk-typing-language-practice.html": "SBI Clerk",
  "ssc-cgl-dest.html": "SSC CGL DEST",
  "ssc-chsl-typing-test.html": "SSC CHSL",
  "ssc-selection-post-typing-test.html": "SSC Selection Post",
  "ssc-stenographer-practice.html": "SSC Stenographer",
  "up-government-clerical-typing-test.html": "UP Government Clerical",
  "up-police-computer-operator-typing-test.html": "UP Police Computer Operator",
  "upsssc-junior-assistant-typing-test.html": "UPSSSC Junior Assistant",
};
const typingPages = fs
  .readdirSync(path.join(ROOT, "typing-test"))
  .filter((f) => f.endsWith(".html") && !["index.html", "app.html"].includes(f))
  .map((f) => {
    if (TYPING_LABELS[f]) return { f, name: TYPING_LABELS[f] };
    const html = fs.readFileSync(path.join(ROOT, "typing-test", f), "utf8");
    const title = decode((/<h1[^>]*>([^<]*)<\/h1>/i.exec(html) || /<title>([^<]*)<\/title>/i.exec(html) || [])[1] || f);
    const name = title.split(/\s[|\u2014\u2013\uFFFD-]\s|\|/)[0].replace(/\s+/g, " ").trim();
    return { f, name };
  })
  .sort((a, b) => a.name.localeCompare(b.name));
blocks.typing = typingPages.map((p) => `<li><a href="typing-test/${p.f}">${esc(p.name)}</a></li>`).join("\n");

// Ticker: 4 picks per type, written as plain links so it shows
// instantly, works without JavaScript and needs none of the large data files on the homepage.
const CLOSED = new Set(["closed", "expired", "ended", "inactive"]);
const SKIP = new Set(["upcoming", "closed", "expired", "ended", "inactive", "not available"]);
const nearestFuture = (r, fields) => {
  const t = fields.map((f) => parseDate(r[f])).filter((d) => d && d >= todayIST).sort((a, b) => a - b);
  return t[0] || null;
};
const latestOf = (r, fields) => fields.map((f) => parseDate(r[f])).filter(Boolean).sort((a, b) => b - a)[0] || new Date(0);
const rawStatus = (r) => text(r.status).toLowerCase();
const tickerPicks = [
  ["Latest Job", jobs.filter((r) => jobStatus(r) !== "closed" && !CLOSED.has(rawStatus(r)))
    .map((r) => ({ r, near: nearestFuture(r, ["lastDate"]) })).filter((x) => x.near)
    .sort((a, b) => a.near - b.near || latestOf(b.r, ["updatedAt", "startDate"]) - latestOf(a.r, ["updatedAt", "startDate"])).map((x) => x.r)],
  ["Admit Card", admits.filter((r) => admitStatus(r) !== "exam-over" && !SKIP.has(rawStatus(r)))
    .map((r) => ({ r, near: nearestFuture(r, ["examDate", "examEndDate"]) })).filter((x) => x.near)
    .sort((a, b) => a.near - b.near || latestOf(b.r, ["updatedAt", "releaseDate"]) - latestOf(a.r, ["updatedAt", "releaseDate"])).map((x) => x.r)],
  ["Answer Key", keys.filter((r) => !SKIP.has(rawStatus(r)))
    .sort((a, b) => dateOf(b) - dateOf(a))],
  ["Result", results.filter((r) => !SKIP.has(rawStatus(r)))
    .sort((a, b) => dateOf(b) - dateOf(a))],
].flatMap(([label, list]) => list.slice(0, 4).map((r) => ({ label, r })));
const tickerLinks = (hidden) => tickerPicks
  .map(({ label, r }) => `<a class="ticker-item" href="${esc(rootLink(r.detailPage))}"${hidden ? ' aria-hidden="true" tabindex="-1"' : ""}>${esc(label)}: ${esc(r.title)}</a>`)
  .join("");
// Two identical halves; the CSS loop moves exactly one half, so the scroll never jumps.
blocks.ticker = tickerPicks.length
  ? `<div class="ticker-track hv-ticker-track" data-dynamic-ticker="true" style="--ticker-duration:${Math.max(40, tickerPicks.length * 5)}s">${tickerLinks(false)}${tickerLinks(true)}</div>`
  : '<div class="ticker-track ticker-track-welcome" data-dynamic-ticker="true"><span class="ticker-item ticker-welcome"><span class="ticker-welcome-full">Welcome to GovJobUpdates.com - Stay updated with government jobs, admit cards, answer keys and results.</span><span class="ticker-welcome-short">Welcome to GovJobUpdates.com</span></span></div>';

blocks.updated = `<time datetime="${iso(todayIST)}">${fmt(iso(todayIST))}</time>`;

/* ---------- write ---------- */
function replaceBlock(html, name, content) {
  const start = `<!-- HOME:${name}:START -->`;
  const end = `<!-- HOME:${name}:END -->`;
  const a = html.indexOf(start), b = html.indexOf(end);
  if (a === -1 || b === -1 || b < a) return null;
  return html.slice(0, a + start.length) + "\n" + content + "\n" + html.slice(b);
}

function hydrate(file, entries) {
  const full = path.join(ROOT, file);
  const before = fs.readFileSync(full, "utf8");
  let after = before;
  for (const [name, content] of entries) {
    const next = replaceBlock(after, name, content);
    if (next === null) { console.log(`! ${file}: marker HOME:${name} not found`); continue; }
    after = next;
  }
  console.log(`${file}${after === before ? " (unchanged)" : " updated"}`);
  if (after !== before && WRITE) fs.writeFileSync(full, after);
  return after !== before;
}

// About page: a few real counts, rebuilt with the homepage so they never go stale.
const jobPages = fs.readdirSync(path.join(ROOT, "jobs")).filter((f) => f.endsWith(".html")).length;
const openForms = jobs.filter((r) => jobStatus(r) !== "closed").length;
const liveArticles = blogs.filter((b) => text(b.url) && fs.existsSync(path.join(ROOT, "HTML", text(b.url)))).length;
const aboutStat = (value, label, href) =>
  `<li><a href="${href}"><b>${Number(value).toLocaleString("en-IN")}</b><span>${esc(label)}</span></a></li>`;
const aboutStats = [
  aboutStat(jobPages, "recruitments followed from notice to result", "HTML/latest-jobs.html"),
  aboutStat(openForms, "job forms open or opening soon", "HTML/latest-jobs.html"),
  aboutStat(liveArticles, "free study guides and syllabus pages", "HTML/student-hub.html"),
  aboutStat(typingPages.length, "exam-style typing tests", "typing-test/index.html"),
  aboutStat(rankPages.length, "rank predictors", "HTML/rank-predictor.html"),
].map((li) => li.replace(/href="/, 'href="../'))
  .join("\n");

let changed = 0;
changed += hydrate("index.html", Object.entries(blocks));
changed += hydrate("HTML/about-us.html", [["about-stats", aboutStats], ["updated", blocks.updated]]);
// The rank predictor hub builds its cards with JavaScript; this list keeps every
// exam page reachable as a plain link, including archived ones.
changed += hydrate("HTML/rank-predictor.html", [["rank", rankPages.map((p) => rankItem(p, "../")).join("\n")]]);

console.log(`ticker ${tickerPicks.length}, jobs ${jobs.length}, admit ${admits.length}, results ${results.length}, keys ${keys.length}, due ${dueRows.length}, rank pages ${rankPages.length} (${liveFolders.size} live ids), articles ${blogs.length}, typing ${typingPages.length}`);
console.log(WRITE ? `Wrote ${changed} file(s).` : `Dry run: ${changed} file(s) would change. Use --write.`);
