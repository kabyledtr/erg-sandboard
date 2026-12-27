import * as THREE from 'three'
import { airGLSL, airUniforms } from './atmosphere.js'
import { height } from './terrain.js'

// Three kinds of company: a flock resting on the sand that goes up when you come, a loose flock
// that overtakes you now and then, and a few big birds turning on the warm air far above.
const REST = 18, PASS = 24, SOAR = 5, N = REST + PASS + SOAR, R = (a, b) => a + Math.random() * (b - a), damp = THREE.MathUtils.damp

function shape() { // body, head and tail in one piece, then two wings that bend at the wrist. aW: metres from the shoulder, side
  const p = [], w = [], ix = [], put = (x, y, z, s = 0, e = 0) => { p.push(x, y, z); w.push(s, e); return p.length / 3 - 1 }
  const rings = [[0.36, 0.004, 0.0], [0.31, 0.018, 0.004], [0.25, 0.034, 0.012], [0.19, 0.030, 0.008], [0.10, 0.052, -0.004], [-0.02, 0.056, -0.006], [-0.14, 0.034, 0], [-0.22, 0.016, 0.004]], M = 7
  rings.forEach(([z, r, y], i) => { for (let j = 0; j < M; j++) { const a = (j / M) * 6.2832; put(Math.cos(a) * r, y + Math.sin(a) * r * 0.9, z) } if (i) for (let j = 0; j < M; j++) { const a = (i - 1) * M + j, b = (i - 1) * M + ((j + 1) % M); ix.push(a, b, a + M, b, b + M, a + M) } })
  const t = [put(-0.014, 0.004, -0.2), put(0.014, 0.004, -0.2), put(-0.085, 0.002, -0.38), put(-0.03, 0.006, -0.36), put(0.03, 0.006, -0.36), put(0.085, 0.002, -0.38)]; ix.push(t[0], t[2], t[3], t[0], t[3], t[1], t[1], t[3], t[4], t[1], t[4], t[5])
  const cut = [[0.02, 0.13, -0.10], [0.12, 0.15, -0.10], [0.22, 0.17, -0.085], [0.30, 0.175, -0.07], [0.42, 0.13, -0.075], [0.54, 0.06, -0.10], [0.66, -0.03, -0.14], [0.74, -0.13, -0.16]] // span, leading edge, trailing edge
  for (const e of [-1, 1]) cut.forEach(([s, f, b], i) => { const a = put(e * s, 0.012, f, s, e); put(e * s, 0.026 * (1 - s), f * 0.45 + b * 0.55, s, e); put(e * s, 0, b, s, e); if (i) for (let k = 0; k < 2; k++) ix.push(a - 3 + k, a + k, a - 2 + k, a + k, a + 1 + k, a - 2 + k) })
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('aW', new THREE.Float32BufferAttribute(w, 2)); g.setIndex(ix); return g
}

