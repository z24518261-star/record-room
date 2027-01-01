// 相機後製：接觸陰影（環境光遮蔽）、光暈、色調和底片顆粒
import * as THREE from './three.bundle.js';
import { Pass, FullScreenQuad } from './three.bundle.js';

const VS = 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,1.,1.);}';
const mat = (uniforms, fragmentShader) => new THREE.ShaderMaterial({ uniforms, vertexShader: VS, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false });
const U = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { value: v }]));

export class ScenePass extends Pass {
  constructor(scene, cam) {
    super(); this.scene = scene; this.cam = cam; this.needsSwap = true; this.ao = true;
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }); this.rt.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    const half = () => new THREE.WebGLRenderTarget(4, 4, { format: THREE.RGBAFormat }); this.a = half(); this.b = half();
    this.aoM = mat(U({ d: this.rt.depthTexture, inv: new THREE.Matrix4(), proj: new THREE.Matrix4(), px: new THREE.Vector2() }), `varying vec2 v;uniform sampler2D d;uniform mat4 inv,proj;uniform vec2 px;
vec3 P(vec2 u){vec4 p=inv*vec4(vec3(u,texture2D(d,u).r)*2.-1.,1.);return p.xyz/p.w;}
void main(){vec3 p=P(v);if(-p.z>17.){gl_FragColor=vec4(1.);return;}
vec3 r=P(v+vec2(px.x,0.))-p,l=p-P(v-vec2(px.x,0.)),t=P(v+vec2(0.,px.y))-p,b=p-P(v-vec2(0.,px.y));vec3 n=normalize(cross(abs(r.z)<abs(l.z)?r:l,abs(t.z)<abs(b.z)?t:b));
float R=.55,o=0.,w=6.2832*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));vec2 s=vec2(proj[0][0],proj[1][1])*.5*R/-p.z;s=min(s,vec2(.16));
for(int i=0;i<14;i++){float k=(float(i)+.5)/14.,a=w+float(i)*2.3999632;vec3 q=P(v+vec2(cos(a),sin(a))*s*k*(.35+.65*k))-p;float dd=dot(q,q);o+=max(0.,dot(q,n)-.012+p.z*.0012)/(dd+.012)*pow(max(0.,1.-dd/(R*R)),2.)*.21;}
gl_FragColor=vec4(vec3(clamp(1.-o*.34*(1.-smoothstep(12.,17.,-p.z)),.12,1.)),1.);}`);
    this.blM = mat(U({ m: null, d: this.rt.depthTexture, dir: new THREE.Vector2(), nf: new THREE.Vector2(cam.near, cam.far) }), `varying vec2 v;uniform sampler2D m,d;uniform vec2 dir,nf;float z(vec2 u){float q=texture2D(d,u).r*2.-1.;return 2.*nf.x*nf.y/(nf.y+nf.x-q*(nf.y-nf.x));}
void main(){float c=z(v),s=0.,w=0.;for(int i=-3;i<=3;i++){vec2 u=v+dir*float(i);float k=exp(-float(i*i)*.16)*max(0.,1.-abs(z(u)-c)/(.04*c));s+=texture2D(m,u).r*k;w+=k;}gl_FragColor=vec4(vec3(s/max(w,.001)),1.);}`);
    this.mixM = mat(U({ c: this.rt.texture, m: this.a.texture, on: 1, str: 1 }), `varying vec2 v;uniform sampler2D c,m;uniform float on,str;void main(){vec3 k=texture2D(c,v).rgb;float a=mix(1.,texture2D(m,v).r,on*str);float l=dot(k,vec3(.3,.5,.2));a=mix(a,1.,smoothstep(.9,2.2,l));gl_FragColor=vec4(k*mix(vec3(a),vec3(1.),vec3(.10,.04,0.)*(1.-a)),1.);}`);
    this.q = new FullScreenQuad(this.aoM);
  }
  setSize(w, h) { this.rt.setSize(w, h); const a = Math.max(2, w >> 1), b = Math.max(2, h >> 1); this.a.setSize(a, b); this.b.setSize(a, b); this.px = [1 / a, 1 / b]; }
  soft(k) { this.mixM.uniforms.str.value = k; }
  pass(r, m, to) { this.q.material = m; r.setRenderTarget(to); this.q.render(r); }
  render(r, write) {
    r.setRenderTarget(this.rt); r.clear(); r.render(this.scene, this.cam);
    if (this.ao) {
      const a = this.aoM.uniforms, b = this.blM.uniforms; a.inv.value.copy(this.cam.projectionMatrixInverse); a.proj.value.copy(this.cam.projectionMatrix); a.px.value.set(...this.px); this.pass(r, this.aoM, this.a);
      b.m.value = this.a.texture; b.dir.value.set(this.px[0], 0); this.pass(r, this.blM, this.b); b.m.value = this.b.texture; b.dir.value.set(0, this.px[1]); this.pass(r, this.blM, this.a);
    }
    this.mixM.uniforms.on.value = this.ao ? 1 : 0; this.pass(r, this.mixM, this.renderToScreen ? null : write);
  }
}
export const gradeShader = {
  uniforms: { tDiffuse: { value: null }, t: { value: 0 }, asp: { value: 1 } }, vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `varying vec2 v;uniform sampler2D tDiffuse;uniform float t,asp;void main(){vec3 c=texture2D(tDiffuse,v).rgb;float l=dot(c,vec3(.2126,.7152,.0722));c*=mix(vec3(1.),vec3(.98,1.,1.08),smoothstep(0.,.2,c.r-c.b)*smoothstep(.62,.3,c.r-c.b));l=dot(c,vec3(.2126,.7152,.0722));c=mix(vec3(l),c,1.14);c=mix(c,c*c*(3.-2.*c),.34);c*=mix(vec3(.985,1.,1.03),vec3(1.025,1.,.965),smoothstep(.1,.75,l));vec2 q=(v-.5)*vec2(min(asp,1.5),1.);c*=1.-smoothstep(.35,1.05,length(q))*.42;float g=fract(sin(dot(gl_FragCoord.xy+fract(t)*61.,vec2(12.9898,78.233)))*43758.5453)-.5;c+=g*.022*(1.-l*.6);gl_FragColor=vec4(c,1.);}`,
};
