import * as THREE from 'three'
import { airGLSL, airUniforms } from './atmosphere.js'

// A wall of sand in a horseshoe behind the rider. When it gains, its arms creep into view.
export class Storm {
  constructor(scene) {
    this.u = { uGap: { value: 150 }, uRoll: { value: 0 } }
    const g = new THREE.CylinderGeometry(1, 1, 1, 120, 24, true, -2.5, 5.0) // theta 0 = +z = uphill
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { ...airUniforms, ...this.u }, side: THREE.DoubleSide, transparent: true, depthWrite: false,
      vertexShader: `varying vec2 vUv; varying vec3 vP; uniform float uGap; void main(){ vUv=uv; vec3 p=position; float h=p.y+0.5; float lean=1.0-h*h*0.30; p.xz*=lean; vec4 w=modelMatrix*vec4(p,1.0); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: airGLSL + /* glsl */ `varying vec2 vUv; varying vec3 vP; uniform float uGap,uRoll;
        float hs(vec2 p){ vec3 q=fract(vec3(p.xyx)*0.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
        float ns(vec2 p){ vec2 i=floor(p),f=p-i; f=f*f*(3.-2.*f); return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+1.),f.x),f.y); }
        float bil(vec2 p){ float s=0.0,a=0.5; for(int i=0;i<5;i++){ s+=a*(1.0-abs(ns(p)*2.0-1.0)); p=p*2.07+3.1; a*=0.5; } return s; }
        void main(){
          float ang = abs(vUv.x-0.5)*2.0; vec2 q = vec2(vUv.x*17.0, vUv.y*4.2-uRoll);
          q += vec2(ns(q*0.7+uRoll*0.4),ns(q*0.7+9.0))*0.9;
          float b = bil(q), b2 = bil(q+vec2(0.10,-0.13));
          float relief = clamp((b-b2)*3.4+0.5,0.0,1.0);
          float top = 0.86-ang*ang*0.45;
          float a = smoothstep(top,top-0.30,vUv.y+(0.55-b)*0.42)*smoothstep(1.0,0.72,ang);
          vec3 col = mix(vec3(0.15,0.075,0.045), vec3(0.95,0.50,0.25), relief*(0.35+0.65*vUv.y)*(0.45+0.6*b));
          col = mix(col, skyBase(vec3(0.0,0.03,1.0))*0.55, 0.18);
          gl_FragColor = vec4(col, a*0.98);
        }`
    }))
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 20; scene.add(this.mesh)
  }
  update(dt, pos, gap) {
    this.u.uGap.value = gap; this.u.uRoll.value += dt * 0.34
    const r = Math.max(gap, 4) + 42; this.mesh.scale.set(r, 190 + r * 0.35, r)
    this.mesh.position.set(pos.x, pos.y + this.mesh.scale.y * 0.5 - 45, pos.z)
  }
}
