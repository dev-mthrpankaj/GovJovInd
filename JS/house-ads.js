/* GovJobUpdates house ads: our own quizzes, live tests and tools, shown in
   fixed-size slots instead of third-party ad networks.
   - Student Hub articles: 300x250 mid-article + before FAQ, 160x600 sticky skyscraper (slot in HTML)
   - Job pages: 300x250 after Important Links and after FAQ (never above the apply links)
   - Quiz category pages, typing test pages, rank predictors: 300x250 below the main tool
   Creatives are picked by page topic, rotate while on screen, and an open
   registration / live test is always shown first. No popups, no overlays. */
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

  /* Load the stylesheet when the page does not link it itself. */
  if (!document.querySelector('link[href*="house-ads.css"]')) {
    var css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = '/CSS/house-ads.css?v=ha-20261221j';
    document.head.appendChild(css);
  }

  /* Never promote the page the visitor is already on, or the tool they are using. */
  var EXCLUDE = { typing: ['typing'], rank: ['rank'], score: /rank-result/i.test(PATH) ? ['rank'] : [] }[CONTEXT] || [];
  if (/\/HTML\/rank-predictor\.html$/i.test(PATH)) EXCLUDE = ['rank'];
  if (/\/HTML\/quiz\.html$/i.test(PATH)) EXCLUDE = ['improve'];
  var lastKey = 0;
  document.addEventListener('keydown', function () { lastKey = Date.now(); }, true);

  var ROTATE_MS = 8000;
  var LIVE_BASE = 'https://test.govjobupdates.com/live-test/';
  var FEED = LIVE_BASE + 'upcoming-tests.php';
  var TZ = 'Asia/Kolkata';
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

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

  /* theme: blue | green | orange | purple | red | teal | navy */
  var CREATIVES = [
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

  function pageText() {
    var h1 = document.querySelector('h1');
    return [location.pathname, document.title, h1 ? h1.textContent : ''].join(' ');
  }

  function rank(list) {
    var text = pageText();
    list = list.filter(function (c) {
      if (EXCLUDE.indexOf(c.id) !== -1) return false;
      var h = c.href.replace(/^https?:\/\/[^/]+/, '').split('?')[0];
      return h.toLowerCase() !== PATH.toLowerCase();
    });
    var hits = {};
    Object.keys(TOPICS).forEach(function (k) { hits[k] = TOPICS[k].test(text); });
    return list
      .map(function (c, i) {
        var score = c.base + (c.liveNow ? 20 : 0);
        c.topics.forEach(function (t) { if (hits[t]) score += 4; });
        return { c: c, score: score, i: i };
      })
      .sort(function (a, b) { return b.score - a.score || a.i - b.i; })
      .slice(0, 8)
      .map(function (x) { return x.c; });
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }

  function track(name, slot, c) {
    try {
      if (window.GJU_ANALYTICS && typeof window.GJU_ANALYTICS.track === 'function') {
        window.GJU_ANALYTICS.track(name, { promo_id: c.id, promo_slot: slot, page_path: location.pathname });
      }
    } catch (e) { /* ignore */ }
  }

  function hrefFor(c, slot) {
    if (c.href.indexOf(LIVE_BASE) !== 0) return c.href;
    var u = new URL(c.href);
    u.searchParams.set('utm_source', CONTEXT === 'hub' ? 'student_hub' : CONTEXT + '_page');
    u.searchParams.set('utm_term', PATH.split('/').pop().replace(/\.html$/, '') || 'home');
    u.searchParams.set('utm_medium', 'house_ad_' + slot);
    u.searchParams.set('utm_campaign', c.id);
    u.searchParams.set('utm_content', location.pathname.split('/').pop().replace(/\.html$/, ''));
    return u.href;
  }

  function creativeNode(c, slot) {
    var a = el('a', 'gju-house__ad gju-house__ad--' + c.theme);
    a.href = hrefFor(c, slot);
    if (/^https?:/.test(a.getAttribute('href'))) { a.target = '_blank'; a.rel = 'noopener'; }
    a.setAttribute('data-promo', c.id);
    var ic = el('i', 'fas ' + c.icon + ' gju-house__bg'); ic.setAttribute('aria-hidden', 'true');
    a.appendChild(ic);
    var tag = el('span', 'gju-house__tag' + (c.pulse === 'live' ? ' is-live' : (c.pulse === 'open' ? ' is-open' : '')), c.tag);
    a.appendChild(tag);
    var icon = el('span', 'gju-house__icon'); var i2 = el('i', 'fas ' + c.icon); i2.setAttribute('aria-hidden', 'true'); icon.appendChild(i2);
    a.appendChild(icon);
    a.appendChild(el('strong', 'gju-house__title', c.title));
    a.appendChild(el('span', 'gju-house__sub', c.sub));
    if (c.moto) a.appendChild(el('em', 'gju-house__moto', c.moto));
    if (slot === 'sky' && c.points) {
      var ul = el('ul', 'gju-house__points');
      c.points.forEach(function (p) { ul.appendChild(el('li', '', p)); });
      a.appendChild(ul);
    }
    a.appendChild(el('span', 'gju-house__cta', c.cta + ' \u2192'));
    a.addEventListener('click', function () { track('house_ad_click', slot, c); });
    return a;
  }

  var slots = [];

  /* 728x90 when the column is wide enough, else 320x100. Re-checked when the slot
     becomes visible, because some pages (rank result) start hidden. */
  function sizeLead(host) {
    var w = host.parentNode ? host.parentNode.clientWidth : 0;
    if (!w) { if (!host.classList.contains('is-wide')) host.classList.add('is-narrow'); return; }
    var wide = w >= 760;
    host.classList.toggle('is-wide', wide);
    host.classList.toggle('is-narrow', !wide);
  }

  function buildSlot(host, slot, offset) {
    host.textContent = '';
    host.classList.add('gju-house', 'gju-house--' + slot);
    if (slot === 'lead') sizeLead(host);
    host.setAttribute('role', 'complementary');
    host.setAttribute('aria-label', 'GovJobUpdates promotion');
    var label = el('span', 'gju-house__label', 'GovJobUpdates');
    var stage = el('div', 'gju-house__stage');
    var dots = el('div', 'gju-house__dots');
    host.appendChild(label);
    host.appendChild(stage);
    host.appendChild(dots);
    var state = { host: host, slot: slot, stage: stage, dots: dots, list: [], index: offset, offset: offset, visible: false, paused: false, timer: null, seen: {} };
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
    var node = creativeNode(c, state.slot);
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

  function fill(state, list) {
    state.list = list;
    state.dots.textContent = '';
    list.forEach(function (c, i) {
      var b = el('button', 'gju-house__dot');
      b.type = 'button';
      b.setAttribute('aria-label', 'Show promotion ' + (i + 1) + ' of ' + list.length);
      b.addEventListener('click', function () { show(state, i); });
      state.dots.appendChild(b);
    });
    show(state, state.index);
  }

  function tick() {
    if (document.hidden || Date.now() - lastKey < 20000) return;
    slots.forEach(function (s) { if (s.visible && !s.paused && s.list.length > 1) show(s, s.index + 1); });
  }

  /* ---- Slot placement ---- */
  function contentBlocks() {
    return Array.prototype.filter.call(content.children, function (n) {
      return n.tagName === 'SECTION' || n.tagName === 'H2';
    });
  }

  function after(node, slot) {
    if (node && node.parentNode) { node.parentNode.insertBefore(slot, node.nextSibling); return true; }
    return false;
  }

  /* ---- Leaderboard (728x90 desktop, 320x100 mobile), near the top of the page ---- */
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

  /* ---- Other pages: returns { leads: [...], rects: [...] } ---- */
  function q(sel) { return content.querySelector(sel); }

  function placeListing() {
    var leads = [], rects = [];
    /* Two leaderboards inside the list (after the 8th and 25th item), kept in place
       when the page's filters re-render the list. */
    var holder = q('#admitcardListings, #jobListings, .listing-cards, .job-listings');
    var inList = [el('li', 'gju-house-li'), el('li', 'gju-house-li')];
    inList.forEach(function (li) { li.appendChild(el('aside')); });
    function seat() {
      var list = holder && holder.querySelector('ul.lr-list, ul');
      if (!list) return;
      var items = Array.prototype.filter.call(list.children, function (n) { return !n.classList.contains('gju-house-li'); });
      [8, 25].forEach(function (pos, i) {
        var li = inList[i];
        if (items.length > pos) { if (li.parentNode !== list || li.previousElementSibling !== items[pos - 1]) list.insertBefore(li, items[pos]); }
        else if (li.parentNode) li.parentNode.removeChild(li);
      });
    }
    seat();
    if (holder && 'MutationObserver' in window) {
      var busy = false;
      new MutationObserver(function () { if (busy) return; busy = true; requestAnimationFrame(function () { seat(); busy = false; }); })
        .observe(holder, { childList: true, subtree: true });
    }
    inList.forEach(function (li) { leads.push(li.firstChild); });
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
    /* Away from the tool's upload / download buttons: after the first help section. */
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

  var sideSlots = [];
  function placeJobs() {
    /* 160x600 skyscraper at the top of the sidebar on desktop (space is reserved in
       job-detail-lifecycle.css, so nothing moves), above the sticky Quick Navigation card. */
    var side = document.querySelector('.gjd-sidebar');
    if (side && window.matchMedia('(min-width: 1051px)').matches) {
      var sq = el('aside', 'gju-house--side');
      side.insertBefore(sq, side.firstChild);
      sideSlots.push(sq);
    }
    /* Rectangle after Important Links; the leaderboard goes after the FAQ. */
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

  /* Skyscraper: sits in the empty page margin right of the content on wide screens,
     so adding it never moves or narrows the page. 160x600 when there is room,
     120x600 on common 1440-1536px screens, nothing on smaller screens. */
  var sky = null;
  var railHost = CONTEXT === 'hub' ? document.querySelector('main.blog-article-page .article-layout') :
                 CONTEXT === 'jobs' ? null : content; /* job pages get their skyscraper in the sidebar */
  if (railHost && window.matchMedia('(min-width: 1100px)').matches) {
    var hr = railHost.getBoundingClientRect();
    var edge = hr.right - (parseFloat(window.getComputedStyle(railHost).paddingRight) || 0);
    var room = document.documentElement.clientWidth - edge;
    var size = room >= 182 ? 'full' : (room >= 136 ? 'slim' : '');
    if (size) {
      var rail = el('div', 'gju-house-rail' + (size === 'slim' ? ' is-slim' : ''));
      rail.style.left = Math.round(edge - hr.left + (size === 'slim' ? 10 : 16)) + 'px';
      sky = el('div');
      rail.appendChild(sky);
      railHost.classList.add('has-house-rail');
      railHost.appendChild(rail);
    }
  }
  var skyOn = !!sky;
  var built = [];
  var leads = [], inline = [];
  var OTHER = { listing: placeListing, score: placeScore, tool: placeTool, hubpage: placeHubPage, home: placeHome }[CONTEXT];
  if (OTHER) {
    var got = OTHER();
    leads = got.leads; inline = got.rects;
  } else {
    inline = { hub: placeHub, jobs: placeJobs, quiz: placeQuiz, typing: placeTyping, rank: placeRank }[CONTEXT]();
    var one = placeLead();
    if (one) leads = [one];
  }
  /* Different starting creative per slot, so two slots on screen never match. */
  var n = 0;
  leads.forEach(function (h) { var ld = buildSlot(h, 'lead', n * 2); ld.order = n++; built.push(ld); });
  if (skyOn) { var sk = buildSlot(sky, 'sky', n); sk.order = n++; built.push(sk); }
  sideSlots.forEach(function (p) { var sq = buildSlot(p, 'sky', n * 2 + 1); sq.order = n++; built.push(sq); });
  inline.forEach(function (p) { var st = buildSlot(p, 'rect', n * 2); st.order = n++; built.push(st); });
  if (!built.length) return;

  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        built.forEach(function (s) {
          if (s.host === en.target) {
            s.visible = en.isIntersecting;
            if (s.visible && s.slot === 'lead') sizeLead(s.host);
            if (s.visible && s.list.length) {
              var c = s.list[s.index];
              if (!s.seen[c.id]) { s.seen[c.id] = true; track('house_ad_view', s.slot, c); }
            }
          }
        });
      });
    }, { threshold: 0.5 });
    built.forEach(function (s) { io.observe(s.host); });
  } else {
    built.forEach(function (s) { s.visible = true; });
  }

  var list = rank(CREATIVES.slice());
  built.forEach(function (s) { fill(s, list); });
  setInterval(tick, ROTATE_MS);

  /* ---- Live data: put a live / open test first ---- */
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
    var sub;
    if (live) {
      sub = 'The test is running now. Registered candidates can start.';
    } else {
      sub = 'Test: ' + fmt(t.start_iso) + ' \u00B7 ' + feeText(t) + (t.seats_left != null ? ' \u00B7 ' + t.seats_left + ' seats left' : '');
    }
    var points = live
      ? ['Same paper for everyone', 'Live leaderboard', 'Result after verification']
      : [(t.registration_end_iso ? 'Closes ' + fmt(t.registration_end_iso) : 'Limited seats'), 'Real timer + leaderboard', 'Rank among all aspirants'];
    return {
      id: (live ? 'live-' : 'reg-') + (t.id || t.slug || t.title), theme: live ? 'red' : 'green',
      icon: live ? 'fa-bolt' : 'fa-stopwatch',
      tag: live ? 'LIVE NOW' : 'REGISTRATION OPEN',
      title: t.title, sub: sub, points: points,
      moto: live ? 'अभी शुरू करें, रैंक का पता आज ही!' : 'सीट भरने से पहले रजिस्टर करें!',
      cta: live ? 'Start test' : 'Register Now',
      href: LIVE_BASE + (live ? (t.instructions_path || '') : (t.register_path || '')),
      topics: [], base: live ? 30 : 20, liveNow: true, pulse: live ? 'live' : 'open'
    };
  }

  fetch(FEED, { headers: { Accept: 'application/json' } })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (d) {
      if (!d || !d.ok || !Array.isArray(d.tests) || !d.tests.length) return;
      var picked = d.tests
        .filter(function (x) { return x.status === 'live' || x.registration_open === true; })
        .slice(0, 3);
      if (!picked.length) return;
      var dyn = picked.map(liveCreative);
      /* A test that matches the article's topic goes first. */
      var text = pageText();
      dyn.forEach(function (c, i) { if (/sub-inspector|upsi|police/i.test(picked[i].title) && TOPICS.police.test(text)) c.base += 5; if (/ssc/i.test(picked[i].title) && TOPICS.ssc.test(text)) c.base += 5; });
      var next = rank(dyn.concat(CREATIVES.filter(function (c) { return c.id !== 'live-portal'; })));
      /* Every slot opens on an open / live test, spread across them when there are several. */
      built.forEach(function (s) { s.index = s.order % dyn.length; fill(s, next); });
    })
    .catch(function () { /* keep static creatives */ });
})();
