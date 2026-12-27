import * as THREE from 'three'
import { height, setSeed, sheltered, villageD } from './terrain.js'
import { ground, ramps , at } from './ground.js'
import { outline, push } from './hull.js'
import { SUN, SUN_COLOR, airUniforms } from './atmosphere.js'
import { Cascades } from './cascades.js'
import { Shadows } from './shadows.js'
import { Trail } from './trail.js'
import { createSand, LOW, spot } from './sand.js'
import { Ragdoll } from './ragdoll.js'
import { clone as cloneSkeleton } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { Others } from './net.js'
import { createSky } from './sky.js'
import { Post } from './post.js'
import { Rider } from './rider.js'
import { Ride } from './physics.js'
import { Props } from './props.js'
import { People } from './people.js'
import { Bots } from './bots.js'
import { Birds } from './birds.js'
import { Creature } from './creature.js'
import { Beasts } from './beasts.js'
import { Storm } from './storm.js'
import { Dust } from './dust.js'
import { Sound } from './audio.js'

const $ = (s) => document.querySelector(s), V3 = (x, y, z) => new THREE.Vector3(x, y, z), { clamp, lerp, damp, smoothstep } = THREE.MathUtils
const renderer = new THREE.WebGLRenderer({ canvas: $('#c'), powerPreference: 'high-performance', antialias: false })
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.info.autoReset = false

// --- quality: guess from the graphics card, then follow the frame rate
const gl = renderer.getContext(), dbg = gl.getExtension('WEBGL_debug_renderer_info'), gpu = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : ''
const TIERS = [{ cap: 0.8, msaa: 0, rays: false, wide: 3, bloom: 4 }, { cap: 1, msaa: 2, rays: true, wide: 2, bloom: 5 }, { cap: 1.5, msaa: 4, rays: true, wide: 1, bloom: 6 }]
let ask = { low: 0, mid: 1, high: 2 }[new URLSearchParams(location.search).get('q') || localStorage.getItem('erg-q')]
let tier = ask ?? (/SwiftShader|llvmpipe|Mali|Adreno [1-6]|Intel.*(HD|UHD)/i.test(gpu) ? 0 : /Intel|Radeon\(TM\) Graphics|Vega|MX\d|GTX (7|9|10)/i.test(gpu) ? 1 : 2)
LOW.on = tier === 0
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(62, 1, 0.12, 9000)

// One new line down the dunes per day, the same for everybody.
const day = Math.floor(Date.now() / 864e5), qs = new URLSearchParams(location.search)
const seed = Math.abs(Math.floor(+(qs.get('seed') || day))) || day; setSeed(seed)

const cas = new Cascades(renderer), sh = new Shadows(), trail = new Trail(), post = new Post(renderer)
const sand = createSand(cas, sh, trail); scene.add(sand, createSky())
const dust = new Dust(scene), props = new Props(scene, cas, sh), storm = new Storm(scene), creature = new Creature(scene, cas, sh, dust), rider = new Rider(scene), sound = new Sound(), ride = new Ride(), rag = new Ragdoll(rider), others = new Others(scene, day, seed), birds = new Birds(scene, sound), beasts = new Beasts(scene, cas, sh, dust), people = props.people = new People(scene, cas, sh)

const sun = new THREE.DirectionalLight(SUN_COLOR, 4.6); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.012
Object.assign(sun.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2, near: 1, far: 30 })
scene.add(sun, sun.target, new THREE.HemisphereLight(0x9db4e8, 0xe0a070, 2.5))
const fill = new THREE.DirectionalLight(0xffd9b8, 0.55); scene.add(fill, fill.target)

others.cam = cam; others.sunlit = sunlit
let redraw = true, W = 0, H = 0, scale = Math.min(devicePixelRatio, TIERS[tier].cap)
function resize() {
  W = innerWidth; H = innerHeight; cam.aspect = W / H
  renderer.setPixelRatio(1); renderer.setSize(Math.max(2, Math.round(W * scale)), Math.max(2, Math.round(H * scale)), false)
  post.tier(TIERS[tier]); post.setSize(renderer.domElement.width, renderer.domElement.height); redraw = true
}
addEventListener('resize', resize); resize()

