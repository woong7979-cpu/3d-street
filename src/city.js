import * as THREE from 'three';
import { Batch, Frame, rng, pick, col, rest } from './util.js';
import { Q } from './quality.js';
import * as T from './textures.js';
import { region as RG, F as FEAT, onMain, shopOK, LOOK } from './region.js';

const r = rng(2026);
const ROAD_W = { primary: 16, secondary: 12, tertiary: 10, residential: 7, service: 4, unclassified: 7,
  living_street: 5, pedestrian: 5, footway: 2.5, path: 2, steps: 2 };
export const isMain = o => o.tags['core:main'] === 'yes' || ['primary', 'secondary', 'tertiary'].includes(o.tags.highway);
const nominal = o => parseFloat(o.tags.width) || (isMain(o) && parseFloat(o.tags.lanes) ? Math.max(7, o.tags.lanes * 3.2) : ROAD_W[o.tags.highway] || 2.5);

export function segments(roads, blocked, core) {
  const out = [];
  for (const o of roads) {
    const mine = [];
    for (let i = 0; i + 1 < o.pts.length; i++) {
      const [x1, z1] = o.pts[i], [x2, z2] = o.pts[i + 1], len = Math.hypot(x2 - x1, z2 - z1);
      if (len > .1) mine.push({ x1, z1, x2, z2, len, dx: (x2 - x1) / len, dz: (z2 - z1) / len, main: isMain(o), road: o });
    }
    // 실제 건물 사이 여유 폭을 재서 차도와 인도 폭을 정함
    // 달릴 수 있는 구간은 따로 재서, 먼 곳의 좁은 폭이 섞이지 않게 함
    const parts = core ? core.split(mine) : mine;
    for (const group of core ? [parts.filter(s => s.core), parts.filter(s => !s.core)] : [parts]) { const mine = group, inner = !!mine[0]?.core;
    let w = nominal(o), sw = isMain(o) ? 2.9 : 1.3;
    const clear = [];
    if (w >= 4) for (const s of mine) for (let u = 2; u < s.len; u += 5) for (const e of [-1, 1]) {
      let d = .8; const x = s.x1 + s.dx * u, z = s.z1 + s.dz * u;
      while (d < w / 2 + sw && !blocked(x - s.dz * d * e, z + s.dx * d * e)) d += .4;
      clear.push(d);
    }
    if (clear.length) {
      const c = clear.sort((p, q) => p - q)[Math.floor(clear.length * (inner ? .22 : .12))];
      if (inner) { sw = c > 8 ? 2.5 : c > 5 ? 1.6 : 1.1; w = Math.min(w, (c - sw) * 2); }
      else if (c < w / 2 + sw) { sw = Math.min(sw, Math.max(isMain(o) ? 1.6 : .7, c - w / 2)); w = Math.max(3, Math.min(w, (c - sw) * 2)); }
    }
    for (const s of mine) { s.w = w; s.sw = sw; } }
    out.push(...parts);
  }
  return out;
}
// 도로 1개를 처음부터 끝까지 잇는 선
export function lines(segs) {
  const m = new Map();
  // 달릴 수 있는 구간(core)과 그 바깥은 따로 한 줄씩
  let id = 0, last = null; for (const s of segs) { if (!last || last.road !== s.road || !last.core !== !s.core) id++; last = s; if (!m.has(id)) m.set(id, []); m.get(id).push(s); }
  return [...m.values()].map(ss => ({ ss, road: ss[0].road, len: ss.reduce((a, s) => a + s.len, 0), w: ss[0].w, sw: ss[0].sw, main: ss[0].main, core: ss[0].core, gap: Math.min(...ss.map(s => s.gap ?? 0)),
    at(u) { for (const s of ss) { if (u <= s.len) return [s, u]; u -= s.len; } return [ss.at(-1), ss.at(-1).len]; } }));
}
export function distSeg(s, x, z) {
  const t = Math.max(0, Math.min(s.len, (x - s.x1) * s.dx + (z - s.z1) * s.dz));
  return Math.hypot(x - s.x1 - s.dx * t, z - s.z1 - s.dz * t);
}
const onOtherRoad = (segs, me, x, z, pad) => segs.some(s => s.road !== me.road && s.w >= 4 && distSeg(s, x, z) < s.w / 2 + pad);

// ── 이 파일 전용 질감: 창·셔터·골함석·실외기(kit), 난간·잎·빨래(cut), 얼룩, 콘크리트 마당 ──
const KIT = {}, CUT = {};
const cell = (o, S, H, n, x, y, w, h, e = 2) => { const a = (x + e) / S, z = (x + w - e) / S, t = 1 - (y + e) / H, b = 1 - (y + h - e) / H; o[n] = [a, b, z, b, z, t, a, t]; return [x, y, w, h]; };
const canvas = (w, h, k = 1) => { const c = document.createElement('canvas'); c.width = w * k; c.height = h * k; const g = c.getContext('2d'); g.scale(k, k); return g; };
const asTex = (g, srgb, rep) => { const t = new THREE.CanvasTexture(g.canvas); if (srgb) t.colorSpace = THREE.SRGBColorSpace; if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = Q.anisotropy; return t; };

function kitTextures() {
  const q = rng(501), c = canvas(2048, 2048, Q.atlas < 4096 ? .5 : 1), e = canvas(2048, 2048, .5), b = canvas(2048, 2048, .5), o = canvas(2048, 2048, .5), all = [c, e, b, o];
  for (const [g, k] of [[e, '#000'], [b, '#808080'], [o, '#00d800']]) { g.fillStyle = k; g.fillRect(0, 0, 2048, 2048); }
  const put = (n, x, y, w, h, f) => { cell(KIT, 2048, 2048, n, x, y, w, h, 3); for (const g of all) { g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); } f(w, h); for (const g of all) g.restore(); };
  const R = (g, k, x, y, w, h) => { g.fillStyle = k; g.fillRect(x, y, w, h); };
  const dirt = (w, h, n = 14, a = .3) => { for (let i = 0; i < n; i++) { const x = q() * w, t = 3 + q() * 22, l = h * (.2 + q() * .8), y = q() < .7 ? 0 : q() * h * .5, g = c.createLinearGradient(0, y, 0, y + l); g.addColorStop(0, `rgba(38,28,20,${a * q()})`); g.addColorStop(1, 'rgba(38,28,20,0)'); R(c, g, x, y, t, l); } for (let i = 0; i < w * h / 160; i++) R(c, q() < .6 ? 'rgba(20,14,8,.13)' : 'rgba(255,255,255,.07)', q() * w, q() * h, 1 + q() * 3, 1 + q() * 3); };
  const WARM = ['#ffc46e', '#ffd99c', '#ffb052', '#ffe9c4'], COOL = ['#d4ecff', '#e6fff0'];
  function glass(x, y, w, h, lit, cool) {
    const g = c.createLinearGradient(x, y, x + w * .7, y + h); g.addColorStop(0, '#4b5568'); g.addColorStop(.45, '#161d26'); g.addColorStop(.6, '#2a3543'); g.addColorStop(1, '#10151c');
    R(c, g, x, y, w, h); R(o, '#004e00', x, y, w, h); R(b, '#5a5a5a', x, y, w, h);
    if (!lit) return;
    const k = pick(q, cool ? COOL : WARM), l = e.createRadialGradient(x + w * .5, y + h * .12, 4, x + w * .5, y + h * .3, h);
    l.addColorStop(0, k); l.addColorStop(.35, k); l.addColorStop(1, '#4a2a12'); e.globalAlpha = .8; R(e, l, x, y, w, h); e.globalAlpha = 1;
    for (let i = 0; i < 26; i++) { const u = i / 26, side = u < .3 || u > .72; if (side) R(e, `rgba(${60 + q() * 60},${25 + q() * 30},10,${.25 + q() * .45})`, x + u * w, y, w / 26 * (.5 + q() * .7), h); }   // 커튼 주름
    R(e, 'rgba(16,8,4,.75)', x + w * (.35 + q() * .2), y + h * (.55 + q() * .15), w * (.15 + q() * .2), h);
    e.save(); e.filter = 'blur(3px)'; R(e, 'rgba(20,10,6,.6)', x, y + h * .86, w, h * .14); e.restore();
  }
  function sash(x, y, w, h, nx, ys, k, t = 9) {               // 창살: 밝은 모서리와 그림자
    const line = (X, Y, W, H) => { R(c, k, X, Y, W, H); R(c, 'rgba(255,255,255,.22)', X, Y, W > H ? W : 2, W > H ? 2 : H); R(c, 'rgba(0,0,0,.4)', X + (W > H ? 0 : W - 2), Y + (W > H ? H - 2 : 0), W > H ? W : 2, W > H ? 2 : H); R(e, '#000', X, Y, W, H); R(b, '#e8e8e8', X, Y, W, H); R(o, '#00a000', X, Y, W, H); };
    for (let i = 1; i < nx; i++) line(x + w * i / nx - t / 2, y, t, h); for (const v of ys) line(x, y + h * v - t / 2, w, t);
    line(x, y, t, h); line(x + w - t, y, t, h); line(x, y, w, t); line(x, y + h - t, w, t);
  }
  const W = [[1, 0, 2, [.27], '#6b4326'], [0, 0, 2, [.27], '#5b3a24'], [1, 1, 2, [], '#c9cdd0'], [0, 0, 2, [], '#b4babd'], [1, 0, 1, [.1, .2, .3, .4, .5, .6, .7, .8, .9], '#8f8a7c'], [1, 0, 2, [.27, .63], '#3b6b58'], [1, 1, 3, [.25], '#e2ddd0'], [0, 0, 2, [.3], '#416f86']];
  W.forEach(([lit, cool, nx, ys, k], i) => put('w' + i, i * 256, 0, 256, 384, (w, h) => { glass(0, 0, w, h, lit, cool); if (i === 7) { R(c, '#7d6547', 8, 120, 118, 256); R(o, '#00e000', 8, 120, 118, 256); } sash(0, 0, w, h, nx, ys, k, i === 4 ? 5 : 11); dirt(w, h, 5, .3); }));
  const louver = (x, y, w, h) => { R(c, '#d9d9d4', x, y, w, h); R(o, '#00b000', x, y, w, h); R(b, '#b0b0b0', x, y, w, h); for (let j = y + 14; j < y + h - 18; j += 10) { if (Math.abs(j - y - h * .5) < 10) continue; const g = c.createLinearGradient(0, j, 0, j + 10); g.addColorStop(0, '#2b2b2a'); g.addColorStop(.35, '#8d8d88'); g.addColorStop(1, '#efefea'); R(c, g, x + 13, j, w - 26, 10); R(b, '#303030', x + 13, j, w - 26, 3); R(b, '#f0f0f0', x + 13, j + 6, w - 26, 4); } c.strokeStyle = 'rgba(0,0,0,.5)'; c.lineWidth = 3; c.strokeRect(x, y, w, h); };
  put('lv2', 0, 384, 256, 384, (w, h) => { louver(0, 0, 127, h); louver(129, 0, 127, h); dirt(w, h, 12, .4); });
  put('lv1', 256, 384, 128, 384, (w, h) => { louver(0, 0, w, h); dirt(w, h, 7, .4); });
  for (const lit of [0, 1]) put('f' + lit, 384 + lit * 256, 384, 256, 384, (w, h) => {   // 부채꼴 채광창이 있는 긴 창
    glass(0, 0, w, h, lit); const g = lit ? e : c; ['#d65a3a', '#e8c04a', '#4a9a78', '#e8c04a', '#d65a3a'].forEach((k, i) => { g.globalAlpha = .75; g.fillStyle = k; g.beginPath(); g.moveTo(128, 118); g.arc(128, 118, 122, Math.PI * (1 + i / 5), Math.PI * (1 + (i + 1) / 5)); g.fill(); g.globalAlpha = 1; });
    for (const [z, k] of [[c, '#e9e2cf'], [e, '#000'], [b, '#eee']]) { z.strokeStyle = k; z.lineWidth = 7; for (let i = 0; i <= 5; i++) { z.beginPath(); z.moveTo(128, 118); z.lineTo(128 + 130 * Math.cos(Math.PI * (1 + i / 5)), 118 + 130 * Math.sin(Math.PI * (1 + i / 5))); z.stroke(); } }
    sash(0, 118, w, h - 118, 2, [.34, .67], '#e9e2cf', 10); dirt(w, h, 5, .3); });
  put('meter', 896, 384, 256, 384, (w, h) => { R(c, '#6f6a60', 0, 0, w, h); for (let j = 0; j < 3; j++) for (let i = 0; i < 2; i++) { const x = 18 + i * 118, y = 16 + j * 122; R(c, '#24262a', x, y, 100, 106); R(b, '#fff', x, y, 100, 106); c.fillStyle = '#87908f'; c.beginPath(); c.arc(x + 50, y + 48, 40, 0, 7); c.fill(); R(c, '#111', x + 26, y + 34, 48, 14); R(c, '#e4e4dc', x + 30, y + 37, 40, 8); c.strokeStyle = '#444'; c.lineWidth = 3; c.beginPath(); c.arc(x + 50, y + 48, 40, 0, 7); c.stroke(); } dirt(w, h, 8, .5); });
  put('tw', 1152, 384, 256, 384, (w, h) => {                  // 사원 금박 창
    R(c, '#8a5c14', 0, 0, w, h); const G = (g, k) => { g.fillStyle = k; g.beginPath(); g.moveTo(128, 4); g.quadraticCurveTo(140, 74, 182, 98); g.lineTo(222, 128); g.lineTo(222, 380); g.lineTo(34, 380); g.lineTo(34, 128); g.lineTo(74, 98); g.quadraticCurveTo(116, 74, 128, 4); g.fill(); };
    G(c, '#c08a22'); G(b, '#e0e0e0'); G(o, '#005000'); for (let i = 0; i < 520; i++) { const x = 38 + q() * 180, y = 90 + q() * 286; c.strokeStyle = q() < .5 ? '#f6d878' : '#6d4508'; c.lineWidth = 2; c.beginPath(); c.arc(x, y, 3 + q() * 4, q() * 6, q() * 6 + 3); c.stroke(); }
    R(c, '#6b120d', 66, 138, 124, 226); R(e, '#5a2a08', 66, 138, 124, 226); for (const x of [70, 131]) { R(c, '#d9a83a', x, 142, 55, 218); R(c, '#4a0d0a', x + 5, 147, 45, 208); for (let y = 160; y < 350; y += 22) { c.fillStyle = '#d9a83a'; c.beginPath(); c.moveTo(x + 27, y - 9); c.lineTo(x + 38, y); c.lineTo(x + 27, y + 9); c.lineTo(x + 16, y); c.fill(); } } });
  put('poster', 1408, 384, 256, 384, (w, h) => { R(c, '#a39a88', 0, 0, w, h); for (let i = 0; i < 26; i++) { c.save(); c.translate(q() * w, q() * h); c.rotate((q() - .5) * .16); const a = 34 + q() * 60, d = a * (1 + q() * .4); R(c, pick(q, ['#e9e4d4', '#d9c24a', '#c9483a', '#8fb4c4', '#efece2']), -a / 2, -d / 2, a, d); for (let y = -d / 2 + 8; y < d / 2 - 6; y += 8) R(c, 'rgba(20,20,30,.55)', -a / 2 + 5, y, (a - 10) * (.4 + q() * .6), 3); c.restore(); } dirt(w, h, 14, .5); });
  put('goods', 1664, 384, 384, 384, (w, h) => { for (const g of [c, e]) R(g, '#3a2412', 0, 0, w, h); for (let j = 0; j < 4; j++) { for (let x = 6; x < w - 16;) { const a = 26 + q() * 44, d = 22 + q() * 48, k = pick(q, ['#c8362a', '#e2a12c', '#efe2c0', '#4f8f4e', '#2f6d9f', '#b86c34', '#f0cf55']); for (const g of [c, e]) { R(g, k, x, j * 96 + 88 - d, a, d); R(g, 'rgba(255,255,255,.35)', x + 2, j * 96 + 88 - d, 3, d); R(g, 'rgba(0,0,0,.35)', x + a - 3, j * 96 + 88 - d, 3, d); R(g, pick(q, ['rgba(255,255,255,.65)', 'rgba(255,220,90,.7)', 'rgba(30,20,60,.5)']), x + a * .2, j * 96 + 88 - d * .7, a * .5, d * .4); } x += a + 3; } for (const g of [c, e]) R(g, '#8c6a42', 0, j * 96 + 88, w, 8); } R(e, 'rgba(0,0,0,.45)', 0, 0, w, h); });
  const two = f => { f(c); f(e); }, FR = ['#e8801e', '#efb12c', '#c93a28', '#7f9f34', '#e6cf48', '#7a2c4c'];
  put('g1', 1024, 1280, 384, 384, (w, h) => { two(g => R(g, '#4a3018', 0, 0, w, h)); for (let j = 0; j < 4; j++) { for (let x = 8; x < w - 40; x += 46) { const k = pick(q, ['#b4702c', '#7a4320', '#d8b070', '#8f2f22', '#5f6f34', '#e0d2ac']); two(g => { const y = j * 96 + 88; R(g, 'rgba(225,235,235,.5)', x, y - 66, 38, 66); R(g, k, x + 3, y - 52 + q() * 14, 32, 48); R(g, pick(q, ['#b3261c', '#caa040', '#d8d8d0']), x - 1, y - 76, 40, 12); R(g, 'rgba(255,255,255,.55)', x + 5, y - 60, 4, 54); }); } two(g => R(g, '#6d4a28', 0, j * 96 + 88, w, 8)); } R(e, 'rgba(0,0,0,.45)', 0, 0, w, h); });
  put('g2', 1408, 1280, 384, 384, (w, h) => { two(g => R(g, '#2a1a0e', 0, 0, w, h)); for (let j = 0; j < 4; j++) for (let i = 0; i < 3; i++) { const k = pick(q, FR); for (let n = 0; n < 46; n++) { const x = i * 128 + 14 + q() * 100, y = j * 96 + 14 + n * 1.4, s = 9 + q() * 4, m = .7 + q() * .4; two(g => { g.fillStyle = k; g.globalAlpha = 1; g.beginPath(); g.arc(x, y, s, 0, 7); g.fill(); g.strokeStyle = 'rgba(30,10,0,.5)'; g.lineWidth = 2; g.stroke(); g.fillStyle = `rgba(255,250,225,${.35 * m})`; g.beginPath(); g.arc(x - s * .3, y - s * .35, s * .32, 0, 7); g.fill(); }); } two(g => { R(g, '#a5814e', i * 128 + 2, j * 96 + 76, 124, 20); R(g, 'rgba(0,0,0,.4)', i * 128 + 2, j * 96 + 85, 124, 3); }); } R(e, 'rgba(0,0,0,.45)', 0, 0, w, h); });
  put('g3', 1280, 1664, 384, 384, (w, h) => { two(g => R(g, '#3a2a1e', 0, 0, w, h)); for (let j = 0; j < 3; j++) for (let x = 4; x < w - 30;) { const a = 36 + q() * 34, d = 74 + q() * 42, k = pick(q, ['#b8a27a', '#8a3a2c', '#c7b9a0', '#46606a', '#a8762e', '#6a7a4a', '#d6cdb8']); two(g => { const y = j * 128 + 8; g.fillStyle = k; g.beginPath(); g.moveTo(x + a * .35, y); g.lineTo(x + a * .65, y); g.quadraticCurveTo(x + a, y + 26, x + a, y + d); g.quadraticCurveTo(x + a / 2, y + d + 10, x, y + d); g.quadraticCurveTo(x, y + 26, x + a * .35, y); g.fill(); R(g, 'rgba(0,0,0,.22)', x + a * .72, y + 18, 5, d - 20); R(g, 'rgba(255,255,255,.4)', x + a * .22, y + d * .45, a * .45, d * .24); }); x += a + 4; } R(e, 'rgba(0,0,0,.45)', 0, 0, w, h); });
  put('shut', 0, 768, 512, 512, (w, h) => { for (let y = 0; y < h; y += 15) { const g = c.createLinearGradient(0, y, 0, y + 15), z = b.createLinearGradient(0, y, 0, y + 15); g.addColorStop(0, '#4c4e4e'); g.addColorStop(.25, '#a4a8a8'); g.addColorStop(.7, '#d2d5d4'); g.addColorStop(1, '#7b7f7f'); z.addColorStop(0, '#222'); z.addColorStop(.5, '#fff'); z.addColorStop(1, '#333'); R(c, g, 0, y, w, 15); R(b, z, 0, y, w, 15); } R(o, '#007800', 0, 0, w, h); R(c, '#5b5d5c', 0, h - 26, w, 26); R(c, '#2a2a2a', w / 2 - 34, h - 20, 68, 8); dirt(w, h, 34, .5); for (let i = 0; i < 40; i++) R(c, `rgba(110,52,18,${q() * .35})`, q() * w, h - q() * q() * 160, 4 + q() * 26, 3 + q() * 12); });
  put('corr', 512, 768, 512, 512, (w, h) => { for (let x = 0; x < w; x += 16) { const g = c.createLinearGradient(x, 0, x + 16, 0), z = b.createLinearGradient(x, 0, x + 16, 0); g.addColorStop(0, '#6d716f'); g.addColorStop(.5, '#d5d8d4'); g.addColorStop(1, '#6d716f'); z.addColorStop(0, '#222'); z.addColorStop(.5, '#fff'); z.addColorStop(1, '#222'); R(c, g, x, 0, 16, h); R(b, z, x, 0, 16, h); } R(o, '#008000', 0, 0, w, h); for (let i = 0; i < 90; i++) { const x = q() * w, y = q() * h, s = 10 + q() * 70, g = c.createRadialGradient(x, y, 0, x, y, s); g.addColorStop(0, `rgba(124,58,20,${.2 + q() * .5})`); g.addColorStop(1, 'rgba(124,58,20,0)'); R(c, g, x - s, y - s, s * 2, s * 2); } for (const y of [170, 340]) R(c, 'rgba(0,0,0,.4)', 0, y, w, 5); dirt(w, h, 30, .4); });
  put('cw', 1024, 768, 512, 512, (w, h) => { for (let i = 0; i < 4; i++) { const lit = i !== 2; glass(i * 128, 0, 128, 400, lit, q() < .7); if (lit) for (let k = 0; k < 3; k++) R(e, '#f4fbff', i * 128 + 18, 18 + k * 34, 92, 7); } const g = c.createLinearGradient(0, 400, 0, h); g.addColorStop(0, '#3c4a55'); g.addColorStop(1, '#1b232a'); R(c, g, 0, 400, w, 112); R(o, '#005800', 0, 400, w, 112); sash(0, 0, w, h, 4, [.78], '#8b9296', 8); dirt(w, h, 8, .2); });
  put('block', 1536, 768, 512, 512, (w, h) => { R(c, '#d6d0c2', 0, 0, w, h); R(b, '#fff', 0, 0, w, h); for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { const x = i * 64 + 32, y = j * 64 + 32; for (const [g, k] of [[c, '#1b1815'], [b, '#000']]) { g.fillStyle = k; for (let a = 0; a < 4; a++) { const f = a * Math.PI / 2 + Math.PI / 4; g.beginPath(); g.ellipse(x + Math.cos(f) * 15, y + Math.sin(f) * 15, 14, 8, f, 0, 7); g.fill(); } } R(c, 'rgba(0,0,0,.4)', i * 64, j * 64, 64, 3); R(c, 'rgba(0,0,0,.4)', i * 64, j * 64, 3, 64); if (q() < .25) { e.globalAlpha = .35; R(e, '#c07a30', x - 9, y - 9, 18, 18); e.globalAlpha = 1; } } dirt(w, h, 26, .45); });
  put('ac', 0, 1280, 512, 384, (w, h) => { R(c, '#d3d1c6', 0, 0, w, h); R(o, '#008800', 0, 0, w, h); const x = 190, y = 192, s = 160; for (const [g, k] of [[c, '#1b1d1f'], [b, '#000']]) { g.fillStyle = k; g.beginPath(); g.arc(x, y, s, 0, 7); g.fill(); } c.fillStyle = '#3c4144'; for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo(x, y); c.arc(x, y, s * .92, i * 2.09, i * 2.09 + 1.1); c.fill(); } for (const [g, k] of [[c, '#b9b8ae'], [b, '#fff']]) { g.strokeStyle = k; g.lineWidth = 5; for (let i = 1; i < 9; i++) { g.beginPath(); g.arc(x, y, s * i / 8, 0, 7); g.stroke(); } for (let i = 0; i < 8; i++) { g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(i * .785) * s, y + Math.sin(i * .785) * s); g.stroke(); } } for (let i = 0; i < 16; i++) { R(c, '#4a4b48', 384, 40 + i * 16, 104, 6); R(b, '#000', 384, 40 + i * 16, 104, 6); } R(c, '#7a2a20', 392, 318, 60, 14); c.strokeStyle = 'rgba(0,0,0,.45)'; c.lineWidth = 6; c.strokeRect(0, 0, w, h); dirt(w, h, 26, .55); });
  put('man', 512, 1280, 256, 256, (w, h) => { R(c, '#3a3a3c', 0, 0, w, h); R(o, '#006000', 0, 0, w, h); for (let j = 0; j < 12; j++) for (let i = 0; i < 12; i++) if ((i + j) % 2) { R(c, '#57575a', i * 21 + 4, j * 21 + 4, 17, 17); R(b, '#fff', i * 21 + 4, j * 21 + 4, 17, 17); } for (const [g, k] of [[c, '#19191b'], [b, '#000']]) { g.strokeStyle = k; g.lineWidth = 9; g.beginPath(); g.arc(128, 128, 112, 0, 7); g.stroke(); } dirt(w, h, 8, .4); });
  put('drain', 768, 1280, 256, 128, (w, h) => { R(c, '#6b675f', 0, 0, w, h); for (let i = 0; i < 12; i++) { R(c, '#08080a', 14 + i * 19, 16, 11, 96); R(b, '#000', 14 + i * 19, 16, 11, 96); } dirt(w, h, 6, .5); });
  put('door', 1792, 1280, 256, 384, (w, h) => { R(c, '#8a9290', 0, 0, w, h); R(o, '#007000', 0, 0, w, h); for (const [x, y, a, d] of [[18, 20, 220, 150], [18, 200, 220, 160]]) { R(c, 'rgba(0,0,0,.35)', x, y, a, d); R(c, '#7c8482', x + 5, y + 5, a - 8, d - 8); R(b, '#444', x, y, a, d); R(b, '#777', x + 6, y + 6, a - 12, d - 12); } R(c, '#c8b060', 214, 186, 22, 12); for (let i = 0; i < 9; i++) { R(c, pick(q, ['#e8e4d4', '#d8c24a', '#c9483a', '#7fb0c8']), 20 + q() * 190, 40 + q() * 200, 18 + q() * 30, 14 + q() * 30); } dirt(w, h, 16, .6); });
  put('carton', 1664, 1664, 384, 384, (w, h) => { for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) { const x = i * 128, y = j * 128, v = .82 + q() * .3; R(c, `rgb(${184 * v},${140 * v},${88 * v})`, x, y, 128, 128); R(c, 'rgba(230,214,170,.8)', x + 54, y, 20, 128); R(c, 'rgba(60,34,14,.6)', x, y, 128, 3); R(c, 'rgba(60,34,14,.6)', x, y, 3, 128); R(b, '#444', x, y, 128, 4); R(b, '#444', x, y, 4, 128); c.fillStyle = pick(q, ['#b02a1c', '#1f4a8c', '#2a2a2a', '#1f6a40']); c.font = `900 34px ${RG.fonts.sub}`; c.fillText(pick(q, RG.texts.cartons), x + 8, y + 58, 112); c.font = `700 16px ${RG.fonts.main}`; c.fillText(pick(q, RG.texts.cartonNotes), x + 10, y + 104, 110); } dirt(w, h, 10, .35); });
  put('gable', 0, 1664, 768, 384, (w, h) => {                // 사원 박공 금장식
    R(c, '#7a1410', 0, 0, w, h); R(o, '#006000', 0, 0, w, h); for (let k = 0; k < 2; k++) for (let i = 0; i < 380; i++) { const y = q() * h, x = w / 2 * (1 - q()) , s = 5 + q() * 15, a = q() * 6; for (const m of [x, w - x]) { const d = m < w / 2 ? 1 : -1; c.strokeStyle = k ? '#f4cf6a' : '#a8701a'; b.strokeStyle = '#fff'; for (const g of [c, b]) { g.lineWidth = k ? 3 : 6; g.beginPath(); for (let t = 0; t < 9; t++) { const f = a + t * .6, z = s * (1 - t / 10); g.lineTo(m + d * Math.cos(f) * z, y + Math.sin(f) * z); } g.stroke(); } } }
    const g = c.createRadialGradient(384, 250, 10, 384, 250, 90); g.addColorStop(0, '#ffe9a0'); g.addColorStop(.7, '#c98f24'); g.addColorStop(1, '#5a3208'); c.fillStyle = g; c.beginPath(); c.ellipse(384, 250, 62, 92, 0, 0, 7); c.fill(); });
  put('gold', 768, 1664, 512, 384, (w, h) => { for (const g of [c, e]) { R(g, '#a3140f', 0, 0, w, h); for (let y = 24; y < h - 60; y += 58) for (let x = 14; x < w - 20; x += 27) { g.strokeStyle = q() < .5 ? '#ffd35a' : '#ffb92e'; g.lineWidth = 6; g.beginPath(); g.ellipse(x + 10, y + 18, 9, 20, 0, 0, 7); g.stroke(); R(g, 'rgba(255,250,200,.9)', x + 6, y + 6, 4, 6); } } R(c, '#caa14a', 0, h - 44, w, 44); R(e, 'rgba(0,0,0,.45)', 0, 0, w, h); R(e, '#000', 0, h - 44, w, 44); R(o, '#002800', 0, 0, w, h); });
  return { map: asTex(c, true), emissiveMap: asTex(e, true), bumpMap: asTex(b), roughnessMap: asTex(o) };
}

