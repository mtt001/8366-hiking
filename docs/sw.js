/* 8366 Go Hiking! offline support.
   - Map tiles: served from the Cache API first (the page stores the whole route area there).
   - Site files: network first (so updates arrive), cached copy when there is no signal. */
var SHELL = 'shell-v1';
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (event) { event.waitUntil(self.clients.claim()); });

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

  var net = fetch(req).then(function (res) {
    if (res && res.status === 200) { var copy = res.clone(); caches.open(SHELL).then(function (c) { c.put(req, copy); }); }
    return res;
  });
  event.respondWith(Promise.race([net, wait(req.mode === 'navigate' ? 4000 : 6000)]).catch(function () {
    return caches.match(req).then(function (hit) {
      return hit || caches.match(req, {ignoreSearch: true});
    }).then(function (hit) {
      if (hit) return hit;
      if (req.mode === 'navigate') return caches.match(new URL('./', self.registration.scope).href, {ignoreSearch: true}).then(function (home) { return home || net; });
      return net;
    });
  }));
});
