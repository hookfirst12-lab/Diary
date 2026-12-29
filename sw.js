// 앱 화면 파일을 폰에 보관해서 인터넷이 없어도 열리게 함 (일기는 여기 없음)
const NAME = 'diary-v42';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'manifest.json', 'icon.png', 'myeongjo.woff', 'hand.woff', 'watercolor.jpg', 'bg-pink.jpg', 'bg-forest.jpg', 'bg-sunset.jpg'];
self.addEventListener('install', e => e.waitUntil(caches.open(NAME)
  .then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))
  .then(() => self.skipWaiting())));
// 고르는 글꼴은 처음 쓸 때 한 번만 받아서 따로 보관 (앱이 업데이트돼도 다시 받지 않음)
const FONTBOX = 'fonts1-diary';
const font = async r => {
  const box = await caches.open(FONTBOX), had = await box.match(r);
  if (had) return had;
  const got = await fetch(r);
  if (got.ok) await box.put(r, got.clone());
  return got;
};
self.addEventListener('fetch', e => e.respondWith(/\/f-[a-z]+\.woff$/.test(new URL(e.request.url).pathname) ? font(e.request) : caches.match(e.request).then(r => r || fetch(e.request))));
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(k => Promise.all(k.filter(n => n.startsWith('diary-') && n !== NAME).map(n => caches.delete(n))))));
