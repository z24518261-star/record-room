// 3D 唱片房：只管畫面，不知道 Spotify 的存在
import * as THREE from './three.bundle.js';
import { RoomEnvironment, RoundedBoxGeometry } from './three.bundle.js';

export const COLS = 7, ROWS = 3, PER_PAGE = COLS * ROWS;
const FONT = '"Noto Serif TC","Noto Serif CJK TC","Songti TC","PMingLiU",serif';
const rnd = (() => { let s = 11; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
const ease = (t) => t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
const clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp;

function canvasTex(w, h, draw, rx = 1, ry = 1, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
}
const wood = (base, dark, lines = 260) => (g, w, h) => {
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  for (let i = 0; i < lines; i++) {
    let y = rnd() * h; const a = rnd() * 3 + 1, p = rnd() * 7, f = 90 + rnd() * 200;
    g.strokeStyle = dark; g.globalAlpha = .05 + rnd() * .2; g.lineWidth = .5 + rnd() * 2.4; g.beginPath();
    for (let x = 0; x <= w; x += 12) g.lineTo(x, y + Math.sin(x / f + p) * a * 2); g.stroke();
  } g.globalAlpha = 1;
};
const floorTex = (g, w, h) => {
  const n = 8, ph = h / n;
  for (let i = 0; i < n; i++) { let x = -rnd() * 300; while (x < w) {
    const l = 260 + rnd() * 260, v = rnd() * 16 - 8; g.save(); g.beginPath(); g.rect(x, i * ph, l, ph); g.clip();
    g.fillStyle = `rgb(${86 + v},${54 + v},${34 + v * .7})`; g.fillRect(x, i * ph, l, ph);
    for (let k = 0; k < 26; k++) { g.strokeStyle = '#2a160b'; g.globalAlpha = .05 + rnd() * .16; g.lineWidth = 1 + rnd() * 2; const y = i * ph + rnd() * ph; g.beginPath(); g.moveTo(x, y); g.lineTo(x + l, y + rnd() * 8 - 4); g.stroke(); }
    g.restore(); g.fillStyle = 'rgba(15,7,3,.75)'; g.fillRect(x, i * ph, 2, ph); g.fillRect(x, i * ph, l, 2); x += l; } }
};
const plaster = (g, w, h) => {
  g.fillStyle = '#808080'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 2600; i++) { const v = rnd() > .5 ? 255 : 0, r = 3 + rnd() * 34; g.fillStyle = `rgba(${v},${v},${v},${.012 + rnd() * .02})`; g.beginPath(); g.ellipse(rnd() * w, rnd() * h, r, r * .4, rnd() * 3, 0, 7); g.fill(); }
};

export function createRoom(canvas, on) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#0d0805');
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture; scene.environmentIntensity = .1;
  const cam = new THREE.PerspectiveCamera(36, 1, .05, 40);

  const std = (o) => new THREE.MeshStandardMaterial({ roughness: .8, ...o });
  const add = (geo, mat, x, y, z, p = scene, cast = true, recv = true) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = recv; p.add(m); return m; };
  const box = (w, h, d, r = 0) => r ? new RoundedBoxGeometry(w, h, d, 4, r) : new THREE.BoxGeometry(w, h, d);
  const cyl = (a, b, h, s = 48) => new THREE.CylinderGeometry(a, b, h, s);

  // 房間
  const L = -3.35, R = 3.75, H = 2.95, D = 12;
  const bump = canvasTex(1024, 1024, plaster, 2, 1, false);
  const wall = std({ color: '#a88d72', bumpMap: bump, bumpScale: 1.6, roughness: .95 });
  add(new THREE.PlaneGeometry(R - L, H), wall, (L + R) / 2, H / 2, 0, scene, false);
  const side = add(new THREE.PlaneGeometry(D, H), wall, L, H / 2, D / 2, scene, false); side.rotation.y = Math.PI / 2;
  const sideR = add(new THREE.PlaneGeometry(D, H), wall, R, H / 2, D / 2, scene, false); sideR.rotation.y = -Math.PI / 2;
  const fl = add(new THREE.PlaneGeometry(R - L, D), std({ map: canvasTex(1024, 1024, floorTex, 2.2, 2.6), roughness: .48 }), (L + R) / 2, 0, D / 2, scene, false); fl.rotation.x = -Math.PI / 2;
  const ce = add(new THREE.PlaneGeometry(R - L, D), std({ color: '#2b1d14' }), (L + R) / 2, H, D / 2, scene, false); ce.rotation.x = Math.PI / 2;
  const walnutT = canvasTex(1024, 512, wood('#6d4126', '#1f0e05')), walnut = std({ map: walnutT, roughness: .5 });
  const dark = std({ color: '#17110d', roughness: .55 }), brass = std({ color: '#c39a55', metalness: .95, roughness: .3, envMapIntensity: 7 });
  const steel = std({ color: '#d8d4cc', metalness: 1, roughness: .24, envMapIntensity: 8 });
  add(box(R - L, .1, .03), walnut, (L + R) / 2, .05, .015, scene, false);

  // 左牆的雨窗
  const uT = { value: 0 };
  const night = canvasTex(256, 384, (g, w, h) => {
    const q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, '#0d1a2b'); q.addColorStop(.65, '#1d3345'); q.addColorStop(1, '#16232c'); g.fillStyle = q; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 46; i++) { const x = rnd() * w, y = h * .42 + rnd() * h * .55, r = 4 + rnd() * 15, c = ['255,190,110', '255,130,80', '150,200,220', '255,226,170'][i % 4]; const k = g.createRadialGradient(x, y, 0, x, y, r); k.addColorStop(0, `rgba(${c},.75)`); k.addColorStop(.75, `rgba(${c},.4)`); k.addColorStop(1, `rgba(${c},0)`); g.fillStyle = k; g.fillRect(x - r, y - r, r * 2, r * 2); }
  });
  const glass = new THREE.ShaderMaterial({ uniforms: { t: uT, m: { value: night } }, vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec2 v;uniform float t;uniform sampler2D m;float h(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*45758.5);}
    vec3 drop(vec2 u,float s,float sp){vec2 g=u*vec2(s*1.5,s*.55);float c=floor(g.x);g.y+=t*sp*(.35+h(vec2(c,1.))) +h(vec2(c,2.))*9.;vec2 i=floor(g),f=fract(g)-.5;float r=h(i);f.x+=(r-.5)*.5;float on=step(.45,r);float d=smoothstep(.16,.02,length(f*vec2(1.,.5*2.7/1.)));float tr=smoothstep(.07,.0,abs(f.x))*smoothstep(0.,.5,f.y)*.55;return vec3(f*d,max(d,tr))*on;}
    void main(){vec3 a=drop(v,9.,.5)+drop(v+.37,17.,.32);vec3 c=texture2D(m,v+a.xy*.5).rgb;c+=a.z*vec3(.10,.14,.17);gl_FragColor=vec4(c*1.15,1.);#include <colorspace_fragment>
    }`.replace(';#include', ';\n#include') });
  const win = new THREE.Group(); win.position.set(L + .02, 1.62, 1.75); win.rotation.y = Math.PI / 2; scene.add(win);
  add(new THREE.PlaneGeometry(1.5, 1.7), glass, 0, 0, 0, win, false, false);
  for (const [w, h, x, y] of [[1.64, .07, 0, .87], [1.76, .09, 0, -.88], [.07, 1.7, -.78, 0], [.07, 1.7, .78, 0], [.035, 1.7, 0, 0], [1.5, .035, 0, .3]]) add(box(w, h, .09), dark, x, y, .03, win);

  // 矮櫃與喇叭
  const TX = -2.02, TOP = .7;
  const cab = new THREE.Group(); cab.position.set(TX, 0, .36); scene.add(cab);
  add(box(2.3, .5, .56, .012), walnut, 0, .44, 0, cab);
  for (let i = 0; i < 4; i++) { add(box(.555, .43, .02, .006), walnut, -.8475 + i * .565, .44, .285, cab); add(cyl(.011, .011, .02, 16), brass, -.8475 + i * .565 + (i % 2 ? -.22 : .22), .47, .305, cab).rotation.x = Math.PI / 2; }
  for (const x of [-1.02, 1.02]) for (const z of [-.2, .2]) add(cyl(.018, .011, .2, 16), dark, x, .1, z, cab);
  for (const x of [-.9, .9]) {
    add(box(.25, .42, .24, .01), walnut, x, TOP + .21, -.04, cab); add(box(.225, .395, .01), dark, x, TOP + .21, .082, cab);
    const cone = add(cyl(.082, .05, .02), std({ color: '#3b342e', roughness: .7 }), x, TOP + .145, .088, cab); cone.rotation.x = Math.PI / 2;
    add(new THREE.TorusGeometry(.085, .007, 12, 48), steel, x, TOP + .145, .093, cab); add(cyl(.03, .03, .012), steel, x, TOP + .315, .09, cab).rotation.x = Math.PI / 2;
  }

  // 唱機
  const deck = new THREE.Group(); deck.position.set(TX, TOP, .37); scene.add(deck);
  add(box(.58, .085, .44, .014), walnut, 0, .062, 0, deck); add(box(.57, .008, .43), std({ color: '#241b15', roughness: .35, metalness: .3 }), 0, .107, 0, deck);
  for (const x of [-.24, .24]) for (const z of [-.17, .17]) add(cyl(.026, .03, .022, 24), dark, x, .011, z, deck);
  const PX = -.065, DY = .134;
  add(cyl(.196, .196, .02, 96), steel, PX, .121, 0, deck);
  const groove = canvasTex(1024, 1024, (g, w) => { g.fillStyle = '#141212'; g.fillRect(0, 0, w, w); for (let r = 150; r < 508; r += 2.2) { const gap = [235, 320, 405].some((k) => Math.abs(r - k) < 5); g.strokeStyle = gap ? '#050505' : `rgba(255,255,255,${.03 + rnd() * .08})`; g.lineWidth = 1; g.beginPath(); g.arc(w / 2, w / 2, r, 0, 7); g.stroke(); } });
  const sheen = canvasTex(512, 512, (g, w) => { const q = g.createConicGradient(.5, w / 2, w / 2); for (const [a, v] of [[0, 0], [.08, .3], [.16, 0], [.5, 0], [.58, .24], [.66, 0], [1, 0]]) q.addColorStop(a, `rgba(255,214,160,${v})`); g.fillStyle = q; g.fillRect(0, 0, w, w); });
  function makeDisc() {
    const g = new THREE.Group(); const lab = std({ color: '#a8442f', roughness: .7 });
    add(cyl(.188, .188, .004, 96), [std({ color: '#0c0b0b', roughness: .4 }), std({ map: groove, roughness: .36 }), dark], 0, 0, 0, g);
    add(cyl(.061, .061, .0046, 64), lab, 0, 0, 0, g); add(box(.03, .0005, .006), std({ color: '#f3e6cd' }), 0, .0026, .036, g, false); add(box(.045, .0005, .004), std({ color: '#f3e6cd' }), 0, .0026, -.034, g, false);
    g.userData.label = lab; return g;
  }
  let disc = makeDisc(); disc.position.set(PX, DY, 0); deck.add(disc);
  const sh = add(new THREE.CircleGeometry(.186, 64), new THREE.MeshBasicMaterial({ map: sheen, transparent: true, depthWrite: false }), PX, DY + .0032, 0, deck, false, false); sh.rotation.x = -Math.PI / 2;
  add(cyl(.004, .004, .022, 16), steel, PX, DY + .008, 0, deck);
  // 唱臂：針的位置就是歌曲進度
  const PV = new THREE.Vector2(.205, -.135), AL = .278, dx = PX - PV.x, dz = -PV.y, d = Math.hypot(dx, dz), aim = Math.atan2(-dz, dx);
  const armAt = (r) => aim + Math.acos(clamp((d * d + AL * AL - r * r) / (2 * d * AL), -1, 1));
  const A0 = armAt(.18), A1 = armAt(.078), AREST = armAt(.236);
  add(cyl(.036, .04, .022), steel, PV.x, .12, PV.y, deck); add(cyl(.013, .013, .05, 24), steel, PV.x, .145, PV.y, deck);
  const arm = new THREE.Group(); arm.position.set(PV.x, .168, PV.y); arm.rotation.order = 'YXZ'; deck.add(arm);
  const tube = add(cyl(.0042, .0042, AL + .03, 12), steel, AL / 2 - .02, 0, 0, arm); tube.rotation.z = Math.PI / 2;
  const cw = add(cyl(.018, .018, .042, 24), steel, -.052, 0, 0, arm); cw.rotation.z = Math.PI / 2;
  add(box(.042, .01, .022, .003), dark, AL - .006, -.005, 0, arm); add(cyl(.0012, .0006, .02, 6), brass, AL, -.019, 0, arm);
  add(cyl(.016, .016, .012, 24), steel, .225, .116, .165, deck);
  const lampDot = add(cyl(.005, .005, .004, 12), new THREE.MeshBasicMaterial({ color: '#ffb35c' }), .19, .113, .165, deck, false);
  const deckHit = add(box(.62, .24, .48), new THREE.MeshBasicMaterial({ visible: false }), 0, .12, 0, deck, false, false); deckHit.userData.deck = true;

  // 落地燈
  const lamp = new THREE.Group(); lamp.position.set(-.47, 0, .62); scene.add(lamp);
  add(cyl(.14, .15, .025), brass, 0, .012, 0, lamp); add(cyl(.009, .009, 1.42, 16), brass, 0, .72, 0, lamp);
  const linen = canvasTex(256, 128, (g, w, h) => { g.fillStyle = '#ffd9a0'; g.fillRect(0, 0, w, h); const q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, 'rgba(120,55,10,.45)'); q.addColorStop(.5, 'rgba(255,240,210,.35)'); q.addColorStop(1, 'rgba(120,55,10,.4)'); g.fillStyle = q; g.fillRect(0, 0, w, h); g.globalAlpha = .12; for (let i = 0; i < 200; i++) { g.fillStyle = i % 2 ? '#fff' : '#7a4312'; g.fillRect(rnd() * w, 0, 1, h); } });
  const shade = add(new THREE.CylinderGeometry(.19, .235, .32, 64, 1, true), new THREE.MeshBasicMaterial({ map: linen, color: new THREE.Color(2.6, 1.7, .85), side: THREE.DoubleSide }), 0, 1.5, 0, lamp, false, false);
  const bulb = new THREE.PointLight('#ffb87a', 5.2, 9, 1.7); bulb.position.set(0, 1.5, 0); bulb.castShadow = true; bulb.shadow.mapSize.set(1024, 1024); bulb.shadow.radius = 5; bulb.shadow.bias = -.002; bulb.shadow.camera.near = .25; lamp.add(bulb);
  scene.add(new THREE.HemisphereLight('#d9a878', '#2a170c', .42));
  const moon = new THREE.SpotLight('#8fb7d6', 5, 8, .75, 1, 1.4); moon.position.set(L + .15, 1.7, 1.75); moon.target.position.set(-.6, 0, 3); scene.add(moon, moon.target);

  // 層架
  const SX = 1.72, SW = 3.36, SY = [2.0, 1.39, .78], CS = .42;
  for (const y of SY) { add(box(SW, .035, .2, .006), walnut, SX, y - .02, .1); add(box(SW, .022, .012), walnut, SX, y + .006, .195); }
  const spots = [];
  for (let i = 0; i < 3; i++) {
    const x = SX - 1.15 + i * 1.15, s = new THREE.SpotLight('#ffd9a8', 26, 5, .5, .85, 1.5); s.position.set(x, H - .16, 1.15); s.target.position.set(x, 1.25, 0); 
    scene.add(s, s.target); spots.push(s); const can = add(cyl(.05, .05, .15, 24), dark, x, H - .1, 1.17, scene, false); can.rotation.x = -.42; add(new THREE.CircleGeometry(.04, 24), new THREE.MeshBasicMaterial({ color: '#ffe3b5' }), x, H - .172, 1.2, scene, false, false).rotation.x = Math.PI / 2 - .42;
  } add(box(3, .025, .035), dark, SX, H - .013, 1.17, scene, false);

  // 沙發、地毯
  const moss = std({ color: '#4c5536', roughness: 1 }), rug = add(cyl(1.35, 1.35, .012, 96), std({ color: '#7c3b2a', roughness: 1 }), .5, .006, 2.05, scene, false); rug.scale.z = .62;
  add(new THREE.TorusGeometry(1.27, .012, 6, 96), std({ color: '#d2a878', roughness: 1 }), .5, .012, 2.05, scene, false).rotation.x = Math.PI / 2; scene.children.at(-1).scale.y = .59;
  const sofa = new THREE.Group(); sofa.position.set(3.05, 0, 2.25); sofa.rotation.y = -Math.PI / 2 - .1; scene.add(sofa);
  add(box(1.9, .24, .85, .07), moss, 0, .27, 0, sofa); for (const x of [-.44, .44]) add(box(.86, .16, .72, .06), moss, x, .45, .05, sofa); add(box(1.9, .5, .24, .09), moss, 0, .56, -.36, sofa); for (const x of [-.95, .95]) add(box(.2, .38, .88, .08), moss, x, .42, 0, sofa);
  const cu = add(box(.4, .4, .14, .065), std({ color: '#c08a3e', roughness: 1 }), -.55, .7, -.12, sofa); cu.rotation.set(-.3, .2, .1);

  // 牆上的投影
  const loader = new THREE.TextureLoader(); loader.setCrossOrigin('anonymous');
  const cache = new Map();
  const tex = (url) => { if (!cache.has(url)) { cache.set(url, loader.loadAsync(url).then((t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; })); cache.get(url).catch(() => cache.delete(url)); } return cache.get(url); };
  const proj = new THREE.Group(); proj.position.set(TX, 1.83, .012); scene.add(proj);
  const projArt = add(new THREE.PlaneGeometry(.86, .86), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0 }), 0, .12, 0, proj, false, false);
  const tc = document.createElement('canvas'); tc.width = 1024; tc.height = 256; const tt = new THREE.CanvasTexture(tc); tt.colorSpace = THREE.SRGBColorSpace;
  const projText = add(new THREE.PlaneGeometry(1.4, .35), new THREE.MeshBasicMaterial({ map: tt, transparent: true, opacity: 0 }), 0, -.5, 0, proj, false, false);
  const glow = new THREE.PointLight('#ffffff', 0, 2.6, 1.6); glow.position.set(0, .1, .5); proj.add(glow);
  const fit = (g, s, w) => { if (g.measureText(s).width <= w) return s; const a = [...s]; while (a.length && g.measureText(a.join('') + '…').width > w) a.pop(); return a.join('') + '…'; };
  function drawText(t, by) { const g = tc.getContext('2d'); g.clearRect(0, 0, 1024, 256); g.textAlign = 'center'; g.fillStyle = '#fff6e6'; g.shadowColor = 'rgba(40,18,6,.55)'; g.shadowBlur = 18; g.font = '600 96px ' + FONT; g.fillText(fit(g, t, 980), 512, 100); g.font = '600 58px ' + FONT; g.globalAlpha = .92; g.fillText(fit(g, by, 980), 512, 178); g.globalAlpha = 1; tt.needsUpdate = true; }
  // 從封面取一個主色，給圓標和牆上的微光用
  function tint(img) { const c = document.createElement('canvas'); c.width = c.height = 16; const g = c.getContext('2d'); try { g.drawImage(img, 0, 0, 16, 16); const p = g.getImageData(0, 0, 16, 16).data; let best = [168, 68, 47], sc = -1; for (let i = 0; i < p.length; i += 4) { const a = Math.max(p[i], p[i + 1], p[i + 2]), b = Math.min(p[i], p[i + 1], p[i + 2]), s = (a - b) * (a > 60 ? 1 : .3) + a * .15; if (s > sc) { sc = s; best = [p[i], p[i + 1], p[i + 2]]; } } return new THREE.Color().setRGB(...best.map((v) => v / 255), THREE.SRGBColorSpace); } catch { return new THREE.Color('#a8442f'); } }

  // 動畫小工具
  const tweens = new Set();
  const tween = (ms, f) => new Promise((ok) => tweens.add({ s: performance.now(), ms: reduced ? 1 : ms, f, ok }));

  // 架上的封面
  const covers = new THREE.Group(); scene.add(covers); let hover = null, gen = 0;
  const cg = box(CS, CS, .012), blank = std({ color: '#5a3b28' }), edge = std({ color: '#cbb491' });
  function setRecords(list) {
    const my = ++gen; covers.children.forEach((c) => c.userData.mat?.dispose()); covers.clear(); hover = null;
    list.slice(0, PER_PAGE).forEach((rec, i) => {
      const m = add(cg, [edge, edge, edge, edge, blank, dark], SX - (COLS - 1) / 2 * .47 + (i % COLS) * .47, SY[i / COLS | 0] + CS / 2 * .985, .105, covers);
      m.rotation.x = -.13; m.userData = { rec, i, z: .105, pull: 0 };
      if (rec.art) tex(rec.art).then((t) => { if (my !== gen) return; const f = std({ map: t, roughness: .6 }); m.userData.mat = f; m.material = [edge, edge, edge, edge, f, dark]; }).catch(() => {});
    }); renderer.shadowMap.needsUpdate = true;
  }

  // 播放狀態
  let now = null, playing = false, frac = 0, lift = 1, armAng = AREST, spin = 0, swapping = false, artGen = 0;
  async function setTrack(t) {
    const newRecord = !now || now.art !== t.art || now.album !== t.album; now = t; drawText(t.title, t.by); const my = ++artGen;
    if (!newRecord) { projText.material.opacity = .95; return; }
    const loading = t.artBig || t.art ? tex(t.artBig || t.art).catch(() => null) : Promise.resolve(null); swapping = true;
    const o0 = projArt.material.opacity; tween(260, (k) => { projArt.material.opacity = o0 * (1 - k); projText.material.opacity = Math.max(.0, .95 * (1 - k)); });
    const old = disc, tx = await Promise.race([loading, new Promise((r) => setTimeout(r, 2500))]); if (my !== artGen) return;
    const col = tx ? tint(tx.image) : new THREE.Color('#a8442f');
    await tween(430, (k) => { old.position.y = DY + k * .3; old.position.x = PX - k * .1; old.rotation.z = k * .5; old.scale.setScalar(Math.max(.001, 1 - k * k)); sh.visible = false; });
    deck.remove(old); if (my !== artGen) { disc = makeDisc(); disc.position.set(PX, DY, 0); deck.add(disc); sh.visible = true; return; }
    disc = makeDisc(); disc.userData.label.color.copy(col); deck.add(disc); const nd = disc;
    projArt.material.map = tx || null; projArt.material.needsUpdate = true; glow.color.copy(col).lerp(new THREE.Color('#fff'), .4);
    tween(900, (k) => { if (my === artGen) { projArt.material.opacity = tx ? .93 * k : 0; projText.material.opacity = .95 * k; glow.intensity = .55 * k; } });
    await tween(560, (k) => { nd.position.set(PX + (1 - k) * .1, DY + (1 - k) * .3, 0); nd.rotation.z = -(1 - k) * .5; nd.scale.setScalar(Math.max(.001, k)); });
    sh.visible = true; if (my === artGen) swapping = false;
  }

  // 鏡頭
  const VIEWS = { room: { c: [.02, 1.4, .1], w: 7.7, h: 2.72, dir: [.06, .05, 1] }, deck: { c: [TX, 1.42, .3], w: 1.75, h: 2.25, dir: [.16, .2, 1] }, shelf: { c: [SX, 1.6, .1], w: 3.95, h: 2.05, dir: [-.03, .03, 1] } };
  let view = 'room'; const inset = { r: 0, b: 0 }; const camP = new THREE.Vector3(), camL = new THREE.Vector3(), wantP = new THREE.Vector3(), wantL = new THREE.Vector3(), ptr = { x: 0, y: 0 }; let W = 1, Hh = 1, first = true;
  function aimCam() {
    const v = VIEWS[view], a = Math.max(.2, (W - inset.r) / (Hh - inset.b)), tan = Math.tan(cam.fov * Math.PI / 360) * (Hh - inset.b) / Hh;
    const dist = Math.min(10.5, Math.max(v.h / 2 / tan, v.w / 2 / (tan * a))); wantL.set(...v.c); wantP.set(...v.dir).normalize().multiplyScalar(dist).add(wantL); wantP.x = clamp(wantP.x, L + .3, R - .3); wantP.y = clamp(wantP.y, .5, H - .15);
    cam.setViewOffset(W, Hh, inset.r / 2, inset.b / 2, W, Hh); if (first || reduced) { camP.copy(wantP); camL.copy(wantL); first = false; }
  }
  function resize() { W = innerWidth; Hh = innerHeight; renderer.setPixelRatio(Math.min(devicePixelRatio, W < 700 ? 2 : 1.75)); renderer.setSize(W, Hh, false); cam.aspect = W / Hh; aimCam(); }
  addEventListener('resize', resize);

  const ray = new THREE.Raycaster(), v2 = new THREE.Vector2();
  function pick(e) { v2.set(e.clientX / W * 2 - 1, 1 - e.clientY / Hh * 2); ray.setFromCamera(v2, cam); return ray.intersectObjects([...covers.children, deckHit], false)[0]?.object || null; }
  canvas.addEventListener('pointermove', (e) => { if (e.pointerType === 'touch') return; ptr.x = e.clientX / W - .5; ptr.y = e.clientY / Hh - .5; const o = pick(e); hover = o?.userData.rec ? o : null; canvas.style.cursor = o ? 'pointer' : ''; on.hover(hover?.userData.rec || null, e.clientX, e.clientY); });
  canvas.addEventListener('pointerleave', () => { hover = null; on.hover(null); });
  canvas.addEventListener('click', (e) => { const o = pick(e); if (o?.userData.rec) on.record(o.userData.rec); else if (o?.userData.deck) on.deck(); else on.empty(); });

  let last = performance.now(), dead = false;
  function frame(t) {
    if (dead) return; requestAnimationFrame(frame); if (document.hidden) { last = t; return; } const dt = Math.min(.05, (t - last) / 1000); last = t;
    for (const w of [...tweens]) { const k = clamp((performance.now() - w.s) / w.ms, 0, 1); w.f(ease(k)); if (k === 1) { tweens.delete(w); w.ok(); } }
    const run = playing && !swapping, down = run && Math.abs(armAng - lerp(A0, A1, frac)) < .02;
    spin = lerp(spin, run ? 1 : 0, 1 - Math.exp(-dt * 2.2)); if (!reduced) disc.rotation.y -= spin * dt * 3.49; // 33⅓ 轉
    const wantA = now && !swapping && (playing || frac > 0) ? lerp(A0, A1, frac) : AREST; if (lift > .6 || Math.abs(wantA - armAng) < .02) armAng = lerp(armAng, wantA, reduced ? 1 : 1 - Math.exp(-dt * 4)); lift = lerp(lift, down ? 0 : 1, 1 - Math.exp(-dt * 6));
    arm.rotation.y = armAng; arm.rotation.z = lerp(-.022, .07, lift); lampDot.material.color.set(playing ? '#ffb35c' : '#5a2c14');
    for (const c of covers.children) { const u = c.userData; u.pull = lerp(u.pull, c === hover ? 1 : 0, 1 - Math.exp(-dt * 12)); c.position.z = u.z + u.pull * .11; c.rotation.x = -.13 * (1 - u.pull); }
    if (!reduced) uT.value += dt; const q = 1 - Math.exp(-dt * 3.2); camP.lerp(wantP, q); camL.lerp(wantL, q);
    cam.position.set(camP.x + (reduced ? 0 : ptr.x * .16), camP.y - (reduced ? 0 : ptr.y * .08), camP.z); cam.lookAt(camL); renderer.render(scene, cam);
  }
  resize(); renderer.shadowMap.needsUpdate = true; requestAnimationFrame(frame);
  return {
    setRecords, setTrack, setPlaying(p) { playing = p; }, setProgress(f) { frac = clamp(f || 0, 0, 1); },
    setView(v) { view = v; aimCam(); }, setInset(r, b) { inset.r = r; inset.b = b; aimCam(); },
    screenOf(i) { const m = covers.children[i]; if (!m) return null; const p = m.getWorldPosition(new THREE.Vector3()).project(cam); return [(p.x + 1) / 2 * W, (1 - p.y) / 2 * Hh]; },
  };
}
