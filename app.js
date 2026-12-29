const $ = id => document.getElementById(id);
const enc = new TextEncoder(), dec = new TextDecoder();
let db, key, meta, view = new Date(), day, media = [], dirty = false, urls = [], bgUrl, backupFile, busy = false, sel, pvUrl;
let mood = '', version = 0, timer, saving = Promise.resolve(), all = [];
const MOOD_NAMES = {
  '😊': '기쁨', '🥰': '사랑', '😐': '보통', '😢': '슬픔', '😡': '화남', '🤩': '설렘', '😴': '피곤', '😌': '편안', '😆': '신남', '🥳': '축하', '😎': '뿌듯', '🥹': '감동',
  '🙏': '감사', '💪': '열심', '😋': '맛있음', '🤔': '고민', '😰': '불안', '😔': '우울', '😤': '답답', '😳': '민망', '😮': '놀람', '🥱': '지루', '🤒': '아픔', '🫠': '멍함',
};
const FIRST_MOODS = ['😊', '🥰', '😐', '😢', '😡'];
let MOODS = [...FIRST_MOODS];
let ddays = [], shareKind = 'backup';

// ---------- 저장소(IndexedDB): 아이폰 안의 작은 데이터베이스 ----------
const openDB = () => new Promise((ok, no) => {
  const r = indexedDB.open('diary', 1);
  r.onupgradeneeded = () => ['kv', 'entries', 'media'].forEach(s => r.result.createObjectStore(s));
  r.onsuccess = () => ok(r.result);
  r.onerror = () => no(r.error);
});
const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const get = (s, k) => req(db.transaction(s).objectStore(s).get(k));
const keys = s => req(db.transaction(s).objectStore(s).getAllKeys());
// 한 번 푼 일기를 앱이 켜져 있는 동안 기억함 (폰에 저장하지 않고, 잠그면 사라짐)
const memo = new Map();
let memoTurn = 0;
const copyOf = e => ({ ...e, media: e.media.map(m => ({ ...m })) });
// 여러 변경을 한 번에 처리: 전부 성공하거나 전부 취소
const write = fn => new Promise((ok, no) => {
  const t = db.transaction(['kv', 'entries', 'media'], 'readwrite');
  const changedDays = new Set(), forget = () => { memoTurn++; if (changedDays.has('*')) memo.clear(); else changedDays.forEach(d => memo.delete(d)); };
  t.oncomplete = () => { forget(); ok(); };
  t.onabort = t.onerror = () => { forget(); no(t.error); };
  fn(n => {
    const st = t.objectStore(n);
    if (n !== 'entries') return st;
    // 일기가 바뀌면 기억해 둔 것을 버려서 옛 내용이 나오지 않게 함
    const mark = d => { changedDays.add(d); forget(); };
    return { put: (v, d) => { mark(d); return st.put(v, d); }, delete: d => { mark(d); return st.delete(d); }, clear: () => { mark('*'); return st.clear(); } };
  });
});

// ---------- 암호화 ----------
async function makeKey(pw, salt) {
  const base = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 600000, hash: 'SHA-256' },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function lockData(buf, k = key) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  return { iv, data: await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, buf) };
}
const openData = (o, k = key) => crypto.subtle.decrypt({ name: 'AES-GCM', iv: o.iv }, k, o.data);
const parse = async v => JSON.parse(dec.decode(await openData(v)));
const readEntry = async d => {
  if (memo.has(d)) return copyOf(memo.get(d));
  const turn = memoTurn, v = await get('entries', d);
  if (!v) return { text: '', media: [] };
  const e = await parse(v);
  if (turn === memoTurn) memo.set(d, e);
  return copyOf(e);
};

function show(id) {
  ['lock', 'cal', 'editor', 'settings', 'search', 'stats', 'gallery', 'trash'].forEach(s => $(s).hidden = s !== id && !(s === 'cal' && id === 'editor'));
  $('dim').hidden = id !== 'editor';
  scrollTo(0, 0);
}
// 오류가 나면 알려주고, 처리 중에는 중복 실행을 막음
const run = fn => async e => {
  if (busy) return;
  busy = true;
  try { await fn(e); }
  catch (err) { alert('문제가 생겼어요: ' + (err && (err.message || err.name) || '저장 공간을 확인해주세요')); }
  finally { busy = false; }
};

// 오래 걸리는 일을 하는 동안 안내창을 띄움
const wait = msg => { $('waitMsg').textContent = msg || ''; $('wait').hidden = !msg; };

// ---------- 첨부 파일 이름표 ----------
// 비밀번호 변경이나 백업 불러오기 때 새 파일들을 새 이름표(ns)로 옆에 쌓아두고, 다 되면 한 번에 바꿔치기함.
// 한 개씩 처리해서 메모리를 적게 쓰고, 중간에 꺼져도 원래 것이 그대로 남음
const mk = id => (meta && meta.ns || '') + id;
const newNs = () => 'n' + crypto.randomUUID() + ':';
const mine = (k, ns) => ns ? k.startsWith(ns) : !k.includes(':');
const mediaIds = async () => { const ns = meta.ns || ''; return (await keys('media')).filter(k => mine(k, ns)).map(k => k.slice(ns.length)); };
async function dropStray() {
  const ns = meta && meta.ns || '';
  const stray = (await keys('media')).filter(k => !mine(k, ns));
  if (stray.length) await write(s => stray.forEach(k => s('media').delete(k)));
}
const SECRETS = ['bg', 'dday', 'trash']; // kv 안에서 암호화해 두는 것들

// ---------- 잠금 ----------
const NO_PW = 'no-password'; // 비밀번호를 끄면 누구나 여는 고정 열쇠를 씀
async function init() {
  db = await openDB();
  meta = await get('kv', 'meta');
  await applyTheme();
  if (meta && meta.open) {
    $('lock').hidden = true;
    key = await makeKey(NO_PW, meta.salt);
    return enter();
  }
  $('lockMsg').textContent = meta ? '비밀번호를 입력하세요' : '새 비밀번호를 정하세요 (1자 이상). 잊으면 복구할 수 없어요.';
  $('pw2').hidden = $('noPw').hidden = !!meta;
  const photo = meta && await get('kv', 'lockbg');
  const preset = meta && await get('kv', 'preset');
  paintBg(photo, preset);
  $('lock').classList.toggle('photo', !!photo || preset === 'forest' || preset === 'sunset');
  show('lock');
}
async function enter() {
  $('pw').value = $('pw2').value = '';
  if (!await get('kv', 'bak')) await write(s => s('kv').put(Date.now(), 'bak'));
  await applyBg();
  await applyTheme();
  await loadMoods();
  await applyAccent();
  await applyFont();
  await applyOrig();
  await loadDdays();
  await dropStray();
  await purgeTrash();
  drawPwMenu();
  await drawCalendar();
  show('cal');
  askKeep();
  setTimeout(() => readAll().catch(() => {}), 1200); // 달력이 뜬 뒤에 미리 풀어둠
  // 지난번에 만든 임시 백업 파일 정리
  if (!backupFile) try { await (await navigator.storage.getDirectory()).removeEntry('backup.tmp'); } catch {}
}

// ---------- 저장 보호: 공간이 부족해도 지우지 말아 달라고 아이폰에 요청 ----------
async function askKeep() {
  let kept = false;
  try { kept = await navigator.storage.persisted() || await navigator.storage.persist(); } catch {}
  $('keep').textContent = kept ? '🛡️ 저장 보호: 켜짐 (자동 삭제 대상에서 빠짐)' : '⚠️ 저장 보호: 꺼짐 (백업을 더 자주 해주세요)';
}
async function newMetaFor(pw, open) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const k = await makeKey(open ? NO_PW : pw, salt);
  return { k, m: { salt, open, check: await lockData(enc.encode('ok'), k) } };
}
async function start(pw, open) {
  const { k, m } = await newMetaFor(pw, open);
  await write(s => s('kv').put(m, 'meta'));
  key = k; meta = m;
  await enter();
}
$('unlock').onclick = run(async () => {
  const pw = $('pw').value;
  if (!meta) {
    if (!pw || pw !== $('pw2').value) return alert('1자 이상, 두 칸이 같아야 해요');
    return start(pw, false);
  }
  const k = await makeKey(pw, meta.salt);
  try { await openData(meta.check, k); } catch { return alert('비밀번호가 달라요'); }
  key = k;
  await enter();
});
$('noPw').onclick = run(async () => {
  if (confirm('비밀번호가 없으면 이 폰을 만지는 사람은 누구나 일기를 볼 수 있어요. 계속할까요?')) await start('', true);
});

// ---------- 달력 ----------
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
// 작은 사진(썸네일): 큰 사진을 매번 풀면 느려서, 작게 줄인 것을 일기 안에 함께 암호화해 둠
let thumbUrls = [], thumbTurn = 0;
async function makeThumb(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const c = document.createElement('canvas'), n = 132, side = Math.min(img.naturalWidth, img.naturalHeight);
    c.width = c.height = n;
    const g = c.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, n, n);
    g.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, n, n);
    return c.toDataURL('image/jpeg', 0.75).split(',')[1];
  } catch { return ''; }
  finally { URL.revokeObjectURL(url); }
}
function addThumb(b, data) {
  const img = document.createElement('img');
  img.src = URL.createObjectURL(new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))], { type: 'image/jpeg' }));
  img.alt = '';
  img.className = 'thumb';
  thumbUrls.push(img.src);
  b.classList.add('pic');
  b.append(img);
}
// 예전에 넣은 사진은 달력을 볼 때 뒤에서 하나씩 작은 사진을 만들어 둠
async function fillThumbs(todo) {
  const turn = ++thumbTurn;
  for (const [d, photo, b] of todo) {
    while (busy) await new Promise(ok => setTimeout(ok, 200));
    if (turn !== thumbTurn) return;
    const rec = await get('media', mk(photo.id));
    if (!rec) continue;
    const thumb = await makeThumb(new Blob([await openData(rec)], { type: photo.type }));
    while (busy) await new Promise(ok => setTimeout(ok, 200));
    if (turn !== thumbTurn) return;
    if (!thumb) { if (!b.dataset.mood) { b.classList.add('has'); mark(b, 'dot', ''); } continue; }
    addThumb(b, thumb);
    await (saving = saving.catch(() => {}).then(async () => {
      const e = await readEntry(d), x = e.media.find(m => m.id === photo.id);
      if (!x) return;
      x.thumb = thumb;
      const v = await lockData(enc.encode(JSON.stringify(e)));
      await write(s => s('entries').put(v, d));
    }));
  }
}
// ---------- 공휴일 ----------
// 설날·부처님오신날·추석은 음력이라 1990~2050년 날짜를 미리 계산해 둠 (해마다 12글자: 월일 3개)
const LUNAR = '012705021003021505210922020405100911012305280930021005180920013105070909021905240927020805140916012805031005021605220924020505110912012405011001021205190921020105080911012205260928020905150918012905051006021805240925020705120914012605021003021405210922020305100912012305280930021005170919013105060908021905250927020805140915012805031004021605220924020505120913012504301001021205190921020105080910012205270929021005150917012905051006021705240925020705130915012705021003021305200922020305090912012305281001021105160919013105060908021905250927020805150916012805031004021505220924020405110913012404301002021205180921020105070910012205260928021005160917013005051005021705240925020605130915012605021004021405200922020205090911012305280930';
// 선거일과 임시공휴일은 정해질 때마다 여기에 추가
const EXTRA = {
  '2012-04-11': '국회의원 선거일', '2012-12-19': '대통령 선거일', '2014-06-04': '지방선거일', '2015-08-14': '임시공휴일', '2016-04-13': '국회의원 선거일',
  '2016-05-06': '임시공휴일', '2017-05-09': '대통령 선거일', '2018-06-13': '지방선거일', '2020-04-15': '국회의원 선거일', '2020-08-17': '임시공휴일',
  '2022-03-09': '대통령 선거일', '2022-06-01': '지방선거일', '2023-10-02': '임시공휴일', '2024-04-10': '국회의원 선거일', '2024-10-01': '임시공휴일',
  '2025-01-27': '임시공휴일', '2025-06-03': '대통령 선거일', '2026-06-03': '지방선거일', '2028-04-12': '국회의원 선거일',
};
const holCache = {};
function holidays(y) {
  if (holCache[y]) return holCache[y];
  const list = []; // [날짜, 이름, 대체공휴일 방식]
  const at = (m, d, k = 0) => ymd(new Date(y, m - 1, d + k));
  const add = (when, name, rule) => list.push([when, name, rule]);
  // 토·일요일이나 다른 공휴일과 겹치면 대체공휴일이 생기는 해부터 'sat'
  const from = year => y >= year ? 'sat' : '';
  add(at(1, 1), '새해 첫날');
  add(at(3, 1), '삼일절', from(2022));
  if (y <= 2005) add(at(4, 5), '식목일');
  if (y >= 2026) add(at(5, 1), '노동절', 'sat');
  add(at(5, 5), '어린이날', from(2014));
  add(at(6, 6), '현충일');
  if (y <= 2007 || y >= 2026) add(at(7, 17), '제헌절', from(2026));
  add(at(8, 15), '광복절', from(2021));
  add(at(10, 3), '개천절', from(2021));
  if (y >= 2013 || y === 1990) add(at(10, 9), '한글날', from(2021));
  add(at(12, 25), '성탄절', from(2023));
  const l = LUNAR.slice((y - 1990) * 12, (y - 1990) * 12 + 12);
  if (y >= 1990 && l.length === 12) {
    const [s, b, c] = [0, 4, 8].map(i => [Number(l.slice(i, i + 2)), Number(l.slice(i + 2, i + 4))]);
    for (const [day, name] of [[s, '설날'], [c, '추석']]) for (const k of [-1, 0, 1]) add(at(...day, k), k ? name + ' 연휴' : name, y >= 2014 ? 'sun-' + name : '');
    add(at(...b), '부처님오신날', from(2023));
  }
  const map = new Map();
  for (const [d, name] of list) map.set(d, map.has(d) ? `${map.get(d)}·${name}` : name);
  // 대체공휴일: 겹친 날 뒤의 첫 평일
  const week = d => new Date(d + 'T00:00').getDay(), done = new Set(), subs = [];
  for (const [d, name, rule] of [...list].sort((p, q) => p[0] < q[0] ? -1 : 1)) {
    if (!rule) continue;
    const long = rule.startsWith('sun-'), clash = list.filter(x => x[0] === d).length > 1;
    if (!(week(d) === 0 || clash || (!long && week(d) === 6))) continue;
    const once = long ? rule : d;
    if (done.has(once) || done.has(d)) continue;
    done.add(once); done.add(d);
    subs.push([long ? list.filter(x => x[2] === rule).map(x => x[0]).sort().pop() : d, long ? rule.slice(4) : name]);
  }
  for (const [d, name] of subs) {
    const t = new Date(d + 'T00:00');
    do t.setDate(t.getDate() + 1); while ([0, 6].includes(t.getDay()) || map.has(ymd(t)));
    map.set(ymd(t), `대체공휴일(${name})`);
  }
  for (const d in EXTRA) if (d.startsWith(y + '-') && !map.has(d)) map.set(d, EXTRA[d]);
  return holCache[y] = map;
}
// 좁은 칸에 들어가게 줄인 이름
const shortHol = name => name.startsWith('대체') ? '대체공휴일' : name.endsWith('선거일') ? '선거일' : name === '새해 첫날' ? '새해' : name;
const holiday = d => holidays(Number(d.slice(0, 4))).get(d) || '';

