// 중심 구간(야오와랏 250m + 옆길 첫머리): 자료 읽기, 달릴 수 있는 범위, 길 끝 시설, 되돌려 세우기
import * as THREE from 'three';
import { Batch, Frame, rng, pick, col } from './util.js';
import { Q } from './quality.js';
import { region as RG, FONT, F as FEAT, streetKey } from './region.js';

const TH = FONT.main, ZH = FONT.gate || FONT.brush;

// core 항목: streets(중심선), ends(길 끝 {x,z,dx,dz = 바깥 방향,kind,street}), start, fences
export function makeCore(c) {
  // region.json의 ends = [출발하는 끝, 반대쪽 끝, 옆길…]이 있으면 길 끝 종류를 바꿈
  if (RG.ends) { const m = c.streets.find(s => s.main), l = c.ends.filter(e => e.street === (m.key || m.name)).sort((a, b) => !!b.start - !!a.start), o = [...l, ...c.ends.filter(e => !l.includes(e))]; c = { ...c, ends: o.map((e, i) => ({ ...e, kind: RG.ends[i] || e.kind })) }; }
  const axis = [];                                       // 달릴 수 있는 중심선 조각
  for (const s of c.streets) for (let i = 1; i < s.pts.length; i++) { const [a, b] = [s.pts[i - 1], s.pts[i]], len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (len > .05) axis.push({ x1: a[0], z1: a[1], len, dx: (b[0] - a[0]) / len, dz: (b[1] - a[1]) / len, main: s.main, street: s.key || s.name }); }
  const far = (s, x, z) => { const t = Math.max(0, Math.min(s.len, (x - s.x1) * s.dx + (z - s.z1) * s.dz)); return Math.hypot(x - s.x1 - s.dx * t, z - s.z1 - s.dz * t); };
  const dist = (x, z) => { let d = 1e9; for (const s of axis) d = Math.min(d, far(s, x, z)); return d; };
  const core = { ...c, axis, dist, boxes: [], has: (x, z, pad = 0) => dist(x, z) < pad + 8 };

  // 도로 구간을 길 끝에서 둘로 나누고, 안쪽에 core = true
  core.split = segs => {
    const out = [];
    for (const s of segs) {
      const cuts = c.ends.map(e => [(e.x - s.x1) * s.dx + (e.z - s.z1) * s.dz, Math.abs(-(e.x - s.x1) * s.dz + (e.z - s.z1) * s.dx)]).filter(([u, d]) => d < .3 && u > .5 && u < s.len - .5).map(a => a[0]).sort((a, b) => a - b);
      let a = 0; for (const b of [...cuts, s.len]) { out.push({ ...s, x1: s.x1 + s.dx * a, z1: s.z1 + s.dz * a, x2: s.x1 + s.dx * b, z2: s.z1 + s.dz * b, len: b - a }); a = b; }
    }
    for (const s of out) {
      const on = f => axis.some(a => a.street === streetKey(s.road) && far(a, s.x1 + s.dx * s.len * f, s.z1 + s.dz * s.len * f) < .4);
      s.core = on(.5) && on(.1) && on(.9); s.gap = dist((s.x1 + s.x2) / 2, (s.z1 + s.z2) / 2);
    }
    return out;
  };
  // 시설물 충돌: 툭툭·카메라가 함께 씀
  core.solid = (x, z, pad = 0, tall = 0) => core.boxes.some(b => { if (b.h < tall) return false; const u = (x - b.x) * b.dx + (z - b.z) * b.dz, v = -(x - b.x) * b.dz + (z - b.z) * b.dx; return Math.abs(u) < b.a + pad && Math.abs(v) < b.b + pad; });
  // 길 끝에 다가가며 바깥을 보고 있으면 { turn: 회전 속도(rad/s), top: 속도 제한 } 을 돌려줌. 넓은 쪽으로 부드럽게 U턴
  let side = 0, held = null;
  // 달릴 수 있는 범위: 길 폭 + 보도 + 0.5m, 길 끝 시설 안쪽. 건물 사이 좁은 틈으로 빠져나가지 못하게 함 (폭은 buildEnds가 채움)
  core.within = (x, z) => axis.some(a => far(a, x, z) < (a.hw ?? 6) + (a.sw ?? 1) + .5) && !c.ends.some(e => { const u = (x - e.x) * e.dx + (z - e.z) * e.dz; return u > .2 && u < 14 && Math.abs(-(x - e.x) * e.dz + (z - e.z) * e.dx) < 14; });
  core.edge = (x, z) => axis.reduce((m, a) => Math.min(m, far(a, x, z) - (a.hw ?? 6)), 1e9);   // 차도 가장자리에서 바깥으로 나간 거리(안쪽은 음수)
  core.guide = (x, z, heading, forward) => {
    const fx = Math.sin(heading), fz = Math.cos(heading);
    for (const e of c.ends) {
      const u = (x - e.x) * e.dx + (z - e.z) * e.dz, v = -(x - e.x) * e.dz + (z - e.z) * e.dx, half = (e.w || 7) / 2, reach = half > 6 ? 13 : 10.5;
      if (u < -reach - (held === e ? 7 : 0) || u > 1 || Math.abs(v) > half + 4) continue;
      const out = fx * e.dx + fz * e.dz; if (!forward || out < (held === e ? -.9985 : .1)) { if (held === e) held = null; continue; }   // 한번 돌기 시작하면 길과 나란해질 때까지
      if (held !== e) { held = e; const drift = -fx * e.dz + fz * e.dx; side = Math.abs(drift) > .35 ? -Math.sign(drift) * (Math.abs(v) > half * .4 && Math.sign(v) !== Math.sign(drift) ? -1 : 1) : v > 0 ? 1 : -1; }
      const k = Math.max(out < .3 ? 1 : 0, Math.min(1, (u + reach) / 3.5)), left = Math.acos(Math.max(-1, Math.min(1, -out)));
      const tight = half < 5; return { turn: side * (tight ? 2.1 : 1.6) * k * Math.min(1, .1 + left * 1.6), top: 6.5 - (tight ? 4.5 : 3.2) * k, end: e };
    }
    held = null; return null;
  };
  return core;
}

