import * as THREE from 'three'
import { SUN } from './atmosphere.js'

// Two sun depth maps: a sharp one hugging the rider, a wide one for ruins and the creature.
export const CAST_NEAR = 1, CAST_FAR = 2

export class Shadows {
  constructor() {
    const mk = (res) => {
      const rt = new THREE.WebGLRenderTarget(res, res, { depthTexture: new THREE.DepthTexture(res, res, THREE.UnsignedIntType), minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter })
      return rt
    }
    this.maps = [
      { rt: mk(1024), cam: new THREE.OrthographicCamera(-4, 4, 4, -4, 1, 260), layer: CAST_NEAR, half: 4, back: 60 },
      { rt: mk(2048), cam: new THREE.OrthographicCamera(-130, 130, 130, -130, 1, 1400), layer: CAST_FAR, half: 130, back: 700 }
    ]
    this.mats = this.maps.map(() => new THREE.Matrix4())
    this.uniforms = {
      uShA: { value: this.maps[0].rt.depthTexture }, uShB: { value: this.maps[1].rt.depthTexture },
      uShM: { value: this.mats }
    }
    WIDE.uShB = this.uniforms.uShB; WIDE.uShM = this.uniforms.uShM
    this.override = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false })
    this.tmp = new THREE.Vector3()
  }
  render(renderer, scene, target, ahead, wide = true) {
    const bg = scene.background, prev = scene.overrideMaterial
    this.maps.forEach((m, i) => {
      if (i && !wide) return
      const t = i ? ahead : target
      m.cam.position.copy(t).addScaledVector(SUN, m.back)
      m.cam.up.set(0, 1, 0); m.cam.lookAt(t); m.cam.updateMatrixWorld()
      m.cam.layers.set(m.layer)
      // Wide casters bend and instance in their own shaders, so they bring their own depth material.
      const swap = []
      if (i) scene.traverse((o) => { if (o.isMesh && o.visible && o.material.userData.depth) { swap.push([o, o.material]); o.material = o.material.userData.depth } })
      scene.overrideMaterial = i ? null : this.override
      renderer.setRenderTarget(m.rt); renderer.clear(); renderer.render(scene, m.cam)
      swap.forEach(([o, mat]) => { o.material = mat })
      this.mats[i].multiplyMatrices(m.cam.projectionMatrix, m.cam.matrixWorldInverse)
    })
    scene.overrideMaterial = prev; scene.background = bg
    renderer.setRenderTarget(null)
  }
}

const TAP = /* glsl */ `float shTap(highp sampler2D t, vec3 q, float texel, float bias){
  // 3x3 percentage-closer filter with bilinear weights, so edges are smooth instead of stepped
  float s = 0.0; vec2 g = q.xy/texel-0.5, f = fract(g), b = (floor(g)+0.5)*texel;
  for(int y=-1;y<=2;y++) for(int x=-1;x<=2;x++){
    float w = (x<0 ? 1.0-f.x : x>1 ? f.x : 1.0)*(y<0 ? 1.0-f.y : y>1 ? f.y : 1.0);
    s += w*step(q.z-bias, texture2D(t, b+vec2(x,y)*texel).r);
  }
  return s/9.0;
}
`
export const shadowGLSL = /* glsl */ `
uniform highp sampler2D uShA; uniform highp sampler2D uShB; uniform mat4 uShM[2];
${TAP}float castShadow(vec3 p, vec3 n){
  float s = 1.0;
  vec3 a = (uShM[0]*vec4(p+n*0.02,1.0)).xyz*0.5+0.5;
  if(all(greaterThan(a.xy,vec2(0.01)))&&all(lessThan(a.xy,vec2(0.99)))&&a.z<1.0) s = shTap(uShA,a,1.0/1024.0,0.0002);
  vec3 b = (uShM[1]*vec4(p+n*0.25,1.0)).xyz*0.5+0.5;
  if(all(greaterThan(b.xy,vec2(0.01)))&&all(lessThan(b.xy,vec2(0.99)))&&b.z<1.0) s = min(s, shTap(uShB,b,1.0/2048.0,0.0006));
  return s;
}
`

// Riders use the standard material. This gives it the same light as the dunes: shade from houses, poles and
// stones sliding over the clothes, shade from the dune itself (lit), cooler sky light there, and a warm edge against the sun.
const WIDE = {}
export function dress(m, lit, tag) {
  const before = m.onBeforeCompile
  m.onBeforeCompile = (s, r) => {
    before?.call(m, s, r); Object.assign(s.uniforms, WIDE, { uLit: lit })
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWs;').replace('#include <project_vertex>', '#include <project_vertex>\nvWs=(modelMatrix*vec4(transformed,1.0)).xyz;')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vWs; uniform highp sampler2D uShB; uniform mat4 uShM[2]; uniform float uLit;
      ${TAP}`).replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      { float sw=uLit; vec3 b=(uShM[1]*vec4(vWs,1.0)).xyz*0.5+0.5; if(all(greaterThan(b.xy,vec2(0.01)))&&all(lessThan(b.xy,vec2(0.99)))&&b.z<1.0) sw*=shTap(uShB,b,1.0/2048.0,0.0006);
        reflectedLight.directDiffuse*=sw; reflectedLight.directSpecular*=sw; reflectedLight.indirectDiffuse*=mix(vec3(0.95,1.0,1.15),vec3(1.0),sw);
        vec3 Ls=(viewMatrix*vec4(${SUN.toArray().map((v) => v.toFixed(5)).join(',')},0.0)).xyz; float ed=pow(1.0-saturate(dot(normal,normalize(vViewPosition))),3.0);
        reflectedLight.directDiffuse+=(diffuseColor.rgb*0.8+0.05)*vec3(1.0,0.71,0.45)*ed*smoothstep(-0.35,0.45,dot(normal,Ls))*sw*1.5; }`)
  }
  m.customProgramCacheKey = () => tag
}
