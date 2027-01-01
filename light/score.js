// 燈譜：一種很小的燈光語言。compose() 依歌寫譜，parse() 讀譜，play() 算出某一拍每盞燈的樣子。
//
//   <第幾拍…>  <動作>  <哪些燈>  <亮度 0–1>  <幾拍長>  [a|b|c 顏色]  [%n 每 n 小節一次]
//
export const LAMPS = 12;
export const OPS = { hit: '打亮後衰減', swell: '漸亮漸暗', run: '一盞接一盞跑過去', hold: '維持亮著', dark: '全部壓暗' };
export const SCENES = { wall: '牆洗', beam: '光束', tube: '燈管', ring: '光環', water: '水影' };
export const SECTIONS = { calm: '平靜', lift: '推進', peak: '高潮' };

const mid = (LAMPS - 1) / 2;
const GROUPS = {
  all: () => 1, odd: (i) => i % 2, even: (i) => 1 - i % 2, left: (i) => +(i < LAMPS / 2), right: (i) => +(i >= LAMPS / 2),
  inner: (i) => +(Math.abs(i - mid) < 3), outer: (i) => +(Math.abs(i - mid) > 3),
  next: (i, k) => +(i % 4 === ((k % 4) + 4) % 4), spark: (i, k) => +(hash(i * 31.7 + k * 7.3) > .68),
};
const hash = (x) => { const s = Math.sin(x * 12.9898) * 43758.5453; return s - Math.floor(s); };

export function rng(seed) { let h = 2166136261; for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return () => { h = Math.imul(h ^ (h >>> 15), 2246822519); h = Math.imul(h ^ (h >>> 13), 3266489917); return ((h ^= h >>> 16) >>> 0) / 4294967296; }; }

// 聲音聽起來像哪一類。這是用節奏和音色猜的，不是查來的曲風
export function kind(p) {
  if (p.clear < .2 || (p.dense < .22 && p.bpm < 100)) return { id: 'still', name: '安靜', scene: 'water' };
  if (p.meter === 3 || (p.bpm < 104 && p.dense < .5)) return { id: 'slow', name: '抒情', scene: 'wall' };
  if (p.clear > .55 && p.bass > .5 && p.bpm >= 112) return { id: 'club', name: '電子舞曲', scene: 'ring' };
  if (p.bright > .4 && p.dense > .5) return { id: 'rock', name: '搖滾', scene: 'beam' };
  return { id: 'pop', name: '流行', scene: 'tube' };
}

const hex = (h, s, l) => { const f = (n) => { const k = (n + h / 30) % 12, a = s * Math.min(l, 1 - l); return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); }; return '#' + f(0) + f(8) + f(4); };
function palette(p, k, r) {
  // 小調偏冷、大調偏暖；第二色隔開一段距離，第三色只拿來點綴
  const h = p.minor ? 190 + r() * 100 : (335 + r() * 55) % 360, gap = (k.id === 'still' || k.id === 'slow' ? 30 + r() * 25 : 60 + r() * 45) * (p.minor ? 1 : -1), s = .82 + .18 * p.bright;
  return [hex(h, s, .52), hex((h + gap + 720) % 360, s, .52), hex((h + 180) % 360, .7, .74)];
}

const P = {
  still: { calm: ['1 swell all .55 M', '1 swell left .5 M b %2', '1 swell spark .6 2 c'], lift: ['1 swell all .7 M', '1 run right .7 M b', '3 swell spark .7 2 c'], peak: ['1 swell all .95 M', '1 run right .8 M b', '1 3 hit inner .6 2 c'] },
  slow: { calm: ['1 swell all .5 M', '1 hit inner .5 2', '1 run right .4 M b %2'], lift: ['1 hit all .6 M', 'B hit next .6 1 b', '1 swell outer .5 M c'], peak: ['1 hit all 1 M', 'B hit next .8 1 b', '1 run right .8 2 c', '3 run left .8 2 c'] },
  club: { calm: ['B hit inner .5 .7', '1 swell outer .6 M b', '1 run right .5 M c %2'], lift: ['B hit all .7 .6', 'O hit odd .6 .4 b', '1 run right .9 2 c', '3 run left .9 2 c'], peak: ['B hit all 1 .5', 'O hit odd .9 .35 b', 'O hit even .5 .35 c', '1 run right 1 1 b', '3 run left 1 1 b', '4 dark all .8 1 %8'] },
  rock: { calm: ['1 3 hit left .6 1', '2 4 hit right .6 1 b', '1 swell inner .5 M'], lift: ['1 3 hit all .7 .8', '2 4 hit outer .9 .7 b', 'E hit spark .5 .3 c'], peak: ['1 3 hit all 1 .7', '2 4 hit odd 1 .7 b', '2 4 hit even 1 .7 c', 'E hit spark .8 .3 c', '4 run right 1 1 b %4'] },
  pop: { calm: ['1 hit all .5 M', '2 4 hit next .7 1 b', '1 swell outer .4 M'], lift: ['B hit next .9 1', '2 4 hit outer .7 .8 b', '1 run right .7 M c %2'], peak: ['1 3 hit even 1 1', '2 4 hit odd 1 1 b', '1 run right .9 2 c', 'O hit spark .6 .4 c', '4 run left 1 1 a %4'] },
};
const ALT = { right: 'left', left: 'right', odd: 'even', even: 'odd', inner: 'outer', outer: 'inner' };

