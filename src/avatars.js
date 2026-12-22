// 사람 모델(Rocketbox, MIT): 동작을 뼈 행렬 표(texture)로 구워 GPU에서 움직이고, 같은 사람은 instancing으로 한 번에 그림
// 가까운 사람과 먼 사람이 같은 모델·같은 동작이라 거리가 바뀌어도 다른 사람으로 보이지 않음
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Q } from './quality.js';
const { min, max, abs, hypot, ceil, floor, round } = Math;

// 이름, 성별, 정밀본(mid) 사용 여부. 전송량 때문에 자주 보이는 6명만 정밀본
const CAST = [
  ['Male_Adult_09', 'male', 1], ['Female_Adult_12', 'female', 1], ['Chef_Female_01', 'female', 1], ['Male_Adult_10', 'male', 1], ['Female_Adult_03', 'female', 1], ['Male_Adult_11', 'male', 1],
  ['Female_Adult_11', 'female', 0], ['Male_Adult_01', 'male', 0], ['Business_Male_02', 'male', 0],
];
export const cast = (Q.tier === 'phone' ? [0, 1, 2, 3, 6] : CAST.map((_, i) => i)).map(i => ({ name: CAST[i][0], sex: CAST[i][1], mid: Q.tier !== 'phone' && !!CAST[i][2], chef: /Chef/.test(CAST[i][0]), dressy: CAST[i][0] === 'Female_Adult_12', suit: /Business/.test(CAST[i][0]) }));
// 동작: [이름, 최대 길이(초), 초당 표본 수]
const CLIPS = [['walk', 9, 30], ['stroll', 9, 30], ['idle', 11, 10], ['idle_look_around', 9, 12], ['sit_table_idle', 13, 10], ['sit_chair_idle', 13, 10], ['talk', 13, 14], ['listen', 11, 10], ['phone_text', 11, 10], ['drink', 11, 14], ['work_table', 11, 15]];

// 화면이 끊기지 않도록 한 frame에 5ms씩만 계산
let mark = 0; export const spent = { ms: 0 };
const breathe = () => performance.now() - mark < 6 ? undefined : new Promise(f => { spent.ms += min(200, performance.now() - mark); let go = () => { go = () => {}; mark = performance.now(); f(); }; requestAnimationFrame(() => go()); setTimeout(() => go(), 60); });

// ── 1. 동작 읽기: 성별마다 한 번, 뼈별 회전값만 뽑음 ──
function readClips(gltf) {
  const root = gltf.scene, bones = [], head = root.getObjectByName('Bip01_Head');
  root.getObjectByName('Bip01_Pelvis').traverse(o => { let p = o.parent; while (p && p !== head) p = p.parent; if (!p) bones.push(o.name); });   // 얼굴 뼈는 머리에 합침
  const table = {}, parts = []; let row = 0;
  for (const [name, cap, fps] of CLIPS) {
    const c = gltf.animations.find(a => a.name === name); if (!c) continue;
    const cut = c.duration > cap + 1, L = cut ? cap : c.duration, n = max(2, round(L * fps)), s0 = cut ? .8 : 0;
    const tr = bones.map(b => c.tracks.find(t => t.name === b + '.quaternion')?.createInterpolant()), rest = bones.map(b => root.getObjectByName(b).quaternion.toArray()), pel = c.tracks.find(t => /Pelvis\.position/.test(t.name))?.createInterpolant();
    const R = new Float32Array(n * bones.length * 4), P = new Float32Array(n * 3), a = new THREE.Quaternion(), b = new THREE.Quaternion(), p0 = root.getObjectByName('Bip01_Pelvis').position.toArray();
    for (let i = 0; i < n; i++) {
      const t = i / n * L, w = cut ? max(0, (t - L + .7) / .7) : 0;   // 잘라 낸 동작은 끝을 처음과 섞어 이음매를 없앰
      tr.forEach((k, j) => { a.fromArray(k ? k.evaluate(s0 + t) : rest[j]); if (w && k) a.slerp(b.fromArray(k.evaluate(s0 + t - L)), w); a.toArray(R, (i * bones.length + j) * 4); });
      const u = [...(pel ? pel.evaluate(s0 + t) : p0)], v = w && pel ? pel.evaluate(s0 + t - L) : u; for (let k = 0; k < 3; k++) P[i * 3 + k] = u[k] + (v[k] - u[k]) * w;
    }
    table[name] = { row, n, fps: n / L, L, sit: /^sit/.test(name), walk: name === 'walk' || name === 'stroll' }; parts.push({ name, n, R, P }); row += n;
  }
  return { bones, table, parts, rows: row, hip: root.getObjectByName('Bip01_Pelvis').position.y };
}

