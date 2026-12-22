import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { sampleData } from './sample.js';
import { Q } from './quality.js';
import { region as RG, F as FEAT, LEFT, streetKey, onMain } from './region.js';
import { makeCore, buildEnds, parkBus } from './core.js';
import { buildCity, distSeg } from './city.js';
import { buildStalls } from './stalls.js';
import { buildPeople } from './people.js';
import { buildTraffic } from './traffic.js';
import { makeTuk, makeCar } from './vehicles.js';
import { paintOf, TAXI_PLATES, CAR_PLATES } from './cars.js';
import { rng, col } from './util.js';
import { loadPhotos } from './textures.js';
import { makeSound } from './sound.js';
import { makeIntro } from './intro.js';

// ── 0. 불러오는 화면 ──
const { say, tr, nameOf } = globalThis.words;      // 화면 글자는 index.html의 WORDS
const $ = id => document.getElementById(id);
const nap = () => new Promise(f => { const go = () => setTimeout(f, 0); requestAnimationFrame(() => requestAnimationFrame(go)); setTimeout(go, 120); });
// sec = 예상 시간. 계산으로 화면이 멈춘 동안에도 막대는 CSS로 계속 움직임
async function step(text, to, sec) {
  const b = $('bar'); say($('stage'), text);
  b.style.transition = 'none'; b.style.transform = `scaleX(${b.to || .02})`; void b.offsetWidth;   // 앞 단계 끝 위치에서 다시 출발
  b.style.transition = `transform ${sec}s linear`; b.style.transform = `scaleX(${b.to = to})`;
  (window.steps ||= []).push([text, Math.round(performance.now())]); await nap();
}
// 그래픽 장치가 끊겨 새로 불러온 경우: 있던 자리로 돌아감
let back = null; try { back = JSON.parse(sessionStorage.getItem('back')); if (back && Date.now() - back.at > 120000) back = null; sessionStorage.removeItem('back'); } catch {}
await step('s1', .08, 1);
// 밤거리 HDR(반사용 주변 빛)은 지도를 처리하는 동안 받아 둠. 실패하면 코드로 만든 주변 빛만 사용
const hdrLoad = import('three/addons/loaders/RGBELoader.js').then(m => new m.RGBELoader().loadAsync('assets/opt/night.hdr')).catch(() => null);

// ── 1. 지도 data ──
async function loadData() {
  try {
    const res = await fetch(RG.dir + 'core.json', { cache: 'no-cache' });
    if (!res.ok) throw 0;
    return { data: await res.json(), real: true };
  } catch { return { data: sampleData(RG.place.lat, RG.place.lon), real: false }; }
}
function parse(data) {                                    // 원점: core.json을 만들 때의 중심. 없으면 region.json의 place
  const [LAT0, LON0] = data.core?.origin || [RG.place.lat, RG.place.lon], KX = 111320 * Math.cos(LAT0 * Math.PI / 180), KZ = 110574;
  const nodes = new Map(), out = { buildings: [], roads: [] };
  for (const e of data.elements) if (e.type === 'node') nodes.set(e.id, [(e.lon - LON0) * KX, -(e.lat - LAT0) * KZ]);
  for (const e of data.elements) {
    if (e.type !== 'way' || !e.tags) continue;
    const pts = e.nodes.map(n => nodes.get(n)).filter(Boolean), closed = pts.length > 3 && e.nodes[0] === e.nodes.at(-1);
    if (e.tags.building && closed) out.buildings.push({ pts: pts.slice(0, -1), tags: e.tags, tier: e.tags['core:tier'], infill: !!e.tags['core:infill'] });
    else if (e.tags.highway && pts.length > 1 && !['construction', 'corridor', 'steps'].includes(e.tags.highway)) out.roads.push({ pts, tags: e.tags, a: e.nodes[0], b: e.nodes.at(-1) });
  }
  // 이름이 같고 끝이 이어진 도로 조각을 하나로 연결
  const span = p => p.reduce((a, q, i) => i ? a + Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : 0, 0);
  for (const o of out.roads) { o.len = span(o.pts); o.lanes = o.tags.lanes ? o.tags.lanes * o.len : 0; o.known = o.tags.lanes ? o.len : 0; }
  for (let i = 0; i < out.roads.length; i++) {
    const o = out.roads[i]; if (!o.tags.name || o.a === undefined) continue;
    for (let j = 0; j < out.roads.length; j++) {
      const q = out.roads[j];
      if (q === o || q.tags.name !== o.tags.name || q.tags.highway !== o.tags.highway || q.tags['core:street'] !== o.tags['core:street'] || q.a !== o.b || o.a === o.b) continue;
      o.lanes += q.lanes; o.known += q.known;
      o.pts = o.pts.concat(q.pts.slice(1)); o.b = q.b; out.roads.splice(j, 1); if (j < i) i--; j = -1;
    }
  }
  for (const o of out.roads) if (o.known) o.tags = { ...o.tags, lanes: Math.round(o.lanes / o.known) };
  return out;
}
const [{ data, real }] = await Promise.all([loadData(), loadPhotos()]), map = parse(data), core = data.core ? makeCore(data.core) : null; map.core = core;
const center = core ? [0, 1].map(i => { const v = core.streets.flatMap(s => s.pts.map(p => p[i])); return (Math.min(...v) + Math.max(...v)) / 2; }) : [0, 0];   // 달릴 수 있는 구간의 가운데

// ── 2. 충돌 격자 ──
const CELL = 30, grid = new Map();
for (const b of map.buildings) {
  const xs = b.pts.map(p => p[0]), zs = b.pts.map(p => p[1]);
  for (let i = Math.floor(Math.min(...xs) / CELL); i <= Math.floor(Math.max(...xs) / CELL); i++)
    for (let j = Math.floor(Math.min(...zs) / CELL); j <= Math.floor(Math.max(...zs) / CELL); j++) {
      const k = `${i},${j}`; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(b.pts);
    }
}
function inside(x, z, p) {
  let hit = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++)
    if ((p[i][1] > z) !== (p[j][1] > z) && x < (p[j][0] - p[i][0]) * (z - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) hit = !hit;
  return hit;
}
const blocked = (x, z) => (grid.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) || []).some(p => inside(x, z, p));

// ── 3. 화면·하늘·조명 ──
await step('s2', .14, .6);
const renderer = new THREE.WebGLRenderer({ antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, Q.pixelRatio));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.NoToneMapping;             // 톤은 마지막 합성에서 처리
renderer.shadowMap.enabled = true; renderer.shadowMap.autoUpdate = false; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, .15, 1600);
const HAZE = new THREE.Color(.074, .044, .046);
scene.fog = new THREE.FogExp2(HAZE, .0058);

const NOISE = `float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
  float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}`;
// 해가 막 진 하늘: 서쪽 잔광, 도시 불빛을 아래에서 받는 구름
const skyMat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { haze: { value: HAZE } },
  vertexShader: 'varying vec3 v; void main(){ v=position; gl_Position=(projectionMatrix*modelViewMatrix*vec4(position,1.)).xyww; }',
  fragmentShader: `varying vec3 v; uniform vec3 haze; ${NOISE}
    float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*vn(p);p=mat2(1.6,1.2,-1.2,1.6)*p+7.3;a*=.5;}return s;}
    void main(){ vec3 d=normalize(v); float y=max(d.y,0.), west=pow(max(dot(normalize(d.xz+1e-4),vec2(-.995,.1)),0.),1.7);
      vec3 c=mix(vec3(.030,.030,.052),vec3(.008,.010,.024),smoothstep(.05,.7,y));
      c+=west*(vec3(.20,.074,.036)*exp(-y*7.)+vec3(.040,.018,.030)*exp(-y*2.4));
      vec2 p=d.xz/(y+.22); float k=fbm(p*1.15+vec2(3.1,8.7)), e=fbm(p*1.15+vec2(3.28,8.62)), m=smoothstep(.44,.74,k)*smoothstep(.02,.16,y);
      vec3 lit=mix(vec3(.036,.026,.028),vec3(.082,.046,.036),exp(-y*3.))+west*vec3(.08,.030,.022)*exp(-y*2.);
      c=mix(c,lit*(.62+2.6*clamp(k-e+.12,0.,.4)),m*.8);
      c=mix(c,haze*1.25,exp(-y*15.));
      gl_FragColor=vec4(c,1.); }` });
const sky = new THREE.Mesh(new THREE.SphereGeometry(1200, 32, 20), skyMat); sky.renderOrder = 9; sky.frustumCulled = false; scene.add(sky);