function cutTexture() {                                        // 뒤가 비치는 부품 (alpha)
  const q = rng(502), g = canvas(2048, 2048, Q.atlas < 4096 ? .5 : 1);
  const put = (n, x, y, w, h, f) => { cell(CUT, 2048, 2048, n, x, y, w, h, 2); g.save(); g.beginPath(); g.rect(x + 1, y + 1, w - 2, h - 2); g.clip(); g.translate(x, y); f(w, h); g.restore(); };
  const line = (k, t, ...p) => { g.strokeStyle = k; g.lineWidth = t; g.beginPath(); p.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); };
  put('bars', 0, 0, 1024, 256, (w, h) => { for (let x = 8; x < w; x += 28) line('#34302c', 7, [x, 0], [x, h]); for (const y of [10, 60, h - 14]) line('#4a443d', 14, [0, y], [w, y]); });
  put('iron', 1024, 0, 1024, 256, (w, h) => { for (let x = 0; x < w; x += 64) { line('#2c3a36', 8, [x + 4, 0], [x + 4, h]); g.strokeStyle = '#3b4a45'; g.lineWidth = 7; for (const [cx, cy, s] of [[36, 78, 24], [36, 178, 24]]) { g.beginPath(); g.arc(x + cx, cy, s, 0, 7); g.stroke(); g.beginPath(); g.arc(x + cx, cy, s * .4, 0, 7); g.stroke(); } line('#3b4a45', 6, [x + 36, 102], [x + 36, 154]); } for (const y of [9, 44, 128, h - 12]) line('#2c3a36', 11, [0, y], [w, y]); });
  put('diag', 0, 256, 1024, 256, (w, h) => { for (let x = 0; x < w; x += 128) { line('#8d9698', 9, [x, h], [x + 64, 0], [x + 128, h]); line('#8d9698', 9, [x, 0], [x + 64, h], [x + 128, 0]); } for (const y of [9, h - 11]) line('#a4acae', 16, [0, y], [w, y]); });
  put('wash', 1024, 256, 1024, 256, (w, h) => { line('#777', 6, [0, 12], [w, 12]); for (let x = 16; x < w - 90;) { const a = 50 + q() * 60, d = 90 + q() * 130, k = pick(q, ['#d9d6cc', '#4a6488', '#8c3a34', '#c7ae5a', '#567a62', '#2b2d34', '#c49aa4']); g.fillStyle = k; g.beginPath(); if (q() < .5) { g.moveTo(x + a * .3, 14); g.lineTo(x + a * .7, 14); g.lineTo(x + a, 48); g.lineTo(x + a * .84, 66); g.lineTo(x + a * .8, d); g.lineTo(x + a * .2, d); g.lineTo(x + a * .16, 66); g.lineTo(x, 48); } else { g.moveTo(x, 12); g.lineTo(x + a, 12); g.lineTo(x + a * .97, d); g.quadraticCurveTo(x + a / 2, d + 10, x + a * .03, d); } g.fill(); for (let i = 0; i < 4; i++) line('rgba(0,0,0,.22)', 5, [x + a * (.25 + q() * .5), 40], [x + a * (.25 + q() * .5), d - 6]); x += a + 8 + q() * 50; } });
  put('cage', 0, 512, 512, 512, (w, h) => { for (let i = 0; i <= 12; i++) line('#b8b6ab', 7, [i * w / 12, 0], [i * w / 12, h]); for (let i = 0; i <= 6; i++) line('#8f8d84', 8, [0, i * h / 6], [w, i * h / 6]); g.strokeStyle = 'rgba(110,60,28,.8)'; });
  const leaves = (w, h, n, f) => { for (let i = 0; i < n; i++) { const [x, y, a, s] = f(i / n), v = .25 + q() * .75 * (i / n * .6 + .4); g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = `rgb(${40 * v + 14},${110 * v + 18},${44 * v + 8})`; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(s * .5, -s * .32, s, 0); g.quadraticCurveTo(s * .5, s * .32, 0, 0); g.fill(); line('rgba(190,220,130,.35)', 2, [0, 0], [s * .9, 0]); g.restore(); } };
  put('bush', 512, 512, 512, 512, (w, h) => { for (let i = 0; i < 14; i++) line('#3a3a20', 6, [w / 2, h], [w * (.2 + q() * .6), h * (.25 + q() * .3)]); leaves(w, h, 330, () => { const a = q() * 6.28, d = Math.sqrt(q()); return [w / 2 + Math.cos(a) * d * w * .37, h * .44 + Math.sin(a) * d * h * .36, a + (q() - .5) * 1.5, 40 + q() * 42]; }); });
  put('vine', 1024, 512, 512, 512, (w, h) => { for (let i = 0; i < 16; i++) { const x = 20 + q() * (w - 40), l = h * (.3 + q() * .66); line('#2f4a22', 4, [x, 0], [x + (q() - .5) * 30, l]); leaves(w, h, l / 13, t => [x + (q() - .5) * 16, t * l, q() * 3.1, 30 + q() * 24]); } });
  put('coil', 1536, 512, 256, 256, () => { for (let i = 0; i < 17; i++) { g.strokeStyle = pick(q, ['#0a0a0c', '#17171a', '#22222a']); g.lineWidth = 4 + q() * 5; g.beginPath(); g.ellipse(128 + (q() - .5) * 34, 128 + (q() - .5) * 34, 68 + q() * 38, 78 + q() * 36, q() * 3, 0, 7); g.stroke(); } });
  put('truss', 1792, 512, 256, 512, (w, h) => { for (let y = 0; y < h; y += 128) line('#6e7072', 13, [8, y], [w - 8, y + 64], [8, y + 128]); for (const x of [11, w - 11]) line('#808386', 20, [x, 0], [x, h]); });
  put('dish', 1536, 768, 256, 256, () => { g.fillStyle = '#9b2f28'; g.beginPath(); g.arc(128, 128, 118, 0, 7); g.fill(); for (let i = 1; i < 10; i++) { g.strokeStyle = 'rgba(20,8,6,.45)'; g.lineWidth = 3; g.beginPath(); g.arc(128, 128, i * 12, 0, 7); g.stroke(); line('rgba(20,8,6,.4)', 3, [128, 128], [128 + 118 * Math.cos(i * .7), 128 + 118 * Math.sin(i * .7)]); } });
  for (const [n, x] of [['litter1', 0], ['litter2', 512]]) put(n, x, 1024, 512, 512, (w, h) => {   // 바닥 쓰레기: 낙엽·종이·컵·비닐
    for (let i = 0; i < 70; i++) { const a = 60 + q() * (w - 120), b = 60 + q() * q() * (h - 120), z = 6 + q() * 13; g.save(); g.translate(a, b); g.rotate(q() * 6.3); g.fillStyle = pick(q, ['#6a4a22', '#8a6a2c', '#4a3a1c', '#7a5a34', '#3c3018']); g.beginPath(); g.moveTo(-z, 0); g.quadraticCurveTo(0, -z * .6, z, 0); g.quadraticCurveTo(0, z * .6, -z, 0); g.fill(); g.restore(); }
    for (let i = 0; i < 9; i++) { const a = 40 + q() * (w - 80), b = 40 + q() * (h - 80), z = 14 + q() * 22; g.save(); g.translate(a, b); g.rotate(q() * 6.3); g.fillStyle = pick(q, ['#d8d4c8', '#c8c8c4', '#d04a3a', '#e8e0c8', '#5a8ac0', '#c8b83a']); if (i % 3 === 0) { g.beginPath(); for (let k = 0; k < 9; k++) { const f = k / 9 * 6.28, d = z * (.7 + q() * .7); g.lineTo(Math.cos(f) * d, Math.sin(f) * d); } g.fill(); g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 2; g.stroke(); } else { g.fillRect(-z, -z * .6, z * 2, z * 1.2); g.fillStyle = 'rgba(30,20,20,.5)'; for (let k = 0; k < 3; k++) g.fillRect(-z * .7, -z * .4 + k * z * .35, z * 1.2, 3); } g.restore(); } });
  put('cables', 1024, 1024, 512, 512, (w, h) => { for (let i = 0; i < 34; i++) { g.strokeStyle = pick(q, ['#0a0a0c', '#141416', '#1e1e20', '#2a2a2c', '#3a1a14']); g.lineWidth = 3 + q() * 5; const a = q() * w * .4, b = w - q() * w * .4, d = h * (.2 + q() * .76); g.beginPath(); g.moveTo(a, 0); g.bezierCurveTo(a + (q() - .5) * 90, d, b + (q() - .5) * 90, d, b, 0); g.stroke(); } for (let i = 0; i < 5; i++) { g.fillStyle = '#18181a'; g.fillRect(60 + q() * 340, 20 + q() * 160, 34 + q() * 30, 50 + q() * 40); } });
  put('snake', 1536, 1024, 512, 512, (w, h) => { for (let i = 0; i < 26; i++) { const a = w / 2 + (q() - .5) * 150, l = h * (.5 + q() * .48), t = a + (q() - .5) * 260, v = .45 + q() * .55; g.fillStyle = `rgb(${50 * v},${120 * v},${58 * v})`; g.beginPath(); g.moveTo(a - 17, h); g.quadraticCurveTo((a + t) / 2 - 24, h - l * .5, t, h - l); g.quadraticCurveTo((a + t) / 2 + 24, h - l * .5, a + 17, h); g.fill(); line('rgba(205,215,120,.7)', 4, [a - 13, h], [(a + t) / 2 - 12, h - l * .5], [t, h - l + 6]); } });
  put('palm', 0, 1536, 512, 512, (w, h) => { for (let i = 0; i < 17; i++) { const a = -Math.PI * (.04 + .92 * i / 16), l = w * (.36 + q() * .12), tx = w / 2 + Math.cos(a) * l, ty = h * .5 + Math.sin(a) * l * .8 + 40; const at = t => [w / 2 + (tx - w / 2) * t, h + (ty - h) * Math.sin(t * 1.57) + t * t * 40]; line('#4a5a2a', 6, at(0), at(.3), at(.6), at(1)); for (let t = .3; t < 1; t += .035) { const [x, y] = at(t), z = 62 * (1.15 - t); for (const e of [-1, 1]) { g.strokeStyle = `rgb(${30 + q() * 40},${80 + q() * 60},${34 + q() * 20})`; g.lineWidth = 6; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + e * z * .5, y - 4, x + e * z * .8, y + z * .75); g.stroke(); } } } });
  put('hang', 512, 1536, 512, 512, (w, h) => { line('#5a5a58', 9, [0, 12], [w, 12]); for (let x = 22; x < w - 20; x += 30 + q() * 14) { const t = Math.floor(x / 128) % 4, l = h * (.35 + q() * .4); line('#8a7a5a', 3, [x, 12], [x, 60]); if (t === 0) for (let y = 60; y < l; y += 46) { g.fillStyle = `rgb(${130 + q() * 50},${38 + q() * 20},26)`; g.beginPath(); g.ellipse(x, y + 20, 11, 24, 0, 0, 7); g.fill(); g.fillStyle = 'rgba(255,210,170,.35)'; g.fillRect(x - 5, y + 8, 4, 22); } else if (t === 1) { g.fillStyle = `rgb(${200 + q() * 30},${160 + q() * 30},${90 + q() * 30})`; g.beginPath(); g.ellipse(x, 60 + l * .4, 17, l * .4, 0, 0, 7); g.fill(); g.strokeStyle = 'rgba(110,70,30,.5)'; g.lineWidth = 3; g.stroke(); } else if (t === 2) { g.fillStyle = pick(q, ['#c02a1c', '#d8a030', '#2c7a5a']); g.fillRect(x - 13, 60, 27, l * .8); g.fillStyle = 'rgba(255,255,255,.7)'; g.fillRect(x - 8, 80, 17, l * .25); } else for (let y = 56; y < l; y += 17) { g.fillStyle = pick(q, ['#c8281c', '#a81c14', '#e04a2a']); g.beginPath(); g.ellipse(x + (q() - .5) * 14, y, 13, 9, q() * 3, 0, 7); g.fill(); } } });
  put('gate', 1024, 1536, 512, 512, (w, h) => { for (let i = 0; i <= 8; i++) line('#7d8488', 12, [i * w / 8, 0], [i * w / 8, h]); for (let j = 0; j < 4; j++) for (let i = 0; i < 8; i++) { const x = i * w / 8, y = j * h / 4; line('#9aa2a6', 7, [x, y], [x + w / 8, y + h / 4]); line('#9aa2a6', 7, [x + w / 8, y], [x, y + h / 4]); } line('#6a7074', 18, [0, 9], [w, 9]); line('#6a7074', 18, [0, h - 9], [w, h - 9]); });
  put('bags', 1536, 1536, 512, 512, (w, h) => { line('#555', 8, [0, 14], [w, 14]); for (let i = 0; i < 26; i++) { const x = 30 + q() * (w - 60), y = 30 + q() * 200, a = 26 + q() * 28, k = pick(q, ['#d83a2a', '#2f74b8', '#e8b02c', '#3a9a58', '#e87aa0', '#efeee4', '#8a4aa8']); line('#aaa', 3, [x, 14], [x, y]); g.fillStyle = k; g.beginPath(); if (i % 3) { g.moveTo(x - a * .6, y); g.lineTo(x + a * .6, y); g.lineTo(x + a, y + a * 2.4); g.lineTo(x - a, y + a * 2.4); } else g.arc(x, y + a, a, 0, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(x - a * .5, y + 12, a * .3, a * 1.2); } });
  return asTex(g, true);
}

