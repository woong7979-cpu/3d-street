import * as THREE from 'three';
import { rng, pick, col } from './util.js';
import { makeCar, makeMoto, makeTuk, driveTuk, parkedMotos } from './vehicles.js';
import { carPack, paintOf, TAXI_PLATES, CAR_PLATES, PICKUP_PLATES } from './cars.js';
import { Q } from './quality.js';
import { region as RG, F as FEAT, LEFT } from './region.js';

const r = rng(78);
// ── 차량: 폭 10m 이상인 일방통행 큰길이면 출발하는 끝 → 반대쪽 끝(방콕: 버스 → 문루)으로 천천히 밀리는 세 줄 + 내 차로 한 줄을 비워 둠.
// 양방통행과 좁은 일방통행은 오가는 차로를 한 바퀴로 이어 돎: 길 끝이 막혀 있어 차들도 돌아 나옴. 어느 쪽으로 달려도 내 차로의 차와 마주 보지 않음.
// 내 차로는 drive(좌측·우측 통행)에 따라 왼쪽 또는 오른쪽 ──
// 보이지 않는 차를 앞쪽의 먼 자리나 뒤쪽으로 옮겨, 적은 대수로 늘 붐비게 함
function oneWay(l, ends) {
  const e0 = ends?.find(e => e.start), g = e0 ? ends.find(e => e !== e0 && e.street === e0.street) : ends?.find(e => e.kind === 'gate'), d = u => { const [s, v] = l.at(u); return g ? Math.hypot(s.x1 + s.dx * v - g.x, s.z1 + s.dz * v - g.z) : 0; }, flip = !!g && d(1) < d(l.len - 1), k = flip ? -1 : 1;
  return { total: l.len, L: l.len, pos(u) { u = Math.max(0, Math.min(l.len, u)); const [s, v] = l.at(flip ? l.len - u : u); return [s.x1 + s.dx * v, s.z1 + s.dz * v, s.dx * k, s.dz * k]; } };   // [x, z, 진행 방향]
}
// 한 바퀴: 내 차로 쪽(my)으로 a만큼 치우쳐 갔다가, 양 끝에서 m0·m1 떨어진 곳에서 돌아 반대쪽으로 옴. half = 곧은 구간 하나의 길이
function ring(l, my, a, m0, m1) {
  const half = l.len - m0 - m1, bend = Math.PI * a, L = 2 * (half + bend);
  return { total: L, L, half, bend, pos(u) { u = (u % L + L) % L; const far = u < half + bend, w = far ? u : u - half - bend, t = Math.max(0, w - half) / a, along = Math.min(w, half), [s, v] = l.at(far ? m0 + along : l.len - m1 - along), k = far ? 1 : -1;
    const dx = s.dx * k, dz = s.dz * k, c = Math.cos(t) * a * my, n = Math.sin(t) * a, q = Math.cos(t), e = Math.sin(t) * my; return [s.x1 + s.dx * v - dz * c + dx * n, s.z1 + s.dz * v + dx * c + dz * n, dx * q + dz * e, dz * q - dx * e]; } };
}
const TAXI = RG.taxi.colors, PRIVATE = RG.cars, ME = RG.vehicle.type === 'tuktuk' ? [1.75, 1] : [2.35, 1.2];   // ME = 내 차 앞쪽 길이와 옆 여유
// 앞에서부터 Q.traffic대만 씀. 승용차(택시와 같은 차체)는 잇달아 오지 않게 섞음
const KINDS = ['taxi', 'hatch', 'moto0', 'taxi', 'pickup', 'tuk0', 'van', 'moto1', 'taxi', 'hatch', 'sedan', 'van', 'moto2', 'taxi', 'tuk1', 'pickup', 'taxi', 'hatch', 'moto1', 'van', 'taxi', 'pickup', 'tuk0', 'hatch'].map(k => k.startsWith('moto') && !FEAT.motorbikes ? 'hatch' : k.startsWith('tuk') && !FEAT.tuktuk ? 'van' : k === 'taxi' && !RG.taxi.on ? 'sedan' : k);
const SIZE = { sedan: 2.25, hatch: 2.05, van: 2.4, pickup: 2.5 }, OWN = ['hatch', 'van', 'pickup', 'hatch', 'sedan', 'pickup'];

