// 示範來源：不連線、不出聲，用自己畫的封面讓畫面和操作都能先試
const A = [
  ['朝のひかり', '光と雨のレコード', 'sun', '#e9b872', '#c4553b'], ['車窓から', '光と雨のレコード', 'rail', '#2f5d62', '#e8d9b0'],
  ['ふたりの帰り道', '光と雨のレコード', 'road', '#39395f', '#f0a868'], ['雨の日の喫茶店', '光と雨のレコード', 'rain', '#23404f', '#a9c7c4'],
  ['末班車之後', '示範唱片', 'rail', '#1d2233', '#d4a24c'], ['陽台植物', '示範唱片', 'leaf', '#dfe3c6', '#4b6b3c'],
  ['深夜便利店', '示範唱片', 'grid', '#0f3b4c', '#f2e3b3'], ['海邊的電話亭', '示範唱片', 'sea', '#9fc6c9', '#b5402f'],
  ['慢慢走', '示範唱片', 'road', '#d9cbb0', '#54402f'], ['第三杯咖啡', '示範唱片', 'cup', '#6b2f22', '#ecd9bd'],
  ['週日的收音機', '示範唱片', 'grid', '#c98a2c', '#3a2417'], ['山腳小鎮', '示範唱片', 'hill', '#b9c9b4', '#2f4a43'],
  ['夏天還沒走', '示範唱片', 'sun', '#3f8f8b', '#f4d35e'], ['屋簷', '示範唱片', 'rain', '#4a3b52', '#e2b6a0'],
  ['舊底片', '示範唱片', 'grid', '#2b2422', '#c9533f'], ['晚風', '示範唱片', 'sea', '#26304f', '#e6b89c'],
  ['沒寄出的信', '示範唱片', 'road', '#a63d2f', '#f3e3c8'], ['苔', '示範唱片', 'leaf', '#24382a', '#a7b86a'],
  ['清晨四點', '示範唱片', 'hill', '#3a4a6b', '#e9d5c0'], ['白襯衫', '示範唱片', 'cup', '#d5dadb', '#385a7c'],
  ['車站前', '示範唱片', 'rail', '#8c5a3c', '#f0dcb4'], ['月台盡頭', '示範唱片', 'sun', '#1f2a44', '#d9dfe6'],
  ['小雨轉晴', '示範唱片', 'rain', '#d8b45a', '#33535f'], ['河岸', '示範唱片', 'sea', '#5e7f5b', '#f1e4be'],
];
const SONGS = ['開窗', '等一班車', '第二月台', '慢速快門', '雨停以前', '牆上的光', '回家的路', '還沒熄燈'];

export function paintCover(title, style, bg, fg) {
  const c = document.createElement('canvas'); c.width = c.height = 400;
  const g = c.getContext('2d'); g.fillStyle = bg; g.fillRect(0, 0, 400, 400);
  g.fillStyle = g.strokeStyle = fg; g.lineWidth = 6; g.lineCap = 'round';
  let s = [...title].reduce((a, x) => (a * 31 + x.codePointAt(0)) >>> 0, 7);
  const r = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  const arc = (x, y, q, a = 0, b = 7) => { g.beginPath(); g.arc(x, y, q, a, b); };
  if (style === 'sun') { arc(200, 235, 105); g.fill(); g.fillStyle = bg; for (let i = 0; i < 6; i++) g.fillRect(0, 235 + i * 18, 400, 3 + i * 2.4); }
  if (style === 'rail') { for (let i = -5; i <= 5; i++) { g.beginPath(); g.moveTo(200 + i * 9, 130); g.lineTo(200 + i * 110, 400); g.lineWidth = i % 5 ? 2 : 9; g.stroke(); } arc(280, 90, 28); g.fill(); }
  if (style === 'road') { g.beginPath(); g.moveTo(60, 400); g.bezierCurveTo(330, 330, 40, 220, 250, 130); g.lineTo(262, 130); g.bezierCurveTo(130, 230, 440, 320, 270, 400); g.fill(); arc(255, 92, 20); g.fill(); }
  if (style === 'rain') for (let i = 0; i < 70; i++) { const x = r() * 420, y = 90 + r() * 320, l = 14 + r() * 50; g.lineWidth = 1.5 + r() * 4; g.beginPath(); g.moveTo(x, y); g.lineTo(x - l * .25, y + l); g.stroke(); }
  if (style === 'leaf') for (let i = 0; i < 9; i++) { g.save(); g.translate(200, 390); g.rotate((i - 4) * .3); g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(48, -150, 0, -265 + Math.abs(i - 4) * 18); g.quadraticCurveTo(-48, -150, 0, 0); g.globalAlpha = .55 + r() * .45; g.fill(); g.restore(); }
  if (style === 'grid') for (let y = 0; y < 5; y++) for (let x = 0; x < 6; x++) { g.globalAlpha = r() > .4 ? 1 : .22; g.fillRect(44 + x * 54, 118 + y * 52, 40, 36); }
  if (style === 'sea') { arc(290, 135, 34); g.fill(); for (let j = 0; j < 9; j++) { g.lineWidth = 2 + j; g.beginPath(); for (let x = -10; x <= 410; x += 10) g.lineTo(x, 200 + j * 24 + Math.sin(x / (26 + j * 5) + j) * (4 + j)); g.stroke(); } }
  if (style === 'hill') for (let j = 0; j < 4; j++) { g.globalAlpha = .3 + j * .23; g.beginPath(); g.moveTo(0, 400); for (let x = 0; x <= 400; x += 10) g.lineTo(x, 190 + j * 48 + Math.sin(x / (55 + j * 14) + j * 2.1) * 34); g.lineTo(400, 400); g.fill(); }
  if (style === 'cup') { arc(200, 235, 112); g.fill(); g.fillStyle = bg; arc(200, 235, 88); g.fill(); g.fillStyle = fg; g.globalAlpha = .75; arc(200, 235, 76); g.fill(); g.globalAlpha = 1; g.lineWidth = 24; arc(320, 235, 34, -1.3, 1.3); g.stroke(); }
  g.globalAlpha = 1; g.fillStyle = fg; g.font = '600 30px "Noto Serif TC","Noto Serif CJK TC","Songti TC",serif'; g.textBaseline = 'top'; g.fillText(title, 26, 26, 348);
  return c.toDataURL('image/jpeg', .9);
}

