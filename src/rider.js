import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { CAST_NEAR, dress } from './shadows.js'
import { makeBoard, YAW, STANCE } from './board.js'
import { Gear, Cape, capeRoots, capeMaterial } from './gear.js'

// The rider has no animation clips. Every frame we decide where the hips, feet and
// hands should be, then solve the bones from that.
const v = () => new THREE.Vector3(), q = () => new THREE.Quaternion()
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1)
const rotY = (a) => q().setFromAxisAngle(Y, a)
const m4 = new THREE.Matrix4()
function frame(dir, pole) {
  const a = dir.clone().normalize(), b = v().crossVectors(a, pole).normalize(), c = v().crossVectors(b, a)
  return q().setFromRotationMatrix(m4.makeBasis(a, c, b))
}

// The model comes in one set of clothes. The shader turns them into a sealed desert suit: dark, ribbed at the
// joints, piped along the seams. Every rider has another cape, and sand sticks to the legs.
export const LOOKS = [
  { suit: '#2b2522', plate: '#4a3e35', pipe: '#a8683a', cape: '#d9c4a0', trim: '#5a2a1a', wrap: '#6b5a4a', deck: '#c9b8a4' },
  { suit: '#25262a', plate: '#41434a', pipe: '#8d8578', cape: '#46413f', trim: '#8a4a2a', wrap: '#55504b', deck: '#8f8478' },
  { suit: '#33271f', plate: '#5a4433', pipe: '#c98a4a', cape: '#7c3a22', trim: '#d0a878', wrap: '#77604a', deck: '#b59a88' },
  { suit: '#2a2a26', plate: '#4c4a40', pipe: '#9a8a62', cape: '#a99676', trim: '#4a3a2a', wrap: '#8a7a62', deck: '#d8c6b0' },
  { suit: '#231f1e', plate: '#3a3230', pipe: '#b0552c', cape: '#66503f', trim: '#b08a5a', wrap: '#5c4c40', deck: '#a08a78' },
  { suit: '#2f2a28', plate: '#544840', pipe: '#7d9090', cape: '#3c4a4c', trim: '#b7a383', wrap: '#6a6258', deck: '#b5b0a4' },
  { suit: '#38291f', plate: '#5e4632', pipe: '#d8b078', cape: '#b07a3e', trim: '#3a2418', wrap: '#7d6448', deck: '#d0b090' }
]
function cloth(mat, look) {
  const m = mat.clone(), U = { uJ: { value: new THREE.Color(look.suit) }, uP: { value: new THREE.Color(look.plate) }, uK: { value: new THREE.Color(look.pipe) }, uW: { value: new THREE.Color(look.wrap) } }
  m.metalness = 0; m.roughness = 1; for (const t of [m.map, m.normalMap, m.roughnessMap]) if (t) t.anisotropy = 8; if (m.normalScale) m.normalScale.set(0.45, 0.45)
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U)
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aPart; varying float vPart; varying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPart=aPart; vRest=position;')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying float vPart; varying vec3 vRest; uniform vec3 uJ,uP,uK,uW; float gLens, gH, gPipe;
      float rh(vec3 p){ p=fract(p*0.3183+0.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
      float rn(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(rh(i),rh(i+vec3(1,0,0)),f.x),mix(rh(i+vec3(0,1,0)),rh(i+vec3(1,1,0)),f.x),f.y),mix(mix(rh(i+vec3(0,0,1)),rh(i+vec3(1,0,1)),f.x),mix(rh(i+vec3(0,1,1)),rh(i+vec3(1,1,1)),f.x),f.y),f.z); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
      { vec3 c=diffuseColor.rgb; float body=smoothstep(0.6,0.9,vPart)*smoothstep(1.4,1.1,vPart); vec3 q=vRest; float ax=abs(q.x), lum=clamp(dot(c,vec3(0.4,0.4,0.2))*2.2,0.0,1.0);
        // where the suit bends it is ribbed, elsewhere it carries flat plates
        float arm=smoothstep(0.20,0.24,ax)*step(1.2,q.y), leg=smoothstep(0.98,0.94,q.y), rib, plate, pipe;
        float t1=sin(q.y*180.0+cos(q.x*9.0)*1.2), t2=sin(q.x*200.0), t3=sin(q.y*190.0+q.z*20.0);
        float side=smoothstep(0.085,0.10,ax), elbow=smoothstep(0.055,0.045,abs(ax-0.44)), knee=smoothstep(0.085,0.07,abs(q.y-0.57)), hip=smoothstep(0.045,0.035,abs(q.y-0.95));
        rib = mix(mix(t1*side*smoothstep(1.46,1.42,q.y),t2*elbow,arm),t3*max(knee,hip),leg);
        plate = mix(mix(1.0-side,1.0-elbow,arm),1.0-max(knee,hip),leg);
        float cut = mix(mix(smoothstep(0.006,0.002,abs(ax-0.0925))+smoothstep(0.005,0.002,abs(q.y-1.20-ax*0.6))*(1.0-side), smoothstep(0.005,0.002,abs(ax-0.33))+smoothstep(0.005,0.002,abs(ax-0.56)), arm), smoothstep(0.005,0.002,abs(q.y-0.78-q.z*0.4))+smoothstep(0.005,0.002,abs(q.y-0.40+q.z*0.3)), leg);
        pipe = mix(mix(smoothstep(0.008,0.004,abs(ax-0.150-0.02*sin(q.y*8.0))),smoothstep(0.007,0.004,abs(q.y-1.435)),arm),smoothstep(0.009,0.005,abs(q.z-0.005))*step(0.13,ax),leg)*body;
        gPipe=pipe; gH=body*(rib*0.0022+plate*0.0016-cut*0.004+pipe*0.004);
        vec3 suit=mix(uJ,uP,plate*0.75)*(0.72+0.28*rib)*(1.0-0.65*clamp(cut,0.0,1.0))*(0.82+0.36*rn(q*38.0))*(0.75+0.5*lum); suit=mix(suit*2.7,uK,pipe*0.85);
        c=mix(c,suit,body);
        float lens=smoothstep(2.6,2.9,vPart)*smoothstep(0.40,0.28,c.g/max(c.r,1e-3))*smoothstep(0.05,0.14,c.r)*step(0.0,q.z);
        c=mix(c,uW*(0.35+0.75*lum),smoothstep(1.2,1.5,vPart)*(1.0-lens)); c=mix(c,c*vec3(0.42,0.38,0.36),smoothstep(0.5,0.2,vPart));
        float dust=smoothstep(0.62,0.02,vRest.y+(rn(vRest*23.0)-0.5)*0.35)*(0.45+0.55*rn(vRest*90.0)); c=mix(c,vec3(0.55,0.32,0.16),dust*0.42);
        gLens=lens;
        diffuseColor.rgb=mix(c,vec3(0.10,0.035,0.01),gLens*0.7); }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(clamp(roughnessFactor*0.95,0.46,1.0),0.10,gLens);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec3 px=dFdx(-vViewPosition), py=dFdy(-vViewPosition), r1=cross(py,normal), r2=cross(normal,px); float det=dot(px,r1), far=smoothstep(9.0,3.0,length(vViewPosition)); normal=normalize(abs(det)*normal-sign(det)*(dFdx(gH)*r1+dFdy(gH)*r2)*far); }`)
      .replace('#include <opaque_fragment>', `{ vec3 R=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix); // goggles mirror the dunes and the sky
        vec3 sky=mix(vec3(1.5,0.72,0.30),vec3(0.30,0.33,0.55),smoothstep(0.0,0.55,R.y)), land=vec3(0.42,0.20,0.09); outgoingLight+=gLens*mix(land,sky,smoothstep(-0.03,0.05,R.y))*0.75; }
      #include <opaque_fragment>`)
  }
  return m
}
// 1 body, 3 head, 0 hands and boots: read from the bone that holds each point.
function parts(mesh) {
  const g = mesh.geometry; if (g.attributes.aPart) return
  const I = g.attributes.skinIndex, Wt = g.attributes.skinWeight, a = new Float32Array(I.count), K = mesh.skeleton.bones.map((b) => /Head|Neck/i.test(b.name) ? 3 : /Hand|Foot|Toe/.test(b.name) ? 0 : 1)
  for (let i = 0; i < I.count; i++) { let w = -1; for (let j = 0; j < 4; j++) { const x = Wt.getComponent(i, j); if (x > w) { w = x; a[i] = K[I.getComponent(i, j)] } } }
  const P = g.attributes.position, n = g.attributes.normal; for (let i = 0; i < I.count; i++) if (a[i] === 1) { const y = P.getY(i), k = y > 1.0 ? 0.026 : 0.012; P.setXYZ(i, P.getX(i) - n.getX(i) * k, y - n.getY(i) * k, P.getZ(i) - n.getZ(i) * k) } // a suit, not a sweater
  g.setAttribute('aPart', new THREE.BufferAttribute(a, 1))
}
export class Rider {
  constructor(scene, { ghost = false, look = LOOKS[0] } = {}) {
    this.ghost = ghost; this.look = look; this.lit = { value: 1 }
    this.root = new THREE.Group(); this.tilt = new THREE.Group(); this.root.add(this.tilt); scene.add(this.root)
    this.boardG = new THREE.Group(); this.tilt.add(this.boardG); this.board = makeBoard(look.deck); this.boardG.add(this.board); this.board.children.forEach((m, i) => { this.mark(m); if (!m.material.userData.lit) { m.material.userData.lit = true; dress(m.material, this.lit, m.material.map ? 'deck' : 'board') } })
    this.bones = {}; this.ready = false
    this.initScarf(scene)
  }
  mark(m) { m.castShadow = m.receiveShadow = !this.ghost; if (!this.ghost) m.layers.enable(CAST_NEAR); m.frustumCulled = false }
  async load() {
    const L = new GLTFLoader(), [near, far] = await Promise.all(['/models/rider.glb', '/models/rider-far.glb'].map((u) => L.loadAsync(u)))
    let mat; near.scene.traverse((o) => { if (o.isMesh) mat = o.material }); far.scene.traverse((o) => { if (o.isMesh) o.material = mat })
    this.src = far.scene; this.adopt(cloneSkeleton(near.scene))
  }
  adopt(model) {
    this.tilt.add(model); model.updateMatrixWorld(true)
    model.traverse((o) => {
      if (o.isBone) { const n = o.name.replace(/^mixamorig:?/, ''); this.bones[n] = { o, rq: q(), rp: v() } }
      if (o.isMesh) { this.mark(o); parts(o); o.material = cloth(o.material, this.look); dress(o.material, this.lit, 'cloth') }
    })
    this.root.updateMatrixWorld(true)
    const inv = this.tilt.matrixWorld.clone().invert(), s = v(), m = new THREE.Matrix4()
    for (const b of Object.values(this.bones)) m.multiplyMatrices(inv, b.o.matrixWorld).decompose(b.rp, b.rq, s)
    const par = this.bones.Hips.o.parent; const pq = q(), pp = v()
    m.multiplyMatrices(inv, par.matrixWorld).decompose(pp, pq, s); this.hipParent = { q: pq, p: pp, s: s.x }
    this.gear = new Gear(this.look, (b, g, m) => this.hang(b, g, m)); dress(this.gear.cloth, this.lit, 'cape'); dress(this.gear.hard, this.lit, 'gear')
    this.ready = true
  }
  // Give a bone its rotation T (relative to the T-pose) in board space.
  setBone(name, T, parent) {
    const b = this.bones[name], p = this.bones[parent]
    b.q = T.clone().multiply(b.rq)
    b.o.quaternion.copy((p ? p.q : this.hipParent.q).clone().invert().multiply(b.q))
    if (p) b.p = b.o.position.clone().applyQuaternion(p.q).add(p.p)
    return b
  }
  limb(up, low, end, parent, target, pole, restPole) {
    const B = this.bones, a = B[up], b = B[low], c = B[end]
    const root = a.o.position.clone().applyQuaternion(B[parent].q).add(B[parent].p)
    const l1 = a.rp.distanceTo(b.rp), l2 = b.rp.distanceTo(c.rp)
    const to = target.clone().sub(root); const L = Math.min(to.length(), (l1 + l2) * 0.995); to.normalize()
    const cosA = THREE.MathUtils.clamp((l1 * l1 + L * L - l2 * l2) / (2 * l1 * L), -1, 1)
    const pp = pole.clone().addScaledVector(to, -pole.dot(to)).normalize()
    const knee = root.clone().addScaledVector(to, cosA * l1).addScaledVector(pp, Math.sqrt(1 - cosA * cosA) * l1)
    const foot = root.clone().addScaledVector(to, L)
    const r1 = b.rp.clone().sub(a.rp), r2 = c.rp.clone().sub(b.rp)
    this.setBone(up, frame(knee.clone().sub(root), pp).multiply(frame(r1, restPole).invert()), parent)
    this.setBone(low, frame(foot.clone().sub(knee), pp).multiply(frame(r2, restPole).invert()), up)
  }
  // p: { lean, crouch, air, grab, flail, brake, t, speed }
  pose(p) {
    if (!this.ready) return
    const n = (f, o) => Math.sin(p.t * f + o) * 0.6 + Math.sin(p.t * f * 2.17 + o * 3) * 0.4
    const rough = Math.min(p.speed / 30, 1) * (1 - p.air)
    const cr = THREE.MathUtils.clamp(p.crouch + rough * 0.05 * n(17, 1) + (1 - p.air) * (0.10 + 0.14 * Math.min(p.speed / 30, 1) + Math.abs(p.lean) * 0.22), 0, 1)
    const face = Math.PI / 2                                   // chest over the toe edge
    const hipT = q().setFromAxisAngle(Z, -0.05 + p.lean * 0.10).multiply(rotY(face + 0.28))
    const H = this.bones.Hips
    H.p = v().set(-0.12 - cr * 0.13 - p.lean * 0.05, 0.93 - cr * 0.33 + p.air * 0.02 - 0.42 * THREE.MathUtils.smoothstep(this.blend || 0, 0.2, 1), 0.05 + 0.02 * n(1.3, 2))
    H.q = hipT.clone().multiply(H.rq)
    H.o.quaternion.copy(this.hipParent.q.clone().invert().multiply(H.q))
    H.o.position.copy(H.p).sub(this.hipParent.p).applyQuaternion(this.hipParent.q.clone().invert()).divideScalar(this.hipParent.s)
    // Fold at the waist, open the chest downhill, keep the eyes on the line.
    const bend = 0.20 + cr * 0.62 + p.grab * 0.35
    const spine = (yaw, fold) => {
      const f = v().set(Math.sin(yaw), 0, Math.cos(yaw)), ax = v().crossVectors(Y, f)
      return q().setFromAxisAngle(Z, p.lean * 0.16).multiply(q().setFromAxisAngle(ax, fold)).multiply(rotY(yaw))
    }
    const tw = p.lean * 0.28 + 0.03 * n(1.7, 0)
    this.setBone('Spine', spine(face + 0.38 - tw * 0.3, bend * 0.45), 'Hips')
    this.setBone('Spine1', spine(face + 0.50 - tw * 0.6, bend * 0.75), 'Spine')
    this.setBone('Spine2', spine(face + 0.62 - tw, bend), 'Spine1')
    this.setBone('Neck', spine(face + 0.95, bend * 0.55), 'Spine2')
    this.setBone('Head', spine(face + 1.32 - p.lean * 0.25, 0.10 + bend * 0.12), 'Neck')
    // Feet strapped in
    const ankle = this.bones.LeftFoot.rp.y + 0.03
    const stance = (s, z, yaw) => {
      this.limb(s + 'UpLeg', s + 'Leg', s + 'Foot', 'Hips', v().set(-0.055, ankle, z), v().set(1, 0.05, z * 1.1), Z)
      this.setBone(s + 'Foot', rotY(face + yaw), s + 'Leg'); this.setBone(s + 'ToeBase', rotY(face + yaw), s + 'Foot')
    }
    stance('Left', -STANCE, YAW.front); stance('Right', STANCE, YAW.rear)
    // Arms: leading hand points the way, trailing hand rides high
    const S2 = this.bones.Spine2; this.blend = Math.max(0, (this.blend || 0) - (p.dt || 0) * 1.7)
    const arm = (s, dir, pole) => {
      const sh = s + 'Shoulder'; this.setBone(sh, S2.q.clone().multiply(S2.rq.clone().invert()), 'Spine2')
      const root = this.bones[s + 'Arm'].o.position.clone().applyQuaternion(this.bones[sh].q).add(this.bones[sh].p)
      this.limb(s + 'Arm', s + 'ForeArm', s + 'Hand', sh, root.add(dir), pole, v().set(0, 0, -1))
      const f = this.bones[s + 'ForeArm']; this.setBone(s + 'Hand', f.q.clone().multiply(f.rq.clone().invert()), s + 'ForeArm')
    }
    // Elbows bent and close to the ribs, hands low in front of the hips. They only open up for balance.
    const w = 0.012 + rough * 0.014, fl = p.flail, open = Math.min(Math.abs(p.lean) * 0.4 + p.air * 0.35, 0.6)
    const L = v().set(0.20 - 0.03 * p.lean + w * n(2.3, 1), -0.36 + cr * 0.05 + open * 0.10 + w * n(3.1, 4), -0.13 - open * 0.13)
    const R = v().set(0.19 - 0.03 * p.lean + w * n(2.1, 6), -0.37 + cr * 0.05 + open * 0.12 + w * n(2.9, 8), 0.14 + open * 0.14)
    if (p.grab > 0) { if (p.style < 0) L.lerp(v().set(-0.34, -0.58, 0.05), p.grab); else R.lerp(v().set(0.30, -0.62, -0.06), p.grab) }
    if (fl > 0) { L.lerp(v().set(0.15 + Math.sin(p.t * 7) * 0.2, Math.cos(p.t * 6) * 0.28, -0.36), fl); R.lerp(v().set(0.1 + Math.cos(p.t * 6.5) * 0.2, Math.sin(p.t * 7.5) * 0.28, 0.36), fl) }
    L.setLength(Math.min(L.length(), 0.52)); R.setLength(Math.min(R.length(), p.grab ? 0.58 : 0.50))
    arm('Left', L, v().set(-0.75, -0.45, -0.35)); arm('Right', R, v().set(-0.75, -0.45, 0.35))
    this.boardG.position.set(0, 0, 0); this.boardG.quaternion.identity()
    if (this.blend > 0 && this.up) { // the board swings back under you with the legs
      const k = THREE.MathUtils.smoothstep(this.blend, 0.35, 1), rq = this.root.quaternion.clone().invert(); this.boardG.quaternion.slerp(rq.multiply(this.up.q), k)
    }
    if (this.blend > 0) { // getting up after a fall
      const k = THREE.MathUtils.smoothstep(this.blend, 0, 1); for (const n in this.saved) this.bones[n].o.quaternion.slerp(this.saved[n], k)
    }
  }
  // Drive the skeleton from the ragdoll's points.
  fromRagdoll(rd) {
    const P = rd.p, c = rd.centre, L = (k) => P[k].p.clone().sub(c)
    this.root.position.copy(c); this.root.quaternion.identity(); this.tilt.position.set(0, 0, 0); this.tilt.rotation.set(0, 0, 0)
    this.boardG.position.copy(rd.bp).sub(c); this.boardG.quaternion.copy(rd.bq)
    const ps = L('pL').add(L('pR')).multiplyScalar(0.5), ss = L('sL').add(L('sR')).multiplyScalar(0.5), up = ss.clone().sub(ps).normalize()
    const basis = (l) => { const z = v().crossVectors(l, up).normalize(), x = v().crossVectors(up, z); return q().setFromRotationMatrix(m4.makeBasis(x, up, z)) }
    const Th = basis(L('pL').sub(L('pR'))), Tc = basis(L('sL').sub(L('sR')))
    const H = this.bones.Hips, off = this.bones.LeftUpLeg.rp.clone().add(this.bones.RightUpLeg.rp).multiplyScalar(0.5).sub(H.rp).applyQuaternion(Th)
    H.p = ps.clone().sub(off); H.q = Th.clone().multiply(H.rq); const iq = this.hipParent.q.clone().invert()
    H.o.quaternion.copy(iq).multiply(H.q); H.o.position.copy(H.p).sub(this.hipParent.p).applyQuaternion(iq).divideScalar(this.hipParent.s)
    this.setBone('Spine', Th.clone().slerp(Tc, 0.35), 'Hips'); this.setBone('Spine1', Th.clone().slerp(Tc, 0.7), 'Spine'); this.setBone('Spine2', Tc, 'Spine1')
    const head = q().setFromUnitVectors(Y.clone().applyQuaternion(Tc), L('hd').sub(ss).normalize()).multiply(Tc)
    this.setBone('Neck', Tc.clone().slerp(head, 0.5), 'Spine2'); this.setBone('Head', head, 'Neck')
    const F = Z.clone().applyQuaternion(Tc), bend = (a, m, e, fb) => { const d = e.clone().sub(a).normalize(), k = m.clone().sub(a); k.addScaledVector(d, -k.dot(d)); return k.lengthSq() > 4e-4 ? k.normalize() : fb }
    for (const [s, k] of [['Left', 'L'], ['Right', 'R']]) {
      this.setBone(s + 'Shoulder', Tc, 'Spine2')
      this.limb(s + 'Arm', s + 'ForeArm', s + 'Hand', s + 'Shoulder', L('h' + k), bend(L('s' + k), L('e' + k), L('h' + k), F.clone().negate()), v().set(0, 0, -1))
      const f = this.bones[s + 'ForeArm']; this.setBone(s + 'Hand', f.q.clone().multiply(f.rq.clone().invert()), s + 'ForeArm')
      this.limb(s + 'UpLeg', s + 'Leg', s + 'Foot', 'Hips', L('f' + k), bend(L('p' + k), L('k' + k), L('f' + k), F), Z)
      const F2 = rd.bq.clone().multiply(rotY(Math.PI / 2 + (s === 'Left' ? YAW.front : YAW.rear))); this.setBone(s + 'Foot', F2, s + 'Leg'); this.setBone(s + 'ToeBase', F2, s + 'Foot')
    }
    this.saved = {}; for (const n in this.bones) this.saved[n] = this.bones[n].o.quaternion.clone()
  }
  getUp() { this.boardG.updateWorldMatrix(true, false); this.up = { p: v().setFromMatrixPosition(this.boardG.matrixWorld), q: q().setFromRotationMatrix(this.boardG.matrixWorld) }; this.blend = 1; this.boardG.position.set(0, 0, 0); this.boardG.quaternion.identity() }
  hang(bone, geo, mat, tag) { // geo is modelled around the T-pose: undo the bone's rest place, then let it follow
    const b = this.bones[bone], m = new THREE.Mesh(geo, mat); m.matrixAutoUpdate = false; m.matrix.compose(b.rp, b.rq, new THREE.Vector3().setScalar(this.hipParent.s)).invert(); b.o.add(m); this.mark(m); if (mat.map) m.receiveShadow = false; return m
  }
  initScarf(scene) {
    this.scReady = false; this.cape = new Cape(); this.roots = capeRoots.map(() => v()); const m = capeMaterial(this.look.cape, this.look.trim, 1); dress(m, this.lit, 'capeHem')
    this.scarf = new THREE.Mesh(this.cape.geo, m); scene.add(this.scarf); this.mark(this.scarf); this.scarf.receiveShadow = false
  }
  updateScarf(dt, vel, t) {
    if (!this.ready) return
    const at = (n) => v().setFromMatrixPosition(this.bones[n].o.matrixWorld), S = this.bones.Spine2; if (!this.scReady) { this.cape.ok = false; this.scReady = true }
    this.rootM ||= m4.clone().compose(S.rp, S.rq, new THREE.Vector3().setScalar(this.hipParent.s)).invert(); m4.multiplyMatrices(S.o.matrixWorld, this.rootM); this.roots.forEach((r, i) => r.copy(capeRoots[i]).applyMatrix4(m4))
    const neck = at('Neck'), hips = at('Hips'), head = at('Head'), cap = (a, b, r) => [a.x, a.y, a.z, b.x, b.y, b.z, r]; head.y += 0.1
    const body = [cap(hips, neck, 0.195), cap(head, head, 0.2)]; for (const s of ['Left', 'Right']) body.push(cap(at(s + 'Arm'), at(s + 'ForeArm'), 0.082), cap(at(s + 'UpLeg'), at(s + 'Leg'), 0.12), cap(at(s + 'Leg'), at(s + 'Foot'), 0.095))
    const sp = vel.length(), back = sp > 0.5 ? v().copy(vel).multiplyScalar(-1 / sp) : v().set(0, 0, 1)
    this.cape.step(dt, t, this.roots, vel, body, v().setFromMatrixPosition(this.root.matrixWorld), v().setFromMatrixColumn(this.root.matrixWorld, 1), back)
  }
}
