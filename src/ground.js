import { height } from './terrain.js'

// What you actually ride on: the sand, plus the ramps and terraces standing on it.
const CELL = 24, key = (x, d) => Math.floor(x / CELL) * 100003 + Math.floor(d / CELL)
let cells = new Map()
export const ramps = []
export function clearSurfaces() { cells = new Map(); ramps.length = 0 }
function add(s, x, d, r) { for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) for (let j = Math.floor((d - r) / CELL); j <= Math.floor((d + r) / CELL); j++) { const k = i * 100003 + j; (cells.get(k) || cells.set(k, []).get(k)).push(s) } }
// Flat floor, for example in front of a house
export const addPad = (x, d, hx, hz, ry, y) => add({ x, d, hx, hz, c: Math.cos(ry), s: Math.sin(ry), y }, x, d, Math.hypot(hx, hz))
// A kicker: leaves the sand along its slope, then curves up. The flanks are banked, so you can ride on from the side.
export const FLANK = 1.3
export function addRamp(R) { ramps.push(R); add(R, R.x + Math.sin(R.yaw) * R.L / 2, R.d + Math.cos(R.yaw) * R.L / 2, Math.hypot(R.L / 2, R.w * 1.9)) }
export function rampY(R, x, d) {
  const X = x - R.x, D = d - R.d, a = X * Math.sin(R.yaw) + D * Math.cos(R.yaw); if (a < 0 || a > R.L) return -1e9
  const u = a / R.L, o = Math.max(Math.abs(X * Math.cos(R.yaw) - D * Math.sin(R.yaw)) / R.w - 1, 0); return o > 0.9 ? -1e9 : R.y + R.s * a + R.K * (u * u - o * FLANK)
}
// y = how high you are: a surface well above you is a wall, not a floor
export const at = { ramp: null }
export function ground(x, d, y = 1e9) {
  let h = height(x, d); at.ramp = null; const L = cells.get(key(x, d)); if (!L) return h
  for (const s of L) {
    if (s.L) { const q = rampY(s, x, d); if (q > h && q < y + 0.7) { h = q; at.ramp = s } continue }
    if (s.y <= h || s.y > y + 0.55) continue
    const X = x - s.x, Z = s.d - d; if (Math.abs(X * s.c - Z * s.s) < s.hx && Math.abs(X * s.s + Z * s.c) < s.hz) { h = s.y; at.ramp = null }
  }
  return h
}
export function groundNormal(x, d, y, out, e = 0.5) { return out.set(ground(x - e, d, y) - ground(x + e, d, y), 2 * e, ground(x, d + e, y) - ground(x, d - e, y)).normalize() }
