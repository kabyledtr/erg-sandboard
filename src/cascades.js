import * as THREE from 'three'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'
import { terrainGLSL, seedUniform } from './terrain.js'
import { SUN } from './atmosphere.js'

// Nested square maps around the rider: height, then normal + long dune shadows.
const HALF = [48, 220, 1050, 5200]
const RES = 1024

const vert = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`

export class Cascades {
  constructor(renderer) {
    this.renderer = renderer
    renderer.extensions.get('EXT_color_buffer_float')
    const linear = !!renderer.extensions.get('OES_texture_float_linear')
    const f = linear ? THREE.LinearFilter : THREE.NearestFilter
    this.levels = HALF.map((half) => ({
      half, center: new THREE.Vector2(1e9, 1e9),
      hRT: new THREE.WebGLRenderTarget(RES, RES, { type: THREE.FloatType, format: THREE.RedFormat, minFilter: f, magFilter: f, depthBuffer: false }),
      nRT: new THREE.WebGLRenderTarget(RES, RES, { type: THREE.HalfFloatType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, anisotropy: 8, depthBuffer: false })
    }))
    this.uniforms = {
      uCasN: { value: this.levels.map((l) => l.nRT.texture) },
      uCasC: { value: this.levels.map((l) => new THREE.Vector3(0, 0, l.half)) }
    }
    this.hMat = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, vertexShader: vert,
      uniforms: { uSeed: seedUniform, uC: { value: new THREE.Vector3() } },
      fragmentShader: terrainGLSL + /* glsl */ `
        uniform vec3 uC; varying vec2 vUv;
        void main(){ float tx = uC.z*2.0/${RES}.0; gl_FragColor = vec4(terrainH(uC.xy+(vUv*2.0-1.0)*uC.z, 0.05+0.014*tx), 0.0, 0.0, 1.0); }`
    })
    this.nMat = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, vertexShader: vert,
      uniforms: { uH: { value: null }, uC: { value: new THREE.Vector3() } },
      fragmentShader: /* glsl */ `
        uniform highp sampler2D uH; uniform vec3 uC; varying vec2 vUv;
        void main(){
          float px = 1.0/${RES}.0, tx = uC.z*2.0*px;
          float h = texture2D(uH, vUv).r;
          float hx = texture2D(uH, vUv+vec2(px,0.)).r - texture2D(uH, vUv-vec2(px,0.)).r;
          float hd = texture2D(uH, vUv+vec2(0.,px)).r - texture2D(uH, vUv-vec2(0.,px)).r;
          vec3 n = normalize(vec3(-hx, 2.0*tx, hd));
          // March towards the sun. d = -z.
          vec2 dir = normalize(vec2(${SUN.x.toFixed(5)}, ${(-SUN.z).toFixed(5)}));
          float rise = ${(SUN.y / Math.hypot(SUN.x, SUN.z)).toFixed(5)};
          float s = 1.0, t = tx*2.0;
          float reach = uC.z*0.9;
          for(int i=0;i<56;i++){
            vec2 q = vUv + dir*t/(uC.z*2.0);
            if(q.x<0.0||q.y<0.0||q.x>1.0||q.y>1.0||t>reach) break;
            float gap = h + 0.03 + rise*t - texture2D(uH, q).r;
            s = min(s, 0.5 + 0.5*gap/(0.05*t + tx*0.7));
            if(s<=0.0) break;
            t += max(tx*1.5, t*0.075);
          }
          s = clamp(s,0.0,1.0); s = s*s*(3.0-2.0*s);
          gl_FragColor = vec4(n, s);
        }`
    })
    this.quad = new FullScreenQuad(this.hMat)
  }
  invalidate() { this.levels.forEach((l) => l.center.set(1e9, 1e9)) }
  update(x, d) {
    let done = 0
    this.levels.forEach((l, i) => {
      if (Math.max(Math.abs(l.center.x - x), Math.abs(l.center.y - d)) < l.half * 0.14) return
      if (done > 1 && l.center.x < 1e8) return
      done++
      const t = (l.half * 2) / RES
      l.center.set(Math.round(x / t) * t, Math.round(d / t) * t)
      const c = this.uniforms.uCasC.value[i].set(l.center.x, l.center.y, l.half)
      this.hMat.uniforms.uC.value.copy(c); this.nMat.uniforms.uC.value.copy(c)
      this.nMat.uniforms.uH.value = l.hRT.texture
      const r = this.renderer
      this.quad.material = this.hMat; r.setRenderTarget(l.hRT); this.quad.render(r)
      this.quad.material = this.nMat; r.setRenderTarget(l.nRT); this.quad.render(r)
      r.setRenderTarget(null)
    })
  }
}

// Returns normal.xyz + sun visibility. p = (x, d)
export const cascadeGLSL = /* glsl */ `
uniform sampler2D uCasN[4]; uniform vec3 uCasC[4];
vec4 casAt(int i, vec2 p){
  vec2 uv = (p-uCasC[i].xy)/(uCasC[i].z*2.0)+0.5;
  if(i==0) return texture2D(uCasN[0],uv);
  if(i==1) return texture2D(uCasN[1],uv);
  if(i==2) return texture2D(uCasN[2],uv);
  return texture2D(uCasN[3],uv);
}
float casW(int i, vec2 p){
  vec2 q = abs(p-uCasC[i].xy)/uCasC[i].z;
  return 1.0-smoothstep(0.72,0.97,max(q.x,q.y));
}
vec4 ground(vec2 p){
  vec4 c3 = casAt(3,p); vec4 c2 = casAt(2,p); vec4 c1 = casAt(1,p); vec4 c0 = casAt(0,p);
  float w2 = casW(2,p), w1 = casW(1,p), w0 = casW(0,p);
  vec3 n = mix(mix(mix(c3.xyz,c2.xyz,w2),c1.xyz,w1),c0.xyz,w0);
  // Finer maps only know about nearby dunes, so keep the darkest answer.
  float s = mix(c3.w, min(c2.w, mix(1.0,c3.w,0.6)), w2);
  s = mix(s, min(c1.w, mix(c2.w,1.0,0.0)), w1);
  s = mix(s, min(c0.w, c1.w), w0);
  return vec4(normalize(n), s);
}
`