const md = d => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일`;
// 그 달에서 처음 선택할 날: 고른 날 → 오늘 → 1일
function firstDay(y, m) {
  const prefix = `${y}-${pad(m + 1)}`, today = ymd(new Date());
  return sel && sel.startsWith(prefix) ? sel : today.startsWith(prefix) ? today : `${prefix}-01`;
}
// 한 달치 칸 만들기 (달력과 넘어가는 종이가 함께 씀)
let lastTap2 = { at: 0 };
function mark(b, cls, text) { const x = document.createElement('i'); x.className = cls; x.textContent = text; b.append(x); }
async function monthCells(y, m, todo) {
  const cells = [], blank = () => cells.push(document.createElement('span')), pick = firstDay(y, m), jobs = [];
  for (let i = 0; i < new Date(y, m, 1).getDay(); i++) blank();
  for (let n = 1; n <= new Date(y, m + 1, 0).getDate(); n++) {
    const b = document.createElement('button'), d = ymd(new Date(y, m, n)), num = document.createElement('span');
    num.className = 'num';
    num.textContent = n;
    b.append(num);
    b.dataset.d = d;
    const hol = holiday(d);
    if (hol || cells.length % 7 === 0) b.classList.add('red');
    if (hol) {
      b.setAttribute('aria-label', `${md(d)} ${hol}`);
      const t = document.createElement('small');
      t.className = 'hname';
      t.textContent = shortHol(hol);
      b.append(t);
    }
    if (d === ymd(new Date())) b.classList.add('today');
    if (d === pick) b.classList.add('sel');
    if (special(d).length) { b.classList.add('heart'); mark(b, 'hrt', '❤️'); }
    const names = ddays.filter(x => x.date === d).map(x => x.name);
    if (names.length) {
      const t = document.createElement('small');
      t.className = 'dtag';
      t.textContent = names.join(', ');
      b.append(t);
    }
    // 한 번 누르면 미리보기, 빠르게 두 번 누르면 일기장 열기
    b.onclick = async () => {
      const twice = lastTap2.d === d && Date.now() - lastTap2.at < 450;
      lastTap2 = twice ? { at: 0 } : { d, at: Date.now() };
      if (!twice) return run(() => select(d))();
      while (busy) await new Promise(ok => setTimeout(ok, 20));
      run(() => openDay(d, b))();
    };
    cells.push(b);
    jobs.push([d, b]);
  }
  while (cells.length % 7) blank(); // 마지막 줄 빈칸 채우기
  const fill = async () => {
    const has = new Set(await keys('entries'));
    for (const [d, b] of jobs) {
      if (!has.has(d)) continue;
      const e = await readEntry(d), photo = e.media.find(x => x.type.startsWith('image'));
      if (e.mood) { b.classList.add('mood'); b.dataset.mood = e.mood; mark(b, 'mface', e.mood); }
      else if (!photo) { b.classList.add('has'); mark(b, 'dot', ''); }
      if (photo && photo.thumb) addThumb(b, photo.thumb);
      else if (photo && todo) todo.push([d, photo, b]);
    }
    return has;
  };
  return { cells, fill };
}
async function drawCalendar() {
  const y = view.getFullYear(), m = view.getMonth(), todo = [], old = thumbUrls;
  thumbUrls = [];
  const { cells, fill } = await monthCells(y, m, todo);
  const has = await fill();
  $('month').textContent = `${y}년 ${m + 1}월`;
  $('days').replaceChildren(...cells);
  setTimeout(() => old.forEach(u => URL.revokeObjectURL(u)), 1500);
  await select(firstDay(y, m));
  await drawNotices(has);
  prepare();
  fillThumbs(todo).catch(() => {});
}

// ---------- 알림: 백업 / 지난 해 오늘 ----------
async function drawNotices(has) {
  $('remind').hidden = !has.size || Date.now() - await get('kv', 'bak') < 7 * 86400000;
  const today = ymd(new Date());
  const old = [...has].filter(d => d.slice(5) === today.slice(5) && d < today).sort().pop();
  $('past').hidden = !old;
  if (old) {
    const n = today.slice(0, 4) - old.slice(0, 4);
    $('past').textContent = `📅 ${n === 1 ? '작년' : n + '년 전'} 오늘의 일기 보기`;
    $('past').onclick = run(() => openDay(old));
  }
}

// ---------- 하단 미리보기 ----------
async function select(d) {
  sel = d;
  document.querySelectorAll('#days button').forEach(b => b.classList.toggle('sel', b.dataset.d === d));
  const e = await readEntry(d);
  if (pvUrl) URL.revokeObjectURL(pvUrl);
  pvUrl = null;
  const photo = e.media.find(m => m.type.startsWith('image'));
  if (photo) try { pvUrl = URL.createObjectURL(await loadMedia(photo)); } catch {} // 사진이 깨졌어도 글은 보이게
  $('pvImg').hidden = !pvUrl;
  if (pvUrl) $('pvImg').src = pvUrl; else $('pvImg').removeAttribute('src');
  const line = $('pvDate'), more = (text, cls) => { const x = document.createElement('span'); x.className = cls; x.textContent = text; line.append(x); };
  line.textContent = md(d) + (e.mood ? ' ' + e.mood : '');
  if (holiday(d)) more(holiday(d), 'hol');
  const marks = [...ddays.filter(x => x.date === d).map(x => x.name), ...special(d)];
  if (marks.length) more('❤️ ' + marks.join(', '), 'mark');
  // 태그는 날짜 옆에 보여주고, 글 끝에 달아둔 태그는 본문에서 뺌 (문장 중간의 태그는 그대로)
  tagsOf(e.text).forEach(t => more(t, 'tag'));
  const body = e.text.normalize('NFC').split('\n').map(l => [l, l.replace(/(\s*#[\p{L}\p{N}_]+)+\s*$/u, x => x.match(TAG).every(isTag) ? '' : x)])
    .filter(([l, cut]) => cut.trim() || !l.trim()).map(x => x[1]).join('\n').trim();
  if (body) paintText($('pvText'), body);
  else if (e.text.trim()) $('pvText').textContent = '';
  else $('pvText').textContent = e.media.length ? `첨부 ${e.media.length}개` : '여기를 눌러 일기 쓰기';
}
$('preview').onclick = run(() => openDay(sel, $('preview')));

// ---------- 달력을 옆으로 밀어서 달 넘기기 (종이가 말리며 넘어가는 모양) ----------
const card = $('days').closest('.card'), calm = matchMedia('(prefers-reduced-motion: reduce)');
const pause = ms => new Promise(ok => setTimeout(ok, ms));
let drag = null, swipedAt = 0;
const stage = $('stage');
let hurry = false;

// 옆 달의 달력 한 장을 미리 만들어 둠 (밀자마자 바로 보이게)
let near = {};
function sheetOf(n) {
  const t = new Date(view.getFullYear(), view.getMonth() + n, 1), el = card.cloneNode(true);
  el.classList.remove('turning');
  el.querySelectorAll('[id]').forEach(x => x.removeAttribute('id'));
  el.setAttribute('aria-hidden', 'true');
  el.style.pointerEvents = 'none';
  el.querySelector('h2 button').textContent = `${t.getFullYear()}년 ${t.getMonth() + 1}월`;
  const sheet = { el, to: t };
  sheet.ready = (async () => {
    const { cells, fill } = await monthCells(t.getFullYear(), t.getMonth());
    el.querySelector('.days').replaceChildren(...cells);
    await fill();
    await Promise.all([...el.querySelectorAll('img')].map(x => x.decode().catch(() => {})));
  })().catch(() => {});
  return sheet;
}
const prepare = () => { if (!calm.matches) graphics(), near = { 1: sheetOf(1), '-1': sheetOf(-1) }; };

// ----- 달력 한 장(src)을 그림으로 옮겨 그리기: 종이 표면에 붙일 그림 -----
function drawSheet(src) {
  const base = src.getBoundingClientRect(), W = card.clientWidth, H = card.clientHeight, box = card.getBoundingClientRect(), dpr = Math.min(3, devicePixelRatio || 1);
  const dark = $('cal').classList.contains('light'), cv = document.createElement('canvas'), g = cv.getContext('2d');
  cv.width = Math.round(W * dpr);
  cv.height = Math.round(H * dpr);
  g.scale(dpr, dpr);
  const round = (x, y, w, h, r) => {
    r = Math.min(r, w / 2, h / 2);
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r);
    g.closePath();
  };
  round(0, 0, W, H, 16);
  g.clip();
  // 바탕: 지금 보이는 배경과 똑같이 그려서 넘기기 시작할 때 티가 안 나게 함
  g.fillStyle = dark ? '#7b858d' : '#fff';
  g.fillRect(0, 0, W, H);
  if (bgPic && bgPic.complete && bgPic.naturalWidth) {
    const bw = $('bg').clientWidth, bh = $('bg').clientHeight, k = Math.max(bw / bgPic.naturalWidth, bh / bgPic.naturalHeight);
    const iw = bgPic.naturalWidth * k, ih = bgPic.naturalHeight * k;
    g.drawImage(bgPic, (bw - iw) / 2 - box.left, (bh - ih) / 2 - box.top, iw, ih);
  }
  if (isDark()) { g.fillStyle = 'rgba(10,15,20,.74)'; g.fillRect(0, 0, W, H); }
  g.fillStyle = dark ? 'rgba(0,0,0,.5)' : 'rgba(255,254,250,.7)';
  g.fillRect(0, 0, W, H);
  const clear = v => !v || v === 'transparent' || /,\s*0\)$/.test(v);
  const range = document.createRange();
  const visit = el => {
    const cs = getComputedStyle(el), r = el.getBoundingClientRect(), x = r.left - base.left, y = r.top - base.top;
    if (cs.display === 'none') return;
    if (el !== src) {
      const oval = cs.borderTopLeftRadius.includes('%');
      const shape = d => { if (oval) { g.beginPath(); g.ellipse(x + r.width / 2, y + r.height / 2, r.width / 2 - d, r.height / 2 - d, 0, 0, 7); } else round(x + d, y + d, r.width - 2 * d, r.height - 2 * d, parseFloat(cs.borderTopLeftRadius) || 0); };
      if (el.tagName === 'IMG') {
        if (!el.naturalWidth) return;
        g.save();
        g.shadowColor = 'rgba(0,0,0,.25)'; g.shadowBlur = 3 * dpr; g.shadowOffsetY = dpr;
        g.fillStyle = '#fff'; shape(0); g.fill();
        g.restore();
        g.save();
        round(x + 2, y + 2, r.width - 4, r.height - 4, 3); g.clip();
        const side = Math.max(r.width, r.height) - 4;
        g.drawImage(el, x + r.width / 2 - side / 2, y + r.height / 2 - side / 2, side, side);
        g.restore();
        return;
      }
      if (el.tagName.toLowerCase() === 'svg') {
        g.save();
        g.translate(x, y); g.scale(r.width / 24, r.height / 24);
        g.strokeStyle = cs.color; g.lineWidth = 2; g.lineCap = 'round';
        for (const p of el.children) {
          const v = n => Number(p.getAttribute(n));
          if (p.tagName === 'circle') { g.beginPath(); g.arc(v('cx'), v('cy'), v('r'), 0, 7); g.stroke(); }
          else g.stroke(new Path2D(p.getAttribute('d')));
        }
        g.restore();
        return;
      }
      if (!clear(cs.backgroundColor)) { g.fillStyle = cs.backgroundColor; shape(0); g.fill(); }
      const ring = /inset/.test(cs.boxShadow) && cs.boxShadow.match(/rgba?\([^)]*\)/);
      if (ring) { g.strokeStyle = ring[0]; g.lineWidth = 2; shape(1); g.stroke(); }
      const line = parseFloat(cs.borderTopWidth);
      if (line && cs.borderTopStyle !== 'none') { g.fillStyle = cs.borderTopColor; g.fillRect(x, y, r.width, line); }
    }
    // 띄워 놓은 것(이모지, 이름표)은 화면처럼 맨 위에 그림
    const kids = [...el.childNodes], floats = kids.filter(x => x.nodeType === 1 && x.className !== 'days' && getComputedStyle(x).position === 'absolute');
    for (const kid of [...kids.filter(x => !floats.includes(x)), ...floats]) {
      if (kid.nodeType === 1) { visit(kid); continue; }
      if (kid.nodeType !== 3 || !kid.data.trim()) continue;
      range.selectNodeContents(kid);
      const t = range.getBoundingClientRect(), tag = el.classList.contains('dtag');
      g.save();
      if (tag) { g.beginPath(); g.rect(x + 3, y, r.width - 6, r.height); g.clip(); }
      g.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      g.fillStyle = cs.color;
      const m = g.measureText(kid.data), up = m.fontBoundingBoxAscent || parseFloat(cs.fontSize) * 0.88, down = m.fontBoundingBoxDescent || parseFloat(cs.fontSize) * 0.24;
      const left = Math.max(t.left - base.left, tag ? x + 3 : -1e4), at = t.top - base.top + (t.height - up - down) / 2 + up;
      g.fillText(kid.data.trim(), left, at);
      if (el.parentElement && el.parentElement.tagName === 'H2') { // 월 이름 옆 꺾쇠
        g.translate(t.right - base.left + 11.5, at - 7.5); g.rotate(Math.PI / 4);
        g.globalAlpha = 0.6; g.strokeStyle = cs.color; g.lineWidth = 2;
        g.beginPath(); g.moveTo(2.5, -3.5); g.lineTo(2.5, 2.5); g.lineTo(-3.5, 2.5); g.stroke();
      }
      g.restore();
    }
  };
  visit(src);
  return cv;
}

// ----- 종이 그래픽(WebGL): 원통에 감기듯 말리는 종이 -----
// 접히는 선(f)을 지난 부분은 반지름 R인 원통을 타고 말려 올라갔다가 뒤집혀 덮임. 선의 기울기(phi)는 잡은 높이에 따라 달라짐
const PAGE = `
precision highp float;
uniform vec2 size, n; uniform float f, R, yg;
const float PI = 3.14159265;
float along(vec2 p) { return dot(p - vec2(f, yg), n); }`;
const VERT = PAGE + `
attribute vec2 a; uniform vec2 card, view; varying vec2 p;
void main() {
  p = a * size;
  float s = along(p), m = s, z = 0.0;
  if (s > 0.0) { if (s < PI * R) { m = R * sin(s / R); z = R * (1.0 - cos(s / R)); } else { m = PI * R - s; z = 2.0 * R; } }
  vec2 q = p + n * (m - s) + card, c = view * 0.5;
  q = c + (q - c) * (1.0 + z / 1700.0);
  gl_Position = vec4(q.x / view.x * 2.0 - 1.0, 1.0 - q.y / view.y * 2.0, -z / 1000.0, 1.0);
}`;
const FRAG = PAGE + `
varying vec2 p; uniform sampler2D pic; uniform vec3 back; uniform float grain;
float h(vec2 v) { v = fract(v * vec2(123.34, 345.45)); v += dot(v, v + 34.345); return fract(v.x * v.y); }
float noise(vec2 v) { vec2 i = floor(v), u = fract(v); u = u * u * (3.0 - 2.0 * u);
  return mix(mix(h(i), h(i + vec2(1, 0)), u.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), u.x), u.y); }
