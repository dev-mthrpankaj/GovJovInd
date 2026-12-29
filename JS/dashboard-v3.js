import { getApps, initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getDatabase, ref, get, update } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js";

/*
 * Candidate dashboard (v3).
 * Data sources are unchanged from v2: practice-quiz progress, rank predictor history and typing history.
 * Each tab gets a "next step" card at the top, then the detail below it.
 */

const cfg = window.GJU_FIREBASE_CONFIG;
const rc = window.RANK_PREDICTOR_CONFIG || {};
const TYPING_API = "https://test.govjobupdates.com/live-test/typing-api/history.php";
const PROGRESS_API = "https://test.govjobupdates.com/live-test/practice-quiz-api/progress.php";
const RESULT_KEY = "gju_rank_predictor_latest_result";

/* ---------- helpers ---------- */
const $ = (s) => document.querySelector(s);
const num = (v) => (Number.isFinite(+v) ? +v : 0);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const avg = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);
const toDate = (d) => new Date(String(d ?? "").replace(" ", "T"));
const round1 = (x) => Math.round(num(x) * 10) / 10;
const pct = (x) => `${Math.round(num(x))}%`;
const fmtDate = (d) => {
  const x = toDate(d);
  return isNaN(x) ? "" : x.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
};
const fmtDuration = (s) => (s >= 60 ? `${Math.round(s / 60)} min` : `${Math.round(s)} sec`);
const fmtRank = (v) => {
  const x = Number(v);
  return Number.isFinite(x) && x > 0 ? `#${x.toLocaleString("en-IN")}` : "–";
};
const fmtMarks = (v) => {
  const x = Number(v);
  return Number.isFinite(x) ? String(Math.round(x * 100) / 100) : "–";
};
function sinceText(d) {
  const x = toDate(d);
  if (isNaN(x)) return "–";
  const days = Math.floor((Date.now() - x.getTime()) / 864e5);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 30) return `${days} days ago`;
  return fmtDate(d);
}

const LEVELS = [
  [20, "very-weak", "Very weak"],
  [40, "weak", "Weak"],
  [60, "average", "Average"],
  [80, "good", "Good"],
  [101, "excellent", "Excellent"],
];
const level = (p) => {
  const v = Math.round(num(p));
  const [, key, label] = LEVELS.find(([max]) => v <= max) || LEVELS[LEVELS.length - 1];
  return { key, label };
};

/* ---------- links ---------- */
const SUBJECT_PAGES = [
  [/math|quant/i, "maths-quizzes.html"],
  [/reason/i, "reasoning-quizzes.html"],
  [/english/i, "english-quizzes.html"],
  [/hindi/i, "hindi-quizzes.html"],
  [/mool|vidhi|law/i, "mool-vidhi-quizzes.html"],
  [/science/i, "general-science-quizzes.html"],
  [/current/i, "current-affairs-quizzes.html"],
  [/computer/i, "computer-quizzes.html"],
  [/general|gk|gs|static|polity|history|geography|econom/i, "general-awareness-quizzes.html"],
];
const subjectPage = (name) => (SUBJECT_PAGES.find(([re]) => re.test(String(name))) || [, "quiz.html"])[1];
const retakeUrl = (row) => {
  const id = String(row.quizKey || row.quizId || "").trim();
  return id ? `quiz-attempt.html?quiz=${encodeURIComponent(id)}` : "quiz.html";
};

const resultUrl = (row) => {
  const id = String(row.quizKey || row.quizId || "").trim();
  return id ? `quiz-attempt.html?quiz=${encodeURIComponent(id)}&view=result` : "";
};

