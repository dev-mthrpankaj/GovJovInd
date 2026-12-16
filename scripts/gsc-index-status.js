#!/usr/bin/env node
/*
 * Daily Google index check for every page in the sitemaps.
 *
 * Uses the Search Console URL Inspection API (read-only) and writes
 * data/index-status.json, which the live-test admin "Index Status" page reads.
 * It never asks Google to index anything; requesting indexing stays manual.
 *
 * Auth: GOOGLE_ACCESS_TOKEN with the webmasters.readonly scope
 * (the workflow gets it through Workload Identity Federation, no key file).
 *
 * Usage:
 *   node scripts/gsc-index-status.js            # check every sitemap URL
 *   node scripts/gsc-index-status.js --dry-run  # list what would be checked
 *   node scripts/gsc-index-status.js --limit 20 # check only the first 20
 */
"use strict";

const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const SITE = "https://govjobupdates.com/";
const PROPERTY = "sc-domain:govjobupdates.com";
const OUT = path.join(ROOT, "data", "index-status.json");
const DAILY_CAP = 1900; // Google allows 2,000 inspections a day per property
const PARALLEL = 10; // about 200-300 a minute, under the 600-a-minute limit

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const limitArg = args.indexOf("--limit");
const limit = limitArg >= 0 ? Number(args[limitArg + 1]) || DAILY_CAP : DAILY_CAP;

const SECTION_BY_SITEMAP = {
  "sitemap-pages.xml": "Main & Tools",
  "sitemap-student-hub.xml": "Student Hub",
  "sitemap-typing-tests.xml": "Typing Test",
  "sitemap-rank-predictors.xml": "Rank Predictor",
  "sitemap-jobs.xml": "Jobs",
  "sitemap-admit-cards.xml": "Admit Cards",
  "sitemap-answer-keys.xml": "Answer Keys",
  "sitemap-results.xml": "Results",
};

function read(file) {
  try { return fs.readFileSync(path.join(ROOT, file), "utf8"); } catch { return ""; }
}

function sitemapFiles() {
  const index = read("sitemap.xml");
  const listed = [...index.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => m[1].replace(SITE, ""));
  return listed.filter((f) => f.endsWith(".xml"));
}

function localFile(url) {
  let p = url.replace(SITE, "");
  if (p === "" || p.endsWith("/")) p += "index.html";
  return p;
}

function titleOf(url) {
  const html = read(localFile(url));
  const m = html.match(/<title>([\s\S]*?)<\/title>/i);
  if (!m) return "";
  return m[1].replace(/\s+/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').trim();
}

function pagesToCheck() {
  const seen = new Set();
  const pages = [];
  for (const file of sitemapFiles()) {
    const section = SECTION_BY_SITEMAP[file] || file.replace(/^sitemap-|\.xml$/g, "");
    for (const m of read(file).matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)) {
      const url = m[1];
      if (seen.has(url)) continue;
      seen.add(url);
      pages.push({ url, section, title: titleOf(url) });
    }
  }
  return pages;
}

function readPrevious() {
  try {
    const data = JSON.parse(fs.readFileSync(OUT, "utf8"));
    const map = new Map();
    for (const p of data.pages || []) {
      if (p && p.url) map.set(p.url, p);
    }
    return map;
  } catch {
    return new Map();
  }
}

async function inspect(url, token) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    const res = await fetch("https://searchconsole.googleapis.com/v1/urlInspection/index:inspect", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ inspectionUrl: url, siteUrl: PROPERTY, languageCode: "en-US" }),
    });
    if (res.ok) return { ok: true, body: await res.json() };
    const text = await res.text();
    if (res.status === 403) {
      throw new Error(`Google refused (403). Add the service account as a user of the ${PROPERTY} property in Search Console. ${text.slice(0, 300)}`);
    }
    if (res.status === 429) return { ok: false, quota: true, error: "Daily quota reached" };
    if (res.status >= 500 && attempt < 3) { await new Promise((r) => setTimeout(r, attempt * 3000)); continue; }
    return { ok: false, error: `HTTP ${res.status}: ${text.slice(0, 160)}` };
  }
  return { ok: false, error: "No answer from Google" };
}

function today() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

async function main() {
  const pages = pagesToCheck().slice(0, limit);
  console.log(`${pages.length} page(s) to check.`);
  if (dryRun) { pages.forEach((p) => console.log(`  [${p.section}] ${p.url}`)); return; }

  const token = process.env.GOOGLE_ACCESS_TOKEN;
  if (!token) { console.log("No GOOGLE_ACCESS_TOKEN; nothing checked."); return; }

  const previous = readPrevious();
  const day = today();
  const results = new Array(pages.length);
  let next = 0;
  let quotaHit = false;

  async function worker() {
    while (!quotaHit && next < pages.length) {
      const i = next++;
      const page = pages[i];
      const prev = previous.get(page.url) || {};
      const r = await inspect(page.url, token);
      if (r.quota) { quotaHit = true; results[i] = { ...prev, ...page, error: r.error }; break; }
      if (!r.ok) { results[i] = { ...prev, ...page, error: r.error, checked: day }; continue; }
      const s = (r.body.inspectionResult || {}).indexStatusResult || {};
      const indexed = s.verdict === "PASS";
      const row = {
        ...page,
        indexed,
        verdict: s.verdict || "",
        coverage: s.coverageState || "",
        last_crawl: s.lastCrawlTime || "",
        fetch: s.pageFetchState || "",
        robots: s.robotsTxtState || "",
        indexing_allowed: s.indexingState || "",
        google_canonical: s.googleCanonical || "",
        checked: day,
        indexed_since: prev.indexed_since || "",
        dropped_on: prev.dropped_on || "",
        changed_on: prev.changed_on || "",
      };
      if (indexed && !prev.indexed) {
        row.indexed_since = day;
        row.dropped_on = "";
        if (prev.checked) row.changed_on = day;
      } else if (!indexed && prev.indexed) {
        row.dropped_on = day;
        row.changed_on = day;
      }
      results[i] = row;
    }
  }
  await Promise.all(Array.from({ length: PARALLEL }, worker));

  const rows = results.map((r, i) => {
    const page = pages[i];
    if (!page) return null;
    const row = r || { ...(previous.get(page.url) || {}), ...page };
    return {
      ...row,
      section: row.section || page.section || "Other",
    };
  }).filter(Boolean);
  const sections = {};
  for (const r of rows) {
    const s = (sections[r.section] = sections[r.section] || { total: 0, indexed: 0 });
    s.total++;
    if (r.indexed) s.indexed++;
  }
  const out = {
    generated_at: new Date().toISOString(),
    property: PROPERTY,
    totals: {
      pages: rows.length,
      indexed: rows.filter((r) => r.indexed).length,
      not_indexed: rows.filter((r) => r.indexed === false).length,
      errors: rows.filter((r) => r.error).length,
    },
    sections,
    newly_indexed_today: rows.filter((r) => r.changed_on === day && r.indexed).map((r) => r.url),
    dropped_today: rows.filter((r) => r.changed_on === day && !r.indexed).map((r) => r.url),
    quota_reached: quotaHit,
    pages: rows,
  };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(out, null, 1) + "\n");
  console.log(`Indexed ${out.totals.indexed} of ${out.totals.pages}. New today: ${out.newly_indexed_today.length}. Dropped today: ${out.dropped_today.length}. Errors: ${out.totals.errors}.`);
}

main().catch((error) => { console.error(error.message); process.exit(1); });
