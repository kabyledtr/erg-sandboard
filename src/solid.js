import * as THREE from 'three'
import { airGLSL, airUniforms } from './atmosphere.js'
import { cascadeGLSL } from './cascades.js'
import { shadowGLSL } from './shadows.js'
import { terrainGLSL, seedUniform } from './terrain.js'

// Lighting for everything solid that is not the rider: ruins, bones, the creature.
export function solidMaterial(cas, sh, { map = null, normalMap = null, vertex = '', uniforms = {}, decl = '', bone = 0, paint = false, dye = null, shear = false, rust = 0, rest = 0 } = {}) {
  const u = { ...airUniforms, ...cas.uniforms, ...sh.uniforms, uSeed: seedUniform, uMap: { value: map }, uNrm: { value: normalMap }, uBone: { value: bone }, uRust: { value: rust }, uJawF: { value: 0 }, uDye: { value: dye }, ...uniforms }
  if (paint) { // colour and kind of matter per point: 0 plaster, 1 wood, 2 beam, 3 cloth, 4 leaf, 5 clay and iron, 6 flame, 7 indoors
    decl += 'attribute vec4 aC; varying vec4 vC;'
    vertex += `vC = aC; { float sw = fract(aC.a), ph = 0.0;
      #ifdef USE_INSTANCING
        ph = instanceMatrix[3].x+instanceMatrix[3].z;
      #endif
      pos.x += sin(uTime*1.9+ph+pos.y*1.1+pos.z*0.8)*sw*0.30; pos.y += sin(uTime*2.7+ph+pos.x*1.3)*sw*0.12; pos.z += cos(uTime*1.6+ph+pos.x*0.9)*sw*0.22; }`
  }
  const vs = (depth) => /* glsl */ `
    ${terrainGLSL} ${decl} varying float vMaw, vUp; uniform float uTime; varying vec3 vP, vN, vL, vO; varying vec2 vUv; varying vec4 vI;
    void main(){
      vec3 pos = position, nor = normal; vMaw = 0.0; ${vertex}
      mat4 M = modelMatrix; vI = vec4(0.5);
      #ifdef USE_INSTANCING
        M = modelMatrix*instanceMatrix; vI = vec4(fract(instanceMatrix[3].x*0.37), fract(instanceMatrix[3].z*0.73), 0.0, length(M[1].xyz));
      #endif
      vO = nor; vec4 w = M*vec4(pos,1.0); vP = w.xyz; vec3 s2 = vec3(dot(M[0].xyz,M[0].xyz),dot(M[1].xyz,M[1].xyz),dot(M[2].xyz,M[2].xyz)); vN = normalize(${shear ? 'transpose(inverse(mat3(M)))*nor' : 'mat3(M)*(nor/s2)'}+vec3(0.0,1e-6,0.0)); vL = pos*vec3(length(M[0].xyz),length(M[1].xyz),length(M[2].xyz)); ${rest ? `vL = position*${rest === true ? 'uScale' : rest.toFixed(2)}; vO = normal;` : ''} vUv = uv;
      ${depth ? '' : 'vUp = distance(w.xz,cameraPosition.xz)<95.0 ? w.y-terrainH(vec2(w.x,-w.z),0.05) : max(vL.y,0.0);'}
      gl_Position = projectionMatrix*viewMatrix*w;
    }`
  const m = new THREE.ShaderMaterial({
    uniforms: u, defines: map ? { HAS_MAP: 1, ...(dye ? { DYE: 1 } : {}) } : paint ? { PAINT: 1 } : {}, vertexShader: vs(), side: map || paint ? THREE.DoubleSide : THREE.FrontSide,
    fragmentShader: terrainGLSL + airGLSL + cascadeGLSL + shadowGLSL + /* glsl */ `
      uniform sampler2D uMap, uNrm; uniform float uBone, uRust; varying vec3 vP, vN, vL, vO; varying vec2 vUv; varying vec4 vI; varying float vMaw, vUp; uniform float uJawF, uTime;
      #ifdef DYE
      uniform vec3 uDye;
      #endif
      #ifdef PAINT
      varying vec4 vC;
      #endif
      float n3(vec3 p){ vec3 w = abs(vO); w/=max(w.x+w.y+w.z,1e-4); return vn(p.yz)*w.x+vn(p.xz)*w.y+vn(p.xy)*w.z; }
      void main(){
        vec3 n = normalize(vN+vec3(0.0,1e-5,0.0)); vec3 V = normalize(cameraPosition-vP); vec2 g2 = vec2(vP.x,-vP.z);
        float up = vUp;
        #ifdef HAS_MAP
          vec3 alb = pow(texture2D(uMap,vUv).rgb,vec3(2.2))*1.05;
          #ifdef DYE
            float cool = smoothstep(0.95,1.35,max(alb.b,alb.g*0.9)/max(alb.r,0.004)); alb = mix(alb, uDye*clamp(dot(alb,vec3(0.3,0.5,0.2))/0.055,0.0,2.2), cool);
            float lm = dot(alb,vec3(0.3,0.5,0.2)), yel = smoothstep(0.60,0.72,alb.g/max(alb.r,0.004))*smoothstep(0.62,0.42,alb.b/max(alb.g,0.004))*smoothstep(0.02,0.06,lm), wht = smoothstep(0.16,0.34,min(alb.r,min(alb.g,alb.b))); alb = mix(alb, uDye*(0.5+lm*4.0), yel); alb = mix(alb, lm*vec3(0.62,0.47,0.34), wht); // nothing out here stays white or yellow
          #endif
          vec3 q1 = dFdx(vP), q2 = dFdy(vP); vec2 s1 = dFdx(vUv), s2 = dFdy(vUv);
          vec3 T = normalize(q1*s2.y-q2*s1.y+1e-6), B = normalize(-q1*s2.x+q2*s1.x+1e-6); vec3 tn = texture2D(uNrm,vUv).xyz*2.0-1.0;
          n = normalize(mat3(T,B,n)*(tn*vec3(1.4,1.4,1.0)));
          if(!gl_FrontFacing) n = -n;
          float maw = smoothstep(0.02,0.10,vMaw)*smoothstep(0.98,0.90,vMaw)*uJawF;
          alb = mix(alb, vec3(0.055,0.012,0.010)*(0.5+smoothstep(0.35,0.65,vn(vec2(vP.x*2.2+vP.z*2.2,3.0)))), maw);
        #elif defined(PAINT)
          int kd = int(floor(vC.a+0.001)); if(!gl_FrontFacing) n = -n;
          float near = exp(-distance(cameraPosition,vP)*0.02), hgt = 0.0; vec3 alb = vC.rgb, q = vL+vI.xyz*40.0, wn = abs(vO); float hz = wn.x>wn.z ? q.z : q.x;
          if(kd==0){
            float a = n3(q*0.55), b = near>0.06 ? n3(q*3.1+9.0) : 0.5, c = near>0.25 ? n3(q*19.0+3.0) : 0.5;
            float peel = smoothstep(0.66,0.70,a+(b-0.5)*0.30+0.09*smoothstep(1.6,0.0,up)), row = q.y/0.15, col = hz/0.36+0.5*mod(floor(row),2.0);
            float joint = max(smoothstep(0.80,0.95,abs(fract(row)*2.0-1.0)), smoothstep(0.90,0.98,abs(fract(col)*2.0-1.0)));
            alb *= mix(vec3(1.06,1.02,0.97),vec3(0.88,0.80,0.74),vI.x)*(0.82+0.26*a+0.10*b)*(0.90+0.18*c);
            alb *= 1.0-0.22*smoothstep(0.55,0.85,vn(vec2(hz*2.6,q.y*0.16)))*step(wn.y,0.6);                  // rain and dust streaks
            float seam = max(smoothstep(0.965,0.995,abs(fract(q.y/1.15)*2.0-1.0)),smoothstep(0.975,0.995,abs(fract(hz/2.3+0.5*mod(floor(q.y/1.15),2.0))*2.0-1.0)))*step(wn.y,0.6); alb *= 1.0-0.35*seam; alb *= 1.0-0.10*peel;
            hgt = a*0.04+b*0.018+c*0.006-seam*0.03;
          } else if(kd==1||kd==2){
            vec2 g = kd==1 ? vec2(hz*26.0,q.y*1.1) : vec2(q.y*26.0+wn.y*(wn.x>wn.z?q.x:q.z)*20.0,hz*1.1); float a = vn(g), b = vn(g*vec2(3.1,2.0)+7.0);
            alb *= (0.62+0.55*a)*(0.85+0.28*b); alb = mix(alb, vec3(0.42,0.33,0.25), smoothstep(0.55,0.9,vn(q.xy*2.3+q.z))*0.35); hgt = a*0.010+b*0.004;   // sun-bleached
          } else if(kd==3){ float a = vn(vec2(hz*150.0,1.0))*vn(vec2(q.y*150.0+wn.y*q.z*150.0,5.0)); alb *= 0.80+0.55*a*near+0.2*(1.0-near); hgt = n3(q*5.0)*0.012; }
          else if(kd==8){ // cracked hide with sand caught in the folds
            float a = n3(q*0.42), b = n3(q*1.7+9.0), c = near>0.2 ? n3(q*7.0+3.0) : 0.5, cr = smoothstep(0.10,0.0,abs(n3(q*1.05+20.0)-0.5))*0.6+smoothstep(0.08,0.0,abs(n3(q*2.9+40.0)-0.5))*0.4;
            alb *= (0.62+0.55*a)*(0.78+0.40*b)*(0.86+0.26*c)*(1.0-0.55*cr); hgt = a*0.10+b*0.05+c*0.012-cr*0.07; near = max(near,0.35);
            alb = mix(alb, vec3(0.62,0.42,0.27), smoothstep(0.35,0.95,normalize(vN).y)*smoothstep(0.35,0.7,b*0.5+a*0.5)*0.55);
          } else if(kd==9){ float a = vn(vec2(q.x*70.0+q.y*20.0,q.z*16.0-q.y*30.0)), b = n3(q*5.0); alb *= (0.70+0.55*mix(0.5,a,near))*(0.82+0.32*b); hgt = a*0.0025; }
          else if(kd==4) alb *= 0.65+0.7*n3(q*6.0);
          else if(kd==5){ float b = n3(q*7.0), a = n3(q*0.9); alb *= (0.75+0.45*b)*(0.72+0.5*a); alb = mix(alb, alb*vec3(1.5,0.95,0.7), smoothstep(0.55,0.8,vn(vec2(hz*1.3,q.y*0.18)))*0.6); hgt = b*0.008; }
          if(kd!=4&&(kd<6||kd>7)){ vec3 px = dFdx(vP), py = dFdy(vP), r1 = cross(py,n), r2 = cross(n,px); float det = dot(px,r1);
            n = normalize(abs(det)*n-sign(det)*(dFdx(hgt)*r1+dFdy(hgt)*r2)*0.8*near); }
          if(kd<6) alb = mix(alb, vec3(0.665,0.455,0.295), clamp(smoothstep(0.80,1.0,normalize(vN).y)*(kd==0?0.75:kd==3||kd==4?0.0:0.35)+smoothstep(0.75,-0.1,up-n3(q*1.7)*0.8)*0.9,0.0,1.0));
        #else
          vec3 q = vL+vI.xyz*40.0;
          float dv = distance(cameraPosition,vP), a = n3(q*1.1), b = dv<170.0 ? n3(q*4.3+9.0) : 0.5, c = dv<70.0 ? n3(q*17.0+3.0) : 0.5;
          float str = vn(vec2(q.y*1.7+a*1.5, 3.0+vI.x*9.0));
          vec3 stone = mix(vec3(0.33,0.205,0.145), vec3(0.62,0.43,0.29), a*0.45+str*0.55);
          vec3 bonec = mix(vec3(0.50,0.41,0.31), vec3(0.80,0.71,0.57), a*0.6+b*0.4);
          vec3 alb = mix(stone,bonec,uBone)*(0.80+0.28*b)*(0.93+0.14*c); alb = mix(alb, mix(vec3(0.115,0.082,0.066),vec3(0.30,0.135,0.065),smoothstep(0.35,0.75,a*0.6+b*0.5))*(0.8+0.4*c), uRust);
          float hgt = b*0.07+c*0.018+a*0.10+(1.0-uBone)*str*0.07;
          vec3 px = dFdx(vP), py = dFdy(vP); vec3 r1 = cross(py,n), r2 = cross(n,px); float det = dot(px,r1);
          vec3 gr = sign(det)*(dFdx(hgt)*r1+dFdy(hgt)*r2); n = normalize(abs(det)*n-gr*0.6*exp(-distance(cameraPosition,vP)*0.012));
          float drift = clamp(smoothstep(0.74,0.99,normalize(vN).y+a*0.12)*0.85*(1.0-uBone*0.5) + smoothstep(1.3,0.0,(up-a*0.9*min(vI.w*0.4,1.0))/clamp(vI.w*0.30,0.05,1.0)),0.0,1.0);
          alb = mix(alb, vec3(0.665,0.455,0.295), drift);
        #endif
        vec4 gnd = ground(g2); float sun = mix(gnd.w, 1.0, smoothstep(1.0,14.0,up));
        sun *= castShadow(vP+vN*0.15, vN);
        float nl = max(dot(n,SUN),0.0);
        vec3 bounce = vec3(0.62,0.33,0.16)*0.85*clamp(0.5-0.5*n.y,0.0,1.0)*smoothstep(30.0,0.0,up);
        vec3 amb = mix(vec3(0.42,0.36,0.38),vec3(0.27,0.37,0.64),n.y*0.5+0.5)*0.85 + bounce;
        float ao = smoothstep(-0.4,2.2,up)*0.55+0.45;
        float fr = pow(1.0-max(dot(n,V),0.0),4.0);
        vec3 col = alb*(SUNCOL*4.6*nl*sun+amb*ao) + SUNCOL*fr*sun*0.55*pow(max(dot(-V,SUN),0.0),2.0);
        #ifdef PAINT
          if(kd==3||kd==4) col += alb*SUNCOL*2.1*max(-dot(n,SUN),0.0)*sun*(kd==3?0.9:0.5);                    // light through cloth and leaves
          float fl = 0.85+0.15*vn(vec2(uTime*7.0+vI.x*90.0,vI.y*9.0));
          if(kd==6) col = vC.rgb*6.5*fl;
          if(kd==7) col = vC.rgb*(0.55+0.9*exp(-abs(vL.y-1.5)*0.9))*fl*(0.7+0.5*n3(vL*2.0));
        #endif
        gl_FragColor = vec4(applyAir(col,cameraPosition,vP),1.0);
      }`
  })
  m.userData.depth = new THREE.ShaderMaterial({ uniforms: { ...uniforms, uTime: airUniforms.uTime, uSeed: seedUniform }, vertexShader: vs(true), fragmentShader: `void main(){ gl_FragColor=vec4(1.0); }`, colorWrite: false, side: THREE.DoubleSide })
  return m
}
