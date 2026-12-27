import * as THREE from 'three'
import { height, hash2, villageD } from './terrain.js'
import { solidMaterial } from './solid.js'
import { CAST_FAR } from './shadows.js'
import { addPad } from './ground.js'
import { shaped } from './hull.js'

// Villages: mud-brick houses with real doorways, shops, a square with a well, palms and
// lanterns. Every building is put together here from walls, planks, beams and cloth.
export const PLASTER = 0, WOOD = 1, BEAM = 2, CLOTH = 3, LEAF = 4, CLAY = 5, FLAME = 6, INDOORS = 7
const V = (x, y, z) => new THREE.Vector3(x, y, z), PI = Math.PI
const MUD = '#93775f', PALE = '#b39b80', LIME = '#c4ae93', PAINTS = ['#2c2521', '#4a3427', '#6e3a22', '#3a3a38', '#7d5a34'], WOODS = ['#5a4230', '#4c3829', '#66492f'], RUGS = ['#6e2f1e', '#b79f7c', '#2b2624', '#94622f', '#43261f']

export class Kit {
  constructor(seed, taper = 0) { this.p = []; this.n = []; this.c = []; this.seed = seed; this.i = 0; this.taper = taper }
  r() { return hash2(this.i++, this.seed, 4711) }
  pick(a) { return a[Math.floor(this.r() * a.length) % a.length] }
  add(g, color, kind, o = {}) {
    if (this.lo) { g.computeBoundingBox(); const b = g.boundingBox, z = [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z].sort((a, b) => b - a); if (z[1] < 0.3 || (z[0] < 0.95 && kind !== FLAME)) { this.r(); return this } }
    const m = new THREE.Object3D(); m.position.set(o.x || 0, o.y || 0, o.z || 0); m.rotation.set(o.rx || 0, o.ry || 0, o.rz || 0, 'YXZ'); m.updateMatrix()
    const s = (g.index ? g.toNonIndexed() : g).applyMatrix4(o.m ? o.m.clone().multiply(m.matrix) : m.matrix), P = s.attributes.position, N = s.attributes.normal, k = new THREE.Color(color), t = 1 + (this.r() - 0.5) * (o.vary ?? 0.12)
    for (let i = 0; i < P.count; i++) { const y = Math.max(P.getY(i), 0), f = 1 - this.taper * y; this.p.push(P.getX(i) * f, P.getY(i), P.getZ(i) * f); this.n.push(N.getX(i), N.getY(i), N.getZ(i)); this.c.push(k.r * t, k.g * t, k.b * t, kind + Math.min(o.sway ? o.sway(P.getX(i), P.getY(i), P.getZ(i)) : 0, 0.95)) }
    return this
  }
  box(x, y, z, w, h, d, color, kind = PLASTER, o = {}) { return this.add(new THREE.BoxGeometry(w, h, d), color, kind, { x, y, z, ...o }) }
  rod(x, y, z, r, l, color, kind, o = {}) { return this.add(new THREE.CylinderGeometry(r * (o.tip ?? 1), r, l, o.seg || 8), color, kind, { x, y, z, ...o }) }
  done() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('aC', new THREE.Float32BufferAttribute(this.c, 4)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(this.p.length / 3 * 2), 2)); return g }
}
const arch = (S, x, y, w, h) => { const r = w / 2, c = r * 0.62; S.moveTo(x - r, y); S.lineTo(x - r, y + h - c); S.lineTo(x - c, y + h); S.lineTo(x + c, y + h); S.lineTo(x + r, y + h - c); S.lineTo(x + r, y); S.lineTo(x - r, y); return S }

