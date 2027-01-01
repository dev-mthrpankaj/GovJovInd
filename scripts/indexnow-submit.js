"use strict";

const fs = require("fs");
const path = require("path");

const SITE_ORIGIN = "https://govjobupdates.com";
const HOST = "govjobupdates.com";
const ROOT = path.resolve(__dirname, "..");
const SITEMAP_PATH = path.join(ROOT, "sitemap.xml");
const DEFAULT_LOOKBACK_HOURS = 48;
const MAX_BATCH_SIZE = 500;
const INDEXNOW_ENDPOINT = "https://api.indexnow.org/indexnow";
// Remembers the lastmod each URL was last submitted with, so an unchanged page
// is never sent twice. IndexNow asks for URLs only when their content changes.
const STATE_PATH = path.join(ROOT, "data", "indexnow-state.json");
// Deleted pages (now 404/410) to report once. IndexNow asks sites to report
// removed URLs too, so search engines recheck them and drop them from results.
const REMOVED_LIST_PATH = path.join(ROOT, "data", "indexnow-removed-urls.txt");

const args = new Set(process.argv.slice(2));
const forceAll = args.has("--all");

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function decodeXml(value) {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&apos;/g, "'");
}

function readXml(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Sitemap not found at ${filePath}`);
  }
  return fs.readFileSync(filePath, "utf8");
}

function parseUrlSet(xml) {
  const entries = [];
  const urlBlockPattern = /<url>\s*([\s\S]*?)\s*<\/url>/gi;
  let match;

  while ((match = urlBlockPattern.exec(xml)) !== null) {
    const block = match[1];
    const locMatch = block.match(/<loc>\s*([\s\S]*?)\s*<\/loc>/i);
    if (!locMatch) continue;
    const lastmodMatch = block.match(/<lastmod>\s*([\s\S]*?)\s*<\/lastmod>/i);
    entries.push({
      url: decodeXml(locMatch[1].trim()),
      lastmod: lastmodMatch ? decodeXml(lastmodMatch[1].trim()) : ""
    });
  }
  return entries;
}

function parseSitemapIndex(xml) {
  const locations = [];
  const sitemapBlockPattern = /<sitemap>\s*([\s\S]*?)\s*<\/sitemap>/gi;
  let match;

  while ((match = sitemapBlockPattern.exec(xml)) !== null) {
    const locMatch = match[1].match(/<loc>\s*([\s\S]*?)\s*<\/loc>/i);
    if (locMatch) locations.push(decodeXml(locMatch[1].trim()));
  }
  return locations;
}

function localPathForSitemapUrl(url) {
  const parsed = new URL(url);
  if (parsed.origin !== SITE_ORIGIN) {
    throw new Error(`Refusing non-site sitemap URL: ${url}`);
  }
  const fileName = path.basename(parsed.pathname);
  if (!/^sitemap(?:-[a-z0-9-]+)?\.xml$/i.test(fileName)) {
    throw new Error(`Unexpected sitemap filename: ${fileName}`);
  }
  return path.join(ROOT, fileName);
}

function readAllSitemapEntries() {
  const rootXml = readXml(SITEMAP_PATH);
  if (!/<sitemapindex\b/i.test(rootXml)) {
    return parseUrlSet(rootXml);
  }

  const childUrls = parseSitemapIndex(rootXml);
  const entries = [];
  for (const childUrl of childUrls) {
    const childPath = localPathForSitemapUrl(childUrl);
    entries.push(...parseUrlSet(readXml(childPath)));
  }
  return entries;
}

function isGovJobUpdatesUrl(url) {
  try {
    return new URL(url).origin === SITE_ORIGIN;
  } catch (_) {
    return false;
  }
}

function isBlockedUrl(url) {
  try {
    const parsed = new URL(url);
    const pathname = parsed.pathname.toLowerCase();
    return parsed.hostname !== HOST
      || pathname.startsWith("/live-test/")
      || pathname.includes("/live-test/admin/")
      || pathname.includes("/live-test/api/")
      || pathname.includes("/admin/")
      || pathname.includes("/payment-")
      || pathname.includes("/attempt.php")
      || pathname.includes("/preload-attempt.php")
      || pathname.includes("/autosave.php")
      || pathname.includes("/submit.php")
      || pathname.includes("/log-violation.php")
      || pathname.includes("/android-webview-app/")
      || pathname.includes("/reports/")
      || pathname.includes("/generated-job-pages/")
      || pathname.includes("/generated_job_pages/")
      || pathname.includes("/tmp-live-test-")
      || pathname.includes("/.cache/")
      || pathname.includes("/.edge-")
      || pathname.includes("/.sixth/");
  } catch (_) {
    return true;
  }
}

function parseLastmod(lastmod) {
  const value = String(lastmod || "").trim();
  if (!value) return null;
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T23:59:59Z` : value;
  const timestamp = Date.parse(normalized);
  return Number.isNaN(timestamp) ? null : timestamp;
}

