import * as THREE from 'three'

// The animal under the sand, built from numbers: overlapping rings of hide, a crest of fins down the back,
// and a mouth of five jaws that open like a flower, lined with bristles. Lies along z, tail at -0.95,
// head at +0.95, one unit thick as RADIUS. Every point has two places: mouth shut and mouth open.
export const RADIUS = 0.075, HALF = 0.95
const { lerp, clamp, smoothstep } = THREE.MathUtils, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), TAU = Math.PI * 2
export const girth = (s) => RADIUS * Math.pow(smoothstep(s, -0.02, 0.42), 0.7) * (1 - 0.10 * smoothstep(s, 0.80, 0.94)) // s: 0 tail, 1 head
const rnd = (i) => { const x = Math.sin(i * 127.1) * 43758.5453; return x - Math.floor(x) }

export function wormGeometry() {
  const A = [], B = [], NA = [], NB = [], C = [], HIDE = 8, col = new THREE.Color(), put = (a, b, na, nb, c, k = HIDE) => { A.push(a.x, a.y, a.z); B.push(b.x, b.y, b.z); NA.push(na.x, na.y, na.z); NB.push(nb.x, nb.y, nb.z); C.push(c.r, c.g, c.b, k) }
  const ix = [], hide = new THREE.Color('#b3946f'), dark = new THREE.Color('#6b523d'), belly = new THREE.Color('#cdb28c'), flesh = new THREE.Color('#5a211a'), bone = new THREE.Color('#d9c8a6')
  const quads = (o, nu, nv, flip) => { for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = o + j * (nu + 1) + i, b = a + nu + 1; flip ? ix.push(a, a + 1, b, a + 1, b + 1, b) : ix.push(a, b, a + 1, a + 1, b, b + 1) } }
  // A sheet given by f(u, v, open): normals come from the sheet itself
  const sheet = (nu, nv, f, color, flip) => {
    const o = A.length / 3, e = 1e-3, n = (u, v, k) => { const du = f(Math.min(u + e, 1), v, k).sub(f(Math.max(u - e, 0), v, k)), dv = f(u, Math.min(v + e, 1), k).sub(f(u, Math.max(v - e, 0), k)), q = V().crossVectors(du, dv).normalize(); return flip ? q.negate() : q }
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const u = i / nu, v = j / nv; put(f(u, v, 0), f(u, v, 1), n(u, v, 0), n(u, v, 1), color(u, v)) } quads(o, nu, nv, !flip)
  }
  // Body: 54 rings, each lapping over the next like roof tiles, split into plates round the back
  const RINGS = 54, NECK = 0.945, body = (u, v) => {
    const s = v * NECK, a = u * TAU, q = v * RINGS, i = Math.floor(q), f = q - i, up = Math.cos(a), lap = Math.pow(f, 1.6) * 0.085 - Math.exp(-f * 16) * 0.05 - smoothstep(f, 0.90, 1) * 0.10
    const m = up > -0.35 ? 11 : 5, w = a / TAU * m + rnd(i) * 0.6, seam = Math.pow(Math.abs((w - Math.floor(w)) * 2 - 1), 14) * 0.05, swell = 0.025 * Math.sin(i * 0.9) + 0.02 * rnd(i + 7)
    const r = girth(s) * (1 + lap * (0.6 + 0.4 * up) + swell - seam); return V(Math.sin(a) * r * 1.04, up * r * 0.96 + girth(s) * 0.03 * smoothstep(up, 0.7, 1), lerp(-HALF, HALF, s))
  }
  sheet(72, RINGS * 7, body, (u, v) => { const up = Math.cos(u * TAU), f = (v * RINGS) % 1; return col.copy(belly).lerp(hide, smoothstep(up, -0.75, 0.05)).lerp(dark, 0.35 * smoothstep(up, 0.45, 1) + 0.35 * Math.exp(-f * 9)).clone() })
  // Crest: a low torn sail on every second ring
  for (let i = 9; i < RINGS - 3; i += 1) {
    const s0 = i / RINGS * NECK; if (s0 > 0.50 && s0 < 0.83) continue // room to stand
    const h = girth(s0) * (0.30 + 0.24 * Math.sin(i * 0.33) ** 2) * (i % 2 ? 0.62 : 1), z0 = lerp(-HALF, HALF, s0), L = 0.040
    for (const side of [1, -1]) sheet(5, 5, (u, v) => { const x = side * girth(s0) * 0.05 * (1 - v) * Math.sin(Math.PI * clamp(u, 0.02, 0.98)); return V(x, girth(s0) * 0.95 + h * v * (0.55 + 0.45 * Math.sin(Math.PI * Math.pow(u, 0.6))), z0 + L * (u - 0.35) * (1 - 0.55 * v) - v * h * 0.95) }, (u, v) => dark.clone().lerp(hide, v * 0.7), side < 0)
  }
  // Jaws
  const z0 = lerp(-HALF, HALF, NECK), R = girth(NECK), LEN = 0.132, J = 5
  const jaw = (p, x, u, k, inn) => { // x across (-1..1), u from the hinge to the tip, k shut or open, inn: how far inside
    const wide = Math.PI / J * (1 - Math.pow(u, 2.4) * 0.90) * 0.995, a = p * TAU / J + x * wide, thick = 0.016 * (1 - u * 0.75) * inn; let r, z
    if (!k) { r = R * (1 - Math.pow(u, 1.9) * 0.93); z = z0 + LEN * 0.98 * (1 - Math.pow(1 - u, 1.35)); r -= thick * (1 - u * 0.4); z -= thick * u }
    else { const m = 1.62, th = u * m; r = R + LEN * (1 - Math.cos(th)) / m * 1.05; z = z0 + LEN * Math.sin(th) / m; const cup = (1 - x * x) * 0.010 * Math.sin(u * Math.PI); r += cup * Math.cos(th) - thick * Math.cos(th); z -= cup * Math.sin(th) - thick * Math.sin(th) }
    return V(Math.sin(a) * r * 1.03, Math.cos(a) * r * 0.97, z)
  }
  for (let p = 0; p < J; p++) {
    sheet(14, 18, (u, v, k) => jaw(p, u * 2 - 1, v, k, 0), (u, v) => hide.clone().lerp(dark, 0.25 + 0.5 * Math.pow(Math.abs(u * 2 - 1), 3) + 0.2 * Math.sin(v * 40)))
    sheet(14, 18, (u, v, k) => jaw(p, u * 2 - 1, v, k, 1), (u, v) => flesh.clone().multiplyScalar(0.75 + 0.45 * Math.sin(v * 34) * 0.4 + v * 0.7), true)
    for (const s of [-1, 1]) sheet(2, 18, (u, v, k) => jaw(p, s, v, k, u), () => flesh, s > 0)
    for (let j = 0; j < 9; j++) for (let i = 0, n = Math.round(11 - j * 0.9); i < n; i++) { // bristles, longer towards the throat, all leaning inwards
      const u = 0.07 + j * 0.105, x = ((i + 0.5 + (j % 2) * 0.35) / n * 2 - 1) * 0.90, L = 0.026 * (1.15 - u * 0.75) * (0.8 + 0.4 * rnd(p * 91 + j * 13 + i)), o = A.length / 3, T = []
      for (const k of [0, 1]) { const c = jaw(p, x, u, k, 1), dx = jaw(p, x + 0.03, u, k, 1).sub(c).normalize(), du = jaw(p, x, Math.min(u + 0.02, 1), k, 1).sub(c).normalize(), n = V().crossVectors(dx, du).normalize(); if (n.dot(V(-c.x, -c.y, 0)) < 0 && !k) n.negate(); if (k) { const out = c.clone().sub(jaw(p, x, u, 1, 0)).normalize(); if (n.dot(out) < 0) n.negate() } T.push({ c, dx, du, tip: c.clone().addScaledVector(n, L * (k ? 1 : 0.55)).addScaledVector(du, -L * 0.5) }) }
      for (let q = 0; q < 4; q++) { const g = q * Math.PI / 2, w = 0.0026 * (1.2 - u * 0.5), at = (t) => t.c.clone().addScaledVector(t.dx, Math.cos(g) * w).addScaledVector(t.du, Math.sin(g) * w), nn = (t) => V().addScaledVector(t.dx, Math.cos(g)).addScaledVector(t.du, Math.sin(g)); put(at(T[0]), at(T[1]), nn(T[0]), nn(T[1]), bone.clone().multiplyScalar(0.55)) }
      put(T[0].tip, T[1].tip, T[0].du.clone().negate(), T[1].du.clone().negate(), bone); for (let q = 0; q < 4; q++) ix.push(o + q, o + (q + 1) % 4, o + 4)
    }
  }
  // Throat: ridged, going dark
  sheet(40, 26, (u, v) => { const a = u * TAU, r = R * (0.90 - v * 0.52) * (1 + 0.06 * Math.sin(v * 60)); return V(Math.sin(a) * r, Math.cos(a) * r, z0 + 0.004 - v * 0.20) }, (u, v) => flesh.clone().multiplyScalar(Math.pow(1 - v, 2.2) * 0.9 + 0.02), true)
  const g = new THREE.BufferGeometry(), f = (n, a, k) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, k)); f('position', A, 3); f('normal', NA, 3); f('aOpen', B, 3); f('aOpenN', NB, 3); f('aC', C, 4); f('uv', new Float32Array(A.length / 3 * 2), 2); g.setIndex(ix); return g
}
