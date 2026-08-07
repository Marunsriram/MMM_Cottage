/**
 * MMM Cottage PMS — service-worker.js
 *
 * Strategy:
 *  - App shell (HTML/CSS/JS/icons) => cache-first, so the UI loads instantly
 *    and works offline even on a poor reception-desk connection.
 *  - API calls (Apps Script endpoint) => network-first, since booking/room
 *    data must always be fresh. Falls back to a JSON "offline" envelope
 *    the API client understands, rather than silently failing.
 *
 * Bump CACHE_VERSION whenever any shell file changes so clients pick up
 * the new build instead of serving a stale cached copy.
 */

const CACHE_VERSION = 'mmm-cottage-v14';
const SHELL_CACHE = `${CACHE_VERSION}-shell`;

const SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/base.css',
  './css/layout.css',
  './css/components.css',
  './css/pages/settings.css',
  './css/pages/rooms.css',
  './css/pages/bookings.css',
  './css/pages/customers.css',
  './css/pages/expenses.css',
  './css/pages/reports.css',
  './css/pages/partners.css',
  './js/app.js',
  './js/router.js',
  './js/api/client.js',
  './js/state/store.js',
  './js/utils/format.js',
  './js/utils/date.js',
  './js/utils/validate.js',
  './js/components/sidebar.js',
  './js/components/bottomNav.js',
  './js/components/header.js',
  './js/components/toast.js',
  './js/components/modal.js',
  './js/modules/settings/settings.view.js',
  './js/modules/settings/settings.api.js',
  './js/modules/home/home.view.js',
  './js/modules/rooms/rooms.view.js',
  './js/modules/rooms/rooms.form.js',
  './js/modules/rooms/rooms.api.js',
  './js/modules/bookings/bookings.view.js',
  './js/modules/bookings/bookings.api.js',
  './js/modules/bookings/newBooking.form.js',
  './js/modules/bookings/preBooking.form.js',
  './js/modules/bookings/bookingDetails.form.js',
  './js/modules/bookings/recordPayment.form.js',
  './js/modules/customers/customers.view.js',
  './js/modules/customers/customers.api.js',
  './js/modules/customers/customers.export.js',
  './js/modules/customers/customerProfile.modal.js',
  './js/modules/expenses/expenses.view.js',
  './js/modules/expenses/expenses.api.js',
  './js/modules/expenses/expenses.form.js',
  './js/modules/reports/reports.view.js',
  './js/modules/reports/reports.api.js',
  './js/modules/reports/reports.charts.js',
  './js/modules/reports/reports.export.js',
  './js/modules/partners/partners.view.js',
  './js/modules/partners/partners.api.js',
  './js/modules/partners/partners.form.js',
  './js/modules/partners/partners.export.js',
  './js/modules/partners/partnerProfile.modal.js',
  './js/modules/invoices/invoices.view.js',
  './js/modules/invoices/invoice.render.js',
  './js/modules/invoices/invoice.pdf.js',
  './js/modules/invoices/invoice.share.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.startsWith('mmm-cottage-') && key !== SHELL_CACHE)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

function isApiRequest(url) {
  // The Apps Script web app endpoint is configured in js/api/client.js
  // and always contains "script.google.com" — route those network-first.
  return url.hostname.includes('script.google.com');
}

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  if (event.request.method !== 'GET') {
    // Never cache mutating requests (POST create/update/checkout etc.)
    return;
  }

  if (isApiRequest(url)) {
    event.respondWith(
      fetch(event.request).catch(() =>
        new Response(
          JSON.stringify({
            success: false,
            offline: true,
            message: 'You are offline. This action needs an internet connection to reach the server.'
          }),
          { headers: { 'Content-Type': 'application/json' }, status: 503 }
        )
      )
    );
    return;
  }

  // App shell: cache-first, fall back to network, then update cache.
  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((response) => {
        if (response.ok) {
          const clone = response.clone();
          caches.open(SHELL_CACHE).then((cache) => cache.put(event.request, clone));
        }
        return response;
      });
    })
  );
});