// 차체·유리에 비칠 주변 빛: 밤거리 HDR(해 질 녘 색으로 물들임) + 양옆 간판 불빛 + 위쪽 하늘
const ENV = .45, FILL = .24, envUsers = new Set();                   // envUsers = 반사 세기를 따로 정한 재질
let hdr = null;
function makeEnv() {
  const e = new THREE.Scene(), q = rng(5), old = scene.environment; e.add(new THREE.Mesh(new THREE.SphereGeometry(60, 24, 16), skyMat));
  const add = (w, h, x, y, z, k, m) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, .5), new THREE.MeshBasicMaterial({ color: new THREE.Color(k).multiplyScalar(m) })); o.position.set(x, y, z); o.lookAt(0, y, 0); e.add(o); };
  const C = [0xff4a30, 0xffb040, 0xff5fa8, 0x40e0c8, 0xffd9a0, 0x5a90ff];
  if (hdr) e.add(new THREE.Mesh(new THREE.SphereGeometry(50, 48, 32), new THREE.ShaderMaterial({ side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: { value: hdr } }, vertexShader: 'varying vec3 v; void main(){ v=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform sampler2D t; varying vec3 v; void main(){ vec3 d=normalize(v), c=texture2D(t,vec2(atan(d.z,d.x)*.15915494+.5,asin(clamp(d.y,-1.,1.))*.31830989+.5)).rgb; c=min(c,vec3(24.));
      float l=dot(c,vec3(.3,.6,.1)); c=mix(vec3(l),c,1.15)*mix(vec3(.62,.70,1.15),vec3(1.25,.92,.62),smoothstep(.02,.6,l)); gl_FragColor=vec4(max(c,0.)*(.12+.88*smoothstep(.02,.9,l))*.85,1.); }` })));
  const k = hdr ? .55 : 1;
  for (let i = 0; i < 26; i++) { const a = i / 26 * 6.283; if (!hdr) add(6, 16, Math.cos(a) * 26, 5, Math.sin(a) * 26, 0x2a2220, .5); add(3.6, 2.2, Math.cos(a) * 24, .8, Math.sin(a) * 24, 0xffd8a4, (1.6 + q() * 2.2) * k); }
  for (let i = 0; i < 34; i++) { const a = q() * 6.28; add(.6 + q() * 1.6, 1.4 + q() * 4, Math.cos(a) * 22, 4 + q() * 8, Math.sin(a) * 22, C[i % 6], (3 + q() * 4) * (hdr ? .8 : 1)); }
  const p = new THREE.PMREMGenerator(renderer); scene.environment = p.fromScene(e, .015).texture; scene.environmentIntensity = FILL; p.dispose();   // 벽에 고르게 깔리는 빛은 약하게, 차·유리의 반사는 envUsers가 따로
  for (const m of envUsers) m.envMap = scene.environment;
  e.traverse(o => { o.geometry?.dispose(); if (o.material && o.material !== skyMat) o.material.dispose(); }); old?.dispose();
}
scene.add(new THREE.HemisphereLight(0x8088b0, 0x6a4a3a, .32));   // 위층은 어둡게: 밝기는 거리 불빛과 간판이 만듦
const SH = Q.shadow.box, SM = Q.shadow.map, moon = new THREE.DirectionalLight(0xffcf9c, .27); moon.castShadow = true;
moon.shadow.mapSize.set(SM, SM); moon.shadow.bias = -.0006; moon.shadow.normalBias = .05;
Object.assign(moon.shadow.camera, { left: -SH / 2, right: SH / 2, top: SH / 2, bottom: -SH / 2, near: 1, far: 160 });
scene.add(moon, moon.target);
const SUN = new THREE.Vector3(26, 62, 30), sunR = new THREE.Vector3(0, 1, 0).cross(SUN).normalize(), sunU = SUN.clone().normalize().cross(sunR).normalize();
function aimShadow(x, z) {                              // 텍셀 단위로만 옮겨 그림자 가장자리가 떨리지 않게 함
  const s = SH / SM, c = new THREE.Vector3(x, 0, z), a = c.dot(sunR), b = c.dot(sunU);
  c.addScaledVector(sunR, Math.round(a / s) * s - a).addScaledVector(sunU, Math.round(b / s) * s - b);
  moon.target.position.copy(c); moon.position.copy(c).add(SUN);
}

const ground = new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x3a3632, roughness: .95 }));
ground.position.y = -.03; ground.receiveShadow = true; scene.add(ground);

const skyline = new THREE.Group(); scene.add(skyline);
{ // 먼 고층건물: 창 크기를 맞춘 층진 탑, 아래쪽은 연무에 묻힘
  const q = rng(9), c = document.createElement('canvas'); c.width = 256; c.height = 256; const g = c.getContext('2d');
  g.fillStyle = '#10111c'; g.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 8) { const busy = q() < .16 ? .85 : .1 + q() * .3; g.fillStyle = '#1b1d2b'; g.fillRect(0, y, 256, 2);
    for (let x = 1; x < 256; x += 8) if (q() < busy) { g.globalAlpha = .35 + q() * .65; g.fillStyle = q() < .62 ? '#ffc98a' : q() < .7 ? '#dfe8ff' : '#9fc4e8'; g.fillRect(x, y + 3, 5, 3); } g.globalAlpha = 1; }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  const P = [], U = [], K = [], L = [];
  const wall = (F, w, d, y0, y1, ox) => {               // F = [x, z, 각도]
    const cs = Math.cos(F[2]), sn = Math.sin(F[2]), at = (a, b) => [F[0] + a * cs - b * sn, F[1] + a * sn + b * cs];
    const v = [at(-w, -d), at(w, -d), at(w, d), at(-w, d)];
    for (let i = 0; i < 4; i++) { const a = v[i], b = v[(i + 1) % 4], l = (i % 2 ? d : w) * 2 / 96, y = [y0 / 104, y1 / 104];
      P.push(a[0], y0, a[1], b[0], y0, b[1], b[0], y1, b[1], a[0], y0, a[1], b[0], y1, b[1], a[0], y1, a[1]);
      U.push(ox, y[0], ox + l, y[0], ox + l, y[1], ox, y[0], ox + l, y[1], ox, y[1]); K.push(y0, y0, y1, y0, y1, y1); }
  };
  for (let i = 0; i < 120; i++) {
    const a = q() * 6.28, dist = 700 + q() * 420, F = [Math.cos(a) * dist, Math.sin(a) * dist, q() * 3], w = 11 + q() * 13, d = 10 + q() * 12, h = 46 + q() * q() * 230, ox = Math.floor(q() * 32) / 32;
    wall(F, w, d, 0, h, ox); if (h > 90) { wall(F, w * .72, d * .72, h, h * 1.1, ox); wall(F, w * .06, w * .06, h * 1.1, h * 1.24, ox); L.push(F[0], h * 1.24, F[1]); }
  }
  const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); G.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); G.setAttribute('ky', new THREE.Float32BufferAttribute(K, 1));
  const m = new THREE.Mesh(G, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { t: { value: t }, haze: { value: HAZE } },
    vertexShader: 'attribute float ky; varying vec2 u; varying float y; void main(){ u=uv; y=ky; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'uniform sampler2D t; uniform vec3 haze; varying vec2 u; varying float y; void main(){ vec3 c=texture2D(t,u).rgb; c=c*c*.42+c*.2; gl_FragColor=vec4(mix(c,haze*1.2,.46+.52*exp(-y*.020)),1.); }' }));
  m.frustumCulled = false; m.renderOrder = 8; skyline.add(m);
  const R = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(L, 3)), new THREE.PointsMaterial({ color: new THREE.Color(3, .25, .12), size: 3, sizeAttenuation: false, fog: false })); R.frustumCulled = false; R.renderOrder = 8; skyline.add(R);
}

// ── 4. 도시 ──
await step('s3', .7, 4);
const city = await buildCity(scene, map, blocked);
if (core) { buildEnds(scene, city, core, blocked); await nap(); }
await step('s4', .76, .6);
const stalls = await buildStalls(scene, city, blocked);
// 내 차의 크기: 앞·뒤 길이, 반폭, 운전석 눈높이와 좌우 자리, 전조등, 바닥 그늘
const V = RG.vehicle.type === 'tuktuk' ? { nose: 1.6, rear: 1.7, half: .62, eye: 1.75, seat: 0, lamp: [1, 1.5], blob: [2, 3.7] } : { nose: 2.1, rear: 2.15, half: .84, eye: 1.32, seat: LEFT ? .36 : -.36, lamp: [.7, 2.1], blob: [2.3, 5.1] };
const start = startPoint();
await step('s5', .84, .8);
const people = await buildPeople(scene, city, blocked, start, Q.people, stalls.spots);
await nap();
const traffic = await buildTraffic(scene, city);

// ── 5. 툭툭 ──
let mine = null;                                         // 승용차·택시: 거리의 차와 같은 모델 묶음(cars.js)에 한 대를 더함
const tuk = RG.vehicle.type === 'tuktuk' ? makeTuk(RG.vehicle.colors[0], RG.vehicle.colors[1] ?? RG.vehicle.colors[0], true, false) : (() => {
  const g = new THREE.Group(), [a, b = a] = RG.vehicle.colors, taxi = RG.vehicle.type === 'taxi', stand = makeCar(a, b, taxi, true); g.add(stand);
  mine = { role: 'mine', id: 'sedan', taxi, m: g, spin: 0, steer: 0, brake: 0, plate: (taxi ? TAXI_PLATES : CAR_PLATES)[0], ...paintOf(a, b) }; traffic.models.push(mine); traffic.loading.then(() => { stand.visible = !traffic.pack.ready; }); return g;
})(); scene.add(tuk);
const head = new THREE.SpotLight(0xffe6b8, 80, 38, .5, .8, 1.7); head.position.set(0, V.lamp[0], V.lamp[1]); head.target.position.set(0, 0, 12); tuk.add(head, head.target);
function startPoint() {
  for (const m of [26, 18, 12]) { const e = core?.ends.find(e => e.start) || core?.ends.find(e => e.kind === 'bus'), s = e && city.segs.find(s => s.core && distSeg(s, e.x - e.dx * m, e.z - e.dz * m) < 1);   // 출발하는 끝에서 안쪽 26m, 내 차로에서 길 안을 보고 섬
    if (s) { const k = -Math.sign(s.dx * e.dx + s.dz * e.dz), x = e.start ? s.dx * k : -e.dx, z = e.start ? s.dz * k : -e.dz, d = Math.min(s.w * (s.w < 10 ? .25 : .29), s.w / 2 - V.half - .3) * (LEFT ? 1 : -1), px = e.x - e.dx * m, pz = e.z - e.dz * m, off = s.w < 10 ? (px - s.x1) * -s.dz + (pz - s.z1) * s.dx : 0;   // off = 굽은 좁은 길에서 중심선을 벗어난 만큼
      return { x: px + s.dz * off + z * d, z: pz - s.dx * off - x * d, heading: Math.atan2(x, z) }; } }
  if (core) return core.start;
  const named = map.roads.filter(o => onMain(o));
  let best = { x: 0, z: 0, heading: 0 }, score = Infinity;
  for (const s of city.segs) {
    if (named.length && !named.includes(s.road)) continue;
    const x = s.x1 + s.dx * s.len * .25, z = s.z1 + s.dz * s.len * .25, v = Math.hypot(x, z) - s.w * 20;
    if (v < score) { score = v; best = { x: x - s.dz * s.w / 6, z: z + s.dx * s.w / 6, heading: Math.atan2(s.dx, s.dz) }; }
  }
  return best;
}

// ── 6. 거리 불빛 지도: 위에서 본 조도를 한 장에 구워 모든 재질이 읽음 (실시간 조명 대신) ──
await step('s6', .9, .4);
const REFL = 2;                                          // REFL = 노면 반사에만 보이는 layer
const field = (() => {
  const src = [], v = new THREE.Vector3();
  scene.traverse(o => {                                 // 바닥에 번지는 빛(가산 혼합 사각형)에서 위치·색을 읽고 원본은 끔
    const m = o.material, p = o.geometry?.attributes.position, c = o.geometry?.attributes.color;
    if (!o.isMesh || !m?.isMeshBasicMaterial || m.blending !== THREE.AdditiveBlending || !p || !c || o.parent?.cx === undefined) return;
    for (let i = 0; i + 5 < p.count; i += 6) { v.fromBufferAttribute(p, i); const x = (v.x + p.getX(i + 2)) / 2, z = (v.z + p.getZ(i + 2)) / 2; src.push([x, z, Math.abs(p.getX(i + 2) - v.x) * .5, c.getX(i) * 5, c.getY(i) * 5, c.getZ(i) * 5]); }
    m.visible = false;
  });
  const k = new THREE.Color();
  for (const l of city.lamps) { k.set(l[3]); const a = Math.min(1.3, .35 + l[4] / 70); src.push([l[0], l[2], l[4] > 40 ? 8 : 3, k.r * a, k.g * a, k.b * a]); }
  for (const s of city.segs) if (s.core) for (let u = 4; u < s.len; u += 8) src.push([s.x1 + s.dx * u, s.z1 + s.dz * u, s.main ? 6 : 4, ...(s.main ? [.21, .135, .09] : [.13, .085, .06])]);   // 넓은 길 한가운데에도 약한 빛
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (const s of src) { x0 = Math.min(x0, s[0]); x1 = Math.max(x1, s[0]); z0 = Math.min(z0, s[1]); z1 = Math.max(z1, s[1]); }
  const N = 1024, w = Math.max(100, x1 - x0, z1 - z0) + 40, ox = (x0 + x1 - w) / 2 || 0, oz = (z0 + z1 - w) / 2 || 0, F = new Float32Array(N * N * 3), px = N / w;
  for (const [x, z, s, r, g, b] of src) {
    const R = s * 1.7 * px, cx = (x - ox) * px, cz = (z - oz) * px;
    for (let j = Math.max(0, Math.ceil(cz - R)); j <= Math.min(N - 1, cz + R); j++) for (let i = Math.max(0, Math.ceil(cx - R)); i <= Math.min(N - 1, cx + R); i++) {
      const d = 1 - ((i - cx) ** 2 + (j - cz) ** 2) / (R * R); if (d <= 0) continue;
      const a = d * d, o = (j * N + i) * 3; F[o] += r * a; F[o + 1] += g * a; F[o + 2] += b * a;
    }
  }
  const smoke = new Float32Array(N * N);                 // 알파 = 연기 농도: 볶고 굽는 노점 둘레
  for (const o of stalls.spots) { const a = { 0: .35, 1: 1, 5: .7, 6: 1, 8: .5, 9: .7 }[o.t] || 0, R = 4.5 * px, cx = (o.x - ox) * px, cz = (o.z - oz) * px; if (a) for (let j = Math.max(0, Math.ceil(cz - R)); j <= Math.min(N - 1, cz + R); j++) for (let i = Math.max(0, Math.ceil(cx - R)); i <= Math.min(N - 1, cx + R); i++) { const d = 1 - ((i - cx) ** 2 + (j - cz) ** 2) / (R * R); if (d > 0) smoke[j * N + i] += a * d * d; } }
  const D = new Uint16Array(N * N * 4), H = THREE.DataUtils.toHalfFloat;
  for (let i = 0; i < N * N; i++) { const k = 1 / (1 + .42 * Math.max(F[i * 3], F[i * 3 + 1], F[i * 3 + 2]));   // 불빛이 겹친 곳이 하얗게 타지 않게 눌러 줌
    for (let c = 0; c < 3; c++) D[i * 4 + c] = H(F[i * 3 + c] * k); D[i * 4 + 3] = H(Math.min(1.5, smoke[i])); }
  const t = new THREE.DataTexture(D, N, N, THREE.RGBAFormat, THREE.HalfFloatType); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  // 둘째 장: 벽에 걸린 간판이 위층 벽·사람·차양에 뿌리는 색. 알파 = 간판 높이
  const M = 512, S = new Float32Array(M * M * 5), qx = M / w, tint = new Map();
  scene.traverse(o => {
    if (o.name !== 'signs' || !o.isMesh) return; const im = o.material.map?.image, P = o.geometry.attributes.position, W = o.geometry.attributes.normal, T = o.geometry.attributes.uv, K = o.geometry.attributes.color;
    if (!tint.has(im)) { let d = null; if (im?.width > 8) { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0, 128, 128); d = g.getImageData(0, 0, 128, 128).data; } tint.set(im, d); }
    const d = tint.get(im);
    for (let i = 0; i + 5 < P.count; i += 6) {
      const X = (P.getX(i) + P.getX(i + 2)) / 2 + W.getX(i) * 1.1, Y = (P.getY(i) + P.getY(i + 2)) / 2, Z = (P.getZ(i) + P.getZ(i + 2)) / 2 + W.getZ(i) * 1.1;
      const area = Math.hypot(P.getX(i + 1) - P.getX(i), P.getZ(i + 1) - P.getZ(i)) * Math.abs(P.getY(i + 2) - P.getY(i)), c = [0, 0, 0]; let n = 0;
      if (d) for (let a = 1; a < 6; a++) for (let b = 1; b < 6; b++) { const u = T.getX(i) + (T.getX(i + 2) - T.getX(i)) * a / 6, v = 1 - T.getY(i) - (T.getY(i + 2) - T.getY(i)) * b / 6, j = (Math.min(127, Math.max(0, Math.floor(v * 128))) * 128 + Math.min(127, Math.max(0, Math.floor(u * 128)))) * 4; for (let e = 0; e < 3; e++) c[e] += (d[j + e] / 255) ** 2.2; n++; }
      else { c[0] = 1; c[1] = .5; c[2] = .25; n = 1.6; }
      const a = Math.min(2.4, .5 + area * .22) / n, R = (2.4 + Math.min(4, Math.sqrt(area) * 1.2)) * qx, cx = (X - ox) * qx, cz = (Z - oz) * qx, f = [c[0] * a * K.getX(i), c[1] * a * K.getY(i), c[2] * a * K.getZ(i)], lum = f[0] + f[1] + f[2];
      for (let j = Math.max(0, Math.ceil(cz - R)); j <= Math.min(M - 1, cz + R); j++) for (let e = Math.max(0, Math.ceil(cx - R)); e <= Math.min(M - 1, cx + R); e++) { const g = 1 - ((e - cx) ** 2 + (j - cz) ** 2) / (R * R); if (g <= 0) continue; const h = g * g, q = (j * M + e) * 5; S[q] += f[0] * h; S[q + 1] += f[1] * h; S[q + 2] += f[2] * h; S[q + 3] += Y * h * lum; S[q + 4] += h * lum; }
    }
  });
  const E = new Uint16Array(M * M * 4); for (let i = 0; i < M * M; i++) { const q = i * 5, k = 1 / (1 + .5 * Math.max(S[q], S[q + 1], S[q + 2])); for (let c = 0; c < 3; c++) E[i * 4 + c] = H(S[q + c] * k); E[i * 4 + 3] = H(S[q + 4] > 1e-5 ? S[q + 3] / S[q + 4] : 5); }
  const hi = new THREE.DataTexture(E, M, M, THREE.RGBAFormat, THREE.HalfFloatType); hi.magFilter = hi.minFilter = THREE.LinearFilter; hi.needsUpdate = true;
  return { t, hi, box: new THREE.Vector4(ox, oz, 1 / w, 0), n: src.length };
})();
const U = { uField: { value: field.t }, uHigh: { value: field.hi }, uBox: { value: field.box }, uGain: { value: 3.7 }, uSign: { value: 3.4 }, uShine: { value: .5 }, uRefl: { value: null }, uReflB: { value: null }, uReflM: { value: new THREE.Matrix4() } };

// 점점이 지우는 재질은 그래픽 카드의 앞뒤 가림 최적화를 막아 느림: 거리 mesh는 카메라가 보도 가까이 왔을 때만 그 재질로 바꿈
const near2 = { list: [], on: false, ready: false, set(v) { if (v === this.on) return; this.on = v; for (const [o, a, b] of this.list) o.material = v ? b : a; } };
const uNear = { value: 0 };                             // 카메라 바로 앞을 가리는 차양·벽·사람을 점점이 지움 (0 = 끔)
const THIN = `if(uNear>0.){ float nd=distance(vWp,cameraPosition); if(nd<uNear&&vWp.y>.4&&fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))>smoothstep(uNear*.45,uNear,nd)) discard; }`;
function litVertex(s, shine = true, thin = false) {
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <project_vertex>', `#include <project_vertex>
    vec4 wq=vec4(transformed,1.);
    #ifdef USE_BATCHING
      wq=batchingMatrix*wq;
    #endif
    #ifdef USE_INSTANCING
      wq=instanceMatrix*wq;
    #endif
    vWp=(modelMatrix*wq).xyz;`);
  Object.assign(s.uniforms, U); s.uniforms.uNear = uNear;
  s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
    varying vec3 vWp; uniform sampler2D uField,uHigh; uniform vec4 uBox; uniform float uGain,uSign,uShine,uNear;`).replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
    ${thin ? THIN : ''}`).replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
    if(!(dot(normal,normal)>.2)) normal=vec3(0.,0.,1.);   // 법선이 비어 있는 꼭짓점이 검은 점으로 깨지지 않게 함`).replace('#include <lights_fragment_begin>', `#include <lights_fragment_begin>
    { vec2 q=(vWp.xz-uBox.xy)*uBox.z; float e=1.5*uBox.z; vec3 f0=texture2D(uField,q).rgb, f1=texture2D(uField,q+vec2(e,0.)).rgb, f2=texture2D(uField,q+vec2(0.,e)).rgb; vec4 hi=texture2D(uHigh,q);
      float l0=dot(f0,vec3(.33)); vec3 L=normalize(vec3(dot(f1,vec3(.33))-l0,.10+.12*l0,dot(f2,vec3(.33))-l0)), nW=inverseTransformDirection(geometryNormal,viewMatrix);
      vec3 lo=f0*uGain*exp(-max(vWp.y-1.5,0.)*.125)*(1.-.86*smoothstep(3.6,9.,vWp.y)); float dh=(vWp.y-hi.a)*(vWp.y>hi.a?.44:.32);
      irradiance+=lo*(.42+.62*smoothstep(-.7,1.,dot(nW,L))+.25*max(nW.y,0.));
      irradiance+=hi.rgb*uSign*exp(-dh*dh)*(.75+.25*dot(nW,L)-.35*max(nW.y,0.));${shine ? `
      vec3 vL=normalize((viewMatrix*vec4(L,0.)).xyz); reflectedLight.directSpecular+=(lo+hi.rgb*uSign*.5*exp(-dh*dh))*uShine*max(dot(geometryNormal,vL),0.)*min(BRDF_GGX(vL,geometryViewDir,geometryNormal,material),vec3(4.));` : ''} }`);
}
// 젖은 노면: 웅덩이는 또렷하게, 나머지는 세로로 번진 반사
function wetFragment(s) {
  litVertex(s, false);
  s.fragmentShader = s.fragmentShader.replace('varying vec3 vWp;', `varying vec3 vWp; uniform sampler2D uRefl,uReflB; uniform mat4 uReflM; uniform float uWet; ${NOISE}`)
    .replace('#include <normal_fragment_maps>', `vec3 flatN=normal;
    #include <normal_fragment_maps>
    float pud=smoothstep(.47,.62,vn(vWp.xz*.23)*.6+vn(vWp.xz*.71+9.)*.4+.10*(1.-roughnessFactor))*uWet;
    normal=normalize(mix(normal,flatN,pud*.93)); roughnessFactor=mix(roughnessFactor,.07,pud); diffuseColor.rgb*=1.-.45*pud;`)
    .replace('#include <opaque_fragment>', `{ vec4 rc=uReflM*vec4(vWp.x,.04,vWp.z,1.); vec3 nW=inverseTransformDirection(normal,viewMatrix); float dist=length(vWp-cameraPosition);
      vec2 ruv=rc.xy/rc.w+nW.xz*vec2(.030,.055); float cs=clamp((cameraPosition.y-vWp.y)/dist,0.,1.), fr=.045+.955*pow(1.-cs,5.);
      vec3 soft=texture2D(uReflB,ruv).rgb, clear=texture2D(uRefl,ruv).rgb; { float m=max(clear.r,max(clear.g,clear.b)); clear*=1./(1.+max(m-.5,0.)*.9); }
      float damp=uWet*(.95+.6*(1.-roughnessFactor));
      outgoingLight+=mix(soft*damp,mix(soft,clear,.72)*1.55,pud)*fr; }
    #include <opaque_fragment>`);
}
{
  const done = new Set(), dimmed = new Map(), extra = [], twins = new Map();
  const dim = (m, k) => {                               // 반사용 값싼 재질: 조명 계산 없이 어둡게
    const key = m.uuid + k; if (!dimmed.has(key)) {
      const b = new THREE.MeshBasicMaterial({ map: m.map, vertexColors: m.vertexColors, side: m.side, color: new THREE.Color(k, k, k) });
      if (m.emissiveMap) { b.onBeforeCompile = s => { s.uniforms.uEm = { value: m.emissiveMap }; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uEm;').replace('#include <opaque_fragment>', 'outgoingLight+=texture2D(uEm,vMapUv).rgb*1.6;\n#include <opaque_fragment>'); }; b.customProgramCacheKey = () => 'dimEm'; }
      dimmed.set(key, b); } return dimmed.get(key);
  };
  const proxy = (o, k) => { const p = new THREE.Mesh(o.geometry, dim(o.material, k)); p.layers.set(REFL); return p; };
  scene.traverse(o => {
    const m = o.material; if (!m || !o.isMesh || Array.isArray(m)) return;
    const inCity = o.parent?.cx !== undefined;
    if (m.isMeshStandardMaterial) {
      const wet = inCity ? { road: 1, side: .42 }[o.name] || 0 : 0;
      if (!done.has(m)) { done.add(m);
        const pair = inCity && !wet && !o.isInstancedMesh, thin = !pair && (inCity && !wet || o.isInstancedMesh || o.name.startsWith('ends'));
        const old = m.onBeforeCompile, key = m.customProgramCacheKey(), own = old !== THREE.Material.prototype.onBeforeCompile;
        m.onBeforeCompile = (s, r) => { if (own) old.call(m, s, r); if (wet) { s.uniforms.uWet = { value: wet }; wetFragment(s); } else litVertex(s, true, thin); };
        m.customProgramCacheKey = () => (own ? key : '') + (wet ? 'wet' : 'lit') + (thin ? 'T' : '');
        if (wet) { m.envMapIntensity = .12; envUsers.add(m); } else if (!m.envMap && m.envMapIntensity !== 1) { m.envMapIntensity *= ENV; envUsers.add(m); }
        if (pair) { const t = m.clone(); t.onBeforeCompile = (s, r) => { if (own) old.call(t, s, r); litVertex(s, true, true); }; t.customProgramCacheKey = () => (own ? key : '') + 'litT'; if (envUsers.has(m)) envUsers.add(t); twins.set(m, t); }
        m.needsUpdate = true; }
      if (twins.has(m)) near2.list.push([o, m, twins.get(m)]);
      if (inCity && o.castShadow && m.map) extra.push([o.parent, proxy(o, .16)]);
      if (o.userData.reflect) o.layers.enable(REFL);     // 노면에 비쳐야 하는 물체(사람 등): 만든 쪽에서 userData.reflect = true
    } else if (m.isMeshBasicMaterial && !m.transparent && o.name !== 'endsFlash') { o.layers.enable(REFL); if (o.name === 'signs' && !done.has(m)) { done.add(m); m.color.multiplyScalar(1.55);
      const old = m.onBeforeCompile, key = m.customProgramCacheKey(); m.onBeforeCompile = (s, r) => { old.call(m, s, r); s.uniforms.uNear = uNear; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <project_vertex>', '#include <project_vertex>\nvWp=(modelMatrix*vec4(transformed,1.)).xyz;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp; uniform float uNear;').replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + THIN); }; m.customProgramCacheKey = () => key + 'T'; m.needsUpdate = true; } }   // 간판은 스스로 빛나 보이게
  });
  for (const [g, p] of extra) g.add(p);
  for (const c of [...traffic.cars, { m: tuk }]) { c.mirror = []; c.m?.traverse(o => { if (o.isMesh && !o.isInstancedMesh && o.material.isMeshStandardMaterial && !o.material.transparent) c.mirror.push([o, proxy(o, .1)]); }); for (const [o, p] of c.mirror) o.add(p); c.mirror = c.mirror.map(a => a[1]); }
  sky.layers.enable(REFL); scene.traverse(o => { if (o.isLight) o.layers.enable(REFL); });
  scene.traverse(o => { if (o.parent?.cx !== undefined || o.cx !== undefined) { o.updateMatrix(); o.matrixAutoUpdate = false; } });
}

// 차 밑 접지 그림자 (사람·노점 밑은 각 파일이 그림)
const blobs = (() => {
  const pic = () => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), d = g.createImageData(64, 64);
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) { const f = v => Math.min(1, Math.max(0, 1 - Math.abs(v - 31.5) / 32) * 2.6), a = f(x) * f(y); d.data[(y * 64 + x) * 4 + 3] = 238 * a * a * (3 - 2 * a); }
    g.putImageData(d, 0, 0); return new THREE.CanvasTexture(c); };
  const make = (t, n) => { const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, color: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), n); m.frustumCulled = false; m.renderOrder = 1; scene.add(m); return m; };
  const car = make(pic(), traffic.cars.length + 1);
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  const put = (m, i, x, y, z, a, w, l) => m.setMatrixAt(i, M.compose(P.set(x, y, z), q.setFromAxisAngle(Y, a), S.set(w, 1, l)));
  return () => {
    traffic.cars.forEach((c, i) => put(car, i + 1, c.m.position.x, .075, c.m.position.z, c.m.rotation.y, c.bike ? .9 : c.tuk ? 2 : 2.3, c.bike ? 2.3 : c.tuk ? 3.7 : 5.1)); put(car, 0, tuk.position.x, .075, tuk.position.z, tuk.rotation.y, V.blob[0], V.blob[1]); car.instanceMatrix.needsUpdate = true;
  };
})();