// --- input
const keys = {}, inp = { steer: 0, flip: 0, tuck: false, brake: false, look: false }
const map = { ArrowLeft: 'l', KeyA: 'l', KeyQ: 'l', ArrowRight: 'r', KeyD: 'r', ArrowUp: 'u', KeyW: 'u', KeyZ: 'u', ArrowDown: 'd', KeyS: 'd', Space: 'j', KeyC: 'c' }
addEventListener('keydown', (e) => {
  if (e.code === 'Escape' && !e.repeat && S.mode === 'play') return pause(!S.paused)
  if (S.paused) return menuKey(e)
  if (map[e.code]) { keys[map[e.code]] = true; e.preventDefault() }
  if (e.repeat) return
  if ((e.code === 'Space' || e.code === 'Enter') && (S.mode === 'title' || (S.mode === 'over' && S.t > 0.6))) { begin(); keys.j = false }
  if (e.code === 'KeyM') { sound.toggle(); labels() }
  if (e.code === 'KeyR' && S.mode === 'play') begin()
})
addEventListener('keyup', (e) => { if (map[e.code]) keys[map[e.code]] = false })
addEventListener('blur', () => { for (const k in keys) keys[k] = false })
const touch = new Map()
const tset = () => { const a = [...touch.values()]; keys.l = a.some((x) => x < 0.3); keys.r = a.some((x) => x > 0.7); keys.j = a.some((x) => x >= 0.3 && x <= 0.7) }
$('#c').addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') return; touch.set(e.pointerId, e.clientX / W); tset() })
for (const n of ['pointerup', 'pointercancel']) addEventListener(n, (e) => { touch.delete(e.pointerId); tset() })
function readInput() {
  const g = navigator.getGamepads?.()[0], ax = g && Math.abs(g.axes[0]) > 0.15 ? g.axes[0] : 0, ay = g && Math.abs(g.axes[1]) > 0.35 ? g.axes[1] : 0
  inp.steer = clamp((keys.r ? 1 : 0) - (keys.l ? 1 : 0) + ax, -1, 1)
  inp.flip = clamp((keys.d ? 1 : 0) - (keys.u ? 1 : 0) + ay, -1, 1)
  inp.tuck = !!(keys.j || g?.buttons[0]?.pressed); inp.brake = !!keys.d || ay > 0.5; inp.look = !!(keys.c || g?.buttons[3]?.pressed)
}
// Rides behind the title, and tests the game.
function route(r, off, fun = 1) { // the heading that follows the street, misses what is in the way and likes ramps
  const d = r.d, x = r.pos.x, st = props.villages.street(d + 14, x); let want = st !== null ? clamp((st + off * 0.6 - x) * 0.06, -0.6, 0.6) : clamp(Math.sin(d * 0.013 + off) * 0.5 - (x - off * 4) * 0.002, -0.7, 0.7)
  if (fun) for (const R of ramps) { const a = R.d - d, o = R.x - x; if (a > 4 && a < 75 && Math.abs(o) < 4 + a * 0.45) { want = clamp(Math.atan2(o, a) + (a < 14 ? R.yaw * 0.6 : 0), -0.8, 0.8); break } }
  for (const c of props.colliders) { const a = c.d - d; if (a > -2 && a < 50 && c.top > r.pos.y - 1 && Math.abs(c.x - x) < 60) { if (st !== null && c.box) continue; const px = x + Math.tan(r.yaw) * a, o = px - c.x, q = c.r + 2.4; if (Math.abs(o) < q) want += (o >= 0 ? 1 : -1) * (q - Math.abs(o)) / q * (1.7 - a / 45) } }
  return want
}
const ap = { s: 0, tuck: 0, trick: 0 }
function autopilot(dt) {
  const d = ride.d, x = ride.pos.x; let want = route(ride, 6)
  if (creature.state === 'lock' || creature.state === 'leap') want = creature.T.x > x ? -0.75 : 0.75
  inp.brake = inp.look = false; inp.flip = 0
  if (ride.ground) {
    inp.steer = clamp((want - ride.yaw) * 2.6, -1, 1); ap.trick = 0
    const h0 = height(x, d + 7), h1 = height(x, d + 24); inp.tuck = Math.abs(inp.steer) < 0.35 && (h0 - h1) / 17 < 0.55
  } else {
    if (!ap.trick) { const drop = ride.pos.y - height(x, d + 30); ap.trick = drop > 12 ? 1 + (Math.floor(d) % 3) : 4 }
    const done = Math.abs(ride.spin) > 5.0, fd = Math.abs(ride.flip) > 4.7
    inp.steer = ap.trick === 1 && !done ? 1 : 0; inp.flip = ap.trick === 2 && !fd ? 1 : 0; inp.tuck = ap.trick === 3
  }
}