export function compose(p, { title = '', seed = title } = {}) {
  const r = rng(seed + Math.round(p.bpm)), k = kind(p), m = p.meter, out = [`# ${title || '現場聲音'}`, `# 聽起來像${k.name}，${p.minor ? '小調' : '大調'}，${Math.round(p.bpm)} 拍／分`, `meter ${m}`, `scene ${k.scene}`, 'color ' + palette(p, k, r).join(' ')];
  const B = Array.from({ length: m }, (_, i) => i + 1).join(' '), O = Array.from({ length: m }, (_, i) => i + 1.5).join(' '), E = Array.from({ length: m * 2 }, (_, i) => i / 2 + 1).join(' '), flip = r() < .5;
  for (const s of Object.keys(SECTIONS)) {
    out.push('', `${s}:`);
    for (let l of P[k.id][s]) {
      l = l.replace(/^B/, B).replace(/^O/, O).replace(/^E/, E).replace(' M', ' ' + m);
      if (m === 3) l = l.replace(/^2 4 /, '2 3 ').replace(/^1 3 /, '1 ').replace(/^4 /, '3 ');
      if (flip) l = l.replace(/ (right|left|odd|even|inner|outer) /, (_, g) => ` ${ALT[g]} `);
      out.push('  ' + l);
    }
  }
  return out.join('\n');
}

