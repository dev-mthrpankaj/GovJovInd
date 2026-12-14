#!/usr/bin/env node
/*
 * Writes the published quiz lists into the quiz hub, the exam pages and the subject pages,
 * so search engines and visitors without JavaScript see every quiz, count and topic.
 *
 * Source: the quiz index published by the admin (window.GJU_QUIZ_INDEX).
 *   node scripts/hydrate-quiz-pages.js --write                 fetch QUIZ_INDEX_URL (or the default URL)
 *   node scripts/hydrate-quiz-pages.js --write --file idx.js   read a local copy instead
 * Without --write it only reports what would change.
 */
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");
const C = require("../JS/quiz-catalog.js");

const root = path.resolve(__dirname, "..");
const DEFAULT_URL = "https://test.govjobupdates.com/live-test/quiz-data/quiz-index.js";
const args = process.argv.slice(2);
const write = args.includes("--write");
const fileArg = args.includes("--file") ? args[args.indexOf("--file") + 1] : "";

const PAGES = [
  { file: "HTML/quiz.html", type: "hub" },
  ...Object.keys(C.FAMILIES).map((key) => ({ file: `HTML/${C.FAMILIES[key].page}`, type: "family", key })),
  ...Object.keys(C.SUBJECTS).map((key) => ({ file: `HTML/${C.SUBJECTS[key].page}`, type: "subject", key }))
];

async function loadIndex() {
  let source;
  if (fileArg) {
    source = fs.readFileSync(path.resolve(fileArg), "utf8");
  } else {
    const url = process.env.QUIZ_INDEX_URL || DEFAULT_URL;
    const res = await fetch(`${url}${url.includes("?") ? "&" : "?"}t=${Date.now()}`, { headers: { "User-Agent": "GovJobUpdates-site-build" } });
    if (!res.ok) throw new Error(`Quiz index request failed: HTTP ${res.status}`);
    source = await res.text();
  }
  const sandbox = { window: {} };
  vm.runInNewContext(source, sandbox, { timeout: 5000 });
  const payload = sandbox.window.GJU_QUIZ_INDEX;
  const list = C.all(payload);
  if (!list.length) throw new Error("Quiz index is empty; refusing to overwrite the pages.");
  return { payload, list };
}

function replaceBlock(html, name, content, file) {
  const re = new RegExp(`(<!-- QUIZ:${name}:START -->)[\\s\\S]*?(<!-- QUIZ:${name}:END -->)`);
  if (!re.test(html)) throw new Error(`${file}: marker QUIZ:${name} not found`);
  return html.replace(re, `$1\n${content}\n$2`);
}

function familyCards(list) {
  return Object.entries(C.FAMILIES).map(([key, f]) => {
    const n = list.filter((q) => q.family === key).length;
    return `<a class="qz-family" href="${f.page}" data-family="${key}"><span class="qz-family-icon">${C.icon(key)}</span><span class="qz-family-text"><strong>${C.esc(f.title)}</strong><span>${C.esc(f.short)}</span></span><span class="qz-family-count">${n ? `<b>${n}</b> ${n === 1 ? "quiz" : "quizzes"}` : ""}</span></a>`;
  }).join("\n");
}

function subjectCards(list) {
  return Object.entries(C.SUBJECTS).map(([key, s]) => {
    const items = C.forSubject(list, key);
    const topics = C.facets(items, { type: "subject" }).slice(0, 3).map((t) => t.name);
    return `<a class="qz-subject" href="${s.page}" data-subject="${key}"><span class="qz-subject-icon">${C.icon(key)}</span><span class="qz-subject-text"><strong>${C.esc(s.name)}</strong><span>${C.esc(topics.length ? topics.join(" · ") : s.short)}</span></span><span class="qz-subject-count">${items.length ? items.length : ""}</span></a>`;
  }).join("\n");
}

function topicCloud(list) {
  const map = new Map();
  list.forEach((q) => {
    const sk = C.pageSubject(q);
    if (!sk) return;
    q.topics.forEach((t) => {
      const k = `${sk}|${t.slug}`;
      const cur = map.get(k) || { sk, slug: t.slug, name: t.name, count: 0 };
      cur.count++;
      map.set(k, cur);
    });
  });
  return Array.from(map.values()).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, 24)
    .map((t) => `<a class="qz-topic" href="${C.SUBJECTS[t.sk].page}?topic=${encodeURIComponent(t.slug)}#quizzes">${C.esc(t.name)}<span>${t.count}</span></a>`).join("\n");
}