function isRecentlyModified(entry) {
  if (forceAll) return true;
  const timestamp = parseLastmod(entry.lastmod);
  if (!timestamp) return false;
  return timestamp >= Date.now() - (DEFAULT_LOOKBACK_HOURS * 60 * 60 * 1000);
}

function readState() {
  try {
    const parsed = JSON.parse(fs.readFileSync(STATE_PATH, "utf8"));
    if (!parsed || typeof parsed.urls !== "object") return null;
    if (!parsed.removed || typeof parsed.removed !== "object") parsed.removed = {};
    return parsed;
  } catch (_) {
    return null;
  }
}

function writeState(state) {
  const sorted = {};
  for (const url of Object.keys(state.urls).sort()) sorted[url] = state.urls[url];
  const removed = {};
  for (const url of Object.keys(state.removed || {}).sort()) removed[url] = state.removed[url];
  fs.writeFileSync(STATE_PATH, JSON.stringify({ urls: sorted, removed }, null, 2) + "\n");
}

function readRemovedList() {
  if (!fs.existsSync(REMOVED_LIST_PATH)) return [];
  return fs.readFileSync(REMOVED_LIST_PATH, "utf8")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"));
}

// URLs to report as gone: pages that left the sitemaps since the last run, plus
// the hand-kept list of deleted pages. Each is sent once; a page that comes
// back to a sitemap is treated as live again.
function getRemovedUrls(state, live) {
  const candidates = new Set([...Object.keys(state.urls), ...readRemovedList()]);
  const removed = [];
  for (const url of candidates) {
    if (live.has(url)) continue;
    if (!isGovJobUpdatesUrl(url) || isBlockedUrl(url)) continue;
    if (state.removed[url]) continue;
    removed.push(url);
  }
  return removed.sort();
}

function getEligibleEntries(entries, state) {
  const stats = { nonGovDomain: 0, blocked: 0, oldLastmod: 0, duplicate: 0, alreadySent: 0 };
  const seen = new Set();
  const eligible = [];

  for (const entry of entries) {
    if (!isGovJobUpdatesUrl(entry.url)) { stats.nonGovDomain += 1; continue; }
    if (isBlockedUrl(entry.url)) { stats.blocked += 1; continue; }
    if (!isRecentlyModified(entry)) { stats.oldLastmod += 1; continue; }
    if (seen.has(entry.url)) { stats.duplicate += 1; continue; }
    seen.add(entry.url);
    if (!forceAll && state && state.urls[entry.url] === entry.lastmod) { stats.alreadySent += 1; continue; }
    eligible.push(entry);
  }
  return { eligible, stats };
}

function chunkUrls(urls) {
  const chunks = [];
  for (let index = 0; index < urls.length; index += MAX_BATCH_SIZE) {
    chunks.push(urls.slice(index, index + MAX_BATCH_SIZE));
  }
  return chunks;
}

