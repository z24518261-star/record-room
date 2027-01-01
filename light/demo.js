// 示範曲：全部用程式算出來的，沒有版權問題。也拿來驗證拍子抓得準不準
export function demoSong({ sr = 22050, bpm = 122, meter = 4, bars = 28, lead = .31 } = {}) {
  const spb = 60 / bpm, len = Math.ceil((bars * meter * spb + lead + 1.5) * sr), x = new Float32Array(len), at = (b) => Math.round((lead + b * spb) * sr);
  let s = 7; const rnd = () => { s = (s * 16807) % 2147483647; return s / 1073741823.5 - 1; };
  const add = (i, n, f) => { for (let k = 0; k < n && i + k < len; k++) x[i + k] += f(k / sr, k); };
  const hz = (n) => 440 * 2 ** ((n - 69) / 12), prog = [[57, 60, 64, 67], [53, 57, 60, 64], [48, 52, 55, 59], [55, 59, 62, 65]];
  const part = (b) => (b < bars * .15 ? 0 : b < bars * .43 ? 1 : b < bars * .57 ? 0 : 2);
  for (let b = 0; b < bars; b++) {
    const p = part(b), c = prog[b % 4], t0 = b * meter;
    for (const n of c) { const f = hz(n); add(at(t0), Math.round(meter * spb * sr), (t) => { const e = Math.min(1, t * 3, (meter * spb - t) * 6); return .035 * e * (Math.sin(6.2832 * f * t) + .5 * Math.sin(6.2832 * f * 2.003 * t) + .25 * Math.sin(6.2832 * f * 3.01 * t)); }); }
    for (let q = 0; q < meter; q++) {
      if (p || q === 0) { const g = (q === 0 ? .62 : p === 2 ? .5 : .4) * (p ? 1 : .5); add(at(t0 + q), Math.round(.25 * sr), (t) => g * Math.exp(-t * 16) * Math.sin(6.2832 * (48 * t + 5.5 * (1 - Math.exp(-t * 34))))); }
      if (p && q % 2) add(at(t0 + q), Math.round(.18 * sr), (t) => .2 * Math.exp(-t * 22) * (rnd() + .5 * Math.sin(1200 * t)));
      for (const o of p === 2 ? [0, .5] : [.5]) { let z = 0; add(at(t0 + q + o), Math.round(.06 * sr), (t) => { const r = rnd(), y = r - z; z = r; return (p ? .07 : .03) * Math.exp(-t * 70) * y; }); }
      if (p) { const f = hz(c[0] - 24 + (q === 3 ? 7 : 0)); add(at(t0 + q + .5), Math.round(spb * .45 * sr), (t) => .2 * Math.exp(-t * 5) * Math.tanh(2 * Math.sin(6.2832 * f * t))); }
      if (p === 2) for (const o of [0, .25, .5, .75]) { const f = hz(c[(q * 4 + o * 4) % 4] + 12 * (1 + (o === .5))); add(at(t0 + q + o), Math.round(spb * .3 * sr), (t) => .05 * Math.exp(-t * 13) * Math.sin(6.2832 * f * t + 2 * Math.exp(-t * 20) * Math.sin(6.2832 * f * 2 * t))); }
    }
  }
  for (let i = 0; i < len; i++) x[i] = Math.tanh(x[i] * 1.1);
  return { pcm: x, sr, bpm, lead };
}
