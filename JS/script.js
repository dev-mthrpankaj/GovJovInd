(() => {
const markPageLoaded = () => {
  document.body.classList.add('page-loaded');
  document.body.classList.remove('page-leaving');
};
const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const ADS_CONFIG = {
  // Enable only after advertising is approved and real ad units are configured.
  enabled: false,
  // Keep controlled ad slots off forms, personal-data tools, and content under review.
  blockedPages: [
    'rank-predictor.html',
    'scorecard.html',
    'documents.html',
    'up-certificate-services.html',
    'login.html',
    'register.html',
    'forgot-password.html',
    'profile.html',
    'dashboard.html',
    'contact.html',
    'quiz.html'
  ],
  // rank-result.html adds its own slot only after a complete result is rendered.
  inlineFrequency: 6
};
const CANDIDATE_SESSION_KEY = 'gju:candidate-session';
const VISITOR_ID_KEY = 'gju:visitor-id';
const VISITOR_API_FALLBACK_URL = 'https://script.google.com/macros/s/AKfycbyM6Xq_fq0axcmTvMTG3Xx0Dwy9h7wSbUDqsO7EvULeGLm0SAVWO0OrkmEEtKh_QBbE/exec';
const VISITOR_CONFIG = {
  enabled: false,
  heartbeatMs: 45000,
  timeoutMs: 6500
};
let transientVisitorId = '';

window.ADS_CONFIG = ADS_CONFIG;

const getCurrentPageName = () => {
  const pageName = window.location.pathname.split('/').pop();
  return decodeURIComponent(pageName || 'index.html').toLowerCase();
};

const getCurrentSectionPageName = () => {
  const path = window.location.pathname.replace(/\\/g, '/').toLowerCase();
  if (/\/rank-predictor(?:\/|$)/i.test(path)) return 'rank-predictor.html';
  if (/\/typing-test(?:\/|$)/i.test(path)) return 'typing-test/';
  return getCurrentPageName();
};

const isNotFoundPage = () => document.body?.classList.contains('not-found-page');

const getHtmlDepthFromRoot = () => {
  const path = window.location.pathname.replace(/\\/g, '/');
  // Count directory segments under site root so /jobs/foo.html → ../typing-test/
  // (not typing-test/ which wrongly resolves to /jobs/typing-test/).
  let parts = path.split('/').filter(Boolean);
  if (!parts.length) return 0;
  if (/\.[a-z0-9]+$/i.test(parts[parts.length - 1])) {
    parts = parts.slice(0, -1);
  }
  return parts.length;
};

const getRootPrefix = () => '../'.repeat(getHtmlDepthFromRoot());

const getRootRelativeHref = (pathFromRoot) => {
  if (isNotFoundPage()) return `/${String(pathFromRoot).replace(/^\/+/, '')}`;

  return `${getRootPrefix()}${pathFromRoot}`;
};

const isAdsBlockedPage = () => {
  return !ADS_CONFIG.enabled || ADS_CONFIG.blockedPages.includes(getCurrentSectionPageName());
};

const createAdSlot = (variant, autoLocation) => {
  const slot = document.createElement('div');
  const isInline = variant === 'inline';
  slot.className = `ad-slot ${isInline ? 'ad-slot-inline' : 'ad-slot-top'}`;
  slot.dataset.adLocation = isInline ? 'inline' : 'top';
  slot.dataset.adPlaceholder = 'true';
  if (autoLocation) slot.dataset.adAuto = autoLocation;

  const label = document.createElement('span');
  label.className = 'ad-label';
  label.textContent = 'Advertisement';
  slot.appendChild(label);
  slot.appendChild(document.createComment(' Replace with Google AdSense ad unit after approval '));

  return slot;
};

const ensureDetailPageAds = () => {
  if (isAdsBlockedPage()) return;

  const path = window.location.pathname.replace(/\\/g, '/').toLowerCase();
  const pageName = getCurrentPageName();
  const isDetailPage = pageName === 'job-details.html'
    || path.includes('/job_details/html/')
    || path.includes('/admitcard_details/html/')
    || path.includes('/result_details/html/')
    || path.includes('/answerkey_details/html/');

  if (!isDetailPage) return;

  const main = document.querySelector('main');
  if (!main) return;

  const summaryCard = document.querySelector('.job-details-container .job-header, .job-detail-page > .job-header, .detail-grid > .highlight-card');
  if (summaryCard && !document.querySelector('.ad-slot[data-ad-auto="detail-summary"]')) {
    summaryCard.insertAdjacentElement('afterend', createAdSlot('top', 'detail-summary'));
  }

  const bottomHost = document.querySelector('.job-details-page') || main;
  if (bottomHost && !document.querySelector('.ad-slot[data-ad-auto="detail-bottom"]')) {
    bottomHost.appendChild(createAdSlot('inline', 'detail-bottom'));
  }
};

const applyAdControls = () => {
  if (isAdsBlockedPage()) {
    document.querySelectorAll('.ad-slot').forEach((slot) => slot.remove());
    document.body.classList.add('ads-blocked');
    return;
  }

  document.body.classList.add('ads-enabled');
  ensureDetailPageAds();
};

window.GovJobAds = {
  config: ADS_CONFIG,
  apply: applyAdControls,
  createSlot: createAdSlot,
  isBlockedPage: isAdsBlockedPage
};

const COOKIE_CONSENT_KEY = 'gju:cookie-consent:v1';

const hasCookieConsent = () => {
  try {
    return localStorage.getItem(COOKIE_CONSENT_KEY) === 'accepted';
  } catch {
    return true;
  }
};

const setCookieConsent = () => {
  try {
    localStorage.setItem(COOKIE_CONSENT_KEY, 'accepted');
  } catch {
    // If storage is unavailable, hide for the current page view.
  }
};

const initCookieConsentBanner = () => {
  if (hasCookieConsent() || document.getElementById('gjuCookieConsent')) return;

  const banner = document.createElement('section');
  const message = document.createElement('p');
  const link = document.createElement('a');
  const acceptButton = document.createElement('button');

  banner.id = 'gjuCookieConsent';
  banner.className = 'gju-cookie-consent';
  banner.setAttribute('role', 'region');
  banner.setAttribute('aria-label', 'Cookie consent');

  message.className = 'gju-cookie-consent__text';
  message.textContent = 'We use cookies and analytics to improve your experience. By continuing to use GovJobUpdates, you agree to our ';

  link.className = 'gju-cookie-consent__link';
  link.href = getRootRelativeHref('HTML/privacy-policy.html');
  link.textContent = 'Privacy Policy';

  acceptButton.className = 'gju-cookie-consent__button';
  acceptButton.type = 'button';
  acceptButton.textContent = 'Accept';
  acceptButton.addEventListener('click', () => {
    setCookieConsent();
    banner.hidden = true;
    document.body.classList.remove('gju-cookie-consent-visible');
  });

  message.append(link, '.');
  banner.append(message, acceptButton);
  document.body.appendChild(banner);
  document.body.classList.add('gju-cookie-consent-visible');
};

const getCandidateHeaderSession = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(CANDIDATE_SESSION_KEY) || sessionStorage.getItem(CANDIDATE_SESSION_KEY) || 'null');
    return saved && saved.userId ? saved : null;
  } catch {
    return null;
  }
};

