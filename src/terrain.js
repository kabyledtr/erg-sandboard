// The dune field. One height function, written twice: GLSL draws it, JS rides it.
// Both use the same integer hash, so what you see is what you touch.
// x = sideways, d = distance travelled downhill (world z = -d).

export const SLOPE = 0.13
const STEP = 820, DROP = 125 // every 820 m the desert falls away

let seed = 1
export const setSeed = (s) => { seed = s | 0; seedUniform.value = seed }
export const seedUniform = { value: seed }

export function hash2(ix, iy, s = seed) {
  let h = (Math.imul(ix | 0, 374761393) + Math.imul(iy | 0, 668265263) + Math.imul(s, 1103515245)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h ^= h >>> 16
  return (h & 0xffffff) / 16777215
}

function vn(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y)
  const fx = x - ix, fy = y - iy
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10)
  const uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10)
  const a = hash2(ix, iy), b = hash2(ix + 1, iy), c = hash2(ix, iy + 1), e = hash2(ix + 1, iy + 1)
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + e) * ux * uy
}

// Windward side climbs slowly, slip face drops fast, k rounds the crest.
function profile(ph, k) {
  const t = ph - Math.floor(ph)
  const a = Math.pow(t / 0.66, 1.6)
  const b = Math.pow((1 - t) / 0.34, 1.45)
  const h = Math.max(k - Math.abs(a - b), 0) / k
  return Math.min(a, b) - h * h * k * 0.25
}

const edgeWarp = (x) => (vn(x / 420 + 7, 3.5) - 0.5) * 170
const s01 = (t) => { t = Math.min(Math.max(t, 0), 1); return t * t * t * (t * (t * 6 - 15) + 10) }
// Every step has one sheltered hollow where the dunes lie low. That is where people built.
const HOLLOW = 0.7 * STEP
const shelter = (x, w) => w < 0 ? 0 : s01((150 - Math.abs(w - Math.floor(w / STEP) * STEP - HOLLOW)) / 75) * s01((320 - Math.abs(x)) / 90)
export const villageD = (i, x = 0) => STEP * i + HOLLOW - edgeWarp(x)
export const sheltered = (x, d) => shelter(x, d + edgeWarp(x))
function macro(x, w) {
  const p = Math.max(w, 0) / STEP, i = Math.floor(p)
  return -DROP * (i + s01((p - i) / 0.40)) - 95 * s01(w / 420) - 0.55 * Math.max(-w, 0)
}
// The lip of the first face: the top of the world.
export const summit = (x = 0) => -edgeWarp(x) + 4

export function height(x, d, k = 0.05) {
  const big = vn(x / 900, d / 900) - 0.5
  const mid = vn(x / 330 + 17, d / 330 - 9) - 0.5
  const warp = (vn(x / 210 + 3.1, d / 420) - 0.5) * 190 + (vn(x / 70, d / 95 + 40) - 0.5) * 24
  const amp = 5 + 17 * vn(x / 260 + 50, d / 300 + 8)
  const main = profile((d + warp + x * 0.22) / 165, k) * amp
  const m2 = vn(x / 130 - 20, d / 130 + 5)
  const small = profile((d * 0.8 + x * 0.6 + (vn(x / 60 + 9, d / 60) - 0.5) * 40) / 46, Math.min(k * 3, 0.6)) * 2.8 * m2 * m2
  const w = d + edgeWarp(x), m = shelter(x, w)
  // Long ridges run down the slope and make gullies between them: walls to carve up
  const c = 0.5 - 0.5 * Math.cos((x + (vn(d / 300 + 60, 2.5) - 0.5) * 150 + (vn(x / 120 + 5, d / 280) - 0.5) * 95) * 0.10134), wall = c * c * Math.max(13 * vn(x / 230 - 8, d / 260 + 21) - 2.5, 0)
  return macro(x, w) - SLOPE * d + big * 70 + mid * 18 + wall * (1 - 0.95 * m) + main * (1 - 0.82 * m) + small * (1 - 0.9 * m)
}

