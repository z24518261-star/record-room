// 3D 唱片房：只管畫面，不知道 Spotify 的存在
import * as THREE from './three.bundle.js';
import { RoomEnvironment } from './three.bundle.js';
import { RoundedBoxGeometry } from './three.bundle.js';
import { EffectComposer } from './three.bundle.js';
import { ShaderPass } from './three.bundle.js';
import { UnrealBloomPass } from './three.bundle.js';
import { OutputPass } from './three.bundle.js';
import { ScenePass, gradeShader } from './look.js';

// 小到一個像素內的凹凸面會除以零變成 NaN，再被環境反射擴散成整片黑：在源頭擋掉
{ const C = THREE.ShaderChunk; C.bumpmap_pars_fragment = C.bumpmap_pars_fragment.replace('dFdx( surf_pos.xyz ) )', 'dFdx( surf_pos.xyz ) + vec3( 1e-7 ) )').replace('dFdy( surf_pos.xyz ) )', 'dFdy( surf_pos.xyz ) + vec3( 1e-7, -1e-7, 2e-7 ) )').replace('normalize( abs( fDet ) * surf_norm - vGrad )', 'normalize( ( abs( fDet ) + 1e-6 ) * surf_norm - vGrad )');
  C.opaque_fragment = C.opaque_fragment.replace('gl_FragColor = vec4( outgoingLight, diffuseColor.a );', 'float okSum = dot( outgoingLight, vec3( 1. ) ); gl_FragColor = vec4( okSum >= 0. && okSum < 1e4 ? outgoingLight : vec3( 0. ), diffuseColor.a );'); }
export const COLS = 7, ROWS = 3, PER_PAGE = COLS * ROWS;
const PHONE = matchMedia('(pointer: coarse)').matches || Math.min(innerWidth, innerHeight) < 600;
const FONT = '"Noto Serif TC","Noto Serif CJK TC","Songti TC","PMingLiU",serif';
let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const ease = (t) => t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
const clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp;

function canvasTex(w, h, draw, rx = 1, ry = 1, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = PHONE ? 2 : 8;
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
// 洞石：牆面和地板用
const stone = (base, veins, joints) => (g, w, h) => {
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 520; i++) { g.fillStyle = rnd() > .5 ? '#f6f1e8' : '#4b443c'; g.globalAlpha = .012 + rnd() * .03; const r = 20 + rnd() * 110; g.beginPath(); g.ellipse(rnd() * w, rnd() * h, r, r * (.35 + rnd() * .5), rnd() * 3, 0, 7); g.fill(); }
  for (let i = 0; i < veins; i++) { let x = rnd() * w, y = rnd() * h, a = .5 + rnd() * .5; g.strokeStyle = rnd() > .45 ? '#efe8dc' : '#5a5148'; g.globalAlpha = .1 + rnd() * .22; g.lineWidth = .5 + rnd() * 1.6; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 40; k++) { a += (rnd() - .5) * .5; x += Math.cos(a) * 14; y += Math.sin(a) * 14; g.lineTo(x, y); } g.stroke(); }
  if (joints) for (let y = 0; y < 3; y++) { const k = y * h / 3; g.globalAlpha = .035; g.fillStyle = y % 2 ? '#000' : '#fff'; g.fillRect(0, k, w, h / 3); g.globalAlpha = .6; g.fillStyle = '#3c352d'; g.fillRect(0, k, w, 2.5); g.fillRect((y % 2 ? .25 : .75) * w, k, 2.5, h / 3); } g.globalAlpha = 1;
};
const tiles = (g, w, h) => { stone('#877d71', 26)(g, w, h); for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) { g.fillStyle = rnd() > .5 ? '#fff' : '#000'; g.globalAlpha = .02 + rnd() * .05; g.fillRect(x * w / 2, y * h / 2, w / 2, h / 2); } g.globalAlpha = .55; g.fillStyle = '#3b2e23'; for (const k of [0, .5]) { g.fillRect(k * w, 0, 2.5, h); g.fillRect(0, k * h, w, 2.5); } g.globalAlpha = 1; };
const NOISE = `
float h1(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*ns(p);p=p*2.03+7.1;a*=.5;}return s;}`;
const END = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}';

// 一天的光線。時刻、天頂、地平線、陽光或月光顏色、強度、環境光、室內燈
const DAY = [
  [0, '#040812', '#0d1a30', '#9db8e8', .5, .2, 1], [4.8, '#08112a', '#25304f', '#9db8e8', .35, .22, 1],
  [6.2, '#3a5c92', '#f2a070', '#ffae74', 2.2, .6, .65], [8.5, '#3f80c4', '#cfe0ea', '#ffe9c8', 4.4, 1.15, .25],
  [13, '#2f74bd', '#bfdcec', '#fff4e2', 5, 1.35, .15], [16.4, '#4f83b6', '#f0cf9c', '#ffd596', 4.4, 1.05, .3],
  [18, '#4a6fa8', '#d9a184', '#ff9a5c', 2.2, .7, .7], [18.7, '#2f5590', '#7c95bd', '#c9b4c0', .5, .5, .9], [19.3, '#123a6c', '#2b5f96', '#a9b4e0', .35, .34, 1], [20.4, '#050a16', '#111f38', '#9db8e8', .5, .2, 1], [24, '#040812', '#0d1a30', '#9db8e8', .5, .2, 1],
].map(([h, a, b, c, ...n]) => ({ h, z: new THREE.Color(a), o: new THREE.Color(b), s: new THREE.Color(c), n }));