function newestCard(list) {
  const q = C.sortNewest(list)[0];
  if (!q) return "";
  const opts = ["A", "B", "C", "D"];
  return `<div class="qz-paper" aria-hidden="true"><p class="qz-paper-head"><span>Newest set</span><span>${q.questions} Q · ${q.duration} min</span></p><p class="qz-paper-title">${C.esc(q.title)}</p><ol class="qz-paper-rows">${[1, 2, 3, 4].map((n) => `<li><span>${n}</span>${opts.map((o, i) => `<i${(n + i) % 4 === 1 ? ' class="on"' : ""}>${o}</i>`).join("")}</li>`).join("")}</ol></div>
<a class="qz-paper-link" href="${C.attemptHref(q)}">Start the newest quiz: ${C.esc(q.title)}</a>`;
}

function hubSchema(list) {
  const items = [
    ...Object.values(C.FAMILIES).map((f) => ({ name: f.title, url: `https://govjobupdates.com/HTML/${f.page}` })),
    ...Object.values(C.SUBJECTS).map((s) => ({ name: `${s.name} quizzes`, url: `https://govjobupdates.com/HTML/${s.page}` }))
  ];
  return `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@type": "ItemList", name: "Quiz categories", numberOfItems: items.length, itemListElement: items.map((x, i) => ({ "@type": "ListItem", position: i + 1, name: x.name, url: x.url })) })}</script>`;
}

function categorySchema(page, items) {
  const name = page.type === "family" ? C.FAMILIES[page.key].title : `${C.SUBJECTS[page.key].name} quizzes`;
  const url = `https://govjobupdates.com/HTML/${page.type === "family" ? C.FAMILIES[page.key].page : C.SUBJECTS[page.key].page}`;
  return `<script type="application/ld+json">${JSON.stringify({
    "@context": "https://schema.org",
    "@type": "ItemList",
    name,
    url,
    numberOfItems: items.length,
    itemListElement: items.slice(0, 30).map((q, i) => ({ "@type": "ListItem", position: i + 1, name: q.title }))
  })}</script>`;
}

// An exam or subject page with no quizzes yet is kept out of Google (and so out of the
// sitemap) until its first quiz is published; then it is indexed again.
const ROBOTS_INDEX = "index, follow, max-image-preview:large, max-snippet:-1";
const ROBOTS_EMPTY = "noindex, follow";
function setRobots(html, hasQuizzes) {
  const re = /(<meta\s+name=["']robots["']\s+content=["'])[^"']*(["'])/i;
  if (!re.test(html)) return html;
  return html.replace(re, `$1${hasQuizzes ? ROBOTS_INDEX : ROBOTS_EMPTY}$2`);
}

function build(page, html, list, now) {
  let out = html;
  if (page.type === "hub") {
    const newest = C.newestMixed(list, 8);
    out = replaceBlock(out, "stats", C.statsHtml(list, `<span><b>${new Set(list.map((q) => C.subjectKey(q)).filter(Boolean)).size}</b> subjects</span>`), page.file);
    out = replaceBlock(out, "paper", newestCard(list), page.file);
    out = replaceBlock(out, "families", familyCards(list), page.file);
    out = replaceBlock(out, "subjects", subjectCards(list), page.file);
    out = replaceBlock(out, "latest", newest.map((q) => C.rowHtml(q, { now })).join("\n"), page.file);
    out = replaceBlock(out, "topics", topicCloud(list), page.file);
    out = replaceBlock(out, "schema", hubSchema(list), page.file);
    return out;
  }
  const items = page.type === "family" ? C.forFamily(list, page.key) : C.forSubject(list, page.key);
  const subjects = page.type === "family" ? new Set(items.map((q) => C.subjectKey(q) || q.subjectSlug)).size : 0;
  out = replaceBlock(out, "stats", C.statsHtml(items, subjects ? `<span><b>${subjects}</b> ${subjects === 1 ? "subject" : "subjects"}</span>` : ""), page.file);
  out = replaceBlock(out, "chips", C.chipsHtml(items, page, ""), page.file);
  out = replaceBlock(out, "list", items.length
    ? items.map((q) => C.rowHtml(q, { page, now })).join("\n")
    : '<p class="qz-empty-note">Practice sets for this section are being prepared. Meanwhile, try the <a href="quiz.html">other quiz categories</a>.</p>', page.file);
  out = replaceBlock(out, "count", String(items.length), page.file);
  out = replaceBlock(out, "schema", categorySchema(page, items), page.file);
  return setRobots(out, items.length > 0);
}

(async () => {
  const { payload, list } = await loadIndex();
  const now = Date.parse(payload.generatedAt || "") || Date.now();
  let changed = 0;
  for (const page of PAGES) {
    const file = path.join(root, page.file);
    const html = fs.readFileSync(file, "utf8");
    const next = build(page, html, list, now);
    if (next !== html) {
      changed++;
      if (write) fs.writeFileSync(file, next);
    }
  }
  console.log(`Quiz pages: ${list.length} quizzes, ${changed} page${changed === 1 ? "" : "s"} ${write ? "updated" : "would change"}.`);
})().catch((error) => {
  console.error(error.message || error);
  process.exit(1);
});