// 가까운 등 4개만 실시간 조명. 바뀔 때는 꺼졌다 켜지며 옮겨 가서 튀지 않음
const bulbs = Array.from({ length: Q.lights }, () => { const l = new THREE.PointLight(0xffb765, 0, 20, 1.8); l.lamp = null; l.layers.enable(REFL); scene.add(l); return l; });
let want = [];
function pickBulbs(x, z) { want = city.lamps.map(l => [Math.hypot(l[0] - x, l[2] - z) - (bulbs.some(b => b.lamp === l) ? 2.5 : 0), l]).filter(a => a[0] < 34).sort((p, q) => p[0] - q[0]).slice(0, bulbs.length).map(a => a[1]); }
function fadeBulbs(dt, x, z) {
  for (const b of bulbs) {
    const keep = b.lamp && want.includes(b.lamp), to = keep ? b.lamp[4] * .45 * Math.max(0, 1 - Math.hypot(b.lamp[0] - x, b.lamp[2] - z) / 38) : 0;
    b.intensity += (to - b.intensity) * Math.min(1, dt * 5);
    if (!keep && b.intensity < .4) { const n = want.find(l => !bulbs.some(o => o.lamp === l)); b.lamp = n || null; b.intensity = 0; if (n) { b.position.set(n[0], n[1], n[2]); b.color.set(n[3]); } }
  }
}