void main() {
  vec4 t = texture2D(pic, p / size);
  if (t.a < 0.02) discard;
  float s = along(p), th = clamp(s / R, 0.0, PI);
  // 종이 결: 고운 알갱이 + 길쭉한 섬유 + 넓은 얼룩
  float g = (noise(p * 1.3) - 0.5) * 0.045 + (noise(vec2(p.x * 0.33 + p.y * 0.12, p.y * 0.62 - p.x * 0.1)) - 0.5) * 0.032 + (noise(vec2(p.y * 0.3 + 40.0, p.x * 0.55)) - 0.5) * 0.022 + (noise(p * 0.035) - 0.5) * 0.035;
  float curl = sin(th);
  vec3 c;
  if (th < PI * 0.5) {
    c = t.rgb / t.a;
    float lit = 1.0 - 0.34 * curl * curl + 0.03 * sin(clamp(s / R, 0.0, 0.7) * 4.4);
    if (s <= 0.0) { // 뒤집혀 덮인 종이가 아래에 드리우는 그늘
      vec2 o = p + n * (PI * R - 2.0 * s), d = max(max(-o, o - size), 0.0);
      lit -= 0.26 * exp(-length(d) / 16.0) * grain;
    }
    c = c * lit * (1.0 + g * grain * (0.5 + curl));
  } else {
    // 뒷면: 앞면 글자가 살짝 비침
    c = mix(back, t.rgb / t.a, 0.09);
    float k = (th - PI * 0.5) / (PI * 0.5);
    float lit = mix(0.74, 1.0, smoothstep(0.0, 0.75, k)) + 0.05 * exp(-pow((k - 0.62) / 0.16, 2.0)) - 0.05 * smoothstep(0.7, 1.0, k);
    lit += 0.02 * sin(p.y * 0.013 + p.x * 0.02) * smoothstep(0.5, 1.0, k);
    c = c * lit * (1.0 + g * 1.25);
    vec2 e = min(p, size - p);
    c *= 1.0 - 0.10 * (1.0 - smoothstep(0.0, 1.6, min(e.x, e.y))); // 종이 두께
  }
  gl_FragColor = vec4(min(c, 1.0) * t.a, t.a);
}`;
const SHADE_V = `attribute vec2 a; uniform vec2 card, view, size; varying vec2 p;
void main() { p = a * size; vec2 q = p + card; gl_Position = vec4(q.x / view.x * 2.0 - 1.0, 1.0 - q.y / view.y * 2.0, 0.5, 1.0); }`;
const SHADE_F = PAGE + `
varying vec2 p; uniform float power;
void main() {
  float u = max(along(p) - R, 0.0);
  vec2 q = abs(p - size * 0.5) - size * 0.5 + 16.0;
  float inside = 1.0 - smoothstep(-0.5, 0.5, length(max(q, 0.0)) - 16.0);
  float dither = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5; // 그늘에 띠가 안 생기게
  float dark = 0.30 * exp(-u / (R * 0.45 + 6.0)) + 0.12 * exp(-u / (R * 2.2 + 20.0));
  gl_FragColor = vec4(vec3(0.07, 0.15, 0.22), 1.0) * inside * max(0.0, power * dark + dither * 0.006 * power);
}`;
let gfx = null;
function graphics() {
  if (gfx && !gfx.gl.isContextLost()) return gfx;
  if (gfx) gfx.cv.remove();
  gfx = null;
  const cv = document.createElement('canvas'), gl = cv.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: true });
  if (!gl) return null;
  const build = (v, fr) => {
    const pr = gl.createProgram();
    for (const [type, text] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, fr]]) { const sh = gl.createShader(type); gl.shaderSource(sh, text); gl.compileShader(sh); gl.attachShader(pr, sh); }
    gl.bindAttribLocation(pr, 0, 'a');
    gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error('graphics');
    const at = {};
    return { pr, set: (name, ...v2) => { const u = name in at ? at[name] : at[name] = gl.getUniformLocation(pr, name); gl['uniform' + v2.length + 'f'](u, ...v2); } };
  };
  let page, shade;
  try { page = build(VERT, FRAG); shade = build(SHADE_V, SHADE_F); } catch { return null; }
  // 촘촘한 그물: 부드럽게 휘게
  const nx = 90, ny = 60, pts = [], idx = [];
  for (let y = 0; y <= ny; y++) for (let x = 0; x <= nx; x++) pts.push(x / nx, y / ny);
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const i = y * (nx + 1) + x; idx.push(i, i + 1, i + nx + 1, i + 1, i + nx + 2, i + nx + 1); }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pts), gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.depthFunc(gl.LEQUAL);
  cv.id = 'paper';
  cv.setAttribute('aria-hidden', 'true');
  $('cal').append(cv);
  return gfx = { cv, gl, page, shade, count: idx.length };
}
function render(flip) {
  const { gl, page, shade, count } = flip.gfx, { f, phi, R, yg, W, H } = flip;
  const nx = Math.cos(phi), ny = Math.sin(phi);
  // 가장 많이 말린 모서리까지의 길이: 0이면 완전히 평평함
  const most = Math.max(...[[0, 0], [W, 0], [0, H], [W, H]].map(([x, y]) => (x - f) * nx + (y - yg) * ny));
  const up = Math.min(1, Math.max(0, most) / (R * 1.6));
  gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  const common = pr => { gl.useProgram(pr.pr); pr.set('size', W, H); pr.set('n', nx, ny); pr.set('f', f); pr.set('R', R); pr.set('yg', yg); pr.set('card', flip.x, flip.y); pr.set('view', flip.vw, flip.vh); };
  gl.disable(gl.DEPTH_TEST);
  common(shade);
  shade.set('power', up * Math.min(1, Math.max(0, (f + R + 40) / 80)));
  gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
  gl.enable(gl.DEPTH_TEST);
  common(page);
  page.set('grain', up);
  page.set('back', ...flip.back);
  gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
}
// 종이 끝이 x에 오게 하는 접는 선의 위치를 찾음
function foldFor(x, W, R) {
  let lo = -2 * W, hi = W;
  for (let i = 0; i < 24; i++) {
    const f = (lo + hi) / 2, s = W - f, at = s < Math.PI * R ? f + R * Math.sin(s / R) : f - s + Math.PI * R;
    if (at > x) hi = f; else lo = f;
  }
  return (lo + hi) / 2;
}
// 손가락 위치에 맞는 종이 모양
function follow(flip, dx, dy) {
  const { W, H, n, R } = flip, d = Math.max(0, -dx * n);
  const f = n > 0 ? foldFor(Math.max(-W * 0.9, W - d * flip.gain), W, R) : Math.min(W * 0.93 - R * 0.3, Math.min(d * 2.1, flip.gx + d) - R - 6);
  const lean = Math.max(-0.62, Math.min(0.62, flip.lean - dy / H * 0.9 * n));
  // 묶인 왼쪽에 가까워질수록 접는 선이 똑바로 섬
  const near = Math.min(1, Math.max(0, f / (W * 0.55)));
  flip.to = { f, phi: lean * Math.min(1, d / 50) * near * near * (3 - 2 * near) };
}
// n이 1이면 지금 장이 넘어가고, -1이면 지난달 장이 왼쪽에서 넘어와 덮임. (gx, gy)는 잡은 자리
async function openLeaf(n, gx, gy) {
  const sheet = near[n] || (near[n] = sheetOf(n));
  await sheet.ready;
  const g = graphics();
  if (!g) return null;
  const box = card.getBoundingClientRect(), W = card.clientWidth, H = card.clientHeight, dpr = Math.min(3, devicePixelRatio || 1);
  const out = Math.max(0, Math.min(1, (W - gx) / W)); // 바깥쪽 끝에서 얼마나 떨어진 곳을 잡았나
  const flip = { n, month: sheet.to, el: sheet.el, gfx: g, W, H, x: box.left, y: box.top, vw: innerWidth, vh: innerHeight, gx, yg: Math.max(0, Math.min(H, gy)),
    R: n > 0 ? 24 + out * 78 : 46, // 끝을 잡으면 좁고 팽팽하게, 안쪽을 잡으면 크고 둥글게
    gain: 1.15 + out * 0.9, lean: (gy / H - 0.5) * 1.05,
    back: $('cal').classList.contains('light') ? [0.33, 0.36, 0.39] : [0.976, 0.966, 0.94] };
  if (n < 0) sheet.el.style.visibility = 'hidden'; // 크기만 재고 화면에는 종이로 보여줌
  stage.append(sheet.el);
  const { cv, gl } = g, w = Math.round(flip.vw * dpr), h2 = Math.round(flip.vh * dpr);
  if (cv.width !== w || cv.height !== h2) { cv.width = w; cv.height = h2; }
  cv.style.width = flip.vw + 'px';
  cv.style.height = flip.vh + 'px';
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, drawSheet(n > 0 ? card : sheet.el));
  flip.f = n > 0 ? W : -(flip.R * 1.2 + 30);
  flip.phi = 0;
  flip.to = { f: flip.f, phi: 0 };
  render(flip);
  cv.style.display = 'block';
  if (n > 0) card.classList.add('turning');
  // 손가락보다 아주 살짝 늦게 따라와서 종이처럼 낭창거림
  let last = performance.now();
  const chase = now => {
    if (flip.done) return;
    const k = 1 - Math.exp(-(now - last) / 38);
    last = now;
    flip.f += (flip.to.f - flip.f) * k;
    flip.phi += (flip.to.phi - flip.phi) * k * 0.75;
    render(flip);
    requestAnimationFrame(chase);
  };
  requestAnimationFrame(chase);
  return flip;
}
function closeLeaf(flip) {
  flip.done = true;
  flip.gfx.cv.style.display = 'none';
  flip.el.remove();
  flip.el.style.visibility = '';
  card.classList.remove('turning');
}
const softOut = x => 1 - Math.pow(1 - x, 2.6), softBoth = x => x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
const glide = (flip, f, ms, ease) => new Promise(ok => {
  const f0 = flip.f, phi0 = flip.phi, R0 = flip.R, start = performance.now(), leaving = f < 0;
  flip.done = true; // 따라가기 멈춤
  let over = false;
  const end = () => { if (over) return; over = true; clearTimeout(guard); flip.f = f; flip.phi = 0; render(flip); ok(); };
  const guard = setTimeout(end, ms + 400); // 화면이 꺼져 있어도 끝나게 함
  const tick = now => {
    if (over) return;
    const x = Math.min(1, Math.max(0, (now - start) / (hurry ? ms * 0.35 : ms)));
    if (x >= 1) return end();
    const k = ease(x);
    flip.f = f0 + (f - f0) * k;
    // 버튼으로 넘길 때는 아래 모서리부터 살짝 비스듬히 들림
    flip.phi = phi0 * (1 - k) + (flip.tap ? 0.34 * Math.sin(Math.min(1, x * 1.25) * Math.PI) * Math.min(1, Math.max(0, flip.f / flip.W)) : 0);
    flip.R = R0 * (1 + (leaving ? 0.25 : -0.1) * k);
    render(flip);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});
async function endLeaf(flip, go, ms, ease) {
  hurry = false;
  try {
    await glide(flip, (flip.n > 0) === go ? -(flip.R * 1.25 + 46) : flip.W + 1, ms, ease);
    if (go) { view = flip.month; await drawCalendar(); }
  } finally { closeLeaf(flip); }
}
const move = n => run(async () => {
  if (calm.matches) { view = new Date(view.getFullYear(), view.getMonth() + n, 1); return drawCalendar(); }
  const flip = await openLeaf(n, card.clientWidth * 0.86, card.clientHeight * 0.85);
  if (!flip) { view = new Date(view.getFullYear(), view.getMonth() + n, 1); return drawCalendar(); }
  flip.tap = true;
  await endLeaf(flip, true, 820, softBoth);
});
$('prev').onclick = move(-1);
$('next').onclick = move(1);
stage.addEventListener('touchstart', e => {
  if (busy) hurry = true; // 넘어가는 중에 또 밀면 앞 장을 빨리 마무리
  if (drag) { drag.off = true; if (e.touches.length > 1) { finishDrag(drag, false); drag = null; return; } }
  const t = e.touches[0];
  drag = e.touches.length === 1 ? { x: t.clientX, y: t.clientY, at: Date.now(), dx: 0, on: false } : null;
}, { passive: true });
stage.addEventListener('touchmove', e => {
  const d = drag;
  if (!d) return;
  const dx = e.touches[0].clientX - d.x, dy = e.touches[0].clientY - d.y;
  if (!d.on) {
    if (Math.hypot(dx, dy) < 10) return;
    if (Math.abs(dx) < Math.abs(dy) * 1.2) { drag = null; return; } // 위아래로 움직이면 넘기지 않음
    d.on = true;
    d.n = dx < 0 ? 1 : -1;
    d.x += dx; // 여기서부터 따라가야 처음에 툭 튀지 않음
  }
  if (e.cancelable) e.preventDefault();
  d.dx = e.touches[0].clientX - d.x;
  if (!d.leaf && !busy && !calm.matches) {
    busy = true;
    const box = card.getBoundingClientRect();
    d.leaf = openLeaf(d.n, d.x - box.left, d.y - box.top).then(f => d.flip = f).finally(() => { busy = false; });
  }
  d.dy = e.touches[0].clientY - d.y;
  if (d.flip) follow(d.flip, d.dx, d.dy);
}, { passive: false });
async function finishDrag(d, ok) {
  if (!d.on) return;
  swipedAt = Date.now();
  const dist = -d.dx * d.n;
  // 충분히 밀었거나 짧고 빠르게 튕겼을 때만 넘김
  const go = ok && (dist > card.clientWidth * 0.2 || (dist > 18 && Date.now() - d.at < 280));
  if (d.leaf) await d.leaf.catch(() => {});
  while (busy) await pause(16);
  if (d.flip) return run(() => endLeaf(d.flip, go, go ? 320 + 330 * Math.min(1, Math.abs((d.n > 0 ? 0 : d.flip.W) - d.flip.f) / d.flip.W) : 380, softOut))();
  if (go) return move(d.n)();
}
const endDrag = ok => () => { const d = drag; drag = null; if (d) finishDrag(d, ok); };
stage.addEventListener('touchend', endDrag(true));
stage.addEventListener('touchcancel', endDrag(false));
// 밀다가 손을 뗀 자리의 날짜가 눌리지 않게
card.addEventListener('click', e => { if (Date.now() - swipedAt < 350) { e.stopPropagation(); e.preventDefault(); } }, true);

// ---------- 연·월 바로 이동 (달력, 기분 통계, 사진 모아보기에서 함께 씀) ----------
let jDate, jGo, jHas = new Set();
function drawJump() {
  const y = jDate.getFullYear(), now = new Date().getFullYear();
  const from = Math.min(now - 100, y), to = Math.max(now + 20, y);
  $('jYear').textContent = '';
  for (let n = from; n <= to; n++) $('jYear').append(new Option(n + '년', n, false, n === y));
  $('jMonths').textContent = '';
  for (let m = 0; m < 12; m++) {
    const b = document.createElement('button');
    b.textContent = m + 1 + '월';
    if (m === jDate.getMonth()) b.classList.add('on');
    if (jHas.has(`${y}-${pad(m + 1)}`)) b.classList.add('wrote'); // 일기가 있는 달에 점
    b.onclick = () => goJump(new Date(y, m, 1));
    $('jMonths').append(b);
  }
}
const goJump = d => { $('jump').hidden = true; jGo(d); };
const openJump = (date, go) => run(async () => {
  jDate = new Date(date().getFullYear(), date().getMonth(), 1);
  jGo = go;
  jHas = new Set((await keys('entries')).map(d => d.slice(0, 7)));
  drawJump();
  $('jump').hidden = false;
});
const jumpYear = y => { jDate = new Date(y, jDate.getMonth(), 1); drawJump(); };
$('jPrev').onclick = () => jumpYear(jDate.getFullYear() - 1);
$('jNext').onclick = () => jumpYear(jDate.getFullYear() + 1);
$('jYear').onchange = () => jumpYear(Number($('jYear').value));
$('jToday').onclick = () => { const t = new Date(); goJump(new Date(t.getFullYear(), t.getMonth(), 1)); };
$('jClose').onclick = () => $('jump').hidden = true;
$('jump').onclick = e => { if (e.target === $('jump')) $('jump').hidden = true; };
$('month').onclick = openJump(() => view, run(async d => { view = d; await drawCalendar(); }));
$('statTitle').onclick = openJump(() => statMonth, run(async d => { statMonth = d; await drawStats(); }));
$('galTitle').onclick = openJump(() => galMonth, d => { galMonth = d; loadGallery(); });

// ---------- 일기 ----------
function drawMedia() {
  urls.forEach(URL.revokeObjectURL);
  urls = [];
  $('media').textContent = '';
  media.forEach((m, i) => {
    const wrap = document.createElement('div');
    const el = document.createElement(!m.blob ? 'button' : m.type.startsWith('video') ? 'video' : 'img');
    if (m.blob) {
      el.src = URL.createObjectURL(m.blob);
      urls.push(el.src);
      el.controls = el.playsInline = true;
    } else {
      el.className = 'play';
      el.textContent = m.type.startsWith('video') ? '▶ 영상 불러오기' : '사진을 열지 못했어요 (눌러서 다시 시도)';
      el.onclick = run(async () => {
        el.textContent = '불러오는 중…';
        try { m.blob = await loadMedia(m); } catch { el.textContent = '파일을 열지 못했어요'; return; }
        drawMedia();
      });
    }
    if (el.tagName === 'IMG') el.onclick = () => openViewer(media.map(({ id, type, blob }) => ({ id, type, blob })), i);
    const x = document.createElement('button');
    x.className = 'sub';
    x.textContent = '첨부 삭제';
    x.onclick = () => { if (confirm('이 첨부를 삭제할까요?')) { media.splice(i, 1); changed(); drawMedia(); } };
    wrap.append(el, x);
    $('media').append(wrap);
  });
}
const loadMedia = async m => new Blob([await openData(await get('media', mk(m.id)))], { type: m.type });
// 누른 자리에서 커지며 열리고, 그 자리로 작아지며 닫힘
let popFrom = null;
function popEditor(open) {
  const el = $('editor');
  if (calm.matches || !el.animate) return 0;
  const r = el.getBoundingClientRect(), p = popFrom || { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  el.style.transformOrigin = `${p.x - r.left}px ${p.y - r.top}px`;
  const steps = [{ transform: 'scale(.12)', opacity: 0 }, { opacity: 1, offset: 0.5 }, { transform: 'none', opacity: 1 }];
  const ms = open ? 300 : 200;
  el.animate(steps, { duration: ms, easing: 'cubic-bezier(.2,.8,.3,1)', direction: open ? 'normal' : 'reverse', fill: open ? 'none' : 'forwards' });
  $('dim').animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms, direction: open ? 'normal' : 'reverse', fill: open ? 'none' : 'forwards' });
  return ms;
}
// 키보드가 올라오면 일기장을 그 위까지만 보이게 줄임
if (window.visualViewport) {
  const fit = () => {
    const kb = innerHeight - visualViewport.height - visualViewport.offsetTop;
    $('editor').style.bottom = kb > 100 ? kb + 8 + 'px' : '';
  };
  visualViewport.addEventListener('resize', fit);
  visualViewport.addEventListener('scroll', fit);
}
$('dim').onclick = () => $('save').click();
async function openDay(d, from) {
  const at = from && from.getBoundingClientRect();
  popFrom = at ? { x: at.left + at.width / 2, y: at.top + at.height / 2 } : null;
  await saving.catch(() => {});
  const e = await readEntry(d);
  const list = [];
  for (const m of e.media) {
    // 영상은 크니까 재생을 누를 때 풀어서 일기가 빨리 열리게 함
    list.push(m.type.startsWith('video') ? { ...m } : { ...m, blob: await loadMedia(m).catch(() => null) });
  }
  day = d; media = list; dirty = false; mood = e.mood || '';
  $('status').textContent = '';
  drawMoods();
  $('dateTitle').textContent = d;
  $('text').value = e.text;
  resetUndo(e.text);
  drawMedia();
  show('editor');
  $('editor').scrollTop = 0;
  showMood();
  popEditor(true);
  loadTagBar(d).catch(() => {});
}
// ---------- 글 되돌리기 (Ctrl+Z처럼) ----------
let undos = [], lastText = '', groupAt = 0, base = '', kept = false;
function resetUndo(text) { undos = []; lastText = base = text; groupAt = 0; kept = false; $('undo').disabled = true; }
$('text').oninput = () => {
  const now = $('text').value;
  // 2초 동안 쓴 글을 한 묶음으로. 한꺼번에 많이 바뀌면 바로 새 묶음
  if (Date.now() - groupAt > 2000 || Math.abs(now.length - lastText.length) > 5) {
    undos.push(lastText);
    if (undos.length > 200) undos.shift();
    groupAt = Date.now();
  }
  lastText = now;
  $('undo').disabled = false;
  changed();
};
$('undo').onclick = () => {
  if (!undos.length) return;
  $('text').value = lastText = undos.pop();
  groupAt = 0;
  $('undo').disabled = !undos.length;
  drawTagBar();
  changed();
};

// ---------- 기분 ----------
function moodButton(face, act) {
  const b = document.createElement('button'), name = document.createElement('small');
  name.textContent = MOOD_NAMES[face] || '';
  b.append(face, name);
  b.onclick = act;
  return b;
}
function drawMoods() {
  // 지금은 뺀 기분이라도 그날 골라둔 것이면 보여줌
  const list = mood && !MOODS.includes(mood) ? [...MOODS, mood] : MOODS;
  const at = $('moods').scrollLeft; // 골라도 밀어둔 자리가 그대로 있게
  $('moods').textContent = '';
  $('moods').classList.toggle('many', list.length > 5);
  for (const face of list) {
    const b = moodButton(face, () => { mood = mood === face ? '' : face; drawMoods(); changed(); });
    if (face === mood) b.className = 'on';
    b.setAttribute('aria-pressed', face === mood);
    $('moods').append(b);
  }
  $('moods').scrollLeft = at;
  moodEdges();
}
// 옆에 더 있는 쪽 끝을 흐리게
function moodEdges() {
  const m = $('moods');
  m.classList.toggle('left', m.scrollLeft > 6);
  m.classList.toggle('right', m.scrollLeft < m.scrollWidth - m.clientWidth - 6);
}
$('moods').addEventListener('scroll', moodEdges, { passive: true });
// 일기를 열 때 그날 고른 기분이 보이는 자리로
function showMood() {
  const m = $('moods'), on = m.querySelector('.on');
  m.scrollLeft = on ? on.offsetLeft - m.offsetLeft - (m.clientWidth - on.offsetWidth) / 2 : 0;
  moodEdges();
}
async function loadMoods() {
  const v = await get('kv', 'moods');
  MOODS = v && v.length ? v : [...FIRST_MOODS];
  const set = list => run(async () => {
    if (!list.length) return alert('기분은 하나 이상 있어야 해요');
    if (list.length > 15) return alert('기분은 15개까지 넣을 수 있어요');
    await write(s => s('kv').put(list, 'moods'));
    await loadMoods();
  });
  $('moodNow').replaceChildren(...MOODS.map(f => moodButton(f, set(MOODS.filter(x => x !== f)))));
  $('moodMore').replaceChildren(...Object.keys(MOOD_NAMES).filter(f => !MOODS.includes(f)).map(f => moodButton(f, set([...MOODS, f]))));
  $('moodReset').onclick = set([...FIRST_MOODS]);
  $('moodAdd').onclick = () => {
    const t = $('moodOwn').value.trim();
    const face = window.Intl && Intl.Segmenter ? [...new Intl.Segmenter().segment(t)].map(x => x.segment)[0] : [...t][0];
    if (!face || !/\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(face)) return alert('이모지를 하나 넣어주세요');
    $('moodOwn').value = '';
    if (!MOODS.includes(face)) set([...MOODS, face])();
  };
}
$('openMood').onclick = () => $('moodBox').hidden = !$('moodBox').hidden;

// ---------- 사진 저장 화질 ----------
async function applyOrig() {
  const on = !!await get('kv', 'orig');
  $('orig').checked = on;
  $('origHint').textContent = on ? '켜짐: 화질은 그대로, 용량을 많이 써요' : '꺼짐: 화질을 조금 낮춰 용량을 아껴요';
}
$('orig').onchange = async () => {
  await run(() => { const on = $('orig').checked; return write(s => on ? s('kv').put('1', 'orig') : s('kv').delete('orig')); })();
  await applyOrig();
};
// 긴 쪽을 max 픽셀로 줄이고 JPEG로 압축
async function shrink(file, max = 1600, quality = 0.8) {
  if (!file.type.startsWith('image/') || file.type === 'image/gif') return file;
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * scale);
    c.height = Math.round(img.naturalHeight * scale);
    const g = c.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, c.width, c.height);
    const small = await new Promise(ok => c.toBlob(ok, 'image/jpeg', quality));
    return small && small.size < file.size ? small : file;
  } catch { return file; }
  finally { URL.revokeObjectURL(url); }
}
$('files').onchange = run(async e => {
  const picked = [...e.target.files];
  e.target.value = '';
  $('status').textContent = '처리 중…';
  for (const f of picked) {
    if (f.type.startsWith('video') && f.size > 100 * 1024 * 1024) { alert(f.name + ': 영상은 100MB 이하만 첨부할 수 있어요'); continue; }
    const blob = await get('kv', 'orig') ? f : await shrink(f);
    const thumb = blob.type.startsWith('image') ? await makeThumb(blob) : '';
    media.push({ id: crypto.randomUUID(), type: blob.type, blob, fresh: true, ...(thumb && { thumb }) });
    changed();
  }
  drawMedia();
});

// ---------- 자동 저장 ----------
function changed() {
  dirty = true;
  version++;
  $('status').textContent = '작성 중…';
  clearTimeout(timer);
  timer = setTimeout(() => save().catch(() => $('status').textContent = '저장 실패'), 1000);
}
// 저장은 한 번에 하나씩 순서대로
function save() {
  clearTimeout(timer);
  return saving = saving.catch(() => {}).then(saveDay);
}
async function saveDay() {
  if (!dirty) return;
  const at = version, d = day, face = mood, list = [...media], text = $('text').value;
  const old = (await readEntry(d)).media;
  const added = [];
  for (const m of list.filter(m => m.fresh)) added.push([m.id, await lockData(await m.blob.arrayBuffer())]);
  const body = { text, mood: face, media: list.map(({ id, type, thumb }) => ({ id, type, thumb })) };
  const locked = await lockData(enc.encode(JSON.stringify(body)));
  const gone = old.filter(o => !list.some(m => m.id === o.id));
  // 글이 절반 넘게 사라졌으면 지우기 전 글을 휴지통에 한 번 보관
  const lost = !kept && base.trim().length >= 10 && text.trim().length < base.trim().length / 2;
  const bin = gone.length || lost ? await binWith(d, { text: lost ? base : '', media: gone, cut: lost }) : null;
  await write(s => {
    if (bin) s('kv').put(bin, 'trash');
    added.forEach(([id, v]) => s('media').put(v, mk(id)));
    if (text.trim() || face || list.length) s('entries').put(locked, d);
    else s('entries').delete(d);
  });
  list.forEach(m => m.fresh = false);
  if (lost) kept = true;
  if (d === day && text.length > base.length) { base = text; kept = false; }
  if (at === version) { dirty = false; $('status').textContent = '저장됨'; }
}
async function closeEditor() {
  await drawCalendar();
  const ms = $('editor').hidden ? 0 : popEditor(false);
  if (ms) await new Promise(ok => setTimeout(ok, ms));
  show('cal');
  [$('editor'), $('dim')].forEach(x => x.getAnimations && x.getAnimations().forEach(m => m.cancel()));
  media = []; drawMedia(); $('text').value = '';
}
$('save').onclick = run(async () => { await save(); await closeEditor(); });
$('del').onclick = run(async () => {
  if (!confirm('이 날의 일기와 첨부를 휴지통으로 옮길까요? 30일 동안 되살릴 수 있어요.')) return;
  clearTimeout(timer);
  await saving.catch(() => {});
  dirty = false;
  const old = await readEntry(day);
  const has = old.text.trim() || old.mood || old.media.length;
  const bin = has ? await binWith(day, old) : null;
  await write(s => { if (bin) s('kv').put(bin, 'trash'); s('entries').delete(day); });
  await closeEditor();
});

// ---------- 설정 ----------
// 기본 배경. 고른 이름은 kv의 preset에 저장. 내 사진을 쓰면 preset이 비어 있음
const PRESETS = [['blue', '하늘', 'watercolor.jpg'], ['pink', '벚꽃', 'bg-pink.jpg'], ['forest', '숲', 'bg-forest.jpg'], ['sunset', '노을', 'bg-sunset.jpg']];
const presetFile = name => (PRESETS.find(p => p[0] === name) || PRESETS[0])[2];
let bgPic;
function paintBg(buf, preset) {
  if (bgUrl) URL.revokeObjectURL(bgUrl);
  bgUrl = buf ? URL.createObjectURL(new Blob([buf])) : null;
  $('bg').style.backgroundImage = `url(${bgUrl || presetFile(preset)})`;
  bgPic = new Image(); // 넘어가는 종이에 같은 배경을 그릴 때 씀
  bgPic.src = bgUrl || presetFile(preset);
}
let myUrl;
async function applyBg() {
  const bg = await get('kv', 'bg'), preset = await get('kv', 'preset');
  const buf = bg ? await openData(bg) : null;
  paintBg(preset ? null : buf, preset);
  // 잠금 화면은 비밀번호를 넣기 전이라 암호를 풀 수 없어서, 배경 사진만 암호화하지 않은 복사본을 따로 둠
  if (buf && !preset && !await get('kv', 'lockbg')) await write(s => s('kv').put(buf, 'lockbg'));
  // 설정 화면의 배경 목록
  if (myUrl) URL.revokeObjectURL(myUrl);
  myUrl = buf ? URL.createObjectURL(new Blob([buf])) : null;
  const now = preset || (buf ? '' : 'blue');
  $('bgList').textContent = '';
  for (const [name, label, url] of [...PRESETS, ...(buf ? [['', '내 사진', myUrl]] : [])]) {
    const b = document.createElement('button'), pic = document.createElement('i');
    pic.style.backgroundImage = `url(${url})`;
    b.append(pic, label);
    b.setAttribute('aria-pressed', name === now);
    if (name === now) b.className = 'on';
    b.onclick = run(async () => {
      await write(s => { if (name) { s('kv').put(name, 'preset'); s('kv').delete('lockbg'); } else s('kv').delete('preset'); });
      await applyBg();
    });
    $('bgList').append(b);
  }
}
$('remind').onclick = () => $('openSet').click();

// ---------- 글자색 ----------
const sysDark = matchMedia('(prefers-color-scheme: dark)');
const isDark = () => document.documentElement.dataset.theme === 'dark';
async function applyTheme() {
  const t = await get('kv', 'theme') || 'light';
  document.documentElement.dataset.theme = t === 'dark' || (t === 'auto' && sysDark.matches) ? 'dark' : 'light';
  $('theme').value = t;
  await applyInk();
}
$('theme').onchange = run(async () => { const t = $('theme').value; await write(s => s('kv').put(t, 'theme')); await applyTheme(); });
sysDark.addEventListener('change', () => applyTheme().catch(() => {}));
const bright = c => { const [r, g, b] = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)); return r * 0.299 + g * 0.587 + b * 0.114 > 150; };
async function applyInk() {
  const c = await get('kv', 'ink') || '#222222';
  $('ink').value = c;
  // 어두운 화면에서 글자색이 어두우면 안 보이니 밝은색으로 대신함
  const ink = isDark() && !bright(c) ? '#e8edf1' : c;
  $('cal').style.setProperty('--ink', ink);
  // 밝은 글자색이면 상자를 어둡게 해서 글자가 보이게 함
  $('cal').classList.toggle('light', bright(ink));
}
$('ink').onchange = run(async () => { const c = $('ink').value; await write(s => s('kv').put(c, 'ink')); await applyInk(); });
$('inkClear').onclick = run(async () => { await write(s => s('kv').delete('ink')); await applyInk(); });

// ---------- 강조색 ----------
async function applyAccent() {
  const c = await get('kv', 'accent') || '#9ccbe8';
  const [r, g, b] = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
  const root = document.documentElement.style;
  root.setProperty('--accent', c);
  // 밝은 강조색 위에는 검은 글씨
  root.setProperty('--on-accent', r * 0.299 + g * 0.587 + b * 0.114 > 150 ? '#222222' : '#ffffff');
  $('accent').value = c;
}
$('accent').onchange = run(async () => { const c = $('accent').value; await write(s => s('kv').put(c, 'accent')); await applyAccent(); });
$('accentClear').onclick = run(async () => { await write(s => s('kv').delete('accent')); await applyAccent(); });

// ---------- 글꼴, 글자 크기 ----------
async function applyFont() {
  const font = await get('kv', 'font') || '', size = await get('kv', 'size') || '16';
  const root = document.documentElement.style;
  if (font) root.setProperty('--font', "'DiaryMyeongjo', serif");
  else root.removeProperty('--font');
  root.setProperty('--fs', size + 'px');
  root.setProperty('--lh', Math.round(Math.max(16, Number(size) + 1) * 1.6) + 'px'); // 일기 줄 간격
  $('font').value = font;
  $('size').value = size;
}
['font', 'size'].forEach(id => $(id).onchange = run(async () => {
  const v = $(id).value;
  await write(s => s('kv').put(v, id));
  await applyFont();
}));

// ---------- 월별 기분 통계 ----------
let statMonth;
async function drawStats() {
  const y = statMonth.getFullYear(), m = statMonth.getMonth();
  const prefix = `${y}-${pad(m + 1)}`;
  const list = [...MOODS], count = MOODS.map(() => 0);
  for (const d of (await keys('entries')).filter(d => d.startsWith(prefix))) {
    const face = (await readEntry(d)).mood;
    if (!face) continue;
    let i = list.indexOf(face);
    if (i < 0) { i = list.push(face) - 1; count.push(0); } // 지금은 뺀 기분도 셈
    count[i]++;
  }
  const total = count.reduce((x, n) => x + n, 0);
  $('statTitle').textContent = `${y}년 ${m + 1}월 기분`;
  $('bars').textContent = total ? `기분을 남긴 날: ${total}일` : '이 달에는 남긴 기분이 없어요';
  list.forEach((face, i) => {
    const row = document.createElement('div'), bar = document.createElement('progress'), n = document.createElement('span');
    row.className = 'bar';
    bar.max = total || 1;
    bar.value = count[i];
    n.textContent = count[i] + '일';
    const label = document.createElement('div'), name = document.createElement('small');
    name.textContent = MOOD_NAMES[face] || '';
    label.append(face, name);
    row.append(label, bar, n);
    $('bars').append(row);
  });
}
$('openStats').onclick = run(async () => { statMonth = new Date(view.getFullYear(), view.getMonth(), 1); await drawStats(); show('stats'); });
const statMove = n => run(async () => { statMonth = new Date(statMonth.getFullYear(), statMonth.getMonth() + n, 1); await drawStats(); });
$('statPrev').onclick = statMove(-1);
$('statNext').onclick = statMove(1);
$('closeStats').onclick = () => show('settings');

// ---------- 비밀번호 켜기·끄기·변경: 모든 데이터를 새 열쇠로 다시 암호화 ----------
let pwMode;
function drawPwMenu() {
  $('togglePw').checked = !meta.open;
  $('pwHint').textContent = meta.open ? '꺼짐: 누구나 앱과 백업 파일을 열 수 있어요' : '켜짐';
  $('openPw').hidden = $('lockNow').hidden = !!meta.open;
  $('pwBox').hidden = true;
  pwMode = null;
}
function openPwBox(mode) {
  pwMode = mode;
  $('pwBox').hidden = false;
  $('pwOld').hidden = mode === 'on';
  $('pwOld').value = $('pwNew').value = $('pwNew2').value = '';
  $('changePw').textContent = mode === 'on' ? '이 비밀번호로 켜기' : '변경하기';
}
async function rekey(next, off) {
  await saving;
  const { k: newKey, m: newMeta } = await newMetaFor(next, off);
  newMeta.ns = newNs();
  try {
    const ids = await mediaIds();
    for (const [i, id] of ids.entries()) {
      wait(`다시 잠그는 중… ${i + 1}/${ids.length}\n앱을 닫지 마세요`);
      const v = await lockData(await openData(await get('media', mk(id))), newKey);
      await write(s => s('media').put(v, newMeta.ns + id));
    }
    const rows = [];
    for (const k of await keys('entries')) rows.push(['entries', k, await lockData(await openData(await get('entries', k)), newKey)]);
    for (const k of SECRETS) {
      const v = await get('kv', k);
      if (v) rows.push(['kv', k, await lockData(await openData(v), newKey)]);
    }
    // 바꿔치기: 전부 성공하거나 예전 상태 그대로
    await write(s => { rows.forEach(([name, k, v]) => s(name).put(v, k)); s('kv').put(newMeta, 'meta'); });
    key = newKey;
    meta = newMeta;
  } finally {
    wait();
    await dropStray().catch(() => {});
  }
}
$('togglePw').onchange = async () => {
  if (busy) { $('togglePw').checked = !$('togglePw').checked; return; }
  if ($('togglePw').checked) { // 켜기: 새 비밀번호를 정해야 켜짐
    openPwBox('on');
    $('pwHint').textContent = '새 비밀번호를 정하면 켜져요';
    return;
  }
  if (meta.open) return drawPwMenu(); // 켜려다 취소
  $('pwHint').textContent = '끄는 중… 앱을 닫지 마세요';
  await run(() => rekey('', true))();
  drawPwMenu(); // 실패하면 스위치도 원래대로
};
$('openPw').onclick = () => pwMode === 'change' ? drawPwMenu() : openPwBox('change');
$('changePw').onclick = run(async () => {
  const next = $('pwNew').value, label = $('changePw').textContent;
  if (!next || next !== $('pwNew2').value) return alert('새 비밀번호는 1자 이상, 두 칸이 같아야 해요');
  if (pwMode === 'change') {
    try { await openData(meta.check, await makeKey($('pwOld').value, meta.salt)); }
    catch { return alert('지금 비밀번호가 달라요'); }
  }
  $('changePw').textContent = '변경 중… 앱을 닫지 마세요';
  try {
    await rekey(next, false);
    $('pwOld').value = $('pwNew').value = $('pwNew2').value = '';
    drawPwMenu();
    alert('새 비밀번호를 적용했어요. 백업도 다시 만들어주세요.');
  } finally { $('changePw').textContent = label; }
});

// ---------- 기념일 ----------
// 날짜를 '몇 번째 날'인지 숫자로 바꿔서 빼기 계산
const dayNum = d => { const [y, m, n] = d.split('-').map(Number); return Date.UTC(y, m - 1, n) / 86400000; };
function ddayText(x) {
  const diff = dayNum(x.date) - dayNum(ymd(new Date()));
  if (x.type === 'count' && diff <= 0) return `${1 - diff}일째`;
  return diff > 0 ? `D-${diff}` : diff === 0 ? 'D-DAY' : `D+${-diff}`;
}
// 그 날짜가 100일 단위나 주년인지 확인
const special = d => ddays.filter(x => x.type === 'count').flatMap(x => {
  const n = dayNum(d) - dayNum(x.date) + 1;
  const years = d.slice(0, 4) - x.date.slice(0, 4);
  if (years > 0 && d.slice(5) === x.date.slice(5)) return [`${x.name} ${years}주년`];
  return n > 0 && n % 100 === 0 ? [`${x.name} ${n}일`] : [];
});
// 그 날짜가 있는 달을 펴고 선택
async function goDay(d) {
  sel = d;
  view = new Date(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, 1);
  await drawCalendar();
}
$('today').onclick = run(() => goDay(ymd(new Date())));
let ddEdit = null; // 수정 중인 기념일
function drawDdays() {
  if (!ddays.includes(ddEdit)) ddEdit = null;
  $('ddays').textContent = '';
  for (const x of ddays.slice(0, 2)) {
    const box = document.createElement('button'), b = document.createElement('b');
    b.textContent = ddayText(x);
    box.append(x.name, b);
    box.setAttribute('aria-label', `${x.name} ${ddayText(x)}, ${x.date}로 가기`);
    box.onclick = run(() => goDay(x.date));
    $('ddays').append(box);
  }
  $('ddList').textContent = '';
  ddays.forEach((x, i) => {
    const row = document.createElement('div'), label = document.createElement('button');
    const name = document.createElement('b'), info = document.createElement('small');
    row.className = x === ddEdit ? 'dd on' : 'dd';
    label.className = 'edit';
    label.setAttribute('aria-label', `${x.name} 수정`);
    name.textContent = x.name;
    info.textContent = `${x.date} · ${ddayText(x)}`;
    label.append(name, info);
    label.onclick = () => editDday(x);
    const up = document.createElement('button'), del = document.createElement('button');
    up.textContent = '↑';
    up.setAttribute('aria-label', '위로');
    up.disabled = i === 0;
    up.onclick = run(() => { const list = [...ddays]; [list[i - 1], list[i]] = [list[i], list[i - 1]]; return saveDdays(list); });
    del.textContent = '삭제';
    del.className = 'sub';
    del.onclick = run(() => confirm(`'${x.name}'을(를) 삭제할까요?`) && saveDdays(ddays.filter((_, k) => k !== i)).then(() => { if (!ddEdit && !$('ddCancel').hidden) editDday(); }));
    row.append(label, up, del);
    $('ddList').append(row);
  });
}
// x가 있으면 그 기념일 수정, 없으면 새로 추가하는 상태로
function editDday(x) {
  ddEdit = x || null;
  $('ddName').value = x ? x.name : '';
  $('ddDate').value = x ? x.date : '';
  $('ddType').value = x ? x.type : 'count';
  $('ddAdd').textContent = x ? '수정 저장' : '기념일 추가';
  $('ddCancel').hidden = !x;
  drawDdays();
  if (x) $('ddName').scrollIntoView({ block: 'center' });
}
$('ddCancel').onclick = () => editDday();
async function loadDdays() {
  const rec = await get('kv', 'dday');
  ddays = rec ? JSON.parse(dec.decode(await openData(rec))) : [];
  editDday();
}
async function saveDdays(list) {
  const locked = await lockData(enc.encode(JSON.stringify(list)));
  await write(s => s('kv').put(locked, 'dday'));
  ddays = list;
  drawDdays();
  await drawCalendar();
}
$('openDday').onclick = () => $('ddayBox').hidden = !$('ddayBox').hidden;
$('ddAdd').onclick = run(async () => {
  const name = $('ddName').value.trim(), date = $('ddDate').value;
  if (!name || !date) return alert('이름과 날짜를 모두 넣어주세요');
  const item = { name, date, type: $('ddType').value };
  await saveDdays(ddEdit ? ddays.map(x => x === ddEdit ? item : x) : [...ddays, item]);
  editDday();
});

// ---------- 해시태그: 본문에 #여행 처럼 쓰면 태그가 됨 ----------
const TAG = /#[\p{L}\p{N}_]+/gu;
const norm = t => t.normalize('NFC').toLowerCase();
const isTag = t => /[^#\d_]/.test(t); // '#1'처럼 숫자만 있는 것은 태그가 아님
const tagsOf = text => [...new Set((text.normalize('NFC').match(TAG) || []).filter(isTag))];
// 많이 쓴 순서로 [태그, 일기 수]
function countTags(entries) {
  const n = new Map();
  for (const e of entries)
    for (const key of new Set(tagsOf(e.text).map(norm))) n.set(key, (n.get(key) || 0) + 1);
  return [...n].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0], 'ko'));
}
async function readAll() {
  const turn = memoTurn, days = await keys('entries'), miss = days.filter(d => !memo.has(d)), fresh = new Map();
  if (miss.length > 30) { // 많으면 한꺼번에 꺼내서 여러 개씩 동시에 풂
    const store = db.transaction('entries').objectStore('entries'), [ks, vs] = await Promise.all([req(store.getAllKeys()), req(store.getAll())]);
    const at = new Map(ks.map((k, i) => [k, vs[i]]));
    for (let i = 0; i < miss.length; i += 100)
      await Promise.all(miss.slice(i, i + 100).map(async d => { if (at.has(d)) fresh.set(d, await parse(at.get(d))); }));
    if (turn === memoTurn) fresh.forEach((e, d) => memo.set(d, e));
  }
  const list = [];
  for (const d of days.reverse()) list.push({ d, ...(memo.get(d) || fresh.get(d) || await readEntry(d)) });
  return list;
}
// 글을 넣으면서 태그는 색을, 찾는 말은 형광펜을 칠함
function paintText(el, text, words = []) {
  el.textContent = '';
  const esc = words.filter(w => !w.startsWith('#')).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const parts = text.normalize('NFC').split(new RegExp(`(#[\\p{L}\\p{N}_]+${esc.length ? '|' + esc.join('|') : ''})`, 'giu'));
  for (const [i, p] of parts.entries()) {
    if (i % 2 === 0) { el.append(p); continue; }
    const tag = p[0] === '#' && isTag(p), x = document.createElement(tag ? 'span' : 'mark');
    if (tag) x.className = 'tag';
    else if (p[0] === '#' && !words.includes(norm(p))) { el.append(p); continue; }
    x.textContent = p;
    el.append(x);
  }
}