export function createDemo(emit) {
  const recs = A.map(([title, by, st, bg, fg], n) => ({ kind: 'album', id: 'd' + n, uri: 'demo:' + n, title, by, art: paintCover(title, st, bg, fg), count: 6 + n % 3 }));
  recs.forEach((r, n) => { r.artBig = r.art; r.tracks = Array.from({ length: r.count }, (_, i) => ({ uri: r.uri + ':' + i, title: SONGS[(i + n) % 8], by: r.by, ms: 178000 + ((i * 37 + n * 13) % 90) * 1000, index: i, art: r.art, artBig: r.art, album: r.title })); });
  let list = [], i = 0, paused = true, base = 0, at = 0, timer;
  const pos = () => paused ? base : base + Date.now() - at;
  const push = () => { clearTimeout(timer); const t = list[i]; if (!t) return; if (!paused) timer = setTimeout(() => step(1), t.ms - pos()); emit('state', { track: t, paused, position: pos(), duration: t.ms, next: list.slice(i + 1, i + 3), contextUri: t.uri.replace(/:\d+$/, '') }); };
  const load = (l, n) => { list = l; i = n; base = 0; at = Date.now(); paused = false; push(); };
  const step = (d) => { if (!list.length) return; if (d < 0 && pos() > 3000) d = 0; i = (i + d + list.length) % list.length; base = 0; at = Date.now(); push(); };
  return {
    live: false,
    async start() { return { display_name: '示範' }; },
    async library(kind) { return kind === 'album' ? recs : recs.slice(0, 5).map((r, n) => ({ ...r, kind: 'playlist', title: ['下雨天', '開車聽', '睡前', '工作用', '老歌'][n], by: '示範歌單', art: recs[n * 4 + 3].art, artBig: recs[n * 4 + 3].art })); },
    async liked() { const tracks = recs.slice(0, 12).map((r, n) => ({ ...r.tracks[n % 6], index: n })); return { kind: 'tracks', id: 'liked', title: '喜歡的歌', by: '示範', tracks, count: 12 }; },
    async tracks(r) { return r.tracks; },
    async search(q) { const m = (s) => s.toLowerCase().includes(q.toLowerCase()); return { tracks: recs.flatMap((r) => r.tracks).filter((t) => m(t.title)).slice(0, 10), records: recs.filter((r) => m(r.title) || m(r.by)).slice(0, 10) }; },
    async playRecord(r, index = 0) { load(r.tracks, r.tracks.findIndex((t) => t.index === index)); },
    async playTracks(l, n) { load(l, n); },
    toggle() { if (!list.length) return; base = pos(); at = Date.now(); paused = !paused; push(); },
    next: () => step(1), prev: () => step(-1),
    seek(ms) { base = ms; at = Date.now(); push(); },
    volume() {}, stop() { clearTimeout(timer); },
  };
}