const TYPING_PAGES = new Set([
  "banking-typing-language-practice", "delhi-police-head-constable-ministerial-typing-test", "english-typing-test",
  "hindi-typing-test", "ibps-clerk-csa-typing-language-practice", "railway-accounts-clerk-typing-test",
  "railway-junior-clerk-typing-test", "rbi-assistant-language-practice", "rrb-ntpc-typing-test",
  "sbi-clerk-typing-language-practice", "ssc-cgl-dest", "ssc-chsl-typing-test", "ssc-selection-post-typing-test",
  "ssc-stenographer-practice", "up-government-clerical-typing-test", "up-police-computer-operator-typing-test",
  "upsssc-junior-assistant-typing-test",
]);
const typingPage = (key) => {
  const k = String(key || "").toLowerCase();
  const hit = [k, `${k}-typing-test`, `${k}-practice`].find((c) => TYPING_PAGES.has(c));
  return `../typing-test/${hit ? `${hit}.html` : "index.html"}`;
};
const prettyPreset = (k) =>
  String(k || "")
    .replace(/-/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .replace(/\b(Ssc|Cgl|Chsl|Hc|Dest|Rrb|Ntpc|Ibps|Sbi|Rbi|Csa|Up|Upsssc)\b/g, (w) => w.toUpperCase());
const LANG = { en: "English", hi: "Hindi" };
const passageLabel = (id) => {
  const m = String(id || "").match(/:(\d+)$/);
  return m ? `Passage ${+m[1] + 1}` : "";
};

/* ---------- shared pieces ---------- */
const empty = (text, href, linkText) =>
  `<div class="db-empty"><p>${text}</p>${href ? `<a class="db-btn db-btn--ghost" href="${href}">${linkText}</a>` : ""}</div>`;
const tip = (icon, html) => `<li><i class="fas ${icon}" aria-hidden="true"></i><span>${html}</span></li>`;
const stat = (label, value, note = "") =>
  `<div class="db-stat"><dt>${label}</dt><dd><strong>${value}</strong>${note ? `<small>${note}</small>` : ""}</dd></div>`;

/* Line chart with a value axis, points and the latest value labelled. */
function lineChart(values, { min, max, ticks, unit, startLabel, endLabel, label }) {
  if (values.length < 2) return "";
  const W = 600, H = 230, L = 58, R = 18, Tp = 22, B = 34;
  const x = (i) => L + (i * (W - L - R)) / (values.length - 1);
  const y = (v) => Tp + (1 - (v - min) / (max - min || 1)) * (H - Tp - B);
  const grid = ticks
    .map((t) => `<line x1="${L}" x2="${W - R}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}" class="db-grid-line"/><text x="${L - 10}" y="${(y(t) + 4).toFixed(1)}" text-anchor="end" class="db-axis">${t}${unit === "%" ? "%" : ""}</text>`)
    .join("");
  const pts = values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const dots = values.map((v, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="${i === values.length - 1 ? 6 : 4}" class="db-dot${i === values.length - 1 ? " is-last" : ""}"><title>${round1(v)}${unit}</title></circle>`).join("");
  const last = values[values.length - 1];
  const lx = Math.min(x(values.length - 1), W - R - 4);
  return `<svg class="db-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${grid}
<polyline points="${pts}" class="db-line"/>${dots}
<text x="${lx}" y="${(y(last) - 14).toFixed(1)}" text-anchor="end" class="db-last">${round1(last)}${unit === "%" ? "%" : ` ${unit}`}</text>
<text x="${L}" y="${H - 8}" class="db-axis">${esc(startLabel)}</text><text x="${W - R}" y="${H - 8}" text-anchor="end" class="db-axis">${esc(endLabel)}</text></svg>`;
}

function trendSentence(values, unit, what) {
  const d = values[values.length - 1] - values[0];
  const size = unit === "%" ? `${Math.abs(Math.round(d))} points` : `${Math.abs(round1(d))} ${unit}`;
  if (Math.abs(d) < 0.5) return `Steady across your last ${values.length} ${what}.`;
  return `${d > 0 ? "Up" : "Down"} ${size} across your last ${values.length} ${what}.`;
}

/* ---------- next-step card ---------- */
const focus = { practice: null, rank: null, typing: null };
let currentTab = "practice";

function renderFocus() {
  const f = focus[currentTab];
  const box = $("#dbFocus");
  if (!f) {
    box.innerHTML = `<div class="db-focus-copy"><p class="db-focus-kicker">Your next step</p><h2>Loading your report…</h2><p>Fetching your quizzes, rank predictions and typing tests.</p></div>`;
    box.setAttribute("aria-busy", "true");
    return;
  }
  box.removeAttribute("aria-busy");
  const primary = f.primary
    ? f.primary.rid !== undefined
      ? `<button type="button" class="db-btn db-btn--light" data-rid="${f.primary.rid}">${esc(f.primary.label)}</button>`
      : `<a class="db-btn db-btn--light" href="${f.primary.href}">${esc(f.primary.label)}</a>`
    : "";
  const secondary = f.secondary ? `<a class="db-focus-link" href="${f.secondary.href}">${esc(f.secondary.label)}</a>` : "";
  const metric = f.metric
    ? `<div class="db-focus-metric"><strong>${f.metric.value}</strong><span>${f.metric.label}</span>${f.metric.note ? `<em class="lvl-${f.metric.levelKey || "none"}">${f.metric.note}</em>` : ""}</div>`
    : "";
  box.innerHTML = `<div class="db-focus-copy"><p class="db-focus-kicker">${esc(f.kicker || "Your next step")}</p><h2>${esc(f.title)}</h2><p>${f.body}</p><div class="db-focus-actions">${primary}${secondary}</div></div>${metric}`;
}

/* ---------- practice ---------- */
function renderPractice(rows) {
  const sorted = rows.slice().sort((a, b) => toDate(b.completedAt) - toDate(a.completedAt));
  const best = (r) => num(r.bestPercentage || r.percentage);
  const attempts = rows.reduce((s, r) => s + Math.max(1, num(r.attemptCount)), 0);
  const avgBest = avg(rows.map(best));
  const accuracy = avg(rows.map((r) => num(r.accuracy)));

  const bySubject = {};
  rows.forEach((r) => (bySubject[r.subject || "General"] ??= []).push(best(r)));
  const subjects = Object.entries(bySubject).map(([name, a]) => ({ name, p: avg(a), sets: a.length })).sort((a, b) => b.p - a.p);
  const weakest = subjects[subjects.length - 1];
  const strongest = subjects[0];
  const ranked = rows.filter((r) => num(r.rank) > 0).sort((a, b) => num(a.rank) / Math.max(1, num(a.rankedUsers)) - num(b.rank) / Math.max(1, num(b.rankedUsers)))[0];

  if (!rows.length) {
    focus.practice = {
      kicker: "Start here",
      title: "Take your first quiz",
      body: "After one attempt this page shows your score in each subject, your accuracy and your rank among other students.",
      primary: { label: "Browse free quizzes", href: "quiz.html" },
    };
    $("#dbStats").innerHTML = "";
    $("#dbSubjects").innerHTML = empty("No subject scores yet.", "quiz.html", "Start a quiz");
    $("#dbTips").innerHTML = "";
    $("#dbTrend").innerHTML = empty("Your trend appears after two quizzes.");
    $("#dbRecent").innerHTML = empty("You have not taken a quiz yet.", "quiz.html", "Take your first quiz");
    return;
  }

  // Next step: the weakest subject, plus a retake of the lowest recent score.
  const lowRecent = sorted.slice(0, 8).filter((r) => num(r.percentage) < 60).sort((a, b) => num(a.percentage) - num(b.percentage))[0];
  const lv = level(avgBest);
  focus.practice = {
    title: subjects.length > 1 ? `Practise ${weakest.name}` : `Keep practising ${weakest.name}`,
    body:
      subjects.length > 1
        ? `<b>${esc(weakest.name)}</b> is your weakest subject at ${pct(weakest.p)}. One set today raises your average faster than anything else.`
        : `Your best score in <b>${esc(weakest.name)}</b> is ${pct(weakest.p)}. Try a quiz in another subject too, so this page can compare them.`,
    primary: { label: `Start a ${weakest.name} quiz`, href: subjectPage(weakest.name) },
    secondary: lowRecent ? { label: `Or retake “${String(lowRecent.quizTitle).slice(0, 40)}” (${pct(lowRecent.percentage)})`, href: retakeUrl(lowRecent) } : null,
    metric: { value: pct(avgBest), label: "Average best score", note: lv.label, levelKey: lv.key },
  };

  $("#dbStats").innerHTML = [
    stat("Accuracy", rows.some((r) => num(r.accuracy) > 0) ? pct(accuracy) : "–", "of the questions you answered"),
    stat("Quizzes taken", attempts.toLocaleString("en-IN"), `${rows.length} different set${rows.length === 1 ? "" : "s"}`),
    stat("Best quiz rank", ranked ? fmtRank(ranked.rank) : "–", ranked ? `of ${num(ranked.rankedUsers).toLocaleString("en-IN")} in ${esc(String(ranked.quizTitle).slice(0, 28))}` : "Ranks appear on ranked quizzes"),
    stat("Last practised", sinceText(sorted[0].completedAt), esc(String(sorted[0].quizTitle).slice(0, 30))),
  ].join("");

  $("#dbSubjects").innerHTML = `<ul class="db-bars">${subjects
    .map((s) => {
      const l = level(s.p);
      return `<li><div class="db-bar-head"><a href="${subjectPage(s.name)}">${esc(s.name)}</a><span class="db-bar-val"><em class="lvl-${l.key}">${l.label}</em><b>${pct(s.p)}</b></span></div><div class="db-track" role="img" aria-label="${esc(s.name)} ${pct(s.p)}"><i class="lvl-bg-${l.key}" style="width:${Math.max(2, Math.round(s.p))}%"></i></div></li>`;
    })
    .join("")}</ul>`;

  // Extra advice beyond the next step.
  const S = (k) => rows.reduce((s, r) => s + num(r[k]), 0);
  const attempted = S("attempted"), wrong = S("wrong"), skipped = S("unattempted"), total = S("totalQuestions");
  const tips = [];
  if (subjects.length > 1) tips.push(tip("fa-dumbbell", `<b>${esc(strongest.name)}</b> is your strongest at ${pct(strongest.p)}. One quick set a week keeps it there.`));
  if (attempted && wrong / attempted > 0.3) tips.push(tip("fa-triangle-exclamation", `${pct((wrong / attempted) * 100)} of your answers are wrong. With negative marking, skip a question when you cannot rule out two options.`));
  if (total && skipped / total > 0.25) tips.push(tip("fa-stopwatch", `You leave ${pct((skipped / total) * 100)} of questions unanswered. Practise with the timer on to build speed.`));
  $("#dbTips").innerHTML = tips.length ? `<h3>Also worth fixing</h3><ul class="db-tip-list">${tips.join("")}</ul>` : "";

  const last8 = sorted.slice(0, 8).reverse();
  const vals = last8.map((r) => num(r.percentage));
  $("#dbTrend").innerHTML =
    vals.length < 2
      ? empty("Your trend appears after two quizzes.")
      : lineChart(vals, { min: 0, max: 100, ticks: [0, 50, 100], unit: "%", startLabel: fmtDate(last8[0].completedAt), endLabel: fmtDate(last8[last8.length - 1].completedAt), label: "Score in your recent quizzes" }) +
        `<p class="db-caption">${trendSentence(vals, "%", "quizzes")}</p>`;

  $("#dbRecent").innerHTML = `<div class="db-table" role="table" aria-label="Recent quizzes">
<div class="db-tr db-th" role="row"><span role="columnheader">Quiz</span><span role="columnheader">Result</span><span role="columnheader">Score</span><span role="columnheader"><span class="db-sr">Action</span></span></div>
${sorted
  .slice(0, 8)
  .map((r) => {
    const l = level(num(r.percentage));
    const extra = [num(r.attemptCount) > 1 ? `${num(r.attemptCount)} attempts` : "", num(r.rank) > 0 ? `<span class="db-chip">Rank ${fmtRank(r.rank)} of ${num(r.rankedUsers).toLocaleString("en-IN")}</span>` : ""].filter(Boolean).join(" ");
    return `<div class="db-tr" role="row"><span role="cell" class="db-td-main"><strong>${esc(r.quizTitle)}</strong><small>${esc(r.subject || "General")} · ${fmtDate(r.completedAt)}${extra ? ` · ${extra}` : ""}</small></span><span role="cell" class="db-td-meta">${num(r.correct)}/${num(r.totalQuestions)} correct<small>${fmtDuration(num(r.timeTakenSeconds))}</small></span><span role="cell"><b class="db-score lvl-${l.key}">${pct(r.percentage)}</b></span><span role="cell" class="db-actions">${resultUrl(r) ? `<a class="db-retake" href="${resultUrl(r)}" aria-label="View result of ${esc(r.quizTitle)}"><i class="fas fa-chart-bar" aria-hidden="true"></i>Result</a>` : ""}<a class="db-retake" href="${retakeUrl(r)}" aria-label="Retake ${esc(r.quizTitle)}"><i class="fas fa-rotate-right" aria-hidden="true"></i>Retake</a></span></div>`;
  })
  .join("")}</div>`;
}

/* ---------- rank predictor ---------- */
let rankList = [];
const rankTime = (a) => new Date(a.completedAt || a.createdAt || a.timestamp || 0).getTime() || 0;
const normMarks = (a) => a.normalizedMarks ?? a.normalisedMarks ?? a.rawMarks;
function snapshot(a) {
  return {
    resultData: a,
    payload: {
      examId: a.examId || "", examName: a.examName || "", sheetName: a.sheetName || "", mode: a.mode || "", rollNumber: a.rollNumber || "",
      gender: a.gender || "", category: a.category || "", horizontalCategory: a.horizontalCategory || "", state: a.state || "",
      examDate: a.examDate || "", shift: a.shift || "", totalQuestions: a.totalQuestions, totalAttempted: a.totalAttempted,
      rightAnswers: a.rightAnswers, wrongAnswers: a.wrongAnswers, unattempted: a.unattempted, rawMarks: a.rawMarks,
      normalizedMarks: normMarks(a), subjectData: a.subjectData || a.subjectAnalysis || [],
    },
    examName: a.examName || "",
    exam: { examId: a.examId || "", examName: a.examName || "", board: a.board || "", hasShifts: Boolean(a.hasShifts), normalization: Boolean(a.normalization) },
    derived: { normalizedMarks: normMarks(a) },
    savedAt: new Date().toISOString(),
  };
}

function renderRank(all, profile) {
  const yearAgo = Date.now() - 365 * 864e5;
  const mobile = profile.mobile;
  let list = all.filter((a) => !rankTime(a) || rankTime(a) >= yearAgo);
  if (mobile) list = list.filter((a) => String(a.mobileNumber || a.mobile || "").replace(/\D/g, "").slice(-10) === mobile);
  list.sort((a, b) => rankTime(b) - rankTime(a));
  rankList = list;

  const mobileForm = mobile
    ? ""
    : `<form class="db-mobile" id="dbMobile"><label for="dbMobileIn"><b>Link your rank predictions.</b> Enter the mobile number you used in Rank Predictor, so your results show here.</label><div><input id="dbMobileIn" inputmode="numeric" autocomplete="tel" maxlength="10" placeholder="10-digit mobile number"><button class="db-btn" type="submit">Save number</button></div><p class="db-form-msg" id="dbMobileMsg" aria-live="polite"></p></form>`;

  if (!list.length) {
    focus.rank = {
      kicker: "Rank predictor",
      title: "See your expected rank",
      body: "After the answer key comes out, enter your marks to see your estimated overall, category and state rank.",
      primary: { label: "Check my rank", href: "rank-predictor.html" },
    };
    $("#dbRankSummary").textContent = "No rank predictions in the last 12 months.";
    $("#dbRank").innerHTML = empty(mobile ? "No predictions match your saved mobile number yet." : "No rank predictions found yet.", "rank-predictor.html", "Predict my rank") + mobileForm;
    bindMobileForm();
    return;
  }

  const groups = new Map();
  list.forEach((a, i) => {
    const k = a.examId || a.examName;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(i);
  });

  const latest = list[0];
  const latestGroup = groups.get(latest.examId || latest.examName);
  const prevOfLatest = latestGroup[1] !== undefined ? list[latestGroup[1]] : null;
  const move = (a, prev) => (prev && num(a.overallRank) > 0 && num(prev.overallRank) > 0 ? num(prev.overallRank) - num(a.overallRank) : null);
  const latestMove = move(latest, prevOfLatest);
  focus.rank = {
    kicker: "Latest rank prediction",
    title: `${fmtRank(latest.overallRank)} in ${latest.examName || "your exam"}`,
    body:
      latestMove === null
        ? `Checked on ${fmtDate(latest.completedAt || latest.createdAt)}. Ranks change as more candidates submit marks, so check again in a few days.`
        : latestMove === 0
        ? `Your rank has not changed since ${fmtDate(prevOfLatest.completedAt || prevOfLatest.createdAt)}.`
        : `Your rank ${latestMove > 0 ? "improved" : "dropped"} by ${Math.abs(latestMove).toLocaleString("en-IN")} since ${fmtDate(prevOfLatest.completedAt || prevOfLatest.createdAt)}, as more candidates submitted marks.`,
    primary: { label: "Open full result", rid: 0 },
    secondary: { label: "Check another exam", href: "rank-predictor.html" },
    metric: num(latest.percentile) ? { value: `${fmtMarks(latest.percentile)}%`, label: "Percentile", note: `Top ${fmtMarks(Math.max(0.1, 100 - num(latest.percentile)))}%`, levelKey: "none" } : null,
  };

  $("#dbRankSummary").textContent = `${list.length} prediction${list.length === 1 ? "" : "s"} across ${groups.size} exam${groups.size === 1 ? "" : "s"} in the last 12 months`;

  const cards = [...groups.values()]
    .map((ix) => {
      const a = list[ix[0]];
      const prev = ix[1] !== undefined ? list[ix[1]] : null;
      const d = move(a, prev);
      const moveChip =
        d === null ? "" : d === 0 ? `<span class="db-move">No change</span>` : `<span class="db-move ${d > 0 ? "is-up" : "is-down"}"><i class="fas fa-arrow-${d > 0 ? "up" : "down"}" aria-hidden="true"></i>${d > 0 ? "Up" : "Down"} ${Math.abs(d).toLocaleString("en-IN")} since ${fmtDate(prev.completedAt || prev.createdAt)}</span>`;
      const normalized = a.normalizationApplied === true || a.rankBasis === "normalized";
      const metrics = [
        ["Percentile", `${fmtMarks(a.percentile)}%`],
        ["Raw marks", fmtMarks(a.rawMarks)],
        normalized ? ["Normalized marks", fmtMarks(normMarks(a))] : null,
        ["Category rank", fmtRank(a.categoryRank)],
        ["Gender rank", fmtRank(a.genderRank)],
        ["State rank", fmtRank(a.stateRank)],
        a.hasShifts || num(a.shiftRank) > 0 ? ["Shift rank", fmtRank(a.shiftRank)] : null,
      ]
        .filter(Boolean)
        .map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`)
        .join("");
      const older = ix
        .slice(1, 6)
        .map((i) => `<li><span>${fmtDate(list[i].completedAt || list[i].createdAt)}</span><span>Rank ${fmtRank(list[i].overallRank)}</span><span>${fmtMarks(list[i].percentile)}%</span><button type="button" class="db-text-btn" data-rid="${i}">Open</button></li>`)
        .join("");
      return `<article class="db-exam">
<div class="db-exam-head"><p class="db-exam-board">${esc(a.board || "Exam")}</p><h3>${esc(a.examName || "Rank predictor exam")}</h3><p class="db-exam-meta">${ix.length} check${ix.length > 1 ? "s" : ""} · latest ${fmtDate(a.completedAt || a.createdAt)} · ranked on ${normalized ? "normalized" : "raw"} marks</p></div>
<div class="db-exam-rank"><span>Overall rank</span><strong>${fmtRank(a.overallRank)}</strong>${moveChip}</div>
<dl class="db-exam-metrics">${metrics}</dl>
<div class="db-exam-actions"><button type="button" class="db-btn" data-rid="${ix[0]}">Open full result</button><a class="db-btn db-btn--ghost" href="rank-predictor.html">Check again</a></div>
${older ? `<details class="db-older"><summary>Earlier checks (${ix.length - 1})</summary><ul>${older}</ul></details>` : ""}
</article>`;
    })
    .join("");
  $("#dbRank").innerHTML = `<div class="db-exams">${cards}</div>${mobileForm}`;
  bindMobileForm();
}