// ── 길 끝 시설과 골목 입구 막음 ──
export function buildEnds(scene, city, core, blocked) {
  const r = rng(611), plain = new Batch(), glow = new Batch(), flash = new Batch(), sign = new Batch();
  const K = { orange: col('#d8521a'), white: col('#d8d6cc'), red: col('#a81a12'), gold: col('#c8962e'), steel: col('#74777a'), dark: col('#1e2022'), wood: col('#6a4a2c'), green: col('#1f5a3c'), crate: ['#b0402c', '#2f5f8a', '#3c7a4a', '#c09a34'].map(c => col(c)), conc: col('#9a958a') };
  // 안내판 그림 1024×512: 0 문루 현판, 1 통제 안내, 2 회전 안내, 3 빨강·하양 줄무늬
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 512; const g = cv.getContext('2d'); g.textAlign = 'center'; g.textBaseline = 'middle';
  const GC = RG.gate.colors; g.fillStyle = GC[0]; g.fillRect(0, 0, 1024, 256); g.strokeStyle = GC[1]; g.lineWidth = 12; g.strokeRect(14, 14, 996, 228); g.fillStyle = GC[2]; g.font = `900 122px ${ZH}`; g.fillText(RG.gate.title, 512, 92, 900); g.font = `700 62px ${TH}`; g.fillText(RG.gate.sub || '', 512, 196, 900);
  g.fillStyle = '#f0c020'; g.fillRect(0, 256, 512, 180); g.strokeStyle = '#161616'; g.lineWidth = 9; g.strokeRect(10, 266, 492, 160); g.fillStyle = '#161616'; g.font = `700 58px ${TH}`; g.fillText(RG.closed[0], 256, 318, 460); g.font = `700 38px ${TH}`; g.fillText(RG.closed[1] || '', 256, 390, 460);
  g.fillStyle = '#1450a0'; g.fillRect(512, 256, 256, 180); g.strokeStyle = '#fff'; g.lineWidth = 6; g.strokeRect(520, 264, 240, 164); g.lineWidth = 20; g.beginPath(); g.moveTo(678, 408); g.lineTo(678, 340); g.arc(640, 340, 38, 0, Math.PI, true); g.lineTo(602, 372); g.stroke(); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(602, 412); g.lineTo(574, 366); g.lineTo(630, 366); g.fill();
  for (let i = -2; i < 18; i++) { g.fillStyle = i % 2 ? '#d8d6cc' : '#c0241a'; g.beginPath(); g.moveTo(i * 64, 512); g.lineTo(i * 64 + 64, 512); g.lineTo(i * 64 + 128, 440); g.lineTo(i * 64 + 64, 440); g.fill(); }
  const uv = (x, y, w, h) => { const a = (x + 2) / 1024, b = (x + w - 2) / 1024, c = 1 - (y + h - 2) / 512, d = 1 - (y + 2) / 512; return [a, c, b, c, b, d, a, d]; }, UV = [uv(0, 0, 1024, 256), uv(0, 256, 512, 180), uv(512, 256, 256, 180), uv(0, 440, 1024, 72)];
  const both = (F, a, z, y0, y1, d, i, k = [1, 1, 1]) => { sign.face(F, a, z, y0, y1, d + .02, k, UV[i]); sign.quad(F.p(z, y0, d - .02), F.p(a, y0, d - .02), F.p(a, y1, d - .02), F.p(z, y1, d - .02), k, UV[i]); };
  const cyl = (n => (a, b, y, x, z, h, k, B = plain) => B.at(new THREE.CylinderGeometry(b, a, h, n), k, x, y + h / 2, z))(10);
  const box = (F, u, d, a, b, h) => { const p = F.p(u, 0, d); core.boxes.push({ x: p[0], z: p[2], dx: F.nx, dz: F.nz, a: b, b: a, h }); };
  const cone = (x, z) => { cyl(.17, .03, .06, x, z, .62, K.orange); cyl(.115, .075, .3, x, z, .15, K.white); plain.box(new Frame(x, z, 1, 0), -.2, .2, .02, .07, -.2, .2, K.dark); };
  const lamp = (x, y, z) => flash.at(new THREE.SphereGeometry(.075, 8, 6), col('#ffa018', 5), x, y, z);
  // 물 채운 플라스틱 방벽 (길이 1.5m)
  const jersey = (F, u, d, k) => { const f = [[0, .28], [.12, .28], [.42, .13], [.86, .1]]; for (let i = 0; i < 3; i++) { const [y0, a] = f[i], [y1, b] = f[i + 1]; for (const s of [1, -1]) plain.quad(...(s > 0 ? [F.p(u - .74, y0, d + a), F.p(u + .74, y0, d + a), F.p(u + .74, y1, d + b), F.p(u - .74, y1, d + b)] : [F.p(u + .74, y0, d - a), F.p(u - .74, y0, d - a), F.p(u - .74, y1, d - b), F.p(u + .74, y1, d - b)]), k); for (const s of [1, -1]) plain.quad(...(s > 0 ? [F.p(u + .74, y0, d + a), F.p(u + .74, y0, d - a), F.p(u + .74, y1, d - b), F.p(u + .74, y1, d + b)] : [F.p(u - .74, y0, d - a), F.p(u - .74, y0, d + a), F.p(u - .74, y1, d + b), F.p(u - .74, y1, d - b)]), k); } plain.quad(F.p(u - .74, .86, d + .1), F.p(u + .74, .86, d + .1), F.p(u + .74, .86, d - .1), F.p(u - .74, .86, d - .1), k); for (const s of [-.45, .45]) for (const e of [1, -1]) plain.box(F, u + s - .16, u + s + .16, .3, .37, d + (e > 0 ? .1 : -.24), d + (e > 0 ? .24 : -.1), K.dark); };
  const fence = (F, u, d, w = 2) => { for (const s of [-w / 2, w / 2]) { plain.bar(F.p(u + s, .04, d - .3), F.p(u + s, 1.1, d), .025, K.steel); plain.bar(F.p(u + s, .04, d + .3), F.p(u + s, 1.1, d), .025, K.steel); } both(F, u - w / 2, u + w / 2, .82, 1.08, d, 3); both(F, u - w / 2, u + w / 2, .42, .6, d, 3); lamp(...F.p(u, 1.17, d)); };
  const crates = (F, u, d, n) => { for (let i = 0; i < n; i++) { const w = .55, x = u + (i % 3) * .62, y = Math.floor(i / 3) * .32 + .02, k = pick(r, K.crate); plain.box(F, x - w / 2, x + w / 2, y, y + .3, d - .2, d + .2, k); plain.box(F, x - w / 2 + .04, x + w / 2 - .04, y + .3, y + .305, d - .16, d + .16, K.dark); } };
  const tent = (F, u, d, k) => {                         // 접이식 천막과 좌판
    for (const a of [-1.4, 1.4]) for (const b of [-1.2, 1.2]) plain.bar(F.p(u + a, 0, d + b), F.p(u + a, 2.3, d + b), .03, K.steel);
    const t = F.p(u, 3.05, d), c = [[-1.55, -1.35], [1.55, -1.35], [1.55, 1.35], [-1.55, 1.35]].map(([a, b]) => F.p(u + a, 2.3, d + b)); for (let i = 0; i < 4; i++) { const a = c[i], b = c[(i + 1) % 4]; plain.quad(b, a, t, t, k); plain.quad(a, b, t, t, k.map(v => v * .5)); const lo = p => [p[0], 2.08, p[2]]; plain.quad(lo(b), lo(a), a, b, k.map(v => v * .8)); plain.quad(lo(a), lo(b), b, a, k.map(v => v * .5)); }
    plain.box(F, u - 1.2, u + 1.2, .7, .78, d - .9, d - .2, K.wood); plain.box(F, u - 1.2, u + 1.2, .1, .7, d - .85, d - .8, K.red); crates(F, u - .8, d - .55, 0); for (let i = 0; i < 5; i++) plain.box(F, u - 1.05 + i * .45, u - .7 + i * .45, .78, .9 + r() * .12, d - .8, d - .35, pick(r, K.crate));
    const p = F.p(u, 2.15, d - .5); glow.at(new THREE.SphereGeometry(.07, 8, 6), col('#ffd59a', 5), ...p); city.lamps.push([p[0], p[1], p[2], 0xffc070, 22]);
  };
  const lantern = (x, y, z) => { glow.at(new THREE.SphereGeometry(.24, 12, 8).scale(1, .82, 1), col('#ff3a1c', 1.15), x, y, z); plain.at(new THREE.CylinderGeometry(.1, .1, .05, 8), K.gold, x, y + .2, z); plain.at(new THREE.CylinderGeometry(.1, .1, .05, 8), K.gold, x, y - .2, z); plain.at(new THREE.CylinderGeometry(.03, .05, .26, 6), K.gold, x, y - .36, z); };

  for (const a of core.axis) { const s = city.segs.find(s => s.core && streetKey(s.road) === a.street); if (s) { a.hw = s.w / 2; a.sw = s.sw; } }
  for (const e of core.ends) {
    const s = city.segs.filter(s => s.core && streetKey(s.road) === e.street).sort((a, b) => Math.min(Math.hypot(a.x1 - e.x, a.z1 - e.z), Math.hypot(a.x2 - e.x, a.z2 - e.z)) - Math.min(Math.hypot(b.x1 - e.x, b.z1 - e.z), Math.hypot(b.x2 - e.x, b.z2 - e.z)))[0]; if (!s) continue;
    e.w = s.w; e.sw = s.sw; const half = s.w / 2 + s.sw, F = new Frame(e.x, e.z, e.dz, -e.dx);   // u = 길을 가로지르는 방향, d(+) = 바깥
    let W = half; for (const t of [-1, 1]) while (W < half + 4 && !blocked(...(p => [p[0], p[2]])(F.p(t * W, 0, 0)))) W += .25;   // 건물 벽까지 막음
    box(F, 0, .15, W, .45, 1);
    const pair = F.p(-half + 1.2, 0, -.6), pole = F.p(half - .8, 0, -.5);
    if (e.kind === 'gate') {
      for (let u = -s.w / 2 + 1.7, i = 0; u < s.w / 2 - 1.2; u += 1.52, i++) jersey(F, u, i % 2 ? .12 : 0, i % 2 ? K.white : K.orange);
      for (const t of [-1, 1]) {                         // 붉은 기둥
        const p = F.p(t * (s.w / 2 + .35), 0, .6); cyl(.62, .56, 0, p[0], p[2], .7, K.conc); cyl(.42, .4, .7, p[0], p[2], 6.1, K.red); for (const y of [.75, 6.3]) cyl(.47, .47, y, p[0], p[2], .22, K.gold); core.boxes.push({ x: p[0], z: p[2], dx: 1, dz: 0, a: .6, b: .6, h: 9 });
        for (let u = s.w / 2 + 1.4; u < W; u += 1.52) jersey(F, t * u, .3, K.orange);
      }
      const h = s.w / 2 + 1.5; plain.box(F, -h, h, 5.6, 5.95, .4, .8, K.gold); plain.box(F, -h + .3, h - .3, 5.95, 7.9, .45, .75, K.red); both(F, -4.4, 4.4, 5.98, 7.86, .6, 0, [1.5, 1.4, 1.3]); { const y = [5.98, 7.86]; for (const [d, q] of [[.42, -1], [.78, 1]]) { const P = q > 0 ? [F.p(-4.4, y[0], d), F.p(4.4, y[0], d), F.p(4.4, y[1], d), F.p(-4.4, y[1], d)] : [F.p(4.4, y[0], d), F.p(-4.4, y[0], d), F.p(-4.4, y[1], d), F.p(4.4, y[1], d)]; sign.quad(...P, [1.5, 1.4, 1.3], UV[0]); } }
      const n = 24; for (let i = 0; i < n; i++) {       // 끝이 들린 기와지붕
        const Y = u => 8 + .9 * Math.pow(Math.abs(u) / h, 4), a = -h - .5 + (2 * h + 1) * i / n, b = -h - .5 + (2 * h + 1) * (i + 1) / n; for (const t of [1, -1]) { const q = [F.p(a, Y(a), .6 + t * 1.3), F.p(b, Y(b), .6 + t * 1.3), F.p(b, Y(b) + .85, .6), F.p(a, Y(a) + .85, .6)]; plain.quad(...(t > 0 ? q : [q[1], q[0], q[3], q[2]]), K.green.map(v => v * (i % 2 ? 1 : .8))); plain.quad(...(t > 0 ? [q[1], q[0], q[3], q[2]] : q), K.red.map(v => v * .5)); plain.bar(q[0], q[1], .05, K.gold); } plain.bar(F.p(a, Y(a) + .9, .6), F.p(b, Y(b) + .9, .6), .09, K.gold); }
      for (let u = -h + 1.4; u <= h - 1.3; u += (2 * h - 2.8) / 8) lantern(...F.p(u, 5.1, .6));
      const p = F.p(0, 5, -1.2); city.lamps.push([p[0], p[1], p[2], 0xff9a60, 60]); for (const u of [-4.6, 4.6]) tent(F, u, 5.5, pick(r, K.crate));
    } else if (e.kind === 'arch') {                      // 철제 기둥에 간판을 건 아치 (어느 지역에나 쓰는 기본 문)
      for (let u = -s.w / 2 + .8, i = 0; u < s.w / 2; u += 1.52, i++) jersey(F, u, i % 2 ? .12 : 0, i % 2 ? K.white : K.orange);
      const h = s.w / 2 + .35, b = Math.min(4.4, h - .2), y = 5.2, A = col(RG.gate.colors[0]);
      for (const t of [-1, 1]) { const p = F.p(t * h, 0, .6); cyl(.3, .26, 0, p[0], p[2], .5, K.conc); for (const o of [-.13, .13]) plain.box(F, t * h + o - .05, t * h + o + .05, .5, y + 1.9, .5, .7, K.steel); for (let v = .8; v < y + 1.6; v += .7) plain.bar(F.p(t * h - .13, v, .6), F.p(t * h + .13, v + .35, .6), .025, K.steel); core.boxes.push({ x: p[0], z: p[2], dx: 1, dz: 0, a: .4, b: .4, h: 9 }); }
      for (const v of [y + 1.95, y - .1]) plain.box(F, -h - .2, h + .2, v, v + .12, .5, .7, K.steel); plain.box(F, -b - .1, b + .1, y, y + b / 2 + .06, .52, .68, A); both(F, -b, b, y + .03, y + .03 + b / 2, .72, 0, [1.3, 1.25, 1.2]); { const q = [y + .03, y + .03 + b / 2]; sign.quad(F.p(b, q[0], .5), F.p(-b, q[0], .5), F.p(-b, q[1], .5), F.p(b, q[1], .5), [1.3, 1.25, 1.2], UV[0]); }
      const p = F.p(0, 5, -1.2); city.lamps.push([p[0], p[1], p[2], 0xffd8a8, 46]);
    } else if (e.kind === 'market') {
      const n = Math.max(2, Math.round(2 * W / 2.3)); for (let i = 0; i < n; i++) fence(F, -W + (i + .5) * 2 * W / n, 0, 2 * W / n - .25);
      tent(F, -half + 1.9, 2.6, K.crate[0]); tent(F, half - 1.6, 5.8, K.crate[1]); crates(F, half - 2.2, 1.2, 7);
    } else {
      const n = Math.max(2, Math.floor(s.w / 1.52)), skip = e.kind === 'bus'; if (!skip) for (let i = 0; i < n; i++) jersey(F, (i - (n - 1) / 2) * 1.52, i % 2 ? .1 : -.05, i % 2 ? K.white : K.orange);
      for (const t of [-1, 1]) if (W - s.w / 2 > .8) fence(F, t * (s.w / 2 + (W - s.w / 2) / 2), .1, W - s.w / 2 - .2);
      if (skip) { for (let i = 0, m = Math.round(s.w / 2.4); i < m; i++) fence(F, (i - (m - 1) / 2) * 2.4, -.3, 2.1); for (let u = -s.w / 2 + .5; u < s.w / 2; u += 1.9) { const p = F.p(u, 0, -1.7); cone(p[0], p[2]); } e.bus = { x: F.p(0, 0, 3.4)[0], z: F.p(0, 0, 3.4)[2], heading: Math.atan2(F.rx, F.rz) + .1 }; box(F, 0, 3.4, 6.2, 1.5, 3); }
    }
    { // 통제 안내판과 회전 표지
      plain.bar([pair[0], 0, pair[2]], [pair[0], 2.3, pair[2]], .035, K.steel); const A = new Frame(pair[0], pair[2], -F.rx, -F.rz); both(A, -.8, .8, 1.7, 2.3, 0, 1, [.8, .8, .8]);
      plain.bar([pole[0], 0, pole[2]], [pole[0], 2.7, pole[2]], .035, K.steel); const B = new Frame(pole[0], pole[2], -F.rx, -F.rz); both(B, -.42, .42, 2.05, 2.65, 0, 2, [.9, .9, .9]);
      for (const [u, d] of [[-half * .75, -1.5], [half * .75, -1.6]]) { const p = F.p(u, 0, d); cone(p[0], p[2]); }
    }
  }

  // 골목·건물 틈: 툭툭이 못 들어가는 곳마다 볼라드·화분·상자를 둠 (사람은 지나감)
  core.mouths = [];
  for (const s of city.segs) if (s.core) for (const e of [-1, 1]) {
    const F = new Frame(s.x1, s.z1, s.dx * e, s.dz * e), off = s.w / 2 + s.sw, U = u => u * e; let a = null;
    const open = u => { const n = F.p(U(u), 0, off + .7), m = F.p(U(u), 0, off + 5); return !blocked(n[0], n[2]) && !blocked(m[0], m[2]) && !city.segs.some(q => q.core && q.road !== s.road && Math.hypot(...(p => [p[0] - q.x1 - q.dx * Math.max(0, Math.min(q.len, (p[0] - q.x1) * q.dx + (p[2] - q.z1) * q.dz)), p[2] - q.z1 - q.dz * Math.max(0, Math.min(q.len, (p[0] - q.x1) * q.dx + (p[2] - q.z1) * q.dz))])(n)) < q.w / 2 + q.sw); };
    for (let u = 0; u <= s.len + .01; u += .4) {
      const f = open(Math.min(u, s.len)); if (f && a === null) a = u; if (a === null || f && u + .4 <= s.len + .01) continue;
      const z = f ? s.len : u, w = z - a, m = U((a + z) / 2); a = null; if (w < .5) continue;
      box(F, m, off + .7, w / 2 + .3, .3, 1); const q = F.p(m, 0, off + .7); core.mouths.push({ x: q[0], z: q[2], dx: F.nx, dz: F.nz, w });
      const n = Math.max(1, Math.ceil(w / 1.35) - 1); for (let i = 1; i <= n; i++) { const p = F.p(m - w / 2 + w * i / (n + 1), 0, off + .7); if (i % 3 === 2) { cyl(.24, .32, .1, p[0], p[2], .5, col('#8a4c30')); plain.at(new THREE.IcosahedronGeometry(.42, 1), col('#1f4a26'), p[0], .95, p[2]); } else { cyl(.06, .06, .1, p[0], p[2], .85, col('#8f8f88')); cyl(.066, .066, .68, p[0], p[2], .12, K.gold); } }
    }
  }
  // 지도에 건물이 없는 큰 빈터: 공사장 가림막
  for (const [x1, z1, x2, z2] of core.fences) { const l = Math.hypot(x2 - x1, z2 - z1), F = new Frame(x1, z1, (x2 - x1) / l, (z2 - z1) / l); for (let u = 0; u < l; u += .6) { const k = (Math.floor(u / 6) % 2 ? K.green : K.white).map(v => v * (.72 + (u / .6 % 2) * .12)), b = Math.min(l, u + .6); plain.face(F, u, b, 0, 2.8, 0, k); plain.quad(F.p(b, 0, -.03), F.p(u, 0, -.03), F.p(u, 2.8, -.03), F.p(b, 2.8, -.03), k); } }

  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Q.anisotropy;
  const add = (b, m, n, cast) => { const o = new THREE.Mesh(b.build(), m); o.name = n; o.castShadow = o.receiveShadow = !!cast; scene.add(o); return o; };
  add(plain, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .6 }), 'ends', true);
  add(glow, new THREE.MeshBasicMaterial({ vertexColors: true }), 'endsGlow'); add(sign, new THREE.MeshStandardMaterial({ map: t, vertexColors: true, roughness: .5, emissiveMap: t, emissive: 0x3a3a3a }), 'endsSign', true);
  const f = add(flash, new THREE.MeshBasicMaterial({ vertexColors: true }), 'endsFlash');
  core.update = time => { f.visible = time % 1.1 < .55; };
  return core;
}

