/* GovJobUpdates ad controller. Every ad slot on the site is decided by the Ad Manager
   in the admin panel (test.govjobupdates.com/live-test/admin/ad-manager.php):
   per page type and slot it can be Off, House ads, Sponsors, House + sponsors,
   a Google AdSense ad unit, or another network's code.

   Slots
   - rect   300x250 inside the content (Student Hub mid-article + before FAQ, jobs after Important Links, ...)
   - sky    160x600 / 120x600 in the empty right margin on wide screens
   - lead   728x90 / 320x100 between sections
   - edge   small arrow on the left edge; a 300x250 panel opens only when the visitor taps it
   - bottom small bar at the bottom (728x90 / 320x50) with a close button; it reserves its own
            space so it never covers the page

   Rules this file keeps whatever the settings say: no pop-ups, nothing opens or plays sound on
   its own, other networks run in a sandboxed frame that can't redirect or cover the page,
   paid ads are labelled and their links marked rel="sponsored".
   If the Ad Manager can't be reached, the built-in house promos run as before.

   Layout rules (content first), also whatever the settings say:
   - slots are placed and their space reserved as soon as this file runs, from the last saved
     settings (or the defaults), so the page never jumps when fresh settings arrive;
   - nothing goes in the first screen of a page: the visitor sees the content first;
   - at most 3 ad slots inside the content of a page, plus the right-margin skyscraper on wide screens;
   - a slot already on screen is never removed or emptied; it falls back to house promos. */
