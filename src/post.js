import * as THREE from 'three'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'
import { SUN } from './atmosphere.js'

const V = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }`
const mat = (uniforms, fragmentShader, extra = {}) => new THREE.ShaderMaterial({ uniforms, vertexShader: V, fragmentShader, depthTest: false, depthWrite: false, ...extra })
const U = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { value: v }]))

export class Post {
  constructor(renderer) {
    this.r = renderer; this.quad = new FullScreenQuad()
    this.scene = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) })
    const mk = () => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false })
    this.blur = mk(); this.rays = mk(); this.mips = Array.from({ length: 6 }, mk)
    this.prev = new THREE.Matrix4(); this.vp = new THREE.Matrix4(); this.first = true
    // Camera motion blur from depth. The rider rides with the camera, so near pixels stay sharp.
    this.mBlur = mat(U({ t: null, d: null, inv: new THREE.Matrix4(), prev: new THREE.Matrix4(), k: 0.5, near: 0.1, far: 1, focus: 6 }), /* glsl */ `
      varying vec2 vUv; uniform sampler2D t; uniform highp sampler2D d; uniform mat4 inv,prev; uniform float k,near,far,focus;
      vec3 ok3(vec3 c){ uvec3 b = floatBitsToUint(c)&0x7f800000u; return any(equal(b,uvec3(0x7f800000u))) ? vec3(0.1) : c; } // one bad pixel would spread through bloom
      float lin(float z){ return near*far/(far-z*(far-near)); }
      float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(0.06711056,0.00583715)))); }
      void main(){
        float z = texture2D(d,vUv).r; vec4 c = inv*vec4(vec3(vUv,z)*2.0-1.0,1.0); c/=c.w;
        vec4 q = prev*c; vec2 v = (vUv-(q.xy/q.w*0.5+0.5))*k;
        float m = smoothstep(focus*0.95,focus*2.2,lin(z)); v *= m; 
        float l = length(v); v *= min(1.0,0.035/max(l,1e-5));
        vec3 s = ok3(texture2D(t,vUv).rgb); float w = 1.0, j = ign(gl_FragCoord.xy)-0.5;
        if(l>0.0006) for(int i=-4;i<=4;i++){ if(i==0) continue;
          vec2 uv = vUv+v*(float(i)+j)/9.0; float zz = lin(texture2D(d,uv).r);
          float ok = smoothstep(focus*0.95,focus*1.5,zz); s += min(ok3(texture2D(t,uv).rgb),vec3(20.0))*ok; w += ok; }
        gl_FragColor = vec4(s/w,1.0);
      }`)
    this.mRays = mat(U({ t: null, d: null, sun: new THREE.Vector2(), on: 0 }), /* glsl */ `
      varying vec2 vUv; uniform sampler2D t; uniform highp sampler2D d; uniform vec2 sun; uniform float on;
      vec3 ok3(vec3 c){ uvec3 b = floatBitsToUint(c)&0x7f800000u; return any(equal(b,uvec3(0x7f800000u))) ? vec3(0.1) : c; } // one bad pixel would spread through bloom
      float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(0.06711056,0.00583715)))); }
      void main(){ vec3 s = vec3(0.0); vec2 v = (sun-vUv)/30.0*0.85; vec2 u = vUv+v*ign(gl_FragCoord.xy); float w = 1.0;
        if(on>0.001) for(int i=0;i<30;i++){ if(texture2D(d,u).r>0.99999) s += min(ok3(texture2D(t,u).rgb),vec3(5.0))*w; w*=0.95; u+=v; }
        float a = length((sun-vUv)*vec2(1.7,1.0)); gl_FragColor = vec4(s/30.0*on*exp(-a*2.1),1.0); }`)
    this.mDown = mat(U({ t: null, px: new THREE.Vector2(), first: 0 }), /* glsl */ `
      varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float first;
      vec3 s(vec2 o){ vec3 c = texture2D(t,vUv+o*px).rgb; if(first>0.5){ c=min(c,vec3(30.0)); float l=max(c.r,max(c.g,c.b)); c*=max(l-1.05,0.0)/max(l,1e-3); } return c; }
      void main(){ gl_FragColor = vec4((s(vec2(-1,-1))+s(vec2(1,-1))+s(vec2(-1,1))+s(vec2(1,1)))*0.125+(s(vec2(-2,0))+s(vec2(2,0))+s(vec2(0,-2))+s(vec2(0,2)))*0.0625+s(vec2(0))*0.25,1.0); }`)
    this.mUp = mat(U({ t: null, px: new THREE.Vector2() }), /* glsl */ `
      varying vec2 vUv; uniform sampler2D t; uniform vec2 px; vec3 s(float x,float y){ return texture2D(t,vUv+vec2(x,y)*px).rgb; }
      void main(){ gl_FragColor = vec4((s(-1.,-1.)+s(1.,-1.)+s(-1.,1.)+s(1.,1.)+2.*(s(0.,-1.)+s(0.,1.)+s(-1.,0.)+s(1.,0.))+4.*s(0.,0.))/16.0,1.0); }`, { blending: THREE.AdditiveBlending, transparent: true })
    this.mOut = mat(U({ t: null, b: null, g: null, time: 0, speed: 0, flash: 0, hurt: 0, aspect: 1, calm: 0 }), /* glsl */ `
      varying vec2 vUv; uniform sampler2D t,b,g; uniform float time,speed,flash,hurt,aspect,calm;
      vec3 aces(vec3 x){ // Hill fit
        x = mat3(0.59719,0.076,0.0284,0.35458,0.90834,0.13383,0.04823,0.01566,0.83777)*x;
        vec3 a = x*(x+0.0245786)-0.000090537, c = x*(0.983729*x+0.4329510)+0.238081;
        return clamp(mat3(1.60475,-0.10208,-0.00327,-0.53108,1.10813,-0.07276,-0.07367,-0.00605,1.07602)*(a/c),0.0,1.0); }
      float hs(vec2 p){ vec3 q=fract(vec3(p.xyx)*0.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
      void main(){
        vec2 c = vUv-0.5; float r = dot(c*vec2(aspect,1.0)*0.75,c*vec2(aspect,1.0)*0.75);
        vec2 ca = c*r*(0.002+0.004*speed);
        vec3 col = vec3(texture2D(t,vUv+ca).r, texture2D(t,vUv).g, texture2D(t,vUv-ca).b);
        col += texture2D(b,vUv).rgb*(0.05+0.13*calm) + texture2D(g,vUv).rgb*0.22;
        float sw = (vUv.x+c.y*0.45-mix(-0.45,1.45,calm))/0.17; // pausing: a band of light crosses the picture
        col *= 1.0+calm*0.16+exp(-sw*sw)*0.75*smoothstep(0.0,0.12,calm)*smoothstep(1.0,0.88,calm);
        col *= 1.0-r*0.62; col *= 0.98 + flash*0.8;
        col = aces(col*0.74);
        float l = dot(col,vec3(0.2126,0.7152,0.0722));
        col = mix(vec3(l),col,1.10-hurt*0.75);
        col = mix(col, col*vec3(0.93,0.98,1.09), (1.0-smoothstep(0.0,0.45,l))*0.65);
        col = pow(col,vec3(1.0/2.2));
        col += (hs(gl_FragCoord.xy+fract(time)*917.0)-0.5)*0.022;
        gl_FragColor = vec4(col,1.0);
      }`)
  }
  tier(t) { this.useRays = t.rays; if (this.scene.samples !== t.msaa) { this.scene.dispose(); this.scene.samples = t.msaa } }
  setSize(w, h) {
    this.scene.setSize(w, h); this.blur.setSize(w, h); this.rays.setSize(w >> 2, h >> 2)
    this.mips.forEach((m, i) => m.setSize(Math.max(2, w >> (i + 1)), Math.max(2, h >> (i + 1))))
    this.mOut.uniforms.aspect.value = w / h
  }
  pass(m, rt) { this.quad.material = m; this.r.setRenderTarget(rt); this.quad.render(this.r) }
  render(scene, cam, o) {
    const r = this.r, u = this.mBlur.uniforms
    r.setRenderTarget(this.scene); r.setClearColor(0, 1); r.clear(); r.render(scene, cam)
    this.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)
    if (this.first) { this.prev.copy(this.vp); this.first = false }
    u.t.value = this.scene.texture; u.d.value = this.scene.depthTexture
    u.inv.value.copy(this.vp).invert(); u.prev.value.copy(this.prev)
    u.k.value = Math.min(1, 0.55 * (1 / 60) / Math.max(o.dt, 1 / 240)); u.near.value = cam.near; u.far.value = cam.far; u.focus.value = o.focus
    this.pass(this.mBlur, this.blur); this.prev.copy(this.vp)
    const s = SUN.clone().multiplyScalar(1000).add(cam.position).project(cam), g = this.mRays.uniforms
    const front = SUN.dot(cam.getWorldDirection(new THREE.Vector3()))
    g.t.value = this.scene.texture; g.d.value = this.scene.depthTexture; g.sun.value.set(s.x * 0.5 + 0.5, s.y * 0.5 + 0.5)
    g.on.value = THREE.MathUtils.smoothstep(front, 0.35, 0.75) * (1 - o.storm)
    if (!this.useRays) g.on.value = 0
    this.pass(this.mRays, this.rays)
    let src = this.blur
    this.mips.forEach((m, i) => { const d = this.mDown.uniforms; d.t.value = src.texture; d.px.value.set(1 / src.width, 1 / src.height); d.first.value = i ? 0 : 1; this.pass(this.mDown, m); src = m })
    const ac = r.autoClear; r.autoClear = false
    for (let i = this.mips.length - 1; i > 0; i--) { const d = this.mUp.uniforms; d.t.value = this.mips[i].texture; d.px.value.set(1 / this.mips[i].width, 1 / this.mips[i].height); this.pass(this.mUp, this.mips[i - 1]) }
    r.autoClear = ac
    const f = this.mOut.uniforms
    f.t.value = this.blur.texture; f.b.value = this.mips[0].texture; f.g.value = this.rays.texture
    f.time.value = o.time; f.speed.value = o.speed; f.flash.value = o.flash || 0; f.hurt.value = o.hurt || 0; f.calm.value = o.calm || 0
    this.pass(this.mOut, null)
  }
}