// 동쪽 끝에 세워 둔 버스 (CC BY 모델). 화면이 열린 뒤 받아서 재질별로 합침. 휴대전화는 자리만 비워 둠
export async function parkBus(scene, core, use = m => m) {
  const e = core.ends.find(e => e.bus); if (!e || Q.tier === 'phone') return null;
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js'), { mergeGeometries } = await import('three/addons/utils/BufferGeometryUtils.js');
  const root = (await new GLTFLoader().loadAsync('assets/cars/bus.glb')).scene; root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root), size = box.getSize(new THREE.Vector3()), long = size.z >= size.x, k = 10.6 / Math.max(size.x, size.z), mid = box.getCenter(new THREE.Vector3());
  const fit = new THREE.Matrix4().makeRotationY(long ? 0 : Math.PI / 2).multiply(new THREE.Matrix4().makeScale(k, k, k)).multiply(new THREE.Matrix4().makeTranslation(-mid.x, -box.min.y, -mid.z));
  const by = new Map(); root.traverse(o => { if (!o.isMesh) return; const g = o.geometry.clone().applyMatrix4(o.matrixWorld).applyMatrix4(fit); for (const n of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(n)) g.deleteAttribute(n); if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); const n = g.index ? g.toNonIndexed() : g; const m = o.material; if (!by.has(m)) by.set(m, []); by.get(m).push(n); });
  // 그림 없는 불투명 재질은 색을 꼭짓점에 넣어 한 mesh로
  const bus = new THREE.Group(), flat = []; bus.name = 'bus';
  for (const [m, gs] of by) { const g = mergeGeometries(gs), clear = m.transparent || m.transmission > 0; if (!m.map && !clear) { const c = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < c.length; i += 3) { c[i] = m.color.r; c[i + 1] = m.color.g; c[i + 2] = m.color.b; } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); flat.push(g); continue; }
    const o = new THREE.Mesh(g, use(clear ? new THREE.MeshStandardMaterial({ color: 0x0c1014, roughness: .08, transparent: true, opacity: .72 }) : new THREE.MeshStandardMaterial({ map: m.map, color: m.color, roughness: .5 }))); bus.add(o); }
  if (flat.length) bus.add(new THREE.Mesh(mergeGeometries(flat), use(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .42, metalness: .1 }))));
  for (const o of bus.children) { o.castShadow = !o.material.transparent; o.receiveShadow = true; }
  bus.position.set(e.bus.x, .03, e.bus.z); bus.rotation.y = e.bus.heading; scene.add(bus); return bus;
}
