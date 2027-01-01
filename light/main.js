import { study, Live, BANDS, HOP } from './dsp.js';
import { compose, parse, play, Calmer, LAMPS, SCENES, SECTIONS } from './score.js';
import { createStage } from './stage.js';
import { demoSong } from './demo.js';

const $ = (s) => document.querySelector(s), TV = new URLSearchParams(location.search).has('tv');
const sec = () => performance.now() / 1000, say = (t) => { $('#say').textContent = t; };
const line = globalThis.BroadcastChannel ? new BroadcastChannel('light-score') : null;
const keep = { get(k, d) { try { return JSON.parse(localStorage.getItem('ls.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('ls.' + k, JSON.stringify(v)); } catch { /* 瀏覽器不給存就算了 */ } } };
const set = { scene: keep.get('scene', ''), bright: keep.get('bright', 100), off: keep.get('off', 0), safe: keep.get('safe', true) };

const IDLE = { bpm: 60, clear: .1, meter: 4, bright: .3, bass: .3, dense: .1, minor: true };
// 目前的狀態。pos(t) 回傳從第一小節起算的拍數
const S = { mode: 'idle', title: '', seed: 0, prof: IDLE, text: '', prog: null, pos: (t) => t, rate: () => 1, section: () => 'calm', bands: () => null };
const bands = new Float32Array(BANDS).fill(.3), lamps = { rgb: new Float32Array(LAMPS * 3), level: new Float32Array(LAMPS), lines: new Map() }, calmer = new Calmer();

function load(text) { S.prog = parse(text); S.text = text; if (!TV) showCode(); }
function write(prof, title) { S.prof = prof; S.title = title; load(compose(prof, { title, seed: title + S.seed })); }

/* ---------- 聽現場 ---------- */
let mic = null, run = 0;
const WORKLET = `registerProcessor('hop',class extends AudioWorkletProcessor{constructor(){super();this.k=Math.max(1,Math.round(sampleRate/22050));this.b=new Float32Array(${HOP});this.n=0;this.s=0;this.c=0}
process(i){const x=i[0]&&i[0][0];if(x)for(let j=0;j<x.length;j++){this.s+=x[j];if(++this.c===this.k){this.b[this.n++]=this.s/this.k;this.s=this.c=0;if(this.n===${HOP}){this.port.postMessage({b:this.b,t:currentTime+j/sampleRate});this.b=new Float32Array(${HOP});this.n=0}}}return true}})`;
async function listen() {
  if (!navigator.mediaDevices?.getUserMedia) return say('這個瀏覽器不能用麥克風。請改用 Chrome、Edge 或 Safari。');
  await halt(); const me = ++run; say('等你允許使用麥克風。');
  let stream; try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); }
  catch (e) { if (me === run) say(e.name === 'NotFoundError' ? '找不到麥克風。接上麥克風再試，或改放自己的歌。' : '沒有麥克風權限。到網址列左邊的圖示打開麥克風，再按一次。'); return; }
  if (me !== run) return stream.getTracks().forEach((t) => t.stop());
  const ctx = new AudioContext(), url = URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' })); await ctx.audioWorklet.addModule(url); URL.revokeObjectURL(url); await ctx.resume();
  if (me !== run) { stream.getTracks().forEach((t) => t.stop()); return ctx.close(); }
  const node = new AudioWorkletNode(ctx, 'hop', { numberOfOutputs: 0 }), sr = ctx.sampleRate / Math.max(1, Math.round(ctx.sampleRate / 22050)), L = new Live(sr), top = new Float32Array(BANDS).fill(1e-3), b = new Float32Array(BANDS);
  let skew = Infinity, wrote = 0, told = ''; const hist = []; const start = ctx.createMediaStreamSource(stream); start.connect(node);
  stream.getAudioTracks()[0].onended = () => { if (me === run) { halt(); say('麥克風中斷了。'); } };
  node.port.onmessage = ({ data }) => {
    if (me !== run) return; const now = sec(); skew = Math.min(skew + 1e-6, now - data.t); // 訊息偶爾會晚到，取最早的那次當準
    if (L.push(data.b, data.t + skew - .02) === 'new') { S.seed = 0; wrote = 0; hist.length = 0; told = ''; say('上一首結束了，等下一首。'); write(IDLE, ''); S.pos = (t) => t; S.rate = () => 1; }
    L.last.bands.forEach((v, i) => { top[i] = Math.max(top[i] * .9997, v); b[i] = Math.min(1, v / top[i]) ** .7; });
    if (L.locked) {
      S.pos = (t) => L.pos(t) - (L.down || 0); S.rate = () => L.bpm / 60;
      const bar = Math.floor(S.pos(now) / S.prog.meter); hist[((bar % 32) + 32) % 32] ??= L.section; hist[(((bar + 1) % 32) + 32) % 32] = undefined;
      // 聽滿八秒先寫一份，二十五秒後聽得更準，曲風判斷變了才換
      if (L.profile && (!wrote || (wrote === 1 && L.heard > L.fps * 25))) { const k = compose(L.profile, { title: '', seed: S.seed }); if (!wrote || k.split('\n')[1].split('，')[0] !== S.text.split('\n')[1]?.split('，')[0] || L.profile.meter !== S.prog.meter) write(L.profile, ''); wrote++; }
    }
    const msg = L.heard < L.fps ? '正在聽。把音樂放出來，讓麥克風聽得到。' : L.locked ? `跟上了，每分鐘 ${Math.round(L.bpm)} 拍。` : '聽到聲音了，正在找拍子，大約要八秒。'; if (msg !== told && (L.n % 90 === 0 || !told)) say(told = msg);
    share();
  };
  mic = { ctx, stream }; S.mode = 'mic'; S.seed = 0; S.section = (bar) => hist[((bar % 32) + 32) % 32] || L.section; S.bands = () => b; write(IDLE, ''); told = ''; ui();
}

/* ---------- 放檔案 ---------- */
const au = new Audio(); let objUrl = '', clock = { a: 0, t: 0 };
// currentTime 更新得不夠密，中間自己補
function songTime(t) { const c = au.currentTime; if (au.paused) { clock = { a: c, t }; return c; } const g = clock.a + (t - clock.t); if (Math.abs(g - c) > .09) clock = { a: c, t }; else clock = { a: g + (c - g) * .03, t }; return clock.a; }
function wav(pcm, sr) { const v = new DataView(new ArrayBuffer(44 + pcm.length * 2)), w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0))); w(0, 'RIFF'); v.setUint32(4, 36 + pcm.length * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, pcm.length * 2, true); pcm.forEach((x, i) => v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x)) * 32767, true)); return new Blob([v.buffer], { type: 'audio/wav' }); }
const breathe = () => new Promise((r) => setTimeout(r));
async function song(blob, title, ready) {
  await halt(); const me = ++run; objUrl = URL.createObjectURL(blob); au.src = objUrl; say(`正在聽完〈${title}〉，把燈譜寫出來。`);
  let pcm = ready?.pcm, sr = 22050;
  try {
    if (!pcm) { const d = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(await blob.arrayBuffer()); if (me !== run) return; const o = new OfflineAudioContext(1, Math.ceil(d.duration * sr), sr), s = o.createBufferSource(); s.buffer = d; s.connect(o.destination); s.start(); pcm = (await o.startRendering()).getChannelData(0); }
    if (pcm.length < sr * 5) throw new Error('short');
    await breathe(); const r = await study(pcm, sr, async (p) => { if (me === run) say(`正在聽完〈${title}〉，${Math.round(p * 100)}%`); await breathe(); });
    if (me !== run) return; if (r.beats.length < 8) throw new Error('beats');
    const bt = r.beats, m = r.profile.meter; let j = 0;
    const at = (x) => { while (j > 0 && bt[j] > x) j--; while (j < bt.length - 2 && bt[j + 1] <= x) j++; return j + (x - bt[j]) / (bt[j + 1] - bt[j]) - r.down; };
    S.mode = 'file'; S.seed = 0; S.pos = (t) => at(songTime(t)); S.rate = () => (au.paused ? 0 : r.profile.bpm / 60); S.section = (bar) => r.sections[Math.max(0, Math.min(r.sections.length - 1, bar))] || 'lift';
    S.bands = (t) => { const i = Math.round(songTime(t) * r.fps) * BANDS; return au.paused ? null : Array.from(r.bands.subarray(i, i + BANDS), (v) => v / 255); }; S.len = r.duration;
    write(r.profile, title); say(`〈${title}〉每分鐘 ${Math.round(r.profile.bpm)} 拍，${m} 拍子。`); ui(); await au.play().catch(() => say('瀏覽器擋住自動播放，請按播放鍵。'));
  } catch (e) { if (me !== run) return; await halt(); say(e.message === 'short' ? '這段聲音太短，至少要五秒。' : e.message === 'beats' ? '這首歌找不到拍子，換一首試試。' : '這個檔案打不開。可以用 MP3、M4A、WAV 或 FLAC。'); }
}

