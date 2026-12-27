import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { height, hash2 } from './terrain.js'
import { ground } from './ground.js'
import { solidMaterial } from './solid.js'
import { CAST_FAR } from './shadows.js'

// The people who live in the villages. They stand at their doors, talk by the well, walk to
// the stalls, turn to watch you come, wave, and get out of the way.
const EACH = 8, DYES = ['#2a2523', '#6b4a32', '#5e2a1b', '#8a7352', '#33393c', '#4a3a30', '#a8916c', '#3d2c26']
const SKIN = `
  mat4 sk = skinWeight.x*getBoneMatrix(skinIndex.x)+skinWeight.y*getBoneMatrix(skinIndex.y)+skinWeight.z*getBoneMatrix(skinIndex.z)+skinWeight.w*getBoneMatrix(skinIndex.w);
  sk = bindMatrixInverse*sk*bindMatrix; pos = (sk*vec4(pos,1.0)).xyz; nor = mat3(sk)*nor;`
const turn = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k

export class People {
  constructor(scene, cas, sh) { Object.assign(this, { scene, cas, sh, folk: [], spots: null }) }
  async load() {
    const L = new GLTFLoader(), [m, w, c] = await Promise.all(['villager-m', 'villager-w', 'camel'].map((n) => L.loadAsync(`/models/${n}.glb`)))
    const maps = (mat) => { for (const t of [mat.map, mat.normalMap]) { t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; t.needsUpdate = true } return { map: mat.map, normalMap: mat.normalMap } }
    ;[m, w].forEach((g, kind) => {
      let t; g.scene.traverse((o) => { if (o.isMesh) t = maps(o.material) })
      for (let i = 0; i < EACH; i++) {
        const root = new THREE.Group(), body = cloneSkeleton(g.scene), mix = new THREE.AnimationMixer(body), acts = {}
        const mat = solidMaterial(this.cas, this.sh, { ...t, decl: '#include <skinning_pars_vertex>\n', vertex: SKIN, dye: new THREE.Color(DYES[(i * 2 + kind) % DYES.length]) })
        body.traverse((o) => { if (o.isMesh) { o.material = mat; o.frustumCulled = false; o.layers.enable(CAST_FAR) } })
        for (const a of g.animations) { const k = /Wave/.test(a.name) ? 'wave' : /Talk/.test(a.name) ? 'talk' : /Walk/.test(a.name) ? 'walk' : 'idle', q = acts[k] = mix.clipAction(a); q.play(); q.setEffectiveWeight(0); q.time = i * 0.7 }
        root.add(body); root.visible = false; root.scale.setScalar(0.94 + ((i * 7) % 5) * 0.03); this.scene.add(root)
        this.folk.push({ root, mix, acts, kind, w: { idle: 1, walk: 0, wave: 0, talk: 0 }, dodge: new THREE.Vector3(), spot: null, seed: i * 2.3 + kind })
      }
    })
    let src; c.scene.updateMatrixWorld(true); c.scene.traverse((o) => { if (o.isMesh) src = o })
    const geo = src.geometry.clone().applyMatrix4(src.matrixWorld); geo.computeBoundingBox(); const b = geo.boundingBox; geo.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2)
    this.camels = new THREE.InstancedMesh(geo, solidMaterial(this.cas, this.sh, maps(src.material)), 16); this.camels.count = 0; this.camels.frustumCulled = false; this.camels.layers.enable(CAST_FAR); this.scene.add(this.camels)
  }
  // Called when the villages near you change
  settle(list) {
    if (!this.camels) return
    this.spots = list.flatMap((v) => v.spots); let n = 0; const O = new THREE.Object3D()
    for (const v of list) for (const c of v.camels) for (let i = 0; i < 2 && n < 16; i++) { const x = c.x + i * 1.2, d = c.d + i * 3.6, e = 0.8; O.position.set(x, height(x, d) - 0.05, -d); O.rotation.set(0, -1.2 + i * 0.7, 0); O.quaternion.premultiply(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(height(x - e, d) - height(x + e, d), 2 * e, height(x, d + e) - height(x, d - e)).normalize())); O.scale.setScalar(1.55 - i * 0.12); O.updateMatrix(); this.camels.setMatrixAt(n++, O.matrix) }
    this.camels.count = n; this.camels.instanceMatrix.needsUpdate = true
  }
  update(dt, p, v, t) {
    if (!this.spots) return
    const d = -p.z, near = this.spots.filter((s) => s.d > d - 20 && s.d < d + 210 && Math.abs(s.x - p.x) < 130).sort((a, b) => Math.hypot(a.d - d, (a.x - p.x) * 2) - Math.hypot(b.d - d, (b.x - p.x) * 2))
    const want = new Set(near.slice(0, EACH * 2))
    for (const f of this.folk) if (f.spot && !want.has(f.spot)) { f.spot.by = null; f.spot = null; f.root.visible = false }
    for (const s of want) if (!s.by) { const like = hash2(Math.floor(s.d * 7), Math.floor(s.x * 7), 99) > 0.5 ? 1 : 0, f = this.folk.find((f) => !f.spot && f.kind === like) || this.folk.find((f) => !f.spot); if (!f) break; f.spot = s; s.by = f; f.root.visible = true; f.root.position.y = 1e9; f.yaw = s.face * Math.PI / 2; f.dodge.set(0, 0, 0); f.waved = -9; f.go = 1 }
    for (const f of this.folk) {
      const s = f.spot; if (!s) continue
      let x = s.x, sd = s.d, face = s.pair ? Math.atan2(s.pair.x - s.x, -(s.pair.d - s.d)) : s.face * Math.PI / 2, act = s.kind === 'talk' ? 'talk' : 'idle'
      if (s.kind === 'walk') { // up and down the street, with a pause at each end
        const T = 26, u = ((t + f.seed * 5) % T) / T, R = 6.5; const k = u < 0.4 ? u / 0.4 : u < 0.5 ? 1 : u < 0.9 ? 1 - (u - 0.5) / 0.4 : 0; sd += (k * 2 - 1) * R
        if (u < 0.4 || (u >= 0.5 && u < 0.9)) { act = 'walk'; face = u < 0.4 ? Math.PI : 0 }
      }
      const r = f.root.position, dx = x + f.dodge.x - p.x, dz = -sd + f.dodge.z - p.z, far = Math.hypot(dx, dz), sp = v.length()
      if (far < 26 && dz < 4) { // here comes somebody on a board
        face = Math.atan2(-dx, -dz); if (far > 5) { if (act !== 'walk' && t - f.waved > 9 && Math.sin(f.seed * 9) > -0.6) f.waved = t } if (t - f.waved < 4.6) act = 'wave'
      }
      const room = 2.4; if (far < room) { const k = Math.min(dt * 9, 1) * (room - far); f.dodge.x += (dx / (far || 1)) * k; f.dodge.z += (dz / (far || 1)) * k * 0.4; act = 'walk' } else f.dodge.multiplyScalar(Math.exp(-dt * (far > 12 ? 0.7 : 0)))
      x += f.dodge.x; const wz = -sd + f.dodge.z
      if (f.act !== act) { f.act = act; if (act === 'wave') f.acts.wave.time = 0 }
      for (const k in f.w) { f.w[k] += ((k === act ? 1 : 0) - f.w[k]) * Math.min(1, dt * 5); f.acts[k].setEffectiveWeight(f.w[k]) }
      f.yaw = turn(f.yaw, face, Math.min(1, dt * 4)); r.set(x, ground(x, -wz, r.y + 0.6 || 1e9) - 0.02, wz); f.root.rotation.y = f.yaw
      if (far < 160) f.mix.update(far > 60 && Math.random() < 0.5 ? 0 : dt)
    }
  }
}