function poolTexture() {                                       // 젖은 노면에 번진 빛: 길고 끊긴 얼룩
  const q = rng(504), g = canvas(256, 256); g.fillStyle = '#000'; g.fillRect(0, 0, 256, 256); g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 46; i++) { const a = q() * 6.28, d = q() * q() * 78, x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d, s = 14 + q() * 38, v = .05 + q() * .11; g.save(); g.translate(x, y); g.scale(1.5, .5 + q() * .5); const z = g.createRadialGradient(0, 0, 0, 0, 0, s); z.addColorStop(0, `rgba(255,255,255,${v})`); z.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = z; g.fillRect(-s, -s, 2 * s, 2 * s); g.restore(); }
  g.globalCompositeOperation = 'multiply'; const m = g.createRadialGradient(128, 128, 20, 128, 128, 126); m.addColorStop(0, '#fff'); m.addColorStop(.55, '#777'); m.addColorStop(1, '#000'); g.fillStyle = m; g.fillRect(0, 0, 256, 256);
  return asTex(g, true);
}
function yardTextures() {                                      // 콘크리트 마당 12m 반복
  const q = rng(505), N = 1024, g = canvas(N, N), b = canvas(N, N, .5); g.fillStyle = '#7b756b'; g.fillRect(0, 0, N, N); b.fillStyle = '#aaa'; b.fillRect(0, 0, N, N);
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const v = q() * 26 - 13; g.fillStyle = `rgb(${118 + v},${112 + v},${102 + v * .9})`; g.fillRect(i * 256, j * 256, 256, 256); }
  for (let i = 0; i < 80; i++) { const s = 30 + q() * 130, x = s + q() * (N - 2 * s), y = s + q() * (N - 2 * s), z = g.createRadialGradient(x, y, 0, x, y, s); z.addColorStop(0, q() < .65 ? `rgba(28,24,20,${q() * .22})` : `rgba(190,182,165,${q() * .25})`); z.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = z; g.fillRect(x - s, y - s, 2 * s, 2 * s); }
  for (let i = 0; i < 26000; i++) { g.fillStyle = q() < .5 ? 'rgba(0,0,0,.16)' : 'rgba(255,255,255,.09)'; g.fillRect(q() * N, q() * N, 1 + q() * 2, 1 + q() * 2); }
  for (const [z, k] of [[g, 'rgba(18,15,12,.75)'], [b, '#000']]) { z.fillStyle = k; for (let i = 0; i < 4; i++) { z.fillRect(i * 256, 0, 5, N); z.fillRect(0, i * 256, N, 5); } }
  for (let i = 0; i < 14; i++) { let x = 100 + q() * 800, y = 100 + q() * 800, a = q() * 6; for (const z of [g, b]) { z.strokeStyle = 'rgba(10,8,6,.7)'; z.lineWidth = 2.5; z.beginPath(); z.moveTo(x, y); } for (let j = 0; j < 14; j++) { a += (q() - .5) * 1.2; x += Math.cos(a) * 18; y += Math.sin(a) * 18; g.lineTo(x, y); b.lineTo(x, y); } g.stroke(); b.stroke(); }
  return { map: asTex(g, true, true), bumpMap: asTex(b, false, true) };
}
function tileTextures() {                                      // 사원 비늘기와
  const q = rng(506), g = canvas(256, 256), b = canvas(256, 256);
  for (let j = 8; j >= 0; j--) for (let i = -1; i < 9; i++) { const x = i * 32 + (j % 2) * 16, y = j * 32, v = 165 + q() * 80; for (const [z, k] of [[g, `rgb(${v},${v},${v})`], [b, '#ddd']]) { z.fillStyle = k; z.beginPath(); z.moveTo(x, y - 34); z.lineTo(x, y + 14); z.quadraticCurveTo(x + 2, y + 34, x + 16, y + 36); z.quadraticCurveTo(x + 30, y + 34, x + 32, y + 14); z.lineTo(x + 32, y - 34); z.fill(); z.strokeStyle = z === g ? 'rgba(25,12,6,.65)' : '#111'; z.lineWidth = 3; z.stroke(); } }
  return { map: asTex(g, true, true), bumpMap: asTex(b, false, true) };
}
function wornTexture() {                                       // 닳은 차선 도료
  const q = rng(507), g = canvas(512, 512); g.fillStyle = '#fff'; g.fillRect(0, 0, 512, 512); for (let i = 0; i < 240; i++) { g.fillStyle = `rgba(90,86,80,${q() * .1})`; g.beginPath(); g.arc(q() * 512, q() * 512, 10 + q() * 70, 0, 7); g.fill(); } g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 46; i++) { const x = q() * 512, y = q() * 512; for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(0,0,0,${.3 + q() * .7})`; g.beginPath(); g.ellipse(x + (q() - .5) * 60, y + (q() - .5) * 60, 1 + q() * 7, 1 + q() * 5, q() * 3, 0, 7); g.fill(); } }
  for (let i = 0; i < 7000; i++) { g.fillStyle = `rgba(0,0,0,${.2 + q() * .7})`; const s = 1 + q() * q() * 5; g.fillRect(q() * 512, q() * 512, s, s * (.5 + q())); }
  return asTex(g, true, true);
}

function massTexture() {                                       // 뒤쪽 건물 벽 8×8칸: 창과 불빛만
  const q = rng(508), g = canvas(512, 512), e = canvas(512, 512); g.fillStyle = '#cfc8bb'; g.fillRect(0, 0, 512, 512); e.fillStyle = '#000'; e.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(40,30,22,${q() * .1})`; g.fillRect(q() * 512, q() * 512, 1 + q() * 8, 20 + q() * 90); }
  for (let y = 0; y < 8; y++) { g.fillStyle = 'rgba(60,50,40,.35)'; g.fillRect(0, y * 64 + 58, 512, 5); for (let x = 0; x < 8; x++) { const X = x * 64 + 12, Y = y * 64 + 14, w = 40, h = 32; g.fillStyle = '#1c2026'; g.fillRect(X, Y, w, h); if (q() < .3) { const k = q() < .7 ? '#ffc682' : '#cfe6f4'; e.globalAlpha = .35 + q() * .6; e.fillStyle = k; e.fillRect(X + 2, Y + 2, w - 4, h - 4); e.globalAlpha = 1; if (q() < .6) { e.fillStyle = 'rgba(0,0,0,.6)'; e.fillRect(X, Y, q() < .5 ? 14 : w, q() * 18); } } for (const z of [g, e]) { z.fillStyle = z === g ? '#77716a' : '#000'; z.fillRect(X + w / 2 - 1.5, Y, 3, h); z.fillRect(X - 1, Y + h, w + 2, 3); } if (q() < .3) { g.fillStyle = '#a9a69c'; g.fillRect(X + 24, Y + 34, 18, 11); g.fillStyle = '#4a4a48'; g.fillRect(X + 27, Y + 36, 8, 7); } } }
  return { map: asTex(g, true, true), emissiveMap: asTex(e, true, true) };
}
// ── 부품 도우미 ──
const mul = (k, m) => [k[0] * m, k[1] * m, k[2] * m], mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const sub = (c, a, b, z, t) => { const U = c[2] - c[0], V = c[5] - c[1], x = c[0] + U * a, X = c[0] + U * z, y = c[1] + V * b, Y = c[1] + V * t; return [x, y, X, y, X, Y, x, Y]; };
// 아래·위 색이 다른 면 (구석 그늘)
function shade(B, a, b, c, d, kl, kh, uv = [0, 0, 1, 0, 1, 1, 0, 1]) {
  const n0 = B.C.length; B.quad(a, b, c, d, kl, uv);
  for (const i of [2, 4, 5]) for (let j = 0; j < 3; j++) B.C[n0 + i * 3 + j] = kh[j];
}
// 벽 재질 층: 0 회벽, 1 이끼 회벽, 2 벽돌, 3 셔터, 4 골함석, 5 타일, 6 콘크리트, 7 널빤지. 낡음 0~7. uv에 실어 셰이더로 넘김
let wo = 0, wg = 0, US = 0; const SC = [3, 3.4, 1.6, 1.9, 2.4, 1.1, 3, 1.6];
class Wall extends Batch { put(p, x, y, z, u, w, k) { super.put(p, x, y, z, u + wo, w + wg, k); } }
const skin = (l, age) => { US = l; wg = Math.max(0, Math.min(7, Math.round(age))) * T.WALL_V; }, lay = (l, f) => { const o = wo; wo = l * T.WALL_U; f(); wo = o; };
const wallQ = (B, F, a, z, y0, y1, d, kl, kh) => { if (B instanceof Wall) lay(US, () => rawQ(B, F, a, z, y0, y1, d, kl, kh, SC[US])); else rawQ(B, F, a, z, y0, y1, d, kl, kh); };
// 다른 재질 한 장 (셔터·함석·타일·널빤지)
const panel = (B, F, a, z, y0, y1, d, k, l, kh = k) => lay(l, () => rawQ(B, F, a, z, y0, y1, d, k, kh, SC[l]));
const rawQ = (B, F, a, z, y0, y1, d, kl, kh = kl, t = 3) => { if (z - a > .005 && y1 - y0 > .005) shade(B, F.p(a, y0, d), F.p(z, y0, d), F.p(z, y1, d), F.p(a, y1, d), kl, kh, [a / t, y0 / t, z / t, y0 / t, z / t, y1 / t, a / t, y1 / t]); };
// 보이는 면만 만드는 상자: f 앞, l·r 옆, t 위, b 아래
function slab(B, F, a, z, y0, y1, d0, d1, k, o = 'flrtb') {
  const w = (z - a) / 3, h = (y1 - y0) / 3, e = (d1 - d0) / 3, uv = (p, q) => [0, 0, p, 0, p, q, 0, q];
  for (const s of o) {
    if (s === 'f') B.quad(F.p(a, y0, d1), F.p(z, y0, d1), F.p(z, y1, d1), F.p(a, y1, d1), k, uv(w, h));
    if (s === 'r') B.quad(F.p(z, y0, d1), F.p(z, y0, d0), F.p(z, y1, d0), F.p(z, y1, d1), k, uv(e, h));
    if (s === 'l') B.quad(F.p(a, y0, d0), F.p(a, y0, d1), F.p(a, y1, d1), F.p(a, y1, d0), k, uv(e, h));
    if (s === 't') B.quad(F.p(a, y1, d1), F.p(z, y1, d1), F.p(z, y1, d0), F.p(a, y1, d0), k, uv(w, e));
    if (s === 'b') B.quad(F.p(a, y0, d0), F.p(z, y0, d0), F.p(z, y0, d1), F.p(a, y0, d1), k, uv(w, e));
  }
}
// 단면 [y, d]를 벽을 따라 민 몰딩
function mould(B, F, a, z, y, prof, k, cap) {
  for (let i = 0; i + 1 < prof.length; i++) { const [p, d] = prof[i], [q, e] = prof[i + 1]; B.quad(F.p(a, y + p, d), F.p(z, y + p, d), F.p(z, y + q, e), F.p(a, y + q, e), k, [a / 3, p, z / 3, p, z / 3, q + e, a / 3, q + e]); }
  if (cap) for (const [u, s] of [[a, 1], [z, 0]]) for (let i = 0; i + 1 < prof.length; i++) { const p = F.p(u, y + prof[i][0], 0), q = F.p(u, y + prof[i][0], prof[i][1]), t = F.p(u, y + prof[i + 1][0], prof[i + 1][1]), v = F.p(u, y + prof[i + 1][0], 0); if (prof[i][0] === prof[i + 1][0]) continue; const n = s ? [-F.rx, 0, -F.rz] : [F.rx, 0, F.rz], o = [0, 0, 0, 0, 0, 0]; if (s) { B.tri(p, q, t, n, o, k); B.tri(p, t, v, n, o, k); } else { B.tri(q, p, v, n, o, k); B.tri(q, v, t, n, o, k); } }
}
const CORNICE = [[0, 0], [.05, .08], [.12, .08], [.2, .2], [.2, .3], [.32, .34], [.36, .34], [.36, 0]], BAND = [[-.12, 0], [-.07, .14], [.05, .14], [.09, 0]];
// 매끈한 곡면: f(s,t) → 점
function surf(B, f, n, m, k, uv, soft) {
  const P = [], N = [], h = .002;
  for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) {
    const s = i / n, t = j / m, T0 = Math.min(.98, Math.max(.02, t)), a = f(Math.max(0, s - h), T0), b = f(Math.min(1, s + h), T0), c = f(s, Math.max(0, t - h)), d = f(s, Math.min(1, t + h));
    const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], g = [d[0] - c[0], d[1] - c[1], d[2] - c[2]], v = [e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], e[0] * g[1] - e[1] * g[0]], l = Math.hypot(...v) || 1;
    P.push(f(s, t)); N.push([v[0] / l, v[1] / l, v[2] / l]);
  }
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
    const a = j * (n + 1) + i, q = [a, a + 1, a + n + 2, a, a + n + 2, a + n + 1], c = typeof k === 'function' ? k(i, j) : k;
    for (const v of q) { const s = (v % (n + 1)) / n, t = Math.floor(v / (n + 1)) / m, w = uv ? uv(s, t) : [s, t]; B.vert(P[v], N[v], w[0], w[1], soft ? soft(s, t) : c); }
  }
}
// 둥근 관·기둥 (양 끝 굵기 다름)
function tube(B, a, b, r0, r1, k, n = 6, cap) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1, w = d.map(v => v / l), p = Math.abs(w[1]) > .9 ? [1, 0, 0] : [0, 1, 0];
  let x = [w[1] * p[2] - w[2] * p[1], w[2] * p[0] - w[0] * p[2], w[0] * p[1] - w[1] * p[0]]; const q = Math.hypot(...x); x = x.map(v => v / q);
  const y = [w[1] * x[2] - w[2] * x[1], w[2] * x[0] - w[0] * x[2], w[0] * x[1] - w[1] * x[0]], R = [];
  for (let i = 0; i <= n; i++) { const f = i / n * Math.PI * 2, c = Math.cos(f), s = Math.sin(f); R.push([x[0] * c + y[0] * s, x[1] * c + y[1] * s, x[2] * c + y[2] * s]); }
  const at = (o, e, r) => [o[0] + e[0] * r, o[1] + e[1] * r, o[2] + e[2] * r];
  for (let i = 0; i < n; i++) {
    for (const [o, e, r, u, v] of [[a, R[i], r0, i, 0], [a, R[i + 1], r0, i + 1, 0], [b, R[i + 1], r1, i + 1, 1], [a, R[i], r0, i, 0], [b, R[i + 1], r1, i + 1, 1], [b, R[i], r1, i, 1]]) B.vert(at(o, e, r), e, u / n * r0 * 2, v * l / 3, k);
    if (cap) B.tri(b, at(b, R[i], r1), at(b, R[i + 1], r1), w, [0, 0, 0, 0, 0, 0], k);
  }
}
const wire = (B, a, b, sag, t, k, n = 6) => { let c = a; for (let i = 1; i <= n; i++) { const f = i / n, p = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f - 4 * sag * f * (1 - f), a[2] + (b[2] - a[2]) * f]; B.bar(c, p, t, k); c = p; } };

const NAMES = ['plain', 'facade', 'paint', 'glow', 'signs', 'roof', 'road', 'side', 'marks', 'pool', 'fine', 'prop', 'kit', 'cut', 'yard', 'tile'];
const CH = 80;
// 몇몇 간판은 형광등처럼 깜빡임 (atlas 칸 번호로 고름)
const TIME = { value: 0 };
function flicker(s) { s.uniforms.uTime = TIME; s.fragmentShader = s.fragmentShader.replace('void main() {', 'uniform float uTime; void main() {').replace('#include <map_fragment>', `#include <map_fragment>
  { vec2 c = floor(vMapUv * vec2(20., 20.)); float h = fract(sin(dot(c, vec2(12.99, 78.23))) * 43758.5); if (h > .95) { float t = floor(uTime * 14. + h * 99.), n = fract(sin(t * 91.7 + h * 500.) * 9631.); diffuseColor.rgb *= n > .82 ? .25 : 1.; } }`); }