// A wall you can look through: openings are really cut out, and it is half a metre thick.
function wall(k, w, y0, y1, z, holes, color, m) {
  const S = new THREE.Shape(); S.moveTo(-w / 2, y0); S.lineTo(w / 2, y0); S.lineTo(w / 2, y1); S.lineTo(-w / 2, y1); S.lineTo(-w / 2, y0)
  for (const o of holes) S.holes.push(arch(new THREE.Path(), o.x, o.y, o.w, o.h))
  k.add(new THREE.ExtrudeGeometry(S, { depth: 0.45, bevelEnabled: false, curveSegments: k.lo ? 3 : 9 }), color, PLASTER, { z: z - 0.45, m, vary: 0.04 })
}
function trim(k, o, z, color, m, t = 0.13) { // painted band round an opening
  const S = new THREE.Shape(), r = o.w / 2, R = r + t, T = o.y + o.h, c = r * 0.62, C = c + t * 0.42; for (const [i, [x, y]] of [[-R, o.y], [-R, T - c + t * 0.42], [-C, T + t], [C, T + t], [R, T - c + t * 0.42], [R, o.y], [r, o.y], [r, T - c], [c, T], [-c, T], [-r, T - c], [-r, o.y]].entries()) S[i ? 'lineTo' : 'moveTo'](o.x + x, y)
  k.add(new THREE.ExtrudeGeometry(S, { depth: 0.05, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 1, curveSegments: 9 }), color, PLASTER, { z, m, vary: 0.05 })
}
function door(k, o, z, m, open) {
  if (k.lo) { k.box(o.x, o.y + o.h / 2, z - 0.25, o.w + 0.1, o.h, 0.05, k.pick(PAINTS), WOOD, { m }); return }
  const paint = k.r() < 0.62 ? k.pick(PAINTS) : k.pick(WOODS), W = o.w + 0.16, H = o.h + 0.06, two = o.w > 1.25, leaves = two ? [-1, 1] : [-1]
  k.box(o.x, o.y + H / 2, z - 0.95, W + 0.5, H + 0.3, 0.03, '#ff9d4a', INDOORS, { m })
  for (const s of leaves) {
    const lw = two ? W / 2 : W, hinge = V(o.x + s * W / 2, o.y, z - 0.27), L = new THREE.Object3D(); L.position.copy(hinge); L.rotation.y = open && (s < 0 || !two) ? 1.25 : 0; L.updateMatrix()
    const M = m ? m.clone().multiply(L.matrix) : L.matrix, n = Math.round(lw / 0.17), sx = -s
    for (let i = 0; i < n; i++) k.box(sx * (i + 0.5) * lw / n, H / 2, 0, lw / n - 0.012, H, 0.05, paint, WOOD, { m: M, vary: 0.32 })
    for (const y of [0.32, H * 0.5, H - 0.62]) { k.box(sx * lw * 0.48, y, 0.032, lw * 0.92, 0.075, 0.016, '#3a332d', CLAY, { m: M }); for (let i = 0; i < 5; i++) k.add(new THREE.OctahedronGeometry(0.021), '#6b6259', CLAY, { x: sx * lw * (0.12 + i * 0.18), y, z: 0.046, m: M }) }
    k.add(new THREE.TorusGeometry(0.062, 0.012, 6, 14), '#9a8a62', CLAY, { x: sx * lw * 0.84, y: 1.02, z: 0.055, m: M }); k.box(sx * lw * 0.84, 1.09, 0.04, 0.05, 0.09, 0.02, '#4a4038', CLAY, { m: M })
  }
  k.box(o.x, o.y - 0.09, z + 0.12, o.w + 0.5, 0.2, 0.75, PALE, PLASTER, { m }); k.box(o.x, o.y - 0.24, z + 0.5, o.w + 0.8, 0.2, 0.7, PALE, PLASTER, { m })
}
function pane(k, o, z, m) {
  if (k.lo) { k.box(o.x, o.y + o.h / 2, z - 0.3, o.w, o.h, 0.02, '#7a431c', INDOORS, { m }); return }
  k.box(o.x, o.y + o.h / 2, z - 0.42, o.w + 0.2, o.h + 0.2, 0.02, '#ff9440', INDOORS, { m })
  if (k.r() < 0.5) { // carved lattice
    const n = Math.round(o.w / 0.11); for (let i = 0; i <= n; i++) k.box(o.x - o.w / 2 + i * o.w / n, o.y + o.h / 2, z - 0.2, 0.026, o.h, 0.03, '#6a4327', WOOD, { m }); for (let i = 0; i <= Math.round(o.h / 0.11); i++) k.box(o.x, o.y + i * 0.11, z - 0.19, o.w, 0.026, 0.03, '#6a4327', BEAM, { m })
  } else { const c = k.pick(PAINTS); for (const s of [-1, 1]) { const L = new THREE.Object3D(); L.position.set(o.x + s * (o.w / 2 + 0.02), o.y, z + 0.03); L.rotation.y = s * -(0.35 + k.r() * 0.5); L.updateMatrix(); const M = m ? m.clone().multiply(L.matrix) : L.matrix; for (let i = 0; i < 3; i++) k.box(s * (i + 0.5) * o.w / 6, o.h * 0.48, 0, o.w / 6 - 0.01, o.h * 0.96, 0.035, c, WOOD, { m: M, vary: 0.3 }); for (const y of [0.18, o.h - 0.25]) k.box(s * o.w / 4, y, 0.025, o.w / 2, 0.05, 0.02, c, BEAM, { m: M }) } }
  k.box(o.x, o.y - 0.05, z + 0.06, o.w + 0.3, 0.09, 0.3, PALE, PLASTER, { m })
}
function pot(k, x, y, z, s, c = '#a85a34') { const pts = [[0, 0], [0.17, 0], [0.27, 0.14], [0.31, 0.32], [0.24, 0.5], [0.13, 0.6], [0.12, 0.68], [0.18, 0.74], [0.14, 0.74], [0.09, 0.66]].map(([a, b]) => new THREE.Vector2(a * s, b * s)); k.add(new THREE.LatheGeometry(pts, 12), c, CLAY, { x, y, z, rz: (k.r() - 0.5) * 0.12, vary: 0.35 }) }
function basket(k, x, y, z, s, fill) { k.rod(x, y + 0.15 * s, z, 0.24 * s, 0.3 * s, '#a87c48', BEAM, { tip: 1.22, seg: 12 }); k.add(new THREE.ConeGeometry(0.27 * s, 0.26 * s, 12), fill, CLAY, { x, y: y + 0.4 * s, z, vary: 0 }) }
function lantern(k, x, y, z) { k.rod(x, y + 0.2, z, 0.008, 0.2, '#2f2823', CLAY); k.add(new THREE.ConeGeometry(0.11, 0.1, 6), '#3a312a', CLAY, { x, y: y + 0.1, z }); k.rod(x, y - 0.03, z, 0.07, 0.17, '#ffb25a', FLAME, { seg: 6, vary: 0 }); k.rod(x, y - 0.13, z, 0.09, 0.025, '#3a312a', CLAY, { seg: 6 }); for (let i = 0; i < 6; i++) k.box(x + Math.cos(i * 1.047) * 0.078, y - 0.03, z + Math.sin(i * 1.047) * 0.078, 0.012, 0.18, 0.012, '#3a312a', CLAY) }
function sheet(k, w, l, stripes, place, sway) { // striped cloth, stripes along l
  const n = stripes.length * 3; for (let i = 0; i < n; i++) { const g = new THREE.PlaneGeometry(w / n + 0.002, l, 1, 8), P = g.attributes.position; for (let j = 0; j < P.count; j++) { const u = P.getX(j) + (i + 0.5) * w / n - w / 2, v = P.getY(j) / l + 0.5, q = place(u, v); P.setXYZ(j, q.x, q.y, q.z) } g.computeVertexNormals(); k.add(g, stripes[Math.floor(i / 3) % stripes.length], CLOTH, { sway, vary: 0.05 }) }
}
function rug(k, x, y, z, w, l) { const a = k.pick(RUGS), b = k.pick(RUGS), c = k.pick(RUGS); k.box(x, y - l / 2, z, w, l, 0.03, a, CLOTH); k.box(x, y - l / 2, z + 0.004, w * 0.82, l * 0.9, 0.03, b, CLOTH); k.box(x, y - l / 2, z + 0.008, w * 0.66, l * 0.8, 0.03, a, CLOTH); for (let i = 0; i < 3; i++) { k.box(x, y - l * (0.25 + i * 0.25), z + 0.012, w * 0.3, w * 0.3, 0.03, c, CLOTH, { rz: PI / 4 }); k.box(x, y - l * (0.25 + i * 0.25), z + 0.016, w * 0.16, w * 0.16, 0.03, b, CLOTH, { rz: PI / 4 }) } for (let i = 0; i < 9; i++) k.box(x - w / 2 + (i + 0.5) * w / 9, y - l - 0.05, z, 0.02, 0.1, 0.02, '#e8d3a4', CLOTH) }