// ── 2. 면 줄이기: 꼭짓점은 그대로 두고 면 목록만 줄이므로 그림·뼈 정보가 유지됨 ──
async function reduce(P, part, idx, goals) {
  const n = P.length / 3, id = new Map(), W = new Int32Array(n), wp = []; let nw = 0;
  for (let i = 0; i < n; i++) { const k = `${part[i]},${round(P[i * 3] * 4000)},${round(P[i * 3 + 1] * 4000)},${round(P[i * 3 + 2] * 4000)}`; let w = id.get(k); if (w === undefined) { w = nw++; id.set(k, w); wp.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); } W[i] = w; }
  const E = new Float64Array(nw * 10), top = new Float32Array(nw).fill(1), out = [];
  const nrm = (a, b, c) => { const ux = wp[b * 3] - wp[a * 3], uy = wp[b * 3 + 1] - wp[a * 3 + 1], uz = wp[b * 3 + 2] - wp[a * 3 + 2], vx = wp[c * 3] - wp[a * 3], vy = wp[c * 3 + 1] - wp[a * 3 + 1], vz = wp[c * 3 + 2] - wp[a * 3 + 2]; return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; };
  const plane = (w, x, y, z, d, k) => { const o = w * 10; E[o] += k * x * x; E[o + 1] += k * x * y; E[o + 2] += k * x * z; E[o + 3] += k * x * d; E[o + 4] += k * y * y; E[o + 5] += k * y * z; E[o + 6] += k * y * d; E[o + 7] += k * z * z; E[o + 8] += k * z * d; E[o + 9] += k * d * d; };
  const err = (u, v) => { const o = u * 10, x = wp[v * 3], y = wp[v * 3 + 1], z = wp[v * 3 + 2]; return E[o] * x * x + 2 * E[o + 1] * x * y + 2 * E[o + 2] * x * z + 2 * E[o + 3] * x + E[o + 4] * y * y + 2 * E[o + 5] * y * z + 2 * E[o + 6] * y + E[o + 7] * z * z + 2 * E[o + 8] * z + E[o + 9]; };
  for (let i = 0; i < n; i++) if (part[i] === 1) top[W[i]] = 4;                  // 얼굴은 더 오래 유지
  let T = []; const seen = new Map();
  for (let t = 0; t < idx.length; t += 3) {
    const a = W[idx[t]], b = W[idx[t + 1]], c = W[idx[t + 2]]; if (a === b || b === c || a === c) continue; T.push([idx[t], idx[t + 1], idx[t + 2]]);
    const N = nrm(a, b, c), l = hypot(...N) || 1e-12; N[0] /= l; N[1] /= l; N[2] /= l; const d = -(N[0] * wp[a * 3] + N[1] * wp[a * 3 + 1] + N[2] * wp[a * 3 + 2]); for (const w of [a, b, c]) plane(w, ...N, d, l * top[w]);
    for (const [p, q] of [[a, b], [b, c], [c, a]]) { const k = min(p, q) * nw + max(p, q), o = seen.get(k); if (o) o.n++; else seen.set(k, { p, q, N, n: 1 }); }
  }
  for (const { p, q, N, n } of seen.values()) if (n === 1) {                     // 열린 가장자리(소매·옷단)는 안으로 밀리지 않게 함
    const e = [wp[q * 3] - wp[p * 3], wp[q * 3 + 1] - wp[p * 3 + 1], wp[q * 3 + 2] - wp[p * 3 + 2]], x = e[1] * N[2] - e[2] * N[1], y = e[2] * N[0] - e[0] * N[2], z = e[0] * N[1] - e[1] * N[0], l = hypot(x, y, z) || 1, d = -(x * wp[p * 3] + y * wp[p * 3 + 1] + z * wp[p * 3 + 2]) / l, k = 3 * (e[0] ** 2 + e[1] ** 2 + e[2] ** 2);
    plane(p, x / l, y / l, z / l, d, k); plane(q, x / l, y / l, z / l, d, k);
  }
  for (const goal of goals) {
    for (let pass = 0; pass < 40 && T.length > goal; pass++) {
      await breathe();
      const ring = Array.from({ length: nw }, () => []); T.forEach((t, i) => { for (const x of t) ring[W[x]].push(i); });
      const done = new Set(), C = [];
      for (const t of T) for (let j = 0; j < 3; j++) { const a = W[t[j]], b = W[t[(j + 1) % 3]], k = min(a, b) * nw + max(a, b); if (done.has(k)) continue; done.add(k); const x = err(a, b), y = err(b, a), l = 1e-9 * hypot(wp[a * 3] - wp[b * 3], wp[a * 3 + 1] - wp[b * 3 + 1], wp[a * 3 + 2] - wp[b * 3 + 2]); C.push([x + l, a, b], [y + l, b, a]); }
      C.sort((a, b) => a[0] - b[0]); await breathe();
      const used = new Uint8Array(nw), dead = new Set(), lim = C.length * .5; let gone = 0;
      for (let c = 0; c < lim && T.length - gone > goal; c++) {
        const [, u, v] = C[c]; if (used[u] || used[v]) continue;
        const map = new Map(); let ok = true;
        for (const i of ring[u]) { const t = T[i], y = t.find(x => W[x] === v), x = t.find(x => W[x] === u); if (y !== undefined && !map.has(x)) map.set(x, y); }
        for (const i of ring[u]) { const t = T[i], x = t.find(x => W[x] === u); if (!map.has(x)) { ok = false; break; }   // 그림 이음선을 넘어 합치지 않음
          const w = t.map(x => W[x]); if (w.includes(v)) continue; const A = nrm(...w), B = nrm(...w.map(x => x === u ? v : x)); if (A[0] * B[0] + A[1] * B[1] + A[2] * B[2] < .25 * hypot(...A) * hypot(...B)) { ok = false; break; } }
        if (!ok) continue;
        for (const i of ring[u]) { const t = T[i]; if (t.some(x => W[x] === v)) { if (!dead.has(i)) { dead.add(i); gone++; } } else T[i] = t.map(x => W[x] === u ? map.get(x) : x); for (const x of t) used[W[x]] = 1; }
        used[u] = used[v] = 1; for (let k = 0; k < 10; k++) E[v * 10 + k] += E[u * 10 + k];
      }
      if (!gone) break; T = T.filter((_, i) => !dead.has(i));
    }
    out.push(new Uint16Array(T.flat()));
  }
  return out;
}