// --- run state
const S = { mode: 'title', t: 0, time: 0, gap: 150, slow: 1, storm: 0, flash: 0, near: new Set(), top: 0, nextGiant: 430, nextRide: 640, nextHunt: 1700, shake: 0, start: 0, weather: 0, bolt: 3, paused: false, pk: 0, still: 0 }
const mode = (m) => { S.mode = m; S.t = 0; document.body.className = m }
function begin() { S.paused = false; S.pk = 0; document.documentElement.classList.remove('paused'); sound.start(); sound.hush(0); restart(); mode('play') }
function restart() {
  ride.reset(0); trail.reset(); rider.scReady = false; props.reset(); creature.stop(); S.near.clear(); S.fall = 0; post.first = true; camS.init = false; S.focus = null; S.cheerT = -99; S.runT = 0; S.lastHit = 0
  Object.assign(S, { gap: 150, storm: 0, flash: 0, top: 0, nextGiant: 430, nextRide: 640, nextHunt: 1700, weather: 0, slow: 1, shake: 0, start: ride.d })
  rag.on = false; rider.show(true); rider.getUp(); rider.blend = 0; others.begin(); bots.begin(ride.pos); birds.reset(); beasts.reset(); camS.worm = 0
}
// A good moment gives a little speed, spread over a second. No sound, nothing on the screen.
function cheer(k) { ride.boost(k) }
function finish(why = 'The storm took you') {
  if (S.mode !== 'play') return
  if (why !== 'Swallowed') { ride.down = 1; ride.ground = false; ride.rail = null; rag.start(ride.vel, 1); puff(46, 7, 0.5) } // the wind picks you up
  mode('over'); $('#why').textContent = why; others.end(Math.round(ride.d - S.start))
}
function events() {
  for (const e of ride.events.splice(0)) {
    if (e.type === 'pop') { puff(12, 3, 0.35); sound.jump(e.k, ride.onRamp || ride.wasRamp) }
    if (e.type === 'rail') { sound.wood(4); S.shake = Math.max(S.shake, 0.25) }
    if (e.type === 'grind' && e.len > 5) cheer(1.5)
    if (e.type === 'clip') { puff(8 + Math.round(e.k * 2), 3 + e.k * 0.2, 0.4); sound.knock(e.k); S.shake = Math.max(S.shake, Math.min(0.15 + e.k * 0.05, 0.7)) }
    if (e.type === 'crash') fall(e.k)
    if (e.type === 'land') {
      puff(Math.round(5 + e.impact * 2.4), 2 + e.impact * 0.5, 0.3); sound.land(e.impact, !!at.ramp); S.shake = Math.max(S.shake, e.impact * 0.04)
      if (e.flips || e.half || e.grab > 0.35) cheer(1.5 + e.flips + e.half * 0.5); 
    }
  }
}
// Hit something hard: you come off, roll in the sand, and get back up by yourself. The storm keeps coming, only slower.
function fall(k) {
  if (rag.on || ride.down > 0) return
  ride.down = 1; ride.ground = false; ride.rail = null; S.fall = 0; rag.start(ride.vel, 0.35 + Math.min(k, 26) * 0.022); puff(20 + Math.round(k), 5, 0.5); sound.knock(k); S.shake = Math.min(0.5 + k * 0.03, 1.2)
}
function standUp(dt) {
  S.fall += dt; const v = rag.velocity().length();
  if (S.fall < 1.4 || (v > 2.5 && S.fall < 2.8)) return
  const c = rag.centre; let x = c.x, d = -c.z
  const L = nearby(x, d, 14), free = (X, D) => !L.some((o) => touch3(o, X, D, 0.7, c.y - 0.2))
  if (!free(x, d)) search: for (let q = 0.4; q < 9; q += 0.4) for (let a = 0; a < 12; a++) { const X = x + Math.cos(a * 0.524) * q, D = d + Math.sin(a * 0.524) * q; if (free(X, D)) { x = X; d = D; break search } } // the closest clear sand
  let yaw = 0, best = 1e9; for (const a of [0, 0.5, -0.5, 1, -1]) { let q = Math.abs(a) * 2; for (const o of L) for (const t of [3, 6, 10]) if (touch3(o, x + Math.sin(a) * t, d + Math.cos(a) * t, 0.8, c.y)) q += 12 - t; if (q < best) { best = q; yaw = a } }
  rag.on = false; ride.pos.y = c.y; ride.recover(x, d, yaw); rider.getUp(); trail.add(x, d, { ...cut, k: 0 })
}
const bots = new Bots({ route, rails: () => props.rails, bump: (r) => bump(r), puff: (...a) => puff(...a), square: (d, x) => props.villages.square(d, x) })
function puff(n, k, a, who = ride) {
  const p = who.pos, v = who.vel
  for (let i = 0; i < n; i++) { const r = Math.random() * 6.28, s = Math.random() * k; dust.emit(p.x + Math.cos(r) * 0.4, p.y + 0.15, p.z + Math.sin(r) * 0.6, v.x * 0.55 + Math.cos(r) * s, 0.8 + Math.random() * k * 0.6, v.z * 0.55 + Math.sin(r) * s, 0.5 + Math.random() * 1.1, 0.6 + Math.random() * 0.9, a * 0.7) }
}
// Sand off the edge: a low haze always, and in a hard turn a sheet that stands up beside the board.
const jet = { haze: 0, sheet: 0, plume: 0 }, R1 = () => Math.random(), R2 = () => Math.random() - 0.5
function spray(dt) {
  if ((!ride.ground && !ride.rail) || ride.down > 0 || ride.onRamp || creature.riding) return
  const p = ride.pos, v = ride.vel, sp = ride.speed, turn = Math.abs(ride.lean) * Math.min(sp / 14, 1.6), skid = cut.across * Math.min(sp / 14, 1.5) * (inp.brake ? 1 : 0.35), carve = Math.min(turn + skid, 1.9)
  const side = -Math.sign(ride.lean || 1), f = v.clone().normalize(), rx = -f.z, rz = f.x, h = ride.yaw + ride.revert + ride.skid, bx = Math.sin(h), bz = -Math.cos(h), up = ride.n
  const spot = (t, o, b) => [p.x + bx * t - v.x * b + rx * side * o, p.y + 0.05 - v.y * b, p.z + bz * t - v.z * b + rz * side * o]
  jet.haze += dt * (24 + sp * 3 + carve * 90); jet.sheet += dt * Math.max(carve - 0.22, 0) * 900
  jet.plume = carve > 0.3 ? jet.plume + dt * (carve - 0.2) * 300 * (LOW.on ? 0.5 : 1) : 0
  while (jet.plume > 1) { // the cloud that hangs behind a hard turn
    jet.plume--; const q = R1(), out = (1.2 + sp * 0.075) * (0.3 + q) * Math.min(carve, 1.3) * side, [x, y, z] = spot(-0.5 + R2() * 0.5, 0.15, dt * R1())
    dust.emit(x, y + 0.05, z, v.x * 0.96 + rx * out + R2() * 1.6, v.y * 0.96 + 0.8 + (1 - q) * (1.8 + sp * 0.05) * carve, v.z * 0.96 + rz * out + R2() * 1.6, 0.30 + R1() * 0.55, 0.45 + R1() * 0.55, 0.42 + Math.min(carve, 1) * 0.3, 0, 1)
  }
  while (jet.haze > 1) {
    jet.haze--; const out = (0.6 + R1() * 2.4) * carve * side, [x, y, z] = spot(R2() * 1.3, 0.1, dt * R1())
    dust.emit(x, y, z, v.x * 0.4 + rx * out + R2() * 1.4, v.y * 0.4 + 0.6 + R1() * (0.8 + carve * 1.6), v.z * 0.4 + rz * out + R2() * 1.4, 0.24 + R1() * 0.5 * (0.6 + carve), 0.45 + R1() * 0.8, 0.09 + Math.min(carve, 1) * 0.12, 0)
  }
  while (jet.sheet > 1) { // most of it leaves from the back foot
    jet.sheet--; const q = R1(), grain = R1() < 0.72, k = 0.55 + q * 0.75, out = (1.6 + sp * 0.13) * k * carve * side * (skid > turn ? R2() * 1.6 : 1), lift = (1.3 + sp * 0.14) * k * Math.min(carve, 1.3), push = skid > turn ? 0.85 : 0.52
    const [x, y, z] = spot(-0.62 + Math.pow(R1(), 1.6) * 1.15, 0.06, dt * R1())
    dust.emit(x, y, z, v.x * push + rx * out + up.x * lift + R2() * 0.9, v.y * push + lift + R2() * 0.7, v.z * push + rz * out + up.z * lift + R2() * 0.9, grain ? 0.014 + R1() * R1() * 0.05 : 0.13 + R1() * 0.30, grain ? 0.6 + R1() * 0.6 : 0.35 + R1() * 0.55, grain ? 0.95 : 0.34, grain ? 1 : 0)
  }
}

