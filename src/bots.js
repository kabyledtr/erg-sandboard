import * as THREE from 'three'
import { Ride } from './physics.js'
import { height } from './terrain.js'
import { ground } from './ground.js'

// Riders played by the game. They use exactly your physics and only four keys: they tap left
// and right, react late, misjudge jumps, show off, wait in the villages and catch up again.
const { clamp } = THREE.MathUtils, R = (a, b) => a + Math.random() * (b - a)
export const COUNT = 12

export class Bots {
  constructor(ctx) { this.ctx = ctx; this.list = []; this.on = false }
  begin(p) {
    this.on = true
    this.list = Array.from({ length: COUNT }, (_, i) => {
      const b = { id: `bot${Math.random()}`, r: new Ride(), inp: { steer: 0, flip: 0, tuck: false, brake: false }, react: R(0.10, 0.26), taps: R(0.10, 0.22), bold: R(0.2, 1), line: R(-14, 14), slot: i < 5 ? R(-8, 35) : R(20, 160), wait: R(0, 0.5) + (i > 1 ? 0.6 : 0), key: 0, hold: 0, shift: 0, stop: 0, stopped: new Set(), trick: 0 }
      b.r.soft = true; b.r.reset(p.x + (i % 2 ? 1 : -1) * (4 + (i % 6) * 5 + R(0, 3))); return b
    })
  }
  end() { this.on = false }
  // Out of sight: come back from behind with speed, or far ahead when the storm is close.
  place(b, P, gap) {
    const r = b.r, back = gap > 70, d = P.d + (back ? -R(24, 34) : R(300, 340)), x = P.pos.x + (Math.random() < 0.5 ? -1 : 1) * R(7, 34); r.reset(0)
    r.pos.set(x, height(x, d), -d); const s = back ? Math.max(P.speed * 1.15, 14) : 13; r.vel.set(0, -s * 0.2, -s); r.yaw = 0; b.id = `bot${Math.random()}`; b.slot = back ? R(10, 60) : R(20, 70); b.stop = b.wait = 0; b.line = R(-14, 14)
  }
  update(dt, P, S) {
    if (!this.on) return
    for (const b of this.list) {
      const r = b.r, k = b.inp, rel = r.d - P.d, sp = r.speed, C = this.ctx
      if (rel < -75 || rel > 380 || Math.abs(r.pos.x - P.pos.x) > 120 || (rel < -S.gap + 6 && S.gap < 180)) { this.place(b, P, S.gap); continue }
      b.shift -= dt; if (b.shift < 0) { b.shift = R(7, 18); b.slot = Math.random() < 0.55 ? R(-10, 45) : R(40, 180); b.line = R(-16, 16) }
      b.wait -= dt; k.brake = b.wait > 0
      // Now and then somebody stops in the square and looks around until you have gone by
      const sq = C.square(r.d, r.pos.x); if (sq && !b.stopped.has(sq.i)) { b.stopped.add(sq.i); if (Math.random() < 0.45 && rel > 5) b.stop = R(5, 12) }
      if (b.stop > 0) { b.stop -= dt; k.brake = true; if (rel < -28) b.stop = 0 }
      if (r.ground || r.rail) {
        b.trick = 0; k.flip = 0
        b.hold -= dt
        if (b.hold <= 0) { // decide, then press a key for a moment, like a person at a keyboard
          let want = C.route(r, b.line, b.bold > 0.35); const dx = r.pos.x - P.pos.x, dz = r.d - P.d; if (dz > -14 && dz < 8 && Math.abs(dx) < 4.5) want = (dx >= 0 ? 1 : -1) * 0.6 // never between you and the camera
          const e = want + Math.sin(S.time * 0.7 + b.line * 3) * 0.10 - r.yaw - r.lean * b.react * 1.4
          b.key = Math.abs(e) < 0.07 ? 0 : Math.sign(e); b.hold = b.key ? clamp(Math.abs(e) * 0.45, 0.06, b.taps) : R(0.04, 0.14)
        }
        if (rel < -1 && rel > -11 && Math.abs(r.pos.x - P.pos.x) < 3) k.brake = true
        k.steer = b.key; const ahead = rel - b.slot
        if (!k.brake && ahead > 45 && sp > 13 && Math.sin(S.time * 0.9 + b.line) > 0.2) k.brake = true
        const lip = (height(r.pos.x, r.d + 5) - height(r.pos.x, r.d + 16)) / 11 // the ground is about to fall away
        if (r.ground) { const load = !k.brake && Math.abs(r.lean) < 0.3; b.tuck = (b.tuck || 0) - dt; if (load && k.tuck && lip > 0.45 && b.bold > 0.35 && r.charge > 0.25) k.tuck = false; else if (b.tuck < 0) { b.tuck = R(0.5, 1.6); k.tuck = load && lip < 0.45 && (ahead < -8 || Math.random() < 0.45) } if (k.brake) k.tuck = false }
        if (ahead < -20 && !k.brake && r.ground) r.vel.multiplyScalar(1 + 0.10 * dt)
      } else {
        if (!b.trick) { const drop = r.pos.y - height(r.pos.x, r.d + 26); b.trick = drop > 9 && Math.random() < 0.35 + b.bold * 0.6 ? 1 + Math.floor(Math.random() * 4) : 5; b.dir = Math.random() < 0.5 ? -1 : 1; b.late = R(-0.5, 0.9); b.turns = drop > 24 && Math.random() < b.bold ? 2 : 1 }
        const T = b.trick, spun = Math.abs(r.spin) > Math.PI * b.turns - 0.9 + b.late * 0.6, flipped = Math.abs(r.flip) > Math.PI * 2 * b.turns - 1.5 + b.late * 0.5
        k.steer = (T === 1 || T === 4) && !spun ? b.dir : 0; k.flip = (T === 2 || T === 4) && !flipped ? b.dir : 0; k.tuck = T === 3 || (T === 1 && spun && r.vel.y > -6)
        k.brake = false
      }
      r.rails = C.rails(); r.wind = P.wind; const n = Math.max(1, Math.ceil(dt / (1 / 70))); for (let i = 0; i < n; i++) r.step(dt / n, k)
      C.bump(r); for (const e of r.events.splice(0)) if ((e.type === 'land' || e.type === 'pop') && Math.abs(rel) < 70) C.puff(e.type === 'land' ? Math.round(4 + e.impact * 2) : 7, 2 + (e.impact || 2) * 0.3, 0.35, r)
    }
  }
  // The same shape as a rider coming over the network
  rows() { return !this.on ? [] : this.list.map((b) => { const r = b.r, a = [r.pos.x, r.pos.y, r.pos.z, r.yaw + r.revert + r.spin + r.skid, r.flip + r.tip, r.lean, clamp(r.crouch + r.sus * 1.5, 0, 1), r.ground || r.rail ? 0 : 1, r.grab]; return { id: b.id, a, b: a, k: 0, dt: 1, v: r.vel } }) }
}