// 일기 쓰기 화면: 자주 쓰는 태그를 눌러서 넣기
let myTags = [];
function putText(v) { groupAt = 0; $('text').value = v; $('text').dispatchEvent(new Event('input')); groupAt = 0; } // 태그 하나가 되돌리기 한 번
function drawTagBar() {
  const used = tagsOf($('text').value).map(norm), bar = $('tagBar');
  bar.textContent = '';
  const add = document.createElement('button');
  add.className = 'add';
  add.textContent = '# 태그 넣기';
  add.onclick = () => {
    const t = $('text').value;
    if (!t.endsWith('#')) putText(t + (t && !/\s$/.test(t) ? ' ' : '') + '#');
    $('text').focus();
    $('text').setSelectionRange($('text').value.length, $('text').value.length);
  };
  bar.append(add);
  for (const [tag] of myTags.filter(([t]) => !used.includes(t)).slice(0, 8)) {
    const b = document.createElement('button');
    b.textContent = tag;
    b.onclick = () => { const t = $('text').value.replace(/#$/, ''); putText(t + (t && !/\s$/.test(t) ? ' ' : '') + tag + ' '); };
    bar.append(b);
  }
}
$('text').addEventListener('input', drawTagBar);
async function loadTagBar(d) {
  myTags = [];
  drawTagBar();
  const list = countTags(await readAll());
  if (d !== day || $('editor').hidden) return;
  myTags = list;
  drawTagBar();
}

// ---------- 검색: 내용과 해시태그, 띄어 쓰면 모두 들어 있는 일기만 ----------
let allTags = [];
function drawResults() {
  const words = norm($('q').value).split(/\s+/).filter(w => w && w !== '#');
  const has = (e, w) => {
    if (!w.startsWith('#')) return norm(e.text).includes(w);
    const own = tagsOf(e.text).map(norm);
    // 똑같은 태그가 있으면 그것만, 아직 쓰는 중이면 그렇게 시작하는 태그를 찾음
    return allTags.some(([t]) => t === w) ? own.includes(w) : own.some(t => t.startsWith(w));
  };
  const found = words.length ? all.filter(e => words.every(w => has(e, w))) : [];
  $('tagList').textContent = '';
  for (const [tag, n] of allTags.slice(0, 30)) {
    const b = document.createElement('button'), c = document.createElement('small'), on = words.includes(tag);
    c.textContent = n;
    b.append(tag, c);
    if (on) b.className = 'on';
    b.setAttribute('aria-pressed', on);
    b.onclick = () => { $('q').value = (on ? words.filter(w => w !== tag) : [...words, tag]).join(' '); drawResults(); };
    $('tagList').append(b);
  }
  $('found').textContent = words.length ? (found.length ? `일기 ${found.length}개` : '찾는 일기가 없어요') : allTags.length ? '' : '일기에 #여행 처럼 쓰면 여기에 태그가 모여요';
  $('results').textContent = '';
  const more = from => found.slice(from, from + 60).forEach(e => {
    const b = document.createElement('button'), title = document.createElement('b'), body = document.createElement('span');
    const text = e.text.normalize('NFC').trim(), at = Math.max(0, norm(text).indexOf(words[0]) - 20);
    title.textContent = `${e.d} ${e.mood || ''}`;
    paintText(body, (at ? '…' : '') + text.slice(at, at + 90) + (text.length > at + 90 ? '…' : ''), words);
    b.append(title, body);
    b.onclick = run(() => openDay(e.d));
    $('results').append(b);
  });
  const page = from => {
    more(from);
    if (found.length <= from + 60) return;
    const b = document.createElement('button');
    b.className = 'sub';
    b.textContent = `더 보기 (${found.length - from - 60}개 남음)`;
    b.onclick = () => { b.remove(); page(from + 60); };
    $('results').append(b);
  };
  page(0);
}
$('openSearch').onclick = run(async () => {
  await saving.catch(() => {});
  all = await readAll();
  allTags = countTags(all);
  $('q').value = '';
  drawResults();
  show('search');
});
$('q').oninput = drawResults;
$('closeSearch').onclick = () => { all = []; $('results').textContent = ''; show('cal'); };

$('openSet').onclick = () => { drawPwMenu(); askKeep().catch(() => {}); $('share').hidden = true; show('settings'); };
$('closeSet').onclick = () => show('cal');
// 오른쪽으로 밀면 닫기 (설정·검색은 달력으로, 나머지는 설정으로)
for (const [id, close] of [['settings', 'closeSet'], ['search', 'closeSearch'], ['stats', 'closeStats'], ['gallery', 'closeGallery'], ['trash', 'closeTrash']]) {
  const el = $(id);
  let g = null;
  const put = (x, ms) => { el.style.transition = ms ? `transform ${ms}ms ease-out` : 'none'; el.style.transform = x ? `translateX(${x}px)` : ''; };
  el.addEventListener('touchstart', e => {
    const t = e.touches[0];
    g = e.touches.length === 1 && e.target !== document.activeElement ? { x: t.clientX, y: t.clientY, at: Date.now(), dx: 0, on: false } : null;
  }, { passive: true });
  el.addEventListener('touchmove', e => {
    if (!g) return;
    const dx = e.touches[0].clientX - g.x, dy = e.touches[0].clientY - g.y;
    if (!g.on) {
      if (Math.hypot(dx, dy) < 12) return;
      if (dx < Math.abs(dy) * 1.5) { g = null; return; }
      g.on = true;
    }
    if (e.cancelable) e.preventDefault();
    g.dx = Math.max(0, dx);
    put(g.dx, 0);
  }, { passive: false });
  const end = ok => async () => {
    const d = g;
    g = null;
    if (!d || !d.on) return;
    if (!ok || busy || !(d.dx > innerWidth * 0.28 || (d.dx > 40 && Date.now() - d.at < 250))) return put(0, 160);
    put(innerWidth, 160);
    await pause(160);
    $(close).click();
    put(0, 0);
  };
  el.addEventListener('touchend', end(true));
  el.addEventListener('touchcancel', end(false));
}
$('bgFile').onchange = run(async e => {
  const f = e.target.files[0];
  if (!f) return;
  const locked = await lockData(await (await shrink(f, 2048, 0.85)).arrayBuffer());
  await write(s => { s('kv').put(locked, 'bg'); s('kv').delete('lockbg'); s('kv').delete('preset'); });
  e.target.value = '';
  await applyBg();
  show('cal');
});
$('lockNow').onclick = () => location.reload();

// ---------- 백업: 암호화된 상태 그대로 파일 하나로 묶기 ----------
// 파일 모양: [표시 8글자][데이터들][목차][목차 길이]. 데이터를 하나씩 이어 써서 영상이 많아도 메모리를 적게 씀
const MAGIC = enc.encode('DIARYv2\n');
async function makeSink() {
  try { // 폰 저장 공간에 바로 씀
    const h = await (await navigator.storage.getDirectory()).getFileHandle('backup.tmp', { create: true });
    const w = await h.createWritable();
    return { add: x => w.write(x), done: async () => { await w.close(); return h.getFile(); } };
  } catch { // 지원하지 않는 기기에서는 조각으로 모음
    const parts = [];
    return { add: async x => { parts.push(new Blob([x])); }, done: async () => new Blob(parts) };
  }
}
function readyToShare(file, kind) {
  backupFile = file;
  shareKind = kind;
  $('share').textContent = kind === 'backup' ? '만든 백업 파일 저장하기' : '만든 텍스트 파일 저장하기';
  $('share').hidden = false;
}
$('backup').onclick = run(async () => {
  $('share').hidden = true;
  backupFile = null;
  try {
    wait('백업 준비 중…');
    await saving;
    const out = await makeSink();
    await out.add(MAGIC);
    const add = async o => { await out.add(o.data); return { iv: [...o.iv], len: o.data.byteLength }; };
    const head = { open: !!meta.open, salt: [...meta.salt], check: await add(meta.check), entries: [], media: [] };
    for (const k of await keys('entries')) head.entries.push({ k, ...await add(await get('entries', k)) });
    const ids = await mediaIds();
    for (const [i, id] of ids.entries()) {
      wait(`백업 만드는 중… 첨부 ${i + 1}/${ids.length}`);
      head.media.push({ k: id, ...await add(await get('media', mk(id))) });
    }
    for (const k of SECRETS) {
      const v = await get('kv', k);
      if (v) head[k] = await add(v);
    }
    for (const k of ['ink', 'accent', 'font', 'size', 'preset', 'orig', 'theme', 'moods']) head[k] = await get('kv', k);
    const json = enc.encode(JSON.stringify(head));
    await out.add(json);
    await out.add(new Uint32Array([json.length]));
    const done = await out.done();
    readyToShare(new File([done], `diary-${ymd(new Date())}.diary`, { type: 'application/octet-stream' }), 'backup');
  } finally { wait(); }
});
$('share').onclick = async () => {
  if (navigator.canShare && navigator.canShare({ files: [backupFile] })) {
    try { await navigator.share({ files: [backupFile] }); } catch { return; }
  } else {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(backupFile);
    a.download = backupFile.name;
    a.click();
  }
  if (shareKind !== 'backup') return;
  await write(s => s('kv').put(Date.now(), 'bak'));
  await drawCalendar();
};

// ---------- 글만 내보내기 ----------
$('exportText').onclick = run(async () => {
  if (!confirm('텍스트 파일은 암호화되지 않아서 파일을 가진 사람은 누구나 읽을 수 있어요. 만들까요?')) return;
  const week = '일월화수목금토';
  let out = '여느 날\n';
  for (const d of await keys('entries')) {
    const e = await readEntry(d);
    const count = t => e.media.filter(m => m.type.startsWith(t)).length;
    const extra = [count('image') && `사진 ${count('image')}장`, count('video') && `영상 ${count('video')}개`].filter(Boolean).join(', ');
    out += `\n──────────\n${d} (${week[new Date(d + 'T00:00').getDay()]}) ${e.mood || ''}\n\n${e.text.trim()}\n${extra ? `[${extra}]\n` : ''}`;
  }
  readyToShare(new File(['\ufeff' + out], `diary-${ymd(new Date())}.txt`, { type: 'text/plain' }), 'text');
});

// ---------- 백업 불러오기: 비밀번호가 맞을 때만 지금 일기와 바꿈 ----------
const askPassword = msg => new Promise(ok => {
  $('askMsg').textContent = msg;
  $('askPw').value = '';
  $('ask').hidden = false;
  $('askPw').focus();
  const end = v => { $('ask').hidden = true; $('askPw').value = ''; ok(v); };
  $('ask').querySelector('form').onsubmit = e => { e.preventDefault(); end($('askPw').value); };
  $('askCancel').onclick = () => end(null);
});
async function readBackup(f) {
  try {
    const u32 = async at => new Uint32Array(await f.slice(at, at + 4).arrayBuffer())[0];
    const v2 = dec.decode(await f.slice(0, 8).arrayBuffer()) === dec.decode(MAGIC);
    const n = await u32(v2 ? f.size - 4 : 0), at = v2 ? f.size - 4 - n : 4;
    const head = JSON.parse(await f.slice(at, at + n).text());
    if (!head.salt || !head.check) throw 0;
    return { head, pos: v2 ? 8 : 4 + n }; // 예전 백업은 목차가 앞에 있음
  } catch { throw new Error('이 앱의 백업 파일이 아니거나 파일이 손상됐어요'); }
}
document.querySelectorAll('.restore').forEach(input => input.onchange = run(async () => {
  const f = input.files[0];
  input.value = '';
  if (!f) return;
  let { head, pos } = await readBackup(f);
  const take = async o => {
    const data = await f.slice(pos, pos += o.len).arrayBuffer();
    if (data.byteLength !== o.len) throw new Error('백업 파일이 손상됐어요');
    return { iv: new Uint8Array(o.iv), data };
  };
  const newMeta = { open: !!head.open, salt: new Uint8Array(head.salt), check: await take(head.check), ns: newNs() };
  // 1) 비밀번호 확인
  let newKey, msg = '이 백업을 만들 때 쓰던 비밀번호를 넣어주세요. 맞아야 불러와요.';
  while (!newKey) {
    const pw = head.open ? NO_PW : await askPassword(msg);
    if (pw === null) return;
    const k = await makeKey(pw, newMeta.salt);
    try { await openData(newMeta.check, k); newKey = k; }
    catch { if (head.open) throw new Error('백업 파일이 손상됐어요'); msg = '비밀번호가 달라요. 다시 넣어주세요. 지금 일기는 그대로 있어요.'; }
  }
  const dates = head.entries.map(e => e.k).sort();
  const range = dates.length ? `일기 ${dates.length}개 (${dates[0]} ~ ${dates[dates.length - 1]})` : '일기 0개';
  if (!confirm(`백업에 든 것: ${range}\n\n${meta ? '지금 앱의 일기를 지우고 이 백업으로 바꿀까요?' : '불러올까요?'}`)) return;
  try {
    const test = v => openData(v, newKey).catch(() => { throw new Error('백업 파일이 손상됐어요. 지금 일기는 그대로 있어요.'); });
    // 2) 옆에 쌓아두면서 제대로 열리는지 확인
    await saving.catch(() => {});
    wait('불러오는 중…');
    const rows = [];
    for (const o of head.entries) { const v = await take(o); await test(v); rows.push(['entries', o.k, v]); }
    for (const [i, o] of head.media.entries()) {
      wait(`불러오는 중… 첨부 ${i + 1}/${head.media.length}`);
      const v = await take(o);
      await test(v);
      await write(s => s('media').put(v, newMeta.ns + o.k));
    }
    for (const k of SECRETS) if (head[k]) { const v = await take(head[k]); await test(v); rows.push(['kv', k, v]); }
    for (const k of ['ink', 'accent', 'font', 'size', 'preset', 'orig', 'theme', 'moods']) if (head[k]) rows.push(['kv', k, head[k]]);
    // 3) 바꿔치기: 전부 성공하거나 지금 일기 그대로
    await write(s => {
      s('kv').clear();
      s('entries').clear();
      s('kv').put(newMeta, 'meta');
      rows.forEach(([name, k, v]) => s(name).put(v, k));
    });
    key = newKey;
    meta = newMeta;
  } finally {
    wait();
    await dropStray().catch(() => {});
  }
  sel = null;
  $('lock').classList.remove('photo');
  await enter();
  alert('불러왔어요.');
}));

// ---------- 휴지통: 30일 보관 ----------
const DAY = 86400000;
const readTrash = async () => { const v = await get('kv', 'trash'); return v ? JSON.parse(dec.decode(await openData(v))) : []; };
const lockTrash = list => lockData(enc.encode(JSON.stringify(list)));
const binWith = async (d, entry) => lockTrash([{ id: crypto.randomUUID(), d, at: Date.now(), entry }, ...await readTrash()]);
async function removeTrash(gone, list) {
  const v = await lockTrash(list.filter(t => !gone.includes(t)));
  await write(s => {
    gone.forEach(t => t.entry.media.forEach(m => s('media').delete(mk(m.id))));
    s('kv').put(v, 'trash');
  });
}
async function purgeTrash() {
  const list = await readTrash(), old = list.filter(t => Date.now() - t.at > 30 * DAY);
  if (old.length) await removeTrash(old, list);
}
async function drawTrash() {
  const list = await readTrash();
  $('trashMsg').textContent = list.length ? '30일이 지나면 완전히 지워져요.' : '휴지통이 비어 있어요.';
  $('emptyTrash').hidden = !list.length;
  $('trashList').textContent = '';
  for (const t of list) {
    const box = document.createElement('div'), title = document.createElement('b'), left = document.createElement('small'), text = document.createElement('p');
    const row = document.createElement('div'), back = document.createElement('button'), del = document.createElement('button');
    box.className = 'tr';
    title.textContent = `${t.d} ${t.entry.mood || ''} `;
    left.textContent = `${t.entry.cut ? '지우기 전 글 · ' : ''}${Math.max(1, Math.ceil(30 - (Date.now() - t.at) / DAY))}일 남음`;
    text.textContent = [t.entry.text.trim().slice(0, 80), t.entry.media.length && `첨부 ${t.entry.media.length}개`].filter(Boolean).join(' · ');
    back.textContent = '되살리기';
    back.onclick = run(() => revive(t.id));
    del.textContent = '완전 삭제';
    del.className = 'sub';
    del.onclick = run(async () => {
      if (!confirm('완전히 지울까요? 되돌릴 수 없어요.')) return;
      const now = await readTrash();
      await removeTrash(now.filter(x => x.id === t.id), now);
      await drawTrash();
    });
    row.append(back, del);
    box.append(title, left, text, row);
    $('trashList').append(box);
  }
}
async function revive(id) {
  await saving.catch(() => {});
  const list = await readTrash(), t = list.find(x => x.id === id);
  if (!t) return;
  // 그날 새로 쓴 일기가 있으면 지우지 않고 뒤에 이어 붙임
  const now = await readEntry(t.d);
  const body = {
    text: t.entry.text.includes(now.text.trim()) ? t.entry.text : [now.text, t.entry.text].filter(x => x.trim()).join('\n\n'),
    mood: now.mood || t.entry.mood || '',
    media: [...now.media, ...t.entry.media],
  };
  const entry = await lockData(enc.encode(JSON.stringify(body))), rest = await lockTrash(list.filter(x => x !== t));
  await write(s => { s('entries').put(entry, t.d); s('kv').put(rest, 'trash'); });
  await drawTrash();
  await drawCalendar();
}
$('openTrash').onclick = run(async () => { await drawTrash(); show('trash'); });
$('closeTrash').onclick = () => show('settings');
$('emptyTrash').onclick = run(async () => {
  if (!confirm('휴지통을 모두 비울까요? 되돌릴 수 없어요.')) return;
  const list = await readTrash();
  await removeTrash(list, list);
  await drawTrash();
});

// ---------- 사진 크게 보기 ----------
let vItems = [], vAt = 0, vUrl, vTurn = 0;
async function drawViewer() {
  const turn = ++vTurn, m = vItems[vAt];
  zoom = { s: 1, x: 0, y: 0 };
  $('vPrev').hidden = vAt === 0;
  $('vNext').hidden = vAt >= vItems.length - 1;
  $('vDay').hidden = !m.d;
  $('vDay').textContent = m.d ? `${Number(m.d.slice(5, 7))}월 ${Number(m.d.slice(8))}일 일기 보기` : '';
  $('vStage').textContent = '';
  if (vUrl) URL.revokeObjectURL(vUrl);
  vUrl = null;
  const blob = m.blob || await loadMedia(m);
  if (turn !== vTurn) return; // 그사이 다른 사진으로 넘어감
  const el = document.createElement(m.type.startsWith('video') ? 'video' : 'img');
  vUrl = el.src = URL.createObjectURL(blob);
  if (el.tagName === 'VIDEO') el.controls = el.playsInline = true;
  $('vStage').append(el);
}
const tryViewer = () => drawViewer().catch(() => { closeViewer(); alert('파일을 열지 못했어요'); });
function openViewer(items, at) { vItems = items; vAt = at; $('viewer').hidden = false; tryViewer(); }
function closeViewer() {
  vTurn++;
  $('viewer').hidden = true;
  $('vStage').textContent = '';
  if (vUrl) URL.revokeObjectURL(vUrl);
  vUrl = null;
}
const turnTo = n => { if (vItems[vAt + n]) { vAt += n; tryViewer(); } };
$('vClose').onclick = closeViewer;
$('vPrev').onclick = () => turnTo(-1);
$('vNext').onclick = () => turnTo(1);
$('vDay').onclick = run(async () => { const d = vItems[vAt].d; closeViewer(); closeGallery(); await openDay(d); });
// 두 손가락으로 확대, 한 손가락으로 옮기기, 두 번 눌러 확대, 확대 안 했을 때 옆으로 밀면 넘기기
let zoom = { s: 1, x: 0, y: 0 }, grip = null, lastTap = 0;
const vImg = () => $('vStage').querySelector('img');
function setZoom(s, x, y) {
  const el = vImg();
  if (!el) return;
  s = Math.min(6, Math.max(1, s));
  // 사진이 화면 밖으로 사라지지 않을 만큼만 옮김
  const mx = Math.max(0, (el.offsetWidth * s - $('vStage').clientWidth) / 2), my = Math.max(0, (el.offsetHeight * s - $('vStage').clientHeight) / 2);
  zoom = { s, x: Math.min(mx, Math.max(-mx, x)), y: Math.min(my, Math.max(-my, y)) };
  el.style.transform = `translate(${zoom.x}px,${zoom.y}px) scale(${s})`;
}
// 화면 가운데를 0으로 본 손가락 위치
const finger = t => ({ x: t.clientX - $('vStage').clientWidth / 2, y: t.clientY - $('vStage').clientHeight / 2 });
function hold(touches) {
  const p = [...touches].slice(0, 2).map(finger);
  if (!p.length) return null;
  const two = p.length === 2;
  return { two, x: two ? (p[0].x + p[1].x) / 2 : p[0].x, y: two ? (p[0].y + p[1].y) / 2 : p[0].y, gap: two ? Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) : 0, z: { ...zoom } };
}
let press = null; // 한 손가락으로 누르기 시작한 곳
$('vStage').addEventListener('touchstart', e => {
  grip = hold(e.touches);
  press = e.touches.length === 1 ? { ...finger(e.touches[0]), flat: zoom.s === 1 } : null;
}, { passive: true });
$('vStage').addEventListener('touchmove', e => {
  if (!grip || !vImg()) return;
  e.preventDefault();
  const now = hold(e.touches);
  if (now.two !== grip.two) { grip = now; return; }
  const z = grip.z, s = grip.two ? Math.min(6, Math.max(1, z.s * now.gap / grip.gap)) : z.s;
  if (grip.two || z.s > 1) setZoom(s, now.x - (grip.x - z.x) * s / z.s, now.y - (grip.y - z.y) * s / z.s);
}, { passive: false });
$('vStage').addEventListener('touchend', e => {
  const from = press;
  grip = hold(e.touches);
  press = null;
  if (e.touches.length || !from || e.target.tagName === 'VIDEO') return;
  const p = finger(e.changedTouches[0]), dx = p.x - from.x;
  if (Math.hypot(dx, p.y - from.y) < 10) {
    if (Date.now() - lastTap > 350) { lastTap = Date.now(); return; }
    lastTap = 0;
    if (zoom.s > 1) setZoom(1, 0, 0);
    else setZoom(2.5, -p.x * 1.5, -p.y * 1.5);
  } else if (from.flat && Math.abs(dx) > 60) turnTo(dx < 0 ? 1 : -1);
});
// 아이폰이 확대 금지 설정을 무시하는 경우까지 막음
document.addEventListener('gesturestart', e => e.preventDefault());

// ---------- 사진 모아보기 ----------
let galMonth, galTurn = 0, galUrls = [];
function closeGallery() {
  galTurn++;
  galUrls.forEach(u => URL.revokeObjectURL(u));
  galUrls = [];
  $('galGrid').textContent = '';
}
async function drawGallery() {
  closeGallery();
  const turn = galTurn, y = galMonth.getFullYear(), m = galMonth.getMonth(), prefix = `${y}-${pad(m + 1)}`;
  $('galTitle').textContent = `${y}년 ${m + 1}월`;
  $('galMsg').textContent = '불러오는 중…';
  const items = [];
  for (const d of (await keys('entries')).filter(d => d.startsWith(prefix)))
    for (const x of (await readEntry(d)).media) items.push({ ...x, d });
  if (turn !== galTurn) return;
  $('galMsg').textContent = items.length ? `사진·영상 ${items.length}개` : '이 달에는 사진이 없어요';
  const tiles = items.map((x, i) => {
    const b = document.createElement('button'), tag = document.createElement('small');
    b.setAttribute('aria-label', `${x.d} ${x.type.startsWith('video') ? '영상' : '사진'}`);
    tag.textContent = Number(x.d.slice(8));
    if (x.type.startsWith('video')) b.append('▶ 영상');
    b.append(tag);
    b.onclick = () => openViewer(items, i);
    $('galGrid').append(b);
    return b;
  });
  for (const [i, x] of items.entries()) {
    if (x.type.startsWith('video')) continue;
    const rec = await get('media', mk(x.id));
    if (!rec) continue;
    const blob = new Blob([await openData(rec)], { type: x.type });
    if (turn !== galTurn) return;
    const img = document.createElement('img');
    img.alt = '';
    img.src = URL.createObjectURL(blob);
    galUrls.push(img.src);
    tiles[i].prepend(img);
  }
}
const loadGallery = () => drawGallery().catch(() => { $('galMsg').textContent = '사진을 불러오지 못했어요'; });
$('openGallery').onclick = () => { galMonth = new Date(view.getFullYear(), view.getMonth(), 1); show('gallery'); loadGallery(); };
const galMove = n => () => { galMonth = new Date(galMonth.getFullYear(), galMonth.getMonth() + n, 1); loadGallery(); };
$('galPrev').onclick = galMove(-1);
$('galNext').onclick = galMove(1);
$('closeGallery').onclick = () => { closeGallery(); show('settings'); };

// 다른 앱으로 가면 바로 저장, 5분 넘으면 돌아올 때 잠금
let hiddenAt = 0;
document.addEventListener('visibilitychange', async () => {
  if (document.hidden) {
    hiddenAt = Date.now();
    if (key && dirty) save().catch(() => {});
    return;
  }
  if (swReg) swReg.update().catch(() => {});
  if (!key || !hiddenAt || !$('wait').hidden) return;
  if (meta.open || Date.now() - hiddenAt < 300000) {
    if (!$('cal').hidden && !busy) { drawDdays(); await drawCalendar(); }
    return;
  }
  try { if (dirty) await save(); else await saving; location.reload(); }
  catch { alert('저장하지 못해 잠그지 않았어요. 저장 공간을 확인해주세요.'); }
});

// ---------- 버전 ----------
const VERSIONS = [
  '첫 버전: 달력, 일기, 사진·영상, 비밀번호, 백업',
  '달력을 아래로 옮기고 미리보기 추가',
  '달력과 미리보기로 화면 꽉 채우기',
  '자동 저장, 백업 알림, 사진 압축, 검색, 기분, 작년 오늘',
  '글자색 바꾸기',
  '버튼·날짜 색 바꾸기',
  '비밀번호 변경, 기분 통계, 글꼴과 글자 크기',
  '기념일과 디데이',
  '이모지를 넣으면 날짜가 밀리던 문제 고침',
  '위쪽 흐림 고침, 비밀번호 없이 쓰기',
  '다이어리 디자인과 수채화 배경',
  '비밀번호 스위치',
  '저장 보호',
  '시작 화면에도 내 배경 사진',
  "이름을 '여느 날'로, 수채화 아이콘",
  '설정 화면 정리',
  '휴지통, 안전한 불러오기, 텍스트 내보내기, 사진 모아보기',
  '글 되돌리기, 버전 표시, 달력에 사진, 영상 빨리 열기',
  '연도와 달 바로 이동, 기본 배경 4가지',
  '사진 용량 줄이기와 원본 저장 스위치, 기념일 수정',
  '화면이 확대되지 않게 고침 (사진 크게 보기에서만 확대)',
  '해시태그와 태그 검색',
  '달력을 옆으로 밀어서 달 넘기기',
  '화면 제목을 가운데로 맞춤',
  '달력 넘기는 모양, 공휴일, 오늘 버튼, 두 번 눌러 일기 열기, 밀어서 닫기',
  '달력 한 장이 종이처럼 부드럽게 휘며 넘어가기',
  '잡은 위치에 따라 말리는 종이와 종이 질감',
  '공휴일 이름 표시, 빨간 날은 골라도 빨갛게',
  '어두운 화면, 기분 이모지 고르기, 일기가 많아도 빠르게',
  '기분을 한 줄로 밀어서 고르기',
];
$('verNow').textContent = VERSIONS.length;
for (const v of [...VERSIONS].reverse()) {
  const li = document.createElement('li');
  li.textContent = v;
  $('verList').append(li);
}
$('openVer').onclick = () => $('verBox').hidden = !$('verBox').hidden;
let swReg;
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').then(reg => {
  swReg = reg;
  const hadOld = !!navigator.serviceWorker.controller;
  const watch = w => {
    if (!w) return;
    const ready = () => { if (hadOld && w.state === 'activated') $('newVer').hidden = false; };
    w.addEventListener('statechange', ready);
    ready();
  };
  watch(reg.installing || reg.waiting);
  reg.addEventListener('updatefound', () => watch(reg.installing));
}).catch(() => {});
$('newVer').onclick = run(async () => { await saving.catch(() => {}); location.reload(); });
$('checkVer').onclick = run(async () => {
  if (!$('newVer').hidden) return location.reload();
  $('verMsg').textContent = '확인 중…';
  try {
    await swReg.update();
    $('verMsg').textContent = swReg.installing || swReg.waiting ? '새 버전을 받는 중이에요. 잠시 뒤 달력 위에 알려드려요.' : '최신 버전이에요';
  } catch { $('verMsg').textContent = '확인하지 못했어요. 인터넷 연결을 봐주세요.'; }
});
init().catch(() => alert('저장소를 열 수 없어요. 개인정보 보호 모드인지 확인해주세요.'));
