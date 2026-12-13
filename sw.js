// 오프라인에서도 앱 화면이 열리도록 앱 파일을 저장해 둔다 (날씨는 저장하지 않음)
// 새 버전을 올리면 index.html의 ?v= 숫자와 아래 CACHE 이름을 함께 올린다.
var CACHE = 'voice-todo-v36';
var V = '?v=36';
var FILES = ['./', 'index.html', 'style.css' + V, 'parser.js' + V, 'weather.js' + V, 'sky.js' + V, 'photos.js' + V, 'issues.js' + V, 'lent.js' + V, 'app.js' + V, 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return c.addAll(FILES.map(function (f) { return new Request(f, { cache: 'reload' }); }));
  }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== CACHE && k.indexOf('voice-todo-') === 0; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
// 앱 파일: 인터넷이 되면 항상 서버에 새 버전을 확인(no-cache), 안 되면 저장본
self.addEventListener('fetch', function (e) {
  var u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(function (r) {
    if (r.ok && !/[?&]u=/.test(u.search)) { var cp = r.clone(); caches.open(CACHE).then(function (c) { c.put(e.request, cp); }); }
    return r;
  }).catch(function () {
    return caches.match(e.request).then(function (r) {
      if (r) return r;
      return caches.match(e.request, { ignoreSearch: true }).then(function (r2) { return r2 || (e.request.mode === 'navigate' ? caches.match('index.html') : Response.error()); });
    });
  }));
});
