/* 8366 Go Hiking! offline support.
   - Map tiles: served from the Cache API first (the page stores the whole route area there).
   - Site files: network first (so updates arrive), cached copy when there is no signal. */
var SHELL = 'shell-v1';
self.addEventListener('install', function () { self.skipWaiting(); });
// Pages are stored once per path, without ?r= or ?d=, so the offline copy is always the newest one seen.
function pageKey(href) { var u = new URL(href); return u.origin + u.pathname; }
function isPage(href) { return /(\/|\.html)$/.test(new URL(href).pathname); }

self.addEventListener('activate', function (event) {
  event.waitUntil(self.clients.claim());
  // Replace the old copies (one per ?r= address) with one fresh page. Without signal nothing is removed.
  var home = pageKey(self.registration.scope);
  event.waitUntil(fetch(home, {cache: 'no-store'}).then(function (res) {
    if (res.status !== 200) return;
    return caches.open(SHELL).then(function (c) {
      return c.put(home, res).then(function () { return c.keys(); }).then(function (keys) {
        return Promise.all(keys.filter(function (k) { return isPage(k.url) && new URL(k.url).search; }).map(function (k) { return c.delete(k); }));
      });
    });
  }).catch(function () {}));
});

function wait(ms) { return new Promise(function (_, reject) { setTimeout(function () { reject(new Error('timeout')); }, ms); }); }

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);

  if (url.hostname === 'tile.openstreetmap.org') {
    event.respondWith(caches.match(url.href).then(function (hit) {
      return hit || fetch(url.href, {mode: 'cors'});
    }));
    return;
  }

  if (url.hostname === 'cdnjs.cloudflare.com') {
    event.respondWith(caches.match(url.href).then(function (hit) {
      return hit || fetch(url.href, {mode: 'cors'}).then(function (res) {
        if (res.status === 200) { var copy = res.clone(); caches.open(SHELL).then(function (c) { c.put(url.href, copy); }); }
        return res;
      });
    }));
    return;
  }

  if (url.origin !== self.location.origin) return;
  // The reload button asks the server directly and must never get a stored copy.
  if (req.cache === 'no-store') return;

  var page = req.mode === 'navigate', key = page ? pageKey(req.url) : req;
  var net = (page ? fetch(req, {cache: 'no-cache'}) : fetch(req)).then(function (res) {
    if (res && res.status === 200) { var copy = res.clone(); caches.open(SHELL).then(function (c) { c.put(key, copy); }); }
    return res;
  });
  event.respondWith(Promise.race([net, wait(page ? 4000 : 6000)]).catch(function () {
    return caches.match(key).then(function (hit) {
      return hit || caches.match(req, {ignoreSearch: true});
    }).then(function (hit) {
      if (hit) return hit;
      if (page) return caches.match(new URL('./', self.registration.scope).href, {ignoreSearch: true}).then(function (home) { return home || net; });
      return net;
    });
  }));
});