// ── 7. 화면 합성: 장면(MSAA) → 그늘 → 번짐 → 색보정 ──
const HF = { type: THREE.HalfFloatType, depthBuffer: false }, rt = (o = HF) => new THREE.WebGLRenderTarget(4, 4, o);
const main = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: Q.msaa }); main.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
const mirror = rt({ type: THREE.HalfFloatType }), streak = rt(), aoA = rt(), aoB = rt(), glow = Array.from({ length: Q.bloom }, () => rt());
U.uRefl.value = mirror.texture; U.uReflB.value = streak.texture;
const quad = new FullScreenQuad(), VS = 'varying vec2 u; void main(){ u=uv; gl_Position=vec4(position.xy,0.,1.); }';
const pass = (uniforms, frag, o = {}) => new THREE.ShaderMaterial({ uniforms, vertexShader: VS, fragmentShader: 'varying vec2 u;\n' + frag, depthTest: false, depthWrite: false, toneMapped: false, ...o });
const v2 = () => ({ value: new THREE.Vector2() }), tx = t => ({ value: t });

const streakM = pass({ t: tx(mirror.texture), px: v2() }, `uniform sampler2D t; uniform vec2 px;
  void main(){ vec3 s=vec3(0.); float w=0.; for(int i=-7;i<=7;i++){ float f=float(i), k=exp(-f*f*.045); float x=mod(f,2.)*2.-1.; s+=k*min(texture2D(t,u+vec2(x*.8,f*2.6)*px).rgb,vec3(5.)); w+=k; } gl_FragColor=vec4(s/w,1.); }`);
const DEPTH = `uniform sampler2D tD; uniform vec4 pj; float ld(vec2 q){ return pj.y/(textureLod(tD,q,0.).r*2.-1.+pj.x); } vec3 vp(vec2 q){ float d=ld(q); return vec3((q*2.-1.)*pj.zw*d,-d); }`;
const pj = { value: new THREE.Vector4() };
// 그늘(알파)과 공기 중에 번진 빛(rgb)을 한 번에 계산: 불빛 지도를 따라 시선을 몇 걸음 나아가며 더하고, 가까운 등은 공식으로 둘레 빛을 구함
const LN = Q.air.lamps, air = { cam: { value: new THREE.Matrix4() }, lp: { value: Array.from({ length: LN }, () => new THREE.Vector4(0, -99, 0, 0)) }, lc: { value: Array.from({ length: LN }, () => new THREE.Color(0, 0, 0)) }, uField: U.uField, uHigh: U.uHigh, uBox: U.uBox, time: { value: 0 }, kA: { value: 1 }, kS: { value: Q.ao ? 1 : 0 } };
const aoM = pass({ tD: tx(main.depthTexture), pj, px: v2(), ...air }, `${DEPTH} ${NOISE} uniform vec2 px; uniform mat4 cam; uniform vec4 lp[LN]; uniform vec3 lc[LN]; uniform sampler2D uField,uHigh; uniform vec4 uBox; uniform float time,kA,kS;
  void main(){ vec3 p=vp(u); float ao=1., ign=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
    #if AO
    if(-p.z<70.){
      vec3 a=vp(u+vec2(px.x,0.))-p, b=p-vp(u-vec2(px.x,0.)), c=vp(u+vec2(0.,px.y))-p, d=p-vp(u-vec2(0.,px.y));
      vec3 n=normalize(cross(abs(a.z)<abs(b.z)?a:b,abs(c.z)<abs(d.z)?c:d));
      float R=1.15, rr=min(R/(-p.z*2.*pj.w),.16), an=6.2832*ign, s=0.;
      for(int i=0;i<8;i++){ float f=(float(i)+.5)/8., g=an+f*15.08; vec2 o=vec2(cos(g)*pj.w/pj.z,sin(g))*rr*f; vec3 v=vp(u+o)-p; float vv=dot(v,v), k=max(1.-vv/(R*R),0.); s+=k*max(dot(v,n)-.012*-p.z*.25-.01,0.)/sqrt(vv+.004); }
      ao=mix(1.-min(1.,s/8.*2.6),1.,smoothstep(45.,70.,-p.z)); ao=mix(1.,ao,kS);
    }
    #endif
    float len=length(p), far=min(len,65.); vec3 dir=mat3(cam)*(p/len), o=cam[3].xyz, s=vec3(0.);
    for(int i=0;i<STEPS;i++){ float k=(float(i)+ign)/float(STEPS), d=far*k*k; vec3 w=o+dir*d; vec2 q=(w.xz-uBox.xy)*uBox.z; vec4 f=texture2D(uField,q), g=texture2D(uHigh,q); float h=max(w.y,0.), dh=(h-g.a)*.32;
      float puff=f.a*exp(-h*.30)*smoothstep(.2,1.4,h)*(.35+1.5*vn(vec2(w.x+w.z,h*1.3-time*.55)*.9+7.)*vn(w.xz*.7+time*.13));
      s+=(f.rgb*(.42*exp(-h*.20)+4.5*puff)+g.rgb*.5*exp(-dh*dh))*(2.*k*far/float(STEPS))*exp(-d*.018); }
    s*=.0066;
    for(int i=0;i<LN;i++){ vec3 v=o-lp[i].xyz; float b=dot(dir,v), h=sqrt(max(dot(v,v)-b*b,.01)), t=(atan((len+b)/h)-atan(b/h))/h; s+=lc[i]*t*lp[i].w*exp(-h*.75); }
    gl_FragColor=vec4(s*kA,ao); }`, { defines: { AO: Q.ao ? 1 : 0, STEPS: Q.air.steps, LN } });