export function parse(text) {
  const prog = { meter: 4, scene: 'wall', color: [[1, .4, .1], [.1, .3, 1], [1, .9, .7]], calm: [], lift: [], peak: [] }; let sec = null;
  const bad = (n, m) => { throw Object.assign(new Error(`第 ${n + 1} 行：${m}`), { line: n }); };
  text.split('\n').forEach((raw, n) => {
    const line = raw.trim(); if (!line || /^#(?![0-9a-f]{6}\b)/i.test(line)) return;
    const w = line.split(/\s+/);
    if (/^\w+:$/.test(line)) { sec = line.slice(0, -1); if (!SECTIONS[sec]) bad(n, `沒有「${sec}」這種段落，可用 calm、lift、peak`); return; }
    if (w[0] === 'meter') { prog.meter = +w[1]; if (!(prog.meter >= 2 && prog.meter <= 7)) bad(n, 'meter 要是 2 到 7'); return; }
    if (w[0] === 'scene') { if (!SCENES[w[1]]) bad(n, `沒有「${w[1]}」這個畫面，可用 ${Object.keys(SCENES).join('、')}`); prog.scene = w[1]; return; }
    if (w[0] === 'color') { prog.color = w.slice(1, 4).map((c) => { if (!/^#[0-9a-f]{6}$/i.test(c)) bad(n, '顏色要寫成 #ff8800 這樣'); return [1, 3, 5].map((i) => (parseInt(c.slice(i, i + 2), 16) / 255) ** 2.2); }); while (prog.color.length < 3) prog.color.push(prog.color.at(-1) || [1, 1, 1]); return; }
    if (!sec) bad(n, '動作要寫在 calm:、lift: 或 peak: 下面');
    const at = []; while (w.length && /^[\d.]+$/.test(w[0])) at.push(+w.shift() - 1);
    const [op, group, amt, len, ...rest] = w;
    if (!at.length) bad(n, '開頭要寫第幾拍'); if (at.some((a) => !(a >= 0 && a < prog.meter))) bad(n, `拍子要在 1 到 ${prog.meter} 之間`);
    if (!OPS[op]) bad(n, `沒有「${op ?? ''}」這個動作，可用 ${Object.keys(OPS).join('、')}`); if (!GROUPS[group]) bad(n, `沒有「${group ?? ''}」這組燈，可用 ${Object.keys(GROUPS).join('、')}`);
    if (!(+amt >= 0 && +amt <= 1)) bad(n, '亮度要在 0 到 1 之間'); if (!(+len > 0 && +len <= 16)) bad(n, '長度要在 0 到 16 拍之間');
    let ci = 0, every = 1; for (const x of rest) { if (/^[abc]$/.test(x)) ci = 'abc'.indexOf(x); else if (/^%[1-9]\d?$/.test(x)) every = +x.slice(1); else bad(n, `看不懂「${x}」`); }
    prog[sec].push({ line: n, at, op, group, amt: +amt, len: +len, ci, every });
  });
  return prog;
}

// pos：從第一小節開始算的拍數。sectionAt(小節) 說那一小節用哪段。沒有內部狀態，隨時可以跳
export function play(prog, pos, sectionAt, out = { rgb: new Float32Array(LAMPS * 3), level: new Float32Array(LAMPS), lines: new Map() }) {
  const { rgb, level, lines } = out, m = prog.meter, bar = Math.floor(pos / m); rgb.fill(0); level.fill(0); lines.clear(); let dim = 1;
  const wt = new Float32Array(LAMPS * 3);
  for (let b = bar; b >= bar - Math.ceil(16 / m) && b >= bar - 8; b--) for (const e of prog[sectionAt(b)] || []) {
    if (((b % e.every) + e.every) % e.every !== e.every - 1 && e.every > 1) continue;
    for (const a of e.at) {
      const start = b * m + a, x = (pos - start) / e.len; if (x < 0 || x >= 1) continue;
      const k = Math.round(start * 2), left = e.group === 'left';
      const v = e.op === 'hit' ? Math.min(1, x * e.len / .04) * (1 - x) ** 2.2 : e.op === 'swell' ? Math.sin(Math.PI * x) ** 2 : 1;
      if (e.op === 'dark') { dim = Math.min(dim, 1 - e.amt); lines.set(e.line, 1); continue; }
      lines.set(e.line, Math.max(lines.get(e.line) || 0, e.op === 'run' ? 1 - x * .7 : v));
      for (let i = 0; i < LAMPS; i++) {
        let g;
        if (e.op === 'run') { const p = (left ? 1 - x : x) * (LAMPS + 3) - 1.5; g = Math.exp(-((i - p) ** 2) / 1.6); } // left / right 是方向
        else g = GROUPS[e.group](i, Math.floor(k / 2)) * v;
        wt[i * 3 + e.ci] += g * e.amt;
      }
    }
  }
  for (let i = 0; i < LAMPS; i++) {
    const mv = wt[i * 3] * .6 * (.5 + .5 * Math.sin(i * .55 + pos * .3927)); wt[i * 3] -= mv; wt[i * 3 + 1] += mv; // 主色慢慢往第二色流動，不會整排同一個顏色
    const s = wt[i * 3] + wt[i * 3 + 1] + wt[i * 3 + 2], lv = (1 - Math.exp(-1.6 * s)) / .8 * dim; level[i] = Math.min(1, lv);
    for (let c = 0; c < 3 && s > 1e-4; c++) for (let j = 0; j < 3; j++) rgb[i * 3 + c] += prog.color[j][c] * wt[i * 3 + j] / s * level[i];
  }
  return out;
}

// 防閃爍：整片畫面一秒內最多亮起三次
export class Calmer {
  constructor() { this.out = 0; this.ups = []; this.rising = false; }
  gain(mean, t, dt) {
    this.ups = this.ups.filter((u) => t - u < 1); let want = mean;
    if (mean > this.out + .1 && !this.rising) { if (this.ups.length >= 3) want = Math.min(mean, this.out + .05 * Math.min(1, dt * 20)); else { this.ups.push(t); this.rising = true; } }
    if (mean <= this.out) this.rising = false;
    this.out = want; return mean > 1e-4 ? want / mean : 1;
  }
}