// --- camera
const camS = { init: false, dir: V3(0, 0, -1), pos: V3(), look: V3(), roll: 0, fov: 62, back: 0, beast: 0, vel: V3() }
// Do not put the camera inside a house: how much of the arm is free
function clearArm(p, arm) {
  const L = nearby(p.x + arm.x / 2, -(p.z + arm.z / 2), 5)
  for (let t = 0.04; t <= 1.01; t += 0.06) { const x = p.x + arm.x * t, d = -(p.z + arm.z * t), y = p.y + arm.y * t; for (const c of L) if ((c.box || (c.r > 0.9 && t > 0.75)) && touch3(c, x, d, Math.min(0.38, 0.08 + t), c.box ? y - 0.4 : y - 0.9)) return Math.max(t - 0.08, 0.02) }
  return 1
}
function camera(dt, beast) {
  const p = S.focus, v = ride.vel, sp = ride.speed, prev = cam.position.clone()
  if (creature.eaten && S.mode === 'over') { // cut to the side, sun behind the animal
    const T = creature.T, h = creature.hunter.head, x = T.x + 40, d = T.d - 12; cam.position.set(x, Math.max(height(x, d) + 2.5, creature.hunter.gA + 3) + S.t * 0.5, -d)
    if (!S.eatCut) { S.eatCut = true; post.first = true; camS.look.copy(h) }
    camS.look.lerp(h, 1 - Math.exp(-dt * 7)); S.shake *= Math.exp(-dt * 4); cam.position.y += Math.sin(S.time * 53) * S.shake * 0.12
    cam.up.set(0, 1, 0); cam.lookAt(camS.look.x, camS.look.y - 3, camS.look.z); cam.fov = 48
  } else if (S.mode === 'title') {
    const a = S.time * 0.10 + 2.5, d = V3(Math.sin(a) * 5.4, 0, Math.cos(a) * 5.4); cam.position.copy(p).add(d); cam.position.y = Math.max(height(cam.position.x, -cam.position.z) + 0.75, p.y + 1.15)
    cam.up.set(0, 1, 0); cam.lookAt(p.x, p.y + 1.35, p.z); cam.fov = 58; camS.init = false
  } else {
    // A calm operator on the slope behind you. The frame follows the hill and turns only half as much as you do,
    // so you carve from one side of the picture to the other instead of being pinned to its centre.
    const vy = Math.atan2(v.x, -v.z), first = !camS.init, K = (r) => (first ? 1 : 1 - Math.exp(-dt * r)), mix = (k, to, r) => (camS[k] = first ? to : camS[k] + (to - camS[k]) * K(r))
    if (first) { camS.beast = 0; camS.arm = 1; camS.lift = 0; camS.fov = 62 }
    mix('turn', inp.look ? vy + Math.PI : vy * 0.62, inp.look ? 9 : 2.1); const F = V3(Math.sin(camS.turn), 0, -Math.cos(camS.turn)), RR = V3(-F.z, 0, F.x)
    const gp = ground(p.x, -p.z, p.y + 1), high = Math.max(p.y - gp, 0), fall = (gp - height(p.x + F.x * 20, -(p.z + F.z * 20))) / 20
    mix('fall', clamp(fall, -0.15, 0.75), 1.7); camS.beast = damp(camS.beast, beast, 2.4, dt)
    mix('off', clamp(v.dot(RR) * 0.17, -2.2, 2.2), 2.3) // how far you may run ahead of the frame
    mix('rise', ride.ground ? 0 : clamp(v.y * 0.05 + 0.25, -0.35, 0.7), 2.6); mix('back', ride.ground ? 0 : Math.min(high * 0.16, 2.6), 2)
    mix('worm', creature.riding ? smoothstep(creature.rise, 0.1, 1) : creature.state === 'ride' ? 0.35 : 0, 1.5); const dist = 4.9 + Math.min(sp, 36) * 0.018 + camS.back + camS.beast * 1.5 + camS.worm * 5.2, anchor = p.clone().addScaledVector(RR, -camS.off); anchor.y -= camS.rise
    const want = anchor.clone().addScaledVector(F, -dist); want.y += 1.95 + camS.fall * dist * 0.72 + camS.back * 0.25 - camS.beast * 0.9 + camS.worm * 3.2
    // The sand behind you may stand higher than you: rise a little, then come closer, never jump
    let lift = 0, arm = 1; const eye = p.clone().add(V3(0, 1, 0)), clear = (l, a) => { for (const t of [0.35, 0.55, 0.75, 1]) { const q = a * t, x = lerp(eye.x, want.x, q), z = lerp(eye.z, want.z, q); if (lerp(eye.y, want.y + l, q) < ground(x, -z, p.y + 3) + 0.25 + 0.55 * t) return false } return true }
    while (lift < 2.75 && !clear(lift, 1)) lift += 0.25; while (arm > 0.4 && !clear(lift, arm)) arm -= 0.05
    camS.lift = damp(camS.lift, lift, lift > camS.lift ? 7 : 1.6, dt); want.y += camS.lift
    arm = Math.min(arm, clearArm(eye, want.clone().sub(eye))); camS.arm = arm < camS.arm ? arm : damp(camS.arm, arm, 1.8, dt)
    cam.position.lerpVectors(eye, want, camS.arm); if (camS.arm < 0.3) cam.position.y += (0.3 - camS.arm) * 5; const gy = ground(cam.position.x, -cam.position.z, cam.position.y + 1) + 0.6; if (cam.position.y < gy) cam.position.y = gy; camS.init = true
    const L = anchor.clone().addScaledVector(F, 9 + camS.worm * 9); L.y += 1.15 - camS.worm * 1.6 - camS.fall * 9 * 0.72 - camS.back * 0.6 + camS.beast * 5.5 - ride.sus * 0.12
    if (creature.cinematic && creature.giant.on) camS.watch = damp(camS.watch || 0, 0.42 * beast, 3, dt); else camS.watch = damp(camS.watch || 0, 0, 3, dt)
    if (camS.watch > 0.005 && creature.giant.on) { const g = creature.giant.path[creature.giant.path.length >> 1], a = g.clone().sub(p); a.z = Math.min(a.z, -12); a.normalize().multiplyScalar(9).add(p); L.lerp(a, camS.watch) }
    S.shake *= Math.exp(-dt * 4.5); const j = S.shake * 0.12 + S.storm * 0.03
    cam.position.x += (Math.sin(S.time * 47) + Math.sin(S.time * 31)) * j * 0.5; cam.position.y += (Math.sin(S.time * 53) + Math.sin(S.time * 37)) * j * 0.5
    camS.roll = damp(camS.roll, -ride.lean * 0.035, 3, dt); cam.up.set(Math.sin(-camS.roll), Math.cos(camS.roll), 0); cam.lookAt(L)
    camS.fov = damp(camS.fov, 55 + smoothstep(sp, 9, 38) * 10 + camS.beast * 8, 3, dt); cam.fov = camS.fov
  }
  cam.updateProjectionMatrix(); cam.updateMatrixWorld()
  camS.vel.copy(cam.position).sub(prev).divideScalar(Math.max(dt, 1e-3)); if (camS.vel.length() > 120) camS.vel.set(0, 0, 0)
}

