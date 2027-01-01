import { study, Live, HOP } from './dsp.js'; import { demoSong } from './demo.js'; import * as S from './score.js';
const ok = (n, c, x = '') => { console.log(c ? 'ok  ' : 'FAIL', n, x); if (!c) process.exitCode = 1; };
const off = (b, d) => { const sp = 60 / d.bpm, p = (b - d.lead) / sp; return (p - Math.round(p)) * sp * 1000; };
for (const [bpm, meter] of [[122, 4], [88, 4], [140, 4], [96, 3]]) {
  const d = demoSong({ bpm, meter }), t = Date.now(), r = await study(d.pcm, d.sr), e = r.beats.slice(4, -4).map((b) => Math.abs(off(b, d))).sort((a, b) => a - b), bar = (r.beats[r.down + 4 * meter] - d.lead) / (60 / bpm);
  ok(`整首 ${bpm} 拍 ${meter}/4`, Math.abs(r.profile.bpm / bpm - 1) < .01 && r.profile.meter === meter && e[Math.floor(e.length * .9)] < 25 && Math.round(bar) % meter === 0, `${r.profile.bpm.toFixed(1)} 誤差中位 ${e[e.length >> 1].toFixed(0)}ms 九成內 ${e[Math.floor(e.length * .9)].toFixed(0)}ms 第一拍偏 ${Math.round(bar) % meter} ${S.kind(r.profile).name} ${[...new Set(r.sections)]} ${Date.now() - t}ms`);
  // 現場：加一點雜訊，預測「下一刻」的拍子
  const L = new Live(d.sr); let errs = [], lock = 0, good = 0; const i1 = Math.floor((d.lead + 26 * meter * 60 / bpm) * d.sr / HOP);
  for (let i = 0; i < i1; i++) { const h = d.pcm.slice(i * HOP, i * HOP + HOP).map((v) => v * .25 + (Math.random() - .5) * .01), now = (i + 1) * HOP / d.sr; L.push(h, now); if (L.locked && !lock) lock = now; if (now > 16 && i % 40 === 0) { const p = L.pos(now), q = (now - d.lead) / (60 / bpm), x = p - q; errs.push(Math.abs(x - Math.round(x)) * 60000 / bpm); good += ((Math.round(x) - L.down) % meter + meter) % meter === (meter - 0) % meter || ((Math.round(-x) + L.down) % meter + meter) % meter === 0 ? 1 : 0; } }
  errs.sort((a, b) => a - b); ok(`現場 ${bpm} 拍 ${meter}/4`, Math.abs(L.bpm / bpm - 1) < .02 && errs[Math.floor(errs.length * .9)] < 80, `${L.bpm.toFixed(1)} 鎖定 ${lock.toFixed(1)}s 誤差中位 ${errs[errs.length >> 1].toFixed(0)}ms 九成內 ${errs[Math.floor(errs.length * .9)].toFixed(0)}ms 拍號 ${L.mt.meter}`);
}
for (const meter of [3, 4]) for (const c of [{ clear: .1, dense: .1, bpm: 70 }, { clear: .5, dense: .4, bpm: 90 }, { clear: .8, dense: .6, bpm: 126, bass: .8 }, { clear: .4, dense: .8, bpm: 150, bright: .9, bass: .2 }, { clear: .4, dense: .4, bpm: 115, bass: .3 }]) for (let k = 0; k < 8; k++) {
  const txt = S.compose({ bright: .3, bass: .3, meter, minor: k % 2, ...c }, { title: 't' + k }), g = S.parse(txt); let max = 0;
  for (const s of ['calm', 'lift', 'peak']) for (let p = 0; p < 32; p += .1) { const o = S.play(g, p, () => s); for (const v of o.rgb) if (!(v >= 0 && v <= 1.001)) throw Error('亮度超出 ' + v); max = Math.max(max, ...o.level); } if (max < .5) ok('太暗', false, txt);
}
ok('自動寫的燈譜都讀得懂', true); ok('同一首歌寫出同一份譜', S.compose({ bpm: 120, clear: .5, dense: .5, bass: .2, bright: .3, meter: 4 }, { title: 'a' }) === S.compose({ bpm: 120, clear: .5, dense: .5, bass: .2, bright: .3, meter: 4 }, { title: 'a' }));
for (const [t, w] of [['calm:\n 1 foo all 1 1', '第 2 行'], ['1 hit all 1 1', '下面'], ['calm:\n 9 hit all 1 1', '拍子'], ['calm:\n 1 hit all 2 1', '亮度']]) { let m = ''; try { S.parse(t); } catch (e) { m = e.message; } ok('寫錯會說哪裡錯', m.includes(w), m); }
{ const c = new S.Calmer(); let prev = 0, ups = 0, low = 0; for (let i = 0; i < 600; i++) { const t = i / 60, m = Math.floor(t * 16) % 2 ? .9 : .05, v = m * c.gain(m, t, 1 / 60); if (v > low + .1 && prev <= low + .1) ups++; if (v < prev) low = v; prev = v; } ok('快閃被限制在每秒三次內', ups <= 31, `10 秒 ${ups} 次`); }