// A room: four walls, roof, beams, parapet. y0 below ground so it can stand on a slope.
function room(k, w, d, y0, y1, o) {
  const c = o.color, H = y1 - 0.75
  wall(k, w, y0, y1, d / 2, [...(o.doors || []), ...(o.windows || [])], c)
  for (const s of [-1, 1]) { const M = new THREE.Matrix4().makeRotationY(s * PI / 2), hs = o.side && s === o.side ? [{ x: 0.3, y: Math.max(y0, 0) + 1.5, w: 0.6, h: 0.85 }] : []; wall(k, d - 0.9, y0, y1, w / 2, hs, c, M); for (const h of hs) pane(k, h, w / 2, M) }
  k.box(0, (y0 + y1) / 2, -d / 2 + 0.22, w, y1 - y0, 0.45, c); k.box(0, y1 + 0.02, 0, w - 0.5, 0.2, d - 0.5, PALE)
  for (const [x, z, a, b] of [[0, d / 2 - 0.2, w + 0.12, 0.52], [0, -d / 2 + 0.2, w + 0.12, 0.52], [w / 2 - 0.2, 0, 0.52, d + 0.12], [-w / 2 + 0.2, 0, 0.52, d + 0.12]]) k.box(x, y1 + 0.06, z, a, 0.16, b, PALE, PLASTER, { vary: 0.05 })
  for (const x of [-1, 1]) for (const z of [-1, 1]) k.box(x * (w / 2 - 0.2), y1 + 0.3, z * (d / 2 - 0.2), 0.55, 0.45, 0.55, PALE, PLASTER, { vary: 0.05 })
  k.box(0, H + 0.30, d / 2 + 0.05, w + 0.1, 0.62, 0.22, o.color, PLASTER, { vary: 0.05 }); for (let i = 0, n = Math.round(w / 0.42); i < n; i++) k.box((i + 0.5) / n * w - w / 2, H - 0.42, d / 2 + 0.04, 0.11, 0.9, 0.16, PALE, PLASTER, { vary: 0.08 }) // a band of fins under the edge
  for (const h of o.doors || []) { trim(k, h, d / 2, o.trim); door(k, h, d / 2, null, h.open) }
  for (const h of o.windows || []) { if (k.r() < 0.7) trim(k, h, d / 2, o.trim, null, 0.09); pane(k, h, d / 2) }
}
const stairs = (k, x, z0, y1, n, wd) => { for (let i = 0; i < n; i++) { const h = (i + 1) * y1 / n; k.box(x, h / 2 - 1.5, z0 - i * 0.34, wd, h + 3, 0.36, PALE, PLASTER, { vary: 0.05 }) } }
const ladder = (k, x, z, h) => { for (const s of [-0.22, 0.22]) k.rod(x + s, h / 2, z + 0.45, 0.032, h + 0.5, '#9a7048', WOOD, { rx: -0.2 }); for (let i = 1; i < h / 0.32; i++) k.rod(x, i * 0.32, z + 0.45 + (h / 2 - i * 0.32) * 0.2, 0.022, 0.5, '#8a6038', BEAM, { rz: PI / 2 }) }