(function () {
  'use strict';

  if (window.__GJU_HOUSE_ADS__ || window.matchMedia('print').matches) return;
  window.__GJU_HOUSE_ADS__ = true;

  var PATH = String(location.pathname || '').replace(/\\/g, '/');
  var CONTEXT =
    /\/student-hub\//i.test(PATH) ? 'hub' :
    /\/jobs\//i.test(PATH) ? 'jobs' :
    /\/HTML\/[a-z-]+-quizzes\.html$/i.test(PATH) ? 'quiz' :
    /\/typing-test\//i.test(PATH) && !/\/app\.html$/i.test(PATH) ? 'typing' :
    /\/rank-predictor\//i.test(PATH) ? 'rank' :
    /\/HTML\/(latest-jobs|admitcard|results|answer-key)\.html$/i.test(PATH) ? 'listing' :
    /\/HTML\/(scorecard|rank-result)\.html$/i.test(PATH) ? 'score' :
    /\/HTML\/(photo-resizer|signature-resizer|passport-photo-print|photo-name-date|photo-background-changer|image-to-pdf|pdf-compressor|pdf-merge-split)\.html$/i.test(PATH) ? 'tool' :
    /\/HTML\/(documents|student-hub|rank-predictor|quiz)\.html$/i.test(PATH) ? 'hubpage' :
    /^\/(index\.html)?$/i.test(PATH) ? 'home' : '';
  if (!CONTEXT) return;

  var ROOT = {
    hub: 'main.blog-article-page .blog-article-content',
    jobs: '.gjd-main',
    quiz: 'main.qz',
    typing: 'main#typingContent',
    rank: 'main.rank-predictor-page, main.rank-cards-page',
    listing: 'main.listing-page, main.latest-jobs-page',
    score: 'main.scorecard-page, main.rank-result-page',
    tool: 'main.dt-tool-page',
    hubpage: 'main.dt-hub, main.sh, main.rank-cards-page, main.qz-hub',
    home: 'main.hv'
  }[CONTEXT];
  var content = document.querySelector(ROOT);
  if (!content) return;

  var VERSION = 'ha-20270101a';
  if (!document.querySelector('link[href*="house-ads.css"]')) {
    var css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = '/CSS/house-ads.css?v=' + VERSION;
    document.head.appendChild(css);
  }

  var LIVE_BASE = 'https://test.govjobupdates.com/live-test/';
  var FEED = LIVE_BASE + 'upcoming-tests.php';
  var CONFIG_URL = LIVE_BASE + 'ads/config.php';
  var CONFIG_KEY = 'gju_ad_cfg_v1';
  var CONFIG_FRESH_MS = 10 * 60 * 1000;
  var TZ = 'Asia/Kolkata';
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var isPhone = window.matchMedia('(max-width: 767px)').matches;
  var DEFAULT_MODE = { rect: 'house', sky: 'house', lead: 'house', edge: 'off', bottom: 'off' };
  var MAX_IN_CONTENT = 3;

  /* Never promote the page the visitor is already on, or the tool they are using. */
  var EXCLUDE = { typing: ['typing'], rank: ['rank'], score: /rank-result/i.test(PATH) ? ['rank'] : [] }[CONTEXT] || [];
  if (/\/HTML\/rank-predictor\.html$/i.test(PATH)) EXCLUDE = ['rank'];
  if (/\/HTML\/quiz\.html$/i.test(PATH)) EXCLUDE = ['improve'];
  var lastKey = 0;
  document.addEventListener('keydown', function () { lastKey = Date.now(); }, true);

  var TOPICS = {
    police: /police|upsi|sub[- ]?inspector|constable|cpo|warder|havaldar|jail|fireman/i,
    ssc: /\bssc\b|cgl|chsl|\bmts\b|\bgd\b|steno|selection post|cpo/i,
    rrb: /\brrb\b|railway|ntpc|\balp\b|group[- ]d/i,
    bank: /bank|ibps|\bsbi\b|\brbi\b|\bnabard\b/i,
    typing: /typing|steno|clerk|junior assistant|computer operator|data entry|\bdeo\b|ldc/i,
    up: /\bup\b|uttar pradesh|upsssc|uppsc|uppbpb|lucknow/i,
    cert: /certificate|praman|caste|income|\bews\b|domicile|niwas|jati|aay|e-?district/i,
    rank: /answer[- ]key|result|cut[- ]?off|\brank\b|score|normali[sz]ation|merit/i,
    docs: /photo|signature|pdf|document|resiz|passport/i,
    pyq: /previous[- ]year|question[- ]paper|\bpyq\b|mock|practice/i,
    hindi: /hindi|\u0939\u093f\u0902\u0926\u0940|grammar|vyakaran/i,
    english: /english|vocab|grammar/i,
    computer: /computer|ccc|\bit\b|software|\bai\b|data/i,
    science: /science|biology|physics|chemistry|ncert/i,
    gk: /\bgk\b|general awareness|current affairs|polity|history|geography|census|india/i
  };

  /* Built-in house promos. theme: blue | green | orange | purple | red | teal | navy */
  var BUILTIN = [
    { id: 'live-portal', moto: "असली पेपर से पहले असली अभ्यास!", theme: 'navy', icon: 'fa-stopwatch', tag: 'FREE LIVE TEST',
      title: 'Real exam. Real timer. Real rank.', sub: 'Join a free live test and see where you stand among other aspirants.',
      points: ['Same paper for everyone', 'Ranked leaderboard', 'Free entry tests'],
      cta: 'See live tests', href: LIVE_BASE, live: true, topics: ['pyq', 'police', 'ssc', 'up'], base: 3 },
    { id: 'police-quiz', moto: 'वर्दी का सपना, रोज़ के अभ्यास से पूरा होगा।', theme: 'blue', icon: 'fa-shield-halved', tag: 'FREE QUIZ',
      title: 'UP Police Hindi quiz: 30 sets', sub: 'Hindi questions in the UP Police exam style, with a timer and score.',
      points: ['30 practice sets', 'Timer + leaderboard', 'Answers explained at the end'],
      cta: 'Start quiz', href: '/HTML/police-quizzes.html', topics: ['police', 'up', 'hindi'], base: 2 },
    { id: 'hindi-quiz', moto: 'हिंदी में पूरे नंबर, मेरिट में आगे नाम।', theme: 'orange', icon: 'fa-language', tag: '100+ FREE QUIZZES',
      title: 'Hindi grammar quiz', sub: 'वर्ण-विचार, संधि, समास, वाक्य शुद्धि, विराम-चिह्न and more.',
      points: ['100+ topic-wise sets', 'Useful for UP exams', 'Answers explained at the end'],
      cta: 'Start Hindi quiz', href: '/HTML/hindi-quizzes.html', topics: ['hindi', 'police', 'up'], base: 2 },
    { id: 'ssc-quiz', moto: 'रोज़ 10 मिनट, सिलेक्शन के और करीब।', theme: 'purple', icon: 'fa-graduation-cap', tag: '60 FREE QUIZZES',
      title: 'SSC quiz: Maths, English, GA', sub: 'Practice sets for CGL, CHSL, MTS and CPO, many in Hindi + English.',
      points: ['Computer, English, Maths', 'GA and reasoning sets', 'Timer + leaderboard'],
      cta: 'Start SSC quiz', href: '/HTML/ssc-quizzes.html', topics: ['ssc', 'english', 'gk'], base: 2 },
    { id: 'computer-quiz', moto: 'कंप्यूटर ज्ञान: आज की हर नौकरी की ज़रूरत।', theme: 'navy', icon: 'fa-laptop-code', tag: '30 FREE QUIZZES',
      title: 'Computer awareness quiz', sub: 'SSC computer sets in Hindi + English. Useful for clerk and operator exams too.',
      points: ['30 bilingual sets', 'Timer + score', 'Answers explained at the end'],
      cta: 'Start quiz', href: '/HTML/ssc-quizzes.html', topics: ['computer', 'typing', 'ssc'], base: 1 },
    { id: 'bank-quiz', moto: 'हर सवाल के साथ बढ़ाइए अपना स्कोर।', theme: 'teal', icon: 'fa-building-columns', tag: 'FREE QUIZ',
      title: 'Banking quiz for IBPS & SBI', sub: 'Maths, English and reasoning sets for bank PO and clerk exams.',
      points: ['Maths sets 1\u20137', 'English & reasoning', 'Timer + leaderboard'],
      cta: 'Start banking quiz', href: '/HTML/banking-quizzes.html', topics: ['bank'], base: 1 },
    { id: 'typing', moto: "स्पीड बढ़ेगी तो सिलेक्शन पक्का होगा।", theme: 'green', icon: 'fa-keyboard', tag: 'FREE TYPING TEST',
      title: 'Check your typing speed', sub: 'Hindi (Mangal / Krutidev) and English tests in the exam format.',
      points: ['WPM + accuracy', 'Exam-wise tests', 'Works on mobile too'],
      cta: 'Start typing test', href: '/typing-test/index.html', topics: ['typing', 'ssc'], base: 2 },
    { id: 'rank', moto: "अपनी स्थिति जानिए, अगली तैयारी तय कीजिए।", theme: 'red', icon: 'fa-trophy', tag: 'RANK PREDICTOR',
      title: 'Where will your score rank?', sub: 'Enter your marks and see your expected rank and selection chance.',
      points: ['Exam-wise predictors', 'Category-wise view', 'Free and instant'],
      cta: 'Predict my rank', href: '/HTML/rank-predictor.html', topics: ['rank', 'ssc', 'rrb'], base: 1 },
    { id: 'up-cert', moto: "फ़ॉर्म से पहले सारे कागज़ तैयार रखिए।", theme: 'teal', icon: 'fa-file-signature', tag: 'UP SERVICES',
      title: 'Income, caste, EWS & domicile certificate', sub: 'Get your UP certificate application done online with help.',
      points: ['Aay, Jati, Niwas', 'EWS certificate', 'Track your status'],
      cta: 'Apply with help', href: '/HTML/up-certificate-services.html', topics: ['cert', 'up', 'docs'], base: 0 },
    { id: 'maths-quiz', moto: 'अभ्यास से ही बढ़ती है स्पीड और सटीकता।', theme: 'purple', icon: 'fa-calculator', tag: '140+ FREE QUIZZES',
      title: 'Maths quiz, easy to hard', sub: 'Algebra, trigonometry, discount, simple and compound interest.',
      points: ['140+ sets', 'Hindi + English', 'Easy \u2192 hard levels'],
      cta: 'Start maths quiz', href: '/HTML/maths-quizzes.html', topics: ['pyq', 'ssc', 'bank', 'rrb'], base: 2 },
    { id: 'gk-quiz', moto: 'GK मज़बूत, तो हर पेपर आसान।', theme: 'teal', icon: 'fa-landmark', tag: 'FREE QUIZ',
      title: 'Indian Polity quiz', sub: 'Constitution and polity sets, asked in almost every government exam.',
      points: ['12 polity sets', 'Timer + score', 'Answers explained at the end'],
      cta: 'Start polity quiz', href: '/HTML/general-awareness-quizzes.html', topics: ['gk', 'police', 'up'], base: 1 },
    { id: 'english-quiz', moto: 'थोड़ी-थोड़ी इंग्लिश रोज़, बड़ा फ़र्क़ जल्दी।', theme: 'blue', icon: 'fa-spell-check', tag: 'FREE QUIZ',
      title: 'English: voice & sentence improvement', sub: 'Active-passive voice and sentence improvement sets for SSC and bank exams.',
      points: ['Active-passive voice', 'Sentence improvement', 'Answers explained at the end'],
      cta: 'Start English quiz', href: '/HTML/english-quizzes.html', topics: ['english', 'ssc', 'bank'], base: 1 },
    { id: 'improve', moto: 'हर दिन 1% बेहतर, यही असली तैयारी है।', theme: 'red', icon: 'fa-arrow-trend-up', tag: 'IMPROVE YOURSELF',
      title: 'Test yourself today', sub: 'Pick any quiz, beat the timer and find your weak topics before the exam does.',
      points: ['Hindi, Maths, Polity', 'SSC, Banking, Police', 'All free'],
      cta: 'Choose a quiz', href: '/HTML/quiz.html', topics: [], base: 2 }
  ];
  BUILTIN.forEach(function (c) { c.key = 'b:' + c.id; c.kind = 'house'; });

  /* ------------------------------------------------------------ config */
  function readCache() {
    try { var x = JSON.parse(localStorage.getItem(CONFIG_KEY) || 'null'); return x && x.d && x.d.ok ? x : null; } catch (e) { return null; }
  }
  function writeCache(d) {
    try { localStorage.setItem(CONFIG_KEY, JSON.stringify({ t: Date.now(), d: d })); } catch (e) { /* storage full or blocked */ }
  }
  function fetchConfig() {
    var ctrl = 'AbortController' in window ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 3500);
    return fetch(CONFIG_URL, { headers: { Accept: 'application/json' }, signal: ctrl ? ctrl.signal : undefined, credentials: 'omit' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { clearTimeout(timer); if (d && d.ok) { writeCache(d); return d; } return null; })
      .catch(function () { clearTimeout(timer); return null; });
  }
  /* Settings used to place the slots right away: the last saved copy (up to 24 hours old) or null = defaults. */
  function savedConfig() {
    var c = readCache();
    return c && Date.now() - c.t < 86400000 ? c.d : null;
  }
  function loadConfig() {
    var c = readCache();
    if (c && Date.now() - c.t < CONFIG_FRESH_MS) return Promise.resolve(c.d);
    return fetchConfig().then(function (d) {
      if (d) return d;
      /* Backend down: a copy from the last 24 hours still decides; else built-in defaults. */
      return c && Date.now() - c.t < 86400000 ? c.d : null;
    });
  }

  var CFG = null;
  function setCfg(c) { CFG = c; window.__GJU_AD_CFG__ = c; }
  function modeOf(slot, cfg) {
    var CFG = cfg === undefined ? window.__GJU_AD_CFG__ : cfg;
    var r = CFG && CFG.rules && CFG.rules[CONTEXT] && CFG.rules[CONTEXT][slot];
    var m = r && r.mode ? r.mode : DEFAULT_MODE[slot];
    if (m === 'google' && (!CFG || !CFG.adsense || !r.unit)) m = 'off';
    if (m === 'google' && slot === 'edge') m = 'off'; /* Google doesn't allow its ads in panels that open over the page. */
    if (m === 'network' && !(r && r.net && CFG.networks && CFG.networks[r.net])) m = 'off';
    return m;
  }
  function ruleOf(slot) { return (CFG && CFG.rules && CFG.rules[CONTEXT] && CFG.rules[CONTEXT][slot]) || {}; }
  function label(kind) {
    var L = (CFG && CFG.labels) || {};
    return kind === 'sponsor' ? (L.sponsor || 'Sponsored') : (kind === 'network' ? (L.network || 'Advertisement') : (L.house || 'GovJobUpdates'));
  }

  /* ------------------------------------------------------------ events (views / clicks) */
  var queue = [];
  function send(ev) {
    if (!CFG || !CFG.events) return;
    queue.push(ev);
    if (queue.length >= 20) flush();
  }
  function flush() {
    if (!queue.length || !CFG || !CFG.events) return;
    var body = JSON.stringify({ e: queue.splice(0, 50) });
    try {
      if (navigator.sendBeacon && navigator.sendBeacon(CFG.events, new Blob([body], { type: 'text/plain' }))) return;
    } catch (e) { /* fall through */ }
    try { fetch(CFG.events, { method: 'POST', body: body, keepalive: true, mode: 'cors', credentials: 'omit', headers: { 'Content-Type': 'text/plain' } }); } catch (e) { /* ignore */ }
  }
  setInterval(flush, 6000);
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', function () { if (document.hidden) flush(); });

  function track(name, slot, c) {
    try {
      if (window.GJU_ANALYTICS && typeof window.GJU_ANALYTICS.track === 'function') {
        window.GJU_ANALYTICS.track(name, { promo_id: c.id || c.key, promo_slot: slot, page_path: location.pathname });
      }
    } catch (e) { /* ignore */ }
    var key = c.key || ('b:' + c.id);
    if (name === 'house_ad_view') send([key, slot, CONTEXT, 'v']);
    else if (name === 'house_ad_click' && c.kind !== 'sponsor') send([key, slot, CONTEXT, 'c']); /* sponsor clicks are counted by go.php */
  }

  /* ------------------------------------------------------------ creatives */
  function pageText() {
    var h1 = document.querySelector('h1');
    return [location.pathname, document.title, h1 ? h1.textContent : ''].join(' ');
  }

  function rankList(list) {
    var text = pageText();
    list = list.filter(function (c) {
      if (EXCLUDE.indexOf(c.id) !== -1) return false;
      var h = String(c.href || '').replace(/^https?:\/\/[^/]+/, '').split('?')[0];
      return c.kind === 'sponsor' || h.toLowerCase() !== PATH.toLowerCase();
    });
    var hits = {};
    Object.keys(TOPICS).forEach(function (k) { hits[k] = TOPICS[k].test(text); });
    return list
      .map(function (c, i) {
        var score = (c.base || 0) + (c.liveNow ? 20 : 0);
        (c.topics || []).forEach(function (t) { if (hits[t]) score += 4; });
        return { c: c, score: score, i: i };
      })
      .sort(function (a, b) { return b.score - a.score || a.i - b.i; })
      .slice(0, 10)
      .map(function (x) { return x.c; });
  }

  /* Image for a slot, if the creative has one. */
  function imgFor(c, slot, host) {
    var im = c.img || {};
    if (slot === 'rect' || slot === 'edge') return im.rect || '';
    if (slot === 'sky') return host && host.closest && host.closest('.is-slim') ? '' : (im.sky || '');
    if (slot === 'lead') return host && host.classList.contains('is-wide') ? (im.lead || '') : (im.lead_m || '');
    if (slot === 'bottom') return isPhone ? (im.bottom_m || '') : (im.lead || '');
    return '';
  }
  function hasText(c) { return !!(c.title && c.cta); }

  /* Creatives allowed for a slot under its mode. */
  function poolFor(slot, mode, extra) {
    var own = [];
    var builtinOn = !CFG || CFG.builtin !== false;
    var off = (CFG && CFG.builtin_off) || [];
    if ((mode === 'house' || mode === 'mix') && builtinOn) {
      own = BUILTIN.filter(function (c) { return off.indexOf(c.id) === -1; });
      if (extra && off.indexOf('live-feed') === -1) own = extra.concat(own.filter(function (c) { return c.id !== 'live-portal'; }));
    }
    var fromAdmin = ((CFG && CFG.creatives) || []).filter(function (c) {
      if (mode === 'house' && c.kind !== 'house') return false;
      if (mode === 'sponsor' && c.kind !== 'sponsor') return false;
      if (c.pages && c.pages.length && c.pages.indexOf(CONTEXT) === -1) return false;
      if (c.slots && c.slots.length && c.slots.indexOf(slot) === -1) return false;
      return true;
    }).map(function (c) {
      c.id = c.key; c.base = (c.weight || 0) + (c.kind === 'sponsor' ? 2 : 0); return c;
    });
    return own.concat(fromAdmin);
  }
  function usableFor(list, slot, host) {
    return list.filter(function (c) {
      if (imgFor(c, slot, host)) return true;
      if (slot === 'bottom') return c.kind === 'house' && hasText(c);
      return hasText(c);
    });
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }

  function hrefFor(c, slot) {
    if (c.kind === 'sponsor') return c.href + (c.href.indexOf('?') === -1 ? '?' : '&') + 's=' + slot + '&p=' + CONTEXT;
    if (String(c.href).indexOf(LIVE_BASE) !== 0) return c.href;
    var u = new URL(c.href);
    u.searchParams.set('utm_source', CONTEXT === 'hub' ? 'student_hub' : CONTEXT + '_page');
    u.searchParams.set('utm_term', PATH.split('/').pop().replace(/\.html$/, '') || 'home');
    u.searchParams.set('utm_medium', 'house_ad_' + slot);
    u.searchParams.set('utm_campaign', c.id);
    u.searchParams.set('utm_content', location.pathname.split('/').pop().replace(/\.html$/, ''));
    return u.href;
  }

  function creativeNode(c, slot, host) {
    var src = imgFor(c, slot, host);
    var a = el('a', src ? 'gju-house__ad gju-house__ad--img' : 'gju-house__ad gju-house__ad--' + (c.theme || 'blue'));
    a.href = hrefFor(c, slot);
    if (c.kind === 'sponsor') { a.target = '_blank'; a.rel = 'sponsored noopener'; }
    else if (/^https?:/.test(a.getAttribute('href'))) { a.target = '_blank'; a.rel = 'noopener'; }
    a.setAttribute('data-promo', c.id);
    if (src) {
      var img = el('img');
      img.src = src; img.alt = c.title || c.advertiser || 'Advertisement'; img.decoding = 'async'; img.loading = 'lazy';
      a.appendChild(img);
    } else if (slot === 'bottom') {
      a.classList.add('gju-house__ad--line');
      var i0 = el('i', 'fas ' + (c.icon || 'fa-bullhorn')); i0.setAttribute('aria-hidden', 'true');
      a.appendChild(i0);
      a.appendChild(el('strong', 'gju-house__title', c.title));
      a.appendChild(el('span', 'gju-house__cta', c.cta + ' \u2192'));
    } else {
      var ic = el('i', 'fas ' + (c.icon || 'fa-bullhorn') + ' gju-house__bg'); ic.setAttribute('aria-hidden', 'true');
      a.appendChild(ic);
      if (c.tag) a.appendChild(el('span', 'gju-house__tag' + (c.pulse === 'live' ? ' is-live' : (c.pulse === 'open' ? ' is-open' : '')), c.tag));
      var icon = el('span', 'gju-house__icon'); var i2 = el('i', 'fas ' + (c.icon || 'fa-bullhorn')); i2.setAttribute('aria-hidden', 'true'); icon.appendChild(i2);
      a.appendChild(icon);
      a.appendChild(el('strong', 'gju-house__title', c.title));
      if (c.sub) a.appendChild(el('span', 'gju-house__sub', c.sub));
      if (c.moto) a.appendChild(el('em', 'gju-house__moto', c.moto));
      if (slot === 'sky' && c.points) {
        var ul = el('ul', 'gju-house__points');
        c.points.forEach(function (p) { ul.appendChild(el('li', '', p)); });
        a.appendChild(ul);
      }
      a.appendChild(el('span', 'gju-house__cta', c.cta + ' \u2192'));
    }
    a.addEventListener('click', function () { track('house_ad_click', slot, c); });
    return a;
  }

  /* ------------------------------------------------------------ slot state */
  var slots = [];

  function sizeLead(host) {
    var w = host.parentNode ? host.parentNode.clientWidth : 0;
    if (!w) { if (!host.classList.contains('is-wide')) host.classList.add('is-narrow'); return; }
    var wide = w >= 760;
    host.classList.toggle('is-wide', wide);
    host.classList.toggle('is-narrow', !wide);
  }

  function frame(host, slot) {
    host.textContent = '';
    host.classList.add('gju-house', 'gju-house--' + slot);
    if (slot === 'lead') sizeLead(host);
    host.setAttribute('role', 'complementary');
    host.setAttribute('aria-label', 'Advertisement');
    var lab = el('span', 'gju-house__label', label('house'));
    var stage = el('div', 'gju-house__stage');
    host.appendChild(lab);
    host.appendChild(stage);
    return { lab: lab, stage: stage };
  }

  function buildRotating(host, slot, offset) {
    var f = frame(host, slot);
    var dots = el('div', 'gju-house__dots');
    host.appendChild(dots);
    var state = { host: host, slot: slot, lab: f.lab, stage: f.stage, dots: dots, list: [], index: offset, offset: offset, visible: false, paused: false, seen: {}, rotating: true };
    host.addEventListener('mouseenter', function () { state.paused = true; });
    host.addEventListener('mouseleave', function () { state.paused = false; });
    host.addEventListener('focusin', function () { state.paused = true; });
    host.addEventListener('focusout', function () { state.paused = false; });
    slots.push(state);
    return state;
  }

  function show(state, index) {
    var list = state.list;
    if (!list.length) return;
    state.index = (index + list.length) % list.length;
    var c = list[state.index];
    state.lab.textContent = label(c.kind);
    var node = creativeNode(c, state.slot, state.host);
    var old = state.stage.firstChild;
    state.stage.appendChild(node);
    if (old) {
      if (reduceMotion) { old.remove(); }
      else {
        node.classList.add('is-entering');
        requestAnimationFrame(function () { node.classList.remove('is-entering'); old.classList.add('is-leaving'); });
        setTimeout(function () { if (old.parentNode) old.remove(); }, 450);
      }
    }
    Array.prototype.forEach.call(state.dots.children, function (d, i) {
      d.classList.toggle('is-active', i === state.index);
      d.setAttribute('aria-current', i === state.index ? 'true' : 'false');
    });
    if (state.visible && !state.seen[c.id]) { state.seen[c.id] = true; track('house_ad_view', state.slot, c); }
  }

  function onOrAboveScreen(node) {
    return node.getBoundingClientRect().top < window.innerHeight;
  }
  function fill(state, list) {
    state.list = usableFor(list, state.slot, state.host);
    state.dots.textContent = '';
    if (!state.list.length && state.host.isConnected && onOrAboveScreen(state.host)) {
      /* Hiding it now would move the page under the visitor's eyes: show house promos instead. */
      state.list = usableFor(rankList(poolFor(state.slot, 'house', liveDyn)), state.slot, state.host);
    }
    if (!state.list.length) { state.host.hidden = true; return; }
    state.host.hidden = false;
    if (state.list.length > 1 && state.slot !== 'bottom') {
      state.list.forEach(function (c, i) {
        var b = el('button', 'gju-house__dot');
        b.type = 'button';
        b.setAttribute('aria-label', 'Show promotion ' + (i + 1) + ' of ' + state.list.length);
        b.addEventListener('click', function () { show(state, i); });
        state.dots.appendChild(b);
      });
    }
    show(state, state.index);
  }

  function tick() {
    if (document.hidden || Date.now() - lastKey < 20000) return;
    slots.forEach(function (s) { if (s.rotating && s.visible && !s.paused && s.list.length > 1) show(s, s.index + 1); });
  }

  /* ------------------------------------------------------------ Google and network slots */
  var SIZES = {
    rect: [300, 250], edge: [300, 250],
    sky: function (h) { return h.closest('.is-slim') ? [120, 600] : [160, 600]; },
    lead: function (h) { return h.classList.contains('is-wide') ? [728, 90] : [320, 100]; },
    bottom: function () { return isPhone ? [320, 50] : [728, 90]; }
  };
  function sizeOf(slot, host) { var s = SIZES[slot]; return typeof s === 'function' ? s(host) : s; }

  var adsenseLoaded = false;
  function loadAdsense() {
    if (adsenseLoaded) return;
    adsenseLoaded = true;
    if (document.querySelector('script[src*="adsbygoogle.js"]')) return;
    var s = document.createElement('script');
    s.async = true;
    s.crossOrigin = 'anonymous';
    s.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + encodeURIComponent(CFG.adsense);
    document.head.appendChild(s);
  }

  function buildFixed(host, slot, mode) {
    var f = frame(host, slot);
    var wh = sizeOf(slot, host);
    f.stage.style.width = wh[0] + 'px';
    f.stage.style.height = wh[1] + 'px';
    host.classList.add('is-fixed');
    var r = ruleOf(slot);
    var state = { host: host, slot: slot, lab: f.lab, stage: f.stage, list: [], visible: false, seen: {}, rotating: false, key: '' };
    if (mode === 'google') {
      f.lab.textContent = label('network');
      state.key = 'g';
      var ins = el('ins', 'adsbygoogle');
      ins.style.display = 'inline-block';
      ins.style.width = wh[0] + 'px';
      ins.style.height = wh[1] + 'px';
      ins.setAttribute('data-ad-client', CFG.adsense);
      ins.setAttribute('data-ad-slot', String(r.unit));
      f.stage.appendChild(ins);
      loadAdsense();
      try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) { /* ignore */ }
    } else {
      var net = CFG.networks[r.net];
      f.lab.textContent = label('network');
      state.key = 'n:' + r.net;
      if (net.run === 'direct' && net.code) {
        var box = el('div', 'gju-house__net');
        f.stage.appendChild(box);
        try { box.appendChild(document.createRange().createContextualFragment(net.code)); } catch (e) { /* bad code */ }
      } else {
        var ifr = el('iframe', 'gju-house__frame');
        ifr.src = net.frame + '&s=' + slot + '&p=' + CONTEXT + '&w=' + wh[0] + '&h=' + wh[1];
        ifr.width = String(wh[0]);
        ifr.height = String(wh[1]);
        ifr.title = 'Advertisement';
        ifr.loading = 'lazy';
        ifr.setAttribute('scrolling', 'no');
        ifr.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
        /* No allow-top-navigation (can't redirect the page), no allow-same-origin, no allow-modals. */
        ifr.setAttribute('sandbox', 'allow-scripts allow-popups allow-popups-to-escape-sandbox');
        f.stage.appendChild(ifr);
      }
    }
    slots.push(state);
    return state;
  }

  function build(host, slot, offset, forced) {
    var mode = forced || modeOf(slot);
    var st = (mode === 'google' || mode === 'network') ? buildFixed(host, slot, mode) : buildRotating(host, slot, offset);
    st.mode = mode;
    return st;
  }

  /* ------------------------------------------------------------ in-page placement (unchanged spots) */
  function contentBlocks() {
    return Array.prototype.filter.call(content.children, function (n) {
      return n.tagName === 'SECTION' || n.tagName === 'H2';
    });
  }
  function after(node, slot) {
    if (node && node.parentNode) { node.parentNode.insertBefore(slot, node.nextSibling); return true; }
    return false;
  }
  function q(sel) { return content.querySelector(sel); }

  function placeLead() {
    var a = el('aside');
    var anchor = null;
    if (CONTEXT === 'hub') anchor = contentBlocks()[0];
    else if (CONTEXT === 'jobs') anchor = document.getElementById('faq');
    else if (CONTEXT === 'quiz') anchor = content.querySelector('section.qz-top');
    else if (CONTEXT === 'typing') anchor = content.querySelector('section');
    else if (CONTEXT === 'rank') anchor = content.querySelector('section.predictor-hero') || content.querySelector('section.rank-cards-heading');
    if (anchor && content.contains(anchor) && after(anchor, a)) return a;
    return null;
  }

  function placeListing() {
    var leads = [], rects = [];
    var holder = q('#admitcardListings, #jobListings, .listing-cards, .job-listings');
    var inList = [el('li', 'gju-house-li'), el('li', 'gju-house-li')];
    inList.forEach(function (li) { li.appendChild(el('aside')); });
    function seat() {
      var list = holder && holder.querySelector('ul.lr-list, ul');
      if (!list) return;
      var items = Array.prototype.filter.call(list.children, function (n) { return !n.classList.contains('gju-house-li'); });
      [8, 25].forEach(function (pos, i) {
        var li = inList[i];
        if (li.__dropped) { if (li.parentNode) li.parentNode.removeChild(li); return; }
        if (items.length > pos) { if (li.parentNode !== list || li.previousElementSibling !== items[pos - 1]) list.insertBefore(li, items[pos]); }
        else if (li.parentNode) li.parentNode.removeChild(li);
      });
    }
    if (modeOf('lead') !== 'off') {
      seat();
      if (holder && 'MutationObserver' in window) {
        var busy = false;
        new MutationObserver(function () { if (busy) return; busy = true; requestAnimationFrame(function () { seat(); busy = false; }); })
          .observe(holder, { childList: true, subtree: true });
      }
      inList.forEach(function (li) { leads.push(li.firstChild); });
    }
    var faq = q('section.seo-faq');
    if (faq) { var r = el('aside'); faq.parentNode.insertBefore(r, faq); rects.push(r); }
    return { leads: leads, rects: rects };
  }
  function placeScore() {
    var anchor = q('section.stat-trio') || q('section.dashboard-layout') || q('section.metrics-grid');
    var a = el('aside');
    return { leads: anchor && after(anchor, a) ? [a] : [], rects: [] };
  }
  function placeTool() {
    var howTitle = q('section.dt-sec [id="how-title"]');
    var help = howTitle ? howTitle.closest('section') : null;
    var more = q('section.dt-sec [id="more-title"]');
    var rects = [], leads = [];
    var r = el('aside');
    if (help && after(help, r)) rects.push(r);
    if (more) { var sec = more.closest('section'); var l = el('aside'); sec.parentNode.insertBefore(l, sec); leads.push(l); }
    return { leads: leads, rects: rects };
  }
  function placeHubPage() {
    var anchor =
      q('section [id="pdf-tools"]') || q('section [id="hubLatestTitle"]') ||
      q('section.rank-cards-note') || q('section [id="subjects-title"]');
    if (anchor && anchor.tagName !== 'SECTION') anchor = anchor.closest('section');
    var a = el('aside');
    return { leads: anchor && after(anchor, a) ? [a] : [], rects: [] };
  }
  function placeHome() {
    var a = el('aside');
    var board = q('section.hv-board');
    return { leads: board && after(board, a) ? [a] : [], rects: [] };
  }
  function placeHub() {
    var blocks = contentBlocks();
    var faq = document.getElementById('faq');
    var faqBlock = faq && faq.parentNode === content ? faq : null;
    var usable = blocks.filter(function (b) { return b !== faqBlock && !b.hasAttribute('data-live-test-card'); });
    var placed = [];
    if (usable.length >= 3) {
      var mid = usable[Math.max(2, Math.floor(usable.length * 0.45))];
      if (mid) { var m = el('aside'); content.insertBefore(m, mid); placed.push(m); }
    }
    var midIdx = placed.length ? Array.prototype.indexOf.call(content.children, placed[0]) : -1;
    var anchorIdx = faqBlock ? Array.prototype.indexOf.call(content.children, faqBlock) : content.children.length;
    if (usable.length >= 2 && anchorIdx - midIdx > 3) {
      var e = el('aside');
      if (faqBlock) content.insertBefore(e, faqBlock); else content.appendChild(e);
      placed.push(e);
    }
    return placed;
  }
  function placeJobs() {
    var links = document.getElementById('important-links');
    var related = document.getElementById('related-jobs');
    var a1 = el('aside');
    if (links && content.contains(links) && after(links, a1)) return [a1];
    if (related && content.contains(related)) { content.insertBefore(a1, related); return [a1]; }
    return [];
  }
  function placeQuiz() {
    var placed = [];
    var lib = content.querySelector('section.qz-library');
    var more = content.querySelector('section.qz-more');
    var a1 = el('aside');
    if (lib && after(lib, a1)) placed.push(a1);
    var a2 = el('aside');
    if (more) { more.parentNode.insertBefore(a2, more); placed.push(a2); }
    return placed;
  }
  function placeTyping() {
    var anchor = content.querySelector('.gju-typing-passage-panel') ||
                 content.querySelector('#typingDirectory') ||
                 content.querySelector('section.gju-typing-info-section');
    var a1 = el('aside');
    if (anchor && after(anchor, a1)) return [a1];
    return [];
  }
  function placeRank() {
    var a1 = el('aside');
    content.appendChild(a1);
    return [a1];
  }

  /* Skyscraper in the empty right margin on wide screens (never narrows the page). */
  function placeSky() {
    var railHost = CONTEXT === 'hub' ? document.querySelector('main.blog-article-page .article-layout') :
                   CONTEXT === 'jobs' ? document.querySelector('.gjd-main .gjd-layout') : content;
    if (!railHost || !window.matchMedia('(min-width: 1100px)').matches) return null;
    var hr = railHost.getBoundingClientRect();
    var edge = hr.right - (parseFloat(window.getComputedStyle(railHost).paddingRight) || 0);
    var room = document.documentElement.clientWidth - edge;
    var size = room >= 182 ? 'full' : (room >= 136 ? 'slim' : '');
    if (!size) return null;
    var rail = el('div', 'gju-house-rail' + (size === 'slim' ? ' is-slim' : ''));
    rail.style.left = Math.round(edge - hr.left + (size === 'slim' ? 10 : 16)) + 'px';
    var sky = el('div');
    rail.appendChild(sky);
    railHost.classList.add('has-house-rail');
    railHost.appendChild(rail);
    return sky;
  }

  /* ------------------------------------------------------------ left arrow tab */
  function placeEdge() {
    var want = CFG && CFG.edge ? (isPhone ? CFG.edge.mobile : CFG.edge.desktop) : false;
    if (!want || modeOf('edge') === 'off') return;
    var tab = el('button', 'gju-edge__tab');
    tab.type = 'button';
    tab.setAttribute('aria-expanded', 'false');
    tab.setAttribute('aria-controls', 'gjuEdgePanel');
    tab.setAttribute('aria-label', 'Show offer');
    var ti = el('i', 'fas fa-chevron-right'); ti.setAttribute('aria-hidden', 'true');
    tab.appendChild(ti);
    var panel = el('div', 'gju-edge__panel');
    panel.id = 'gjuEdgePanel';
    panel.hidden = true;
    var close = el('button', 'gju-edge__close');
    close.type = 'button';
    close.setAttribute('aria-label', 'Close');
    close.textContent = '\u2715';
    var host = el('aside');
    panel.appendChild(close);
    panel.appendChild(host);
    document.body.appendChild(tab);
    document.body.appendChild(panel);
    var state = null;
    function open() {
      if (!state) {
        /* Built only on the first tap, so nothing loads or counts until the visitor asks for it. */
        state = build(host, 'edge', 0);
        if (state.rotating) fill(state, rankList(poolFor('edge', modeOf('edge'), liveDyn)));
      }
      panel.hidden = false;
      requestAnimationFrame(function () { panel.classList.add('is-open'); });
      tab.setAttribute('aria-expanded', 'true');
      tab.classList.add('is-open');
      state.visible = true;
      if (state.rotating && state.list.length) { var c = state.list[state.index]; if (!state.seen[c.id]) { state.seen[c.id] = true; track('house_ad_view', 'edge', c); } }
      else if (!state.rotating && !state.seen.slot) { state.seen.slot = true; send([state.key, 'edge', CONTEXT, 'v']); }
      close.focus();
    }
    function shut() {
      panel.classList.remove('is-open');
      tab.setAttribute('aria-expanded', 'false');
      tab.classList.remove('is-open');
      if (state) state.visible = false;
      setTimeout(function () { if (!panel.classList.contains('is-open')) panel.hidden = true; }, 260);
    }
    tab.addEventListener('click', function () { if (panel.hidden) open(); else shut(); });
    close.addEventListener('click', function () { shut(); tab.focus(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !panel.hidden) { shut(); tab.focus(); } });
    document.addEventListener('click', function (e) { if (!panel.hidden && !panel.contains(e.target) && !tab.contains(e.target)) shut(); });
  }

  /* ------------------------------------------------------------ bottom bar */
  function placeBottom() {
    var want = CFG && CFG.bottom ? (isPhone ? CFG.bottom.mobile : CFG.bottom.desktop) : false;
    if (!want || modeOf('bottom') === 'off') return;
    try { if (sessionStorage.getItem('gju_bottom_closed') === '1') return; } catch (e) { /* ignore */ }
    var delay = CFG.bottom.delay_ms || 0;
    var started = false;
    /* The cookie consent banner also sits at the bottom: wait until the visitor has answered it. */
    function consentOpen() {
      var c = document.getElementById('gjuCookieConsent');
      if (!c || !c.isConnected || c.hidden) return false;
      var st = window.getComputedStyle(c);
      return st.display !== 'none' && st.visibility !== 'hidden' && c.getBoundingClientRect().height > 0;
    }
    function go() {
      if (started) return;
      if (consentOpen()) { setTimeout(go, 1500); return; }
      started = true;
      var bar = el('div', 'gju-bottom');
      var host = el('aside');
      var close = el('button', 'gju-bottom__close');
      close.type = 'button';
      close.setAttribute('aria-label', 'Close ad');
      close.textContent = '\u2715';
      bar.appendChild(host);
      bar.appendChild(close);
      var state = build(host, 'bottom', 0);
      if (state.rotating) {
        fill(state, rankList(poolFor('bottom', modeOf('bottom'), liveDyn)));
        if (!state.list.length) return;
      }
      document.body.appendChild(bar);
      var h = bar.offsetHeight;
      var pad = parseFloat(window.getComputedStyle(document.body).paddingBottom) || 0;
      document.body.style.paddingBottom = (pad + h) + 'px';
      requestAnimationFrame(function () { bar.classList.add('is-open'); });
      var hold = setInterval(function () {
        if (!bar.isConnected) { clearInterval(hold); return; }
        bar.classList.toggle('is-open', !consentOpen());
      }, 1500);
      state.visible = true;
      if (state.rotating) { var c = state.list[state.index]; state.seen[c.id] = true; track('house_ad_view', 'bottom', c); }
      else { send([state.key, 'bottom', CONTEXT, 'v']); }
      close.addEventListener('click', function () {
        bar.remove();
        document.body.style.paddingBottom = pad ? pad + 'px' : '';
        state.visible = false;
        try { sessionStorage.setItem('gju_bottom_closed', '1'); } catch (e) { /* ignore */ }
      });
    }
    /* Only after the visitor has started reading: the delay has passed and they have scrolled. */
    var timeUp = false, scrolled = false;
    setTimeout(function () { timeUp = true; if (scrolled) go(); }, delay);
    window.addEventListener('scroll', function onScroll() {
      if (window.scrollY < 120) return;
      scrolled = true;
      window.removeEventListener('scroll', onScroll);
      if (timeUp) go();
    }, { passive: true });
  }

  /* ------------------------------------------------------------ live tests first */
  var liveDyn = null;
  function fmt(iso) {
    try {
      return new Date(iso).toLocaleString('en-IN', { timeZone: TZ, day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true });
    } catch (e) { return ''; }
  }
  function feeText(t) {
    return t.is_free ? 'Free entry' : (t.fee_rupees ? 'Entry \u20B9' + Math.floor(t.fee_rupees) : 'Paid test');
  }
  function liveCreative(t) {
    var live = t.status === 'live';
    var sub = live ? 'The test is running now. Registered candidates can start.'
      : 'Test: ' + fmt(t.start_iso) + ' \u00B7 ' + feeText(t) + (t.seats_left != null ? ' \u00B7 ' + t.seats_left + ' seats left' : '');
    var points = live
      ? ['Same paper for everyone', 'Live leaderboard', 'Result after verification']
      : [(t.registration_end_iso ? 'Closes ' + fmt(t.registration_end_iso) : 'Limited seats'), 'Real timer + leaderboard', 'Rank among all aspirants'];
    return {
      id: (live ? 'live-' : 'reg-') + (t.id || t.slug || t.title), key: 'b:live-feed', kind: 'house', theme: live ? 'red' : 'green',
      icon: live ? 'fa-bolt' : 'fa-stopwatch',
      tag: live ? 'LIVE NOW' : 'REGISTRATION OPEN',
      title: t.title, sub: sub, points: points,
      moto: live ? 'अभी शुरू करें, रैंक का पता आज ही!' : 'सीट भरने से पहले रजिस्टर करें!',
      cta: live ? 'Start test' : 'Register Now',
      href: LIVE_BASE + (live ? (t.instructions_path || '') : (t.register_path || '')),
      topics: [], base: live ? 30 : 20, liveNow: true, pulse: live ? 'live' : 'open'
    };
  }

  /* ------------------------------------------------------------ place (runs at once) */
  function drop(host) {
    var n = host.parentNode && host.parentNode.classList && host.parentNode.classList.contains('gju-house-li') ? host.parentNode : host;
    n.__dropped = host.__dropped = true;
    if (n.parentNode) n.parentNode.removeChild(n);
  }
  function reserve(host, slot) {
    /* Give the empty slot its final height now (CSS min-height), before any creative loads. */
    host.classList.add('gju-house', 'gju-house--' + slot);
    if (slot === 'lead') sizeLead(host);
  }
  function place(cfg) {
    var leads = [], inline = [];
    var OTHER = { listing: placeListing, score: placeScore, tool: placeTool, hubpage: placeHubPage, home: placeHome }[CONTEXT];
    if (OTHER) {
      var got = OTHER();
      leads = got.leads; inline = got.rects;
    } else {
      inline = { hub: placeHub, jobs: placeJobs, quiz: placeQuiz, typing: placeTyping, rank: placeRank }[CONTEXT]();
      var one = modeOf('lead', cfg) !== 'off' && CONTEXT !== 'quiz' ? placeLead() : null;
      if (one) leads = [one];
    }
    if (modeOf('rect', cfg) === 'off') { inline.forEach(drop); inline = []; }
    if (modeOf('lead', cfg) === 'off') { leads.forEach(drop); leads = []; }
    /* Nothing in the first screen, and at most MAX_IN_CONTENT slots in the content. */
    var items = leads.map(function (h) { return { h: h, slot: 'lead' }; })
      .concat(inline.map(function (h) { return { h: h, slot: 'rect' }; }))
      .filter(function (x) {
        if (!x.h.isConnected) return x.slot === 'lead'; /* listing rows are seated later, always deep in the list */
        var top = x.h.getBoundingClientRect().top + window.scrollY;
        if (top < window.innerHeight) { drop(x.h); return false; }
        return true;
      })
      .sort(function (a, b) {
        if (!a.h.isConnected || !b.h.isConnected) return 0;
        return a.h.compareDocumentPosition(b.h) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
      });
    items.slice(MAX_IN_CONTENT).forEach(function (x) { drop(x.h); });
    items = items.slice(0, MAX_IN_CONTENT);
    items.forEach(function (x) { reserve(x.h, x.slot); });
    var sky = modeOf('sky', cfg) !== 'off' ? placeSky() : null;
    if (sky) reserve(sky, 'sky');
    return { items: items, sky: sky };
  }

  /* ------------------------------------------------------------ start (final settings) */
  function start(cfg, placed) {
    setCfg(cfg);
    var built = [];
    var n = 0;
    var all = placed.items.slice();
    if (placed.sky) all.splice(0, 0, { h: placed.sky, slot: 'sky' });
    if (CFG && CFG.enabled === false) {
      /* Master switch off: take the slots away, except one the visitor is already looking at. */
      all.forEach(function (x) { if (!onOrAboveScreen(x.h) || x.slot === 'sky') drop(x.h); else build(x.h, x.slot, 0, 'house'); });
      return;
    }
    /* Different starting creative per slot, so two slots on screen never match. */
    all.forEach(function (x) {
      var mode = modeOf(x.slot);
      if (mode === 'off') {
        if (x.slot === 'sky' || !x.h.isConnected || !onOrAboveScreen(x.h)) { drop(x.h); return; }
        mode = 'house'; /* already on screen: keep the space, show a house promo */
      }
      var s = build(x.h, x.slot, x.slot === 'sky' ? n : n * 2, mode);
      s.order = n++;
      built.push(s);
    });

    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          built.forEach(function (s) {
            if (s.host !== en.target) return;
            s.visible = en.isIntersecting;
            if (s.visible && s.slot === 'lead' && s.rotating) sizeLead(s.host);
            if (!s.visible) return;
            if (s.rotating && s.list.length) {
              var c = s.list[s.index];
              if (!s.seen[c.id]) { s.seen[c.id] = true; track('house_ad_view', s.slot, c); }
            } else if (!s.rotating && !s.seen.slot) { s.seen.slot = true; send([s.key, s.slot, CONTEXT, 'v']); }
          });
        });
      }, { threshold: 0.5 });
      built.forEach(function (s) { io.observe(s.host); });
    } else {
      built.forEach(function (s) { s.visible = true; });
    }

    function fillAll() {
      built.forEach(function (s) { if (s.rotating) fill(s, rankList(poolFor(s.slot, s.mode, liveDyn))); });
    }
    fillAll();
    setInterval(tick, (CFG && CFG.rotate_ms) || 8000);
    placeEdge();
    placeBottom();

    /* Put an open / live test first in house slots. */
    var anyHouse = ['rect', 'sky', 'lead', 'edge', 'bottom'].some(function (sl) { var m = modeOf(sl); return m === 'house' || m === 'mix'; });
    var feedOff = CFG && ((CFG.builtin === false) || (CFG.builtin_off || []).indexOf('live-feed') !== -1);
    if (!anyHouse || feedOff) return;
    fetch(FEED, { headers: { Accept: 'application/json' } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (!d || !d.ok || !Array.isArray(d.tests) || !d.tests.length) return;
        var picked = d.tests.filter(function (x) { return x.status === 'live' || x.registration_open === true; }).slice(0, 3);
        if (!picked.length) return;
        var dyn = picked.map(liveCreative);
        var text = pageText();
        dyn.forEach(function (c, i) { if (/sub-inspector|upsi|police/i.test(picked[i].title) && TOPICS.police.test(text)) c.base += 5; if (/ssc/i.test(picked[i].title) && TOPICS.ssc.test(text)) c.base += 5; });
        liveDyn = dyn;
        built.forEach(function (s) {
          if (!s.rotating) return;
          var m = s.mode;
          if (m !== 'house' && m !== 'mix') return;
          s.index = s.order % dyn.length;
          fill(s, rankList(poolFor(s.slot, m, dyn)));
        });
      })
      .catch(function () { /* keep static creatives */ });
  }

  var early = savedConfig();
  if (early && early.enabled === false) {
    loadConfig().then(function (cfg) { if (cfg && cfg.enabled !== false) start(cfg, place(cfg)); });
    return;
  }
  setCfg(early);
  var placed = place(early);
  loadConfig().then(function (cfg) { start(cfg, placed); }, function () { start(null, placed); });
})();