let db = null;
let auth = null;
function bindMobileForm() {
  const form = $("#dbMobile");
  if (!form) return;
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const msg = $("#dbMobileMsg");
    const m = $("#dbMobileIn").value.replace(/\D/g, "").slice(-10);
    if (m.length !== 10) {
      msg.textContent = "Enter the 10-digit mobile number you used in Rank Predictor.";
      return;
    }
    try {
      await update(ref(db, `users/${auth.currentUser.uid}`), { mobile: m });
      msg.textContent = "Saved. Loading your rank predictions…";
      load(auth.currentUser);
    } catch {
      msg.textContent = "Could not save the number. Check your connection and try again.";
    }
  });
}

document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-rid]");
  if (!b) return;
  const a = rankList[+b.dataset.rid];
  if (!a) return;
  try {
    sessionStorage.setItem(RESULT_KEY, JSON.stringify(snapshot(a)));
    location.href = "rank-result.html";
  } catch {
    b.insertAdjacentHTML("afterend", '<span class="db-form-msg">Your browser blocked storage, so the result cannot open here.</span>');
  }
});

/* ---------- typing ---------- */
function renderTyping(data) {
  const A = (data.attempts || []).slice().sort((x, y) => toDate(y.createdAt) - toDate(x.createdAt));
  const R = (data.ranked || [])
    .slice()
    .sort((x, y) => x.rank / Math.max(1, x.rankedUsers) - y.rank / Math.max(1, y.rankedUsers) || x.rank - y.rank);
  const key = (o) => [o.presetKey, o.language, o.difficulty, o.durationSeconds, o.passageId].join("|");
  const rankByKey = {};
  R.forEach((r) => (rankByKey[key(r)] = r));

  if (!A.length && !R.length) {
    focus.typing = {
      kicker: "Typing",
      title: "Take your first ranked typing test",
      body: "Ranked tests compare your speed with other students on the same passage. Your rank, speed trend and tips will appear here.",
      primary: { label: "Choose a typing test", href: "../typing-test/index.html" },
    };
    $("#dbTStats").innerHTML = "";
    $("#dbTRanks").innerHTML = empty("No ranked typing tests yet.", "../typing-test/index.html", "Start a typing test");
    $("#dbTTrend").innerHTML = empty("Your speed trend appears after two ranked tests.");
    $("#dbTTips").innerHTML = "";
    $("#dbTRecent").innerHTML = empty("No ranked tests yet.");
    return;
  }

  const net = A.map((a) => num(a.netWpm));
  const best = net.length ? Math.max(...net) : 0;
  const last5 = avg(net.slice(0, 5));
  const prev5 = net.length > 5 ? avg(net.slice(5, 10)) : null;
  const accuracy = avg(A.map((a) => num(a.accuracy)));
  const top = R[0];
  const standing = (r) => {
    if (r.rank === 1) return { key: "excellent", label: "#1" };
    const ahead = (1 - r.rank / Math.max(1, r.rankedUsers)) * 100;
    if (ahead >= 90) return { key: "good", label: `Top ${Math.max(1, Math.ceil((r.rank / r.rankedUsers) * 100))}%` };
    if (ahead >= 50) return { key: "average", label: "Top half" };
    return { key: "weak", label: "Bottom half" };
  };

  if (top) {
    const s = standing(top);
    const gap = round1(top.topSpeed - top.bestNetWpm);
    focus.typing =
      top.rank === 1
        ? {
            kicker: "Typing",
            title: `You hold #1 in ${prettyPreset(top.presetKey)}`,
            body: `Your ${round1(top.bestNetWpm)} WPM is the fastest of ${num(top.rankedUsers).toLocaleString("en-IN")} students. Take another ranked test to keep the lead.`,
            primary: { label: `Take a ranked ${prettyPreset(top.presetKey)} test`, href: typingPage(top.presetKey) },
            metric: { value: "#1", label: `of ${num(top.rankedUsers).toLocaleString("en-IN")} students`, note: s.label, levelKey: s.key },
          }
        : {
            kicker: "Typing",
            title: `Add ${gap} WPM to reach #1`,
            body: `You are ${fmtRank(top.rank)} of ${num(top.rankedUsers).toLocaleString("en-IN")} in <b>${esc(prettyPreset(top.presetKey))}</b> (${esc(LANG[top.language] || top.language)}). Your best is ${round1(top.bestNetWpm)} WPM; the fastest is ${round1(top.topSpeed)} WPM.`,
            primary: { label: `Take a ranked ${prettyPreset(top.presetKey)} test`, href: typingPage(top.presetKey) },
            secondary: { label: "All typing tests", href: "../typing-test/index.html" },
            metric: { value: fmtRank(top.rank), label: `of ${num(top.rankedUsers).toLocaleString("en-IN")} students`, note: s.label, levelKey: s.key },
          };
  } else {
    focus.typing = {
      kicker: "Typing",
      title: "Finish a ranked test to get your rank",
      body: "Your recent tests are saved. Complete one ranked test so we can place you among other students.",
      primary: { label: "Choose a typing test", href: "../typing-test/index.html" },
    };
  }

  $("#dbTStats").innerHTML = [
    stat("Best speed", `${round1(best)} <small class="db-unit">WPM</small>`, "net speed in ranked tests"),
    stat("Recent average", `${round1(last5)} <small class="db-unit">WPM</small>`, prev5 === null ? "last 5 ranked tests" : `${last5 >= prev5 ? "Up" : "Down"} ${Math.abs(round1(last5 - prev5))} vs the 5 before`),
    stat("Accuracy", A.length ? pct(accuracy) : "–", "average in ranked tests"),
    stat("Ranked tests", A.length, `${R.length} rank${R.length === 1 ? "" : "s"} held`),
  ].join("");

  $("#dbTRanks").innerHTML = R.length
    ? `<ul class="db-tranks">${R.map((r) => {
        const s = standing(r);
        const share = Math.round((r.bestNetWpm / Math.max(r.topSpeed, 1)) * 100);
        const avgShare = Math.round((r.communityAverage / Math.max(r.topSpeed, 1)) * 100);
        return `<li class="db-trank">
<div class="db-trank-badge lvl-bg-soft-${s.key}"><strong>${fmtRank(r.rank)}</strong><span>of ${num(r.rankedUsers).toLocaleString("en-IN")}</span></div>
<div class="db-trank-body"><h3><a href="${typingPage(r.presetKey)}">${esc(prettyPreset(r.presetKey))}</a>${passageLabel(r.passageId) ? ` <span>${passageLabel(r.passageId)}</span>` : ""}</h3>
<p class="db-trank-meta">${esc(LANG[r.language] || r.language)} · ${esc(r.difficulty)} · ${Math.round(r.durationSeconds / 60)} min · ${r.rankedAttempts} ranked test${r.rankedAttempts > 1 ? "s" : ""} · <em class="lvl-${s.key}">${s.label}</em></p>
<div class="db-speed" role="img" aria-label="Your best ${round1(r.bestNetWpm)} WPM, average ${round1(r.communityAverage)} WPM, top ${round1(r.topSpeed)} WPM"><i class="lvl-bg-${s.key}" style="width:${share}%"></i><b style="left:${avgShare}%" title="Average"></b></div>
<p class="db-speed-legend"><span>You <b>${round1(r.bestNetWpm)}</b></span><span>Average <b>${round1(r.communityAverage)}</b></span><span>Fastest <b>${round1(r.topSpeed)}</b> WPM</span></p></div></li>`;
      }).join("")}</ul>`
    : empty("Your rank is calculated after you finish a ranked test.", "../typing-test/index.html", "Start a ranked test");

  const series = A.slice(0, 12).reverse();
  const vals = series.map((a) => num(a.netWpm));
  if (vals.length < 2) {
    $("#dbTTrend").innerHTML = empty("Your speed trend appears after two ranked tests.");
  } else {
    const lo = Math.max(0, Math.floor((Math.min(...vals) - 5) / 10) * 10);
    const hi = Math.ceil((Math.max(...vals) + 5) / 10) * 10;
    $("#dbTTrend").innerHTML =
      lineChart(vals, { min: lo, max: hi, ticks: [lo, Math.round((lo + hi) / 2), hi], unit: "WPM", startLabel: fmtDate(series[0].createdAt), endLabel: fmtDate(series[series.length - 1].createdAt), label: "Net speed in your recent ranked tests" }) +
      `<p class="db-caption">${trendSentence(vals, "WPM", "tests")}</p>`;
  }

  const tips = [];
  if (top && top.rank > 1 && top.communityAverage && top.bestNetWpm < top.communityAverage)
    tips.push(tip("fa-chart-bar", `Your best (${round1(top.bestNetWpm)} WPM) is below the average (${round1(top.communityAverage)}) in ${esc(prettyPreset(top.presetKey))}. ${round1(top.communityAverage - top.bestNetWpm)} more WPM moves you into the top half.`));
  if (accuracy && accuracy < 95) tips.push(tip("fa-spell-check", `Your accuracy is ${pct(accuracy)}. Ties are broken on accuracy, so slower, cleaner typing can lift your rank.`));
  if (prev5 !== null)
    tips.push(last5 >= prev5 ? tip("fa-arrow-trend-up", `Your recent average is up ${round1(last5 - prev5)} WPM. Keep the daily routine.`) : tip("fa-arrow-trend-down", `Your recent average dropped ${round1(prev5 - last5)} WPM. Practise 15 minutes a day before your next ranked test.`));
  if (A.length < 5) tips.push(tip("fa-list-check", "Take at least 5 ranked tests to see a reliable trend."));
  if (!tips.length) tips.push(tip("fa-medal", "Steady and accurate. Keep going for the next rank."));
  $("#dbTTips").innerHTML = `<ul class="db-tip-list">${tips.join("")}</ul>`;

  $("#dbTRecent").innerHTML = A.length
    ? `<div class="db-table" role="table" aria-label="Recent ranked typing tests"><div class="db-tr db-th" role="row"><span role="columnheader">Test</span><span role="columnheader">Accuracy</span><span role="columnheader">Speed</span><span role="columnheader"><span class="db-sr">Rank</span></span></div>${A.slice(0, 8)
        .map((a) => {
          const r = rankByKey[key(a)];
          return `<div class="db-tr" role="row"><span role="cell" class="db-td-main"><strong>${esc(prettyPreset(a.presetKey))}${passageLabel(a.passageId) ? ` · ${passageLabel(a.passageId)}` : ""}</strong><small>${esc(LANG[a.language] || a.language)} · ${esc(a.difficulty)} · ${fmtDate(a.createdAt)} · ${Math.round(num(a.durationSeconds) / 60)} min</small></span><span role="cell" class="db-td-meta">${pct(a.accuracy)}<small>accurate</small></span><span role="cell"><b class="db-score">${round1(a.netWpm)}<small> WPM</small></b></span><span role="cell">${r ? `<span class="db-chip">Now ${fmtRank(r.rank)}</span>` : ""}</span></div>`;
        })
        .join("")}</div>`
    : empty("No ranked tests yet.");
}

