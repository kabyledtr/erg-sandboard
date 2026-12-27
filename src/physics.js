import * as THREE from 'three'
import { height, summit } from './terrain.js'
import { ground, groundNormal, at } from './ground.js'

const G = 13, V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), PI = Math.PI, { clamp } = THREE.MathUtils
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))

export class Ride {
  constructor() { this.pos = V3(); this.vel = V3(); this.n = V3(0, 1, 0); this.nv = V3(0, 1, 0); this.soft = false; this.rails = []; this.wind = 0; this.reset(0) }
  reset(x) {
    const d = summit(x); this.pos.set(x, height(x, d), -d); this.vel.set(0, -1, -8); groundNormal(x, d, this.pos.y, this.n); this.nv.copy(this.n)
    Object.assign(this, { yaw: 0, turn: 0, stun: 0, push: 0, onRamp: false, ground: true, lean: 0, crouch: 0, charge: 0, air: 0, peak: 0, spin: 0, spinV: 0, flip: 0, flipV: 0, down: 0, safe: 0, revert: 0, tip: 0, skid: 0, skidS: 1, slide: 0, grab: 0, grabT: 0, style: 1, impact: 0, wobble: 0, sus: 0, susV: 0, held: false, stick: 0, rail: null, railCool: 0, events: [] })
  }
  get speed() { return this.vel.length() }
  get d() { return -this.pos.z }
  emit(type, o = {}) { this.events.push({ type, ...o }) }
  step(dt, inp) {
    this.impact = 0; this.safe = Math.max(0, this.safe - dt); this.railCool = Math.max(0, this.railCool - dt); this.wobble *= Math.exp(-dt * 2.6)
    // Legs are a damped spring: they swallow landings and rebound
    this.susV += (-this.sus * 190 - this.susV * 17) * dt; this.sus = clamp(this.sus + this.susV * dt, -0.25, 1)
    this.tip *= Math.exp(-dt * 7)
    if (this.down > 0) return
    this.nv.lerp(this.n, Math.min(1, dt * (this.ground ? 13 : 6))).normalize() // the body does not copy every ripple
    if (this.push > 0.01) { const k = this.push * Math.min(1, dt * 2.5); this.push -= k; if (this.speed > 1) this.vel.multiplyScalar(1 + k / this.speed) }
    if (!this.ground) this.skid *= Math.exp(-dt * 5)
    if (this.rail) return this.grind(dt, inp)
    this.crouch += ((inp.tuck ? 1 : this.ground ? 0.25 : 0.5) - this.crouch) * Math.min(1, dt * 9)
    this.ground ? this.glide(dt, inp) : this.fly(dt, inp)
    if (!this.railCool) this.findRail()
  }
  glide(dt, inp) {
    const p = this.pos, v = this.vel, s = clamp(inp.steer + Math.sin(this.d * 0.9) * this.wobble * 0.5, -1, 1), sp = v.length()
    groundNormal(p.x, this.d, p.y, this.n)
    // An edge can only hold so much: the faster you go, the wider the turn, and it takes a moment to roll onto it
    this.turn += (s * Math.min(2.3, 21 / Math.max(sp, 5)) - this.turn) * Math.min(1, dt * (s ? 6 : 8))
    this.yaw = clamp(this.yaw + this.turn * dt, -1.3, 1.3); if (!inp.steer) this.yaw *= Math.exp(-dt * 0.35)
    const f = V3(Math.sin(this.yaw), 0, -Math.cos(this.yaw)); f.addScaledVector(this.n, -f.dot(this.n)).normalize()
    if (this.stun > 0) { this.stun -= dt; v.multiplyScalar(Math.exp(-dt * 2.2)); this.slide = 0 } // knocked back: no edge in the sand yet
    else {
      const vf = v.dot(f), lat = v.clone().addScaledVector(f, -vf); lat.addScaledVector(this.n, -lat.dot(this.n))
      const l0 = lat.length(); lat.multiplyScalar(Math.exp(-dt * (inp.brake ? 1.5 : 5.5))); this.slide = l0
      v.copy(f).multiplyScalar(Math.max(vf, 0) + (l0 - lat.length()) * 0.45).add(lat)
    }
    v.y -= G * dt; v.x += this.wind * dt
    // Going over a crest: as soon as the ground bends away faster than you would fall, you are in the air.
    // Two looks ahead: one says you leave the sand now, the other that it is a real drop and not a ripple.
    const vn = v.dot(this.n), free = (T) => p.y + v.y * T - 0.5 * G * T * T - ground(p.x + v.x * T, this.d - v.z * T, p.y + 2)
    if (vn > 0 && sp > 5 && free(0.16) > 0.03 && free(0.45) > 0.4) { this.takeoff(); p.addScaledVector(v, dt); return }
    // A peak, and the slope plunges behind it: you keep going the way you were heading and drop onto the face below.
    this.stick = Math.max(0, this.stick - dt)
    if (sp > 9 && !this.stick && !inp.brake && this.stun <= 0) {
      const t = v.clone().addScaledVector(this.n, -vn), off = (T) => p.y + t.y * T - ground(p.x + t.x * T, this.d - t.z * T, p.y + 2), drop = off(0.5)
      if (drop > 0.85 && off(0.14) > 0.05) { v.copy(t).addScaledVector(this.n, 1.3 + Math.min(drop, 2.6) * 0.95 + this.charge * 1.4); this.takeoff(); p.addScaledVector(v, dt); return }
    }
    v.addScaledVector(this.n, -vn); this.susV += Math.min(Math.max(-vn, 0), 8) * 0.4
    const mu = inp.brake ? 1.1 : inp.tuck ? 0.02 : 0.04, drag = inp.tuck ? 0.0066 : 0.0092
    v.setLength(Math.max(v.length() - (mu * G * this.n.y + drag * sp * sp) * dt, 0.01))
    if (sp < 9 && !inp.brake && this.stun <= 0) v.addScaledVector(f, ((9 - sp) * 1.0 + 2) * dt) // push yourself out of a trough
    this.lean += (clamp(Math.atan(this.turn * sp / G) * 0.95, -0.95, 0.95) - this.lean) * Math.min(1, dt * 9)
    // The tail drifts out in a turn; braking throws the whole board across the slope
    if (s) this.skidS = Math.sign(s); const drift = inp.brake ? this.skidS * 1.35 : s * (0.12 + Math.min(sp, 34) * 0.009)
    this.skid += (drift - this.skid) * Math.min(1, dt * (inp.brake ? 7 : 4.5))
    if (inp.tuck) this.charge = Math.min(this.charge + dt * 1.6, 1)
    if (this.held && !inp.tuck) { this.pop(3.8 + this.charge * 3.6); this.held = false; p.addScaledVector(v, dt); return }
    this.held = inp.tuck; p.addScaledVector(v, dt)
    const gap = p.y - ground(p.x, this.d, p.y); this.onRamp = !!at.ramp; if (gap > 0.3 && sp > 5) this.takeoff(); else p.y -= gap
    this.revert *= Math.exp(-dt * 6)
  }
  pop(k) { this.vel.addScaledVector(this.n.clone().lerp(V3(0, 1, 0), 0.5).normalize(), k); this.takeoff(); this.susV -= 3.5; this.emit('pop', { k }) }
  fly(dt, inp) {
    const p = this.pos, v = this.vel, s = inp.steer, fl = inp.flip
    this.air += dt; this.wasRamp = this.onRamp; this.onRamp = false; this.turn *= Math.exp(-dt * 4); v.y -= G * dt; v.x += (s * 4.5 + this.wind * 1.4) * dt; v.multiplyScalar(1 - 0.0038 * v.length() * dt)
    this.spinV += (s * 6.6 - this.spinV) * Math.min(1, dt * (s ? 5 : 2.2)); this.spin += this.spinV * dt
    this.flipV += (fl * 6.2 - this.flipV) * Math.min(1, dt * (fl ? 5 : 2.5)); this.flip += this.flipV * dt
    if (inp.tuck && this.grab < 0.1) this.style = s < 0 ? -1 : 1
    this.grab += ((inp.tuck ? 1 : 0) - this.grab) * Math.min(1, dt * 8); if (this.grab > 0.6) this.grabT += dt
    p.addScaledVector(v, dt)
    const gy = ground(p.x, this.d, p.y - v.y * dt), hgt = p.y - gy, eta = hgt / Math.max(-v.y + v.length() * 0.35, 3); this.peak = Math.max(this.peak, hgt)
    // Landing assist: let go of the keys and the board finds the slope
    if (!fl) { const t = Math.round(this.flip / (2 * PI)) * 2 * PI; if (Math.abs(this.flip - t) < 1.6) { this.flip += (t - this.flip) * Math.min(1, dt * (eta < 0.5 ? 9 : 2)); this.flipV *= Math.exp(-dt * 6) } }
    if (!s) { const t = Math.round(this.spin / PI) * PI; this.spin += (t - this.spin) * Math.min(1, dt * (eta < 0.5 ? 9 : 2.5)) }
    this.lean += (s * 0.35 - this.lean) * Math.min(1, dt * 5)
    const tn = groundNormal(p.x, this.d, p.y, V3()); this.n.lerp(eta < 0.7 ? tn : V3(0, 1, 0.12), Math.min(1, dt * 4)).normalize()
    if (hgt <= 0) this.land(gy, tn); this.held = inp.tuck && !this.ground ? true : inp.tuck
  }
  takeoff() { this.ground = false; this.air = this.peak = this.spin = this.flip = this.spinV = this.flipV = this.charge = this.grabT = 0 }
  // A landing never fails. Whatever angle you come in at, the board finds the slope and you
  // ride on; an untidy one just shows as a wobble while the body catches up.
  land(gy, n) {
    const v = this.vel; this.pos.y = gy; this.ground = true; this.stick = 0.55; this.n.copy(n); this.impact = Math.max(-v.dot(n), 0)
    const flips = Math.round(this.flip / (2 * PI)), half = Math.round(this.spin / PI)
    const fe = this.flip - flips * 2 * PI, se = this.spin - half * PI, sp = v.length()
    v.addScaledVector(n, -v.dot(n)); v.setLength(Math.max(v.length(), sp * 0.74)) // a flat landing costs speed, a steep one does not
    this.grab = this.charge = 0; this.susV += Math.min(this.impact, 16) * 0.85
    this.tip = clamp(fe, -1.2, 1.2); this.wobble = Math.max(this.wobble, clamp(Math.abs(fe) * 0.35 + Math.abs(se) * 0.2, 0, 0.45))
    this.revert = wrap(this.spin); this.yaw = clamp(Math.atan2(v.x, -v.z), -1.2, 1.2)
    this.emit('land', { air: this.air, peak: this.peak, flips: Math.abs(flips), dir: Math.sign(flips), half: Math.abs(half), grab: this.grabT, style: this.style, impact: this.impact })
    this.spin = this.flip = 0
  }
  // Fallen columns
  findRail() {
    const p = this.pos, q = V3()
    for (const r of this.rails) {
      q.copy(p).sub(r.A); const t = q.dot(r.dir); if (t < -0.4 || t > r.len - 1.5) continue
      const side = Math.hypot(q.x - r.dir.x * t, q.z - r.dir.z * t), dy = q.y - r.dir.y * t
      const enter = this.ground ? t < 2.5 && side < 0.8 : side < 1.1 && dy < 0.35 && dy > -0.9 && this.vel.y < 1
      if (!enter || this.vel.dot(r.dir) < 5) continue
      this.impact = this.ground ? 0 : Math.max(-this.vel.y * 0.4, 0); this.susV += this.impact * 0.6
      this.rail = r; this.rt = Math.max(t, 0); this.rs = this.vel.dot(r.dir); this.ground = false; this.rl = 0; this.spinK = this.spin; this.flip = 0; this.revert = wrap(this.spin); this.spin = 0; this.charge = 0; this.emit('rail'); return
    }
  }
  grind(dt, inp) {
    const r = this.rail; this.rs = Math.max(this.rs - G * r.dir.y * dt * 0.7 - 0.3 * dt, 4); this.rt += this.rs * dt; this.rl += this.rs * dt
    this.pos.lerp(V3().copy(r.A).addScaledVector(r.dir, this.rt), Math.min(1, dt * 22)); this.vel.copy(r.dir).multiplyScalar(this.rs)
    this.n.set(0, 1, 0).addScaledVector(r.dir, -r.dir.y).normalize(); this.yaw = Math.atan2(r.dir.x, -r.dir.z)
    this.revert += (inp.steer * PI * 0.5 - this.revert) * Math.min(1, dt * 8); this.lean += (inp.steer * 0.12 - this.lean) * Math.min(1, dt * 6)
    this.crouch += ((inp.tuck ? 1 : 0.5) - this.crouch) * Math.min(1, dt * 9); if (inp.tuck) this.charge = Math.min(this.charge + dt * 1.6, 1)
    const rel = this.held && !inp.tuck; this.held = inp.tuck
    if (rel || this.rt >= r.len) {
      const rv = this.revert, ch = this.charge; this.rail = null; this.railCool = 0.9; this.emit('grind', { len: this.rl, side: Math.abs(rv) > 0.9 })
      this.pos.y += 0.1; this.pop(rel ? 4.4 + ch * 3.4 : 1.6); this.spin = rv; this.revert = 0
    }
  }
  // Something solid. A brush slides you along it, a real hit throws you back, and a hard one takes you off your feet.
  strike(nx, nz, depth) {
    const v = this.vel, vn = v.x * nx + v.z * nz; const out = Math.min(depth, 0.15); this.pos.x += nx * out; this.pos.z += nz * out
    if (vn >= 0) return
    const hit = -vn, tx = v.x - nx * vn, tz = v.z - nz * vn, tl = Math.hypot(tx, tz)
    // Turn towards the way round: where you were already sliding, else downhill
    const dir = tl > 1.5 ? 1 : 0, ax = dir ? tx / tl : (nx >= 0 ? 0.8 : -0.8), az = dir ? tz / tl : -0.6, way = clamp(Math.atan2(ax + nx * 0.35, -(az + nz * 0.35)), -1.25, 1.25)
    if (hit < 2.5) { v.x = tx; v.z = tz; this.yaw += (way - this.yaw) * 0.5; return }
    const keep = 1 - Math.min(hit * 0.05, 0.6), back = Math.min(hit * 0.34 + 0.8, 7)
    v.x = tx * keep + nx * back; v.z = tz * keep + nz * back; v.y = this.ground ? v.y * 0.4 : v.y * 0.7; this.yaw = way; this.turn = 0; this.push = 0
    if (hit > 8.5 && !this.soft && this.safe <= 0) { v.y += 1.5 + hit * 0.1; this.emit('crash', { k: hit }); return }
    this.stun = 0.18 + Math.min(hit, 12) * 0.03; this.wobble = Math.max(this.wobble, Math.min(0.25 + hit * 0.05, 0.9)); this.safe = 0.3; this.susV += 3 + hit * 0.9; this.tip = -Math.min(hit * 0.045, 0.5); this.emit('clip', { k: hit })
  }
  // Coming down on top of a stone or an awning: it throws you off, it never swallows you
  top(nx, nz) {
    const v = this.vel, hit = -v.y; this.pos.y += Math.min(hit, 20) / 60; v.y = Math.max(2.4, hit * 0.3); v.x += nx * 2.2; v.z += nz * 2.2
    if (hit > 13 && !this.soft && this.safe <= 0) this.emit('crash', { k: hit * 0.8 }); else if (hit > 1.5) this.emit('clip', { k: Math.min(hit, 8) })
  }
  // Back on the board after a fall
  recover(x, d, yaw) {
    const p = this.pos; p.set(x, ground(x, d, p.y + 1), -d); groundNormal(x, d, p.y, this.n); this.nv.copy(this.n); this.vel.set(Math.sin(yaw) * 5, 0, -Math.cos(yaw) * 5); this.vel.addScaledVector(this.n, -this.vel.dot(this.n))
    Object.assign(this, { yaw, stick: 0.8, turn: 0, stun: 0, push: 0, ground: true, lean: 0, crouch: 1, charge: 0, air: 0, spin: 0, spinV: 0, flip: 0, flipV: 0, down: 0, safe: 1.2, revert: 0, tip: 0, skid: 0, grab: 0, wobble: 0.25, sus: 0.6, susV: 0, held: false, rail: null, railCool: 0.6 })
  }
  boost(k) { this.push = Math.min(this.push + k, 5) }
}
