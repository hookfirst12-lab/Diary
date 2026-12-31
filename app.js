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
// ---------- 기분 그림: 직접 그린 평면 얼굴 (일기에는 이모지로 저장하고, 보여줄 때만 그림으로 바꿈) ----------
const MOOD_KINDS = [['color', '색 평면'], ['yellow', '노란 평면'], ['line', '선 그림'], ['emoji', '이모지']];
let moodKind = 'color';
const dotAt = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
const both = (l, r) => l + r, two = (y, r) => dotAt(17, y, r) + dotAt(31, y, r);
const heartAt = (x, y) => `M${x} ${y}l-4.6-4.6a2.9 2.9 0 0 1 4.6-3.4 2.9 2.9 0 0 1 4.6 3.4z`;
const starAt = x => `M${x} 15.5l1.8 3.7 4 .6-2.9 2.8.7 4-3.6-1.9-3.6 1.9.7-4-2.9-2.8 4-.6z`;
// 조각: [선(s)이나 면(f), 색, 모양]. 색 i=먹색 h=빨강 t=눈물 w=흰색 c=볼
const P = {
  eyes: ['f', 'i', two(21, 2.6)], low: ['f', 'i', two(23, 2.4)],
  up: ['s', 'i', 'M13 22q4-5 8 0M27 22q4-5 8 0'], shut: ['s', 'i', 'M13 21q4 4 8 0M27 21q4 4 8 0'],
  hearts: ['f', 'h', both(heartAt(17, 26), heartAt(31, 26))], stars: ['f', 'i', both(starAt(17), starAt(31))],
  squeeze: ['s', 'i', 'M13 17l6 4-6 4M35 17l-6 4 6 4'], mad: ['s', 'i', 'M12 16l8 4M36 16l-8 4'], worry: ['s', 'i', 'M13 18l6-2M35 18l-6-2'],
  smile: ['s', 'i', 'M16 29q8 8 16 0'], tiny: ['s', 'i', 'M20 31q4 3 8 0'], flat: ['s', 'i', 'M17 32h14'], frown: ['s', 'i', 'M17 34q7-6 14 0'],
  big: ['f', 'i', 'M15 28h18q-1 10-9 10t-9-10z'], oh: ['f', 'i', 'M24 28.6c5 0 5 8.8 0 8.8s-5-8.8 0-8.8z'], nap: ['f', 'i', dotAt(24, 32, 2.4)],
  yawn: ['f', 'i', 'M24 27c7.4 0 7.4 12 0 12s-7.4-12 0-12z'], wave: ['s', 'i', 'M16 33q2-3 4 0t4 0 4 0 4 0'],
  blush: ['f', 'c', both(dotAt(11.5, 28, 3), dotAt(36.5, 28, 3))], tear: ['f', 't', 'M34 26q5 6 0 8-5-2 0-8z'], sweat: ['f', 't', 'M38 10q5 6 0 8-5-2 0-8z'],
  glint: ['f', 'w', both(dotAt(18.2, 19.6, 1.4), dotAt(32.2, 19.6, 1.4))],
};
const FACES = {
  '😊': ['#ffd97a', P.up, P.smile, P.blush], '🥰': ['#ffc2cf', P.hearts, P.smile], '😐': ['#e3dccd', P.eyes, P.flat], '😢': ['#a9cdec', P.worry, P.low, P.frown, P.tear], '😡': ['#f5a08c', P.mad, P.low, P.frown],
  '🤩': ['#ffcf9e', P.stars, P.big], '😴': ['#c9c3e6', P.shut, P.nap, ['s', 'i', 'M33 7h6l-6 7h6']], '😌': ['#bfe0c2', P.shut, P.smile, P.blush], '😆': ['#ffe48f', P.squeeze, P.big],
  '🥳': ['#f3bfe0', P.up, P.big, ['f', 'h', 'M30 2l15 3-8 12z'], ['f', 'w', dotAt(37.5, 7.5, 1.7)]],
  '😎': ['#a5d8cf', ['f', 'i', 'M10 17h12v4a6 6 0 0 1-12 0zM26 17h12v4a6 6 0 0 1-12 0z'], ['s', 'i', 'M10 17.4h28'], P.smile],
  '🥹': ['#ffdcb4', ['f', 'i', two(21.5, 4.2)], P.glint, P.tiny, ['f', 't', 'M12 27q4 3 9 0-4 5-9 0zM27 27q5 3 9 0-5 5-9 0z']],
  '🙏': ['#f0dcae', P.shut, P.tiny, ['f', 'h', heartAt(37, 43)]],
  '💪': ['#ffbd8a', ['f', 'h', 'M4.6 16Q24 7 43.4 16l-1.5-4.6Q24 3.500 6.100 11.400z'], P.eyes, P.smile],
  '😋': ['#ffd0a0', P.up, P.smile, ['f', 'h', 'M25 32.600q4-.4 6-2.200 1.600 6-2.200 6.600-3.200.2-3.800-4.400z']],
  '🤔': ['#d5dcae', P.eyes, ['s', 'i', 'M27 14q4-3 8 0M12.500 17h7'], ['s', 'i', 'M19 33l9-2']],
  '😰': ['#bcd6e6', P.worry, P.low, P.wave, P.sweat], '😔': ['#a6b9d6', P.worry, ['s', 'i', 'M13 22q4 4 8 0M27 22q4 4 8 0'], P.frown],
  '😤': ['#f0b9a6', P.mad, ['s', 'i', 'M14 24h6M28 24h6'], P.flat, ['s', 'w', 'M13 37q-4 1-6 4M35 37q4 1 6 4']],
  '😳': ['#ffc9bd', ['f', 'w', two(21, 5)], ['f', 'i', two(21, 2.2)], ['s', 'i', 'M21 33h6'], P.blush],
  '😮': ['#b8e0e0', P.eyes, P.oh], '🥱': ['#d9cfbf', P.shut, P.yawn],
  '🤒': ['#c6dfb0', P.worry, P.low, P.flat, ['s', 'h', 'M28 32l10 5']], '🫠': ['#dbd5ee', ['s', 'i', 'M13 19h8M27 19h8'], ['f', 'i', two(21.5, 2)], P.wave],
};
const INKS = {
  color: { i: '#4a4038', h: '#e0566f', t: '#5b9fd6', w: '#ffffff', c: '#e0566f' }, yellow: { i: '#5a4524', h: '#e0566f', t: '#5fa9e0', w: '#ffffff', c: '#e0566f' }, line: { i: '#3c4a56', h: '#e58a9a', t: '#7db4dd', w: '#dfe5e9', c: '#e58a9a' },
};
// 이모지를 고른 방식의 그림으로 (그림이 없는 이모지는 글자 그대로)
function moodPic(face, kind = moodKind) {
  const parts = FACES[face], ink = INKS[kind];
  if (!parts || !ink) return document.createTextNode(face);
  const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 48 48');
  svg.setAttribute('class', 'moodpic');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', MOOD_NAMES[face]);
  const add = (d, fill, stroke, width, see = 1) => {
    const p = document.createElementNS(ns, 'path');
    for (const [k, v] of [['d', d], ['fill', fill || 'none'], ['stroke', stroke || 'none'], ['stroke-width', width || 0], ['stroke-linecap', 'round'], ['stroke-linejoin', 'round'], ['opacity', see]]) p.setAttribute(k, v);
    svg.append(p);
  };
  if (kind === 'line') add(dotAt(24, 24, 21), '#ffffff', ink.i, 2.2);
  else add(dotAt(24, 24, 22), kind === 'yellow' ? '#ffd76e' : parts[0]);
  for (const [how, c, d] of parts.slice(1)) add(d, how === 'f' && ink[c], how === 's' && ink[c], 2.4, c === 'c' ? 0.4 : 1);
  return svg;
}
async function applyMoodKind() {
  const v = await get('kv', 'moodpic');
  moodKind = MOOD_KINDS.some(x => x[0] === v) ? v : 'color';
  $('moodKinds').replaceChildren(...MOOD_KINDS.map(([id, name]) => {
    const b = document.createElement('button'), row = document.createElement('span'), t = document.createElement('small');
    row.append(moodPic('😊', id), moodPic('😢', id));
    t.textContent = name;
    b.append(row, t);
    b.className = id === moodKind ? 'on' : '';
    b.setAttribute('aria-pressed', id === moodKind);
    b.onclick = run(async () => { await write(s => s('kv').put(id, 'moodpic')); await loadMoods(); await drawCalendar(); });
    return b;
  }));
}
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
  ['lock', 'cal', 'editor', 'settings', 'search', 'stats', 'gallery', 'trash', 'goals'].forEach(s => $(s).hidden = s !== id && !(s === 'cal' && id === 'editor'));
  $('dim').hidden = id !== 'editor';
  scrollTo(0, 0);
}
// 오류가 나면 알려주고, 처리 중에는 중복 실행을 막음
const run = fn => async e => {
  if (busy) return;
  busy = true;
  try { await fn(e); }
  catch (err) {
    if (!err || err.name === 'QuotaExceededError') say('폰의 저장 공간이 부족해서 마치지 못했어요. 공간을 비우고 다시 해주세요.');
    else say('문제가 생겼어요: ' + (/[가-힣]/.test(err.message) ? err.message : `다시 한 번 해주세요 (${err.name || err.message})`));
  }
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
const SECRETS = ['bg', 'dday', 'trash', 'goal']; // kv 안에서 암호화해 두는 것들

// ---------- 잠금 ----------
const NO_PW = 'no-password'; // 비밀번호를 끄면 누구나 여는 고정 열쇠를 씀
async function init() {
  db = await openDB();
  meta = await get('kv', 'meta');
  await applyTheme();
  if (meta) await applyFont();
  if (meta && meta.open) {
    $('lock').hidden = true;
    key = await makeKey(NO_PW, meta.salt);
    return enter();
  }
  face = meta && await get('kv', 'face') || null;
  $('faceOpen').hidden = !face;
  $('lock').classList.toggle('face', !!face);
  $('lockMsg').textContent = face ? `${FACE}로 열거나 비밀번호를 입력하세요` : meta ? '비밀번호를 입력하세요' : '새 비밀번호를 정하세요 (1자 이상). 잊으면 복구할 수 없어요.';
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
  await loadGoals();
  await dropStray();
  await purgeTrash();
  drawPwMenu();
  await drawCalendar();
  show('cal');
  askKeep();
  setTimeout(() => readAll().catch(() => {}), 1200); // 달력이 뜬 뒤에 미리 풀어둠
  setTimeout(offer, 1500);
  // 지난번에 만든 임시 백업 파일 정리
  if (!backupFile) try { await (await navigator.storage.getDirectory()).removeEntry('backup.tmp'); } catch {}
}

// ---------- 저장 보호: 공간이 부족해도 지우지 말아 달라고 아이폰에 요청 ----------
async function askKeep() {
  let kept = false;
  try { kept = await navigator.storage.persisted() || await navigator.storage.persist(); } catch {}
  $('keep').textContent = kept ? '🛡️ 저장 보호: 켜짐 (폰이 자동으로 지우지 않아요)' : '⚠️ 저장 보호: 꺼짐 (백업을 더 자주 해주세요)';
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
    if (!pw || pw !== $('pw2').value) return say('비밀번호를 1자 이상, 두 칸에 똑같이 넣어주세요');
    return start(pw, false);
  }
  const k = await makeKey(pw, meta.salt);
  try { await openData(meta.check, k); } catch { return say('비밀번호가 맞지 않아요'); }
  key = k;
  await enter();
});
$('noPw').onclick = run(async () => {
  if (await yes('비밀번호가 없으면 이 폰을 만지는 사람은 누구나 일기를 볼 수 있어요. 계속할까요?', '계속')) await start('', true);
});

// ---------- Face ID·지문으로 열기 ----------
// 폰의 패스키가 얼굴을 확인한 뒤에만 내주는 비밀값(PRF)으로 일기 열쇠를 한 번 더 잠가 둠.
// 얼굴 정보는 앱에 오지 않고, 비밀번호 자체도 저장하지 않음
let face = null;
const FACE = /iPhone/.test(navigator.userAgent) ? 'Face ID' : '지문·얼굴';
$('faceOpen').textContent = $('faceName').textContent = `${FACE}로 열기`;
const canFace = () => !!(window.PublicKeyCredential && navigator.credentials);
const rand = n => crypto.getRandomValues(new Uint8Array(n));
async function faceKey(secret) {
  const base = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: enc.encode('diary-face') }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
