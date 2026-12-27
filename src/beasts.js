import * as THREE from 'three'
import { height, sheltered } from './terrain.js'
import { solidMaterial } from './solid.js'
import { CAST_FAR } from './shadows.js'

// Company on the ground: hoppers that scatter from under your board, a few foxes that race you for a while,
// and herds of very tall walkers crossing the dunes far off. Models come from tools/beasts.py.
const R = (a, b) => a + Math.random() * (b - a), { clamp, damp, lerp } = THREE.MathUtils, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))
const COUNT = { fox: 4, hopper: 14, strider: 7 }
// Legs: 1, 2 in front, 3, 4 behind (left, right). Knee first, then hip, each about its own axis.
const RIG = (o) => /* glsl */ `
  float id = aL.x, fr = step(id,2.5); vec2 H = fr>0.5 ? vec2(${o.hip[0].map((v) => v.toFixed(3))}) : vec2(${o.hip[1].map((v) => v.toFixed(3))}), K = fr>0.5 ? vec2(${o.knee[0].map((v) => v.toFixed(3))}) : vec2(${o.knee[1].map((v) => v.toFixed(3))});
  float odd = mod(id,2.0), ph = aI.x, run = aI.z;
  // walk: one leg after the other. run: front pair, then back pair
  float o = mix(odd*3.1416+(1.0-fr)*1.5708, odd*0.5+(1.0-fr)*3.4, run);
  float on = step(0.5,id), a1 = sin(ph+o)*aI.y*on, a2 = max(cos(ph+o),0.0)*aI.y*1.25*(fr>0.5?1.0:-1.0)*on;
  { float a = a2*aL.z, c = cos(a), s = sin(a); vec2 q = pos.yz-K; pos.yz = K+vec2(q.x*c-q.y*s, q.x*s+q.y*c); nor.yz = vec2(nor.y*c-nor.z*s, nor.y*s+nor.z*c); }
  { float a = -a1*aL.y, c = cos(a), s = sin(a); vec2 q = pos.yz-H; pos.yz = H+vec2(q.x*c-q.y*s, q.x*s+q.y*c); nor.yz = vec2(nor.y*c-nor.z*s, nor.y*s+nor.z*c); }
  float reach = clamp((H.x-position.y)/H.x,0.0,1.0)*aL.y, foot = id<1.5?aG.x:id<2.5?aG.y:id<3.5?aG.z:aG.w; pos.y += foot*reach*on;
  pos.x += sin(uTime*2.1+ph*0.5+position.z*2.0/${o.size.toFixed(1)})*aL.w*0.10*${o.size.toFixed(1)}; pos.y += (sin(ph*1.0+1.0)*aI.y*0.25+sin(uTime*1.7+ph)*0.05)*aL.w*${(o.size * 0.35).toFixed(2)};`