export class Birds {
  constructor(scene, sound) {
    this.sound = sound; const g = shape(); this.ph = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); g.setAttribute('aF', this.ph)
    this.m = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: airUniforms,
      vertexShader: /* glsl */ `attribute vec2 aW; attribute vec4 aF; varying vec3 vP; varying float vK, vS; // aF: phase, open, stroke, kind
        void main(){ vec3 p = position; vS = aW.x; vK = aF.w;
          if(aW.y!=0.0){ float s=aW.x, l=0.30, a=sin(aF.x)*0.85*aF.z+0.14, b=a*0.35+sin(aF.x-1.0)*0.75*aF.z-0.10, up=max(cos(aF.x),0.0)*aF.z;
            float in1=min(s,l), out1=max(s-l,0.0)*(1.0-0.22*up);                                  // the hand folds a little on the way up
            float x=cos(a)*in1+cos(b)*out1, y=sin(a)*in1+sin(b)*out1; p.z-=out1*up*0.45;
            p = mix(vec3(aW.y*(0.045+s*0.05),0.03-s*0.02,p.z*0.6-s*0.25), vec3(aW.y*x,p.y+y,p.z), aF.y); }
          vec4 w=modelMatrix*instanceMatrix*vec4(p,1.0); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: airGLSL + /* glsl */ `varying vec3 vP; varying float vK, vS; void main(){
          vec3 n=normalize(cross(dFdx(vP),dFdy(vP))), V=normalize(cameraPosition-vP); if(dot(n,V)<0.0) n=-n;
          vec3 alb = mix(mix(vec3(0.17,0.115,0.08),vec3(0.05,0.04,0.04),smoothstep(0.42,0.62,vS)), mix(vec3(0.42,0.36,0.31),vec3(0.06,0.05,0.05),smoothstep(0.40,0.56,vS)), vK);
          float l=dot(n,SUN); vec3 c = alb*(SUNCOL*(4.2*max(l,0.0)+1.3*max(-l,0.0)*step(0.03,vS))+mix(vec3(0.42,0.30,0.22),vec3(0.30,0.38,0.60),n.y*0.5+0.5)*0.9);
          gl_FragColor=vec4(applyAir(c*(1.0-uStorm*0.6),cameraPosition,vP),1.0); }` }), N)
    this.m.frustumCulled = false; scene.add(this.m); this.O = new THREE.Object3D()
    this.b = Array.from({ length: N }, (_, i) => ({ p: new THREE.Vector3(0, -999, 0), v: new THREE.Vector3(), o: new THREE.Vector3(), f: R(0, 6), open: 1, amp: 1, yaw: 0, bank: 0, late: 0, s: i >= REST + PASS ? R(2.6, 3.4) : i >= REST ? R(0.85, 1.1) : R(0.95, 1.15), k: i >= REST && i < REST + PASS ? 1 : 0, r: R(0, 6.28), q: R(0.8, 1.25), slot: new THREE.Vector3(R(-8, 8), R(-2.2, 2.2), R(-9, 9)) }))
    this.rest = this.b.slice(0, REST); this.pass = this.b.slice(REST, REST + PASS); this.soar = this.b.slice(REST + PASS); this.reset()
  }
  reset() { this.t = 99; this.up = true; this.next = 0; this.T = 0; this.F = { on: false, wait: R(3, 6), c: new THREE.Vector3(), v: new THREE.Vector3(), t: 0, side: 1 }; this.C = null }
  // Fly to where the slot is, with real speed limits, and face the way you go
  steer(b, x, y, z, vx, vy, vz, dt, grip) {
    const k = Math.min(1, dt * grip); b.v.x += (vx + (x - b.p.x) * 0.9 - b.v.x) * k; b.v.y += (vy + (y - b.p.y) * 0.9 - b.v.y) * k; b.v.z += (vz + (z - b.p.z) * 0.9 - b.v.z) * k
    b.p.addScaledVector(b.v, dt); this.face(b, dt)
  }
  face(b, dt) { const y = Math.atan2(b.v.x, b.v.z), dy = Math.atan2(Math.sin(y - b.yaw), Math.cos(y - b.yaw)); b.yaw += dy * Math.min(1, dt * 7); b.bank = damp(b.bank, THREE.MathUtils.clamp(-dy * 5, -0.9, 0.9), 3, dt) }
  update(dt, P, V) {
    this.t += dt; this.T += dt; const d = -P.z
    if (this.up && this.t > 14 && d > this.next) { // settle somewhere ahead, near your line
      const D = d + 150 + Math.random() * 60, X = P.x + (Math.random() - 0.5) * 24; this.up = false; this.next = D + 120 + Math.random() * 320
      for (const b of this.rest) { const x = X + (Math.random() - 0.5) * 9, e = D + (Math.random() - 0.5) * 8; b.p.set(x, height(x, e) + 0.10, -e); b.v.set(0, 0, 0); b.f = Math.random() * 6; b.open = 0; b.amp = 1; b.late = Math.random() * 0.45; b.yaw = Math.random() * 6.3; b.bank = 0; b.gone = false }
    }
    const c = this.rest[0].p, gap = Math.hypot(c.x - P.x, c.z - P.z)
    if (!this.up && (gap < 34 || c.z > P.z + 8)) { this.up = true; this.t = 0; if (gap < 60) this.sound.flutter() }
    if (this.up) this.rest.forEach((b, i) => {
      b.late -= dt; if (b.late > 0) return
      const k = Math.min(this.t / 3, 1), side = b.gone ? b.gone : (b.gone = b.p.x > P.x ? 1 : -1); if (!b.open) b.v.set(side * R(3, 7), R(4.5, 7), V.z * 0.45 - R(4, 8))
      b.open = Math.min(b.open + dt * 6, 1); b.v.x += (side * 7 - b.v.x) * dt * 0.5; b.v.y += ((k < 1 ? 5.5 : 1.2) + Math.sin(this.t * 1.3 + i) - b.v.y) * dt; b.p.addScaledVector(b.v, dt); b.amp = k < 1 ? 1 : 0.55 + 0.45 * Math.sin(this.t * 1.1 + i * 2); b.f += dt * (k < 1 ? 27 - k * 9 : 15); this.face(b, dt)
    })
    // The flock that comes by: from behind, over your shoulder, across your line and away
    const F = this.F, ss = THREE.MathUtils.smoothstep, wish = () => [F.p.x + F.side * (9 - 20 * ss(F.t, 4, 12)), F.p.z + 12 - 52 * ss(F.t, 0, 8) - Math.max(F.t - 11, 0) ** 2 * 2]
    if (!F.on && (F.wait -= dt) < 0) { F.on = true; F.t = 0; F.side = Math.random() < 0.5 ? -1 : 1; F.p = P.clone(); const [x, z] = wish(); F.c.set(x, P.y + 8, z); F.v.set(0, 0, V.z); for (const b of this.pass) { b.p.copy(F.c).add(b.slot); b.v.copy(F.v); b.yaw = Math.PI } }
    if (F.on) {
      F.t += dt; F.p.lerp(P, Math.min(1, dt * 4)); const [x, z] = wish(), k = Math.min(1, dt * 1.6), oy = F.c.y
      F.v.x += ((x - F.c.x) * 1.8 - F.v.x) * k; F.v.z += (V.z + (z - F.c.z) * 1.8 - F.v.z) * k; F.c.x += F.v.x * dt; F.c.z += F.v.z * dt
      const floor = Math.max(height(F.c.x, -F.c.z) + 3.2, P.y + 4.5 - 7 * ss(F.t, 1, 8)) + Math.sin(F.t * 0.6) * 1.2; F.c.y += (floor - F.c.y) * Math.min(1, dt * 2.2); F.vy = (F.c.y - oy) / Math.max(dt, 1e-3)
      for (const b of this.pass) { const w = this.T * 0.7 * b.q + b.r, glide = Math.sin(w * 1.7 + b.r) > 0.35; b.amp = damp(b.amp, glide ? 0.06 : 0.9, 5, dt); b.f += dt * (glide ? 5 : 17 * b.q); this.steer(b, F.c.x + b.slot.x + Math.sin(w) * 2.4, F.c.y + b.slot.y + Math.sin(w * 1.3) * 1.1, F.c.z + b.slot.z + Math.cos(w * 0.8) * 2.6, F.v.x, F.vy, F.v.z, dt, 2.6) }
      if (F.t > 17) { F.on = false; F.wait = R(8, 20) }
    }
    if (!this.C || this.C.z > P.z + 60 || Math.abs(this.C.x - P.x) > 260) this.C = new THREE.Vector3(P.x + R(-70, 70), P.y + 6, P.z - R(150, 230))
    this.soar.forEach((b, i) => { // hardly a wing beat, always leaning into the turn
      const w = (i % 2 ? 1 : -1) * (this.T * 0.22 * b.q + b.r), rad = 20 + i * 7; b.p.set(this.C.x + Math.cos(w) * rad, this.C.y + 12 + i * 7 + Math.sin(this.T * 0.2 + i) * 3, this.C.z + Math.sin(w) * rad); b.yaw = i % 2 ? -w : -w + Math.PI; b.bank = i % 2 ? 0.42 : -0.42
      const beat = Math.sin(this.T * 0.5 + b.r) > 0.86; b.amp = damp(b.amp, beat ? 0.6 : 0.03, 3, dt); b.f += dt * 6
    })
    this.b.forEach((b, i) => { const O = this.O; O.position.copy(b.p); O.rotation.set(-THREE.MathUtils.clamp(b.v.y * 0.05, -0.4, 0.4), b.yaw, b.bank, 'YXZ'); O.scale.setScalar(b.k && !F.on ? 0 : b.s); O.updateMatrix(); this.m.setMatrixAt(i, O.matrix); this.ph.setXYZW(i, b.f, b.open, b.amp, b.k) })
    this.m.instanceMatrix.needsUpdate = this.ph.needsUpdate = true
  }
}
