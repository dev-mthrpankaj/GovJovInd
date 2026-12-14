#!/usr/bin/env node
/*
 * Tell Google about new or changed job pages through the Indexing API.
 *
 * Only pages whose JSON-LD is a JobPosting are sent: Google allows the API
 * for JobPosting pages only. A page is sent again only when its JobPosting
 * changes; data/google-indexing-state.json remembers what was sent.
 *
 * Needs a Google access token in GOOGLE_ACCESS_TOKEN. The workflow gets one
 * through Workload Identity Federation, so no key file is stored anywhere.
 * GOOGLE_INDEXING_KEY (a service account JSON key) also works. With neither,
 * the script exits quietly.
 *
 *   node scripts/google-indexing-submit.js            send new or changed pages
 *   node scripts/google-indexing-submit.js --dry-run  list them, send nothing
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const root = path.resolve(__dirname, "..");
const statePath = path.join(root, "data", "google-indexing-state.json");
const SITE = "https://govjobupdates.com/";
const DAILY_LIMIT = 180; // Google's default quota is 200 publish calls a day
const dryRun = process.argv.includes("--dry-run");

function jobPostings() {
  const dir = path.join(root, "jobs");
  const pages = [];
  for (const name of fs.readdirSync(dir).sort()) {
    if (!name.endsWith(".html")) continue;
    const html = fs.readFileSync(path.join(dir, name), "utf8");
    // A page kept out of Google (noindex, e.g. a duplicate) is not sent.
    const robots = (html.match(/<meta[^>]+name=["']robots["'][^>]*content=["']([^"']*)["']/i) || [])[1] || "";
    if (/noindex/i.test(robots)) continue;
    for (const m of html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
      let data;
      try { data = JSON.parse(m[1]); } catch { continue; }
      if (!data || data["@type"] !== "JobPosting") continue;
      const url = typeof data.url === "string" && data.url.startsWith(SITE) ? data.url : `${SITE}jobs/${name}`;
      const hash = crypto.createHash("sha256").update(m[1].trim()).digest("hex").slice(0, 16);
      pages.push({ url, hash });
      break;
    }
  }
  return pages;
}

function readState() {
  try { return JSON.parse(fs.readFileSync(statePath, "utf8")); } catch { return {}; }
}

const b64url = (s) => Buffer.from(s).toString("base64url");

async function accessToken(key) {
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(JSON.stringify({
    iss: key.client_email,
    scope: "https://www.googleapis.com/auth/indexing",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  }));
  const sig = crypto.createSign("RSA-SHA256").update(`${head}.${claims}`).sign(key.private_key).toString("base64url");
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${head}.${claims}.${sig}` }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.access_token) throw new Error(`Google sign-in failed (${res.status}): ${body.error_description || body.error || "no token"}`);
  return body.access_token;
}

async function main() {
  const state = readState();
  const due = jobPostings().filter((p) => state[p.url] && state[p.url].hash === p.hash ? false : true);
  console.log(`${due.length} job page(s) are new or changed.`);
  if (!due.length) return;
  if (dryRun) { due.forEach((p) => console.log(`  ${p.url}`)); return; }

  let token = process.env.GOOGLE_ACCESS_TOKEN;
  if (!token) {
    const raw = process.env.GOOGLE_INDEXING_KEY;
    if (!raw) { console.log("No Google credentials; nothing sent."); return; }
    let key;
    try { key = JSON.parse(raw); } catch { throw new Error("GOOGLE_INDEXING_KEY is not valid JSON. Paste the whole key file."); }
    token = await accessToken(key);
  }
  let sent = 0;
  for (const page of due.slice(0, DAILY_LIMIT)) {
    const res = await fetch("https://indexing.googleapis.com/v3/urlNotifications:publish", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ url: page.url, type: "URL_UPDATED" }),
    });
    if (res.status === 429) { console.log("Daily quota reached; the rest go out on the next run."); break; }
    if (!res.ok) {
      const text = await res.text();
      if (res.status === 403) throw new Error(`Google refused (403). Is the service account an Owner in Search Console? ${text.slice(0, 300)}`);
      console.log(`  failed ${res.status}: ${page.url}`);
      continue;
    }
    state[page.url] = { hash: page.hash, sent: new Date().toISOString() };
    sent += 1;
    console.log(`  sent: ${page.url}`);
  }
  fs.writeFileSync(statePath, `${JSON.stringify(state, null, 2)}\n`);
  console.log(`Sent ${sent} page(s) to the Google Indexing API.`);
}

main().catch((error) => { console.error(error.message); process.exit(1); });
