import * as THREE from 'three'
import { terrainGLSL, seedUniform } from './terrain.js'
import { airGLSL, airUniforms } from './atmosphere.js'
import { cascadeGLSL } from './cascades.js'
import { shadowGLSL } from './shadows.js'

const N = 176, LEVELS = 9, S0 = 0.25

function ringGeometry(hole) {
  const g = new THREE.BufferGeometry(), pos = new Float32Array((N + 1) * (N + 1) * 3), idx = []
  for (let j = 0, k = 0; j <= N; j++) for (let i = 0; i <= N; i++) { pos[k++] = i - N / 2; pos[k++] = 0; pos[k++] = j - N / 2 }
  const h = N / 4 - 3
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = i - N / 2, y = j - N / 2
    if (hole && x >= -h && x < h && y >= -h && y < h) continue
    const a = j * (N + 1) + i, b = a + 1, c = a + N + 1, e = c + 1
    idx.push(a, b, c, b, e, c)
  }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setIndex(idx)
  return g
}

export const mounds = [new THREE.Vector4(0, 0, 1, 0), new THREE.Vector4(0, 0, 1, 0)]
export const spot = new THREE.Vector4(0, 0, 0, 0) // where the rider stands: it hides some sky from the sand
export const LOW = { on: false }

export function createSand(cascades, shadows, trail) {
  const group = new THREE.Group(), meshes = []
  const shared = { uSeed: seedUniform, ...airUniforms, ...cascades.uniforms, ...shadows.uniforms, ...trail.uniforms, uMound: { value: mounds }, uSpot: { value: spot } }
  const full = ringGeometry(false), ring = ringGeometry(true)
  for (let l = 0; l < LEVELS; l++) {
    const m = new THREE.ShaderMaterial({
      defines: LOW.on ? { LOW: 1 } : {},
      uniforms: { ...shared, uS: { value: S0 * 2 ** l }, uO: { value: new THREE.Vector2() } },
      vertexShader: terrainGLSL + /* glsl */ `
        uniform float uS; uniform vec2 uO; uniform vec4 uMound[2]; varying vec3 vP;
        void main(){
          vec2 g = position.xz;
          vec2 q = abs(g)/${(N / 2).toFixed(1)};
          float m = smoothstep(0.74,0.96,max(q.x,q.y));
          g -= mod(g,2.0)*m; // slide odd vertices onto the coarser grid: no cracks
          vec2 p = uO + g*uS;
          float k = 0.05 + 0.014*uS*(1.0+m);
          vP = vec3(p.x, terrainH(p, k), -p.y);
          for(int i=0;i<2;i++){ vec2 q2=(p-uMound[i].xy)/uMound[i].z; vP.y += uMound[i].w*exp(-dot(q2,q2)); }
          gl_Position = projectionMatrix*viewMatrix*vec4(vP,1.0);
        }`,
      fragmentShader: airGLSL + cascadeGLSL + shadowGLSL + trail.glsl + /* glsl */ `
        uniform float uTime; uniform vec4 uMound[2], uSpot; varying vec3 vP;
        float hs(vec2 p){ vec3 q = fract(vec3(p.xyx)*0.1031); q += dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
        float ns(vec2 p){ vec2 i=floor(p),f=p-i; f=f*f*(3.-2.*f); return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+1.),f.x),f.y); }
        void ripple(vec2 p, float wl, float amp, float wob, inout vec2 g){
          float w = (ns(p*wob)-0.5)*2.4 + (ns(p*wob*2.7+7.)-0.5)*0.9;
          float ph = p.y/wl*6.2832 + p.x/wl*0.9 + w*2.6;
          float fw = fwidth(ph);
          float a = amp*(1.0-smoothstep(0.5,2.4,fw));
          // Sharp-topped little waves, like the real ones
          float s = sin(ph), c = cos(ph);
          g += normalize(vec2(0.18,1.0))*(c*(1.0+0.65*s))*a;
        }
        void main(){
          vec2 p = vec2(vP.x,-vP.z);
          vec3 ro = cameraPosition, V = normalize(ro-vP);
          float dist = distance(ro,vP);
          vec4 gnd = ground(p);
          vec3 N0 = gnd.xyz; float sun = gnd.w;
          float slope = 1.0-N0.y;
          float patchy = ns(p*0.045);
          float rip = smoothstep(0.17,0.06,slope)*(0.45+0.75*patchy);
          vec2 g = vec2(0.0);
          ripple(p, 0.21, 0.20*rip, 0.9, g);
          ripple(p*1.0+31.0, 1.35, 0.075*(0.4+patchy), 0.22, g);
          g += (vec2(ns(p*5.0),ns(p*5.0+91.0))-0.5)*0.05*exp(-dist*0.05);
          vec4 tr = trailAt(p, dist);          // xy: gradient, z: disturbed, w: depth
          g = mix(g, vec2(0.0), clamp(tr.z*1.3,0.0,1.0)); g += tr.xy;
          for(int i=0;i<2;i++){ vec2 q2=(p-uMound[i].xy)/uMound[i].z; float e=exp(-dot(q2,q2)); g += -2.0*q2/uMound[i].z*uMound[i].w*e; g += (vec2(ns(p*1.3+uTime*3.0),ns(p*1.3-uTime*3.0+40.0))-0.5)*0.75*e*step(0.01,uMound[i].w); }
          vec3 n = normalize(N0 + vec3(-g.x, 0.0, g.y));
          vec3 L = SUN, H = normalize(L+V);
          sun *= castShadow(vP, N0);
          sun *= trailSun(p, tr.w, dist);

          float big = ns(p*0.012)*0.6+ns(p*0.05)*0.4;
          vec3 alb = mix(vec3(0.555,0.350,0.215), vec3(0.735,0.515,0.345), big);
          // Spice: thin rust-red veins that the wind combs down the dunes, full of bright grains
          vec2 sw2 = p*vec2(0.030,0.011)+vec2(ns(p*0.021)*2.6,ns(p*0.017+9.0)*1.7); float sv = 1.0-abs(ns(sw2)*2.0-1.0), spice = smoothstep(0.80,0.985,sv)*smoothstep(0.42,0.66,ns(p*0.0062+20.0));
          spice *= 0.55+0.45*smoothstep(0.30,0.70,ns(p*vec2(1.3,0.35))*0.6+ns(p*vec2(5.1,1.4))*0.4); alb = mix(alb, vec3(0.50,0.165,0.055), spice*0.72);
          alb *= 0.93+0.14*mix(ns(p*170.0),hs(floor(p*310.0)),0.5)*exp(-dist*0.08);
          alb *= mix(vec3(1.0), vec3(0.83,0.79,0.76), clamp(tr.z,0.0,1.0)*0.55); alb *= 1.0-clamp(-tr.w*2.2,0.0,0.28);

          float nl = dot(n,L);
          float dif = clamp((nl+0.05)/1.05,0.0,1.0);
          dif = pow(dif,0.82);                              // rough grains catch grazing light
          vec3 skyUp = vec3(0.27,0.37,0.64), skyLow = mix(vec3(0.40,0.38,0.50), vec3(0.78,0.54,0.40), dot(normalize(n.xz+1e-4),normalize(L.xz))*0.5+0.5);
          vec3 amb = mix(skyLow, skyUp, smoothstep(0.55,1.0,n.y))*0.78;
          vec2 sq = p-uSpot.xy; amb *= 1.0-uSpot.w*(0.60*exp(-dot(sq,sq)*3.2)+0.22*exp(-dot(sq,sq)*0.5))*exp(-uSpot.z*2.2);
          vec3 col = alb*(SUNCOL*4.6*dif*sun + amb);
          col += alb*alb*SUNCOL*0.32*(1.0-sun);              // light bounced off the lit faces
          // Forward scatter: crests glow when the sun is behind them
          float fwd = pow(max(dot(-V,L),0.0),5.0);
          float fr = pow(1.0-max(dot(n,V),0.0),4.0);
          col += SUNCOL*alb*sun*(fwd*fr*3.4 + fr*0.35);
          // Quartz glints
          #ifndef LOW
          float lod = max(dist*0.0009,0.004); float lv = exp2(floor(log2(lod)));
          vec2 cell = floor(p/lv*0.7);
          float r1 = hs(cell+3.0), r2 = hs(cell+57.0), r3 = hs(cell+113.0);
          vec3 gn = normalize(n + (vec3(r1,r2*0.6,r3)-vec3(0.5,0.1,0.5))*1.5);
          float gl = pow(max(dot(gn,H),0.0),260.0)*step(0.80-0.42*spice,hs(cell+211.0))*(1.0+1.8*spice);
          col += SUNCOL*gl*9.0*sun*exp(-dist*0.022);
          #endif

          // Sand blowing low over the ground, streaming downhill
          vec2 w = vec2(p.x*0.55 + ns(p*0.03)*9.0, p.y*0.045 - uTime*1.25);
          float st = ns(w)*0.6 + ns(w*vec2(2.3,2.0)-vec2(0.0,uTime*0.9))*0.4;
          st = smoothstep(0.55,0.92,st)*(0.25+0.75*smoothstep(0.35,0.7,ns(p*0.013+vec2(0.0,-uTime*0.07))));
          st *= (1.0-exp(-dist*0.04))*exp(-dist*0.0028);
          col = mix(col, SUNCOL*(0.35+1.35*sun)*vec3(0.92,0.82,0.74), st*0.42*(1.0+uStorm*2.0));

          gl_FragColor = vec4(applyAir(col, ro, vP), 1.0);
        }`
    })
    const mesh = new THREE.Mesh(l ? ring : full, m)
    mesh.frustumCulled = false
    group.add(mesh); meshes.push(mesh)
  }
  group.userData.update = (x, d) => {
    meshes.forEach((m, l) => {
      const s = S0 * 2 ** l * 2
      m.material.uniforms.uO.value.set(Math.round(x / s) * s, Math.round(d / s) * s)
    })
  }
  return group
}