/* ---------- tabs ---------- */
function setupTabs() {
  const tabs = [...document.querySelectorAll("#dbTabs [role=tab]")];
  const select = (name, moveFocus) => {
    currentTab = name;
    tabs.forEach((t) => {
      const on = t.dataset.tab === name;
      t.setAttribute("aria-selected", String(on));
      t.tabIndex = on ? 0 : -1;
      const panel = document.getElementById(t.getAttribute("aria-controls"));
      if (panel) panel.hidden = !on;
      if (on && moveFocus) t.focus();
    });
    history.replaceState(null, "", `#${name}`);
    renderFocus();
  };
  tabs.forEach((t, i) => {
    t.addEventListener("click", () => select(t.dataset.tab, false));
    t.addEventListener("keydown", (e) => {
      const next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
      if (next === undefined) return;
      e.preventDefault();
      select(tabs[(next + tabs.length) % tabs.length].dataset.tab, true);
    });
  });
  const h = location.hash.slice(1);
  select(["practice", "rank", "typing"].includes(h) ? h : "practice", false);
}

/* ---------- load ---------- */
const getJson = (url, tok) =>
  fetch(url, { headers: { Accept: "application/json", Authorization: `Bearer ${tok}` }, cache: "no-store" })
    .then((x) => x.json())
    .catch(() => null);