const getCandidatePageHref = (pageName) => {
  if (isNotFoundPage()) return `/HTML/${pageName}`;

  const rankPredictorLink = document.querySelector('header a[href*="rank-predictor.html"]');
  const rankPredictorHref = rankPredictorLink?.getAttribute('href') || '';
  if (rankPredictorHref) return rankPredictorHref.replace(/rank-predictor\.html(?:[?#].*)?$/i, pageName);

  const path = window.location.pathname.replace(/\\/g, '/');
  if (/\/(?:Job_Details|AdmitCard_Details|Result_Details|AnswerKey_Details)\/HTML\/[^/]+\.html$/i.test(path)) return `../../HTML/${pageName}`;
  // Lifecycle job pages live under /jobs/ — HTML tools are one level up.
  if (/\/jobs(?:\/|$)/i.test(path)) return `../HTML/${pageName}`;
  const htmlDepth = getHtmlDepthFromRoot();
  if (htmlDepth) {
    // Pages already inside /HTML/… use sibling-relative links.
    if (/\/HTML(?:\/|$)/i.test(path)) {
      return `${'../'.repeat(Math.max(htmlDepth - 1, 0))}${pageName}`;
    }
    return `${'../'.repeat(htmlDepth)}HTML/${pageName}`;
  }
  return `HTML/${pageName}`;
};

const ensureHeaderAuthEntry = () => {
  const header = document.querySelector('header .header-container');
  if (!header) return;

  const loginHref = getCandidatePageHref('login.html');
  const dashboardHref = getCandidatePageHref('dashboard.html');
  const session = getCandidateHeaderSession();
  const existingActions = header.querySelector('.header-auth-actions');
  const existingLink = existingActions?.querySelector('[data-auth-entry], .header-login-btn');
  if (existingActions && existingLink) {
    existingLink.classList.toggle('is-active', Boolean(session));
    existingLink.href = session ? dashboardHref : loginHref;
    existingLink.setAttribute('aria-label', session ? 'Open candidate dashboard' : 'Login to candidate dashboard');
    existingLink.dataset.authEntry = '';
    existingLink.dataset.loginHref = loginHref;
    existingLink.dataset.dashboardHref = dashboardHref;
    const label = existingLink.querySelector('span');
    if (label) label.textContent = session ? 'Dashboard' : 'Login';
    window.CandidateAuth?.syncHeaderEntry?.(header);
    return;
  }
  const authActions = document.createElement('div');
  const authLink = document.createElement('a');
  const authIcon = document.createElement('i');
  const authLabel = document.createElement('span');

  authActions.className = 'header-auth-actions';
  authLink.className = `header-login-btn${session ? ' is-active' : ''}`;
  authLink.href = session ? dashboardHref : loginHref;
  authLink.setAttribute('aria-label', session ? 'Open candidate dashboard' : 'Login to candidate dashboard');
  authLink.dataset.authEntry = '';
  authLink.dataset.loginHref = loginHref;
  authLink.dataset.dashboardHref = dashboardHref;
  authIcon.className = 'fas fa-user-circle';
  authIcon.setAttribute('aria-hidden', 'true');
  authLabel.textContent = session ? 'Dashboard' : 'Login';

  authLink.append(authIcon, authLabel);
  authActions.appendChild(authLink);

  const nav = header.querySelector('nav');
  if (nav) nav.insertAdjacentElement('afterend', authActions);
  else header.appendChild(authActions);

  window.CandidateAuth?.syncHeaderEntry?.(header);
};

const getHomeHref = () => {
  if (isNotFoundPage()) return '/';

  const homeLink = document.querySelector('header a[href$="index.html"], header a[href="../index.html"], header a[href="../../index.html"]');
  if (homeLink) return homeLink.getAttribute('href');

  const path = window.location.pathname.replace(/\\/g, '/');
  if (/\/(?:Job_Details|AdmitCard_Details|Result_Details|AnswerKey_Details)\/HTML\/[^/]+\.html$/i.test(path)) return '../../index.html';
  const htmlDepth = getHtmlDepthFromRoot();
  if (htmlDepth) return `${'../'.repeat(htmlDepth)}index.html`;
  return 'index.html';
};

const getTypingTestHref = () => {
  if (isNotFoundPage()) return '/typing-test/';
  // Always climb to site root first — never nest under /jobs/ or other sections.
  const depth = getHtmlDepthFromRoot();
  if (!depth) return 'typing-test/';
  return `${'../'.repeat(depth)}typing-test/`;
};

const getSharedPageHref = (pageName) => {
  if (pageName === 'index.html') return getHomeHref();
  if (pageName === 'typing-test/' || pageName === 'typing-test') return getTypingTestHref();
  return getCandidatePageHref(pageName);
};

const getActivePageClass = (pageName) => {
  if (isNotFoundPage()) return '';

  const currentPage = getCurrentSectionPageName();
  const path = window.location.pathname.replace(/\\/g, '/').toLowerCase();
  if (pageName === 'student-hub.html' && /\/html\/student-hub\/[^/]+\.html$/i.test(path)) return ' class="active"';
  if ((pageName === 'typing-test/' || pageName === 'typing-test') && /\/typing-test(?:\/|$)/i.test(path)) return ' class="active"';

  return currentPage === pageName || (!currentPage && pageName === 'index.html') ? ' class="active"' : '';
};

const getHrefPageName = (href) => {
  try {
    const url = new URL(href, window.location.href);
    return decodeURIComponent(url.pathname.split('/').pop() || 'index.html').toLowerCase();
  } catch {
    return '';
  }
};

const normalizeHeaderActiveLinks = (navRoot = document.querySelector('header nav')) => {
  // Same rules as chrome_std.py: one highlighted item, decided by the page address.
  if (!navRoot) return;
  const links = Array.from(navRoot.querySelectorAll('a[href]'));
  const path = window.location.pathname.replace(/\\/g, '/').toLowerCase().replace(/index\.html$/, '');
  let label = '';
  if (!isNotFoundPage()) {
    if (path === '/' || path === '') label = 'Home';
    else if (/\/typing-test(?:\/|$)/.test(path)) label = 'Typing Test';
    else if (/\/rank-predictor(?:\/|\.html$)/.test(path)) label = 'Rank Predictor';
    else if (/\/html\/student-hub(?:\/|\.html$)/.test(path)) label = 'Student Hub';
    else if (/\/html\/(?:quiz|[a-z-]+-quizzes)\.html$/.test(path)) label = 'Quiz';
  }
  const samePath = (link) => { try { return new URL(link.href).pathname.toLowerCase() === path; } catch { return false; } };
  const activeLink = isNotFoundPage() ? null : links.find((link) => (label ? link.textContent.trim() === label : samePath(link)));
  links.forEach((link) => {
    link.classList.toggle('active', link === activeLink);
  });
};

const getSharedNavMarkup = () => {
  const items = [
    ['index.html', 'Home'],
    ['latest-jobs.html', 'Jobs'],
    ['live-test-info.html', 'Live Test'],
    ['admitcard.html', 'Admit Card'],
    ['answer-key.html', 'Answer Key'],
    ['results.html', 'Results'],
    ['quiz.html', 'Quiz'],
    ['typing-test/', 'Typing Test'],
    ['rank-predictor.html', 'Rank Predictor'],
    ['student-hub.html', 'Student Hub'],
    ['documents.html', 'Documents'],
    ['up-certificate-services.html', 'UP Services']
  ];
  return items.map(([page, label]) => `<li><a href="${getSharedPageHref(page)}"${getActivePageClass(page)}>${label}</a></li>`).join('');
};

const ensureLogoImageDimensions = (root = document) => {
  root.querySelectorAll('img.logo-img').forEach((img) => {
    if (!img.hasAttribute('width')) img.setAttribute('width', '46');
    if (!img.hasAttribute('height')) img.setAttribute('height', '46');
    if (!img.hasAttribute('decoding')) img.setAttribute('decoding', 'async');
  });
};

const ensureSharedHeader = () => {
  let header = document.querySelector('header');
  if (!header) {
    header = document.createElement('header');
    document.body.insertBefore(header, document.body.firstChild);
  }

  let container = header.querySelector('.header-container');
  if (!container) {
    container = document.createElement('div');
    container.className = 'header-container';
    header.replaceChildren(container);
  }

  let logoContainer = container.querySelector('.logo-container');
  if (!logoContainer) {
    logoContainer = document.createElement('div');
    logoContainer.className = 'logo-container';
    container.prepend(logoContainer);
  }

  const logo96 = getRootRelativeHref('Assets/Home%20Page/favicon-96x96.png');
  const logo32 = getRootRelativeHref('Assets/Home%20Page/favicon-32x32.png');
  if (!logoContainer.querySelector('.logo-img, .logo')) {
    logoContainer.innerHTML = `
      <img src="${logo96}" alt="GovJobUpdates Logo" class="logo-img" width="46" height="46" decoding="async" onerror="this.onerror=null;this.src='${logo32}'">
      <a href="${getHomeHref()}" class="logo">GovJob<span>Updates</span></a>
      <span class="header-tiranga" aria-hidden="true"></span>
    `;
  } else {
    ensureLogoImageDimensions(logoContainer);
    const logoLink = logoContainer.querySelector('a.logo');
    if (logoLink && !logoLink.getAttribute('href')) logoLink.setAttribute('href', getHomeHref());
  }
  if (!logoContainer.querySelector('.header-tiranga')) {
    logoContainer.insertAdjacentHTML('beforeend', '<span class="header-tiranga" aria-hidden="true"></span>');
  }

  let menuToggle = container.querySelector('.menu-toggle');
  if (!menuToggle) {
    menuToggle = document.createElement('button');
    menuToggle.className = 'menu-toggle';
    container.appendChild(menuToggle);
  }
  menuToggle.type = 'button';
  menuToggle.setAttribute('aria-label', 'Open navigation menu');
  menuToggle.setAttribute('aria-expanded', 'false');
  if (!menuToggle.querySelector('i, svg, span')) {
    menuToggle.innerHTML = '<i class="fas fa-bars" aria-hidden="true"></i>';
  }

  let nav = container.querySelector('nav');
  if (!nav) {
    nav = document.createElement('nav');
    container.appendChild(nav);
  }
  const navLabels = Array.from(nav.querySelectorAll('a')).map((link) => link.textContent.trim());
  if (!nav.querySelector('a[href]') || !navLabels.includes('Student Hub') || !navLabels.includes('Typing Test')) {
    nav.innerHTML = `<ul>${getSharedNavMarkup()}</ul>`;
  }
  normalizeHeaderActiveLinks(nav);

  container.querySelectorAll('.header-auth-actions').forEach((node) => {
    if (!node.querySelector('[data-auth-entry]')) node.remove();
  });
};

const ensureSharedFooter = () => {
  let footer = document.querySelector('footer');
  if (!footer) {
    footer = document.createElement('footer');
    document.body.appendChild(footer);
  }

  let content = footer.querySelector('.footer-content');
  if (!content) {
    content = document.createElement('div');
    content.className = 'footer-content';
    footer.prepend(content);
  }

  const needsCanonicalFooter =
    content.querySelectorAll('.footer-section').length < 4 ||
    !content.querySelector('.footer-social') ||
    !content.querySelector('.footer-section a[href*="rank-predictor"]') ||
    !content.querySelector('.footer-section a[href*="typing-test"]');

  if (needsCanonicalFooter) {
    content.innerHTML = `
      <div class="footer-section">
        <h3>GovJobUpdates</h3>
        <p>India's trusted government job portal for latest jobs, admit cards, results, answer keys, rank prediction, UP certificate assistance and document tools. GovJobUpdates is not a government website; always verify details from the official source before applying.</p>
        <div class="social-icons footer-social" aria-label="GovJobUpdates social links">
          <a class="social-instagram" href="https://www.instagram.com/govjobupdates_official/" target="_blank" rel="noopener noreferrer" aria-label="Follow GovJobUpdates on Instagram">
            <i class="fab fa-instagram" aria-hidden="true"></i>
          </a>
          <a class="social-youtube" href="https://www.youtube.com/@GovJobUpdates_official" target="_blank" rel="noopener noreferrer" aria-label="Subscribe to GovJobUpdates on YouTube">
            <i class="fab fa-youtube" aria-hidden="true"></i>
          </a>
          <a class="social-telegram" href="https://t.me/GovJobUpdates_official" target="_blank" rel="noopener noreferrer" aria-label="Join GovJobUpdates on Telegram">
            <i class="fab fa-telegram" aria-hidden="true"></i>
          </a>
          <a class="social-whatsapp" href="https://whatsapp.com/channel/0029VbDCoQXH5JM3NUBUQC3u" target="_blank" rel="noopener noreferrer" aria-label="Follow GovJobUpdates WhatsApp channel">
            <i class="fab fa-whatsapp" aria-hidden="true"></i>
          </a>
          <a class="social-x" href="https://x.com/GovJobUpdatesIN" target="_blank" rel="noopener noreferrer" aria-label="Follow GovJobUpdates on X at @GovJobUpdatesIN">
            <span aria-hidden="true">X</span>
          </a>
          <a class="social-linkedin" href="https://www.linkedin.com/company/govjobupdates/" target="_blank" rel="noopener noreferrer" aria-label="Follow GovJobUpdates on LinkedIn">
            <i class="fab fa-linkedin" aria-hidden="true"></i>
          </a>
        </div>
      </div>
      <div class="footer-section">
        <h3>Quick Links</h3>
        <ul>
          <li><a href="${getSharedPageHref('index.html')}">Home</a></li>
          <li><a href="${getSharedPageHref('latest-jobs.html')}">Jobs</a></li>
          <li><a href="${getSharedPageHref('live-test-info.html')}">Live Test</a></li>
          <li><a href="${getSharedPageHref('admitcard.html')}">Admit Card</a></li>
          <li><a href="${getSharedPageHref('answer-key.html')}">Answer Key</a></li>
          <li><a href="${getSharedPageHref('results.html')}">Results</a></li>
          <li><a href="${getSharedPageHref('rank-predictor.html')}">Rank Predictor</a></li>
          <li><a href="${getSharedPageHref('typing-test/')}">Typing Test</a></li>
        </ul>
      </div>
      <div class="footer-section">
        <h3>Resources</h3>
        <ul>
          <li><a href="${getSharedPageHref('quiz.html')}">Quiz</a></li>
          <li><a href="${getSharedPageHref('student-hub.html')}">Student Hub</a></li>
          <li><a href="${getSharedPageHref('write-for-us.html')}">Write for Us</a></li>
          <li><a href="${getSharedPageHref('documents.html')}">Documents</a></li>
          <li><a href="${getSharedPageHref('up-certificate-services.html')}">UP Services</a></li>
          <li><a href="${getSharedPageHref('up-certificate-status.html')}">Track Certificate</a></li>
          <li><a href="${getSharedPageHref('about-us.html')}">About Us</a></li>
          <li><a href="${getSharedPageHref('contact.html')}">Contact</a></li>
        </ul>
      </div>
      <div class="footer-section">
        <h3>Contact Us</h3>
        <ul>
          <li><i class="fas fa-envelope" aria-hidden="true"></i> support@govjobupdates.com</li>
          <li><i class="fas fa-map-marker-alt" aria-hidden="true"></i> Shikohabad, UP, India</li>
        </ul>
      </div>
    `;
  }

  let copyright = footer.querySelector('.copyright');
  if (!copyright) {
    copyright = document.createElement('div');
    copyright.className = 'copyright';
    footer.appendChild(copyright);
  }
  if (!copyright.textContent.trim()) {
    copyright.innerHTML = `&copy; 2026 GovJobUpdates. All rights reserved. | <a href="${getSharedPageHref('privacy-policy.html')}">Privacy Policy</a> | <a href="${getSharedPageHref('terms.html')}">Terms of Use</a> | <a href="${getSharedPageHref('refund-policy.html')}">Refund Policy</a> | <a href="${getSharedPageHref('shipping-policy.html')}">Shipping Policy</a> | <a href="${getSharedPageHref('live-test-info.html')}">Live Test Rules</a> | <a href="${getSharedPageHref('disclaimer.html')}">Disclaimer</a>`;
  }
};

const ensureSharedSiteChrome = () => {
  ensureSharedHeader();
  ensureSharedFooter();
};

let mobileNavScrollY = 0;

const isMobileNavViewport = () => window.matchMedia('(max-width: 1279px)').matches;

const restoreScrollInstantly = (top) => {
  const root = document.documentElement;
  const previousRootBehavior = root.style.scrollBehavior;
  const previousBodyBehavior = document.body?.style.scrollBehavior || '';

  root.style.scrollBehavior = 'auto';
  if (document.body) document.body.style.scrollBehavior = 'auto';
  window.scrollTo(0, Math.max(0, Number(top) || 0));
  window.requestAnimationFrame(() => {
    root.style.scrollBehavior = previousRootBehavior;
    if (document.body) document.body.style.scrollBehavior = previousBodyBehavior;
  });
};

const setMobileNavScrollLock = (locked) => {
  const body = document.body;
  const root = document.documentElement;
  if (!body) return;

  if (locked && !body.classList.contains('gju-mobile-nav-open')) {
    mobileNavScrollY = window.scrollY || root.scrollTop || 0;
    body.style.top = `-${mobileNavScrollY}px`;
    root.classList.add('gju-mobile-nav-open');
    body.classList.add('gju-mobile-nav-open');
    return;
  }

  if (!locked && body.classList.contains('gju-mobile-nav-open')) {
    const restoreY = mobileNavScrollY;
    root.classList.remove('gju-mobile-nav-open');
    body.classList.remove('gju-mobile-nav-open');
    body.style.top = '';
    restoreScrollInstantly(restoreY);
  }
};

const syncMobileNavScrollLock = () => {
  const nav = document.querySelector('header nav');
  const toggle = document.querySelector('header .menu-toggle');
  const menuIsOpen = Boolean(nav?.classList.contains('active') || toggle?.getAttribute('aria-expanded') === 'true');
  setMobileNavScrollLock(isMobileNavViewport() && menuIsOpen);
};

const ensureMobileNavScrollLock = () => {
  syncMobileNavScrollLock();

  if (!('MutationObserver' in window)) {
    window.addEventListener('resize', syncMobileNavScrollLock);
    return;
  }

  const observed = new WeakSet();
  const observeHeaderControls = () => {
    [document.querySelector('header nav'), document.querySelector('header .menu-toggle')].forEach((node) => {
      if (!node || observed.has(node)) return;
      observed.add(node);
      new MutationObserver(syncMobileNavScrollLock).observe(node, {
        attributes: true,
        attributeFilter: ['class', 'aria-expanded']
      });
    });
    syncMobileNavScrollLock();
  };

  observeHeaderControls();
  new MutationObserver(observeHeaderControls).observe(document.body, { childList: true, subtree: true });
  window.addEventListener('resize', syncMobileNavScrollLock);
  window.addEventListener('pagehide', () => setMobileNavScrollLock(false));
};

const ensureCandidateBottomNav = () => {
  const items = [
    { label: 'Home', icon: 'fa-home', href: getHomeHref(), match: /index\.html$/i },
    { label: 'Rank', icon: 'fa-chart-line', href: getCandidatePageHref('rank-predictor.html'), match: /rank-predictor\.html$/i },
    { label: 'Quiz', icon: 'fa-stopwatch', href: getCandidatePageHref('quiz.html'), match: /quiz\.html$/i },
    { label: 'UP Doc', icon: 'fa-certificate', href: getCandidatePageHref('up-certificate-services.html'), match: /up-certificate-services\.html$/i },
    { label: 'Jobs', icon: 'fa-briefcase', href: getCandidatePageHref('latest-jobs.html'), match: /latest-jobs\.html$/i }
  ];
  const currentPage = getCurrentSectionPageName();
  const markup = items.map((item) => {
    const active = !isNotFoundPage() && (item.match.test(currentPage) || (item.label === 'Dashboard' && currentPage === 'dashboard.html'));
    return `<a href="${item.href}" class="${active ? 'is-active' : ''}" aria-label="${item.label}"><i class="fas ${item.icon}" aria-hidden="true"></i><span>${item.label}</span></a>`;
  }).join('');
  const existing = document.querySelector('.candidate-bottom-nav');
  if (existing) {
    existing.innerHTML = markup;
    document.body.classList.add('has-candidate-bottom-nav');
    return;
  }

  const nav = document.createElement('nav');
  nav.className = 'candidate-bottom-nav';
  nav.setAttribute('aria-label', 'Primary mobile navigation');
  nav.innerHTML = markup;
  document.body.appendChild(nav);
  document.body.classList.add('has-candidate-bottom-nav');
};

window.GovJobCandidateNav = {
  sync: ensureCandidateBottomNav
};

const ensureGoTopButton = () => {
  if (document.querySelector('.go-top-btn')) return;

  const button = document.createElement('button');
  button.className = 'go-top-btn';
  button.type = 'button';
  button.setAttribute('aria-label', 'Go to top');
  button.innerHTML = '<i class="fas fa-arrow-up" aria-hidden="true"></i><span>Top</span>';
  document.body.appendChild(button);

  let footerVisible = false;
  const isContactWidgetVisible = () => {
    const widget = document.getElementById('gjuContactWidget');
    return Boolean(widget && !widget.classList.contains('is-hidden') && !widget.classList.contains('is-footer-visible'));
  };
  const updateVisibility = () => {
    const longScroll = document.documentElement.scrollHeight > window.innerHeight + 900;
    const isExam = document.body.classList.contains('quiz-exam-active');
    button.classList.toggle('is-visible', !isExam && longScroll && footerVisible && !isContactWidgetVisible());
  };

  button.addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: prefersReducedMotion ? 'auto' : 'smooth' });
  });

  const footer = document.querySelector('footer');
  if (footer && 'IntersectionObserver' in window) {
    const observer = new IntersectionObserver((entries) => {
      footerVisible = entries.some((entry) => entry.isIntersecting);
      updateVisibility();
    }, { rootMargin: '0px 0px 140px 0px' });
    observer.observe(footer);
  }

  window.addEventListener('scroll', updateVisibility, { passive: true });
  window.addEventListener('resize', updateVisibility);
  if ('MutationObserver' in window) {
    const watchContactWidget = () => {
      const widget = document.getElementById('gjuContactWidget');
      if (!widget || widget.dataset.goTopWatched) return;
      widget.dataset.goTopWatched = 'true';
      new MutationObserver(updateVisibility).observe(widget, { attributes: true, attributeFilter: ['class'] });
      updateVisibility();
    };
    watchContactWidget();
    new MutationObserver(watchContactWidget).observe(document.body, { childList: true, subtree: true });
  }
  updateVisibility();
};

