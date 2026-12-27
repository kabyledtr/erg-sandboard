import * as THREE from 'three'
import { height } from './terrain.js'
import { solidMaterial } from './solid.js'
import { mounds } from './sand.js'
import { CAST_FAR } from './shadows.js'
import { wormGeometry, girth, RADIUS } from './worm.js'

// One animal, two sizes. The giant leaps over you, and now and then comes up under your board and
// carries you. The hunter swims under the sand, boils up in front of you and tries to swallow you.
const N = 28, { lerp, clamp, smoothstep, damp } = THREE.MathUtils

class Body {
  constructor(geo, cas, sh, scene, scale, dust, k) {
    this.size = this.scale = scale; this.k = k; this.dust = dust; this.on = false
    this.path = Array.from({ length: N }, () => new THREE.Vector3())
    this.u = { uPath: { value: this.path }, uSwim: { value: 0 }, uScale: { value: scale }, uRoll: { value: 0 }, uJaw: { value: 0 } }
    const mat = solidMaterial(cas, sh, {
      paint: true, rest: true, uniforms: this.u,
      decl: `uniform vec3 uPath[${N}]; uniform float uSwim,uScale,uRoll,uJaw; attribute vec3 aOpen, aOpenN;`,
      // Each slice of the body sits on the path, so it bends through its own leap.
      vertex: /* glsl */ `
        pos = mix(position,aOpen,uJaw); nor = normalize(mix(normal,aOpenN,uJaw)+vec3(0.0,1e-5,0.0));
        pos.xy *= 1.0+0.045*smoothstep(0.3,-0.1,pos.z)*sin(pos.z*26.0-uSwim*2.6)*smoothstep(0.85,0.6,pos.z);
        float f = clamp((pos.z+0.95)/1.9,-0.1,1.12)*${N - 1}.0; int i = int(clamp(floor(f),0.0,${N - 2}.0)); float fr = f-float(i);
        vec3 a = uPath[i], b = uPath[i+1];
        vec3 t0 = normalize(uPath[min(i+1,${N - 1})]-uPath[max(i-1,0)]), t1 = normalize(uPath[min(i+2,${N - 1})]-uPath[i]);
        vec3 T = normalize(mix(t0,t1,clamp(fr,0.0,1.0))), side = normalize(cross(vec3(0.0,1.0,0.0),T)), upv = cross(T,side);
        float cr = cos(uRoll), sr = sin(uRoll); vec3 S2 = side*cr+upv*sr, U2 = upv*cr-side*sr;
        pos = mix(a,b,fr) + (S2*pos.x + U2*pos.y)*uScale;
        nor = S2*nor.x + U2*nor.y + T*nor.z;`
    })
    this.mesh = new THREE.Mesh(geo, mat); this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.layers.enable(CAST_FAR); scene.add(this.mesh)
  }
  resize(s) { this.scale = this.u.uScale.value = s }
  leap(A, B, H, speed) { // A, B = {x, d}
    Object.assign(this, { A, B, H, on: true, t: 0, h: 0, gA: height(A.x, A.d), gB: height(B.x, B.d) })
    let L = 0; const p = this.at(0, new THREE.Vector3()), q = new THREE.Vector3()
    for (let i = 1; i <= 24; i++) { this.at(i / 24, q); L += q.distanceTo(p); p.copy(q) }
    this.L = L; this.dur = L / speed; this.bodyU = (1.9 * this.scale) / L; this.burst = 0; this.u.uRoll.value = 0; this.place(0); this.mesh.visible = true
  }
  at(u, o) { return o.set(lerp(this.A.x, this.B.x, u), lerp(this.gA, this.gB, u) + this.H * 4 * u * (1 - u) - this.scale * 0.05, -lerp(this.A.d, this.B.d, u)) }
  place(h) { for (let i = 0; i < N; i++) this.at(h - (1 - i / (N - 1)) * this.bodyU, this.path[i]) }
  get head() { return this.path[N - 1] }
  step(dt) {
    this.t += dt; const h = this.t / this.dur - 0.02; this.h = h; this.u.uSwim.value += dt * 2.4; this.place(h)
    this.u.uRoll.value = Math.sin(clamp(h, 0, 1) * Math.PI) * 0.22
    const k = this.k
    if (h > -0.02 && h < this.bodyU) this.erupt(this.A, this.gA, k, h < 0.06 ? 2.2 : 0.7)
    if (h > 1 && h < 1 + this.bodyU) this.erupt(this.B, this.gB, k, h < 1.08 ? 2 : 0.7)
    if (h > 0.1 && h < 0.95 && Math.random() < 0.8) { const p = this.path[Math.floor(Math.random() * (N - 3)) + 2]; this.dust.emit(p.x + (Math.random() - 0.5) * 20 * k, p.y - 2 * k, p.z + (Math.random() - 0.5) * 20 * k, 0, -4, 0, (4 + Math.random() * 6) * k, 1.4, 0.18) }
    if (h > 1.05 + this.bodyU) { this.on = false; this.mesh.visible = false; return false }
    return true
  }
  // A crown of sand thrown outwards, plus heavy grains that fall back down.
  erupt(P, g, k, pow) {
    const n = pow > 1 ? (k < 0.6 ? 4 : 7) : k < 0.6 ? (Math.random() < 0.4 ? 1 : 0) : 2 // keep the hunter's jaws readable
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28, r = (5 + Math.random() * 9) * k, out = (6 + Math.random() * 16) * Math.sqrt(k) * pow
      this.dust.emit(P.x + Math.cos(a) * r, g + Math.random() * 2, -P.d + Math.sin(a) * r, Math.cos(a) * out, (8 + Math.random() * 20) * Math.sqrt(k) * pow * 0.7, Math.sin(a) * out, (6 + Math.random() * 13) * Math.sqrt(k), 1.3 + Math.random() * 1.2, 0.4)
      for (let j = 0; j < 3; j++) { const b = Math.random() * 6.28, o = 4 + Math.random() * 14; this.dust.emit(P.x + Math.cos(b) * r, g + 1, -P.d + Math.sin(b) * r, Math.cos(b) * o, 8 + Math.random() * 17, Math.sin(b) * o, 0.08 + Math.random() * 0.3, 1.8, 0.95, 1) }
    }
  }
}