/* ---------- 用手打拍子 ---------- */
let taps = [];
function tap() {
  const t = sec(); taps = taps.filter((x) => t - x < 6); if (taps.length && t - taps.at(-1) > 2) taps = []; taps.push(t);
  if (S.mode === 'file') return say('放檔案時拍子已經對好了。想用手打拍子，先按停止。');
  if (taps.length < 4) return say(`跟著音樂按，再 ${4 - taps.length} 下。也可以按鍵盤的 T。`);
  const go = async () => { if (S.mode !== 'tap') { const k = taps; await halt(); taps = k; S.mode = 'tap'; S.seed = 0; S.section = (b) => ['calm', 'lift', 'lift', 'peak'][Math.floor(b / 4) & 3]; S.bands = () => null; S.zero = taps[0]; }
    const n = taps.length, gap = (taps[n - 1] - taps[0]) / (n - 1), bpm = 60 / gap, t0 = taps[n - 1], z = Math.round((t0 - S.zero) / gap); S.pos = (x) => z + (x - t0) / gap; S.rate = () => 1 / gap;
    if (n === 4) write({ bpm, clear: .7, meter: 4, bright: .5, bass: bpm > 112 ? .6 : .3, dense: .5, minor: Math.random() < .5 }, ''); say(`照你打的拍子，每分鐘 ${Math.round(bpm)} 拍。`); ui(); }; go();
}

