import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// What people wear out here: a hood, a mantle over the shoulders, a filter mask with two hoses, and a
// cape that the wind really moves. The rigid parts are built around the model standing in its T-pose
// (metres, chest towards +z), then hung on the bones.
const { lerp, clamp, smoothstep } = THREE.MathUtils, PI = Math.PI, V = (x, y, z) => new THREE.Vector3(x, y, z)

function grid(nu, nv, at, closed = false) {
  const p = [], uv = [], ix = [], q = V(0, 0, 0)
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { at(i / nu, j / nv, q); p.push(q.x, q.y, q.z); uv.push(i / nu, j / nv); if (i < nu && j < nv) { const a = j * (nu + 1) + i, b = a + nu + 1; ix.push(a, b, a + 1, a + 1, b, b + 1) } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals()
  if (closed) { const n = g.attributes.normal; for (let j = 0; j <= nv; j++) { const a = j * (nu + 1), b = a + nu, x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b), l = Math.hypot(x, y, z) || 1; n.setXYZ(a, x / l, y / l, z / l); n.setXYZ(b, x / l, y / l, z / l) } }
  return g
}
// Mantle: s goes round the neck (0 = front), t from the neck out over the shoulders
export function mantleAt(a, t, o) {
  const s = Math.sin(a), c = Math.cos(a), side = s * s, r = lerp(0.105, 1, Math.pow(t, 0.85))
  const rx = lerp(0.115, 0.285, r), rz = c > 0 ? lerp(0.115, 0.185, r) : lerp(0.12, 0.215, r), fold = Math.sin(a * 9 + 1) * 0.007 * t + Math.sin(a * 17) * 0.004 * t
  return o.set(s * (rx + fold), 1.605 - lerp(0.215, 0.085, side) * Math.pow(t, 1.7) + (c < 0 ? 0.03 : 0) * (1 - t) - 0.008 * Math.sin(t * 17 + a * 2) * t, -0.045 + c * (rz + fold))
}
const mantle = () => grid(72, 12, (u, v, o) => mantleAt(u * PI * 2, v, o), true)
function hood() { // k: from the rim in front of the brow to the point behind the skull
  return grid(48, 24, (u, k, o) => {
    const a = lerp(-2.28, 2.28, u), lip = k < 0.07 ? 1 - k / 0.07 : 0, m = Math.max((k - 0.07) / 0.93, 0), s = Math.pow(1 - Math.pow(m, 2.7), 0.5) * 0.90 + 0.10, low = smoothstep(Math.abs(a), 1.5, 2.28)
    const w = Math.sin(a * 5 + m * 6) * 0.004 + Math.sin(m * 21 + Math.cos(a) * 3) * 0.0035 * m, rx = (0.150 + 0.012 * m - lip * 0.012) * s + w, ry = (0.195 - lip * 0.012) * s + w, peak = Math.pow(Math.max(Math.cos(a), 0), 6)
    o.set(Math.sin(a) * rx * (1 - low * 0.12), 1.735 + Math.cos(a) * ry + peak * 0.014 * (1 - m) - m * m * 0.045 - low * m * 0.05, lerp(0.128 + peak * 0.030 - low * 0.045, -0.262, m) - lip * 0.012)
  })
}
const tube = (pts, r, n = 26, m = 8) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => V(...p))), n, r, m)
const at = (g, x, y, z, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Object3D(); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.updateMatrix(); return g.applyMatrix4(o.matrix) }
const tint = (g, hex) => { const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g.index ? g.toNonIndexed() : g }
function ribbed(pts, r) { const g = tube(pts, r, 60, 9), p = g.attributes.position, c = new THREE.CatmullRomCurve3(pts.map((q) => V(...q))), v = V(0, 0, 0); for (let i = 0; i < p.count; i++) { const k = Math.floor(i / 10), o = c.getPointAt(k / 60); v.fromBufferAttribute(p, i).sub(o).multiplyScalar(k % 2 ? 1.18 : 0.88); p.setXYZ(i, o.x + v.x, o.y + v.y, o.z + v.z) } g.computeVertexNormals(); return g }
function mask() { // over nose and mouth: a shell, a grille and two hoses that run back under the hood
  const D = '#1d1916', M = '#6d5a43', L = []
  L.push(tint(grid(22, 14, (u, v, o) => { const a = lerp(-1.25, 1.25, u), y = lerp(1.60, 1.735, v), r = 0.098 + 0.020 * Math.sin(v * PI) - 0.016 * v; o.set(Math.sin(a) * r * 0.93, y, 0.014 + Math.cos(a) * (r + 0.022 * Math.exp(-a * a * 5) * Math.sin(v * PI * 0.9 + 0.3))) }), D))
  for (let i = 0; i < 5; i++) L.push(tint(at(new THREE.CapsuleGeometry(0.0042, 0.044 - Math.abs(i - 2) * 0.006, 3, 6), (i - 2) * 0.0135, 1.655, 0.152 - Math.abs(i - 2) * 0.0035, 0.05), M))
  for (const s of [-1, 1]) { L.push(tint(at(new THREE.CylinderGeometry(0.021, 0.024, 0.026, 14), s * 0.074, 1.640, 0.108, PI / 2, 0, -s * 0.75), M)); L.push(tint(ribbed([[s * 0.078, 1.638, 0.115], [s * 0.112, 1.612, 0.092], [s * 0.128, 1.585, 0.030], [s * 0.105, 1.560, -0.055]], 0.0105), D)) }
  return mergeGeometries(L)
}
function harness() { // straps and a flat chest unit
  const D = '#1b1714', M = '#7b6448', L = []
  for (const s of [-1, 1]) { L.push(tint(ribbed([[s * 0.045, 1.335, 0.150], [s * 0.105, 1.36, 0.150], [s * 0.135, 1.42, 0.135], [s * 0.12, 1.50, 0.095]], 0.0095), D)) }
  L.push(tint(at(new THREE.CapsuleGeometry(0.030, 0.052, 6, 14), 0, 1.31, 0.146, 0, 0, 0).scale(1, 1, 1), D)); for (let i = 0; i < 4; i++) L.push(tint(at(new THREE.BoxGeometry(0.034, 0.006, 0.012), 0, 1.285 + i * 0.016, 0.174), M))
  return mergeGeometries(L)
}
let made; const shapes = () => (made ||= { mantle: mantle(), hood: hood(), mask: mask(), harness: harness() })

