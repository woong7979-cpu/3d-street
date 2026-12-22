// 받은 차 모델 4종(승용차·해치백·승합차·픽업)을 instancing으로 그림. 파일은 장면이 보인 뒤에 받음
// 원본: Generic passenger car pack, Comrade1280, CC BY 4.0 → dev/make_cars.mjs·make_cars.py로 가볍게 다시 묶음
import * as THREE from 'three';
import { col } from './util.js';
import { Q } from './quality.js';
import { region as RG, FONT } from './region.js';

const PLATES = RG.plates.list.slice(0, 8), ofKind = k => { const l = PLATES.flatMap((p, i) => p[1] === k ? [i] : []); return l.length ? l : [0]; };   // 0 승용차, 1 택시, 2 화물
// 번호판 번호: 택시(노랑)·승용차(흰색)·픽업(초록 글자)
export const TAXI_PLATES = ofKind(1), CAR_PLATES = ofKind(0), PICKUP_PLATES = ofKind(2);
const MAX = 16;

const VERT_HEAD = `#include <common>
  attribute vec2 kd; attribute vec3 aP1, aP2; attribute vec4 aA; uniform vec3 uW[4]; varying vec3 vP1, vP2, vL; varying float vK, vS, vB;
  mat3 spinOf(){ float k=kd.y-1., front=1.-mod(k,2.), a=aA.x, b=aA.y*front, c=cos(a), s=sin(a), d=cos(b), e=sin(b); return mat3(d,0.,-e, 0.,1.,0., e,0.,d)*mat3(1.,0.,0., 0.,c,s, 0.,-s,c); }`;
