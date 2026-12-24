/* Third-party ad network code (Adcash / Adsterra / ExoClick) removed in Dec 2026.
   This file is still loaded by the shared page scripts, so it now just loads
   GovJobUpdates house ads (our own quizzes, live tests and tools): JS/house-ads.js */
(function () {
  'use strict';
  if (window.__GJU_HOUSE_ADS__ || document.querySelector('script[src*="house-ads.js"]')) return;
  var s = document.createElement('script');
  s.src = '/JS/house-ads.js?v=ha-20261224a';
  s.defer = true;
  document.body.appendChild(s);
}());
