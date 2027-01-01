// 舞台：一張全螢幕的 WebGL 畫面，十二盞燈的顏色由燈譜決定
import { LAMPS, SCENES } from './score.js';
const VS = `#version 300 es
void main(){vec2 p=vec2(gl_VertexID&1,gl_VertexID>>1)*4.-1.;gl_Position=vec4(p,0,1);}`;
const FS = `#version 300 es
precision highp float;out vec4 o;
uniform vec2 R;uniform float T,P,E,G;uniform int S;uniform vec3 L[12];uniform float B[12];
float h(vec2 p){p=fract(p*vec2(.1031,.103));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
float fb(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*n(p);p=p*2.03+7.1;a*=.5;}return s;}
float X(int i,float w){return (float(i)-5.5)/5.5*w;}
// 牆洗：燈藏在地上往上照，灰泥牆把顏色混在一起
vec3 wall(vec2 u,float a){
  float fl=-.7;bool on=u.y<fl;vec2 q=u;if(on)q.y=2.*fl-u.y;
  float pl=fb(u*vec2(3.,2.4)+3.)*.35+fb(u*vec2(26.,24.))*.2+.62,nx=(n(u*30.+.04)-n(u*30.))*1.6;
  vec3 c=vec3(0);
  for(int i=0;i<12;i++){float d=q.y-fl+.09,x=q.x-X(i,a*.94),w=.035+d*.23;
    float s=exp(-x*x/(w*w))*(.16/(d*d*1.25+.1));s*=1.+nx*clamp(x/w,-1.,1.);c+=L[i]*s;
    c+=L[i]*.05/(1.+d*d*2.+x*x*3.);}
  if(on){float r=exp((u.y-fl)*5.);c*=.3*r*(.75+.5*fb(vec2(u.x*5.,u.y*50.)));return c+c.brg*.02;}
  float gap=smoothstep(.0,.006,abs(fract(u.x/a*2.+.5)-.5)-.0015);
  return c*pl*(.55+.45*gap)*smoothstep(1.5,.2,u.y-.1);}
// 光束：從上面的架子打下來，穿過煙霧
vec3 beam(vec2 u,float a){
  vec3 c=vec3(0);float hz=.45+.9*fb(vec2(u.x*1.6+T*.05,u.y*1.5-T*.035)),fl=-.82;
  for(int i=0;i<12;i++){vec2 s=vec2(X(i,a*.86),1.02);float k=float(i),an=sin(P*.3927+k*.9)*.42-X(i,1.)*.22*cos(P*.19635);
    vec2 d=vec2(sin(an),-cos(an)),q=u-s;float l=dot(q,d),x=q.x*d.y-q.y*d.x;
    float w=.011+max(l,0.)*.05;float b=exp(-x*x/(w*w))*step(0.,l)*(.034/(w+.018))*exp(-l*.38);
    if(u.y<fl)b*=exp((u.y-fl)*14.);c+=L[i]*b*hz*1.15;
    c+=L[i]*.0016/(dot(q,q)+.0011);
    float hit=(fl-s.y)/d.y;vec2 f=(u-vec2(s.x+d.x*hit,fl-.07))/vec2(.2,.045);c+=L[i]*exp(-dot(f,f))*.55;}
  return c;}
// 燈管：十二根直立燈管站在亮面地板上，高度跟著十二個音域
vec3 tube(vec2 u,float a){
  float fl=-.56;bool on=u.y<fl;vec2 q=u;if(on){q.y=2.*fl-u.y;q.x+=(n(vec2(u.x*9.,u.y*60.))-.5)*.05*(fl-u.y)*4.;}
  vec3 c=vec3(0);
  for(int i=0;i<12;i++){float x=abs(q.x-X(i,a*.86)),top=mix(-.3,.84,B[i]),y=q.y;
    float in_=smoothstep(.0155,.0105,x)*step(fl+.03,y)*step(y,.86),lit=smoothstep(top+.02,top-.02,y);
    float seg=smoothstep(.0,.25,abs(fract(y*13.)-.5)*2.-.06);
    vec2 d=vec2(x,max(0.,max(y-top,fl+.03-y)));float r=length(d);
    c+=L[i]*in_*(lit*2.6+.05)*seg+vec3(.012,.013,.016)*in_;
    c+=L[i]*(.0085/(r+.018)+.055*exp(-r*3.2))*(.35+.65*B[i]);}
  if(on)c*=.42*exp((u.y-fl)*2.3)*(.8+.4*n(u*vec2(4.,30.)));
  else c+=vec3(.006,.006,.008)*(1.-u.y);
  return c;}
// 光環：一拍前進一環
vec3 ring(vec2 u,float a){
  vec3 c=vec3(0);u+=vec2(sin(P*.1309),cos(P*.0982))*.07;float r=length(u*vec2(.86,1.)),an=atan(u.y,u.x);
  float f=fract(P),e=f*f*(3.-2.*f),b0=floor(P);
  for(int i=0;i<12;i++){float z=float(i)+1.-e+.12,R0=1.5/z;int k=int(mod(float(i)+b0,12.));
    float w=.011/z+.0012,d=abs(r-R0),fog=exp(-z*.13),in_=smoothstep(.0,.6,z);
    float cut=.55+.45*smoothstep(-.1,.1,sin(an*3.+float(k)*1.047+P*.2));
    c+=L[k]*in_*fog*cut*(smoothstep(w*1.6,w*.5,d)*2.2+.011/(d+.014)/sqrt(z));}
  c+=(L[0]+L[6])*.02/(r*r+.05)*E;
  return c;}
// 水影：燈籠浮在黑色的水面上
vec3 water(vec2 u,float a){
  float hr=-.02;vec3 c=vec3(0);bool on=u.y<hr;float dp=max(hr-u.y,0.);vec2 q=u;
  if(on){float pz=1./(dp+.05);float rp=fb(vec2(u.x*2.*pz*.35,pz*1.7+T*.5))-.47;q.y=2.*hr-u.y;q.x+=rp*.34*(dp+.12);q.y+=rp*.5*dp;}
  for(int i=0;i<12;i++){float k=float(i),z=.55+.45*fract(k*.618);vec2 s=vec2(X(i,a*.9),hr+.1+.36*fract(k*.382+.2)+.018*sin(T*.35+k*2.1));
    vec2 d=q-s;if(on)d.y*=.32;float r=length(d*vec2(1.15,.9)),sz=.033*z;
    c+=L[i]*((on?.55:1.9)*smoothstep(sz,sz*.55,r)+.0042*z/(r*r+.006)+.05*exp(-r*3.));}
  if(on)c*=.75*exp(-dp*.9);else{float m=smoothstep(.0,.012,u.y-hr-.05-.1*fb(vec2(u.x*1.3+9.,2.)));c*=mix(.5,1.,m);}
  return c;}
void main(){
  float a=R.x/R.y;vec2 u=(gl_FragCoord.xy*2.-R)/R.y;if(a<1.){u/=max(a,.62);a=max(a,a/max(a,.62));}
  vec3 c=S==0?wall(u,a):S==1?beam(u,a):S==2?tube(u,a):S==3?ring(u,a):water(u,a);
  c=max(c,0.)*G;float m=max(c.r,max(c.g,c.b));c+=max(m-1.1,0.)*.22; // 很亮的地方偏白，像真的燈
  c=1.-exp(-c*1.7);c=pow(c,vec3(1./2.2));
  o=vec4(c+(h(gl_FragCoord.xy+fract(T)*61.)-.5)/160.,1);}`;

