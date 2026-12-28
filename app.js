const $ = id => document.getElementById(id);
const enc = new TextEncoder(), dec = new TextDecoder();
let db, key, meta, view = new Date(), day, media = [], dirty = false, urls = [], bgUrl, backupFile, busy = false, sel, pvUrl;
let mood = '', version = 0, timer, saving = Promise.resolve(), all = [];
const MOODS = ['😊', '🥰', '😐', '😢', '😡'];
let ddays = [];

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
// 여러 변경을 한 번에 처리: 전부 성공하거나 전부 취소
const write = fn => new Promise((ok, no) => {
  const t = db.transaction(['kv', 'entries', 'media'], 'readwrite');
  t.oncomplete = ok;
  t.onabort = t.onerror = () => no(t.error);
  fn(n => t.objectStore(n));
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
const readEntry = async d => {
  const e = await get('entries', d);
  return e ? JSON.parse(dec.decode(await openData(e))) : { text: '', media: [] };
};

function show(id) {
  ['lock', 'cal', 'editor', 'settings', 'search', 'stats'].forEach(s => $(s).hidden = s !== id);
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

// ---------- 잠금 ----------
const NO_PW = 'no-password'; // 비밀번호를 끄면 누구나 여는 고정 열쇠를 씀
async function init() {
  db = await openDB();
  meta = await get('kv', 'meta');
  if (meta && meta.open) {
    $('lock').hidden = true;
    key = await makeKey(NO_PW, meta.salt);
    return enter();
  }
  $('lockMsg').textContent = meta ? '비밀번호를 입력하세요' : '새 비밀번호를 정하세요 (1자 이상). 잊으면 복구할 수 없어요.';
  $('pw2').hidden = $('noPw').hidden = !!meta;
  const photo = meta && await get('kv', 'lockbg');
  if (photo) paintBg(photo);
  $('lock').classList.toggle('photo', !!photo);
  show('lock');
}
async function enter() {
  $('pw').value = $('pw2').value = '';
  if (!await get('kv', 'bak')) await write(s => s('kv').put(Date.now(), 'bak'));
  await applyBg();
  await applyInk();
  await applyAccent();
  await applyFont();
  await loadDdays();
  drawPwMenu();
  await drawCalendar();
  show('cal');
  askKeep();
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
async function drawCalendar() {
  const y = view.getFullYear(), m = view.getMonth();
  const has = new Set(await keys('entries'));
  $('month').textContent = `${y}년 ${m + 1}월`;
  const box = $('days');
  box.textContent = '';
  for (let i = 0; i < new Date(y, m, 1).getDay(); i++) box.append(document.createElement('span'));
  for (let n = 1; n <= new Date(y, m + 1, 0).getDate(); n++) {
    const b = document.createElement('button'), d = ymd(new Date(y, m, n));
    const num = document.createElement('span');
    num.className = 'num';
    num.textContent = n;
    b.append(num);
    if (has.has(d)) {
      const face = (await readEntry(d)).mood;
      if (face) { b.classList.add('mood'); b.dataset.mood = face; }
      else b.classList.add('has');
    }
    if (d === ymd(new Date())) b.classList.add('today');
    b.dataset.d = d;
    if (special(d).length) b.classList.add('heart');
    b.onclick = run(() => select(d));
    box.append(b);
  }
  while (box.children.length % 7) box.append(document.createElement('span')); // 마지막 줄 빈칸 채우기
  // 보고 있는 달에 선택한 날이 없으면 오늘(또는 1일)을 선택
  const prefix = `${y}-${pad(m + 1)}`, today = ymd(new Date());
  if (!sel || !sel.startsWith(prefix)) sel = today.startsWith(prefix) ? today : `${prefix}-01`;
  await select(sel);
  await drawNotices(has);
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
  if (photo) pvUrl = URL.createObjectURL(new Blob([await openData(await get('media', photo.id))], { type: photo.type }));
  $('pvImg').hidden = !pvUrl;
  if (pvUrl) $('pvImg').src = pvUrl; else $('pvImg').removeAttribute('src');
  $('pvDate').textContent = `${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일`;
  if (e.mood) $('pvDate').textContent += ' ' + e.mood;
  if (special(d).length) $('pvDate').textContent += ' ❤️ ' + special(d).join(', ');
  $('pvText').textContent = e.text.trim() || (e.media.length ? `첨부 ${e.media.length}개` : '여기를 눌러 일기 쓰기');
}
$('preview').onclick = run(() => openDay(sel));
const move = n => run(async () => { view = new Date(view.getFullYear(), view.getMonth() + n, 1); await drawCalendar(); });
$('prev').onclick = move(-1);
$('next').onclick = move(1);

// ---------- 일기 ----------
function drawMedia() {
  urls.forEach(URL.revokeObjectURL);
  urls = [];
  $('media').textContent = '';
  media.forEach((m, i) => {
    const wrap = document.createElement('div');
    const el = document.createElement(m.type.startsWith('video') ? 'video' : 'img');
    el.src = URL.createObjectURL(m.blob);
    urls.push(el.src);
    el.controls = el.playsInline = true;
    const x = document.createElement('button');
    x.className = 'sub';
    x.textContent = '첨부 삭제';
    x.onclick = () => { if (confirm('이 첨부를 삭제할까요?')) { media.splice(i, 1); changed(); drawMedia(); } };
    wrap.append(el, x);
    $('media').append(wrap);
  });
}
async function openDay(d) {
  const e = await readEntry(d);
  const list = [];
  for (const m of e.media) {
    const rec = await get('media', m.id);
    list.push({ ...m, blob: new Blob([await openData(rec)], { type: m.type }) });
  }
  day = d; media = list; dirty = false; mood = e.mood || '';
  $('status').textContent = '';
  drawMoods();
  $('dateTitle').textContent = d;
  $('text').value = e.text;
  drawMedia();
  show('editor');
}
$('text').oninput = () => changed();

// ---------- 기분 ----------
function drawMoods() {
  $('moods').textContent = '';
  for (const face of MOODS) {
    const b = document.createElement('button');
    b.textContent = face;
    if (face === mood) b.className = 'on';
    b.onclick = () => { mood = mood === face ? '' : face; drawMoods(); changed(); };
    $('moods').append(b);
  }
}

// ---------- 사진 압축: 긴 쪽을 2048px로 줄임 ----------
async function shrink(file) {
  if (!file.type.startsWith('image/') || file.type === 'image/gif') return file;
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, 2048 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * scale);
    c.height = Math.round(img.naturalHeight * scale);
    const g = c.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, c.width, c.height);
    const small = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.85));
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
    const blob = await shrink(f);
    media.push({ id: crypto.randomUUID(), type: blob.type, blob, fresh: true });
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
  const body = { text, mood: face, media: list.map(({ id, type }) => ({ id, type })) };
  const locked = await lockData(enc.encode(JSON.stringify(body)));
  await write(s => {
    old.filter(o => !list.some(m => m.id === o.id)).forEach(o => s('media').delete(o.id));
    added.forEach(([id, v]) => s('media').put(v, id));
    if (text.trim() || face || list.length) s('entries').put(locked, d);
    else s('entries').delete(d);
  });
  list.forEach(m => m.fresh = false);
  if (at === version) { dirty = false; $('status').textContent = '저장됨'; }
}
async function closeEditor() {
  media = []; drawMedia(); $('text').value = '';
  await drawCalendar();
  show('cal');
}
$('save').onclick = run(async () => { await save(); await closeEditor(); });
$('del').onclick = run(async () => {
  if (!confirm('이 날의 일기와 첨부를 모두 지울까요?')) return;
  clearTimeout(timer);
  await saving.catch(() => {});
  dirty = false;
  const old = (await readEntry(day)).media;
  await write(s => { old.forEach(m => s('media').delete(m.id)); s('entries').delete(day); });
  await closeEditor();
});

