/* Custom typing test builder for the English and Hindi practice pages.
   Builds a link to app.html with custom=1 plus the chosen settings; typing-test.js reads them.
   Custom attempts are practice only and are never sent to the ranked leaderboard. */
(function () {
  "use strict";

  const SETTINGS_KEY = "gjuTypingCustom.v1.";
  const TEXT_KEY = "gjuTypingOwnText.v1";
  const BASE_COUNTS = { easy: 18, medium: 12, hard: 12 };
  const LEVELS = ["easy", "medium", "hard"];
  const TIME_CHIPS = [1, 2, 5, 10, 15, 30];
  const ACC_CHIPS = [0, 85, 90, 95, 98];
  const LIMITS = { duration: [1, 180], wpm: [5, 200], keys: [100, 60000], acc: [50, 100] };
  const MIN_TEXT = 20;
  const MAX_TEXT = 10000;
  const ALIASES = {
    "railway-junior-clerk": "rrb-ntpc",
    "railway-accounts-clerk": "rrb-ntpc",
    "up-clerical": "upsssc-junior-assistant",
    "banking-language-practice": "ibps-clerk-csa-practice",
    "sbi-clerk-practice": "ibps-clerk-csa-practice",
    "rbi-assistant-language-practice": "ibps-clerk-csa-practice",
    "general-english": "free",
    "general-hindi": "free"
  };
  const PAGES = {
    "ssc-chsl": "ssc-chsl-typing-test.html",
    "ssc-cgl-dest": "ssc-cgl-dest.html",
    "ssc-selection-post": "ssc-selection-post-typing-test.html",
    "delhi-police-hc-ministerial": "delhi-police-head-constable-ministerial-typing-test.html",
    "ssc-stenographer": "ssc-stenographer-practice.html",
    "rrb-ntpc": "rrb-ntpc-typing-test.html",
    "up-police-computer-operator": "up-police-computer-operator-typing-test.html",
    "upsssc-junior-assistant": "upsssc-junior-assistant-typing-test.html",
    "ibps-clerk-csa-practice": "ibps-clerk-csa-typing-language-practice.html"
  };

  const fmt = (n) => Math.round(Number(n) || 0).toLocaleString("en-IN");
  const fmt1 = (n) => {
    const v = Math.round((Number(n) || 0) * 10) / 10;
    return Number.isInteger(v) ? v.toLocaleString("en-IN") : v.toLocaleString("en-IN", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  };
  const clamp = (v, [min, max]) => Math.min(max, Math.max(min, v));
  const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[c]));

  function storageOk() {
    try {
      const k = "__gjuTypingProbe";
      window.localStorage.setItem(k, "1");
      window.localStorage.removeItem(k);
      return true;
    } catch (error) {
      return false;
    }
  }

  function readJson(key) {
    try { return JSON.parse(window.localStorage.getItem(key) || "null"); } catch (error) { return null; }
  }

  function writeJson(key, value) {
    try { window.localStorage.setItem(key, JSON.stringify(value)); return true; } catch (error) { return false; }
  }

  /** Clean pasted text so it can be typed: one space between words, no stray tabs or blank-line runs. */
  function cleanText(raw) {
    return String(raw || "")
      .normalize("NFC")
      .replace(/\r\n?/g, "\n")
      .replace(/[^\S\n]+/g, " ")
      .replace(/[“”]/g, '"')
      .replace(/[‘’]/g, "'")
      .replace(/ {2,}/g, " ")
      .replace(/ *\n */g, "\n")
      .replace(/\n{2,}/g, "\n")
      .trim()
      .slice(0, MAX_TEXT);
  }

  function init() {
    const root = document.querySelector("[data-typing-customizer]");
    const config = window.GJU_TYPING_CONFIG;
    if (!root || !config || root.dataset.ready === "1") return;
    root.dataset.ready = "1";

    const lang = root.dataset.language === "hindi" ? "hindi" : "english";
    const presetId = `general-${lang}`;
    const canStore = storageOk();
    const presets = Array.isArray(config.presets) ? config.presets : [];
    const preset = (id) => presets.find((p) => p.id === id) || null;
    const wpmFor = (p) => Number(p?.targetWPMByLanguage?.[lang] ?? p?.targetWPM) || 30;
    const catalog = window.GJU_TYPING_LONG_CATALOG?.[lang] || {};
    const setCount = (level) => (BASE_COUNTS[level] || 0) + (Array.isArray(catalog[level]) ? catalog[level].length : 0);

    function examPattern(id, name, extra) {
      const p = preset(id);
      if (!p || !Array.isArray(p.languages) || !p.languages.includes(lang)) return null;
      return {
        id, name,
        dur: Number(p.duration) || 10,
        goal: "wpm",
        wpm: wpmFor(p),
        keys: 2000,
        acc: p.targetAccuracy == null ? 0 : Number(p.targetAccuracy),
        edit: p.editingAllowed !== false,
        marks: false,
        live: false,
        repeat: Boolean(p.repeatPassage),
        page: PAGES[id] || "",
        ...extra
      };
    }

    const general = preset(presetId);
    const hindi = lang === "hindi";
    const patterns = [
      {
        id: "free", name: "Free practice",
        dur: Number(general?.duration) || 10, goal: "wpm", wpm: wpmFor(general), keys: 2000,
        acc: Number(general?.targetAccuracy) || 95, edit: true, marks: true, live: true, repeat: false,
        note: "Colour hints and a live speed meter help you correct mistakes as you go. Good for daily practice."
      },
      examPattern("ssc-chsl", "SSC CHSL", { note: `${hindi ? "30" : "35"} WPM in 10 minutes. SSC counts 5 key depressions as one word, so this is ${fmt((hindi ? 30 : 35) * 5 * 60)} key depressions an hour.` }),
      examPattern("ssc-cgl-dest", "SSC CGL DEST", { goal: "keys", keys: Number(preset("ssc-cgl-dest")?.targetKeyDepressions) || 2000, note: "DEST asks for about 2,000 key depressions in 15 minutes, counted as volume rather than words per minute." }),
      examPattern("ssc-selection-post", "SSC Selection Post", { note: "Clerical typing practice for posts that list a skill test. The 95% accuracy goal is our benchmark." }),
      examPattern("delhi-police-hc-ministerial", "Delhi Police HCM", { note: `${hindi ? "25" : "30"} WPM in 10 minutes. Speed is worked out as strokes ÷ 5 per minute.` }),
      examPattern("ssc-stenographer", "SSC Steno", {
        dur: hindi ? 55 : 40, repeat: true,
        note: `Grade C transcription time is ${hindi ? "55 minutes in Hindi" : "40 minutes in English"}. There is no dictation here; you type from the passage.`
      }),
      examPattern("rrb-ntpc", "Railway CBTST", { note: `${hindi ? "25" : "30"} WPM in 10 minutes with backspace off. The passage repeats until time runs out.` }),
      examPattern("up-police-computer-operator", "UP Police CO", { note: `${hindi ? "25" : "30"} WPM in 15 minutes with 85% accuracy. Do the Hindi and English tests separately.` }),
      examPattern("upsssc-junior-assistant", "UPSSSC / UP clerical", { note: `${hindi ? "25" : "30"} WPM in 5 minutes with 85% accuracy. These are our benchmarks; check your advertisement.` }),
      examPattern("ibps-clerk-csa-practice", "Banking practice", { marks: true, live: true, note: "Banks test the local language rather than a fixed typing speed. Use this as a speed and accuracy benchmark." })
    ].filter(Boolean);
    const patternById = (id) => patterns.find((p) => p.id === id) || null;

    const defaults = () => fromPattern(patternById("free"), { level: "easy", set: "random", own: false, hindiMode: "mangal" });

    function fromPattern(p, base) {
      return {
        ...base,
        dur: p.dur, goal: p.goal, wpm: p.wpm, keys: p.keys, acc: p.acc,
        edit: p.edit, marks: p.marks, live: p.live, repeat: p.repeat
      };
    }

    function validate(raw) {
      const d = defaults();
      const s = { ...d, ...(raw && typeof raw === "object" ? raw : {}) };
      const int = (v, lim, fb) => (Number.isFinite(Number(v)) ? clamp(Math.round(Number(v)), lim) : fb);
      s.dur = int(s.dur, LIMITS.duration, d.dur);
      s.goal = s.goal === "keys" ? "keys" : "wpm";
      s.wpm = int(s.wpm, LIMITS.wpm, d.wpm);
      s.keys = int(s.keys, LIMITS.keys, d.keys);
      s.acc = Number(s.acc) === 0 ? 0 : int(s.acc, LIMITS.acc, d.acc);
      ["edit", "marks", "live", "repeat", "own"].forEach((k) => { s[k] = typeof s[k] === "boolean" ? s[k] : d[k]; });
      s.level = LEVELS.includes(s.level) ? s.level : "easy";
      const count = setCount(s.level);
      s.set = s.set === "random" || !(Number.isInteger(Number(s.set)) && Number(s.set) >= 0 && Number(s.set) < count) ? "random" : Number(s.set);
      s.hindiMode = s.hindiMode === "krutidev" ? "krutidev" : "mangal";
      if (!canStore) s.own = false;
      return s;
    }

    let state = validate(readJson(SETTINGS_KEY + lang));
    const requested = new URLSearchParams(window.location.search).get("pattern");
    if (requested) {
      const p = patternById(ALIASES[requested] || requested);
      if (p) state = validate(fromPattern(p, state));
    }
    let ownText = "";
    if (canStore) {
      const saved = readJson(TEXT_KEY);
      if (saved && saved.language === lang && typeof saved.text === "string") ownText = saved.text;
    }
    let rolled = Math.floor(Math.random() * setCount(state.level));
    const errors = {};

    function matchPattern(s) {
      return patterns.find((p) => p.dur === s.dur && p.goal === s.goal && p.acc === s.acc && p.edit === s.edit
        && p.marks === s.marks && p.live === s.live && p.repeat === s.repeat
        && (s.goal === "keys" ? p.keys === s.keys : p.wpm === s.wpm)) || null;
    }

    /* ---------- markup ---------- */
    const seg = (name, items, label) => `<div class="tc-seg" role="group" aria-label="${esc(label)}">${items.map(([value, text]) =>
      `<button type="button" data-${name}="${esc(value)}" aria-pressed="false">${text}</button>`).join("")}</div>`;
    const toggle = (key, title, sub) => `<label class="tc-switch"><input type="checkbox" role="switch" data-flag="${key}"><span class="tc-switch-ui" aria-hidden="true"></span><span class="tc-switch-text"><strong>${title}</strong><small>${sub}</small></span></label>`;

    const body = document.createElement("div");
    body.className = "tc-body";
    body.innerHTML = `
      <div class="tc-patterns-wrap">
        <h3 class="tc-sub">Start from an exam pattern</h3>
        <div class="tc-patterns" role="radiogroup" aria-label="Exam pattern">
          ${patterns.map((p) => `<button type="button" role="radio" aria-checked="false" data-pattern="${p.id}"><strong>${esc(p.name)}</strong><span>${p.dur} min · ${p.goal === "keys" ? `${fmt(p.keys)} keys` : `${p.wpm} WPM`}</span></button>`).join("")}
          <span class="tc-pattern-custom" data-custom-badge hidden><strong>Your own settings</strong><span>Edited</span></span>
        </div>
        <p class="tc-pattern-note" data-pattern-note></p>
      </div>
      <div class="tc-layout">
        <div class="tc-form">
          <fieldset class="tc-row">
            <legend>Time</legend>
            <div class="tc-field">
              ${seg("time", TIME_CHIPS.map((m) => [m, `${m}<small> min</small>`]), "Common durations")}
              <label class="tc-num"><span class="sr-only">Minutes</span><input type="number" inputmode="numeric" min="${LIMITS.duration[0]}" max="${LIMITS.duration[1]}" step="1" data-input="dur" aria-describedby="tcDurHelp"><span aria-hidden="true">min</span></label>
            </div>
            <p class="tc-help" id="tcDurHelp" data-help="dur">Any time from 1 to 180 minutes. The timer starts with your first key.</p>
          </fieldset>
          <fieldset class="tc-row">
            <legend>Goal</legend>
            <div class="tc-field">
              ${seg("goal", [["wpm", "Speed (WPM)"], ["keys", "Key depressions"]], "Goal type")}
              <label class="tc-num tc-num-wide"><span class="sr-only" data-target-label>Target</span><input type="number" inputmode="numeric" step="1" data-input="target" aria-describedby="tcTargetHelp"><span aria-hidden="true" data-target-unit>WPM</span></label>
            </div>
            <p class="tc-help" id="tcTargetHelp" data-help="target"></p>
          </fieldset>
          <fieldset class="tc-row">
            <legend>Accuracy goal</legend>
            <div class="tc-field">
              ${seg("acc", ACC_CHIPS.map((a) => [a, a ? `${a}%` : "Off"]), "Accuracy goal")}
              <label class="tc-num"><span class="sr-only">Accuracy percent</span><input type="number" inputmode="numeric" min="${LIMITS.acc[0]}" max="${LIMITS.acc[1]}" step="1" data-input="acc" aria-describedby="tcAccHelp"><span aria-hidden="true">%</span></label>
            </div>
            <p class="tc-help" id="tcAccHelp" data-help="acc"></p>
          </fieldset>
          <fieldset class="tc-row">
            <legend>Test screen</legend>
            <div class="tc-switches">
              ${toggle("edit", "Backspace and editing", "Off is like the RRB CBTST: you can only keep typing forward.")}
              ${toggle("marks", "Colour hints in the passage", "Green and red show right and wrong letters. Off is closer to the real exam.")}
              ${toggle("live", "Live speed and accuracy", "Off hides the meters until you finish, so you type without watching numbers.")}
              ${toggle("repeat", "Repeat the passage", "Starts the passage again if you finish before time runs out.")}
            </div>
          </fieldset>
          <fieldset class="tc-row">
            <legend>Passage</legend>
            <div class="tc-field tc-field-stack">
              <div class="tc-passage-pick" data-passage-pick>
                ${seg("level", LEVELS.map((l) => [l, l[0].toUpperCase() + l.slice(1)]), "Passage level")}
                <label class="tc-select"><span class="sr-only">Passage set</span><select data-input="set"></select></label>
              </div>
              <label class="tc-switch tc-switch-inline"><input type="checkbox" role="switch" data-flag="own"${canStore ? "" : " disabled"}><span class="tc-switch-ui" aria-hidden="true"></span><span class="tc-switch-text"><strong>Type my own text</strong><small>${canStore ? "Paste a notice, an old exam passage or anything you want to practise." : "Your browser blocks storage on this site, so your own text can't be carried to the test."}</small></span></label>
              <div class="tc-own" data-own hidden>
                <label class="sr-only" for="tcOwnText">Your practice text</label>
                <textarea id="tcOwnText" rows="6" maxlength="${MAX_TEXT}" lang="${hindi ? "hi" : "en"}" spellcheck="false" placeholder="${hindi ? "यहां अपना पैराग्राफ पेस्ट करें" : "Paste or type your paragraph here"}" aria-describedby="tcOwnHelp"></textarea>
                <p class="tc-help" id="tcOwnHelp" data-help="own"></p>
              </div>
            </div>
          </fieldset>
          ${hindi ? `<fieldset class="tc-row">
            <legend>Hindi font</legend>
            <div class="tc-field">${seg("font", [["mangal", "Mangal Unicode"], ["krutidev", "KrutiDev 010"]], "Hindi font")}</div>
            <p class="tc-help">Mangal works with the Inscript or other Unicode keyboards. KrutiDev 010 is the Remington layout and needs the font installed.</p>
          </fieldset>` : ""}
        </div>
        <aside class="tc-summary" aria-labelledby="tcSummaryTitle">
          <h3 id="tcSummaryTitle">Your test</h3>
          <div class="tc-eq" data-eq aria-live="polite"></div>
          <p class="tc-eq-sub" data-eq-sub></p>
          <dl class="tc-list" data-list></dl>
          <a class="tc-start" data-start href="app.html"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/></svg><span>Start custom test</span></a>
          <p class="tc-error" data-start-error role="alert" hidden></p>
          <p class="tc-fine">Custom tests are for practice and are not ranked. Ranked attempts use the standard passages below.</p>
          <button type="button" class="tc-reset" data-reset>Reset to free practice</button>
        </aside>
      </div>`;
    root.appendChild(body);

    const q = (sel) => body.querySelector(sel);
    const qa = (sel) => Array.from(body.querySelectorAll(sel));
    const inputs = { dur: q('[data-input="dur"]'), target: q('[data-input="target"]'), acc: q('[data-input="acc"]'), set: q('[data-input="set"]') };
    const textarea = q("#tcOwnText");
    textarea.value = ownText;

    /* ---------- rendering ---------- */
    function goalLimits() { return state.goal === "keys" ? LIMITS.keys : LIMITS.wpm; }
    function targetValue() { return state.goal === "keys" ? state.keys : state.wpm; }
    function totalKeys() { return state.goal === "keys" ? state.keys : state.wpm * 5 * state.dur; }
    function neededWpm() { return state.keys / 5 / state.dur; }

    function renderSetOptions() {
      const count = setCount(state.level);
      const opts = [`<option value="random">Random ${state.level} passage</option>`];
      for (let i = 0; i < count; i += 1) opts.push(`<option value="${i}">${state.level[0].toUpperCase() + state.level.slice(1)} passage ${i + 1}</option>`);
      inputs.set.innerHTML = opts.join("");
      inputs.set.value = String(state.set);
    }

    function setNumber(input, value) {
      if (document.activeElement !== input) input.value = String(value);
    }

    function ownStatus() {
      const text = cleanText(textarea.value);
      const letters = text.replace(/\s/g, "").length;
      const words = text ? text.split(/\s+/).filter(Boolean).length : 0;
      const hasDeva = /[ऀ-ॿ]/.test(text);
      const hasLatin = /[A-Za-z]/.test(text);
      let warn = "";
      if (text && hindi && !hasDeva) warn = "This text has no Hindi letters. Paste Unicode Hindi (Mangal) text.";
      if (text && !hindi && hasDeva && !hasLatin) warn = "This looks like Hindi text. Use the Hindi typing test for Hindi.";
      return { text, letters, words, ok: letters >= MIN_TEXT, warn };
    }

    function startProblem() {
      const bad = Object.keys(errors).filter((k) => errors[k]);
      if (bad.length) return "Fix the highlighted value first.";
      if (state.own) {
        const own = ownStatus();
        if (!own.ok) return `Add at least ${MIN_TEXT} letters of your own text, or switch off "Type my own text".`;
      }
      return "";
    }

    function buildHref(passageIndex) {
      const p = new URLSearchParams();
      p.set("preset", presetId);
      p.set("language", lang);
      p.set("difficulty", state.level);
      p.set("passage", String(passageIndex));
      p.set("custom", "1");
      const match = matchPattern(state);
      p.set("pattern", match ? match.id : "custom");
      p.set("duration", String(state.dur));
      p.set("goal", state.goal);
      p.set("target", String(targetValue()));
      p.set("acc", String(state.acc));
      p.set("edit", state.edit ? "1" : "0");
      p.set("marks", state.marks ? "1" : "0");
      p.set("live", state.live ? "1" : "0");
      p.set("repeat", state.repeat ? "1" : "0");
      if (state.own) p.set("text", "own");
      if (hindi) p.set("hindiMode", state.hindiMode);
      return `app.html?${p.toString()}`;
    }

    function passageIndex() {
      return state.set === "random" ? rolled : state.set;
    }

    function render() {
      const match = matchPattern(state);
      qa("[data-pattern]").forEach((b) => b.setAttribute("aria-checked", String(Boolean(match && b.dataset.pattern === match.id))));
      q("[data-custom-badge]").hidden = Boolean(match);
      const note = q("[data-pattern-note]");
      if (match) {
        note.innerHTML = `${esc(match.note || "")}${match.page ? ` <a href="${match.page}">Open the ${esc(match.name)} page</a>` : ""}`;
      } else {
        note.textContent = "Your own mix of settings. Pick a pattern above to go back to an exam's numbers.";
      }

      qa("[data-time]").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.time) === state.dur)));
      qa("[data-goal]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.goal === state.goal)));
      qa("[data-acc]").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.acc) === state.acc)));
      qa("[data-level]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.level === state.level)));
      qa("[data-font]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.font === state.hindiMode)));
      qa("[data-flag]").forEach((box) => { box.checked = Boolean(state[box.dataset.flag]); });

      setNumber(inputs.dur, state.dur);
      const lim = goalLimits();
      inputs.target.min = String(lim[0]);
      inputs.target.max = String(lim[1]);
      setNumber(inputs.target, targetValue());
      q("[data-target-unit]").textContent = state.goal === "keys" ? "keys" : "WPM";
      q("[data-target-label]").textContent = state.goal === "keys" ? "Target key depressions" : "Target words per minute";
      if (state.acc) setNumber(inputs.acc, state.acc); else if (document.activeElement !== inputs.acc) inputs.acc.value = "";
      inputs.acc.placeholder = "Off";

      ["dur", "target", "acc"].forEach((k) => {
        inputs[k].setAttribute("aria-invalid", errors[k] ? "true" : "false");
        inputs[k].closest(".tc-num").classList.toggle("is-invalid", Boolean(errors[k]));
      });
      q('[data-help="dur"]').textContent = errors.dur || "Any time from 1 to 180 minutes. The timer starts with your first key.";
      q('[data-help="dur"]').classList.toggle("is-error", Boolean(errors.dur));

      const keys = totalKeys();
      const targetHelp = q('[data-help="target"]');
      if (errors.target) {
        targetHelp.textContent = errors.target;
      } else if (state.goal === "keys") {
        targetHelp.textContent = `Every character, space and punctuation mark you type counts as one key. ${fmt(state.keys)} keys in ${state.dur} min means about ${fmt1(neededWpm())} WPM.`;
      } else {
        targetHelp.textContent = `One word = 5 key depressions, the rule SSC and RRB use. ${state.wpm} WPM for ${state.dur} min is ${fmt(keys)} keys.`;
      }
      targetHelp.classList.toggle("is-error", Boolean(errors.target));

      const accHelp = q('[data-help="acc"]');
      if (errors.acc) accHelp.textContent = errors.acc;
      else if (!state.acc) accHelp.textContent = "No accuracy goal. You still see your accuracy in the result.";
      else accHelp.textContent = `About ${fmt(Math.floor(keys * (100 - state.acc) / 100))} wrong characters allowed in ${fmt(keys)} keys.`;
      accHelp.classList.toggle("is-error", Boolean(errors.acc));

      q("[data-passage-pick]").hidden = state.own;
      q("[data-own]").hidden = !state.own;
      renderSetOptions();
      const ownHelp = q('[data-help="own"]');
      const own = ownStatus();
      ownHelp.textContent = own.warn
        || (own.text ? `${fmt(own.words)} words · ${fmt(own.text.length)} of ${fmt(MAX_TEXT)} characters. Extra spaces and blank lines are removed. Your text stays on this device.`
          : `Paste at least ${MIN_TEXT} letters. Your text stays on this device and is never uploaded.`);
      ownHelp.classList.toggle("is-warn", Boolean(own.warn));

      renderSummary();
    }

    function renderSummary() {
      const eq = q("[data-eq]");
      const key = (v, unit) => `<span class="tc-key"><b>${v}</b><small>${unit}</small></span>`;
      const bad = errors.dur || errors.target;
      if (bad) {
        eq.innerHTML = `<p class="tc-eq-empty">Enter a valid time and target to see your numbers.</p>`;
        q("[data-eq-sub]").textContent = "";
      } else if (state.goal === "keys") {
        eq.innerHTML = `${key(fmt(state.keys), "keys")}<span class="tc-op" aria-hidden="true">÷</span>${key(state.dur, "min")}<span class="tc-op" aria-hidden="true">=</span>${key(fmt1(neededWpm()), "WPM")}`;
        eq.setAttribute("aria-label", `${state.keys} key depressions in ${state.dur} minutes is about ${fmt1(neededWpm())} words per minute`);
        q("[data-eq-sub]").textContent = `≈ ${fmt(state.keys / state.dur * 60)} key depressions per hour`;
      } else {
        eq.innerHTML = `${key(state.wpm, "WPM")}<span class="tc-op" aria-hidden="true">×</span>${key(state.dur, "min")}<span class="tc-op" aria-hidden="true">=</span>${key(fmt(totalKeys()), "keys")}`;
        eq.setAttribute("aria-label", `${state.wpm} words per minute for ${state.dur} minutes is ${totalKeys()} key depressions`);
        q("[data-eq-sub]").textContent = `≈ ${fmt(state.wpm * 5 * 60)} key depressions per hour`;
      }

      const rules = [
        state.edit ? "Backspace on" : "Backspace off",
        state.marks ? "Colour hints on" : "No colour hints",
        state.live ? "Live meter on" : "Live meter hidden",
        state.repeat ? "Passage repeats" : "Stops at passage end"
      ];
      const passage = state.own
        ? "Your own text"
        : `${state.level[0].toUpperCase() + state.level.slice(1)} · ${state.set === "random" ? "random set" : `passage ${state.set + 1}`}`;
      const match = matchPattern(state);
      q("[data-list]").innerHTML = [
        ["Pattern", match ? match.name : "Your own settings"],
        ["Time", `${state.dur} min`],
        ["Accuracy", state.acc ? `${state.acc}% goal` : "No goal"],
        ["Screen", rules.join(" · ")],
        ["Passage", passage],
        ...(hindi ? [["Font", state.hindiMode === "krutidev" ? "KrutiDev 010" : "Mangal Unicode"]] : [])
      ].map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join("");

      const start = q("[data-start]");
      const problem = startProblem();
      start.setAttribute("aria-disabled", problem ? "true" : "false");
      start.href = buildHref(passageIndex());
      const err = q("[data-start-error]");
      if (!problem) err.hidden = true;
      else if (!err.hidden) err.textContent = problem;
    }

    let saveTimer = 0;
    function save() {
      window.clearTimeout(saveTimer);
      saveTimer = window.setTimeout(() => {
        writeJson(SETTINGS_KEY + lang, state);
        if (state.own) {
          const own = ownStatus();
          writeJson(TEXT_KEY, { language: lang, text: own.text, savedAt: Date.now() });
        }
      }, 250);
    }

    function update(patch) {
      state = validate({ ...state, ...patch });
      render();
      save();
    }

    /* ---------- events ---------- */
    body.addEventListener("click", (event) => {
      const btn = event.target.closest("button");
      if (!btn || !body.contains(btn)) return;
      if (btn.dataset.pattern) {
        const p = patternById(btn.dataset.pattern);
        if (p) { Object.keys(errors).forEach((k) => { errors[k] = ""; }); update(fromPattern(p, {})); }
      } else if (btn.dataset.time) {
        errors.dur = ""; update({ dur: Number(btn.dataset.time) });
      } else if (btn.dataset.goal) {
        if (btn.dataset.goal === state.goal) return;
        errors.target = "";
        if (btn.dataset.goal === "keys") update({ goal: "keys", keys: clamp(Math.round(state.wpm * 5 * state.dur / 50) * 50, LIMITS.keys) });
        else update({ goal: "wpm", wpm: clamp(Math.round(state.keys / 5 / state.dur), LIMITS.wpm) });
      } else if (btn.dataset.acc !== undefined) {
        errors.acc = ""; update({ acc: Number(btn.dataset.acc) });
      } else if (btn.dataset.level) {
        if (btn.dataset.level !== state.level) {
          rolled = Math.floor(Math.random() * setCount(btn.dataset.level));
          update({ level: btn.dataset.level, set: "random" });
        }
      } else if (btn.dataset.font) {
        update({ hindiMode: btn.dataset.font });
      } else if (btn.hasAttribute("data-reset")) {
        Object.keys(errors).forEach((k) => { errors[k] = ""; });
        state = defaults();
        rolled = Math.floor(Math.random() * setCount(state.level));
        render();
        save();
      }
    });

    body.addEventListener("change", (event) => {
      const t = event.target;
      if (t.dataset.flag) {
        update({ [t.dataset.flag]: t.checked });
        if (t.dataset.flag === "own" && t.checked) window.setTimeout(() => textarea.focus(), 0);
      } else if (t === inputs.set) {
        update({ set: t.value === "random" ? "random" : Number(t.value) });
      } else if (t.dataset.input) {
        commitNumber(t.dataset.input, true);
      }
    });

    function commitNumber(key, final) {
      const input = inputs[key];
      const raw = input.value.trim();
      const value = Number(raw);
      if (key === "acc" && raw === "") {
        errors.acc = "";
        update({ acc: 0 });
        return;
      }
      const lim = key === "dur" ? LIMITS.duration : key === "acc" ? LIMITS.acc : goalLimits();
      const unit = key === "dur" ? "minutes" : key === "acc" ? "%" : state.goal === "keys" ? "keys" : "WPM";
      const valid = raw !== "" && Number.isFinite(value) && Number.isInteger(value) && value >= lim[0] && value <= lim[1];
      if (!valid) {
        if (final && raw !== "" && Number.isFinite(value)) {
          // Out of range or a decimal: snap to the nearest allowed whole number.
          errors[key] = "";
          const fixed = clamp(Math.round(value), lim);
          input.value = String(fixed);
          applyNumber(key, fixed);
          return;
        }
        errors[key] = `Enter a whole number from ${fmt(lim[0])} to ${fmt(lim[1])} ${unit}.`;
        // While the student is still typing (e.g. "1" on the way to "15") only block Start; show the message on blur.
        if (final) render(); else renderSummary();
        return;
      }
      errors[key] = "";
      applyNumber(key, value);
    }

    function applyNumber(key, value) {
      if (key === "dur") update({ dur: value });
      else if (key === "acc") update({ acc: value });
      else update(state.goal === "keys" ? { keys: value } : { wpm: value });
    }

    Object.keys(inputs).forEach((key) => {
      if (key === "set") return;
      inputs[key].addEventListener("input", () => commitNumber(key, false));
      inputs[key].addEventListener("blur", () => { if (errors[key]) render(); else setNumberAfterBlur(key); });
    });
    function setNumberAfterBlur(key) {
      const v = key === "dur" ? state.dur : key === "acc" ? state.acc : targetValue();
      inputs[key].value = key === "acc" && !v ? "" : String(v);
    }

    textarea.addEventListener("input", () => { render(); save(); });
    textarea.addEventListener("blur", () => {
      const cleaned = cleanText(textarea.value);
      if (cleaned !== textarea.value) textarea.value = cleaned;
      render();
    });

    const start = q("[data-start]");
    start.addEventListener("click", (event) => {
      const problem = startProblem();
      if (problem) {
        // Stop here: the site-wide page-transition handler in script.js navigates any link click it sees.
        event.preventDefault();
        event.stopPropagation();
        const err = q("[data-start-error]");
        err.textContent = problem;
        err.hidden = false;
        const firstBad = body.querySelector('[aria-invalid="true"]') || (state.own ? textarea : null);
        firstBad?.focus();
        return;
      }
      if (state.set === "random") rolled = Math.floor(Math.random() * setCount(state.level));
      window.clearTimeout(saveTimer);
      writeJson(SETTINGS_KEY + lang, state);
      if (state.own && !writeJson(TEXT_KEY, { language: lang, text: ownStatus().text, savedAt: Date.now() })) {
        event.preventDefault();
        event.stopPropagation();
        const err = q("[data-start-error]");
        err.textContent = "Your text could not be saved on this device. Switch off \"Type my own text\" to continue.";
        err.hidden = false;
        return;
      }
      start.href = buildHref(passageIndex());
    });

    // Coming back with the browser's back button restores the page from cache; pick a fresh random set.
    window.addEventListener("pageshow", (event) => {
      if (event.persisted) { rolled = Math.floor(Math.random() * setCount(state.level)); render(); }
    });

    render();

    // typing-exam-page.js reorders sections; keep this builder right below the page heading.
    const hero = document.querySelector(".gju-typing-hero-refined");
    if (hero && hero.nextElementSibling !== root) hero.insertAdjacentElement("afterend", root);
    if (window.location.hash === "#customizeTest") window.requestAnimationFrame(() => root.scrollIntoView({ block: "start" }));
  }

  window.GJUTypingCustomizer = { cleanText };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
