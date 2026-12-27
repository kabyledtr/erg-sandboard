import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// The board and its bindings, built from code: walnut deck, sidewalls, steel edges, base.
const L = 0.79, NZ = 76, { clamp } = THREE.MathUtils
export const YAW = { front: 0.26, rear: -0.12 }, STANCE = 0.27
const ts = Array.from({ length: NZ + 1 }, (_, i) => Math.sin((i / NZ - 0.5) * Math.PI)) // more slices at the round tips
const tip = (a) => Math.sqrt(Math.max(0, 1 - Math.pow(clamp((a - 0.74) / 0.26, 0, 1), 2.2)))
const half = (t) => (0.126 + 0.026 * t * t) * tip(Math.abs(t))
const rise = (t) => 0.013 + 0.004 * (1 - t * t) + 0.125 * Math.pow(Math.max(0, (Math.abs(t) - 0.68) / 0.32), 1.9)

function strip(cols, at) { // cols across, one row per slice
  const p = [], u = [], idx = [], row = cols + 1
  for (const t of ts) for (let j = 0; j <= cols; j++) { const [x, y, z] = at(t, (j / cols) * 2 - 1); p.push(x, y, z); u.push(x / 0.32 + 0.5, z / (2 * L) + 0.5) }
  for (let i = 0; i < NZ; i++) for (let j = 0; j < cols; j++) { const a = i * row + j; idx.push(a, a + row, a + 1, a + 1, a + row, a + row + 1) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(idx); g.computeVertexNormals(); return g
}
const paint = (g, hex) => { const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g }
const flat = (g) => { const o = g.index ? g.toNonIndexed() : g; for (const k in o.attributes) if (!['position', 'normal', 'color'].includes(k)) o.deleteAttribute(k); return o }

function deckTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 2048; const x = c.getContext('2d'), R = Math.random
  const planks = ['#8a5c3a', '#9c6a42', '#7a4e30', '#a5744a', '#8c5e3c', '#7e5133'], pw = 512 / planks.length
  planks.forEach((k, i) => {
    x.save(); x.beginPath(); x.rect(i * pw, 0, pw, 2048); x.clip(); x.fillStyle = k; x.fillRect(i * pw, 0, pw, 2048)
    for (let j = 0; j < 58; j++) { // grain runs the length of the board and wanders a little
      const x0 = (i + R()) * pw, a = 3 + R() * 9, f = 0.0016 + R() * 0.003, ph = R() * 6
      x.strokeStyle = R() < 0.6 ? `rgba(28,15,8,${0.08 + R() * 0.22})` : `rgba(214,164,112,${0.05 + R() * 0.12})`; x.lineWidth = 0.6 + R() * 2; x.beginPath()
      for (let y = -20; y <= 2070; y += 30) x.lineTo(x0 + Math.sin(y * f + ph) * a, y); x.stroke()
    }
    x.restore(); x.fillStyle = 'rgba(20,10,5,.55)'; x.fillRect(i * pw - 1, 0, 2, 2048)
  })
  for (let i = 0; i < 130; i++) { x.strokeStyle = `rgba(235,205,165,${R() * 0.16})`; x.lineWidth = 0.6 + R(); x.beginPath(); const a = R() * 512, b = R() * 2048; x.moveTo(a, b); x.lineTo(a + (R() - 0.5) * 60, b + (R() - 0.5) * 190); x.stroke() }
  for (let i = 0; i < 5200; i++) { const e = Math.pow(R(), 2.2) * 150, l = R() < 0.5, y = R() < 0.4 ? (R() < 0.5 ? R() * 330 : 2048 - R() * 330) : R() * 2048; x.fillStyle = `rgba(222,168,108,${R() * 0.42})`; x.beginPath(); x.arc(l ? e : 512 - e, y, 0.6 + R() * 2.4, 0, 7); x.fill() } // sand along the edges
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t
}