const HOUSES = [
  (k) => { room(k, 7, 6, -5, 3.9, { color: MUD, trim: LIME, doors: [{ x: -1.2, y: 0.12, w: 1.15, h: 2.15 }], windows: [{ x: 1.7, y: 1.25, w: 0.75, h: 1.0 }], side: 1 }); lantern(k, -0.25, 2.2, 3.35); pot(k, 0.5, 0, 3.5, 1.1); pot(k, 1.0, 0, 3.75, 0.7); ladder(k, 2.9, 2.75, 3.9); rug(k, -2.7, 4.12, 3.08, 0.95, 1.7); return [7, 6, 4.2] },
  (k) => { room(k, 8.5, 7, -5, 4.0, { color: PALE, trim: k.pick(PAINTS), doors: [{ x: 1.3, y: 0.12, w: 1.5, h: 2.5, open: true }], windows: [{ x: -2.4, y: 1.3, w: 0.8, h: 1.05 }, { x: -0.8, y: 1.3, w: 0.8, h: 1.05 }], side: -1 }); const q = new Kit(k.seed + 7, 0.012); q.lo = k.lo; room(q, 4.8, 4.2, 3.0, 6.9, { color: LIME, trim: '#5d4636', crown: true, windows: [{ x: -0.9, y: 4.5, w: 0.7, h: 1.15 }, { x: 0.9, y: 4.5, w: 0.7, h: 1.15 }] }); for (let i = 0; i < q.p.length; i += 3) k.p.push(q.p[i] - 1.7, q.p[i + 1], q.p[i + 2] - 1.2); k.n.push(...q.n); k.c.push(...q.c); stairs(k, 4.85, 2.8, 3.3, 14, 1.15); lantern(k, 2.6, 2.4, 3.8); pot(k, 3.2, 0, 4.0, 1.2, '#8f4c30'); pot(k, 2.0, 3.35, 2.4, 0.8); rug(k, 0.2, 4.25, 3.6, 1.1, 1.9); return [9, 7, 7] },
  (k) => { // shop
    room(k, 7.5, 6, -5, 4.1, { color: '#9c8068', trim: '#57483c', doors: [{ x: 2.3, y: 0.12, w: 1.1, h: 2.15 }], windows: [{ x: -1.1, y: 0.95, w: 2.6, h: 1.75 }], crown: true })
    const st = [k.pick(['#6e3a22', '#2c2521', '#8a6a42']), '#b8a284']; sheet(k, 4.9, 2.7, [st[0], st[1], st[0], st[1], st[0], st[1], st[0]], (u, v) => V(u - 1.1, 2.15 + v * 0.95 - Math.sin(v * PI) * 0.16 - 0.05 * Math.cos(u * 2.5), 5.65 - v * 2.6), (x, y, z) => Math.max(0, (z - 3.1) / 2.6) * 0.14)
    for (const x of [-3.4, 1.2]) k.rod(x, 1.05, 5.55, 0.045, 2.35, '#8a5c38', WOOD)
    k.box(-1.1, 0.72, 4.3, 4.0, 0.08, 1.0, '#8a5c38', BEAM); for (const x of [-2.9, 0.7]) for (const z of [3.95, 4.65]) k.box(x, 0.34, z, 0.09, 0.72, 0.09, '#7a4f30', WOOD)
    ;['#a8431c', '#c9742a', '#5b4a30', '#b5562a', '#3d241c', '#c9a874'].forEach((c, i) => basket(k, -2.75 + i * 0.66, 0.76, 4.2 + (i % 2) * 0.28, 0.95, c)); basket(k, -3.0, 0, 5.2, 1.3, '#8a3f2a'); basket(k, -2.3, 0, 5.3, 1.1, '#d8b060'); pot(k, 0.9, 0, 5.0, 1.0); lantern(k, -1.1, 2.35, 4.2); rug(k, 3.35, 2.9, 3.1, 0.7, 1.9); return [7.5, 6, 4.4] },
  (k) => { // tall house with a wind tower
    room(k, 6.4, 6.4, -5, 7.6, { color: MUD, trim: LIME, doors: [{ x: 0, y: 0.12, w: 1.35, h: 2.4 }], windows: [{ x: -1.9, y: 1.4, w: 0.7, h: 1.0 }, { x: -1.5, y: 4.6, w: 0.75, h: 1.25 }, { x: 0, y: 4.6, w: 0.75, h: 1.25 }, { x: 1.5, y: 4.6, w: 0.75, h: 1.25 }], crown: true, side: 1 })
    k.box(1.4, 9.2, -1.4, 2.3, 4.6, 2.3, '#83695a'); for (let i = 0; i < 5; i++) for (const a of [0, PI / 2]) k.box(1.4 + (a ? 0 : (i - 2) * 0.48), 10.6, -1.4 + (a ? (i - 2) * 0.48 : 0), a ? 2.5 : 0.13, 1.7, a ? 0.13 : 2.5, PALE); k.box(1.4, 11.6, -1.4, 2.8, 0.3, 2.8, PALE)
    
    lantern(k, 1.15, 2.5, 3.55); lantern(k, -1.15, 2.5, 3.55); rug(k, 2.3, 7.3, 3.02, 0.9, 2.4); pot(k, 1.9, 0, 3.7, 1.25); pot(k, 2.5, 0, 3.6, 0.9, '#c07a48'); return [6.4, 6.4, 8] },
  (k) => { room(k, 11, 5.6, -5, 3.7, { color: '#a48a70', trim: '#57483c', doors: [{ x: -3.2, y: 0.12, w: 1.1, h: 2.1 }, { x: 3.1, y: 0.12, w: 1.1, h: 2.1, open: true }], windows: [{ x: -0.9, y: 1.2, w: 0.7, h: 1.0 }, { x: 0.8, y: 1.2, w: 0.7, h: 1.0 }], side: -1 }); k.box(0, 0.24, 3.35, 2.6, 0.5, 0.75, PALE); lantern(k, 4.15, 2.2, 3.15); lantern(k, -2.15, 2.2, 3.15); pot(k, -4.6, 0, 3.3, 1.2); pot(k, -5.0, 0, 3.9, 0.8); for (let i = 0; i < 5; i++) k.box(1.8 + (i % 3) * 0.3, 3.95 + Math.floor(i / 3) * 0.25, -1 + (i % 2) * 0.3, 0.9, 0.22, 0.22, '#96683f', BEAM, { ry: i }); return [11, 5.6, 4] }
]
function pigeonTower(k) {
  const pts = [[2.4, -5], [2.35, 0], [2.0, 3.5], [1.6, 6.5], [1.15, 8.6], [0.5, 9.7], [0.05, 10]].map(([a, b]) => new THREE.Vector2(a, b)); k.add(new THREE.LatheGeometry(pts, 28), PALE, PLASTER)
  for (let r = 0; r < 7; r++) { const y = 3 + r * 0.78, R = 2.05 - (y - 3) * 0.142 - (r > 5 ? 0.12 : 0); k.add(new THREE.TorusGeometry(R + 0.02, 0.05, 5, 28), MUD, PLASTER, { y: y - 0.3, rx: PI / 2 }); for (let i = 0; i < 14; i++) { const a = (i + r * 0.5) / 14 * PI * 2; k.add(new THREE.CircleGeometry(0.13, 10), '#2a1409', CLAY, { x: Math.sin(a) * (R + 0.04), y, z: Math.cos(a) * (R + 0.04), ry: a }); if (i % 2) k.rod(Math.sin(a) * (R + 0.2), y - 0.17, Math.cos(a) * (R + 0.2), 0.025, 0.5, '#7a4f30', BEAM, { rx: PI / 2, ry: a, seg: 5 }) } }
  const o = { x: 0, y: 0.1, w: 1.0, h: 1.8 }; trim(k, o, 2.28, LIME); k.box(0, 0.95, 2.26, 1.0, 1.9, 0.1, '#3a2c24', WOOD)
}
function gate(k) {
  for (const s of [-1, 1]) { k.add(new THREE.CylinderGeometry(1.35, 1.9, 13, 4, 1).rotateY(PI / 4), MUD, PLASTER, { x: s * 7.2, y: 2 }); k.add(new THREE.CylinderGeometry(0.55, 1.35, 11, 4, 1).rotateY(PI / 4), '#83695a', PLASTER, { x: s * 7.2, y: 13.9 }); for (const x of [-0.45, 0.45]) k.box(s * 7.2 + x, 5.6, 1.24, 0.16, 4.6, 0.5, '#1c1512', CLAY, { rx: -0.03 }); lantern(k, s * 5.4, 3.6, 1.25); sheet(k, 1.5, 6.2, ['#5e2a1b', '#5e2a1b', '#b8a284', '#5e2a1b', '#5e2a1b'], (u, v) => V(s * 5.05 + u, 8.0 - v * 4.4, 0.85 + Math.sin(v * 5) * 0.12), (x, y) => Math.min((8 - y) / 4.4, 1) * 0.5) }
  const S = new THREE.Shape(); S.moveTo(-6.2, 5.0); S.lineTo(-6.2, 8.1); S.lineTo(6.2, 8.1); S.lineTo(6.2, 5.0); S.lineTo(4.6, 6.6); S.lineTo(-4.6, 6.6); S.lineTo(-6.2, 5.0)
  k.add(new THREE.ExtrudeGeometry(S, { depth: 1.3, bevelEnabled: false, curveSegments: 22 }), PALE, PLASTER, { z: -0.65 }); for (let i = 0; i < 0; i++) k.add(new THREE.OctahedronGeometry(0.24), i % 2 ? '#7d5a34' : '#3a2f28', CLAY, { x: (i - 7) * 0.8, y: 7.65, z: 0.62 }); lantern(k, 0, 6.6, 0)
}
function well(k) { k.add(new THREE.CylinderGeometry(1.35, 1.5, 2.9, 22, 1, true), PALE, PLASTER, { y: -0.45 }); k.add(new THREE.TorusGeometry(1.3, 0.17, 8, 26), LIME, PLASTER, { y: 1.02, rx: PI / 2 }); k.add(new THREE.CircleGeometry(1.25, 20), '#0d1a1c', CLAY, { y: 0.45, rx: -PI / 2 }); for (const s of [-1, 1]) k.rod(s * 1.35, 1.5, 0, 0.08, 3.2, '#8a5c38', WOOD, { rz: s * 0.05 }); k.rod(0, 2.95, 0, 0.07, 3.0, '#7a4f30', BEAM, { rz: PI / 2 }); k.rod(0, 2.72, 0, 0.17, 0.12, '#96683f', BEAM, { rz: PI / 2, seg: 14 }); k.rod(0.17, 1.95, 0, 0.014, 1.5, '#d0b480', CLOTH); k.rod(0.17, 1.12, 0, 0.13, 0.26, '#7a4f30', WOOD, { tip: 1.25, seg: 12 }); pot(k, 1.9, 0, 0.7, 1.2); pot(k, 2.3, 0, 0.1, 0.9, '#8f4c30'); k.box(-2.3, 0.2, 0, 0.7, 0.55, 2.0, PALE); k.box(-2.3, 0.46, 0, 0.5, 0.05, 1.8, '#1d3b40', CLAY) }
function stall(k) {
  const a = k.pick(PAINTS); for (const x of [-1.5, 1.5]) for (const z of [-1, 1]) k.rod(x, 1.2 + (z < 0 ? 0.15 : 0), z, 0.04, 2.6 + (z < 0 ? 0.3 : 0), '#8a5c38', WOOD)
  sheet(k, 3.6, 2.7, [a, '#b8a284', a, '#b8a284', a], (u, v) => V(u, 2.3 + v * 0.5 + 0.12 * Math.cos(u * 1.9) - Math.sin(v * PI) * 0.1, 1.4 - v * 2.7), (x, y, z) => Math.max(0, z / 1.4) * 0.16)
  k.box(0, 0.78, 0.3, 3.2, 0.07, 1.1, '#96683f', BEAM); k.box(0, 0.36, 0.8, 3.1, 0.75, 0.05, RUGS[2], CLOTH); for (let i = 0; i < 10; i++) basket(k, -1.35 + (i % 5) * 0.67, 0.8, 0.1 + Math.floor(i / 5) * 0.48, 0.82, k.pick(['#a8431c', '#c9742a', '#5b4a30', '#b5562a', '#c9a874', '#4a2f28'])); rug(k, -1.25, 2.55, -1.0, 0.95, 1.8); rug(k, 0, 2.55, -1.0, 0.95, 1.6); rug(k, 1.25, 2.55, -1.0, 0.95, 1.8)
}
// A dew mast: a thin stone needle with a ring of fine nets that comb water out of the night wind
function palm(k) {
  const H = 9.6, pts = [[0.235, -1], [0.23, 0], [0.20, 3], [0.165, 6.5], [0.10, H], [0.02, H + 1.7]].map(([a, b]) => new THREE.Vector2(a, b)); k.add(new THREE.LatheGeometry(pts, k.lo ? 6 : 14), '#7d6652', PLASTER, { vary: 0.08 })
  if (!k.lo) for (const y of [2.2, 4.4, 6.6]) k.rod(0, y, 0, 0.225 - y * 0.008, 0.14, '#4a3a2e', CLAY, { seg: 14 })
  for (let f = 0; f < 5; f++) {
    const az = f * PI * 0.4 + 0.3, dx = Math.cos(az), dz = Math.sin(az), n = k.lo ? 3 : 9, pos = [], P = (t, u) => { const y = H * 0.98 - t * 4.1, o = 0.14 + Math.sin(Math.min(t * 1.08, 1) * PI) * 1.5 * u, q = Math.sin(t * PI) * u * (1 - u) * 1.1; return [dx * o - dz * q, y, dz * o + dx * q] }
    for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) { const a = P(i / n, j / 3), b = P((i + 1) / n, j / 3), c = P((i + 1) / n, (j + 1) / 3), d = P(i / n, (j + 1) / 3); pos.push(...a, ...b, ...c, ...a, ...c, ...d) }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); k.add(g, k.pick(['#a08a6c', '#8a5a38', '#94806a']), CLOTH, { sway: (x, y, z) => Math.min(Math.hypot(x, z) / 1.6, 1) * 0.35, vary: 0.1 })
  }
  k.rod(0, 0.28, 0, 0.42, 0.75, '#6a5545', PLASTER, { seg: 10, tip: 0.72 })
}
// Shade: one long sail stretched over the street, slack in the middle, light coming through it
function line(k) {
  const W = 9, D = 2.7, n = 22, m = 5, hem = ['#7a3a22', '#8a6a48', '#5e4636'][0], P = (u, v) => { const x = (u * 2 - 1) * W, e = Math.abs(u * 2 - 1); return [x, 1.75 * e * e - 0.25 + 0.55 * (v - 0.5) * Math.sin(u * 7) , (v - 0.5) * D * (0.45 + 0.75 * e * e) + (u - 0.5) * 1.6] }, pos = []
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = P(i / n, j / m), b = P((i + 1) / n, j / m), c = P((i + 1) / n, (j + 1) / m), d = P(i / n, (j + 1) / m); pos.push(...a, ...c, ...b, ...a, ...d, ...c) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); k.add(g, hem, CLOTH, { sway: (x) => Math.max(1 - Math.abs(x) / W, 0) * 0.55, vary: 0 })
  for (const s of [-1, 1]) { k.rod(s * W, 1.5 - 2.0, s * 0.8 , 0.07, 5.2, '#4a3a2e', CLAY, { rz: -s * 0.08 }); lantern(k, s * (W - 1.2), 0.75, s * 0.7) }
}
const lowWall = (k) => { k.box(0, -0.6, 0, 0.62, 2.9, 1, MUD); k.box(0, 0.88, 0, 0.78, 0.14, 1, '#6a5545') }