// ── 3. 그림: 몸·머리·머리카락을 한 묶음(배열 texture)으로 ──
const shot = (img, w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, w, h); return g.getImageData(0, 0, w, h).data; };
async function paint(mats, S) {
  const N = S >> 1, C = new Uint8Array(S * S * 4 * 3), D = new Uint8Array(N * N * 4 * 2); let sum = [0, 0];
  for (const [i, m] of mats.entries()) {
    if (!m) continue; await breathe();
    const d = shot(m.map.image, S);
    if (i < 2) for (let k = 0; k < d.length; k += 4) {                          // alpha = 옷·머리카락(1)·살(0). 옷 색을 바꿀 때 살은 그대로 둠
      const r = d[k], g = d[k + 1], b = d[k + 2], hi = max(r, g, b), sat = (hi - min(r, g, b)) / (hi + 1), hue = hi === r ? (g - b) / (hi - min(g, b) + 1) : 9;
      const flesh = min(1, max(0, (hi - 95) / 30)) * min(1, max(0, (sat - .2) / .07)) * min(1, max(0, (.78 - sat) / .08)) * min(1, max(0, (hue - .1) / .1)) * min(1, max(0, (.8 - hue) / .06));
      d[k + 3] = 255 * (1 - flesh);
    }
    C.set(d, S * S * 4 * i);
    if (i < 2) { await breathe(); const n = shot(m.normalMap.image, N), r = shot(m.roughnessMap.image, N); for (let k = 0; k < n.length; k += 4) { n[k + 2] = r[k + 1]; n[k + 3] = 255; } D.set(n, N * N * 4 * i); }
  }
  const tex = (d, s, n, cs) => { const t = new THREE.DataArrayTexture(d, s, s, n); t.colorSpace = cs; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.anisotropy = min(4, Q.anisotropy); t.needsUpdate = true; return t; };
  return { color: tex(C, S, 3, THREE.SRGBColorSpace), detail: tex(D, N, 2, THREE.NoColorSpace), pix: C };
}

// ── 4. 셰이더 ──
const VERT = `
attribute vec4 aW, iP, iF, iG, iT, iU; attribute vec4 aJ; attribute vec2 aK; uniform highp sampler2D tB;
void bones(float r0,float r1,float f,float k,inout vec4 a,inout vec4 b,inout vec4 c){
  for(int i=0;i<NB;i++){ float w=aW[i]*k; if(w<=0.) continue; int x=int(aJ[i]+.5)*3, p=int(r0+.5), q=int(r1+.5);
    a+=w*mix(texelFetch(tB,ivec2(x,p),0),texelFetch(tB,ivec2(x,q),0),f); b+=w*mix(texelFetch(tB,ivec2(x+1,p),0),texelFetch(tB,ivec2(x+1,q),0),f); c+=w*mix(texelFetch(tB,ivec2(x+2,p),0),texelFetch(tB,ivec2(x+2,q),0),f); } }
void avatar(inout vec3 p, inout vec3 n){
  vec4 a=vec4(0.),b=vec4(0.),c=vec4(0.); bones(iF.x,iF.y,iF.z,1.-iG.w,a,b,c); if(iG.w>.004) bones(iG.x,iG.y,iG.z,iG.w,a,b,c);
  if(aK.x>2.5&&abs(aK.y-mod(iU.w,10.))>.5){ p=vec3(0.,-9.,0.); return; }                // 들고 있지 않은 물건은 숨김
  vec4 h=vec4(p,1.); p=vec3(dot(a,h),dot(b,h),dot(c,h))*iF.w; n=normalize(vec3(dot(a.xyz,n),dot(b.xyz,n),dot(c.xyz,n)));
  float s=sin(iP.w), k=cos(iP.w); p=vec3(p.x*k+p.z*s,p.y,p.z*k-p.x*s)+iP.xyz; p.y=max(p.y,floor(iP.y/.15+.5)*.15); n=vec3(n.x*k+n.z*s,n.y,n.z*k-n.x*s); }`;