export async function buildCity(scene, map, blocked) {
  const core = map.core, segs = segments(map.roads, blocked, core), roadLines = lines(segs);
  // 도로 구간 격자: 가까운 구간만 검사
  const G = 24, cells = new Map(), NONE = [];
  for (const s of segs) { const p = s.w / 2 + 15; for (let i = Math.floor((Math.min(s.x1, s.x2) - p) / G); i <= Math.floor((Math.max(s.x1, s.x2) + p) / G); i++) for (let j = Math.floor((Math.min(s.z1, s.z2) - p) / G); j <= Math.floor((Math.max(s.z1, s.z2) + p) / G); j++) { const k = i * 100003 + j; if (!cells.has(k)) cells.set(k, []); cells.get(k).push(s); } }
  const near = (x, z) => cells.get(Math.floor(x / G) * 100003 + Math.floor(z / G)) || NONE;
  const crossing = (me, x, z, pad) => onOtherRoad(near(x, z), me, x, z, pad);
  // CH(m) 구역별로 나눠 담아, 먼 구역은 그리지 않음
  const chunks = new Map(); let plain, facade, paint, glow, signs, roof, road, side, marks, fine, prop, kit, cut, tile;
  const use = (x, z) => {
    const i = Math.floor(x / CH), j = Math.floor(z / CH), k = `${i},${j}`;
    if (!chunks.has(k)) { const c = { x: i * CH + CH / 2, z: j * CH + CH / 2 }; for (const n of NAMES) c[n] = n === 'plain' ? new Wall() : new Batch(); chunks.set(k, c); }
    ({ plain, facade, paint, glow, signs, roof, road, side, marks, fine, prop, kit, cut, tile } = chunks.get(k));
  };
  await rest(); const maps = { kit: kitTextures(), cut: cutTexture() };
  const lamps = [], pools = [];                        // 실시간 조명 후보, 바닥에 번지는 빛
  const HUE = RG.colors, PLASTER = (HUE.wallsBack || HUE.walls).map(c => col(c));
  const TRIM = ['#ebe4d6', '#9a8a77', '#c8bda8', '#d8d2c4'].map(c => col(c)), WHITE = [1, 1, 1], DARK = col('#26241f'), STEEL = col('#6a6c6c'), CONC = col('#a29c90');
  const TIN = ['#c8ccc8', '#9aaeac', '#b4bcc4', '#b89a84', '#a4aa9c'].map(c => col(c));
  const NEON = HUE.neon.map(([c, k]) => col(c, k));
  const POOL = ['#ff5a3a', '#ffb45a', '#ff7a8a', '#ffc873'].map(c => col(c)), CLOTH = HUE.awnings.map(c => col(c)), CREAM = col('#ddd5c2');
  const SHUT = ['#7f8a86', '#5f7f8c', '#8a7f6c', '#6f8f7c', '#9a948a'].map(c => col(c)), LOUV = ['#3f8468', '#8b5230', '#8a9a8c', '#3f6f94', '#b8a888', '#2f8a88', '#a8402c', '#d8c070'].map(c => col(c));
  const inPoly = (x, z, p) => { let t = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > z) !== (p[j][1] > z) && x < (p[j][0] - p[i][0]) * (z - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) t = !t; return t; };
  const K = n => KIT[n];
  // 양면 판 (난간·빨래·잎)
  const sheet = (F, a, z, y0, y1, d, n, k = WHITE, rep) => { let uv = CUT[n]; if (rep) uv = sub(uv, 0, 0, Math.min(1, rep), 1); cut.face(F, a, z, y0, y1, d, k, uv); };
  const sheetSide = (F, u, y0, y1, d0, d1, n, k = WHITE, rep = .22) => cut.quad(F.p(u, y0, d0), F.p(u, y0, d1), F.p(u, y1, d1), F.p(u, y1, d0), k, sub(CUT[n], 0, 0, rep, 1));
  const plant = (x, y, z, s, k = WHITE, n = 'bush') => { const a = r() * 3; for (const f of [a, a + 1.57]) { const F = new Frame(x, z, Math.cos(f), Math.sin(f)); cut.face(F, -s / 2, s / 2, y, y + s, 0, k, CUT[n]); } };

  // 구멍 뚫린 벽: ops = {a, z, b, t, arch, n(창 질감), k}
  function wall(B, F, a, z, y0, y1, ops, k, rev = .2) {
    const lo = mul(k, .78), hi = k; let c = a;
    for (const o of ops) {
      wallQ(B, F, c, o.a, y0, y1, 0, lo, hi); wallQ(B, F, o.a, o.z, y0, o.b, 0, lo, mul(k, .84)); c = o.z;
      const R = mul(k, .55), D = -(o.rev || rev), m = (o.a + o.z) / 2, w = (o.z - o.a) / 2, rise = o.arch ? Math.min(w, .5) : 0, s = o.t - rise;
      if (o.arch) lay(US, () => {
        const sc = SC[US];
        const n = 7, pt = i => { const f = Math.PI * (1 - i / n); return [m + Math.cos(f) * w, s + Math.sin(f) * rise]; };
        for (let i = 0; i < n; i++) { const [u, y] = pt(i), [v, q] = pt(i + 1); B.quad(F.p(u, y, 0), F.p(v, q, 0), F.p(v, y1, 0), F.p(u, y1, 0), hi, [u / sc, y / sc, v / sc, q / sc, v / sc, y1 / sc, u / sc, y1 / sc]); B.quad(F.p(v, q, 0), F.p(u, y, 0), F.p(u, y, D), F.p(v, q, D), R); }
        // 아치 테두리 띠
        for (let i = 0; i < n; i++) { const e = 1.13, g = (q, l) => [m + (pt(q)[0] - m) * l, s + (pt(q)[1] - s) * l]; const A = g(i, 1), C = g(i + 1, 1), E = g(i + 1, e), H = g(i, e); plain.quad(F.p(...A, .04), F.p(...C, .04), F.p(...E, .04), F.p(...H, .04), TRIM[0]); }
      }); else { wallQ(B, F, o.a, o.z, o.t, y1, 0, mul(k, .84), hi); B.quad(F.p(o.a, o.t, D), F.p(o.z, o.t, D), F.p(o.z, o.t, 0), F.p(o.a, o.t, 0), mul(R, .7)); }
      B.quad(F.p(o.a, o.b, 0), F.p(o.a, o.b, D), F.p(o.a, s, D), F.p(o.a, s, 0), R); B.quad(F.p(o.z, o.b, D), F.p(o.z, o.b, 0), F.p(o.z, s, 0), F.p(o.z, s, D), R);
      B.quad(F.p(o.a, o.b, 0), F.p(o.z, o.b, 0), F.p(o.z, o.b, D), F.p(o.a, o.b, D), mul(k, .9));
      if (o.n) kit.face(F, o.a, o.z, o.b, o.t, D, o.k || WHITE, o.uv || K(o.n));
    }
    wallQ(B, F, c, z, y0, y1, 0, lo, hi);
  }
  // 창은 층마다 분위기를 하나로: 덧문 닫힘·모두 어두움·한 칸만 켜짐·차가운 형광등·섞임
  let mood = 0, moodAt = '', lampLeft = 0; const setMood = (F, y) => { const k = `${F.x.toFixed(1)},${F.z.toFixed(1)},${y.toFixed(1)}`; if (k === moodAt) return; moodAt = k; const q = r(); mood = q < .30 ? 0 : q < .66 ? 1 : q < .86 ? 2 : q < .93 ? 3 : 4; lampLeft = 1; };
  const winName = p => { const q = r(); if (mood === 0) return q < .82 ? 'lv2' : 'w' + pick(r, [1, 3, 7]); if (mood === 2 && lampLeft && q < .4) { lampLeft = 0; return 'w' + pick(r, [0, 4, 5]); } if (mood === 3) return q < .7 ? 'w' + pick(r, [2, 6]) : 'w3'; if (mood === 4 && q < p * .7) return 'w' + pick(r, [0, 2, 4, 5, 6]); return q > .93 ? 'lv2' : 'w' + pick(r, [1, 3, 7]); };
  const sill = (F, a, z, y, k) => slab(fine, F, a - .06, z + .06, y - .07, y, 0, .1, k, 'flrt');

  // 실외기: 모서리를 깎은 상자, 받침대, 배관
  const COOL = RG.buildings.aircon;
  function aircon(F, u, y) {
    if (COOL < 1 && r() >= COOL) return;
    const w = .84, h = .6, d0 = .1, d1 = .44, c = .035, k = pick(r, [col('#e4e1d6'), col('#cfc9b8'), col('#bdb6a4')]), q = (a, b, e, f) => kit.quad(a, b, e, f, k, sub(K('ac'), .8, .9, .84, .94));
    kit.face(F, u + c, u + w - c, y + c, y + h - c, d1, k, K('ac'));
    q(F.p(u + w - c, y + c, d1), F.p(u + w, y + c, d1 - c), F.p(u + w, y + h - c, d1 - c), F.p(u + w - c, y + h - c, d1)); q(F.p(u, y + c, d1 - c), F.p(u + c, y + c, d1), F.p(u + c, y + h - c, d1), F.p(u, y + h - c, d1 - c));
    q(F.p(u + c, y + h - c, d1), F.p(u + w - c, y + h - c, d1), F.p(u + w - c, y + h, d1 - c), F.p(u + c, y + h, d1 - c)); q(F.p(u + c, y + h, d1 - c), F.p(u + w - c, y + h, d1 - c), F.p(u + w - c, y + h, d0), F.p(u + c, y + h, d0));
    q(F.p(u + w, y + c, d1 - c), F.p(u + w, y + c, d0), F.p(u + w, y + h - c, d0), F.p(u + w, y + h - c, d1 - c)); q(F.p(u, y + c, d0), F.p(u, y + c, d1 - c), F.p(u, y + h - c, d1 - c), F.p(u, y + h - c, d0));
    q(F.p(u, y + c, d0), F.p(u + w, y + c, d0), F.p(u + w, y + c, d1), F.p(u, y + c, d1));
    for (const v of [u + .12, u + w - .12]) slab(fine, F, v - .02, v + .02, y - .05, y, 0, d1 + .04, STEEL, 'flr');
    fine.bar(F.p(u + w + .05, y + .2, .06), F.p(u + w + .05, y - .9 - r(), .06), .025, col('#c9c4b4'));
  }
  // 처진 천 차양
  function awning(F, a, z, hi) {
    const out = 1.35 + r() * .6, y1 = 3.02, y0 = 2.42 + r() * .16, t = r(), k1 = pick(r, CLOTH), k2 = r() < .55 ? CREAM : mul(k1, .88), n = hi ? 10 : 6, ribs = Math.max(2, Math.round((z - a) / 1.4));
    if (hi && t < .22) {                                 // 골함석 차양
      const q = [F.p(a, y0 + .12, out), F.p(z, y0 + .12, out), F.p(z, y1, .02), F.p(a, y1, .02)], x = r(), e = (z - a) / 2.4, uv = [x, 0, x + e, 0, x + e, .6, x, .6], tk = pick(r, TIN); lay(4, () => { plain.quad(...q, tk, uv); plain.quad(q[1], q[0], q[3], q[2], mul(tk, .5), uv); });
      slab(fine, F, a, z, y0 + .02, y0 + .12, out - .04, out, STEEL, 'fb');
    } else {
      const sag = u => Math.abs(Math.sin(u * ribs * Math.PI)), old = .8 + r() * .2;
      surf(roof, (s, v) => F.p(a + (z - a) * s, y0 + (y1 - y0) * (v + .1 * Math.sin(v * Math.PI) * -1.6) - sag(s) * .07 * (1 - v * .7), out + (.03 - out) * v), n, hi ? 3 : 1, (i, j) => mul(i % 2 ? k1 : k2, old * (j ? 1 : .82)));
      surf(roof, (s, v) => F.p(a + (z - a) * s, y0 - sag(s) * .07 + (v - 1) * (.2 + .05 * Math.abs(Math.sin(s * n * Math.PI))), out + .012 + .02 * Math.sin(s * 23)), hi ? n * 2 : n, 1, i => mul((hi ? i >> 1 : i) % 2 ? k1 : k2, old * .8));
    }
    if (hi) { for (const u of [a + .04, z - .04]) { fine.bar(F.p(u, y0 - .02, out), F.p(u, y1 - .04, .02), .018, STEEL); fine.bar(F.p(u, y0 - .02, out), F.p(u, 2.1, .02), .014, STEEL); } fine.bar(F.p(a, y0 - .01, out), F.p(z, y0 - .01, out), .018, STEEL); }
  }
  // 1층 가게: 구운 방을 문 바로 안쪽에 두고, 안쪽 깊이는 셰이더가 시선 따라 계산 (textures.js interiorShader)
  const SPILL = { 0: '#a02a18', 1: '#7a4a24', 2: '#c9bda0', 4: '#8a7a5c', 5: '#8a6a34', 6: '#a9bcc4', 7: '#7a2a1c', 8: '#2a6a50', 9: '#8fc4b4', 10: '#7a4a24', 11: '#d8a870', 12: '#d8a850', 13: '#b8d4c8', 14: '#a88a64', 15: '#a8a498', 16: '#a02a18', 17: '#a8b8c8', 18: '#a03a18', 19: '#d89a94' };
  const MIRROR = new Set([4, 5, 6, 12, 14, 15, 18]), ANY = Array.from({ length: T.SHOP_N }, (_, i) => i).filter(shopOK), GOLDY = new Set([0, 8]);
  function shutter(F, a, z, y0, y1, d, k = pick(r, SHUT)) { panel(plain, F, a, z, y0, y1, d, mul(k, .75), 3, k); slab(paint, F, a, z, y0 - .05, y0 + .03, d - .02, d + .04, mul(k, .45), 'fb'); }
  function shopfront(F, u0, u1, shop, k, g0) {
    const red = GOLDY.has(shop), a = u0 + (red ? .3 : .16 + r() * .22), z = u1 - (red ? .3 : .16 + r() * .22), D = -.3, t = 2.72 + r() * .3, w = z - a;
    wallQ(plain, F, u0, a, 0, g0, 0, mul(k, .5), k); wallQ(plain, F, z, u1, 0, g0, 0, mul(k, .5), k); wallQ(plain, F, a, z, t, g0, 0, mul(k, .7), k);
    slab(plain, F, a, z, 0, .15, D, .04 + r() * .2, CONC, 'ft');
    if (shop === 3) {                                    // 내린 셔터: 전단지와 얼룩
      shutter(F, a, z, .16, t, -.14); for (const [p, q] of [[a, a + .07], [z - .07, z]]) slab(paint, F, p, q, .1, t, -.14, .01, STEEL, 'flr'); if (w > 3) slab(paint, F, (a + z) / 2 - .04, (a + z) / 2 + .04, .15, t, -.13, -.06, STEEL, 'flr');
      for (let i = 0; i < 3; i++) { const p = a + .2 + r() * (w - .9), y = .9 + r() * 1.2, s = .25 + r() * .4; kit.face(F, p, p + s, y, y + s * 1.2, -.075, WHITE, sub(K('poster'), r() * .5, r() * .5, .5 + r() * .5, .5 + r() * .5)); } return;
    }
    let uv = sub(T.shopUV(shop), .046, .04, .954, .752); if (MIRROR.has(shop) && r() < .5) uv = [uv[2], uv[1], uv[0], uv[3], uv[0], uv[5], uv[2], uv[7]];
    facade.face(F, a, z, .15, t, D, WHITE, uv);
    const c = col(SPILL[shop] || '#8a6a4a'), lo = mul(c, .3), hi = mul(c, 1.05); shade(glow, F.p(a, .15, 0), F.p(a, .15, D), F.p(a, t, D), F.p(a, t, 0), lo, hi); shade(glow, F.p(z, .15, D), F.p(z, .15, 0), F.p(z, t, 0), F.p(z, t, D), lo, hi); glow.quad(F.p(a, t, D), F.p(z, t, D), F.p(z, t, 0), F.p(a, t, 0), mul(c, .8));
    for (const [p, q] of [[a, a + .05], [z - .05, z]]) slab(paint, F, p, q, .15, t, D + .02, -.1, STEEL, 'flr');
    const v = r();
    if (red) {                                           // 금은방: 붉은·초록 기둥, 금테, 유리 진열창
      const pk = col(shop ? '#0f5a44' : '#a3150f'), gk = col('#d8a838'); for (const [x, y] of [[u0 + .02, a], [z, u1 - .02]]) { slab(paint, F, x, y, .1, t, 0, .14, pk, 'flr'); for (const q of [.1, .75, t - .3]) slab(paint, F, x - .03, y + .03, q, q + .13, 0, .19, gk, 'flrtb'); }
      slab(paint, F, a, z, t - .1, t, -.2, .1, gk, 'fb'); for (let i = 0; i < 3; i++) glow.bar(F.p(a, t - .03, .1 + i * .012), F.p(z, t - .03, .1 + i * .012), .01, col('#ffd070', 2.2));
      const m = r() < .5 ? a + w * .64 : a + w * .36, [p, q] = m > (a + z) / 2 ? [a + .04, m] : [m, z - .04]; slab(paint, F, p, q, .15, .8, -.1, .2, pk, 'flrt'); kit.face(F, p + .03, q - .03, .8, 1.3, .16, WHITE, K('gold')); kit.quad(F.p(p, .82, .18), F.p(q, .82, .18), F.p(q, .95, -.08), F.p(p, .95, -.08), WHITE, sub(K('gold'), 0, .1, 1, .5)); for (const e of [p, q]) slab(paint, F, e - .02, e + .02, .8, 1.34, -.1, .2, gk, 'flr'); slab(paint, F, p, q, 1.3, 1.36, -.1, .2, gk, 'flrtb');
    } else if (v < .24) {                                // 유리문: 문틀·손잡이·붙은 종이
      const f = pick(r, [col('#b8bec0'), col('#4a3424'), col('#2a4a44'), col('#a83028')]), n = Math.round(w / .95); for (let i = 0; i <= n; i++) { const u = a + w * i / n; slab(paint, F, u - .025, u + .025, .15, t, -.16, -.08, f, 'flr'); } for (const y of [.17, 2.18, t - .06]) slab(paint, F, a, z, y, y + .06, -.16, -.08, f, 'ftb');
      const d = a + w * Math.floor(n / 2) / n; for (const e of [-.1, .1]) tube(fine, F.p(d + e, .95, -.05), F.p(d + e, 1.4, -.05), .014, .014, col('#d8d8d0'), 5); for (let i = 0; i < 3; i++) { const u = a + .1 + r() * (w - .7), y = 1.2 + r() * .7; kit.face(F, u, u + .22 + r() * .2, y, y + .3, -.115, WHITE, sub(K('poster'), r() * .6, r() * .6, .6 + r() * .4, .6 + r() * .4)); }
    } else if (v < .4) shutter(F, a, z, t - .35 - r() * .75, t, -.1);
    else if (v < .53) { const e = w * (.16 + r() * .14); for (const [p, q] of [[a, a + e], [z - e, z]]) cut.face(F, p, q, .16, t, -.1, WHITE, sub(CUT.gate, 0, 0, .8, 1)); }   // 접이식 철문
    else if (v < .72) { const n = r() < .5 && FEAT.folk ? 'hang' : 'bags'; cut.face(F, a + .1, z - .1, t - 1, t, .02 - r() * .1, WHITE, CUT[n]); }   // 문 위에 매단 물건
    if (v > .4) { slab(paint, F, a - .05, z + .05, t - .02, t + .24, 0, .2, pick(r, SHUT), 'flrb'); }   // 셔터함
  }
  // ── 문 앞 물건 ──
  const G1 = ['#b0402c', '#2f5f8a', '#3c7a4a', '#c09a34', '#d8d4c8', '#4a4a52'].map(c => col(c));
  const kbox = (F, a, z, y0, y1, d0, d1, uv, k = WHITE) => { kit.face(F, a, z, y0, y1, d1, k, uv); const s = mul(k, .75); kit.quad(F.p(z, y0, d1), F.p(z, y0, d0), F.p(z, y1, d0), F.p(z, y1, d1), s, uv); kit.quad(F.p(a, y0, d0), F.p(a, y0, d1), F.p(a, y1, d1), F.p(a, y1, d0), s, uv); kit.quad(F.p(a, y1, d1), F.p(z, y1, d1), F.p(z, y1, d0), F.p(a, y1, d0), k, uv); };
  const third = (i, n) => sub(K(n), (i % 3) / 3, Math.floor(i / 3) % 3 / 3, (i % 3 + 1) / 3, (Math.floor(i / 3) % 3 + 1) / 3);
  const pot = (F, u, d, s) => { const p = F.p(u, 0, d), n = pick(r, ['bush', 'bush', 'snake', 'palm']), k = col(pick(r, ['#8a4c30', '#3f5f6a', '#b8b0a0', '#2a4a7a', '#c8c4b4'])); tube(prop, [p[0], .15, p[2]], [p[0], .15 + .42 * s, p[2]], .15 * s, .23 * s, k, 9); plant(p[0], .15 + .36 * s, p[2], (n === 'palm' ? 1.5 : 1) * s, WHITE, n); };
  const PROPS = {
    crates(F, u) { const n = 2 + Math.floor(r() * 4), k = pick(r, G1); for (let i = 0; i < n; i++) { const o = (r() - .5) * .05, y = .15 + i * .29; slab(prop, F, u + o, u + .56 + o, y, y + .27, .12, .52, mul(k, .85 + r() * .3), 'flrt'); for (const v of [.08, .17]) slab(prop, F, u + o + .05, u + .51 + o, y + v, y + v + .035, .52, .525, mul(k, .3), 'f'); } if (r() < .6) kit.quad(F.p(u, .16 + n * .29, .52), F.p(u + .56, .16 + n * .29, .52), F.p(u + .56, .26 + n * .29, .12), F.p(u, .26 + n * .29, .12), WHITE, sub(K('g2'), .02, .3, .32, .48)); return .7; },
    cartons(F, u) { let i = Math.floor(r() * 9); const n = 1 + Math.floor(r() * 2); for (let q = 0; q < n; q++) for (let y = .15, m = 1 + Math.floor(r() * 4); m--; y += .36) { const o = u + q * .52 + (r() - .5) * .05; kbox(F, o, o + .48, y, y + .35, .08, .48, third(i++, 'carton')); } return n * .52 + .1; },
    sacks(F, u) { const k = col(pick(r, ['#d8ccb0', '#c8b48a', '#e0dcd0'])); for (let i = 0; i < 3; i++) { const p = F.p(u + .25 + (i % 2) * .32, .15 + Math.floor(i / 2) * .3, .34); surf(prop, (s, t) => { const f = -s * 6.283, q = Math.sin(t * 3.14) ** .5; return [p[0] + Math.cos(f) * q * .24, p[1] + t * .46, p[2] + Math.sin(f) * q * .19]; }, 8, 4, mul(k, .8 + r() * .3)); } return .75; },
    gas(F, u) { for (let i = 0; i < 1 + r() * 2; i++) { const p = F.p(u + .2 + i * .38, 0, .28), k = col(pick(r, ['#2f7a5a', '#c87a2c', '#8a9298'])); tube(prop, [p[0], .15, p[2]], [p[0], .8, p[2]], .16, .16, k, 10); tube(prop, [p[0], .8, p[2]], [p[0], .92, p[2]], .16, .07, k, 10); tube(prop, [p[0], .92, p[2]], [p[0], 1.08, p[2]], .09, .09, mul(k, .6), 8); } return .8; },
    stools(F, u) { const k = pick(r, G1); for (let i = 0; i < 4 + r() * 5; i++) { const y = .15 + i * .07; slab(prop, F, u + .02 + i * .004, u + .34 + i * .004, y + .26, y + .3, .14, .46, k, 'flrt'); } for (const [x, d] of [[.04, .16], [.3, .16], [.04, .42], [.3, .42]]) slab(prop, F, u + x, u + x + .04, .15, .45, d, d + .04, mul(k, .7), 'flr'); return .5; },
    jugs(F, u) { for (let i = 0; i < 3 + r() * 4; i++) { const p = F.p(u + .16 + (i % 3) * .31, .15 + Math.floor(i / 3) * .46, .26), k = col('#5a9ac8', .8 + r() * .4); tube(prop, p, [p[0], p[1] + .34, p[2]], .135, .135, k, 9); tube(prop, [p[0], p[1] + .34, p[2]], [p[0], p[1] + .43, p[2]], .135, .04, k, 9); tube(prop, [p[0], p[1] + .43, p[2]], [p[0], p[1] + .46, p[2]], .035, .035, col('#e8e8e8'), 6, true); } return 1; },
    pots(F, u) { pot(F, u + .25, .32, .9 + r() * .5); if (r() < .6) pot(F, u + .72, .28, .6 + r() * .4); return .95; },
    bin(F, u) { const p = F.p(u + .3, 0, .32), k = col(pick(r, ['#2f6b4a', '#c9a02a', '#33415a'])); tube(prop, [p[0], .15, p[2]], [p[0], .82, p[2]], .2, .26, k, 10); tube(prop, [p[0], .82, p[2]], [p[0], .95, p[2]], .28, .16, mul(k, .7), 10, true); for (let i = 0; i < 2; i++) { const q = F.p(u + .62 + i * .3, .15, .3 + r() * .1); surf(prop, (s, t) => { const f = -s * 6.283, w = Math.sin(Math.min(1, t * 1.1) * 3.05) ** .6 * (1 + .12 * Math.sin(s * 31 + i)); return [q[0] + Math.cos(f) * w * .2, q[1] + t * .42, q[2] + Math.sin(f) * w * .18]; }, 9, 4, col('#141416')); } return 1.1; },
    shrine(F, u) {                                       // 바닥 사당: 붉은 상자 집과 전구
      const g = col('#d8a838'), k = col('#b01810'); slab(prop, F, u, u + .5, .15, .22, .04, .46, g, 'flrt'); slab(prop, F, u + .03, u + .08, .22, .62, .06, .42, k, 'flr'); slab(prop, F, u + .42, u + .47, .22, .62, .06, .42, k, 'flr'); glow.face(F, u + .06, u + .44, .22, .62, .08, col('#c02a14', .8)); prop.quad(F.p(u - .05, .6, .5), F.p(u + .55, .6, .5), F.p(u + .5, .84, .06), F.p(u, .84, .06), g); slab(prop, F, u - .05, u + .55, .57, .62, .04, .5, k, 'flr'); for (const e of [.12, .38]) { slab(glow, F, u + e - .02, u + e + .02, .24, .34, .36, .4, col('#ff5a28', 2.6), 'flrt'); } for (let i = 0; i < 5; i++) fine.bar(F.p(u + .22 + i * .015, .22, .34), F.p(u + .2 + i * .025, .46, .34), .004, col('#c8402a')); tube(prop, F.p(u + .25, .22, .34), F.p(u + .25, .29, .34), .045, .06, g, 8); return .65; },
    board(F, u) { const y = .15; for (const e of [0, 1]) prop.quad(F.p(u, y, .62 - e * .5), F.p(u + .5, y, .62 - e * .5), F.p(u + .5, y + .9, .4 - e * .02), F.p(u, y + .9, .4 - e * .02), DARK); kit.quad(F.p(u + .03, y + .06, .615), F.p(u + .47, y + .06, .615), F.p(u + .47, y + .86, .42), F.p(u + .03, y + .86, .42), WHITE, sub(K('poster'), r() * .3, r() * .3, .7, .75)); return .65; },
    rack(F, u) { const g = pick(r, ['g1', 'g3', 'goods', 'g2']), y = .15 + .35 + r() * .3; slab(prop, F, u, u + 1.05, y - .04, y, .05, .6, col('#8a6a48'), 'flrt'); for (const x of [.03, .98]) for (const d of [.08, .54]) slab(prop, F, u + x, u + x + .04, .15, y - .04, d, d + .04, STEEL, 'flr'); kit.quad(F.p(u, y + .02, .6), F.p(u + 1.05, y + .02, .6), F.p(u + 1.05, y + .42, .1), F.p(u, y + .42, .1), WHITE, sub(K(g), 0, 0, 1, .5)); slab(prop, F, u, u + 1.05, y, y + .42, .06, .1, col('#6a4a30'), 'lr'); return 1.2; },
    broom(F, u) { fine.bar(F.p(u + .1, .2, .25), F.p(u + .16, 1.5, .04), .013, col('#c8a060')); const p = F.p(u + .1, .15, .27); tube(prop, [p[0], .15, p[2]], [p[0], .5, p[2]], .12, .03, col('#b88a3c'), 6); const q = F.p(u + .42, 0, .25); tube(prop, [q[0], .15, q[2]], [q[0], .45, q[2]], .12, .16, pick(r, G1), 9); return .65; },
    cooler(F, u) { slab(prop, F, u, u + .8, .15, .75, .06, .56, col(pick(r, ['#c8281c', '#e4e4de', '#2a64a8'])), 'flrt'); slab(prop, F, u - .02, u + .82, .75, .84, .04, .58, col('#e8e8e2'), 'flrt'); kit.face(F, u + .1, u + .7, .25, .66, .565, WHITE, sub(K('goods'), 0, .5, .5, .75)); return .95; },
  };
  const FIT = { 0: ['pots', 'shrine'], 8: ['pots', 'shrine'], 1: ['sacks', 'rack', 'cartons'], 2: ['gas', 'stools', 'cooler'], 3: ['bin', 'cartons', 'broom'], 4: ['cartons', 'crates'], 5: ['crates', 'rack', 'crates'], 6: ['cooler', 'jugs', 'board'], 7: ['pots', 'board', 'pots'], 9: ['gas', 'stools', 'jugs'], 11: ['sacks', 'cartons', 'rack'], 12: ['rack', 'board'], 13: ['board', 'pots'], 15: ['stools', 'rack', 'broom'], 16: ['shrine', 'rack'], 18: ['cartons', 'pots'], 19: ['board', 'stools'] }, SOME = Object.keys(PROPS).filter(k => FEAT.folk || k !== 'shrine'); for (const k in FIT) FIT[k] = FIT[k].filter(n => SOME.includes(n));
  function doorstep(F, u0, u1, shop) {
    const half = Q.tier === 'phone'; for (const [a, z] of [[u0 + .06, u0 + (u1 - u0) * .34], [u0 + (u1 - u0) * .68, u1 - .06]]) { let u = a; for (let i = 0; i < 2 && u < z - .3; i++) if (r() < (half ? .4 : .72)) u += PROPS[r() < .65 && FIT[shop] ? pick(r, FIT[shop]) : pick(r, SOME)](F, u); }
  }
  // 바닥 쓰레기: 연석 밑에 몰린 낙엽·컵, 보도의 종이
  function litter(E, a, z, w, sw, RY) {
    for (let u = a + r() * 3; u < z - 1.4; u += (Q.tier === 'phone' ? 5 : 2.2) + r() * 5) { const g = r() < .72, l = .8 + r() * .7, d = g ? w - .5 : w + .5 + r() * Math.max(.1, sw - 1.4), y = g ? RY + .012 : .163, n = pick(r, ['litter1', 'litter2']), v = .5 + r() * .4, e = g ? .48 : .8; cut.quad(E.p(u + l, y, d), E.p(u, y, d), E.p(u, y, d + e), E.p(u + l, y, d + e), [v, v, v], sub(CUT[n], r() * .3, 0, .7 + r() * .3, .5 + r() * .3).map((q, i, A) => A[i])); 
      if (r() < .5) { const p = E.p(u + r(), 0, g ? w - .16 - r() * .2 : w + sw - .3), q = r() * 6, h = (g ? RY : .15) + .035; tube(prop, [p[0], h, p[2]], [p[0] + Math.cos(q) * .13, h, p[2] + Math.sin(q) * .13], .03, .036, col(pick(r, ['#e8e4d8', '#c8dce4', '#c84a3a', '#5a9a6a'])), 6); } }
  }
  // 밝기: 새 등·바랜 등·꺼진 등을 섞음
  const shine = () => { const v = r(); return v < .07 ? .13 : v < .3 ? .5 + r() * .25 : v < .82 ? .85 + r() * .3 : 1.3 + r() * .5; };
  // 같은 번호의 간판·가게가 가까이 겹치지 않게 고름
  const used = { h: [], v: [], s: [], shop: [] };
  const nameOf = (kind, n) => RG.signs[kind] || !T.SIGN_NAME[kind] ? n : T.SIGN_NAME[kind][n] ?? n;   // 상호를 종류별로 적은 지역은 다른 칸이라도 이름이 같으면 같은 간판으로 봄
  const pickAway = (kind, list, x, z, gap) => { let best = list[0], far = -1; const o = Math.floor(r() * list.length); for (let i = 0; i < list.length; i++) { const n = list[(o + i) % list.length]; let d = 1e9; for (const u of used[kind]) if (u[0] === nameOf(kind, n)) d = Math.min(d, Math.hypot(u[1] - x, u[2] - z)); if (d > gap) { best = n; far = d; break; } if (d > far) { far = d; best = n; } } if (far >= 0 && far < 14 && ['h', 'v'].includes(kind) && !RG.signs[kind]) { const all = kind === 'h' ? ALLH : ALLV.slice(0, list.every(n => n < T.SIGN.vCut) ? T.SIGN.vCut : T.SIGN.V); if (list.length < all.length) return pickAway(kind, all, x, z, gap); }   // 같은 이름만 남았으면 다른 종류의 이름을 씀
    used[kind].push([nameOf(kind, best), x, z]); return best; };
  const upto = (n, a = 0) => Array.from({ length: n - a }, (_, i) => a + i), ALLH = upto(T.SIGN.H), ALLV = upto(T.SIGN.V);
  const hFor = (shop, F, u, own = .75) => { const p = F.p(u, 0, 0), l = T.SIGN_FOR[shop]?.[0]; return pickAway('h', l && r() < own ? l : ALLH, p[0], p[2], l ? 34 : 60); };
  const vFor = (shop, F, u, all) => { const p = F.p(u, 0, 0), l = T.SIGN_FOR[shop]?.[1]; return pickAway('v', all || (l && r() < .6 ? l : ALLV), p[0], p[2], 60); };
  // 가로 간판: 앞으로 나온 상자, 테두리, 받침. 번호가 hCut 이상이면 판 앞에 글자만 띄움
  function hSign(F, m, y, w, d = 0, big, n = Math.floor(r() * T.SIGN.hCut), k = shine()) {
    const h = w / 4.1, dp = big ? .34 : .1 + r() * .24, f = pick(r, [DARK, STEEL, col('#8a6a2a'), col('#7a1a14')]), open = n >= T.SIGN.hCut, K3 = [k, k, k];
    if (open) { const bk = pick(r, [col('#3a0c0a'), col('#0c2a22'), col('#141418'), col('#2a1a40')]); slab(paint, F, m - w / 2, m + w / 2, y, y + h, d, d + .07, bk); signs.face(F, m - w / 2 + .05, m + w / 2 - .05, y + .03, y + h - .03, d + .1, mul(K3, .3), T.hSignUV(n)); signs.face(F, m - w / 2 + .05, m + w / 2 - .05, y + .03, y + h - .03, d + .2, K3, T.hSignUV(n)); if (r() < .6) for (const v of [y, y + h]) glow.bar(F.p(m - w / 2, v, d + .1), F.p(m + w / 2, v, d + .1), .02, pick(r, NEON)); return h; }
    slab(paint, F, m - w / 2, m + w / 2, y, y + h, d, d + dp, mul(f, .8)); signs.face(F, m - w / 2 + .05, m + w / 2 - .05, y + .05, y + h - .05, d + dp + .012, K3, T.hSignUV(n));
    for (const [a, z, b, t] of [[m - w / 2, m + w / 2, y, y + .06], [m - w / 2, m + w / 2, y + h - .06, y + h]]) slab(fine, F, a, z, b, t, d + dp, d + dp + .035, f, 'ftb');
    if (r() < .3) for (let u = m - w / 2 + .5; u < m + w / 2; u += 1.1) { fine.bar(F.p(u, y + h, d + .05), F.p(u, y + h + .22, d + dp + .5), .014, DARK); slab(fine, F, u - .1, u + .1, y + h + .16, y + h + .24, d + dp + .42, d + dp + .56, DARK); glow.quad(F.p(u - .08, y + h + .155, d + dp + .43), F.p(u + .08, y + h + .155, d + dp + .43), F.p(u + .08, y + h + .155, d + dp + .55), F.p(u - .08, y + h + .155, d + dp + .55), col('#ffe8c0', 3)); }   // 위에서 비추는 등
    return h;
  }
  // 도로 쪽으로 돌출한 간판 (양면)
  function bladeSign(F, u, y, h, w, d0, uvs, neon, t = .12, open = false, v0 = shine()) {
    const f = pick(r, [DARK, STEEL, col('#5a1a14'), col('#7a5c22')]), d1 = d0 + w, e = open ? .05 : t + .012, k = [v0, v0, v0], P = (s, d, v) => F.p(u + s, v, d);
    if (open) for (const d of [d0, d1]) fine.bar(P(0, d, y - .1), P(0, d, y + h + .1), .028, STEEL); else { slab(paint, F, u - t, u + t, y, y + h, d0, d1, f); paint.quad(P(t, d0, y), P(-t, d0, y), P(-t, d0, y + h), P(t, d0, y + h), f); }
    uvs.forEach((uv, i) => { const a = y + h * i / uvs.length + .05, z = y + h * (i + 1) / uvs.length - .05; signs.quad(P(e, d1 - .05, a), P(e, d0 + .05, a), P(e, d0 + .05, z), P(e, d1 - .05, z), k, uv); signs.quad(P(-e, d0 + .05, a), P(-e, d1 - .05, a), P(-e, d1 - .05, z), P(-e, d0 + .05, z), k, uv); });
    for (const s of [-e, e]) for (const v of [y + .025, y + h - .025]) fine.bar(P(s, d0, v), P(s, d1, v), .03, f);
    for (const v of [y + h * .15, y + h * .85]) { fine.bar(P(0, 0, v), P(0, d0, v), .035, STEEL); fine.bar(P(0, 0, v + .5), P(0, d0 + w * .3, v), .018, STEEL); }
    if (neon) for (const d of [d0 - .04, d1 + .04]) glow.bar(P(0, d, y), P(0, d, y + h), .022, neon);
  }
  // 큰 간판 탑: 철골에 가로 간판을 층층이 단 형태
  function signTower(F, u, y, W, n) {
    const h = W / 4 + .02, H = h * n, d0 = .55;
    cut.quad(F.p(u, y - .6, d0 - .4), F.p(u, y - .6, d0), F.p(u, y + H + .7, d0), F.p(u, y + H + .7, d0 - .4), WHITE, CUT.truss);
    for (let i = 0; i < n; i++) { const w = W * (i % 2 ? .82 : 1); bladeSign(F, u, y + i * (h + .06), w / 4, w, d0, [T.hSignUV(hFor(-1, F, u))], 0, .14); }
    for (const s of [-1, 1]) fine.bar(F.p(u + s * 1.6, y + H + 1.2, 0), F.p(u, y + H * .9, d0 + W * .8), .02, STEEL);
  }
  function balcony(F, a, z, y, trim) {
    const n = r() < .45 ? 'iron' : r() < .7 ? 'bars' : 'diag', rep = (z - a) / 4;
    slab(plain, F, a, z, y - .1, y + .06, 0, .92, trim, 'flrb'); plain.quad(F.p(a, y + .06, .92), F.p(z, y + .06, .92), F.p(z, y + .06, 0), F.p(a, y + .06, 0), mul(trim, .7));
    sheet(F, a, z, y + .06, y + 1, .88, n, WHITE, rep); for (const u of [a + .03, z - .03]) sheetSide(F, u, y + .06, y + 1, 0, .88, n);
    fine.bar(F.p(a, y + 1, .88), F.p(z, y + 1, .88), .028, col('#3a352f'));
    const q = r(); if (q < .4) sheet(F, a + .15, z - .15, y + 1, y + 1.95, .55, 'wash', WHITE, rep); else if (q < .75) for (let j = 0; j < 3; j++) { const u = a + .4 + r() * (z - a - .8), p = F.p(u, 0, .66); plant(p[0], y + .2, p[2], .55 + r() * .4); tube(fine, [p[0], y + .06, p[2]], [p[0], y + .32, p[2]], .1, .14, col('#8a4c30'), 6); }
    if (r() < .22) sheet(F, a, a + .9, y - .9, y + .2, .94, 'vine');
  }
  // 위층 한 칸 (style: 0 중국·포르투갈식, 1 60년대 콘크리트 날개, 2 상가주택, 3 유리, 4 옛 호텔)
  function upper(F, u0, u1, y, fh, style, k, trim, f, top, lv) {
    const w = u1 - u0, y1 = y + fh; setMood(F, y);
    if (style === 0) {
      const n = w > 3.3 ? 3 : 2, s = w / n, ww = Math.min(.95, s * .62), arch = f === 0, ops = [];
      for (let i = 0; i < n; i++) { const m = u0 + s * (i + .5), c = r(); ops.push({ a: m - ww / 2, z: m + ww / 2, b: y + .42, t: y + Math.min(2.75, fh - .5), arch, n: c < .3 ? 'lv2' : arch ? (r() < .5 ? 'f1' : 'f0') : winName(.5), k: c < .3 ? lv : WHITE, c }); }
      wall(plain, F, u0, u1, y, y1, ops, k, .22);
      for (const o of ops) { sill(F, o.a, o.z, o.b, trim); if (o.c > .55 && s > ww * 1.75) for (const [a, z] of [[o.a - ww * .42, o.a - .02], [o.z + .02, o.z + ww * .42]]) { kit.face(F, a, z, o.b + .02, o.t - (arch ? .42 : 0), .05, lv, K('lv1')); } if (!arch) { slab(fine, F, o.a - .1, o.z + .1, o.t + .1, o.t + .2, 0, .16, trim, 'flrt'); } }
    } else if (style === 1) {
      const a = u0 + .32, z = u1 - .32, m = (a + z) / 2, brk = f % 2 === lv.odd, t = y + fh - .5;
      const ops = brk ? [{ a, z: m - .1, b: y + .5, t, n: 'block', uv: sub(K('block'), 0, 0, .75, 1), rev: .1 }, { a: m + .1, z, b: y + .9, t, n: winName(.55) }] : [{ a, z: m - .03, b: y + .9, t, n: winName(.55) }, { a: m + .03, z, b: y + .9, t, n: winName(.45) }];
      wall(plain, F, u0, u1, y, y1, ops, k, .28);
      const nf = 6; for (let i = 0; i <= nf; i++) { const u = u0 + .18 + (w - .36) * i / nf; slab(plain, F, u - .045, u + .045, y + .1, y1 - .12, 0, .42, trim, 'flr'); }
      slab(plain, F, u0, u1, y + .66, y + .78, 0, .3, trim, 'ftb');
    } else if (style === 6) {                            // 30년대 유선형: 가로로 긴 창과 겹겹 처마
      const a = u0 + .16, z = u1 - .16, b = y + 1.02, t = y + fh - .72; wall(plain, F, u0, u1, y, y1, [{ a, z: (a + z) / 2 - .02, b, t, n: winName(.5) }, { a: (a + z) / 2 + .02, z, b, t, n: winName(.5) }], k, .24);
      slab(plain, F, u0, u1, t + .06, t + .17, 0, .55, trim, 'ftb'); slab(plain, F, u0, u1, b - .16, b - .04, 0, .2, trim, 'ftb'); for (const q of [.3, .48, .66]) slab(plain, F, u0, u1, y + q, y + q + .05, 0, .06, mix(k, trim, .7), 'ftb');
    } else if (style === 7) {                            // 낡은 목조 덧창집: 널빤지·함석 땜질
      const n = w > 3.4 ? 3 : 2, s = w / n, ops = []; for (let i = 0; i < n; i++) { const m = u0 + s * (i + .5), q = Math.min(.5, s * .4), c = r(); ops.push({ a: m - q, z: m + q, b: y + (c < .3 ? .15 : .85), t: y + Math.min(2.7, fh - .45), n: c < .62 ? 'lv2' : winName(.6), k: c < .62 ? mul(lv, .7 + r() * .5) : WHITE }); }
      wall(plain, F, u0, u1, y, y1, ops, k, .16); for (const o of ops) { slab(plain, F, o.a - .07, o.z + .07, o.b - .08, o.b, 0, .09, lv, 'flrt'); if (o.n !== 'lv2') { const F2 = new Frame(...(p => [p[0], p[2]])(F.p(o.a, 0, .02)), F.rx * .5 + F.nx * -.86, F.rz * .5 + F.nz * -.86); kit.face(new Frame(F2.x - F2.rx * .45, F2.z - F2.rz * .45, F2.rx, F2.rz), 0, .45, o.b, o.t, 0, lv, K('lv1')); } }
      if (r() < .5) lay(4, () => { const d = .75, a = u0 + .1, z = u1 - .1, t = y + fh - .34, e = w / 2.4, q = [F.p(a, t - .34, d), F.p(z, t - .34, d), F.p(z, t, .02), F.p(a, t, .02)], tk = pick(r, TIN); plain.quad(...q, tk, [0, 0, e, 0, e, .35, 0, .35]); plain.quad(q[1], q[0], q[3], q[2], mul(tk, .4), [0, 0, e, 0, e, .35, 0, .35]); });
      if (r() < .35) { const a = u0 + r() * w * .5; panel(plain, F, a, a + w * (.25 + r() * .25), y + .1, y + 1 + r() * (fh - 1.4), .045, pick(r, TIN), r() < .6 ? 4 : 7); }
    } else if (style === 8) {                            // 60년대 격자: 깊은 칸과 색 타일 허리벽
      const n = Math.max(3, Math.round(w / 1.15)), s = w / n, ops = []; for (let i = 0; i < n; i++) ops.push({ a: u0 + s * i + .07, z: u0 + s * (i + 1) - .07, b: y + 1.1, t: y + fh - .5, n: winName(.45) });
      wall(plain, F, u0, u1, y, y1, ops, k, .12); panel(plain, F, u0 + .05, u1 - .05, y + .16, y + 1, .02, lv, 5);
      for (let i = 0; i <= n; i++) slab(plain, F, u0 + s * i - .05, u0 + s * i + .05, y + .06, y1 - .3, 0, .5, trim, 'flr'); for (const q of [y + .04, y + 1.02, y1 - .4]) slab(plain, F, u0, u1, q, q + .1, 0, .5, trim, 'ftb');
    } else if (style === 3) {
      const c = r() < .5, uv = K('cw'); kit.face(F, u0, u1, y, y1, 0, WHITE, c ? uv : [uv[2], uv[1], uv[0], uv[3], uv[0], uv[5], uv[2], uv[7]]);
      for (let i = 0; i < 4; i++) slab(paint, F, u0 + w * i / 4 - .03, u0 + w * i / 4 + .03, y, y1, 0, .12, col('#8f979b'), 'flr'); slab(paint, F, u0, u1, y - .05, y + .05, 0, .16, col('#8f979b'), 'ftb');
    } else if (style === 4) {
      const n = w > 3.2 ? 2 : 1, s = w / n, ops = []; for (let i = 0; i < n; i++) { const m = u0 + s * (i + .5); ops.push({ a: m - .56, z: m + .56, b: y + 1, t: y + Math.min(2.55, fh - .55), n: winName(.4) }); }
      wall(plain, F, u0, u1, y, y1, ops, k, .2);
      for (const o of ops) { slab(plain, F, o.a - .18, o.z + .18, o.t + .1, o.t + .2, 0, .5, trim, 'flrtb'); sill(F, o.a, o.z, o.b, trim); for (const u of [o.a - .2, o.z + .1]) slab(plain, F, u, u + .1, o.b - .7, o.t + .1, 0, .14, trim, 'flr'); if (r() < .6) aircon(F, o.a + .12, y + .22); }
    } else {
      const q = r(), a = u0 + .35, z = u1 - .35, m = (a + z) / 2;
      if (q < .36) {                                     // 발코니와 문
        wall(plain, F, u0, u1, y, y1, [{ a, z: a + .95, b: y + .08, t: y + 2.4, n: r() < .4 ? 'lv2' : winName(.6), k: r() < .4 ? lv : WHITE }, { a: a + 1.05, z, b: y + .9, t: y + 2.4, n: winName(.6) }], k, .18); balcony(F, u0 + .18, u1 - .18, y, trim);
      } else {
        const ops = [{ a, z: m - .04, b: y + .85, t: y + fh - .75, n: winName(.5) }, { a: m + .04, z, b: y + .85, t: y + fh - .75, n: winName(.5) }]; wall(plain, F, u0, u1, y, y1, ops, k, .18); sill(F, a, z, y + .85, trim); slab(plain, F, a - .15, z + .15, y + fh - .68, y + fh - .58, 0, .45, trim, 'flrtb');
        if (q < .7) { const e = .42; sheet(F, a - .08, z + .08, y + .72, y + fh - .7, e, 'cage'); for (const u of [a - .08, z + .08]) sheetSide(F, u, y + .72, y + fh - .7, 0, e, 'cage', WHITE, .25); cut.quad(F.p(a - .08, y + .74, 0), F.p(z + .08, y + .74, 0), F.p(z + .08, y + .74, e), F.p(a - .08, y + .74, e), WHITE, sub(CUT.cage, 0, 0, 1, .25)); if (r() < .5) { const p = F.p(a + .3 + r(), 0, .24); plant(p[0], y + .8, p[2], .5); } }
      }
    }
    if (style !== 3 && style !== 4 && style !== 8) { const q = r(), n = q < .58 ? 0 : q < .88 ? 1 : 2, a = u0 + .2 + r() * Math.max(.1, w - 1.3 - (n > 1 ? .9 : 0)); for (let i = 0; i < n; i++) aircon(F, a + i * (.9 + r() * .1), y + .02 + r() * .22 + (i && r() < .5 ? .62 : 0)); }
  }
  // 옥상 난간벽: 평평·계단·곡선·난간동자
  function parapet(F, len, h, style, k, trim) {
    const q = style === 3 ? 0 : r(), w = Math.min(len * .72, 7), a = (len - w) / 2, back = -.2;
    mould(plain, F, 0, len, h - .36, CORNICE, trim, true);
    if (style === 0) for (let u = .15; u < len - .1; u += .42) slab(fine, F, u, u + .14, h - .5, h - .34, 0, .17, trim, 'flrb');
    const base = q > .72 ? .28 : .85; wallQ(plain, F, 0, len, h, h + base, 0, mul(k, .8), k); plain.quad(F.p(len, h, back), F.p(0, h, back), F.p(0, h + base, back), F.p(len, h + base, back), mul(k, .6)); slab(plain, F, 0, len, h + base, h + base + .08, back - .04, .06, trim, 'flrt');
    if (q > .72) { const n = Math.min(26, Math.round(len / .42)); for (let i = 0; i < n; i++) { const p = F.p(len * (i + .5) / n, 0, -.08); tube(fine, [p[0], h + .36, p[2]], [p[0], h + .58, p[2]], .1, .05, trim, 5); tube(fine, [p[0], h + .58, p[2]], [p[0], h + .8, p[2]], .05, .08, trim, 5); } slab(plain, F, 0, len, h + .8, h + .92, back, .05, trim); }
    else if (q > .42) {                                  // 가운데가 솟은 곡선 박공
      const n = 12, Y = s => h + base + .06 + (style === 0 ? 1.15 : .8) * Math.pow(Math.sin(s * Math.PI), .75) * (1 - .22 * Math.cos((s - .5) * Math.PI * 4)) / 1.0;
      for (let i = 0; i < n; i++) { const s = i / n, t = (i + 1) / n, u = a + w * s, v = a + w * t, p = Y(s), e = Y(t), b = h + base; plain.quad(F.p(u, b, 0), F.p(v, b, 0), F.p(v, e, 0), F.p(u, p, 0), k, [u / 3, 0, v / 3, 0, v / 3, (e - b) / 3, u / 3, (p - b) / 3]); plain.quad(F.p(v, b, back), F.p(u, b, back), F.p(u, p, back), F.p(v, e, back), mul(k, .6)); plain.quad(F.p(u, p, .07), F.p(v, e, .07), F.p(v, e, back), F.p(u, p, back), trim); plain.quad(F.p(u, p - .12, .07), F.p(v, e - .12, .07), F.p(v, e, .07), F.p(u, p, .07), trim); }
      surf(plain, (s, t) => F.p(len / 2 + Math.cos((s) * 6.283) * .3 * t, h + base + .52 + Math.sin(s * 6.283) * .3 * t, .1 - .04 * t), 10, 1, trim);
    } else if (q > .22) { let b = h + base; for (const [f, e] of [[1, .45], [.6, .4], [.26, .34]]) { const p = w * f; slab(plain, F, len / 2 - p / 2, len / 2 + p / 2, b, b + e, back, 0, k); slab(plain, F, len / 2 - p / 2 - .05, len / 2 + p / 2 + .05, b + e - .08, b + e, back - .03, .06, trim, 'flrtb'); b += e; } }
  }
  // 경사 지붕: 길 쪽으로 내려오는 기와 면과 용마루. 뒤쪽은 거리에서 보이지 않아 낮은 면으로 닫음
  function pitched(F, len, h, pts, trim) {
    let D = 1.2; for (let d = 1.6; d <= 4; d += .4) { if (![.25, len / 2, len - .25].every(u => { const p = F.p(u, 0, -d); return inPoly(p[0], p[2], pts); })) break; D = d; }
    const k = pick(r, ROOFS), y = h + D * .62, o = .55, e = h - .12, s = D / 2.4, q = len / 2.4;
    lay(4, () => { plain.quad(F.p(0, e, o), F.p(len, e, o), F.p(len, y, -D), F.p(0, y, -D), k, [0, 0, q, 0, q, s, 0, s]); plain.quad(F.p(len, h, -D * 1.9), F.p(0, h, -D * 1.9), F.p(0, y, -D), F.p(len, y, -D), mul(k, .7), [0, 0, q, 0, q, s, 0, s]); });
    plain.quad(F.p(len, e - .02, o), F.p(0, e - .02, o), F.p(0, h - .1, 0), F.p(len, h - .1, 0), mul(trim, .45)); slab(plain, F, 0, len, e - .1, e + .03, o - .05, o + .04, mul(k, .7), 'ftblr'); slab(plain, F, 0, len, y - .06, y + .16, -D - .14, -D + .14, mul(k, .85), 'flrt');
    for (const u of [0, len]) { const a = F.p(u, h - .1, 0), b = F.p(u, h - .1, -D * 1.9), c = F.p(u, y, -D); for (const v of u ? [[b, a, c]] : [[a, b, c]]) plain.quad(v[0], v[1], v[2], v[2], mul(trim, .8)); }
    mould(plain, F, 0, len, h - .42, BAND, trim, true);
  }
  // 옥상 물건: 물탱크·함석 창고·접시 안테나
  function clutter(F, len, h, pts, k) {
    const ok = (u, d) => { const p = F.p(u, 0, d); return inPoly(p[0], p[2], pts); }, u = .8 + r() * Math.max(.1, len - 3.4);
    if (r() < .6 && ok(u, -2.6) && ok(u + 1.4, -1)) for (let j = 0; j < (r() < .5 ? 2 : 1); j++) { const p = F.p(u + j * 1.35, 0, -1.7), c = pick(r, ['#b9c1c4', '#3f6f98', '#c2baa6', '#8a9a9c']); for (const [x, z] of [[-.5, -.5], [.5, -.5], [-.5, .5], [.5, .5]]) fine.bar([p[0] + x, h, p[2] + z], [p[0] + x, h + 1, p[2] + z], .035, STEEL); tube(paint, [p[0], h + 1, p[2]], [p[0], h + 2.45, p[2]], .6, .6, col(c), 12); tube(paint, [p[0], h + 2.45, p[2]], [p[0], h + 2.7, p[2]], .6, .16, col(c), 12, true); for (const y of [1.4, 1.95]) tube(fine, [p[0], h + y, p[2]], [p[0], h + y + .05, p[2]], .625, .625, mul(col(c), .7), 12); }
    if (r() < .4 && ok(.3, -4) && ok(Math.min(len - .3, 3.2), -1.4) && len > 3.4) {
      const a = .3, z = Math.min(len - .3, 3.6), y = h + 2.3; wallQ(plain, F, a, z, h, y, -1.4, mul(k, .6), mul(k, .8)); slab(plain, F, a, z, h, y, -3.8, -1.4, mul(k, .7), 'lr'); kit.face(F, a + .5, a + 1.3, h + .1, h + 2, -1.38, WHITE, K(r() < .4 ? 'w0' : 'lv2'));
      lay(4, () => { const e = (z - a) / 2.4; plain.quad(F.p(a - .3, y - .05, -1), F.p(z + .3, y - .05, -1), F.p(z + .3, y + .5, -4), F.p(a - .3, y + .5, -4), pick(r, TIN), [0, 0, e, 0, e, 1.3, 0, 1.3]); plain.quad(F.p(z + .3, y - .07, -1), F.p(a - .3, y - .07, -1), F.p(a - .3, y + .48, -4), F.p(z + .3, y + .48, -4), mul(CREAM, .4), [0, 0, e, 0, e, 1.3, 0, 1.3]); });
    }
    if (r() < .5) { const v = .4 + r() * (len - .8), p = F.p(v, h + 1.55, -.1), n = F.p(v + .4, h + 1.95, .3); fine.bar(F.p(v, h + .8, -.1), p, .03, STEEL); const A = new Frame(n[0], n[2], F.rx * .8 - F.nx * .6, F.rz * .8 - F.nz * .6), s = .42; cut.quad(A.p(-s, n[1] - s * 1.2, .35), A.p(s, n[1] - s * 1.2, .35), A.p(s, n[1] + s * .8, -.2), A.p(-s, n[1] + s * .8, -.2), WHITE, CUT.dish); }
    if (r() < .35) { const p = F.p(len * r(), 0, -.4); fine.bar([p[0], h, p[2]], [p[0], h + 3.6, p[2]], .025, STEEL); for (let j = 0; j < 5; j++) fine.bar([p[0] - .5 + j * .06, h + 2.6 + j * .2, p[2]], [p[0] + .5 - j * .06, h + 2.6 + j * .2, p[2]], .011, STEEL); }
  }

  // ── 앞면 한 줄: 집마다 따로 만든 상가주택 ──
  const WALLS = HUE.walls.map(c => col(c)), TILES = HUE.tiles.map(c => col(c));
  const seen = { look: [], wall: [], crown: [] }, fresh = (key, list, keep) => { let v; for (let i = 0; i < 20; i++) { v = pick(r, list); if (!seen[key].includes(v)) break; } seen[key].push(v); if (seen[key].length > keep) seen[key].shift(); return v; };
  const TOPS = [0, 1, 2, 5, 7].filter(i => RG.signs.shapes.includes(i)); if (!TOPS.length) TOPS.push(RG.signs.shapes[0] ?? 0); const BIG = RG.signs.mega, DENSE = RG.signs.density;
  const air = [], mega = [];                             // 이미 걸린 돌출 간판 (서로 겹치지 않게)
  const fits = (F, u, y0, y1, gap, reach) => { const p = F.p(u, 0, 0); if (air.some(o => Math.hypot(o[0] - p[0], o[1] - p[2]) < gap && y0 < o[3] + .15 && y1 > o[2] - .15)) return false; const q = F.p(u, 0, reach); if (blocked(q[0], q[2])) return false; air.push([p[0], p[2], y0, y1]); return true; };
  const megaBag = [28, 4, 30, 11, 32, 20, 34, 1, 29, 16, 36, 5, 31, 13, 38, 19, 33, 8, 35, 0, 37, 22, 39, 9]; let megaN = 0;   // 글자판과 조명판을 번갈아, 겹치지 않게
  // 초대형 세로 간판: 철골 상자, 띄운 글자, 겹 네온 테두리, 머리 장식
  function megaSign(F, u, y, H, W, d0, shop) {
    const d1 = d0 + W, t = .2, P = (s, d, v) => F.p(u + s, v, d), bk = pick(r, [col('#7a0c0a'), col('#0c3a2c'), col('#141420'), col('#8a1a10'), col('#26103a')]), n = megaBag[megaN++ % megaBag.length], flat = n < T.SIGN.vCut, [e1, e2] = [pick(r, NEON), pick(r, NEON)], b = 1.25 + r() * .4;
    slab(paint, F, u - t, u + t, y, y + H, d0, d1, bk); paint.quad(P(t, d0, y), P(-t, d0, y), P(-t, d0, y + H), P(t, d0, y + H), bk);
    for (const s of [-1, 1]) {
      const q = (o, a, z, l, h, k, uv) => { const A = P(s * o, z, l), B = P(s * o, a, l), C = P(s * o, a, h), D = P(s * o, z, h); s > 0 ? signs.quad(A, B, C, D, k, uv) : signs.quad(B, A, D, C, k, uv); };
      if (flat) q(t + .03, d0 + .14, d1 - .14, y + .35, y + H - .35, mul([b, b, b], .8), T.vSignUV(n)); else q(t + .05, d0 + .14, d1 - .14, y + .35, y + H - .35, mul([b, b, b], .3), T.vSignUV(n)); if (!flat) q(t + .2, d0 + .14, d1 - .14, y + .35, y + H - .35, [b, b, b], T.vSignUV(n));   // 뒤 글자는 옆판처럼 어둡게
      for (const [o, k, i] of [[.06, e1, 0], [.17, e2, 1]]) { const w = t + .05 + i * .02; for (const [A, B] of [[[d0 + o, y + o], [d0 + o, y + H - o]], [[d1 - o, y + o], [d1 - o, y + H - o]], [[d0 + o, y + o], [d1 - o, y + o]], [[d0 + o, y + H - o], [d1 - o, y + H - o]]]) glow.bar(P(s * w, A[0], A[1]), P(s * w, B[0], B[1]), .028, k); }
    }
    const m = (d0 + d1) / 2, S = W * .62, sh = T.sSignUV(pickAway('s', TOPS, ...(p => [p[0], p[2]])(F.p(u, 0, 0)), 70)); for (const s of [-1, 1]) { const o = s * .06, A = P(o, m + S / 2, y + H + .08), B = P(o, m - S / 2, y + H + .08), C = P(o, m - S / 2, y + H + .08 + S), D = P(o, m + S / 2, y + H + .08 + S); s > 0 ? signs.quad(A, B, C, D, [b, b, b], sh) : signs.quad(B, A, D, C, [b, b, b], sh); }
    for (let v = y + .6; v < y + H; v += 1.9) { fine.bar(P(0, 0, v), P(0, d0, v), .05, STEEL); fine.bar(P(0, 0, v + .9), P(0, d0, v), .03, STEEL); } for (const e of [-1, 1]) fine.bar(F.p(u + e * 1.8, y + H + .6, 0), P(0, d0 + W * .7, y + H - .1), .02, STEEL);
    cut.quad(P(0, d0 - .5, y - .5), P(0, d0, y - .5), P(0, d0, y + H), P(0, d0 - .5, y + H), WHITE, [CUT.truss[0], 0, CUT.truss[2], 0, CUT.truss[2], CUT.truss[5], CUT.truss[0], CUT.truss[5]].map((c, i) => i % 2 && i < 4 ? CUT.truss[1] : c));
    const p = F.p(u, 0, d0 + W + 1.4); pools.push([p[0], p[2], F, 8.5, 3.4, pick(r, POOL), 1.1]);
  }
  // 둥근 등판·모양 네온
  function shapeSign(F, u, y, S, d0, n) {
    const P = (s, d, v) => F.p(u + s, v, d), b = Math.max(.5, shine()), cutOut = T.SIGN.sCut.includes(n), e = cutOut ? .03 : .09, uv = T.sSignUV(n);
    for (const s of [-1, 1]) { const o = s * e, A = P(o, d0 + S, y), B = P(o, d0, y), C = P(o, d0, y + S), D = P(o, d0 + S, y + S); s > 0 ? signs.quad(A, B, C, D, [b, b, b], uv) : signs.quad(B, A, D, C, [b, b, b], uv); }
    if (n === 0 || n === 4) tube(paint, P(-e + .005, d0 + S / 2, y + S / 2), P(e - .005, d0 + S / 2, y + S / 2), S * .485, S * .485, DARK, 18); else if (n === 8) slab(paint, F, u - e + .005, u + e - .005, y + .01, y + S - .01, d0 + .01, d0 + S - .01, DARK, 'flrtb');
    fine.bar(P(0, 0, y + S * .8), P(0, d0 + .1, y + S * .8), .025, STEEL); fine.bar(P(0, 0, y + S * .3), P(0, d0 + .1, y + S * .3), .025, STEEL);
  }
  // 옥상 광고판
  function roofBoard(F, L, h) {
    const w = Math.min(L - .4, 8.5), m = L / 2, y = h + 1.7, n = hFor(-1, F, m), H = hSign(F, m, y, w, -.5, true, n, .9 + r() * .5); for (let i = 0; i <= 4; i++) { const u = m - w / 2 + .1 + (w - .2) * i / 4; fine.bar(F.p(u, h, -.6), F.p(u, y + H, -.6), .045, STEEL); fine.bar(F.p(u, y + H * .8, -.6), F.p(u, h, -2.2), .035, STEEL); } for (const v of [h + .6, h + 1.4]) fine.bar(F.p(m - w / 2, v, -.6), F.p(m + w / 2, v, -.6), .03, STEEL);
  }
  // 드러난 옆벽: 바랜 벽 광고·덩굴·땜질·배관
  function sideWall(F, len, h) {
    const w = Math.min(len * .72, 7.5); if (h > 7 && w > 3) { const m = len / 2, y = 4 + r() * (h - 4 - w / 4 - 1), v = .10 + r() * .07; panel(plain, F, m - w / 2 - .2, m + w / 2 + .2, y - .2, y + w / 4 + .2, .012, pick(r, WALLS), 0); signs.face(F, m - w / 2, m + w / 2, y, y + w / 4, .02, [v, v * .93, v * .8], T.hSignUV(hFor(-1, F, m) % T.SIGN.hCut)); }
    for (let i = 0; i < 3; i++) { const a = .2 + r() * (len - 1.6), y = .3 + r() * (h - 2.4), z = Math.min(len - .1, a + .8 + r() * 1.8); if (r() < .6) panel(plain, F, a, z, y, y + .7 + r() * 1.5, .018 + i * .003, pick(r, [CONC, TIN[0], TIN[3]]), pick(r, [6, 4, 2])); }
    if (r() < .6) { const s = 2 + r() * 2.4, a = r() * Math.max(.1, len - s); cut.face(F, a, a + s, h - s + .4, h + .5, .12, [.75, .8, .75], CUT.vine); cut.face(F, a + s * .4, a + s * 1.2, h - s * 1.5, h - s * .4, .16, [.6, .7, .6], CUT.vine); }
    for (let i = 0; i < 3; i++) { const u = .2 + r() * (len - .4); tube(fine, F.p(u, .1, .07), F.p(u, h - r() * 3, .07), .035 + r() * .03, .035, col(pick(r, ['#8a867b', '#6a7a7a', '#b8b0a0'])), 5); } for (let y = 4.4; y < h - 1.6; y += 3.4) { if (len > 2.2 && r() < .7) aircon(F, .3 + r() * (len - 1.6), y); if (len > 3 && r() < .6) { const a = .4 + r() * (len - 1.6); kit.face(F, a, a + .85, y + .9, y + 2, .03, WHITE, K(winName(.5))); slab(plain, F, a - .06, a + .91, y + .8, y + .9, 0, .12, CONC, 'ftb'); } }
  }
  const SHOPPY = [0, 0, 0, 8, 8, 1, 1, 2, 2, 3, 3, 4, 5, 5, 6, 7, 9, 9, 10, 10, 11, 11, 12, 13, 14, 15, 16, 17, 18, 19].filter(shopOK); if (!ANY.length) ANY.push(6); if (!SHOPPY.length) SHOPPY.push(...ANY);
  const STYLE = RG.buildings.styles.map(s => LOOK.indexOf(s)).filter(i => i >= 0), looks = l => { const a = l.filter(i => STYLE.includes(i)); return a.length ? a : STYLE.length ? STYLE : l; }, PITCH = RG.buildings.roof === 'pitched', ROOFS = HUE.roofs.map(c => col(c));
  function row(F, len, h, floors, deep, front, best, mx, mz, pts) {
    const main = front.main, whole = floors >= 5 && len > 11 && r() < .4, units = []; let c = 0; seen.look.length = Math.min(seen.look.length, 1);
    while (c < len - .01) { let w = whole ? len : (3.7 + r() * 1.1) * pick(r, [1, 1, 1, 2, 2, 3]); if (len - c - w < 3.1) w = len - c; if (w > 16 && !whole) w = (len - c) / 2; units.push([c, c + w]); c += w; }
    for (const [ua, uz] of units) {
      const L = uz - ua, e = units.length > 1 ? Math.round(r() * 4) * .055 : 0, o = F.p(ua, 0, e), U = new Frame(o[0], o[2], F.rx, F.rz); use(...(p => [p[0], p[2]])(U.p(L / 2, 0, 0)));
      const g0 = floors ? 3.75 + r() * .55 : h; let n = floors; if (n > 1 && !whole && r() < .45) { const m = n + (r() < .5 ? 1 : -1), q = (h - g0) / m; if (q > 2.85 && q < 4.5) n = m; } const fh = n ? (h - g0) / n : 0;
      const look = !n ? 2 : fresh('look', looks(whole ? [3, 4, 8, 4] : n >= 4 ? [1, 2, 3, 4, 5, 6, 8] : [0, 0, 1, 2, 2, 5, 6, 7, 7, 8]), 3), age = look === 7 ? 5 + r() * 2 : look === 3 || look === 5 ? 1 + r() * 2 : r() * 6.5;
      const mat = look === 7 ? 1 : look === 3 ? 6 : pick(r, look === 0 ? [0, 0, 1] : [0, 0, 0, 1, 5, 5, 6]), wk = mul(mat === 5 ? fresh('wall', TILES, 3) : mat === 6 ? CONC : fresh('wall', WALLS, 4), .95 + r() * .3), trim = pick(r, TRIM), lv = Object.assign([...pick(r, LOUV)], { odd: r() < .5 ? 0 : 1 }); skin(mat, age);
      const bays = Math.max(1, Math.round(L / 4)), bw = L / bays; if (e) slab(plain, F, ua, uz, 0, h, 0, e, wk, 'lr');
      // 1층
      const shops = []; for (let k = 0; k < bays; k++) {
        const u0 = k * bw, u1 = u0 + bw, um = u0 + bw / 2, q = U.p(um, 0, 0), shop = pickAway('shop', main ? SHOPPY : ANY, q[0], q[2], 30); shops.push(shop); shopfront(U, u0, u1, shop, wk, g0);
        const y0 = 2.98 + r() * .16, sw = Math.min(bw - .1, (g0 - y0 + (look === 0 || look === 7 || look === 5 ? .2 : -.06)) * 4.1) * (r() < .3 ? .9 : 1); hSign(U, um, y0, sw, .02 + r() * .1, false, hFor(shop, U, um), Math.max(.5, shine()));
        if (r() < .62) awning(U, u0 + .06, u1 - .06, true); if (shop !== 3) { const p = U.p(um, 0, 1.4); pools.push([p[0], p[2], F, 3.4, 2.2, POOL[1], .55]); }
        doorstep(U, u0, u1, shop);
        if (r() < .4) kit.face(U, u0 + .01, u0 + .2, 1.15 + r() * .3, 1.7, .015, WHITE, sub(K('poster'), 0, 0, .5, .8));
        if (n && FEAT.wires === 'tangled') { for (let j = 0; j < 3; j++) wire(fine, U.p(u0, g0 + .3 + j * .08, .2 + j * .05), U.p(u1, g0 + .3 + j * .08, .2 + j * .05), .05 + r() * .25, .012 + r() * .018, col('#0e0e10'), 4); if (r() < .08) cut.face(U, um - .5, um + .3, g0 - .5, g0 + .3, .3, WHITE, CUT.cables); }
      }
      // 위층
      if (look === 5) {                                  // 세로 살 덮개와 큰 간판
        for (let f = 0; f < n; f++) for (let k = 0; k < bays; k++) upper(U, k * bw, (k + 1) * bw, g0 + f * fh, fh, 2, mul(wk, .7), trim, f, false, lv); const k = pick(r, [col('#b8c4c8'), col('#a83a28'), col('#2f7a74'), col('#c89a3c'), col('#d8d4c8')]), s = .26 + r() * .14; for (let u = .1; u < L - .05; u += s) slab(paint, U, u, u + .06, g0 + .2, h - .1, .5, .74, k, 'flr'); for (let f = 0; f <= n; f++) slab(paint, U, 0, L, g0 + .12 + f * fh * .96, g0 + .2 + f * fh * .96, .02, .6, k, 'ftb');
        const w = Math.min(L * .92, (h - g0) * 2.4, 9), y = g0 + (h - g0) * (.42 + r() * .2); hSign(U, L / 2, y, w, .78, true, hFor(shops[0], U, L / 2), 1.05); if (h - y - w / 4 > 1.6) hSign(U, L / 2, y + w / 4 + .3, w * .66, .78, true, hFor(-1, U, L / 2), .8);
      } else for (let f = 0; f < n; f++) for (let k = 0; k < bays; k++) upper(U, k * bw, (k + 1) * bw, g0 + f * fh, fh, look, wk, trim, f, f === n - 1, lv);
      if (look === 6) { const m = L * (r() < .5 ? .5 : .16), pk = mix(wk, trim, .5); slab(plain, U, m - .45, m + .45, g0 + .1, h + 1.7, 0, .62, pk, 'flrt'); slab(plain, U, m - .28, m + .28, h + 1.7, h + 2.2, 0, .5, pk, 'flrt'); for (const q of [-.22, 0, .22]) glow.bar(U.p(m + q, g0 + .6, .66), U.p(m + q, h + 1.4, .66), .022, pick(r, NEON)); }
      if (look !== 3 && look !== 5) for (let f = 0; f < Math.max(1, n); f++) mould(plain, U, 0, L, g0 + f * fh, look === 1 ? [[-.14, 0], [-.14, .6], [.02, .6], [.02, 0]] : f && look === 7 ? [[-.05, 0], [-.05, .08], [.05, .08], [.05, 0]] : BAND, trim, true);
      // 집 사이 기둥
      for (let k = 0; k <= bays; k++) { const edge = k === 0 || k === bays, w = edge ? .22 : .3, u = Math.min(L - w, Math.max(0, k * bw - w / 2)); if (look !== 3 && look !== 5) slab(plain, U, u, u + w, g0, h - .4, 0, look === 0 ? .14 : .09, mix(wk, trim, .4), 'flr'); slab(plain, U, u - .02, u + w + .02, 0, .5, 0, .1, mul(CONC, .7), 'flrt'); if (look === 0) for (let f = 1; f <= n; f++) slab(plain, U, u - .06, u + w + .06, g0 + f * fh - .75, g0 + f * fh - .55, 0, .22, trim, 'flrtb'); }
      if (PITCH && n < 4) pitched(U, L, h, pts, trim); else { parapet(U, L, h, look, look === 3 ? CONC : wk, trim); clutter(U, L, h, pts, wk); } if (r() < (look === 4 ? .8 : .22)) for (const y of [h - .55, h + .95]) glow.bar(U.p(.05, y, .4), U.p(L - .05, y, .4), .026, pick(r, NEON));
      if (BIG && main && L > 6 && h > 8 && r() < .3) roofBoard(U, L, h); else if (L > 3 && r() < .3) { const p = U.p(L * r(), 0, -.5); plant(p[0], h + .9, p[2], 1 + r() * .8, WHITE, pick(r, ['bush', 'palm'])); }
      // 홈통·계량기·전선 뭉치
      const pu = r() < .5 ? .16 : L - .16; tube(fine, U.p(pu, .1, .2), U.p(pu, h - .3, .2), .05, .05, col(pick(r, ['#8a867b', '#5a7a88', '#b8b4a8'])), 6); for (let y = 1.6; y < h; y += 2.4) tube(fine, U.p(pu, y, .2), U.p(pu, y + .09, .2), .07, .07, col('#77736a'), 6); if (n && r() < .5) kit.face(U, pu < 1 ? .3 : L - .7, pu < 1 ? .7 : L - .3, g0 + .5, g0 + 1.1, .2, WHITE, K('meter'));
      drops.push([U.p(L / 2, g0 + .4, .2), mx, mz]);
      // ── 돌출 간판 ──
      const reach = main ? 4.9 : 1.5, tries = Math.ceil(L / (main ? 1.35 : 2.6) * DENSE), low = main ? 3.45 : 3.3;
      if (BIG && main && h > 9 && L > 3) { const u = .4 + r() * (L - .8), p = U.p(u, 0, 0); if (!mega.some(m => Math.hypot(m[0] - p[0], m[1] - p[2]) < 19)) { const H = Math.min(12, Math.max(6.5, h - 4.4 + r() * 2.4)), W = H / 4, y = 4.7 + r() * .8; if (fits(U, u, y, y + H + W, 1.6, 1)) { mega.push([p[0], p[2]]); megaSign(U, u, y, H, W, .55 + r() * .5, shops[0]); } } }
      for (let i = 0; i < tries; i++) {
        const u = .25 + r() * (L - .5), q = r(), shop = pick(r, shops);
        if (q < .30) { const H = main ? 2.2 + r() * 3.4 : 1.8 + r() * 1.6, y = low + .5 + r() * Math.max(.2, h - H - 3.4), d = .25 + r() * (main ? 1.2 : .2); if (H / 4 + d < reach && fits(U, u, y, y + H, 1.15, 1)) bladeSign(U, u, y, H, H / 4, d, [T.vSignUV(vFor(shop, U, u, ALLV.slice(0, T.SIGN.vCut)))], r() < .35 ? pick(r, NEON) : 0, .08 + r() * .1); }
        else if (q < .56 && main) { const W = 1.9 + r() * r() * 3.4, m = r() < .35 && W < 3.4 ? 2 : 1, y = 4.9 + r() * Math.max(.4, h - 5.4), H = m * (W / 4 + .06), d = .35 + r() * .9; if (W + d < reach + .8 && fits(U, u, y, y + H, 1.3, 1)) for (let j = 0; j < m; j++) bladeSign(U, u, y + j * (W / 4 + .06), W / 4, W * (j ? .85 : 1), d, [T.hSignUV(hFor(shop, U, u) % T.SIGN.hCut)], r() < .25 ? pick(r, NEON) : 0, .1 + r() * .06); }
        else if (q < .74) { const H = main ? 2.6 + r() * 3.2 : 2, W = H / 4, y = low + .8 + r() * Math.max(.2, h - H - 3.8); if (fits(U, u, y, y + H, 1, 1)) bladeSign(U, u, y, H, W, .25 + r() * .5, [T.vSignUV(vFor(shop, U, u, upto(T.SIGN.V, T.SIGN.vCut)))], 0, .05, true, Math.max(.7, shine())); }
        else if (q < .92) { const S = .75 + r() * (main ? .9 : .35), y = low + r() * (main ? 4 : 1.4); if (RG.signs.shapes.length && fits(U, u, y, y + S, .9, 1)) shapeSign(U, u, y, S, .2 + r() * .3, pickAway('s', RG.signs.shapes, ...(p => [p[0], p[2]])(U.p(u, 0, 0)), 26)); }
        else if (n > 1 && look !== 5) { const w = Math.min(L - .4, 2.2 + r() * 2.6), y = g0 + fh * (1 + Math.floor(r() * (n - 1))) - .5; hSign(U, L / 2, y, w, .3, true, hFor(shop, U, L / 2)); }
      }
    }
  }

  // ── 태국 사원 ──
  const GOLD = col('#d79a26'), GOLD2 = col('#f0c050'), ORANGE = col('#c2581e'), GREEN = col('#1d6a44'), RED = col('#8f1f16');
  // 뿔 모양 끝장식: 굵기가 줄어드는 곡선
  const horn = (B, f, n, r0, k) => { for (let i = 0; i < n; i++) tube(B, f(i / n), f((i + 1) / n), r0 * (1 - i / n) + .012, r0 * (1 - (i + 1) / n) + .012, k, 5); };
  // 금박 창: 뾰족한 윤곽대로 잘라 붙임
  function gildWin(G, m, w, y, t, wh) {
    const g = K('tw'), P = [[34, 380], [222, 380], [222, 128], [182, 98], [128, 6], [74, 98], [34, 128]], v = P.map(([x, q]) => G.p(m + (x - 128) / 94 * w, y + (380 - q) / 374 * t, .05)), u = P.map(([x, q]) => [g[0] + (g[2] - g[0]) * x / 256, g[5] - (g[5] - g[1]) * q / 384]);
    for (const [a, b, c] of [[0, 1, 2], [0, 2, 6], [6, 2, 3], [6, 3, 5], [5, 3, 4]]) kit.tri(v[a], v[b], v[c], [G.nx, 0, G.nz], [...u[a], ...u[b], ...u[c]], WHITE);
    slab(plain, G, m - w - .08, m + w + .08, y - .13, y, 0, .18, wh, 'flrt');
  }
  function temple(pts, h) {
    let L = 0, F = null;
    pts.forEach(([x, z], i) => { const [p, q] = pts[(i + 1) % pts.length], l = Math.hypot(p - x, q - z); if (l > L) { L = l; F = new Frame(x, z, (p - x) / l, (q - z) / l); } });
    const box = F => { const us = pts.map(([x, z]) => (x - F.x) * F.rx + (z - F.z) * F.rz), ds = pts.map(([x, z]) => (x - F.x) * F.nx + (z - F.z) * F.nz); return [Math.min(...us), Math.max(...us), Math.min(...ds), Math.max(...ds)]; };
    const F0 = F; let [u0, u1, d0, d1] = box(F); if (d1 - d0 > (u1 - u0) * 1.05) { F = new Frame(F.x, F.z, F.nx, F.nz); [u0, u1, d0, d1] = box(F); }
    let A = 0; pts.forEach(([x, z], i) => { const [p, q] = pts[(i + 1) % pts.length]; A += (x * q - p * z) / 2; }); A = Math.abs(A);
    const W = u1 - u0, D = d1 - d0, fill = A / (W * D), um = (u0 + u1) / 2; let dm = (d0 + d1) / 2;
    // 벽: 흰 회벽, 기단, 기둥, 금박 창
    pts.forEach(([x1, z1], i) => {
      const [x2, z2] = pts[(i + 1) % pts.length], l = Math.hypot(x2 - x1, z2 - z1); if (l < .2) return;
      const G = new Frame(x1, z1, (x2 - x1) / l, (z2 - z1) / l), wh = col('#ece6da'), n = Math.max(1, Math.round(l / 3.1)), s = l / n;
      if (l > 5) { const p = G.p(l / 2, 0, 1.8); pools.push([p[0], p[2], G, 7, 3, POOL[1], .9]); }   // 벽을 비추는 투광등
      wallQ(plain, G, 0, l, 0, h, 0, mul(wh, .72), wh); slab(plain, G, 0, l, 0, .55, 0, .22, mul(wh, .9), 'flrt'); slab(plain, G, 0, l, .55, .8, 0, .12, mul(wh, .8), 'flrt');
      mould(plain, G, 0, l, h - .4, CORNICE, wh, true); slab(paint, G, 0, l, h - .52, h - .42, 0, .1, GOLD, 'fb');
      for (let j = 0; j <= n; j++) { const u = Math.min(l - .34, Math.max(0, j * s - .17)); slab(plain, G, u, u + .34, .8, h - .5, 0, .14, wh, 'flr'); slab(paint, G, u - .05, u + .39, h - .95, h - .5, 0, .2, GOLD, 'flrb'); }
      if (s > 2) for (let j = 0; j < n; j++) { const m = (j + .5) * s, w = Math.min(.95, s * .33), t = Math.min(h - 2.1, 3.1); for (let y = 1.05; y + 2.4 < h - .9; y += t + 1) gildWin(G, m, w, y, Math.min(t, h - 1 - y), wh); }
    });
    // 지붕 한 단: 안으로 휜 경사, 초록 테두리, 금색 박공널
    const slope = (a, z, y0, half, y1, inner, gable) => {
      const n = 4, at = (e, t) => [y0 + (y1 - y0) * (t * .72 + t * t * .28), dm + e * (half + (inner - half) * t)], cols = [a, a + .45, z - .45, z];
      for (const e of [-1, 1]) {
        for (let j = 0; j < n; j++) for (let i = 0; i < 3; i++) { const [y, d] = at(e, j / n), [q, g] = at(e, (j + 1) / n), k = i !== 1 || j === 0 ? GREEN : ORANGE, l = cols[i], m = cols[i + 1], P = [F.p(l, y, d), F.p(m, y, d), F.p(m, q, g), F.p(l, q, g)], uv = [l, j * .8, m, j * .8, m, j * .8 + .8, l, j * .8 + .8]; tile.quad(...(e > 0 ? P : [P[1], P[0], P[3], P[2]]), k, uv); }
        slab(paint, F, a, z, y0 - .14, y0 + .02, dm + e * half - (e > 0 ? .1 : 0), dm + e * half + (e > 0 ? 0 : .1), GOLD);
        for (const [u, o] of [[a, -1], [z, 1]]) {
          for (let j = 0; j < n; j++) { const [y, d] = at(e, j / n), [q, g] = at(e, (j + 1) / n); tube(paint, F.p(u, y + .08, d), F.p(u, q + .08, g), .13, .13, GOLD, 5);
            for (let m = 0; m < 2; m++) { const f = (m + .3) / 2, yy = y + (q - y) * f, dd = d + (g - d) * f, X = F.p(u, yy + .12, dd), Y = F.p(u, yy + .16, dd + (g - d) * .3), Z = F.p(u, yy + .55, dd + (g - d) * .02 + e * .1); roof.tri(X, Y, Z, [F.rx * o, 0, F.rz * o], [0, 0, 0, 0, 0, 0], GOLD2); } }
          horn(paint, t => F.p(u + o * .1 * t, y0 + .05 + t * .75, dm + e * (half + .45 * Math.sin(t * 2.2))), 4, .11, GOLD2);     // 처마 끝 나가 장식
        }
      }
      if (gable) for (const [u, o] of [[a, -1], [z, 1]]) {
        const g = K('gable'), v = o > 0 ? u - .18 : u + .18, m = (e, t) => { const [y, d] = at(e, t); return [F.p(v, y, d), [g[0] + (g[2] - g[0]) * (.5 + (d - dm) / half * .48), g[1] + (g[5] - g[1]) * Math.min(.98, (y - y0) / (y1 - y0) * .96)]]; };
        for (let j = 0; j < n; j++) { const [p, pu] = m(-1, j / n), [q, qu] = m(1, j / n), [s, su] = m(1, (j + 1) / n), [t, tu] = m(-1, (j + 1) / n); o > 0 ? kit.quad(q, p, t, s, WHITE, [...qu, ...pu, ...tu, ...su]) : kit.quad(p, q, s, t, WHITE, [...pu, ...qu, ...su, ...tu]); }
        slab(paint, F, v - .06, v + .06, y0 - .3, y0 + .02, dm - half, dm + half, GOLD);
      }
    };
    const chofa = (u, o, y, s) => horn(paint, t => F.p(u + o * s * (.55 * Math.sin(t * 2.6) + .25 * t), y + s * (2 * t), dm), 7, .17 * s, GOLD2);
    const flat = (y, k) => { const c = pts.map(([x, z]) => new THREE.Vector2(x, z)); for (const f of THREE.ShapeUtils.triangulateShape(c, [])) { const [a, b, d] = f.map(q => [c[q].x, y, c[q].y]), up = (b[2] - a[2]) * (d[0] - a[0]) - (b[0] - a[0]) * (d[2] - a[2]) > 0; roof.tri(...(up ? [a, b, d] : [a, d, b]), [0, 1, 0], [0, 0, 0, 0, 0, 0], k); } };
    const spire = (y, s) => { const p = F.p(um, 0, dm); let b = y; [[1, .8, .5], [.8, .75, .35], [.72, .3, .9], [.34, .28, .3], [.24, .03, 2.6]].forEach(([r0, r1, l]) => { tube(paint, [p[0], b, p[2]], [p[0], b + l * s, p[2]], r0 * s, r1 * s, GOLD, 10); b += l * s; }); };
    // 네모난 몬돕·정자: 줄어드는 단과 첨탑
    if (W / D < 1.28 && fill > .8) {
      flat(h, CREAM); let y = h, w = W / 2 + .5, d = D / 2 + .5; const n = W > 14 ? 4 : 2;
      for (let i = 0; i < n; i++) {
        const nw = w * .72, nd = d * .72, ry = Math.min(2.2, w * .42), Q = (s, t, yy) => F.p(um + s, yy, dm + t);
        for (const [a, b] of [[[-1, 1], [1, 1]], [[1, 1], [1, -1]], [[1, -1], [-1, -1]], [[-1, -1], [-1, 1]]]) {
          const o0 = Q(a[0] * w, a[1] * d, y), o1 = Q(b[0] * w, b[1] * d, y), i1 = Q(b[0] * nw, b[1] * nd, y + ry), i0 = Q(a[0] * nw, a[1] * nd, y + ry), m = w * .7; tile.quad(o0, o1, i1, i0, i % 2 ? GREEN : ORANGE, [0, 0, m * 2, 0, m * 1.7, 2, m * .3, 2]); tube(paint, o0, i0, .1, .1, GOLD, 5); tube(paint, o0, o1, .09, .09, GOLD, 5);
          const e = Q(a[0] * nw, a[1] * nd, y + ry), f = Q(b[0] * nw, b[1] * nd, y + ry), up = p => [p[0], p[1] + .6, p[2]]; plain.quad(e, f, up(f), up(e), col('#ece6da')); horn(paint, t => { const s = Q(a[0] * (w + .5 * Math.sin(t * 2)), a[1] * (d + .5 * Math.sin(t * 2)), y + t * .9); return s; }, 4, .1, GOLD2);
        }
        w = nw; d = nd; y += ry + .6;
      }
      const c = [[-w, d], [w, d], [w, -d], [-w, -d]].map(([a, b]) => F.p(um + a, y, dm + b)); roof.quad(...c, CREAM); spire(y, Math.min(2, Math.max(.45, w * .5))); return;
    }
    flat(h, col('#6b645a'));
    // ㄱ자 등 불규칙한 평면: 가장 긴 벽을 낀 날개에만 지붕을 얹어 빈 마당 위로 나가지 않게 함
    if (fill < .8) {
      let e = 1; while (e < 30 && [.08, .3, .5, .7, .92].every(f => { const p = F0.p(L * f, 0, -e - .5); return inPoly(p[0], p[2], pts); })) e += .5;
      if (e < 2.5) return; if (e <= L) { F = F0; u0 = 0; u1 = L; d0 = -e; d1 = 0; } else { F = new Frame(F0.x, F0.z, F0.nx, F0.nz); u0 = -e; u1 = 0; d0 = -L; d1 = 0; }
      dm = (d0 + d1) / 2;
    }
    const a = u0 - .7, z = u1 + .7, half = (d1 - d0) / 2 + .8, y = h - .05;
    const rise = Math.min(7, half * 1.25), len = z - a, tiers = len > 9 ? 3 : 2;
    slope(a, z, y, half, y + rise * .3, half * .62, false);
    for (let t = 0; t < tiers; t++) { const c = len * .13 * t, y0 = y + rise * .36 + t * rise * .13, top = y0 + rise * .78; slope(a + c + .3, z - c - .3, y0, half * .66, top, .02, true); chofa(a + c + .3, -1, top, Math.min(1.15, half * .22)); chofa(z - c - .3, 1, top, Math.min(1.15, half * .22)); }
  }

  // ── 건물 ──
  const drops = [];                                      // 전깃줄이 건물로 들어가는 자리
  const mass = new Batch(8192);                          // 뒤쪽 건물: 벽 네 면과 지붕만, 한 mesh
  function lump(pts, h, k, u0) {
    pts.forEach(([x1, z1], i) => { const [x2, z2] = pts[(i + 1) % pts.length], len = Math.hypot(x2 - x1, z2 - z1); if (len < .3) return; const F = new Frame(x1, z1, (x2 - x1) / len, (z2 - z1) / len), n = Math.max(1, Math.round(len / 3.2)) / 8, v = Math.max(1, Math.round(h / 3.4)) / 8; shade(mass, F.p(0, 0, 0), F.p(len, 0, 0), F.p(len, h, 0), F.p(0, h, 0), mul(k, .55), k, [u0, 0, u0 + n, 0, u0 + n, v, u0, v]); });
    const c = pts.map(([x, z]) => new THREE.Vector2(x, z)), dark = [.13, .12, .12]; for (const f of THREE.ShapeUtils.triangulateShape(c, [])) { const [a, e, d] = f.map(q => [c[q].x, h, c[q].y]), up = (e[2] - a[2]) * (d[0] - a[0]) - (e[0] - a[0]) * (d[2] - a[2]) > 0; mass.tri(...(up ? [a, e, d] : [a, d, e]), [0, 1, 0], [.001, .999, .001, .999, .001, .999], dark); }
  }
  const [LV0, LV1] = RG.buildings.levels, LVN = Math.max(1, LV1 - LV0 + 1);
  for (const b of map.buildings) {
    await rest();
    let pts = b.pts, A = 0;
    pts.forEach(([x, z], i) => { const [p, q] = pts[(i + 1) % pts.length]; A += x * q - p * z; });
    if (A > 0) pts = [...pts].reverse();
    const full = !core || b.tier === 'full';
    if (b.tier === 'mass') { const l = parseFloat(b.tags['building:levels']) || LV0 + Math.floor(r() * LVN), h = Math.max(4, parseFloat(b.tags.height) || 3.9 + (l - 1) * 3.4); lump(pts, h, mul(pick(r, PLASTER), .62 + r() * .3), Math.floor(r() * 8) / 8); if (h > 7 && r() < .5) { const [x, z] = pts[0], [p, q] = pts[2], a = x + (p - x) * .4, c = z + (q - z) * .4; lump([[a - 1, c + 1], [a + 1, c + 1], [a + 1, c - 1], [a - 1, c - 1]], h + 2.4, [.3, .3, .3], 0); } continue; }
    use(pts[0][0], pts[0][1]);
    const tag = b.tags.building, lv = parseFloat(b.tags['building:levels']) || LV0 + Math.floor(r() * LVN);
    if (tag === 'temple' && FEAT.temples) { temple(pts, parseFloat(b.tags['building:levels']) ? 3.9 + (lv - 1) * 3.4 : Math.min(8, 5 + Math.sqrt(Math.abs(A) / 2) * .13)); continue; }
    const h = Math.max(4, parseFloat(b.tags.height) || 3.9 + (lv - 1) * 3.4);
    const floors = h < 6 ? 0 : Math.max(1, Math.round((h - 3.9) / 3.4)), fh = floors ? (h - 3.9) / floors : 0;
    const wk = mul(pick(r, PLASTER), .98 + r() * .2), trim = pick(r, TRIM), style = Math.floor(r() * 8), rear = r() < .3 ? 2 : r() < .5 ? 1 : 0, z5 = r(), old = 2 + r() * 5; skin(0, old);
    const look = floors >= 5 ? (z5 < .3 ? 3 : 4) : floors >= 4 ? (z5 < .25 ? 3 : z5 < .5 ? 4 : z5 < .75 ? 1 : 2) : z5 < .34 ? 0 : z5 < .6 ? 1 : z5 < .93 ? 2 : 3;
    const lvk = Object.assign([...pick(r, LOUV)], { odd: r() < .5 ? 0 : 1 }), kUp = look === 3 ? col('#8f979b') : wk;
    let roofDone = false;

    pts.forEach(([x1, z1], i) => {
      const [x2, z2] = pts[(i + 1) % pts.length], len = Math.hypot(x2 - x1, z2 - z1);
      if (len < .3) return;
      const F = new Frame(x1, z1, (x2 - x1) / len, (z2 - z1) / len), [mx, , mz] = F.p(len / 2, 0, 0);
      let front = null, best = 13;
      if (len > 2.5) for (const s of near(mx, mz)) {
        if (s.w < 3) continue;
        const d = distSeg(s, mx, mz) - s.w / 2;
        if (d < best && d < (s.main ? 13 : 6) && distSeg(s, mx + F.nx, mz + F.nz) < distSeg(s, mx, mz) - .5) { best = d; front = s; }
      }
      const joined = [.2, .5, .8].filter(f => { const p = F.p(len * f, 0, .45); return blocked(p[0], p[2]); }).length;
      if (joined === 3) front = null;                    // 맞붙은 벽
      if (!front) {                                      // 옆·뒷벽
        const k = rear === 2 ? col('#bfab9e') : wk; skin(rear, old + (joined < 2 ? 1 : 0));
        if (h > 5) { wallQ(plain, F, 0, len, 0, 2.4, 0, mul(k, .55), mul(k, .92)); wallQ(plain, F, 0, len, 2.4, h, 0, mul(k, .92), k); } else wallQ(plain, F, 0, len, 0, h, 0, mul(k, .6), k);
        if (core && joined < 2 && len > 3.5 && core.dist(mx, mz) < 34) sideWall(F, len, h);
        if (joined < 2) for (let f = 0; f < Math.max(1, floors); f++) for (let u = .9; u < len - 1.6; u += 3.2) if (r() < .5) {
          const y = floors ? 4.75 + f * fh : 1.4, z = r(); kit.face(F, u, u + 1, y, y + 1.4, .015, WHITE, K(winName(.4)));
          for (const [a, c] of [[u - .08, u], [u + 1, u + 1.08]]) slab(plain, F, a, c, y, y + 1.4, 0, .08, mul(trim, .8), 'flr'); slab(plain, F, u - .14, u + 1.14, y + 1.4, y + 1.5, 0, .3, trim, 'flb'); slab(plain, F, u - .1, u + 1.1, y - .08, y, 0, .12, trim, 'flrt');
          if (z < .16) aircon(F, u + .05, y - .95); else if (z < .3) sheet(F, u - .05, u + 1.05, y - .1, y + 1.4, .16, 'cage');
        }
        if (joined < 2 && len > 4) { const u = .3 + r() * .4; tube(fine, F.p(u, .1, .09), F.p(u, h, .09), .055, .055, col('#8a867b'), 5); }
        slab(plain, F, 0, len, h, h + .8, -.18, 0, mul(wk, .85), 'ft'); if (joined < 3) plain.quad(F.p(len, h, -.18), F.p(0, h, -.18), F.p(0, h + .8, -.18), F.p(len, h + .8, -.18), mul(wk, .6));
        return;
      }
      const hi = core ? full && (front.core || front.main && core.dist(mx, mz) < 48) : front.main, bays = Math.max(1, Math.round(len / 4)), bw = len / bays;
      const inn = d => [.04, .5, .96].every(f => { const p = F.p(len * f, 0, -d); return inPoly(p[0], p[2], pts); }), deep = inn(1.5) ? 1.25 : inn(.8) ? .6 : 0;
      if (hi) { row(F, len, h, floors, deep, front, best, mx, mz, pts); return; }
      const tower = hi && h > 9 && front.w > 6 && r() < .38 ? Math.floor(r() * bays) : -1;
      for (let k = 0; k < bays; k++) {
        const u0 = k * bw, u1 = u0 + bw, um = (u0 + u1) / 2, shop = pickAway('shop', ANY, ...(p => [p[0], p[2]])(F.p(um, 0, 0)), 26);
        const open = bw > 2.2 && deep && (hi || front.w >= 5 && r() < .5);
        if (open) shopfront(F, u0, u1, shop, wk, 3.9); else facade.face(F, u0, u1, 0, 3.9, 0, wk, T.shopUV(shop));
        if (hi) { for (let f = 0; f < floors; f++) upper(F, u0, u1, 3.9 + f * fh, fh, look, wk, trim, f, f === floors - 1, lvk); }
        else for (let f = 0; f < floors; f++) facade.face(F, u0, u1, 3.9 + f * fh, 3.9 + (f + 1) * fh, 0, wk, T.upperUV(style + (r() < .25 ? 1 : 0)));
        if (!floors) wallQ(plain, F, u0, u1, 3.9, h, 0, wk);
        if (!hi && r() < .5) continue;
        // 가로 간판: 1층 위, 큰 도로는 2층에도
        const sw = Math.min(bw - .24, 3.9); if (hi || r() < .7) hSign(F, um, 3.04, sw, 0, false, hFor(shop, F, um));
        if (hi && floors > 1 && r() < .2) hSign(F, um, 3.9 + fh - .55, sw * (.8 + r() * .2), .3, true);
        if (r() < (hi ? .7 : .4)) awning(F, u0 + .08, u1 - .08, hi);
        if (open && shop !== 3 && r() < (hi ? .85 : .5)) { const p = F.p(um, 0, 1.4); pools.push([p[0], p[2], F, 3.4, 2.2, POOL[1], .55]); }
        if (hi) {
          // 가게 앞: 스티로폼 상자·화분·입간판·계량기
          const q = r();
          if (q < .3) for (let j = 0; j < 3; j++) { const u = u0 + .3 + r() * (bw - 1.1), d = .12 + r() * .25, t = .24 + r() * .3; slab(fine, F, u, u + .55, .15, .15 + t, d, d + .4, col(pick(r, ['#d9d7cd', '#8a5a34', '#2f6f7f', '#a33528', '#c0a878'])), 'flrt'); if (j % 2 || shop === 5) { kit.quad(F.p(u, .17 + t, d + .4), F.p(u + .55, .17 + t, d + .4), F.p(u + .55, .3 + t, d), F.p(u, .3 + t, d), WHITE, sub(K('g2'), j / 3, .3, (j + 1) / 3, .48)); } else slab(fine, F, u - .02, u + .57, .15 + t, .2 + t, d - .02, d + .42, col('#c9c5b8'), 'flrt'); }
          else if (q < .62) { const p = F.p(u0 + .4, 0, .42), s = .75 + r() * .5; tube(fine, [p[0], .15, p[2]], [p[0], .6, p[2]], .17, .25, col(pick(r, ['#8a4c30', '#3f5f6a', '#b8b0a0'])), 9); plant(p[0], .5, p[2], s); }
          if (r() < .3) kit.face(F, u0 + .01, u0 + .23, 1.25, 1.6, .03, WHITE, K('poster'));
          // 벽을 따라 처진 전선 다발
          if (floors && FEAT.wires === 'tangled') for (let j = 0; j < 2; j++) wire(fine, F.p(u0, 4.18 + j * .09, .2 + j * .05), F.p(u1, 4.18 + j * .09, .2 + j * .05), .05 + r() * .22, .014 + r() * .016, col('#0e0e10'), 4);
        } else if (r() < .16 && floors) aircon(F, u0 + .3 + r() * (bw - 1.6), 4.15);
        // 돌출 간판
        if (k === tower) { const n = 2 + Math.floor(r() * 3), W = Math.min(3.8, front.w * .32 + .6), H = n * W / 4; signTower(F, u0 + .15, Math.max(5.4, Math.min(h - H * .4, 5.6 + r() * 4)), W, n); { const p = F.p(um, 0, best + 2.2); pools.push([p[0], p[2], F, 6.5, 2.6, pick(r, POOL), .9]); } }
        else if (h > 7 && r() < (hi ? .5 : .16)) {
          const big = hi && h > 10 && r() < .35, vh = Math.min(h - 4.2, big ? 6 + r() * 2.2 : 2.2 + r() * 2.4), y = 4.4 + r() * Math.max(0, h - 4.4 - vh); bladeSign(F, u0 + .25 + r() * (bw - .5), y, vh, vh / 4, .3 + r() * .25, [T.vSignUV(vFor(shop, F, um, ALLV.slice(0, T.SIGN.vCut)))], r() < .3 ? pick(r, NEON) : 0, big ? .17 : .11);
          if (hi && r() < .6) { const p = F.p(um, 0, best + 2); pools.push([p[0], p[2], F, 6, 2.4, pick(r, POOL), .8]); }
        }
      }
      // 기둥·층 띠·난간벽·홈통
      if (hi) {
        for (let k = 0; k <= bays; k++) { const u = Math.min(len - .34, Math.max(0, k * bw - .17)); if (look !== 3) slab(plain, F, u, u + .34, 0, h - .4, 0, look === 0 ? .14 : .1, mix(wk, trim, .5), 'flr'); slab(plain, F, u - .03, u + .37, 0, .5, 0, .17, mul(CONC, .7), 'flrt'); if (look === 0) for (let f = 1; f <= floors; f++) slab(plain, F, u - .06, u + .4, 3.9 + f * fh - .75, 3.9 + f * fh - .55, 0, .22, trim, 'flrtb'); }
        if (look !== 3) for (let f = 0; f <= floors - (floors ? 1 : 0); f++) mould(plain, F, 0, len, 3.9 + f * fh, look === 1 ? [[-.14, 0], [-.14, .6], [.02, .6], [.02, 0]] : BAND, trim, true);
        parapet(F, len, h, look, kUp, trim); clutter(F, len, h, pts, wk);
        if (look === 4 || r() < .1) for (const y of [h - .55, h + .95]) glow.bar(F.p(.1, y, .4), F.p(len - .1, y, .4), .028, pick(r, NEON));
        const u = r() < .5 ? .5 : len - .5; tube(fine, F.p(u, .1, .2), F.p(u, h - .3, .2), .055, .055, col('#8a867b'), 6); for (let y = 1.6; y < h; y += 2.4) tube(fine, F.p(u, y, .2), F.p(u, y + .09, .2), .075, .075, col('#77736a'), 6);
        if (floors && r() < .35) kit.face(F, u - .1 + (u < 1 ? .3 : -.55), u + (u < 1 ? .55 : -.3), 2.2, 2.7, .19, WHITE, K('meter'));
        drops.push([F.p(len / 2, 4.3, .2), mx, mz]);
      } else {
        for (let k = 0; k <= bays; k++) { const u = Math.min(len - .24, Math.max(0, k * bw - .12)); slab(plain, F, u, u + .24, 0, h, 0, .1, trim, 'flr'); }
        for (let f = 0; f < floors; f++) mould(plain, F, 0, len, 3.9 + f * fh, BAND, trim);
        mould(plain, F, 0, len, h - .3, [[0, 0], [.1, .22], [.26, .26], [.3, 0]], trim, true); slab(plain, F, 0, len, h, h + .8, -.18, 0, wk, 'ft'); plain.quad(F.p(len, h, -.18), F.p(0, h, -.18), F.p(0, h + .8, -.18), F.p(len, h + .8, -.18), mul(wk, .6));
        if (!roofDone && r() < .5) { roofDone = true; clutter(F, len, h, pts, wk); }
      }
    });
    // 옥상 바닥
    const c = pts.map(([x, z]) => new THREE.Vector2(x, z));
    for (const f of THREE.ShapeUtils.triangulateShape(c, [])) {
      const [a, e, d] = f.map(q => [c[q].x, h, c[q].y]), up = (e[2] - a[2]) * (d[0] - a[0]) - (e[0] - a[0]) * (d[2] - a[2]) > 0;
      roof.tri(...(up ? [a, e, d] : [a, d, e]), [0, 1, 0], [0, 0, 0, 0, 0, 0], col('#5f5a53'));
    }
  }

  // ── 도로·인도·차선 ──
  const strip = (B, F, a, z, d0, d1, y, k, s) => {
    const q = [F.p(a, y, d1), F.p(z, y, d1), F.p(z, y, d0), F.p(a, y, d0)];
    B.quad(...q, k, q.flatMap(p => [p[0] / s, p[2] / s]));
  };
  const tint4 = (B, c) => { const o = (B.v - 6) * 3; [0, 1, 2, 0, 2, 3].forEach((q, i) => { for (let j = 0; j < 3; j++) B._c[o + i * 3 + j] = c[q][j]; }); };   // 방금 만든 사각형의 네 꼭짓점 값
  for (const l of roadLines) { let u = 0; for (const s of l.ss) { s.u0 = u; u += s.len; } }
  const nextSeg = new Map(); for (const l of roadLines) l.ss.forEach((s, i) => { if (l.ss[i + 1]) nextSeg.set(s, l.ss[i + 1]); });
  for (const s of segs) {
    await rest(); if ((s.gap ?? 0) > 130) continue;
    use(s.x1, s.z1);
    const F = new Frame(s.x1, s.z1, s.dx, s.dz), w = s.w / 2, ext = Math.min(w * .3, 2), RY = .02 + s.w * .0015;
    strip(road, F, -ext, s.len + ext, -w, w, RY, WHITE, 8); tint4(road, [[w, s.u0 - ext, w], [w, s.u0 + s.len + ext, w], [-w, s.u0 + s.len + ext, w], [-w, s.u0 - ext, w]]);
    if (s.w < 5 && !s.main) continue;
    const sw = s.sw, kerb = i => col(HUE.kerb[s.main && (i & 1) ? 1 : 0]);
    for (const e of [-1, 1]) {
      // d축을 바깥으로 맞춘 좌표계
      const E = e > 0 ? F : new Frame(s.x2, s.z2, -s.dx, -s.dz), L = s.len, runs = []; let a = null;
      const free = u => { const m = E.p(u, 0, w + .1); return !crossing(s, m[0], m[2], .02); };
      for (let u = 0; u <= L + .001; u += .5) { const f = free(Math.min(u, L)); if (f && a === null) a = u; if (a !== null && (!f || u + .5 > L + .001)) { const z = f ? L : u - .5; if (z - a > .4) runs.push([a, z]); a = null; } }
      for (const [a, z] of runs) {
        const kinds = []; for (let u = a; u < z - .01;) { const v = Math.min(z, u + 7 + r() * 14); kinds.push([u, z - v < 2 ? z : v, pick(r, s.main ? [0, 0, 1, 1, 2] : [0, 1, 1, 2, 2])]); u = kinds.at(-1)[1]; }   // 포장이 구간마다 바뀜
        for (const [u, v, k] of kinds) { strip(side, E, u, v, w + .18, w + sw, .15, WHITE, 3); tint4(side, [[k, .6, 1], [k, .6, 1], [k, 0, 1], [k, 0, 1]]); }
        const kindAt = u => kinds.find(q => u < q[1] + .01)[2]; if (s.core) litter(E, a, z, w, sw, RY);
        slab(plain, E, a, z, -.03, .15, w, w + sw + .02, CONC, 'f');
        if (s.core) for (let u = a; u < z - .01; u += 1) {   // 건물이 물러난 자리: 보도를 건물 벽까지 넓힘
          const v = Math.min(z, u + 1), m = (u + v) / 2; let d = w + sw; while (d < w + sw + 6 && !blocked(...(p => [p[0], p[2]])(E.p(m, 0, d))) && !crossing(s, ...(p => [p[0], p[2]])(E.p(m, 0, d)), .3)) d += .3; if (d > w + sw + .2) { const k = kindAt(m); strip(side, E, u, v, w + sw, d, .15, WHITE, 3); tint4(side, [[k, 1, 1], [k, 1, 1], [k, .6, 1], [k, .6, 1]]); }
        }
        // 연석: 모서리를 깎은 돌, 2m마다 빨강·흰색
        for (let u = a, i = Math.floor(a); u < z - .01; i++) { const v = Math.min(z, i + 1), k = mul(kerb(i), .8 + r() * .25), n = mul(k, .72), U = (y, t) => [v / 3, y, u / 3, y, u / 3, t, v / 3, t]; plain.quad(E.p(v, 0, w), E.p(u, 0, w), E.p(u, .11, w), E.p(v, .11, w), n, U(3, 3.04)); plain.quad(E.p(v, .11, w), E.p(u, .11, w), E.p(u, .155, w + .05), E.p(v, .155, w + .05), k, U(3.04, 3.06)); plain.quad(E.p(v, .155, w + .05), E.p(u, .155, w + .05), E.p(u, .155, w + .2), E.p(v, .155, w + .2), k, U(3.06, 3.11)); u = v; }
        for (const [u, o] of [[a, -1], [z, 1]]) if (u > .3 && u < L - .3) {         // 끊긴 곳: 경사로와 볼라드
          const q = [E.p(u, .152, w + sw), E.p(u, .152, w), E.p(u + o * .75, RY + .004, w), E.p(u + o * .75, RY + .004, w + sw)]; plain.quad(...(o > 0 ? [q[1], q[0], q[3], q[2]].reverse() : [q[0], q[1], q[2], q[3]].reverse()), mul(CONC, .8));
          if (s.main) for (const d of [.35, sw - .35]) { const p = E.p(u - o * .35, 0, w + d); tube(fine, [p[0], .15, p[2]], [p[0], .92, p[2]], .055, .055, col('#8f8f88'), 8, true); tube(fine, [p[0], .68, p[2]], [p[0], .78, p[2]], .062, .062, col('#c9a21f'), 8); tube(fine, [p[0], .15, p[2]], [p[0], .2, p[2]], .1, .08, DARK, 8); }
        }
        if (s.main) for (let u = a + 4 + r() * 8; u < z - 1; u += 15 + r() * 8) {
          kit.quad(E.p(u + .5, RY + .008, w - .32), E.p(u, RY + .008, w - .32), E.p(u, RY + .008, w - .04), E.p(u + .5, RY + .008, w - .04), WHITE, K('drain'));
          if (r() < .5) { const c = E.p(u + 2, .156, w + sw * .6), q = .36; kit.quad([c[0] - q, .156, c[2] + q], [c[0] + q, .156, c[2] + q], [c[0] + q, .156, c[2] - q], [c[0] - q, .156, c[2] - q], WHITE, K('man')); }
          if (r() < .3) { const p = E.p(u + 3.2, 0, w + .42), k = col(pick(r, ['#2f6b4a', '#c9a02a', '#4a5a66'])); tube(fine, [p[0], .15, p[2]], [p[0], .85, p[2]], .2, .25, k, 10); tube(fine, [p[0], .85, p[2]], [p[0], .98, p[2]], .27, .16, mul(k, .7), 10, true); }
        }
      }
      // 꺾인 자리 바깥쪽 인도 채움
      const nx = nextSeg.get(s), turn = nx ? s.dx * nx.dz - s.dz * nx.dx : 0;
      if (nx && turn * e < -.02) { const J = [s.x2, s.z2], q = (g, d, y) => [J[0] - g.dz * e * d, y, J[1] + g.dx * e * d], m = q(s, w + .1, 0); if (!crossing(s, m[0], m[2], .02)) { const P = [q(s, w, .15), q(nx, w, .15), q(nx, w + sw, .15), q(s, w + sw, .15)], uv = v => v.flatMap(p => [p[0] / 3, p[2] / 3]), R = e < 0 ? P : [P[1], P[0], P[3], P[2]]; side.quad(...R, [0, .5, 1], uv(R)); const N = [P[3], P[2], P[1], P[0]]; if (e > 0) side.quad(P[0], P[1], P[2], P[3], [0, .5, 1], uv(P)); else side.quad(...N, [0, .5, 1], uv(N)); } }
    }
    if (!s.main) continue;
    const white = col('#d2d0c4', .85);
    for (let u = 1; u < s.len - 3; u += 6) for (const d of s.w > 9 ? [-w / 3, w / 3] : [0]) strip(marks, F, u, u + 3, d - .07, d + .07, .055, white, 3);
    for (const d of [-w + .5, w - .5]) for (let u = 0; u < s.len; u += 9) strip(marks, F, u, Math.min(s.len, u + 9), d - .05, d + .05, .055, col('#c9a83a', .8), 3);
    for (let u = 9 + r() * 12; u < s.len; u += 34 + r() * 14) { const c = F.p(u, 0, (r() - .5) * s.w * .5), n = 14, g = K('man'), R = .38; for (let i = 0; i < n; i++) { const v = [0, 1].map(j => { const f = (i + j) / n * 6.2832; return [Math.cos(f), Math.sin(f)]; }), P = ([x, y], q) => [c[0] + x * q, .058, c[2] + y * q], U = ([x, y]) => [(g[0] + g[2]) / 2 + x * (g[2] - g[0]) * .44, (g[1] + g[5]) / 2 + y * (g[5] - g[1]) * .44]; kit.tri([c[0], .058, c[2]], P(v[1], R), P(v[0], R), [0, 1, 0], [...U([0, 0]), ...U(v[1]), ...U(v[0])], WHITE); } }
    // 횡단보도·정지선: 교차로 앞
    for (let u = 6, last = -99; u < s.len - 6; u += 1) {
      const p = F.p(u, 0, 0);
      if (u - last > 40 && crossing(s, p[0], p[2], 1)) {
        last = u;
        for (let d = -w + .7; d < w - .9; d += 1) strip(marks, F, u - 6, u - 3, d, d + .5, .056, white, 3);
        strip(marks, F, u - 7.4, u - 7, -w + .6, w - .6, .056, white, 3);
      }
    }
  }

  // ── 전봇대·전깃줄·홍등 ──
  const lantern = [], BLK = col('#1b1b1f');
  for (const l of roadLines) {
    await rest(); if (l.w < 5 && !l.main || l.gap > 60) continue;
    const fest = FEAT.lanterns && onMain(l.road), wired = FEAT.wires !== 'none', messy = FEAT.wires === 'tangled'; if (!wired && !l.main && !l.core) continue;
    for (const e of l.main ? [-1, 1] : [1]) {
      const d = e * (l.w / 2 + .45); let prev = null;
      for (let u = 5; u < l.len; u += 26) {
        const [s, v] = l.at(u), F = new Frame(s.x1, s.z1, s.dx, s.dz), p = F.p(v, 0, d);
        if (crossing(s, p[0], p[2], .5) || blocked(p[0], p[2])) { prev = null; continue; }
        use(p[0], p[2]);
        const g = new Frame(p[0], p[2], s.dx, s.dz), y0 = 8.9 + r() * .4, up = (y, o = 0, a = 0) => g.p(a, y, o);
        if (wired) { tube(plain, up(0), up(9.9), .17, .11, col('#a9a396'), 8, true); tube(plain, up(.1), up(1.5), .176, .17, col('#b8a24a'), 8); } else { tube(paint, up(.1), up(.9), .13, .1, col('#3a3d40'), 10); tube(paint, up(.9), up(8.55), .075, .05, col('#3a3d40'), 8, true); }   // 전선이 없는 곳은 가로등 기둥만
        if (wired) for (const y of [y0 - .75, y0]) { slab(fine, g, .1, .18, y, y + .1, -1.05, 1.05, STEEL); for (const o of [-.95, -.4, .4, .95]) tube(fine, g.p(.14, y + .1, o), g.p(.14, y + .3, o), .05, .035, col('#7a4a34'), 6); fine.bar(g.p(.12, y - .4, 0), g.p(.14, y, .7), .018, STEEL); fine.bar(g.p(.12, y - .4, 0), g.p(.14, y, -.7), .018, STEEL); }
        if (wired && r() < .4) {                                                // 변압기: 방열 핀·애자·받침
          const c = g.p(0, 0, .62 * e), k = col('#8b9192'); slab(fine, g, -.55, .55, 6.35, 6.45, e > 0 ? 0 : -1.05, e > 0 ? 1.05 : 0, STEEL); tube(paint, [c[0], 6.45, c[2]], [c[0], 7.5, c[2]], .36, .36, k, 12); tube(paint, [c[0], 7.5, c[2]], [c[0], 7.62, c[2]], .39, .3, mul(k, .8), 12, true);
          for (let i = 0; i < 10; i++) { const f = i * .628, o = [Math.cos(f), Math.sin(f)]; fine.quad([c[0] + o[0] * .34, 6.6, c[2] + o[1] * .34], [c[0] + o[0] * .47, 6.6, c[2] + o[1] * .47], [c[0] + o[0] * .47, 7.35, c[2] + o[1] * .47], [c[0] + o[0] * .34, 7.35, c[2] + o[1] * .34], mul(k, .8)); }
          for (const o of [-.17, 0, .17]) { const q = [c[0] + s.dx * o, 7.6, c[2] + s.dz * o]; tube(fine, q, [q[0], 7.9, q[2]], .05, .03, col('#7a4a34'), 6); wire(fine, [q[0], 7.9, q[2]], g.p(.14, y0 - .4, o * 4), .12, .012, BLK, 3); }
        }
        // 엉킨 통신선: 감아 둔 다발과 함
        if (messy) for (let j = 0, n = 1 + Math.floor(r() * 2); j < n; j++) { const c = g.p((r() - .5) * .3, 5.4 + r() * .9, -e * (.2 + r() * .1)), q = .24 + r() * .16, H = new Frame(c[0], c[2], s.dx, s.dz); cut.face(H, -q, q, c[1] - q, c[1] + q, 0, WHITE, CUT.coil); }
        if (messy) { if (r() < .6) slab(paint, g, -.2, .2, 4.6, 5.15, e > 0 ? -.38 : .16, e > 0 ? -.16 : .38, col('#3a3b3d')); if (r() < .7) { const q = new Frame(g.x, g.z, -s.dx * e, -s.dz * e); kit.face(q, -.17, .17, 1.7, 2.2, .2, WHITE, K(r() < .5 ? 'meter' : 'poster')); } }
        if (l.main || !wired) {                                                  // 가로등: 휜 팔과 납작한 등
          const o = -e, P = t => g.p(0, 8.5 + Math.sin(t * 1.57) * .95, o * 2.3 * t); for (let i = 0; i < 4; i++) tube(fine, P(i / 4), P((i + 1) / 4), .045, .04, STEEL, 6);
          const b = g.p(0, 9.42, o * 2.6), a = o > 0 ? 2.2 : -3, z = a + .8; slab(paint, g, -.13, .13, 9.42, 9.52, a, z, col('#5a5c5e')); glow.quad(g.p(-.1, 9.41, a + .06), g.p(.1, 9.41, a + .06), g.p(.1, 9.41, z - .06), g.p(-.1, 9.41, z - .06), col('#ffe2b0', 3));
          pools.push([b[0], b[2], F, 9.5, 5, col('#ffb870'), .8]); lamps.push([b[0], 7.5, b[2], 0xffc88a, 70]);
        }
        if (prev && wired) {
          const A = (o, y) => [prev[0] + F.nx * o, y, prev[2] + F.nz * o], C = (o, y) => [p[0] + F.nx * o, y, p[2] + F.nz * o];
          for (const o of [-.95, -.4, .4, .95]) wire(fine, A(o, prev.y + .3), C(o, y0 + .3), .35 + r() * .2, .016, BLK);
          for (let j = 0; j < (messy ? l.main ? 3 : 1 : 1); j++) { const y = 5.4 + j * .34 + r() * .2, o = -e * (.1 + r() * .22); wire(fine, A(o, y), C(o, y + (r() - .5) * .3), .3 + r() * .6, .024 + r() * .024, BLK, 6); }     // 굵은 묶음
          for (let j = 0; j < (messy ? l.main ? 9 : 4 : 1); j++) { const o = (r() - .5) * .5, q = r(); wire(fine, A(o, 5.1 + r() * 1.5), C((r() - .5) * .5, 5.1 + r() * 1.5), q < .2 ? 1 + r() * .7 : .25 + r() * .6, .009 + r() * .016, BLK); }
        }
        if (l.main && wired) { let best = 11, t = null; for (const q of drops) { const k = Math.hypot(q[1] - p[0], q[2] - p[2]); if (k < best) { best = k; t = q[0]; } } if (t) for (let j = 0; j < (messy ? 3 : 1); j++) wire(fine, up(5.6 + j * .3), [t[0] + s.dx * (r() - .5), t[1] + r() * .4, t[2] + s.dz * (r() - .5)], .2 + r() * .5, .012 + r() * .01, BLK, 5); }
        prev = p; prev.y = y0;
      }
    }
    if (fest) for (let u = 16 + r() * 8; u < l.len - 4; u += 27 + r() * 18) {
      const [s, v] = l.at(u), F = new Frame(s.x1, s.z1, s.dx, s.dz), w = l.w / 2 + l.sw, h = 7.7 + r() * 1.5, sag = .6 + r() * 1.3, num = 7 + Math.floor(r() * 7), sk = (r() - .5) * 5; let a = F.p(v - sk / 2, h, -w);
      use(a[0], a[2]);
      for (let t = 1; t <= num + 1; t++) { const f = t / (num + 1), b = F.p(v + sk * (f - .5), h - Math.sin(f * Math.PI) * sag, -w + 2 * w * f); fine.bar(a, b, .012, col('#111')); if (t <= num && r() < .95) lantern.push([b[0], b[1] - .42, b[2], r(), r() < .11 ? .10 : .34 + r() * .62]); a = b; }
    }
  }
  // 홍등: 살이 있는 천, 아래쪽이 밝음
  const Lb = new Batch(), body = (s, t) => { const f = (t - .5) * 2.5, q = .3 * Math.cos(f) * (1 - .045 * Math.abs(Math.cos(s * Math.PI * 12))); return [Math.cos(-s * 6.2832) * q, Math.sin(f) * .245, Math.sin(-s * 6.2832) * q]; };
  surf(Lb, body, 24, 7, null, null, (s, t) => { const g = (.42 + 1.05 * Math.exp(-((t - .4) ** 2) / .07)) * (.8 + .2 * Math.abs(Math.sin(s * Math.PI * 12))); return [g, .03 * g + .07 * g * g, .012 * g]; });
  for (const y of [.235, -.235]) { tube(Lb, [0, y - .035, 0], [0, y + .035, 0], .12, .12, col('#c98a1c', .8), 10); }
  tube(Lb, [0, -.27, 0], [0, -.36, 0], .02, .035, col('#d8901e', .9), 6); tube(Lb, [0, -.36, 0], [0, -.62, 0], .03, .05, col('#e0a030', .75), 6);
  const lm = new THREE.InstancedMesh(Lb.build(), new THREE.MeshBasicMaterial({ vertexColors: true }), Math.max(1, lantern.length)), mt = new THREE.Matrix4();
  lantern.forEach((p, i) => { const s = .9 + p[3] * .25; lm.setMatrixAt(i, mt.makeRotationFromEuler(new THREE.Euler((p[3] - .5) * .22, p[3] * 6, (p[3] * 7 % 1 - .5) * .2)).scale(new THREE.Vector3(s, s, s)).setPosition(p[0], p[1], p[2])); lm.setColorAt(i, new THREE.Color(p[4], p[4], p[4])); });
  lm.frustumCulled = false; if (lantern.length) scene.add(lm);

  // ── 바닥에 번진 빛: 도로 방향으로 길고 겹치지 않게 ──
  const placed = [];
  for (const [x, z, F, a, b, k, q] of pools) {
    if (placed.some(p => Math.hypot(p[0] - x, p[1] - z) < 4)) continue; placed.push([x, z]); use(x, z);
    // 사각형은 축에 맞춘 정사각형(main.js가 크기를 읽음), 무늬만 도로 방향으로 돌려 늘임
    const B = chunks.get(`${Math.floor(x / CH)},${Math.floor(z / CH)}`).pool, C = [[-a, a], [a, a], [a, -a], [-a, -a]], m = r() < .5 ? 1 : -1;
    B.quad(...C.map(([p, t]) => [x + p, .19, z + t]), mul(k, .2 * q), C.flatMap(([p, t]) => [.5 + m * (p * F.rx + t * F.rz) / (2.1 * a), .5 + (p * F.nx + t * F.nz) / (2.1 * b)]));
  }
  // 건물 사이 마당
  for (const c of chunks.values()) { const a = c.x - CH / 2, b = c.z - CH / 2; c.yard.quad([a, 0, b + CH], [a + CH, 0, b + CH], [a + CH, 0, b], [a, 0, b], col('#8d8880'), [a, b + CH, a + CH, b + CH, a + CH, b, a, b].map(v => v / 12)); }

  // ── 재질 ──
  await rest(); const std = o => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85, ...o });
  const ft = await T.facadeTextures(), basic = new THREE.MeshBasicMaterial({ vertexColors: true });
  const M = {
    facade: std({ map: ft.map, normalMap: ft.normalMap, roughnessMap: ft.roughnessMap, metalnessMap: ft.metalnessMap, roughness: 1, metalness: 1, emissiveMap: ft.emissiveMap, emissive: 0xffffff, emissiveIntensity: 1.05, onBeforeCompile: T.interiorShader }),
    paint: std({ roughness: .7 }), fine: std({}), prop: std({ roughness: .8, color: 0xaaa298 }), plain: std(await T.wallTextures()), roof: std({ side: THREE.DoubleSide }),
    glow: basic, signs: new THREE.MeshBasicMaterial({ vertexColors: true, map: T.signTexture(), alphaTest: .45, alphaToCoverage: true, onBeforeCompile: flicker }),
    kit: std({ ...maps.kit, bumpScale: 2, roughness: 1, emissive: 0xffffff, emissiveIntensity: .85, envMapIntensity: .8 }),
    cut: std({ map: maps.cut, alphaTest: .32, side: THREE.DoubleSide }),
    yard: std({ ...yardTextures(), bumpScale: 1.5, roughness: .9 }), tile: std({ ...tileTextures(), bumpScale: 2, roughness: .45, side: THREE.DoubleSide }),
    road: std({ ...T.asphaltTextures(), normalScale: new THREE.Vector2(.7, .7), roughness: 1, envMapIntensity: 1.5 }),
    side: std({ ...T.pavingTextures(), roughness: .72 }), marks: std({ map: wornTexture(), alphaTest: .4, roughness: .55 }),
    pool: new THREE.MeshBasicMaterial({ map: poolTexture(), vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
  };
  await rest(); if (mass.v) { const t = massTexture(), o = new THREE.Mesh(mass.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .92, map: t.map, emissiveMap: t.emissiveMap, emissive: 0xffffff, emissiveIntensity: .7 })); o.name = 'mass'; o.castShadow = false; scene.add(o); }
  const groups = [], FAR = ['fine', 'cut'];
  for (const c of chunks.values()) {
    const g = new THREE.Group(); g.cx = c.x; g.cz = c.z; g.far = [];
    for (const n in M) if (c[n].v) {
      const N = c[n].N; for (let i = 0; i < N.length; i += 3) if (!(N[i] || N[i + 1] || N[i + 2])) N[i + 1] = 1;   // 길이 0 법선은 화면에 흰 점을 만듦
      const o = new THREE.Mesh(c[n].build(), M[n]); o.name = n; c[n] = null;
      // main.js는 그림자 없는 질감 재질을 젖은 바닥으로 봄: 벽 재질은 모두 그림자를 켜 둠
      o.castShadow = ['facade', 'paint', 'plain', 'roof', 'tile', 'kit'].includes(n); o.receiveShadow = !['glow', 'signs', 'pool'].includes(n);
      if (n === 'signs') o.onBeforeRender = () => { TIME.value = performance.now() / 1000 % 1000; }; if (n === 'prop') g.prop = o; if (n === 'pool') o.renderOrder = 2; if (n === 'fine') g.fine = o; if (FAR.includes(n)) g.far.push(o); g.add(o);
    }
    scene.add(g); groups.push(g);
  }
  return { core, segs, lamps, lines: roadLines, cull(x, z) { for (const g of groups) { const d = Math.hypot(g.cx - x, g.cz - z); g.visible = d < Q.far + 45; for (const o of g.far) o.visible = d < Q.detail + 45; if (g.prop) g.prop.visible = d < Math.min(60, Q.detail * .5) + 45; } }, onOtherRoad: crossing };
}