export class Beasts {
  constructor(scene, cas, sh, dust) { Object.assign(this, { scene, cas, sh, dust, on: false, T: 0 }) }
  async load() {
    const b = await (await fetch('/models/beasts.bin')).arrayBuffer(), n = new DataView(b).getUint32(0, true); let o = 4 + n; this.k = {}
    for (const m of JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n)))) {
      const F = new Float32Array(b, o, m.n * 13); o += m.n * 52; const I = new Uint32Array(b, o, m.t); o += m.t * 4
      const p = new Float32Array(m.n * 3), nn = new Float32Array(m.n * 3), c = new Float32Array(m.n * 4), l = new Float32Array(m.n * 4); for (let i = 0; i < m.n; i++) { for (let q = 0; q < 3; q++) { p[i * 3 + q] = F[i * 13 + q]; nn[i * 3 + q] = F[i * 13 + 3 + q]; c[i * 4 + q] = F[i * 13 + 6 + q] } c[i * 4 + 3] = 9; for (let q = 0; q < 4; q++) l[i * 4 + q] = F[i * 13 + 9 + q] }
      const g = new THREE.BufferGeometry(), N = COUNT[m.name]; g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nn, 3)); g.setAttribute('aC', new THREE.BufferAttribute(c, 4)); g.setAttribute('aL', new THREE.BufferAttribute(l, 4)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(m.n * 2), 2)); g.setIndex(new THREE.BufferAttribute(I, 1))
      const aI = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3), aG = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4); g.setAttribute('aI', aI); g.setAttribute('aG', aG); const size = m.name === 'strider' ? 5 : m.name === 'fox' ? 0.6 : 0.3
      const M = new THREE.InstancedMesh(g, solidMaterial(this.cas, this.sh, { paint: true, rest: size > 1 ? 1 : 2.4, decl: 'attribute vec4 aL, aG; attribute vec3 aI;\n', vertex: RIG({ ...m, size }) }), N); M.frustumCulled = false; M.count = 0; M.layers.enable(CAST_FAR); this.scene.add(M)
      this.k[m.name] = { M, aI, aG, hip: m.hip, s: m.scale, list: Array.from({ length: N }, (_, i) => ({ p: new THREE.Vector3(0, -999, 0), yaw: 0, ph: R(0, 6), amp: 0, run: 1, v: 0, s: m.scale * R(0.88, 1.12), i, on: false })) }
    }
    this.reset()
  }
  reset() { this.wait = { hopper: 3, fox: 9, strider: 0 }; this.pack = null; if (this.k) for (const k of Object.values(this.k)) for (const b of k.list) b.on = false }
  free(x, d) { return sheltered(x, d) < 0.03 }
  // solids(x, d, r): what stands near a place
  update(dt, P, V, solids) {
    if (!this.k) return; this.T += dt; const d = -P.z, sp = V.length(), { hopper, fox, strider } = this.k
    // --- hoppers sit in a loose circle and all leave at once
    const H = hopper.list; if (!H.some((b) => b.on) && (this.wait.hopper -= dt) < 0) { const D = d + R(90, 140), X = P.x + R(-14, 14); if (this.free(X, D)) { this.gone = false; for (const b of H) { const x = X + R(-9, 9), e = D + R(-9, 9); if (solids(x, e, 1.5)) continue; Object.assign(b, { on: true, yaw: R(-3, 3), hop: 0, late: R(0, 0.35), dir: 0, v: 0, amp: 0 }); b.p.set(x, height(x, e), -e) } } else this.wait.hopper = 1 }
    const near = H.some((b) => b.on && Math.hypot(b.p.x - P.x, b.p.z - P.z) < 10 + sp * 0.75); if (near) this.gone = true
    for (const b of H) if (b.on) {
      if (b.p.z > P.z + 45 || Math.abs(b.p.x - P.x) > 90) { b.on = false; this.wait.hopper = R(5, 12); continue }
      if (this.gone && (b.late -= dt) < 0) { // long flat leaps, away from your line
        if (!b.dir) { b.dir = b.p.x > P.x ? 1 : -1; b.pace = R(7.5, 10.5); b.beat = R(0.42, 0.55) }
        b.want = Math.PI - b.dir * R(0.9, 1.0) + Math.sin(this.T * 2.2 + b.i * 2) * 0.35; b.yaw += wrap(b.want - b.yaw) * Math.min(1, dt * 9); const old = b.hop; b.hop = (b.hop + dt / b.beat) % 1; const air = Math.sin(b.hop * Math.PI), x = b.p.x + Math.sin(b.yaw) * b.pace * dt, z = b.p.z + Math.cos(b.yaw) * b.pace * dt
        b.p.set(x, height(x, -z) + air * 0.85, z); b.amp = 0.95; b.ph = lerp(-0.6, 3.6, b.hop); b.pitch = Math.cos(b.hop * Math.PI) * 0.5; if (b.hop < old && Math.abs(z - P.z) < 60) this.dust.emit(x, b.p.y + 0.05, z, 0, 0.8, 0, 0.5, 0.6, 0.22)
      } else { b.amp = 0; b.pitch = -0.12 + Math.max(0, Math.sin(this.T * 0.9 + b.i * 3)) * -0.35 }
    }
    // --- foxes: they come over a crest, run beside you and peel away
    const F = fox.list; if (!this.pack && (this.wait.fox -= dt) < 0 && sp > 8) { const s = Math.random() < 0.5 ? -1 : 1; if (this.free(P.x, d) && this.free(P.x, d + 160)) this.pack = { t: 0, s, x: P.x + s * 26, d: d + 34, life: R(10, 15) }; else this.wait.fox = 2; if (this.pack) F.forEach((b, i) => { b.on = i < 3 + (Math.random() < 0.5); const x = this.pack.x + s * i * 2.4, e = this.pack.d + i * 2.6; b.p.set(x, height(x, e), -e); b.yaw = Math.PI; b.v = sp }) }
    if (this.pack) {
      const K = this.pack; K.t += dt; const leave = K.t > K.life
      F.forEach((b, i) => {
        if (!b.on) return; const tx = P.x + K.s * ((leave ? 60 : 7.5) + i * 2.2 + Math.sin(K.t * 0.8 + i * 1.7) * 1.3), td = d + (leave ? 24 : 9 - i * 2.8 + Math.sin(K.t * 0.55 + i) * 4)
        const e = -b.p.z, pace = clamp(-V.z + (td - e) * 0.8, 7, 27); b.v = damp(b.v, pace, 2.5, dt); let side = clamp((tx - b.p.x) * 0.10, -0.85, 0.85)
        const c = solids(b.p.x + Math.tan(-side) * -9, e + 9, 1.6) || solids(b.p.x, e + 4, 1.2); if (c) side = (b.p.x > c.x ? 1 : -1) * 0.9
        b.yaw += wrap(Math.PI - side - b.yaw) * Math.min(1, dt * 5); const x = b.p.x + Math.sin(b.yaw) * b.v * dt, z = b.p.z + Math.cos(b.yaw) * b.v * dt; b.ph += dt * (7 + b.v * 0.42); const air = Math.max(Math.sin(b.ph + 1.1), 0); b.p.set(x, height(x, -z) + air * 0.16, z); b.amp = damp(b.amp, 0.85, 5, dt); b.pitch = Math.sin(b.ph) * 0.13
        if (Math.random() < dt * 14) this.dust.emit(x, b.p.y + 0.05, z, Math.sin(b.yaw) * b.v * 0.3, 0.9, Math.cos(b.yaw) * b.v * 0.3, 0.55, 0.7, 0.2)
        if (e < d - 40 || Math.abs(x - P.x) > 85) b.on = false
      })
      if (!F.some((b) => b.on)) { this.pack = null; this.wait.fox = R(16, 32) }
    }
    // --- the tall ones
    const S = strider.list; if (!S.some((b) => b.on) && (this.wait.strider -= dt) < 0) { const D = d + R(210, 300), s = Math.random() < 0.5 ? -1 : 1, X = P.x + s * R(45, 85); if (this.free(X, D)) { const yaw = R(-0.6, 0.6) - s * Math.PI / 2; for (const b of S) { const x = X + (b.i % 3 - 1) * 15 + R(-4, 4), e = D + Math.floor(b.i / 3) * 17 + R(-4, 4); if (solids(x, e, 6)) continue; Object.assign(b, { on: true, yaw: yaw + R(-0.15, 0.15), v: R(1.9, 2.4), g: null }); if (b.i > 4) b.s = strider.s * R(0.5, 0.62); b.p.set(x, height(x, e), -e) } } else this.wait.strider = 2 }
    for (const b of S) if (b.on) {
      if (b.p.z > P.z + 90) { b.on = false; this.wait.strider = R(4, 10); continue }
      const dx = b.p.x - P.x, dz = b.p.z - P.z, q = Math.hypot(dx, dz), shy = q < 46 ? 1 : 0; b.v = damp(b.v, shy ? 9 : 2.1, 1.5, dt); if (shy) b.yaw += wrap(Math.atan2(dx + V.x * -0.4, dz * 0.25) - b.yaw) * Math.min(1, dt * 1.3)
      const stride = b.v / (3.3 * b.s) * 1.6; b.ph += dt * stride; b.amp = damp(b.amp, shy ? 0.50 : 0.34, 2, dt); b.run = 0; const x = b.p.x + Math.sin(b.yaw) * b.v * dt, z = b.p.z + Math.cos(b.yaw) * b.v * dt; if (q < 9) { b.p.x += dx / q * dt * 12 } b.p.x += x - b.p.x; b.p.z = z; b.p.y = damp(b.p.y, height(x, -z), 3, dt); b.pitch = Math.sin(b.ph * 2) * 0.012
      const co = Math.cos(b.yaw), si = Math.sin(b.yaw), G = [[-0.8, 1.4], [0.8, 1.4], [-0.8, -1.6], [0.8, -1.6]].map(([a, c]) => { const X = x + (a * co + c * si) * b.s, Z = z + (-a * si + c * co) * b.s; return (height(X, -Z) - b.p.y) / b.s }); b.g = b.g ? b.g.map((v, i) => damp(v, G[i], 6, dt)) : G
    }
    // --- draw
    const O = (this.O ||= new THREE.Object3D()), N = (this.N ||= new THREE.Vector3()), Q = (this.Q ||= new THREE.Quaternion()), Y = (this.Y ||= new THREE.Vector3(0, 1, 0))
    for (const [name, k] of Object.entries(this.k)) {
      let n = 0; for (const b of k.list) if (b.on) {
        const x = b.p.x, e = -b.p.z; O.position.copy(b.p); O.rotation.set(-(b.pitch || 0), b.yaw, 0, 'YXZ'); if (name !== 'strider') { N.set(height(x - 0.5, e) - height(x + 0.5, e), 1, height(x, e + 0.5) - height(x, e - 0.5)).normalize(); O.quaternion.premultiply(Q.setFromUnitVectors(Y, N)) }
        O.scale.setScalar(b.s); O.updateMatrix(); k.M.setMatrixAt(n, O.matrix); k.aI.setXYZ(n, b.ph, b.amp, name === 'strider' ? 0 : 1); const g = b.g || [0, 0, 0, 0]; k.aG.setXYZW(n, g[0], g[1], g[2], g[3]); n++
      }
      k.M.count = n; k.M.instanceMatrix.needsUpdate = k.aI.needsUpdate = k.aG.needsUpdate = true
    }
  }
}
