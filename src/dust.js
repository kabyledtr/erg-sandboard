import * as THREE from 'three'
import { airGLSL, airUniforms } from './atmosphere.js'

// Soft sand puffs (CPU) and wind-blown grains (GPU).
const MAX = 3400
export class Dust {
  constructor(scene) {
    this.n = 0; this.P = new Float32Array(MAX * 3); this.V = new Float32Array(MAX * 3); this.A = new Float32Array(MAX * 4); this.L = new Float32Array(MAX * 2); this.D = new Float32Array(MAX); this.H = new Float32Array(MAX)
    const g = new THREE.BufferGeometry()
    this.pa = new THREE.BufferAttribute(this.P, 3).setUsage(THREE.DynamicDrawUsage); this.aa = new THREE.BufferAttribute(this.A, 4).setUsage(THREE.DynamicDrawUsage)
    g.setAttribute('position', this.pa); g.setAttribute('aA', this.aa)
    this.u = { uPx: { value: 800 }, uSun: { value: 1 } }
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: { ...airUniforms, ...this.u }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `attribute vec4 aA; varying vec4 vA; varying vec3 vP; uniform float uPx; void main(){ vA=aA; vP=position; vec4 m=viewMatrix*vec4(position,1.0); gl_Position=projectionMatrix*m; if(aA.w<0.5){ vec4 f=m; f.z=min(m.z+aA.x*0.9,-0.3); f=projectionMatrix*f; gl_Position.z=f.z/f.w*gl_Position.w; } gl_PointSize=min(aA.x*uPx/max(-m.z,0.3),700.0); if(-m.z<0.7) gl_PointSize=0.0; }`,
      fragmentShader: airGLSL + /* glsl */ `varying vec4 vA; varying vec3 vP; uniform float uSun;
        float hs(vec2 p){ vec3 q=fract(vec3(p.xyx)*0.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
        float ns(vec2 p){ vec2 i=floor(p),f=p-i; f=f*f*(3.-2.*f); return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+1.),f.x),f.y); }
        void main(){
          vec2 c = gl_PointCoord*2.0-1.0; float r = length(c); if(r>1.0) discard;
          vec2 q = c*2.0+vA.z*50.0; float n = ns(q)*0.55+ns(q*2.3)*0.3+ns(q*6.0)*0.15;
          float a = smoothstep(1.0,0.15,r+(0.5-n)*0.9)*vA.y;
          if(vA.w>0.5) a = smoothstep(1.0,0.3,r)*vA.y;
          vec3 V = normalize(vP-cameraPosition); float f = pow(max(dot(V,SUN),0.0),3.0);
          float lit = 0.55+0.45*clamp(dot(vec3(c.x,-c.y,0.4),vec3(-0.5,0.6,0.5)),-1.0,1.0);
          vec3 col = vec3(0.80,0.52,0.30)*(SUNCOL*(1.5*lit+3.6*f)*uSun*(0.6+0.7*n)+vec3(0.30,0.28,0.36)*0.55);
          if(vA.w<0.5) a *= smoothstep(0.7,2.0,distance(cameraPosition,vP));
          gl_FragColor = vec4(applyAir(col,cameraPosition,vP)*a,a);
        }`
    }))
    this.points.frustumCulled = false; this.points.renderOrder = 30; scene.add(this.points)
    const N = 1500, h = new THREE.BufferGeometry(), s = new Float32Array(N * 6), e = new Float32Array(N * 2)
    for (let i = 0; i < N; i++) { const a = [Math.random(), Math.random(), Math.random()]; s.set(a, i * 6); s.set(a, i * 6 + 3); e[i * 2 + 1] = 1 }
    h.setAttribute('position', new THREE.BufferAttribute(s, 3)); h.setAttribute('e', new THREE.BufferAttribute(e, 1))
    this.gu = { uC: { value: new THREE.Vector3() }, uOff: { value: new THREE.Vector3() }, uVel: { value: new THREE.Vector3() }, uAmt: { value: 1 } }
    this.grains = new THREE.LineSegments(h, new THREE.ShaderMaterial({
      uniforms: { ...airUniforms, ...this.gu }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute float e; uniform vec3 uC,uOff,uVel; varying float a; const vec3 B=vec3(34.0,11.0,34.0);
        void main(){ vec3 p=(fract(position+(uOff-uC)/B)-0.5)*B; float n=length(p); a=(1.0-e)*smoothstep(17.0,8.0,n)*smoothstep(1.5,4.0,n)*fract(position.x*37.0+position.y*11.0);
          gl_Position=projectionMatrix*viewMatrix*vec4(p+uC+uVel*e*0.020,1.0); }`,
      fragmentShader: `varying float a; uniform float uAmt; void main(){ gl_FragColor=vec4(vec3(1.0,0.66,0.38)*a*uAmt,1.0); }`
    }))
    this.grains.frustumCulled = false; this.grains.renderOrder = 31; scene.add(this.grains)
  }
  // size in metres, life in seconds; grain = hard little dot instead of a puff
  emit(x, y, z, vx, vy, vz, size, life, alpha = 0.4, grain = 0, heavy = 0) { // heavy: thrown sand that keeps its speed and falls
    const i = this.n; this.n = (this.n + 1) % MAX
    this.P.set([x, y, z], i * 3); this.V.set([vx, vy, vz], i * 3); this.L[i * 2] = this.L[i * 2 + 1] = life; this.D[i] = alpha; this.H[i] = heavy
    this.A.set([size, 0, Math.random(), grain], i * 4)
  }
  update(dt, camPos, camVel) {
    const { P, V, A, L } = this
    for (let i = 0; i < MAX; i++) {
      if (L[i * 2] <= 0) { A[i * 4 + 1] = 0; continue }
      L[i * 2] -= dt; const k = Math.max(L[i * 2] / L[i * 2 + 1], 0), g = A[i * 4 + 3], j = i * 3
      const drag = Math.exp(-dt * (g ? 0.6 : 2.1 - 1.6 * this.H[i])); V[j] *= drag; V[j + 1] = V[j + 1] * drag - dt * (g ? 9 : 2.6 + 7 * this.H[i]); V[j + 2] = V[j + 2] * drag - dt * 2.2
      P[j] += V[j] * dt; P[j + 1] += V[j + 1] * dt; P[j + 2] += V[j + 2] * dt
      if (!g) A[i * 4] *= 1 + dt * 0.9
      A[i * 4 + 1] = this.D[i] * Math.min(k * 1.6, 1) * Math.min((1 - k) * 9 + 0.15, 1)
    }
    this.pa.needsUpdate = this.aa.needsUpdate = true
    const wind = new THREE.Vector3(1.2, 0.2, -11)
    this.gu.uC.value.copy(camPos); this.gu.uOff.value.addScaledVector(wind, dt); this.gu.uVel.value.copy(wind).sub(camVel)
  }
}
