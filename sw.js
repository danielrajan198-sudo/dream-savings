/*
 * Dream Savings — service worker (offline support).
 *
 * WHAT IT DOES
 *  - Saves a copy of the app itself (pages, styles, scripts, icons) so the app opens with no internet.
 *  - NEVER stores financial data. Earnings, withdrawals, offerings and goals live only in IndexedDB,
 *    which this file never reads or writes. Only the fixed list in PRECACHE below is ever cached;
 *    nothing is cached "on the fly".
 *
 * SAFE UPDATES
 *  - A new version installs quietly in the background and WAITS. The app shows "Update ready";
 *    the new version only takes over when the person taps Update. Old caches are then deleted.
 *  - Updating replaces app files only. IndexedDB (all your records) is never touched.
 *
 * BUILD below is stamped automatically by `node tools/stamp.js` (a hash of every file in PRECACHE).
 * Do not edit it by hand. Run the stamp script after changing ANY app file, or phones keep the old version.
 */
'use strict';

const BUILD = '4f5471c5326f';
const CACHE_PREFIX = 'dream-savings-app-';
const CACHE_NAME = CACHE_PREFIX + BUILD;

// Every path is relative to this file, so it works from https://<user>.github.io/dream-savings/ and from localhost.
const PRECACHE = [
  "./",
  "index.html",
  "manifest.webmanifest",
  "css/styles.css",
  "js/money.js",
  "js/weeks.js",
  "js/backup.js",
  "js/db.js",
  "js/store.js",
  "js/pwa.js",
  "js/ui/components.js",
  "js/ui/earnings-sheet.js",
  "js/ui/entry-card.js",
  "js/ui/ring.js",
  "js/ui/home.js",
  "js/ui/history.js",
  "js/ui/church.js",
  "js/ui/withdrawals.js",
  "js/ui/goals.js",
  "js/ui/settings.js",
  "js/app.js",
  "icons/icon.svg",
  "icons/icon-32.png",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/icon-maskable-192.png",
  "icons/icon-maskable-512.png",
  "icons/apple-touch-icon.png"
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    // `reload` skips the browser's HTTP cache, so we never save a stale copy of a file.
    // If any file fails, the whole install fails and the old version keeps running (all-or-nothing).
    await cache.addAll(PRECACHE.map((p) => new Request(p, { cache: 'reload' })));
    // Deliberately NO skipWaiting(): the new version waits until the person chooses to update.
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(
      names.filter((n) => n.startsWith(CACHE_PREFIX) && n !== CACHE_NAME).map((n) => caches.delete(n))
    );
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // never touch other sites
  event.respondWith(respond(req));
});

async function respond(req) {
  // Look only in OUR current cache (the versions of all files always match each other).
  const hit = await caches.match(req, { cacheName: CACHE_NAME, ignoreSearch: true });
  if (hit) return hit;

  if (req.mode === 'navigate') {
    // Opening the app from a link/icon/refresh: always serve the app shell, even with no connection.
    const shell = await caches.match(new Request('index.html'), { cacheName: CACHE_NAME });
    if (shell) return shell;
  }

  try {
    return await fetch(req);                       // something we do not cache: ask the network
  } catch (err) {
    return new Response('You are offline, and this file is not saved on your phone.', {
      status: 503, statusText: 'Offline', headers: { 'Content-Type': 'text/plain; charset=utf-8' }
    });
  }
}