function material(U, lit) {
  const m = new THREE.MeshStandardMaterial({ roughness: .8, side: THREE.DoubleSide, alphaTest: .42, envMapIntensity: .7 }); m.alphaToCoverage = Q.msaa > 0;
  m.onBeforeCompile = (s, R) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n#define NB 4${VERT}\nvarying vec3 vUv3; varying vec4 vTint, vLook; varying float vCloth;`)
      .replace('#include <beginnormal_vertex>', `vec3 pp=position, objectNormal=normal; avatar(pp,objectNormal); vUv3=vec3(uv,aK.x); vLook=iU; vCloth=aK.y; vTint=aK.y<1.5?iT:vec4(iU.rgb,1.);`)
      .replace('#include <begin_vertex>', 'vec3 transformed=pp;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform highp sampler2DArray tC, tN; uniform vec2 uMean; varying vec3 vUv3; varying vec4 vTint, vLook; varying float vCloth;')
      .replace('#include <map_fragment>', `
float ly=floor(vUv3.z+.5); vec4 tx=ly<2.5?texture(tC,vec3(vUv3.xy,ly)):vec4(0.); vec3 dt=ly<1.5?texture(tN,vec3(vUv3.xy,ly)).xyz:vec3(.5,.5,.62); vec3 kk=tx.rgb;
if(ly<.5){ float l=dot(kk,vec3(.3,.59,.11)), on=tx.a*step(.5,vCloth);
  if(vCloth<1.5) kk=mix(kk,min(vTint.rgb*min(l/uMean.x,1.9),vec3(.62)),on*vTint.a); else kk=mix(kk,kk*vTint.rgb,on);
}
if(ly<1.5) kk*=mix(mix(vec3(1.),vec3(.70,.61,.53),floor(vLook.w*.1)*.25),vec3(1.),tx.a);
if(ly>2.5) kk=vCloth<1.5?vec3(.02):vec3(.75,.72,.66);
diffuseColor.rgb=kk; diffuseColor.a=ly>1.5&&ly<2.5?tx.a:1.;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=ly>2.5?.25:ly>1.5?.6:clamp(dt.z,.3,1.);')
      .replace('#include <normal_fragment_maps>', `if(ly<1.5){ vec3 q0=dFdx(-vViewPosition), q1=dFdy(-vViewPosition); vec2 s0=dFdx(vUv3.xy), s1=dFdy(vUv3.xy); vec3 a=cross(q1,normal), b=cross(normal,q0), T=a*s0.x+b*s1.x, B=a*s0.y+b*s1.y; float d=max(dot(T,T),dot(B,B)); if(d>0.){ d=inversesqrt(d)*faceDirection; vec3 m=dt*2.-1.; m.z=sqrt(max(.05,1.-dot(m.xy,m.xy))); normal=normalize(T*d*m.x+B*d*m.y+normal*m.z); } }`)
      .replace('#include <emissivemap_fragment>', 'if(ly>2.5&&vCloth<1.5&&vUv3.x>.5) totalEmissiveRadiance+=vec3(.45,.65,1.)*1.1;');
    if (lit) { const o = lit({}); o.onBeforeCompile(s, R); }                     // main.js의 거리 불빛 지도
  };
  m.customProgramCacheKey = () => 'avatar' + (lit ? 1 : 0); return m;
}
function depth(U) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  m.onBeforeCompile = s => { Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n#define NB 2${VERT}`).replace('#include <begin_vertex>', 'vec3 transformed=position, nn=vec3(0.,1.,0.); avatar(transformed,nn);'); };
  m.customProgramCacheKey = () => 'avatarDepth'; return m;
}