// --- pause: time runs down, light crosses the picture, then the menu comes in line by line
const NAMES = ['Low', 'Medium', 'High'], items = () => [...document.querySelectorAll('#pause button')]
function labels() { $('#p-sound i').textContent = sound.muted ? 'Off' : 'On'; $('#p-pic i').textContent = NAMES[tier] }
function pause(on) {
  if (S.mode !== 'play' || on === S.paused) return
  S.paused = on; for (const k in keys) keys[k] = false; touch.clear(); labels(); document.documentElement.classList.toggle('paused', on)
  if (on) { sound.whoosh(); $('#p-go').focus({ preventScroll: true }) } else document.activeElement?.blur()
}
function menuKey(e) {
  const L = items(), i = L.indexOf(document.activeElement), n = { ArrowDown: 1, KeyS: 1, ArrowUp: -1, KeyW: -1 }[e.code]
  if (n) { e.preventDefault(); L[(i + n + L.length) % L.length].focus() } else if (e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); if (!e.repeat) L[Math.max(i, 0)].click() } else if (e.code === 'KeyM' && !e.repeat) { sound.toggle(); labels() }
}
function picture() { // cycle the quality and remember it
  tier = (tier + 1) % 3; ask = tier; localStorage.setItem('erg-q', ['low', 'mid', 'high'][tier]); scale = Math.min(devicePixelRatio, TIERS[tier].cap)
  sand.traverse((o) => { if (o.isMesh) { const D = o.material.defines; if (tier === 0) D.LOW = 1; else delete D.LOW; o.material.needsUpdate = true } }); resize(); labels()
}
$('#p-go').onclick = () => pause(false); $('#p-again').onclick = () => begin(); $('#p-sound').onclick = () => { sound.toggle(); labels() }; $('#p-pic').onclick = picture
$('#p-quit').onclick = () => { begin(); mode('title'); $('#go').focus({ preventScroll: true }) }; $('#hold').onclick = () => pause(true)
for (const b of items()) b.onkeyup = (e) => e.preventDefault() // already handled on the way down
for (const b of items()) b.onpointerenter = () => b.focus({ preventScroll: true })
$('#pause').append($('#menu dl').cloneNode(true)); $('#pause #mute')?.removeAttribute('id')