const createVisitorId = () => {
  const prefix = `gju-${Date.now().toString(36)}`;
  try {
    const bytes = new Uint32Array(2);
    window.crypto.getRandomValues(bytes);
    return `${prefix}-${bytes[0].toString(36)}${bytes[1].toString(36)}`;
  } catch {
    return `${prefix}-${Math.random().toString(36).slice(2, 12)}`;
  }
};

const getVisitorId = () => {
  if (transientVisitorId) return transientVisitorId;
  try {
    const saved = localStorage.getItem(VISITOR_ID_KEY);
    if (saved) return saved;
    const nextId = createVisitorId();
    localStorage.setItem(VISITOR_ID_KEY, nextId);
    return nextId;
  } catch {
    transientVisitorId = createVisitorId();
    return transientVisitorId;
  }
};

const getVisitorApiUrl = () => {
  return String(window.RANK_PREDICTOR_CONFIG?.apiUrl || VISITOR_API_FALLBACK_URL || '').trim();
};

const isValidVisitorApiUrl = (apiUrl) => {
  return Boolean(apiUrl && apiUrl.startsWith('https://') && apiUrl.endsWith('/exec') && !apiUrl.includes('/dev'));
};

const ensureFooterVisitorCounter = () => {
  if (!VISITOR_CONFIG.enabled) return null;
  const footer = document.querySelector('footer');
  if (!footer) return null;

  const existing = footer.querySelector('.footer-live-visitors');
  if (existing) return existing;

  const widget = document.createElement('div');
  widget.className = 'footer-live-visitors';
  widget.setAttribute('aria-live', 'polite');
  widget.innerHTML = `
    <div class="footer-live-pill">
      <span class="footer-live-dot" aria-hidden="true"></span>
      <span class="footer-live-label">Live visitors</span>
      <strong data-visitor-count>--</strong>
      <span class="footer-live-caption">online now</span>
    </div>
  `;

  const copyright = footer.querySelector('.copyright');
  if (copyright) footer.insertBefore(widget, copyright);
  else footer.appendChild(widget);
  return widget;
};

