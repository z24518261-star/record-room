// 聽音樂：把聲音切成小段，算出鼓點、拍速、小節和段落。沒有任何相依套件。
export const N = 1024, HOP = 256, BANDS = 12;

const cosT = new Float32Array(N / 2), sinT = new Float32Array(N / 2), win = new Float32Array(N), rev = new Uint16Array(N);
for (let i = 0; i < N / 2; i++) { cosT[i] = Math.cos(2 * Math.PI * i / N); sinT[i] = Math.sin(2 * Math.PI * i / N); }
for (let i = 0, bits = Math.log2(N); i < N; i++) {
  win[i] = .5 - .5 * Math.cos(2 * Math.PI * i / N);
  let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); rev[i] = r;
}
function fft(re, im) {
  for (let size = 2; size <= N; size *= 2) {
    const half = size / 2, step = N / size;
    for (let s = 0; s < N; s += size) for (let j = 0, k = 0; j < half; j++, k += step) {
      const a = s + j, b = a + half, tr = re[b] * cosT[k] + im[b] * sinT[k], ti = im[b] * cosT[k] - re[b] * sinT[k];
      re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
    }
  }
}

// 每推進 HOP 個取樣就吐出一格特徵
export class Ear {
  constructor(sr) {
    this.sr = sr; this.fps = sr / HOP; this.buf = new Float32Array(N); this.re = new Float32Array(N); this.im = new Float32Array(N);
    this.prev = new Float32Array(N / 2); this.first = true; this.pm = new Float32Array(N / 2);
    const lo = 40, hi = Math.min(10000, sr / 2 * .95), bin = (f) => f * N / sr;
    this.edge = Array.from({ length: BANDS + 1 }, (_, i) => bin(lo * (hi / lo) ** (i / BANDS)));
    for (let i = 1; i <= BANDS; i++) this.edge[i] = Math.max(Math.round(this.edge[i]), Math.round(this.edge[i - 1]) + 1);
    this.edge[0] = 1; this.lowEnd = Math.round(bin(160)); this.midEnd = Math.round(bin(2000));
    this.note = Array.from({ length: N / 2 }, (_, k) => { const f = k * sr / N; return f > 110 && f < 2000 ? ((Math.round(12 * Math.log2(f / 440)) % 12) + 21) % 12 : -1; }); // 0 = C
  }
  push(hop) {
    const { buf, re, im, prev } = this;
    buf.copyWithin(0, HOP); buf.set(hop, N - HOP);
    let rms = 0; for (let i = 0; i < N; i++) { rms += buf[i] * buf[i]; re[rev[i]] = buf[i] * win[i]; } im.fill(0); fft(re, im);
    const f = { rms: Math.sqrt(rms / N), low: 0, kick: 0, flux: 0, bands: new Float32Array(BANDS), chroma: new Float32Array(12), cen: 0 };
    let tot = 1e-9, cs = 0, b = 0;
    for (let k = 1; k < N / 2; k++) {
      const m = Math.hypot(re[k], im[k]) / (N / 4), l = Math.log1p(60 * m), d = this.first ? 0 : Math.max(0, l - prev[k]); prev[k] = l;
      if (k <= this.lowEnd) { f.low += d; f.kick += Math.max(0, m - this.pm[k]); this.pm[k] = m; } f.flux += k <= this.midEnd ? d : d * .5;
      while (b < BANDS - 1 && k >= this.edge[b + 1]) b++;
      f.bands[b] = Math.max(f.bands[b], m); tot += m; cs += m * k; if (this.note[k] >= 0) f.chroma[this.note[k]] += m;
    }
    f.cen = cs / tot * this.sr / N; f.low /= this.lowEnd; f.flux /= N / 2; this.first = false;
    return f;
  }
}

// 扣掉附近的平均，只留突起的鼓點
export function onset(list, fps) {
  const raw = list.map((f) => f.flux * 2 + f.low * .6), w = Math.round(fps * .25), out = new Float32Array(raw.length);
  let sum = 0; const q = [0]; for (const v of raw) q.push(sum += v);
  for (let i = 0; i < raw.length; i++) { const a = Math.max(0, i - w), b = Math.min(raw.length, i + w + 1); out[i] = Math.max(0, raw[i] - (q[b] - q[a]) / (b - a)); }
  let p = 0; for (const v of out) p += v * v; p = Math.sqrt(p / (out.length || 1)) || 1; for (let i = 0; i < out.length; i++) out[i] = Math.min(4, out[i] / p);
  return out;
}

