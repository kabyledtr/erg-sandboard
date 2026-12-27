import * as THREE from 'three'

const az = THREE.MathUtils.degToRad(56), el = THREE.MathUtils.degToRad(15)
export const SUN = new THREE.Vector3(-Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).normalize()
export const SUN_COLOR = new THREE.Color(1.0, 0.71, 0.45)

// uStorm: 0 clear, 1 swallowed. Shared by every material so the air is consistent.
export const airUniforms = { uTime: { value: 0 }, uStorm: { value: 0 }, uFlash: { value: 0 } }

export const airGLSL = /* glsl */ `
uniform float uStorm, uFlash;
const vec3 SUN = vec3(${SUN.toArray().map((v) => v.toFixed(6)).join(',')});
const vec3 SUNCOL = vec3(1.0,0.71,0.45);
vec3 skyBase(vec3 rd){
  float mu = max(dot(rd, SUN), 0.0);
  float muH = clamp(dot(normalize(rd.xz+1e-5), normalize(SUN.xz))*0.5+0.5, 0.0, 1.0); // pow() of a hair below zero is NaN
  float y = rd.y;
  vec3 hor = mix(vec3(0.60,0.445,0.345), vec3(1.24,0.79,0.46), pow(muH, 1.9));
  vec3 midc = mix(vec3(0.43,0.385,0.36), vec3(0.80,0.62,0.46), pow(muH, 2.0));
  vec3 zen = vec3(0.165,0.195,0.235);
  float a = 1.0-exp(-max(y+0.02,0.0)*7.0);
  float b = 1.0-exp(-max(y,0.0)*2.1);
  vec3 c = mix(mix(hor, midc, a), zen, b);
  c += SUNCOL*(0.55*pow(mu,9.0) + 1.2*pow(mu,70.0));
  c = mix(c, vec3(0.42,0.22,0.11)*(0.55+0.9*pow(muH,3.0)), min(uStorm*1.5,0.92));
  return c + vec3(0.75,0.72,0.85)*uFlash;
}
vec3 applyAir(vec3 col, vec3 ro, vec3 p){
  vec3 v = p-ro; float dist = length(v); vec3 rd = v/max(dist,1e-3);
  float dens = 0.00074 + uStorm*0.02;
  float f = 1.0-exp(-pow(dist*dens, 1.12));
  vec3 air = skyBase(normalize(vec3(rd.x, max(rd.y*0.25, 0.0)+0.015, rd.z)));
  return mix(col, air*0.93, clamp(f,0.0,1.0));
}
`