let visitorHeartbeatTimer = 0;
let visitorHeartbeatInFlight = false;

const setFooterVisitorState = (count, state = 'ready') => {
  const widget = ensureFooterVisitorCounter();
  if (!widget) return;
  const countNode = widget.querySelector('[data-visitor-count]');
  widget.dataset.visitorState = state;
  if (countNode) countNode.textContent = count;
};

const sendVisitorHeartbeat = async () => {
  if (!VISITOR_CONFIG.enabled || visitorHeartbeatInFlight) return;
  const apiUrl = getVisitorApiUrl();
  if (!isValidVisitorApiUrl(apiUrl)) {
    setFooterVisitorState('--', 'offline');
    return;
  }

  visitorHeartbeatInFlight = true;
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), VISITOR_CONFIG.timeoutMs);

  try {
    const payload = {
      action: 'trackVisitor',
      visitorId: getVisitorId(),
      page: `${window.location.pathname}${window.location.search}`,
      referrer: document.referrer || '',
      userAgent: navigator.userAgent || ''
    };
    const response = await fetch(apiUrl, {
      method: 'POST',
      redirect: 'follow',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8'
      },
      body: JSON.stringify(payload),
      signal: controller.signal
    });
    const text = await response.text();
    const result = JSON.parse(text);
    if (!result.success || !Number.isFinite(Number(result.activeVisitors))) throw new Error(result.message || 'Visitor counter failed.');
    setFooterVisitorState(String(Number(result.activeVisitors)), 'ready');
  } catch {
    setFooterVisitorState('--', 'offline');
  } finally {
    window.clearTimeout(timeout);
    visitorHeartbeatInFlight = false;
  }
};