// --- main step
const cut = { w: 0.14, side: 0, depth: 0.05, k: 0, across: 0, skew: 0 } // the mark the board is leaving right now
const Qg = new THREE.Quaternion(), Qy = new THREE.Quaternion(), Y = V3(0, 1, 0), pose = { crouch: 0.3, lean: 0, air: 0, grab: 0, flail: 0 }
let vis = 1
function sunlit(p) { const h = Math.hypot(SUN.x, SUN.z), r = SUN.y / h; let s = 1; for (let t = 2; t < 260; t *= 1.28) s = Math.min(s, 0.5 + (0.5 * (p.y + 0.9 + r * t - height(p.x + (SUN.x / h) * t, -(p.z + (SUN.z / h) * t)))) / (0.05 * t + 0.3)); return clamp(s, 0, 1) }
function step(raw) {
  const real = Math.min(raw, 0.05)
  S.slow = damp(S.slow, S.mode === 'over' ? 0.4 : 1, 4, real)
  const dt = real * S.slow; S.time += dt; S.t += real; airUniforms.uTime.value = S.time
  if (S.mode === 'title') sound.load()
  if (S.mode === 'play' && !S.auto) readInput(); else autopilot(dt)
  const n = Math.max(1, Math.ceil(dt / (1 / 120)))
  close = nearby(ride.pos.x, ride.d, 4 + ride.speed * 0.12)
  if (creature.state === 'ride') onWorm(dt)
  if (!creature.riding) for (let i = 0; i < n; i++) { ride.step(dt / n, inp); events(); if (S.mode !== 'title') bump(ride, close) } // walls are checked as often as the ground
  if (S.mode === 'title') S.shake = 0
  if (rag.on) { // the body leads, the ride follows
    rag.step(dt); const c = rag.centre; ride.pos.copy(c); ride.pos.y = Math.max(c.y - 0.25, ground(c.x, -c.z, c.y)); ride.vel.copy(rag.velocity());
    if (rag.hit > 2.5) { puff(5, 3, 0.35); if (S.time - (S.lastHit || 0) > 0.2) { sound.tumble(rag.hit); S.lastHit = S.time } }
  }
  if (rag.on && S.mode === 'play') standUp(dt)
  const p = ride.pos, d = ride.d, sp = ride.speed
  if (!S.focus) S.focus = p.clone(); S.focus.x = p.x; S.focus.z = p.z; S.focus.y = rag.on ? damp(S.focus.y, p.y, 9, dt) : damp(S.focus.y, p.y, 22, dt); if (Math.abs(S.focus.y - p.y) > 4) S.focus.y = p.y
  props.update(d, p.x); ride.rails = props.rails; spray(dt)
  const across = Math.abs(Math.sin(ride.yaw + ride.revert + ride.skid - Math.atan2(ride.vel.x, -ride.vel.z))), bite = clamp(Math.abs(ride.lean) * 1.3 + across * 0.8, 0, 1)
  cut.w = damp(cut.w, 0.12 + 0.62 * across, 14, dt); cut.side = damp(cut.side, -clamp(ride.lean * 1.5, -1, 1), 10, dt); cut.depth = damp(cut.depth, 0.045 + bite * 0.085 + Math.min(ride.sus, 0.5) * 0.12, 12, dt); cut.k = !creature.riding && ride.ground && ride.down <= 0 && !ride.onRamp ? 1 : 0; cut.across = across
  const phi = ride.yaw + ride.revert + ride.skid - Math.atan2(ride.vel.x, -ride.vel.z); cut.skew = damp(cut.skew, across > 0.25 ? clamp(Math.cos(phi) / Math.sin(phi), -1, 1) : 0, 14, dt)
  trail.add(p.x, d, cut)
  if (S.mode === 'title' && Math.abs(p.x) > 400) restart()

  if (S.mode === 'play') {
    S.top = Math.max(S.top, sp); const run = d - S.start, pace = (11 + 7 * (1 - Math.exp(-run / 4200))) * (rag.on ? 0.3 : 1)
    S.gap = Math.min(S.gap + (-ride.vel.z - pace * (1 - 0.62 * sheltered(p.x, d))) * dt, 180); if (S.gap <= 0) finish()
    if (!creature.active) {
      if (run > S.nextGiant && props.villages.street(d + 60, p.x) === null && ride.ground) { S.nextGiant = run + 3400; creature.startGiant(p, ride.vel) }
      else if (run > S.nextRide && ride.ground && !ride.rail && ride.down <= 0 && !rag.on && openRun(d, p.x)) { S.nextRide = run + 1800; S.nextGiant = Math.max(S.nextGiant, run + 1200); S.nextHunt = Math.max(S.nextHunt, run + 900); creature.startRide(p, ride.vel) }
      else if (run > S.nextHunt && props.villages.street(d + 90, p.x) === null && ride.ground && ride.down <= 0) { S.nextHunt = run + Math.max(420, 900 - run * 0.05); creature.startHunt(p) }
    }
  }
  // Weather comes in fronts along the route, so everybody meets the same ones
  const run = d - S.start, wx = S.mode === 'play' ? Math.max(smoothstep(vn1(run / 620), 0.52, 0.72) * smoothstep(run, 2000, 2300), smoothstep(run, 1350, 1500) * smoothstep(1830, run, run + 160)) * (creature.state === 'ride' ? 0 : 1) : 0
  S.weather = damp(S.weather, wx, 0.7, dt); ride.wind = Math.sin(S.time * 0.7) * Math.sin(S.time * 1.9 + 1) * S.weather * 4.5
  airUniforms.uFlash.value *= Math.exp(-dt * 9); if ((S.weather > 0.5 || (S.mode === 'play' && S.gap < 45)) && (S.bolt -= dt) < 0) { S.bolt = 3 + Math.random() * 7; airUniforms.uFlash.value = 0.35 + Math.random() * 0.5; sound.thunder(0.4 + Math.random() * 1.6) }
  const beastNow = creature.update(dt, p, ride.vel, ride.ground || !!ride.rail), beast = beastNow.drama, ev = beastNow.event
  if (ev === 'rumble' || ev === 'hunt') { S.shake = Math.max(S.shake, 0.5); }
  if (ev === 'call') { sound.call(); S.shake = 0.9 }
  if (ev === 'lunge') { sound.roar(); S.shake = 1 }
  if (ev === 'dodged') { sound.snap(); if (ride.down <= 0) cheer(4) }
  if (ev === 'eaten' && S.mode === 'play') { sound.snap(); S.shake = 1; rag.on = false; ride.down = 9; ride.ground = false; ride.vel.multiplyScalar(0.05); puff(40, 9, 0.5); finish('Swallowed'); S.eatCut = false; document.body.className = 'eat' }
  if (creature.eaten && S.mode === 'over') { p.lerp(creature.maw, 1 - Math.exp(-dt * 22)); if (creature.hunter.u.uJaw.value < 0.3) rider.show(false); if (S.t > 1.9) document.body.className = 'over' }
  if (creature.state === 'lock' && Math.random() < dt * 12) S.shake = Math.max(S.shake, 0.22)
  if (S.mode !== 'title') bots.update(dt, ride, S); people.update(dt, p, ride.vel, S.time); birds.update(dt, p, ride.vel); beasts.update(dt, p, ride.vel, solidAt)
  others.update(dt, real, ride, S.mode === 'play', S.runT, trail, S.mode === 'title' ? { rows: () => [] } : bots, dust)
  if (S.mode === 'play') S.runT += dt
  S.storm = damp(S.storm, S.mode === 'over' && !creature.eaten ? 0.7 : S.mode === 'play' ? Math.max(smoothstep(60 - S.gap, 0, 60) * 0.5, S.weather * 0.95) : 0, 2, real); airUniforms.uStorm.value = S.storm
  storm.mesh.visible = S.mode !== 'over'; storm.update(dt, p, S.mode === 'title' ? 170 : Math.max(S.gap, 0))

  // rider
  if (rag.on) rider.fromRagdoll(rag)
  else {
  rider.root.position.copy(p); Qg.setFromUnitVectors(Y, ride.nv); const yawV = ride.yaw + ride.revert + ride.spin + ride.skid, flip = ride.flip + ride.tip
  rider.root.quaternion.copy(Qg).multiply(Qy.setFromAxisAngle(Y, -yawV)); rider.tilt.rotation.set(0, 0, 0); rider.tilt.position.set(0, 0, 0)
  if (Math.abs(flip) > 1e-3) { rider.tilt.position.set(0, 0.85, 0); rider.tilt.rotation.x = flip; const o = V3(0, -0.85, 0).applyEuler(rider.tilt.rotation); rider.tilt.position.add(o) }
  rider.tilt.rotation.z = -ride.lean * 1.08
  const k = (t, r) => damp(t, r, 9, dt); pose.lean = k(pose.lean, ride.lean); pose.air = k(pose.air, ride.ground || ride.rail ? 0 : 1); pose.grab = k(pose.grab, ride.grab); pose.flail = k(pose.flail, ride.wobble * 0.4 + (!ride.ground && !ride.rail && ride.vel.y < -16 ? 0.4 : 0))
  pose.crouch = k(pose.crouch, clamp(ride.crouch + ride.sus * 1.5, 0, 1)); rider.pose({ ...pose, style: ride.style, dt, t: S.time, speed: sp })
  }
  rider.root.updateMatrixWorld(true); rider.updateScarf(dt, ride.vel, S.time)
  camera(dt, beast)
  vis = damp(vis, sunlit(p), 10, dt); rider.lit.value = vis; sun.intensity = 4.6 * (1 - S.storm * 0.8); spot.set(p.x, d, Math.max(p.y - height(p.x, d), 0), rag.on ? 0 : 1); dust.u.uSun.value = 0.25 + 0.75 * vis
  sun.target.position.copy(p).add(V3(0, 0.9, 0)); sun.position.copy(sun.target.position).addScaledVector(SUN, 14)
  fill.target.position.copy(sun.target.position); fill.position.copy(cam.position).add(V3(3, 2, 0))
  dust.gu.uAmt.value = 0.55 + S.storm * 2.5; dust.u.uPx.value = renderer.domElement.height / (2 * Math.tan((cam.fov * Math.PI) / 360)); dust.update(dt, cam.position, camS.vel)
  const vi = Math.round((d - villageD(0, p.x)) / (villageD(1, p.x) - villageD(0, p.x))), town = vi < 0 ? 0 : clamp(1 - (Math.abs(d - villageD(vi, p.x)) - 40) / 170, 0, 1)
  sound.update({ dt: real, lean: ride.lean, ramp: ride.onRamp, down: rag.on, town: S.mode === 'title' ? 0 : town, others: bots.on ? bots.list.map((b) => ({ id: b.id, x: b.r.pos.x - p.x, d: b.r.d - d })) : null, speed: S.mode === 'over' ? 6 : sp, ground: ride.ground && !rag.on, slide: ride.onRamp ? 0 : ride.slide + Math.abs(ride.lean) * sp * 0.3, gap: S.mode === 'title' ? 170 : S.gap, slow: S.slow, weather: S.weather, rail: !!ride.rail, hunt: creature.active ? 1 : 0, play: S.mode === 'play' })
  S.flash *= Math.exp(-dt * 5)
}
// [push x, push z, depth] when a disc of radius r at (x, d), feet at y, touches c
function touch3(c, x, d, r, y, thin) {
  if (c.geo) { if (Math.hypot(x - c.bx, d + c.bz) > c.R + r) return null; const H = outline(c, y, thin); return H && push(H, x, -d, r) }
  const X = x - c.x, Z = c.d - d; if (y > c.top || Math.abs(X) > c.r + r + 2 || Math.abs(Z) > c.r + r + 2) return null
  if (c.box) {
    const co = Math.cos(c.box.ry), si = Math.sin(c.box.ry), lx = X * co - Z * si, lz = X * si + Z * co, ox = c.box.hx + r - Math.abs(lx), oz = c.box.hz + r - Math.abs(lz); if (ox <= 0 || oz <= 0) return null
    const nx = ox < oz ? Math.sign(lx) || 1 : 0, nz = ox < oz ? 0 : Math.sign(lz) || 1; return [nx * co + nz * si, -nx * si + nz * co, Math.min(ox, oz)]
  }
  const q = Math.hypot(X, Z) || 0.01; return q < c.r + r ? [X / q, Z / q, c.r + r - q] : null
}
// Is there something standing at (x, d)?
const solidAt = (x, d, r) => props.colliders.find((c) => c.kind !== 'terrace' && Math.hypot(x - (c.geo ? c.bx : c.x), d - (c.geo ? -c.bz : c.d)) < Math.min(c.R || c.r, c.r + 3) + r)
// The worm needs a good stretch without a village
const openRun = (d, x) => { for (let a = -20; a < 340; a += 40) if (sheltered(x, d + a) > 0.02) return false; return true }
const seat = { pos: V3(), up: V3(0, 1, 0), dir: V3(0, 0, -1) }
// You on its back. Left and right steer the animal, the jump key lets you off.
function onWorm(dt) {
  const C = creature, p = ride.pos;   // It picks its own way between the ruins: the open heading closest to the one you ask for
  let away = 0, best = 1e9; const wish = clamp(C.yaw + inp.steer * 0.45, -0.95, 0.95) * (inp.steer ? 1 : 0.9), stones = props.colliders.filter((c) => (c.r > 1.9 || c.kind === 'rib') && c.d > C.hd - 5 && c.d < C.hd + 210)
  for (let k = -9; k <= 9; k++) { const y = k * 0.1, s = Math.sin(y), q = Math.cos(y); let cost = Math.abs(y - wish) * 1.1 + Math.abs(y - C.yaw) * 0.4; for (const c of stones) { const X = c.x - C.hx, D = c.d - C.hd, a = X * s + D * q, o = Math.abs(X * q - D * s), R = Math.min(c.r, 50) + 9; if (a > 0 && o < R) cost += (1.6 - a / 210) * (1.2 - o / R) } if (cost < best) { best = cost; away = (y - C.yaw) * 1.5 } }
  C.carry(dt, inp.steer * 0.4, clamp(away, -0.55, 0.55)); C.saddle(seat)
  if (!C.held && !C.off) { // the ground lifts, and then it is not the ground
    S.shake = Math.max(S.shake, 0.45); if (seat.pos.y > p.y - 0.15 && C.rise > 0.12) { C.held = true; ride.takeoff(); C.gap = V3().copy(p).sub(seat.pos); C.gap.y = Math.max(C.gap.y, 0); S.onT = 0; sound.land(9); S.shake = 1 } else { // in the air: it stays under you, at your speed, until you come down on it
      const at = C.along(C.seat); C.hx += (p.x - at.x) * Math.min(1, dt * 5); C.speed = clamp(Math.hypot(ride.vel.x, ride.vel.z) + (ride.d - at.d) * 2, 6, 45); if (C.t > 6 || ride.down > 0 || rag.on) { C.letGo(); S.nextRide = ride.d - S.start + 120 }
    }
  }
  if (!C.held) return
  S.onT += dt; C.gap.multiplyScalar(Math.exp(-dt * 3)); p.copy(seat.pos).add(C.gap); ride.vel.copy(seat.dir).multiplyScalar(C.speed); ride.n.copy(seat.up); ride.nv.lerp(seat.up, Math.min(1, dt * 8)).normalize(); ride.ground = true; ride.rail = null; ride.onRamp = false
  ride.yaw = C.yaw; ride.skid *= Math.exp(-dt * 4); ride.turn = 0; ride.spin = ride.flip = 0; ride.revert *= Math.exp(-dt * 5); ride.slide = 5; ride.lean = damp(ride.lean, C.turn * 0.75 + Math.sin(S.time * 1.3) * 0.05, 4, dt); ride.crouch = damp(ride.crouch, inp.tuck ? 1 : 0.35 + 0.12 * Math.sin(S.time * 2.1), 6, dt); ride.sus = 0
  if (S.shake < 0.14) S.shake = 0.14
  const auto = S.auto || S.mode === 'title', stop = S.onT > 17 || sheltered(p.x, ride.d + 130) > 0.02 || S.mode !== 'play', leap = !auto && S.onT > 1.3 && ride.held && !inp.tuck; ride.held = inp.tuck
  if (stop || leap) { C.letGo(); ride.takeoff(); ride.vel.y = Math.max(ride.vel.y, 0) + 9.5; ride.vel.addScaledVector(seat.dir, 3); p.y += 0.4; ride.held = false; ride.safe = 1.5; sound.jump(7); sound.roar(); S.shake = 0.8; puff(24, 6, 0.45) }
}
const nearby = (x, d, r) => props.colliders.filter((c) => Math.hypot(x - (c.geo ? c.bx : c.x), d - (c.geo ? -c.bz : c.d)) < (c.R || c.r) + r)
let close = [] // what you could touch during this frame
// One limb of a falling body against walls and stones
rag.solid = (b) => { for (const c of close) { const q = b.p, h = touch3(c, q.x, -q.z, b.r, q.y, true); if (!h) continue; if (h[2] > 0.35 && q.y < b.o.y) { q.y = b.o.y; h[2] = 0.05 } q.x += h[0] * h[2]; q.z += h[1] * h[2]; b.o.x += (q.x - b.o.x) * 0.3; b.o.z += (q.z - b.o.z) * 0.3 } }
function bump(r, list = props.colliders) {
  const p = r.pos; if (r.down > 0) return
  for (const c of list) {
    const h = touch3(c, p.x, r.d, 0.25, p.y); if (!h) continue
    if (!r.ground && h[2] > 0.45 && r.vel.y < 0) r.top(h[0], h[1]); else r.strike(h[0], h[1], h[2]) // from above, or from the side
    if (r === ride) { events(); if (r.down > 0) return }
  }
  if (!r.rail) for (const w of props.rails) { // the side of a fallen column or a low wall
    const ax = p.x - w.A.x, az = p.z - w.A.z, l = Math.hypot(w.dir.x, w.dir.z), t = (ax * w.dir.x + az * w.dir.z) / (l * l); if (t < 1.5 || t > w.len) continue
    const sx = ax - w.dir.x * t, sz = az - w.dir.z * t, q = Math.hypot(sx, sz) || 0.01, R = (w.R || 0.9) + 0.25, y = w.A.y + w.dir.y * t
    if (q < R && p.y < y - 0.35 && p.y > y - 2.2) { r.strike(sx / q, sz / q, R - q); if (r === ride) { events(); if (r.down > 0) return } }
  }
}
const vn1 = (x) => { const h = (n) => { const q = Math.sin(n * 127.1 + (seed % 1000) * 3.7) * 43758.5453; return q - Math.floor(q) }, i = Math.floor(x), f = x - i; return h(i) + (h(i + 1) - h(i)) * f * f * (3 - 2 * f) }
let frameN = 0
function draw(dt) {
  const p = ride.pos, d = ride.d; renderer.info.reset()
  cas.update(cam.position.x, -cam.position.z); sand.userData.update(cam.position.x, -cam.position.z); trail.render(renderer, p.x, d)
  sh.render(renderer, scene, V3(p.x, p.y + 0.6, p.z), V3(p.x, height(p.x, d + 60), p.z - 60), frameN++ % TIERS[tier].wide === 0)
  post.render(scene, cam, { dt, focus: cam.position.distanceTo(p) + 1, time: S.time, speed: smoothstep(ride.speed, 16, 40), storm: S.storm, flash: S.flash, hurt: S.mode === 'over' ? 0.5 : 0, calm: smoothstep(S.pk, 0, 1) })
}
// Drop resolution before dropping frames.
const perf = { bad: 0, n: 0, t: 0, fps: 60 }
function adapt(dt) {
  perf.n++; perf.t += dt; if (perf.t < 1.5) return; perf.fps = perf.n / perf.t; perf.n = perf.t = 0
  const s = perf.fps < 50 ? Math.max(scale * 0.86, 0.6) : scale
  if (document.visibilityState !== 'visible' || !document.hasFocus()) return // browsers throttle windows you are not looking at
  if (perf.fps < 50 && tier > 0 && ask === undefined && ++perf.bad > 1) { tier--; perf.bad = 0; scale = Math.min(scale, TIERS[tier].cap); resize() } else if (s !== scale) { scale = s; resize() }
}
let last = 0, manual = false
function loop(t) { requestAnimationFrame(loop); if (manual) return; const dt = Math.min((t - last) / 1000, 0.25); last = t; if (dt > 0) tick(dt) }
function tick(dt) {
  const was = S.pk; S.pk = clamp(S.pk + (S.paused ? dt / 1.05 : -dt / 0.75), 0, 1); if (S.pk !== was) sound.hush(S.pk)
  if (S.pk >= 1 && was >= 1) { if (redraw || (S.still += dt) > 0.25) { redraw = false; S.still = 0; draw(1 / 60) } return } // nothing moves: a few pictures a second are enough
  const e = smoothstep(S.pk, 0, 1), t = dt * (1 - e) * (1 - e)
  step(Math.max(t, 1e-5)); if (S.pk) { cam.fov *= 1 - 0.09 * e; cam.updateProjectionMatrix() }
  redraw = false; draw(clamp(t, 1 / 240, 0.05)); if (!S.pk) adapt(dt)
}