// A band wrapped over the boot, from one side of the plate to the other.
function strap(w, h, z, wide, lean, th = 0.007) {
  const N = 22, p = [], idx = []
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * Math.PI, s = Math.sin(a), c = Math.cos(a), k = Math.pow(s, 0.7)
    for (const [o, e] of [[0, -1], [th, -0.86], [th, 0.86], [0, 1]]) p.push(Math.sign(c) * Math.pow(Math.abs(c), 0.62) * (w + o), 0.02 + k * (h + o), z + e * wide * (0.6 + 0.4 * s) + k * lean)
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < 3; j++) { const a = i * 4 + j, b = a + 4; idx.push(a, b, a + 1, a + 1, b, b + 1) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(idx); g.computeVertexNormals(); return g
}
function highback() {
  const NU = 18, NV = 12, p = [], idx = []
  for (const off of [0, 0.008]) for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) {
    const v = j / NV, a = (i / NU - 0.5) * 2 * (1.35 - 0.62 * v * v), r = 0.078 + off - 0.006 * v
    p.push(Math.sin(a) * r, 0.018 + v * 0.235 * (1 - 0.16 * Math.pow(Math.abs(i / NU - 0.5) * 2, 3)), -Math.cos(a) * r * 1.08 - 0.022 + v * 0.028)
  }
  const row = NU + 1, n = (NV + 1) * row
  for (let f = 0; f < 2; f++) for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
    if (j > 3 && j < 8 && Math.abs(i - NU / 2 + 0.5) < 3) continue // window in the shell
    const a = f * n + j * row + i, b = a + row; f ? idx.push(a, a + 1, b, a + 1, b + 1, b) : idx.push(a, b, a + 1, a + 1, b, b + 1)
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(idx); g.computeVertexNormals(); return g
}
function binding() {
  const s = new THREE.Shape(), w = 0.068, a = -0.10, b = 0.19, r = 0.045
  s.moveTo(-w + r, a); s.lineTo(w - r, a); s.quadraticCurveTo(w, a, w, a + r); s.lineTo(w - 0.004, b - r); s.quadraticCurveTo(w, b, w - r, b); s.lineTo(-w + r, b); s.quadraticCurveTo(-w, b, -w, b - r); s.lineTo(-w, a + r); s.quadraticCurveTo(-w, a, -w + r, a)
  const plate = new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 2 }).rotateX(Math.PI / 2).scale(1, 1, 1).translate(0, 0.018, 0)
  const box = (x, y, z, sx, sy, sz, c, ry = 0) => paint(flat(new THREE.BoxGeometry(sx, sy, sz).rotateY(ry).translate(x, y, z)), c)
  const out = [paint(flat(plate), 0x1b1d1e), paint(flat(highback()), 0x232628), paint(flat(strap(0.073, 0.143, 0.008, 0.032, 0.035, 0.010)), 0x2a2522), paint(flat(strap(0.0745, 0.149, 0.008, 0.013, 0.036, 0.009)), 0x8a5a34), paint(flat(strap(0.070, 0.080, 0.120, 0.020, 0.012, 0.009)), 0x2a2522)]
  for (const e of [-1, 1]) out.push(box(e * 0.077, 0.030, 0.02, 0.010, 0.036, 0.20, 0x34383a), box(e * 0.081, 0.040, 0.012, 0.012, 0.022, 0.030, 0xa9adb0), box(e * 0.077, 0.036, 0.120, 0.012, 0.018, 0.024, 0xa9adb0))
  out.push(box(0.083, 0.085, 0.022, 0.016, 0.034, 0.030, 0xb9bdc0), box(0.088, 0.100, 0.024, 0.012, 0.040, 0.020, 0x3a3f42), box(0.076, 0.068, 0.124, 0.014, 0.022, 0.022, 0xb9bdc0))
  return mergeGeometries(out)
}

export function makeBoard(deck = 0xffffff) {
  const g = new THREE.Group(), T = 0.0065, std = (o) => new THREE.MeshStandardMaterial(o)
  const add = (geo, mat) => { const m = new THREE.Mesh(geo, mat); g.add(m); return m }
  add(strip(10, (t, s) => [s * half(t), rise(t) + T - 0.0022 * Math.pow(Math.abs(s), 6), t * L]), std({ map: deckTexture(), color: deck, roughness: 0.46, side: THREE.DoubleSide }))
  add(strip(6, (t, s) => [s * half(t), rise(t) - T, t * L]), std({ color: 0x15181a, roughness: 0.28, side: THREE.DoubleSide }))
  const wall = (e, y0, y1, o0, o1) => strip(1, (t, s) => { const k = s < 0 ? 0 : 1; return [e * Math.max(half(t) + (k ? o1 : o0), 0), rise(t) + (k ? y1 : y0), t * (L + (k ? o1 : o0))] })
  add(mergeGeometries([wall(1, T - 0.002, -T + 0.004, 0, 0.0015), wall(-1, T - 0.002, -T + 0.004, 0, 0.0015)]), std({ color: 0xd9c39a, roughness: 0.6, side: THREE.DoubleSide }))
  add(mergeGeometries([wall(1, -T + 0.004, -T, 0.0035, 0.0035), wall(-1, -T + 0.004, -T, 0.0035, 0.0035), wall(1, -T + 0.004, -T + 0.004, 0.0015, 0.0035), wall(-1, -T + 0.004, -T + 0.004, 0.0015, 0.0035)]), std({ color: 0xc9cdd0, roughness: 0.24, metalness: 0.55, side: THREE.DoubleSide }))
  const b = binding(), bm = std({ vertexColors: true, roughness: 0.5, side: THREE.DoubleSide })
  for (const [z, yaw] of [[-STANCE, YAW.front], [STANCE, YAW.rear]]) { const m = add(b, bm); m.position.set(-0.055, 0.014, z); m.rotation.y = Math.PI / 2 + yaw }
  return g
}
