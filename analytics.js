/* F&A Design — suivi de visite (unique par navigateur, anonyme) */
(function () {
  'use strict';

  if (!/^https?:$/.test(location.protocol)) return;
  if (navigator.doNotTrack === '1') return;

  var KEY = 'fa_visitor_id';
  var id = '';

  try { id = localStorage.getItem(KEY) || ''; } catch (e) {}
  if (!id) {
    id = (window.crypto && window.crypto.randomUUID ? window.crypto.randomUUID() : 'v-' + Date.now() + '-' + Math.random().toString(36).slice(2));
    try { localStorage.setItem(KEY, id); } catch (e) {}
  }

  var payload = JSON.stringify({
    visitorId: id,
    page: location.pathname || '/',
    referrer: document.referrer || ''
  });

  try {
    if (navigator.sendBeacon) {
      navigator.sendBeacon('/api/analytics/track', new Blob([payload], { type: 'application/json' }));
    } else if (window.fetch) {
      fetch('/api/analytics/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        keepalive: true
      }).catch(function () {});
    }
  } catch (e) {}
})();