const startVisitorCounter = () => {
  if (!ensureFooterVisitorCounter() || visitorHeartbeatTimer) return;
  sendVisitorHeartbeat();
  visitorHeartbeatTimer = window.setInterval(sendVisitorHeartbeat, VISITOR_CONFIG.heartbeatMs);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) sendVisitorHeartbeat();
  });
};

window.GovJobVisitors = {
  refresh: sendVisitorHeartbeat,
  start: startVisitorCounter
};

const bindAuthTabsFallback = () => {
  const tabs = Array.from(document.querySelectorAll('[data-auth-tab]'));
  const loginForm = document.getElementById('loginForm');
  const signupForm = document.getElementById('signupForm');
  const authMessage = document.getElementById('authMessage');
  if (!tabs.length || !loginForm || !signupForm) return;

  tabs.forEach((tab) => {
    if (tab.dataset.authTabFallbackBound) return;
    tab.dataset.authTabFallbackBound = 'true';
    tab.addEventListener('click', () => {
      const target = tab.dataset.authTab || 'login';
      tabs.forEach((item) => {
        const active = item === tab;
        item.classList.toggle('is-active', active);
        item.setAttribute('aria-selected', String(active));
      });
      loginForm.classList.toggle('hidden', target !== 'login');
      signupForm.classList.toggle('hidden', target !== 'signup');
      authMessage?.classList.add('hidden');
    });
  });
};

