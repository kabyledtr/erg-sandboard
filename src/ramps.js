import * as THREE from 'three'
import { height, hash2 } from './terrain.js'
import { solidMaterial } from './solid.js'
import { CAST_FAR } from './shadows.js'
import { addRamp, FLANK } from './ground.js'
import { Kit, WOOD, BEAM, CLOTH, PLASTER, FLAME } from './village.js'

// Kickers: a plank deck on banked sand, with a pennant on each side of the lip so you see it from
// far away. One model for all of them: it is a curve y = u², stretched and sheared to fit the slope.
const MAX = 260
function quad(k, a, b, c, d, color, kind, o) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3)); g.computeVertexNormals(); k.add(g, color, kind, o) }
function model() {
  const k = new Kit(91), N = 22, SAND = '#b98452', F = 0.9
  for (let i = 0; i < N; i++) {
    const u = i / N, w = (i + 0.93) / N, y = u * u, z = w * w, e = 0.98 + k.r() * 0.05
    quad(k, [-e, y, -u], [e, y, -u], [e, z, -w], [-e, z, -w], k.pick(['#6d5a4a', '#5e4c3e', '#7a6553']), WOOD, { vary: 0.25 })
    quad(k, [-e, z, -w], [e, z, -w], [e, z - 0.02, -w], [-e, z - 0.02, -w], '#5a3a22', BEAM) // the gap between two planks
    const w1 = (i + 1) / N, z1 = w1 * w1
    for (const s of [-1, 1]) { const a = [s * 0.99, y - 0.012, -u], b = [s * 0.99, z1 - 0.012, -w1], c = [s * (1 + F), z1 - F * FLANK, -w1], d = [s * (1 + F), y - F * FLANK, -u]; s > 0 ? quad(k, a, d, c, b, SAND, PLASTER, { vary: 0 }) : quad(k, a, b, c, d, SAND, PLASTER, { vary: 0 }) }
  }
  for (let i = 0; i < 14; i++) { const x = -1 + (i + 0.5) / 7; k.box(x, 0.24, -0.995, 0.135, 1.5, 0.008, k.pick(['#8a5c38', '#7a4f30', '#96683f']), WOOD, { vary: 0.3 }) } // the face under the lip
  for (const s of [-1, 1]) {
    quad(k, [s, 1, -1], [s * (1 + F), 1 - F * FLANK, -1], [s * (1 + F), -1.2, -1], [s, -1.2, -1], SAND, PLASTER, { vary: 0 })
    k.box(s * 1.04, 1.0, -0.99, 0.045, 1.9, 0.012, '#7a4f30', WOOD); k.box(s * 1.04, 1.93, -0.99, 0.07, 0.06, 0.018, '#ffb25a', FLAME, { vary: 0 })
    quad(k, [s * 1.04, 1.86, -0.99], [s * 1.04, 1.40, -0.99], [s * 1.04, 1.60, -0.86], [s * 1.04, 1.66, -0.86], s > 0 ? '#8a3a1e' : '#8a3a1e', CLOTH, { sway: (x, y, z) => (z > -0.9 ? 0.5 : 0), vary: 0 })
  }
  k.box(0, 0.985, -0.985, 2.0, 0.035, 0.022, '#e8d3a4', PLASTER, { vary: 0 }) // painted lip
  return k.done()
}
export class Ramps {
  constructor(scene, cas, sh) { const m = this.mesh = new THREE.InstancedMesh(model(), solidMaterial(cas, sh, { paint: true, shear: true }), MAX); m.frustumCulled = false; m.count = 0; m.layers.enable(CAST_FAR); scene.add(m) }
  clear() { this.mesh.count = 0; this.list = [] }
  flush() { this.mesh.instanceMatrix.needsUpdate = true }
  // Stand one at (x, d) if the slope is right and the way in and the landing are free.
  place(x, d, yaw, L, w, lip, C, narrow = 0) {
    if (this.mesh.count >= MAX) return false
    const sn = Math.sin(yaw), cs = Math.cos(yaw), h = (a) => height(x + sn * a, d + cs * a), y = h(0) - 0.05, s = (h(1.2) - h(-1.2)) / 2.4, g = h(L), after = h(L + 22)
    if (s < -0.62 || s > 0.02 || g > y + 0.3 || after > g - 1.5) return false
    const K = g - (y + s * L) + lip; if (K < lip * 0.75 || K > lip * 1.9) return false
    for (const c of C) { const X = c.x - x, D = c.d - d, a = X * sn + D * cs; if (a < -26 || a > L + 34) continue; if (Math.abs(X * cs - D * sn) < c.r + w * (narrow ? 1 : 1.5) + narrow) return false }
    for (const o of this.list) if (Math.hypot(o.x - x, o.d - d) < 34) return false
    const R = { x, d, yaw, L, w, y, s, K }; addRamp(R); this.list.push(R)
    const M = new THREE.Matrix4().makeBasis(new THREE.Vector3(cs, 0, sn).multiplyScalar(w), new THREE.Vector3(0, K, 0), new THREE.Vector3(-sn * L, -s * L, cs * L)).setPosition(x, y, -d)
    this.mesh.setMatrixAt(this.mesh.count++, M); return true
  }
  cell(i, j, CH, WI, props) { // three tries out of five usually find a good place
    if (i < 0) return; let n = 0; const r = () => hash2(n++, i * 61 + j * 977 + 5, 3307); let got = 0
    for (let t = 0; t < 9 && got < 4; t++) { const x = (j + r() - 0.5) * WI, d = (i + r()) * CH; if (d < 45) { r(); r(); r(); r(); continue } const big = r(); if (this.place(x, d, (r() - 0.5) * 0.3, 9 + big * 6, 2.2 + r() * 1.6, 1.3 + big * 1.7, props.colliders)) got++ }
  }
  town(v, C) { v.lanes.forEach((dc, k) => { const j = k - 4; for (const o of [-52 - (k % 3) * 9, 40 + (k % 2) * 14, 24]) { const d = dc + o, x = j * 46 + 5 * Math.sin((d - dc) / 38 + j * 1.7); if (this.place(x + ((k * 7) % 5 - 2), d, 0, 8, 1.9, 1.35, C, 0.3) && o > 0) break } }) }
}