export function createStage(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('這個瀏覽器不支援 WebGL 2，畫面出不來。請改用新版的 Chrome、Edge 或 Safari。');
  let U; const ids = Object.keys(SCENES);
  function setup() {
    const pr = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); gl.attachShader(pr, x); }
    gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error('畫面程式載入失敗：' + pr && gl.getAttachedShaders(pr).map((x) => gl.getShaderInfoLog(x)).join(' '));
    gl.useProgram(pr); gl.bindVertexArray(gl.createVertexArray()); U = {}; for (const k of ['R', 'T', 'P', 'E', 'G', 'S', 'L', 'B']) U[k] = gl.getUniformLocation(pr, k);
  }
  setup(); canvas.addEventListener('webglcontextlost', (e) => e.preventDefault()); canvas.addEventListener('webglcontextrestored', setup);
  // 光都是柔的，不用跟螢幕一樣細。太慢就再縮
  const LV = [1280, 960, 720, 540]; let lv = Math.min(innerWidth, innerHeight) < 600 ? 1 : 0, sum = 0, n = 0, slow = 0, cur = null, fade = 1;
  return {
    get level() { return lv; }, get scene() { return cur; },
    draw({ rgb, bands, t, pos, energy, gain, scene, dt }) {
      if (gl.isContextLost()) return;
      sum += Math.min(dt, .5); if (++n >= 20) { const ms = sum / n * 1000; slow = ms > 26 ? slow + 1 : 0; if ((slow > 2 || ms > 70) && lv < LV.length - 1) { lv++; slow = 0; } sum = n = 0; }
      const big = Math.max(innerWidth, innerHeight) * devicePixelRatio, k = Math.min(1, LV[lv] / big), w = Math.round(innerWidth * devicePixelRatio * k), h = Math.round(innerHeight * devicePixelRatio * k);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      cur ??= scene; if (scene !== cur) { fade -= dt * 2.5; if (fade <= 0) { cur = scene; fade = 0; } } else fade = Math.min(1, fade + dt * 2.5);
      gl.viewport(0, 0, w, h); gl.uniform2f(U.R, w, h); gl.uniform1f(U.T, t % 3600); gl.uniform1f(U.P, pos % 4800); gl.uniform1f(U.E, energy); gl.uniform1f(U.G, gain * fade); gl.uniform1i(U.S, ids.indexOf(cur));
      gl.uniform3fv(U.L, rgb); gl.uniform1fv(U.B, bands); gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}