const secretOf = c => { const p = c && c.getClientExtensionResults().prf; return p && p.results && p.results.first; };
const askFace = (id, salt) => navigator.credentials.get({ publicKey: {
  challenge: rand(32), allowCredentials: [{ type: 'public-key', id, transports: ['internal'] }], userVerification: 'required', timeout: 60000, extensions: { prf: { eval: { first: salt } } },
} });
const faceStopped = e => ['NotAllowedError', 'AbortError'].includes(e && e.name);
$('faceOpen').onclick = run(async () => {
  let secret;
  try { secret = secretOf(await askFace(face.id, face.salt)); }
  catch (e) {
    if (!faceStopped(e)) console.warn(e);
    $('lockMsg').textContent = `${FACE} 확인이 안 됐어요. 다시 누르거나 비밀번호를 입력하세요`;
    return;
  }
  try {
    const raw = await openData(face.box, await faceKey(secret));
    const k = await crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
    await openData(meta.check, k);
    key = k;
  } catch {
    $('lockMsg').textContent = `${FACE}로 열지 못했어요. 비밀번호로 연 다음 설정에서 다시 켜주세요`;
    return;
  }
  await enter();
});
function drawFace() {
  $('faceRow').hidden = !!meta.open || !canFace();
  $('toggleFace').checked = !!face;
  $('faceHint').textContent = face ? '켜짐: 비밀번호로도 계속 열 수 있어요' : '꺼짐';
  $('faceBox').hidden = true;
  $('facePw').value = '';
  $('facePw').hidden = false;
  $('faceAdd').textContent = '확인하고 등록하기';
  pending = null;
}
let pending = null; // 등록은 됐지만 비밀값을 받으려면 한 번 더 확인해야 하는 상태
$('toggleFace').onchange = async () => {
  if (busy) { $('toggleFace').checked = !$('toggleFace').checked; return; }
  if ($('toggleFace').checked) { $('faceBox').hidden = false; $('faceHint').textContent = '현재 비밀번호를 확인하면 켜져요'; return; }
  if (face) await run(async () => { await write(s => s('kv').delete('face')); face = null; })();
  drawFace();
};
async function saveFace(p, secret) {
  const rec = { id: p.id, salt: p.salt, box: await lockData(p.raw, await faceKey(secret)) };
  await write(s => s('kv').put(rec, 'face'));
  face = rec;
  drawFace();
  say(`켰어요. 다음부터 ${FACE}로 열 수 있어요.\n비밀번호는 폰을 바꾸거나 백업을 불러올 때 필요하니 꼭 기억해주세요.`);
}
$('faceAdd').onclick = run(async () => {
  try {
    if (!pending) {
      const base = await crypto.subtle.importKey('raw', enc.encode($('facePw').value), 'PBKDF2', false, ['deriveBits']);
      const raw = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: meta.salt, iterations: 600000, hash: 'SHA-256' }, base, 256);
      try { await openData(meta.check, await crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['decrypt'])); }
      catch { return say('현재 비밀번호가 맞지 않아요'); }
      const salt = rand(32), name = document.title;
      const c = await navigator.credentials.create({ publicKey: {
        challenge: rand(32), rp: { name }, user: { id: rand(16), name, displayName: name },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
        authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'required', requireResidentKey: true, userVerification: 'required' },
        attestation: 'none', timeout: 60000, extensions: { prf: { eval: { first: salt } } },
      } });
      const p = { id: c.rawId, salt, raw }, secret = secretOf(c), prf = c.getClientExtensionResults().prf;
      if (secret) return saveFace(p, secret);
      if (prf && prf.enabled === false) { drawFace(); return say('이 폰이나 브라우저는 아직 이 기능을 지원하지 않아요. 비밀번호로 열어주세요.'); }
      pending = p;
      $('facePw').value = '';
      $('facePw').hidden = true;
      $('faceAdd').textContent = '한 번 더 확인하면 끝나요';
      return;
    }
    const secret = secretOf(await askFace(pending.id, pending.salt));
    if (!secret) { drawFace(); return say('이 폰이나 브라우저는 아직 이 기능을 지원하지 않아요. 비밀번호로 열어주세요.'); }
    await saveFace(pending, secret);
  } catch (e) {
    if (!faceStopped(e)) throw e;
    say(`${FACE} 확인이 취소됐어요. 다시 눌러주세요.`);
  }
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
const longDay = d => `${Number(d.slice(0, 4))}년 ${md(d)}`;
const dow = d => '일월화수목금토'[new Date(d + 'T00:00').getDay()];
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
      if (e.mood) { b.classList.add('mood'); b.dataset.mood = e.mood; mark(b, 'mface', ''); b.lastChild.append(moodPic(e.mood)); }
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
  line.textContent = md(d);
  if (e.mood) line.append(' ', moodPic(e.mood));
  if (holiday(d)) more(holiday(d), 'hol');
  const marks = [...ddays.filter(x => x.date === d).map(x => x.name), ...special(d)];
  if (marks.length) more('❤️ ' + marks.join(', '), 'mark');
  // 태그는 날짜 옆에 보여주고, 글 끝에 달아둔 태그는 본문에서 뺌 (문장 중간의 태그는 그대로)
  tagsOf(e.text).forEach(t => more(t, 'tag'));
  const body = e.text.normalize('NFC').split('\n').map(l => [l, l.replace(/(\s*#[\p{L}\p{N}_]+)+\s*$/u, x => x.match(TAG).every(isTag) ? '' : x)])
    .filter(([l, cut]) => cut.trim() || !l.trim()).map(x => x[1]).join('\n').trim();
  if (body) paintText($('pvText'), body);
  else if (e.text.trim()) $('pvText').textContent = '';
  else $('pvText').textContent = e.media.length ? `사진·영상 ${e.media.length}개` : '여기를 눌러 일기 쓰기';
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
  // 모서리가 둥근 종이
  round(0, 0, W, H, 22);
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
  g.fillStyle = getComputedStyle(card).backgroundColor;
  g.fillRect(0, 0, W, H);
  const clear = v => !v || v === 'transparent' || /,\s*0\)$/.test(v);
  const range = document.createRange();
  const visit = (el, up) => {
    const cs = getComputedStyle(el), see = el === src ? 1 : up * Number(cs.opacity), r = el.getBoundingClientRect(), x = r.left - base.left, y = r.top - base.top;
    if (cs.display === 'none') return;
    g.globalAlpha = see;
    if (el !== src) {
      const oval = cs.borderTopLeftRadius.includes('%');
      const shape = d => { if (oval) { g.beginPath(); g.ellipse(x + r.width / 2, y + r.height / 2, r.width / 2 - d, r.height / 2 - d, 0, 0, 7); } else round(x + d, y + d, r.width - 2 * d, r.height - 2 * d, parseFloat(cs.borderTopLeftRadius) || 0); };
      if (el.tagName === 'IMG') {
        if (!el.naturalWidth) return;
        g.save();
        round(x, y, r.width, r.height, parseFloat(cs.borderTopLeftRadius) || 0); g.clip();
        const side = Math.max(r.width, r.height);
        g.drawImage(el, x + r.width / 2 - side / 2, y + r.height / 2 - side / 2, side, side);
        g.restore();
        return;
      }
      if (el.classList.contains('moodpic')) {
        g.save();
        g.translate(x, y); g.scale(r.width / 48, r.height / 48);
        g.lineCap = g.lineJoin = 'round';
        for (const p of el.children) {
          const v = n => p.getAttribute(n), d = new Path2D(v('d'));
          g.globalAlpha = see * v('opacity');
          if (v('fill') !== 'none') { g.fillStyle = v('fill'); g.fill(d); }
          if (v('stroke') !== 'none') { g.strokeStyle = v('stroke'); g.lineWidth = v('stroke-width'); g.stroke(d); }
        }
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
      if (kid.nodeType === 1) { visit(kid, see); g.globalAlpha = see; continue; }
      if (kid.nodeType !== 3 || !kid.data.trim()) continue;
      range.selectNodeContents(kid);
      const t = range.getBoundingClientRect(), tag = el.classList.contains('dtag') && r.width < range.getBoundingClientRect().width;
      g.save();
      if (tag) { g.beginPath(); g.rect(x + 3, y, r.width - 6, r.height); g.clip(); }
      g.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      g.fillStyle = cs.color;
      const m = g.measureText(kid.data), up = m.fontBoundingBoxAscent || parseFloat(cs.fontSize) * 0.88, down = m.fontBoundingBoxDescent || parseFloat(cs.fontSize) * 0.24;
      const left = Math.max(t.left - base.left, tag ? x + 3 : -1e4), at = t.top - base.top + (t.height - up - down) / 2 + up;
      g.fillText(kid.data.trim(), left, at);
      if (cs.textDecorationLine.includes('underline')) g.fillRect(left, at + 4, m.width, 2);
      if (el.parentElement && el.parentElement.tagName === 'H2') { // 월 이름 옆 꺾쇠
        g.translate(t.right - base.left + 11.5, at - 7.5); g.rotate(Math.PI / 4);
        g.globalAlpha = 0.6 * see; g.strokeStyle = cs.color; g.lineWidth = 2;
        g.beginPath(); g.moveTo(2.5, -3.5); g.lineTo(2.5, 2.5); g.lineTo(-3.5, 2.5); g.stroke();
      }
      g.restore();
    }
  };
  visit(src, 1);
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
  vec2 q = abs(p - size * 0.5) - size * 0.5 + 22.0;
  float inside = 1.0 - smoothstep(-0.5, 0.5, length(max(q, 0.0)) - 22.0);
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
    const b = document.createElement('button'), clip = m.type.startsWith('video');
    b.setAttribute('aria-label', `${clip ? '영상' : '사진'} ${i + 1} 크게 보기`);
    if (clip) { b.className = 'clip'; b.textContent = '▶ 영상'; }
    else if (m.blob) {
      const img = document.createElement('img');
      img.src = URL.createObjectURL(m.blob);
      img.alt = '';
      urls.push(img.src);
      b.append(img);
    } else { b.className = 'lost'; b.textContent = '사진을 열지 못했어요'; }
    b.onclick = () => { document.activeElement.blur(); openViewer(media.map(({ id, type, blob }) => ({ id, type, blob })), i, dropMedia); };
    $('media').append(b);
  });
}
// 크게 보는 화면에서 '삭제'를 눌렀을 때
async function dropMedia(id) {
  const it = media.find(m => m.id === id);
  if (!await yes(`이 ${it && it.type.startsWith('video') ? '영상을' : '사진을'} 삭제할까요?`, '삭제', true)) return false;
  media = media.filter(m => m.id !== id);
  changed();
  drawMedia();
  return true;
}
const loadMedia = async m => new Blob([await openData(await get('media', mk(m.id)))], { type: m.type });
// 누른 자리에서 커지며 열리고, 그 자리로 작아지며 닫힘
let popFrom = null, backTo = null; // backTo: 일기를 닫으면 돌아갈 화면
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
  backTo = null;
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
  drawGoalToday();
  $('dateTitle').textContent = `${longDay(d)} (${dow(d)})`;
  $('text').value = e.text;
  resetUndo(e.text);
  drawMedia();
  show('editor');
  fitLines();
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
  b.append(moodPic(face), name);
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
  await applyMoodKind();
  const v = await get('kv', 'moods');
  MOODS = v && v.length ? v : [...FIRST_MOODS];
  const set = list => run(async () => {
    if (!list.length) return say('기분은 하나 이상 있어야 해요');
    if (list.length > 15) return say('기분은 15개까지 넣을 수 있어요');
    await write(s => s('kv').put(list, 'moods'));
    await loadMoods();
  });
  $('moodNow').replaceChildren(...MOODS.map(f => moodButton(f, set(MOODS.filter(x => x !== f)))));
  $('moodMore').replaceChildren(...Object.keys(MOOD_NAMES).filter(f => !MOODS.includes(f)).map(f => moodButton(f, set([...MOODS, f]))));
  $('moodReset').onclick = set([...FIRST_MOODS]);
  $('moodAdd').onclick = () => {
    const t = $('moodOwn').value.trim();
    const face = window.Intl && Intl.Segmenter ? [...new Intl.Segmenter().segment(t)].map(x => x.segment)[0] : [...t][0];
    if (!face || !/\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(face)) return say('이모지를 하나 넣어주세요');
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
    if (f.type.startsWith('video') && f.size > 100 * 1024 * 1024) { await say(f.name + '\n영상은 100MB 이하만 첨부할 수 있어요'); continue; }
    const blob = await get('kv', 'orig') ? f : await shrink(f);
    const thumb = blob.type.startsWith('image') ? await makeThumb(blob) : '';
    media.push({ id: crypto.randomUUID(), type: blob.type, blob, fresh: true, ...(thumb && { thumb }) });
    changed();
  }
  if (!dirty) $('status').textContent = ''; // 너무 큰 영상만 골랐을 때 '처리 중'이 남지 않게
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
  const to = backTo;
  backTo = null;
  if (to) { all = await readAll(); allTags = countTags(all); drawResults(); }
  show(to ? to.id : 'cal');
  if (to) scrollTo(0, to.y);
  [$('editor'), $('dim')].forEach(x => x.getAnimations && x.getAnimations().forEach(m => m.cancel()));
  media = []; drawMedia(); $('text').value = '';
}
$('save').onclick = run(async () => { await save(); await closeEditor(); });
$('del').onclick = run(async () => {
  if (!await yes('이날 일기를 휴지통으로 옮길까요?\n사진과 영상도 함께 옮겨지고, 30일 동안 되살릴 수 있어요.', '휴지통으로 옮기기', true)) return;
  await save(); // 방금 쓴 글까지 저장한 다음 휴지통으로 옮김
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
  $('cal').classList.toggle('photo', !preset && !!buf);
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
$('remind').onclick = () => { $('openSet').click(); $('sec3').scrollIntoView(); };

// ---------- 글자색 ----------
const sysDark = matchMedia('(prefers-color-scheme: dark)');
const isDark = () => document.documentElement.dataset.theme === 'dark';
async function applyTheme() {
  const t = await get('kv', 'theme') || 'light';
  document.documentElement.dataset.theme = t === 'dark' || (t === 'auto' && sysDark.matches) ? 'dark' : 'light';
  $('theme').value = t;
  await applyInk();
  await applyAccent();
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
  tint([r, g, b], root);
}
// 고른 색 하나에서 상자, 줄, 테두리, 글씨 링크 색을 모두 만들어 앱 전체가 한 계열이 되게 함
function tint(rgb, root) {
  const [r, g, b] = rgb.map(v => v / 255), hi = Math.max(r, g, b), lo = Math.min(r, g, b), d = hi - lo, L = (hi + lo) / 2;
  const h = !d ? 0 : 60 * (hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4);
  const s = d ? d / (1 - Math.abs(2 * L - 1)) : 0;
  const mix = (sat, l) => [0, 8, 4].map(n => { const k = (n + h / 30) % 12, a = sat * Math.min(l, 1 - l); return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); });
  const lum = c => c.map(v => v / 255).map(v => v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((t, v, i) => t + v * [.2126, .7152, .0722][i], 0);
  const gap = (a, z) => { const [x, y] = [lum(a), lum(z)].sort((m, n) => n - m); return (x + .05) / (y + .05); };
  // 바탕과 충분히 차이 날 때까지 진하게(밝게) 해서 글씨가 늘 읽히게 함
  const read = (sat, l, step, on, min) => { let c = mix(sat, l); while (gap(c, on) < min && l > .05 && l < .95) c = mix(sat, l += step); return c; };
  const dark = isDark(), put = (k, c, a) => root.setProperty(k, a ? `rgba(${c},${a})` : `rgb(${c})`), S = max => Math.min(s, max);
  const soft = dark ? mix(S(.08), .225) : mix(S(.38), .95), night = mix(S(.18), .225);
  put('--soft', soft);
  put('--bd', dark ? mix(S(.09), .3) : mix(S(.32), .875));
  put('--line', dark ? mix(S(.3), .7) : mix(S(.34), .57), dark ? .2 : .28);
  put('--line2', dark ? mix(S(.3), .7) : mix(S(.34), .57), .17);
  put('--mu', dark ? read(S(.18), .69, .02, soft, 5) : read(S(.14), .41, -.02, soft, 4.8));
  put('--pale', read(S(.65), .76, .02, night, 6));
  put('--link', dark ? read(S(.65), .76, .02, soft, 6) : read(S(.54), .36, -.02, soft, 5.5));
  for (const [k, l, x] of [['--sf', .175, .08], ['--sh', .118, .09]]) {
    if (!dark) root.removeProperty(k); else root.setProperty(k, k === '--sh' ? mix(S(x), l).join() : `rgb(${mix(S(x), l)})`);
  }
}
$('accent').onchange = run(async () => { const c = $('accent').value; await write(s => s('kv').put(c, 'accent')); await applyAccent(); });
$('accentClear').onclick = run(async () => { await write(s => s('kv').delete('accent')); await applyAccent(); });

// ---------- 글꼴, 글자 크기 ----------
// [이름표, 이름, 그림 너비, 그 글씨체로 쓴 이름의 선 그림]
const FONTS = [
  ['dodum', '고운돋움', 76, 'M1.4 18Q1.2 18 1.1 17.9Q1 17.9 1 17.8Q0.9 17.5 0.8 17.3Q0.8 17.1 0.7 16.7Q0.7 16.7 0.7 16.6Q0.8 16.6 0.9 16.6Q1.3 16.6 2 16.7Q2.7 16.7 3.9 16.7Q5 16.7 6.9 16.7V12.9Q6.9 12.1 6.8 11.5Q6.8 10.9 6.7 10.7Q6.6 10.5 6.8 10.5H8Q8.1 10.5 8.1 10.7Q8.1 10.7 8.1 10.7Q8.1 11.2 8.1 11.7Q8.1 12.2 8.1 12.7L8 16.7Q9.3 16.7 10.7 16.6Q12 16.6 13.2 16.5Q14.4 16.5 15.4 16.4Q16.3 16.3 16.8 16.2Q17 16.2 17.1 16.2Q17.2 16.3 17.2 16.4L17.3 17.4Q17.3 17.5 17.2 17.5Q17.2 17.6 16.9 17.6Q16.2 17.6 15.3 17.6Q14.4 17.6 13.4 17.6Q10.9 17.6 8.6 17.6Q6.2 17.7 4.4 17.8Q2.5 17.9 1.4 18ZM12.1 13.6Q12.1 13.6 12 13.6Q12 13.5 12 13.4Q12.1 13 12.3 12.2Q12.4 11.5 12.5 10.6Q12.7 9.8 12.8 8.9Q12.9 8 13 7.3Q13.1 6.5 13.1 6.1Q13.1 6.1 13.1 6Q13.1 5.9 13.1 5.9Q13.1 5.9 12.9 5.9Q12.6 5.9 11.9 5.9Q11.3 5.9 10.5 5.9Q9.7 6 8.9 6Q8.1 6 7.5 6.1Q6.9 6.1 6.5 6.1Q6 6.2 5.3 6.2Q4.6 6.3 4.1 6.3Q3.9 6.4 3.8 6.3Q3.7 6.2 3.7 6.1Q3.7 6.1 3.7 6.1Q3.6 5.8 3.6 5.7Q3.5 5.5 3.4 5.2Q3.4 5.2 3.5 5.1Q3.5 5 3.6 5.1Q4.2 5.1 5.1 5.1Q6.1 5.1 7.3 5.1Q8.5 5.1 9.6 5Q10.8 4.9 11.7 4.9Q12.6 4.8 13.1 4.7Q13.2 4.6 13.4 4.7L14.5 4.9Q14.7 5 14.7 5.1Q14.6 5.3 14.6 5.7Q14.5 6.1 14.4 6.5Q14.4 6.9 14.3 7.1Q14.2 7.8 14.1 8.6Q14 9.4 13.8 10.3Q13.7 11.1 13.5 11.8Q13.4 12.5 13.3 13Q13.2 13.3 13.1 13.4Q13 13.5 12.9 13.5Q12.7 13.6 12.5 13.6Q12.3 13.6 12.1 13.6ZM27.8 10.4Q26.5 10.5 25.5 10.1Q24.4 9.6 23.8 8.8Q23.2 8 23.2 6.9Q23.2 5.9 23.8 5.1Q24.4 4.3 25.5 3.8Q26.5 3.3 27.8 3.3Q29.1 3.3 30.2 3.6Q31.2 4 31.8 4.8Q32.4 5.6 32.4 6.8Q32.4 7.8 31.8 8.7Q31.2 9.5 30.1 9.9Q29.1 10.4 27.8 10.4ZM27.8 9.4Q29.3 9.4 30.2 8.7Q31.1 8 31.1 6.7Q31.2 5.8 30.7 5.3Q30.3 4.7 29.5 4.5Q28.8 4.2 27.8 4.2Q26.9 4.3 26.1 4.6Q25.3 4.9 24.9 5.5Q24.4 6.1 24.4 6.9Q24.4 8.2 25.4 8.8Q26.3 9.5 27.8 9.4ZM27.7 17.6Q27.6 17.6 27.6 17.5V13.4Q27.1 13.4 26.6 13.4Q26.2 13.4 25.8 13.5Q23.8 13.5 22.2 13.6Q20.6 13.7 19.7 13.8Q19.5 13.8 19.4 13.7Q19.3 13.7 19.3 13.6Q19.2 13.3 19.1 13.1Q19.1 12.9 19 12.6Q19 12.5 19 12.4Q19.1 12.4 19.2 12.4Q19.9 12.5 21.2 12.6Q22.6 12.6 24.1 12.6Q25.4 12.6 26.7 12.6Q28.1 12.5 29.5 12.5Q30.9 12.4 32.1 12.4Q33.3 12.3 34.3 12.2Q35.2 12.1 35.7 12Q35.9 12 36 12.1Q36.1 12.1 36.1 12.2L36.2 13.1Q36.2 13.4 35.8 13.4Q35.2 13.3 34.2 13.3Q33.1 13.3 31.9 13.3Q31.1 13.3 30.4 13.3Q29.6 13.4 28.9 13.4V17.3Q28.9 17.5 28.7 17.5ZM24.6 21Q23.9 21 23.5 20.5Q23.2 19.9 23.2 19.1V17.8Q23.2 17.1 23.1 16.7Q23 16.2 23 16Q22.9 15.8 23.1 15.8Q23.2 15.8 23.5 15.8Q23.8 15.8 24.1 15.8Q24.3 15.9 24.4 15.9Q24.5 15.9 24.5 16.1Q24.4 16.5 24.4 16.9Q24.4 17.2 24.4 17.7V19Q24.4 19.6 24.6 19.8Q24.7 19.9 25.1 20Q25.6 20 26.5 20Q27.3 20 28.3 20Q29.2 20 30 19.9Q30.8 19.9 31.7 19.8Q32.6 19.7 33.1 19.6Q33.3 19.6 33.3 19.6Q33.4 19.7 33.4 19.8L33.6 20.7Q33.6 20.9 33.3 20.9Q31.3 20.9 29.1 20.9Q26.9 21 24.6 21ZM38.9 13.7Q38.7 13.7 38.6 13.6Q38.5 13.6 38.5 13.5Q38.4 13.2 38.3 13Q38.3 12.8 38.2 12.5Q38.2 12.4 38.2 12.4Q38.3 12.3 38.4 12.3Q39.1 12.4 40.4 12.4Q41.8 12.5 43.3 12.5Q44.1 12.5 44.9 12.5Q45.6 12.5 46.4 12.4L46.4 9.5Q45.6 9.5 44.8 9.6Q44 9.6 43.1 9.6Q42.4 9.6 42.1 9.2Q41.8 8.8 41.8 7.9V5.7Q41.8 5 41.7 4.6Q41.6 4.2 41.5 4Q41.5 3.9 41.5 3.8Q41.6 3.7 41.7 3.7Q41.8 3.7 42.2 3.7Q42.5 3.7 42.9 3.8Q43.9 3.8 45.4 3.7Q46.9 3.7 48.4 3.6Q49.5 3.6 50.2 3.5Q50.9 3.5 51.4 3.4Q51.5 3.4 51.6 3.4Q51.6 3.4 51.7 3.5Q51.7 3.9 51.7 4.1Q51.8 4.3 51.8 4.4Q51.8 4.6 51.5 4.6Q51 4.6 50.4 4.6Q49.9 4.6 49.3 4.6L43.1 4.8V7.6Q43.1 8.2 43.2 8.3Q43.3 8.5 43.6 8.6Q44.3 8.6 45.2 8.6Q46.1 8.6 46.9 8.6Q47.8 8.5 48.3 8.5Q50.5 8.4 51.6 8.2Q51.8 8.1 51.8 8.2Q51.9 8.2 51.9 8.3Q52 8.6 52 8.8Q52 9 52 9.3Q52 9.4 51.9 9.4Q51.9 9.5 51.6 9.5Q50.6 9.5 49.6 9.5Q48.7 9.5 47.7 9.5L47.6 12.4Q49.2 12.4 50.6 12.3Q52.1 12.2 53.2 12.1Q54.4 12 54.9 11.9Q55.1 11.9 55.2 12Q55.3 12 55.3 12.1L55.4 13Q55.4 13.3 55 13.3Q54.4 13.2 53.4 13.2Q52.3 13.2 51.1 13.2Q50 13.2 48.9 13.3Q47.7 13.3 46.8 13.3Q45.8 13.3 45 13.4Q43 13.4 41.4 13.5Q39.8 13.6 38.9 13.7ZM43.3 21.2Q42.6 21.2 42.3 20.8Q42.1 20.3 42.1 19.6V17.5Q42.1 16.8 42 16.4Q41.9 15.9 41.8 15.7Q41.8 15.6 41.8 15.5Q41.9 15.4 42 15.4Q42.1 15.4 42.4 15.5Q42.7 15.5 43.1 15.5Q43.9 15.5 45 15.5Q46 15.5 47.2 15.5Q48.4 15.5 49.5 15.4Q50.6 15.3 51.4 15.2Q51.5 15.2 51.6 15.2Q51.7 15.2 51.7 15.3Q51.7 15.7 51.7 15.9Q51.8 16.1 51.8 16.2Q51.8 16.3 51.7 16.4Q51.7 16.4 51.5 16.4H49.3Q48.9 16.4 48.2 16.4Q47.5 16.4 46.6 16.4Q45.7 16.4 44.8 16.5Q44 16.5 43.4 16.5V19.6Q43.4 19.9 43.5 20Q43.6 20.1 43.8 20.1Q44.4 20.2 45.3 20.2Q46.2 20.2 47.2 20.2Q48.1 20.1 48.9 20.1Q49.8 20.1 50.5 20Q51.3 19.9 51.8 19.8Q52 19.7 52.1 19.8Q52.1 19.9 52.1 20L52.3 20.9Q52.3 21.1 52 21.1Q50 21.1 47.8 21.1Q45.6 21.2 43.3 21.2ZM61.8 21.2Q61.7 21.2 61.7 21.2Q61.6 21.2 61.6 21.1Q61.6 21 61.6 20.9Q61.6 20.6 61.6 19.9Q61.6 19.1 61.6 17.5Q61.5 17 61.4 16.4Q61.3 15.9 61.2 15.7Q61.2 15.6 61.2 15.5Q61.3 15.5 61.4 15.5L62.7 15.5Q63.2 15.5 64 15.5Q64.8 15.5 65.6 15.5L65.6 12.8Q65.2 12.8 64.9 12.8Q64.5 12.8 64.2 12.9Q62.2 12.9 60.6 13Q59 13.1 58.1 13.2Q57.9 13.2 57.8 13.1Q57.7 13.1 57.7 13Q57.6 12.7 57.5 12.5Q57.5 12.3 57.4 12Q57.4 11.9 57.4 11.8Q57.5 11.8 57.6 11.8Q58.3 11.9 59.6 11.9Q61 12 62.5 12Q63.8 12 65.1 11.9Q66.5 11.9 67.9 11.9Q69.3 11.8 70.5 11.8Q71.7 11.7 72.7 11.6Q73.6 11.5 74.1 11.4Q74.3 11.4 74.4 11.5Q74.5 11.5 74.5 11.6L74.6 12.5Q74.6 12.8 74.2 12.8Q73.6 12.7 72.6 12.7Q71.5 12.7 70.3 12.7L66.9 12.8V14.6Q66.9 15.1 66.8 15.5Q67.8 15.5 68.5 15.4Q69.3 15.4 69.6 15.3Q69.7 15.3 69.7 15.3Q69.8 15.3 69.9 15.3L71 15.4Q71.1 15.5 71.1 15.7Q71.1 15.9 71.1 16.3Q71 16.8 71 17.1Q71 17.5 71 17.7L70.9 20.8Q70.9 21.1 70.6 21.1Q70 21.1 69.2 21.1Q68.3 21.1 67.3 21.1Q66.3 21.1 65.4 21.1Q64.4 21.1 63.7 21.1Q63 21.1 62.7 21.1ZM66 10.1Q64.8 10.1 63.8 9.7Q62.7 9.3 62.1 8.6Q61.5 7.8 61.5 6.7Q61.5 5.7 62.1 4.9Q62.7 4.1 63.8 3.7Q64.8 3.2 66.1 3.2Q67.4 3.2 68.4 3.5Q69.4 3.9 70 4.7Q70.6 5.4 70.6 6.5Q70.6 7.6 70 8.4Q69.4 9.2 68.4 9.6Q67.4 10 66 10.1ZM66.1 9.1Q67.5 9.1 68.4 8.4Q69.3 7.7 69.3 6.5Q69.4 5.3 68.4 4.7Q67.5 4.1 66 4.1Q64.6 4.2 63.7 4.8Q62.7 5.5 62.7 6.7Q62.7 7.9 63.7 8.5Q64.6 9.1 66.1 9.1ZM62.8 20Q63.1 20.1 63.8 20.1Q64.5 20.1 65.4 20.1Q66.2 20.1 67.1 20Q68 20 68.7 20Q69.4 20 69.7 19.9L69.8 16.6Q69.8 16.4 69.7 16.4Q69.7 16.4 69.6 16.4L62.8 16.5Z'],
  ['batang', '고운바탕', 74, 'M2.3 17.9Q1.9 18 1.8 18Q1.7 18 1.5 17.8Q1.4 17.7 1.2 17.6Q1 17.4 0.8 17.2Q0.7 17 0.6 17Q0.6 16.9 0.7 16.7Q0.8 16.5 1 16.5Q1.6 16.7 2.4 16.8Q3.2 16.8 4.2 16.8H7L7 13.6Q7 13.1 6.9 12.7Q6.9 12.3 6.7 11.9Q6.6 11.5 6.2 11.3Q6 11.1 6.1 10.9Q6.3 10.6 6.7 10.7Q7 10.8 7.3 11Q7.6 11.1 7.9 11.3Q8.2 11.6 8.2 11.7Q8 12.2 8 13.1L7.9 16.8Q10.2 16.7 12.5 16.7Q13.8 16.6 14.9 16.5Q16 16.3 16.4 16.2Q16.7 16.1 16.8 16.2Q16.9 16.2 17 16.4Q17.1 16.5 17.3 16.8Q17.4 17 17.4 17.2Q17.4 17.3 17.3 17.4Q17.1 17.5 17 17.5Q16.1 17.5 15 17.5Q13.8 17.4 12.9 17.4Q11.7 17.5 10.3 17.5Q8.9 17.5 7.5 17.5Q6.2 17.6 5.1 17.6Q4.2 17.7 3.5 17.7Q2.9 17.8 2.3 17.9ZM12.2 13.8Q11.9 13.8 12 13.2Q12.1 12.9 12.2 12.3Q12.3 11.7 12.4 10.8Q12.6 10 12.7 9.1Q12.8 8.2 12.9 7.4Q13 6.6 13 6Q13.1 5.9 13 5.8Q12.9 5.8 12.8 5.8Q12.8 5.8 12.8 5.8Q12.6 5.8 12 5.8Q11.4 5.9 10.7 5.9Q10 6 9.4 6Q8.8 6 8.5 6Q8 6.1 7.3 6.1Q6.6 6.1 6 6.2Q5.4 6.3 5 6.3Q4.6 6.4 4.4 6.4Q4.2 6.3 4.1 6.2Q3.9 6 3.7 5.8Q3.5 5.7 3.4 5.6Q3.4 5.5 3.5 5.3Q3.6 5.1 3.7 5.2Q4.1 5.3 4.7 5.3Q5.2 5.3 5.9 5.3Q6.6 5.4 7.2 5.3Q7.9 5.3 8.3 5.3Q8.8 5.3 9.4 5.2Q10.1 5.2 10.8 5.1Q11.6 5.1 12.2 5Q12.7 4.9 13 4.8Q13.2 4.7 13.3 4.8L14.6 5.2Q14.6 5.3 14.7 5.3Q14.7 5.4 14.7 5.6Q14.6 5.7 14.5 6.2Q14.3 6.6 14.2 7.1Q14.1 7.5 14.1 7.7Q14 8.1 13.9 8.8Q13.8 9.5 13.6 10.3Q13.5 11 13.4 11.7Q13.2 12.3 13.1 12.6Q12.8 13.8 12.2 13.8ZM27.8 10.5Q26.6 10.5 25.5 10.1Q24.5 9.7 23.9 8.9Q23.3 8.1 23.3 7Q23.3 6 23.9 5.2Q24.5 4.4 25.5 3.9Q26.6 3.4 27.8 3.4Q29 3.4 30 3.8Q31.1 4.2 31.7 5Q32.3 5.8 32.3 6.9Q32.3 7.9 31.7 8.7Q31 9.5 30 10Q29 10.5 27.8 10.5ZM27.8 9.7Q29.2 9.6 30.1 8.9Q31 8.1 31.1 6.9Q31.1 6 30.7 5.4Q30.2 4.8 29.5 4.5Q28.7 4.3 27.8 4.3Q26.8 4.3 26.1 4.6Q25.3 5 24.9 5.6Q24.5 6.2 24.5 7Q24.5 7.9 24.9 8.5Q25.4 9.1 26.1 9.4Q26.9 9.7 27.8 9.7ZM28.3 18.1Q28 18.2 27.9 17.9Q27.9 17.7 27.8 17.3Q27.8 17 27.8 16.6Q27.8 16.1 27.8 15.9V13.3Q26.6 13.3 25.5 13.4Q24.4 13.4 23.6 13.5Q22.7 13.5 21.9 13.6Q21.2 13.7 20.6 13.8Q20.2 13.9 20.1 13.8Q20 13.8 19.8 13.7Q19.7 13.6 19.5 13.4Q19.3 13.3 19.1 13.1Q18.9 12.9 18.9 12.8Q18.9 12.7 19 12.6Q19.1 12.4 19.2 12.4Q19.9 12.6 20.8 12.6Q21.7 12.7 22.7 12.7Q24.7 12.7 27 12.6Q29.2 12.6 31.5 12.5Q32.8 12.4 33.8 12.3Q34.9 12.2 35.4 12Q35.6 12 35.8 12Q35.9 12.1 36 12.2Q36.1 12.4 36.2 12.6Q36.3 12.8 36.3 13Q36.3 13.1 36.2 13.2Q36 13.3 36 13.3Q35.2 13.2 34.3 13.2Q33.4 13.2 32.6 13.2Q32.4 13.2 32.2 13.2Q32 13.2 31.8 13.2Q31.2 13.2 30.4 13.2Q29.7 13.3 28.9 13.3V16.2Q28.9 16.4 28.9 16.9Q28.8 17.3 28.7 17.7Q28.6 18 28.3 18.1ZM25.4 21.1Q23.4 21.1 23.4 19.3V18.2Q23.4 17.6 23.3 17.2Q23.1 16.8 22.7 16.6Q22.6 16.6 22.5 16.5Q22.5 16.3 22.5 16.2Q22.7 15.9 23 15.9Q23.3 16 23.7 16.1Q24.2 16.3 24.5 16.4Q24.7 16.6 24.7 16.8Q24.6 16.9 24.6 17.3Q24.6 17.6 24.6 18V19.2Q24.6 19.9 24.8 20Q25.1 20.2 25.5 20.3Q25.7 20.3 26.2 20.3Q26.8 20.3 27.4 20.3Q28.1 20.2 28.7 20.2Q29.3 20.2 29.7 20.2Q30.7 20.1 31.6 20Q32.4 19.8 32.7 19.7Q33.2 19.6 33.3 19.9Q33.4 20 33.6 20.2Q33.7 20.5 33.7 20.6Q33.7 20.7 33.6 20.9Q33.4 21 33.3 21Q32.6 21 32.1 21Q31.5 20.9 30.9 21Q30.3 21 29.4 21Q28.4 21 27.4 21.1Q26.4 21.1 25.4 21.1ZM39.9 15.3Q39.7 15.3 39.6 15.2Q39.5 15 39.5 14.5L39.4 8.6Q39.4 7.9 39.3 7.3Q39.2 6.7 38.5 6.3Q38.3 6.2 38.5 5.9Q38.7 5.6 39 5.7Q39.3 5.7 39.7 6Q40.1 6.2 40.4 6.4Q40.7 6.7 40.6 6.8Q40.6 7.1 40.6 7.7Q40.6 8.2 40.6 8.6V8.9Q40.9 8.9 41.6 8.9Q42.2 8.9 43 8.9Q43.8 8.9 44.5 8.8Q45.2 8.8 45.7 8.7V7.6Q45.7 7.2 45.7 6.8Q45.6 6.3 45.6 6Q45.5 5.7 45.3 5.6Q45.1 5.4 44.8 5.2Q44.7 5.1 44.8 4.9Q45 4.5 45.3 4.6Q45.6 4.6 46.1 4.9Q46.5 5.1 46.8 5.3Q47 5.5 47 5.7Q46.9 6 46.9 6.5Q46.9 7.1 46.9 7.5V13.2Q46.9 13.7 46.7 14.3Q46.6 14.9 46.2 15Q46 15.1 45.9 15Q45.7 14.9 45.7 14.8Q45.7 14.8 45.7 14.6Q45.7 14.5 45.7 14.4Q45.4 14.4 44.8 14.4Q44.2 14.4 43.5 14.4Q42.7 14.4 41.9 14.4Q41.2 14.4 40.6 14.4Q40.5 14.8 40.3 15Q40.1 15.3 39.9 15.3ZM50.7 20.4Q50.5 20.4 50.5 20.2Q50.4 20.1 50.4 19.6Q50.4 19.2 50.4 18.7Q50.3 18.2 50.3 17.8V5.6Q50.3 4.9 50.3 4.6Q50.2 4.3 50 4Q49.8 3.8 49.3 3.5Q49.1 3.4 49.1 3.3Q49.1 3.2 49.3 3.1Q49.4 2.9 49.6 2.9Q49.8 2.9 50.2 3Q50.5 3.1 50.9 3.3Q51.2 3.4 51.4 3.6Q51.6 3.7 51.6 4Q51.5 4.4 51.5 4.7Q51.5 5.1 51.5 5.6V11Q52.5 11 53.4 10.9Q54.2 10.7 54.5 10.6Q54.7 10.5 54.8 10.6Q54.9 10.6 55 10.8Q55.1 10.9 55.2 11.2Q55.3 11.5 55.3 11.6Q55.3 11.7 55.2 11.8Q55 11.9 55 11.9Q54.2 11.8 53.5 11.8Q52.7 11.8 51.9 11.8Q51.8 11.8 51.7 11.8Q51.6 11.8 51.5 11.8V17.8Q51.5 18.1 51.5 18.6Q51.4 19 51.3 19.4Q51.3 19.9 51.1 20.1Q51 20.4 50.7 20.4ZM40.6 13.6Q41 13.6 41.7 13.6Q42.3 13.6 43.1 13.6Q43.8 13.6 44.5 13.6Q45.2 13.5 45.7 13.5V9.6Q45.2 9.6 44.5 9.7Q43.8 9.7 43 9.7Q42.2 9.7 41.6 9.7Q40.9 9.7 40.6 9.7ZM65.8 21.6Q64.6 21.6 63.7 21.2Q62.7 20.8 62.2 20Q61.7 19.3 61.7 18.3Q61.7 17.3 62.3 16.6Q62.8 15.8 63.8 15.3Q64.7 14.9 65.8 14.9Q67 14.9 67.9 15.3Q68.8 15.7 69.4 16.4Q69.9 17.1 69.9 18.2Q69.9 19.2 69.3 20Q68.8 20.8 67.8 21.2Q66.9 21.6 65.8 21.6ZM59.1 13.5Q58.7 13.5 58.4 13.1Q58.2 12.7 58.2 12.1V7.3Q58.2 6.6 58 6.2Q57.8 5.8 57.2 5.5Q57 5.4 57.1 5.2Q57.3 4.8 57.7 4.9Q57.9 4.9 58.2 5Q58.6 5.1 58.9 5.2Q59.4 5.2 60.2 5.2Q61 5.2 61.9 5.1Q62.7 5.1 63.5 5Q64.2 4.8 64.6 4.7Q64.8 4.6 64.9 4.7Q65 4.7 65.1 4.8Q65.2 4.9 65.3 5.2Q65.5 5.4 65.5 5.5Q65.5 5.6 65.3 5.8Q65.2 5.9 65.1 5.9Q64.5 5.8 63.5 5.8Q62.4 5.9 61.3 5.9Q60.2 5.9 59.3 6V8.6Q59.9 8.6 60.7 8.6Q61.6 8.6 62.2 8.5Q63.1 8.5 63.6 8.4Q64.1 8.3 64.3 8.2Q64.5 8.2 64.6 8.2Q64.7 8.2 64.8 8.3Q64.8 8.3 64.8 8.3Q64.8 8.3 65 8.6Q65.2 8.8 65.2 8.9Q65.2 9 65.1 9.1Q64.9 9.3 64.9 9.3Q64.4 9.2 64.1 9.2Q63.7 9.2 63.4 9.2Q63 9.2 62.4 9.3H62.3Q61.5 9.3 60.7 9.3Q60 9.4 59.3 9.4V11.9Q59.3 12.2 59.4 12.3Q59.5 12.4 59.9 12.4Q61.5 12.4 63 12.1Q64.5 11.9 65.7 11.5Q67 11.2 67.6 10.9Q68 10.7 68.1 11Q68.1 11.3 67.8 11.5Q67.5 11.7 66.8 11.9Q66 12.2 65.1 12.5Q64.1 12.8 63 13Q61.9 13.2 60.9 13.4Q59.9 13.5 59.1 13.5ZM65.8 20.7Q67 20.7 67.9 20.1Q68.7 19.4 68.7 18.2Q68.8 17.4 68.4 16.9Q68 16.3 67.3 16Q66.6 15.7 65.8 15.7Q65 15.7 64.3 16.1Q63.6 16.4 63.3 17Q62.9 17.6 62.9 18.3Q62.9 19.4 63.7 20.1Q64.5 20.7 65.8 20.7ZM69.3 14.7Q69.1 14.8 69 14.7Q69 14.6 68.9 14.5Q68.9 14.3 68.9 13.9Q68.8 13.5 68.8 13Q68.8 12.5 68.8 12.3V5.5Q68.8 4.9 68.8 4.6Q68.7 4.3 68.5 4Q68.3 3.8 67.8 3.5Q67.6 3.4 67.7 3.1Q68 2.8 68.3 2.8Q68.6 2.9 69.1 3.1Q69.6 3.3 69.8 3.5Q69.9 3.5 70 3.6Q70.1 3.7 70.1 3.9Q70 4.2 70 4.5Q70 4.9 70 5.3V8.8Q71 8.8 71.7 8.6Q72.4 8.5 72.7 8.4Q72.9 8.3 73 8.3Q73.1 8.4 73.2 8.5Q73.3 8.7 73.4 8.9Q73.5 9.2 73.5 9.3Q73.5 9.4 73.4 9.5Q73.2 9.6 73.2 9.6Q72.3 9.6 71.6 9.5Q70.8 9.5 70 9.5V12.1Q70 12.5 69.9 13.1Q69.9 13.7 69.7 14.1Q69.6 14.6 69.3 14.7Z'],
  ['pen', '나눔손글씨 펜', 97, 'M15.4 8.8Q14.5 9.1 13.8 9.4Q13.1 9.6 12.2 9.9Q11.8 10.1 11.5 10Q11.1 9.9 10.8 9.8Q10.9 11.5 11.1 12.8Q11.3 14.1 11.5 15.1Q11.6 15.3 11.4 15.5Q11.3 15.8 11 15.7Q10.7 15.6 10.4 15.4Q10.1 15.2 9.9 14.8Q9.6 13.8 9.4 12.6Q9.2 11.5 9.1 10.2Q9.1 9 9.1 7.9Q9.2 6.7 9.3 5.7Q9.4 5.1 9.6 4.9Q9.7 4.7 9.9 4.7Q10.5 4.7 10.8 5.3Q11 5.8 10.9 6.5Q10.9 7.1 10.9 7.6Q10.8 8.1 10.8 8.7Q11.7 8.2 12.8 7.9Q14 7.6 15.3 7.4Q16.4 7.3 16.4 7.7Q16.4 8.1 16.1 8.4Q15.8 8.7 15.4 8.8ZM3.1 8.2Q2.9 8.8 2.8 9.4Q2.8 10.1 2.7 10.7Q2.7 11.4 2.7 12Q2.8 12.5 2.8 13Q3.7 12.7 4.8 11.9Q5.9 11.1 6.8 10.2Q7 9.9 7.2 9.8Q7.4 9.7 7.7 9.8Q7.7 9.8 7.7 10Q7.7 10.1 7.6 10.3Q7.6 10.6 7.5 10.8Q7.4 11 7.3 11.2Q6.4 12.4 5.5 13.2Q4.6 14 3.5 14.6Q3.1 14.8 2.7 14.8Q2.2 14.9 2 14.6Q1.4 14 1.2 13Q1 12 1.1 11Q1.1 9.9 1.3 9.1Q1.4 8.2 1.6 7.8Q1.7 7.5 1.8 7.4Q2 7.3 2.2 7.3Q2.6 7.2 2.9 7.5Q3.1 7.8 3.1 8.2ZM20.4 21.4Q20.3 20.8 20.2 20.1Q20.1 19.4 20.1 18.5Q20.1 17.7 20.1 16.9Q20.2 16.1 20.3 15.5Q20.3 15.3 20.5 15Q20.7 14.7 21 14.8Q21.4 14.8 21.8 15.1Q22.1 15.4 22 15.9Q22 15.9 22 15.9Q22 16 22 16Q22.4 15.8 22.9 15.6Q22.9 15.5 22.9 15.4Q23.1 14.2 23.2 12.9Q23.2 11.7 23.1 10.1Q20.8 10.6 18.7 11.4Q18.3 11.5 17.8 11.5Q17.4 11.4 17.2 10.8Q17.2 10.5 17.3 10.2Q17.5 9.9 17.9 9.8Q18.3 9.6 19.2 9.3Q20.2 9 21.3 8.7Q22.5 8.5 23.9 8.3Q25.2 8.2 26.4 8.2Q26.5 8.2 26.8 8.2Q27 8.3 27.2 8.4Q27.4 8.5 27.5 8.7Q27.7 8.8 27.7 9.2Q27.7 9.4 27.4 9.5Q27.2 9.7 26.9 9.7Q25.9 9.7 24.8 9.8Q25.1 11.6 24.9 12.9Q24.8 14.3 24.5 15.3Q25.4 15.1 25.9 15.3Q26.4 15.4 26.8 15.7Q27.1 16 27.1 16.5Q27.2 17.1 27 17.6Q26.9 17.9 26.7 18.2Q26.5 18.5 26.4 18.8Q26.2 19.2 26 19.4Q25.9 19.7 25.8 19.9Q26.3 19.8 26.8 19.6Q27.3 19.3 27.6 19.2Q27.9 19 28.1 19Q28.4 18.9 28.5 19.1Q28.7 19.5 28.5 19.8Q28.4 20.1 28.1 20.4Q27.5 20.8 26.7 21.1Q25.9 21.5 25.2 21.6Q24.4 21.7 24 21.3Q23.6 20.8 23.9 20.2Q24 19.9 24.2 19.6Q24.4 19.2 24.6 18.8Q24.8 18.4 25 18Q25.1 17.5 25.3 17.2Q25.4 16.9 25.2 16.8Q25 16.8 24.7 16.8Q24.5 16.8 24.2 16.8Q23.9 16.9 23.5 17Q23.1 17.2 22.8 17.3Q22.4 17.5 22.2 17.6Q22.1 17.8 21.8 17.7Q21.8 18.6 21.9 19.6Q22 20.5 22.1 21.3Q22.1 21.5 22 21.6Q21.9 21.7 21.8 21.8Q21.6 21.9 21.5 22Q21.3 22.1 21.2 22.1Q21 22.1 20.8 21.9Q20.5 21.7 20.4 21.4ZM19.4 7.2Q19 7.3 18.7 7.2Q18.4 7.2 18.2 7Q17.9 6.8 17.8 6.5Q17.7 6.3 17.6 6Q17.5 5.5 17.6 4.8Q17.6 4.2 17.7 3.6Q17.8 3 17.9 2.4Q18 1.9 18 1.6Q18.2 1.2 18.3 0.9Q18.4 0.6 18.7 0.7Q19.2 0.7 19.4 1Q19.7 1.2 19.7 1.6Q19.6 2.1 19.6 2.6Q19.6 3.1 19.5 3.5Q19.5 4 19.5 4.5Q19.5 4.9 19.6 5.3Q20.8 4.9 22 4.6Q23.1 4.4 24 4.3Q25 4.3 24.9 4.9Q24.9 5.8 23.9 5.9Q22.8 6 21.6 6.4Q20.4 6.8 19.4 7.2ZM38 14.1Q38.2 14.1 38.5 14.1Q38.7 14.1 39 14.2Q39.2 14.2 39.4 14.3Q39.6 14.5 39.6 14.7Q39.7 15 39.4 15.2Q39.2 15.5 38.7 15.6Q37.1 15.9 35.6 16.3Q34.1 16.8 33.1 17Q32.9 17.1 32.6 17.1Q32.3 17.1 32.1 17Q31.9 17 31.7 16.8Q31.5 16.7 31.5 16.4Q31.5 16.3 31.7 16.1Q31.8 15.8 32.3 15.7Q32.7 15.5 33 15.4Q33.4 15.3 33.8 15.2Q33.8 14.4 33.8 13.4Q33.9 12.4 34 11.3Q34.1 10.3 34.2 9.3Q34.4 8.3 34.7 7.5Q34.8 7.3 35 7.2Q35.3 7.1 35.5 7.2Q35.8 7.3 36 7.7Q36.2 8 36 8.7Q35.8 10.2 35.6 11.6Q35.5 13.1 35.6 14.6Q36.2 14.5 36.8 14.3Q37.4 14.2 38 14.1ZM35.1 17.4Q35.3 17.4 35.4 17.8Q35.5 18.2 35.4 18.5Q35.4 19.1 35.2 19.6Q35.1 20.1 35.1 20.6Q36.6 20.2 37.9 19.7Q39.2 19.2 40.5 18.7Q40.9 18.5 41.2 18.4Q41.5 18.3 41.7 18.6Q41.7 18.8 41.6 19.2Q41.6 19.6 41.3 19.8Q40.7 20.3 39.9 20.7Q39 21.1 38.1 21.4Q37.1 21.8 36.2 22Q35.3 22.3 34.6 22.5Q34.4 22.5 34.2 22.5Q33.9 22.4 33.6 22.2Q33.4 22.1 33.2 21.8Q33.1 21.5 33.2 21Q33.3 20.2 33.5 19.4Q33.7 18.5 34 18Q34.1 17.7 34.4 17.5Q34.7 17.3 35.1 17.4ZM30.6 8.5Q30.6 8.6 30.5 8.9Q30.4 9.1 30.3 9.3Q30.2 9.5 30.1 9.6Q29.9 9.8 29.8 9.8Q29.5 9.8 29.4 9.6Q29.2 9.4 29.2 9.2Q29.1 9 29.1 8.8Q29 8.5 29 8.4Q29 7.2 29.4 6Q29.8 4.8 30.4 3.7Q30.9 2.6 31.6 1.7Q32.3 0.9 32.8 0.4Q32.9 0.4 33 0.3Q33.1 0.2 33.3 0.2Q33.5 0.1 33.7 0.1Q33.8 0 34 0.1Q34.2 0.2 34.1 0.7Q34.1 1.1 33.9 1.5Q33.3 2.1 32.8 2.9Q32.3 3.7 31.8 4.6Q31.4 5.6 31.1 6.5Q30.7 7.5 30.6 8.5ZM33.3 3.9Q34.2 3.9 35 4.1Q35.8 4.2 36.5 4.4Q37.3 4.7 37.9 4.9Q38.5 5.2 38.9 5.4Q39.4 5.6 39.6 6Q39.9 6.4 39.8 6.6Q39.7 6.7 39.6 6.8Q39.4 6.8 39.2 6.8Q39.1 6.8 38.9 6.8Q38.7 6.8 38.5 6.7Q37.3 6.2 36.1 5.9Q34.9 5.6 33.4 5.4Q33 5.4 32.8 5.1Q32.5 4.9 32.5 4.5Q32.5 4.2 32.7 4.1Q33 3.9 33.3 3.9ZM49.7 12.1Q49.4 12.3 49.1 12.7Q48.8 13 48.5 13.4Q48.2 13.8 47.9 14.2Q47.6 14.6 47.3 14.8Q48.1 14.7 48.9 14.8Q49.6 14.9 49.9 15.1Q50.4 15.4 50.5 15.9Q50.5 16.4 50.1 17Q49.9 17.5 49.6 17.9Q49.2 18.3 48.9 18.6Q48.6 19 48.3 19.4Q47.9 19.8 47.7 20.4Q48.7 20.2 50 19.8Q51.2 19.5 52.1 19.2Q52.4 19.1 52.7 19.1Q53 19.2 53.1 19.3Q53.4 19.6 53.3 19.9Q53.3 20.3 53 20.5Q51.8 21.1 50.3 21.5Q48.8 22 47.4 22.3Q46.3 22.5 45.7 21.9Q45.2 21.3 45.6 20.4Q46 19.7 46.3 19.2Q46.6 18.8 47 18.3Q47.4 17.9 47.7 17.5Q48.1 17 48.5 16.4Q48.2 16.4 47.8 16.4Q47.4 16.4 47 16.4Q46.6 16.4 46.3 16.5Q45.9 16.5 45.7 16.5Q45.5 16.5 45.3 16.4Q45.1 16.3 45 16Q44.9 15.8 45 15.5Q45 15.2 45.2 14.9Q45.4 14.7 45.7 14.3Q46.1 13.9 46.4 13.5Q46.8 13.1 47.2 12.7Q47.5 12.3 47.8 12Q47.2 12 46.4 12.2Q45.6 12.4 45.1 12.5Q44.5 12.7 44.3 12.4Q44 12.1 44 11.8Q44 11.5 44.2 11.3Q44.4 11.1 44.7 11Q46.6 10.3 48.4 10.4Q49.1 10.4 49.4 10.6Q49.7 10.8 49.8 11.1Q50 11.4 49.9 11.7Q49.9 12 49.7 12.1ZM51 6.6Q51.6 6.6 52 6.8Q52.3 7 52.3 7.4Q52.3 7.8 51.9 7.9Q51.5 8.1 51.1 8.1Q48.8 8.1 46.6 8.5Q44.4 9 42.6 9.7Q41.9 10 41.5 9.7Q41.2 9.4 41.2 9Q41.2 8.4 41.8 8.2Q42.8 7.7 43.9 7.4Q45 7.1 46.2 6.9Q46.5 6.3 46.7 5.5Q46.9 4.7 47.1 4Q47.3 3.2 47.3 2.6Q47.3 2 47.2 1.9Q46.9 1.8 46.5 1.8Q46.1 1.8 45.6 1.9Q45.2 1.9 44.8 2Q44.4 2 44 2.1Q43.7 2.2 43.4 1.9Q43 1.7 43.1 1.3Q43.1 0.9 43.3 0.8Q43.5 0.7 43.6 0.6Q43.9 0.4 44.5 0.4Q45 0.3 45.6 0.2Q46.2 0.2 46.8 0.3Q47.3 0.3 47.7 0.4Q48.3 0.6 48.7 0.9Q49 1.3 49.1 1.9Q49.2 3.2 48.8 4.4Q48.5 5.6 48 6.7Q48.8 6.6 49.5 6.6Q50.3 6.6 51 6.6ZM55.1 10.8Q54.9 11.1 54.6 11.3Q54.3 11.6 54.1 11.6Q53.7 11.6 53.6 11.2Q53.4 10.8 53.4 10.4Q53.6 9.9 54 9.1Q54.4 8.3 55 7.5Q55.6 6.6 56.4 5.9Q57.1 5.1 57.9 4.6Q58.2 4.5 58.4 4.5Q58.6 4.5 58.8 4.6Q58.9 4.7 59 5Q59.1 5.4 58.9 5.6Q58.2 6.3 57.6 7Q57 7.6 56.5 8.4Q56.6 8.4 56.8 8.5Q57 8.6 57.2 8.8Q57.6 9.4 57.9 10Q58.3 10.6 58.8 10.9Q59.3 10.3 59.8 9.7Q60.3 9.1 60.7 8.7Q61.2 8.2 61.5 7.8Q61.9 7.5 62.1 7.4Q62.3 7.4 62.6 7.4Q63 7.4 63.2 7.7Q63.4 7.9 63.3 8.2Q63.3 8.4 63.1 8.7Q62.4 9.4 61.7 10.2Q61.1 10.9 60.5 11.6Q60.7 11.7 60.9 11.9Q61.1 12 61.3 12.3Q61.5 12.7 61.6 13.2Q61.7 13.6 61.8 14.1Q61.8 14.6 62 15Q62.1 15.5 62.2 15.8Q62.4 16.1 62.6 16.4Q62.8 16.7 62.6 17Q62.4 17.3 62 17.3Q61.6 17.3 61.3 17Q60.8 16.6 60.6 16.1Q60.3 15.6 60.2 15Q60.1 14.5 60 13.9Q59.9 13.3 59.8 12.7Q59.7 12.6 59.7 12.5Q59.1 13.2 58.5 13.9Q57.9 14.6 57.3 15.3Q57.1 15.5 56.8 15.6Q56.5 15.6 56.3 15.4Q56.1 15.1 56.3 14.5Q56.4 14.2 56.8 13.5Q57.2 12.9 57.8 12.2Q57.2 11.7 56.6 11Q56.1 10.3 55.8 9.5Q55.4 10 55.1 10.8ZM67.5 4.9Q67.5 6.2 67.5 7.4Q67.5 8.6 67.6 9.7Q67.7 10.8 67.8 12Q67.9 13.1 68.2 14.3Q68.3 14.7 68.1 15.1Q67.9 15.4 67.7 15.5Q67.3 15.6 67 15.3Q66.7 15 66.6 14.7Q66.3 13.5 66.1 12.4Q65.9 11.2 65.8 10.1Q65.8 8.9 65.8 7.7Q65.8 6.5 65.8 5.1Q65.8 4.7 66 4.5Q66.2 4.2 66.5 4.1Q66.6 4.1 66.8 4.2Q67 4.2 67.2 4.3Q67.3 4.5 67.4 4.6Q67.5 4.8 67.5 4.9ZM84.3 6.7Q84.5 6.7 84.6 6.9Q84.7 7 84.8 7.3Q84.8 7.5 84.8 7.7Q84.8 7.9 84.8 8.1Q84.8 8.4 84.7 9Q84.5 9.6 84.4 10.4Q84.2 11.1 84 11.8Q83.8 12.5 83.6 12.9Q84.6 12.6 85.4 12.3Q86.1 12 87 11.5Q87.3 11.4 87.5 11.5Q87.6 11.7 87.7 11.8Q87.8 12.3 87.6 12.6Q87.4 12.8 87 13.1Q86.4 13.4 85.7 13.8Q85 14.1 84.3 14.4Q83.6 14.6 82.9 14.8Q82.2 15 81.6 15.2Q81.2 15.3 80.9 15.3Q80.5 15.3 80.3 14.9Q80.1 14.5 80.2 14.2Q80.3 13.9 80.6 13.7Q80.7 13.5 81.1 13.4Q81.4 13.2 81.6 13Q81.9 12.6 82.1 12Q82.4 11.3 82.6 10.5Q82.9 9.8 83.1 8.9Q83.3 8.1 83.4 7.3Q83.5 6.6 84.3 6.7ZM91 14.8Q90.8 15 90.6 15.4Q90.4 15.8 90.3 16.3Q90.1 16.7 90 17.1Q89.9 17.5 89.8 17.8Q90.4 17.8 91.1 17.7Q91.8 17.7 92.6 17.5Q93.4 17.4 94.1 17.2Q94.7 17 95.3 16.9Q95.7 16.8 96.1 17Q96.4 17.2 96.4 17.5Q96.4 18.2 95.4 18.5Q94.9 18.7 94.1 18.9Q93.3 19.1 92.4 19.3Q91.5 19.5 90.7 19.6Q89.8 19.7 89.3 19.7Q88.5 19.6 88.2 19.1Q87.8 18.5 87.9 17.9Q88 17.6 88.1 17Q88.3 16.5 88.5 15.9Q88.8 15.4 89 14.9Q89.3 14.4 89.5 14.1Q89.7 13.9 90 13.7Q90.2 13.6 90.6 13.7Q91 13.8 91.1 14.1Q91.1 14.5 91 14.8ZM90.4 12.5Q89.9 12.5 89.8 12Q89.7 11.6 89.6 11Q89.6 10.4 89.6 9.4Q89.6 8.4 89.7 7.3Q88.9 7.6 88.2 7.9Q87.5 8.3 86.8 8.7Q86.4 9 86.1 8.8Q85.8 8.7 85.7 8.5Q85.5 8.1 85.7 7.8Q85.9 7.5 86.2 7.3Q87 6.7 87.9 6.3Q88.8 5.9 90 5.4Q90 5.2 90.1 5Q90.1 4.9 90.1 4.7Q90.3 4.3 90.4 4.1Q90.6 3.9 90.9 3.9Q91.3 3.9 91.5 4.3Q91.8 4.7 91.7 5.3Q91.6 6.1 91.5 6.8Q91.4 7.6 91.4 8.3Q91.3 9 91.3 9.8Q91.2 10.6 91.2 11.4Q91.2 12 90.9 12.3Q90.7 12.6 90.4 12.5ZM94.2 13.1Q93.7 13 93.5 12.7Q93.4 12.3 93.4 11.8Q93.3 10.9 93.3 9.9Q93.4 8.9 93.4 7.8Q93.5 6.7 93.6 5.7Q93.7 4.6 93.8 3.8Q93.9 3.4 94.1 3.1Q94.4 2.8 94.7 2.9Q95.2 3 95.3 3.3Q95.5 3.5 95.4 4.1Q95.3 4.8 95.2 5.8Q95.1 6.9 95.1 8Q95 9.1 95 10.1Q94.9 11.2 94.9 12.2Q94.9 12.5 94.7 12.8Q94.5 13.1 94.2 13.1ZM85.6 4.6Q85.6 5.1 85.2 5.2Q84.8 5.3 84.4 5.3Q83.5 5.3 82 5.4Q80.5 5.5 78.9 6.1Q78.6 6.3 78.2 6.1Q77.7 5.9 77.6 5.6Q77.4 5.4 77.5 5.1Q77.7 4.7 77.9 4.6Q79.4 4 81.2 3.8Q83 3.6 84.9 3.9Q85.2 3.9 85.4 4.1Q85.6 4.3 85.6 4.6ZM80.8 11.8Q80.6 11.9 80.3 11.7Q79.9 11.5 79.8 11.3Q79.3 10.2 79.3 9Q79.3 7.8 79.6 6.9Q79.7 6.5 80 6.4Q80.3 6.2 80.5 6.3Q80.7 6.3 80.9 6.5Q81 6.6 81 6.9Q81 7.3 80.9 7.8Q80.9 8.3 80.9 8.8Q80.9 9.3 81 9.8Q81.1 10.3 81.2 10.7Q81.4 11.1 81.2 11.4Q81 11.8 80.8 11.8Z'],
  ['gaegu', '개구', 37, 'M16.6 13.3Q16.6 13.1 16.7 12.8Q16.7 12.6 16.7 12.3Q16.7 11.9 16.6 11.4Q16.6 11.3 16.6 11.1Q16.6 10.7 16.5 10.2Q16.4 9.6 16.4 9.1Q16.1 8.8 15.5 8.8Q15 8.8 14.7 9Q14.3 9.1 14.3 9.6Q14.3 10 14.4 10.5Q14.4 11 14.6 11.5Q14.5 11.7 14.5 11.7Q14 11.8 13.6 11.9Q13.2 12 12.7 12V11.7Q12.7 11.1 12.6 10.4Q12.5 9.7 12.4 9.2Q12.2 8.6 11.9 8.3Q11.6 7.9 11.1 7.9Q10.1 7.9 10.1 8.6Q10.1 8.8 10.2 9.2L10.3 9.8Q10.5 10.6 10.5 11.2Q10.6 11.7 10.6 12.1Q10.6 12.4 10.6 12.8Q10.5 13.2 10.6 13.5V13.6Q10.6 13.6 10.5 13.9Q10.5 14.1 10.5 14.4Q10.5 14.7 10.5 15Q10.5 15.3 10.5 15.4Q10.5 15.5 10.5 15.6Q10.5 15.6 10.5 15.7Q10.5 15.8 10.5 16.1Q10.4 16.3 10.4 16.6Q10.4 16.9 10.4 17.2Q10.3 17.5 10.3 17.7Q10.3 18.2 10.6 18.3Q10.9 18.4 11.4 18.4Q11.7 18.4 11.9 18.3Q12.2 18.1 12.3 17.8L12.4 17Q12.5 16.3 12.6 15.8Q12.6 15.4 12.6 14.8V14.1L14.3 13.9H14.6Q14.6 14.1 14.6 14.3Q14.6 14.6 14.6 14.8Q14.5 15 14.5 15.2Q14.5 15.3 14.5 15.3V15.5Q14.5 15.8 14.4 16.3Q14.3 16.8 14.3 17.2Q14.3 17.5 14.6 17.8Q14.8 18.2 15.5 18.2Q15.8 18.2 16 18Q16.1 17.9 16.3 17.5Q16.4 17.2 16.4 16.6Q16.5 16.1 16.6 15.4L16.6 14.4Q16.7 14.2 16.7 14.1Q16.7 13.9 16.7 13.8Q16.7 13.5 16.6 13.3ZM7.5 10.5Q7.2 10.3 6.8 10.1Q6.3 9.9 5.9 9.9H5.7Q5.4 9.9 5.1 9.8Q4.8 9.7 4.4 9.6Q4 9.6 3.5 9.5Q3 9.5 2.2 9.5Q2.1 9.5 2 9.6Q1.9 9.7 1.7 9.9Q1.6 10 1.5 10.2Q1.4 10.4 1.4 10.6Q1.4 10.9 1.6 11.4Q2.2 11.5 2.5 11.6Q2.9 11.6 3.1 11.6H3.6Q3.8 11.6 4.1 11.7H4.2Q4.4 11.7 4.7 11.8Q5 11.8 5.2 11.9Q5.2 12.1 4.9 12.7Q4.6 13.2 4.1 13.7Q4 13.9 3.9 14.1Q3.8 14.3 3.7 14.4Q3.6 14.6 3.4 14.9Q3.2 15.1 2.9 15.5Q3.1 15.9 3.2 16.3Q3.4 16.6 3.9 16.6Q4.3 16.6 4.6 16.5Q4.8 16.3 5.2 15.9Q5.5 15.5 5.6 15.2Q6.1 14.6 6.4 14.1Q6.6 13.6 6.8 13.3Q6.9 13.1 7.1 12.8Q7.2 12.5 7.3 12.2Q7.5 11.9 7.5 11.6Q7.6 11.4 7.6 11.1Q7.6 10.9 7.5 10.5ZM31.5 10.3Q31.6 9.9 31.6 9.6Q31.6 9.2 31.4 8.7Q30.8 8.4 30.1 8.3Q29.4 8.2 28.9 8.2Q28.7 8.2 28.5 8.3Q28.4 8.2 28.3 8.2Q28.1 8.2 28 8.2Q27.7 8.2 27.5 8.3Q27.2 8.3 27 8.3Q26.8 8.3 26.8 8.3Q26.5 8.3 26.3 8.3Q26.1 8.4 26 8.4Q25.8 8.4 25.7 8.5Q25.6 8.5 25.4 8.5Q24.8 9.1 24.8 9.5Q24.8 9.8 25.1 10.1Q25.4 10.4 25.5 10.5Q25.7 10.5 26 10.4Q26.3 10.4 26.6 10.4Q26.7 10.4 26.8 10.4Q26.9 10.4 27 10.4Q27.1 10.3 27.3 10.3Q27.6 10.3 27.8 10.3H28.1H28.3Q28.6 10.3 28.9 10.3Q29.2 10.4 29.4 10.4Q29.4 10.6 29.4 11.1Q29.3 11.5 29.3 11.7Q29.3 11.7 29.3 11.8Q29.3 11.8 29.3 11.9Q29.3 12.2 29.2 12.5Q29.1 12.8 29.1 13.3Q29.1 13.4 29.1 13.6Q29.1 13.7 29.1 13.9Q29.6 14.3 30.1 14.3Q30.5 14.3 30.8 14.1Q31 13.9 31.1 13.6Q31.2 13.3 31.2 13Q31.3 12.6 31.4 12.2Q31.4 11.9 31.5 11.4Q31.5 10.9 31.5 10.4ZM34.7 14.4Q34.6 14.4 34.5 14.4Q34.4 14.3 34.3 14.3Q33.9 14.3 33.4 14.4Q32.8 14.4 32.6 14.5H32.4Q32 14.5 31.5 14.5Q31 14.6 30.4 14.6Q30.3 14.6 30.2 14.6Q30.1 14.6 30 14.6Q30 14.6 29.7 14.6Q29.4 14.6 28.9 14.6Q28.5 14.6 28.1 14.6Q27.7 14.7 27.6 14.7Q27.5 14.7 27.2 14.6Q26.9 14.6 26.6 14.6Q26.2 14.6 25.9 14.6Q25.6 14.5 25.4 14.5H25.1Q24.9 14.5 24.7 14.5Q24.5 14.5 24.2 14.5Q24.1 14.5 23.9 14.5Q23.7 14.5 23.6 14.6Q23.4 14.5 22.9 14.5Q22.4 14.5 22.1 14.5Q21.5 14.5 21.2 14.8Q21 15.1 21 15.4Q21 16.1 21.4 16.3Q21.7 16.6 22.5 16.6Q22.9 16.6 23 16.6Q23.1 16.6 23.3 16.6Q23.4 16.6 23.8 16.6Q24.1 16.6 25 16.7Q25.7 16.7 26.2 16.7Q26.7 16.7 27 16.7Q27 17.1 27 17.4Q27 17.8 27 18V18.3Q27 18.4 26.9 18.6Q26.9 18.9 26.9 19.2Q26.9 19.2 26.9 19.4Q26.9 19.5 26.9 19.6L27 20.8Q27.1 20.9 27.4 21Q27.7 21.2 28.1 21.2Q28.4 21.2 28.6 21.1Q28.8 21 28.9 20.7Q29.1 20.5 29.1 20Q29.1 19.5 29.1 18.8Q29.1 18.7 29.1 18.6Q29.1 18.5 29.1 18.4V18.1Q29.1 17.8 29.1 17.4Q29.1 17 29.1 16.7Q31.2 16.6 32.3 16.6Q33.5 16.5 34.2 16.4Q34.8 16.2 35 16Q35.1 15.7 35.1 15.3Q35.1 14.6 34.7 14.4Z'],
  ['melody', '하이멜로디', 95, 'M2.7 13.3Q2.4 13.5 2.2 13.5Q1.9 13.5 1.7 13.3Q1.6 13.1 1.6 12.9Q1.6 12.2 2.4 11.9Q3.2 11.6 4.8 11.4Q4.7 11.2 4.7 10.9Q4.7 10.6 4.7 10.3Q4.7 9.2 4.7 8.3Q4.8 7.3 4.9 6.5Q5 5.8 5.3 5.4Q5.6 4.9 6 4.9Q6.2 5 6.4 5.1Q6.5 5.3 6.5 5.5Q6.4 6.4 6.3 7.2Q6.2 8 6.1 8.9Q6.1 9.8 6.1 10.6Q6.1 10.8 6.1 10.9Q6.1 11.1 6.1 11.2Q6.3 11.2 6.5 11.2Q6.8 11.2 7 11.2Q7.5 11.2 8 11.2Q8.6 11.2 9 11.3Q9.5 11.4 9.8 11.6Q10.1 11.8 10.1 12.1Q10.1 12.4 9.9 12.6Q9.7 12.8 9.4 12.8Q9.2 12.8 9.1 12.7Q8.2 12.5 7.2 12.5Q5.9 12.5 4.8 12.8Q3.6 13 2.7 13.3ZM4.9 14.6Q5 14.6 5.1 14.6Q5.3 14.6 5.3 14.6Q5.4 14.6 5.5 14.6Q5.8 14.6 6 14.6Q6.5 14.6 6.9 14.7Q7.2 14.9 7.5 15.2Q7.7 15.5 7.9 15.9Q8 16.2 8 16.6Q8 16.9 7.8 17.4Q7.7 17.8 7.4 18.1Q7.1 18.5 6.6 18.7Q6.1 18.9 5.5 18.9Q5.1 18.9 4.7 18.7Q4.4 18.5 4.1 18.2Q3.8 17.9 3.7 17.5Q3.5 17.2 3.5 16.8Q3.5 16.1 3.9 15.5Q4.3 14.8 4.9 14.6ZM5.5 16H5.3Q5.1 16.1 5 16.3Q4.9 16.5 4.9 16.7Q4.9 17 5.1 17.3Q5.4 17.6 5.6 17.6Q6.1 17.6 6.4 17.3Q6.7 17 6.7 16.6Q6.7 16.3 6.4 16.1Q6.2 15.9 5.9 15.9Q5.7 15.9 5.5 16ZM13 18.4Q13.2 17.3 13.3 16Q13.4 14.8 13.4 13.5Q13.4 12.5 13.3 11.6Q13.2 10.7 13 10.1Q12.9 9.8 12.9 9.5Q12.9 9.2 13.1 9Q13.2 8.8 13.5 8.8Q13.8 8.8 14.1 9.3Q14.4 9.7 14.5 10.4Q14.7 11.1 14.7 11.9Q14.8 12.8 14.8 13.6Q15.2 13.6 15.7 13.5Q16.2 13.5 16.8 13.5Q17.8 13.5 18.3 13.7Q18.8 13.9 18.8 14.4Q18.8 14.7 18.6 14.8Q18.4 15 18 15Q17.6 15 17.1 15Q16.5 15 15.9 15H14.8Q14.7 15.8 14.7 16.6Q14.7 17.3 14.6 17.9Q14.4 18.5 14.3 18.9Q14.1 19.2 13.7 19.2Q13.5 19.2 13.2 19.1Q13 18.9 13 18.6Q13 18.5 13 18.4ZM23.6 11.2Q23.6 11.2 23.7 11.2Q23.7 11.2 23.8 11.2Q23.8 11.2 23.9 11.2Q24 11.2 24.1 11.2Q24.3 11.2 24.4 11.2Q24.6 11.1 24.7 11.1Q25.3 11.1 25.7 11.3Q26.1 11.5 26.4 11.8Q26.6 12.2 26.8 12.6Q26.9 13 26.9 13.4Q26.9 13.9 26.8 14.3Q26.6 14.7 26.3 15Q25.9 15.4 25.4 15.6Q25 15.8 24.3 15.8Q23.8 15.8 23.4 15.6Q23 15.4 22.7 15.1Q22.4 14.8 22.2 14.4Q22.1 13.9 22.1 13.5Q22.1 13.1 22.2 12.8Q22.3 12.4 22.4 12.1Q22.6 11.8 22.9 11.5Q23.2 11.3 23.6 11.2ZM24.2 12.6H23.8Q23.6 12.7 23.5 12.9Q23.4 13.2 23.4 13.4Q23.4 14 23.8 14.2Q24.1 14.5 24.4 14.5Q24.8 14.5 25.2 14.2Q25.6 13.9 25.6 13.4Q25.6 12.9 25.3 12.7Q25 12.4 24.6 12.4Q24.4 12.4 24.2 12.6ZM32.5 17.5Q32.6 16.4 32.7 15.1Q32.8 13.8 32.8 12.5Q32.8 11.5 32.8 10.6Q32.7 9.7 32.5 9.1Q32.4 8.9 32.4 8.6Q32.4 8.3 32.5 8.1Q32.7 7.9 32.9 7.9Q33.4 7.9 33.6 8.4Q33.9 8.9 34 9.7Q34.2 10.4 34.2 11.4Q34.3 12.3 34.3 13.2Q34.3 14.5 34.1 15.7Q34 16.9 33.9 17.7Q33.8 18 33.6 18.2Q33.4 18.3 33.2 18.3Q32.9 18.3 32.7 18.2Q32.5 18 32.5 17.7Q32.5 17.6 32.5 17.5ZM41.8 15.7Q41.3 15.7 40.9 15.1Q40.5 14.5 40.1 13.6Q39.8 12.7 39.6 11.8Q39.4 10.9 39.4 10.3Q39.4 9.9 40 9.5Q40.6 9.1 41.5 8.8Q42.5 8.5 43.5 8.4Q44.6 8.2 45.4 8.2Q45.7 8.2 45.9 8.4Q46 8.6 46.1 8.8Q46.2 9.1 46.2 9.4Q46.2 9.7 46.2 10Q46.2 11.4 46 12.5Q45.8 13.5 45.2 14.3Q44.7 15 43.9 15.4Q43 15.7 41.8 15.7ZM44.8 9.5Q43.7 9.7 42.7 9.9Q41.7 10.2 40.8 10.7Q41.1 11.8 41.4 12.7Q41.7 13.6 42.1 14.3Q42.2 14.3 42.5 14.3Q42.7 14.3 43 14.2Q43.2 14.2 43.5 14.1Q43.7 14.1 43.9 13.9Q44.1 13.7 44.3 13.3Q44.5 12.8 44.6 12.3Q44.7 11.8 44.8 11.2Q44.8 10.6 44.8 10.2Q44.8 10 44.8 9.9Q44.8 9.7 44.8 9.5ZM48.1 12.1Q47.9 12.2 47.7 12.2Q47.4 12.2 47.2 12Q47.1 11.8 47.1 11.5Q47.1 11.3 47.4 11Q47.7 10.8 48.1 10.7Q48.5 10.5 48.9 10.4Q49.2 10.3 49.4 10.3Q49.7 10.2 50.1 10.2Q50.4 10.1 50.8 10.1Q50.8 9.7 50.8 9.3Q50.8 8.8 50.8 8.3Q50.9 7.9 51 7.6Q51.2 7.3 51.6 7.3Q51.9 7.3 52.2 7.5Q52.4 7.7 52.4 8.2V8.3Q52.3 9.2 52.2 10.3Q52.2 11.3 52.2 12.4Q52.2 13.1 52.2 13.8Q52.3 14.5 52.3 15.3Q52.3 15.7 52.1 16Q51.9 16.3 51.5 16.3Q51.2 16.3 51.1 15.8Q50.9 15.4 50.8 14.7Q50.8 14 50.7 13.3Q50.7 12.6 50.7 12.1V11.4Q50.4 11.5 50.1 11.5Q49.9 11.5 49.6 11.6Q49.3 11.7 48.9 11.8Q48.5 11.9 48.1 12.1ZM54.3 7.2Q54.3 7.1 54.3 7Q54.3 6.6 54.6 6.4Q54.8 6.2 55.1 6.2Q55.3 6.2 55.5 6.3Q55.7 6.5 55.8 6.8Q56 8.9 56 11Q56 11.5 56 12.1Q56 12.6 55.9 13.3Q55.9 14 55.8 14.7Q55.7 15.4 55.6 15.9Q55.4 16.5 55.2 16.8Q55 17.1 54.8 17.1Q54.6 17.1 54.4 16.9Q54.2 16.7 54.2 16.3Q54.2 16.2 54.2 16.1Q54.4 14.6 54.5 13.4Q54.6 12.2 54.6 11.2Q54.6 10.1 54.5 9.1Q54.5 8.2 54.3 7.2ZM49.6 18.9Q49.1 18.9 49 18.7Q48.8 18.5 48.8 18.2Q48.8 17.8 49.1 17.6Q49.5 17.5 50.1 17.5Q50.9 17.5 51.7 17.6Q52.4 17.8 52.9 18.1Q53.5 18.4 53.8 18.9Q54.1 19.4 54.1 20.1Q54.1 20.8 53.7 21.4Q53.3 22.1 52.4 22.5Q52.1 22.6 51.6 22.9Q51.1 23.1 50.6 23.4Q50 23.6 49.7 23.9Q49.3 24.2 49.3 24.4Q49.3 24.7 49.7 24.8Q50.1 24.9 50.6 24.9Q51 24.9 51.5 24.8Q51.9 24.7 52.4 24.7Q52.8 24.6 53.1 24.5Q53.5 24.4 53.7 24.4Q54 24.4 54.3 24.6Q54.5 24.8 54.5 25.1Q54.5 25.5 54 25.7Q53.6 26 53 26.1Q52.4 26.2 51.8 26.3Q51.1 26.3 50.7 26.3Q49.2 26.3 48.4 25.8Q47.6 25.3 47.6 24.5Q47.6 24.1 47.8 23.8Q47.9 23.5 48.2 23.2Q48.6 22.9 49.1 22.6Q49.6 22.4 50.2 22Q50.8 21.8 51.2 21.5Q51.6 21.3 51.9 21.1Q52.3 20.9 52.4 20.6Q52.6 20.4 52.6 20.1Q52.6 19.4 51.8 19.1Q51 18.9 49.6 18.9ZM63.5 9.2Q63.5 9.3 63.4 9.3Q63.3 9.3 63.3 9.3Q63 9.3 62.8 9.1Q62.7 8.9 62.7 8.7Q62.7 8.2 63.1 8Q63.5 7.9 64.2 7.9Q64.5 7.9 64.9 7.9Q65.3 7.9 65.7 7.9Q66.1 7.9 66.4 8Q66.8 8 67 8.1Q67.9 8.4 68.3 9.1Q68.7 9.8 68.7 10.7Q68.7 11.4 68.4 12.2Q68 12.9 67.2 13.4Q66.9 13.6 66.4 13.8Q66 14 65.6 14.2Q65.2 14.5 64.9 14.8Q64.6 15 64.6 15.5Q64.6 15.8 65.2 16Q65.9 16.1 66.7 16.1Q67.1 16.1 67.6 16.1Q68 16 68.4 15.9Q68.8 15.9 69.1 15.8Q69.3 15.8 69.4 15.8Q69.8 15.8 70 16Q70.2 16.2 70.2 16.5Q70.2 16.8 70 17Q69.7 17.2 69.2 17.3Q68.8 17.4 68.2 17.5Q67.7 17.6 67.2 17.6Q67.2 17.8 67.2 18.1Q67.2 18.3 67.2 18.6Q67.2 19.3 67.2 20Q67.1 20.7 67 21.3Q68.6 21.3 70 21.2Q71.4 21.1 72.3 20.9Q72.3 20.9 72.4 20.9Q72.4 20.9 72.4 20.9Q72.8 20.9 73 21.1Q73.2 21.4 73.2 21.6Q73.2 21.9 73 22.1Q72.8 22.3 72.4 22.3Q72 22.4 71.3 22.5Q70.6 22.5 69.8 22.5Q69 22.6 68.1 22.6Q67.3 22.6 66.4 22.6Q65.5 22.6 64.6 22.6Q63.8 22.6 63 22.5Q62.2 22.5 61.5 22.4Q60.8 22.3 60.3 22.2Q59.9 22.2 59.7 21.9Q59.5 21.7 59.5 21.4Q59.5 21.1 59.7 21Q59.9 20.8 60.2 20.8Q60.3 20.8 60.3 20.8Q60.4 20.8 60.4 20.8Q60.8 20.9 61.3 21Q61.9 21.1 62.6 21.1Q63.3 21.2 64.1 21.2Q64.9 21.2 65.7 21.2Q65.8 20.9 65.8 20.4Q65.8 19.9 65.8 19.4Q65.8 18.9 65.8 18.4Q65.8 17.9 65.8 17.6Q64.5 17.5 63.9 16.9Q63.2 16.3 63.2 15.4Q63.2 14.5 63.8 13.9Q64.4 13.3 65.4 12.7Q65.8 12.5 66.2 12.3Q66.5 12.1 66.8 11.9Q67.1 11.7 67.3 11.3Q67.4 11 67.4 10.5Q67.4 9.8 66.7 9.5Q66 9.2 64.3 9.2Q64.1 9.2 63.8 9.2Q63.6 9.2 63.5 9.2ZM78.3 10.9Q77.9 10.8 77.7 10.6Q77.6 10.3 77.6 10.1Q77.6 9.5 78.4 9.5Q79.1 9.5 79.9 9.5Q80.7 9.5 81.6 9.4Q82.4 9.3 83.1 9.3Q83.4 9.3 83.6 9.5Q83.8 9.7 83.8 10Q83.8 10.3 83.4 10.5Q83 10.7 82.5 10.8Q81.9 10.9 81.3 10.9Q80.6 11 80.1 11Q80 11.2 80 11.7Q80 12.1 80 12.6Q80 13.6 80 14.2Q80.1 14.9 80.4 15.3Q80.6 15.8 81 16Q81.5 16.2 82.2 16.2Q83 16.2 83.8 15.9Q84.7 15.6 85.4 15.3Q85.5 15.3 85.6 15.3Q85.7 15.2 85.8 15.2Q86.1 15.2 86.2 15.4Q86.4 15.6 86.4 15.8Q86.4 16.3 85.8 16.6Q85.3 16.9 84.5 17Q83.8 17.2 83 17.3Q82.2 17.4 81.8 17.4Q81.1 17.4 80.5 17.2Q80 17.1 79.5 16.6Q79 16.1 78.8 15.2Q78.5 14.2 78.5 12.6Q78.5 12.1 78.5 11.7Q78.6 11.2 78.7 10.9Q78.6 10.9 78.5 10.9Q78.4 10.9 78.3 10.9ZM89.9 17.7Q90.1 16.6 90.2 15.2Q90.3 13.8 90.3 12.4Q90.3 11.3 90.2 10.4Q90.1 9.5 89.9 8.9Q89.8 8.6 89.8 8.4Q89.8 8 90 7.9Q90.1 7.7 90.4 7.7Q90.8 7.7 91 8.2Q91.3 8.7 91.5 9.5Q91.6 10.3 91.6 11.3Q91.7 12.2 91.7 13.2Q91.7 14.6 91.5 15.9Q91.4 17.1 91.3 17.9Q91.2 18.2 91 18.4Q90.8 18.5 90.6 18.5Q90.3 18.5 90.1 18.4Q89.9 18.2 89.9 17.9Q89.9 17.8 89.9 17.7Z'],
  ['gamja', '감자꽃', 55, 'M2.6 6.7Q3.3 6.8 4.2 6.9Q5.1 7.1 5.8 7.4Q6.6 7.7 7.1 8.1Q7.6 8.5 7.6 9Q7.6 9.5 7.3 10.1Q7 10.8 6.4 11.5Q5.8 12.3 5 13.1Q4.2 13.8 3.2 14.5Q2.9 14.7 2.5 14.7Q2.2 14.7 2 14.5Q1.8 14.3 1.8 14Q1.8 13.7 2 13.4Q2.8 12.8 3.3 12.3Q3.9 11.8 4.4 11.3Q4.8 10.8 5.2 10.3Q5.5 9.8 5.8 9.2Q4.9 8.8 4 8.6Q3.1 8.4 2.2 8.3Q1.8 8.2 1.6 7.9Q1.5 7.6 1.5 7.3Q1.5 7.1 1.7 6.9Q1.9 6.7 2.4 6.7ZM11.8 4.1Q11.6 3.9 11.6 3.7Q11.6 3.4 11.9 3.1Q12.2 2.9 12.6 2.9Q12.9 2.9 13.2 3.2Q13.5 3.5 13.8 3.9Q14.1 4.3 14.3 4.8Q14.6 5.2 14.7 5.5Q14.7 5.9 14.8 6.3Q14.8 6.7 14.8 7.1Q15.5 7.1 16.1 7.1Q16.8 7.1 17.5 7.1Q17.7 7.1 17.8 7.3Q18 7.5 18 7.7Q18 8.1 17.7 8.3Q17.5 8.5 17.2 8.6Q16.9 8.7 16.5 8.7Q16.2 8.7 15.9 8.7Q15.7 8.7 15.4 8.7Q15.1 8.7 14.9 8.7V9.8Q14.9 10.9 14.8 11.8Q14.8 12.8 14.7 13.7Q14.6 14.1 14.3 14.2Q14.1 14.4 13.7 14.4Q13.4 14.4 13.2 14.3Q12.9 14.1 12.9 13.8Q12.9 12.6 13 11.4Q13.1 10.1 13.1 8.8Q13.1 8 13.1 7.3Q13.1 6.5 13 5.9Q12.7 5.4 12.4 5Q12 4.6 11.8 4.1ZM7.5 17Q7.5 16.7 7.7 16.5Q8 16.3 8.4 16.1Q8.8 16 9.3 15.9Q9.8 15.9 10.2 15.8Q10.7 15.8 11 15.8Q11.4 15.8 11.6 15.8Q12.1 15.8 12.5 16.1Q12.9 16.4 12.9 16.9Q13 17.9 13.1 18.7Q13.1 19.5 13.1 20.5Q13.1 20.9 12.7 21.1Q12.2 21.4 11.6 21.5Q11 21.7 10.3 21.8Q9.6 21.8 9.1 21.8Q8.5 21.8 8.2 21.5Q7.9 21.2 7.7 20.8Q7.6 20.4 7.6 19.8Q7.6 19.3 7.6 18.8Q7.5 18.4 7.5 17.9Q7.5 17.5 7.5 17ZM9.2 17.6Q9.2 18.3 9.2 19Q9.3 19.6 9.4 20.3Q9.6 20.3 9.7 20.3Q9.8 20.3 10 20.3Q10.4 20.3 10.7 20.3Q11 20.2 11.4 20Q11.4 19.3 11.3 18.7Q11.3 18.1 11.2 17.3Q10.6 17.4 10.1 17.4Q9.7 17.5 9.2 17.6ZM20.4 11Q21.2 11.2 22 11.1Q22.7 11.1 23.8 11.1Q24.2 11.1 24.5 11.2Q24.7 11.3 24.9 11.5Q25 11.6 25.1 11.8Q25.1 12 25.1 12.2Q25.1 12.8 24.9 13.4Q24.6 14.1 24.1 14.9Q24.7 15.3 25.3 15.6Q26 15.9 26.9 16.1Q27.1 16.2 27.3 16.4Q27.4 16.6 27.4 16.8Q27.4 17.1 27.2 17.4Q27 17.7 26.6 17.7Q26.3 17.7 25.8 17.5Q25.3 17.4 24.8 17.2Q24.4 16.9 23.9 16.7Q23.5 16.4 23.2 16.2Q22.9 16.5 22.6 17Q22.2 17.4 21.8 17.9Q21.4 18.3 21 18.6Q20.6 18.8 20.3 18.8Q19.9 18.8 19.7 18.6Q19.4 18.4 19.4 18.1Q19.4 17.9 19.6 17.7Q21 16.4 21.9 15.1Q22.8 13.8 23.3 12.6Q22.9 12.7 22.3 12.7Q21.8 12.8 21.2 12.8Q20.8 12.8 20.5 12.8Q20.2 12.7 19.9 12.7Q19.6 12.6 19.4 12.3Q19.3 12.1 19.3 11.8Q19.3 11.5 19.5 11.2Q19.8 11 20.3 11ZM29.2 9.2Q29 8.9 29 8.8Q29 8.5 29.3 8.2Q29.6 8 29.9 8Q30.3 8 30.6 8.3L31.4 9.4Q31.7 9.9 31.9 10.4Q32.1 10.9 32.2 11.4Q32.2 11.9 32.2 12.5Q32.3 13 32.3 13.5Q33.1 13.5 34 13.5Q34.9 13.5 35.6 13.5Q35.9 13.6 36 13.7Q36.1 13.9 36.1 14.1Q36.1 14.5 35.9 14.8Q35.6 15.2 35.2 15.2Q34.5 15.2 33.8 15.2Q33 15.2 32.3 15.2Q32.3 16.2 32.2 17.1Q32.1 18.1 31.9 19Q31.9 19.4 31.6 19.5Q31.3 19.7 31 19.7Q30.6 19.7 30.4 19.6Q30.2 19.4 30.2 19.1Q30.2 19 30.2 19Q30.4 18 30.5 16.8Q30.6 15.7 30.6 14.6Q30.6 13.5 30.5 12.5Q30.5 11.6 30.3 10.9Q30.1 10.5 29.8 10.1Q29.5 9.6 29.2 9.2ZM38.1 5.6Q38.7 5.6 39.3 5.5Q39.9 5.5 40.6 5.5Q41.2 5.5 41.7 5.5Q42.1 5.6 42.3 5.8Q42.5 6 42.6 6.2Q42.7 6.5 42.7 6.9Q42.7 7.8 42.7 8.8Q42.7 9.7 42.6 10.5Q42.5 10.8 42.3 10.9Q42 11 41.6 11Q41.3 11 41.1 10.9Q40.8 10.8 40.8 10.4Q40.8 9.9 40.9 9.1Q40.9 8.3 40.9 7.6Q40.9 7.3 40.9 7.2Q40.8 7.1 40.7 7Q40.7 7 40.5 7Q40.4 7 40.2 7Q39.7 7 39.2 7Q38.7 7.1 38.2 7.1Q37.9 7.1 37.8 6.9Q37.6 6.6 37.6 6.3Q37.6 6.1 37.7 5.9Q37.9 5.6 38.1 5.6ZM46.1 3.5Q46.9 3.3 47.8 3.1Q48.8 2.9 49.7 2.9Q50.5 2.9 50.9 3.2Q51.4 3.5 51.5 4Q51.7 4.4 51.8 5.1Q51.8 5.7 51.8 6.4Q51.9 6.8 51.9 7.2Q51.9 7.6 51.9 8Q51.9 8.4 51.9 8.7Q51.9 9 51.8 9.1Q51.7 9.3 51.5 9.4Q51.4 9.5 51 9.5Q50.7 9.5 50.5 9.4Q50.2 9.3 50.2 9Q50.2 8.6 50.2 8.1Q50.2 7.6 50.1 7L50 5.2Q49.8 4.6 49.4 4.6Q49.2 4.6 49.1 4.6Q48.9 4.6 48.7 4.6L47.7 4.9L46.5 5.2Q46.5 5.2 46.3 5.2Q46 5.2 45.8 4.9Q45.6 4.6 45.6 4.2Q45.6 4 45.7 3.8Q45.8 3.7 46.1 3.5ZM41.4 12.9Q42.3 12.9 43.2 12.8Q44.2 12.8 45.3 12.7L45.2 10.5Q45.2 10 45.1 9.5Q45.1 9 45.1 8.7Q45.1 8.4 45.5 8.3Q45.8 8.1 46.1 8.1Q46.5 8.1 46.6 8.3Q46.8 8.6 46.8 8.9Q46.9 9.2 46.9 9.7Q46.9 10.1 46.9 10.5Q46.9 11 46.9 11.6Q46.9 12.2 46.9 12.7Q48.3 12.6 49.8 12.5Q51.3 12.4 52.7 12.1Q53 12.1 53.2 12.5Q53.4 12.8 53.4 13.1Q53.4 13.7 52.8 13.7Q51.4 14 49.9 14.1Q48.4 14.3 46.8 14.3Q46.9 15.1 46.9 15.9Q46.9 16.7 46.9 17.5Q47.9 17.5 48.9 17.4Q49.9 17.3 51 17.2Q51.3 17.2 51.4 17.5Q51.6 17.8 51.6 18.1Q51.6 18.4 51.4 18.6Q51.3 18.8 51 18.8Q50 19 49 19Q48 19.1 47.1 19.1Q47.5 20 48 21Q48.6 21.9 49.6 22.6Q50 22.8 50.4 22.8Q50.6 22.8 50.9 22.7Q51.1 22.5 51.3 22.5Q51.6 22.5 51.8 22.8Q52 23.1 52 23.4Q52 23.8 51.6 24.1Q51.2 24.4 50.5 24.4Q49.8 24.4 49.1 24.1Q48.5 23.8 47.9 23.3Q47.3 22.7 46.7 22Q46.2 21.3 45.9 20.5Q45.3 21.4 44.2 22.2Q43.2 23.1 41.8 23.6Q41.6 23.7 41.5 23.7Q41.2 23.7 40.9 23.4Q40.7 23.1 40.7 22.8Q40.7 22.5 40.9 22.3Q42.4 21.7 43.3 21Q44.2 20.2 44.8 19.2Q43.9 19.2 43.1 19.1Q42.3 19.1 41.5 19Q41.1 18.9 41 18.7Q40.8 18.4 40.8 18.2Q40.8 17.9 41 17.6Q41.2 17.4 41.5 17.4Q42.4 17.5 43.4 17.5Q44.3 17.5 45.3 17.5Q45.2 17.1 45.2 16.7Q45.2 16.3 45.2 15.8Q45.1 15.4 45.1 15Q45.1 14.7 45.1 14.4Q44.2 14.4 43.3 14.5Q42.4 14.5 41.6 14.5Q41.2 14.5 41 14.2Q40.8 13.9 40.8 13.6Q40.8 13.3 40.9 13.1Q41.1 12.9 41.4 12.9Z'],
  ['jua', '주아', 33, 'M12.7 10.6Q13.1 10.8 13.5 11.1Q13.8 11.3 14.2 11.6Q14.3 11.8 14.4 12Q14.4 12.3 14.4 12.5Q14.3 12.8 14.2 13Q14 13.2 13.8 13.2Q13.1 13.4 12.4 13.2Q11.7 13 11.1 12.7Q10.6 12.4 10.1 12.2Q9.7 11.9 9.2 11.7Q9 11.6 8.8 11.4Q8.6 11.3 8.3 11.1Q8.1 11 7.8 10.8Q7.4 11 7.1 11.2Q6.8 11.3 6.5 11.4Q6.3 11.6 6.1 11.7Q5.6 12 5.1 12.2Q4.7 12.4 4.1 12.7Q3.7 12.9 3.3 13.2Q2.9 13.4 2.4 13.3Q2.1 13.3 1.7 13.1Q1.4 12.9 1.3 12.5Q1.2 12.2 1.3 12Q1.4 11.6 1.6 11.4Q1.8 11.2 2.1 11L3.5 10.2Q3.8 10 4.1 9.8Q4.4 9.7 4.7 9.5Q5.1 9.3 5.5 9.1Q6 8.8 6.4 8.6V7H4.2Q3.9 7 3.7 7Q3.4 7 3.1 7Q2.9 6.9 2.7 6.9Q2.4 6.9 2.2 6.8Q1.9 6.7 1.8 6.4Q1.7 6.1 1.7 5.8Q1.6 5.5 1.7 5.3Q1.9 4.9 2.3 4.7Q2.6 4.6 3 4.6H3.5Q3.8 4.6 4 4.6Q4.1 4.6 4.4 4.6H11.5Q11.8 4.6 12.3 4.5Q12.7 4.5 13.1 4.6Q13.5 4.7 13.8 4.9Q14.1 5.1 14.2 5.6Q14.3 6.2 14.1 6.5Q13.8 6.8 13.3 6.9Q12.8 7 12.3 7.1Q11.8 7.1 11.5 7Q11.2 7 10.8 7Q10.4 7 10.1 7Q9.8 7 9.4 7V8.7Q9.7 8.8 9.9 9Q10 9 10.2 9.1Q10.3 9.2 10.4 9.2Q10.6 9.3 10.8 9.4Q11 9.6 11.2 9.7Q11.6 9.9 11.9 10.1Q12.3 10.3 12.7 10.6ZM2.2 17Q1.7 17 1.3 16.9Q0.9 16.8 0.6 16.3Q0.4 16 0.4 15.6Q0.4 15.2 0.7 14.9Q0.9 14.8 1.1 14.7Q1.4 14.6 1.6 14.6Q1.8 14.5 2 14.5Q2.2 14.5 2.2 14.5H13.3Q13.6 14.5 14 14.5Q14.4 14.5 14.7 14.6Q15 14.8 15.3 15Q15.5 15.3 15.5 15.7Q15.5 16.2 15.1 16.5Q14.8 16.7 14.3 16.8Q13.8 17 13.3 17Q12.8 17 12.5 17H11.7Q11.3 17 10.9 17Q10.5 17 10.1 17H9.3Q9.3 17.6 9.4 18.2Q9.4 18.8 9.3 19.3Q9.3 19.7 9.1 20.1Q9 20.4 8.6 20.6Q8.3 20.8 7.9 20.8Q7.5 20.9 7.2 20.7Q6.9 20.5 6.8 20.2Q6.6 19.9 6.6 19.6Q6.6 19.4 6.6 19.1Q6.6 18.9 6.6 18.6Q6.6 18.3 6.6 17.8Q6.6 17.4 6.6 17H6Q5.5 17 5 17Q4.6 17 4.1 17Q3.7 17 3.2 17Q2.8 17 2.2 17ZM21 4.2Q21.2 4.2 21.5 4.3Q21.7 4.3 22 4.3Q22.8 4.4 23.3 5Q23.8 5.6 24.1 6.3Q24.4 6.9 24.6 7.7Q24.8 8.4 24.9 9.2Q24.9 10 25 10.8Q25 11.7 25 12.6Q25 13.6 24.9 14.5Q24.8 15.4 24.6 16.4Q24.4 17.4 23.9 18.2Q23.4 18.8 22.8 19.2Q22.2 19.7 21.6 19.8Q20.9 19.9 20.3 19.8Q19.6 19.8 19 19.4Q18.5 19.1 18.1 18.6Q17.8 18.1 17.5 17.4Q17.1 16.5 17 15.4Q17 14.6 16.9 13.7Q16.9 12.9 16.9 12Q16.9 10.9 17 9.7Q17.1 9.2 17.1 8.8Q17.1 8.3 17.2 7.9Q17.3 7.5 17.4 7.2Q17.4 6.9 17.6 6.5Q17.8 6.2 17.9 5.9Q18.1 5.6 18.4 5.3Q19.3 4.4 20.5 4.3Q20.6 4.3 20.7 4.3Q20.9 4.3 21 4.2ZM31.2 10.5Q31.3 10.5 31.4 10.5Q31.5 10.6 31.6 10.6Q31.7 10.6 31.8 10.6Q31.9 10.6 32 10.6Q32.3 10.7 32.5 10.8Q32.7 10.9 32.8 11.1Q33 11.3 33 11.6Q33 11.8 32.9 11.9Q32.9 12.1 32.9 12.2Q32.9 12.4 32.8 12.6Q32.8 12.8 32.6 12.9Q32.3 13.1 32.1 13.1Q31.7 13.2 31.3 13.1Q30.8 13.1 30.5 13.1Q30.4 13.1 30.4 13.2H30.4L30.4 13.2V13.2Q30.4 13.5 30.4 13.8Q30.4 14.2 30.4 14.5Q30.4 14.9 30.4 15.2Q30.4 15.6 30.4 15.8Q30.4 16.9 30.4 17.9V18.2Q30.4 18.5 30.4 18.8Q30.4 19.1 30.3 19.4Q30.3 19.7 30.2 20Q30.1 20.3 29.9 20.4Q29.7 20.7 29.2 20.7Q29.2 20.7 29.2 20.7Q28.7 20.7 28.4 20.4Q28.1 20.2 28 19.8Q27.8 19.4 27.8 19Q27.7 18.6 27.7 18.2V6.1Q27.7 6.1 27.7 5.9Q27.7 5.7 27.8 5.5Q27.8 5.3 27.9 5Q28 4.8 28.2 4.6Q28.3 4.4 28.6 4.4Q28.9 4.3 29.1 4.3Q29.5 4.3 29.8 4.6Q30.1 4.9 30.2 5.2Q30.2 5.5 30.3 5.9Q30.3 6 30.3 6.1Q30.3 6.5 30.3 6.8Q30.3 7.2 30.4 7.6Q30.4 7.8 30.4 8Q30.4 8.2 30.4 8.4Q30.4 8.6 30.4 8.7Q30.4 8.8 30.4 8.9V10Q30.4 10.1 30.4 10.2Q30.4 10.4 30.4 10.5Q30.4 10.5 30.6 10.5Q30.8 10.5 30.9 10.5Q31 10.5 31.1 10.5ZM20.9 17.1Q21.3 17.1 21.7 16.8Q22 16.6 22.2 16.2Q22.3 15.8 22.4 15.3Q22.6 14.3 22.6 13.3Q22.6 12.2 22.6 11.2Q22.6 10.9 22.6 10.4Q22.5 10 22.5 9.6Q22.4 9.1 22.3 8.7Q22.2 8.3 22 8Q21.8 7.7 21.6 7.5Q21.3 7.3 20.9 7.3Q20.6 7.4 20.3 7.6Q20 7.8 19.8 8.2L19.6 8.6Q19.5 9 19.4 9.4Q19.4 9.9 19.3 10.3Q19.3 10.7 19.3 11.1Q19.3 11.5 19.3 11.9Q19.3 12.3 19.3 12.7Q19.2 13.1 19.3 13.5Q19.3 14.1 19.4 14.7Q19.4 15.3 19.6 15.8Q19.8 16.4 20.1 16.7Q20.4 17.1 20.9 17.1Z'],
  ['story', '푸어스토리', 85, 'M14.3 12.9 14.5 14.2H3.4V12.6H5.1L5.7 7.1L3.7 6.9L3.9 5.6H13.8V7.5H12.1V12.8ZM7.1 7.2 6.6 12.8H10.4V7.3ZM8.3 17.3H1.4V15.8H15.9V17.4H9.7V22.1H8.3ZM18.1 13.2Q18.1 12.5 18.3 11.6Q18.5 10.8 18.9 10.1Q19.3 9.4 20.1 8.9Q20.8 8.4 21.9 8.4Q22.8 8.4 23.4 8.7Q24 9 24.5 9.5Q24.9 10 25.2 10.7Q25.4 11.3 25.5 11.9L31 11.9V6.8H32.3V20.9H31.2V13.3L25.7 13.3Q25.7 14 25.5 14.8Q25.3 15.7 24.8 16.3Q24.4 17 23.7 17.5Q23 17.9 21.9 17.9Q20.8 17.9 20.1 17.5Q19.4 17 18.9 16.3Q18.5 15.6 18.3 14.8Q18.1 13.9 18.1 13.2ZM19.5 13.2Q19.5 13.7 19.6 14.3Q19.7 14.9 20 15.4Q20.2 15.9 20.7 16.3Q21.2 16.6 21.9 16.6Q22.6 16.6 23.1 16.3Q23.6 15.9 23.8 15.4Q24.1 14.9 24.2 14.3Q24.3 13.7 24.3 13.2Q24.3 12.7 24.2 12.1Q24.1 11.5 23.8 11Q23.5 10.4 23.1 10.1Q22.6 9.8 21.9 9.8Q21.2 9.8 20.7 10.1Q20.2 10.4 20 11Q19.7 11.5 19.6 12.1Q19.5 12.7 19.5 13.2ZM37.7 14.9 41.8 10.2V6.9H43.3V10.2L47.7 14.2L47 15.3L42.7 11.5L38.8 15.9ZM49.5 20.4H35.9V19H49.5ZM64.6 13.8V15.3H60.6V18.9H67.1V20.4H52.6V18.8H59.3V15.2H55.8L55 14.3V6.7H63.4V7.8H56.4V10.1H63.9V11.3H56.4V13.8ZM70.2 8.3V7H77.1L77.5 12.1L71.2 12.8V16.1H78.4L78.5 17.4H70.4L69.6 17V11.5L76 10.9L75.8 8.3ZM81.2 18.9V4.7H82.9V18.9Z'],
];
const drawFontList = now => $('fontList').replaceChildren(...[['', '기본 (고딕)'], ['serif', '명조'], ...FONTS].map(([id, name, w, path]) => {
  const b = document.createElement('button');
  b.setAttribute('aria-label', name);
  b.setAttribute('aria-pressed', id === now);
  if (id === now) b.className = 'on';
  if (path) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    svg.setAttribute('viewBox', `0 0 ${w} 28`);
    svg.setAttribute('height', 28);
    svg.setAttribute('width', w);
    p.setAttribute('d', path);
    svg.append(p);
    b.append(svg);
  } else {
    b.textContent = name;
    if (id) b.classList.add('myeongjo');
  }
  b.onclick = run(async () => {
    if (path) {
      $('fontMsg').textContent = `'${name}' 받는 중…`;
      let ok = false;
      try { ok = (await Promise.race([document.fonts.load(`16px F-${id}`, '가'), pause(20000).then(() => [])])).length > 0; } catch {}
      if (!ok) { $('fontMsg').textContent = '글꼴을 받지 못했어요. 인터넷 연결을 확인하고 다시 눌러주세요.'; return; }
    }
    await write(s => s('kv').put(id, 'font'));
    await applyFont();
    prepare();
  });
  return b;
}));
$('openFont').onclick = () => $('fontBox').hidden = !$('fontBox').hidden;
$('openLic').onclick = run(async () => {
  const box = $('licBox');
  box.hidden = !box.hidden;
  if (!box.hidden && !box.textContent) try { box.textContent = await (await fetch('font-license.txt')).text(); } catch { box.hidden = true; say('인터넷에 연결되어 있을 때 볼 수 있어요.'); }
});
// 아이폰 커서는 '윗줄 글자 아래끝 ~ 이 줄 글자 아래끝'이라, 공책 줄을 글자 아래끝에 맞춰야 커서가 줄을 넘지 않음
function fitLines() {
  const cs = getComputedStyle($('text')), box = document.createElement('div'), ch = document.createElement('span');
  Object.assign(box.style, { position: 'absolute', top: 0, left: 0, visibility: 'hidden', fontFamily: cs.fontFamily, fontSize: cs.fontSize, fontWeight: cs.fontWeight, lineHeight: cs.lineHeight });
  ch.textContent = 'x';
  box.append(ch);
  document.body.append(box);
  const gap = Math.floor(box.getBoundingClientRect().bottom - ch.getBoundingClientRect().bottom);
  box.remove();
  $('text').style.backgroundPositionY = -Math.max(-4, Math.min(8, gap)) + 'px';
}
document.fonts.addEventListener('loadingdone', fitLines);
async function applyFont() {
  const font = await get('kv', 'font') || '', size = await get('kv', 'size') || '16';
  const root = document.documentElement.style;
  const mine = FONTS.find(f => f[0] === font);
  if (mine) root.setProperty('--font', `'F-${font}', -apple-system, sans-serif`);
  else if (font) root.setProperty('--font', "'DiaryMyeongjo', serif");
  else root.removeProperty('--font');
  // 새 글꼴은 제목과 날짜 숫자에도 씀
  for (const v of ['--title', '--head']) if (mine) root.setProperty(v, `'F-${font}', 'DiaryMyeongjo', serif`); else root.removeProperty(v);
  root.setProperty('--fs', size + 'px');
  root.setProperty('--lh', Math.round(Math.max(16, Number(size) + 1) * 1.6) + 'px'); // 일기 줄 간격
  drawFontList(font);
  $('fontNow').textContent = mine ? mine[1] : font ? '명조' : '기본 (고딕)';
  $('fontMsg').textContent = '';
  $('size').value = size;
  fitLines();
}
$('size').onchange = run(async () => {
  const v = $('size').value;
  await write(s => s('kv').put(v, 'size'));
  await applyFont();
});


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
  $('bars').textContent = total ? `기분을 남긴 날: ${total}일` : '이달에는 남긴 기분이 없어요';
  list.forEach((face, i) => {
    const row = document.createElement('div'), bar = document.createElement('progress'), n = document.createElement('span');
    row.className = 'bar';
    bar.max = total || 1;
    bar.value = count[i];
    n.textContent = count[i] + '일';
    const label = document.createElement('div'), name = document.createElement('small');
    name.textContent = MOOD_NAMES[face] || '';
    label.append(moodPic(face), name);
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
  drawFace();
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
    await write(s => { rows.forEach(([name, k, v]) => s(name).put(v, k)); s('kv').put(newMeta, 'meta'); s('kv').delete('face'); });
    face = null; // 열쇠가 바뀌었으니 얼굴 등록은 다시 해야 함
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
  if (!next || next !== $('pwNew2').value) return say('새 비밀번호를 1자 이상, 두 칸에 똑같이 넣어주세요');
  if (pwMode === 'change') {
    try { await openData(meta.check, await makeKey($('pwOld').value, meta.salt)); }
    catch { return say('현재 비밀번호가 맞지 않아요'); }
  }
  $('changePw').textContent = '변경 중… 앱을 닫지 마세요';
  try {
    const had = !!face;
    await rekey(next, false);
    $('pwOld').value = $('pwNew').value = $('pwNew2').value = '';
    drawPwMenu();
    say('새 비밀번호를 적용했어요. 백업도 다시 만들어주세요.' + (had ? `\n\n${FACE}로 열기는 꺼졌어요. 다시 켜주세요.` : ''));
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
    box.setAttribute('aria-label', `${x.name} ${ddayText(x)}, ${longDay(x.date)}로 가기`);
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
    info.textContent = `${longDay(x.date)} · ${ddayText(x)}`;
    label.append(name, info);
    label.onclick = () => editDday(x);
    const up = document.createElement('button'), del = document.createElement('button');
    up.textContent = '↑';
    up.setAttribute('aria-label', '위로');
    up.disabled = i === 0;
    up.onclick = run(() => { const list = [...ddays]; [list[i - 1], list[i]] = [list[i], list[i - 1]]; return saveDdays(list); });
    del.textContent = '삭제';
    del.className = 'sub';
    del.onclick = run(async () => {
      if (!await yes(`기념일 '${x.name}'\n삭제할까요?`, '삭제', true)) return;
      await saveDdays(ddays.filter((_, k) => k !== i));
      if (!ddEdit && !$('ddCancel').hidden) editDday();
    });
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
  if (!name || !date) return say('이름과 날짜를 모두 넣어주세요');
  const item = { name, date, type: $('ddType').value };
  await saveDdays(ddEdit ? ddays.map(x => x === ddEdit ? item : x) : [...ddays, item]);
  editDday();
});

// ---------- 목표: 일기와 따로 암호화해서 보관. 한 날은 log에 { 날짜: 횟수 }로 적음 ----------
// kind: count(횟수 채우기), week(매주 몇 번), once(한 번 이루기). from: 목표를 세운 날(그 전은 달성률에 넣지 않음)
let goals = [], goalShow = 'pct', goalBar = true, goalYear = 0, goalFrom = 'cal', goalEdit = null;
const MAX_GOALS = 5;
const el = (tag, cls, text) => { const x = document.createElement(tag); if (cls) x.className = cls; if (text !== undefined) x.textContent = text; return x; };
const dayOf = n => new Date(n * 86400000).toISOString().slice(0, 10);
const monday = n => n - (n + 3) % 7; // 1970-01-01은 목요일
const doneSum = (g, a, b) => Object.entries(g.log).reduce((n, [d, c]) => dayNum(d) >= a && dayNum(d) <= b ? n + c : n, 0);
const pctText = r => (r < 1 ? Math.min(99, Math.round(r * 100)) : Math.round(r * 100)) + '%'; // 다 하기 전에 100%로 보이지 않게
const goalsOf = y => goals.filter(g => g.year === y);
// 12월에 올해 목표가 없으면 내년 목표를 보여줌
function mainYear() {
  const t = new Date(), y = t.getFullYear();
  return !goalsOf(y).length && (t.getMonth() === 11 || goalsOf(y + 1).length) ? y + 1 : y;
}
// 지금 상태: rate(0~1), pct·num(보여줄 글자), week(이번 주 횟수), pace(지금쯤이면 채웠을 비율)
function goalState(g) {
  const first = dayNum(`${g.year}-01-01`), last = dayNum(`${g.year}-12-31`), today = dayNum(ymd(new Date()));
  const start = Math.min(Math.max(first, dayNum(g.from)), ...Object.keys(g.log).map(dayNum)), now = Math.min(today, last);
  const sum = doneSum(g, first, last), soon = today < first, over = today > last;
  if (g.kind === 'once') return { rate: sum ? 1 : 0, num: sum ? '이룸' : '아직', pct: sum ? '100%' : '0%', full: !!sum, soon, over, left: last - today };
  if (g.kind === 'count') {
    const rate = Math.min(1, sum / g.goal), pace = soon ? 0 : Math.min(1, (now - start + 1) / (last - start + 1));
    return { rate, sum, pace, want: Math.floor(g.goal * pace), pct: pctText(sum / g.goal), num: `${sum}/${g.goal}${g.unit}`, full: sum >= g.goal, soon, over };
  }
  // 매주: 1년(52주) 중 지킨 주. 도중에 세운 목표는 그때부터 남은 주로 셈
  const all = Math.max(1, Math.floor((last - start + 1) / 7));
  let kept = 0;
  for (let m = monday(start); m <= now; m += 7) if (doneSum(g, Math.max(m, start), Math.min(m + 6, last)) >= g.goal) kept++;
  kept = Math.min(kept, all);
  const week = soon || over ? 0 : doneSum(g, Math.max(monday(today), first), Math.min(monday(today) + 6, last));
  return { rate: kept / all, kept, all, week, pct: pctText(kept / all), num: `${kept}/${all}주`, soon, over };
}
async function loadGoals() {
  goalBar = await get('kv', 'goalbar') !== 'off';
  goalShow = await get('kv', 'goalnum') || 'pct';
  $('goalBarOn').checked = goalBar;
  $('goalShow').value = goalShow;
  const rec = await get('kv', 'goal');
  try { goals = rec ? await parse(rec) : []; } catch { goals = []; } // 목표를 못 열어도 일기는 열리게
  drawGoalBar();
}
// 일기 저장과 같은 줄에 세워서 차례로 저장. make는 지금 목록을 받아 새 목록을 돌려줌
function saveGoals(make) {
  const job = saving.catch(() => {}).then(async () => {
    const list = make(goals), locked = await lockData(enc.encode(JSON.stringify(list)));
    await write(s => s('kv').put(locked, 'goal'));
    goals = list;
  });
  saving = job;
  return job.then(() => { drawGoalBar(); if (!$('goals').hidden) drawGoals(); if (!$('editor').hidden) drawGoalToday(); })
    .catch(() => say('목표를 저장하지 못했어요. 폰의 저장 공간을 확인하고 다시 해주세요.'));
}
const setDone = (id, d, how) => saveGoals(list => list.map(g => {
  if (g.id !== id) return g;
  const log = { ...g.log }, n = how(log[d] || 0);
  if (n > 0) log[d] = n; else delete log[d];
  return { ...g, log };
}));
const flip = n => n ? 0 : 1;
// 백업 합치기: 없는 목표는 더하고, 같은 목표는 한 날을 모두 모음
function joinGoals(now, old) {
  const list = now.map(g => {
    const o = old.find(x => x.id === g.id);
    if (!o) return g;
    const log = { ...o.log };
    for (const [d, n] of Object.entries(g.log)) log[d] = Math.max(n, log[d] || 0);
    return { ...g, log };
  });
  return [...list, ...old.filter(o => !now.some(g => g.id === o.id))];
}
// 달력 위 막대: 못 이룬 목표부터. 4개부터는 옆으로 밀어서 봄
function drawGoalBar() {
  const line = $('goalLine'), at = line.scrollLeft;
  const list = goalsOf(mainYear()).map(g => [g, goalState(g)]).sort((a, b) => !!a[1].full - !!b[1].full);
  line.hidden = !goalBar || !list.length;
  line.classList.toggle('many', list.length > 3);
  line.replaceChildren(...list.map(([g, s]) => {
    const box = el('button'), t = el('em'), bar = el('i'), now = goalShow === 'num' ? s.num : s.pct;
    t.append(el('span', '', g.name), el('b', '', now));
    bar.style.setProperty('--w', s.rate * 100 + '%');
    box.append(t, bar);
    box.setAttribute('aria-label', `${g.name} ${now}, 목표 보기`);
    box.onclick = () => openGoals('cal');
    return box;
  }));
  line.scrollLeft = at;
  goalEdges();
}
// 옆에 더 있는 쪽 끝을 흐리게
function goalEdges() {
  const m = $('goalLine');
  m.classList.toggle('left', m.scrollLeft > 6);
  m.classList.toggle('right', m.scrollLeft < m.scrollWidth - m.clientWidth - 6);
}
$('goalLine').addEventListener('scroll', goalEdges, { passive: true });
new ResizeObserver(goalEdges).observe($('goalLine')); // 달력이 보이는 순간에도 다시 맞춤
// 일기 쓰는 화면: 그날 한 것 누르기
function drawGoalToday() {
  const now = ymd(new Date());
  const list = day > now ? [] : goalsOf(Number(day.slice(0, 4))).filter(g => g.kind !== 'once' || g.log[day] || !Object.keys(g.log).length);
  // 새해 목표를 미리 세운 연말에는 언제부터 체크하는지 알려줌
  const next = list.length || day.slice(0, 4) !== now.slice(0, 4) || day > now ? [] : goalsOf(Number(now.slice(0, 4)) + 1);
  $('goalToday').hidden = !list.length && !next.length;
  if (next.length) {
    const row = el('div');
    row.append(...next.map(g => { const b = el('button', '', g.name); b.disabled = true; return b; }));
    $('goalToday').replaceChildren(el('small', '', `${next[0].year}년 목표는 1월 1일부터 체크할 수 있어요`), row);
  }
  if (!list.length) return;
  const row = el('div');
  row.append(...list.map(g => {
    const n = g.log[day] || 0, b = el('button', n ? 'on' : '', (n ? '✓ ' : '') + g.name + (n > 1 ? ` ${n}${g.unit || '번'}` : ''));
    b.setAttribute('aria-pressed', !!n);
    b.onclick = () => setDone(g.id, day, flip);
    return b;
  }));
  $('goalToday').replaceChildren(el('small', '', day === now ? '오늘 한 것' : '이날 한 것'), row);
}
// 목표 화면
function goalNote(g, s) {
  if (s.soon) return `${g.kind === 'week' ? `일주일에 ${g.goal}번, ` : ''}1월 1일부터 시작해요`;
  if (g.kind === 'once') {
    const d = Object.keys(g.log)[0];
    return d ? `${md(d)}에 이뤘어요` : s.over ? '이루지 못했어요' : s.left ? `아직이에요. 올해가 ${s.left}일 남았어요` : '아직이에요. 오늘이 올해 마지막 날이에요';
  }
  if (g.kind === 'week') return (s.over ? '' : `이번 주 ${s.week}/${g.goal}번. `) + `${s.all}주 중 ${s.kept}주를 지켰어요`;
  if (s.full) return `${s.sum}${g.unit} 채웠어요. 목표를 이뤘어요!`;
  if (s.over) return `${g.goal}${g.unit} 중 ${s.sum}${g.unit} 했어요`;
  return `${s.sum}${g.unit} 했어요. ` + (s.sum >= s.want ? '지금 속도면 충분해요' : `지금쯤 ${s.want}${g.unit}이면 좋아요`);
}
function drawGoals() {
  const list = goalsOf(goalYear), now = ymd(new Date());
  $('goalTitle').textContent = `${goalYear}년 목표`;
  $('goalList').replaceChildren(...list.map((g, i) => {
    const s = goalState(g), box = el('div', 'goal'), top = el('div', 'gtop'), name = el('button', 'gname', g.name);
    name.setAttribute('aria-label', `${g.name} 수정`);
    name.onclick = () => editGoal(g);
    top.append(name);
    box.append(top);
    if (g.kind === 'once') {
      const b = el('button', s.full ? 'tick on' : 'tick', s.full ? '✓' : ''), d = Object.keys(g.log)[0];
      b.setAttribute('aria-label', `${g.name} ${s.full ? '이룸 취소' : '이룸'}`);
      b.disabled = s.soon || (s.over && !d);
      b.onclick = () => setDone(g.id, d || now, flip);
      top.append(b);
    } else top.append(el('b', '', goalShow === 'num' ? s.num : s.pct));
    if (g.kind === 'count' && !s.soon) {
      const row = el('div', 'gcount'), bar = el('div', 'gbar'), less = el('button', '', '−'), more = el('button', '', '+'), last = Object.keys(g.log).sort().pop();
      bar.style.setProperty('--w', s.rate * 100 + '%');
      if (!s.over && !s.full) { const p = el('i'); p.style.left = s.pace * 100 + '%'; bar.append(p); }
      less.setAttribute('aria-label', `${g.name} 하나 빼기`);
      more.setAttribute('aria-label', `${g.name} 하나 더하기`);
      less.disabled = !last; more.disabled = s.over;
      less.onclick = () => setDone(g.id, last, n => n - 1); // 가장 최근에 한 것부터 뺌
      more.onclick = () => setDone(g.id, now, n => n + 1);
      row.append(less, bar, more);
      box.append(row);
    }
    if (g.kind === 'week' && !s.over && !s.soon) {
      const row = el('div', 'gweek'), m = monday(dayNum(now));
      [...'월화수목금토일'].forEach((t, k) => {
        const d = dayOf(m + k), n = g.log[d], b = el('button', n ? 'on' : '', t);
        b.setAttribute('aria-label', `${md(d)} ${g.name}`);
        b.setAttribute('aria-pressed', !!n);
        b.disabled = d > now || Number(d.slice(0, 4)) !== g.year;
        b.onclick = () => setDone(g.id, d, flip);
        row.append(b);
      });
      box.append(row);
    }
    box.append(el('p', '', goalNote(g, s)));
    return box;
  }));
  $('goalEmpty').hidden = !!list.length || !$('goalForm').hidden;
  $('goalAdd').hidden = !$('goalForm').hidden || list.length >= MAX_GOALS;
  $('goalAdd').textContent = `+ 목표 추가${list.length ? ` (${list.length}/${MAX_GOALS})` : ''}`;
}
function goalKind() {
  const k = $('gKind').value;
  $('gNumBox').hidden = k !== 'count';
  $('gWeekBox').hidden = k !== 'week';
  $('gName').placeholder = { count: '목표 이름 (예: 책 읽기)', week: '목표 이름 (예: 운동)', once: '목표 이름 (예: 운전면허 따기)' }[k];
}
$('gKind').onchange = goalKind;
// g가 있으면 그 목표 수정, 없으면 새 목표
function editGoal(g) {
  goalEdit = g || null;
  $('gName').value = g ? g.name : '';
  $('gKind').value = g ? g.kind : 'count';
  $('gKind').disabled = !!g; // 적어 둔 기록이 있어서 종류는 못 바꿈
  $('gNum').value = g && g.kind === 'count' ? g.goal : '';
  $('gUnit').value = g && g.kind === 'count' ? g.unit : '';
  $('gWeek').value = g && g.kind === 'week' ? g.goal : 3;
  $('gSave').textContent = g ? '수정 저장' : '추가하기';
  $('gDel').hidden = !g;
  $('goalForm').hidden = false;
  goalKind();
  drawGoals();
  $('goalForm').scrollIntoView({ block: 'center' });
}
const closeForm = () => { goalEdit = null; $('goalForm').hidden = true; drawGoals(); };
$('goalAdd').onclick = () => editGoal();
$('gCancel').onclick = closeForm;
$('gSave').onclick = run(async () => {
  const name = $('gName').value.trim(), kind = $('gKind').value, n = kind === 'count' ? Math.floor(Number($('gNum').value)) : kind === 'week' ? Number($('gWeek').value) : 1;
  if (!name) return say('목표 이름을 넣어주세요');
  if (!(n >= 1 && n <= 9999)) return say('몇 번 할지 1부터 9999 사이 숫자로 넣어주세요');
  const body = { name, goal: n, unit: kind === 'count' ? $('gUnit').value.trim() || '번' : '' }, old = goalEdit, year = goalYear;
  await saveGoals(list => old ? list.map(g => g.id === old.id ? { ...g, ...body } : g) : [...list, { id: crypto.randomUUID(), kind, year, from: ymd(new Date()), log: {}, ...body }]);
  closeForm();
});
$('gDel').onclick = run(async () => {
  const g = goalEdit;
  if (!g || !await yes(`목표 '${g.name}'\n삭제할까요? 지금까지 한 기록도 지워지고 되돌릴 수 없어요.`, '삭제', true)) return;
  await saveGoals(list => list.filter(x => x.id !== g.id));
  closeForm();
});
const openGoals = from => { goalFrom = from; goalYear = mainYear(); show('goals'); closeForm(); };
$('openGoal').onclick = () => openGoals('settings');
$('closeGoals').onclick = () => show(goalFrom);
$('goalPrev').onclick = () => { goalYear--; closeForm(); };
$('goalNext').onclick = () => { goalYear++; closeForm(); };
$('goalBarOn').onchange = async () => { goalBar = $('goalBarOn').checked; await write(s => s('kv').put(goalBar ? 'on' : 'off', 'goalbar')); drawGoalBar(); };
$('goalShow').onchange = async () => { goalShow = $('goalShow').value; await write(s => s('kv').put(goalShow, 'goalnum')); drawGoalBar(); };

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
  $('found').textContent = words.length ? (found.length ? `일기 ${found.length}개` : '찾는 일기가 없어요') : allTags.length ? '' : '일기에 ‘#여행’처럼 쓰면 여기에 태그가 모여요';
  $('results').textContent = '';
  const more = from => found.slice(from, from + 60).forEach(e => {
    const b = document.createElement('button'), title = document.createElement('b'), body = document.createElement('span');
    const text = e.text.normalize('NFC').trim(), at = Math.max(0, norm(text).indexOf(words[0]) - 20);
    title.textContent = `${longDay(e.d)} `;
    if (e.mood) title.append(moodPic(e.mood));
    paintText(body, (at ? '…' : '') + text.slice(at, at + 90) + (text.length > at + 90 ? '…' : ''), words);
    b.append(title, body);
    b.onclick = run(async () => { const y = scrollY; await openDay(e.d); backTo = { id: 'search', y }; });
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

$('openSet').onclick = () => { drawPwMenu(); askKeep().catch(() => {}); $('spaceBox').hidden = true; $('share').hidden = true; showVer().catch(() => {}); show('settings'); };
$('closeSet').onclick = () => show('cal');
// 오른쪽으로 밀면 닫기 (설정·검색은 달력으로, 나머지는 설정으로)
for (const [id, close] of [['settings', 'closeSet'], ['search', 'closeSearch'], ['stats', 'closeStats'], ['gallery', 'closeGallery'], ['trash', 'closeTrash'], ['goals', 'closeGoals']]) {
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
// 만들기만 하고 끝난 줄 알지 않게, 바로 저장하도록 물어봄
function askSave() {
  choose(`파일을 만들었어요 (${sizeText(backupFile.size)}).\n저장까지 해야 끝나요.`, [['파일 저장하기', '아이폰은 ‘파일에 저장’을 골라주세요', true], ['나중에', '', false, true]]).then(v => v && $('share').click());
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
      wait(`백업 만드는 중… 사진·영상 ${i + 1}/${ids.length}`);
      head.media.push({ k: id, ...await add(await get('media', mk(id))) });
    }
    for (const k of SECRETS) {
      const v = await get('kv', k);
      if (v) head[k] = await add(v);
    }
    for (const k of ['ink', 'accent', 'font', 'size', 'preset', 'orig', 'theme', 'moods', 'moodpic', 'goalbar', 'goalnum']) head[k] = await get('kv', k);
    const json = enc.encode(JSON.stringify(head));
    await out.add(json);
    await out.add(new Uint32Array([json.length]));
    const done = await out.done();
    readyToShare(new File([done], `diary-${ymd(new Date())}.diary`, { type: 'application/octet-stream' }), 'backup');
    askSave();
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
  if (!await yes('텍스트 파일은 암호화되지 않아서 파일을 가진 사람은 누구나 읽을 수 있어요. 만들까요?', '만들기')) return;
  let out = '여느 날\n';
  for (const d of await keys('entries')) {
    const e = await readEntry(d);
    const count = t => e.media.filter(m => m.type.startsWith(t)).length;
    const extra = [count('image') && `사진 ${count('image')}장`, count('video') && `영상 ${count('video')}개`].filter(Boolean).join(', ');
    out += `\n──────────\n${longDay(d)} (${dow(d)}) ${e.mood || ''}\n\n${e.text.trim()}\n${extra ? `[${extra}]\n` : ''}`;
  }
  readyToShare(new File(['\ufeff' + out], `diary-${ymd(new Date())}.txt`, { type: 'text/plain' }), 'text');
  askSave();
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
// ---------- 안내창: 앱 색을 따르는 창 하나로 모두 보여줌. 겹치면 차례로 ----------
// 여러 개 중에 고르기: [[이름, 설명, 값, 모양('sub' 흐리게, 'danger' 빨간 글씨)]]
let line = Promise.resolve();
const choose = (msg, list, kind = '') => line = line.then(() => new Promise(ok => {
  if (document.activeElement) document.activeElement.blur(); // 키보드를 내려서 창이 가운데 보이게
  $('pickMsg').textContent = msg;
  $('pick').dataset.kind = kind;
  $('pickList').replaceChildren(...list.map(([name, info, value, look]) => {
    const b = document.createElement('button'), s = document.createElement('small');
    b.type = 'button';
    if (look) b.className = look === true ? 'sub' : look;
    s.textContent = info;
    b.append(name);
    if (info) b.append(s);
    b.onclick = () => { $('pick').hidden = true; ok(value); };
    return b;
  }));
  $('pick').hidden = false;
}));
const say = msg => choose(msg, [['확인', '', true]], 'simple');
const yes = (msg, go, red) => choose(msg, [[go, '', true, red ? 'danger' : ''], ['취소', '', false, 'sub']], 'simple');

// ---------- 백업 합치기: 지금 일기는 그대로 두고 없는 것만 더함 ----------
async function mergeBackup(head, take, test) {
  const read = async o => JSON.parse(dec.decode(await test(await take(o))));
  await saving.catch(() => {});
  const have = new Set(await keys('entries')), result = new Map(), wanted = new Map(), count = { add: 0, join: 0, same: 0 };
  wait('일기를 비교하는 중…');
  for (const o of head.entries) {
    const old = await read(o), now = have.has(o.k) ? await readEntry(o.k) : null;
    const oldMedia = old.media || [], need = oldMedia.filter(m => !now || !now.media.some(x => x.id === m.id));
    if (!now) { result.set(o.k, old); count.add++; }
    else {
      const p = now.text.trim(), q = old.text.trim();
      // 한쪽 글이 다른 쪽에 들어 있으면 긴 쪽을, 서로 다르면 둘 다 남김
      const text = p.includes(q) ? now.text : q.includes(p) ? old.text : `${now.text.trimEnd()}\n\n── 백업에 있던 글 ──\n${old.text.trim()}`;
      const mood = now.mood || old.mood || '';
      if (text === now.text && mood === (now.mood || '') && !need.length) { count.same++; continue; }
      result.set(o.k, { text, mood, media: [...now.media, ...need] });
      count.join++;
    }
    need.forEach(m => wanted.set(m.id, 1));
  }
  // 첨부: 필요한 것만 지금 비밀번호로 다시 잠가서 넣음
  const stored = new Set(await mediaIds()), added = [];
  try {
    for (const [i, o] of head.media.entries()) {
      wait(`합치는 중… 사진·영상 ${i + 1}/${head.media.length}\n앱을 닫지 마세요`);
      const v = await take(o);
      if (!wanted.has(o.k) || stored.has(o.k)) continue;
      const locked = await lockData(await test(v));
      await write(s => s('media').put(locked, mk(o.k)));
      added.push(o.k);
    }
    let dates = null, aims = null;
    for (const k of SECRETS) {
      if (!head[k]) continue;
      const v = await take(head[k]);
      if (k === 'goal') { aims = await lockData(enc.encode(JSON.stringify(joinGoals(goals, JSON.parse(dec.decode(await test(v))))))); continue; }
      if (k !== 'dday') continue;
      const more = JSON.parse(dec.decode(await test(v))).filter(x => !ddays.some(y => y.name === x.name && y.date === x.date));
      if (more.length) dates = await lockData(enc.encode(JSON.stringify([...ddays, ...more])));
    }
    // 되살아난 첨부는 휴지통에서 뺌 (휴지통을 비울 때 같이 지워지지 않게)
    const bin = await readTrash(), left = bin.map(t => ({ ...t, entry: { ...t.entry, media: t.entry.media.filter(m => !wanted.has(m.id)) } })).filter(t => t.entry.text.trim() || t.entry.media.length || t.entry.mood);
    const newBin = JSON.stringify(left) === JSON.stringify(bin) ? null : await lockTrash(left);
    const rows = [];
    for (const [d, e] of result) rows.push([d, await lockData(enc.encode(JSON.stringify(e)))]);
    // 마지막에 한 번에: 전부 성공하거나 지금 일기 그대로
    await write(s => {
      rows.forEach(([d, v]) => s('entries').put(v, d));
      if (dates) s('kv').put(dates, 'dday');
      if (aims) s('kv').put(aims, 'goal');
      if (newBin) s('kv').put(newBin, 'trash');
    });
  } catch (err) {
    if (added.length) await write(s => added.forEach(k => s('media').delete(mk(k)))).catch(() => {});
    throw err;
  } finally { wait(); }
  await loadDdays();
  await loadGoals();
  await drawCalendar();
  say(`합쳤어요. 새로 들어온 일기 ${count.add}개, 내용을 더한 일기 ${count.join}개, 그대로인 일기 ${count.same}개예요.`);
}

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
  let newKey, msg = '백업할 때 쓰던 비밀번호를 넣어주세요. 맞아야 불러올 수 있어요.';
  while (!newKey) {
    const pw = head.open ? NO_PW : await askPassword(msg);
    if (pw === null) return;
    const k = await makeKey(pw, newMeta.salt);
    try { await openData(newMeta.check, k); newKey = k; }
    catch { if (head.open) throw new Error('백업 파일이 손상됐어요'); msg = '비밀번호가 맞지 않아요. 다시 넣어주세요. 지금 일기는 그대로 있어요.'; }
  }
  const dates = head.entries.map(e => e.k).sort();
  const range = dates.length ? `일기 ${dates.length}개 (${longDay(dates[0])} ~ ${longDay(dates[dates.length - 1])})` : '일기 0개';
  const test = v => openData(v, newKey).catch(() => { throw new Error('백업 파일이 손상됐어요. 지금 일기는 그대로 있어요.'); });
  const how = !meta ? (await yes(`백업 내용\n${range}\n\n불러올까요?`, '불러오기') ? 'swap' : null) : await choose(`백업 내용\n${range}`, [
    ...(key ? [['합치기 (추천)', '지금 일기는 그대로 두고, 없는 것만 더해요', 'merge']] : []),
    ['통째로 바꾸기', key ? '지금 일기를 모두 지우고 백업 내용으로 바꿔요' : '지금 일기를 모두 지워요. 합치려면 먼저 비밀번호로 연 다음 설정에서 불러오세요', 'swap', true],
    ['취소', '', null, true]]);
  if (!how) return;
  if (how === 'merge') return mergeBackup(head, take, test);
  if (meta && !await yes('지금 앱에 있는 일기를 모두 지우고 바꿀까요?\n되돌릴 수 없어요.', '모두 지우고 바꾸기', true)) return;
  try {
    // 2) 옆에 쌓아두면서 제대로 열리는지 확인
    await saving.catch(() => {});
    wait('불러오는 중…');
    const rows = [];
    for (const o of head.entries) { const v = await take(o); await test(v); rows.push(['entries', o.k, v]); }
    for (const [i, o] of head.media.entries()) {
      wait(`불러오는 중… 사진·영상 ${i + 1}/${head.media.length}`);
      const v = await take(o);
      await test(v);
      await write(s => s('media').put(v, newMeta.ns + o.k));
    }
    for (const k of SECRETS) if (head[k]) { const v = await take(head[k]); await test(v); rows.push(['kv', k, v]); }
    for (const k of ['ink', 'accent', 'font', 'size', 'preset', 'orig', 'theme', 'moods', 'moodpic', 'goalbar', 'goalnum']) if (head[k]) rows.push(['kv', k, head[k]]);
    // 3) 바꿔치기: 전부 성공하거나 지금 일기 그대로
    await write(s => {
      s('kv').clear();
      s('entries').clear();
      s('kv').put(newMeta, 'meta');
      rows.forEach(([name, k, v]) => s(name).put(v, k));
    });
    face = null;
    key = newKey;
    meta = newMeta;
  } finally {
    wait();
    await dropStray().catch(() => {});
  }
  sel = null;
  $('lock').classList.remove('photo');
  await enter();
  say('불러왔어요.');
}));

// ---------- 용량 보기 ----------
const sizeText = n => !n ? '0KB' : n < 1e6 ? `${Math.max(1, Math.round(n / 1e3))}KB` : n < 1e9 ? `${(n / 1e6).toFixed(n < 1e7 ? 1 : 0)}MB` : `${(n / 1e9).toFixed(1)}GB`;
$('openSpace').onclick = run(async () => {
  const box = $('spaceBox');
  if (!box.hidden) { box.hidden = true; return; }
  const kind = new Map(), sum = { image: [0, 0], video: [0, 0], bin: [0, 0] }, files = [];
  for (const e of await readAll()) for (const m of e.media) kind.set(m.id, [m.type.startsWith('video') ? 'video' : 'image', e.d]);
  for (const t of await readTrash()) for (const m of t.entry.media) if (!kind.has(m.id)) kind.set(m.id, ['bin']);
  try {
    const ids = await mediaIds();
    for (const [i, id] of ids.entries()) {
      if (i % 10 === 0) wait(`확인하는 중… ${i}/${ids.length}`);
      const n = (await get('media', mk(id))).data.byteLength, [type, d] = kind.get(id) || ['bin'];
      sum[type][0]++;
      sum[type][1] += n;
      if (d) files.push([n, type, d]);
    }
  } finally { wait(); }
  const dl = document.createElement('dl');
  const line = (name, value, cls) => { const t = document.createElement('dt'), v = document.createElement('dd'); t.textContent = name; v.textContent = value; if (cls) t.className = v.className = cls; dl.append(t, v); };
  line(`사진 ${sum.image[0]}장`, sizeText(sum.image[1]));
  line(`영상 ${sum.video[0]}개`, sizeText(sum.video[1]));
  if (sum.bin[0]) line(`휴지통에 있는 파일 ${sum.bin[0]}개`, sizeText(sum.bin[1]));
  line('합계', sizeText(sum.image[1] + sum.video[1] + sum.bin[1]), 'sum');
  box.replaceChildren(dl);
  const big = files.sort((p, q) => q[0] - p[0]).slice(0, 3);
  if (big.length) {
    const p = document.createElement('p');
    p.textContent = '용량이 큰 파일 (누르면 그날 일기로 이동해요)';
    box.append(p, ...big.map(([n, type, d]) => {
      const b = document.createElement('button'), s = document.createElement('span');
      s.textContent = `${longDay(d)} ${type === 'video' ? '영상' : '사진'}`;
      b.append(s, sizeText(n));
      b.onclick = run(async () => { await goDay(d); await openDay(d); });
      return b;
    }));
  }
  box.hidden = false;
});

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
    title.textContent = `${longDay(t.d)} `;
    if (t.entry.mood) title.append(moodPic(t.entry.mood), ' ');
    left.textContent = `${t.entry.cut ? '지우기 전 글 · ' : ''}${Math.max(1, Math.ceil(30 - (Date.now() - t.at) / DAY))}일 남음`;
    text.textContent = [t.entry.text.trim().slice(0, 80), t.entry.media.length && `사진·영상 ${t.entry.media.length}개`].filter(Boolean).join(' · ');
    back.textContent = '되살리기';
    back.onclick = run(() => revive(t.id));
    del.textContent = '완전히 삭제';
    del.className = 'sub';
    del.onclick = run(async () => {
      if (!await yes('완전히 삭제할까요?\n되돌릴 수 없어요.', '완전히 삭제', true)) return;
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
  if (!await yes('휴지통을 모두 비울까요?\n되돌릴 수 없어요.', '비우기', true)) return;
  const list = await readTrash();
  await removeTrash(list, list);
  await drawTrash();
});

// ---------- 사진 크게 보기 ----------
let vItems = [], vAt = 0, vDrop = null, vMove = null;
const slides = new Map(); // 지금 사진과 양옆 한 장씩만 펼쳐 둠
function dropSlide(i) {
  const s = slides.get(i);
  if (!s) return;
  slides.delete(i);
  if (s.url) URL.revokeObjectURL(s.url);
  s.box.remove();
}
// 지금 사진을 가운데 두고 dx만큼 옆으로 민 모습
function place(dx = 0, ms = 0) {
  slides.forEach((s, i) => {
    s.box.style.transition = ms ? `transform ${ms}ms cubic-bezier(.2,.8,.3,1)` : 'none';
    s.box.style.transform = `translateX(calc(${(i - vAt) * 105}% + ${dx}px))`;
  });
}
async function fillSlide(i) {
  const s = slides.get(i), m = vItems[i], clip = m.type.startsWith('video');
  if (!s || s.full || (clip && i !== vAt)) return; // 영상은 그 차례가 됐을 때만 불러옴
  s.full = true;
  let blob;
  try { blob = m.blob || await loadMedia(m); } catch { s.box.textContent = '파일을 열지 못했어요'; return; }
  if (slides.get(i) !== s) return; // 그사이 다른 사진으로 넘어감
  const el = document.createElement(clip ? 'video' : 'img');
  s.url = el.src = URL.createObjectURL(blob);
  if (clip) el.controls = el.playsInline = true;
  s.box.replaceChildren(el);
}
function drawViewer() {
  const m = vItems[vAt];
  zoom = { s: 1, x: 0, y: 0 };
  $('vPrev').hidden = vAt === 0;
  $('vNext').hidden = vAt >= vItems.length - 1;
  $('vCount').textContent = `${vAt + 1} / ${vItems.length}`;
  $('vCount').hidden = vItems.length < 2;
  $('vDel').hidden = !vDrop;
  $('vDay').hidden = !m.d;
  $('vDay').textContent = m.d ? `${Number(m.d.slice(5, 7))}월 ${Number(m.d.slice(8))}일 일기 보기` : '';
  // 멀어진 사진은 치우고, 지나간 영상은 멈춤
  for (const i of [...slides.keys()]) if (Math.abs(i - vAt) > 1 || (i !== vAt && vItems[i].type.startsWith('video'))) dropSlide(i);
  for (const i of [vAt, vAt - 1, vAt + 1]) if (vItems[i] && !slides.has(i)) {
    const box = document.createElement('div');
    box.className = 'slide';
    box.textContent = vItems[i].type.startsWith('video') ? '▶ 영상' : '불러오는 중…';
    slides.set(i, { box });
    $('vStage').append(box);
  }
  slides.forEach((s, i) => { const img = s.box.querySelector('img'); if (img) img.style.transform = ''; s.box.classList.toggle('now', i === vAt); });
  place();
  (async () => { for (const i of [vAt, vAt + 1, vAt - 1]) if (slides.has(i)) await fillSlide(i); })().catch(() => {});
}
function openViewer(items, at, drop = null) { vItems = items; vAt = at; vDrop = drop; $('viewer').hidden = false; drawViewer(); }
function clearSlides() { if (vMove) clearTimeout(vMove.timer); vMove = null; [...slides.keys()].forEach(dropSlide); }
function closeViewer() {
  clearSlides();
  $('viewer').hidden = true;
}
// n장 옆으로 미끄러져 넘어감 (0이면 제자리로)
function turnTo(n) {
  landTurn();
  if (!vItems[vAt + n]) n = 0;
  const ms = calm.matches ? 0 : 280;
  place(-n * 1.05 * $('vStage').clientWidth, ms);
  vMove = { n, timer: setTimeout(landTurn, ms) };
}
function landTurn() {
  if (!vMove) return;
  const { n, timer } = vMove;
  clearTimeout(timer);
  vMove = null;
  vAt += n;
  if (n) drawViewer(); else place();
}
$('vClose').onclick = closeViewer;
$('vPrev').onclick = () => turnTo(-1);
$('vNext').onclick = () => turnTo(1);
$('vDel').onclick = async () => {
  landTurn();
  const { id } = vItems[vAt];
  if (!await vDrop(id)) return;
  vItems = vItems.filter(m => m.id !== id);
  clearSlides();
  if (!vItems.length) return closeViewer();
  vAt = Math.min(vAt, vItems.length - 1);
  drawViewer();
};
$('vDay').onclick = run(async () => { const d = vItems[vAt].d; closeViewer(); closeGallery(); await goDay(d); await openDay(d); });
// 두 손가락으로 확대, 한 손가락으로 옮기기, 두 번 눌러 확대, 확대 안 했을 때 옆으로 밀면 넘기기
let zoom = { s: 1, x: 0, y: 0 }, grip = null, lastTap = 0;
const vImg = () => $('vStage').querySelector('.now img');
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
// 영상 아래쪽의 재생 막대를 만질 때는 넘기지 않음
const onBar = e => { if (e.target.tagName !== 'VIDEO') return false; const r = e.target.getBoundingClientRect(); return e.touches[0].clientY > r.bottom - 70; };
$('vStage').addEventListener('touchstart', e => {
  landTurn();
  grip = hold(e.touches);
  if (e.touches.length > 1 && press && press.way === 'x') place(); // 밀다가 두 손가락이 되면 제자리로
  press = e.touches.length === 1 ? { ...finger(e.touches[0]), flat: zoom.s === 1 && !onBar(e), at: Date.now() } : null;
}, { passive: true });
$('vStage').addEventListener('touchmove', e => {
  if (!grip) return;
  e.preventDefault();
  const now = hold(e.touches);
  if (now.two !== grip.two) { grip = now; return; }
  if (!grip.two && press && press.flat) {
    const dx = now.x - press.x, dy = now.y - press.y;
    if (!press.way && Math.hypot(dx, dy) > 8) press.way = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
    if (press.way === 'x') place(vItems[vAt + (dx < 0 ? 1 : -1)] ? dx : dx / 3); // 끝에서는 조금만 끌려옴
    return;
  }
  if (!vImg()) return;
  const z = grip.z, s = grip.two ? Math.min(6, Math.max(1, z.s * now.gap / grip.gap)) : z.s;
  if (grip.two || z.s > 1) setZoom(s, now.x - (grip.x - z.x) * s / z.s, now.y - (grip.y - z.y) * s / z.s);
}, { passive: false });
$('vStage').addEventListener('touchend', e => {
  const from = press;
  grip = hold(e.touches);
  press = null;
  if (e.touches.length || !from) return;
  const p = finger(e.changedTouches[0]), dx = p.x - from.x;
  if (from.way === 'x') {
    // 충분히 밀었거나 빠르게 튕기면 넘김
    const far = Math.abs(dx) > $('vStage').clientWidth * 0.25, quick = Math.abs(dx) > 30 && Date.now() - from.at < 350;
    return turnTo(far || quick ? (dx < 0 ? 1 : -1) : 0);
  }
  if (e.target.tagName === 'VIDEO' || Math.hypot(dx, p.y - from.y) >= 10) return;
  if (Date.now() - lastTap > 350) { lastTap = Date.now(); return; }
  lastTap = 0;
  if (zoom.s > 1) setZoom(1, 0, 0);
  else setZoom(2.5, -p.x * 1.5, -p.y * 1.5);
});
$('vStage').addEventListener('touchcancel', () => { grip = press = null; if (!vMove) place(); });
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
  $('galMsg').textContent = items.length ? `사진·영상 ${items.length}개` : '이달에는 사진이 없어요';
  const tiles = items.map((x, i) => {
    const b = document.createElement('button'), tag = document.createElement('small');
    b.setAttribute('aria-label', `${longDay(x.d)} ${x.type.startsWith('video') ? '영상' : '사진'}`);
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

// ---------- 갤럭시의 뒤로가기: 앱을 끄지 않고 열린 화면을 하나씩 닫음 ----------
// 열린 화면 수만큼 방문 기록을 쌓아 두고, 뒤로가기로 하나 빠지면 맨 위 화면을 닫음.
// 아이폰은 화면 가장자리 밀기와 겹치므로 쓰지 않음
if (/Android/.test(navigator.userAgent)) {
  const open = id => !$(id).hidden;
  const tops = () => [
    ...['settings', 'search'].filter(open).map(id => ['closeSet', 'closeSearch'][id === 'search' ? 1 : 0]),
    ...['stats', 'gallery', 'trash'].filter(open).flatMap(id => ['closeSet', { stats: 'closeStats', gallery: 'closeGallery', trash: 'closeTrash' }[id]]),
    ...(open('goals') ? [...(goalFrom === 'settings' ? ['closeSet'] : []), 'closeGoals'] : []),
    ...(open('editor') ? ['save'] : []), ...(open('viewer') ? ['vClose'] : []), ...(open('jump') ? ['jClose'] : []),
    ...(open('pick') ? [''] : []), ...(open('ask') ? ['askCancel'] : []),
  ];
  let have = history.state && history.state.n || 0, going = false, timer = 0;
  const match = () => {
    if (going || open('wait')) return;
    const want = tops().length;
    while (have < want) history.pushState({ n: ++have }, '');
    if (have > want) { going = true; history.go(want - have); }
  };
  const soon = () => { clearTimeout(timer); timer = setTimeout(match, 60); };
  addEventListener('popstate', e => {
    have = e.state && e.state.n || 0;
    if (going) { going = false; return soon(); }
    const list = tops();
    if (list.length > have && !open('wait')) {
      const id = list.pop(), b = id ? $(id) : $('pickList').lastElementChild;
      b.click();
    }
    setTimeout(soon, 400); // 닫히지 못했으면 기록을 다시 쌓음
  });
  const eye = new MutationObserver(soon);
  for (const id of ['settings', 'search', 'stats', 'gallery', 'trash', 'goals', 'editor', 'viewer', 'jump', 'pick', 'ask', 'wait']) eye.observe($(id), { attributes: true, attributeFilter: ['hidden'] });
  soon();
}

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
    if (!$('cal').hidden && !busy) { drawDdays(); drawGoalBar(); await drawCalendar(); }
    offer();
    return;
  }
  try { if (dirty) await save(); else await saving; location.reload(); }
  catch { say('저장하지 못해 잠그지 않았어요. 저장 공간을 확인해주세요.'); }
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
  '글꼴 8가지 추가',
  '백업 합치기, 용량 보기',
  '화면을 깔끔하게 정리',
  '달력과 미리보기에 연한 줄, 연·월 고르는 창을 간결하게',
  '설정을 접지 않고 한 화면에',
  '일기 쓸 때 커서가 줄을 넘지 않게',
  '설정을 분류별 상자로 나눔',
  '버튼·날짜 색을 고르면 앱 전체 색이 함께 바뀜',
  'Face ID나 지문으로 열기',
  '제목과 날짜 글씨체를 하나로',
  '일기 사진을 작게 모아 보고, 크게 볼 때 밀어서 넘기기',
  '휴지통 비우기를 위쪽으로',
  '평면 기분 그림 3가지, 설정에서 고르기',
  '달력 사진이 아래 선에 닿지 않게',
  '저장 용량 문구 다듬기',
  '달력과 미리보기를 따로 떨어진 두 장으로',
  '맞춤법과 문구 다듬기, 날짜 표시 통일',
  '갤럭시 뒤로가기, 검색으로 돌아가기, 백업 저장 안내',
  '작은 수정은 조용히, 큰 업데이트는 물어보고 적용',
  '확인하는 창도 앱 색에 맞춤',
  '목표: 일기 쓰며 체크하고, 달성률이나 개수로 보기',
  '목표를 옆으로 밀어서 보기, 매주 습관은 52주 중 지킨 주로 표시',
  '업데이트 안내 문구를 간단하게',
];
$('verNow').textContent = VERSIONS.length;
for (const v of [...VERSIONS].reverse()) {
  const li = document.createElement('li');
  li.textContent = v;
  $('verList').append(li);
}
$('openVer').onclick = () => $('verBox').hidden = !$('verBox').hidden;
// 작은 수정은 다음에 열 때 조용히 바뀌고, 큰 업데이트는 물어본 다음에만 바뀜.
// 한 번 거절하면 다시 묻지 않고, 설정의 '업데이트 확인'에서 직접 할 수 있음
let swReg, asking = false;
const myVer = VERSIONS.length;
const verState = async () => { const r = await (await caches.open('state1-diary')).match('state'); return r ? r.json() : {}; };
function askUpdate(next) {
  asking = true;
  choose(`새 업데이트가 있어요\n\n${next.note}\n\n업데이트할까요?`, [
    ['업데이트', '일기는 그대로 있어요', 'yes'],
    ['아니요', '나중에 설정 → 업데이트 확인에서 할 수 있어요', 'no', true],
  ]).then(run(async v => {
    asking = false;
    if (v === 'no') { await write(s => s('kv').put(next.big, 'saidno')); return showVer(); }
    wait('업데이트하는 중…');
    try {
      await saving.catch(() => {});
      await new Promise((ok, no) => {
        const c = new MessageChannel();
        c.port1.onmessage = ok;
        setTimeout(() => no(new Error('업데이트하지 못했어요. 앱을 완전히 껐다가 다시 해주세요. 일기는 그대로 있어요.')), 8000);
        swReg.active.postMessage('update', [c.port2]);
      });
    } catch (err) { wait(); throw err; }
    location.reload();
  }));
}
// 달력을 보고 있을 때만 물어봄 (일기를 쓰는 중에는 방해하지 않음)
async function offerBig() {
  if (!key || !swReg) return;
  const { next } = await verState();
  if (!next || next.big <= (await get('kv', 'saidno') || 0)) return;
  if (asking || busy || drag || $('cal').hidden || ['editor', 'pick', 'ask', 'jump', 'viewer', 'wait'].some(id => !$(id).hidden)) return;
  askUpdate(next);
}
const offer = () => offerBig().catch(() => {});
async function showVer() {
  const { use, next } = await verState();
  $('verMsg').textContent = next ? '새 업데이트가 있어요. 누르면 업데이트할 수 있어요' : use && use.ver > myVer ? '새 버전을 받았어요. 누르면 적용돼요' : '';
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').then(reg => {
  swReg = reg;
  const watch = w => w && w.addEventListener('statechange', () => { if (w.state === 'activated') { offer(); showVer().catch(() => {}); } });
  watch(reg.installing || reg.waiting);
  reg.addEventListener('updatefound', () => watch(reg.installing));
}).catch(() => {});
$('checkVer').onclick = run(async () => {
  const ready = async () => {
    const { use, next } = await verState();
    if (next) { showVer(); askUpdate(next); return true; }
    if (use && use.ver > myVer) { location.reload(); return true; }
  };
  if (await ready()) return;
  $('verMsg').textContent = '확인 중…';
  try {
    await swReg.update();
    const w = swReg.installing || swReg.waiting;
    if (w) {
      $('verMsg').textContent = '새 버전을 받는 중이에요…';
      await new Promise(ok => { const see = () => ['activated', 'redundant'].includes(w.state) && ok(); w.addEventListener('statechange', see); see(); setTimeout(ok, 60000); });
      if (w.state !== 'activated') throw 0;
      const { next } = await verState();
      await showVer();
      if (next && !asking) askUpdate(next);
      return;
    }
    $('verMsg').textContent = '최신 버전이에요';
  } catch { $('verMsg').textContent = '확인하지 못했어요. 인터넷 연결을 확인해주세요.'; }
});
init().catch(() => say('저장소를 열 수 없어요. 개인정보 보호 모드인지 확인해주세요.'));