// What is solid in each house: [x, z, width, depth, top]. Roofs are floors: you can land on them and ride off.
const SOLID = [[[0, 0, 7, 6, 4.04]], [[0, 0, 8.5, 7, 4.14], [-1.7, -1.2, 4.8, 4.2, 7.04], [4.85, 2.12, 1.15, 1.72, 1.1], [4.85, -0.27, 1.15, 3.06, 3.3]], [[0, 0, 7.5, 6, 4.24]], [[0, 0, 6.4, 6.4, 7.74], [1.4, -1.4, 2.5, 2.5, 11.75]], [[0, 0, 11, 5.6, 3.84]]]

// Nine streets side by side, right across the slope, joined by one long market square.
const GAP = 46, SIDE = 4, NEAR = 58
export const lane = (d, dc, j = 0) => j * GAP + 5 * Math.sin((d - dc) / 38 + j * 1.7) // the streets wander

export class Villages {
  constructor(scene, cas, sh) {
    const mat = this.mat = solidMaterial(cas, sh, { paint: true })
    const one = (f, n, lo, taper, seed) => { const k = new Kit(seed, taper); k.lo = lo; const size = f(k), i = new THREE.InstancedMesh(k.done(), mat, n); i.frustumCulled = false; i.count = 0; i.layers.enable(CAST_FAR); i.userData.size = size; scene.add(i); return i }
    const mk = (f, n, m, taper = 0, seed = 1) => ({ hi: one(f, n, false, taper, seed), lo: one(f, m, true, taper, seed) })
    this.k = { gate: mk(gate, 8, 16), tower: mk(pigeonTower, 8, 16), well: mk(well, 6, 12), stall: mk(stall, 26, 50), palm: mk(palm, 50, 240), line: mk(line, 20, 1), low: mk(lowWall, 10, 24) }
    HOUSES.forEach((f, i) => { this.k[`h${i}`] = mk((k) => { const z = f(k), out = i === 2 ? 3.1 : 1.75; k.box(0, -2.53, z[1] / 2 + out / 2 - 0.1, z[0] + 0.7, 5, out, MUD); k.box(0, -0.05, z[1] / 2 + out / 2 - 0.1, z[0] + 0.86, 0.1, out + 0.16, PALE, PLASTER, { vary: 0.04 }); for (let j = 0; j < 4; j++) k.box(-z[0] * 0.22, -0.27 - j * 0.22, z[1] / 2 + out + 0.05 + j * 0.32, 2.2, 0.22, 0.34, PALE); z.out = out; return z }, 26, 70, 0.012, 20 + i) })
    this.kept = new Map(); this.list = []; this.spot = null
  }
  // Keep the villages around you; hand their walls, floors and rails to the props.
  gather(ids, props) {
    for (const i of [...this.kept.keys()]) if (!ids.includes(i)) this.kept.delete(i)
    for (const i of ids) if (!this.kept.has(i)) this.kept.set(i, this.build(i))
    this.list = [...this.kept.values()]; this.spot = null
    for (const v of this.list) { props.colliders.push(...v.colliders); props.rails.push(...v.rails); for (const p of v.pads) addPad(...p) }
  }
  // Full detail close to you, the plain version further off, nothing behind you.
  show(x, d) {
    if (this.spot && Math.hypot(x - this.spot[0], d - this.spot[1]) < 9) return; this.spot = [x, d]
    for (const k of Object.values(this.k)) k.hi.count = k.lo.count = 0
    for (const v of this.list) for (const o of v.items) {
      if (o.d < d - 45) continue; const q = Math.hypot(o.x - x, o.d - d), K = this.k[o.kind]; if ((o.kind === 'line' && q > 110) || (o.kind === 'palm' && q > 260) || (q > 60 && Math.abs(o.x - x) > (o.d - d + 60) * 1.7)) continue
      let m = q < NEAR || o.kind === 'line' ? K.hi : K.lo; if (m.count >= m.instanceMatrix.count) m = K.lo; if (m.count < m.instanceMatrix.count) m.setMatrixAt(m.count++, o.m)
    }
    for (const k of Object.values(this.k)) k.hi.instanceMatrix.needsUpdate = k.lo.instanceMatrix.needsUpdate = true
  }
  build(i) {
    let n = 0; const r = () => hash2(n++, i + 77, 5150), v = { i, d0: 1e9, d1: -1e9, spots: [], camels: [], items: [], colliders: [], rails: [], pads: [], lanes: [] }, C = v.colliders, O = new THREE.Object3D()
    const put = (kind, x, y, d, ry, s = 1) => { O.position.set(x, y, -d); O.quaternion.identity(); O.rotation.set(0, ry, 0); O.scale.setScalar(s); O.updateMatrix(); v.items.push({ kind, x, d, m: O.matrix.clone() }) }
    const solid = (kind, x, d, rad, h, o = {}) => C.push({ x, d, r: rad, top: height(x, d) + h, kind, id: `${kind}${i}_${n++}`, ...o })
    const house = (x, d, side, tilt = 0) => {
      const id = Math.floor(r() * HOUSES.length) % HOUSES.length, [w, dep, h] = this.k[`h${id}`].hi.userData.size, out = this.k[`h${id}`].hi.userData.size.out, ry = side * PI / 2 + tilt, cx = x - side * dep / 2, co = Math.cos(ry), si = Math.sin(ry)
      let fr = -1e9; for (const a of [-0.5, 0, 0.5]) for (const b of [-0.3, 0.5]) { const lx = a * w, lz = b * dep; fr = Math.max(fr, height(cx + lx * co + lz * si, d - (-lx * si + lz * co))) } fr -= 0.03
      put(`h${id}`, cx, fr, d, ry); SOLID[id].forEach(([a, b, bw, bd, t], q) => { const X = cx + a * co + b * si, D = d + a * si - b * co; C.push({ x: X, d: D, r: Math.hypot(bw, bd) / 2, top: fr + t - 0.06, kind: 'house', id: `house${i}_${n}_${q}`, box: { hx: bw / 2, hz: bd / 2, ry } }); v.pads.push([X, D, bw / 2, bd / 2, ry, fr + t]) })
      const o = dep / 2 + out / 2 - 0.1, px = cx + o * si, pd = d - o * co; v.pads.push([px, pd, w / 2 + 0.4, out / 2, ry, fr]) // the terrace is a floor you can ride on, or a wall if it stands high
      C.push({ x: px, d: pd, r: Math.hypot(w, out) / 2 + 0.4, top: fr - 0.55, kind: 'terrace', id: `terrace${i}_${n}`, box: { hx: w / 2 + 0.4, hz: out / 2, ry } })
      if (id === 2) C.push({ x: cx + (dep / 2 + 1.35) * si - 1.1 * co, d: d - (dep / 2 + 1.35) * co - 1.1 * si, r: 2, top: fr + 1.1, kind: 'shop', id: `shop${i}_${n}`, box: { hx: 2.0, hz: 0.5, ry } })
      return w
    }
    for (let j = -SIDE; j <= SIDE; j++) {
      const dc = villageD(i, j * GAP), at = (d) => lane(d, dc, j), len = 84 - Math.abs(j) * 5 - r() * 10, full = 1 - Math.abs(j) * 0.07; v.lanes[j + SIDE] = dc; v.d0 = Math.min(v.d0, dc - 96); v.d1 = Math.max(v.d1, dc + 96)
      for (const side of [1, -1]) { // side = the way the front door looks, in x
        let d = dc - len
        while (d < dc + len) {
          if (d > dc - 16 && d < dc + 16) { d = dc + 16; continue } // the market stays open from one end to the other
          const w = 7 + r() * 3.5, x = at(d + w / 2) - side * (10.2 + r() * 1.6)
          if (r() < full) { house(x, d + w / 2, side, (r() - 0.5) * 0.14); if (r() < 0.6) v.spots.push({ x: x + side * 4.6, d: d + w / 2 + (r() - 0.5) * 3, face: side, kind: r() < 0.6 ? 'stand' : 'walk' }) }
          else { put('palm', x - side * 3, height(x - side * 3, d + 3) - 0.1, d + 3, r() * 6, 0.9 + r() * 0.4); solid('palm', x - side * 3, d + 3, 0.24, 3.5) }
          d += w + 3.6 + r() * 2.6
        }
        const wx = at(dc + side * 48) + side * 6.6, wd = dc + side * 48 - 9, L = 18, A = V(wx, height(wx, wd) + 0.95, -wd), B = V(wx, height(wx, wd + L) + 0.95, -(wd + L)), dir = B.clone().sub(A), l = dir.length() // a wall to grind
        if ((j + side) % 2) { O.position.copy(A).add(B).multiplyScalar(0.5); O.position.y -= 0.95; O.quaternion.setFromUnitVectors(V(0, 0, -1), dir.normalize()); O.scale.set(1, 1, l); O.updateMatrix(); v.items.push({ kind: 'low', x: wx, d: wd, m: O.matrix.clone() }); v.rails.push({ A, B, len: l, dir, R: 0.4, id: `wall${i}${j}${side}` }) }
      }
      if (j % 2 === 0) for (const e of [-1, 1]) { const d = dc + e * 92, x = at(d); put('gate', x, Math.min(height(x - 7, d), height(x + 7, d)), d, 0); const M = v.items.at(-1).m; for (const s of [-1, 1]) { solid('gate', x + s * 7.2, d, 1.2, 1e6); shaped(C.at(-1), this.k.gate.lo.geometry, M, (a, b) => a * s > 5.2 && a * s < 9.2) } }
      const c = at(dc), st = (x, d, ry, face) => { put('stall', x, height(x, d), d, ry); C.push({ x, d, r: 2, top: height(x, d) + 2.4, kind: 'stall', id: `stall${i}_${n++}`, box: { hx: 1.6, hz: 0.75, ry } }); v.spots.push({ x: x + Math.sin(ry) * 1.7, d: d - Math.cos(ry) * 1.7, face, kind: 'stand' }) }
      if (j % 2 === 0) { const wx = c - 9; put('well', wx, height(wx, dc), dc, 0.4); solid('well', wx, dc, 1.45, 1.2); const a = { x: wx + 2.6, d: dc + 1.8, face: -1, kind: 'talk' }, b = { x: wx + 2.9, d: dc - 0.4, face: -1, kind: 'talk' }; a.pair = b; b.pair = a; v.spots.push(a, b) }
      else { const x = c + 13, d = dc + 5; v.camels.push({ x, d }); for (const q of [0, 1]) solid('camel', x + q * 1.2, d + q * 3.6, 1.15, 1.9); v.spots.push({ x: x - 1.6, d: d + 2.6, face: 1, kind: 'stand' }) }
      st(c + 13 + r() * 2, dc - 9, -PI / 2, -1); st(c - 13.5 - r() * 2, dc + 10, PI / 2, 1); if (r() < 0.6) st(c + 21 + r() * 2, dc + (r() - 0.5) * 12, r() < 0.5 ? 0 : -PI / 2, -1)
      for (let q = 0; q < 14; q++) { const plaza = q < 4, s = q % 2 ? 1 : -1, d = plaza ? dc + (r() - 0.5) * 24 : dc + (r() - 0.5) * 230, x = at(d) + s * (plaza ? 16 + r() * 5 : 21.5 + r() * 3), k = 0.8 + r() * 0.5; put('palm', x, height(x, d) - 0.1, d, r() * 6, k); if (!C.some((o) => o.box && Math.hypot(o.x - x, o.d - d) < 4)) solid('palm', x, d, 0.24, 3.5) }
      for (let q = 0; q < 6; q++) { const d = dc - 66 + q * 27, x = at(d); put('line', x, height(x, d) + 5.1, d, (r() - 0.5) * 0.12) }
      if (j % 3 === 0) { const s = r() < 0.5 ? -1 : 1, x = c + s * 23, d = dc + s * 21; put('tower', x, height(x, d), d, s > 0 ? -PI / 2 : PI / 2); solid('tower', x, d, 2.25, 9); shaped(C.at(-1), this.k.tower.lo.geometry, v.items.at(-1).m) }
    }
    return v
  }
  find(d, x) { const j = Math.round(x / GAP); if (Math.abs(x) > (SIDE + 0.6) * GAP) return null; const q = Math.max(-SIDE, Math.min(SIDE, j)); for (const v of this.list) { const dc = v.lanes[q + SIDE]; if (d > dc - 150 && d < dc + 100) return { v, dc, j: q } } return null }
  square(d, x = 0) { const f = this.find(d, x); return f && d > f.dc - 34 && d < f.dc - 6 ? f.v : null }
  // The street you should follow at d, or null out in the open
  street(d, x = 0) { const f = this.find(d, x); return f ? lane(d, f.dc, f.j) : null }
}
