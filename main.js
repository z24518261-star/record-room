// 介面：把「房間畫面」和「音樂來源」接起來
import { createRoom, PER_PAGE } from './room.js';
import { createDemo, paintCover } from './demo.js';
import { createSpotify, finishSignIn, signIn, signOut, hasSession, getClientId, redirectUri } from './spotify.js';

const PREVIEW = document.documentElement.hasAttribute('data-preview'); // 純預覽版：不能連 Spotify
const $ = (s) => document.querySelector(s);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter((k) => k != null)); return n; };
const mmss = (ms) => { const s = Math.max(0, Math.floor((ms || 0) / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const X = '<svg viewBox="0 0 24 24"><path d="M5.600 4.200L12 10.600l6.400-6.400 1.400 1.400-6.400 6.400 6.400 6.400-1.400 1.400-6.400-6.400-6.400 6.400-1.400-1.400 6.400-6.400-6.400-6.400z"/></svg>';

let src, kind = 'album', shelf = [], page = 0, state = null, stateAt = 0, open = null, dragging = false, loadId = 0;
const art = (r) => r.art || (r.art = paintCover(r.title || '唱片', 'sun', '#33535f', '#e9b872'));

let toastT; const toast = (m) => { $('#toast').textContent = m; $('#toast').hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { $('#toast').hidden = true; }, 6000); };
const fail = (e) => { console.error(e); toast(e instanceof TypeError ? '連不上網路，請檢查後再試。' : e.message || '出了點問題，請再試一次。'); if (e.relogin) { useDemo(); setup(); } };
const run = (f) => Promise.resolve().then(f).catch(fail);

const hooks = {
  hover(r, x, y) { const t = $('#tip'); t.hidden = !r; if (r) { t.replaceChildren(r.title, el('span', { textContent: r.by })); t.style.left = Math.min(innerWidth - 130, Math.max(130, x)) + 'px'; t.style.top = Math.max(100, y) + 'px'; } },
  record: (r) => showRecord(r), deck: () => $('#play').click(), empty: () => { scenery(false); closePanel(); },
};
let room; // 沒有 3D 的裝置照樣能聽歌，只是沒有房間
try { room = createRoom($('#room'), hooks); } catch (e) { console.error(e); room = new Proxy({}, { get: () => () => null }); setTimeout(() => { toast('這個瀏覽器開不了 3D，改用清單聽歌。'); showSearch(); }, 500); }

// ── 音樂來源 ──
function emit(type, data) {
  if (type === 'error') return fail(data);
  if (type !== 'state') return;
  const before = state?.track?.uri; state = data; stateAt = performance.now();
  if (data?.track && data.track.uri !== before) { art(data.track); room.setTrack(data.track); markPlaying(); }
  paintNow();
}
function useDemo() { src?.stop(); state = null; src = createDemo(emit); $('#account').textContent = PREVIEW ? '這是預覽' : '連接 Spotify'; return Promise.all([src.start(), loadShelf('album')]); }
async function useSpotify() {
  src?.stop(); state = null; paintNow(); src = createSpotify(emit); $('#account').textContent = '已連接'; const s = src;
  const me = await s.start().catch((e) => { if (e.status === 403) throw new Error('Spotify 不讓這個帳號用：請到後台的 User Management 加入這個帳號，並確認有 Premium。'); throw e; });
  if (me?.display_name) $('#account').textContent = me.display_name; await loadShelf('album');
}

// ── 唱片架 ──
async function loadShelf(k) {
  kind = k; document.querySelectorAll('[data-kind]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.kind === k));
  const my = ++loadId, msg = $('#shelfmsg');
  if (k === 'liked') { const r = await src.liked(); if (my === loadId) showRecord(r); return; }
  msg.textContent = '正在把唱片放上架'; msg.hidden = false; shelf = []; page = 0; paintShelf();
  try { const list = await src.library(k); if (my !== loadId) return; shelf = list; shelf.forEach(art); paintShelf(); msg.hidden = !!shelf.length; if (!shelf.length) msg.textContent = k === 'album' ? '還沒有收藏專輯。看看「歌單」，或用「搜尋」找一張。' : '還沒有歌單。用「搜尋」找歌來聽。'; }
  catch (e) { if (my === loadId) msg.textContent = '唱片沒載入成功，再按一次上面的分類重試。'; throw e; }
}
function paintShelf() { const n = Math.ceil(shelf.length / PER_PAGE); room.setRecords(shelf.slice(page * PER_PAGE, (page + 1) * PER_PAGE)); $('#pager').hidden = n < 2; $('#pg-txt').textContent = `${page + 1} / ${n}`; $('#pg-prev').disabled = page === 0; $('#pg-next').disabled = page >= n - 1; }

// ── 右側面板 ──
function openPanel(...kids) { const p = $('#panel'), c = el('button', { className: 'close', innerHTML: X, onclick: closePanel }); c.setAttribute('aria-label', '關閉'); p.replaceChildren(c, ...kids); p.hidden = false; layout(); }
function closePanel() { if ($('#panel').hidden) return; open = null; $('#panel').hidden = true; if (kind === 'liked') { kind = ''; document.querySelectorAll('[data-kind]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.kind === (shelf[0]?.kind || 'album'))); } layout(); }
function trackRow(t, i, onclick, withArt) {
  const b = el('button', { onclick }, withArt ? el('img', { src: art(t), alt: '', loading: 'lazy' }) : el('i', { textContent: i + 1 }), el('div', {}, el('b', { textContent: t.title }), el('small', { textContent: t.by })), el('i', { textContent: mmss(t.ms) })); b.dataset.uri = t.uri; return el('li', {}, b);
}
async function showRecord(rec) {
  open = rec; $('#tip').hidden = true;
  const list = el('ul', { className: 'list' }, el('li', { className: 'note', textContent: '正在讀曲目' }));
  const go = (i) => run(() => src.playRecord(rec, i));
  const first = el('button', { className: 'main', textContent: '放這張', onclick: () => go(rec.tracks?.[0]?.index ?? 0) });
  const img = rec.id === 'liked' ? null : el('img', { src: art(rec), alt: '' });
  openPanel(el('div', { className: 'ph' + (img ? '' : ' solo') }, img, el('div', {}, el('h2', { textContent: rec.title }), el('p', { textContent: rec.by }), rec.count != null ? el('p', { textContent: rec.count + ' 首' }) : null)),
    el('div', { className: 'acts' }, first, rec.link ? el('a', { href: rec.link, target: '_blank', rel: 'noopener', textContent: '在 Spotify 開啟' }) : null), list);
  try { const ts = await src.tracks(rec); if (open !== rec) return; if (!ts.length) { list.replaceChildren(el('li', { className: 'note', textContent: '這裡還沒有歌。' })); first.disabled = true; return; } list.replaceChildren(...ts.map((t, i) => trackRow(t, i, () => go(t.index)))); markPlaying(); }
  catch (e) { if (open !== rec) return; if (e.relogin) throw e; list.replaceChildren(el('li', { className: 'note', textContent: e.status === 403 || e.status === 404 ? 'Spotify 不開放讀這份曲目，但按「放這張」通常還是能聽。' : '曲目沒讀到，關掉再點一次這張唱片。' })); }
}
function markPlaying() { document.querySelectorAll('.list button[data-uri]').forEach((b) => b.classList.toggle('on', b.dataset.uri === state?.track?.uri)); }
function showSearch() {
  open = 'search'; const list = el('ul', { className: 'list pic' }), q = el('input', { id: 'q', type: 'search', placeholder: '歌名、歌手或專輯', autocomplete: 'off' }); q.setAttribute('aria-label', '搜尋'); let t, n = 0;
  q.oninput = () => { clearTimeout(t); const s = q.value.trim(), my = ++n; if (!s) return list.replaceChildren(); t = setTimeout(async () => {
    try { const r = await src.search(s); if (my !== n) return; const out = [];
      if (r.tracks.length) out.push(el('li', {}, el('h3', { textContent: '歌曲' })), ...r.tracks.map((x, i) => trackRow(x, i, () => run(() => src.playTracks(r.tracks, i)), true)));
      if (r.records.length) out.push(el('li', {}, el('h3', { textContent: '專輯和歌單' })), ...r.records.map((x) => el('li', {}, el('button', { onclick: () => run(() => showRecord(x)) }, el('img', { src: art(x), alt: '', loading: 'lazy' }), el('div', {}, el('b', { textContent: x.title }), el('small', { textContent: x.by })), el('i', { textContent: x.kind === 'album' ? '專輯' : '歌單' })))));
      list.replaceChildren(...(out.length ? out : [el('li', { className: 'note', textContent: `找不到「${s}」，換個字試試。` })])); markPlaying(); } catch (e) { if (my === n) fail(e); }
  }, 350); };
  openPanel(el('div', { className: 'ph solo' }, el('h2', { textContent: '搜尋' }), q), list); q.focus();
}
function layout() { const side = $('#panel').hidden || innerWidth <= 700 ? 0 : $('#panel').offsetWidth, f = $('footer').offsetHeight, e = document.documentElement.style; e.setProperty('--side', side + 'px'); e.setProperty('--foot', f + 'px'); room.setInset(side, innerWidth <= 700 ? f + 60 : 56); }

// ── 播放列 ──
const posNow = () => !state ? 0 : Math.min(state.duration, state.position + (state.paused ? 0 : performance.now() - stateAt));
function paintNow() {
  const t = state?.track, playing = !!t && !state.paused; $('#np-title').textContent = t?.title || ''; $('#np-by').textContent = t?.by || ''; $('#pick').hidden = !!t; $('footer').classList.toggle('empty', !t);
  const a = $('#np-title'); t?.link ? a.setAttribute('href', t.link) : a.removeAttribute('href'); $('#np-art').hidden = !t; if (t && $('#np-art').src !== t.art) $('#np-art').src = t.art;
  $('#play-d').setAttribute('d', playing ? 'M7 5h3.600v14H7zM13.400 5H17v14h-3.600z' : 'M8 5l11 7-11 7z'); $('#play').setAttribute('aria-label', playing ? '暫停' : '播放');
  for (const k of ['#prev', '#next', '#seek']) $(k).disabled = !t; $('#t1').textContent = mmss(state?.duration); room.setPlaying(playing); layout(); document.title = playing ? `${t.title}・${t.by}` : '雨夜唱片房'; tick();
}
function tick() { const p = posNow(), f = state?.duration ? p / state.duration : 0; room.setProgress(f); if (dragging) return; $('#seek').value = f * 1000; $('#seek').style.setProperty('--p', f * 100 + '%'); $('#t0').textContent = mmss(p); }
setInterval(tick, 250);
$('#play').onclick = () => run(() => state?.track ? src.toggle() : open?.uri || open?.tracks ? src.playRecord(open, open.tracks?.[0]?.index ?? 0) : shelf[0] ? src.playRecord(shelf[0], 0) : toast('先從架上或搜尋選一張唱片。'));
$('#pick').onclick = () => run(async () => { if (!shelf.length) return showSearch(); const r = shelf[Math.floor(Math.random() * shelf.length)]; look('deck'); await src.playRecord(r, r.tracks?.[0]?.index ?? 0); });
// 聽歌時手離開滑鼠，介面就退場
let idleT; const wake = () => { document.body.classList.remove('idle'); clearTimeout(idleT); idleT = setTimeout(() => { if (state?.track && !state.paused && $('#panel').hidden && $('#scenery').hidden && !$('#setup').open && !document.activeElement?.matches(':focus-visible')) document.body.classList.add('idle'); else wake(); }, 6000); };
// 手機上介面收起時，第一下只叫它回來，不會誤點到唱片
let eat = 0; addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse' && document.body.classList.contains('idle')) { eat = Date.now(); e.stopPropagation(); wake(); } }, true);
for (const k of ['pointerup', 'click']) addEventListener(k, (e) => { if (Date.now() - eat < 700) { e.stopPropagation(); e.preventDefault(); if (k === 'click') eat = 0; } }, true);
for (const k of ['pointermove', 'pointerdown', 'keydown', 'focusin']) addEventListener(k, wake, { passive: true }); wake();
$('#prev').onclick = () => run(() => src.prev()); $('#next').onclick = () => run(() => src.next());
$('#seek').oninput = (e) => { dragging = true; e.target.style.setProperty('--p', e.target.value / 10 + '%'); $('#t0').textContent = mmss(state.duration * e.target.value / 1000); };
$('#seek').onchange = (e) => { dragging = false; const ms = state.duration * e.target.value / 1000; state.position = ms; stateAt = performance.now(); run(() => src.seek(ms)); };
const setVol = () => { const v = +$('#vol').value; $('#vol').style.setProperty('--p', v + '%'); try { localStorage.setItem('rr.vol', v); } catch { /* 瀏覽器不給存就算了 */ } return src?.volume(v / 100); };
$('#vol').oninput = () => run(setVol);
const pressed = (attr, v) => document.querySelectorAll(`[data-${attr}]`).forEach((x) => x.setAttribute('aria-pressed', x.dataset[attr] === v));
const look = (v) => { document.body.dataset.at = v; $('[data-view=tour]').textContent = v === 'tour' ? '停止巡遊' : '巡遊'; pressed('view', v); if (v === 'tour') return room.setTour(true); room.setTour(false); room.setView(v); };
document.querySelectorAll('[data-view]').forEach((b) => { b.onclick = () => { if (innerWidth <= 700 || b.dataset.view === 'tour') closePanel(); look(b.dataset.view === 'tour' && document.body.dataset.at === 'tour' ? 'room' : b.dataset.view); }; });
// 景色：記住上次選的天氣和時間
const keep = { get(k, d) { try { return localStorage.getItem(k) || d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* 不給存就算了 */ } } };
const setWx = (v) => { pressed('wx', v); room.setWeather(v); keep.set('rr.wx', v); };
const setTime = (v) => { pressed('time', v); room.setTime(v === 'now' || v === 'lapse' ? v : +v); keep.set('rr.time', v); };
document.querySelectorAll('[data-wx]').forEach((b) => { b.onclick = () => setWx(b.dataset.wx); }); document.querySelectorAll('[data-time]').forEach((b) => { b.onclick = () => setTime(b.dataset.time); });
const scenery = (show) => { $('#scenery').hidden = !show; $('#scene').setAttribute('aria-expanded', show); }; $('#scene').onclick = () => scenery($('#scenery').hidden);
setWx(keep.get('rr.wx', 'rain')); setTime(keep.get('rr.time', 'now'));
document.querySelectorAll('[data-kind]').forEach((b) => { b.onclick = () => run(() => loadShelf(b.dataset.kind)); });
$('#pg-prev').onclick = () => { page--; paintShelf(); }; $('#pg-next').onclick = () => { page++; paintShelf(); };
$('#find').onclick = showSearch; $('#account').onclick = () => setup();
addEventListener('keydown', (e) => { if ($('#setup').open || e.target.matches('input')) { if (e.key === 'Escape' && open === 'search') closePanel(); return; } if (e.key === 'Escape') { scenery(false); closePanel(); } if (e.key === ' ' && !e.target.closest('button,a')) { e.preventDefault(); $('#play').click(); } });
addEventListener('resize', layout);

// ── 連接 Spotify ──
function setup(msg = '') {
  const d = $('#setup'), close = () => d.close(); d.replaceChildren(); const h = (t) => el('h2', { id: 'setup-h', textContent: t });
  if (PREVIEW) d.append(h('這是預覽版'), el('p', { textContent: '架上是示範唱片，播放時沒有聲音。正式版放到自己的網址後，才能連接 Spotify 聽整首歌。' }), el('div', { className: 'row' }, el('button', { className: 'main', textContent: '繼續看', onclick: close })));
  else if (src?.live) d.append(h('已連接 Spotify'), el('p', { textContent: '中斷連接後，這台裝置上的登入資料會刪掉。' }), el('div', { className: 'row' }, el('button', { className: 'main', textContent: '回唱片房', onclick: close }), el('button', { textContent: '中斷連接', onclick: () => { signOut(); location.reload(); } })));
  else {
    const id = el('input', { value: getClientId() || (location.hostname === 'z24518261-star.github.io' ? 'f54ad536789149ad8e0ed2ec314cda0d' : ''), placeholder: '貼上 Client ID', autocomplete: 'off', spellcheck: false }), err = el('p', { className: 'err', textContent: msg }); err.setAttribute('role', 'alert'); id.setAttribute('aria-label', 'Client ID');
    const ok = window.isSecureContext && location.protocol !== 'file:' && location.hostname !== 'localhost'; if (!ok) err.textContent = '這個網址不能登入 Spotify。請用 https 網址，或 http://127.0.0.1 開啟。';
    const link = el('a', { href: 'https://developer.spotify.com/dashboard', target: '_blank', rel: 'noopener', textContent: 'Spotify 開發者後台' });
    d.append(h('連接你的 Spotify'), el('p', { textContent: '需要 Spotify Premium。只要設定一次。' }), el('ol', {}, el('li', {}, '到 ', link, ' 登入，按 Create app，勾選 Web API 和 Web Playback SDK。'), el('li', {}, '在 Redirect URIs 貼上這個網址並儲存：', el('code', { textContent: redirectUri() })), el('li', {}, '複製 App 的 Client ID，貼到這裡：', id)), err,
      el('div', { className: 'row' }, el('button', { className: 'main', textContent: '連接 Spotify', disabled: !ok, onclick: () => { const v = id.value.trim(); if (!/^[0-9a-f]{32}$/i.test(v)) { err.textContent = 'Client ID 是 32 個英文數字，請再複製一次。不要貼 Client Secret。'; id.focus(); return; } signIn(v).catch(fail); } }), el('button', { textContent: '先看示範', onclick: close })));
  } if (!d.open) d.showModal();
}

// ── 開始 ──
try { $('#vol').value = localStorage.getItem('rr.vol') ?? 70; } catch { /* 用預設音量 */ } layout(); paintNow(); look(innerWidth <= 700 ? 'fire' : 'room');
window.__room = room;
run(async () => {
  let msg = ''; try { await finishSignIn(); } catch (e) { msg = e.message; }
  if (!PREVIEW && !msg && hasSession()) { try { await useSpotify(); } catch (e) { if (!e.relogin) src.stop(); if (e.relogin) throw e; await useDemo(); throw e; } }
  else { await useDemo(); if (msg) setup(msg); }
  setVol();
});