$('#go').onclick = $('#again').onclick = begin
rider.show = (v) => { rider.root.visible = rider.scarf.visible = v }
Promise.all([rider.load(), creature.load(), people.load(), beasts.load()]).then(() => {
  others.loadFrom({ clone: () => cloneSkeleton(rider.src) }); restart(); for (let i = 0; i < 90; i++) step(1 / 60); for (let i = 0; i < 4; i++) draw(1 / 60)
  $('#go').disabled = false; $('#go').textContent = 'Drop in'; last = performance.now(); requestAnimationFrame(loop)
}).catch((e) => { console.error(e); $('#go').textContent = 'Could not load the models' })

// Small hook for tests and for recording clips frame by frame.
window.erg = { draw, drawOnly: () => { post.first = true; draw(1 / 600); draw(1 / 600) }, beasts, ramps, ground, bump, fall, camS, birds, bots, people, villageD, height, tick, step, pause, rag, others, rider, gpu, tier: () => tier, inp, until: (f, max = 60) => { let t = 0; while (!f() && t < max) { step(1 / 60); t += 1 / 60 } draw(1 / 60); step(1 / 60); draw(1 / 60); return +t.toFixed(1) }, S, ride, props, creature, cam, perf, sound, renderer, begin, auto: (v) => { S.auto = v }, hold: (v) => { manual = v; last = performance.now() }, sim: (sec, dt = 1 / 60) => { for (let i = 0; i < sec / dt; i++) step(dt); draw(dt); step(dt); draw(dt) }, shot: (x, y, z, fov = 40, ty = 0.9) => { cam.position.copy(ride.pos).add(V3(x, y, z)); cam.up.set(0, 1, 0); cam.lookAt(ride.pos.x, ride.pos.y + ty, ride.pos.z); cam.fov = fov; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); post.first = true; draw(1 / 600); draw(1 / 600) }, frame: (dt = 1 / 60) => { step(dt); draw(dt) } }
