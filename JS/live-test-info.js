/* Upcoming tests: live public feed from the portal, grouped Free first, then Paid.
   Falls back to a portal link if the feed is unavailable. */
(function () {
  'use strict';
  var root = document.getElementById('ltiUpcoming');
  if (!root) return;
  var BASE = 'https://test.govjobupdates.com/live-test/';
  var FEED = BASE + 'upcoming-tests.php';
  var TZ = 'Asia/Kolkata';

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  }
  function icon(name) { var i = el('i', 'fas ' + name); i.setAttribute('aria-hidden', 'true'); return i; }
  function inr(n) { return '\u20B9' + Math.floor(n).toLocaleString('en-IN'); }
  function fmtDate(iso) {
    try {
      return new Date(iso).toLocaleString('en-IN', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true });
    } catch (e) { return ''; }
  }
  function link(cls, text, href) {
    var a = el('a', cls, text);
    a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer';
    return a;
  }
  function state(msg, withLink) {
    root.textContent = '';
    var box = el('div', 'lti-up__state');
    box.appendChild(el('p', '', msg));
    if (withLink) {
      var a = link('lti-btn lti-btn--blue lti-btn--sm', 'Open Live Test Portal', BASE);
      a.style.maxWidth = '280px'; a.style.margin = '1rem auto 0';
      box.appendChild(a);
    }
    root.appendChild(box);
  }

  function card(t) {
    var free = !!t.is_free;
    var c = el('article', 'lti-test ' + (free ? 'lti-test--free' : 'lti-test--paid'));
    var top = el('div', 'lti-test__top');
    top.appendChild(el('span', 'lti-badge ' + (free ? 'lti-badge--free' : 'lti-badge--paid'), free ? 'FREE ENTRY' : 'Entry ' + inr(t.fee_rupees)));
    top.appendChild(el('span', 'lti-badge' + (t.status === 'live' ? ' lti-badge--live' : ''), t.status_label));
    c.appendChild(top);

    c.appendChild(el('h3', '', t.title));
    if (free) c.appendChild(el('p', 'lti-test__freenote', 'Free practice with a real leaderboard.'));

    var meta = el('div', 'lti-test__meta');
    var r1 = el('span'); r1.appendChild(icon('fa-calendar-days')); r1.appendChild(document.createTextNode(' ' + fmtDate(t.start_iso)));
    var r2 = el('span'); r2.appendChild(icon('fa-stopwatch')); r2.appendChild(document.createTextNode(' ' + t.duration_minutes + ' min \u00B7 +' + t.marks_per_correct + ' / \u2212' + t.negative_marks));
    meta.appendChild(r1); meta.appendChild(r2);
    if (t.registration_open) {
      var r3 = el('span'); r3.appendChild(icon('fa-hourglass-half')); r3.appendChild(document.createTextNode(' Registration closes ' + fmtDate(t.registration_end_iso)));
      meta.appendChild(r3);
    }
    c.appendChild(meta);

    if (t.seats_total > 0) {
      var pct = Math.min(100, Math.round((t.seats_filled / t.seats_total) * 100));
      var low = t.seats_left !== null && t.seats_left <= Math.max(5, Math.ceil(t.seats_total * 0.2));
      var bar = el('div', 'lti-seatbar' + (low ? ' is-low' : ''));
      var fill = el('span'); fill.style.width = pct + '%'; bar.appendChild(fill);
      bar.setAttribute('role', 'img'); bar.setAttribute('aria-label', pct + ' percent seats filled');
      var seats = el('div', 'lti-seats');
      seats.appendChild(el('span', '', t.seats_filled + '/' + t.seats_total + ' seats filled'));
      seats.appendChild(el('span', low ? 'is-low' : '', t.seats_left === 0 ? 'Seats full' : (low ? 'Only ' + t.seats_left + ' left' : t.seats_left + ' left')));
      c.appendChild(bar); c.appendChild(seats);
    }

    var btn;
    if (t.registration_open) {
      btn = link('lti-btn lti-btn--sm ' + (free ? 'lti-btn--green' : 'lti-btn--gold'), free ? 'Register Free' : 'Register Now', BASE + t.register_path);
    } else if (t.status === 'live') {
      btn = link('lti-btn lti-btn--blue lti-btn--sm', 'Open Portal', BASE);
    } else {
      var label = { not_started: 'Registration opens ' + fmtDate(t.registration_start_iso), full: 'All seats filled', ended: 'Registration closed' }[t.registration_reason] || 'Not open yet';
      btn = el('span', 'lti-btn lti-btn--off lti-btn--sm', label);
    }
    c.appendChild(btn);
    return c;
  }

  function group(kind, tests, hasOther) {
    var free = kind === 'free';
    var g = el('div', 'lti-group lti-group--' + kind);
    g.id = free ? 'free-tests' : 'paid-tests';
    var head = el('div', 'lti-group__head');
    var h = el('h3', '', free ? 'Free Live Tests: join at \u20B90' : 'Paid Live Tests');
    var sub = el('p', '', free
      ? 'No fee. Same paper, same timer, real rank on the leaderboard. The best way to try a Live Test.'
      : 'Same paper and timer for everyone, with a ranked leaderboard and a detailed report.');
    head.appendChild(h); head.appendChild(sub);
    g.appendChild(head);
    var grid = el('div', 'lti-up__grid');
    tests.forEach(function (t) { grid.appendChild(card(t)); });
    g.appendChild(grid);
    if (free && hasOther) {
      var nudge = el('p', 'lti-group__next');
      nudge.appendChild(icon('fa-arrow-down'));
      nudge.appendChild(document.createTextNode(' Want a bigger challenge? '));
      var a = el('a', '', 'See paid tests');
      a.href = '#paid-tests';
      nudge.appendChild(a);
      g.appendChild(nudge);
    }
    return g;
  }

  var ctrl = ('AbortController' in window) ? new AbortController() : null;
  var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 7000);
  fetch(FEED, { headers: { Accept: 'application/json' }, signal: ctrl ? ctrl.signal : undefined })
    .then(function (r) { if (!r.ok) throw new Error('bad status'); return r.json(); })
    .then(function (d) {
      clearTimeout(timer);
      if (!d || !d.ok || !Array.isArray(d.tests)) throw new Error('bad data');
      if (!d.tests.length) { state('No upcoming test is announced right now. Check back soon, or follow our channels for the next Live Test.', true); return; }
      var freeTests = d.tests.filter(function (t) { return t.is_free; });
      var paidTests = d.tests.filter(function (t) { return !t.is_free; });
      root.textContent = '';
      root.classList.add('is-grouped');
      if (freeTests.length) root.appendChild(group('free', freeTests, paidTests.length > 0));
      if (paidTests.length) root.appendChild(group('paid', paidTests, false));
    })
    .catch(function () {
      clearTimeout(timer);
      state('Could not load the test list right now. Open the portal to see current tests, fees and seats.', true);
    });
})();