function vertex(s, W) {
  s.uniforms.uW = { value: W };
  s.vertexShader = s.vertexShader.replace('#include <common>', VERT_HEAD)
    .replace('#include <uv_vertex>', `#include <uv_vertex>
      vK=kd.x; vS=kd.y; vP1=aP1; vP2=aP2; vB=aA.z; if(kd.x>3.5&&kd.y<.5) vMapUv+=vec2(mod(aA.w,4.)*.125, floor(aA.w/4.)*.125);`)
    .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n if(kd.x>1.5&&kd.x<2.5) objectNormal=spinOf()*objectNormal;')
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      if(kd.x>1.5&&kd.x<2.5){ vec3 c=uW[int(kd.y-.5)]*1000.; transformed=spinOf()*(transformed-c)+c; } vL=transformed*.001;`);
}
const LAMP = `{ float lo=min(tx.r,min(tx.g,tx.b)), red=smoothstep(.03,.14,tx.r-tx.g*1.6), pale=smoothstep(.12,.55,lo);
        glowK = vL.z>0. ? tx.rgb*(.25+pale*3.4)*vec3(1.,.93,.78) : tx.rgb*.06+vec3(1.,.035,.015)*red*sqrt(tx.r)*(1.3+vB*5.5); }`;

export function carPack(scene) {
  const c = document.createElement('canvas'); c.width = 4; c.height = 4; const m2 = c.cloneNode(), tex = (cv, srgb) => { const t = new THREE.CanvasTexture(cv); t.flipY = false; t.anisotropy = Q.anisotropy; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  const map = tex(c, true), mask = tex(m2, false), sets = {}, IDS = ['sedan', 'hatch', 'van', 'pickup'];
  const empty = () => { const g = new THREE.BufferGeometry(); for (const [n, d] of [['position', 3], ['normal', 3], ['uv', 2]]) g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(d * 3), d)); g.setAttribute('kd', new THREE.BufferAttribute(new Float32Array(6), 2)); return g; };
  const add = (g, mat) => { const h = new THREE.InstancedMesh(g, mat, MAX); h.frustumCulled = false; h.count = 0; h.visible = false; scene.add(h); return h; };
  for (const id of IDS) {
    const W = [0, 1, 2, 3].map(() => new THREE.Vector3()), mat = new THREE.MeshStandardMaterial({ map, envMapIntensity: 1.5 }), cheap = new THREE.MeshBasicMaterial({ map });
    mat.onBeforeCompile = s => {
      vertex(s, W); s.uniforms.uMask = { value: mask };
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        uniform sampler2D uMask; varying vec3 vP1, vP2, vL; varying float vK, vS, vB; vec3 glowK=vec3(0.); vec3 mk; float isP, isG, dirtK;
        float hc(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
        float nc(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hc(i),hc(i+vec2(1,0)),f.x),mix(hc(i+vec2(0,1)),hc(i+vec2(1,1)),f.x),f.y); }`)
        .replace('#include <map_fragment>', `vec4 tx=texture2D(map,vMapUv); mk=texture2D(uMask,vMapUv).rgb; float body=1.-step(.5,vK); isG=step(2.5,vK)*step(vK,3.5); isP=mk.r*body;
        vec3 paint=mix(vP1,vP2,smoothstep(.795,.805,vL.y)); paint*=.80+.14*nc(vL.xz*2.3)+.10*nc(vL.zy*vec2(9.,5.)+3.); /* 물 자국과 바랜 얼룩 */ diffuseColor.rgb=mix(tx.rgb,paint*tx.rgb,isP);
        if(vK>3.5){ if(vS>1.5){ diffuseColor.rgb=tx.rgb; glowK=tx.rgb*tx.rgb*.95; diffuseColor.rgb*=.35; } else if(vS>.5) diffuseColor.rgb=mix(paint*.8,vec3(.9),smoothstep(.3,.6,tx.g)); else { diffuseColor.rgb=tx.rgb; if(vL.z<0.) glowK=tx.rgb*.22; } }
        else if(isG>.5) diffuseColor.rgb=vec3(.008,.010,.013);
        else if(vK>.5&&vK<1.5) ${LAMP}
        dirtK=smoothstep(.72,.12,vL.y)*(.35+.65*nc(vL.zy*vec2(3.,7.)+vL.x))*(1.-isG); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.055,.047,.038),dirtK*.58);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(mix(clamp(mk.g,.12,1.),.2,isP),.05,isG); if(vK>3.5) roughnessFactor=.45; roughnessFactor=min(1.,roughnessFactor+dirtK*.4);')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=mk.b*(1.-isP)*(1.-isG)*step(vK,2.5)*(1.-dirtK);')
        .replace('#include <emissivemap_fragment>', `totalEmissiveRadiance=glowK;
        if(isP+isG>.3){ // 도장·유리에 흐르는 거리 불빛: 반사 방향으로 고른 가상의 간판 줄
          vec3 w=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix), n=inverseTransformDirection(normal,viewMatrix); float fr=.05+.95*pow(1.-max(dot(normalize(vViewPosition),normal),0.),5.);
          vec2 q=vec2(atan(w.z,w.x)*4.+dot(cameraPosition.xz,vec2(.05)),w.y*3.); float b=smoothstep(.52,.85,nc(q*vec2(1.,1.7)))*smoothstep(-.02,.15,w.y)*smoothstep(.85,.3,w.y);
          vec3 k=mix(vec3(1.,.62,.3),mix(vec3(1.,.22,.2),vec3(.4,.75,1.),step(.55,nc(q*.7+7.))),smoothstep(.4,.7,nc(q*.45+3.)));
          totalEmissiveRadiance+=k*b*fr*(2.2-dirtK+isG*2.6);
          if(isG>.5){ vec3 lp=vL; float d=length((vec2(abs(lp.x)-.36,lp.y-1.08))*vec2(1.,.8)), hd=.7*smoothstep(.13,.07,d), sh=smoothstep(.02,-.04,abs(abs(lp.x)-.36)-.21)*smoothstep(.98,.90,lp.y); float in1=(1.-max(hd,sh))*smoothstep(.75,.98,lp.y); totalEmissiveRadiance+=vec3(.020,.016,.013)*in1*(1.-fr); } }`);
    };
    mat.customProgramCacheKey = () => 'carpack';
    cheap.onBeforeCompile = s => { vertex(s, W); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vP1, vL; varying float vK, vB;').replace('#include <opaque_fragment>', `{ vec4 tx=texture2D(map,vMapUv); vec3 glowK=vec3(0.); if(vK>.5&&vK<1.5) ${LAMP} outgoingLight=vK<.5?tx.rgb*vP1*.13:vK>3.5?tx.rgb*.3:glowK; }\n#include <opaque_fragment>`); };
    cheap.customProgramCacheKey = () => 'carpackR';
    const o = sets[id] = { W, near: add(empty(), mat), far: add(empty(), mat), sign: null, mirror: add(empty(), cheap) }; o.mirror.layers.set(2);
    for (const h of [o.near, o.far]) h.castShadow = h.receiveShadow = true; if (id === 'sedan') { o.sign = add(empty(), mat); o.signM = add(empty(), cheap); o.signM.layers.set(2); }
  }
  const api = { ready: false, sets, async load() {
    const s = Q.photo <= 512 ? '.s' : '', pic = async n => createImageBitmap(await (await fetch(`assets/opt/${n}${s}.jpg`)).blob());
    const [buf, a, b] = await Promise.all([fetch('assets/opt/cars.bin').then(r => { if (!r.ok) throw Error('cars.bin'); return r.arrayBuffer(); }), pic('cars_color'), pic('cars_mask')]);
    // 그림: 번호판과 택시 글자를 빈 칸에 그려 넣음
    const k = a.width / 2048, g = c.getContext('2d'); c.width = a.width; c.height = a.height; g.drawImage(a, 0, 0); g.scale(k, k); g.textAlign = 'center'; g.textBaseline = 'middle'; const TH = FONT.plate, WORD = RG.taxi;
    PLATES.forEach(([t, kind], i) => { const x = 1024 + i % 4 * 256, y = 512 + (i >> 2) * 128, ink = kind === 2 ? '#14532c' : '#141418'; g.fillStyle = RG.plates.colors[kind] || '#dcdeda'; g.fillRect(x, y, 256, 128); g.strokeStyle = ink; g.lineWidth = 4; g.strokeRect(x + 9, y + 9, 238, 110); g.fillStyle = ink; g.font = `bold 56px ${TH}`; g.fillText(t, x + 128, y + 52, 216); g.font = `bold 23px ${TH}`; g.fillText(RG.plates.city, x + 128, y + 99, 230); });
    g.fillStyle = '#ffe7a4'; g.fillRect(1024, 768, 540, 128); g.fillStyle = '#b3120c'; g.font = 'bold 104px Arial'; g.fillText(WORD.sign, 1280, 834, 480);
    g.fillStyle = '#000'; g.fillRect(1024, 896, 1024, 128); g.fillStyle = '#fff'; g.font = 'bold 84px Arial'; g.fillText(WORD.strip, 1536, 962, 980);
    m2.width = b.width; m2.height = b.height; m2.getContext('2d').drawImage(b, 0, 0); for (const t of [map, mask]) { t.dispose(); t.needsUpdate = true; }
    const n = new DataView(buf).getUint32(0, true), H = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), at = (T, [o, l]) => new T(buf, 4 + n + o, l);
    for (const q of H.cars) {
      const A = { position: new THREE.BufferAttribute(at(Int16Array, q.p), 4), normal: new THREE.BufferAttribute(at(Int8Array, q.nrm), 4, true), uv: new THREE.BufferAttribute(at(Uint16Array, q.uv), 2, true), kd: new THREE.BufferAttribute(at(Uint8Array, q.k), 4) }, o = sets[q.id];
      const inst = [['aP1', 3], ['aP2', 3], ['aA', 4]].map(([n, d]) => [n, d]);
      const use = (h, i) => { const g = new THREE.BufferGeometry(); for (const n in A) g.setAttribute(n, A[n]); g.setIndex(new THREE.BufferAttribute(at(Uint16Array, q.idx[i]), 1)); for (const [n, d] of inst) { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * d), d); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); } h.geometry.dispose(); h.geometry = g; };
      q.wheels.forEach((w, i) => o.W[i].set(...w)); o.R = q.wheels[0][1]; o.long = q.box[2][1] - q.box[2][0]; o.nose = q.box[2][1];
      use(o.near, 0); use(o.far, 1); use(o.mirror, 1); if (o.sign) { use(o.sign, 2); use(o.signM, 2); }
    }
    api.ready = true;
  },
  // list = [{id, taxi, p1, p2, plate, m: 위치·방향을 가진 물체, spin, steer, brake}]. eye = 카메라
  update(list, eye) {
    if (!api.ready) return; const all = []; for (const id of IDS) for (const n of ['near', 'far', 'mirror', 'sign', 'signM']) if (sets[id][n]) { sets[id][n].count = 0; all.push(sets[id][n]); }
    for (const v of list) {
      const o = sets[v.id], d = Math.hypot(v.m.position.x - eye.x, v.m.position.z - eye.z); if (d > Q.far) continue; v.near = d < Q.trafficNear + (v.near ? 1 : 0); v.m.updateMatrix();
      for (const h of [v.near ? o.near : o.far, d < 70 ? o.mirror : null, v.taxi ? o.sign : null, v.taxi && d < 70 ? o.signM : null]) { if (!h || h.count >= MAX) continue; const i = h.count++, a = h.geometry.attributes; h.setMatrixAt(i, _m.copy(v.m.matrix).multiply(MM)); a.aP1.setXYZ(i, ...v.p1); a.aP2.setXYZ(i, ...v.p2); a.aA.setXYZW(i, v.spin % 6.28318, v.steer, v.brake, v.plate); }
    }
    for (const h of all) { h.visible = h.count > 0; if (!h.visible) continue; h.instanceMatrix.needsUpdate = true; const a = h.geometry.attributes; a.aP1.needsUpdate = a.aP2.needsUpdate = a.aA.needsUpdate = true; }
  } };
  return api;
}
const _m = new THREE.Matrix4(), MM = new THREE.Matrix4().makeScale(.001, .001, .001);
export const paintOf = (a, b = a) => ({ p1: col(a), p2: col(b) });
