// 앱 화면 파일을 폰에 보관해서 인터넷이 없어도 열리게 함 (일기는 여기 없음)
const NAME = 'diary-v24';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'manifest.json', 'icon.png', 'myeongjo.woff', 'hand.woff', 'watercolor.jpg', 'bg-pink.jpg', 'bg-forest.jpg', 'bg-sunset.jpg'];
self.addEventListener('install', e => e.waitUntil(caches.open(NAME)
  .then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))
  .then(() => self.skipWaiting())));
self.addEventListener('fetch', e => e.respondWith(caches.match(e.request).then(r => r || fetch(e.request))));
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(k => Promise.all(k.filter(n => n.startsWith('diary-') && n !== NAME).map(n => caches.delete(n))))));