// 가까운 등 LN개를 고름. 가장 먼 등은 세기가 0에 가까워 바뀌어도 티가 나지 않음
const halo = city.lamps.map(l => { const c = new THREE.Color(l[3]), big = l[4] > 40; return { x: l[0], y: big ? 9.3 : l[1] + .1, z: l[2], c, k: big ? .05 : l[4] > 15 ? .02 : .012, reach: big ? 1 : 1.9 }; });
function pickHalo() {
  const e = camera.matrixWorld.elements, o = camera.position, a = [];
  for (const h of halo) { const x = h.x - o.x, y = h.y - o.y, z = h.z - o.z, d = Math.hypot(x, y, z); if (d > 70 || -(x * e[8] + y * e[9] + z * e[10]) < -3) continue; a.push([d * h.reach, h]); }
  a.sort((p, q) => p[0] - q[0]); const end = Math.min(70, a[LN]?.[0] || 70);
  for (let i = 0; i < LN; i++) { const L = air.lp.value[i], C = air.lc.value[i]; if (!a[i]) { L.set(0, -99, 0, 0); continue; } const [d, h] = a[i]; L.set(h.x, h.y, h.z, h.k * Math.min(1, Math.max(0, (end - d) / (end * .3)))); C.copy(h.c); }
}
const aoBlur = pass({ t: tx(aoA.texture), tD: tx(main.depthTexture), pj, px: v2() }, `${DEPTH} uniform sampler2D t; uniform vec2 px;
  void main(){ float c=ld(u), w=0.; vec4 s=vec4(0.); for(int y=0;y<4;y++) for(int x=0;x<4;x++){ vec2 q=u+(vec2(x,y)-1.5)*px; float k=1./(.05+abs(ld(q)-c)/(.02*c+.05)); s+=k*textureLod(t,q,0.); w+=k; } gl_FragColor=s/w; }`);
const DOWN = `uniform sampler2D t; uniform vec2 px; uniform float cut;
  vec3 g(vec2 o){ vec3 c=texture2D(t,u+o*px).rgb; if(cut>0.){ c=min(c,vec3(12.)); float l=max(c.r,max(c.g,c.b)), k=max(l-cut,0.); k=k*k/(k+.6); c*=k/max(l,1e-4); } return c; }
  void main(){ vec3 a=g(vec2(-1.,-1.)),b=g(vec2(1.,-1.)),c=g(vec2(-1.,1.)),d=g(vec2(1.,1.)),e=g(vec2(0.));
    if(cut>0.){ vec4 w=1./(1.+vec4(max(a.r,a.g),max(b.r,b.g),max(c.r,c.g),max(d.r,d.g))); gl_FragColor=vec4((a*w.x+b*w.y+c*w.z+d*w.w)/dot(w,vec4(1.)),1.); }
    else gl_FragColor=vec4((a+b+c+d)*.125+e*.5,1.); }`;
const downM = pass({ t: tx(null), px: v2(), cut: { value: 0 } }, DOWN);
const upM = pass({ t: tx(null), px: v2(), k: { value: 1 } }, `uniform sampler2D t; uniform vec2 px; uniform float k;
  void main(){ vec3 s=vec3(0.); for(int i=0;i<8;i++){ float a=float(i)*.7854; s+=texture2D(t,u+vec2(cos(a),sin(a))*px*(mod(float(i),2.)>0.?1.4:1.)).rgb; } gl_FragColor=vec4((s*.105+texture2D(t,u).rgb*.16)*k,1.); }`, { blending: THREE.AdditiveBlending, transparent: true });
const finalM = pass({ t: tx(main.texture), tA: tx(aoB.texture), tG: tx(glow[0].texture), px: v2(), time: { value: 0 }, asp: { value: 1 }, expo: { value: 1.5 }, up: { value: 0 } }, `
  uniform sampler2D t,tA,tG; uniform vec2 px; uniform float time,asp,expo,up;
  vec3 tone(vec3 c){ // ACES 근사 + 색 유지: 간판 원색이 흰색으로 타지 않게 함
    const mat3 A=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777), B=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);
    vec3 v=A*c; v=(v*(v+.0245786)-.000090537)/(v*(.983729*v+.4329510)+.238081); return clamp(B*v,0.,1.); }
  float h(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
  void main(){ vec3 c=texture2D(t,u).rgb;
    if(up>0.){ vec3 b=(texture2D(t,u+vec2(px.x,0.)).rgb+texture2D(t,u-vec2(px.x,0.)).rgb+texture2D(t,u+vec2(0.,px.y)).rgb+texture2D(t,u-vec2(0.,px.y)).rgb)*.25; c=max(c+clamp(c-b,-.12,.12)*up,0.); }
    vec4 a=texture2D(tA,u); float l=dot(c,vec3(.2126,.7152,.0722)); c=c*mix(a.a,1.,smoothstep(.35,1.1,l))+a.rgb;
    c+=texture2D(tG,u).rgb*.23;
    vec2 q=(u-.5)*vec2(mix(1.,asp,.5),1.); float vig=1.-.42*smoothstep(.28,1.05,length(q));
    c=tone(c*expo*vig);
    l=dot(c,vec3(.2126,.7152,.0722));
    c+=mix(vec3(-.008,-.001,.010),vec3(.005,.0015,-.006),smoothstep(0.,.50,l))*smoothstep(0.,.08,l);   // 그늘은 푸르게, 밝은 곳은 따뜻하게
    c=mix(vec3(l),c,.97); c=mix(c,c*c*(3.-2.*c),.34);   // 채도와 대비: 그늘은 깊게, 글자는 읽히게
    c=mix(c*12.92,1.055*pow(max(c,vec3(1e-5)),vec3(1./2.4))-.055,step(.0031308,c));
    c+=(h(gl_FragCoord.xy+fract(time)*917.)-.5)*(.030-.016*l);
    gl_FragColor=vec4(c,1.); }`);

let scale = 1;                                          // 내부 해상도 배율 (화면 canvas 크기는 그대로)
function resize() {
  renderer.setSize(innerWidth, innerHeight);
  const pr = renderer.getPixelRatio() * scale, w = Math.max(2, Math.round(innerWidth * pr)), h = Math.max(2, Math.round(innerHeight * pr)), q = n => [Math.max(2, Math.ceil(w / n)), Math.max(2, Math.ceil(h / n))];
  main.setSize(w, h); mirror.setSize(...q(Q.reflect.div)); streak.setSize(...q(Q.reflect.div + 1)); aoA.setSize(...q(Q.air.div)); aoB.setSize(...q(Q.air.div)); glow.forEach((g, i) => g.setSize(...q(2 ** (i + 1))));
  streakM.uniforms.px.value.set(1 / mirror.width, 1 / mirror.height); aoM.uniforms.px.value.set(1 / w, 1 / h); aoBlur.uniforms.px.value.set(1 / aoA.width, 1 / aoA.height);
  finalM.uniforms.px.value.set(1 / w, 1 / h); finalM.uniforms.asp.value = innerWidth / innerHeight; finalM.uniforms.up.value = scale < .97 ? .6 : 0;
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
}
let sized = 0; const fit = () => { clearTimeout(sized); resize(); sized = setTimeout(() => { if (Math.abs(renderer.domElement.clientWidth - innerWidth) + Math.abs(renderer.domElement.clientHeight - innerHeight) > 1) resize(); }, 350); };
addEventListener('resize', fit); addEventListener('orientationchange', () => setTimeout(fit, 200)); resize();   // 회전 직후 크기가 늦게 바뀌는 기기 대비
const blit = (m, to) => { quad.material = m; renderer.setRenderTarget(to); quad.render(renderer); };

const eye = new THREE.PerspectiveCamera(); eye.layers.set(REFL); eye.matrixAutoUpdate = false;
const FLIP = new THREE.Matrix4().makeScale(1, -1, 1).setPosition(0, .08, 0), FY = new THREE.Matrix4().makeScale(1, -1, 1), HALF = new THREE.Matrix4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1);
function drawMirror() {                                 // 노면 아래로 뒤집은 카메라로 간판·상점 불빛만 1/3 크기로 그림
  camera.updateMatrixWorld();
  eye.matrixWorld.multiplyMatrices(FLIP, camera.matrixWorld).multiply(FY); eye.matrix.copy(eye.matrixWorld); eye.matrix.decompose(eye.position, eye.quaternion, eye.scale);
  eye.matrixWorldInverse.copy(eye.matrixWorld).invert(); eye.projectionMatrix.copy(camera.projectionMatrix);
  const pe = eye.projectionMatrix.elements, n = .5, f = Q.reflect.far; pe[10] = -(f + n) / (f - n); pe[14] = -2 * f * n / (f - n); eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert();   // 먼 곳은 반사에서 뺌
  eye.matrixWorldAutoUpdate = false;
  U.uReflM.value.copy(HALF).multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse);
  renderer.setRenderTarget(mirror); renderer.clear(); renderer.render(scene, eye); blit(streakM, streak);
}
const opt = { mirror: Q.reflect.on, ao: Q.ao, air: true, bloom: true, shadow: Q.shadow.on };
const noAir = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); noAir.needsUpdate = true;
function draw(n) {
  renderer.autoClear = true;
  if (opt.mirror && !intro?.high && (n % Q.reflect.every === 1 % Q.reflect.every || n < 2)) drawMirror();                // 그림자와 반사를 번갈아 갱신해 한 frame에 몰리지 않게 함
  renderer.shadowMap.needsUpdate = opt.shadow && n % Q.shadow.every === 0;
  renderer.setRenderTarget(main); renderer.render(scene, camera);
  const e = camera.projectionMatrix.elements; pj.value.set(e[10], e[14], 1 / e[0], 1 / e[5]);
  renderer.autoClear = false;
  if (opt.ao || opt.air) { air.cam.value.copy(camera.matrixWorld); air.time.value = time; air.kA.value = opt.air ? 1 : 0; air.kS.value = opt.ao ? 1 : 0; if (opt.air) pickHalo(); blit(aoM, aoA); blit(aoBlur, aoB); }
  finalM.uniforms.tA.value = opt.ao || opt.air ? aoB.texture : noAir;
  if (opt.bloom) {
    let t = main;
    glow.forEach((g, i) => { downM.uniforms.t.value = t.texture; downM.uniforms.px.value.set(1 / t.width, 1 / t.height); downM.uniforms.cut.value = i ? 0 : 1.05; blit(downM, g); t = g; });
    for (let i = glow.length - 1; i > 0; i--) { const g = glow[i]; upM.uniforms.t.value = g.texture; upM.uniforms.px.value.set(1.2 / g.width, 1.2 / g.height); upM.uniforms.k.value = .82; blit(upM, glow[i - 1]); }
  }
  finalM.uniforms.time.value = time; blit(finalM, null);
}

