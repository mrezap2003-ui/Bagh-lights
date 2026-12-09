/*
  sw.js - service worker of the Bagh remote page (goes with bagh_remote_alarm_v31.html)

  What it does
   - keeps a copy of the remote page (the HTML file next to it) in the browser, so the page, and the SMS / call remote inside it,
     still opens when the phone has NO internet (a power cut, no data).
   - every time the phone has internet, the page is fetched again in the background, so the stored copy is always the newest one
     (the new version shows the next time the page is opened).

  How to use
   - put this file in the SAME folder as the remote page on your server and keep the name "sw.js".
   - the page must be opened from an https address (a browser rule; http://localhost also works for a test).
   - if the remote page file is saved on the phone itself, you do NOT need this file.
   - to force a refresh of the stored copy after you replace the remote page: change CACHE below (for example bagh-v32).

  Only the page itself (same address) is stored. Live data (MQTT / the module) is never stored, because it is not loaded by fetch().
*/
var CACHE = 'bagh-remote-v43';

self.addEventListener('install', function (e) {
  self.skipWaiting();
  // store the page now (the address of this folder and the page file); a failure here must not stop the install
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return c.add(new Request(self.registration.scope, { cache: 'reload' })).catch(function () {});
  }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (names) {
      return Promise.all(names.filter(function (n) { return n !== CACHE; }).map(function (n) { return caches.delete(n); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;       // other sites (weather, fonts ...) are not handled
  if (url.pathname.indexOf('/api/') >= 0) return;        // never store anything of the module API
  // only the page itself (a page load or an .html file)
  var isPage = req.mode === 'navigate' || /\.html?$/i.test(url.pathname) || url.pathname.slice(-1) === '/';
  if (!isPage) return;
  // (v43 fix) the page's own update check asks for  page?_=time : it must see the NEW file on the server, so it goes to the network first
  if (url.searchParams.has('_')) {
    e.respondWith(
      fetch(new Request(req.url, { cache: 'no-store' })).then(function (res) {
        if (res && res.ok) {
          var clean = new URL(req.url); clean.search = '';
          caches.open(CACHE).then(function (c) { c.put(new Request(clean.href), res.clone()); });
        }
        return res;
      }).catch(function () {
        return caches.open(CACHE).then(function (c) { return c.match(req, { ignoreSearch: true }); });
      })
    );
    return;
  }
  // the stored copy is shown at once and refreshed in the background; with no copy yet the network is used
  e.respondWith(
    caches.open(CACHE).then(function (c) {
      return c.match(req, { ignoreSearch: true }).then(function (hit) {
        var net = fetch(req).then(function (res) {
          if (res && res.ok) c.put(req, res.clone());
          return res;
        }).catch(function () { return hit; });
        return hit || net;
      });
    })
  );
});