// ── 5. 한 사람 만들기 ──
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), get = u => loader.loadAsync(u);
async function make(who, gltf, A, { scene, lit, cap, ready }) {
  const root = gltf.scene; root.updateMatrixWorld(true); const nb = A.bones.length, node = A.bones.map(b => root.getObjectByName(b)), at = new Map(A.bones.map((b, i) => [b, i]));
  // 정지 자세 = 묶인 자세. 압축용 축척을 풀어 실제 m 단위로 되돌림
  const meshes = []; root.traverse(o => { if (o.isSkinnedMesh) meshes.push(o); });
  const ref = meshes[0].skeleton, inv = A.bones.map(b => ref.boneInverses[ref.bones.findIndex(x => x.name === b)].clone()), Q0 = node[0].matrixWorld.clone().multiply(inv[0]), Qi = Q0.clone().invert(); for (const m of inv) m.multiply(Qi);
  const P = [], N = [], T = [], J = [], W = [], K = [], I = [], mats = [null, null, null], v = new THREE.Vector3();
  for (const o of meshes) {
    const layer = /opacity/.test(o.material.name) ? 2 : /head/.test(o.material.name) ? 1 : 0, g = o.geometry.attributes, base = P.length / 3, sk = o.skeleton; mats[layer] = o.material;
    const own = inv[0].clone().invert().multiply(sk.boneInverses[sk.bones.findIndex(x => x.name === A.bones[0])]), map = sk.bones.map(b => { while (b && !at.has(b.name)) b = b.parent; return b ? at.get(b.name) : 0; });
    for (let i = 0; i < g.position.count; i++) {
      v.fromBufferAttribute(g.position, i).applyMatrix4(own); P.push(v.x, v.y, v.z); v.fromBufferAttribute(g.normal, i).transformDirection(own); N.push(v.x, v.y, v.z); T.push(g.uv.getX(i), g.uv.getY(i));
      const s = new Map(); for (const c of ['X', 'Y', 'Z', 'W']) { const w = g.skinWeight['get' + c](i); if (w > 0) { const b = map[g.skinIndex['get' + c](i)]; s.set(b, (s.get(b) || 0) + w); } }
      const L = [...s].sort((a, b) => b[1] - a[1]), all = L.reduce((a, b) => a + b[1], 0) || 1; for (let k = 0; k < 4; k++) { J.push(L[k]?.[0] || 0); W.push((L[k]?.[1] || 0) / all); } K.push(layer, 0);
    }
    for (let i = 0; i < o.geometry.index.count; i++) I.push(o.geometry.index.getX(i) + base);
  }
  await breathe();
  { // 옷 조각 구분: 그림 조각마다 평균 높이로 윗옷(1)·아래옷(2)을 나눔. 손과 신발은 0
    const n = P.length / 3, p = Int32Array.from({ length: n }, (_, i) => i), find = i => { while (p[i] !== i) i = p[i] = p[p[i]]; return i; }; for (let i = 0; i < I.length; i += 3) { p[find(I[i])] = find(I[i + 1]); p[find(I[i + 1])] = find(I[i + 2]); }
    const S = new Map(); for (let i = 0; i < n; i++) if (!K[i * 2]) { const k = find(i), s = S.get(k) || [0, 0, 0]; s[0]++; s[1] += P[i * 3 + 1]; s[2] += /Hand|Finger/.test(A.bones[J[i * 4]]) ? 1 : 0; S.set(k, s); }
    for (let i = 0; i < n; i++) if (!K[i * 2]) { const s = S.get(find(i)), y = s[1] / s[0]; K[i * 2 + 1] = s[2] > s[0] * .5 || y < .17 ? 0 : y > .94 ? 1 : 2; }
  }
  const full = I.length / 3, body = await reduce(P, K.filter((_, i) => i % 2 === 0), I, [min(full * .5, 2900), 950]);
  // 손에 드는 물건: 휴대전화(1)·컵(2). 오른손 뼈에 붙임
  const lods = [Uint16Array.from(I), ...body];
  { const hand = at.get('Bip01_R_Hand'), mid = at.get('Bip01_R_Finger2'), h = new THREE.Vector3().setFromMatrixPosition(node[hand].matrixWorld), f = new THREE.Vector3().setFromMatrixPosition(node[mid].matrixWorld), th = new THREE.Vector3().setFromMatrixPosition(node[at.get('Bip01_R_Finger0')].matrixWorld);
    const y = f.clone().sub(h).normalize(), z = th.clone().sub(h).normalize(), x = new THREE.Vector3().crossVectors(y, z).normalize(); z.crossVectors(x, y).normalize(); if (x.y > 0) x.negate();   // x = 손바닥 바깥, y = 손가락 쪽, z = 엄지 쪽
    const add = (g, kind, flag) => { const b = P.length / 3, p = g.attributes.position, n = g.attributes.normal, F = []; for (let i = 0; i < p.count; i++) { const q = [p.getX(i), p.getY(i), p.getZ(i)], m = [n.getX(i), n.getY(i), n.getZ(i)], w = (a, o) => new THREE.Vector3().addScaledVector(x, a[0]).addScaledVector(y, a[1]).addScaledVector(z, a[2]).add(o); const a = w(q, h), c = w(m, new THREE.Vector3()); P.push(a.x, a.y, a.z); N.push(c.x, c.y, c.z); T.push(flag && m[0] > .5 ? 1 : 0, 0); J.push(hand, 0, 0, 0); W.push(1, 0, 0, 0); K.push(3, kind); } for (let i = 0; i < g.index.count; i++) F.push(g.index.getX(i) + b); return F; };
    const props = [...add(new THREE.BoxGeometry(.009, .145, .07).translate(.035, .1, .015), 1, true), ...add(new THREE.CylinderGeometry(.036, .027, .1, 10).rotateX(Math.PI / 2).translate(.045, .085, .02), 2, false)];
    for (const k of [0, 1]) lods[k] = Uint16Array.from([...lods[k], ...props]); }
  await breathe();

  // 뼈 행렬 표: 가로 = 뼈×3, 세로 = 동작 frame
  const wide = nb * 3, B = new Uint16Array(wide * A.rows * 4), H = THREE.DataUtils.toHalfFloat, par = node.map(o => at.has(o.parent.name) ? at.get(o.parent.name) : -1), wM = node.map(() => new THREE.Matrix4()), L = new THREE.Matrix4(), M = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), base = node[0].parent.matrixWorld;
  const hip = node[0].position, scale = hip.y / A.hip, foot = ['Bip01_L_Foot', 'Bip01_L_Toe0', 'Bip01_R_Foot', 'Bip01_R_Toe0'].map(n => at.get(n)), restY = foot.map(b => node[b].matrixWorld.elements[13]), clips = {};
  for (const c of A.parts) {
    const t = A.table[c.name], e = clips[c.name] = { ...t, step: null }, F = [], pv = new THREE.Vector3(); let mx = 0, mz = 0; for (let i = 0; i < c.n; i++) { mx += c.P[i * 3] / c.n; mz += c.P[i * 3 + 2] / c.n; }
    const dz = t.walk ? (c.P[(c.n - 1) * 3 + 2] - c.P[2]) / (c.n - 1) : 0;
    for (let i = 0; i < c.n; i++) {
      if (i % 8 === 0) await breathe();
      const solve = dy => { for (let b = 0; b < nb; b++) { q.fromArray(c.R, (i * nb + b) * 4); if (b) pv.copy(node[b].position); else pv.set((c.P[i * 3] - (t.walk || t.sit ? mx : 0)) * scale, c.P[i * 3 + 1] * scale + dy, (c.P[i * 3 + 2] - (t.sit ? mz : t.walk ? c.P[2] + dz * i : 0)) * scale); L.compose(pv, q, one); wM[b].multiplyMatrices(par[b] < 0 ? base : wM[par[b]], L); } };
      solve(0); let low = 1e9; foot.forEach((b, k) => { low = min(low, wM[b].elements[13] - restY[k]); });
      const dy = -low; if (!t.sit) solve(dy);                                    // 낮은 쪽 발이 늘 바닥에 닿게 함
      else (e.low ||= []).push(low), (e.hip ||= []).push(wM[0].elements[13]);
      F.push(foot.map((b, k) => [wM[b].elements[13] - restY[k], wM[b].elements[14]]));
      for (let b = 0; b < nb; b++) { M.multiplyMatrices(wM[b], inv[b]); const m = M.elements; for (let r = 0; r < 3; r++) for (let k = 0; k < 4; k++) B[((t.row + i) * wide + b * 3 + r) * 4 + k] = H(m[r + k * 4]); }
    }
    if (t.sit) { e.low = min(...e.low); e.hip = e.hip.reduce((a, b) => a + b) / c.n; }
    if (t.walk) {                                                               // 디딘 발이 뒤로 밀린 만큼 몸이 나아감 → 발이 미끄러지지 않음
      const S = [0]; for (let i = 0; i < c.n; i++) { const a = F[i], b = F[(i + 1) % c.n]; let best = 1e9, d = 0; for (let k = 0; k < 4; k++) { const y = max(a[k][0], b[k][0]); if (y < best) { best = y; d = a[k][1] - b[k][1]; } } S.push(S[i] + max(0, d)); }
      e.step = S; e.speed = S[c.n] / t.L;
    }
  }
  const tB = new THREE.DataTexture(B, wide, A.rows, THREE.RGBAFormat, THREE.HalfFloatType); tB.needsUpdate = true;
  const img = await paint(mats, who.mid ? (Q.tier === 'high' ? 1024 : 768) : 512); for (const m of mats) if (m) for (const k of ['map', 'normalMap', 'roughnessMap']) m[k]?.image.close?.();
  let lum = 0, cnt = 0; { const S = img.color.image.width, lin = x => (x / 255) ** 2.2; for (let i = 0; i < K.length / 2; i++) if (!K[i * 2] && K[i * 2 + 1] === 1) { const u = ((T[i * 2] % 1) + 1) % 1, w = ((T[i * 2 + 1] % 1) + 1) % 1, o = (floor(w * (S - 1)) * S + floor(u * (S - 1))) * 4; if (img.pix[o + 3] > 128) { lum += .3 * lin(img.pix[o]) + .59 * lin(img.pix[o + 1]) + .11 * lin(img.pix[o + 2]); cnt++; } } }
  const U = { tB: { value: tB }, tC: { value: img.color }, tN: { value: img.detail }, uMean: { value: new THREE.Vector2(max(.012, lum / max(1, cnt)), 0) } }, mat = material(U, lit), dm = depth(U);

  const F32 = (a, n) => new THREE.Float32BufferAttribute(a, n), attrs = { position: F32(P, 3), normal: F32(N, 3), uv: F32(T, 2), aW: F32(W, 4), aJ: new THREE.Uint8BufferAttribute(J, 4), aK: new THREE.Uint8BufferAttribute(K, 2) };
  const layer = (index, shadow) => {
    const g = new THREE.InstancedBufferGeometry(), d = new Float32Array(cap * 20), ib = new THREE.InstancedInterleavedBuffer(d, 20); ib.setUsage(THREE.DynamicDrawUsage);
    for (const k in attrs) g.setAttribute(k, attrs[k]); ['iP', 'iF', 'iG', 'iT', 'iU'].forEach((k, i) => g.setAttribute(k, new THREE.InterleavedBufferAttribute(ib, 4, i * 4))); g.setIndex(new THREE.BufferAttribute(index, 1)); g.instanceCount = 0;
    const m = new THREE.Mesh(g, mat); m.name = shadow ? 'peopleShadow' : 'people'; m.frustumCulled = false; m.visible = false; m.receiveShadow = !shadow; m.castShadow = shadow; m.matrixAutoUpdate = false; let n = 0, shown = 0;
    if (shadow) { m.customDepthMaterial = dm; m.onBeforeShadow = () => { g.instanceCount = shown; }; m.onBeforeRender = () => { g.instanceCount = 0; }; }   // 그림자 전용: 화면에는 그리지 않음
    scene.add(m);
    return { m, g, add(a) { if (n < cap) d.set(a, n++ * 20); }, flush() { shown = g.instanceCount = n; m.visible = n > 0; if (n) { ib.clearUpdateRanges(); ib.addUpdateRange(0, n * 20); ib.needsUpdate = true; } n = 0; } };
  };
  const out = { who, clips, tris: lods.map(l => l.length / 3), lod: lods.map(l => layer(l, false)), shadow: layer(lods[2], true), U, min: P.reduce((a, b, i) => i % 3 === 1 ? min(a, b) : a, 9) };
  await ready?.(out); return out;
}