function load(pack, cars) {                              // 장면이 보인 뒤에 받음
  return new Promise(f => setTimeout(f, 60)).then(async () => {
    for (let i = 0; i < 400 && document.getElementById('load') && !document.getElementById('load').classList.contains('done'); i++) await new Promise(f => setTimeout(f, 100));
    await pack.load(); for (const c of cars) if (c.stand) c.stand.visible = false;
  }).catch(e => { console.warn('차 모델을 받지 못해 간단한 차를 씀', e); });
}
export function buildTraffic(scene, city) {
  const main = city.lines.filter(l => l.main && (l.core ?? l.len > 60)).sort((a, b) => b.len - a.len)[0], cars = [];
  const pack = carPack(scene), models = [];
  if (!main) return { cars, pack, models, loading: load(pack, cars), update(dt, player) { pack.update(models, player); } };
  const W = main.w, my = LEFT ? -1 : 1, K0 = Math.min(1, W / 14.2), wide3 = city.core?.flow !== 'twoway' && W >= 10, loop = !wide3, two = W >= 12;   // two = 한 방향에 두 줄
  const room = at => { const [s, v] = main.at(at), x = s.x1 + s.dx * v, z = s.z1 + s.dz * v, e = city.core?.ends.find(e => Math.hypot(e.x - x, e.z - z) < 6); return Math.min(main.len * .3, 5 + W / 2 + (e?.kind === 'bus' ? 9 : 0)); };   // 차가 돌아설 자리를 길 끝에서 띄움
  const path = loop ? ring(main, my, W * (two ? .17 : .25), room(0), room(main.len)) : oneWay(main, city.core?.ends);
  // 왼쪽이 음수. LANE[0]은 내 차로로 비워 둠, GAPS = 오토바이가 차 사이로 다니는 줄. 한 바퀴 길에서는 바퀴 선에서 벗어난 거리
  const LANE = wide3 ? [-4.3, -1.3, 1.7, 4.5].map(d => d * K0 * -my)  : [0, 0, ...(two ? [my * W * .21] : [])], GAPS = wide3 ? [-3.3, .2, 3.1].map(d => d * K0 * -my) : [LANE[1]], LN = LANE.length - 1;
  const FROM = loop ? 0 : 7, TO = loop ? path.L : path.L - 21;   // 들어오는 곳, 끝에서 멈추는 선
  const HUG = loop && !two ? my * Math.max(0, Math.min(.7, W / 4 - 1.07)) : 0;   // 내가 가운데로 오면 길가로 비켜서는 거리
  const ahead = (o, u) => loop ? ((o.u - u) % path.L + path.L * 1.5) % path.L - path.L / 2 : o.u - u;   // u에서 앞차까지. 뒤에 있으면 음수
  const n = FEAT.traffic && city.core?.flow !== 'none' && W >= (loop ? 6 : 5) && (loop ? path.half : TO - FROM) > 24 ? Math.min(Q.traffic, Math.floor(loop ? path.L / (two ? 15 : 30) : (TO - FROM) * LN / 13)) : 0;
  // 옆길과 만나는 자리: 밀려도 가운데를 비워 둠
  const boxes = []; for (const l of city.lines) if (l.core && l !== main) for (const e of [0, l.len]) for (const [p0, p1] of loop ? [[0, path.half], [path.half + path.bend, path.L - path.bend]] : [[0, path.L]]) { const [s, v] = l.at(e), x = s.x1 + s.dx * v, z = s.z1 + s.dz * v; let best = 1e9, at = 0; for (let u = p0; u < p1; u += 1) { const p = path.pos(u), d = Math.hypot(p[0] - x, p[1] - z); if (d < best) { best = d; at = u; } } if (best < 13) boxes.push([at - l.w / 2 - 1, at + l.w / 2 + 1]); }
  // 같은 모양은 한 번만 만들고 복제 (형상·재질 공유)
  const make = { moto0: () => makeMoto('#c5221c', '#e8842a', { plate: 'plateMoto3' }), moto1: () => makeMoto('#2557a0', '#e8e4da', { plate: 'plateMoto1' }), moto2: () => makeMoto('#1b1c20', '#b9c4a8', { plate: 'plateMoto2' }), tuk0: () => makeTuk('#1f7a4a', '#c5221c', true, true, { plate: 'plateTuk1', tub: 'tub2' }), tuk1: () => makeTuk('#a3221c', '#1d4f9c', true, true, { plate: 'plateTuk2' }) };
  const proto = {}, copy = (k, f) => proto[k] ? proto[k].clone() : (proto[k] = f());
  // 도색·번호판·차종을 새로 고름. near = 가까이 있는 차의 차체(겹치지 않게)
  let taxiN = RG.vehicle.type === 'taxi' ? 1 : 0; const dress = (c, near = []) => { const v = c.car;
    if (v.role === 'taxi') { v.id = 'sedan'; v.taxi = true; Object.assign(v, paintOf(...TAXI[taxiN % TAXI.length])); v.plate = TAXI_PLATES[taxiN++ % TAXI_PLATES.length]; }
    else { v.taxi = false; const ok = OWN.filter(k => !near.includes(k)); if (pack.ready) v.id = pick(r, ok.length ? ok : OWN); Object.assign(v, paintOf(pick(r, PRIVATE))); v.plate = pick(r, v.id === 'pickup' ? PICKUP_PLATES : CAR_PLATES); }
    c.long = SIZE[v.id];
  };
  let from = 0; if (loop) { const e = city.core?.ends.find(e => e.start), p = e && [e.x - e.dx * 26, e.z - e.dz * 26, -e.dx, -e.dz]; let d = 1e9; if (p) for (let u = 0; u < path.L; u += 2) { const q = path.pos(u), k = q[2] * p[2] + q[3] * p[3] > 0 ? Math.hypot(q[0] - p[0], q[1] - p[1]) : 1e9; if (k < d) { d = k; from = u; } } }   // 내가 출발하는 자리는 비워 둠
  const fill = [0, 0, 0]; let turn = 0;                   // 줄마다 다음 차가 설 자리
  for (let i = 0; i < n; i++) {
    const kind = KINDS[i % KINDS.length], m = new THREE.Group(), bike = kind.startsWith('moto'), tuk = kind.startsWith('tuk');
    const c = { l: main, u: 0, lane: 0, base: 0, v: 0, max: 0, m, long: bike ? 1 : tuk ? 1.8 : 2.25, wide: bike ? .4 : tuk ? .75 : .92, bike, tuk: null, steer: 0, calm: r() * 6.3 };
    if (make[kind]) { const o = copy(kind, make[kind]); m.add(o); if (tuk) c.tuk = o; }
    else { c.car = { role: kind === 'taxi' ? 'taxi' : 'own', id: SIZE[kind] ? kind : 'sedan', m, spin: 0, steer: 0, brake: 0, plate: 0 }; dress(c); const v = c.car, hex = k => '#' + new THREE.Color(...k).getHexString(), key = `${v.taxi}${v.p1}${v.p2}`; m.add(c.stand = copy(key, () => makeCar(hex(v.p1), hex(v.p2), v.taxi, true))); models.push(v); }   // 모델이 오기 전 간단한 차
    if (loop) { const k = turn++ % LN; c.lane = LANE[k + 1]; c.u = (from + 16 + (path.L - 30) * (i + .3 + r() * .4) / n) % path.L; c.max = 4.8 + r() * 1.2; }
    else if (bike) { c.lane = GAPS[i % GAPS.length]; c.max = 4.5 + r() * 2.5; c.u = FROM + 20 + r() * (TO - FROM - 30); }
    else { const k = turn++ % LN; if (!fill[k]) fill[k] = FROM + 14 + k * 9 + r() * 8; c.lane = LANE[k + 1] + (r() - .5) * .25; c.u = fill[k] + c.long; fill[k] += c.long * 2 + 2.2 + r() * 2 + (r() < .3 ? 14 + r() * 16 : 0); c.max = 4.2; if (c.u > TO) c.u = FROM + r() * 60; }
    c.base = c.lane; scene.add(m); cars.push(c);
  }
  // 전조등·꼬리등이 젖은 노면에 번지는 빛
  const glowOf = (name, color, w0) => {
    const c = document.createElement('canvas'); c.width = 64; c.height = 128; const g = c.getContext('2d'), d = g.createImageData(64, 128);
    for (let y = 0; y < 128; y++) for (let x = 0; x < 64; x++) { const t = 1 - y / 127, w = w0 + t * (.96 - w0), q = Math.abs(x - 31.5) / 32, a = Math.max(0, 1 - (q / w) ** 2) ** 1.5 * Math.min(1, t * 9) * (1 - t) ** 1.6, o = (y * 64 + x) * 4; d.data[o] = d.data[o + 1] = d.data[o + 2] = 255 * a; d.data[o + 3] = 255; }
    g.putImageData(d, 0, 0); const t = new THREE.CanvasTexture(c), geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, -.5).rotateY(Math.PI);
    const h = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ map: t, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, color }), Math.max(1, n)); h.count = n; h.frustumCulled = false; h.renderOrder = 2; h.name = name; scene.add(h); return h;
  };
  const pool = glowOf('headlights', new THREE.Color(.30, .25, .17), .16), tail = glowOf('taillights', new THREE.Color(.42, .022, .012), .6);
  const M = new THREE.Matrix4(), S = new THREE.Vector3();

  // 길가에 세워 둔 오토바이: 노점·상과 겹치지 않는 자리에 3~5대씩
  const parked = []; if (FEAT.motorbikes) {
    const st = city.stalls || { spots: [], tables: [] }, free = (x, z) => !st.spots.some(o => Math.hypot(o.x - x, o.z - z) < 1.9) && !st.tables.some(o => Math.hypot(o.x - x, o.z - z) < 1.5) && !(city.core?.ends || []).some(e => Math.hypot(e.x - x, e.z - z) < 25) && !city.core?.solid?.(x, z, .8);
    const K = ['#8a1814', '#1a2f5c', '#141518', '#9a9d9f', '#17181c', '#8c2a1a', '#2a4a3a', '#b8b4a8'];
    for (const l of city.lines) { if (!l.core) continue; const wide = l.w > 9;
      for (const e of wide ? [-1, 1] : [1]) for (let q = 5 + r() * 5; q < l.len - 5; q += .9) {
        const [s, v] = l.at(q), d = e * (s.w / 2 - (wide ? .75 : .45)), at = u => [s.x1 + s.dx * u - s.dz * d, s.z1 + s.dz * u + s.dx * d], num = 3 + Math.floor(r() * 3), lean = .25 + r() * .2;
        const row = Array.from({ length: num }, (_, i) => at(v + i * .68)); if (v + num * .68 > s.len || !row.every(([x, z]) => free(x, z) && !city.onOtherRoad?.(s, x, z, 2.5))) continue;
        row.forEach(([x, z], i) => { const base = Math.atan2(-s.dz * e, s.dx * e), a = base + Math.PI + (wide ? lean : lean + .65) + (r() - .5) * .12; if (r() < .08) return; parked.push({ x, z, heading: a, k: pick(r, K) }); });
        const [mx, mz] = at(v + (num - 1) * .34); city.core?.boxes.push({ x: mx, z: mz, dx: s.dx, dz: s.dz, a: num * .34 + .1, b: wide ? .7 : .55, h: 1.1 }); q += num * .68 + (Q.tier === 'phone' ? 26 : 12) + r() * 14; } }
  }
  const bikes = parked.length ? parkedMotos(scene, parked, Q.lodNear * .8, Math.min(70, Q.detail)) : { update() {} };

  // 그릴 때의 카메라를 기억: 정밀도 선택과 "화면 밖" 판정에 사용
  const eye = new THREE.Vector3(1e9, 0, 0), fwd = new THREE.Vector3(); pool.onBeforeRender = (R, _, cam) => { if (!cam.isPerspectiveCamera) return; eye.setFromMatrixPosition(cam.matrixWorld); fwd.set(0, 0, -1).transformDirection(cam.matrixWorld); };
  const hidden = (x, z) => { if (eye.x > 1e8) return false; const dx = x - eye.x, dz = z - eye.z, d = Math.hypot(dx, dz) || 1, f = Math.hypot(fwd.x, fwd.z) || 1; return d > 22 && (dx * fwd.x + dz * fwd.z) / (d * f) < .1; };
  const loading = load(pack, cars);

  let px = 0, pz = 0, idle = 0, pace = 0, time = 0, next = 0;
  const FAR = 92, apart = (o, d) => Math.min(Math.abs(o.lane - d), Math.abs((o.base ?? o.lane) - d)),   // 옮겨 가는 중인 차는 가려는 줄도 차지한 것으로 봄
    near = (c, u, lane) => cars.every(o => o === c || apart(o, lane) > o.wide + c.wide || Math.abs(ahead(o, u)) > o.long + c.long + 2.4);
  // 안 보이는 차를 옮길 자리: 앞쪽 먼 곳이 먼저, 없으면 보이지 않는 뒤쪽
  const move = (c, player) => {
    let seat = 0, sd = 1e9; for (let u = 0; u < path.L; u += 8) { const p = path.pos(u), d = Math.hypot(p[0] - player.x, p[1] - player.z); if (d < sd) { sd = d; seat = u; } }   // 내 자리
    let to = null, best = -1; const lane = c.bike ? pick(r, GAPS) : LANE[1 + Math.floor(r() * LN)];
    for (let k = 0; k < 14; k++) { const u = FROM + c.long + r() * (TO - FROM - c.long * 2), p = path.pos(u), d = Math.hypot(p[0] - eye.x, p[1] - eye.z), out = hidden(p[0], p[1]); if (!out && d < FAR || Math.hypot(p[0] - player.x, p[1] - player.z) < 16 || boxes.some(b => u + c.long > b[0] && u - c.long < b[1]) || !near(c, u, lane)) continue; const q = out ? (pace < 4 && u < seat ? 240 : 60) - Math.abs(d - 40) * .3 : 200 - d;   // 내가 느리면 뒤에서 이어 들어와 앞길이 비지 않게 함
      if (q > best) { best = q; to = u; } }
    if (to === null) return; c.u = to; c.lane = c.base = lane + (c.bike ? 0 : (r() - .5) * .25); c.set = false; c.v = 1; c.off = 0; if (c.car) dress(c, cars.filter(o => o !== c && o.car && Math.abs(ahead(o, to)) < 13).map(o => o.car.id));
  };
  return { cars, path, pack, models, parked, loading, update(dt, player) {
    if (dt > 0) { idle = Math.hypot(player.x - px, player.z - pz) < .5 * dt ? idle + dt : 0; pace += (Math.hypot(player.x - px, player.z - pz) / dt - pace) * Math.min(1, dt); px = player.x; pz = player.z; time += dt; }
    if (eye.x < 1e8 && dt > 0 && cars.length) { const c = cars[next = (next + 1) % cars.length], P = c.m.position, d = Math.hypot(P.x - eye.x, P.z - eye.z), out = hidden(P.x, P.z); c.off = out ? (c.off || 0) + dt * cars.length : 0;   // 한 frame에 한 대씩 살핌
      if (!loop && c.u > TO - c.long - 3 ? out || d > FAR : out && (d > 48 && c.off > 1.5 || c.v < .1 && c.off > 7)) move(c, player); }
    cars.forEach((c, i) => {
      const P = c.m.position, [cx, cz, fx, fz] = path.pos(c.u), front = c.u + c.long; let gap = loop ? 99 : TO - front;
      for (const o of cars) if (o !== c && ahead(o, c.u) > 0 && Math.min(apart(o, c.lane), Math.abs(o.lane - c.base)) < o.wide + c.wide + .05) gap = Math.min(gap, ahead(o, c.u) - o.long - c.long);
      for (const [a, b] of boxes) if (!c.bike && front <= a + .6 && front > a - 12 && cars.some(o => o !== c && o.u > c.u && Math.abs(o.lane - c.lane) < 1.6 && o.v < 1.3 && o.u - o.long < b + c.long * 2 + 1.5)) gap = Math.min(gap, a - front + 1.4);
      const dx = player.x - cx, dz = player.z - cz, f = dx * fx + dz * fz, lat = dz * fx - dx * fz, side = Math.abs(lat - c.lane);
      let dodge = 0; if (HUG) c.base = f > -6 && f < 24 && side > .9 && side < 2.6 ? HUG : 0;
      if (f > 0 && f < 30 && side < c.wide + ME[1]) {
        const room = f - ME[0] - c.long; if (Math.abs(c.base - lat) > c.wide + ME[1] && f < 13) dodge = room > .25 ? 1 : -1;   // 옮길 줄을 정한 차: 비스듬히 빠져나가고, 너무 붙었으면 조금 물러남
        gap = Math.min(gap, dodge > 0 ? 3 : room - (idle > 0 ? 1.2 : 0));
        c.wait = (idle > 2.5 && f < 11 || pace < 1.2 && f < 7) && c.v < .5 ? (c.wait || 0) + dt : Math.max(0, (c.wait || 0) - dt);   // 서 있는 툭툭 뒤에서 기다리다 빈 옆줄로 옮김
        if (c.wait > 1.2) { const L = (HUG ? [] : c.bike ? GAPS : LANE.slice(1)).filter(d => Math.abs(d - lat) > c.wide + ME[1] + .05 && Math.abs(d - c.lane) < 6 && near(c, c.u + 2, d) && near(c, c.u - 1, d)).sort((a, b) => Math.abs(a - c.lane) - Math.abs(b - c.lane)); if (L.length) { c.base = L[0]; c.wait = 0; } }
        if (loop && c.wait > 2.5 && room < 2.9) dodge = -1; }   // 마주 막히면 뒤로 물러나 자리를 내줌

      const curve = loop ? Math.min(c.u % (path.half + path.bend) - path.half, 0) : 0, sway = loop ? Math.sqrt(4.8 - 2.4 * curve) : c.bike ? c.max : Math.max(0, .4 + 3.6 * (.5 + .62 * Math.sin(time * .16 - c.u * .035 + c.base) + .16 * Math.sin(time * .5 + c.calm))), want = Math.max(0, Math.min(c.max, sway, (gap - 1.8) * .8));   // 앞에서부터 차례로 풀렸다 밀림
      const dv = Math.max(-7 * dt, Math.min((c.bike ? 2.6 : 1.5) * dt, want - c.v)); c.v += dv; let ds = c.v * dt; if (dodge < 0 && c.v < .05 && cars.every(o => o === c || ahead(o, c.u) > 0 || Math.abs(o.lane - c.lane) > o.wide + c.wide || -ahead(o, c.u) > o.long + c.long + .5)) ds = (loop ? -1.3 : -.8) * dt; c.u = loop ? (c.u + ds + path.L) % path.L : Math.min(path.L - 8, c.u + ds);
      const dl = Math.max(-ds * (dodge ? .9 : .5), Math.min(ds * (dodge ? .9 : .5), c.base - c.lane)) * (ds > 0 ? 1 : 0); c.lane += dl;
      const [x, z, a, b] = path.pos(c.u); P.set(x - b * c.lane, .06, z + a * c.lane);
      const to = Math.atan2(a, b) - (ds > .003 ? Math.atan(dl / ds) * .8 : 0), was = c.m.rotation.y; c.m.rotation.y = c.set ? was + Math.atan2(Math.sin(to - was), Math.cos(to - was)) * Math.min(1, dt * 5) : to;
      const dh = c.set ? Math.atan2(Math.sin(c.m.rotation.y - was), Math.cos(c.m.rotation.y - was)) : 0; c.set = true;
      const st = ds > .003 ? Math.max(-.6, Math.min(.6, Math.atan(2.5 * dh / ds))) : c.steer; c.steer += (st - c.steer) * Math.min(1, dt * 7);
      if (c.bike) c.m.rotation.z = -Math.max(-.3, Math.min(.3, c.v * (dt > 0 ? dh / dt : 0) * .12));             // 오토바이는 안쪽으로 기욺
      if (c.tuk) driveTuk(c.tuk, ds, c.steer, dt);
      const on = dv < -.8 * dt || c.v < .5 ? 1 : 0; c.stop = (c.stop || 0) + (on - (c.stop || 0)) * Math.min(1, dt * 8);
      if (c.car) { const v = c.car; v.spin += ds / (pack.sets[v.id].R || .31); v.steer = c.steer; v.brake = c.stop; }
      const nose = c.bike ? .6 : c.tuk ? 1.3 : 2.1, wide = c.bike ? 2.2 : c.tuk ? 2.6 : 4, back = c.bike ? .8 : c.tuk ? 1.5 : c.long - .1, sn = Math.sin(c.m.rotation.y), cs = Math.cos(c.m.rotation.y);
      M.makeRotationY(c.m.rotation.y).setPosition(P.x + sn * nose, .088, P.z + cs * nose).scale(S.set(wide, 1, c.bike ? 6 : 9)); pool.setMatrixAt(i, M);
      const k = .55 + .45 * c.stop; M.makeRotationY(c.m.rotation.y + Math.PI).setPosition(P.x - sn * back, .09, P.z - cs * back).scale(S.set((c.bike ? 1.2 : 2.7) * k, 1, (c.bike ? 2.6 : 5.4) * k)); tail.setMatrixAt(i, M);
    });
    pool.instanceMatrix.needsUpdate = tail.instanceMatrix.needsUpdate = true; const E = eye.x > 1e8 ? player : eye; pack.update(models, E); bikes.update(E);
  } };
}