// Woven cloth with worn edges. One picture in grey, coloured by the material.
let weave; function cloth() {
  if (weave) return weave; const S = 512, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d'), R = Math.random; x.fillStyle = '#d8d4cf'; x.fillRect(0, 0, S, S)
  for (let i = 0; i < 260; i++) { const r = 20 + R() * 70, g = x.createRadialGradient(0, 0, 0, 0, 0, r), k = R() < 0.5; g.addColorStop(0, k ? 'rgba(90,75,60,.10)' : 'rgba(255,250,240,.10)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.setTransform(1, 0, 0, 1, R() * S, R() * S); x.fillStyle = g; x.fillRect(-r, -r, 2 * r, 2 * r) } x.setTransform(1, 0, 0, 1, 0, 0)
  for (let i = 0; i < S; i += 2) { x.fillStyle = `rgba(30,20,12,${0.05 + R() * 0.16})`; x.fillRect(0, i, S, 1); x.fillStyle = `rgba(255,248,235,${0.03 + R() * 0.12})`; x.fillRect(i, 0, 1, S) }
  weave = new THREE.CanvasTexture(c); weave.colorSpace = THREE.SRGBColorSpace; weave.wrapS = weave.wrapT = THREE.RepeatWrapping; weave.anisotropy = 8; return weave
}
export function capeMaterial(color, trim, hem = 0) {
  const m = new THREE.MeshStandardMaterial({ map: cloth(), color, roughness: 0.96, side: THREE.DoubleSide })
  const U = { uTrim: { value: new THREE.Color(trim) }, uHem: { value: hem } }
  m.onBeforeCompile = (s) => { // sand works its way up from the hem, the edge is frayed, one plain band runs along it
    Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vC;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvC=uv;')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vC; uniform vec3 uTrim; uniform float uHem; float ch(float x){ return fract(sin(x*127.1)*43758.5); }')
      .replace('#include <map_fragment>', `{ vec4 w=texture2D(map,vC*3.0); diffuseColor.rgb*=w.rgb*1.75; float x=vC.x*46.0, e=mix(ch(floor(x)),ch(floor(x)+1.0),fract(x))*0.022+ch(floor(vC.x*170.0))*0.016;
        if(uHem>0.5){ if(vC.y>1.0-e) discard; float b=smoothstep(0.885,0.890,vC.y)*smoothstep(0.935,0.930,vC.y); diffuseColor.rgb=mix(diffuseColor.rgb,uTrim*w.r,b*0.85);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.50,0.30,0.16),smoothstep(0.55,1.05,vC.y+w.g*0.12)*0.42); } }`)
  }
  return m
}
export class Gear {
  // hang(bone, geometry, material): puts a rest-pose mesh on a bone
  constructor(look, hang) {
    const S = shapes(), c = capeMaterial(look.cape, look.trim), hard = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.15, side: THREE.DoubleSide }); this.cloth = c; this.hard = hard
    hang('Head', S.hood, c); hang('Spine2', S.mantle, c); hang('Head', S.mask, hard); hang('Spine2', S.harness, hard)
  }
}