// 拍速：自相關，偏好 120 上下。clear 是節拍有多明顯（0 到 1）
export function tempo(env, fps, near = 0) {
  const min = Math.floor(fps * 60 / 200), max = Math.ceil(fps * 60 / 55), top = Math.min(env.length - 1, max * 4 + 2);
  let e0 = 1e-9; for (const v of env) e0 += v * v; e0 /= env.length;
  let mean = 0; for (const v of env) mean += v; mean /= env.length || 1;
  const ac = new Float32Array(top + 2), base = mean * mean;
  for (let l = min; l <= top; l++) { let s = 0; for (let i = l; i < env.length; i++) s += env[i] * env[i - l]; ac[l] = (s / (env.length - l) - base) / (e0 - base + 1e-9); }
  const at = (x) => { const i = Math.floor(x), t = x - i; return i + 1 > top ? 0 : ac[i] * (1 - t) + ac[i + 1] * t; };
  const pk = (x) => Math.max(at(x - 1), at(x), at(x + 1));
  let best = 0, per = fps / 2;
  for (let l = min; l <= max; l += .25) {
    const bpm = 60 * fps / l; let w = Math.exp(-.5 * (Math.log2(bpm / 118) / .75) ** 2);
    if (near) w *= 1 + .35 * Math.exp(-.5 * (Math.log2(bpm / near) / .04) ** 2);
    const s = (at(l) + .6 * pk(2 * l) + .25 * pk(3 * l) + .4 * pk(4 * l)) * w; if (s > best) { best = s; per = l; }
  }
  // 用第四拍的位置把拍長量得更細
  let fb = -1, fine = per; for (let l = per * 4 - 3; l <= per * 4 + 3; l += .1) if (at(l) > fb) { fb = at(l); fine = l / 4; }
  if (fb > .05) per = fine;
  return { period: per, bpm: 60 * fps / per, clear: Math.max(0, Math.min(1, Math.max(at(per), pk(per * 2)) * 1.6)) };
}

// 每一拍落在哪裡（Ellis 2007 的動態規劃做法）
export function beats(env, period) {
  const n = env.length, score = new Float32Array(n), from = new Int32Array(n).fill(-1), sm = new Float32Array(n);
  for (let i = 0; i < n; i++) sm[i] = (env[i - 1] || 0) * .5 + env[i] + (env[i + 1] || 0) * .5;
  const a = Math.round(period * .5), b = Math.round(period * 2);
  const pen = []; for (let d = a; d <= b; d++) pen[d] = -60 * Math.log(d / period) ** 2;
  for (let i = 0; i < n; i++) {
    let m = 0, k = -1;
    for (let d = a; d <= b && d <= i; d++) { const s = score[i - d] + pen[d]; if (s > m) { m = s; k = i - d; } }
    score[i] = sm[i] + m; from[i] = k;
  }
  let e = n - 1, m = -1; for (let i = Math.max(0, n - b); i < n; i++) if (score[i] > m) { m = score[i]; e = i; }
  const out = []; while (e >= 0) { out.push(e); e = from[e]; }
  return out.reverse();
}
// 拍子常被反拍的銅鈸或貝斯騙走半拍：大鼓在哪邊重，就算哪邊
export function onKick(bt, list, period) {
  const h = Math.round(period / 2), pow = (d) => { let s = 0; for (const b of bt) { let m = 0; for (let j = -3; j <= 4; j++) m = Math.max(m, list[b + d + j]?.kick || 0); s += m * m; } return s; };
  const on = pow(0), off = pow(h); if (off > on * 1.15) return bt.map((b) => b - h).filter((b) => b >= 0);
  return bt;
}