async function halt() {
  run++; taps = []; au.pause(); au.removeAttribute('src'); if (objUrl) URL.revokeObjectURL(objUrl); objUrl = '';
  if (mic) { mic.stream.getTracks().forEach((t) => t.stop()); mic.ctx.close(); mic = null; }
  Object.assign(S, { mode: 'idle', pos: (t) => t, rate: () => 1, section: () => 'calm', bands: () => null, seed: 0 }); write(IDLE, ''); ui();
}

/* ---------- 電視視窗 ---------- */
let sent = 0;
function share(t = sec()) { if (!line || TV || t - sent < .03) return; sent = t; const p = S.pos(t), bar = Math.floor(p / S.prog.meter); line.postMessage({ text: S.text, at: performance.timeOrigin / 1000 + t, pos: p, rate: S.rate(), bar, sec: Array.from({ length: 12 }, (_, i) => S.section(bar + 2 - i)), bands: S.bands(t), set }); }
if (TV) {
  document.body.classList.add('tv'); document.title = '燈譜，電視畫面'; let last = null;
  line.onmessage = ({ data: d }) => { if (!d.text) return; last = d; Object.assign(set, d.set); if (d.text !== S.text) load(d.text); const org = performance.timeOrigin / 1000; S.pos = (t) => d.pos + (t + org - d.at) * d.rate; S.rate = () => d.rate; S.section = (b) => d.sec[Math.max(0, Math.min(11, d.bar + 2 - b))]; S.bands = () => (sec() + org - d.at < .4 ? d.bands : null); };
  line.postMessage({ hello: 1 }); document.addEventListener('dblclick', full); document.addEventListener('keydown', (e) => { if (e.key === 'f' || e.key === 'Enter') full(); });
} else { if (line) line.onmessage = ({ data }) => { if (data.hello) { sent = 0; share(); } }; setInterval(() => share(), 250); }
async function full() { try { await (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()); } catch { if (!TV) say('這個瀏覽器不能全螢幕。'); } }
async function tvWindow() {
  let f = 'popup,width=1280,height=720'; try { const d = await window.getScreenDetails?.(), o = d?.screens.find((x) => x !== d.currentScreen); if (o) f = `popup,left=${o.availLeft},top=${o.availTop},width=${o.availWidth},height=${o.availHeight}`; } catch { /* 沒給權限就自己拖 */ }
  const u = new URL(location.href); u.search = '?tv'; u.hash = ''; if (!window.open(u, 'light-tv', f)) say('視窗被瀏覽器擋住了。請允許這個網站開新視窗，再按一次。');
}