export class Creature {
  constructor(scene, cas, sh, dust) { Object.assign(this, { scene, cas, sh, dust, state: 'none', t: 0, eaten: false }) }
  load() {
    const geo = wormGeometry()
    this.giant = new Body(geo, this.cas, this.sh, this.scene, 95, this.dust, 1.35)
    this.hunter = new Body(geo, this.cas, this.sh, this.scene, 42, this.dust, 0.5)
  }
  get active() { return this.state !== 'none' }
  get cinematic() { return this.state === 'giant' }
  get riding() { return this.state === 'ride' && this.held }
  get maw() { const P = this.hunter.path; return P[N - 2].clone().lerp(P[N - 1], 0.4) }
  stop() { this.held = false; this.state = 'none'; this.eaten = this.up = this.told = false; mounds[0].w = mounds[1].w = 0; for (const b of [this.giant, this.hunter]) if (b) { b.on = false; b.mesh.visible = false } }
  startGiant(p, v) {
    this.giant.resize(95); this.side = p.x > 0 ? 1 : -1; this.state = 'giant'; this.t = 0
    const vd = Math.max(-v.z, 14), d = -p.z + vd * 3.6 + 78, x = p.x + v.x * 2.5
    this.plan = [{ x: x - this.side * 118, d: d + 34 }, { x: x + this.side * 128, d: d - 26 }]
  }
  startHunt(p) { this.state = 'stalk'; this.t = 0; this.side = Math.random() < 0.5 ? 1 : -1; this.told = false }
  // --- the ride: it comes up under you, runs down the dunes with you standing behind its head, and dives when you let go
  startRide(p, v) {
    const G = this.giant; G.resize(66); this.state = 'ride'; this.t = 0; this.held = false; this.told = false; this.off = 0; this.rise = 0; this.yaw = clamp(Math.atan2(v.x, -v.z), -0.6, 0.6); this.turn = 0; this.speed = Math.max(Math.hypot(v.x, v.z), 14); this.seat = 0.27 * 1.9 * G.scale // metres behind the nose
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw); this.hx = p.x + s * this.seat; this.hd = -p.z + c * this.seat; this.trace = []; for (let q = 0; q < 1.9 * G.scale + 30; q += 1.5) this.trace.push([this.hx - s * q, this.hd - c * q]); this.lag = 0; this.smooth = null
  }
  // A place on its back, q metres behind the nose
  along(q, o = {}) { const L = this.trace, u = Math.max((q - this.lag) / 1.5 + 1, 0), i = Math.min(Math.floor(u), L.length - 2), f = Math.min(u - i, 1); if (q < this.lag) { const k = q / (this.lag || 1); o.x = lerp(this.hx, L[0][0], k); o.d = lerp(this.hd, L[0][1], k) } else { const w = Math.min(Math.floor((q - this.lag) / 1.5), L.length - 2), g = (q - this.lag) / 1.5 - w; o.x = lerp(L[w][0], L[w + 1][0], g); o.d = lerp(L[w][1], L[w + 1][1], g) } return o }
  carry(dt, inp, away) { // steer 'inp', keep clear of what stands ahead
    const G = this.giant, len = 1.9 * G.scale, Rr = RADIUS * G.scale, t = this.t, out = this.off > 0; this.rise = out ? Math.max(this.rise - dt * 0.42, -0.6) : Math.min(this.rise + dt / 2.1, 1)
    this.speed = damp(this.speed, out ? 30 : 27 + 7 * smoothstep(t, 2, 9), 0.8, dt); this.turn = damp(this.turn, clamp((this.held ? inp : 0) * 0.42 + away, -0.6, 0.6), 2.2, dt); this.yaw = clamp(this.yaw + this.turn * dt, -0.95, 0.95); if (!inp) this.yaw *= Math.exp(-dt * 0.25)
    const m = this.speed * dt; this.hx += Math.sin(this.yaw) * m; this.hd += Math.cos(this.yaw) * m; this.lag += m; while (this.lag > 1.5) { this.lag -= 1.5; const w = this.lag / (this.lag + 1.5); this.trace.unshift([lerp(this.hx, this.trace[0][0], w), lerp(this.hd, this.trace[0][1], w)]); this.trace.pop() }
    const e = smoothstep(this.rise, 0, 1), P = G.path, o = {}; const Y = []
    for (let i = 0; i < N; i++) {
      const q = (1 - i / (N - 1)) * len; this.along(q, o); const wide = 13, g = (height(o.x, o.d) * 2 + height(o.x, o.d + wide) + height(o.x, o.d - wide) + height(o.x + 6, o.d) + height(o.x - 6, o.d)) / 6
      const head = Math.exp(-((q / 24) ** 2)), arch = Math.sin(q * 0.062 - t * 1.5) * 0.30 * smoothstep(q, 12, 40), sink = smoothstep(q, len * 0.55, len) * 1.5
      const up = Rr * (lerp(-2.9, 0.38, e) + (arch + head * (1.05 + 0.25 * Math.sin(t * 1.9)) - sink) * e) - (out ? head * Rr * 2.6 * smoothstep(this.off, 0, 1.6) : 0); Y.push(g + up); P[i].set(o.x, 0, -o.d)
    }
    for (let k = 0; k < 2; k++) for (let i = 1; i < N - 1; i++) Y[i] = (Y[i - 1] + 2 * Y[i] + Y[i + 1]) / 4
    if (!this.smooth) this.smooth = Y.slice(); for (let i = 0; i < N; i++) { this.smooth[i] = damp(this.smooth[i], Y[i], 7, dt); P[i].y = this.smooth[i] }
    G.on = true; G.mesh.visible = this.rise > -0.55; G.u.uSwim.value += dt * 2.2; G.u.uRoll.value = damp(G.u.uRoll.value, -this.turn * 0.35, 3, dt); G.u.uJaw.value = damp(G.u.uJaw.value, 0.10 + 0.75 * smoothstep(Math.sin(t * 0.8 - 1.4), 0.55, 1) + (out ? 0.3 : 0), 3, dt)
    // sand thrown aside where the body meets the ground, and pouring off its flanks while it comes up
    const near = Math.min(dt * 60, 2), c = Math.cos(this.yaw), s = Math.sin(this.yaw)
    for (let k = 0; k < 7 * near; k++) { const i = Math.floor(Math.random() ** 0.7 * (N - 3)) + 2, q = P[i], sd = Math.random() < 0.5 ? -1 : 1, x = q.x + c * sd * Rr * 1.0, d = -q.z - s * sd * Rr * 1.0, y = height(x, d); if (Math.abs(q.y - y) < Rr * 1.5) this.dust.emit(x, y + 0.5, -d, c * sd * (3 + Math.random() * 6) + s * this.speed * 0.3, 2 + Math.random() * 5, s * sd * 4 - c * this.speed * 0.3, 2.2 + Math.random() * 3.2, 1.0 + Math.random() * 0.8, 0.26) }
    if (this.rise < 0.95 || out) for (let k = 0; k < 6 * near; k++) { const i = Math.floor(Math.random() * (N - 3)) + 2, q = P[i], a = Math.random() * 6.28; this.dust.emit(q.x + Math.cos(a) * Rr, height(q.x, -q.z) + 1, q.z + Math.sin(a) * Rr, Math.cos(a) * 9, 6 + Math.random() * 9, Math.sin(a) * 9, k % 2 ? 0.1 + Math.random() * 0.25 : 2.5 + Math.random() * 3, 1.4, k % 2 ? 0.9 : 0.3, k % 2) }
    this.mound(0, this.hx, this.hd, 15, 3.2 * Math.max(e, 0.35) * (out ? 1 - smoothstep(this.off, 0, 2.5) : 1)); const mid = this.along(this.seat + 6, o); this.mound(1, mid.x, mid.d, 13, (this.held || out ? 1.6 * e : 0) * (out ? 1 - smoothstep(this.off, 0, 2) : 1))
  }
  // Where you stand: the point on top of the back, the way it goes and what is up there
  saddle(o) {
    const G = this.giant, f = (1 - this.seat / (1.9 * G.scale)) * (N - 1), i = Math.floor(f), P = G.path, a = P[i], b = P[i + 1], t = o.dir.copy(P[Math.min(i + 2, N - 1)]).sub(P[Math.max(i - 1, 0)]).normalize(); o.up.set(0, 1, 0).addScaledVector(t, -t.y).normalize()
    return o.pos.lerpVectors(a, b, f - i).addScaledVector(o.up, girth(1 - this.seat / (1.9 * G.scale)) * G.scale * 1.0)
  }
  letGo() { this.held = false; this.off = 1e-3; mounds[1].w = 0 }
  mound(i, x, d, r, h) { mounds[i].set(x, d, r, h) }
  // Returns { drama, event }
  update(dt, p, v, ground = true) {
    if (!this.active) return { drama: 0 }
    this.t += dt; const pd = -p.z, t = this.t; let event = null, drama = 0
    if (this.state === 'giant') {
      const G = this.giant, A = this.plan[0]
      if (t < 1.1) { this.mound(0, A.x, A.d, 30, smoothstep(t, 0, 1.1) * 8); this.boil(A.x, A.d, 24, 2); if (!this.told) { this.told = true; event = 'rumble' } }
      else if (!G.on && !this.up) { G.leap(this.plan[0], this.plan[1], 66, 58); G.u.uJaw.value = 0.12; this.up = true; event = 'call' }
      if (G.on) { mounds[0].w *= Math.exp(-dt * 2.5); drama = Math.sin(Math.PI * clamp(G.h, 0, 1)); if (!G.step(dt)) { this.state = 'none'; mounds[0].w = 0; this.up = this.told = false } }
      return { drama, event }
    }
    if (this.state === 'ride') {
      if (!this.told) { this.told = true; event = 'rumble' } else if (!this.called && this.rise > 0.35) { this.called = true; event = 'call' }
      if (this.off > 0) { this.off += dt; if (this.off > 4.2) { this.state = 'none'; this.called = this.told = false; this.giant.on = this.giant.mesh.visible = false; mounds[0].w = mounds[1].w = 0 } }
      return { drama: this.held ? 0.35 * this.rise : 0, event }
    }
    const H = this.hunter
    if (this.state === 'stalk') {
      const k = smoothstep(t, 0, 3.0), x = p.x + this.side * lerp(64, 13, k) + Math.sin(t * 2.4) * 5, d = pd + lerp(6, 52, k)
      this.mound(1, x, d, 7, 2.3 * smoothstep(t, 0, 0.7)); this.wake(x, d, dt); this.mx = x; this.md = d
      if (!this.told) { this.told = true; event = 'hunt' }
      if (t > 3.0 && (ground || t > 7)) { // never commits while you are in the air and helpless
        this.state = 'lock'; this.t = 0; this.T = { x: p.x + v.x * 1.5, d: pd - v.z * 1.5 } }
    } else if (this.state === 'lock') {
      const k = smoothstep(t, 0, 0.55); this.mound(1, lerp(this.mx, this.T.x, k), lerp(this.md, this.T.d, k), 7 + t * 2, 2.3 + t * 2.4); this.boil(this.T.x, this.T.d, 6 + t * 3, 3)
      if (t > 1.6) { H.leap(this.T, { x: this.T.x - this.side * 20, d: this.T.d - 62 }, 25, 36); H.u.uJaw.value = 1; this.state = 'leap'; this.t = 0; this.eaten = false; this.closed = false; event = 'lunge' }
    } else if (this.state === 'leap') {
      mounds[1].w *= Math.exp(-dt * 4)
      const h = H.head, dist = Math.hypot(h.x - p.x, h.y - p.y - 1.5, h.z - p.z)
      if (H.h > 0.03 && H.h < 0.42 && dist < 4.4 && !this.eaten) { this.eaten = true; this.eatT = 0; event = 'eaten' }
      if (this.eaten) this.eatT += dt
      if (this.eaten ? H.h > 0.17 : H.h > 0.34) H.u.uJaw.value *= Math.exp(-dt * (this.eaten ? 11 : 7))
      if (!this.closed && H.h > 0.36) { this.closed = true; event = event || 'snap'; if (!this.eaten) event = 'dodged' }
      drama = 0.4 * Math.sin(Math.PI * clamp(H.h, 0, 1))
      if (!H.step(dt)) { this.state = 'none'; mounds[1].w = 0; this.told = false }
    }
    return { drama, event }
  }
  wake(x, d) { const g = height(x, d); for (let i = 0; i < 2; i++) this.dust.emit(x + (Math.random() - 0.5) * 7, g + 1.6, -d + (Math.random() - 0.5) * 7, (Math.random() - 0.5) * 7, 2 + Math.random() * 5, 3 + Math.random() * 3, 2 + Math.random() * 2.5, 1.1, 0.32) }
  boil(x, d, r, n) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, q = Math.random() * r, X = x + Math.cos(a) * q, D = d + Math.sin(a) * q; this.dust.emit(X, height(X, D) + 0.6, -D, Math.cos(a) * 3, 3 + Math.random() * 8, -Math.sin(a) * 3, i ? 0.05 + Math.random() * 0.14 : r * 0.35, i ? 0.8 : 1.1, i ? 0.9 : 0.24, i ? 1 : 0) } }
}
