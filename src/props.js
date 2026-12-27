import * as THREE from 'three'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { height, hash2, sheltered, villageD } from './terrain.js'
import { solidMaterial } from './solid.js'
import { CAST_FAR } from './shadows.js'
import { Villages } from './village.js'
import { Ramps } from './ramps.js'
import { clearSurfaces } from './ground.js'
import { shaped } from './hull.js'
import { blade, hall, crawler, pipe } from './monuments.js'
import { Kit } from './village.js'

const CHUNK = 190, AHEAD = 5, WIDE = 150, SIDES = 3 // cells along the slope and across it
const rnd = (s) => { let i = 0; return () => hash2(i++, s, 9173) }
const n3 = (x, y, z) => Math.sin(x * 1.7 + Math.sin(y * 2.3 + z)) * Math.cos(z * 1.9 + Math.sin(x * 1.3 - y))

function rough(g, amt, f) {
  g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVertices(g, 1e-4)
  const p = g.attributes.position, v = new THREE.Vector3()
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); const k = n3(v.x * f, v.y * f, v.z * f) * amt + n3(v.x * f * 2.9, v.y * f * 2.9, v.z * f * 2.9) * amt * 0.4
    const l = v.length() || 1; p.setXYZ(i, v.x + (v.x / l) * k, v.y + (v.y / l) * k * 0.6, v.z + (v.z / l) * k)
  }
  g.computeVertexNormals(); return g
}
// Desert stone: broken flat along a few planes, then worn into ledges by the wind
function boulder(detail, seed) {
  let g = new THREE.IcosahedronGeometry(1, detail); g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVertices(g, 1e-4)
  const r = rnd(seed), cuts = Array.from({ length: 15 }, () => ({ n: new THREE.Vector3(r() - 0.5, (r() - 0.45) * 0.9, r() - 0.5).normalize(), d: 0.66 + r() * 0.26 })), p = g.attributes.position, v = new THREE.Vector3(), q = new THREE.Vector3()
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize(); let R = 1.08; for (const c of cuts) { const k = v.dot(c.n); if (k > 0.05) { const a = c.d / k, h = Math.max(0.07 - Math.abs(R - a), 0) / 0.07; R = Math.min(R, a) - h * h * 0.0175 } }
    q.copy(v).multiplyScalar(R); const band = q.y * 5.2 + n3(q.x * 1.3 + seed, q.y, q.z * 1.3) * 0.5, u = band - Math.floor(band), ledge = 1 - 0.085 * Math.pow(1 - Math.abs(u * 2 - 1), 0.5) * (0.5 + 0.5 * Math.sin(Math.floor(band) * 2.3 + seed)), f = 1 + n3(q.x * 3.1, q.y * 3.1 + seed, q.z * 3.1) * 0.022 + n3(q.x * 8, q.y * 8, q.z * 8 + seed) * 0.009
    p.setXYZ(i, q.x * ledge * f, q.y * f, q.z * ledge * f)
  }
  g.computeVertexNormals(); return g
}
function rib(q = 40, e = 10) {
  const pts = Array.from({ length: 9 }, (_, i) => { const a = (i / 8) * 1.75 - 0.25; return new THREE.Vector3(-Math.cos(a) * 1.0 + 0.05, Math.sin(a) * 1.12, Math.sin(a * 1.6) * 0.16) })
  const c = new THREE.CatmullRomCurve3(pts), g = new THREE.TubeGeometry(c, q, 0.075, e), p = g.attributes.position, v = new THREE.Vector3()
  for (let i = 0; i < p.count; i++) {
    const t = Math.floor(i / (e + 1)) / q, o = c.getPointAt(Math.min(t, 1)); v.fromBufferAttribute(p, i).sub(o)
    const k = (1 - Math.pow(t, 2.2) * 0.88) * (1 + 0.12 * Math.sin(t * 23)); p.setXYZ(i, o.x + v.x * k, o.y + v.y * k, o.z + v.z * k * 1.5)
  }
  g.computeVertexNormals(); return g
}