/* ---------- 畫面 ---------- */
let spans = [], nowSec = '';
function showCode() { const box = $('#code'); let s = ''; spans = S.text.split('\n').map((l) => { const e = document.createElement('span'); e.textContent = l || '\u00a0'; const m = l.match(/^(\w+):$/); if (m) { s = m[1]; e.className = 'sec'; e.textContent = l + '  ' + SECTIONS[s]; } e.dataset.sec = s; return e; }); box.replaceChildren(...spans); nowSec = ''; }
function ui() {
  const m = S.mode; $('#start').hidden = m !== 'idle'; $('#stop').hidden = m === 'idle'; $('#trans').hidden = m !== 'file'; for (const b of document.querySelectorAll('[data-scene]')) b.setAttribute('aria-pressed', b.dataset.scene === set.scene);
  $('#off-t').value = set.off + ' 毫秒'; $('#off').value = set.off; $('#bright').value = set.bright; $('#safe').checked = set.safe; document.body.classList.toggle('nocode', !code); $('#b-code').setAttribute('aria-pressed', code);
}
let code = keep.get('code', innerWidth > 760), wake = null, stage;
try { stage = createStage($('#stage')); } catch (e) { say(e.message); }
let pt = sec(), energy = .3;
function frame() {
  requestAnimationFrame(frame); const t = sec(), dt = Math.min(.25, Math.max(.001, t - pt)); pt = t; if (!S.prog || !stage) return;
  const pos = S.pos(t) + set.off / 1000 * S.rate(), src = S.bands(t); play(S.prog, pos, S.section, lamps);
  let e = 0; for (let i = 0; i < BANDS; i++) { const v = src ? src[i] || 0 : .35 + .5 * lamps.level[i]; bands[i] += (v - bands[i]) * Math.min(1, dt * (v > bands[i] ? 30 : 7)); e += bands[i] / BANDS; } energy = e;
  // 全螢幕看時沒打到的燈也留一點底光，畫面才不會空一大塊
  for (let i = 0; i < LAMPS; i++) { const k = .5 + .5 * Math.sin(i * .55 + pos * .3927); for (let c = 0; c < 3; c++) lamps.rgb[i * 3 + c] += .2 * (1 - lamps.level[i]) * (S.prog.color[0][c] * (1 - k) + S.prog.color[1][c] * k); }
  let mean = 0; for (const v of lamps.level) mean += v / LAMPS; const g = (set.safe ? calmer.gain(mean, t, dt) : 1) * set.bright / 100 * (src ? .6 + .6 * e : 1);
  stage.draw({ rgb: lamps.rgb, bands, t, pos: Math.max(0, pos + 480), energy, gain: g, scene: set.scene || S.prog.scene, dt });
  globalThis.__light = { S, lamps, stage, pos, g, energy };
  if (TV) return; share(t);
  if (code && !document.body.classList.contains('idle')) {
    const s = S.section(Math.floor(pos / S.prog.meter)); if (s !== nowSec) { nowSec = s; spans.forEach((x) => x.classList.toggle('now', x.dataset.sec === s)); const f = spans.find((x) => x.dataset.sec === s); if (f) $('#code').scrollTop = Math.max(0, f.offsetTop - $('#code').offsetTop - 120); }
    spans.forEach((x, i) => x.classList.toggle('on', (lamps.lines.get(i) || 0) > .3));
  }
  const c = S.prog.color[0]; if (Math.floor(t) !== Math.floor(t - dt)) document.documentElement.style.setProperty('--a', `rgb(${c.map((v) => Math.round(255 * v ** (1 / 2.2))).join()})`);
  if (S.mode === 'file' && document.activeElement !== $('#seek')) $('#seek').value = au.currentTime / (S.len || 1) * 1000;
}