if (document.readyState === 'loading') {
  if (document.body) ensureSharedSiteChrome();
  else window.addEventListener('DOMContentLoaded', ensureSharedSiteChrome);
  window.addEventListener('DOMContentLoaded', ensureMobileNavScrollLock);
  window.addEventListener('DOMContentLoaded', ensureHeaderAuthEntry);
  window.addEventListener('DOMContentLoaded', ensureCandidateBottomNav);
  window.addEventListener('DOMContentLoaded', ensureGoTopButton);
  window.addEventListener('DOMContentLoaded', markPageLoaded);
  window.addEventListener('DOMContentLoaded', applyAdControls);
  window.addEventListener('DOMContentLoaded', startVisitorCounter);
  window.addEventListener('DOMContentLoaded', bindAuthTabsFallback);
  window.addEventListener('DOMContentLoaded', initCookieConsentBanner);
} else {
  ensureSharedSiteChrome();
  ensureMobileNavScrollLock();
  ensureHeaderAuthEntry();
  ensureCandidateBottomNav();
  ensureGoTopButton();
  markPageLoaded();
  applyAdControls();
  startVisitorCounter();
  bindAuthTabsFallback();
  initCookieConsentBanner();
}
window.addEventListener('pageshow', markPageLoaded);

document.addEventListener('click', (event) => {
  const link = event.target.closest('a[href]');
  if (!link || event.defaultPrevented) return;

  const href = link.getAttribute('href');
  const isModifiedClick = event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;

  if (
    !href ||
    isModifiedClick ||
    href.startsWith('#') ||
    href.startsWith('http') ||
    href.startsWith('mailto:') ||
    href.startsWith('tel:') ||
    link.target === '_blank' ||
    link.hasAttribute('download')
  ) {
    return;
  }

  event.preventDefault();
  document.body.classList.add('page-leaving');

  setTimeout(() => {
    window.location.href = href;
  }, prefersReducedMotion ? 0 : 220);
});

const getHomeSearchRoute = (query) => {
  const text = String(query || '').toLowerCase();

  if (/\b(rank|percentile|predictor|scorecard)\b/.test(text)) {
    return 'HTML/rank-predictor.html';
  }

  if (/\b(quiz|test|practice|mock|question)\b/.test(text)) {
    return 'HTML/quiz.html';
  }

  if (/\b(dashboard|performance|attempts?|analytics)\b/.test(text)) {
    return 'HTML/dashboard.html';
  }

  if (/\b(answer\s*keys?|answer-keys?|objections?)\b/.test(text)) {
    return 'HTML/answer-key.html';
  }

  if (/\b(admit\s*cards?|hall\s*tickets?|exam\s*city|exam\s*dates?)\b/.test(text)) {
    return 'HTML/admitcard.html';
  }

  if (/\b(results?|marks?|cut\s*offs?|cutoffs?)\b/.test(text)) {
    return 'HTML/results.html';
  }

  if (/\b(certificates?|caste|jati|niwas|domicile|income|aay|mool)\b/.test(text)) {
    return 'HTML/up-certificate-services.html';
  }

  return 'HTML/latest-jobs.html';
};

const homeSearchForm = document.getElementById('homeSearchForm');
const homeSearchInput = document.getElementById('homeSearchInput');

if (homeSearchForm && homeSearchInput) {
  homeSearchForm.addEventListener('submit', (event) => {
    const query = homeSearchInput.value.trim().replace(/\s+/g, ' ');

    if (!query) {
      event.preventDefault();
      homeSearchInput.focus();
      return;
    }

    event.preventDefault();
    const url = new URL(getHomeSearchRoute(query), window.location.href);
    url.searchParams.set('q', query);
    document.body.classList.add('page-leaving');

    setTimeout(() => {
      window.location.href = url.toString();
    }, prefersReducedMotion ? 0 : 220);
  });
}

