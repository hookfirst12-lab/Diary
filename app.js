const $ = id => document.getElementById(id);
const enc = new TextEncoder(), dec = new TextDecoder();
let db, key, meta, view = new Date(), day, media = [], dirty = false, urls = [], bgUrl, backupFile, busy = false, sel, pvUrl;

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
  ['lock', 'cal', 'editor', 'settings'].forEach(s => $(s).hidden = s !== id);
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
async function init() {
  db = await openDB();
  meta = await get('kv', 'meta');
  $('lockMsg').textContent = meta ? '비밀번호를 입력하세요' : '새 비밀번호를 정하세요 (6자 이상). 잊으면 복구할 수 없어요.';
  $('pw2').hidden = !!meta;
}
$('unlock').onclick = run(async () => {
  const pw = $('pw').value;
  if (!meta) {
    if (pw.length < 6 || pw !== $('pw2').value) return alert('6자 이상, 두 칸이 같아야 해요');
    const salt = crypto.getRandomValues(new Uint8Array(16));
    key = await makeKey(pw, salt);
    meta = { salt, check: await lockData(enc.encode('ok')) };
    await write(s => s('kv').put(meta, 'meta'));
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
  } else {
    const k = await makeKey(pw, meta.salt);
    try { await openData(meta.check, k); } catch { return alert('비밀번호가 달라요'); }
    key = k;
  }
  $('pw').value = $('pw2').value = '';
  await applyBg();
  await drawCalendar();
  show('cal');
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
    b.textContent = n;
    if (has.has(d)) b.classList.add('has');
    if (d === ymd(new Date())) b.classList.add('today');
    b.dataset.d = d;
    b.onclick = run(() => select(d));
    box.append(b);
  }
  // 보고 있는 달에 선택한 날이 없으면 오늘(또는 1일)을 선택
  const prefix = `${y}-${pad(m + 1)}`, today = ymd(new Date());
  if (!sel || !sel.startsWith(prefix)) sel = today.startsWith(prefix) ? today : `${prefix}-01`;
  await select(sel);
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
    x.onclick = () => { media.splice(i, 1); dirty = true; drawMedia(); };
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
  day = d; media = list; dirty = false;
  $('dateTitle').textContent = d;
  $('text').value = e.text;
  drawMedia();
  show('editor');
}
$('text').oninput = () => dirty = true;
$('files').onchange = e => {
  for (const f of e.target.files) {
    if (f.size > 100 * 1024 * 1024) { alert(f.name + ': 100MB 이하만 첨부할 수 있어요'); continue; }
    media.push({ id: crypto.randomUUID(), type: f.type, blob: f, fresh: true });
    dirty = true;
  }
  e.target.value = '';
  drawMedia();
};
async function saveDay() {
  const old = (await readEntry(day)).media;
  const added = [];
  for (const m of media.filter(m => m.fresh)) added.push([m.id, await lockData(await m.blob.arrayBuffer())]);
  const text = $('text').value;
  const body = { text, media: media.map(({ id, type }) => ({ id, type })) };
  const locked = await lockData(enc.encode(JSON.stringify(body)));
  await write(s => {
    old.filter(o => !media.some(m => m.id === o.id)).forEach(o => s('media').delete(o.id));
    added.forEach(([id, v]) => s('media').put(v, id));
    if (text.trim() || media.length) s('entries').put(locked, day);
    else s('entries').delete(day);
  });
  media.forEach(m => m.fresh = false);
  dirty = false;
}
async function closeEditor() {
  media = []; drawMedia(); $('text').value = '';
  await drawCalendar();
  show('cal');
}
$('save').onclick = run(async () => { await saveDay(); await closeEditor(); });
$('back').onclick = run(async () => {
  if (!dirty || confirm('저장하지 않고 나갈까요?')) await closeEditor();
});
$('del').onclick = run(async () => {
  if (!confirm('이 날의 일기와 첨부를 모두 지울까요?')) return;
  const old = (await readEntry(day)).media;
  await write(s => { old.forEach(m => s('media').delete(m.id)); s('entries').delete(day); });
  await closeEditor();
});

// ---------- 설정 ----------
async function applyBg() {
  const bg = await get('kv', 'bg');
  if (bgUrl) URL.revokeObjectURL(bgUrl);
  bgUrl = bg ? URL.createObjectURL(new Blob([await openData(bg)])) : null;
  $('bg').style.backgroundImage = bgUrl ? `url(${bgUrl})` : '';
}
$('openSet').onclick = () => { $('share').hidden = true; show('settings'); };
$('closeSet').onclick = () => show('cal');
$('bgFile').onchange = run(async e => {
  const f = e.target.files[0];
  if (!f) return;
  const locked = await lockData(await f.arrayBuffer());
  await write(s => s('kv').put(locked, 'bg'));
  e.target.value = '';
  await applyBg();
  show('cal');
});
$('bgClear').onclick = run(async () => { await write(s => s('kv').delete('bg')); await applyBg(); show('cal'); });
$('lockNow').onclick = () => location.reload();

// ---------- 백업: 암호화된 상태 그대로 파일 하나로 묶기 ----------
$('backup').onclick = run(async () => {
  const parts = [];
  const add = o => { parts.push(o.data); return { iv: [...o.iv], len: o.data.byteLength }; };
  const head = { salt: [...meta.salt], check: add(meta.check), entries: [], media: [] };
  for (const s of ['entries', 'media'])
    for (const k of await keys(s)) head[s].push({ k, ...add(await get(s, k)) });
  const bg = await get('kv', 'bg');
  if (bg) head.bg = add(bg);
  const json = enc.encode(JSON.stringify(head));
  backupFile = new File([new Uint32Array([json.length]), json, ...parts],
    `diary-${ymd(new Date())}.diary`, { type: 'application/octet-stream' });
  $('share').hidden = false;
});
$('share').onclick = async () => {
  if (navigator.canShare && navigator.canShare({ files: [backupFile] })) {
    try { await navigator.share({ files: [backupFile] }); } catch {}
  } else {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(backupFile);
    a.download = backupFile.name;
    a.click();
  }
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
  const newMeta = { salt: new Uint8Array(head.salt), check: await take(head.check) };
  const rows = [];
  for (const s of ['entries', 'media'])
    for (const o of head[s]) rows.push([s, o.k, await take(o)]);
  const bg = head.bg && await take(head.bg);
  await write(s => {
    ['kv', 'entries', 'media'].forEach(x => s(x).clear());
    s('kv').put(newMeta, 'meta');
    if (bg) s('kv').put(bg, 'bg');
    rows.forEach(([name, k, v]) => s(name).put(v, k));
  });
  alert('불러왔어요. 백업 때의 비밀번호로 열어주세요.');
  location.reload();
}));

// 5분 넘게 다른 앱에 있다가 돌아오면 저장 후 자동 잠금
let hiddenAt = 0;
document.addEventListener('visibilitychange', run(async () => {
  if (document.hidden) { hiddenAt = Date.now(); return; }
  if (!key || !hiddenAt || Date.now() - hiddenAt < 300000) return;
  if (dirty) await saveDay();
  location.reload();
}));

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
init().catch(() => alert('저장소를 열 수 없어요. 개인정보 보호 모드인지 확인해주세요.'));