/* ---------- 操作 ---------- */
if (!TV) {
  for (const [k, n] of Object.entries(SCENES)) { const b = document.createElement('button'); b.dataset.scene = k; b.textContent = n; $('#scenes').append(b); }
  $('#scenes').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; set.scene = b.dataset.scene; keep.set('scene', set.scene); ui(); };
  for (const k of ['bright', 'off']) $('#' + k).oninput = (e) => { set[k] = +e.target.value; keep.set(k, set[k]); ui(); };
  $('#safe').onchange = (e) => { set.safe = e.target.checked; keep.set('safe', set.safe); };
  const sheet = (id) => { for (const k of ['look', 'tv']) { const s = k === id && $('#' + k).hidden; $('#' + k).hidden = !s; $('#b-' + k).setAttribute('aria-expanded', s); } };
  $('#b-look').onclick = () => sheet('look'); $('#b-tv').onclick = () => sheet('tv'); $('#b-code').onclick = () => { code = !code; keep.set('code', code); ui(); };
  $('#mic').onclick = listen; $('#open').onclick = () => $('#file').click(); $('#file').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) song(f, f.name.replace(/\.[^.]+$/, '')); };
  $('#demo').onclick = async () => { say('正在寫示範曲。'); await breathe(); const d = demoSong(); song(wav(d.pcm, d.sr), '示範曲', d); };
  $('#stop').onclick = () => { halt(); say('十二盞燈，跟著音樂自己寫一份燈光腳本。'); };
  const icon = () => { $('#play path').setAttribute('d', au.paused ? 'M8 5l11 7-11 7z' : 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z'); $('#play').setAttribute('aria-label', au.paused ? '播放' : '暫停'); }; au.onplay = au.onpause = icon;
  $('#play').onclick = () => (au.paused ? au.play() : au.pause()); $('#seek').oninput = (e) => { au.currentTime = e.target.value / 1000 * (S.len || 0); }; $('#seek').onchange = (e) => e.target.blur();
  const edit = (v) => { $('#edit').hidden = !v; $('#code').hidden = v; $('#err').textContent = ''; if (v) { code = true; ui(); sheet(); $('#src').value = S.text; $('#src').focus(); } };
  $('#again').onclick = () => { S.seed++; write(S.prof, S.title); }; $('#write').onclick = () => edit(true); $('#cancel').onclick = () => edit(false);
  $('#edit').onsubmit = (e) => { e.preventDefault(); try { load($('#src').value); edit(false); } catch (x) { $('#err').textContent = x.message; } };
  $('#save').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([S.text + '\n'], { type: 'text/plain' })); a.download = `${S.title || '燈譜'}.light.txt`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); };
  $('#tap').onclick = tap; $('#tvwin').onclick = tvWindow; $('#full').onclick = $('#b-full').onclick = () => { sheet(); full(); }; $('#stage').ondblclick = full; $('main').ondblclick = (e) => { if (e.target === e.currentTarget) full(); };
  document.addEventListener('fullscreenchange', () => { const f = !!document.fullscreenElement; $('#b-full').textContent = f ? '離開全螢幕' : '全螢幕'; $('#b-full').setAttribute('aria-pressed', f); }); if (!document.documentElement.requestFullscreen) $('#b-full').hidden = $('#full').hidden = true;
  addEventListener('keydown', (e) => { if (/TEXTAREA|INPUT/.test(e.target.tagName) || e.repeat || e.ctrlKey || e.metaKey) return; if (e.key === 't') tap(); if (e.key === 'f') full(); if (e.key === 'Escape') sheet(); });
  let last = 0; const on = () => { last = Date.now(); document.body.classList.remove('idle'); }; for (const k of ['pointermove', 'pointerdown', 'keydown', 'focusin']) addEventListener(k, on); on();
  setInterval(() => { if ((S.mode !== 'idle' || document.fullscreenElement) && Date.now() - last > 6000 && $('#look').hidden && $('#tv').hidden && $('#edit').hidden) document.body.classList.add('idle'); }, 500);
  addEventListener('dragover', (e) => { e.preventDefault(); document.body.classList.add('drag'); }); addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('drag'); });
  addEventListener('drop', (e) => { e.preventDefault(); document.body.classList.remove('drag'); const f = e.dataTransfer.files[0]; if (f) song(f, f.name.replace(/\.[^.]+$/, '')); });
}
const awake = async () => { try { if (!document.hidden) wake = await navigator.wakeLock?.request('screen'); } catch { /* 電池低時瀏覽器會拒絕 */ } }; document.addEventListener('visibilitychange', awake); awake();
write(IDLE, ''); if (!TV) ui(); frame();