// 速度穩定的歌：把中途跑到反拍的段落拉回同一把尺上；速度會變的歌維持原樣
export function straighten(bt, period, n) {
  if (bt.length < 16) return bt;
  let best = { c: 0 };
  for (let p = period * .985; p <= period * 1.015; p += period * .0004) {
    const bin = new Float32Array(24); for (const b of bt) bin[Math.floor((b / p % 1) * 24)]++;
    for (let i = 0; i < 24; i++) { const c = bin[i] + bin[(i + 1) % 24] + bin[(i + 2) % 24]; if (c > best.c) best = { c, p, ph: (i + 1.5) / 24 }; }
  }
  if (best.c < bt.length * .6) return bt;
  // 只用對得上的拍子做直線擬合，量出精確的拍長和起點
  let { p, ph } = best;
  for (let r = 0; r < 3; r++) {
    let c = 0, sx = 0, sy = 0, xx = 0, xy = 0; for (const b of bt) { const k = Math.round(b / p - ph); if (Math.abs(b / p - ph - k) > (r ? .08 : .12)) continue; c++; sx += k; sy += b; xx += k * k; xy += k * b; }
    const q = (c * xy - sx * sy) / (c * xx - sx * sx || 1); if (!(q > 0)) return bt; ph = (sy - q * sx) / c / q; p = q;
  }
  const out = []; let j = 0;
  for (let k = Math.ceil(-ph); (k + ph) * p < n; k++) { const g = (k + ph) * p; while (j < bt.length - 1 && Math.abs(bt[j + 1] - g) < Math.abs(bt[j] - g)) j++; out.push(Math.round(Math.abs(bt[j] - g) < p * .06 ? (bt[j] + g * 2) / 3 : g)); }
  out.period = p;
  return out;
}

// 三拍子還是四拍子，第一拍在哪
export function meter(list, bt) {
  if (bt.length < 12) return { meter: 4, down: 0 };
  const acc = bt.map((i, n) => {
    let low = 0; for (let j = -2; j <= 3; j++) low = Math.max(low, list[i + j]?.low || 0);
    const sum = (a, b) => { const c = new Float32Array(12); for (let j = a; j < b; j++) list[j]?.chroma.forEach((v, k) => { c[k] += v; }); const t = Math.hypot(...c) || 1; return c.map((v) => v / t); };
    const p = sum(bt[n - 1] ?? i - 20, i), q = sum(i, bt[n + 1] ?? i + 20); let dot = 0; p.forEach((v, k) => { dot += v * q[k]; });
    return low + (1 - dot) * 1.5;
  });
  const m = acc.reduce((a, b) => a + b) / acc.length, c = acc.map((v) => v - m);
  const fit = (k) => { const s = new Float32Array(k), n = new Float32Array(k); c.forEach((v, i) => { s[i % k] += v; n[i % k]++; }); const a = Array.from(s, (v, i) => v / n[i]), d = a.indexOf(Math.max(...a)); return { meter: k, down: d, v: a.reduce((x, y) => x + y * y, 0) / k }; };
  const f4 = fit(4), f3 = fit(3); return f3.v > f4.v * 1.6 ? f3 : f4;
}

const MAJ = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88], MIN = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
function minorness(ch) {
  const r = (t, s) => { let a = 0, b = 0, x = 0, y = 0, xy = 0; for (let i = 0; i < 12; i++) { a += ch[i] / 12; b += t[i] / 12; } for (let i = 0; i < 12; i++) { const p = ch[(i + s) % 12] - a, q = t[i] - b; xy += p * q; x += p * p; y += q * q; } return xy / (Math.sqrt(x * y) || 1); };
  let M = -1, m = -1; for (let s = 0; s < 12; s++) { M = Math.max(M, r(MAJ, s)); m = Math.max(m, r(MIN, s)); }
  return m > M;
}

// 這首歌的性格，拿來決定燈譜
export function profile(list, env, t, mt) {
  const n = list.length || 1, ch = new Float32Array(12); let cen = 0, rms = 0, lo = 0, all = 1e-9, hits = 0;
  for (const f of list) { rms += f.rms; cen += f.cen * f.rms; f.chroma.forEach((v, i) => { ch[i] += v; }); f.bands.forEach((v, i) => { all += v; if (i < 3) lo += v; }); }
  for (let i = 1; i < env.length - 1; i++) if (env[i] > 1.2 && env[i] >= env[i - 1] && env[i] > env[i + 1]) hits++;
  return { bpm: t.bpm, clear: t.clear, meter: mt.meter, bright: Math.min(1, cen / (rms || 1) / 3500), bass: Math.min(1, lo / all * 2), dense: Math.min(1, hits / (n / (t.fps || 90)) / 8), minor: minorness(ch), loud: rms / n };
}