// ── 8. 조작 ──
// 하늘에서 내려오는 시작 장면. 움직임을 줄이도록 설정한 기기, 다시 불러온 경우, ?intro=0이면 생략
const intro = back || !core || !real || matchMedia('(prefers-reduced-motion: reduce)').matches || /[?&]intro=0/.test(location.search) ? null : makeIntro(scene, camera, HAZE, Q.tier === 'phone', RG.view.intro || center);
await intro?.load();
let time = 0, frames = 0, steer = 0, ending = 0;
let stuck = 0, backing = 0, escape = 1;                 // 막힌 채 전진을 누르고 있으면 잠깐 물러나 방향을 틂
let speed = 0, heading = 0, look = 0, pitch = 0, first = false, camA = 0, camD = 6.5, camY = 2.9, camF = 0, aimed = false;
const snapCam = () => { camA = heading + look; camD = 6.5; aimed = false; };
function reset() { tuk.position.set(start.x, .06, start.z); heading = start.heading; speed = 0; look = 0; pitch = 0; snapCam(); }
reset();
const keys = {}, sound = makeSound(), card = $('card');
let pad = 0, push = 0, gaze = null, begun = false;                   // 원형 조작: pad = -1(왼쪽)~1(오른쪽), push = -1(뒤)~1(앞)
const root = document.documentElement, showCard = v => card.classList.toggle('off', !v);
function begin() { sound.start(); if (begun) intro?.skip(); else if ($('load').classList.contains('done')) { begun = true; showCard(false); intro?.go(); } }   // 첫 입력이면 시작 안내를 닫음
function soundIcon() { root.classList.toggle('mute', !sound.on); $('snd').setAttribute('aria-pressed', sound.on); const h = $('snd').dataset.h = sound.on ? 'mute' : 'unmute'; $('snd').title = `${tr(h)} (M)`; }
soundIcon();
function press(k) {
  if (k === 'KeyH') { const v = card.classList.contains('off'); sound.start(); begun = true; showCard(v); intro?.go(); return; }
  begin();
  if (k === 'KeyM') { sound.toggle(); soundIcon(); } if (k === 'KeyR') reset(); if (k === 'KeyC') { first = !first; aimed = false; } if (k === 'Space') sound.horn();
}
const letGo = () => { for (const k in keys) keys[k] = false; pad = push = 0; gaze = null; $('eye').classList.remove('on'); drag = null; $('knob').style.transform = ''; for (const b of document.querySelectorAll('#touch .on')) b.classList.remove('on'); };
addEventListener('keydown', e => { if (e.ctrlKey || e.metaKey || e.altKey || e.key === 'Shift' || e.code === 'Tab' || ['Enter', 'Space'].includes(e.code) && e.target.closest?.('.lang')) return; if (!e.repeat) press(e.code); keys[e.code] = true; if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault(); });
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('blur', () => letGo());
// 끌어서 둘러보기 (마우스·손가락 공통)
let drag = null; const view = renderer.domElement;
view.addEventListener('pointerdown', e => { begin(); if (!card.classList.contains('off')) showCard(false); if (!drag) drag = [e.pointerId, e.clientX, e.clientY]; });
addEventListener('pointermove', e => { if (drag?.[0] !== e.pointerId) return; const k = e.pointerType === 'touch' ? 1.5 : 1; look -= (e.clientX - drag[1]) * .005 * k; pitch = THREE.MathUtils.clamp(pitch + (e.clientY - drag[2]) * .004 * k, -1, .9); drag[1] = e.clientX; drag[2] = e.clientY; });
for (const n of ['pointerup', 'pointercancel']) addEventListener(n, e => { if (drag?.[0] === e.pointerId) drag = null; });
// 손가락 조작: 왼쪽 원을 밀면 그 방향으로 감. 터치 기기에서만 표시
const touchOn = () => root.classList.add('touch');
if (matchMedia('(hover: none) and (pointer: coarse)').matches) touchOn();
addEventListener('touchstart', touchOn, { once: true, passive: true });
{ const w = $('stick'), k = $('knob'); let id = null;
  const off = () => { id = null; pad = push = 0; k.style.transform = ''; w.classList.remove('on'); };
  const move = e => { const b = w.getBoundingClientRect(), R = b.width / 2 - 26; let x = (e.clientX - b.left - b.width / 2) / R, y = (e.clientY - b.top - b.height / 2) / R; const d = Math.hypot(x, y); if (d > 1) { x /= d; y /= d; }
    k.style.transform = `translate(${x * R}px,${y * R}px)`; const cut = (v, o) => Math.sign(v) * Math.max(0, Math.abs(v) - o) / (1 - o); pad = cut(x, .12); push = -cut(y, .06); if (push) push = Math.sign(push) * (.45 + .55 * Math.abs(push)); if (push > -.15) push = Math.max(push, Math.abs(pad) * .45); };   // 가운데 근처의 작은 떨림은 무시. 옆으로만 밀어도 천천히 나아가며 돎
  w.addEventListener('pointerdown', e => { e.preventDefault(); if (id !== null) return; begin(); try { w.setPointerCapture(e.pointerId); } catch {} id = e.pointerId; w.classList.add('on'); move(e); });
  w.addEventListener('pointermove', e => { if (e.pointerId === id) move(e); });
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) w.addEventListener(n, e => { if (e.pointerId === id) off(); }); }
// 오른쪽 시야 패드: 화살표를 누르고 있는 동안 그쪽으로 고개를 돌림. 가운데를 누르면 다시 앞을 봄
{ const w = $('eye'); let id = null;
  const at = e => { const b = w.getBoundingClientRect(), x = (e.clientX - b.left) / b.width * 2 - 1, y = (e.clientY - b.top) / b.height * 2 - 1, d = Math.hypot(x, y), k = d ? Math.min(1, .45 + d * .75) / d : 0, one = v => Math.abs(v) < .3 ? 0 : v;   // 거의 한쪽이면 그 방향으로만
    gaze = d < .24 ? [0, 0] : [one(x * k), one(y * k)]; w.dataset.go = d < .24 ? '' : Math.abs(x) > Math.abs(y) ? x > 0 ? 'r' : 'l' : y > 0 ? 'd' : 'u'; return d; };
  const off = () => { id = null; gaze = null; w.dataset.go = ''; w.classList.remove('on'); };
  w.addEventListener('pointerdown', e => { e.preventDefault(); if (id !== null) return; begin(); menu(false); try { w.setPointerCapture(e.pointerId); } catch {} id = e.pointerId; w.classList.add('on'); if (at(e) < .24) look = pitch = 0; });
  w.addEventListener('pointermove', e => { if (e.pointerId === id) at(e); });
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) w.addEventListener(n, e => { if (e.pointerId === id) off(); }); }
for (const b of document.querySelectorAll('[data-tap]')) b.addEventListener('click', e => { press(b.dataset.tap); b.blur(); });
// 휴대폰 메뉴와 전체 화면 (아이폰 사파리는 전체 화면을 지원하지 않아 버튼을 숨김)
const menu = v => { root.classList.toggle('open', v); $('menu').setAttribute('aria-expanded', root.classList.contains('open')); };
$('menu').addEventListener('click', () => menu()); view.addEventListener('pointerdown', () => menu(false)); $('stick').addEventListener('pointerdown', () => menu(false));
if (document.fullscreenEnabled) root.classList.add('canfull');
$('full').addEventListener('click', () => { (document.fullscreenElement ? document.exitFullscreen() : root.requestFullscreen({ navigationUI: 'hide' })).catch(() => {}); });
$('go').addEventListener('click', () => { begin(); showCard(false); });
// 화면이 밀리거나 확대되지 않게 함
for (const n of ['gesturestart', 'gesturechange', 'contextmenu', 'dblclick']) document.addEventListener(n, e => e.preventDefault(), { passive: false });
document.addEventListener('touchmove', e => { if (e.cancelable) e.preventDefault(); }, { passive: false });

// 도로명·작은 지도
const nameBox = $('road'), mg = $('mini').getContext('2d'), base = document.createElement('canvas'), MS = core ? 1.05 : .62, MC = core ? RG.view.map || center : [0, 0], MB = core ? 820 : 1400;
base.width = base.height = MB;
{ const g = base.getContext('2d'); g.translate(MB / 2, MB / 2); g.scale(MS, MS); g.translate(-MC[0], -MC[1]);
  for (const b of map.buildings) { g.fillStyle = b.tier === 'full' ? '#5d5a72' : '#34344a'; g.beginPath(); b.pts.forEach(([x, z], i) => i ? g.lineTo(x, z) : g.moveTo(x, z)); g.fill(); }
  for (const s of city.segs) { if (s.gap > 150) continue; g.strokeStyle = !core ? s.main ? '#ffc766' : '#9a97a8' : s.core ? '#ffc766' : '#6a6878'; g.lineWidth = Math.max(3, s.w * .8); g.beginPath(); g.moveTo(s.x1, s.z1); g.lineTo(s.x2, s.z2); g.stroke(); }
  for (const e of core?.ends || []) { const h = (e.w || 7) / 2 + 2; g.strokeStyle = '#ff5a48'; g.lineWidth = 3.5; g.beginPath(); g.moveTo(e.x - e.dz * h, e.z + e.dx * h); g.lineTo(e.x + e.dz * h, e.z - e.dx * h); g.stroke(); } }
function hud() {
  const T = tuk.position; let best = null, d = 14;
  for (const s of city.segs) if (s.road.tags.name) { const k = distSeg(s, T.x, T.z); if (k < d) { d = k; best = s.road.tags; } }
  const text = ending > 0 ? tr('end') : best && real ? `${best.name}  ${best['name:en'] && best['name:en'] !== best.name ? best['name:en'] : ''}` : '';
  if (nameBox.textContent !== text) { nameBox.textContent = text; nameBox.style.display = text ? '' : 'none'; }
  mg.fillStyle = '#171726'; mg.fillRect(0, 0, 180, 180); mg.drawImage(base, 90 - MB / 2 - (T.x - MC[0]) * MS, 90 - MB / 2 - (T.z - MC[1]) * MS);
  mg.save(); mg.translate(90, 90); mg.rotate(-heading); mg.fillStyle = '#ff3b30'; mg.strokeStyle = '#fff'; mg.lineWidth = 1.5; mg.beginPath(); mg.moveTo(0, 10); mg.lineTo(7, -8); mg.lineTo(0, -4); mg.lineTo(-7, -8); mg.closePath(); mg.fill(); mg.stroke(); mg.restore();
}