// 툭툭 기사: 앉은 자세에서 두 손을 핸들로 뻗게 한 뒤 움직이지 않는 mesh 하나로 굳힘. 두 번째 자세(핸들을 꺾음)는 morph
// 좌표는 툭툭 기준: 엉덩이 [0, .955, -.12], 손잡이 [±.295, 1.185, .3], 핸들 축 z .4
const TILT = .24;
export function bakeDriver(gltf, A) {
  const root = gltf.scene, node = n => root.getObjectByName(n), part = A.parts.find(p => p.name === 'sit_chair_idle') || A.parts.find(p => /^sit/.test(p.name)), nb = A.bones.length, keep = A.bones.map(b => { const o = node(b); return [o, o.position.clone(), o.quaternion.clone()]; });
  const pos = o => new THREE.Vector3().setFromMatrixPosition(o.matrixWorld), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion();
  const spin = (o, q) => { o.getWorldQuaternion(q1).premultiply(q); o.parent.getWorldQuaternion(q2).invert(); o.quaternion.copy(q2.multiply(q1)); o.updateMatrixWorld(true); };
  const aim = (o, tip, to) => { const c = pos(o); spin(o, new THREE.Quaternion().setFromUnitVectors(pos(tip).sub(c).normalize(), to.clone().sub(c).normalize())); };
  keep.forEach(([o], b) => o.quaternion.fromArray(part.R, b * 4)); root.updateMatrixWorld(true);
  const hip = pos(keep[0][0]), off = new THREE.Vector3(0, .955, -.12).sub(hip), meshes = []; root.traverse(o => { if (o.isSkinnedMesh) meshes.push(o); });
  const sit = keep.map(([o]) => o.quaternion.clone()), poses = [0, TILT].map(a => {
    keep.forEach(([o], i) => o.quaternion.copy(sit[i])); root.updateMatrixWorld(true);
    spin(node('Bip01_Spine') || keep[1][0], new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), .10));   // 앞으로 조금 숙임
    for (const s of [1, -1]) {
      const n = `Bip01_${s > 0 ? 'L' : 'R'}_`, U = node(n + 'UpperArm'), F = node(n + 'Forearm'), H = node(n + 'Hand'), x = .295 * s, z = .3 - .4;
      const grip = new THREE.Vector3(x * Math.cos(a) + z * Math.sin(a), 1.185, .4 - x * Math.sin(a) + z * Math.cos(a)).sub(off), dir = new THREE.Vector3(-s * .28, -.22, 1).normalize(), wrist = grip.clone().addScaledVector(dir, -.085).add(new THREE.Vector3(0, .035, 0));
      const S = pos(U), la = pos(F).distanceTo(S), lb = pos(H).distanceTo(pos(F)), v = wrist.clone().sub(S), d = min(v.length(), (la + lb) * .995); v.normalize();
      const k = (la * la - lb * lb + d * d) / (2 * d), h = Math.sqrt(max(0, la * la - k * k)), pole = new THREE.Vector3(s * .75, -1, -.25); pole.addScaledVector(v, -pole.dot(v)).normalize();
      const elbow = S.clone().addScaledVector(v, k).addScaledVector(pole, h); U.updateMatrixWorld(true); aim(U, F, elbow); aim(F, H, S.clone().addScaledVector(v, d));
      // 손: 손가락은 앞으로, 손바닥은 아래로 두고 손잡이를 감아쥠
      const f = pos(node(n + 'Finger2')).sub(pos(H)).normalize(), t = pos(node(n + 'Finger0')).sub(pos(H)).normalize(), base = (y, z) => { const X = new THREE.Vector3().crossVectors(y, z).normalize(); return new THREE.Matrix4().makeBasis(X, y, new THREE.Vector3().crossVectors(X, y)); };
      spin(H, new THREE.Quaternion().setFromRotationMatrix(base(dir, new THREE.Vector3(-s, -.25, 0)).multiply(base(f, t).transpose())));
      const side = new THREE.Vector3(1, 0, s * .28).normalize(); for (const i of [1, 2, 3, 4]) for (const j of ['', '1', '2']) { const o = node(n + 'Finger' + i + j); if (o) spin(o, new THREE.Quaternion().setFromAxisAngle(side, j ? .95 : .62)); }
    }
    root.updateMatrixWorld(true); const P = [], N = [], v = new THREE.Vector3(), w = new THREE.Vector3();
    for (const m of meshes) { m.skeleton.update(); const p = m.geometry.attributes.position, nn = m.geometry.attributes.normal; for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i); w.fromBufferAttribute(nn, i).multiplyScalar(.01).add(v); m.applyBoneTransform(i, v); m.applyBoneTransform(i, w); v.applyMatrix4(m.matrixWorld); w.applyMatrix4(m.matrixWorld).sub(v).normalize(); P.push(v.x + off.x, v.y + off.y, v.z + off.z); N.push(w.x, w.y, w.z); } }
    return { P, N };
  });
  const S = Q.tier === 'phone' ? 256 : 512, c = document.createElement('canvas'); c.width = c.height = S * 2; const g = c.getContext('2d'), T = [], I = []; let base = 0; const done = new Set();
  for (const m of meshes) { const l = /opacity/.test(m.material.name) ? 2 : /head/.test(m.material.name) ? 1 : 0, x = l % 2, y = l >> 1, u = m.geometry.attributes.uv, ix = m.geometry.index; if (!done.has(l)) { done.add(l); g.drawImage(m.material.map.image, x * S, y * S, S, S); }
    for (let i = 0; i < u.count; i++) { const f = v => min(.996, max(.004, v - floor(v))); T.push((x + f(u.getX(i))) / 2, (y + f(u.getY(i))) / 2); } for (let i = 0; i < ix.count; i++) I.push(ix.getX(i) + base); base += u.count; }
  for (const [o, p, q] of keep) { o.position.copy(p); o.quaternion.copy(q); } root.updateMatrixWorld(true);
  const geo = new THREE.BufferGeometry(), F32 = (a, n) => new THREE.Float32BufferAttribute(a, n); geo.setAttribute('position', F32(poses[0].P, 3)); geo.setAttribute('normal', F32(poses[0].N, 3)); geo.setAttribute('uv', F32(T, 2)); geo.setIndex(I); geo.morphAttributes.position = [F32(poses[1].P, 3)];
  const map = new THREE.CanvasTexture(c); map.flipY = false; map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = min(4, Q.anisotropy); return { geo, map };
}

// 받는 대로 하나씩 돌려줌. 실패한 사람은 건너뛰고 임시 모습으로 남음
export async function loadAvatars(opt, each) {
  const cache = {}, clips = s => cache[s] ||= get(`assets/people/anims-${s}.glb`).then(readClips);
  const files = cast.map(w => get(`assets/people/${w.name}.${w.mid ? 'mid' : 'low'}.glb`).catch(e => (console.warn('사람 모델을 받지 못함', w.name, e.message), null)));
  let ok = 0; for (let i = 0; i < cast.length; i++) try { const g = await files[i]; if (!g) continue; if (opt.driver && cast[i].name === 'Male_Adult_10') try { opt.driver(bakeDriver(g, await clips(cast[i].sex))); } catch (e) { console.warn('기사 모델 준비 실패', e); } each(i, await make(cast[i], g, await clips(cast[i].sex), opt)); ok++; } catch (e) { console.warn('사람 모델 준비 실패', cast[i].name, e); }
  return ok;
}