// 整首歌一次聽完，排出拍子和段落。work(0..1) 讓畫面有機會喘口氣
export async function study(pcm, sr, work = async () => {}) {
  const ear = new Ear(sr), fps = ear.fps, list = [], total = Math.floor(pcm.length / HOP);
  for (let i = 0; i < total; i++) { list.push(ear.push(pcm.subarray(i * HOP, i * HOP + HOP))); if (i % 800 === 799) await work(i / total); }
  const env = onset(list, fps), t = { ...tempo(env, fps), fps }, st = straighten(beats(env, t.period), t.period, list.length);
  if (st.period) { t.period = st.period; t.bpm = 60 * fps / st.period; }
  const bt = onKick(st, list, t.period), mt = meter(list, bt);
  // 視窗中心比最新取樣早半個視窗
  const time = (i) => (i + 1) * HOP / sr - N / 2 / sr + .012;
  const bars = []; for (let i = mt.down; i < bt.length; i += mt.meter) bars.push(i);
  const lev = bars.map((b) => { let s = 0, c = 0; for (let j = bt[b]; j < (bt[b + mt.meter] ?? list.length); j++) { s += list[j].rms + list[j].flux * .12; c++; } return s / (c || 1); });
  return { profile: profile(list, env, t, mt), beats: bt.map(time), down: mt.down, sections: sections(lev), duration: pcm.length / sr, bands: bandTrack(list), fps };
}

// 每個頻段各自對齊到 0–1，給燈管高度用
function bandTrack(list) {
  const out = new Uint8Array(list.length * BANDS);
  for (let b = 0; b < BANDS; b++) { const s = list.map((f) => f.bands[b]).sort((x, y) => x - y), top = s[Math.floor(s.length * .97)] || 1; list.forEach((f, i) => { out[i * BANDS + b] = 255 * Math.min(1, f.bands[b] / top) ** .7; }); }
  return out;
}

// 每一小節的強弱 → calm / lift / peak，太短的段落併掉
export function sections(lev) {
  if (!lev.length) return [];
  const sm = lev.map((_, i) => { const a = lev.slice(Math.max(0, i - 1), i + 2).sort((x, y) => x - y); return a[a.length >> 1]; });
  const s = [...sm].sort((a, b) => a - b), lo = s[Math.floor(s.length * .08)], hi = s[Math.floor((s.length - 1) * .92)], flat = (hi - lo) / (hi || 1) < .18;
  let lab = sm.map((v) => { const x = (v - lo) / (hi - lo || 1); return flat ? 1 : x < .34 ? 0 : x < .72 ? 1 : 2; });
  for (let go = true, guard = 0; go && guard < 200; guard++) {
    go = false; let a = 0;
    for (let i = 1; i <= lab.length; i++) if (i === lab.length || lab[i] !== lab[a]) { if (i - a < 4 && i - a < lab.length) { const v = a > 0 ? lab[a - 1] : lab[i]; lab = lab.map((x, j) => (j >= a && j < i ? v : x)); go = true; break; } a = i; }
  }
  if (lab.every((v) => v === lab[0])) lab.fill(1);
  return lab.map((v) => ['calm', 'lift', 'peak'][v]);
}