// The cape: a net of points hung from the back of the mantle. Air pushes on the flat of the cloth and slides
// along it, so it streams out behind you at speed and falls round you when you stop.
const NX = 10, NY = 12, UP = 2, n3 = (NX * NY) * 3
export const capeRoots = Array.from({ length: NX }, (_, i) => mantleAt(PI + lerp(1.42, -1.42, i / (NX - 1)), 0.80, V(0, 0, 0)))
export class Cape {
  constructor(len = 0.98) {
    this.p = new Float32Array(n3); this.o = new Float32Array(n3); this.ok = false; this.sy = len / (NY - 1); this.gap = capeRoots.map((r, i) => (i ? r.distanceTo(capeRoots[i - 1]) : 0))
    const g = grid((NX - 1) * UP, (NY - 1) * UP, (u, v, o) => o.set(u, v, 0)); g.attributes.position.setUsage(THREE.DynamicDrawUsage); this.geo = g
  }
  // roots: NX points in the world. body: list of capsules [ax,ay,az,bx,by,bz,r]. foot, up: the plane of the board
  step(dt, t, roots, vel, body, foot, up, back) {
    const p = this.p, o = this.o, h = Math.min(dt, 1 / 30) / 2, sp = Math.min(vel.length(), 34), ratio = Math.min(h / (this.h0 || h || 1), 1.5), bl = Math.hypot(back.x, back.y, back.z) || 1; this.h0 = h
    const reset = !this.ok || Math.hypot(p[0] - roots[0].x, p[1] - roots[0].y, p[2] - roots[0].z) > 4; this.ok = true
    if (reset) for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const k = (j * NX + i) * 3, r = roots[i]; o[k] = p[k] = r.x + back.x * j * this.sy * 0.8; o[k + 1] = p[k + 1] = r.y - j * this.sy * 0.55; o[k + 2] = p[k + 2] = r.z + back.z * j * this.sy * 0.8 }
    const m = NX >> 1, dx = roots[m].x - p[m * 3], dy = roots[m].y - p[m * 3 + 1], dz = roots[m].z - p[m * 3 + 2]; for (let k = 0; k < n3; k += 3) { p[k] += dx; o[k] += dx; p[k + 1] += dy; o[k + 1] += dy; p[k + 2] += dz; o[k + 2] += dz }
    const wx = -vel.x * 0.62 + 1.1, wy = -vel.y * 0.62, wz = -vel.z * 0.62 - 1.4, f = 4.5 + sp * 0.33, sx = -back.z, sz = back.x
    for (let q = 0; q < 2; q++) {
      const T = t + q * h, gust = 0.6 + 0.4 * Math.sin(T * 1.6) * Math.sin(T * 0.7 + 1)
      for (let j = 1; j < NY; j++) for (let i = 0; i < NX; i++) {
        const k = (j * NX + i) * 3, l = (i ? k - 3 : k), r = (i < NX - 1 ? k + 3 : k), u = k - NX * 3, d = j < NY - 1 ? k + NX * 3 : k
        const ax = p[r] - p[l], ay = p[r + 1] - p[l + 1], az = p[r + 2] - p[l + 2], bx = p[d] - p[u], by = p[d + 1] - p[u + 1], bz = p[d + 2] - p[u + 2]
        let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl
        const e = (0.25 + j / NY) * gust * (0.7 + sp * 0.52), g1 = (Math.sin(T * f - j * 0.62 + i * 0.55) + 0.5 * Math.sin(T * f * 1.63 - j * 0.95 - i * 0.8 + 2)) * e, g2 = Math.sin(T * f * 0.8 - j * 0.5 + i * 0.3 + 1) * e * 0.35
        const vx = (p[k] - o[k]) * ratio, vy = (p[k + 1] - o[k + 1]) * ratio, vz = (p[k + 2] - o[k + 2]) * ratio, ih = 1 / (h || 1)
        const rx = wx + sx * g2 - vx * ih, ry = wy + g1 - vy * ih, rz = wz + sz * g2 - vz * ih, along = rx * nx + ry * ny + rz * nz
        o[k] = p[k]; o[k + 1] = p[k + 1]; o[k + 2] = p[k + 2]
        p[k] += vx * 0.996 + (nx * along * 6.2 + rx * 0.9) * h * h; p[k + 1] += vy * 0.996 + (ny * along * 6.2 + ry * 0.9 - 9.8) * h * h; p[k + 2] += vz * 0.996 + (nz * along * 6.2 + rz * 0.9) * h * h
      }
      for (let it = 0; it < 5; it++) {
        for (let i = 0; i < NX; i++) { p[i * 3] = roots[i].x; p[i * 3 + 1] = roots[i].y; p[i * 3 + 2] = roots[i].z }
        for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const k = (j * NX + i) * 3; if (j) this.tie(k - NX * 3, k, this.sy, j > 1 ? 0.5 : 0); if (i && j) this.tie(k - 3, k, this.gap[i] * (1 + 0.9 * j / NY), 0.5, 0.86); if (i > 2 && j) this.tie(k - 9, k, (this.gap[i] + this.gap[i - 1] + this.gap[i - 2]) * (1 + 0.9 * j / NY), 0.5, 0.88); if (i > 5 && j) this.tie(k - 18, k, this.gap[i] * 6 * (1 + 0.9 * j / NY), 0.5, 0.78) }
      }
      for (let k = NX * 3; k < n3; k += 3) {
        for (const c of body) {
          const ex = c[3] - c[0], ey = c[4] - c[1], ez = c[5] - c[2], L = ex * ex + ey * ey + ez * ez || 1, u = clamp(((p[k] - c[0]) * ex + (p[k + 1] - c[1]) * ey + (p[k + 2] - c[2]) * ez) / L, 0, 1)
          const X = p[k] - c[0] - ex * u, Y = p[k + 1] - c[1] - ey * u, Z = p[k + 2] - c[2] - ez * u, D = Math.hypot(X, Y, Z); if (D < c[6]) { const s = (c[6] - D) / (D || 1); p[k] += X * s; p[k + 1] += Y * s; p[k + 2] += Z * s }
        }
        const under = (p[k] - foot.x) * up.x + (p[k + 1] - foot.y) * up.y + (p[k + 2] - foot.z) * up.z; if (under < 0.07 && under > -1.2) { const s = 0.07 - under; p[k] += up.x * s; p[k + 1] += up.y * s; p[k + 2] += up.z * s }
      }
    }
    this.show()
  }
  tie(a, b, L, wa, slack) { const p = this.p, x = p[b] - p[a], y = p[b + 1] - p[a + 1], z = p[b + 2] - p[a + 2], l = Math.hypot(x, y, z) || 1e-5; if (slack && l < L && l > L * slack) return; const c = (l - (slack && l < L ? L * slack : L)) / l, wb = 1 - wa; p[a] += x * c * wa; p[a + 1] += y * c * wa; p[a + 2] += z * c * wa; p[b] -= x * c * wb; p[b + 1] -= y * c * wb; p[b + 2] -= z * c * wb }
  // Twice as many points as the net has, on smooth curves through it
  show() {
    const P = this.geo.attributes.position.array, W = (NX - 1) * UP + 1, H = (NY - 1) * UP + 1, p = this.p, cl = (v, a) => (v < 0 ? 0 : v > a ? a : v)
    for (let j = 0; j < NY; j++) for (let i = 0; i < W; i++) { const a = i >> 1, D = (j * UP * W + i) * 3, k = (j * NX + a) * 3; if (!(i & 1)) for (let q = 0; q < 3; q++) P[D + q] = p[k + q]; else { const l = (j * NX + cl(a - 1, NX - 1)) * 3, r = (j * NX + cl(a + 2, NX - 1)) * 3; for (let q = 0; q < 3; q++) P[D + q] = (p[k + q] + p[k + 3 + q]) * 0.5625 - (p[l + q] + p[r + q]) * 0.0625 } }
    for (let j = 1; j < H; j += 2) for (let i = 0; i < W; i++) for (let q = 0; q < 3; q++) { const I = (r) => (cl(r, H - 1) * W + i) * 3 + q; P[I(j)] = (P[I(j - 1)] + P[I(j + 1)]) * 0.5625 - (P[I(j - 3 < 0 ? 0 : j - 3)] + P[I(j + 3)]) * 0.0625 }
    this.geo.attributes.position.needsUpdate = true; this.geo.computeVertexNormals()
  }
}