function getIndexNowKey() {
  const key = String(process.env.INDEXNOW_KEY || "").trim();
  if (!key) throw new Error("INDEXNOW_KEY environment variable is missing.");
  if (!/^[A-Za-z0-9_-]{8,128}$/.test(key)) throw new Error("INDEXNOW_KEY format looks invalid. Use a plain alphanumeric key.");
  return key;
}

async function submitBatch(key, urlList, batchNumber, totalBatches) {
  const response = await fetch(INDEXNOW_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({
      host: HOST,
      key,
      keyLocation: `${SITE_ORIGIN}/${encodeURIComponent(key)}.txt`,
      urlList
    })
  });

  const responseText = await response.text();
  const safeText = responseText.replace(new RegExp(escapeRegExp(key), "g"), "[redacted]");
  if (!response.ok) {
    throw new Error(`Batch ${batchNumber}/${totalBatches} failed with HTTP ${response.status}: ${safeText || response.statusText}`);
  }
  console.log(`Batch ${batchNumber}/${totalBatches} accepted with HTTP ${response.status}. URLs: ${urlList.length}`);
}

async function main() {
  const entries = readAllSitemapEntries();
  let state = readState();
  if (!state) {
    // First run with no state: the old workflow already sent every URL changed in
    // the last 48 hours (many times over), so start by treating all current URLs
    // as sent. From here on only new or changed pages go out.
    state = { urls: {}, removed: {} };
    for (const entry of entries) state.urls[entry.url] = entry.lastmod;
    console.log(`No IndexNow state yet: seeded ${Object.keys(state.urls).length} current URLs as already sent.`);
  }
  const { eligible, stats } = getEligibleEntries(entries, state);
  const urls = eligible.map((entry) => entry.url);

  console.log(`IndexNow mode: ${forceAll ? "full sitemap (--all)" : `last ${DEFAULT_LOOKBACK_HOURS} hours`}`);
  console.log(`Found URLs across sitemaps: ${entries.length}`);
  console.log(`Eligible URLs: ${urls.length}`);
  console.log(`Skipped URLs: ${entries.length - urls.length}`);
  console.log(`Skipped breakdown: non-govjobupdates=${stats.nonGovDomain}, blocked=${stats.blocked}, old-lastmod=${stats.oldLastmod}, duplicates=${stats.duplicate}, already-sent-unchanged=${stats.alreadySent}`);

  const live = new Set(entries.map((entry) => entry.url));
  // A page that is live again is no longer "removed".
  for (const url of Object.keys(state.removed)) if (live.has(url)) delete state.removed[url];
  const removedUrls = getRemovedUrls(state, live);
  const removedSet = new Set(removedUrls);
  console.log(`Removed URLs to report: ${removedUrls.length}`);
  // URLs already reported as removed are no longer tracked as live pages.
  for (const url of Object.keys(state.urls)) if (!live.has(url) && state.removed[url]) delete state.urls[url];

  const allUrls = urls.concat(removedUrls);
  if (!allUrls.length) {
    writeState(state);
    console.log("Submitted URLs: 0");
    console.log("Failed URLs: 0");
    return;
  }

  const key = getIndexNowKey();
  const batches = chunkUrls(allUrls);
  const today = new Date().toISOString().slice(0, 10);
  let submitted = 0;
  let failed = 0;

  for (let index = 0; index < batches.length; index += 1) {
    const batch = batches[index];
    try {
      await submitBatch(key, batch, index + 1, batches.length);
      submitted += batch.length;
      const lastmodByUrl = new Map(eligible.map((entry) => [entry.url, entry.lastmod]));
      for (const url of batch) {
        // Once reported, forget it as a live page, so it is sent again if it returns.
        if (removedSet.has(url)) { state.removed[url] = today; delete state.urls[url]; }
        else state.urls[url] = lastmodByUrl.get(url) || "";
      }
    } catch (error) {
      failed += batch.length;
      console.error(error.message);
    }
  }

  writeState(state);
  console.log(`Submitted URLs: ${submitted}`);
  console.log(`Failed URLs: ${failed}`);
  if (failed > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
