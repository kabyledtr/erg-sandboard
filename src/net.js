import * as THREE from 'three'
import { Rider, LOOKS } from './rider.js'
import { groundNormal } from './ground.js'
const UP = new THREE.Vector3(0, 1, 0), N = new THREE.Vector3(), Q = new THREE.Quaternion()

// Other people on the same dunes. Two kinds: live riders, and ghosts of finished runs
// that start when you start. Your own best run always works, even with no server.
const HZ = 10, SHOW = 11
const lerpA = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k

export class Others {
  constructor(scene, day, seed) {
    this.scene = scene; this.day = day; this.key = `erg-ghost-${seed}`; this.live = new Map(); this.ghosts = []; this.rec = []; this.pool = []; this.acc = 0; this.n = 0
    const url = import.meta.env.VITE_RELAY || (location.hostname === 'localhost' ? 'ws://localhost:5189' : '')
    if (url) this.connect(`${url}?room=${seed}`)
  }
  connect(url, wait = 1500) {
    let ws; try { ws = new WebSocket(url) } catch { return }
    ws.onopen = () => { this.ws = ws; wait = 1500 }
    ws.onclose = () => { this.ws = null; this.live.clear(); if (wait < 30000) setTimeout(() => this.connect(url, wait * 2), wait) }
    ws.onmessage = (e) => {
      let m; try { m = JSON.parse(e.data) } catch { return }
      if (m.t === 's') { const o = this.live.get(m.id) || { id: m.id, q: [] }; o.q.push({ at: performance.now(), s: m.s }); if (o.q.length > 12) o.q.shift(); this.live.set(m.id, o) }
      if (m.t === 'bye') this.live.delete(m.id)
      if (m.t === 'n') this.n = m.n
      if (m.t === 'ghosts') for (const g of m.g) this.ghosts.push({ id: `g${g.id}`, run: g.run })
    }
  }
  send(o) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(o)) }
  begin() {
    this.rec = []; this.ghosts = []; try { const b = JSON.parse(localStorage.getItem(this.key)); if (b?.run) this.ghosts.push({ id: 'me', run: b.run }) } catch {}
    this.send({ t: 'start' })
  }
  end(score) {
    if (this.rec.length < 40) return; const run = this.rec
    let old = 0; try { old = JSON.parse(localStorage.getItem(this.key))?.score || 0 } catch {}
    if (score > old) try { localStorage.setItem(this.key, JSON.stringify({ score, run })) } catch {}
    this.send({ t: 'run', score, run })
  }
  sample(ride) { const f = (x, k = 100) => Math.round(x * k) / k, r = ride; return [f(r.pos.x), f(r.pos.y), f(r.pos.z), f(r.yaw + r.revert + r.spin + r.skid), f(r.flip), f(r.lean), f(r.crouch), r.down > 0 ? 2 : r.ground || r.rail ? 0 : 1] }
  loadFrom(src) { for (let i = 0; i < SHOW; i++) { const r = new Rider(this.scene, { ghost: true, look: LOOKS[(i + 1) % LOOKS.length] }); r.adopt(src.clone()); r.show = (v) => { r.root.visible = r.scarf.visible = v }; r.show(false); this.pool.push(r) } }
  update(dt, real, ride, playing, t, trail, bots, dust) {
    this.acc += real; if (this.acc > 1 / HZ) { this.acc %= 1 / HZ; const s = this.sample(ride); if (playing) { if (this.rec.length < 2400) this.rec.push(s); this.send({ t: 's', s }) } }
    const L = []
    const now = performance.now() - 180
    for (const o of this.live.values()) { const q = o.q; if (!q.length || now - q[q.length - 1].at > 4000) continue; let i = q.length - 2; while (i > 0 && q[i].at > now) i--; const a = q[Math.max(i, 0)], b = q[Math.max(i, 0) + 1] || a; L.push({ id: `l${o.id}`, a: a.s, b: b.s, k: Math.min(Math.max((now - a.at) / Math.max(b.at - a.at, 1), 0), 1.5), dt: Math.max(b.at - a.at, 1) / 1000 }) }
    if (playing) for (const g of this.ghosts) { const f = t * HZ, i = Math.floor(f); if (i + 1 < g.run.length) L.push({ id: g.id, a: g.run[i], b: g.run[i + 1], k: f - i, dt: 1 / HZ }) }
    L.push(...bots.rows().slice(L.length)) // fewer of them when real people are around
    for (const o of L) o.far = Math.abs(o.a[2] - ride.pos.z) + Math.abs(o.a[0] - ride.pos.x); L.sort((a, b) => a.far - b.far)
    // Everybody keeps the same clothes for as long as they are in sight
    const top = L.filter((o) => o.far < 420).slice(0, SHOW); for (const r of this.pool) { r.o = top.find((o) => o.id === r.who) || null; if (!r.o) r.who = null }
    for (const o of top) if (!this.pool.some((r) => r.o === o)) { const free = this.pool.filter((r) => !r.o), r = free[Math.floor(Math.random() * free.length)]; r.o = o; r.who = o.id; r.cut = true; r.scReady = false }
    this.pool.forEach((r, i) => {
      const o = r.o, on = !!o && o.far < 420 && o.far > 1.2 && !(this.cam && Math.hypot(o.a[0] - this.cam.position.x, o.a[1] + 1 - this.cam.position.y, o.a[2] - this.cam.position.z) < 4.2); if (r.root.visible !== on) { r.cut = true; r.show(on); r.scReady = false } if (!on) return
      const { a, b, k } = o, m = (j) => a[j] + (b[j] - a[j]) * k
      r.root.position.set(m(0), m(1), m(2)); if (a[7] === 0) groundNormal(m(0), -m(2), m(1), N, 0.6); else N.copy(UP); r.nv = r.cut || !r.nv ? N.clone() : r.nv.lerp(N, Math.min(1, dt * 10)).normalize(); r.root.quaternion.setFromUnitVectors(UP, r.nv).multiply(Q.setFromAxisAngle(UP, -lerpA(a[3], b[3], k))); const flip = lerpA(a[4], b[4], k); r.tilt.rotation.set(flip, 0, -m(5) * 1.08); r.tilt.position.set(0, 0.85 - 0.85 * Math.cos(flip), -0.85 * Math.sin(flip))
      const v = o.v || new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).divideScalar(o.dt), sp = v.length()
      if (o.far < 70 && a[7] === 0 && sp > 5) for (let n = dt * (14 + sp * 2 + Math.abs(m(5)) * 160); n > 0; n--) if (Math.random() < n) { const s = -Math.sign(m(5) || 1) * Math.abs(m(5)) * 3, q = Math.random(); dust.emit(m(0) + (q - 0.5) * 0.8, m(1) + 0.08, m(2) + (Math.random() - 0.5) * 0.9, v.x * 0.45 - (v.z / sp) * s, v.y * 0.45 + 0.6 + Math.random() * (1 + Math.abs(s)), v.z * 0.45 + (v.x / sp) * s, 0.2 + q * 0.45, 0.4 + q * 0.6, 0.16, 0) }
      if (o.far < 125) { // they cut the sand too
        const h = Math.atan2(v.x, -v.z), s = sp > 1 ? Math.sin(lerpA(a[3], b[3], k) - h) : 0, up = a[7] !== 0 || r.cut || sp < 0.5; r.cut = false
        trail.add(m(0), -m(2), { w: 0.14 + 0.6 * Math.abs(s), side: -m(5) * 1.3, depth: 0.05 + Math.abs(m(5)) * 0.07, k: up ? 0 : 1 }, i + 1)
      } else r.cut = true
      r.lit.value += (this.sunlit(r.root.position) - r.lit.value) * Math.min(1, dt * 8)
      r.pose({ lean: m(5), crouch: m(6), air: a[7] === 1 ? 1 : 0, grab: a[8] || 0, flail: a[7] === 2 ? 1 : 0, t, dt, speed: v.length() }); r.root.updateMatrixWorld(true); if (o.far < 90) r.updateScarf(dt, v, t + i)
    })
  }
}