export class Props {
  constructor(scene, cas, sh) {
    const stone = solidMaterial(cas, sh), paint = solidMaterial(cas, sh, { paint: true }), metal = solidMaterial(cas, sh, { rust: 1 }), kit = (f, lo) => { const k = new Kit(5); k.lo = lo; f(k); return k.done() }, bone = solidMaterial(cas, sh, { bone: 1 })
    const mk = (g, m, n) => { const i = new THREE.InstancedMesh(g, m, n); i.frustumCulled = false; i.count = 0; i.layers.enable(CAST_FAR); scene.add(i); return i }
    const box = (a, b, c) => { const g = new THREE.BoxGeometry(1, 1, 1, a, b, c); g.translate(0, 0.5, 0); return rough(g, 0.05, 3.4) }
    this.k = {
      rock: mk(boulder(13, 11), stone, 90), rockF: mk(boulder(5, 11), stone, 260), rockB: mk(boulder(13, 29), stone, 90), rockBF: mk(boulder(5, 29), stone, 260),
      peb: mk(boulder(3, 47), stone, 1100), pebF: mk(boulder(1, 47), stone, 1),
      col: mk(pipe(30, 70), metal, 60), colF: mk(pipe(14, 14), metal, 160),
      slab: mk(box(10, 22, 8), stone, 50), slabF: mk(box(4, 8, 3), stone, 120),
      blade: mk(blade(), stone, 60), bladeF: mk(blade(5), stone, 200), hall: mk(kit(hall, false), paint, 3), hallF: mk(kit(hall, true), paint, 14), crawler: mk(kit(crawler, false), paint, 4), crawlerF: mk(kit(crawler, true), paint, 14),
      rib: mk(rib(), bone, 130), ribF: mk(rib(16, 6), bone, 320)
    }
    this.villages = new Villages(scene, cas, sh); this.ramps = new Ramps(scene, cas, sh)
    this.at = null; this.colliders = []; this.rails = []
  }
  reset() { this.at = null }
  update(d, x = 0) {
    const c = Math.floor(d / CHUNK), w = Math.round(x / WIDE)
    if (this.at !== null && c === this.at && Math.abs(x - this.w * WIDE) < WIDE * 0.7) return this.villages.show(x, d) // cells only change once you are well across
    this.at = c; this.w = w; this.colliders = []; this.rails = []; clearSurfaces(); for (const m of Object.values(this.k)) m.count = 0
    const ids = []; for (let i = 0; i < 60; i++) { const v = villageD(i); if (v > (c - 1) * CHUNK - 160 && v < (c + AHEAD) * CHUNK + 160) ids.push(i) }
    this.villages.gather(ids, this); this.people?.settle(this.villages.list)
    for (let i = c - 1; i <= c + AHEAD; i++) for (let j = w - SIDES; j <= w + SIDES; j++) { this.far = i > c + 1 || Math.abs(j - w) > 1; this.cell(i, j) }
    this.ramps.clear(); for (const v of this.villages.list) this.ramps.town(v, this.colliders); for (let i = c - 1; i <= c + AHEAD; i++) for (let j = w - SIDES; j <= w + SIDES; j++) this.ramps.cell(i, j, CHUNK, WIDE, this)
    this.ramps.flush(); for (const m of Object.values(this.k)) m.instanceMatrix.needsUpdate = true; this.villages.show(x, d)
  }
  put(kind, x, d, s, o = {}) {
    const m = this.k[this.far ? kind + 'F' : kind]; if (m.count >= m.instanceMatrix.count) return
    const y = height(x, d) + (o.y || 0), O = new THREE.Object3D()
    O.position.set(x, y, -d); O.rotation.set(o.rx || 0, o.ry || 0, o.rz || 0, 'YXZ'); O.scale.copy(s); O.updateMatrix(); m.setMatrixAt(m.count++, O.matrix)
    if (o.r) this.colliders.push(shaped({ x, d, r: o.r, top: y + (o.h || 3), kind, id: `${kind}${x.toFixed(1)}${d.toFixed(1)}` }, this.k[kind + 'F'].geometry, O.matrix.clone()))
    return O.matrix
  }
  // Something big: solid as the simple model of it. A list of parts, so that nothing invisible fills the gaps.
  solid(kind, x, d, s, o, id) {
    const M = this.put(kind, x, d, s, o); if (!M) return; const g = this.k[kind + 'F'].geometry, m = M.clone()
    const parts = { blade: [null], hall: [null], crawler: [(x, y, z) => z > -24.5 && y > -0.5, (x, y, z) => z < -40] }[kind], c = { x, d, r: kind === 'blade' ? 3.4 : kind === 'hall' ? 48 : 25, top: 1e9, kind }
    parts.forEach((keep, q) => this.colliders.push(shaped({ ...c, id: `${id}_${q}` }, g, m, keep || undefined)))
  }
  // A long pipe, one end buried: ride up it, grind it, launch off it.
  rail(x, d, L, yaw, rise) {
    const m = this.far ? this.k.colF : this.k.col; if (m.count >= m.instanceMatrix.count) return
    const bx = x + Math.sin(yaw) * L, bd = d + Math.cos(yaw) * L, A = new THREE.Vector3(x, height(x, d) + 0.05, -d), B = new THREE.Vector3(bx, Math.max(height(bx, bd) + rise, A.y - L * 0.42), -bd)
    const dir = B.clone().sub(A), len = dir.length(), O = new THREE.Object3D(); dir.normalize()
    O.position.copy(A).y -= 0.95; O.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir); O.scale.set(0.98, len * 1.06, 0.98); O.updateMatrix(); m.setMatrixAt(m.count++, O.matrix)
    this.rails.push({ A, B, len, dir, R: 0.85, id: `rail${d.toFixed(1)}` })
  }
  cell(i, j) {
    if (i < 1) return
    const r = rnd(i * 57 + j * 1013 + 31), d0 = i * CHUNK, x0 = j * WIDE, V = (a, b, c) => new THREE.Vector3(a, b, c), town = (x, d) => sheltered(x, d) > 0.03
    for (let k = 0, n = 4 + Math.floor(r() * 5); k < n; k++) {
      const x = x0 + (r() - 0.5) * WIDE, d = d0 + r() * CHUNK, s = 0.7 + Math.pow(r(), 3) * 4.2, w = 0.92 + r() * 0.16
      const long = 0.75 + r() * 0.6, kind = r() < 0.5 ? 'rock' : 'rockB', tall = 0.5 + r() * 0.55, ry = r() * 6, rz = r() * 0.35; if (town(x, d)) continue
      this.put(kind, x, d, V(s * w, s * tall, s * long), { ry, rz, y: -s * 0.3, r: s * 0.9 * Math.max(long, 1), h: s * 0.7 })
      if (!this.far) { const g = rnd(i * 91 + j * 1709 + k * 37 + 5); for (let q = 0, m = 5 + Math.floor(s * 4); q < m; q++) { // what broke off lies around it, mostly downhill
        const a = g() * 6.28, o = s * (0.95 + g() * g() * 2.2), z = s * (0.03 + Math.pow(g(), 3) * 0.17); this.put('peb', x + Math.cos(a) * o, d + Math.sin(a) * o + s * 0.5, V(z, z * 0.7, z * (0.8 + g() * 0.5)), { ry: a * 3, rz: g(), y: z * 0.15 }) }
      }
    }
    const cx = x0 + (r() - 0.5) * 70; if (town(cx, d0) || town(cx, d0 + CHUNK / 2) || town(cx, d0 + CHUNK)) return // people cleared the ruins away
    if (r() < 0.6) this.rail(x0 + (r() - 0.5) * 120, d0 + 20 + r() * 120, 18 + r() * 16, (r() - 0.5) * 0.3, 2.2 + r() * 2.8)
    if (j && r() < 0.3) return // some room to breathe
    const type = i === 1 && !j ? 0.6 : r()
    if (type < 0.32) {            // a rib cage to ride through
      const n = 11
      for (let k = 0; k < n; k++) {
        const t = k / (n - 1), sz = (9.5 + 6.5 * Math.sin(Math.PI * (0.2 + t * 0.72))), d = d0 + 40 + k * 7.5, bend = Math.sin(t * 2.2) * 7
        for (const s of [1, -1]) {
          if (r() < 0.10) continue
          const M = this.put('rib', cx + bend, d, V(s * sz, sz * (0.92 + r() * 0.12), sz), { y: -1.6, ry: (r() - 0.5) * 0.12, rz: (r() - 0.5) * 0.08 })
          if (M) this.colliders.push(shaped({ x: cx + bend - s * sz * 0.94, d, r: 1.0, top: 1e9, kind: 'rib', id: `rib${i}_${j}_${k}${s}` }, this.k.ribF.geometry, M.clone()))
        }
      }
    } else if (type < 0.57) {     // an avenue of stone blades that lean in over you
      const n = 7, w = 13 + r() * 5
      for (let k = 0; k < n; k++) for (const s of [1, -1]) {
        if (r() < 0.12) continue
        const h = (24 + r() * 7) * (1 - 0.3 * Math.abs(k / (n - 1) - 0.5)), d = d0 + 28 + k * 21, x = cx + s * w + (r() - 0.5) * 1.5
        this.solid('blade', x, d, V(h, h, h), { ry: (s > 0 ? Math.PI : 0) + (r() - 0.5) * 0.12, rz: 0, y: -2 }, `b${i}_${j}_${k}${s}`)
      }
    } else if (type < 0.70) {     // a dead machine, on its side in the sand
      this.solid('crawler', cx + 8, d0 + 95, V(1, 1, 1), { ry: r() * 6.28, rx: (r() - 0.5) * 0.20, rz: (r() - 0.5) * 0.34, y: -3.2 }, `cr${i}_${j}`)
      for (let k = 0; k < 7; k++) { const a = r() * 6.28, q = 30 + r() * 22, z = 0.5 + r() * 0.9; this.put('rock', cx + Math.cos(a) * q, d0 + 95 + Math.sin(a) * q, V(z, z * 0.6, z), { ry: a, y: -z * 0.3, r: z, h: z * 0.4 }) }
    } else if (type < 0.86 && j && (i + j * 2) % 3 === 0) { // a hall
      this.solid('hall', cx, d0 + 95, V(1, 1, 1), { ry: Math.PI / 2 * Math.floor(r() * 4) + 0.3 * (r() - 0.5), y: -8 }, `h${i}_${j}`)
    } else if (type < 0.88) {     // leaning monoliths
      for (let k = 0; k < 6; k++) {
        const h = 9 + r() * 22, x = cx + (r() - 0.5) * 95, d = d0 + 20 + r() * 150
        this.put('slab', x, d, V(2.5 + h * 0.10, h, 1.6 + h * 0.06), { rx: (r() - 0.5) * 0.5, rz: (r() - 0.5) * 0.4, ry: r() * 6, y: -2.5, r: 2 + h * 0.055, h: h * 0.8 })
      }
    }
  }
}
