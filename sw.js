// 앱 화면 파일을 폰에 보관해서 인터넷이 없어도 열리게 함 (일기는 여기 없음)
const NAME = 'diary-v52';
// 큰 업데이트를 낼 때만 BIG을 1 올리고 NOTE에 무엇이 바뀌는지 적음 → 쓰는 사람에게 업데이트할지 물어봄.
// BIG이 그대로면 묻지 않고 다음에 열 때 조용히 바뀜
const BIG = 3;
const NOTE = '새해 목표 세우고 일기에서 체크하기\n달력 위 목표는 옆으로 밀어서 보기\n매주 습관은 1년 52주로 계산하기';
const VER = Number(NAME.split('-v')[1]);
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'manifest.json', 'icon.png', 'myeongjo.woff', 'hand.woff', 'watercolor.jpg', 'bg-pink.jpg', 'bg-forest.jpg', 'bg-sunset.jpg'];
self.addEventListener('install', e => e.waitUntil(caches.open(NAME)
  .then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))
  .then(() => self.skipWaiting())));

// 지금 보여줄 버전(use)과 허락을 기다리는 큰 버전(next)을 적어 두는 쪽지
const STATE = 'state1-diary';
let memo;
const state = () => memo || (memo = caches.open(STATE).then(c => c.match('state')).then(r => r ? r.json() : {}).catch(() => ({})));
async function setState(v) {
  await (await caches.open(STATE)).put('state', new Response(JSON.stringify(v)));
  memo = Promise.resolve(v);
}
const sweep = async keep => { for (const n of await caches.keys()) if (n.startsWith('diary-') && !keep.includes(n)) await caches.delete(n); };
const me = { name: NAME, big: BIG, ver: VER };
async function take() { await setState({ use: me }); await sweep([NAME]); }
self.addEventListener('activate', e => e.waitUntil((async () => {
  const { use } = await state();
  // 허락받지 않은 큰 업데이트면 쓰던 버전을 그대로 두고 기다림
  if (use && BIG > use.big && await caches.has(use.name)) { await setState({ use, next: { ...me, note: NOTE } }); await sweep([NAME, use.name]); }
  else await take();
})()));
self.addEventListener('message', e => {
  if (e.data === 'update') e.waitUntil(take().then(() => e.ports[0].postMessage('ok')));
});

// 고르는 글꼴은 처음 쓸 때 한 번만 받아서 따로 보관 (앱이 업데이트돼도 다시 받지 않음)
const FONTBOX = 'fonts1-diary';
const font = async r => {
  const box = await caches.open(FONTBOX), had = await box.match(r);
  if (had) return had;
  const got = await fetch(r);
  if (got.ok) await box.put(r, got.clone());
  return got;
};
const page = async r => {
  const { use } = await state();
  return (use && await caches.match(r, { cacheName: use.name })) || await caches.match(r, { cacheName: NAME }) || fetch(r);
};
self.addEventListener('fetch', e => e.respondWith(/\/f-[a-z]+\.woff$/.test(new URL(e.request.url).pathname) ? font(e.request) : page(e.request)));