// ---------- 설정 ----------
function paintBg(buf) {
  if (bgUrl) URL.revokeObjectURL(bgUrl);
  bgUrl = buf ? URL.createObjectURL(new Blob([buf])) : null;
  $('bg').style.backgroundImage = bgUrl ? `url(${bgUrl})` : '';
}
async function applyBg() {
  const bg = await get('kv', 'bg');
  const buf = bg ? await openData(bg) : null;
  paintBg(buf);
  // 잠금 화면은 비밀번호를 넣기 전이라 암호를 풀 수 없어서, 배경 사진만 암호화하지 않은 복사본을 따로 둠
  if (buf && !await get('kv', 'lockbg')) await write(s => s('kv').put(buf, 'lockbg'));
}
$('remind').onclick = () => $('openSet').click();

// ---------- 글자색 ----------
async function applyInk() {
  const c = await get('kv', 'ink') || '';
  $('cal').style.setProperty('--ink', c || '#222222');
  $('ink').value = c || '#222222';
  // 밝은 글자색이면 상자를 어둡게 해서 글자가 보이게 함
  const [r, g, b] = [1, 3, 5].map(i => parseInt((c || '#222222').slice(i, i + 2), 16));
  $('cal').classList.toggle('light', r * 0.299 + g * 0.587 + b * 0.114 > 150);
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
  const count = MOODS.map(() => 0);
  for (const d of (await keys('entries')).filter(d => d.startsWith(prefix))) {
    const i = MOODS.indexOf((await readEntry(d)).mood);
    if (i >= 0) count[i]++;
  }
  const total = count.reduce((x, n) => x + n, 0);
  $('statTitle').textContent = `${y}년 ${m + 1}월 기분`;
  $('bars').textContent = total ? `기분을 남긴 날: ${total}일` : '이 달에는 남긴 기분이 없어요';
  MOODS.forEach((face, i) => {
    const row = document.createElement('div'), bar = document.createElement('progress'), n = document.createElement('span');
    row.className = 'bar';
    bar.max = total || 1;
    bar.value = count[i];
    n.textContent = count[i] + '일';
    row.append(face, bar, n);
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
  const rows = [];
  for (const s of ['entries', 'media'])
    for (const k of await keys(s)) rows.push([s, k, await lockData(await openData(await get(s, k)), newKey)]);
  for (const k of ['bg', 'dday']) {
    const v = await get('kv', k);
    if (v) rows.push(['kv', k, await lockData(await openData(v), newKey)]);
  }
  // 전부 한 번에 바꿈: 중간에 실패하면 예전 상태 그대로
  await write(s => { rows.forEach(([name, k, v]) => s(name).put(v, k)); s('kv').put(newMeta, 'meta'); });
  key = newKey;
  meta = newMeta;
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
function drawDdays() {
  $('ddays').textContent = '';
  for (const x of ddays.slice(0, 2)) {
    const box = document.createElement('div'), b = document.createElement('b');
    b.textContent = ddayText(x);
    box.append(x.name, b);
    $('ddays').append(box);
  }
  $('ddList').textContent = '';
  ddays.forEach((x, i) => {
    const row = document.createElement('div'), label = document.createElement('span');
    row.className = 'dd';
    label.textContent = `${x.name} · ${x.date} · ${ddayText(x)}`;
    const up = document.createElement('button'), del = document.createElement('button');
    up.textContent = '↑';
    up.setAttribute('aria-label', '위로');
    up.disabled = i === 0;
    up.onclick = run(() => { const list = [...ddays]; [list[i - 1], list[i]] = [list[i], list[i - 1]]; return saveDdays(list); });
    del.textContent = '삭제';
    del.className = 'sub';
    del.onclick = run(() => confirm(`'${x.name}'을(를) 삭제할까요?`) && saveDdays(ddays.filter((_, k) => k !== i)));
    row.append(label, up, del);
    $('ddList').append(row);
  });
}
async function loadDdays() {
  const rec = await get('kv', 'dday');
  ddays = rec ? JSON.parse(dec.decode(await openData(rec))) : [];
  drawDdays();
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
  await saveDdays([...ddays, { name, date, type: $('ddType').value }]);
  $('ddName').value = $('ddDate').value = '';
});

// ---------- 검색 ----------
function drawResults() {
  const q = $('q').value.trim().toLowerCase();
  const found = q ? all.filter(e => e.text.toLowerCase().includes(q)) : [];
  $('results').textContent = q && !found.length ? '찾는 일기가 없어요' : '';
  for (const e of found) {
    const b = document.createElement('button');
    const i = e.text.toLowerCase().indexOf(q);
    b.textContent = `${e.d} ${e.mood || ''}  ${e.text.slice(Math.max(0, i - 15), i + 30)}`;
    b.onclick = run(() => openDay(e.d));
    $('results').append(b);
  }
}
$('openSearch').onclick = run(async () => {
  all = [];
  for (const d of (await keys('entries')).reverse()) all.push({ d, ...await readEntry(d) });
  $('q').value = '';
  drawResults();
  show('search');
});
$('q').oninput = drawResults;
$('closeSearch').onclick = () => { all = []; $('results').textContent = ''; show('cal'); };

$('openSet').onclick = () => { drawPwMenu(); askKeep().catch(() => {}); $('share').hidden = true; show('settings'); };
$('closeSet').onclick = () => show('cal');
$('bgFile').onchange = run(async e => {
  const f = e.target.files[0];
  if (!f) return;
  const locked = await lockData(await (await shrink(f)).arrayBuffer());
  await write(s => { s('kv').put(locked, 'bg'); s('kv').delete('lockbg'); });
  e.target.value = '';
  await applyBg();
  show('cal');
});
$('bgClear').onclick = run(async () => { await write(s => { s('kv').delete('bg'); s('kv').delete('lockbg'); }); await applyBg(); show('cal'); });
$('lockNow').onclick = () => location.reload();

// ---------- 백업: 암호화된 상태 그대로 파일 하나로 묶기 ----------
$('backup').onclick = run(async () => {
  const parts = [];
  const add = o => { parts.push(o.data); return { iv: [...o.iv], len: o.data.byteLength }; };
  const head = { open: !!meta.open, salt: [...meta.salt], check: add(meta.check), entries: [], media: [] };
  for (const s of ['entries', 'media'])
    for (const k of await keys(s)) head[s].push({ k, ...add(await get(s, k)) });
  const bg = await get('kv', 'bg');
  if (bg) head.bg = add(bg);
  const dd = await get('kv', 'dday');
  if (dd) head.dday = add(dd);
  head.ink = await get('kv', 'ink');
  head.accent = await get('kv', 'accent');
  head.font = await get('kv', 'font');
  head.size = await get('kv', 'size');
  const json = enc.encode(JSON.stringify(head));
  backupFile = new File([new Uint32Array([json.length]), json, ...parts],
    `diary-${ymd(new Date())}.diary`, { type: 'application/octet-stream' });
  $('share').hidden = false;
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
  await write(s => s('kv').put(Date.now(), 'bak'));
  await drawCalendar();
};
document.querySelectorAll('.restore').forEach(input => input.onchange = run(async () => {
  const f = input.files[0];
  input.value = '';
  if (!f || !confirm('지금 앱의 일기를 지우고 백업 내용으로 바꿀까요?')) return;
  const n = new Uint32Array(await f.slice(0, 4).arrayBuffer())[0];
  const head = JSON.parse(await f.slice(4, 4 + n).text());
  let pos = 4 + n;
  const take = async o => {
    const data = await f.slice(pos, pos += o.len).arrayBuffer();
    if (data.byteLength !== o.len) throw new Error('백업 파일이 손상됐어요');
    return { iv: new Uint8Array(o.iv), data };
  };
  const newMeta = { open: !!head.open, salt: new Uint8Array(head.salt), check: await take(head.check) };
  const rows = [];
  for (const s of ['entries', 'media'])
    for (const o of head[s]) rows.push([s, o.k, await take(o)]);
  const bg = head.bg && await take(head.bg);
  const dd = head.dday && await take(head.dday);
  await write(s => {
    ['kv', 'entries', 'media'].forEach(x => s(x).clear());
    s('kv').put(newMeta, 'meta');
    if (bg) s('kv').put(bg, 'bg');
    if (dd) s('kv').put(dd, 'dday');
    if (head.ink) s('kv').put(head.ink, 'ink');
    if (head.accent) s('kv').put(head.accent, 'accent');
    if (head.font) s('kv').put(head.font, 'font');
    if (head.size) s('kv').put(head.size, 'size');
    rows.forEach(([name, k, v]) => s(name).put(v, k));
  });
  alert(head.open ? '불러왔어요.' : '불러왔어요. 백업 때의 비밀번호로 열어주세요.');
  location.reload();
}));

// 다른 앱으로 가면 바로 저장, 5분 넘으면 돌아올 때 잠금
let hiddenAt = 0;
document.addEventListener('visibilitychange', async () => {
  if (document.hidden) {
    hiddenAt = Date.now();
    if (key && dirty) save().catch(() => {});
    return;
  }
  if (!key || !hiddenAt) return;
  if (meta.open || Date.now() - hiddenAt < 300000) {
    if (!$('cal').hidden && !busy) { drawDdays(); await drawCalendar(); }
    return;
  }
  try { if (dirty) await save(); else await saving; location.reload(); }
  catch { alert('저장하지 못해 잠그지 않았어요. 저장 공간을 확인해주세요.'); }
});

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
init().catch(() => alert('저장소를 열 수 없어요. 개인정보 보호 모드인지 확인해주세요.'));
