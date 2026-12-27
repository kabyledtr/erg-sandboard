import * as THREE from 'three'
import { ground, groundNormal } from './ground.js'
import { STANCE } from './board.js'
const height = (x, d, y) => ground(x, d, y), normalAt = (x, d, o, e, y) => groundNormal(x, d, y, o, e)

// Verlet ragdoll: 13 points, sticks between them, sand underneath. The board stays strapped to the
// feet: its nose and tail are two more points, so it digs in, catches and turns the body over.
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const PTS = { pL: 'LeftUpLeg', pR: 'RightUpLeg', sL: 'LeftArm', sR: 'RightArm', hd: 'HeadTop_End', eL: 'LeftForeArm', eR: 'RightForeArm', hL: 'LeftHand', hR: 'RightHand', kL: 'LeftLeg', kR: 'RightLeg', fL: 'LeftFoot', fR: 'RightFoot' }
const STICKS = ['pL pR', 'sL sR', 'pL sL', 'pR sR', 'pL sR', 'pR sL', 'hd sL', 'hd sR', 'sL eL', 'eL hL', 'sR eR', 'eR hR', 'pL kL', 'kL fL', 'pR kR', 'kR fR'].map((s) => s.split(' '))
// [a, b, shortest]: stops limbs folding through the body
const KEEP = [['hd', 'pL', 0.62], ['hd', 'pR', 0.62], ['kL', 'sL', 0.34], ['kR', 'sR', 0.34], ['fL', 'pL', 0.42], ['fR', 'pR', 0.42], ['hL', 'sL', 0.26], ['hR', 'sR', 0.26], ['kL', 'kR', 0.16]]
const TIP = 0.72, BOARD = [['bN', 'fL', TIP - STANCE], ['bT', 'fR', TIP - STANCE], ['bN', 'fR', TIP + STANCE], ['bT', 'fL', TIP + STANCE], ['fL', 'fR', STANCE * 2], ['bN', 'bT', TIP * 2]]
const RAD = { bN: 0.03, bT: 0.03, fL: 0.09, fR: 0.09, hd: 0.13, pL: 0.13, pR: 0.13, sL: 0.12, sR: 0.12 }

export class Ragdoll {
  constructor(rider) { this.r = rider; this.on = false }
  start(vel, kick) {
    this.on = true; this.hit = 0; this.p = {}; this.len = {}
    const B = this.r.bones, c = V()
    for (const k in PTS) { const p = V().setFromMatrixPosition(B[PTS[k]].o.matrixWorld); this.p[k] = { p, o: p.clone(), r: RAD[k] || 0.07 }; c.add(p) }
    c.multiplyScalar(1 / 13)
    const ax = this.p.fR.p.clone().sub(this.p.fL.p).normalize(), fm = this.p.fL.p.clone().add(this.p.fR.p).multiplyScalar(0.5)
    for (const [k, e] of [['bN', -TIP], ['bT', TIP]]) { const p = fm.clone().addScaledVector(ax, e); this.p[k] = { p, o: p.clone(), r: RAD[k] } }
    for (const [a, b] of STICKS) this.len[a + b] = B[PTS[a]].rp.distanceTo(B[PTS[b]].rp)
    const w = V(-9 - Math.random() * 4, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 6).multiplyScalar(kick)
    for (const k in this.p) { const q = this.p[k], u = V().copy(vel).add(V().copy(q.p).sub(c).cross(w).negate()); q.o.addScaledVector(u, -1 / 120) }
    this.bp = V(); this.bq = new THREE.Quaternion().setFromRotationMatrix(this.r.boardG.matrixWorld); this.strap(1)
  }
  step(dt) {
    this.acc = (this.acc || 0) + dt; this.hit = 0; const h = 1 / 120
    while (this.acc >= h) { this.acc -= h; this.sub(h) }
    this.strap(1 - Math.exp(-dt * 30))
  }
  // The board lies across both feet, its deck facing the knees
  strap(k) {
    const P = this.p, z = V().copy(P.fR.p).sub(P.fL.p).normalize(), m = V().copy(P.fL.p).add(P.fR.p).multiplyScalar(0.5), y = V().copy(P.kL.p).add(P.kR.p).multiplyScalar(0.5).sub(m); y.addScaledVector(z, -y.dot(z)).normalize()
    this.bq.slerp(new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V().crossVectors(y, z), y, z)), k); this.bp.copy(m).addScaledVector(V(0, 1, 0).applyQuaternion(this.bq), -(this.r.bones.LeftFoot.rp.y + 0.03))
  }
  sub(h) {
    const P = this.p
    for (const k in P) { const q = P[k], v = V().copy(q.p).sub(q.o).multiplyScalar(0.9985); q.o.copy(q.p); q.p.add(v); q.p.y -= 11 * h * h }
    for (let it = 0; it < 7; it++) {
      for (const [a, b] of STICKS) this.link(P[a].p, P[b].p, this.len[a + b])
      for (const [a, b, l] of BOARD) this.link(P[a].p, P[b].p, l)
      for (const [a, b, m] of KEEP) if (P[a].p.distanceToSquared(P[b].p) < m * m) this.link(P[a].p, P[b].p, m)
    }
    const cy = this.centre.y // a hand that dips below a floor belongs above it, like the rest of you
    for (const k in P) {
      const q = P[k]; this.solid?.(q); const at = Math.max(q.p.y, cy), g = height(q.p.x, -q.p.z, at) + q.r, dep = g - q.p.y; if (dep <= 0) continue
      const n = normalAt(q.p.x, -q.p.z, V(), 0.6, at), v = V().copy(q.p).sub(q.o), vn = v.dot(n)
      this.hit = Math.max(this.hit, -vn / h); q.p.addScaledVector(n, dep * n.y)
      const t = v.addScaledVector(n, -vn).multiplyScalar(k === 'bN' || k === 'bT' ? 0.955 : 0.974); q.o.copy(q.p).sub(t).addScaledVector(n, vn < 0 ? vn * 0.18 : 0) // sand: grips and barely bounces
    }
  }
  link(a, b, l) { const d = V().copy(b).sub(a), n = d.length() || 1e-5, c = ((n - l) / n) * 0.5; a.addScaledVector(d, c); b.addScaledVector(d, -c) }
  get centre() { return V().copy(this.p.pL.p).add(this.p.pR.p).multiplyScalar(0.5) }
  velocity() { const k = this.p; return V().copy(k.pL.p).sub(k.pL.o).add(V().copy(k.sR.p).sub(k.sR.o)).multiplyScalar(60) }
}
