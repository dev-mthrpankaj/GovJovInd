(function () {
  'use strict';

  var BASE = 'https://test.govjobupdates.com/live-test/';
  var FEED = BASE + 'upcoming-tests.php';
  var TELEGRAM = 'https://t.me/GovJobUpdates_official';
  var TITLE_MATCH = /sub-inspector|sub inspector|upsi|up\s+si/i;
  var TRACKING = {
    source: 'pyq_page',
    campaign: 'upsi_weekly'
  };
  var TZ = 'Asia/Kolkata';

  function make(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function trackedUrl(path, medium) {
    var url = new URL(BASE + path);
    url.searchParams.set('utm_source', TRACKING.source);
    url.searchParams.set('utm_medium', medium);
    url.searchParams.set('utm_campaign', TRACKING.campaign);
    return url.href;
  }

  function externalLink(text, href, className) {
    var link = make('a', className, text);
    link.href = href;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    return link;
  }

  function formatDate(iso) {
    return new Date(iso).toLocaleString('en-IN', {
      timeZone: TZ,
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true
    });
  }

  function renderFallback(root, message) {
    var content = root.querySelector('[data-live-test-content]');
    content.textContent = '';
    content.appendChild(make('p', '', message));
    var links = make('div', root.dataset.placement === 'banner' ? 'lt-banner__links' : 'lt-card__links');
    links.appendChild(externalLink('All tests', trackedUrl('', root.dataset.placement)));
    if (root.dataset.placement !== 'banner') {
      links.appendChild(externalLink('Telegram updates', TELEGRAM));
    }
    content.appendChild(links);
  }

  function renderTest(root, test) {
    var content = root.querySelector('[data-live-test-content]');
    var medium = root.dataset.placement;
    content.textContent = '';

    if (medium === 'banner') {
      content.appendChild(make('span', 'lt-banner__name', test.title));
      content.appendChild(make('span', 'lt-banner__date', formatDate(test.start_iso)));
      content.appendChild(make('span', 'lt-banner__badge', test.is_free ? 'Free' : 'Paid'));
      var bannerDetails = [];
      if (test.seats_left !== null && test.seats_left !== undefined) {
        bannerDetails.push(test.seats_left + ' seats left');
      }
      if (test.registration_end_iso) {
        bannerDetails.push('Closes ' + formatDate(test.registration_end_iso));
      }
      if (bannerDetails.length) content.appendChild(make('span', 'lt-banner__meta', bannerDetails.join(' · ')));
    } else {
      content.appendChild(make('h3', 'lt-card__name', test.title));
      var badge = make('span', 'lt-card__badge', test.is_free ? 'Free' : 'Paid');
      content.appendChild(badge);
      var details = make('p', 'lt-card__details', 'Test: ' + formatDate(test.start_iso));
      if (test.seats_left !== null && test.seats_left !== undefined) {
        details.appendChild(document.createTextNode(' · ' + test.seats_left + ' seats left'));
      }
      if (test.registration_end_iso) {
        details.appendChild(document.createTextNode(' · Registration closes ' + formatDate(test.registration_end_iso)));
      }
      content.appendChild(details);
    }

    var actions = make('div', medium === 'banner' ? 'lt-banner__links' : 'lt-card__links');
    if (test.registration_open) {
      actions.appendChild(externalLink('Register', trackedUrl(test.register_path, medium), 'lt-link-button'));
    }
    actions.appendChild(externalLink('All tests', trackedUrl('', medium)));
    content.appendChild(actions);
  }

  var roots = Array.prototype.slice.call(document.querySelectorAll('[data-live-test-card]'));
  if (!roots.length) return;

  var controller = 'AbortController' in window ? new AbortController() : null;
  var timer = setTimeout(function () {
    if (controller) controller.abort();
  }, 7000);

  fetch(FEED, {
    headers: { Accept: 'application/json' },
    signal: controller ? controller.signal : undefined
  })
    .then(function (response) {
      if (!response.ok) throw new Error('Bad feed response');
      return response.json();
    })
    .then(function (data) {
      clearTimeout(timer);
      if (!data || !data.ok || !Array.isArray(data.tests)) throw new Error('Invalid feed data');

      var now = Date.now();
      var test = data.tests
        .filter(function (item) {
          if (!item || typeof item.title !== 'string' || typeof item.register_path !== 'string') return false;
          var start = Date.parse(item.start_iso);
          return TITLE_MATCH.test(item.title) &&
            item.registration_open === true &&
            Number.isFinite(start) &&
            (start >= now || item.status === 'live');
        })
        .sort(function (a, b) { return Date.parse(a.start_iso) - Date.parse(b.start_iso); })[0];

      if (!test) {
        roots.forEach(function (root) {
          renderFallback(root, 'No upcoming UPSI test is listed right now.');
        });
        return;
      }
      roots.forEach(function (root) { renderTest(root, test); });
    })
    .catch(function () {
      clearTimeout(timer);
      roots.forEach(function (root) {
        renderFallback(root, 'Live test details could not be loaded. Check the portal for current tests.');
      });
    });
})();
