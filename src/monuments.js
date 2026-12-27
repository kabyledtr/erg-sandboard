import * as THREE from 'three'
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { Kit, PLASTER, CLAY, BEAM, CLOTH, FLAME } from './village.js'

// The big things: curved blades you ride between, halls like mountains, and the wrecks of the
// machines that used to work the sand. Everything is convex enough to be solid exactly as you see it.
const { lerp } = THREE.MathUtils, V = (x, y, z) => new THREE.Vector3(x, y, z)
const flat = (g) => { const o = g.index ? g.toNonIndexed() : g; o.deleteAttribute('uv'); o.computeVertexNormals(); return o }
// Stack of outlines: each row is [y, half width, half depth, offset x, offset z, corner cut]
export function loft(rows, sub = 1) {
  const ring = ([y, w, d, ox = 0, oz = 0, c = 0.18]) => { const a = w * (1 - c), b = d * (1 - c); return [[a, d], [w, b], [w, -b], [a, -d], [-a, -d], [-w, -b], [-w, b], [-a, d]].map(([x, z]) => [x + ox, y, z + oz]) }
  const R = []; rows.forEach((r, i) => { if (i) for (let k = 1; k < sub; k++) R.push(ring(r.map((v, q) => lerp(rows[i - 1][q] ?? (q === 5 ? 0.18 : 0), v, k / sub)))); R.push(ring([...r, 0, 0].slice(0, 5).concat(r[5] ?? 0.18))) })
  const p = [], tri = (a, b, c) => p.push(...a, ...b, ...c); for (let i = 1; i < R.length; i++) for (let j = 0; j < 8; j++) { const k = (j + 1) % 8, a = R[i - 1][j], b = R[i - 1][k], c = R[i][k], d = R[i][j]; tri(a, b, c); tri(a, c, d) }
  const T = R.at(-1), m = [T.reduce((s, q) => s + q[0], 0) / 8, T[0][1], T.reduce((s, q) => s + q[2], 0) / 8]; for (let j = 0; j < 8; j++) tri(T[j], T[(j + 1) % 8], m)
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); if (g.getAttribute('position').count) g.computeVertexNormals(); const n = g.attributes.normal, P = g.attributes.position, A = V(0, 0, 0), B = V(0, 0, 0); let s = 0; for (let i = 0; i < 24; i++) { A.fromBufferAttribute(P, i); B.fromBufferAttribute(n, i); s += A.x * B.x + A.z * B.z } if (s < 0) { for (let i = 0; i < p.length; i += 9) for (let q = 0; q < 3; q++) { const t = p[i + 3 + q]; p[i + 3 + q] = p[i + 6 + q]; p[i + 6 + q] = t } g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals() }
  return g
}
// A blade, 1 high, leaning over towards +x like a claw. Its edge is worn.
export function blade(n = 14) {
  const rows = []; for (let i = 0; i <= n; i++) { const t = i / n; rows.push([t, lerp(0.085, 0.022, Math.pow(t, 0.8)), lerp(0.135, 0.030, Math.pow(t, 1.25)), 0.26 * t * t * t + 0.02 * t, 0, 0.34]) }
  return loft(rows)
}
// One hall: stepped, battered walls, a deep vertical groove, a dark doorway forty metres high. Unit: metres.
export function hall(k) {
  const L = [[1, 0], [0.80, 0.30], [0.60, 0.55], [0.40, 0.78]], H = 118, put = (g, c, kind = PLASTER, o) => k.add(g, c, kind, { vary: 0.05, ...o })
  L.forEach(([s, y0], i) => { const y1 = i < 3 ? L[i + 1][1] + 0.05 : 1, w = 44 * s, d = 30 * s, q = 0.90; put(loft([[y0 * H - (i ? 1 : 26), w * (i ? 1 : 1.06), d * (i ? 1 : 1.07), i * 3], [y1 * H, w * q, d * q, i * 3.6]]), ['#8d7460', '#98806a', '#8a725e', '#a08770'][i])
    put(loft([[y1 * H, w * q + 0.7, d * q + 0.7, i * 3.6], [y1 * H + 1.6, w * q + 0.5, d * q + 0.5, i * 3.6]]), '#b09a80')
    if (k.lo) return
    for (const s2 of [-1, 1]) for (let j = -4; j <= 4; j++) { if (!i && Math.abs(j) < 2) continue; const x = j * w * 0.19 + i * 3.3, h = (y1 - y0) * H * 0.72; k.box(x, y0 * H + (i ? 0 : 6) + h * 0.55, s2 * d * 0.965, 1.5, h, 2.6, '#7c6553', PLASTER, { rx: -s2 * 0.075 }); if ((j + i) % 3 === 0) k.box(x + w * 0.095, y0 * H + (i ? 0 : 6) + h * 0.5, s2 * d * 0.957, 0.7, h * 0.4, 1.4, '#17110e', CLAY, { rx: -s2 * 0.09 }) } })
  for (const s of [-1, 1]) { put(loft([[-10, 9.5, 5], [36, 7.6, 3.4]]), '#7a6250', PLASTER, { z: s * 30.2 }); put(loft([[-10, 5.4, 4], [27, 4.2, 2.2]]), '#120d0b', CLAY, { z: s * 32.8 }) }
}
// A crawler, half sunk: hull, tracks, chimneys, a boom. About 46 m long.
export function crawler(k) {
  const R = '#5e463a', D = '#3b302b', O = '#7d4a2e', B = (x, y, z, w, h, d, c, o) => k.box(x, y, z, w, h, d, c, CLAY, o)
  k.add(loft([[1.5, 9.5, 21, 0, 0, 0.12], [5, 11.5, 23, 0, 0, 0.14], [10.5, 10.5, 21.5, 0, 0.6, 0.16], [13, 7.5, 17, 0, 1.4, 0.2]]), R, CLAY); k.add(loft([[12.6, 5.6, 6.5, 0, -8, 0.2], [18.5, 4.6, 5.2, 0, -8.4, 0.24], [19.4, 3.4, 4, 0, -8.6, 0.3]]), O, CLAY)
  for (const s of [-1, 1]) for (const z of [-13.5, 0, 13.5]) { k.add(loft([[-2.4, 1.9, 5.0, 0, 0, 0.3], [0.6, 2.2, 6.1, 0, 0, 0.34], [3.4, 2.0, 5.0, 0, 0, 0.36]]), D, CLAY, { x: s * 11.2, z }); if (!k.lo) for (let i = 0; i < 9; i++) B(s * 11.2, 3.42, z + (i - 4) * 1.08, 4.5, 0.36, 0.5, '#2a2320') }
  for (const [x, z, h, r] of [[-3.6, 6, 11, 1.15], [0, 8, 13.5, 1.35], [3.6, 6, 10, 1.15]]) { k.rod(x, 12 + h / 2 - 1.5, z, r, h, D, CLAY, { seg: 16, tip: 0.86 }); if (!k.lo) for (let i = 0; i < 4; i++) k.rod(x, 13 + i * h / 4.6, z, r * 1.12, 0.35, O, CLAY, { seg: 16 }) }
  if (!k.lo) { for (let i = 0; i < 12; i++) for (const s of [-1, 1]) { B(s * 11.05, 7.7, -19 + i * 3.45, 0.7, 5.6, 0.45, D, { rz: s * 0.17 }); if (i % 3 !== 1) B(s * 10.95, 8.4, -17.3 + i * 3.45, 0.6, 1.0, 1.7, '#120e0c', { rz: s * 0.17 }) } for (let i = 0; i < 7; i++) B((i - 3) * 1.2, 16.6, -13.5, 0.75, 1.0, 0.5, '#16100d', { rx: 0.16 }) }
  k.rod(0, 9.5, -31, 1.25, 26, D, CLAY, { rx: 1.38, seg: 12 }); k.rod(0, 11.6, -30, 0.5, 23, O, CLAY, { rx: 1.42, seg: 8 }); k.add(loft([[-1, 7.5, 2.6, 0, 0, 0.3], [4.8, 6.4, 2.0, 0, 0, 0.3]]), R, CLAY, { z: -43, y: 1.4 }); if (!k.lo) for (let i = 0; i < 9; i++) k.add(new THREE.ConeGeometry(0.5, 2.6, 6), D, CLAY, { x: (i - 4) * 1.55, y: 1.6, z: -45.4, rx: -2.2 })
}
// Round pipe with collars: what you grind on
export function pipe(a, b) {
  const g = new THREE.CylinderGeometry(1, 1, 1, a, b), p = g.attributes.position
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i) + 0.5, z = p.getZ(i), f = Math.abs(((y * 7) % 1) - 0.5), r = f > 0.40 ? 1.0 : 0.88; p.setXYZ(i, x * r, y, z * r) }
  g.computeVertexNormals(); return g
}
export const bare = (f, seed) => { const k = new Kit(seed); k.lo = true; f(k); return k.done() }
