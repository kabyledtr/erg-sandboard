import * as THREE from 'three'

// What boards leave in the sand: a pressed, streaked bed as wide as the board sits across its
// path, and the crumbling bank it pushes up, higher on the outside of the turn. Drawn from
// above into a height map around the rider, which the sand then lights and shades.
const LANES = [560, ...Array(11).fill(230)], MAX = LANES.reduce((a, b) => a + b), HALF = 24, FAR = 64, RES = 2048, BANK = 0.46

export class Trail {
  constructor() {
    this.lanes = LANES.map(() => ({ pts: [], len: 0, head: null }))
    this.rt = new THREE.WebGLRenderTarget(RES, RES, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter })
    this.rtF = this.rt.clone() // a second, wider map lies mostly ahead: the other riders are there
    this.uniforms = { uTrail: { value: this.rt.texture }, uTrailC: { value: new THREE.Vector2() }, uTrailF: { value: this.rtF.texture }, uTrailFC: { value: new THREE.Vector2() } }
    this.glsl = /* glsl */ `
      uniform sampler2D uTrail, uTrailF; uniform vec2 uTrailC, uTrailFC;
      vec2 trUv(vec2 p){ return (p-uTrailC)/${(HALF * 2).toFixed(1)}+0.5; }
      float trD(vec2 uv){ return texture2D(uTrail, uv).r; }
      float trFade(vec2 uv){ return smoothstep(0.005,0.22,uv.y)*smoothstep(0.995,0.93,uv.y)*smoothstep(0.005,0.05,uv.x)*smoothstep(0.995,0.95,uv.x); }
      float trF(vec2 uv){ return texture2D(uTrailF, uv).r; }
      vec4 trailFar(vec2 p, float dist){
        vec2 uv = (p-uTrailFC)/${(FAR * 2).toFixed(1)}+0.5; float fade = smoothstep(0.0,0.08,uv.y)*smoothstep(1.0,0.85,uv.y)*smoothstep(0.0,0.06,uv.x)*smoothstep(1.0,0.94,uv.x); if(fade<=0.0) return vec4(0.0);
        float e = max(1.0, dist*0.03)/${RES}.0, w = e*${(FAR * 2).toFixed(1)}; vec2 t = texture2D(uTrailF, uv).rg;
        return vec4(vec2(trF(uv+vec2(e,0.))-trF(uv-vec2(e,0.)), trF(uv+vec2(0.,e))-trF(uv-vec2(0.,e)))/(2.0*w), t.g, t.r)*fade;
      }
      // xy: slope, z: how pressed the sand is, w: height in metres
      vec4 trailAt(vec2 p, float dist){
        vec2 uv = trUv(p); float fade = trFade(uv); vec4 far = fade<1.0 ? trailFar(p, dist) : vec4(0.0); if(fade<=0.0) return far;
        float e = max(1.0, dist*0.10)/${RES}.0, w = e*${(HALF * 2).toFixed(1)};
        vec2 t = texture2D(uTrail, uv).rg;
        vec2 g = vec2(trD(uv+vec2(e,0.))-trD(uv-vec2(e,0.)), trD(uv+vec2(0.,e))-trD(uv-vec2(0.,e)))/(2.0*w);
        return mix(far, vec4(g, t.g, t.r), fade);
      }
      // The bank throws a real shadow into the bed
      float trailSun(vec2 p, float h0, float dist){
        #ifdef LOW
        return 1.0-clamp(-h0*4.0,0.0,0.5);
        #else
        vec2 uv = trUv(p); if(dist>32.0 || trFade(uv)<=0.0) return 1.0;
        vec2 s = vec2(SUN.x,-SUN.z); float l = length(s), rise = SUN.y/l, o = 0.0; s /= l;
        for(int i=1;i<=9;i++){ float r = 0.05*float(i)*(1.0+0.09*float(i)); o = max(o, (trD(trUv(p+s*r))-h0-rise*r)/(0.012+r*0.05)); }
        return mix(1.0, 1.0-0.85*clamp(o,0.0,1.0), smoothstep(32.0,20.0,dist)*trFade(uv));
        #endif
      }`
    const g = new THREE.BufferGeometry(), at = (n) => new THREE.BufferAttribute(new Float32Array(MAX * 2 * n), n).setUsage(THREE.DynamicDrawUsage)
    this.pos = at(3); this.a = at(3); this.b = at(3); g.setAttribute('position', this.pos); g.setAttribute('aA', this.a); g.setAttribute('aB', this.b)
    const idx = []; for (let i = 0; i < MAX - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2) }
    g.setIndex(idx)
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      side: THREE.DoubleSide, depthTest: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `attribute vec3 aA,aB; varying vec3 vA,vB; varying vec2 vP; void main(){ vA=aA; vB=aB; vP=position.xy; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.0); }`,
      fragmentShader: /* glsl */ `varying vec3 vA,vB; varying vec2 vP; // vA: metres across, metres along, on; vB: half width, side, depth
        float hs(vec2 p){ vec3 q=fract(vec3(p.xyx)*0.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
        float ns(vec2 p){ vec2 i=floor(p),f=p-i; f=f*f*(3.-2.*f); return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+1.),f.x),f.y); }
        void main(){
          float s=vA.x, as=abs(s), len=vA.y, sg=s<0.0?-1.0:1.0, out1=clamp(sg*vB.y,-1.0,1.0), outer=0.5+0.5*out1, turn=abs(vB.y);
          float w=vB.x+(ns(vec2(len*1.7,sg*7.0))-0.5)*0.05+(ns(vec2(len*7.0,sg*3.0))-0.5)*0.028;
          float bed=smoothstep(w+0.015,w-0.055,as);
          float fl=-0.62*vB.z*(0.80-0.45*sg*vB.y*min(as/max(vB.x,0.05),1.0));                         // the edge digs in on the inside
          fl+=(ns(vec2(s*30.0,len*0.30))-0.5)*0.016+(ns(vec2(s*85.0,len*0.8))-0.5)*0.007;        // drag marks
          fl+=sin(len*9.0+ns(vec2(len,3.0))*4.0)*0.0035*turn;
          float clump=ns(vP*2.6)*0.45+ns(vP*7.0)*0.35+ns(vP*19.0)*0.20;
          float bw=mix(0.085,0.21,outer*turn), hgt=mix(0.022,0.095,outer*turn)*mix(1.0,0.35,(1.0-outer)*turn)+vB.x*0.05;
          float x=(as-w)/bw, bank=hgt*smoothstep(-0.25,0.30,x)*exp(-max(x-0.30,0.0)*max(x-0.30,0.0)*1.1)*(0.30+1.35*clump);
          float crumb=smoothstep(0.70,0.82,ns(vP*13.0))*0.020*smoothstep(0.3,0.8,x)*exp(-max(x-0.8,0.0)*1.1);
          float on=vA.z*smoothstep(vB.x+${BANK.toFixed(2)},vB.x+${(BANK - 0.16).toFixed(2)},as);
          gl_FragColor=vec4((mix(bank,fl,bed)+crumb*(1.0-bed))*on, on*max(bed,smoothstep(1.6,0.2,x)*0.45), 0.0, on);
        }`
    }))
    this.mesh.frustumCulled = false
    this.scene = new THREE.Scene(); this.scene.add(this.mesh)
    this.cam = new THREE.OrthographicCamera(-HALF, HALF, HALF, -HALF, -10, 10)
  }
  reset() { for (const l of this.lanes) { l.pts.length = 0; l.head = null; l.len = 0 } }
  add(x, d, c, lane = 0) {
    const T = this.lanes[lane], l = T.pts[T.pts.length - 1], gap = l ? Math.hypot(l.x - x, l.d - d) : 0
    const q = { x, d, w: c.w, side: c.side, depth: c.depth, skew: c.skew || 0, k: gap > 6 ? 0 : c.k, len: T.len + gap }; T.head = q
    if (l && gap < (lane ? 0.3 : 0.16)) return
    T.len = q.len; T.pts.push(q); if (T.pts.length > LANES[lane] - 3) T.pts.shift()
  }
  render(renderer, x, d) {
    const P = this.pos.array, A = this.a.array, B = this.b.array; let i = 0
    const put = (c, tx, td, k) => { for (let s = 0; s < 2; s++) { const o = (i * 2 + s) * 3, e = s ? 1 : -1, r = c.w + BANK; P[o] = c.x + (td + tx * c.skew) * r * e; P[o + 1] = c.d + (td * c.skew - tx) * r * e; A[o] = r * e; A[o + 1] = c.len; A[o + 2] = k; B[o] = c.w; B[o + 1] = c.side; B[o + 2] = c.depth } i++ }
    for (const T of [...this.lanes].reverse()) { // yours last, on top
      const p = T.pts, n = p.length; if (n < 2) continue
      let tx = 0, td = 1
      for (let j = 0; j < n; j++) { const a = p[Math.max(j - 2, 0)], b = p[j + 2] || T.head, c = p[j], ux = b.x - a.x, ud = b.d - a.d, l = Math.hypot(ux, ud); if (l > 0.02) { tx = ux / l; td = ud / l } if (!j) put(c, tx, td, 0); put(c, tx, td, c.k * Math.min((T.head.len - c.len) / 0.3, (c.len - p[0].len) / 4, 1)) } // eases out under the board
      put(T.head, tx, td, 0); put(T.head, tx, td, 0)
    }
    this.pos.needsUpdate = this.a.needsUpdate = this.b.needsUpdate = true
    this.mesh.geometry.setDrawRange(0, Math.max(0, (i - 1) * 6))
    const t = (HALF * 2) / RES, cx = Math.round(x / t) * t, cd = Math.round((d - HALF * 0.8) / t) * t // almost all of the map lies behind the board
    this.uniforms.uTrailC.value.set(cx, cd)
    this.cam.position.set(cx, cd, 0); this.cam.updateMatrixWorld()
    renderer.setRenderTarget(this.rt); renderer.setClearColor(0, 0); renderer.clear(); renderer.render(this.scene, this.cam)
    const tf = (FAR * 2) / RES, fx = Math.round(x / tf) * tf, fd = Math.round((d + FAR * 0.62) / tf) * tf, C = this.cam
    this.uniforms.uTrailFC.value.set(fx, fd); C.position.set(fx, fd, 0); C.left = C.bottom = -FAR; C.right = C.top = FAR; C.updateProjectionMatrix(); C.updateMatrixWorld()
    renderer.setRenderTarget(this.rtF); renderer.clear(); renderer.render(this.scene, C); renderer.setRenderTarget(null)
    C.left = C.bottom = -HALF; C.right = C.top = HALF; C.updateProjectionMatrix()
  }
}
