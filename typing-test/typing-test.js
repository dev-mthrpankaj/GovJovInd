(function () {
  "use strict";

  const config = window.GJU_TYPING_CONFIG;
  const passages = window.GJU_TYPING_PASSAGES || {};
  const storage = window.GJUTypingStorage;
  if (!config) return;

  const app = document.getElementById("typingTestApp");
  if (!app) return;

  const state = {
    status: "idle",
    preset: null,
    language: "english",
    difficulty: "medium",
    durationMinutes: 10,
    targetWPM: 35,
    targetAccuracy: 95,
    passage: "",
    passageIndex: null,
    hindiInputMode: "mangal",
    startedAt: null,
    completedTyped: "",
    completedReference: "",
    passageRounds: 0,
    finishedAt: 0,
    typed: "",
    composing: false,
    lastResult: null,
    custom: null,
    targetKeys: null,
    ownPassage: "",
    customNotice: ""
  };

  const dom = {};
  let attemptFontSize = 22;
  let passageScrollFrame = 0;
  let lastPassageLineTop = 0;
  let renderedPassage = null;
  let renderedUnits = [];
  let passageNodes = [];
  const unitCache = new Map();
  const textSegmenter = window.Intl && typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;
  const routeParams = new URLSearchParams(window.location.search);
  const routePresetId = routeParams.get("preset") || app.dataset.presetId || config.defaultPresetId;
  const customRoute = parseCustomRoute();
  const OWN_TEXT_KEY = "gjuTypingOwnText.v1";

  // Settings from the custom test builder (typing-customizer.js). Only used with general practice presets.
  function parseCustomRoute() {
    if (routeParams.get("custom") !== "1") return null;
    const num = (key, min, max) => {
      const raw = routeParams.get(key);
      const value = Number(raw);
      return raw !== null && raw !== "" && Number.isFinite(value) && value >= min && value <= max ? Math.round(value) : null;
    };
    const flag = (key, fallback) => {
      const value = routeParams.get(key);
      return value === "1" ? true : value === "0" ? false : fallback;
    };
    const goal = routeParams.get("goal") === "keys" ? "keys" : "wpm";
    return {
      pattern: String(routeParams.get("pattern") || "custom").replace(/[^a-z0-9-]/g, "").slice(0, 40) || "custom",
      goal,
      target: goal === "keys" ? num("target", 50, 100000) : num("target", 1, 300),
      acc: num("acc", 0, 100),
      edit: flag("edit", true),
      marks: flag("marks", true),
      live: flag("live", true),
      repeat: flag("repeat", false),
      own: routeParams.get("text") === "own"
    };
  }

  function readOwnText(language) {
    try {
      const saved = JSON.parse(window.localStorage?.getItem(OWN_TEXT_KEY) || "null");
      if (!saved || saved.language !== language || typeof saved.text !== "string") return "";
      const text = saved.text.normalize("NFC").replace(/\r\n?/g, "\n").trim().slice(0, 10000);
      return text.replace(/\s/g, "").length >= 20 ? text : "";
    } catch (error) {
      return "";
    }
  }

  function isEditingLocked() {
    return state.custom ? state.custom.edit === false : state.preset?.editingAllowed === false;
  }

  function isRepeatOn() {
    return state.custom ? state.custom.repeat === true : Boolean(state.preset?.repeatPassage);
  }

  function editingLockedMessage(suffix) {
    return state.custom
      ? `Backspace is off in this custom test. ${suffix}`
      : `Editing is disabled in this CBTST practice. ${suffix}`;
  }

  function customPatternName() {
    const id = state.custom?.pattern;
    if (!id || id === "custom" || id === "free") return "";
    const preset = (config.presets || []).find((item) => item.id === id);
    return preset ? preset.shortName || preset.name : "";
  }

  function trackTypingEvent(name, params = {}) {
    window.GJU_ANALYTICS?.track(name, {
      tool_type: "typing_test",
      preset_id: state.preset?.id || routePresetId || "general",
      exam_name: state.preset?.name || "Typing Test",
      language: state.language,
      difficulty: state.difficulty,
      custom_test: state.custom ? 1 : 0,
      ...params
    });
  }

  function init() {
    cacheDom();
    buildPresetOptions();
    bindEvents();
    selectPreset(routePresetId);
    renderStats();
    setStatus("ready");
    render();
    syncAttemptFontSize();
    const syncViewport = () => {
      app.style.setProperty("--typing-viewport", `${window.visualViewport?.height || window.innerHeight}px`);
    };
    syncViewport();
    window.visualViewport?.addEventListener("resize", syncViewport);
    window.addEventListener("resize", syncViewport);
    focusTypingInput(false);
  }

  function cacheDom() {
    [
      "presetSelect", "languageSelect", "difficultySelect", "durationSelect",
      "customDurationField", "customDuration", "targetWPM", "targetAccuracy",
      "modeLabel", "examLabel", "languageLabel", "timerText", "liveWPM",
      "liveAccuracy", "targetWPMText", "targetAccuracyText", "passageText",
      "typingInput", "progressBar", "progressText", "startButton", "submitButton",
      "cancelButton", "restartButton", "resultPanel", "resultGrid", "resultStatus",
      "disclaimerText", "storageText", "historyList", "totalTests", "bestWPM",
      "bestAccuracy", "keyboardNote", "statusText", "liveWords", "fontDecrease",
      "fontIncrease", "fontSizeValue", "fullscreenSwitch", "hindiModeField",
      "hindiInputMode", "attemptInfo", "practiceHint", "speedGoal", "speedGoalText",
      "accuracyGoal", "accuracyGoalText", "coachText", "resultAdvice", "retryResult",
      "rulesSources", "rulesVerified", "reviewPanel", "reviewForm", "reviewCount",
      "reviewMistakes", "reviewHalfMistakes", "reviewCountLabel", "reviewMistakesLabel",
      "reviewHalfField", "reviewOutput", "reviewNote"
    ].forEach((id) => {
      dom[id] = document.getElementById(id);
    });
  }

  function bindEvents() {
    dom.presetSelect?.addEventListener("change", () => selectPreset(dom.presetSelect.value));
    dom.languageSelect?.addEventListener("change", () => {
      state.language = dom.languageSelect.value;
      state.targetWPM = getTargetWPMForLanguage(state.preset, state.language);
      if (dom.targetWPM) dom.targetWPM.value = state.targetWPM;
      updateHindiInputModeVisibility();
      prepareTest();
      render();
    });
    dom.difficultySelect?.addEventListener("change", () => {
      state.difficulty = dom.difficultySelect.value;
      prepareTest();
      render();
    });
    dom.durationSelect?.addEventListener("change", syncDurationFromControls);
    dom.customDuration?.addEventListener("input", syncDurationFromControls);
    dom.targetWPM?.addEventListener("input", syncTargetsFromControls);
    dom.targetAccuracy?.addEventListener("input", syncTargetsFromControls);
    dom.startButton?.addEventListener("click", startTest);
    dom.submitButton?.addEventListener("click", submitAttempt);
    dom.cancelButton?.addEventListener("click", cancelAttempt);
    dom.reviewForm?.addEventListener("submit", reviewResult);
    dom.restartButton?.addEventListener("click", restartTest);
    dom.retryResult?.addEventListener("click", restartTest);
    dom.fontDecrease?.addEventListener("click", () => updateAttemptFontSize(-1));
    dom.fontIncrease?.addEventListener("click", () => updateAttemptFontSize(1));
    dom.fullscreenSwitch?.addEventListener("change", toggleFullscreen);
    dom.hindiInputMode?.addEventListener("change", () => {
      state.hindiInputMode = dom.hindiInputMode.value === "krutidev" ? "krutidev" : "mangal";
      try {
        window.localStorage?.setItem("gjuTypingHindiInputMode", state.hindiInputMode);
      } catch (error) { /* private mode */ }
      prepareForChangedSetting(false);
    });
    dom.typingInput?.addEventListener("paste", (event) => {
      event.preventDefault();
      showStatus("Pasting is disabled for clean typing metrics.");
    });
    dom.typingInput?.addEventListener("drop", (event) => event.preventDefault());
    dom.typingInput?.addEventListener("copy", (event) => event.preventDefault());
    dom.typingInput?.addEventListener("compositionstart", () => { state.composing = true; });
    dom.typingInput?.addEventListener("compositionend", () => {
      state.composing = false;
      handleTypingInput();
    });
    dom.typingInput?.addEventListener("input", handleTypingInput);
    dom.typingInput?.addEventListener("beforeinput", (event) => {
      if (state.status === "finished") { event.preventDefault(); return; }
      if (state.status === "running" && getRemainingSeconds() <= 0) {
        event.preventDefault(); finishTest(); return;
      }
      if (/insertFromPaste|insertFromDrop/.test(event.inputType || "")) {
        event.preventDefault(); return;
      }
      if (isEditingLocked() && !state.composing) {
        const input = dom.typingInput;
        if (/delete|history|Replacement/.test(event.inputType || "")
          || input.selectionStart !== input.value.length || input.selectionEnd !== input.value.length) {
          event.preventDefault();
          input.setSelectionRange(input.value.length, input.value.length);
          showStatus(editingLockedMessage("Continue at the end or restart."));
        }
      }
    });

    window.addEventListener("beforeunload", (event) => {
      if (state.status !== "running") return;
      event.preventDefault();
      event.returnValue = "";
    });
    document.addEventListener("fullscreenchange", () => {
      if (dom.fullscreenSwitch) dom.fullscreenSwitch.checked = Boolean(document.fullscreenElement);
    });

    window.setInterval(tick, 180);
  }

  function buildPresetOptions() {
    if (!dom.presetSelect) return;
    dom.presetSelect.innerHTML = config.presets.map((preset) => {
      return `<option value="${escapeHtml(preset.id)}">${escapeHtml(preset.name)}</option>`;
    }).join("");
  }

  function selectPreset(presetId) {
    const preset = config.getPreset(presetId);
    state.preset = preset;
    state.language = preset.defaultLanguage || preset.languages[0] || "english";
    state.difficulty = preset.difficulty || "medium";
    const routeLanguage = routeParams.get("language");
    const routeDifficulty = routeParams.get("difficulty");
    const routePassage = Number(routeParams.get("passage"));
    const routeDuration = Number(routeParams.get("duration"));
    const routeHindiMode = routeParams.get("hindiMode");
    if (routeLanguage && preset.languages.includes(routeLanguage)) state.language = routeLanguage;
    if (routeDifficulty && config.difficulties.includes(routeDifficulty)) state.difficulty = routeDifficulty;
    state.hindiInputMode = getPreferredHindiInputMode(routeHindiMode);
    state.passageIndex = Number.isFinite(routePassage) ? routePassage : null;
    state.durationMinutes = Number(preset.duration) || 10;
    if (Number.isFinite(routeDuration) && routeDuration >= 1 && routeDuration <= 180) {
      state.durationMinutes = routeDuration;
    }
    state.targetWPM = getTargetWPMForLanguage(preset, state.language);
    state.targetAccuracy = preset.targetAccuracy == null ? null : Number(preset.targetAccuracy);
    applyCustomRoute(preset);
    state.typed = "";
    state.lastResult = null;
    if (dom.presetSelect) dom.presetSelect.value = preset.id;
    renderControlsForPreset();
    prepareTest();
    setStatus("ready");
    render();
  }

  function applyCustomRoute(preset) {
    state.custom = null;
    state.targetKeys = null;
    state.ownPassage = "";
    state.customNotice = "";
    app.classList?.remove("is-custom", "is-blind", "is-live-hidden");
    if (app.dataset) delete app.dataset.custom;
    if (!customRoute || (preset.evaluationType || "general") !== "general") return;
    state.custom = { ...customRoute, ownText: false };
    if (customRoute.goal === "keys") {
      state.targetWPM = null;
      state.targetKeys = customRoute.target ?? 2000;
    } else if (customRoute.target != null) {
      state.targetWPM = customRoute.target;
    }
    if (customRoute.acc != null) state.targetAccuracy = customRoute.acc === 0 ? null : Math.max(1, customRoute.acc);
    if (customRoute.own) {
      const text = readOwnText(state.language);
      if (text) {
        state.ownPassage = text;
        state.custom.ownText = true;
      } else {
        state.customNotice = "Your own text was not found on this device, so a standard passage is loaded.";
      }
    }
    app.dataset.custom = "1";
    app.classList?.add("is-custom");
    app.classList?.toggle("is-blind", !state.custom.marks);
    app.classList?.toggle("is-live-hidden", !state.custom.live);
  }

  function renderControlsForPreset() {
    const preset = state.preset;
    if (!preset) return;
    if (dom.languageSelect) {
      dom.languageSelect.innerHTML = preset.languages.map((language) => {
        return `<option value="${escapeHtml(language)}">${label(language)}</option>`;
      }).join("");
      dom.languageSelect.value = state.language;
    }
    if (dom.difficultySelect) {
      dom.difficultySelect.innerHTML = config.difficulties.map((difficulty) => {
        return `<option value="${escapeHtml(difficulty)}">${label(difficulty)}</option>`;
      }).join("");
      dom.difficultySelect.value = state.difficulty;
    }
    if (dom.durationSelect) {
      const options = config.durations.map((duration) => {
        return `<option value="${duration}">${duration} minute${duration === 1 ? "" : "s"}</option>`;
      }).join("");
      dom.durationSelect.innerHTML = `${options}<option value="custom">Custom</option>`;
      dom.durationSelect.value = config.durations.includes(state.durationMinutes) ? String(state.durationMinutes) : "custom";
    }
    if (dom.customDuration) dom.customDuration.value = state.durationMinutes;
    if (dom.targetWPM) dom.targetWPM.value = state.targetWPM;
    if (dom.targetAccuracy) dom.targetAccuracy.value = state.targetAccuracy;
    if (dom.hindiInputMode) dom.hindiInputMode.value = state.hindiInputMode;
    updateCustomDurationVisibility();
    updateHindiInputModeVisibility();
  }

  function getPreferredHindiInputMode(routeHindiMode) {
    if (state.preset?.allowedHindiModes?.length === 1) return state.preset.allowedHindiModes[0];
    if (routeHindiMode === "krutidev" || routeHindiMode === "mangal") return routeHindiMode;
    try {
      const saved = window.localStorage?.getItem("gjuTypingHindiInputMode");
      if (saved === "krutidev" || saved === "mangal") return saved;
    } catch (error) {
      return "mangal";
    }
    return "mangal";
  }

  function getTargetWPMForLanguage(preset, language) {
    if (preset?.targetWPM === null) return null;
    const languageTarget = preset?.targetWPMByLanguage?.[language];
    return Number(languageTarget || preset?.targetWPM) || 30;
  }

  function syncDurationFromControls() {
    const selected = dom.durationSelect?.value || String(state.durationMinutes);
    if (selected === "custom") {
      state.durationMinutes = clamp(Number(dom.customDuration?.value) || 1, 1, 180);
    } else {
      state.durationMinutes = Number(selected) || 10;
      if (dom.customDuration) dom.customDuration.value = state.durationMinutes;
    }
    updateCustomDurationVisibility();
    prepareForChangedSetting();
  }

  function syncTargetsFromControls() {
    state.targetWPM = clamp(Number(dom.targetWPM?.value) || 1, 1, 300);
    state.targetAccuracy = clamp(Number(dom.targetAccuracy?.value) || 1, 1, 100);
    prepareForChangedSetting(false);
  }

  function updateCustomDurationVisibility() {
    if (!dom.customDurationField || !dom.durationSelect) return;
    dom.customDurationField.hidden = dom.durationSelect.value !== "custom";
  }

  function updateHindiInputModeVisibility() {
    if (!dom.hindiModeField) return;
    dom.hindiModeField.hidden = state.language !== "hindi";
  }

  function prepareForChangedSetting(renewPassage = true) {
    if (state.status === "running") return;
    if (renewPassage) prepareTest();
    setStatus("ready");
    render();
  }

  function prepareTest() {
    state.passage = choosePassage(state.preset, state.language, state.difficulty);
    state.typed = "";
    state.startedAt = null;
    state.completedTyped = "";
    state.completedReference = "";
    state.passageRounds = 0;
    state.composing = false;
    state.finishedAt = 0;
    state.lastResult = null;
    lastPassageLineTop = 0;
    if (dom.typingInput) {
      dom.typingInput.value = "";
      dom.typingInput.disabled = false;
      dom.typingInput.placeholder = getTypingPlaceholder();
    }
  }

  function choosePassage(preset, language, difficulty) {
    if (state.ownPassage) return state.ownPassage;
    const category = preset?.passageCategory || preset?.category || "general";
    const exam = preset?.passageExam || "general";
    const pool = passages?.[language]?.[category]?.[exam]?.[difficulty]
      || passages?.[language]?.[category]?.[exam]?.medium
      || passages?.[language]?.general?.general?.[difficulty]
      || passages?.[language]?.general?.general?.medium
      || [];
    if (!pool.length) return "Practice typing with care. No passage is configured for this selection yet.";
    if (Number.isFinite(state.passageIndex)) {
      return pool[Math.abs(state.passageIndex) % pool.length];
    }
    const seed = `${preset?.id || "general"}-${language}-${difficulty}`;
    const index = Math.abs(hash(seed)) % pool.length;
    return pool[index];
  }

  function startTest() {
    if (state.status === "finished") restartTest();
    if (state.status === "idle") setStatus("ready");
    focusTypingInput(true);
  }

  function startClock() {
    if (state.status === "running") return;
    if (state.status !== "ready") return;
    state.startedAt = performance.now();
    state.finishedAt = 0;
    setStatus("running");
    trackTypingEvent("typing_test_started", {
      duration_minutes: state.durationMinutes,
      target_wpm: state.targetWPM,
      target_accuracy: state.targetAccuracy,
      passage_index: Number.isFinite(state.passageIndex) ? state.passageIndex : -1
    });
    render();
  }

  function restartTest() {
    if (state.status === "running" && (state.typed || state.completedTyped)
      && !window.confirm("Restart this passage? Your current attempt will be cleared.")) return;
    prepareTest();
    setStatus("ready");
    render();
    app.scrollIntoView?.({ block: "start", behavior: "auto" });
    focusTypingInput(true);
  }

  function cancelAttempt() {
    if (state.status === "running"
      && !window.confirm("Leave this test? Your current attempt will not be saved.")) return;
    if (window.history.length > 1) {
      window.history.back();
      return;
    }
    window.location.href = "index.html";
  }

  function submitAttempt() {
    const typedValue = state.completedTyped + state.typed;
    if (!typedValue.trim()) {
      showStatus("Type at least one character before submitting.");
      focusTypingInput(true);
      return;
    }
    finishTest();
  }

  function handleTypingInput() {
    if (state.status === "finished") return;
    if (state.status === "running" && getRemainingSeconds() <= 0) {
      if (dom.typingInput) dom.typingInput.value = state.typed;
      finishTest(); return;
    }
    if (state.composing) return;
    const nextTyped = dom.typingInput?.value || "";
    if (isEditingLocked() && !nextTyped.startsWith(state.typed)) {
      dom.typingInput.value = state.typed;
      dom.typingInput.setSelectionRange?.(state.typed.length, state.typed.length);
      showStatus(editingLockedMessage("Continue typing or restart."));
      return;
    }
    if (state.status === "ready" && nextTyped) startClock();
    state.typed = nextTyped;
    if (splitTextUnits(getScoredTypedText()).length >= splitTextUnits(state.passage).length) {
      if (isRepeatOn()) {
        state.completedTyped += getScoredTypedText() + "\n";
        const extraUnits = Math.max(0, splitTextUnits(getScoredTypedText()).length - splitTextUnits(state.passage).length);
        state.completedReference += state.passage + "\u0000".repeat(extraUnits) + "\n";
        state.passageRounds += 1;
        state.typed = "";
        dom.typingInput.value = "";
        if (dom.passageText) dom.passageText.scrollTop = 0;
      } else finishTest();
    }
    render();
  }

  function tick() {
    if (state.status !== "running") return;
    if (getRemainingSeconds() <= 0) {
      finishTest();
      return;
    }
    renderLiveMetrics();
  }

  function finishTest() {
    if (state.status === "finished") return;
    state.finishedAt = performance.now();
    state.composing = false;
    if (dom.typingInput) dom.typingInput.value = state.typed;
    const result = calculateResult();
    state.lastResult = result;
    storage?.saveResult(result);
    trackTypingEvent("typing_test_completed", {
      duration_minutes: result.durationMinutes,
      time_taken_seconds: result.timeTakenSeconds,
      net_wpm: result.netWPM,
      gross_wpm: result.grossWPM,
      accuracy: result.accuracy,
      errors: result.errors,
      total_typed_characters: result.totalTypedCharacters,
      target_achieved: result.targetAchieved
    });
    if (dom.typingInput) dom.typingInput.disabled = true;
    setStatus("finished");
    render();
    renderStats();
    dom.resultPanel?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function setStatus(nextStatus) {
    state.status = nextStatus;
    app.dataset.state = nextStatus;
  }

  function getElapsedMs() {
    if (state.startedAt == null) return 0;
    const end = state.finishedAt || performance.now();
    return Math.max(0, Math.min(state.durationMinutes * 60000, end - state.startedAt));
  }

  function getElapsedMinutes() {
    return Math.max(getElapsedMs() / 60000, 1 / 60000);
  }

  function getRemainingSeconds() {
    const total = state.durationMinutes * 60;
    return Math.max(0, total - getElapsedMs() / 1000);
  }

  function calculateResult() {
    const typed = state.completedTyped + getScoredTypedText();
    const reference = state.completedReference + (state.passage || "");
    const typedUnits = splitTextUnits(typed);
    const referenceUnits = splitTextUnits(reference);
    const elapsedMinutes = Math.min(state.durationMinutes, Math.max(getElapsedMinutes(), typed ? 1 / 60 : 1 / 60000));
    const typedChars = typedUnits.length - state.passageRounds;
    let correctChars = 0;
    let incorrectChars = 0;

    for (let index = 0; index < typedUnits.length; index += 1) {
      if (typedUnits[index] === referenceUnits[index]) correctChars += 1;
      else incorrectChars += 1;
    }

    correctChars = Math.max(0, correctChars - state.passageRounds);
    const targetWords = reference.trim().split(/\s+/).filter(Boolean);
    const typedWords = typed.trim().split(/\s+/).filter(Boolean);
    let correctWords = 0;
    let incorrectWords = 0;
    typedWords.forEach((word, index) => {
      if (word === targetWords[index]) correctWords += 1;
      else incorrectWords += 1;
    });

    const keyDepressions = Math.max(0, Array.from(typed).length - state.passageRounds);
    const keysPerHour = typedChars ? keyDepressions / elapsedMinutes * 60 : 0;
    const grossWPM = typedChars / 5 / elapsedMinutes;
    const errors = incorrectChars;
    const netWPM = Math.max(0, (typedChars / 5 - errors / 5) / elapsedMinutes);
    const accuracy = typedChars ? correctChars / typedChars * 100 : 0;
    const speedPass = state.targetKeys != null
      ? keyDepressions >= state.targetKeys
      : state.targetWPM != null && netWPM >= state.targetWPM;
    const accuracyPass = state.targetAccuracy == null || accuracy >= state.targetAccuracy;

    const result = {
      id: `${Date.now()}-${Math.round(netWPM * 10)}`,
      presetId: state.preset?.id || "general",
      exam: state.custom
        ? `Custom ${label(state.language)} test${customPatternName() ? ` (${customPatternName()} pattern)` : ""}`
        : state.preset?.name || "Typing Test",
      mode: state.preset?.mode || "practice",
      language: state.language,
      difficulty: state.difficulty,
      durationMinutes: state.durationMinutes,
      timeTakenSeconds: typedChars ? Math.max(1, Math.round(elapsedMinutes * 60)) : 0,
      grossWPM: round(grossWPM),
      netWPM: round(netWPM),
      accuracy: round(accuracy),
      correctCharacters: correctChars,
      incorrectCharacters: incorrectChars,
      totalTypedCharacters: typedChars,
      correctWords,
      incorrectWords,
      errors,
      targetWPM: state.targetWPM,
      targetAccuracy: state.targetAccuracy,
      speedPass,
      accuracyPass,
      targetAchieved: speedPass && accuracyPass,
      completedAt: new Date().toISOString(),
      passageRounds: state.passageRounds,
      keyDepressions,
      keysPerHour: Math.round(keysPerHour),
      targetKeys: state.targetKeys,
      ...(state.custom ? {
        custom: {
          pattern: state.custom.pattern,
          goal: state.custom.goal,
          edit: state.custom.edit,
          marks: state.custom.marks,
          live: state.custom.live,
          repeat: state.custom.repeat,
          ownText: state.custom.ownText
        },
        customQuery: customQueryString()
      } : {})
    };

    const isFinal = state.finishedAt > 0 || state.status === "finished";
    const evaluatorsApi = window.GJUTypingEvaluators;

    return evaluatorsApi
      ? evaluatorsApi.assess(result, {
          preset: state.preset,
          typed,
          reference,
          complete: getElapsedMs() >= state.durationMinutes * 60000,
          final: isFinal
        })
      : state.preset?.practiceOnly === false
        ? {
            ...result,
            targetAchieved: false,
            assessmentLabel: "RULE EVALUATOR UNAVAILABLE",
            assessmentNote: "Practice feedback only; exam evaluation could not load."
          }
        : result;
  }

  function customQueryString() {
    const params = new URLSearchParams(window.location.search);
    params.delete("challengeWpm");
    params.delete("challengeAccuracy");
    return params.toString();
  }

  function render() {
    renderLiveMetrics();
    renderPassage();
    renderMeta();
    renderResult();
    renderButtonState();
  }

  function renderLiveMetrics() {
    const preview = calculateResult();
    setText(dom.timerText, formatClock(getRemainingSeconds()));
    setText(dom.liveWPM, preview.netWPM.toFixed(1));
    setText(dom.liveAccuracy, `${preview.accuracy.toFixed(1)}%`);
    const isDest = preview.evaluationType === "ssc-dest";
    const isKeysGoal = !isDest && state.targetKeys != null;
    const hideLive = state.custom?.live === false && state.status !== "finished";
    const isExam = state.preset?.practiceOnly === false;
    metricLabel(dom.liveAccuracy, isExam ? "Character Accuracy" : "Accuracy");
    metricLabel(dom.liveWPM, isExam ? "Practice WPM" : "Net WPM");
    metricLabel(dom.liveWords, isDest || isKeysGoal ? "Output Keys" : "Typed Words");
    metricLabel(dom.targetWPMText, isDest || isKeysGoal ? "Target Keys" : "Target WPM");
    metricLabel(dom.targetAccuracyText, state.custom ? "Accuracy Goal" : state.targetAccuracy == null ? "Scoring" : isExam ? "Notified Accuracy" : "Practice Accuracy");
    setText(dom.targetWPMText, isDest ? String(preview.targetKeyDepressions) : isKeysGoal ? state.targetKeys.toLocaleString("en-IN") : String(state.targetWPM));
    setText(dom.targetAccuracyText, state.targetAccuracy == null ? (state.custom ? "Off" : "See rules") : `${state.targetAccuracy}%`);
    if (hideLive) {
      setText(dom.liveWPM, "Hidden");
      setText(dom.liveAccuracy, "Hidden");
    }
    dom.liveWPM?.classList.toggle("is-hidden-metric", hideLive);
    dom.liveAccuracy?.classList.toggle("is-hidden-metric", hideLive);
    const scoredTyped = state.completedTyped + getScoredTypedText();
    const typedLength = splitTextUnits(scoredTyped).length;
    const typedWords = scoredTyped.trim().split(/\s+/).filter(Boolean).length;
    const passageLength = splitTextUnits(state.passage || "").length;
    const keyProgress = isKeysGoal ? Math.min(100, preview.keyDepressions / state.targetKeys * 100) : 0;
    const progress = isDest ? preview.progress : isKeysGoal ? keyProgress : passageLength ? Math.min(100, (splitTextUnits(getScoredTypedText()).length / passageLength) * 100) : 0;
    if (dom.progressBar) dom.progressBar.style.width = `${progress}%`;
    setText(dom.progressText, `${Math.round(progress)}% ${isDest || isKeysGoal ? "of key target" : "of passage"}${state.passageRounds ? ` · round ${state.passageRounds + 1}` : ""}`);
    setText(dom.liveWords, isDest || isKeysGoal ? Number(preview.keyDepressions || 0).toLocaleString("en-IN") : String(typedWords));
    const speedProgress = Math.min(100, preview.netWPM / (state.targetWPM || Infinity) * 100);
    const accuracyProgress = Math.min(100, preview.accuracy / (state.targetAccuracy || 100) * 100);
    if (dom.speedGoal) dom.speedGoal.value = speedProgress;
    if (dom.accuracyGoal) dom.accuracyGoal.value = accuracyProgress;
    setText(dom.speedGoalText, `${Math.round(speedProgress)}%`);
    setText(dom.accuracyGoalText, `${Math.round(accuracyProgress)}%`);
    app.classList.toggle("is-time-low", state.status === "running" && getRemainingSeconds() <= 60);
    setText(dom.coachText, hideLive ? "Live speed and accuracy are hidden for this test. You'll see them in the result."
      : state.custom && !state.custom.marks && !isExam ? "Colour hints are off, like the real exam. Check your mistakes in the result."
      : isKeysGoal ? `Aim for ${state.targetKeys.toLocaleString("en-IN")} keys with steady accuracy.`
      : isExam ? (isDest ? "Build accurate output toward 2,000 keys. Volume alone is not an official pass." : "Live WPM and accuracy are practice feedback. See Rules & sources for exam evaluation.") : !typedLength ? "Build a steady rhythm, one word at a time."
      : !preview.accuracyPass ? "Slow down slightly. Check the highlighted mismatches before building speed."
      : !preview.speedPass ? "Your accuracy is on target. Build speed with a steady rhythm."
      : "Both targets reached so far. Keep your rhythm through the rest of the test.");
  }

  function renderPassage() {
    if (!dom.passageText) return;
    const typed = splitTextUnits(getScoredTypedText());
    const reference = splitTextUnits(state.passage || "");
    if (renderedPassage !== state.passage) {
      dom.passageText.innerHTML = reference.map((char) => char.includes("\n")
        ? '<span class="gju-typing-char gju-typing-line-break"><span class="gju-typing-enter-marker">Enter</span></span><br>'
        : `<span class="gju-typing-char">${escapeHtml(char)}</span>`).join("");
      passageNodes = Array.from(dom.passageText.querySelectorAll(".gju-typing-char"));
      renderedPassage = state.passage;
      renderedUnits = [];
    }
    let firstChanged = 0;
    while (firstChanged < typed.length && firstChanged < renderedUnits.length
      && typed[firstChanged] === renderedUnits[firstChanged]) firstChanged += 1;
    const lastChanged = Math.min(reference.length - 1, Math.max(typed.length, renderedUnits.length));
    for (let index = firstChanged; index <= lastChanged; index += 1) {
      const char = reference[index];
      let className = "gju-typing-char";
      if (index < typed.length) className += typed[index] === char ? " is-correct" : " is-incorrect";
      else if (index === typed.length) className += " is-current";
      if (char.includes("\n")) className += " gju-typing-line-break";
      passageNodes[index].className = className;
    }
    renderedUnits = typed;
    keepCurrentPassageLineVisible();
  }

  function keepCurrentPassageLineVisible() {
    if (!dom.passageText || state.status === "finished") return;
    if (passageScrollFrame) window.cancelAnimationFrame(passageScrollFrame);
    passageScrollFrame = window.requestAnimationFrame(() => {
      passageScrollFrame = 0;
      const current = dom.passageText.querySelector(".gju-typing-char.is-current");
      if (!current) return;
      const panel = dom.passageText;
      const bounds = panel.getBoundingClientRect();
      const cursor = current.getBoundingClientRect();
      const top = bounds.top + panel.clientTop + 8;
      const bottom = bounds.top + panel.clientTop + panel.clientHeight - 8;
      if (cursor.top < top) {
        panel.scrollTop = Math.max(0, panel.scrollTop + cursor.top - top);
      } else if (cursor.bottom > bottom) {
        panel.scrollTop += cursor.bottom - bottom;
      }
    });
  }

  function renderMeta() {
    const preset = state.preset;
    if (app) app.dataset.language = state.language || "english";
    if (app) app.dataset.hindiInputMode = state.hindiInputMode || "mangal";
    updateHindiInputModeVisibility();
    if (dom.hindiInputMode) dom.hindiInputMode.value = state.hindiInputMode;
    if (dom.typingInput) dom.typingInput.placeholder = getTypingPlaceholder();
    setText(dom.modeLabel, state.custom ? "Custom" : label(preset?.mode || "practice"));
    const badge = app.querySelector?.(".workspace-badge");
    if (badge) badge.textContent = state.custom ? "Custom test" : "Practice workspace";
    const legend = app.querySelector?.(".workspace-legend");
    if (legend) legend.textContent = state.custom && !state.custom.marks
      ? "Colour hints off · exam-like"
      : "Underline = current character · Red = mismatch";
    setText(dom.examLabel, state.custom ? `Custom ${label(state.language)} test${customPatternName() ? ` · ${customPatternName()} pattern` : ""}` : preset?.name || "Typing Test");
    setText(dom.languageLabel, state.language === "hindi" ? `Hindi (${getHindiInputModeLabel()})` : label(state.language));
    setText(dom.disclaimerText, state.custom ? customRulesText() : preset?.officialRuleNote || preset?.disclaimer || "Practice settings only.");
    setText(dom.rulesVerified, state.custom ? "Custom tests are practice only and are not ranked. Exam patterns copy the time and targets from our exam pages; always check your official notice." : preset?.lastVerified ? `Sources checked: ${preset.lastVerified}. Applies to the recruitment cycle named above.` : preset?.sourceStatus || "Personal practice benchmarks; no official qualification claimed.");
    if (dom.rulesSources) {
      const sources = [preset?.officialSource, ...(preset?.additionalSources || [])].filter(Boolean);
      dom.rulesSources.innerHTML = sources.map((url, index) => `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${index ? "Additional official source" : "Official source"}</a>`).join(" · ");
    }
    setText(dom.keyboardNote, getKeyboardNote(preset, state.language));
    setText(dom.storageText, storage?.isPersistent ? "Completed results are saved on this device. Unfinished attempts are not saved." : "Results cannot be saved on this device. Keep this tab open to review your result.");
    setText(dom.statusText, state.customNotice && state.status === "ready" ? state.customNotice : label(state.status));
    setText(dom.practiceHint, state.status === "finished" ? "Attempt complete. Review your feedback below."
      : state.status === "running" ? "Keep a steady rhythm. The underlined character shows your position."
      : "Start typing to begin the timer. Aim for accuracy first.");
    if (dom.passageText) dom.passageText.lang = state.language === "hindi" ? "hi" : "en";
  }

  function customRulesText() {
    const c = state.custom;
    const goal = state.targetKeys != null
      ? `${state.targetKeys.toLocaleString("en-IN")} key depressions`
      : `${state.targetWPM} WPM`;
    const parts = [
      `${state.durationMinutes} min`,
      goal,
      state.targetAccuracy == null ? "no accuracy goal" : `${state.targetAccuracy}% accuracy goal`,
      c.edit ? "backspace on" : "backspace off",
      c.marks ? "colour hints on" : "colour hints off",
      c.live ? "live meter on" : "live meter hidden",
      c.repeat ? "passage repeats" : "stops at passage end",
      c.ownText ? "your own text" : `${label(state.difficulty)} passage`
    ];
    return `Your custom test: ${parts.join(" · ")}.`;
  }

  function getKeyboardNote(preset, language) {
    if (language === "hindi") {
      if (state.hindiInputMode === "krutidev") {
        return "KrutiDev 010 mode is for legacy Remington-style practice. If KrutiDev 010 is not installed, typed keys may look like English letters, but scoring is normalized to Unicode for comparison.";
      }
      if (preset?.keyboardNote) return preset.keyboardNote;
      return "Hindi mode uses Mangal Unicode display. For serious exam practice, select the official Hindi keyboard layout in your system/IME; use phonetic only for casual practice.";
    }
    return "English mode uses your standard keyboard layout.";
  }

  function getScoredTypedText(value = state.typed) {
    const typed = String(value || "");
    if (state.language === "hindi" && state.hindiInputMode === "krutidev") {
      return window.GJUHindiFontModes?.krutidevToUnicode?.(typed) || typed;
    }
    return typed.normalize ? typed.normalize("NFC") : typed;
  }

  function getHindiInputModeLabel() {
    return state.hindiInputMode === "krutidev" ? "KrutiDev 010" : "Mangal Unicode";
  }

  function getTypingPlaceholder() {
    if (state.language === "hindi" && state.hindiInputMode === "krutidev") return "KrutiDev keys type here";
    if (state.language === "hindi") return "यहां टाइप करें";
    return "Write here";
  }

  function renderButtonState() {
    if (dom.startButton) {
      dom.startButton.disabled = state.status === "running";
      dom.startButton.textContent = "Start";
    }
    if (dom.hindiInputMode) {
      dom.hindiInputMode.disabled = state.status === "running" || state.status === "finished" || state.preset?.allowedHindiModes?.length === 1;
      Array.from(dom.hindiInputMode.options || []).forEach((option) => {
        option.disabled = Boolean(state.preset?.allowedHindiModes && !state.preset.allowedHindiModes.includes(option.value));
      });
    }
    if (dom.restartButton) dom.restartButton.disabled = state.status === "idle";
    if (dom.submitButton) dom.submitButton.disabled = state.status === "finished" || !Boolean((state.completedTyped + state.typed).trim());
  }

  function updateAttemptFontSize(delta) {
    attemptFontSize = clamp(attemptFontSize + delta, 16, 34);
    syncAttemptFontSize();
  }

  function syncAttemptFontSize() {
    app.style.setProperty("--gju-attempt-font-size", `${attemptFontSize}px`);
    setText(dom.fontSizeValue, String(attemptFontSize));
  }

  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      if (!app.requestFullscreen) {
        if (dom.fullscreenSwitch) dom.fullscreenSwitch.checked = false;
        showStatus("Fullscreen is not supported by this browser.");
        return;
      }
      const request = app.requestFullscreen();
      if (request && typeof request.catch === "function") {
        request.catch(() => {
          if (dom.fullscreenSwitch) dom.fullscreenSwitch.checked = false;
        });
      }
      if (dom.fullscreenSwitch) dom.fullscreenSwitch.checked = true;
      return;
    }
    const exit = document.exitFullscreen?.();
    if (exit && typeof exit.catch === "function") {
      exit.catch(() => {
        if (dom.fullscreenSwitch) dom.fullscreenSwitch.checked = Boolean(document.fullscreenElement);
      });
    }
    if (dom.fullscreenSwitch) dom.fullscreenSwitch.checked = false;
  }

  function focusTypingInput(force) {
    if (!dom.typingInput) return;
    const coarsePointer = window.matchMedia?.("(pointer: coarse)")?.matches;
    if (!force && coarsePointer) return;
    dom.typingInput.focus({ preventScroll: true });
  }

  function renderResult() {
    if (!dom.resultPanel || !dom.resultGrid || !dom.resultStatus) return;
    const result = state.lastResult;
    dom.resultPanel.hidden = !result;
    if (!result) return;

    const isEarly = result.fullDurationCompleted === false;
    const neutralTypes = ["rrb", "delhi-hcm", "up-police"];
    const isNeutral =
      isEarly ||
      neutralTypes.includes(result.evaluationType) ||
      result.assessmentLabel === "RULE EVALUATOR UNAVAILABLE";

    dom.resultStatus.className = `gju-typing-result-status ${
      result.targetAchieved ? "is-pass" : isNeutral ? "is-neutral" : "is-fail"
    }`;
    dom.resultStatus.textContent =
      result.assessmentLabel ||
      (result.targetAchieved ? "PRACTICE TARGET ACHIEVED" : "PRACTICE TARGET NOT ACHIEVED");

    let advice;
    if (result.evaluationType === "ssc-chsl" && result.sscPractice) {
      const s = result.sscPractice;
      if (isEarly) {
        advice =
          "You finished early. Practice Net WPM uses your actual time. SSC-style speed below is estimated over the full 10 minutes — complete the full duration for a proper benchmark.";
      } else if (s.speedMet && s.withinUrMistakeLimit) {
        advice = "Strong practice session: speed and mistake % look within the UR practice band. Keep consistency across more passages.";
      } else if (s.speedMet) {
        advice = "Speed is on track. Focus on fewer full/half mistakes to bring mistake % within the 7% (UR) or 10% (reserved) practice bands.";
      } else if (result.accuracy >= 95) {
        advice = `Accuracy is solid. Build about ${Math.max(0, (result.targetWPM || 35) - result.netWPM).toFixed(1)} more WPM to reach the speed benchmark.`;
      } else {
        advice = "Slow down slightly, fix red mismatches, then rebuild speed. Accuracy first.";
      }
    } else if (result.targetKeys != null && result.evaluationType === "general") {
      const left = Math.max(0, result.targetKeys - (result.keyDepressions || 0));
      advice = result.targetAchieved
        ? "You reached your key target with the accuracy you set. Try a longer passage or a shorter time next."
        : !result.speedPass
          ? `Type about ${left.toLocaleString("en-IN")} more keys to reach ${result.targetKeys.toLocaleString("en-IN")}. Keep your hands moving at an even pace.`
          : `Key target reached. Now bring accuracy up to ${result.targetAccuracy}% by slowing down slightly.`;
    } else if (result.evaluationType && result.evaluationType !== "general") {
      advice = result.assessmentNote || "Practice feedback only — not an official exam result.";
    } else if (result.targetAchieved) {
      advice = "You met both practice targets. Try another passage to build consistency.";
    } else if (!result.accuracyPass) {
      advice = `Focus on accuracy next: aim for ${result.targetAccuracy}%. Review red mismatches, then retry at a steady pace.`;
    } else {
      advice = `Accuracy is on target. Build another ${Math.max(0, result.targetWPM - result.netWPM).toFixed(1)} WPM to reach your speed goal.`;
    }
    setText(dom.resultAdvice, advice);

    const hero = [
      metric("Net WPM", `${result.netWPM.toFixed(1)}`, "Practice", true),
      metric("Accuracy", `${result.accuracy.toFixed(1)}%`, null, true),
      metric("Time", formatDuration(result.timeTakenSeconds), isEarly ? "Early finish" : "Full session", true)
    ].join("");

    let sscBlock = "";
    if (result.evaluationType === "ssc-chsl" && result.sscPractice) {
      const s = result.sscPractice;
      const sscNote = isEarly
        ? `<p class="gju-result-section-note">SSC Net/Gross below use the full ${result.durationMinutes}-minute window (official-style). Your live practice speed is the Net WPM above.</p>`
        : `<p class="gju-result-section-note">Practice approximation only — not an official SSC qualification. Full/half counts are estimated.</p>`;
      sscBlock = `
        <div class="gju-result-section">
          <h3 class="gju-result-section-title">SSC CHSL practice estimate</h3>
          ${sscNote}
          <div class="gju-typing-result-grid gju-result-grid-ssc">
            ${metric("SSC Net WPM", `${s.netWPM}`, isEarly ? "Over full duration" : "Estimate")}
            ${metric("SSC Gross WPM", `${s.grossWPM}`, "Keys ÷ 5")}
            ${metric("Required", `${s.requiredSpeed} WPM`)}
            ${metric("Full mistakes", String(s.fullMistakes), "Approx")}
            ${metric("Half mistakes", String(s.halfMistakes), "Approx")}
            ${metric("Mistake %", `${s.mistakePercent}%`)}
            ${metric("UR 7% band", s.withinUrMistakeLimit ? "Within" : "Above", "Practice")}
            ${metric("Reserved 10%", s.withinReservedMistakeLimit ? "Within" : "Above", "Practice")}
          </div>
        </div>`;
    }

    if (result.evaluationType === "ssc-dest") {
      sscBlock = `
        <div class="gju-result-section">
          <h3 class="gju-result-section-title">DEST volume practice</h3>
          <div class="gju-typing-result-grid gju-result-grid-ssc">
            ${metric("Key depressions", String(result.keyDepressions), "Proxy")}
            ${metric("Target", "≈ 2,000 keys")}
            ${metric("Progress", `${round(result.progress)}%`)}
          </div>
        </div>`;
    }

    if (result.evaluationType === "rrb") {
      sscBlock = `
        <div class="gju-result-section">
          <h3 class="gju-result-section-title">RRB CBTST practice</h3>
          <div class="gju-typing-result-grid gju-result-grid-ssc">
            ${metric("Words typed", String(result.typedWords))}
            ${metric("Minimum words", String(result.minimumWords), result.minimumContentMet ? "Reached" : "Not reached")}
            ${metric("Full / half", "Self-review", "Not auto-classified")}
          </div>
        </div>`;
    }

    if (result.custom) {
      const c = result.custom;
      sscBlock = `
        <div class="gju-result-section">
          <h3 class="gju-result-section-title">Your custom test</h3>
          <p class="gju-result-section-note">${escapeHtml(`${result.durationMinutes} min · ${c.edit ? "backspace on" : "backspace off"} · ${c.marks ? "colour hints on" : "colour hints off"} · ${c.ownText ? "your own text" : `${label(result.difficulty)} passage`}. Practice only, not ranked.`)}</p>
          <div class="gju-typing-result-grid gju-result-grid-ssc">
            ${metric("Key depressions", (result.keyDepressions || 0).toLocaleString("en-IN"), "Typed")}
            ${result.targetKeys != null
              ? metric("Key target", result.targetKeys.toLocaleString("en-IN"), result.speedPass ? "Reached" : "Not reached")
              : metric("Speed goal", `${result.targetWPM} WPM`, result.speedPass ? "Reached" : "Not reached")}
            ${metric("Keys per hour", (result.keysPerHour || 0).toLocaleString("en-IN"), "At your pace")}
            ${metric("Accuracy goal", result.targetAccuracy == null ? "Off" : `${result.targetAccuracy}%`, result.targetAccuracy == null ? null : result.accuracyPass ? "Reached" : "Not reached")}
          </div>
        </div>`;
    }

    const detailMetrics = [
      metric("Gross speed", `${result.grossWPM.toFixed(1)} WPM`),
      metric("Correct characters", result.correctCharacters.toLocaleString("en-IN")),
      metric("Incorrect characters", result.incorrectCharacters.toLocaleString("en-IN")),
      metric("Total typed", result.totalTypedCharacters.toLocaleString("en-IN")),
      ...(result.custom || result.keyDepressions == null ? [] : [metric("Keys per hour", (result.keysPerHour || 0).toLocaleString("en-IN"))]),
      metric("Correct words", result.correctWords.toLocaleString("en-IN")),
      metric("Incorrect words", result.incorrectWords.toLocaleString("en-IN")),
      ...(result.targetWPM == null ? [] : [metric("Speed goal", String(result.targetWPM), "Practice")]),
      ...(result.targetAccuracy == null ? [] : [metric("Accuracy goal", `${result.targetAccuracy}%`, "Practice")])
    ].join("");

    dom.resultGrid.innerHTML = `
      <div class="gju-result-hero">${hero}</div>
      ${sscBlock}
      <details class="gju-result-details">
        <summary>More details</summary>
        <div class="gju-typing-result-grid">${detailMetrics}</div>
      </details>`;

    const supportsReview = ["rrb", "delhi-hcm", "up-police", "ssc-chsl"].includes(result.evaluationType);
    if (dom.reviewPanel) dom.reviewPanel.hidden = !supportsReview;

    if (supportsReview && dom.reviewForm && dom.reviewForm.dataset.resultId !== result.id) {
      dom.reviewForm.dataset.resultId = result.id;
      dom.reviewForm.reset();
      setText(
        dom.reviewCountLabel,
        result.evaluationType === "delhi-hcm"
          ? "Reviewed stroke count"
          : result.evaluationType === "ssc-chsl"
            ? "Reviewed key depressions (optional)"
            : "Reviewed total words"
      );
      setText(
        dom.reviewMistakesLabel,
        result.evaluationType === "up-police"
          ? "Reviewed correct words"
          : result.evaluationType === "rrb" || result.evaluationType === "ssc-chsl"
            ? "Full mistakes"
            : "Mistakes"
      );
      dom.reviewHalfField.hidden = !(result.evaluationType === "rrb" || result.evaluationType === "ssc-chsl");
      dom.reviewHalfMistakes.required = result.evaluationType === "rrb" || result.evaluationType === "ssc-chsl";

      if (result.evaluationType === "ssc-chsl" && result.sscPractice) {
        if (dom.reviewCount) {
          dom.reviewCount.value = String(result.sscPractice.keyDepressions);
          dom.reviewCount.required = false;
        }
        if (dom.reviewMistakes) {
          dom.reviewMistakes.value = String(result.sscPractice.fullMistakes);
        }
        if (dom.reviewHalfMistakes) {
          dom.reviewHalfMistakes.value = String(result.sscPractice.halfMistakes);
        }
      }

      setText(dom.reviewOutput, "No reviewed calculation yet.");
      setText(
        dom.reviewNote,
        result.evaluationType === "ssc-chsl"
          ? "Auto full/half counts are a practice approximation. Adjust if needed, then recalculate. Not an official SSC result. Early finish cannot establish a full-duration benchmark."
          : "Enter counts you verified against the passage. This self-review is a practice estimate, not an official result."
      );
    }
  }

  function metricLabel(node, text) {
    if (node?.previousElementSibling) node.previousElementSibling.textContent = text;
  }

  function reviewResult(event) {
    event.preventDefault();
    const result = state.lastResult;
    const evaluators = window.GJUTypingEvaluators;
    if (!result || !evaluators) return;
    try {
      const count = Number(dom.reviewCount.value);
      const mistakes = Number(dom.reviewMistakes.value);
      const half = Number(dom.reviewHalfMistakes.value || 0);

      if (result.evaluationType === "ssc-chsl") {
        if (![mistakes, half].every((n) => Number.isSafeInteger(n) && n >= 0)) {
          throw new Error("Enter whole, non-negative full/half mistake counts.");
        }
        if (dom.reviewCount.value && !(Number.isSafeInteger(count) && count >= 0)) {
          throw new Error("Enter a whole, non-negative key depression count.");
        }
      } else if (
        !dom.reviewCount.value ||
        !dom.reviewMistakes.value ||
        ![count, mistakes, half].every((n) => Number.isSafeInteger(n) && n >= 0)
      ) {
        throw new Error("Enter whole, non-negative reviewed counts.");
      }

      let review;
      if (result.evaluationType === "ssc-chsl") {
        const keys =
          Number.isFinite(count) && count > 0
            ? count
            : result.sscPractice?.keyDepressions || 0;
        review = evaluators.chsl({
          typedText: "",
          referenceText: "",
          minutes: result.durationMinutes || 10,
          language: result.language,
          fullMistakes: mistakes,
          halfMistakes: half,
          keyDepressions: keys
        });
      } else if (result.evaluationType === "rrb") {
        review = evaluators.rrb({
          words: count,
          fullMistakes: mistakes,
          halfMistakes: half,
          language: result.language
        });
      } else if (result.evaluationType === "delhi-hcm") {
        review = evaluators.delhi({
          strokes: count,
          mistakes,
          language: result.language
        });
      } else {
        review = evaluators.upPolice({
          words: count,
          correctWords: mistakes,
          language: result.language
        });
      }

      const assessed =
        result.fullDurationCompleted &&
        (result.evaluationType === "ssc-chsl" ? review.speedMet : review.meetsBenchmark);

      let details;
      if (result.evaluationType === "ssc-chsl") {
        details = `Full: ${review.fullMistakes}; half: ${review.halfMistakes}; deductions: ${review.deductions}; gross: ${review.grossWPM} WPM; net: ${review.netWPM} WPM; required: ${review.requiredSpeed}.`;
      } else if (result.evaluationType === "rrb") {
        details = `Full: ${review.fullMistakes}; half: ${review.halfMistakes}; allowance: ${round(review.allowance)}; ignored: ${round(review.ignoredMistakes)}; final mistakes: ${round(review.finalMistakes)}. Minimum content: ${review.minimumContentMet ? "met" : "not met"}.`;
      } else if (result.evaluationType === "delhi-hcm") {
        details = `Tentative: ${round(review.tentativeSpeed)} WPM; mistakes: ${review.mistakes}; marks: ${
          !result.fullDurationCompleted
            ? "not assessed (early finish)"
            : review.marks == null
              ? "fractional slab unresolved"
              : `${review.marks}/25`
        }.`;
      } else {
        details = `Word accuracy: ${round(review.accuracy)}%; required: 85%. Complete both language tests separately.`;
      }

      setText(
        dom.reviewOutput,
        `${details} Calculated over the full ${result.durationMinutes}-minute session. ${
          !result.fullDurationCompleted
            ? "Early finish: full-duration benchmark not assessed."
            : assessed
              ? "Self-reviewed practice benchmark met."
              : "Self-reviewed practice benchmark not met."
        }`
      );
      result.review = {
        ...review,
        selfReviewed: true,
        benchmarkMet: assessed,
        fullDurationCompleted: result.fullDurationCompleted
      };
      storage?.updateResult?.(result);
    } catch (error) {
      setText(dom.reviewOutput, error.message);
    }
  }

  function renderStats() {
    const stats = storage?.getStats?.() || { totalTests: 0, bestWPM: 0, bestAccuracy: 0, history: [] };
    setText(dom.totalTests, String(stats.totalTests || 0));
    setText(dom.bestWPM, `${round(stats.bestWPM || 0).toFixed(1)} WPM`);
    setText(dom.bestAccuracy, `${round(stats.bestAccuracy || 0).toFixed(1)}%`);
    if (!dom.historyList) return;
    const history = Array.isArray(stats.history) ? stats.history.slice(0, 5) : [];
    dom.historyList.innerHTML = history.length
      ? history
          .map((item) => {
            return `<li><strong>${escapeHtml(item.exam)}</strong><span>${item.netWPM.toFixed(1)} WPM · ${item.accuracy.toFixed(1)}% · ${label(item.language)}</span></li>`;
          })
          .join("")
      : "<li><strong>No attempts yet</strong><span>Your recent results will appear here.</span></li>";
  }

  function metric(labelText, value, tag, hero) {
    const cls = hero ? "gju-typing-result-metric gju-result-metric-hero" : "gju-typing-result-metric";
    return `<article class="${cls}"><span>${escapeHtml(labelText)}</span><strong>${escapeHtml(String(value))}</strong>${tag ? `<em>${escapeHtml(tag)}</em>` : ""}</article>`;
  }

  function showStatus(message) {
    setText(dom.statusText, message);
  }

  function setText(node, value) {
    if (node) node.textContent = value;
  }

  function label(value) {
    return String(value || "").replace(/-/g, " ").replace(/\b\w/g, (char) => char.toUpperCase());
  }

  function round(value) {
    return Math.round((Number(value) || 0) * 10) / 10;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function hash(value) {
    return String(value).split("").reduce((total, char) => ((total << 5) - total + char.charCodeAt(0)) | 0, 0);
  }

  function formatClock(seconds) {
    const safe = Math.max(0, Math.ceil(seconds));
    const minutes = Math.floor(safe / 60);
    const remaining = safe % 60;
    return `${String(minutes).padStart(2, "0")} mins : ${String(remaining).padStart(2, "0")} sec`;
  }

  function formatDuration(seconds) {
    const safe = Math.max(0, Number(seconds) || 0);
    const minutes = Math.floor(safe / 60);
    const remaining = safe % 60;
    return `${minutes}:${String(remaining).padStart(2, "0")}`;
  }

  function splitTextUnits(value) {
    const text = String(value || "");
    if (unitCache.has(text)) {
      const cached = unitCache.get(text);
      unitCache.delete(text);
      unitCache.set(text, cached);
      return cached;
    }
    let units;
    try {
      units = textSegmenter ? Array.from(textSegmenter.segment(text), (part) => part.segment) : Array.from(text);
    } catch (error) {
      units = Array.from(text);
    }
    unitCache.set(text, units);
    if (unitCache.size > 2) unitCache.delete(unitCache.keys().next().value);
    return units;
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    }[char]));
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();