const menuToggle = document.querySelector('.menu-toggle');
const nav = document.querySelector('nav');
const pageOwnsMenu = Boolean(
  menuToggle?.id === 'menuToggle'
);
if (menuToggle && nav && !pageOwnsMenu) {
  const setMenuIcon = (isOpen) => {
    const icon = menuToggle.querySelector('i');
    if (!icon) return;
    icon.classList.toggle('fa-bars', !isOpen);
    icon.classList.toggle('fa-times', isOpen);
    icon.classList.toggle('fa-xmark', false);
  };

  const setMenuState = (isOpen) => {
    nav.classList.toggle('active', isOpen);
    menuToggle.setAttribute('aria-expanded', String(isOpen));
    menuToggle.setAttribute('aria-label', isOpen ? 'Close navigation menu' : 'Open navigation menu');
    setMenuIcon(isOpen);
    syncMobileNavScrollLock();
  };

  menuToggle.setAttribute('aria-label', 'Open navigation menu');
  setMenuIcon(nav.classList.contains('active'));
  menuToggle.addEventListener('click', () => {
    setMenuState(!nav.classList.contains('active'));
  });
  nav.addEventListener('click', (event) => {
    const link = event.target.closest('a');
    if (!link) return;
    link.blur();
    normalizeHeaderActiveLinks(nav);
    setMenuState(false);
  });
}

if (menuToggle && nav && !nav.dataset.sharedCloseBound) {
  nav.dataset.sharedCloseBound = 'true';
  nav.addEventListener('click', (event) => {
    if (!event.target.closest('a')) return;
    nav.classList.remove('active');
    menuToggle.setAttribute('aria-expanded', 'false');
    menuToggle.setAttribute('aria-label', 'Open navigation menu');
    const icon = menuToggle.querySelector('i');
    if (icon) {
      icon.classList.remove('fa-times', 'fa-xmark');
      icon.classList.add('fa-bars');
    }
    syncMobileNavScrollLock();
  });
}

document.querySelectorAll('.ticker-wrap').forEach((ticker) => {
  const toggle = ticker.querySelector('.ticker-toggle');
  if (!toggle) return;

  toggle.addEventListener('click', () => {
    const isPaused = ticker.classList.toggle('ticker-paused');
    toggle.setAttribute('aria-pressed', String(isPaused));
    toggle.setAttribute('aria-label', isPaused ? 'Play updates ticker' : 'Pause updates ticker');
    toggle.innerHTML = `<i class="fas fa-${isPaused ? 'play' : 'pause'}" aria-hidden="true"></i>`;
  });
});

// Telegram floating button widget
(() => {
  const TELEGRAM_URL = 'https://t.me/GovJobUpdates_official';
  const TELEGRAM_BLOCKED = new Set(['rank-predictor.html', 'quiz.html', 'documents.html']);

  function injectTelegramStyle() {
    if (document.getElementById('gjuTelegramStyle')) return;
    const style = document.createElement('style');
    style.id = 'gjuTelegramStyle';
    style.textContent = `
      .gju-telegram-widget{position:fixed;left:18px;bottom:92px;z-index:9998;font-family:inherit}
      .gju-telegram-widget.is-hidden,.gju-telegram-widget.is-footer-visible{display:none!important}
      .gju-telegram-fab{display:inline-flex;align-items:center;gap:8px;border:0;border-radius:999px;background:linear-gradient(135deg,#06a3d3,#0077b6);color:#fff;font-weight:900;font-size:14px;box-shadow:0 14px 32px rgba(6,163,211,.28);cursor:pointer;text-decoration:none;overflow:hidden;transition:width .18s ease,padding .18s ease}
      .gju-telegram-fab i{font-size:18px;display:inline-block;padding:10px}
      .gju-telegram-fab span{display:inline-block;opacity:0;width:0;overflow:hidden;margin-right:0;transform:translateX(-6px);transition:opacity .16s ease .02s,transform .18s ease .02s,width .18s ease .02s;margin-left:6px;white-space:nowrap}
      /* Desktop: icon-only by default; expand on hover to reveal text */
      @media (min-width: 641px) {
        .gju-telegram-fab{width:52px;padding:0;justify-content:center;min-height:46px}
        .gju-telegram-fab:hover{width:auto;padding:0 14px;justify-content:center}
        .gju-telegram-fab:hover span{opacity:1;width:auto;transform:translateX(0);margin-right:8px}
      }
      /* Mobile: show compact round icon without text */
      @media(max-width:640px){
        .gju-telegram-widget{left:14px;bottom:calc(76px + env(safe-area-inset-bottom))}
        .gju-telegram-fab{width:52px;height:52px;min-height:52px;padding:0;justify-content:center;border-radius:18px}
        .gju-telegram-fab span{display:none}
      }
    `;
    document.head.appendChild(style);
  }

  function isQuizExamMode() {
    const examView = document.getElementById('examView');
    return document.body.classList.contains('gju-quiz-exam-mode') || document.body.classList.contains('quiz-exam-active') || Boolean(examView && !examView.classList.contains('hidden'));
  }

  function shouldCreateTelegram() {
    return false;
  }

  function createTelegramWidget() {
    injectTelegramStyle();
    const wrapper = document.createElement('div');
    wrapper.id = 'gjuTelegramWidget';
    wrapper.className = 'gju-telegram-widget';
    wrapper.innerHTML = `<a class="gju-telegram-fab" href="${TELEGRAM_URL}" target="_blank" rel="noopener noreferrer" aria-label="Join GovJobUpdates on Telegram"><i class="fab fa-telegram" aria-hidden="true"></i><span>Join Telegram</span></a>`;
    document.body.appendChild(wrapper);
    syncTelegramVisibility(wrapper);
    hideTelegramInFooter(wrapper);
    if ('MutationObserver' in window) {
      const obs = new MutationObserver(() => syncTelegramVisibility(wrapper));
      obs.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    }
    window.addEventListener('resize', () => syncTelegramVisibility(wrapper));
    return wrapper;
  }

  function syncTelegramVisibility(widget) {
    widget.classList.toggle('is-hidden', isQuizExamMode());
  }

  function hideTelegramInFooter(widget) {
    const footer = document.querySelector('footer');
    if (!footer || !('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver((entries) => {
      widget.classList.toggle('is-footer-visible', entries.some((entry) => entry.isIntersecting));
    }, { threshold: 0.01, rootMargin: '0px 0px 80px 0px' });
    observer.observe(footer);
  }

  function init() {
    try {
      if (!shouldCreateTelegram()) return;
      createTelegramWidget();
    } catch (e) {
      console.error('[GovJobTelegram] init failed', e);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

// Contact widget loader removed — contact widget is loaded only where explicitly included.

const stats = document.querySelectorAll('.stat-number');

const formatCounterValue = (counter, value, target) => {
  const suffix = counter.dataset.suffix || '+';
  if (suffix && suffix !== '+') return `${Math.round(value)}${suffix}`;
  if (target >= 1000000) return `${Math.round(value / 100000) / 10}M+`;
  if (target >= 1000) return `${Math.round(value / 1000)}K+`;
  return `${Math.round(value)}+`;
};

const startCounters = () => {
  stats.forEach((counter) => {
    const target = Number(counter.dataset.target || 0);
    if (!target) return;

    if (prefersReducedMotion) {
      counter.textContent = formatCounterValue(counter, target, target);
      return;
    }

    let start = 0;
    const duration = 1200;
    const startedAt = performance.now();

    const step = (now) => {
      const progress = Math.min((now - startedAt) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      start = target * eased;
      counter.textContent = formatCounterValue(counter, start, target);
      if (progress < 1) requestAnimationFrame(step);
    };

    requestAnimationFrame(step);
  });
};

const observerOptions = { threshold: 0.35 };

if ('IntersectionObserver' in window) {
  const statsObserver = new IntersectionObserver((entries, observer) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      startCounters();
      observer.disconnect();
    });
  }, observerOptions);

  stats.forEach((stat) => statsObserver.observe(stat));
} else {
  startCounters();
}
})();