export function createRoom(canvas, on) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches, small = PHONE; let lite = small; // 手機、平板一開始就走輕量版
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.AgXToneMapping; renderer.toneMappingExposure = 1.35;
  const scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture; scene.environmentIntensity = .12;
  // 在客廳中央拍一圈當反射和間接光，金屬、石材照到的就是這間房子本身
  const cubeRT = new THREE.WebGLCubeRenderTarget(small ? 128 : 256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), cubeCam = new THREE.CubeCamera(.1, 400, cubeRT); cubeCam.position.set(0, 1.5, 3.4); let envRT = null;
  function shootEnv() { scene.environmentIntensity = envRT ? .8 : .12; for (const p of panes) p.visible = false; cubeCam.update(renderer, scene); for (const p of panes) p.visible = true; const old = envRT; envRT = pm.fromCubemap(cubeRT.texture); scene.environment = envRT.texture; scene.environmentIntensity = .8; old?.dispose(); }
  // 反射依房間尺寸修正，窗和火才會映在對的位置
  const boxed = (m) => { m.onBeforeCompile = (s) => { s.vertexShader = 'varying vec3 wPos;\n' + s.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nwPos=(modelMatrix*vec4(transformed,1.)).xyz;'); s.fragmentShader = 'varying vec3 wPos;\n' + s.fragmentShader.replace('#include <envmap_physical_pars_fragment>', THREE.ShaderChunk.envmap_physical_pars_fragment.replace('reflectVec = transformDirectionByInverseViewMatrix( reflectVec, viewMatrix );', 'reflectVec = transformDirectionByInverseViewMatrix( reflectVec, viewMatrix );{vec3 A=(vec3(5.7,4.1,12.)-wPos)/reflectVec,B=(vec3(-5.7,0.,-.05)-wPos)/reflectVec,M=max(A,B);float K=min(min(M.x,M.y),M.z);reflectVec=normalize(wPos+reflectVec*max(K,0.)-vec3(0.,1.5,3.4));}')); }; return m; };
  const cam = new THREE.PerspectiveCamera(38, 1, .05, 400);

  const std = (o) => new THREE.MeshStandardMaterial({ roughness: .8, ...o });
  let addN = 0; const add = (geo, mat, x, y, z, p = scene, cast = true, recv = true) => { const m = new THREE.Mesh(geo, mat); m.userData.k = addN++; m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = recv; p.add(m); return m; };
  const box = (w, h, d, r = 0) => r ? new RoundedBoxGeometry(w, h, d, 2, r) : new THREE.BoxGeometry(w, h, d);
  const cyl = (a, b, h, s = 48) => new THREE.CylinderGeometry(a, b, h, s);
  // 依實際尺寸鋪材質，接縫才會連續
  const slab = (w, h, d, x, y, z, mat, scale, p = scene, cast = true) => {
    const g = box(w, h, d), P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv;
    for (let i = 0; i < P.count; i++) { const a = P.getX(i) + x, b = P.getY(i) + y, c = P.getZ(i) + z; if (Math.abs(N.getZ(i)) > .5) U.setXY(i, a / scale, b / scale); else if (Math.abs(N.getX(i)) > .5) U.setXY(i, c / scale, b / scale); else U.setXY(i, a / scale, c / scale); }
    return add(g, mat, x, y, z, p, cast);
  };
  const uT = { value: 0 }, uWet = { value: 0 }, uSnow = { value: 0 }, uNight = { value: 1 }, uZen = { value: new THREE.Color() }, uHor = { value: new THREE.Color() }, uSun = { value: new THREE.Vector3(0, 1, 0) }, uSunC = { value: new THREE.Color() }, uCloud = { value: 0 }, uDay = { value: 0 };
  const uGain = { value: 1 }, uPh = { value: 0 }, uPw = { value: new THREE.Vector4(0, 0, 0, 1) }, uPd = { value: null }, uPk = { value: null }, uPb = { value: null }, uPn = { value: null }, uPm = { value: null };

  // ── 建築 ──
  const W2 = 5.7, H = 4.1, D = 12, FZ = .45;
  const weave = canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#777'; g.fillRect(0, 0, w, h); for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) { const v = 90 + rnd() * 130 | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.beginPath(); g.ellipse(x * 8 + 4 + rnd() * 2, y * 8 + 4 + rnd() * 2, 4.4, 2.8, (x + y) % 2 ? .6 : -.6, 0, 7); g.fill(); } }, 5, 5, false);
  const cloth = (color, k = 1) => new THREE.MeshPhysicalMaterial({ color, roughness: 1, bumpMap: weave, bumpScale: 2.2 * k, sheen: .6, sheenRoughness: .7, sheenColor: new THREE.Color(color).lerp(new THREE.Color('#fff'), .3) });
  const travT = canvasTex(1024, 1024, stone('#98918a', 30, true)); travT.offset.x = .5; const trav = std({ map: travT, roughness: .78, bumpMap: travT, bumpScale: .22 });
  const tileT = canvasTex(1024, 1024, tiles), floorM = boxed(std({ map: tileT, roughness: .24, ...(PHONE ? {} : { bumpMap: tileT, bumpScale: .25 }) }));
  const walnutT = canvasTex(1024, 1024, wood('#69503a', '#1d120a', 460)), walnut = std({ map: walnutT, roughness: .5, bumpMap: walnutT, bumpScale: .35 }); const walnutVT = walnutT.clone(); walnutVT.center.set(.5, .5); walnutVT.rotation = Math.PI / 2; walnutVT.needsUpdate = true; const walnutV = std({ map: walnutVT, roughness: .5, bumpMap: walnutVT, bumpScale: .35 });
  const dark = std({ color: '#15110e', roughness: .5 }), brass = std({ color: '#c8a05c', metalness: .95, roughness: .28 });
  const steel = std({ color: '#d8d4cc', metalness: 1, roughness: .24 }), plasterM = std({ color: '#97836c', roughness: .95 });
  slab(W2 * 2, .2, D, 0, -.1, D / 2, floorM, 2.4, scene, false);
  for (const s of [-1, 1]) { slab(.3, H, D, s * (W2 + .15), H / 2, D / 2, trav, 3); add(box(.02, .09, D), dark, s * (W2 - .01), .045, D / 2, scene, false); }
  slab(W2 * 2, H, .2, 0, H / 2, D + .1, walnut, 2.2);
  const roof = slab(W2 * 2 + 1.2, .3, D + 2.2, 0, H + .15, D / 2 - .9, walnut, 2.2); roof.material = [plasterM, plasterM, dark, walnut, plasterM, plasterM];
  for (let i = -9; i <= 9; i++) add(box(.06, .09, D - .2), walnut, i * .6, H - .045, D / 2 + .05, scene, false);

  // 中央雙面火爐：室內外都看得到火
  const FW = 1.48, OW = .98, OB = .42, OT = 1.16;
  slab(FW * 2, OB, .9, 0, OB / 2, 0, trav, 3); slab(FW * 2, H - OT, .9, 0, (H + OT) / 2, 0, trav, 3);
  for (const s of [-1, 1]) slab(FW - OW, OT - OB, .9, s * (FW + OW) / 2, (OB + OT) / 2, 0, trav, 3);
  const soot = std({ color: '#171412', roughness: .95, bumpMap: travT, bumpScale: .8 }), hearth = std({ color: '#1b1816', roughness: .82, bumpMap: travT, bumpScale: .3 });
  for (const s of [-1, 1]) add(box(.03, OT - OB, .84), soot, s * (OW - .014), (OT + OB) / 2, 0); add(box(OW * 2, .03, .84), soot, 0, OT - .014, 0);
  add(box(4.1, .09, .5, .008), hearth, 0, .33, .68); for (const z of [-.44, .44]) { add(box(OW * 2, .025, .03), brass, 0, OB + .012, z); add(box(OW * 2, .025, .03), brass, 0, OT - .012, z); }
  add(box(OW * 2 - .1, .03, .5), dark, 0, OB + .015, 0);
  const ember = new THREE.MeshStandardMaterial({ color: '#20130c', roughness: 1, emissive: '#ff4a10', emissiveIntensity: 1.2, emissiveMap: canvasTex(256, 128, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); for (let i = 0; i < 150; i++) { g.fillStyle = `rgba(255,255,255,${rnd() * .7})`; g.fillRect(rnd() * w, rnd() * h, 3 + rnd() * 16, 1 + rnd() * 3); } }) });
  for (let i = 0; i < 8; i++) { const l = add(cyl(.045, .055, .5 + rnd() * .4, 10), ember, -.7 + i * .2, OB + .08 + (i % 2) * .07, -.06 + rnd() * .12); l.rotation.set(rnd() * .3, rnd() * .8 - .4, Math.PI / 2 + rnd() * .3 - .15); }
  const flameM = new THREE.ShaderMaterial({ uniforms: { t: uT, gain: uGain }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 v;varying float s;void main(){v=uv;s=position.z;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec2 v;varying float s;uniform float t,gain;${NOISE}
void main(){float x=v.x*6.5+s*31.,w=t*1.9;vec2 q=vec2(x+(fbm(vec2(x*.8,v.y*2.-w*.8))-.5)*1.5*v.y,v.y);float cell=q.x*.9,id=floor(cell),fx=fract(cell)-.5;float hgt=.35+.5*ns(vec2(id*3.7,t*1.1+s*9.))+.18*ns(vec2(id,t*3.7));float y=q.y/hgt;float body=.5*pow(max(0.,1.-y),.75)*smoothstep(-.12,.14,y)+.06;float f=smoothstep(body,body*.25,abs(fx+(ns(vec2(y*2.5-w*1.6,id*5.))-.5)*.5*y))*step(y,1.);f*=.55+.75*fbm(vec2(x*2.4,v.y*5.-w*2.4));float e=smoothstep(0.,.1,v.x)*smoothstep(1.,.9,v.x);f=clamp(f*1.25,0.,1.)*e;
float low=exp(-v.y*13.)*(.35+.65*fbm(vec2(x*1.6,t*.7)))*e;vec3 c=mix(vec3(.95,.10,.01),vec3(1.9,.62,.10),smoothstep(.1,.75,f));c=mix(c,vec3(2.3,1.35,.5),smoothstep(.62,1.,f)*smoothstep(.95,.1,y));gl_FragColor=vec4((c*f*.4+vec3(.9,.18,.02)*low*.5)*gain,1.);${END}` });
  for (const z of [-.13, 0, .13]) { const g = new THREE.PlaneGeometry(OW * 1.8, .7); g.translate(0, .35, z); add(g, flameM, 0, OB + .05, 0, scene, false, false).renderOrder = 5; }
  const sparks = new THREE.Points(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ uniforms: { t: uT }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'uniform float t;varying float a;void main(){vec3 p=position;float k=fract(t*(.25+p.z*.35)+p.y);a=(1.-k)*step(.45,fract(p.z*7.));vec3 q=vec3(p.x+sin(t*2.+p.y*20.)*.05*k,.5+k*.62,(p.z-.5)*.4);vec4 m=modelViewMatrix*vec4(q,1.);gl_PointSize=9./-m.z;gl_Position=projectionMatrix*m;}', fragmentShader: `varying float a;void main(){float d=length(gl_PointCoord-.5);gl_FragColor=vec4(vec3(3.,1.1,.25)*smoothstep(.5,.1,d)*a,1.);${END}` }));
  sparks.geometry.setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: 180 }, (_, i) => i % 3 ? rnd() : (rnd() - .5) * 1.7), 3)); sparks.frustumCulled = false; scene.add(sparks);
  const fireL = new THREE.PointLight('#ff9a52', 9, 10, 1.7); fireL.position.set(0, .8, .75); fireL.castShadow = true; fireL.shadow.mapSize.set(small ? 512 : 1024, small ? 512 : 1024); fireL.shadow.radius = 6; fireL.shadow.bias = -.004; fireL.shadow.camera.near = .2; scene.add(fireL);
  const fireB = new THREE.PointLight('#ff9a52', 5, 7, 1.8); fireB.position.set(0, .8, -.8); scene.add(fireB);

  // 落地窗：玻璃、窗框、雨痕
  const glassM = new THREE.ShaderMaterial({ uniforms: { t: uT, wet: uWet, sn: uSnow, hor: uHor, room: { value: cubeRT.texture }, night: uNight }, transparent: true, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, depthWrite: false, side: THREE.DoubleSide, vertexShader: 'varying vec2 v;varying vec3 w;void main(){v=position.xy;vec4 p=modelMatrix*vec4(position,1.);w=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}',
    fragmentShader: `varying vec2 v;varying vec3 w;uniform float t,wet,sn,night;uniform vec3 hor;uniform samplerCube room;${NOISE}
float drop(vec2 u,float s,float sp){vec2 g=u*vec2(s*1.6,s*.5);float c=floor(g.x);g.y+=t*sp*(.3+h1(vec2(c,1.)))+h1(vec2(c,2.))*9.;vec2 i=floor(g),f=fract(g)-.5;float r=h1(i);f.x+=(r-.5)*.5+sin(f.y*9.+r*6.)*.03;float o=step(.62,r);return o*max(smoothstep(.13,.03,length(f*vec2(1.,1.35))),smoothstep(.045,0.,abs(f.x))*smoothstep(0.,.5,f.y)*.35);}
float bead(vec2 u){vec2 i=floor(u),f=fract(u)-.5;float r=h1(i);f+=(vec2(h1(i+3.),h1(i+5.))-.5)*.6;return step(.55,r)*smoothstep(.09+.13*r,.02,length(f));}
void main(){vec3 d=normalize(w-cameraPosition);float F=.045+.955*pow(1.-abs(d.z),5.);float inside=step(0.,cameraPosition.z);vec3 e=reflect(d,vec3(0.,0.,1.));e.z=abs(e.z);vec3 A=(vec3(5.7,4.1,12.)-w)/e,B=(vec3(-5.7,0.,0.)-w)/e,M=max(A,B);vec3 q=w+e*min(min(M.x,M.y),M.z)-vec3(0.,1.5,3.4);vec3 rf=textureCube(room,vec3(-q.x,q.y,q.z)).rgb;rf=min(rf,vec3(3.))*F*inside*mix(1.,2.6,night);
float a=0.;if(wet>.01)a=(drop(v,7.,.5)*.9+${small ? '' : 'drop(v+3.7,13.,.3)*.55+bead(v*47.+3.)*.28+'}bead(v*26.)*.4)*wet;float frost=0.;if(sn>.01)frost=sn*smoothstep(.5,-.1,v.y+2.05-fbm(v*5.)*.6)*.45;vec3 wc=mix(hor*1.5+.05+rf*3.,vec3(.75,.82,.9)*(.1+hor),clamp(frost*2.,0.,1.));float al=clamp(a*.3+frost,0.,.75);gl_FragColor=vec4(wc*al+rf,al+F*.5*inside);${END}` });
  const panes = [];
  for (const s of [-1, 1]) {
    const w = W2 - FW, x = s * (FW + w / 2); const pane = add(new THREE.PlaneGeometry(w, H), glassM, x, H / 2, 0, scene, false, false); pane.renderOrder = 4; panes.push(pane);
    for (let i = 0; i <= 3; i++) add(box(.05, H, .1), dark, s * (FW + .025 + i * (w - .05) / 3), H / 2, 0); add(box(w, .06, .12), dark, x, .03, 0); add(box(w, .1, .12), dark, x, H - .05, 0);
  }

  // ── 窗外：天空、山、湖、對岸燈火 ──
  const dome = add(new THREE.SphereGeometry(200, 48, 32), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { t: uT, zen: uZen, hor: uHor, sun: uSun, sunC: uSunC, cl: uCloud, night: uNight, sn: uSnow, day: uDay, ph: uPh, pw: uPw, pd: uPd, pk: uPk, pb: uPb, pn: uPn, pm: uPm },
    vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 d;uniform float ph;uniform vec4 pw;uniform sampler2D pd,pk,pb,pn,pm;uniform float t,cl,night,sn,day;uniform vec3 zen,hor,sun,sunC;${NOISE}
vec3 sky(vec3 r){float e=max(r.y,0.);vec3 c=mix(hor,zen,pow(smoothstep(0.,.62,e),.6));float g=max(dot(r,sun),0.);c+=sunC*(pow(g,7.)*.16+pow(g,60.)*.3)*(1.-cl*.8);c+=sunC*smoothstep(.9993,.9996,g)*mix(5.,1.6,night)*(1.-cl);
vec2 q=r.xz/(e+.16);float n=fbm(q*.75+vec2(t*.013,t*.004));float k=smoothstep(.62-cl*.42,.95-cl*.3,n+fbm(q*2.3-t*.01)*.22);vec3 cc=mix(hor*1.12+sunC*.1,mix(zen,hor,.55)*.75,smoothstep(.4,.9,n));c=mix(c,cc,k*(.75+cl*.2));
vec2 st=vec2(atan(r.x,-r.z),r.y)*90.;float s=h1(floor(st));c+=step(.988,s)*smoothstep(.35,.05,length(fract(st)-.5))*night*(1.-cl)*(1.-k)*(.5+.5*sin(t*(1.+s*3.)+s*99.))*smoothstep(.06,.3,e);return c;}
float ridge(float a,float f,float o){return fbm(vec2(a*f+o,o))+.25*abs(ns(vec2(a*f*4.+o,3.))-.5);}
vec3 land(float a,float e,vec3 c){vec3 fog=mix(hor,zen,.25);for(int i=0;i<3;i++){float fi=float(i),h=(.20-fi*.055)*ridge(a,2.1+fi*1.5,fi*7.+1.);vec3 m=mix(vec3(.035,.05,.06),vec3(.09,.15,.10),day)*(1.-fi*.18)*(.35+day);float sl=ns(vec2(a*60.,e*190.+fi*9.));float cap=smoothstep(mix(.13,.0,sn),mix(.17,.03,sn),e+sl*.035);float tx=fbm(vec2(a*(34.+fi*26.),e*(95.+fi*60.)));float li=ns(vec2(a*(9.+fi*6.)+e*22.,fi*5.))-ns(vec2(a*(9.+fi*6.)+e*22.+.35,fi*5.));m*=.55+.9*tx;m+=sunC*max(li,0.)*.10*day*(1.-cl*.8);m=mix(m,(hor*.55+.12*day+.02),cap*(.5+sn*.4)*(.6+.8*tx));h+=(ns(vec2(a*(420.+fi*240.),fi))*.5+ns(vec2(a*(170.+fi*90.),fi+4.))*.5)*.0042*(.35+fi*.5);m=mix(m,fog,.46-fi*.19+cl*.3);c=mix(c,m,smoothstep(h+.0025,h-.0005,e));}return c;}
vec3 town(float a,float e){vec2 g=vec2(a*130.,e*420.);vec2 i=floor(g);float r=h1(i);float on=step(.80+e*6.,r)*smoothstep(.030,.004,e)*step(0.,e)*smoothstep(.25,.6,ns(vec2(a*5.,2.)));vec3 c=mix(vec3(1.,.55,.2),vec3(.85,.9,1.),step(.93,r));return c*on*smoothstep(.45,.1,length(fract(g)-.5))*(.75+.25*sin(t*(1.+r*2.)+r*50.))*1.7;}
// 函館山的實景照片：四個時段同一個視角，依時刻淡入淡出；雲、霧、積雪疊在上面
vec3 photo(vec3 r,float a){float el=asin(clamp(r.y,-1.,1.)),u=.47+a*.76,y=(743.-(el-.155)*1850.)/1427.;
vec2 q=vec2(u,1.-clamp(y,.004,.985));vec3 k=texture2D(pm,q).rgb;float sky0=y<.3?1.:k.r,sea=k.g*(1.-sky0);q.y+=sea*(ns(vec2(a*260.,el*900.+t*.9))-.5)*.0022;q.x+=sea*(ns(vec2(a*300.+t*.5,el*700.))-.5)*.0012;
vec3 c=vec3(0.);if(pw.x>.002)c+=texture2D(pd,q).rgb*pw.x*1.25*mix(vec3(1.),vec3(1.12,.93,.78),clamp(sunC.r-sunC.b,0.,1.)*.8);if(pw.y>.002)c+=texture2D(pk,q).rgb*pw.y*vec3(.8,.72,.72);if(pw.z>.002)c+=texture2D(pb,q).rgb*pw.z*vec3(.72,.66,.68);if(pw.w>.002){vec3 n=texture2D(pn,q).rgb;c+=n*pw.w*mix(.62,1.,smoothstep(.03,.3,dot(n,vec3(.34))));}
float L=dot(c,vec3(.3,.5,.2)),lamp=smoothstep(.16,.6,L)*(1.-sky0)*(pw.w+pw.z*.8+pw.y*.3);c*=1.+lamp*(.9+.5*sin(t*(1.+h1(floor(q*700.))*3.)+h1(floor(q*700.)+3.)*40.));
vec3 sk=zen;if(sky0>.01&&(cl>.02||y<.16))sk=sky(vec3(r.x,max(r.y-.1,.004),r.z));float warm=pw.y*.9+pw.x*clamp(sunC.r-sunC.b-.25,0.,1.);c+=sky0*hor*warm*exp(-max(el-.13,0.)*9.)*.55*(1.-cl);
float far=smoothstep(.75,.50,y)*(1.-sky0);vec3 fog=mix(hor,zen,.25);
c=mix(c,mix(vec3(L),c,.55)*mix(.62,1.,night),cl*(1.-sky0)*.9);c=mix(c,vec3(L*.55+.5*day+.012)*mix(vec3(.8,.9,1.1),vec3(1.),day),sn*(1.-sky0)*(1.-sea)*(.5-.3*lamp)*smoothstep(.02,.2,L+.12));
c=mix(c,fog,far*(.10+cl*.62));c=mix(c,fog,(1.-sky0)*cl*.16);
c=mix(c,mix(sk,fog,exp(-max(el-.1,0.)*9.)*cl*.8),sky0*max(cl*.97,smoothstep(.16,.0,y)*.9));
c=mix(c,fog*.9,smoothstep(1.25,2.3,abs(a))*.75);return mix(c,fog*.12,smoothstep(.93,1.0,y));}
void main(){vec3 r=normalize(d);float a=atan(r.x,-r.z);if(ph>.5){gl_FragColor=vec4(photo(r,a),1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
return;}vec3 c;float lit=smoothstep(.25,.8,night);if(r.y>=0.){c=land(a,r.y,sky(r));c+=town(a,r.y)*lit;}
else{float dep=-r.y;vec2 w=r.xz/(dep+.01);float n=fbm(w*vec2(1.1,2.6)+vec2(t*.10,t*.22))-.5,n2=ns(w*vec2(3.,9.)+vec2(0.,t*.9))-.5;float e=dep+(n*.07+n2*.03)*smoothstep(0.,.12,dep);vec3 q=normalize(vec3(r.x+n*.05,abs(e)+.001,r.z));float a2=a+n*.035+n2*.02;c=land(a2,abs(e),sky(q))*vec3(.50,.60,.66);float gx=(a2+n*.004)*130.,gr=h1(vec2(floor(gx),5.));vec3 gl=mix(vec3(1.,.55,.2),vec3(.85,.9,1.),step(.93,gr))*step(.66,gr)*smoothstep(.5,.05,abs(fract(gx)-.5))*smoothstep(.25,.6,ns(vec2(a*5.,2.)))*exp(-dep*(11.+gr*16.))*smoothstep(-.12,.2,n2+n*.6);c+=gl*lit*.9;c=mix(c,hor*.7,smoothstep(.02,0.,dep)*.45);}
float bx=mod(t*.004,1.4)-.7;vec2 b=vec2(a-bx,r.y+.018);c+=vec3(1.,.7,.35)*lit*(exp(-dot(b,b)*260000.)*6.+.25*exp(-b.x*b.x*60000.)*smoothstep(0.,-.03,b.y)*step(b.y,0.)*smoothstep(-.06,0.,b.y));
c=mix(c,mix(hor,zen,.3),cl*smoothstep(.28,0.,abs(r.y))*.38);gl_FragColor=vec4(c,1.);${END}` }), 0, 0, 0, scene, false, false);
  dome.renderOrder = 1; dome.frustumCulled = false;

  // 露台、無邊際泳池、松樹
  const terr = std({ map: tileT, roughness: .5, color: '#b8b0a6' }), leaf = std({ color: '#ffffff', roughness: 1, side: THREE.DoubleSide });
  slab(13, .2, 3, 0, -.12, -1.5, terr, 2.4); for (const s of [-1, 1]) slab(.7, .2, 4.8, s * 6.15, -.12, -5.4, terr, 2.4);
  const pool = add(new THREE.PlaneGeometry(11.6, 4.9), new THREE.ShaderMaterial({ uniforms: { t: uT, wet: uWet, hor: uHor, zen: uZen, night: uNight, sn: uSnow }, vertexShader: 'varying vec3 w;void main(){vec4 p=modelMatrix*vec4(position,1.);w=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}',
    fragmentShader: `varying vec3 w;uniform float t,wet,night,sn;uniform vec3 hor,zen;${NOISE}
vec2 ring(vec2 p,float s){p*=s;vec2 i=floor(p);float r=h1(i),k=fract(t*.9+r);vec2 f=fract(p)-.5-(vec2(h1(i+3.),h1(i+7.))-.5)*.5;float l=length(f);return f/(l+.01)*sin((l-k*.4)*60.)*smoothstep(.07,0.,abs(l-k*.4))*(1.-k);}
void main(){vec3 v=normalize(cameraPosition-w);vec2 p=w.xz;vec2 n=vec2(fbm(p*1.5+t*.25)-.5,fbm(p*1.5+9.-t*.22)-.5)*.22+(ring(p,3.1)+ring(p+4.,4.7))*wet*.16;vec3 N=normalize(vec3(n.x,1.,n.y));float f=.04+.96*pow(1.-max(dot(N,v),0.),4.);vec3 r=reflect(-v,N);vec3 s=mix(hor,zen,pow(clamp(r.y,0.,1.),.55));float ca=pow(1.-abs(ns(p*2.6+n*6.+t*.3)-.5)*2.,5.);vec3 deep=mix(vec3(.03,.22,.27)*(.3+hor),vec3(.004,.03,.042)*(.5+.9*smoothstep(-8.,-3.,w.z)),night)+vec3(.05,.3,.32)*ca*mix(.3,.10,night);
float fl=exp(-pow(r.x/max(r.z,.05)*(-w.z)+w.x,2.)*.9)*step(0.,r.z)*smoothstep(.5,.0,abs(r.y/max(r.z,.05)*(-w.z)-.8));vec3 c=mix(deep,s,f)+vec3(1.4,.5,.12)*fl*f*1.6;gl_FragColor=vec4(c,1.);${END}` }), 0, -.05, -5.45, scene, false, false); pool.rotation.x = -Math.PI / 2;
  slab(11.8, .8, .12, 0, -.47, -7.95, dark, 2);
  // 山坡：房子蓋在函館山腰，露台外是往下的樹林
  const hill = new THREE.Mesh(new THREE.RingGeometry(1, 9, 64, 12), new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { hor: uHor, zen: uZen, sn: uSnow, day: uDay, cl: uCloud, sunC: uSunC }, vertexShader: 'varying vec3 w;void main(){vec2 p=position.xy*vec2(7.4,7.4);float d=max(length(p)-8.,0.);vec4 q=modelMatrix*vec4(p.x,-2.-d*.2,p.y,1.);w=q.xyz;gl_Position=projectionMatrix*viewMatrix*q;}',
    fragmentShader: `varying vec3 w;uniform vec3 hor,zen,sunC;uniform float sn,day,cl;${NOISE}
void main(){vec2 p=w.xz*.95+vec2(fbm(w.xz*2.1),fbm(w.zx*2.3+5.))*1.5;vec2 i=floor(p);float m=9.,id=0.;for(int x=-1;x<2;x++)for(int y=-1;y<2;y++){vec2 g=i+vec2(x,y);vec2 o=vec2(h1(g),h1(g+7.));float d=length(p-g-o);if(d<m){m=d;id=h1(g+3.);}}float sh=smoothstep(.85,.0,m)*(.25+1.1*fbm(w.xz*9.))+.10;vec3 c=mix(vec3(.035,.06,.03),vec3(.10,.15,.055),id)*sh*(.12+hor*1.1+sunC*day*.25*(1.-cl));c=mix(c,vec3(.8,.86,.95)*(.05+hor*.8)*sh,sn*.75*smoothstep(.3,.7,sh));c=mix(c,mix(hor,zen,.25),smoothstep(12.,75.,length(w.xz))*(.25+cl*.35));gl_FragColor=vec4(c,1.);${END}` })); scene.add(hill); hill.frustumCulled = false; hill.renderOrder = 1;
  // 松樹：畫好針葉的交叉片。紅色通道是明暗，綠色通道是積雪位置
  const pineT = canvasTex(512, 1024, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.lineCap = 'round'; g.strokeStyle = 'rgb(50,0,0)'; g.fillStyle = 'rgb(50,0,0)'; g.beginPath(); g.moveTo(w / 2 - 7, h); g.lineTo(w / 2, 8); g.lineTo(w / 2 + 7, h); g.fill();
    for (let y = 30; y < h - 50; y += 8.5) { const k = (y - 20) / (h - 70), len = (5 + k * 240) * (.72 + rnd() * .4); for (const s of [-1, 1]) {
      const l = len * (.55 + rnd() * .5), dr = l * (.2 + rnd() * .22), sh = 45 + rnd() * 120, n = 7 + l / 5 | 0;
      for (let i = 0; i < n; i++) { const t = i / n, x = w / 2 + s * l * t, yy = y + dr * t * t * 1.2, q = (1 - t * .55) * (6 + k * 19); for (let m = 0; m < 4; m++) { const a = (rnd() - .5) * 2.1 + (s > 0 ? .35 : Math.PI - .35); g.strokeStyle = `rgb(${sh * (.6 + rnd() * .6) | 0},0,0)`; g.lineWidth = 1.2 + rnd() * 1.5; g.beginPath(); g.moveTo(x, yy); g.lineTo(x + Math.cos(a) * q, yy + Math.abs(Math.sin(a)) * q * .9 + 1); g.stroke(); } if (rnd() > .25) { g.strokeStyle = `rgb(${sh + 40 | 0},255,0)`; g.lineWidth = 2 + rnd() * 3.6; g.beginPath(); g.moveTo(x, yy - 2); g.lineTo(x + s * (5 + rnd() * 9), yy - 1 + rnd() * 4); g.stroke(); } }
    } }
  }, 1, 1, false); pineT.wrapS = pineT.wrapT = THREE.ClampToEdgeWrapping;
  const TR = small ? 14 : 26, pg = new THREE.PlaneGeometry(.5, 1); pg.translate(0, .5, 0); { const n = pg.attributes.normal; for (let i = 0; i < 4; i++) n.setXYZ(i, pg.attributes.position.x * 1.6 || 0, .55, .8); }
  const pines = new THREE.InstancedMesh(pg, leaf, TR * 3), dm = new THREE.Object3D(); let pn = 0;
  for (let i = 0; i < TR; i++) { const s = i % 2 ? 1 : -1, x = s * (10.5 + rnd() * 8), z = 2 - rnd() * 16, hgt = 4.6 + rnd() * 4.6, ry = rnd() * 3; for (let j = 0; j < 3; j++) { dm.position.set(x, -2.1, z); dm.scale.set(hgt, hgt, hgt); dm.rotation.set(0, ry + j * Math.PI / 3, 0); dm.updateMatrix(); pines.setMatrixAt(pn++, dm.matrix); } }
  leaf.map = pineT; leaf.alphaTest = .1;
  leaf.onBeforeCompile = (s) => { s.uniforms.t = uT; s.uniforms.sn = uSnow; s.vertexShader = 'uniform float t;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvec3 ip=vec3(instanceMatrix[3]);transformed.x+=position.y*position.y*(.012*sin(t*.9+ip.x+ip.z)+.004*sin(t*2.3+ip.x*3.));'); s.fragmentShader = 'uniform float sn;\n' + s.fragmentShader.replace('#include <map_fragment>', 'vec4 px=texture2D(map,vMapUv);diffuseColor.a*=px.a;diffuseColor.rgb=mix(vec3(.05,.10,.065)*(.2+px.r*1.5),vec3(.85,.9,.96),px.g*sn*.92);'); };
  scene.add(pines);

  // 雨和雪（只下在屋外）
  const weatherGeo = (n, line) => { const a = [], k = []; for (let i = 0; i < n; i++) { const p = [(rnd() - .5) * 24, rnd() * 9, -.9 - rnd() * 15, rnd()]; a.push(...p); k.push(0); if (line) { a.push(...p); k.push(1); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(a.filter((_, i) => i % 4 !== 3), 3)); g.setAttribute('r', new THREE.Float32BufferAttribute(a.filter((_, i) => i % 4 === 3), 1)); g.setAttribute('k', new THREE.Float32BufferAttribute(k, 1)); return g; };
  const wm = (v, f) => new THREE.ShaderMaterial({ uniforms: { t: uT, wet: uWet, sn: uSnow, hor: uHor, night: uNight }, transparent: true, depthWrite: false, vertexShader: 'attribute float r,k;uniform float t;varying float a;' + v, fragmentShader: 'uniform float wet,sn,night;uniform vec3 hor;varying float a;' + f + END });
  const rain = new THREE.LineSegments(weatherGeo(small ? 700 : 1500, true), wm('void main(){vec3 p=position;p.y=mod(p.y-t*(8.5+r*4.),9.)-.05-k*(.2+r*.22);p.x+=k*.025;a=(.35+r*.65)*step(-.05,p.y);gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}', 'void main(){gl_FragColor=vec4(hor*.9+vec3(.15,.18,.22),a*a*wet*.3);'));
  const snow = new THREE.Points(weatherGeo(small ? 1400 : 3200), wm('void main(){vec3 p=position;p.y=mod(p.y-t*(.45+r*.5),9.)-.05;p.x+=sin(t*.5+r*40.)*.5+t*.0;p.z=min(p.z+cos(t*.4+r*60.)*.35,-.75);a=.5+r*.5;vec4 m=modelViewMatrix*vec4(p,1.);gl_PointSize=clamp((26.+r*34.)/-m.z,1.,26.);gl_Position=projectionMatrix*m;}', 'void main(){float d=length(gl_PointCoord-.5);gl_FragColor=vec4(hor*.5+vec3(.5,.54,.6)*mix(1.,.55,night),smoothstep(.5,.1,d)*a*sn);'));
  const spl = new THREE.Points(new THREE.BufferGeometry(), wm('void main(){float k=fract(t*(1.4+r)+r*17.),c=floor(t*(1.4+r)+r*17.);vec3 p=position;p.x+=fract(sin(c*12.9+r*78.)*437.)*1.4;p.z-=fract(sin(c*7.1+r*31.)*917.)*.9;a=(1.-k);vec4 m=modelViewMatrix*vec4(p.x,.0+.05*k,p.z,1.);gl_PointSize=(14.+26.*k)/-m.z;gl_Position=projectionMatrix*m;}', 'void main(){vec2 q=gl_PointCoord-.5;float d=length(q*vec2(1.,2.2));gl_FragColor=vec4(hor*.8+vec3(.2),smoothstep(.12,.0,abs(d-.34))*a*wet*.4);'));
  { const n = small ? 90 : 240, a = [], k = []; for (let i = 0; i < n; i++) { a.push((rnd() - .5) * 12.4, 0, -.75 - rnd() * 1.4); k.push(rnd()); } spl.geometry.setAttribute('position', new THREE.Float32BufferAttribute(a, 3)); spl.geometry.setAttribute('r', new THREE.Float32BufferAttribute(k, 1)); }
  for (const m of [rain, snow, spl]) { m.frustumCulled = false; m.renderOrder = 3; scene.add(m); }

  // ── 燈光 ──
  const sunL = new THREE.DirectionalLight('#fff', 1); sunL.castShadow = true; sunL.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048); sunL.shadow.bias = -.0006; sunL.shadow.normalBias = .03; sunL.shadow.radius = 3; Object.assign(sunL.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 45 }); sunL.target.position.set(0, 0, 4); scene.add(sunL, sunL.target);
  const hemi = new THREE.HemisphereLight('#fff', '#3a281a', .4); scene.add(hemi); const warm = new THREE.AmbientLight('#ffd9b8', .2); scene.add(warm);
  const lamps = []; const lampMat = []; const glowMat = (r, g, b) => { const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b) }); m.userData.c = m.color.clone(); lampMat.push(m); return m; };
  const spot = (x, y, z, tx, ty, tz, p, ang, far = 5, c = '#ffe0bd') => { const s = new THREE.SpotLight(c, p, far, ang, .9, 1.5); s.position.set(x, y, z); s.target.position.set(tx, ty, tz); s.userData.p = p; lamps.push(s); scene.add(s, s.target); return s; };
  const ringM = glowMat(1.9, 1.25, .7);
  for (const [r, y, x] of [[.95, 3.15, -.25], [.62, 2.86, .35]]) { add(new THREE.TorusGeometry(r, .018, 10, 96), ringM, x, y, 5.1, scene, false, false).rotation.x = Math.PI / 2; add(new THREE.TorusGeometry(r, .024, 10, 96), brass, x, y + .03, 5.1, scene, false, false).rotation.x = Math.PI / 2; for (let i = 0; i < 3; i++) add(cyl(.003, .003, H - y, 5), brass, x + Math.cos(i * 2.1) * r, (H + y) / 2, 5.1 + Math.sin(i * 2.1) * r, scene, false, false); }
  const ringL = new THREE.PointLight('#ffdcb4', 7.5, 11, 1.6); ringL.position.set(0, 2.75, 5.1); ringL.userData.p = 7.5; lamps.push(ringL); scene.add(ringL);

  // ── 左：唱機檯 ──
  const stand = new THREE.Group(); stand.position.set(-3.7, 0, 1.55); stand.rotation.y = .5; scene.add(stand); const TOP = .7;
  add(box(2.1, .46, .56, .012), walnut, 0, .46, 0, stand); for (let i = 0; i < 3; i++) { add(box(.68, .4, .02, .006), walnut, -.69 + i * .69, .46, .285, stand); add(box(.2, .012, .02), brass, -.69 + i * .69, .62, .3, stand); } add(box(1.7, .23, .36), dark, 0, .115, 0, stand); add(box(2.08, .01, .54), brass, 0, .225, 0, stand, false);
  for (const s of [-1, 1]) { const g = new THREE.Group(); g.position.set(s * 1.5, 0, .02); g.rotation.y = -s * .12; stand.add(g); add(box(.3, 1.16, .36, .02), walnut, 0, .61, 0, g); add(box(.27, 1.1, .012, .004), dark, 0, .61, .183, g); add(box(.38, .03, .42), dark, 0, .015, 0, g); for (const [y, r] of [[.34, .1], [.62, .1], [.88, .055], [1.03, .03]]) { const c = add(cyl(r, r * .6, .02), std({ color: '#4a4038', roughness: .7 }), 0, y, .19, g); c.rotation.x = Math.PI / 2; add(new THREE.TorusGeometry(r + .004, .005, 10, 48), brass, 0, y, .194, g); } }
  const bulbM = glowMat(2.1, 1.25, .58); add(cyl(.05, .07, .02), brass, .82, TOP + .01, -.06, stand); add(cyl(.006, .006, .26, 10), brass, .82, TOP + .14, -.06, stand); add(new THREE.SphereGeometry(.07, 32, 20), bulbM, .82, TOP + .33, -.06, stand, false, false);
  const deskL = new THREE.PointLight('#ffbf80', 1.5, 3.5, 1.6); deskL.position.set(.82, TOP + .36, .08); deskL.userData.p = 1.5; lamps.push(deskL); stand.add(deskL);
  { let y = TOP; const page = std({ color: '#d8cdb8', roughness: 1 }); for (const [w, h, d, c, q] of [[.27, .034, .2, '#6e3a2c', .05], [.24, .028, .18, '#b9a688', -.08], [.25, .03, .17, '#35423b', .16]]) { const g = new THREE.Group(); g.position.set(-.86, y + h / 2, .02); g.rotation.y = q; stand.add(g); const m = std({ color: c, roughness: .75 }); add(box(w, .003, d), m, 0, h / 2, 0, g); add(box(w, .003, d), m, 0, -h / 2, 0, g); add(box(.004, h, d), m, -w / 2, 0, 0, g); add(box(w - .012, h - .004, d - .012), page, .001, 0, 0, g); y += h + .003; } }
  const tubeM = glowMat(1.6, .6, .14), amp = new THREE.Group(); amp.position.set(-.5, TOP, .0); stand.add(amp); add(box(.26, .07, .22, .008), std({ color: '#1d1a18', roughness: .45, metalness: .5 }), 0, .045, 0, amp); add(box(.26, .05, .004), brass, 0, .045, .112, amp); for (const x of [-.06, .06]) { const k = add(cyl(.014, .014, .016, 24), dark, x, .045, .12, amp); k.rotation.x = Math.PI / 2; } add(box(.08, .07, .075, .006), dark, -.07, .115, -.055, amp); add(box(.08, .07, .075, .006), dark, .07, .115, -.055, amp);
  const bulbG = new THREE.MeshPhysicalMaterial({ color: '#fff', roughness: .05, transparent: true, opacity: .16, depthWrite: false }); for (const x of [-.08, -.027, .027, .08]) { add(cyl(.0035, .0035, .034, 8), tubeM, x, .108, .045, amp, false, false); add(cyl(.014, .016, .062, 20), bulbG, x, .112, .045, amp, false, false); add(cyl(.017, .017, .008, 20), brass, x, .084, .045, amp); }
  const ampL = new THREE.PointLight('#ff8a3a', .12, .8, 1.6); ampL.position.set(0, .14, .09); amp.add(ampL);
  spot(-2.9, H - .15, 3.1, -3.7, .8, 1.5, 11, .42);

  // 唱機
  const deck = new THREE.Group(); deck.position.set(0, TOP, 0); stand.add(deck); deck.scale.setScalar(.82);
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

  // ── 右：唱片牆 ──
  const unit = new THREE.Group(); unit.position.set(3.62, 0, 1.6); unit.rotation.y = -.56; unit.scale.setScalar(.92); scene.add(unit);
  const SW = 3.5, SY = [2.12, 1.5, .88], CS = .42;
  add(box(SW + .1, 2.95, .1), walnut, 0, 1.475, -.02, unit); for (const s of [-1, 1]) add(box(.06, 2.95, .34), walnutV, s * (SW / 2 + .05), 1.475, .09, unit); add(box(SW + .16, .06, .34), walnut, 0, 2.95, .09, unit);
  const ledM = glowMat(1.8, .95, .38);
  for (const y of SY) { add(box(SW, .035, .22, .006), walnut, 0, y - .02, .13, unit); add(box(SW, .022, .012), brass, 0, y + .006, .238, unit); add(box(SW - .1, .008, .012), ledM, 0, y - .042, .05, unit, false, false); } add(box(SW - .1, .008, .012), ledM, 0, 2.71, .05, unit, false, false);
  add(box(SW, .05, .34, .005), walnut, 0, .025, .12, unit); add(box(SW, .03, .34, .005), walnut, 0, .5, .12, unit); for (let i = 1; i < 4; i++) add(box(.03, .47, .32), walnutV, -SW / 2 + i * SW / 4, .27, .12, unit);
  { const N = small ? 300 : 560, sp = new THREE.InstancedMesh(box(1, 1, 1), std({ color: '#fff', roughness: .8 }), N), o = new THREE.Object3D(), c = new THREE.Color(), C = ['#7a3a2b', '#d6cbb6', '#2b3a45', '#1c1b1e', '#a8803f', '#45503f', '#8f8578', '#56303a', '#c3b08a', '#33475a']; let n = 0; for (let b = 0; b < 4 && n < N; b++) { const x0 = -SW / 2 + b * SW / 4 + .03, x1 = x0 + SW / 4 - .06, full = b === 2 ? x1 - .2 : x1 - .02; let x = x0; while (x < full && n < N) { const w = (small ? .007 : .0036) + rnd() * .0045, hh = .395 + rnd() * .014, last = full - x < .05 && b !== 2; o.position.set(x + w / 2, .05 + hh / 2, .105 + rnd() * .022); o.rotation.z = last ? -.03 : 0; o.scale.set(w, hh, .3); o.updateMatrix(); sp.setMatrixAt(n, o.matrix); sp.setColorAt(n++, c.set(C[rnd() * C.length | 0]).multiplyScalar(.7 + rnd() * .5)); x += w + .0012; } } sp.count = n; sp.castShadow = sp.receiveShadow = true; unit.add(sp); const vase = add(new THREE.LatheGeometry([[0, 0], [.055, 0], [.078, .05], [.07, .11], [.03, .17], [.028, .2], [.036, .215]].map((p) => new THREE.Vector2(...p)), 40), std({ color: '#8e7f6c', roughness: .85, side: THREE.DoubleSide }), SW / 4 - .1, .05, .14, unit); vase.scale.setScalar(1.25); }
  for (const k of [-.9, .9]) { const v = new THREE.Vector3(k, 0, 1.7).applyAxisAngle(new THREE.Vector3(0, 1, 0), unit.rotation.y).add(unit.position), q = new THREE.Vector3(k, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), unit.rotation.y).add(unit.position); spot(v.x, H - .15, v.z, q.x, 1.35, q.z, 27, .6, 4); }

  // ── 沙發區 ──
  const cream = cloth('#b9ad9b'), rust = cloth('#8a4127');
  add(box(4.9, .015, 3.5, .005), cloth('#6b5e50'), 0, .008, 4, scene, false); add(box(4.6, .004, 3.2), cloth('#a39682'), 0, .017, 4, scene, false);
  const sofa = new THREE.Group(); sofa.position.set(0, 0, 5.35); sofa.rotation.y = Math.PI; scene.add(sofa);
  add(box(3.3, .26, 1, .08), cream, 0, .25, 0, sofa); for (const x of [-1.02, 0, 1.02]) { add(box(1, .17, .84, .07), cream, x, .44, .06, sofa); add(box(.98, .42, .2, .09), cream, x, .66, -.34, sofa).rotation.x = -.12; } add(box(3.3, .5, .2, .09), cream, 0, .45, -.45, sofa); for (const s of [-1, 1]) add(box(.24, .4, 1, .09), cream, s * 1.6, .45, 0, sofa);
  for (const [x, m, r] of [[-1.25, rust, .25], [1.2, cloth('#3d4a3c'), -.3], [.85, cloth('#b98b48'), .15]]) add(box(.42, .42, .15, .07), m, x, .72, -.12, sofa).rotation.set(-.3, r, r * .3);
  add(cyl(.62, .62, .05, 64), trav, 0, .36, 3.25); add(cyl(.2, .34, .34, 48), dark, 0, .17, 3.25); add(cyl(.35, .35, .03, 48), dark, .72, .26, 3.5); add(cyl(.02, .02, .25, 12), brass, .72, .13, 3.5);
  const candM = glowMat(3, 1.5, .5); for (const [x, h] of [[-.2, .12], [-.1, .08], [-.17, .05]]) { const z = 3.2 + h; add(cyl(.032, .032, h, 24), std({ color: '#e8dcc6' }), x, .385 + h / 2, z); add(new THREE.SphereGeometry(.011, 10, 10), candM, x, .405 + h, z, scene, false, false).scale.y = 2; }
  add(box(.34, .03, .25, .004), std({ color: '#31402f' }), .2, .4, 3.3).rotation.y = .3; add(box(.28, .025, .2, .004), std({ color: '#c9b79a' }), .2, .428, 3.3).rotation.y = .1;

  // 牆上的投影
  const loader = new THREE.TextureLoader(); loader.setCrossOrigin('anonymous');
  const cache = new Map();
  const tex = (url) => { if (!cache.has(url)) { cache.set(url, loader.loadAsync(url).then((t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; })); cache.get(url).catch(() => cache.delete(url)); } return cache.get(url); };
  const proj = new THREE.Group(); proj.position.set(0, 2.38, FZ + .012); scene.add(proj);
  const projArt = add(new THREE.PlaneGeometry(1.12, 1.12), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0 }), 0, .2, 0, proj, false, false);
  const tc = document.createElement('canvas'); tc.width = 1024; tc.height = 256; const tt = new THREE.CanvasTexture(tc); tt.colorSpace = THREE.SRGBColorSpace;
  const projText = add(new THREE.PlaneGeometry(1.9, .475), new THREE.MeshBasicMaterial({ map: tt, transparent: true, opacity: 0 }), 0, -.6, 0, proj, false, false);
  const glow = new THREE.PointLight('#ffffff', 0, 2.6, 1.6); glow.position.set(0, .1, .5); proj.add(glow);
  const fit = (g, s, w) => { if (g.measureText(s).width <= w) return s; const a = [...s]; while (a.length && g.measureText(a.join('') + '…').width > w) a.pop(); return a.join('') + '…'; };
  function drawText(t, by) { const g = tc.getContext('2d'); g.clearRect(0, 0, 1024, 256); g.textAlign = 'center'; g.fillStyle = '#fff6e6'; g.shadowColor = 'rgba(40,18,6,.55)'; g.shadowBlur = 18; g.font = '600 96px ' + FONT; g.fillText(fit(g, t, 980), 512, 100); g.font = '600 58px ' + FONT; g.globalAlpha = .92; g.fillText(fit(g, by, 980), 512, 178); g.globalAlpha = 1; tt.needsUpdate = true; }
  // 從封面取一個主色，給圓標和牆上的微光用
  function tint(img) { const c = document.createElement('canvas'); c.width = c.height = 16; const g = c.getContext('2d'); try { g.drawImage(img, 0, 0, 16, 16); const p = g.getImageData(0, 0, 16, 16).data; let best = [168, 68, 47], sc = -1; for (let i = 0; i < p.length; i += 4) { const a = Math.max(p[i], p[i + 1], p[i + 2]), b = Math.min(p[i], p[i + 1], p[i + 2]), s = (a - b) * (a > 60 ? 1 : .3) + a * .15; if (s > sc) { sc = s; best = [p[i], p[i + 1], p[i + 2]]; } } return new THREE.Color().setRGB(...best.map((v) => v / 255), THREE.SRGBColorSpace); } catch { return new THREE.Color('#a8442f'); } }

  // 動畫小工具
  const tweens = new Set();
  const tween = (ms, f) => new Promise((ok) => tweens.add({ s: performance.now(), ms: reduced ? 1 : ms, f, ok }));

  // 架上的封面
  const covers = new THREE.Group(); unit.add(covers); let hover = null, gen = 0;
  const cg = box(CS, CS, .012), blank = std({ color: '#5a3b28' }), edge = std({ color: '#cbb491' });
  function setRecords(list) {
    const my = ++gen; covers.children.forEach((c) => c.userData.mat?.dispose()); covers.clear(); hover = null;
    list.slice(0, PER_PAGE).forEach((rec, i) => {
      const m = add(cg, [edge, edge, edge, edge, blank, dark], -(COLS - 1) / 2 * .47 + (i % COLS) * .47, SY[i / COLS | 0] + CS / 2 * .985, .125, covers);
      const j = (k) => { const q = Math.sin(i * 78.2 + k * 31.7) * 9173.1; return (q - Math.floor(q)) * 2 - 1; }; const tx = -.13 + j(1) * .03; m.position.x += j(2) * .012; m.position.z += j(3) * .007; m.rotation.set(tx, j(4) * .035, j(5) * .006); m.userData = { rec, i, z: m.position.z, tx, pull: 0 };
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
    disc = makeDisc(); disc.userData.label.color.copy(col); if (tx) { sleeve.material = [dark, dark, dark, dark, std({ map: tx, roughness: .6 }), dark]; sleeve.visible = true; renderer.shadowMap.needsUpdate = true; } deck.add(disc); const nd = disc;
    projArt.material.map = tx || null; projArt.material.needsUpdate = true; glow.color.copy(col).lerp(new THREE.Color('#fff'), .4);
    tween(900, (k) => { if (my === artGen) { projArt.material.opacity = tx ? .93 * k : 0; projText.material.opacity = .95 * k; glow.intensity = .55 * k; } });
    await tween(560, (k) => { nd.position.set(PX + (1 - k) * .1, DY + (1 - k) * .3, 0); nd.rotation.z = -(1 - k) * .5; nd.scale.setScalar(Math.max(.001, k)); });
    sh.visible = true; if (my === artGen) swapping = false;
  }

  // ── 有人住的痕跡 ──
  // 窗簾
  const drape = (x, w, z) => { const g = new THREE.PlaneGeometry(w, H - .12, 90, 6), P = g.attributes.position; for (let i = 0; i < P.count; i++) { const a = P.getX(i) / w, y = P.getY(i) / H + .5; P.setZ(i, Math.sin(a * 62 + Math.sin(a * 17) * 1.3) * (.045 + (1 - y) * .018) + Math.sin(a * 23) * .015); P.setX(i, P.getX(i) * (1 - .05 * Math.sin(y * 3.1))); } g.computeVertexNormals(); add(g, cloth('#a79b8a', .5), x, H / 2 - .03, z).material.side = THREE.DoubleSide; };
  drape(-W2 + .42, .74, .22); drape(W2 - .42, .74, .22);
  // 橄欖樹
  const tree = new THREE.Group(); tree.position.set(-4.85, 0, 3.25); tree.scale.setScalar(.86); scene.add(tree); add(cyl(.2, .15, .38, 48), std({ color: '#4b443d', roughness: .9, bumpMap: travT, bumpScale: 2 }), 0, .19, 0, tree); add(cyl(.18, .18, .02), std({ color: '#21170f', roughness: 1 }), 0, .37, 0, tree);
  const bark = std({ color: '#5b4a39', roughness: 1 }), lg = new THREE.PlaneGeometry(.035, .12, 1, 3); lg.translate(0, .06, 0); { const P = lg.attributes.position; for (let i = 0; i < P.count; i++) { const k = P.getY(i) / .12; P.setX(i, P.getX(i) * Math.sin(Math.min(1, k * .92 + .08) * Math.PI)); P.setZ(i, k * k * .02); } lg.computeVertexNormals(); }
  const LN = small ? 420 : 900, olive = new THREE.InstancedMesh(lg, std({ color: '#6c7a55', roughness: .75, side: THREE.DoubleSide }), LN); olive.castShadow = olive.receiveShadow = true; tree.add(olive); let ln = 0; const tips = [], lo = new THREE.Object3D(), lc = new THREE.Color();
  const limb = (p, dir, len, r, dep) => { const q = p.clone().addScaledVector(dir, len), m = add(cyl(r * .68, r, len, 7), bark, (p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2, tree); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir); if (dep < 2) tips.push([p.clone(), q.clone()]); if (dep) for (let i = 0; i < 3; i++) limb(q, dir.clone().add(new THREE.Vector3(rnd() - .5, rnd() * .35, rnd() - .5).multiplyScalar(1.5)).normalize(), len * (.6 + rnd() * .2), r * .64, dep - 1); };
  limb(new THREE.Vector3(0, .36, 0), new THREE.Vector3(.05, 1, .03).normalize(), .72, .028, 3);
  for (; ln < LN; ln++) { const [a, b] = tips[ln % tips.length]; lo.position.copy(a).lerp(b, rnd()); lo.rotation.set(rnd() * 2.6 - .6, rnd() * 6.3, rnd() * 1.6 - .8); lo.scale.setScalar(.7 + rnd() * .6); lo.updateMatrix(); olive.setMatrixAt(ln, lo.matrix); olive.setColorAt(ln, lc.setHSL(.2 + rnd() * .06, .16 + rnd() * .14, .5 + rnd() * .35)); }
  // 沙發上的毯子、茶几上的杯子、爐邊的柴、單椅和靠牆的唱片箱
  { const g = new THREE.PlaneGeometry(.72, 1.55, 24, 60), P = g.attributes.position; for (let i = 0; i < P.count; i++) { const u = P.getX(i), t = P.getY(i) / 1.55 + .5, w = Math.sin(u * 22 + t * 3) * .009 + Math.sin(u * 9 - t * 7) * .008; if (t < .5) { const k = t / .5; P.setXYZ(i, u + Math.sin(k * 4) * .02, .34 + k * .6 + w * .3, .245 + w * 1.1 - k * .05); } else { const k = (t - .5) / .5; P.setXYZ(i, u + k * .05, .94 + Math.sin(Math.min(1, k * 3) * 3.14) * .03 - Math.max(0, k - .55) * .6 + w * .5, .195 - k * .52); } } g.computeVertexNormals(); const m = add(g, cloth('#6f3b2a', 1.4), .98, 0, 5.72); m.material.side = THREE.DoubleSide; }
  seed = 4242; const clay = std({ color: '#c9bda9', roughness: .55 }); add(cyl(.042, .034, .085, 32), clay, .3, .43, 3.02); add(new THREE.TorusGeometry(.026, .006, 10, 24), clay, .347, .43, 3.02); add(cyl(.037, .037, .004, 32), std({ color: '#2a140a', roughness: .2 }), .3, .466, 3.02, scene, false); add(cyl(.07, .06, .01, 40), clay, .3, .39, 3.02);
  const logM = std({ color: '#6b4c33', roughness: 1, bumpMap: walnutT, bumpScale: 4 }), cutM = std({ color: '#b98f62', roughness: 1 }); for (let i = 0; i < 9; i++) { const row = i < 4 ? 0 : i < 7 ? 1 : 2, k = i - [0, 4, 7][row], m = add(cyl(.062 + rnd() * .012, .066, .4, 12), [logM, cutM, cutM], 1.62 + k * .135 + row * .068 - .02, .44 + row * .115, .7); m.rotation.x = Math.PI / 2; m.rotation.y = rnd() * 6; }
  add(box(.66, .02, .4, .006), brass, 1.8, .375, .7);
  const chair = new THREE.Group(); chair.position.set(-2.55, 0, 4.15); chair.rotation.y = 2.15; scene.add(chair); const hide = new THREE.MeshPhysicalMaterial({ color: '#5a3018', roughness: .48, clearcoat: .15, bumpMap: travT, bumpScale: .8 });
  add(box(.66, .15, .66, .06), hide, 0, .41, .03, chair).rotation.x = -.1; add(box(.64, .72, .14, .06), hide, 0, .78, -.34, chair).rotation.x = -.26; add(box(.5, .18, .09, .04), hide, 0, 1.06, -.37, chair).rotation.x = -.26; for (const q of [-1, 1]) { add(box(.045, .04, .74, .012), walnut, q * .37, .6, 0, chair); for (const z of [-.3, .31]) { const l = add(cyl(.017, .013, .61, 12), walnut, q * .36, .3, z, chair); l.rotation.x = z > 0 ? -.08 : .14; } }
  for (let i = 0; i < 13; i++) add(box(.31, .31, .008), std({ color: ['#7d3b2a', '#c8b48e', '#2e4a4a', '#26262c', '#a5772f', '#d9d2c4'][i % 6], roughness: .7 }), -.25, .2, .42 + i * .016, stand).rotation.x = -.14;
  const sleeve = add(box(.36, .36, .012), dark, .45, TOP + .18, -.17, stand); sleeve.rotation.x = -.2; sleeve.visible = false;
  // 牆上的畫、插座旁的雜誌、側桌檯燈
  const art = canvasTex(512, 640, (g, w, h) => { g.fillStyle = '#d9cfbd'; g.fillRect(0, 0, w, h); for (const [c, x, y, a, b, q] of [['#8d4a30', .42, .36, .27, .2, .3], ['#2f3d3a', .6, .62, .3, .22, -.4], ['#c79a55', .34, .7, .14, .14, 0]]) { g.fillStyle = c; g.globalAlpha = .9; g.beginPath(); g.ellipse(x * w, y * h, a * w, b * h, q, 0, 7); g.fill(); } g.globalAlpha = .05; for (let i = 0; i < 4000; i++) { g.fillStyle = i % 2 ? '#fff' : '#000'; g.fillRect(rnd() * w, rnd() * h, 2, 2); } });
  const pic = new THREE.Group(); pic.position.set(-W2 + .03, 1.85, 4.6); pic.rotation.y = Math.PI / 2; scene.add(pic); add(box(1.24, 1.54, .04), walnut, 0, 0, 0, pic); add(new THREE.PlaneGeometry(1.16, 1.46), std({ map: art, roughness: .9 }), 0, 0, .022, pic, false); spot(-W2 + 1.5, H - .2, 4.6, -W2, 1.7, 4.6, 9, .38, 5);

  // ── 時間和天氣 ──
  let timeMode = 'now', hour = 20, wx = 'rain', shadowAt = -9, tcol = new THREE.Color(), first = true;
  let lampK = 1; const grey = new THREE.Color(), lerpK = (a, b, k) => a + (b - a) * k;
  function applySky(force) {
    let i = 0; while (DAY[i + 1].h < hour) i++; const a = DAY[i], b = DAY[i + 1], k = (hour - a.h) / (b.h - a.h), n = a.n.map((v, j) => lerpK(v, b.n[j], k)), cl = uCloud.value;
    uZen.value.copy(a.z).lerp(b.z, k); uHor.value.copy(a.o).lerp(b.o, k); uSunC.value.copy(a.s).lerp(b.s, k); uDay.value = clamp((n[1] - .2) / 1, 0, 1); uNight.value = 1 - clamp((n[1] - .25) / .6, 0, 1);
    for (const c of [uZen.value, uHor.value]) { const l = c.r * .25 + c.g * .5 + c.b * .25; grey.setRGB(l * .86, l * .94, l * 1.04); c.lerp(grey, cl * .72).multiplyScalar(1 - cl * .28); }
    const sunUp = hour > 5.6 && hour < 18.6, p = sunUp ? (hour - 5.6) / 13 : ((hour + 24 - 18.6) % 24) / 11, az = lerpK(-1.05, 1.05, p), el = .035 + Math.sin(p * Math.PI) * (sunUp ? .62 : .5); uSun.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
    const edge = Math.min(1, Math.min(p, 1 - p) * 14); sunL.position.copy(uSun.value).multiplyScalar(22); sunL.position.z += 4; sunL.color.copy(uSunC.value); sunL.intensity = n[0] * .72 * (1 - cl * .86) * edge; if (lite) sunL.visible = sunL.intensity > .3;
    hemi.color.copy(uHor.value).lerp(tcol.set('#ffffff'), .35); hemi.intensity = n[1] * (1 - cl * .2) * .42; warm.intensity = .03 + n[2] * .05;
    lampK = n[2]; for (const l of lamps) l.intensity = l.userData.p * lerpK(.3, 1, n[2]); for (const m of lampMat) m.color.copy(m.userData.c).multiplyScalar(lerpK(.45, 1, n[2]));
    terr.color.set('#b8b0a6').lerp(tcol.set('#eef3f8'), uSnow.value * .85).multiplyScalar((1 - uWet.value * .35) * (1 + uSnow.value * 1.9)); terr.roughness = .55 - uWet.value * .14;
    if (force || Math.abs(hour - shadowAt) > .04) { shadowAt = hour; renderer.shadowMap.needsUpdate = true; }
  }
  const clock = () => { const d = new Date(); return d.getHours() + d.getMinutes() / 60; };
  function stepSky(dt) {
    const want = wx === 'clear' ? [0, 0, .12] : wx === 'rain' ? [1, 0, .85] : [0, 1, .72], q = first ? 1 : 1 - Math.exp(-dt * .9);
    uWet.value += (want[0] - uWet.value) * q; uSnow.value += (want[1] - uSnow.value) * q; uCloud.value += (want[2] - uCloud.value) * q; rain.visible = spl.visible = uWet.value > .02; snow.visible = uSnow.value > .02;
    if (timeMode === 'lapse') hour = (hour + dt * 24 / 180) % 24; // 三分鐘走完一天
    else { const to = timeMode === 'now' ? clock() : timeMode; let gap = ((to - hour + 36) % 24) - 12; if (first) hour = to; else hour = (hour + clamp(gap, -dt * 3.2, dt * 3.2) + 24) % 24; }
    applySky(first); first = false;
  }

  // ── 鏡頭：全程一顆鏡頭，用彈簧跟著目標走，不跳接 ──
  const V3 = (a) => new THREE.Vector3(...a), sB = Math.sin(.5), cB = Math.cos(.5), sS = Math.sin(-.56), cS = Math.cos(-.56);
  const VIEWS = { room: { c: [.12, 1.66, .9], w: 11.3, h: 3.75, dir: [-.03, .004, 1] }, fire: { c: [0, 1.56, .4], w: 3, h: 3.5, dir: [.1, .01, 1] }, deck: { c: [-3.68, .93, 1.55], w: 2.0, h: 1.02, dir: [sB, .26, cB] }, shelf: { c: [3.62, 1.56, 1.7], w: 3.55, h: 2.45, dir: [sS, .02, cS] } };
  // 巡遊路線：客廳 → 唱片牆 → 火爐 → 唱機 → 穿過露台 → 湖上回望 → 繞火爐回到客廳
  const PATH = [[[0, 1.8, 9.6], [0, 1.75, .8]], [[1.7, 1.7, 6.6], [3.2, 1.55, 1.6]], [[2.3, 1.62, 3.9], [3.95, 1.6, 1.8]], [[1.2, 1.35, 3.2], [1.4, 1.3, .4]], [[-.5, 1.15, 2.9], [-.5, .95, 0]], [[-2.3, 1.3, 2.9], [-3.6, .85, 1.5]], [[-2.2, 1.4, 1.1], [-3.5, 1.1, -2]], [[-2.3, 1.6, -1.6], [-3.6, 1.3, -9]], [[-3.1, 1.9, -4.6], [-9, 1.3, -8]], [[-2.4, 2.1, -7.4], [-5, 1.5, -2.5]], [[.2, 2.1, -8.6], [0, 1.5, 0]], [[2.7, 1.9, -5.6], [.2, 1.35, 0]], [[2.35, 1.55, -1.6], [0, 1.2, .2]], [[1.86, 1.5, .35], [.1, 1.25, .5]], [[1.95, 1.6, 3], [-.5, 1.45, .4]], [[1.5, 1.75, 6.4], [-.4, 1.7, .4]]];
  const cP = new THREE.CatmullRomCurve3(PATH.map((p) => V3(p[0])), true, 'centripetal'), cL = new THREE.CatmullRomCurve3(PATH.map((p) => V3(p[1])), true, 'centripetal'); cP.arcLengthDivisions = 600; const LEN = cP.getLength(), tToU = (t) => { let a = 0, b = 1; for (let i = 0; i < 24; i++) { const m = (a + b) / 2; cP.getUtoTmapping(m) < t ? a = m : b = m; } return a; };
  const U_LAKE = tToU(10 / PATH.length), U_IN = tToU(14.3 / PATH.length);
  let view = 'room', mode = 'view', u = 0, vel = 0, omega = 2.2, W = 1, Hh = 1, placed = false; const inset = { r: 0, b: 0, cr: 0, cb: 0 }, ptr = { x: 0, y: 0, sx: 0, sy: 0 };
  const camP = new THREE.Vector3(), camL = new THREE.Vector3(), vP = new THREE.Vector3(), vL = new THREE.Vector3(), wantP = new THREE.Vector3(), wantL = new THREE.Vector3(), tmp = new THREE.Vector3();
  function aimCam() {
    if (mode !== 'view') { const t = cP.getUtoTmapping(u); cP.getPoint(t, wantP); cL.getPoint(t, wantL); return; }
    const v = VIEWS[view], a = Math.max(.2, (W - inset.r) / (Hh - inset.b)), tan = Math.tan(cam.fov * Math.PI / 360) * (Hh - inset.b) / Hh, dist = Math.min(10.6, Math.max(v.h / 2 / tan, v.w / 2 / (tan * a))); wantL.set(...v.c); wantP.set(...v.dir).normalize().multiplyScalar(dist).add(wantL); wantP.x = clamp(wantP.x, -W2 + .3, W2 - .3); wantP.y = clamp(wantP.y, .5, H - .4); wantP.z = Math.min(wantP.z, D - .3);
  }
  const spring = (p, v, to, w, dt) => { const e = Math.exp(-w * dt); tmp.copy(p).sub(to); const x = tmp.x, y = tmp.y, z = tmp.z; tmp.multiplyScalar(w).add(v).multiplyScalar(dt); v.addScaledVector(tmp, -w).multiplyScalar(e); p.set(to.x + (x + tmp.x) * e, to.y + (y + tmp.y) * e, to.z + (z + tmp.z) * e); };
  function place() { aimCam(); camP.copy(wantP); camL.copy(wantL); vP.set(0, 0, 0); vL.set(0, 0, 0); placed = true; }
  function stepCam(dt) {
    if (mode !== 'view') { const speed = mode === 'tour' ? .62 : mode === 'intro' ? 1.7 : 3.2; vel = lerp(vel, speed, 1 - Math.exp(-dt * .9)); const before = u; u = (u + vel * dt / LEN) % 1; if (mode !== 'tour' && before < U_IN && u >= U_IN) { mode = 'view'; omega = 1.1; } }
    omega = lerp(omega, mode === 'view' ? 2.4 : 5, 1 - Math.exp(-dt * (mode === 'view' ? .8 : .5))); aimCam(); spring(camP, vP, wantP, omega, dt); spring(camL, vL, wantL, omega * 1.05, dt);
    const q = 1 - Math.exp(-dt * 4); inset.cr = lerp(inset.cr, inset.r, q); inset.cb = lerp(inset.cb, inset.b, q); cam.setViewOffset(W, Hh, inset.cr / 2, inset.cb / 2, W, Hh); const px = mode === 'view' && !reduced ? 1 : 0; ptr.sx = lerp(ptr.sx, ptr.x * px, q * .6); ptr.sy = lerp(ptr.sy, ptr.y * px, q * .6);
  }
  function go(v) { if (v !== view) omega = Math.min(omega, .9); view = v; if (mode !== 'view') { if (camP.z < 1.5 && u > .3 && u < U_IN) mode = 'exit'; else { mode = 'view'; omega = 1.1; } } }
  function tour(onOff) { if (!onOff) { if (mode === 'tour') go(view); return; } let best = 0, bd = 1e9; for (let i = 0; i < 200; i++) { const x = i / 200; if (x > .5 && x < U_IN) continue; cP.getPoint(cP.getUtoTmapping(x), tmp); const d = tmp.distanceTo(camP); if (d < bd) { bd = d; best = x; } } u = best; vel = 0; omega = .9; mode = 'tour'; }

  // ── 畫質：跑不動就自動降 ──
  let level = 0, composer, bloom, sceneP, grade; const PR = [1.6, 1.25, 1, .8], PL = [1.35, 1.1, .9, .75];
  function resize() {
    W = innerWidth; Hh = innerHeight; const pr = Math.min(devicePixelRatio, (lite ? PL : PR)[level]); renderer.setPixelRatio(pr); renderer.setSize(W, Hh, false); cam.aspect = W / Hh; cam.updateProjectionMatrix();
    if (lite) { if (composer) { composer.dispose(); sceneP.dispose?.(); composer = sceneP = bloom = grade = null; } return; }
    if (!composer) { composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(W * pr, Hh * pr, { type: THREE.HalfFloatType })); sceneP = new ScenePass(scene, cam); composer.addPass(sceneP); bloom = new UnrealBloomPass(new THREE.Vector2(W / 2, Hh / 2), .16, .35, 1.25); composer.addPass(bloom); composer.addPass(new OutputPass()); grade = new ShaderPass(gradeShader); composer.addPass(grade); if (baked) sceneP.soft(.5); }
    sceneP.ao = level < 2; grade.uniforms.asp.value = W / Hh;
    composer.setPixelRatio(pr); composer.setSize(W, Hh);
  }
  addEventListener('resize', () => { resize(); if (!placed) place(); });
  // 每一秒多檢查一次；慢就立刻降，最後一級還慢就換輕量版
  let fN = 0, fT = 0, calm = 2500, bad = 0; const gauge = (ms) => { if (globalThis.__lockq) return; if (ms > 2000) { fN = fT = 0; return; } if (calm > 0) { calm -= ms; return; } fT += ms; if (++fN < 4 || fT < 1100) return; const a = fT / fN; fN = fT = 0; if (a <= (lite ? 43 : 27)) { bad = 0; return; } if (++bad < 2 && a < 80) return; bad = 0;
    const jump = a > (lite ? 90 : 60) ? 2 : 1; if (level < 3) level = Math.min(3, level + jump); else if (!lite && baked) { level = 1; goLite(); } else return; calm = 700; resize(); };

  const ray = new THREE.Raycaster(), v2 = new THREE.Vector2();
  function pick(e) { v2.set(e.clientX / W * 2 - 1, 1 - e.clientY / Hh * 2); ray.setFromCamera(v2, cam); return ray.intersectObjects([...covers.children, deckHit], false)[0]?.object || null; }
  canvas.addEventListener('pointermove', (e) => { if (e.pointerType === 'touch') return; ptr.x = e.clientX / W - .5; ptr.y = e.clientY / Hh - .5; const o = pick(e); hover = o?.userData.rec ? o : null; canvas.style.cursor = o ? 'pointer' : ''; on.hover(hover?.userData.rec || null, e.clientX, e.clientY); });
  canvas.addEventListener('pointerleave', () => { hover = null; on.hover(null); });
  canvas.addEventListener('click', (e) => { const o = pick(e); if (o?.userData.rec) on.record(o.userData.rec); else if (o?.userData.deck) on.deck(); else on.empty(); });

  // ── Blender 算好的光 ──
  // 燈、爐火、天光各一張，照當下的時刻和火光混合；太陽直射和唱片等會動的東西仍即時算
  const uBake = { l: { value: new THREE.Color() }, f: { value: new THREE.Color() }, s: { value: new THREE.Color() } }; let baked = false;
  const bakeMat = (() => { const C = new Map(); return (m, T) => { if (!m.isMeshStandardMaterial) return m; if (C.has(m)) return C.get(m); const cheap = small && m !== floorM, old = cheap ? () => {} : m.onBeforeCompile, n = cheap ? new THREE.MeshLambertMaterial({ color: m.color, map: m.map, side: m.side, ...(m.sheen ? { bumpMap: m.bumpMap, bumpScale: m.bumpScale } : {}) }) : m.clone(); C.set(m, n);
    n.onBeforeCompile = (s, r) => { old.call(n, s, r); Object.assign(s.uniforms, { lmL: { value: T[0] }, lmF: { value: T[1] }, lmS: { value: T[2] }, kL: uBake.l, kF: uBake.f, kS: uBake.s });
      s.vertexShader = 'attribute vec2 lmuv;varying vec2 vLm;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvLm=lmuv;');
      const beg = THREE.ShaderChunk.lights_fragment_begin.replace('#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )', 'reflectedLight.directDiffuse=vec3(0.);\n#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )');
      s.fragmentShader = 'varying vec2 vLm;uniform sampler2D lmL,lmF,lmS;uniform vec3 kL,kF,kS;\n' + s.fragmentShader.replace('#include <lights_fragment_begin>', 'vec3 b1=texture2D(lmL,vLm).rgb,b2=texture2D(lmF,vLm).rgb,b3=texture2D(lmS,vLm).rgb;vec3 b4=b3*b3*b3;vec3 bk=b1*b1*b1*kL+b2*b2*b2*kF+b4*1.25/(1.+3.*b4)*kS;\n' + beg)
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nfloat bo=clamp(dot(bk,vec3(.3,.5,.2))*9.,0.,1.);reflectedLight.indirectDiffuse=bk*material.' + (cheap ? 'diffuseColor' : 'diffuseContribution') + ';reflectedLight.indirectSpecular*=mix(.25,1.,bo);reflectedLight.directSpecular*=bo;'); };
    n.customProgramCacheKey = () => (cheap ? 'bakeL' : 'bake') + old.toString().length; return n; }; })();
  async function loadBake() {
    const A = globalThis.__ASSETS || {}, url = (f) => A[f] || new URL('assets/' + f, document.baseURI).href, size = small ? '-s' : '', get = async (f) => { const u = url(f); if (u.startsWith('data:')) return Uint8Array.from(atob(u.split(',')[1]), (c) => c.charCodeAt(0)).buffer; const r = await fetch(u); if (!r.ok) throw Error(f); return r.arrayBuffer(); };
    const [buf, meta, ...T] = await Promise.all([get('lm.bin'), get('lm.json').then((b) => JSON.parse(new TextDecoder().decode(b))), ...['lamp', 'fire', 'sky'].map((n) => new THREE.TextureLoader().loadAsync(url(`lm_${n}${size}.webp`)))]);
    for (const t of T) { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; renderer.initTexture(t); }
    const by = new Map(); scene.traverse((o) => { if (o.isMesh && o.userData.k >= 0) by.set(o.userData.k, o); });
    const n = new DataView(buf).getUint32(0, true), H_ = new Uint32Array(buf.slice(4, 4 + n * 12)); let off = 4 + n * 12;
    for (let i = 0; i < n; i++) { const [k, nv, ni] = H_.subarray(i * 3, i * 3 + 3), vm = new Uint16Array(buf.slice(off, off += nv * 2)), uv = new Uint16Array(buf.slice(off, off += nv * 4)), ix = new Uint16Array(buf.slice(off, off += ni * 2)), o = by.get(k); if (!o) continue; let top = 0; for (const j of vm) if (j > top) top = j; if (top >= o.geometry.attributes.position.count) throw Error('光影檔和房間對不上，要重新匯出');
      const g0 = o.geometry, g = new THREE.BufferGeometry(); for (const a of ['position', 'normal', 'uv']) { const s = g0.attributes[a], z = s.itemSize, d = new Float32Array(nv * z); for (let j = 0; j < nv; j++) for (let c = 0; c < z; c++) d[j * z + c] = s.array[vm[j] * z + c]; g.setAttribute(a, new THREE.BufferAttribute(d, z)); }
      g.setAttribute('lmuv', new THREE.BufferAttribute(uv, 2, true)); g.setIndex(new THREE.BufferAttribute(ix, 1)); for (const q of g0.groups) g.addGroup(q.start, q.count, q.materialIndex); o.geometry = g; o.material = Array.isArray(o.material) ? o.material.map((m) => bakeMat(m, T)) : bakeMat(o.material, T); }
    uBake.meta = meta; baked = true; fireL.castShadow = false; sceneP?.soft(.5); if (lite) goLite(); renderer.shadowMap.needsUpdate = true; envKey = ''; envN = 0;
  }
  // 輕量版：固定的燈都已經算進光影圖，拿掉即時燈；不跑陰影加強和光暈，每秒 30 格
  let dropped = false;
  function goLite() {
    lite = true; uGain.value = .3; if (dropped || !baked) return; dropped = true; const gone = []; scene.traverse((o) => { if ((o.isPointLight || o.isSpotLight) && o !== ringL) gone.push(o); }); for (const o of gone) { o.removeFromParent(); o.dispose?.(); }
    ringL.position.set(.6, 2.6, 4.2); ringL.distance = 0; ringL.userData.p = 15; resize(); renderer.shadowMap.needsUpdate = true;
  }
  async function loadPhoto() {
    const A = globalThis.__ASSETS || {}, sfx = small ? '-s' : '', L = new THREE.TextureLoader(), T = await Promise.all(['day' + sfx, 'dusk' + sfx, 'blue' + sfx, 'night' + sfx, 'mask'].map((n) => L.loadAsync(A[`hk_${n}.webp`] || new URL(`assets/hk_${n}.webp`, document.baseURI).href)));
    T.forEach((t, i) => { t.wrapS = THREE.MirroredRepeatWrapping; t.anisotropy = 4; if (i < 4) t.colorSpace = THREE.SRGBColorSpace; renderer.initTexture(t); [uPd, uPk, uPb, uPn, uPm][i].value = t; }); uPh.value = 1; envKey = ''; envN = 0;
  }
  // 時刻 → 白天、黃昏、入夜、深夜四張的比例
  const SHOT = [[0, 0, 0, 0, 1], [4.6, 0, 0, 0, 1], [5.2, 0, 0, 1, 0], [5.8, 0, 1, 0, 0], [6.8, 1, 0, 0, 0], [17.6, 1, 0, 0, 0], [18.5, 0, 1, 0, 0], [19.2, 0, 0, 1, 0], [20, 0, 0, 0, 1], [24, 0, 0, 0, 1]];
  function stepPhoto() { let i = 0; while (SHOT[i + 1][0] < hour) i++; const a = SHOT[i], b = SHOT[i + 1], k = (hour - a[0]) / (b[0] - a[0]); uPw.value.set(...[1, 2, 3, 4].map((j) => lerp(a[j], b[j], k))); }
  function stepBake(fl) { if (!baked) return; const m = uBake.meta, n = lampK, cl = uCloud.value; uBake.l.value.setScalar(m.lamp * lerpK(.22, 1, n) * 1.8); uBake.f.value.setScalar(m.fire * fl * 2.6 * lerpK(.8, 1, n));
    uBake.s.value.copy(uHor.value).lerp(uZen.value, .3); const c = uBake.s.value, q = sunL.intensity * .05 * (1 - cl); c.r += sunL.color.r * q; c.g += sunL.color.g * q; c.b += sunL.color.b * q; c.multiplyScalar(m.sky * 7.5); }
  let envKey = '', envWait = 0, envN = 0;
  let last = performance.now(), dead = false;
  function frame(t) {
    if (dead) return; requestAnimationFrame(frame); if (document.hidden) { last = t; return; } if (lite && t - last < 29) return; gauge(t - last); const dt = clamp((t - last) / 1000, .001, .1); last = t;
    for (const w of [...tweens]) { const k = clamp((performance.now() - w.s) / w.ms, 0, 1); w.f(ease(k)); if (k === 1) { tweens.delete(w); w.ok(); } }
    const run = playing && !swapping, down = run && Math.abs(armAng - lerp(A0, A1, frac)) < .02;
    spin = lerp(spin, run ? 1 : 0, 1 - Math.exp(-dt * 2.2)); if (!reduced) disc.rotation.y -= spin * dt * 3.49; // 33⅓ 轉
    const wantA = now && !swapping && (playing || frac > 0) ? lerp(A0, A1, frac) : AREST; if (lift > .6 || Math.abs(wantA - armAng) < .02) armAng = lerp(armAng, wantA, reduced ? 1 : 1 - Math.exp(-dt * 4)); lift = lerp(lift, down ? 0 : 1, 1 - Math.exp(-dt * 6));
    arm.rotation.y = armAng; arm.rotation.z = lerp(-.022, .07, lift); lampDot.material.color.set(playing ? '#ffb35c' : '#5a2c14');
    for (const c of covers.children) { const u = c.userData; u.pull = lerp(u.pull, c === hover ? 1 : 0, 1 - Math.exp(-dt * 12)); c.position.z = u.z + u.pull * .11; c.rotation.x = u.tx * (1 - u.pull); }
    if (!reduced) uT.value += dt; const fl = reduced ? 1 : .86 + .14 * Math.sin(t * .0071) * Math.sin(t * .0113) + .1 * Math.sin(t * .023) * Math.sin(t * .0037); fireL.intensity = 5.2 * fl * lerp(.75, .9, uNight.value); fireB.intensity = 3 * fl; fireL.position.x = Math.sin(t * .003) * .03;
    stepSky(dt); stepBake(fl); stepPhoto(); stepCam(dt); if (grade) grade.uniforms.t.value = reduced ? 0 : t * .001 % 10;
    const key = Math.round(hour * (timeMode === 'lapse' ? (small ? .5 : 1.5) : small ? 1 : 4)) + wx + Math.round(uCloud.value * (small ? 1 : 4)) + (uWet.value > .5); if (key !== envKey && ++envWait > 3) { envKey = key; envWait = 0; shootEnv(); if (envN++ < 2) envKey = ''; } draw();
  }
  function draw() { cam.position.set(camP.x + ptr.sx * .3, camP.y - ptr.sy * .12, camP.z); cam.lookAt(camL); dome.position.copy(cam.position); !lite && level < 3 ? composer.render() : renderer.render(scene, cam); }
  resize(); u = U_LAKE; mode = reduced ? 'view' : 'intro'; place(); Promise.race([Promise.all([loadBake(), loadPhoto()]), new Promise((_, no) => setTimeout(no, 9000, Error('光影檔載入太久，先用即時光影')))]).catch((e) => console.warn(e)).then(() => { last = performance.now(); requestAnimationFrame(frame); });
  return {
    setRecords, setTrack, setPlaying(p) { playing = p; }, setProgress(f) { frac = clamp(f || 0, 0, 1); },
    setView: go, setTour: tour, setInset(r, b) { inset.r = r; inset.b = b; },
    setTime(m) { timeMode = m; }, setWeather(w) { wx = w; }, get hour() { return hour; },
    // 測試用：不畫圖，只算鏡頭走過的點
    trace(from, secs, dt = 1 / 60) { if (from === 'intro') { u = U_LAKE; mode = 'intro'; vel = 0; place(); } else if (from === 'tour') tour(true); else go(from); const out = []; for (let i = 0; i < secs / dt; i++) { stepCam(dt); out.push([camP.x, camP.y, camP.z, camL.x, camL.y, camL.z, mode]); } return out; },
    // 測試用：直接跳到某個位置
    jump(v) { if (typeof v === 'number') { u = v; mode = 'tour'; vel = 0; } else { view = v; mode = 'view'; } inset.cr = inset.r; inset.cb = inset.b; omega = 5; place(); first = true; },
    stats: () => ({ u, mode, z: camP.z, x: camP.x, level, v: vP.length() }),
    screenOf(i) { const m = covers.children[i]; if (!m) return null; const p = m.getWorldPosition(new THREE.Vector3()).project(cam); return [(p.x + 1) / 2 * W, (1 - p.y) / 2 * Hh]; },
  };
}