// ── 9. 매 frame ──
const clamp = THREE.MathUtils.clamp, ease = (k, dt) => 1 - Math.exp(-k * dt);
const goal = new THREE.Vector3(), aim = new THREE.Vector3(), meter = $('speed');
const LIFT = core?.axis.some(a => a.main && a.hw < 4.5) ? -.2 : .2;   // 가까이 붙은 카메라의 높이: 좁은 큰길에서는 차양 아래로 내림
// 카메라 자리: 툭툭에서 뒤로 나가며 벽·노점에 닿기 직전까지만
function room(x, z, sx, sz, max) {
  const e0 = core ? core.edge(x, z) : 0, wide = LIFT < 0 ? -1.1 : start && core?.axis.some(a => a.main && distSeg({ x1: a.x1, z1: a.z1, dx: a.dx, dz: a.dz, len: a.len }, x, z) < 9) ? .1 : .9;
  for (let d = 1.6; d <= max; d += .35) for (const o of [-.35, .35]) {
    const px = x - sx * (d + .35) + sz * o, pz = z - sz * (d + .35) - sx * o;
    if (blocked(px, pz) || core?.solid(px, pz, .4, 2)) return Math.max(2.4, d - .35);
    if (core && d > 2) { const e = core.edge(px, pz); if (e > wide && e > e0 - d * .22) return Math.max(2.4, d - .35); }   // 보도 위는 차양과 파라솔이 있으므로 차도 쪽에 머묾
    if (d > 3 && stalls.spots.some(s => Math.hypot(s.x - px, s.z - pz) < 1.5)) return d - .35;
  }
  return max;
}
let camS = 0, camTo = 0;                                           // 좁을 때 카메라를 길 가운데 쪽으로 돌린 각도
function swing(x, z, a, max) {
  let best = -1e9, to = 0; for (const o of [0, .22, -.22, .45, -.45, .7, -.7]) { const v = room(x, z, Math.sin(a + o), Math.cos(a + o), max) - Math.abs(o) * 2.6 - Math.abs(o - camS) * .5; if (v > best + .01) { best = v; to = o; } } return to;
}
function moveCamera(dt) {
  const T = tuk.position, fast = clamp(Math.abs(speed) / 13, 0, 1), to = heading + look;
  camA += Math.atan2(Math.sin(to - camA), Math.cos(to - camA)) * (aimed ? ease(drag || gaze ? 16 : 5.5, dt) : 1);
  const a = first ? to : camA, cx = Math.sin(a), cz = Math.cos(a), tall = innerHeight > innerWidth ? 12 : 0;
  if (first) { const fx = Math.sin(heading), fz = Math.cos(heading), S = V.seat; camera.position.set(T.x + fx * .1 - fz * S, V.eye + (T.y - .06), T.z + fz * .1 + fx * S); aim.set(T.x + cx * 10, V.eye - .13 - (pitch < 0 ? Math.max(pitch, -.42) * 11 : pitch * 6), T.z + cz * 10); }
  else {
    const max = (tall ? 7.4 : 6.2) + fast * .9; if (frames % 3 === 0 || !aimed) camTo = swing(T.x, T.z, a, max); camS += (camTo - camS) * (aimed ? ease(3, dt) : 1);
    const ox = Math.sin(a + camS), oz = Math.cos(a + camS), free = room(T.x, T.z, ox, oz, max);
    camD += (free - camD) * (aimed ? ease(free < camD ? 14 : 2.2, dt) : 1);
    const y = 2.75 + Math.max(0, pitch) * 7 + Math.max(0, 5 - camD) * LIFT; camY += (y - camY) * (aimed ? ease(7, dt) : 1);
    goal.set(T.x - ox * camD, camY, T.z - oz * camD); camera.position.copy(goal); aim.set(T.x + cx * 5, (tall && root.classList.contains('touch') ? .95 : 2.05) + Math.max(0, -pitch) * 12, T.z + cz * 5);   // 위로 보면 카메라는 그대로 두고 시선만 듦. 세로 휴대폰에서는 툭툭이 조작 원 위로 올라오게 함
  }
  if (near2.ready) near2.set(!first && (!core || core.edge(camera.position.x, camera.position.z) > -2.4 || camD < 3.6));
  camera.lookAt(aim); uNear.value = first ? 0 : Math.min(3.4, Math.max(.8, camD - 1.6));
  camF += (fast * fast * 9 - camF) * ease(2.5, dt); const f = 58 + tall + camF;
  if (Math.abs(camera.fov - f) > .02) { camera.fov = f; camera.updateProjectionMatrix(); }
  aimed = true; sky.position.copy(camera.position); skyline.position.set(T.x * .88, 0, T.z * .88);
}
// 둘레 소리: 가까운 노점 수, 볶는 노점의 거리와 좌우, 지나는 차
const near = { market: 0, wok: 0, wokPan: 0, cars: 0 };
function hear() {
  const T = tuk.position; let m = 0, w = 1e9, W = null; for (const o of stalls.spots) { const d = Math.hypot(o.x - T.x, o.z - T.z); m += Math.max(0, 1 - d / 26); if ((o.t === 1 || o.t === 6 || o.t === 9) && d < w) { w = d; W = o; } }
  near.market = Math.min(1, m / 4); near.wok = Math.max(0, 1 - w / 15) ** 1.6; near.cars = 0; for (const c of traffic.cars) near.cars = Math.max(near.cars, 1 - Math.hypot(c.m.position.x - T.x, c.m.position.z - T.z) / 22);
  if (W) { const a = heading + look, x = W.x - T.x, z = W.z - T.z; near.wokPan = THREE.MathUtils.clamp(-(x * Math.cos(a) - z * Math.sin(a)) / (Math.hypot(x, z) + 1), -.85, .85); }
}
const jam = { x: 0, z: 0, t: 0 };                      // 앞뒤가 모두 막혀 한자리에 오래 있으면 차도 가운데 쪽으로 천천히 빼냄
function tick(dt) {
  time += dt;
  let gas = clamp((keys.ArrowUp || keys.KeyW ? 1 : 0) - (keys.ArrowDown || keys.KeyS ? 1 : 0) + push, -1, 1), turn = (keys.ArrowLeft || keys.KeyA ? 1 : 0) - (keys.ArrowRight || keys.KeyD ? 1 : 0) - pad * Math.abs(pad) ** .4;
  if (intro?.on) gas = turn = 0;                        // 내려오는 동안은 서 있음
  const g = core?.guide(tuk.position.x, tuk.position.z, heading, gas > 0);   // 길 끝: 속도를 줄이며 넓은 쪽으로 돌려 세움
  ending = g ? 1.2 : Math.max(0, ending - dt);
  speed = clamp((speed + gas * 7 * dt) * (1 - (gas ? .35 : 1.5) * dt), -4, 13);
  { // 앞차를 들이받기 전에 그 차의 속도로 늦춤
    let top = 99; const fx = Math.sin(heading), fz = Math.cos(heading); for (const c of traffic.cars) { const P = c.m.position, dx = P.x - tuk.position.x, dz = P.z - tuk.position.z, f = dx * fx + dz * fz, k = Math.cos(c.m.rotation.y - heading); if (f < 0 || f > 10 || Math.abs(dz * fx - dx * fz) > c.wide + V.half + .1 + Math.abs(Math.sin(c.m.rotation.y - heading)) * c.long * .8) continue; top = Math.min(top, Math.max(.8, c.v * k + (f - c.long - V.nose - .5) * 1.5)); }
    if (speed > top) speed += (top - speed) * ease(8, dt); }
  if (g && speed > g.top) speed += (g.top - speed) * ease(9, dt);
  if (backing > 0) { backing -= dt; speed = -2.4; heading += escape * 1.1 * dt; }
  steer += (turn - steer) * ease(9, dt);                // 핸들을 부드럽게 돌림
  heading += steer * dt * 1.5 * clamp(speed / 4, -1, 1) * (g ? .4 : 1); if (g) heading += g.turn * dt * clamp(.35 + speed / 4, 0, 1);
  const fx = Math.sin(heading), fz = Math.cos(heading), nx = tuk.position.x + fx * speed * dt, nz = tuk.position.z + fz * speed * dt, lead = speed >= 0 ? V.nose : -V.rear;
  const px = nx + fx * lead, pz = nz + fz * lead, T0 = tuk.position, lost = core && !core.within(T0.x, T0.z), d0 = lost ? core.dist(T0.x, T0.z) : 0;
  const person = (x, z, r) => people.list.some(o => o.x !== undefined && Math.hypot(o.x - x, o.z - z) < r);
  const shut = (x, z, p) => blocked(x, z) || core?.solid(x, z, p) || core && !core.within(x, z) && !(lost && core.dist(x, z) < d0 + 1.7);
  const wall = (x, z, p) => shut(x, z, p) || stalls.spots.some(o => Math.hypot(o.x - x, o.z - z) < 1.15) || person(x, z, p + .45);
  // 차와 닿음: 앞(후진이면 뒤) 가운데와 두 모서리를 상대 차의 네모에 대 봄. 이미 겹쳤으면 멀어지는 움직임은 허용
  const inCar = (x, z, c) => { const P = c.m.position, dx = x - P.x, dz = z - P.z; if (Math.abs(dx) + Math.abs(dz) > 5) return false; const a = c.m.rotation.y, s = Math.sin(a), k = Math.cos(a); return Math.abs(dx * s + dz * k) < c.long + .08 && Math.abs(dx * k - dz * s) < c.wide; };
  const tip = side => { const l = lead - Math.sign(lead) * .12; return [nx + fx * l - fz * side, nz + fz * l + fx * side]; }, R = tip(V.half), L = tip(-V.half);   // R·L = 오른쪽·왼쪽 모서리
  const bump = traffic.cars.find(c => { const P = c.m.position; return (inCar(px, pz, c) || inCar(...R, c) || inCar(...L, c)) && Math.hypot(P.x - nx, P.z - nz) < Math.hypot(P.x - T0.x, P.z - T0.z) + 1e-6; });
  const hit = !bump && (wall(px, pz, .25) || wall(nx, nz, .5)), hr = !hit && shut(...R, .04), hl = !hit && shut(...L, .04);
  if (hit && speed > 0 && !wall(tuk.position.x, tuk.position.z, .5)) {   // 벽에 비스듬히 닿으면 멈추지 않고 빈 쪽으로 미끄러지듯 돌아 나감
    const open = a => { const x = Math.sin(heading + a), z = Math.cos(heading + a); return !wall(tuk.position.x + x * (V.nose + .3), tuk.position.z + z * (V.nose + .3), .25); };
    const way = [.3, -.3, .6, -.6, .9, -.9].find(open); if (way && Math.abs(way) < .8) { heading += Math.sign(way) * 1.6 * dt; speed = Math.max(.6, speed * (1 - 4 * dt)); } else speed *= -.15;
  } else if (bump) { const c = bump, v = c.v * (Math.sin(c.m.rotation.y) * fx + Math.cos(c.m.rotation.y) * fz); speed = speed > 0 ? Math.min(speed, Math.max(0, v)) : Math.max(speed, Math.min(0, v)); }
  else if (hit) speed *= -.15;
  else if (hr !== hl) {                                  // 한쪽 모서리만 닿음: 반대쪽으로 밀며 지나감
    const w = hr ? -1 : 1, qx = nx - fz * w * .9 * dt, qz = nz + fx * w * .9 * dt; heading -= w * (speed >= 0 ? 1.3 : -1.3) * dt * Math.min(1, Math.abs(speed)); speed *= 1 - 2 * dt; if (!wall(qx, qz, .4)) tuk.position.set(qx, .06, qz);
  } else if (hr && hl && Math.abs(speed) > .1) speed *= -.15; else tuk.position.set(nx, .06, nz);
  window.why = bump ? 'car' : hit ? person(px, pz, .7) ? 'person' : 'wall' : '';
  stuck = gas > 0 && backing <= 0 && (bump || hit || (hr || hl) && Math.abs(speed) < 1) ? stuck + dt * (bump ? .35 : 1) : Math.max(0, stuck - dt * (speed > 1.5 ? 3 : .1));
  if (stuck > .7) {
    stuck = 0; const free = a => { let d = 0; while (d < 6 && !wall(tuk.position.x + Math.sin(heading + a) * (d + V.nose), tuk.position.z + Math.cos(heading + a) * (d + V.nose), .5)) d += .5; return d; };
    backing = .9; escape = g ? Math.sign(g.turn) || 1 : free(.9) >= free(-.9) ? 1 : -1;
  }
  if (core) {
    const P = tuk.position; if (Math.hypot(P.x - jam.x, P.z - jam.z) > 1.4) { jam.x = P.x; jam.z = P.z; jam.t = 0; } else if (gas && !bump) jam.t += dt;
    if (jam.t > 3.5) { const e = core.edge(P.x, P.z); let gx = e - core.edge(P.x + .4, P.z), gz = e - core.edge(P.x, P.z + .4), n = Math.hypot(gx, gz); if (n < .05) { gx = -fx; gz = -fz; n = 1; } gx /= n; gz /= n; if (core.within(P.x + gx * .5, P.z + gz * .5)) { P.x += gx * 1.2 * dt; P.z += gz * 1.2 * dt; } }
  }
  tuk.rotation.set(0, heading, -steer * speed * .004); tuk.position.y = .06 + Math.sin(time * 31) * .004 * (1 + Math.abs(speed) * .15);

  if (frames % 8 === 0) hear(); near.vol = intro?.on ? .12 + .88 * Math.max(0, 1 - intro.h / 160) ** 2 : 1; sound.update(speed, Math.abs(gas), time, near);
  if (mine) { mine.spin += speed * dt / (traffic.pack.sets.sedan.R || .31); mine.steer = steer * .5; mine.brake += ((gas <= 0 && speed > .5 || Math.abs(speed) < .3 ? 1 : 0) - mine.brake) * ease(8, dt); }
  traffic.update(dt, tuk.position); people.update(dt, time, tuk.position); stalls.update(time); core?.update(time); blobs();
  if (gaze) { look -= gaze[0] * 1.7 * dt; pitch = clamp(pitch + gaze[1] * .95 * dt, -1, .9); }
  if (!drag && !gaze && Math.abs(speed) > 1) { look *= 1 - 2 * dt; pitch *= 1 - 2 * dt; }
  moveCamera(dt); if (intro?.on) { intro.apply(tuk.position, aim, dt); sky.position.copy(camera.position); }
  const T = tuk.position, ax = T.x + Math.sin(camA) * 22, az = T.z + Math.cos(camA) * 22;
  if (frames % Q.shadow.every === 0) aimShadow(ax, az);              // 그림자 범위는 보는 쪽으로 치우치게
  if (Q.reflect.people && frames % 60 === 0) for (const o of scene.children) if (o.name === 'people') o.layers.enable(REFL);   // 늦게 도착한 사람 모델도 노면에 비침
  if (frames % 12 === 0) {
    pickBulbs(T.x + fx * 6, T.z + fz * 6); city.cull(T.x, T.z); if (intro?.high) for (const o of scene.children) if (o.cx !== undefined) o.visible = true; hud();
    for (const c of traffic.cars) { const v = Math.hypot(c.m.position.x - camera.position.x, c.m.position.z - camera.position.z) < 65; for (const p of c.mirror) p.visible = v; }
    meter.textContent = `${Math.round(Math.abs(speed) * 3.6)} km/h`;
  }
  fadeBulbs(dt, T.x, T.z);
}

