import { Sphere } from 'three'

// Collision shapes cut from the models themselves: the outline of a mesh between two heights,
// worked out the first time somebody comes close and kept after that.
const STEP = 0.5, LOW = 0.2, HIGH = 1.6 // from the ankles to the head
export function slice(geo, m, y0, y1, keep) {
  const p = geo.attributes.position, ix = geo.index, n = ix ? ix.count : p.count, e = m.elements, out = [], T = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]
  for (let i = 0; i < n; i += 3) {
    let lo = 1e9, hi = -1e9, ok = true
    for (let k = 0; k < 3; k++) {
      const j = ix ? ix.getX(i + k) : i + k, x = p.getX(j), y = p.getY(j), z = p.getZ(j), t = T[k]; if (keep && !keep(x, y, z)) { ok = false; break }
      t[0] = e[0] * x + e[4] * y + e[8] * z + e[12]; t[1] = e[1] * x + e[5] * y + e[9] * z + e[13]; t[2] = e[2] * x + e[6] * y + e[10] * z + e[14]; lo = Math.min(lo, t[1]); hi = Math.max(hi, t[1])
    }
    if (!ok || hi < y0 || lo > y1) continue
    for (let k = 0; k < 3; k++) {
      const a = T[k], b = T[(k + 1) % 3]; if (a[1] >= y0 && a[1] <= y1) out.push([a[0], a[2]])
      for (const h of [y0, y1]) if ((a[1] - h) * (b[1] - h) < 0) { const t = (h - a[1]) / (b[1] - a[1]); out.push([a[0] + (b[0] - a[0]) * t, a[2] + (b[2] - a[2]) * t]) }
    }
  }
  return hull(out)
}
function hull(P) {
  if (P.length < 3) return null
  P.sort((a, b) => a[0] - b[0] || a[1] - b[1]); const half = (L) => { const H = []; for (const q of L) { while (H.length > 1) { const a = H[H.length - 2], b = H[H.length - 1]; if ((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]) > 1e-6) break; H.pop() } H.push(q) } H.pop(); return H }
  const H = half(P).concat(half(P.slice().reverse())); return H.length > 2 ? H : null
}
// [push x, push z, depth] for a disc of radius r at (x, z), or null
export function push(H, x, z, r) {
  let best = -1e9, bx = 0, bz = 0, dist = 1e9, qx = 0, qz = 0
  for (let i = 0; i < H.length; i++) {
    const a = H[i], b = H[(i + 1) % H.length], ex = b[0] - a[0], ez = b[1] - a[1], l = Math.hypot(ex, ez) || 1e-6, nx = ez / l, nz = -ex / l, s = (x - a[0]) * nx + (z - a[1]) * nz
    if (s > best) { best = s; bx = nx; bz = nz } if (s > r) return null
    const t = Math.max(0, Math.min(1, ((x - a[0]) * ex + (z - a[1]) * ez) / (l * l))), px = x - a[0] - ex * t, pz = z - a[1] - ez * t, d = Math.hypot(px, pz); if (d < dist) { dist = d; qx = px; qz = pz }
  }
  if (best <= 0) return [bx, bz, r - best]
  return dist < r ? [qx / dist, qz / dist, r - dist] : null
}
// The outline of c for somebody whose feet are at y
// (thin: only the part right around y, for one limb of a falling body)
export function outline(c, y, thin) { const b = Math.floor(y / STEP), k = thin ? b + 0.5 : b, M = (c.cuts ||= new Map()); let H = M.get(k); if (H === undefined) M.set(k, H = slice(c.geo, c.m, b * STEP + (thin ? -0.05 : LOW), b * STEP + (thin ? STEP + 0.05 : HIGH), c.keep)); return H }
const S = new Sphere()
// Give a collider the shape of a mesh
export function shaped(c, geo, m, keep) { if (!geo.boundingSphere) geo.computeBoundingSphere(); S.copy(geo.boundingSphere).applyMatrix4(m); return Object.assign(c, { geo, m, keep, bx: S.center.x, bz: S.center.z, R: S.radius }) }
