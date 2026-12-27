import * as THREE from 'three'
import { airGLSL, airUniforms } from './atmosphere.js'

export function createSky() {
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: airUniforms,
    vertexShader: `varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.0); gl_Position = p.xyww; }`,
    fragmentShader: airGLSL + /* glsl */ `
      uniform float uTime; varying vec3 vD;
      float hs(vec2 p){ vec3 q=fract(vec3(p.xyx)*0.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
      float ns(vec2 p){ vec2 i=floor(p),f=p-i; f=f*f*(3.-2.*f); return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+1.),f.x),f.y); }
      float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*ns(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return s; }
      // Far mesas: flat tops, steep sides, each range paler than the one in front
      float ridge(float a, float f, float seed){
        float n = ns(vec2(a*f,seed)); float top = smoothstep(0.50,0.60,n)*0.6 + smoothstep(0.66,0.71,n)*0.4;
        return top + ns(vec2(a*f*7.0,seed+3.0))*0.10 + ns(vec2(a*f*31.0,seed+9.0))*0.035;
      }
      void main(){
        vec3 rd = normalize(vD);
        vec3 c = skyBase(rd);
        float mu = max(dot(rd,SUN),0.0);
        // High thin cloud, lit from below by the low sun
        if(rd.y>0.0){
          vec2 q = rd.xz/(rd.y+0.13);
          float f = fbm(q*vec2(0.8,1.9)+vec2(uTime*0.006,0.0)+fbm(q*0.9)*1.3);
          float cl = smoothstep(0.47,0.86,f)*smoothstep(0.0,0.16,rd.y)*0.42;
          vec3 cc = mix(vec3(0.72,0.54,0.43), vec3(1.7,0.88,0.44), pow(mu,2.5)*0.8+0.15);
          c = mix(c, cc, cl*(1.0-uStorm));
        }
        // Two moons, hardly brighter than the haze. Only their lit side shows, on the side of the sun.
        for(int i=0;i<2;i++){
          vec3 C = i==0 ? normalize(vec3(-0.10,0.150,-1.0)) : normalize(vec3(0.20,0.262,-1.0)); float R = i==0 ? 0.088 : 0.026;
          vec3 U = normalize(cross(C,vec3(0.0,1.0,0.0))), W = cross(U,C); vec2 q = vec2(dot(rd,U),dot(rd,W))/R; float r = length(q);
          if(r<1.02 && dot(rd,C)>0.0){ vec3 nn = normalize(U*q.x+W*q.y-C*sqrt(max(1.0-r*r,0.0))); float l = smoothstep(-0.10,0.75,dot(nn,normalize(vec3(-0.80,0.32,0.42))));
            float cr = fbm(q*2.1+float(i)*7.0)*0.7+ns(q*9.0)*0.18; c += vec3(0.60,0.49,0.39)*l*(0.45+0.85*cr)*smoothstep(1.015,0.985,r)*max(1.0-uStorm*1.6,0.0)*smoothstep(-0.02,0.14,rd.y)*(i==0?0.62:0.80); }
        }
        float a = atan(rd.x,-rd.z), el = rd.y;
        for(int i=0;i<3;i++){
          float fi = float(i);
          float hgt = -0.075 + ridge(a+fi*2.1, 3.2-fi*0.55, 11.0+fi*17.0)*(0.125-fi*0.018) + (2.0-fi)*0.008;
          float m = smoothstep(0.0012,-0.0012,el-hgt);
          vec3 haze = skyBase(normalize(vec3(rd.x,0.02,rd.z)));
          vec3 rock = mix(vec3(0.20,0.12,0.13), haze, 0.80-fi*0.0+ (2.0-fi)*-0.0 - fi*0.10);
          rock *= 0.96+0.08*ns(vec2(a*90.0,el*260.0));
          c = mix(c, mix(rock,haze,smoothstep(0.03,-0.06,el)*0.75), m);
        }
        // Somebody built these. Stepped halls the size of mountains, lost in the dust.
        for(int i=0;i<4;i++){
          float fi = float(i), x = a - (i==0 ? 0.30 : i==1 ? -0.52 : i==2 ? 1.75 : -1.9), H = i==0 ? 0.150 : i==1 ? 0.082 : 0.12, w = 0.0;
          for(int k=0;k<4;k++){ float fk = float(k), top = H*(0.34+0.22*fk), hw = H*(1.55-0.40*fk)-max(el,0.0)*0.26, off = H*0.16*fk*(i==1?-1.0:1.0); w = max(w, smoothstep(0.0011,-0.0011,abs(x-off)-hw)*smoothstep(0.0011,-0.0011,el-top)); }
          float face = step(0.0, x*0.9+0.02*sin(el*0.0)), slit = smoothstep(0.30,0.12,abs(fract(x/H*9.0)-0.5))*step(0.012,el);
          vec3 hz = skyBase(normalize(vec3(rd.x,0.03,rd.z))); vec3 r2 = mix(vec3(0.20,0.13,0.11), hz, 0.66+0.10*face-0.05*slit);
          c = mix(c, mix(r2,hz,smoothstep(0.075,-0.02,el)*0.80), w*0.93*smoothstep(-0.03,0.045,el));
        }
        float disc = smoothstep(0.99925,0.99955,dot(rd,SUN));
        c += SUNCOL*vec3(1.0,1.15,1.2)*disc*46.0*(1.0-uStorm);
        gl_FragColor = vec4(c,1.0);
      }`
  }))
  m.frustumCulled = false; m.renderOrder = 10
  return m
}
