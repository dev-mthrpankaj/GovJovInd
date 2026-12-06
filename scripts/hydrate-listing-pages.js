#!/usr/bin/env node
/*
 * Static hydration for listing pages (latest jobs, results, answer keys, admit cards).
 * Reads the Google-Sheet-generated JS data files and writes crawlable rows plus ItemList
 * structured data between STATIC-LISTING markers. Re-running regenerates the block, so new
 * records appear and removed records disappear.
 *
 * Rows come from JS/listing-rows.js, the same file the page scripts use after a search or
 * filter, so the HTML Google reads and the page a visitor uses always match. While no filter
 * is used, the page scripts leave these rows in place (no flash, no layout shift).
 *
 * Usage: node scripts/hydrate-listing-pages.js [--write] [--limit=300]
 */
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const L = require("../JS/listing-rows.js");

const ROOT = path.resolve(__dirname, "..");
const WRITE = process.argv.includes("--write");
const limitArg = process.argv.find((a) => a.startsWith("--limit="));
const LIMIT = limitArg ? Number(limitArg.split("=")[1]) : 300;
const START = "<!-- STATIC-LISTING:START (auto-generated, do not edit) -->";
const END = "<!-- STATIC-LISTING:END -->";
const today = L.todayIST();

function loadData(file, globalName) {
  const code = fs.readFileSync(path.join(ROOT, "JS", file), "utf8");
  const sandbox = { window: {} };
  vm.runInNewContext(code, sandbox, { timeout: 5000 });
  return Array.isArray(sandbox.window[globalName]) ? sandbox.window[globalName] : [];
}

const PAGES = [
  {
    html: "HTML/latest-jobs.html", id: "jobListings", kind: "jobs", file: "jobs-data.js", global: "GovJobUpdatesJobs",
    url: "https://govjobupdates.com/HTML/latest-jobs.html", listName: "Latest government jobs",
    intro: "Government job notifications from SSC, UPSC, Railway, Banking, Defence and state commissions, newest first. Open forms come first and closed ones move to the end. Each title opens the full notice with vacancies, eligibility, fee, dates and the official apply link.",
    filter: (r) => !["job-1017"].includes(L.text(r.id)),
  },
  {
    html: "HTML/results.html", id: "resultListings", kind: "result", file: "results-data.js", global: "GovJobUpdatesResults",
    url: "https://govjobupdates.com/HTML/results.html", listName: "Latest government exam results",
    intro: "Government exam results, merit lists and cut-off updates, newest first. Each title opens the result page with the official result link, cut-off and next steps.",
  },
  {
    html: "HTML/answer-key.html", id: "answerKeyListings", kind: "key", file: "answerkey-data.js", global: "GovJobUpdatesAnswerKeys",
    url: "https://govjobupdates.com/HTML/answer-key.html", listName: "Latest government exam answer keys",
    intro: "Provisional and final answer keys, newest first, with the objection deadline where one is open. Each title opens the page with the official answer key, objection link and rank check.",
  },
  {
    html: "HTML/admitcard.html", id: "admitcardListings", kind: "admit", file: "admitcard-data.js", global: "GovJobUpdatesAdmitCards",
    url: "https://govjobupdates.com/HTML/admitcard.html", listName: "Latest government exam admit cards",
    intro: "Admit cards, hall tickets and exam city slips for upcoming exams first, with the exam date and days left. Exams already held move to the end. Each title opens the page with the official download link.",
  },
];

// One-time cleanup: drop the old hand-written <article class="... content-fallback">
// that sits directly after the generated block. The generated block replaces its job.
function stripLegacyFallback(rest) {
  const m = /^\s*<article[^>]*\bcontent-fallback\b[^>]*>[\s\S]*?<\/article>/.exec(rest);
  return m ? rest.slice(m[0].length) : rest;
}

// Insert/replace the marker block as the first child of the container div.
function inject(html, id, block) {
  const open = new RegExp(`(<div[^>]*\\bid="${id}"[^>]*>)`);
  const mo = open.exec(html);
  if (!mo) return null;
  const startIdx = html.indexOf(START, mo.index);
  const containerStart = mo.index + mo[0].length;
  if (startIdx !== -1 && startIdx >= containerStart) {
    const endIdx = html.indexOf(END, startIdx);
    if (endIdx === -1) return null;
    let rest = html.slice(endIdx + END.length);
    rest = stripLegacyFallback(rest);
    return html.slice(0, startIdx) + block + rest;
  }
  return html.slice(0, containerStart) + "\n" + block + stripLegacyFallback(html.slice(containerStart));
}

let changed = 0;
for (const p of PAGES) {
  const records = loadData(p.file, p.global).filter(p.filter || (() => true));
  // keep only records with a valid internal detail page, so every row is a real crawlable link
  const linked = L.sortLatest(p.kind, records, today)
    .map((r) => ({ r, href: L.detailHref(r.detailPage) }))
    .filter((x) => x.href)
    .slice(0, LIMIT);
  const rows = linked.map(({ r, href }) => L.row(p.kind, r, today, href)).join("\n");
  const block = `${START}
<p class="static-listing-intro">${L.esc(p.intro)}</p>
<ul class="lr-list static-listing" data-static-count="${linked.length}">
${rows}
</ul>
<script type="application/ld+json" data-static-itemlist>${L.itemListJson(linked, p.url, p.listName)}</script>
${END}`;
  const file = path.join(ROOT, p.html);
  const before = fs.readFileSync(file, "utf8");
  const after = inject(before, p.id, block);
  if (after === null) { console.log(`! ${p.html}: container #${p.id} not found`); continue; }
  const legacy = linked.filter(({ href }) => /\/(AnswerKey_Details|Result_Details|AdmitCard_Details|Job_Details)\//i.test(href)).length;
  console.log(`${p.html}: ${records.length} records, ${linked.length} static rows${legacy ? `, ${legacy} point to legacy folders` : ""}${after === before ? " (unchanged)" : ""}`);
  if (after !== before) { changed++; if (WRITE) fs.writeFileSync(file, after); }
}
console.log(WRITE ? `Wrote ${changed} file(s).` : `Dry run: ${changed} file(s) would change. Use --write.`);