// 現場聽：邊聽邊猜下一拍在哪
export class Live {
  constructor(sr) { this.ear = new Ear(sr); this.fps = this.ear.fps; this.reset(); }
  reset() { this.list = []; this.n = 0; this.quiet = 0; this.bpm = 0; this.beat0 = 0; this.t0 = 0; this.clear = 0; this.avg = 0; this.top = 0; this.section = 'calm'; this.heard = 0; this.ear.first = true; this.locked = false; this.mt = { meter: 4 }; this.votes = []; this.slow = 0; this.odd = 0; }
  // at：這一小段聲音的時間（秒）。回傳 'new' 代表換歌了
  push(hop, at) {
    let raw = 0; for (const v of hop) raw += v * v; raw = Math.sqrt(raw / hop.length);
    // 麥克風音量差很多：慢慢調到差不多大，才不會把歌裡的強弱也抹平
    this.peak = Math.max(raw, (this.peak || raw) * (1 - 1 / (this.fps * 20))); const want = Math.min(60, .25 / (this.peak + 1e-4)), g = this.g = this.heard < this.fps * 2 ? want : this.g + (want - this.g) / (this.fps * 4); for (let i = 0; i < hop.length; i++) hop[i] *= g;
    const f = this.ear.push(hop); this.last = f; this.at = at - N / 2 / this.ear.sr + .012; let ev = '';
    if (raw < Math.max(.0008, this.peak * .05)) { if (++this.quiet === Math.round(this.fps * 1.3) && this.heard > this.fps * 8) { this.reset(); ev = 'new'; } } else { this.quiet = 0; this.heard++; }
    this.list.push(f); if (this.list.length > this.fps * 12) this.list.splice(0, Math.round(this.fps));
    const lv = f.rms + f.flux * .12; this.avg += (lv - this.avg) / (this.fps * 2.5); this.slow += (lv - this.slow) / (this.fps * Math.min(40, 3 + this.heard / this.fps));
    if (++this.n % Math.round(this.fps) === 0 && this.heard > this.fps * 4) this.think();
    return ev;
  }
  think() {
    const env = onset(this.list, this.fps), t = { ...tempo(env, this.fps, this.locked ? this.bpm : 0), fps: this.fps }; this.clear += (t.clear - this.clear) * .4;
    if (t.clear < .12) return;
    const bt = onKick(beats(env, t.period), this.list, t.period), now = this.at; if (bt.length < 6) return;
    const back = (i) => now - (this.list.length - 1 - i) / this.fps, per = t.period / this.fps, tail = bt.slice(-8);
    // 最後幾拍取中位數當相位，單獨一拍聽錯也不會跳
    const ph = tail.map((b, i) => back(b) + (tail.length - 1 - i) * per).sort((a, b) => a - b), last = ph[ph.length >> 1];
    const same = this.locked && Math.abs(t.bpm / this.bpm - 1) < .04;
    if (!same) {
      this.votes.push(t.bpm); this.votes = this.votes.slice(-3);
      if (!this.locked || (this.votes.length === 3 && this.votes.every((v) => Math.abs(v / t.bpm - 1) < .04))) { const b = this.locked ? Math.round(this.pos(last)) : 0; this.bpm = t.bpm; this.t0 = last; this.beat0 = b; this.locked = true; this.votes = []; }
    } else {
      this.votes = []; const p = this.pos(last), cur = this.pos(now); let err = p - Math.round(p);
      let jump = 0; if (Math.abs(err) > .25) { const k = this.kicks(now); if (k < 2 && ++this.odd < 4) err = 0; else { jump = 1; this.odd = 0; this.dv = []; } } else this.odd = 0; // 差半拍要連續聽到幾次才相信
      this.bpm += (t.bpm - this.bpm) * .25; this.t0 = now; this.beat0 = cur - err * (jump ? 1 : .45);
    }
    const mt = meter(this.list, bt); this.mt.meter = (this.m3 = Math.max(0, Math.min(6, (this.m3 || 0) + (mt.meter === 3 ? 1 : -1)))) > 4 ? 3 : 4;
    if (mt.meter === this.mt.meter) { const d = ((Math.round(this.pos(back(bt[mt.down]))) % mt.meter) + mt.meter) % mt.meter; (this.dv ||= []).push(d); this.dv = this.dv.slice(-9); const c = [0, 0, 0, 0]; this.dv.forEach((x) => c[x]++); this.down = c.indexOf(Math.max(...c)); }
    const r = this.avg / (this.slow || 1); this.section = r > 1.12 ? 'peak' : r < .78 ? 'calm' : this.section === 'calm' && r < .9 ? 'calm' : this.section === 'peak' && r > 1.03 ? 'peak' : 'lift';
    this.profile = profile(this.list, env, t, this.mt);
  }
  // 大鼓落在兩拍中間的比落在拍上的明顯多，代表現在跟反了
  kicks(now) {
    let on = 0, off = 0; for (let i = 0; i < this.list.length; i++) { const p = this.pos(now - (this.list.length - 1 - i) / this.fps), d = Math.abs(p - Math.round(p)), k = this.list[i].kick ** 2; if (d < .12) on += k; else if (d > .38) off += k; }
    return off / (on + 1e-12);
  }
  pos(t) { return this.beat0 + (t - this.t0) * this.bpm / 60; }
}