// Shared, progressively enhanced search. Resolve assets from this script rather
// than the page depth, so nested articles and detail pages use the same index.
(function () {
  'use strict';
  if (document.querySelector('[data-gju-search-loader]')) return;
  const base = new URL('../', document.currentScript.src);
  const style = document.createElement('link');
  style.rel = 'stylesheet';
  style.href = new URL('CSS/site-search.css?v=20261231-static', base).href;
  style.dataset.gjuSearchLoader = 'true';
  style.addEventListener('load', () => {
    const script = document.createElement('script');
    script.src = new URL('JS/site-search.js?v=20261231-static', base).href;
    script.async = true;
    document.head.appendChild(script);
  }, { once: true });
  document.head.appendChild(style);
}());

/* House ads (own promos). Student Hub articles load JS/adcash-student-hub.js; listing pages,
   scorecards, document tools, hub pages and the homepage load JS/house-ads.js directly.
   Job, quiz, typing and rank-predictor pages load their own adcash-*.js loaders.
   No HTML changes needed: every page already loads this file. */
(function () {
  var path = String(location.pathname || '');
  var article = /\/student-hub\//i.test(path) && document.querySelector('main.blog-article-page .blog-article-content');
  var other = /\/HTML\/(latest-jobs|admitcard|results|answer-key|scorecard|rank-result|photo-resizer|signature-resizer|passport-photo-print|photo-name-date|photo-background-changer|image-to-pdf|pdf-compressor|pdf-merge-split|documents|student-hub|rank-predictor|quiz)\.html$/i.test(path) ||
    /^\/(index\.html)?$/i.test(path) || /\/rank-predictor\//i.test(path);
  if (!article && !other) return;
  if (document.querySelector('script[data-adcash-student-hub], script[src*="house-ads.js"]')) return;
  var s = document.createElement('script');
  s.src = article ? '/JS/adcash-student-hub.js?v=ha-20261221j' : '/JS/house-ads.js?v=ha-20261221j';
  s.defer = true;
  if (article) s.dataset.adcashStudentHub = '1';
  document.body.appendChild(s);
}());

/* Share links carry a source tag (utm_source=whatsapp etc.), so visits from shared links are
   counted under the right app instead of "Direct" (WhatsApp, Telegram and Instagram apps
   send no referrer). Works for static share links in pages, window.open() and navigator.share(). */
(function () {
  var SITE_ALL = /https?:\/\/(?:[a-z0-9-]+\.)*govjobupdates\.com[^\s"'<>]*/ig;
  var SITE_ONE = /^https?:\/\/(?:[a-z0-9-]+\.)*govjobupdates\.com(?:[\/?#]|$)/i;
  var NETWORKS = [
    [/^https?:\/\/(?:wa\.me|api\.whatsapp\.com|web\.whatsapp\.com)\//i, "whatsapp"],
    [/^whatsapp:\/\//i, "whatsapp"],
    [/^https?:\/\/(?:t\.me|telegram\.me)\/share/i, "telegram"],
    [/^https?:\/\/(?:twitter\.com|x\.com)\/intent/i, "x"],
    [/^https?:\/\/(?:www\.)?facebook\.com\/sharer/i, "facebook"],
    [/^https?:\/\/(?:www\.)?linkedin\.com\/sharing/i, "linkedin"]
  ];

  function tag(url, source) {
    if (!SITE_ONE.test(url)) return url;
    try {
      var u = new URL(url);
      if (u.searchParams.has("utm_source")) return url;
      u.searchParams.set("utm_source", source);
      u.searchParams.set("utm_medium", "social_share");
      return u.href;
    } catch (e) {
      return url;
    }
  }

  function tagText(text, source) {
    return String(text).replace(SITE_ALL, function (m) { return tag(m, source); });
  }

  function rewrite(href) {
    for (var i = 0; i < NETWORKS.length; i++) {
      if (!NETWORKS[i][0].test(href)) continue;
      var source = NETWORKS[i][1];
      var q = href.indexOf("?");
      if (q < 0) return href;
      var hashAt = href.indexOf("#", q);
      var query = hashAt < 0 ? href.slice(q + 1) : href.slice(q + 1, hashAt);
      var changed = false;
      // Rebuild with encodeURIComponent (%20 for spaces): some share endpoints show "+" literally.
      var parts = query.split("&").map(function (pair) {
        var eq = pair.indexOf("=");
        if (eq < 0) return pair;
        var key = pair.slice(0, eq);
        var value;
        try { value = decodeURIComponent(pair.slice(eq + 1).replace(/\+/g, " ")); } catch (e) { return pair; }
        var next = tagText(value, source);
        if (next === value) return pair;
        changed = true;
        return key + "=" + encodeURIComponent(next);
      });
      if (!changed) return href;
      return href.slice(0, q + 1) + parts.join("&") + (hashAt < 0 ? "" : href.slice(hashAt));
    }
    return href;
  }

  document.addEventListener("click", function (event) {
    var a = event.target && event.target.closest ? event.target.closest("a[href]") : null;
    if (!a) return;
    var next = rewrite(a.href);
    if (next !== a.href) a.href = next;
  }, true);

  try {
    var nativeOpen = window.open;
    window.open = function (url) {
      var args = Array.prototype.slice.call(arguments);
      if (typeof url === "string") args[0] = rewrite(url);
      return nativeOpen.apply(window, args);
    };
  } catch (e) { /* ignore */ }

  try {
    if (navigator.share) {
      var nativeShare = navigator.share.bind(navigator);
      navigator.share = function (data) {
        if (data && typeof data === "object") {
          data = Object.assign({}, data);
          if (data.url) data.url = tag(String(data.url), "share");
          if (data.text) data.text = tagText(data.text, "share");
        }
        return nativeShare(data);
      };
    }
  } catch (e) { /* ignore */ }
}());