export function normalAt(x, d, out, e = 0.35) {
  const hx = height(x + e, d) - height(x - e, d)
  const hd = height(x, d + e) - height(x, d - e)
  return out.set(-hx, 2 * e, hd).normalize() // world z = -d flips the sign
}

export const terrainGLSL = /* glsl */ `
uniform int uSeed;
float h21(ivec2 p){
  uint h = uint(p.x)*374761393u + uint(p.y)*668265263u + uint(uSeed)*1103515245u;
  h = (h ^ (h >> 13u)) * 1274126177u;
  h ^= h >> 16u;
  return float(h & 0xffffffu) / 16777215.0;
}
float vn(vec2 p){
  vec2 i = floor(p), f = p - i;
  ivec2 q = ivec2(i);
  vec2 u = f*f*f*(f*(f*6.0-15.0)+10.0);
  float a = h21(q), b = h21(q+ivec2(1,0)), c = h21(q+ivec2(0,1)), e = h21(q+ivec2(1,1));
  return a + (b-a)*u.x + (c-a)*u.y + (a-b-c+e)*u.x*u.y;
}
float duneProfile(float ph, float k){
  float t = fract(ph);
  float a = pow(t/0.66, 1.6);
  float b = pow((1.0-t)/0.34, 1.45);
  float h = max(k-abs(a-b), 0.0)/k;
  return min(a,b) - h*h*k*0.25;
}
float s01(float t){ t = clamp(t,0.0,1.0); return t*t*t*(t*(t*6.0-15.0)+10.0); }
float shelter(float x, float w){ return w<0.0 ? 0.0 : s01((150.0-abs(w-floor(w/${STEP}.0)*${STEP}.0-${HOLLOW.toFixed(1)}))/75.0)*s01((320.0-abs(x))/90.0); }
float macroH(vec2 p, float w){
  float q = max(w,0.0)/${STEP}.0, i = floor(q);
  return -${DROP}.0*(i+s01((q-i)/0.40)) - 95.0*s01(w/420.0) - 0.55*max(-w,0.0);
}
// p = (x, d)
float terrainH(vec2 p, float k){
  float big = vn(p/900.0) - 0.5;
  float mid = vn(p/330.0 + vec2(17.0,-9.0)) - 0.5;
  float warp = (vn(vec2(p.x/210.0+3.1, p.y/420.0))-0.5)*190.0 + (vn(vec2(p.x/70.0, p.y/95.0+40.0))-0.5)*24.0;
  float amp = 5.0 + 17.0*vn(vec2(p.x/260.0+50.0, p.y/300.0+8.0));
  float mainD = duneProfile((p.y+warp+p.x*0.22)/165.0, k)*amp;
  float m2 = vn(p/130.0 + vec2(-20.0,5.0));
  float small = duneProfile((p.y*0.8+p.x*0.6+(vn(vec2(p.x/60.0+9.0,p.y/60.0))-0.5)*40.0)/46.0, min(k*3.0,0.6))*2.8*m2*m2;
  float w = p.y + (vn(vec2(p.x/420.0+7.0,3.5))-0.5)*170.0, m = shelter(p.x, w);
  float gc = 0.5-0.5*cos((p.x+(vn(vec2(p.y/300.0+60.0,2.5))-0.5)*150.0+(vn(vec2(p.x/120.0+5.0,p.y/280.0))-0.5)*95.0)*0.10134), wall = gc*gc*max(13.0*vn(vec2(p.x/230.0-8.0, p.y/260.0+21.0))-2.5,0.0);
  return macroH(p, w) - ${SLOPE.toFixed(3)}*p.y + big*70.0 + mid*18.0 + wall*(1.0-0.95*m) + mainD*(1.0-0.82*m) + small*(1.0-0.9*m);
}
`