// 느리면 내부 해상도를 낮추고, 여유가 이어지면 다시 올림. 낮춰도 빨라지지 않으면(절전 모드 30fps 등) 되돌리고 더 낮추지 않음
const LOW = Q.tier === 'phone' ? 38 : 42;
let ema = 1 / 60, bad = 0, good = 0, hold = 6, raised = -1e9, trial = null, floor = Q.minScale;
function adapt(gap) {
  if (gap > .25) return;                                // 탭 전환·일시 정지는 무시
  ema += (gap - ema) * .04; const fps = 1 / ema; window.fps = Math.round(fps);
  if (trial && time - trial.t > 3) { trial.miss = fps < trial.fps + 2.5; if (trial.miss && ++trial.n >= 2) { floor = scale = Math.min(1, scale + .25); trial = null; bad = 0; resize(); return; } if (!trial.miss) trial = null; else { trial.t = time; bad = 2; } }
  bad = fps < LOW ? bad + gap : 0; good = fps > 56 ? good + gap : 0;
  if (bad > 1.6 && scale > floor + .05) { if (time - raised < 12) hold = Math.min(300, hold * 2); trial = { t: time, fps: trial?.fps ?? fps, n: trial?.n || 0 }; scale = Math.max(floor, scale - .125); bad = good = 0; resize(); }
  else if (good > hold && scale < 1) { scale = Math.min(1, scale + .125); raised = time; bad = good = 0; trial = null; resize(); }
}

await step('s7', .97, 2);
hdr = await Promise.race([hdrLoad, new Promise(f => setTimeout(f, 2500, null))]); makeEnv();
if (hdr) { hdr.dispose(); hdr = null; } else hdrLoad.then(t => { if (!t) return; hdr = t; makeEnv(); hdr.dispose(); hdr = null; });   // 늦게 오면 도착한 뒤 바꿔 끼움
tick(.016); renderer.setRenderTarget(main); await Promise.race([renderer.compileAsync(scene, camera), new Promise(f => setTimeout(f, 15000))]); await nap();
draw(0); await nap(); draw(1); await step('s8', 1, .2);
setTimeout(async () => { near2.set(true); const p = renderer.compileAsync(scene, camera); near2.set(false); await p; near2.ready = true; }, 1500);   // 바꿔 끼울 재질은 출발한 뒤 뒤에서 준비
if (!real) say($('source'), 'nosrc'); else if (Q.touch) say($('source'), 'src2'); else say($('source'), 'src', () => nameOf('source') || nameOf('title'), map.buildings.filter(b => !b.infill).length);
if (!real) { say($('osm'), 'noshop'); const e = document.querySelector('[data-region=subtitle]'); delete e.dataset.region; say(e, 'nomap', `regions/${RG.id}/core.json`); }
$('load').classList.add('done'); $('load').inert = true; setTimeout(() => { $('load').style.display = 'none'; }, 900); sound.ready();
{ const b = back; if (b) { tuk.position.set(b.x, .06, b.z); heading = b.h; first = b.first; snapCam(); begun = true; } else showCard(true); }

// 뒤에 추가되는 물체의 재질도 거리 불빛을 받게 함
const lit = m => { m.onBeforeCompile = s => litVertex(s, true, true); m.customProgramCacheKey = () => 'lit'; return m; };
if (core && FEAT.bus) parkBus(scene, core, lit).catch(e => console.warn('버스 모델을 받지 못함', e));

let last = performance.now();
const FAST = Q.touch ? 10.5 : 0;                        // 120Hz 휴대전화는 60fps로 그려 발열을 줄임
function loop() {
  const t0 = performance.now(); if (t0 - last < FAST) return; const gap = (t0 - last) / 1000; last = t0;
  tick(Math.min(gap, .1)); frames++;
  const t1 = performance.now(); draw(frames); window.cost = [t1 - t0, performance.now() - t1]; if (!intro?.on) adapt(gap);
}
// 화면이 가려지면 그리기와 소리를 멈춤
let lost = false;
const play = v => { if (lost) return; last = performance.now(); renderer.setAnimationLoop(v ? loop : null); if (v) { if (begun) sound.resume(); } else { letGo(); sound.pause(); } };
document.addEventListener('visibilitychange', () => play(!document.hidden)); addEventListener('pagehide', () => play(false)); addEventListener('pageshow', () => play(!document.hidden));
play(!document.hidden);
// 그래픽 장치가 끊기면(메모리 부족 등): 질감 원본은 메모리에서 비웠으므로 같은 자리에서 새로 불러옴. 1분 안에 되풀이되면 가벼운 단계로 바꿈
renderer.domElement.addEventListener('webglcontextlost', () => {
  play(false); lost = true; const again = (back?.n || 0) + 1, soon = back && Date.now() - back.at < 60000, n = soon ? again : 1;
  try { sessionStorage.setItem('back', JSON.stringify({ x: tuk.position.x, z: tuk.position.z, h: heading, first, n, at: Date.now() })); if (n >= 2) sessionStorage.setItem('tier', 'phone'); } catch {}
  const L = $('load'); L.style.display = ''; L.inert = false; void L.offsetWidth; L.classList.remove('done'); say($('stage'), n > 2 ? 'lost3' : 'lost');
  const redo = () => location.reload(); if (n > 2) globalThis.words.reloadButton();
  else if (!document.hidden) setTimeout(redo, 500); else document.addEventListener('visibilitychange', () => { if (!document.hidden) redo(); });
});
// 모듈별 비용(ms): 콘솔에서 app.budget(). 하나씩 끄고 켜며 GPU 끝날 때까지 기다린 시간의 차이를 잼
function budget(n = 12) {
  const gl = renderer.getContext(), b = new Uint8Array(4), one = () => { const a = performance.now(); for (let i = 0; i < 6; i++) draw(i + 2); renderer.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b); return (performance.now() - a) / 6; };
  const of = f => { const a = []; scene.children.forEach(o => { if (o.visible && f(o)) a.push(o); }); return a; }, tmp = [];
  const under = root => { const s = new Set(); root.traverse(o => s.add(o)); return s; }, cars = new Set(traffic.cars.map(c => c.m)), isPeople = o => o.name?.startsWith('people') || o.userData.people;
  const sets = { city: of(o => o.cx !== undefined || o.name === 'mass'), traffic: of(o => cars.has(o)), tuk: [tuk], people: of(isPeople), instanced: of(o => o.isInstancedMesh && !isPeople(o)) }, out = {};
  const med = a => a.sort((x, y) => x - y)[a.length >> 1], pair = (off, on) => { const d = []; for (let i = 0; i < n; i++) { const a = one(); off(); const c = one(); on(); d.push(a - c); } return +med(d).toFixed(2); };
  one(); out.total = +med(Array.from({ length: n }, one)).toFixed(2);
  for (const [k, a] of Object.entries(sets)) out[k] = a.length ? pair(() => a.forEach(o => { o.visible = false; }), () => a.forEach(o => { o.visible = true; })) : 0;
  for (const k of Object.keys(opt)) if (opt[k]) out[k] = pair(() => { opt[k] = false; }, () => { opt[k] = true; });
  { const t0 = performance.now(); for (let i = 0; i < 60; i++) { tick(1e-6); frames++; } out.cpuTick = +((performance.now() - t0) / 60).toFixed(2); }
  renderer.info.autoReset = false; renderer.info.reset(); draw(4); draw(5); out.calls = renderer.info.render.calls / 2; out.triangles = Math.round(renderer.info.render.triangles / 2); renderer.info.autoReset = true; return out;
}
// 사람 모델이 오면 기사(내 툭툭과 거리의 툭툭)를 같은 품질로 바꿈
function driver({ geo, map }) {
  const mat = lit(new THREE.MeshStandardMaterial({ map, roughness: .78, side: THREE.DoubleSide, alphaTest: .45, envMapIntensity: .7 })); mat.onBeforeCompile = s => litVertex(s, true, false); mat.customProgramCacheKey = () => 'litDriver';
  for (const o of [tuk, ...traffic.cars.map(c => c.tuk).filter(Boolean)]) o.traverse(m => { if (m.name !== 'tukMan') return; m.geometry = geo; m.material = mat; m.updateMorphTargets(); });
}
window.app = { Q, intro, driver, core, lit, traffic, people, stalls, city, map, keys, blocked, get heading() { return heading; }, tuk, camera, renderer, set(x, z, h, l = 0, p = 0) { intro?.end(); tuk.position.set(x, .06, z); heading = h; look = l; pitch = p; speed = 0; snapCam(); city.cull(x, z); hud(); pickBulbs(x, z); },
  scene, opt, U, finalM, draw, tick, sound, budget, near, air, get scale() { return scale; } };