async function load(user) {
  const tok = await user.getIdToken();
  const profile = { mobile: "" };
  try {
    const s = await get(ref(db, `users/${user.uid}`));
    if (s.exists()) profile.mobile = String(s.val().mobile || "").replace(/\D/g, "").slice(-10);
  } catch {}
  const base = String(rc.apiBaseUrl || "").replace(/\/+$/, "");
  const [q, r, t] = await Promise.all([
    getJson(PROGRESS_API, tok),
    base
      ? fetch(`${base}/dashboard.php`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${tok}` },
          body: JSON.stringify({ firebaseUid: user.uid, userId: user.uid, name: user.displayName || "", email: user.email || "", mobile: profile.mobile }),
        })
          .then((x) => x.json())
          .catch(() => null)
      : null,
    getJson(TYPING_API, tok),
  ]);
  renderPractice(q && q.success ? q.progress || [] : []);
  renderRank((r && r.attempts) || [], profile);
  renderTyping(t && t.success ? t : { attempts: [], ranked: [] });
  renderFocus();
}

function showLoadError() {
  focus.practice = focus.rank = focus.typing = {
    kicker: "Something went wrong",
    title: "We could not load your report",
    body: "Check your internet connection and refresh the page. Your saved attempts are safe.",
    primary: { label: "Refresh", href: "dashboard.html" },
  };
  renderFocus();
}

// Exposed for the local preview harness only; the live page does not use it.
window.GJUDashboard = { renderPractice, renderRank, renderTyping, renderFocus, setupTabs };

setupTabs();
if (cfg && cfg.apiKey) {
  const app = getApps().length ? getApps()[0] : initializeApp(cfg);
  auth = getAuth(app);
  db = getDatabase(app);
  onAuthStateChanged(auth, (u) => {
    if (u) load(u).catch(showLoadError);
  });
}
