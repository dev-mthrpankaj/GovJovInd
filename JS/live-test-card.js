/* UP SI live test card for the UPSI PYQ page.
   Reads the public live-test feed and shows the most useful state:
   live now -> registration open -> registration closed / not open yet
   -> last held test's result -> practice fallback. Never shows an empty box. */
(function () {
  'use strict';

  var BASE = 'https://test.govjobupdates.com/live-test/';
  var FEED = BASE + 'upcoming-tests.php';
  var QUIZ = 'https://govjobupdates.com/HTML/police-quizzes.html';
  var TITLE_MATCH = /sub-inspector|sub inspector|upsi|up\s+si/i;
  var TRACKING = { source: 'pyq_page', campaign: 'upsi_weekly' };
  var TZ = 'Asia/Kolkata';

  function make(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function trackedUrl(path, medium) {
    var url = new URL(BASE + (path || ''));
    url.searchParams.set('utm_source', TRACKING.source);
    url.searchParams.set('utm_medium', medium);
    url.searchParams.set('utm_campaign', TRACKING.campaign);
    return url.href;
  }

  function link(text, href, className, sameTab) {
    var a = make('a', className, text);
    a.href = href;
    if (!sameTab) { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
    return a;
  }

  function fmt(iso, withTime) {
    try {
      var opts = { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short' };
      if (withTime) { opts.hour = 'numeric'; opts.minute = '2-digit'; opts.hour12 = true; }
      else { opts.year = 'numeric'; }
      return new Date(iso).toLocaleString('en-IN', opts);
    } catch (e) { return ''; }
  }

  function matches(t) {
    return t && typeof t.title === 'string' && TITLE_MATCH.test(t.title);
  }

  /* Pick what to show. Returns {kind, test}. */
  function pick(data) {
    var now = Date.now();
    var tests = (Array.isArray(data.tests) ? data.tests : []).filter(matches);
    var recent = (Array.isArray(data.recent) ? data.recent : []).filter(matches);

    var live = tests.filter(function (t) { return t.status === 'live'; })[0];
    if (live) return { kind: 'live', test: live };

    var upcoming = tests
      .filter(function (t) { var s = Date.parse(t.start_iso); return Number.isFinite(s) && s >= now; })
      .sort(function (a, b) { return Date.parse(a.start_iso) - Date.parse(b.start_iso); });
    var open = upcoming.filter(function (t) { return t.registration_open === true; })[0];
    if (open) return { kind: 'open', test: open };
    if (upcoming[0]) return { kind: 'closed', test: upcoming[0] };

    if (recent[0]) return { kind: recent[0].result_published ? 'result' : 'awaited', test: recent[0] };
    return { kind: 'none', test: null };
  }

  var LABELS = {
    live: 'LIVE NOW',
    open: 'Registration Open',
    closed: 'Upcoming',
    result: 'Result Published',
    awaited: 'Result Awaited',
    none: 'Practice'
  };

  function closedNote(t) {
    var reason = t.registration_reason;
    if (reason === 'not_started' && t.registration_start_iso) return 'Registration opens ' + fmt(t.registration_start_iso, true);
    if (reason === 'full') return 'All seats are filled';
    return 'Registration closed';
  }

  function actions(kind, t, medium) {
    var row = make('div', medium === 'banner' ? 'lt-banner__links' : 'lt-card__links');
    if (kind === 'live') {
      row.appendChild(link('Start Live Test', trackedUrl(t.instructions_path || '', medium), 'lt-link-button lt-link-button--live'));
    } else if (kind === 'open') {
      row.appendChild(link(t.is_free ? 'Register Free' : 'Register Now', trackedUrl(t.register_path, medium), 'lt-link-button'));
    } else if (kind === 'result') {
      row.appendChild(link('Check Result', trackedUrl(t.result_path, medium), 'lt-link-button'));
      if (t.leaderboard_path) row.appendChild(link('Leaderboard', trackedUrl(t.leaderboard_path, medium)));
    } else {
      row.appendChild(link('Practise free Police quiz', QUIZ, 'lt-link-button', true));
    }
    row.appendChild(link('All tests', trackedUrl('', medium)));
    return row;
  }

  function detailText(kind, t) {
    if (!t) return 'The next UP SI live test will appear here as soon as it is announced. Until then, practise with free Police quizzes.';
    var parts = [];
    if (kind === 'live') parts.push('Started ' + fmt(t.start_iso, true) + '. Registered candidates can start now.');
    if (kind === 'open') {
      parts.push('Test: ' + fmt(t.start_iso, true));
      if (t.seats_left !== null && t.seats_left !== undefined) parts.push(t.seats_left + ' seats left');
      if (t.registration_end_iso) parts.push('Registration closes ' + fmt(t.registration_end_iso, true));
    }
    if (kind === 'closed') { parts.push('Test: ' + fmt(t.start_iso, true)); parts.push(closedNote(t)); }
    if (kind === 'result') parts.push('Exam held on ' + fmt(t.start_iso, false) + '. Check your score and rank.');
    if (kind === 'awaited') parts.push('Exam held on ' + fmt(t.start_iso, false) + '. Result will be published after verification.');
    return parts.join(' · ');
  }

  function render(root, choice) {
    var content = root.querySelector('[data-live-test-content]');
    if (!content) return;
    var medium = root.dataset.placement || 'card';
    var kind = choice.kind;
    var t = choice.test;
    content.textContent = '';
    root.setAttribute('data-state', kind);

    var badge = make('span', (medium === 'banner' ? 'lt-banner__badge' : 'lt-card__badge') + ' lt-state lt-state--' + kind, LABELS[kind]);
    if (medium === 'banner') {
      content.appendChild(badge);
      if (t) content.appendChild(make('span', 'lt-banner__name', t.title));
      if (t && kind !== 'result' && kind !== 'awaited') content.appendChild(make('span', 'lt-banner__date', fmt(t.start_iso, true)));
    } else {
      var head = make('div', 'lt-card__head');
      head.appendChild(badge);
      if (t && t.is_free) head.appendChild(make('span', 'lt-card__badge', 'Free'));
      content.appendChild(head);
      if (t) content.appendChild(make('h3', 'lt-card__name', t.title));
      content.appendChild(make('p', 'lt-card__details', detailText(kind, t)));
    }
    content.appendChild(actions(kind, t, medium));
  }

  var roots = Array.prototype.slice.call(document.querySelectorAll('[data-live-test-card]'));
  if (!roots.length) return;

  var controller = 'AbortController' in window ? new AbortController() : null;
  var timer = setTimeout(function () { if (controller) controller.abort(); }, 7000);

  fetch(FEED, { headers: { Accept: 'application/json' }, signal: controller ? controller.signal : undefined })
    .then(function (r) { if (!r.ok) throw new Error('Bad feed response'); return r.json(); })
    .then(function (data) {
      clearTimeout(timer);
      if (!data || !data.ok) throw new Error('Invalid feed data');
      var choice = pick(data);
      roots.forEach(function (root) { render(root, choice); });
    })
    .catch(function () {
      clearTimeout(timer);
      roots.forEach(function (root) { render(root, { kind: 'none', test: null }); });
    });
})();
