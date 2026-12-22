// 사진 질감(ambientCG, CC0) + 작은 3D 가게·방을 미리 구워 만든 외벽 atlas, 간판, 도로, 인도 질감
import * as THREE from 'three';
import { rng, pick, col, Frame, Batch, rest } from './util.js';
import { Q as QL, photoURL } from './quality.js';
import { region as RG, FONT, words, cjk, han, chars, KIND } from './region.js';

const r = rng(42);
const ctx = (w, h, o) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c.getContext('2d', o); };
function tex(g, srgb, repeat) {
  const t = new THREE.CanvasTexture(g.canvas);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = QL.anisotropy;
  return t;
}
// 큰 canvas는 GPU로 올린 뒤 메모리를 돌려줌
const release = t => { t.onUpdate = () => { t.image.width = t.image.height = 1; t.onUpdate = null; }; return t; };
function speckle(g, x, y, w, h, n, shades, max = 2, a = 0.12) {
  for (let i = 0; i < n; i++) {
    g.globalAlpha = r() * a; g.fillStyle = shades[Math.floor(r() * shades.length)];
    const s = 0.5 + r() * max; g.fillRect(x + r() * w, y + r() * h, s, s);
  }
  g.globalAlpha = 1;
}
const TH = FONT.main, ZH = FONT.sub, ZS = FONT.brush, TX = RG.texts;   // 주 글꼴, 보조 글꼴, 붓글씨

// ── 사진 ──
const img = {};
export async function loadPhotos() {
  const names = ['Asphalt015', 'Bricks059', 'PaintedPlaster017'], kinds = ['Color', 'NormalGL', 'Roughness'];
  // decode: 압축을 미리 풀어 atlas를 그릴 때 멈추지 않게 함. 가려진 탭에서는 끝나지 않을 수 있어 0.7초까지만 기다림
  const get = (key, file, again) => new Promise(ok => { const i = new Image(); i.onload = () => { i.decode().then(ok, ok); setTimeout(ok, 700); }; i.src = photoURL(file) + (again ? '?r=1' : ''); img[key] = i;
    i.onerror = () => { if (!again) { setTimeout(() => get(key, file, true).then(ok), 500); return; }   // 한 번 더 받아 보고, 안 되면 단색 그림으로 대신함
      const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); g.fillStyle = /nor/i.test(file) ? 'rgb(128,128,255)' : /arm$/.test(file) ? 'rgb(255,190,0)' : /Rough/.test(file) ? '#bebebe' : '#8a857c'; g.fillRect(0, 0, 64, 64); img[key] = c; console.warn('질감 사진을 받지 못해 단색으로 대신함', file); ok(); }; });
  await Promise.all([...names.flatMap(n => kinds.map(k => get(n + k, `${n}_1K-JPG_${k}`))),
    ...['pavement_06', 'rusty_metal_shutter', 'worn_mossy_plasterwall', 'worn_corrugated_iron'].flatMap(n => ['diff', 'nor_gl', 'arm'].map(k => get(`${n}_${k}`, `${n}_${k}`)))]);
}
export function photoTextures(name) {
  const t = (k, srgb) => { const x = new THREE.Texture(img[name + k]); if (srgb) x.colorSpace = THREE.SRGBColorSpace; x.wrapS = x.wrapT = THREE.RepeatWrapping; x.anisotropy = QL.anisotropy; x.needsUpdate = true; return x; };
  return { map: t('Color', true), normalMap: t('NormalGL'), roughnessMap: t('Roughness') };
}

// ── 외벽 atlas: 윗줄 위층 8칸(작게), 아래 가게 20칸(5×4). 한 칸 = 가로 4m × 세로 1개 층 ──
export const SHOP_N = 20;
const AT = QL.atlas, S = Math.floor(AT / 5), S0 = 1024;  // S = 구울 때 한 칸의 px, S0 = 얼룩·전단지를 그릴 때 쓰는 좌표 크기
const spot = i => i < 8 ? [i / 8, 0, 1 / 8] : [(i - 8) % 5 / 5, 1 / 8 + Math.floor((i - 8) / 5) / 5, 1 / 5];   // 왼쪽, 위, 크기 (0~1)
export const upperUV = i => cell(i % 8), shopUV = i => cell(8 + i % SHOP_N);
function cell(i) {
  const [x, y, w] = spot(i), e = 0.0008, u0 = x + e, u1 = x + w - e, v1 = 1 - y - e, v0 = 1 - y - w + e;
  return [u0, v0, u1, v0, u1, v1, u0, v1];
}

// 소품용 그림판 1024: 상표·포스터·나무결·시계
const CELLS = {};
function propSheet() {
  const g = ctx(1024, 1024), P = 128;
  const at = (name, cx, cy, w, h, f) => {
    const x = cx * P, y = cy * P, W = w * P, H = h * P;
    g.save(); g.beginPath(); g.rect(x, y, W, H); g.clip(); g.translate(x, y); f(W, H); g.restore();
    CELLS[name] = [(x + 2) / 1024, 1 - (y + H - 2) / 1024, (x + W - 2) / 1024, 1 - (y + 2) / 1024];
  };
  const text = (s, x, y, size, k, f = ZH, w = 900, max) => { g.fillStyle = k; g.font = `${w} ${size}px ${f}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, x, y, max); };
  at('white', 0, 0, 1, 1, (w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); });
  const Z = chars(TX.labelMarks), T = TX.labels;
  const A = ['#c8202a', '#e8b11f', '#1f7a45', '#f2ead6', '#1d5a9c', '#d65a1a', '#7b1f4a', '#f0f0ee', '#2aa3a8', '#3a2417'];
  for (let i = 0; i < 23; i++) at('p' + i, (i + 1) % 8, Math.floor((i + 1) / 8), 1, 1, (w, h) => {
    const a = A[i % 10], b = A[(i * 3 + 4) % 10], k = A[(i * 7 + 1) % 10]; g.fillStyle = a; g.fillRect(0, 0, w, h);
    if (i % 4 === 0) { g.fillStyle = b; g.fillRect(0, h * .6, w, h * .4); g.fillStyle = k; g.beginPath(); g.arc(w / 2, h * .42, 34, 0, 7); g.fill(); }
    else if (i % 4 === 1) { g.fillStyle = b; g.beginPath(); g.moveTo(0, 0); g.lineTo(w, 0); g.lineTo(0, h * .7); g.fill(); g.fillStyle = '#fff'; g.fillRect(16, 44, 96, 44); }
    else if (i % 4 === 2) { g.strokeStyle = b; g.lineWidth = 8; g.strokeRect(12, 12, w - 24, h - 24); }
    else { for (let j = 0; j < 5; j++) { g.fillStyle = j % 2 ? b : a; g.fillRect(0, j * 26, w, 26); } g.fillStyle = '#fff'; g.beginPath(); g.ellipse(64, 60, 46, 34, 0, 0, 7); g.fill(); }
    text(i % 3 ? Z[i % Z.length] : T[i % T.length], 64, 58, i % 3 ? 50 : 30, i % 2 ? '#8d1512' : (a === '#f2ead6' || a === '#f0f0ee' ? '#a01512' : '#fff6d8'), i % 3 ? ZS : TH, 900, 110);
    g.fillStyle = 'rgba(0,0,0,.45)'; for (let j = 0; j < 3; j++) g.fillRect(26, 98 + j * 7, 40 + r() * 36, 2.5);
  });
  at('menu', 0, 3, 4, 2, (w, h) => {
    g.fillStyle = '#f6efdc'; g.fillRect(0, 0, w, h); g.fillStyle = '#b3160f'; g.fillRect(0, 0, w, 46); text(TX.menuTitle, w / 2, 23, 30, '#ffe58a', TH, 700);
    TX.menu.slice(0, 10).forEach((s, i) => { const x = i % 2 * 256 + 100, y = 72 + Math.floor(i / 2) * 38; text(s, x, y, 25, '#231a14', TH, 700); text(String(TX.menuPrice[0] + (i * TX.menuPrice[1]) % TX.menuPrice[2]), x + 118, y, 25, '#b3160f', TH, 700); });
  });
  at('plaque', 4, 3, 4, 1, (w, h) => { g.fillStyle = '#7d0c0a'; g.fillRect(0, 0, w, h); g.strokeStyle = '#e2ab3a'; g.lineWidth = 7; g.strokeRect(8, 8, w - 16, h - 16); text(TX.plaque, w / 2, 66, 84, '#f5c552', ZS, 900, w - 40); });
  at('clock', 4, 4, 1, 1, () => { g.fillStyle = '#efeadb'; g.fillRect(0, 0, 128, 128); g.lineWidth = 9; g.strokeStyle = '#4a2a16'; g.beginPath(); g.arc(64, 64, 58, 0, 7); g.stroke(); g.lineWidth = 4; g.strokeStyle = '#111'; for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; g.beginPath(); g.moveTo(64 + 44 * Math.cos(a), 64 + 44 * Math.sin(a)); g.lineTo(64 + 50 * Math.cos(a), 64 + 50 * Math.sin(a)); g.stroke(); } g.beginPath(); g.moveTo(42, 48); g.lineTo(64, 64); g.lineTo(78, 28); g.stroke(); });
  at('cal', 5, 4, 1, 1, () => { g.fillStyle = '#fbf6ec'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#c21a16'; g.fillRect(0, 0, 128, 40); text(TX.calendar, 64, 82, 58, '#c21a16', TH); });
  at('ink', 6, 4, 2, 1, (w, h) => { g.fillStyle = '#d9c9a2'; g.fillRect(0, 0, w, h); for (let i = 0; i < 5; i++) { g.fillStyle = `rgba(40,45,42,${.18 + i * .1})`; g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += 16) g.lineTo(x, h * (.35 + i * .12) - Math.abs(Math.sin(x * .02 + i * 2)) * 34 + r() * 7); g.lineTo(w, h); g.fill(); } g.fillStyle = '#b02018'; g.fillRect(226, 14, 16, 26); });
  at('wood', 0, 5, 2, 2, (w, h) => { g.fillStyle = '#d2c2ae'; g.fillRect(0, 0, w, h); for (let i = 0; i < 420; i++) { g.fillStyle = `rgba(${r() < .6 ? '50,28,12' : '255,240,215'},${r() * .16})`; const x = r() * w, k = 40 + r() * 216; g.fillRect(x, r() * h, .6 + r() * 2.4, k); } });
  at('tile', 2, 5, 2, 2, (w, h) => { g.fillStyle = '#a9a294'; g.fillRect(0, 0, w, h); for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const v = 222 + r() * 30; g.fillStyle = `rgb(${v},${v},${v * .97})`; g.fillRect(x * 32 + 1.5, y * 32 + 1.5, 29.5, 29.5); } });
  at('floor', 4, 5, 2, 2, (w, h) => { for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { const v = (x + y) % 2 ? 235 : 178; g.fillStyle = `rgb(${v},${v * .93},${v * .82})`; g.fillRect(x * 64, y * 64, 63, 63); g.fillStyle = 'rgba(120,50,30,.4)'; g.beginPath(); g.moveTo(x * 64 + 32, y * 64 + 14); g.lineTo(x * 64 + 50, y * 64 + 32); g.lineTo(x * 64 + 32, y * 64 + 50); g.lineTo(x * 64 + 14, y * 64 + 32); g.fill(); } });
  at('stain', 6, 5, 2, 2, (w, h) => { g.fillStyle = '#eee6d8'; g.fillRect(0, 0, w, h); for (let i = 0; i < 50; i++) { const x = r() * w, y = r() * h, s = 20 + r() * 70, k = g.createRadialGradient(x, y, 0, x, y, s); k.addColorStop(0, 'rgba(110,85,55,.13)'); k.addColorStop(1, 'rgba(110,85,55,0)'); g.fillStyle = k; g.fillRect(x - s, y - s, 2 * s, 2 * s); } });
  at('post1', 0, 7, 1, 1, (w, h) => { g.fillStyle = '#c21a16'; g.fillRect(0, 0, w, h); text(TX.luck, 64, 66, 92, '#f7c948', ZS, 900, 118); });
  at('post2', 1, 7, 1, 1, (w, h) => { const k = g.createLinearGradient(0, 0, 0, h); k.addColorStop(0, '#3aa0c8'); k.addColorStop(1, '#f4d27a'); g.fillStyle = k; g.fillRect(0, 0, w, h); g.fillStyle = '#1f6a3a'; g.beginPath(); g.moveTo(0, 128); g.lineTo(50, 60); g.lineTo(128, 128); g.fill(); text(TX.travel, 64, 26, 26, '#fff', TH, 900, 124); });
  at('post3', 2, 7, 1, 1, (w, h) => { g.fillStyle = '#ffd93a'; g.fillRect(0, 0, w, h); text(TX.sale[0], 64, 44, 34, '#c21a16', TH, 900, 128); text(TX.sale[1], 64, 92, 44, '#c21a16', ZH, 900, 124); });
  at('keys', 3, 7, 2, 1, (w, h) => { g.fillStyle = '#5c371f'; g.fillRect(0, 0, w, h); for (let y = 0; y < 4; y++) for (let x = 0; x < 9; x++) { g.fillStyle = '#1d0f08'; g.fillRect(x * 28 + 4, y * 31 + 4, 23, 24); if ((x * 5 + y * 3) % 4) { g.fillStyle = '#e3b64a'; g.fillRect(x * 28 + 13, y * 31 + 8, 4, 15); } } });
  at('silk', 5, 7, 1, 1, (w, h) => { g.fillStyle = '#e4c98e'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(150,40,30,.5)'; for (let i = 0; i < 12; i++) { g.beginPath(); g.arc(r() * w, r() * h, 6 + r() * 12, 0, 7); g.stroke(); } });
  const t = new THREE.CanvasTexture(g.canvas); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter;
  return t;
}

// 그림판의 특정 칸을 입혀 부품 추가
function on(B, name, f) {
  const s = B.v * 2; f(); const [a, b, c, d] = CELLS[name], U = B.U;
  for (let i = s; i < U.length; i += 2) { U[i] = a + Math.min(1, Math.max(0, U[i])) * (c - a); U[i + 1] = b + Math.min(1, Math.max(0, U[i + 1])) * (d - b); }
}
const G = {                                            // 공용 부품 모양
  ball: new THREE.SphereGeometry(1, 10, 7), cyl: new THREE.CylinderGeometry(1, 1, 1, 12), arc: new THREE.TorusGeometry(1, .13, 4, 12, Math.PI).rotateZ(Math.PI).scale(1, 1.5, 1),
  ring: new THREE.TorusGeometry(1, .16, 4, 12), cone: new THREE.ConeGeometry(1, 1, 12),
  bottle: new THREE.LatheGeometry([[0, 0], [.5, 0], [.5, .6], [.42, .7], [.17, .8], [.17, 1], [0, 1]].map(p => new THREE.Vector2(...p)), 10),
  post: new THREE.LatheGeometry([[0, 0], [.5, 0], [.5, .08], [.24, .12], [.2, .2], [.42, .36], [.46, .48], [.27, .72], [.18, .82], [.34, .87], [.5, .92], [.5, 1], [0, 1]].map(p => new THREE.Vector2(...p)), 12),
  duck: new THREE.LatheGeometry([[0, 0], [.1, .02], [.42, .12], [.6, .3], [.56, .52], [.36, .74], [.17, .88], [.12, 1.12], [.1, 1.4], [0, 1.44]].map(p => new THREE.Vector2(...p)), 12),
  body: new THREE.LatheGeometry([[0, 0], [.17, 0], [.16, .2], [.15, .34], [.19, .52], [.2, .6], [.15, .67], [.06, .7], [.055, .78], [0, .78]].map(p => new THREE.Vector2(...p)), 14).scale(1.1, 1, .66),
  leg: new THREE.LatheGeometry([[0, 0], [.05, 0], [.06, .3], [.068, .5], [.088, .8], [.09, .92], [0, .95]].map(p => new THREE.Vector2(...p)), 10),
  limb: new THREE.CapsuleGeometry(.043, .27, 3, 8),
};
const F0 = new Frame(0, 0, 1, 0), M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = (x, y, z) => new THREE.Vector3(x, y, z);
const put = (B, g, k, x, y, z, sx, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0, c = 'white') => on(B, c, () => B.geo(g, k, M4.compose(V(x, y, z), Q.setFromEuler(new THREE.Euler(rx, ry, rz)), V(sx, sy, sz))));
const box = (B, F, a, b, c, d, e, f, k, n = 'white') => on(B, n, () => B.box(F, a, b, c, d, e, f, k));
const face = (B, F, a, b, c, d, z, k, n = 'white') => on(B, n, () => B.face(F, a, b, c, d, z, k));

// 구울 장면 하나: E 외부, EM 외부 금속, I 실내, IM 실내 금속, L 스스로 빛나는 것
class Kit {
  constructor(H) { this.H = H; for (const n of ['E', 'EM', 'I', 'IM', 'L']) this[n] = new Batch(); this.holes = []; this.lights = []; this.fill = '#ffe2bd'; this.bounce = .5; this.expo = 1; this.drip = []; this.glass = []; }
  hole(x0, x1, y0, y1, arch = 0) { this.holes.push([x0, x1, y0, y1, arch]); }
  lamp(x, y, z, k, i) { this.lights.push([x, y, z, k, i]); }
  // 방 상자 (안쪽 면만)
  room(x0, x1, y0, y1, z1, wall, floor, ceil, cw = 'stain', cf = 'floor', n = 3) {
    const B = this.I, w = col(wall), t = (a, b, c, d, k, name) => on(B, name, () => B.quad(a, b, c, d, k));
    for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) { const a = x0 + (x1 - x0) * i / n, b = x0 + (x1 - x0) * (i + 1) / n, c = y0 + (y1 - y0) * j / 2, d = y0 + (y1 - y0) * (j + 1) / 2; t([a, c, z1], [b, c, z1], [b, d, z1], [a, d, z1], w, cw); }
    for (let i = 0; i < 4; i++) {
      const a = z1 * i / 4, b = z1 * (i + 1) / 4, h = (y0 + y1) / 2;
      for (const [c, d] of [[y0, h], [h, y1]]) { t([x0, c, a], [x0, c, b], [x0, d, b], [x0, d, a], w, cw); t([x1, c, b], [x1, c, a], [x1, d, a], [x1, d, b], w, cw); }
      for (let j = 0; j < n; j++) { const p = x0 + (x1 - x0) * j / n, q = x0 + (x1 - x0) * (j + 1) / n; t([p, y0, a], [q, y0, a], [q, y0, b], [p, y0, b], col(floor), cf); t([p, y1, b], [q, y1, b], [q, y1, a], [p, y1, a], col(ceil), 'stain'); }
    }
  }
  tube(x, y, z, len, k, i, alongX = true) { box(this.L, F0, x - (alongX ? len / 2 : .03), x + (alongX ? len / 2 : .03), y - .035, y, z - (alongX ? .03 : len / 2), z + (alongX ? .03 : len / 2), col(k, 5)); box(this.I, F0, x - (alongX ? len / 2 : .06), x + (alongX ? len / 2 : .06), y, y + .05, z - (alongX ? .06 : len / 2), z + (alongX ? .06 : len / 2), col('#ddd')); this.lamp(x, y - .06, z, k, i); }
  person(x, y, z, shirt, ry = 0, s = 1, B = this.I) {
    const c = Math.cos(ry), n = Math.sin(ry), hair = col(pick(r, ['#0d0a09', '#14100d', '#5a5450'])), skin = col(pick(r, ['#a9714c', '#c08a62', '#8f5d3d'])), k = col(shirt);
    put(B, G.body, k, x, y + .86 * s, z, s, s, s, 0, ry); const leg = col(pick(r, ['#23232b', '#2f3a55', '#4a4034'])); for (const e of [-1, 1]) { put(B, G.leg, leg, x + c * e * .085 * s, y, z - n * e * .085 * s, s, s, s, 0, ry); put(B, G.ball, col('#191512'), x + c * e * .09 * s, y + .035, z - n * e * .09 * s, .05 * s, .04, .12 * s, 0, ry); }
    put(B, G.ball, skin, x, y + 1.66 * s, z, .088 * s, .115 * s, .1 * s, 0, ry); put(B, G.ball, hair, x - n * .02, y + 1.69 * s, z - c * .022, .1 * s, .112 * s, .108 * s, 0, ry);
    for (const e of [-1, 1]) { const ax = x + c * e * .225 * s, az = z - n * e * .225 * s; put(B, G.limb, k, ax, y + 1.32 * s, az, s, s, s, .1, ry, e * .12); put(B, G.limb, skin, ax + n * .12 * s, y + 1.08 * s, az + c * .12 * s, s * .8, s, s * .8, 1, ry, 0); }
  }
  // 선반 한 줄에 물건 채우기
  goods(F, a, b, y, d, maxH, kind = 'mix', step = 0) {
    for (let u = a + .02; u < b - .05;) {
      const t = kind === 'mix' ? pick(r, ['box', 'box', 'box', 'bottle', 'jar']) : kind, h = maxH * (.55 + r() * .4), same = 1 + Math.floor(r() * 4), n = 'p' + Math.floor(r() * 23), k = col(pick(r, ['#ffffff', '#f3e6cc', '#e8f0f2']));
      const w = t === 'box' ? .07 + r() * .12 : t === 'bottle' ? .07 + r() * .03 : .1 + r() * .05, kb = col(pick(r, ['#2c5a2a', '#7a3a12', '#c9a24a', '#b03020', '#3b2a1c', '#d8d2bc']));
      for (let i = 0; i < same && u + w < b; i++, u += w + .008 + step) {
        if (r() < .04) continue;
        const p = F.p(u + w / 2, y, d - .02 - r() * .03);
        if (t === 'box') box(this.I, F, u, u + w, y, y + h, d - .2, d - r() * .025, k, n);
        else if (t === 'bottle') { put(this.I, G.bottle, kb, ...p, w, h, w); box(this.I, F, u + w * .1, u + w * .9, y + h * .2, y + h * .5, d - .06, d + .012, k, n); }
        else { const jh = h * .75; put(this.I, G.cyl, kb, p[0], y + jh / 2, p[2], w / 2, jh, w / 2); put(this.I, G.cyl, col('#b9281e'), p[0], y + jh + .012, p[2], w * .46, .03, w * .46); box(this.I, F, u + w * .22, u + w * .78, y + jh * .3, y + jh * .65, d - .06, d + .02, col('#fff3d8'), n); }
      }
      u += r() * .02;
    }
  }
  shelf(F, a, b, y0, y1, rows, d, kind, wood = '#6b4023', gap = 0) {
    const h = (y1 - y0) / rows, w = col(wood);
    for (let i = 0; i <= rows; i++) box(this.I, F, a, b, y0 + i * h - .025, y0 + i * h, 0, d + .02, w, 'wood');
    for (const u of [a, (a + b) / 2, b]) box(this.I, F, u - .015, u + .015, y0, y1, 0, d + .015, w, 'wood');
    for (let i = 0; i < rows; i++) this.goods(F, a, b, y0 + i * h, d - .01, h * .92, Array.isArray(kind) ? kind[i % kind.length] : kind, gap);
  }
  // 건물 앞면 부재
  frame(x0, x1, y0, y1, n, k, z = -.09, t = .05, rail = []) {
    const c = col(k), b = (a, q, d, e) => box(this.E, F0, a, q, d, e, z - .04, z + .03, c, 'wood');
    for (let i = 0; i <= n; i++) { const x = x0 + (x1 - x0) * i / n; b(Math.max(x0, x - t / 2), Math.min(x1, x + t / 2), y0, y1); }
    b(x0, x1, y0, y0 + t); b(x0, x1, y1 - t, y1); for (const y of rail) b(x0, x1, y - t / 2, y + t / 2);
  }
  sill(x0, x1, y, k = '#efeae0', out = .13, h = .08) { box(this.E, F0, x0 - .08, x1 + .08, y - h, y, -.12, out, col(k), 'stain'); this.drip.push([x0 - .08, x1 + .08, y - h]); }
  mould(x0, x1, y0, y1, k = '#f1ece0', w = .09, d = .05) { for (const [a, b, c, e] of [[x0 - w, x0, y0, y1 + w], [x1, x1 + w, y0, y1 + w], [x0, x1, y1, y1 + w]]) box(this.E, F0, a, b, c, e, 0, d, col(k), 'stain'); }
  louver(F, a, b, y0, y1, d, k) {
    const c = col(k), D = col(k, .1), s = .05; box(this.E, F, a, a + s, y0, y1, d, d + .045, c, 'wood'); box(this.E, F, b - s, b, y0, y1, d, d + .045, c, 'wood');
    for (const y of [y0, (y0 + y1) / 2 - .03, y1 - .06]) box(this.E, F, a, b, y, y + .06, d, d + .045, c, 'wood');
    this.E.face(F, a, b, y0, y1, d + .004, D);  const u = this.E.U; for (let i = u.length - 12; i < u.length; i++) u[i] = i % 2 ? CELLS.white[1] + .02 : CELLS.white[0] + .02;
    for (let y = y0 + .07; y < y1 - .08; y += .05) if (r() > .012) on(this.E, 'wood', () => this.E.quad(F.p(a + s, y, d + .04), F.p(b - s, y, d + .04), F.p(b - s, y + .034, d + .008), F.p(a + s, y + .034, d + .008), col(k, .85 + r() * .25)));
  }
  curtain(x0, x1, y0, y1, z, k, glow) {
    const n = Math.max(6, Math.round((x1 - x0) / .025)), B = glow ? this.L : this.I, ph = r() * 9;
    for (let i = 0; i < n; i++) {
      const a = x0 + (x1 - x0) * i / n, b = x0 + (x1 - x0) * (i + 1) / n, f = .55 + .3 * Math.sin(i * 1.05 + ph) + .15 * Math.sin(i * .43);
      for (let j = 0; j < 4; j++) { const c = y0 + (y1 - y0) * j / 4, d = y0 + (y1 - y0) * (j + 1) / 4; face(B, F0, a, b, c, d, z + f * .02, col(k, (glow || 1) * f * (.55 + j * .15)), 'silk'); }
    }
  }
  grille(x0, x1, y0, y1, z, kind, k = '#d6d6d0') {
    const c = col(k), t = .007, bar = (a, b) => on(this.E, 'white', () => this.E.bar(a, b, t, c));
    const n = Math.round((x1 - x0) / .13); for (let i = 0; i <= n; i++) { const x = x0 + (x1 - x0) * i / n; bar([x, y0, z], [x, y1, z]); }
    for (let y = y0; y <= y1 + .001; y += (y1 - y0) / 4) bar([x0, y, z], [x1, y, z]);
    if (kind) for (let i = 0; i < n; i++) put(this.E, G.ring, c, x0 + (x1 - x0) * (i + .5) / n, (y0 + y1) / 2, z, .055, .055, .02);
  }
  roller(x0, x1, y0, y1, k, z = -.14) {
    const c = col(k); let i = 0;
    for (let y = y0; y < y1; y += .085, i++) { const dent = (r() - .5) * .006, P = [[0, 0], [.012, .024], [.05, .034], [.076, .02], [.085, 0]]; for (let j = 0; j < 4; j++) on(this.E, 'stain', () => this.E.quad([x0, y + P[j][0], z + P[j][1] + dent], [x1, y + P[j][0], z + P[j][1]], [x1, y + P[j + 1][0], z + P[j + 1][1]], [x0, y + P[j + 1][0], z + P[j + 1][1] + dent], c)); }
    box(this.EM, F0, x0, x1, y0 - .05, y0 + .02, z - .01, z + .05, col('#9a9d9c'));
    for (const x of [x0, x1]) box(this.EM, F0, x - .035, x + .035, y0 - .05, y1, z - .02, z + .07, col('#85888a'));
  }
}

const back = z => new Frame(0, z, 1, 0), left = x => new Frame(x, 0, 0, -1), right = x => new Frame(x, 0, 0, 1);
const FL = .15, TOP = 2.95;                            // 인도 높이, 가게 문 높이

const SHOPS = [
  k => goldShop(k, '#8d0f0f', '#a80f14', '#b3131a'),
  k => {                                               // 약재상: 서랍장·유리병
    shopBase(k, 4.6, '#c9a877', '#b08a62', '#e8dcc4'); const W = '#7a4320', B = back(-4.3), L = left(-1.83), R = right(1.83);
    const drawers = (F, a, b, y0, y1) => { box(k.I, F, a, b, y0, y1, 0, .3, col('#4b2510'), 'wood'); for (let y = y0 + .02; y < y1 - .1; y += .158) for (let u = a + .02; u < b - .12; u += .176) { const o = r() < .05 ? .1 : 0; box(k.I, F, u, u + .16, y, y + .142, .3, .32 + o, col(W, .8 + r() * .45), 'wood'); box(k.I, F, u + .045, u + .115, y + .085, y + .12, .32, .324 + o, col('#efe2c0')); put(k.IM, G.ball, col('#e0ae50'), ...F.p(u + .08, y + .05, .335 + o), .014); } };
    drawers(B, -1.8, 1.8, FL, 1.42); k.shelf(B, -1.8, 1.8, 1.45, 2.75, 3, .28, ['jar', 'jar', 'box'], W);
    drawers(L, 1.5, 4.2, FL, 1.2); k.shelf(L, 1.5, 4.2, 1.25, 2.7, 4, .26, ['jar', 'mix', 'box'], W); k.shelf(R, -4.2, -.5, FL + .1, 2.6, 6, .28, ['mix', 'jar', 'box'], W);
    box(k.I, F0, -1.6, .7, FL, 1.0, -2.2, -1.65, col('#6b3617'), 'wood'); box(k.I, F0, -1.65, .75, 1, 1.05, -2.25, -1.6, col('#96592c'), 'wood');
    put(k.IM, G.cyl, col('#d8b060'), -.2, 1.2, -1.9, .012, .3, .012); for (const e of [-1, 1]) put(k.IM, G.cyl, col('#e6c070'), -.2 + e * .16, 1.12, -1.9, .08, .012, .08);
    for (let i = 0; i < 5; i++) put(k.I, G.cyl, col(pick(r, ['#7a3a12', '#c89a52', '#54341c'])), -1.4 + i * .17, 1.14, -1.85, .065, .18, .065);
    for (let i = 0; i < 6; i++) { const x = -1.5 + (i % 3) * .5, z = -.35 - Math.floor(i / 3) * .5, y = FL + .28 + Math.floor(i / 3) * .16, c = ['#b98a4a', '#7c4a26', '#d9c08a', '#9c2f1c', '#5b3a24', '#c9a05c'][i]; put(k.I, G.cyl, col('#cdb88e'), x, y / 2 + .05, z, .22, y - .05, .22, 0, 0, 0, 'stain'); put(k.I, G.ball, col(c), x, y, z, .2, .09, .2); for (let j = 0; j < 26; j++) { const a = r() * 6.3, q = r() * .17; put(k.I, G.ball, col(c, .7 + r() * .6), x + Math.cos(a) * q, y + .085 - q * .2, z + Math.sin(a) * q, .028, .015, .02, r(), r(), r()); } face(k.I, F0, x - .08, x + .08, y + .02, y + .14, z + .235, col('#fff'), 'post3'); }
    k.person(-.7, FL, -2.75, '#e4ded0', .2); k.person(1.0, FL, -1.2, '#4a6a8a', 2.6, .96); face(k.I, B, -.6, .6, 2.76, 2.93, .3, col('#fff'), 'plaque');
    k.tube(-.6, 2.9, -1.3, 1.2, '#ffe6b8', 5); k.tube(.6, 2.9, -3.2, 1.2, '#ffe6b8', 5); k.expo = 1.25;
  },
  k => {                                               // 오리구이 식당
    shopBase(k, 6, '#eef0ea', '#c8b9a0', '#efeee6', 'tile'); const steel = col('#c4c9cc'), B = back(-5.6);
    box(k.IM, F0, -1.8, .15, FL, .88, -.95, -.3, steel); box(k.IM, F0, -1.8, .15, .88, .92, -.98, -.26, col('#e4e8ea')); face(k.I, F0, -1.3, -.35, .3, .78, -.29, col('#fff'), 'menu');
    for (const x of [-1.8, .13]) for (const z of [-.9, -.3]) box(k.IM, F0, x, x + .025, .92, 1.95, z, z + .025, steel); box(k.IM, F0, -1.8, .155, 1.93, 1.99, -.95, -.27, steel); box(k.L, F0, -1.7, .05, 1.9, 1.93, -.45, -.42, col('#ffc070', 5)); k.lamp(-1.2, 1.86, -.3, '#ffb060', 1.3); k.lamp(-.4, 1.86, -.3, '#ffb060', 1.3);
    on(k.IM, 'white', () => k.IM.bar([-1.78, 1.82, -.6], [.14, 1.82, -.6], .01, steel));
    for (let i = 0; i < 8; i++) { const x = -1.64 + i * .23, s = .3 + r() * .05, d = i % 4 === 3; if (d) { box(k.I, F0, x - .06, x + .06, 1.18, 1.72, -.64, -.56, col('#a32a14'), 'stain'); box(k.I, F0, x - .055, x + .055, 1.16, 1.7, -.558, -.55, col('#d8743a')); } else { put(k.I, G.duck, col(pick(r, ['#8f3a10', '#a84a16', '#7a2c0c'])), x, 1.72 - s * 1.44, -.6, s * .62, s, s * .52, .06, r() * 3, 0, 'silk'); for (const e of [-1, 1]) put(k.I, G.ball, col('#7c300e'), x + e * s * .3, 1.72 - s * 1.0, -.56, .025, .075, .03, 0, 0, e * .5); } on(k.IM, 'white', () => k.IM.bar([x, 1.7, -.6], [x, 1.83, -.6], .005, steel)); }
    put(k.I, G.cyl, col('#a4703c'), -.35, .96, -.55, .2, .08, .2); for (let i = 0; i < 7; i++) put(k.I, G.ball, col('#9a4216'), -.45 + i * .035, 1.01, -.55, .02, .03, .07); for (let i = 0; i < 3; i++) put(k.IM, G.cyl, col('#d5dadc'), -1.55 + i * .28, 1.02, -.5, .12, .2, .12);
    const table = (x, z) => { box(k.IM, F0, x - .4, x + .4, .86, .89, z - .3, z + .3, col('#d8dcde')); on(k.I, 'white', () => { for (const a of [-.34, .34]) for (const b of [-.24, .24]) k.I.bar([x + a, FL, z + b], [x + a, .86, z + b], .014, col('#666')); }); for (const [a, b] of [[-.2, .45], [.2, .45], [-.2, -.45], [.2, -.45]]) { put(k.I, G.cyl, col('#c02a20'), x + a, .58, z + b, .14, .035, .14); put(k.I, G.cone, col('#a82018'), x + a, .37, z + b, .15, .42, .15); } for (let i = 0; i < 3; i++) put(k.I, G.cyl, col(pick(r, ['#f4f4f0', '#e8d8a8', '#cfe0ea'])), x - .2 + i * .2, .92, z + (r() - .5) * .2, .07, .05, .07); for (let i = 0; i < 4; i++) put(k.I, G.bottle, col(['#7a2a10', '#c02a1a', '#d8a030', '#eee'][i]), x + .26, .89, z - .2 + i * .07, .05, .17, .05); };
    for (const [x, z] of [[1.15, -1.3], [1.15, -2.9], [-.9, -2.6], [-.9, -4.2], [1.0, -4.4]]) table(x, z);
    k.person(-.9, FL, -1.4, '#f4f4f2', .15); k.person(1.4, FL - .38, -.95, '#2f5f9a', 2.9, .95); k.person(.95, FL - .38, -3.35, '#8a3a4a', .2, .95); k.person(-.7, FL - .38, -3.0, '#d8b23a', .1, .95); k.person(.2, FL, -3.6, '#b8b8b0', 1.3);
    face(k.I, B, -1.7, .3, 1.7, 2.7, .03, col('#fff'), 'menu'); face(k.I, B, .7, 1.1, 2.1, 2.5, .03, col('#fff'), 'clock'); face(k.I, right(1.83), -2.6, -1.9, 1.5, 2.2, .02, col('#fff'), 'post1'); face(k.I, right(1.83), -3.9, -3.1, 1.5, 2.2, .02, col('#fff'), 'post2');
    box(k.IM, B, 1.15, 1.8, FL, 2.0, .05, .6, col('#c9ced0')); box(k.L, B, 1.2, 1.75, .4, 1.9, .6, .605, col('#a9d2e8', .55)); k.goods(back(-4.98), 1.2, 1.74, .8, .02, .3, 'bottle'); k.goods(back(-4.98), 1.2, 1.74, 1.3, .02, .3, 'bottle');
    for (const [x, z] of [[-.8, -1.9], [.9, -1.9], [-.8, -4], [.9, -4]]) k.tube(x, 2.9, z, 1.15, '#f3fbff', 4.2);
    for (const x of [-.1]) { put(k.I, G.cyl, col('#888'), x, 2.75, -3, .015, .4, .015); for (let i = 0; i < 4; i++) put(k.I, G.ball, col('#8a6a40'), x + Math.cos(i * 1.57 + .4) * .33, 2.56, -3 + Math.sin(i * 1.57 + .4) * .33, .3, .01, .07, 0, -i * 1.57 - .4); }
    k.fill = '#fff4e0'; k.expo = 1.1;
  },
  k => { shopBase(k, .5, '#222', '#222', '#222'); k.roller(-1.78, 1.78, FL + .06, TOP, '#8fa0a2'); for (const x of [-.5, .5]) box(k.EM, F0, x - .05, x + .05, .42, .47, -.12, -.06, col('#777')); box(k.EM, F0, -.04, .04, .24, .34, -.1, -.05, col('#b08a3a')); k.deco = 'closed'; },
  k => {                                               // 반쯤 내린 셔터와 창고
    shopBase(k, 5, '#b9ad98', '#8c8478', '#a8a094'); k.roller(-1.78, 1.78, 1.85, TOP, '#5d8597');
    for (let j = 0; j < 3; j++) for (let x = -1.75; x < 1.6;) { const w = .32 + r() * .22, d = .35, z = -4.4 + j * 1.05, n = 1 + Math.floor(r() * (5 - j)); if (j && x > -.7 && x < .75) { x += .3; continue; } for (let i = 0; i < n; i++) { box(k.I, F0, x + r() * .03, x + w, FL + i * .33, FL + i * .33 + .32, z - d, z + r() * .04, col('#c79a62', .8 + r() * .35), 'stain'); box(k.I, F0, x + w * .42, x + w * .56, FL + i * .33, FL + i * .33 + .322, z - d, z + .045, col('#d8c08a')); if (r() < .5) face(k.I, F0, x + .06, x + .18, FL + i * .33 + .1, FL + i * .33 + .22, z + .05, col('#fff'), 'p' + Math.floor(r() * 23)); } x += w + .03; }
    k.shelf(right(1.83), -3.4, -.6, FL + .1, 1.9, 4, .32, 'mix', '#6d7274'); for (let i = 0; i < 7; i++) put(k.I, G.cyl, col(pick(r, ['#c02a20', '#2a62a8', '#e8e2d0'])), -1.45, FL + .14 + i * .05, -.7, .17, .27, .17);
    put(k.I, G.cyl, col('#3a3a3a'), .3, .5, -.9, .012, .7, .012, 1.2); put(k.I, G.cyl, col('#c23a20'), .1, FL + .4, -1.5, .16, .04, .16); put(k.I, G.cone, col('#a83018'), .1, FL + .2, -1.5, .18, .4, .18); k.person(.25, FL, -2.9, '#cfd4d6', 2.4);
    k.tube(-.3, 2.8, -2.2, 1.2, '#e6f4ff', 7); k.fill = '#dfe6e8'; k.expo = 1.05; k.deco = 'half';
  },
  k => {                                               // 과일 가게
    shopBase(k, 4, '#d8cba8', '#a08a6c', '#d8cdb4'); const C = [['#f07a10', .05], ['#ffb21e', .06], ['#c8251c', .045], ['#5f8f22', .055], ['#5a1f3c', .042], ['#f0d23a', .055], ['#e8556a', .05], ['#9fc23a', .06]];
    for (let j = 0; j < 5; j++) for (let i = 0; i < 6; i++) {   // 계단식 진열대
      const x0 = -1.8 + i * .6, y = .42 + j * .27, z = -.32 - j * .36, [c, s] = C[(i * 3 + j * 5) % 8];
      box(k.I, F0, x0 + .01, x0 + .59, y - .16, y, z - .34, z, col('#8a5a2e'), 'wood'); box(k.I, F0, x0 + .01, x0 + .59, y, y + .045, z - .015, z + .01, col('#a87440'), 'wood'); face(k.I, F0, x0 + .01, x0 + .59, y, y + .02, z - .15, col('#2f7a44'));
      if ((i + j) % 7 === 3) { for (let q = 0; q < 5; q++) { const px = x0 + .14 + (q % 3) * .16, py = y + .1 + Math.floor(q / 3) * .14; put(k.I, G.ball, col('#8d8a2c'), px, py, z - .15, .095, .11, .095); for (let t = 0; t < 40; t++) { const v = V(r() - .5, r() - .5, r() * .6).normalize(); put(k.I, G.cone, col('#a9a23c', .7 + r() * .5), px + v.x * .09, py + v.y * .1, z - .15 + v.z * .09, .016, .04, .016, Math.acos(v.y) * Math.sign(v.z || 1), Math.atan2(v.x, v.z), 0); } } }
      else for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) for (let px = x0 + .05 + s + (a % 2) * s * .5; px < x0 + .57 - s * .5; px += s * 1.95) put(k.I, G.ball, col(c, .72 + r() * .45), px + (r() - .5) * .01, y + s * .8 + b * s * .95, z - .05 - a * s * 1.7 - b * s * .8, s, s * .94, s);
      if (r() < .6) { face(k.I, F0, x0 + .2, x0 + .38, y + .12, y + .26, z + .012, col('#fff'), 'post3'); }
    }
    for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++) put(k.I, G.arc, col('#f0c422', .8 + r() * .3), -1.5 + i * .5 + (j % 3 - 1) * .045, 2.45 - j * .03, -.7 + (j % 2) * .04, .07, .06, .1, .3, j * .9, .6);
    on(k.I, 'white', () => k.I.bar([-1.8, 2.56, -.7], [1.8, 2.56, -.7], .012, col('#555')));
    k.shelf(back(-3.7), -1.8, 1.8, 1.5, 2.8, 3, .3, ['box', 'bottle', 'jar']); k.person(.7, FL + .35, -2.6, '#c4742a', .3);
    for (let i = 0; i < 4; i++) { const x = -1.3 + i * .87; on(k.I, 'white', () => k.I.bar([x, 2.95, -.9], [x, 2.36, -.9], .006, col('#111'))); put(k.L, G.ball, col('#ffdca0', 7), x, 2.3, -.9, .042, .055, .042); put(k.I, G.cone, col('#d8dcd8'), x, 2.41, -.9, .15, .1, .15); k.lamp(x, 2.27, -.75, '#ffd49a', 1.9); }
    k.tube(0, 2.9, -2.4, 1.2, '#fff0d8', 2.2); k.expo = 1.15;
  },
  k => {                                               // 밝은 잡화점
    shopBase(k, 6, '#e9efef', '#d8dcd8', '#ffffff', 'stain', 'tile'); const W = '#d5dad9';
    k.shelf(left(-1.83), .4, 5.8, FL + .08, 2.35, 6, .34, 'mix', W); k.shelf(right(1.83), -5.8, -2.4, FL + .08, 2.35, 6, .34, 'mix', W);
    for (const s of [-1, 1]) for (let j = 0; j < 5; j++) k.goods(s < 0 ? left(-.28 + .2) : right(-.28 - .2), s < 0 ? 1.6 : -4.4, s < 0 ? 4.4 : -1.6, FL + .1 + j * .25, .08, .21); box(k.I, F0, -.42, -.12, FL, FL + 1.32, -4.4, -1.6, col('#cfd4d3')); for (let j = 0; j < 5; j++) box(k.I, F0, -.52, .02, FL + .08 + j * .25, FL + .1 + j * .25, -4.4, -1.6, col(W)); k.goods(back(-1.6), -.42, -.12, FL + .35, .16, .3, 'box'); k.goods(back(-1.6), -.42, -.12, FL + .75, .16, .3, 'box');
    box(k.I, F0, .75, 1.8, FL, 1.0, -1.5, -.7, col('#c8362a')); box(k.I, F0, .72, 1.8, 1, 1.04, -1.55, -.66, col('#f2f2ee')); face(k.I, F0, .85, 1.7, .4, .85, -.69, col('#fff'), 'post3'); box(k.I, F0, 1.0, 1.35, 1.04, 1.32, -1.2, -1.1, col('#1b1c20')); face(k.L, F0, 1.02, 1.33, 1.07, 1.3, -1.095, col('#6fb0d8', 1)); k.goods(F0, 1.4, 1.78, 1.04, -.75, .16); k.shelf(right(1.83), -2.2, -.5, 1.3, 2.4, 4, .24, 'box', W); k.person(1.25, FL, -1.85, '#2a8a5a', .2);
    box(k.IM, back(-5.9), -1.4, 1.4, FL, 2.4, 0, .5, col('#b8c0c4')); for (let i = 0; i < 4; i++) { const x = -1.35 + i * .68; box(k.L, back(-5.4), x, x + .62, .4, 2.2, 0, .01, col('#cfe8f4', .8)); for (let j = 0; j < 4; j++) k.goods(back(-5.38), x, x + .62, .45 + j * .43, .05, .36, 'bottle'); }
    k.person(-1.0, FL, -3.2, '#d86a8a', 1.2, .94);
    for (const x of [-.95, .85]) for (const z of [-.8, -2.6, -4.6]) k.tube(x, 2.92, z, 1.3, '#f4faff', 3.6, false);
    k.frame(-1.82, 1.82, FL, TOP, 4, '#b9bec0', -.06, .045, [2.35]); face(k.I, F0, -1.7, -1.3, 1.3, 1.7, -.09, col('#fff'), 'post3'); face(k.I, F0, -1.7, -1.3, 1.75, 2.15, -.09, col('#fff'), 'post2');
    k.fill = '#eef6ff'; k.bounce = .8; k.expo = .95; k.glass.push([-1.8, 1.8, FL, TOP]);
  },
  k => {                                               // 오래된 호텔 로비
    shopBase(k, 6, '#7c4a2a', '#c9b08a', '#e8d2a8', 'wood'); const B = back(-5.6), W = '#5a2c14';
    for (let i = 0; i < 9; i++) for (const F of [left(-1.83), right(1.83)]) { const u = (F.rz > 0 ? -5.6 : .3) + i * .6; box(k.I, F, u, u + .5, .3, 1.0, 0, .03, col('#8d5630'), 'wood'); box(k.I, F, u, u + .5, 1.12, 2.6, 0, .025, col(i % 2 ? '#8d5630' : '#c9a878'), i % 2 ? 'wood' : 'silk'); }
    put(k.I, new THREE.RingGeometry(.92, 1.12, 36), col('#a8301c'), 0, 1.55, -3.6, 1); const s = new THREE.Shape([[-1.83, FL], [1.83, FL], [1.83, 2.95], [-1.83, 2.95]].map(p => new THREE.Vector2(...p))), h = new THREE.Path(); h.absarc(0, 1.55, 1.0, 0, Math.PI * 2, true); s.holes.push(h);
    put(k.I, new THREE.ShapeGeometry(s, 24), col('#6f3a1c'), 0, 0, -3.62, 1);
    box(k.I, F0, -.95, .95, FL, 1.15, -4.7, -4.3, col(W), 'wood'); box(k.IM, F0, -1, 1, 1.15, 1.19, -4.75, -4.24, col('#c89a50')); face(k.I, B, -.75, .75, 1.35, 2.1, .03, col('#fff'), 'keys'); face(k.I, B, -.9, .9, 2.2, 2.65, .03, col('#fff'), 'plaque'); k.person(-.2, FL, -5.0, '#3a1a22', .1);
    for (const e of [-1, 1]) {
      box(k.I, F0, Math.min(e * .75, e * 1.7), Math.max(e * .75, e * 1.7), .32, .52, -2.6, -1.4, col('#8a1c1c'), 'silk'); box(k.I, F0, Math.min(e * 1.45, e * 1.75), Math.max(e * 1.45, e * 1.75), .32, .98, -2.6, -1.4, col('#7a1616'), 'silk'); for (const z of [-2.65, -1.35]) box(k.I, F0, Math.min(e * .75, e * 1.75), Math.max(e * .75, e * 1.75), FL, .72, z - .04, z + .04, col(W), 'wood');
      put(k.I, G.cyl, col('#2a4f7a'), e * 1.5, .42, -.75, .17, .5, .17); for (let i = 0; i < 34; i++) { const a = r() * 6.3, q = r() * .28; put(k.I, G.ball, col(pick(r, ['#2c6a30', '#3f8a3c', '#1f4d24'])), e * 1.5 + Math.cos(a) * q, .85 + r() * .75, -.75 + Math.sin(a) * q * .6, .035, .14, .012, r() * 2, a, r() - .5); }
      for (const z of [-1.1, -2.8]) { put(k.L, G.ball, col('#ff2a10', 1.5), e * .85, 2.42, z, .21, .17, .21); for (const y of [2.26, 2.58]) put(k.I, G.cyl, col('#e8b040'), e * .85, y, z, .09, .04, .09); put(k.L, G.cyl, col('#e89020', .8), e * .85, 2.12, z, .02, .24, .02); k.lamp(e * .85, 2.2, z, '#ff7a40', .9); }
      face(k.I, e < 0 ? left(-1.8) : right(1.8), e < 0 ? 1.5 : -2.5, e < 0 ? 2.5 : -1.5, 1.45, 1.95, .02, col('#fff'), 'ink');
    }
    box(k.I, F0, -.4, .4, .5, .54, -2.3, -1.7, col(W), 'wood'); for (const x of [-.36, .36]) box(k.I, F0, x - .03, x + .03, FL, .5, -2.25, -1.75, col(W), 'wood'); put(k.I, G.bottle, col('#e8ece8'), 0, .54, -2, .13, .26, .13); for (let i = 0; i < 9; i++) put(k.I, G.ball, col('#e8506a'), (r() - .5) * .2, .85 + r() * .16, -2 + (r() - .5) * .12, .04); 
    face(k.I, new Frame(0, 0, 1, 0), 0, 0, 0, 0, 0, col('#fff')); on(k.I, 'silk', () => k.I.quad([-.55, FL + .01, -.4], [.55, FL + .01, -.4], [.55, FL + .01, -4.2], [-.55, FL + .01, -4.2], col('#b01c18')));
    for (const z of [-1.9, -4.4]) { put(k.L, G.ball, col('#ffe0a8', 3.5), 0, 2.75, z, .16, .1, .16); k.lamp(0, 2.62, z, '#ffd090', 6); }
    k.fill = '#ffc890'; k.expo = 1.35;
  },
  k => goldShop(k, '#0e4a3c', '#0c5a44', '#e8dcc0'),
  k => {                                               // 국숫집: 민트색 타일, 솥, 식탁
    shopBase(k, 5.4, '#8fc4b4', '#b8a48c', '#eef0e8', 'tile'); const steel = col('#cdd2d4'), B = back(-5);
    box(k.IM, F0, .2, 1.8, FL, .9, -1.1, -.35, steel); box(k.IM, F0, .2, 1.8, .9, .93, -1.14, -.31, col('#e8ecee')); for (const [x, s] of [[.55, .2], [1.1, .24], [1.6, .15]]) { put(k.IM, G.cyl, steel, x, 1.08, -.72, s, .3, s); put(k.I, G.cyl, col('#e8dcb8'), x, 1.235, -.72, s * .9, .01, s * .9); }
    for (let i = 0; i < 9; i++) put(k.I, G.ball, col('#ead9a0', .8 + r() * .3), .35 + (i % 5) * .13, .97, -.42 - Math.floor(i / 5) * .1, .06, .045, .05);
    for (const x of [.2, 1.78]) box(k.IM, F0, x, x + .025, .93, 1.9, -.4, -.375, steel); box(k.I, F0, .16, 1.84, 1.88, 2.3, -.42, -.36, col('#c8281c')); face(k.I, F0, .2, 1.8, 1.9, 2.28, -.355, col('#fff'), 'menu');
    face(k.I, B, -1.5, 1.4, 1.5, 2.6, .03, col('#fff'), 'menu'); diner(k, [[-1.05, -1.2], [-1.05, -2.6], [.85, -2.9], [-1.0, -4.1], [.8, -4.4]], '#d8472a'); 
    k.person(.95, FL, -1.55, '#f0f0ea', .1); k.person(-.45, FL - .36, -1.3, '#3a6a9a', 1.6); k.person(-1.6, FL - .36, -2.7, '#b8443a', -1.5); k.person(.1, FL, -3.6, '#d8a83a', .8);
    for (const x of [-.9, .9]) for (const z of [-1.2, -3.2]) k.tube(x, 2.9, z, 1.2, '#eefaf4', 5); fan(k, 0, -2.2); k.fill = '#e4fff2'; k.expo = 1.05;
  },
  k => {                                               // 찻집: 통 모양 차통과 다탁
    shopBase(k, 4.4, '#5a3a22', '#7a5a3c', '#c8b088', 'wood', 'wood'); const tin = (F, a, b, y, d) => { for (let u = a + .1; u < b - .05; u += .185) { const p = F.p(u, y + .15, d); put(k.I, G.cyl, col(pick(r, ['#8c1a14', '#1d5a44', '#c89a3a', '#24344a', '#b8482a'])), ...p, .072, .28, .072); put(k.IM, G.cyl, col('#d8b050'), p[0], y + .305, p[2], .074, .03, .074); box(k.I, F, u - .04, u + .04, y + .06, y + .2, d, d + .074, col('#f0e2c0')); } };
    for (const [F, a, b] of [[back(-4.1), -1.8, 1.8], [left(-1.83), .6, 3.8], [right(1.83), -3.8, -.6]]) for (let j = 0; j < 6; j++) { const y = FL + .35 + j * .4; box(k.I, F, a, b, y - .03, y, 0, .3, col('#7c4a24'), 'wood'); tin(F, a, b, y, .17); if (j % 2) box(k.L, F, a, b, y - .05, y - .035, .26, .29, col('#ffc070', 1.6)); }
    box(k.I, F0, -.8, .8, .72, .8, -2.3, -1.4, col('#8a4c22'), 'wood'); for (const x of [-.7, .7]) box(k.I, F0, x - .06, x + .06, FL, .72, -2.2, -1.5, col('#5a2c14'), 'wood'); for (let i = 0; i < 7; i++) put(k.I, i ? G.cyl : G.ball, col(i ? '#f4f0e4' : '#7a3a24'), -.45 + i * .15, i ? .83 : .9, -1.8 + (i % 2) * .16, i ? .035 : .11, i ? .05 : .09, i ? .035 : .11);
    for (const e of [-1, 1]) { put(k.L, G.ball, col('#ff8a3a', 2.2), e * .9, 2.4, -1.5, .2, .16, .2); k.lamp(e * .9, 2.2, -1.5, '#ffa85a', 2.6); } face(k.I, back(-4.1), -.35, .35, 2.45, 2.85, .31, col('#fff'), 'ink'); k.person(-.2, FL, -2.9, '#2c4a3c', .1); k.person(1.2, FL, -1.0, '#c8b89a', -2.6, .95); k.tube(0, 2.9, -2.8, 1.4, '#ffd8a0', 5); k.fill = '#ffcf98'; k.expo = 1.35;
  },
  k => {                                               // 제비집·건해산물: 붉은 선물 상자 벽
    shopBase(k, 4.8, '#f2e4c4', '#d8ccb0', '#fff6e4', 'stain', 'tile');
    for (const [F, a, b, z] of [[back(-4.5), -1.8, 1.8], [left(-1.83), 1.3, 4.2], [right(1.83), -4.2, -1.3]]) for (let j = 0; j < 6; j++) { const y = FL + .1 + j * .42; box(k.I, F, a, b, y - .03, y, 0, .36, col('#e8dcc4')); for (let u = a + .04; u < b - .3; u += .34) { const c = (j + Math.floor(u * 3)) % 3; box(k.I, F, u, u + .3, y, y + .32, .04, .3, col(['#c01a14', '#e0a828', '#a01224'][(c + 3) % 3])); box(k.I, F, u + .07, u + .23, y + .08, y + .25, .3, .305, col('#fff'), 'p' + Math.floor(r() * 23)); } box(k.L, F, a, b, y + .36, y + .375, .3, .34, col('#fff2d8', 2)); }
    for (const [x0, x1, z] of [[-1.75, -.1, -.45], [.45, 1.75, -.45]]) { box(k.I, F0, x0, x1, FL, .7, z - .5, z, col('#b8201a')); box(k.I, F0, x0, x1, .72, .74, z - .5, z, col('#fff8e8')); box(k.IM, F0, x0, x1, 1.12, 1.15, z - .5, z, col('#d8b060')); for (let x = x0 + .12; x < x1 - .08; x += .2) for (let j = 0; j < 2; j++) { put(k.I, G.ball, col('#f0e2be', .8 + r() * .3), x, .8, z - .13 - j * .2, .075, .045, .07, r()); put(k.I, G.cyl, col('#f8f4e8'), x, .755, z - .13 - j * .2, .085, .02, .085); } box(k.L, F0, x0, x1, 1.09, 1.11, z - .04, z - .015, col('#fff4dc', 4)); }
    for (let i = 0; i < 12; i++) { const x = -1.7 + i * .31; on(k.I, 'white', () => k.I.bar([x, 2.8, -.7], [x, 2.45, -.7], .004, col('#a02a1a'))); put(k.I, G.ball, col('#e0b868', .8 + r() * .4), x, 2.28, -.7, .1, .2, .05, 0, r() - .5); }
    k.person(-.9, FL, -1.5, '#a8161a', .2); k.person(1.1, FL, -1.5, '#a8161a', -.3); k.person(.2, FL, -.7, '#6a7a8a', 3.0); for (const x of [-.9, .9]) for (const z of [-1, -3]) k.tube(x, 2.92, z, 1.3, '#fff2dc', 4.4); k.lamp(0, 1.05, -.3, '#fff0d0', .5); k.fill = '#ffe6c4'; k.expo = 1.0;
  },
  k => {                                               // 과자점: 유리 진열장과 둥근 과자
    shopBase(k, 4.2, '#f0c860', '#c8a47a', '#fff0d0', 'stain', 'floor');
    for (let j = 0; j < 4; j++) { const y = .3 + j * .27, z = -.4 - j * .12; box(k.I, F0, -1.78, 1.0, y - .03, y, z - .45, z, col('#f4ead4')); box(k.L, F0, -1.78, 1.0, y - .045, y - .03, z - .03, z - .01, col('#fff0c8', 2)); for (let x = -1.68; x < .95; x += .19) { const c = pick(r, ['#c8782c', '#e0a04a', '#8f4a1c', '#f0d890', '#c03a28']); for (let q = 0; q < 2; q++) { put(k.I, G.cyl, col(c, .8 + r() * .35), x, y + .03 + q * .05, z - .15, .075, .045, .075); } put(k.I, G.ball, col('#8c1c14'), x, y + .108, z - .15, .025, .006, .025); } }
    for (const x of [-1.8, 1.0]) box(k.IM, F0, x, x + .03, FL, 1.35, -.85, -.36, col('#d8c08a')); box(k.IM, F0, -1.8, 1.03, 1.33, 1.37, -.9, -.34, col('#e8d49a'));
    k.shelf(back(-3.9), -1.8, 1.8, FL + .7, 2.7, 4, .34, ['box', 'jar'], '#a8682c'); k.shelf(right(1.83), -3.6, -.9, FL + .3, 2.5, 5, .3, 'box', '#a8682c');
    k.person(-.6, FL, -1.5, '#f4f0e8', .15); k.person(.5, FL, -1.7, '#d8423a', -.2); for (let i = 0; i < 4; i++) { const x = -1.35 + i * .8; put(k.L, G.ball, col('#ffdc9c', 5), x, 2.35, -.9, .07); on(k.I, 'white', () => k.I.bar([x, 2.95, -.9], [x, 2.4, -.9], .006, col('#222'))); k.lamp(x, 2.28, -.8, '#ffcf88', 2.2); } k.tube(0, 2.9, -2.6, 1.3, '#fff0d0', 4); face(k.I, back(-3.9), -.8, .8, 2.72, 2.93, .35, col('#fff'), 'plaque'); k.expo = 1.15;
  },
  k => {                                               // 약국: 흰 선반과 초록 띠
    shopBase(k, 4.8, '#eef6f2', '#dfe4e0', '#ffffff', 'stain', 'tile'); const W = '#eef2f0';
    k.shelf(back(-4.5), -1.8, 1.8, FL + .9, 2.5, 5, .28, 'box', W); k.shelf(left(-1.83), .7, 4.3, FL + .1, 2.4, 7, .3, 'box', W); k.shelf(right(1.83), -4.3, -.7, FL + .1, 2.4, 7, .3, ['bottle', 'box'], W);
    for (const [F, a, b] of [[back(-4.5), -1.8, 1.8], [left(-1.83), .7, 4.3], [right(1.83), -4.3, -.7]]) box(k.L, F, a, b, 2.52, 2.78, 0, .32, col('#28b070', .9)); box(k.L, F0, -.06, .06, 2.5, 2.8, -4.17, -4.15, col('#fff', 2)); box(k.L, F0, -.15, .15, 2.59, 2.71, -4.17, -4.15, col('#fff', 2));
    box(k.I, F0, -1.2, 1.1, FL, 1.0, -2.6, -2.0, col('#f4f8f6')); box(k.I, F0, -1.2, 1.1, .55, .75, -1.99, -1.985, col('#28a068')); box(k.IM, F0, -1.25, 1.15, 1, 1.04, -2.65, -1.95, col('#e8f0ee')); k.goods(F0, -1.1, -.2, 1.04, -2.05, .2, 'box'); box(k.I, F0, .4, .8, 1.04, 1.34, -2.3, -2.25, col('#22252a')); k.person(.1, FL, -3.0, '#ffffff', .1); k.person(-.5, FL, -1.4, '#4a5a7a', 3); face(k.I, F0, .9, 1.7, 1.3, 2.4, -.2, col('#fff'), 'post2');
    for (const x of [-.9, .9]) for (const z of [-1, -2.6, -4]) k.tube(x, 2.92, z, 1.3, '#f2fbff', 3.4); k.fill = '#eefaff'; k.bounce = .75; k.expo = .95; k.frame(-1.82, 1.82, FL, TOP, 3, '#c8d0d0', -.06, .05, [2.4]); k.glass.push([-1.8, 1.8, FL, TOP]);
  },
  k => {                                               // 포목점: 세워 둔 천 두루마리
    shopBase(k, 4.6, '#d8c8a8', '#8a6a4c', '#e8dcc0', 'stain', 'wood'); const C = ['#c8203a', '#e8a02c', '#1f7a8c', '#7a2c7a', '#2c7a44', '#f0e0c0', '#24408c', '#e05a7a', '#b8481c', '#40b0a0', '#101828', '#f0c8d0'];
    for (const [F, a, b] of [[back(-4.3), -1.8, 1.8], [left(-1.83), .5, 4], [right(1.83), -4, -.5]]) for (let j = 0; j < 2; j++) { box(k.I, F, a, b, FL + .1 + j * 1.3, FL + .14 + j * 1.3, 0, .4, col('#7a4c28'), 'wood'); for (let u = a + .06; u < b; u += .105) { const h = 1.0 + r() * .2, p = F.p(u, FL + .14 + j * 1.3 + h / 2, .2 + r() * .06), c = pick(r, C); put(k.I, G.cyl, col(c, .75 + r() * .4), ...p, .05, h, .05, 0, 0, 0, r() < .4 ? 'silk' : 'white'); put(k.I, G.cyl, col('#c8b088'), p[0], p[1] + h / 2 + .01, p[2], .02, .02, .02); } }
    for (const [x0, x1, z] of [[-1.7, -.4, -1.0], [.3, 1.6, -1.3], [-1.5, -.2, -2.4]]) { box(k.I, F0, x0, x1, FL, .7, z - .7, z, col('#8a5a34'), 'wood'); for (let i = 0; i < 9; i++) { const y = .7 + i * .06; box(k.I, F0, x0 + .04 + r() * .05, x1 - .04 - r() * .05, y, y + .055, z - .62, z - .02 - r() * .04, col(pick(r, C), .85), 'silk'); } }
    for (let i = 0; i < 5; i++) { const x = -1.6 + i * .8; for (let q = 0; q < 6; q++) face(k.I, F0, x - .24 + q * .08, x - .16 + q * .08, 1.75, 2.85, -.5 - (q % 2) * .03, col(C[(i * 3 + 1) % 12], .7 + (q % 2) * .3), 'silk'); }
    k.person(.0, FL, -3.2, '#e8e0d0', .1); k.person(.85, FL, -2.2, '#5a3a6a', 2.6, .94); for (const z of [-1.2, -3.2]) k.tube(0, 2.9, z, 1.8, '#fff0dc', 6.5); k.expo = 1.15;
  },
  k => {                                               // 철물·살림 잡화: 매달린 바구니·들통
    shopBase(k, 5, '#c8c0ac', '#8c857a', '#d0c8b8'); const C = ['#8a3026', '#2c5474', '#3a6a48', '#a8823a', '#9a5a6a', '#9a968a', '#b08a58'];
    k.shelf(left(-1.83), .5, 4.6, FL, 2.7, 6, .42, 'mix', '#8a9094'); k.shelf(right(1.83), -4.6, -.5, FL, 2.7, 6, .42, ['jar', 'mix', 'bottle'], '#8a9094'); k.shelf(back(-4.7), -1.8, 1.8, FL, 2.7, 6, .3, 'mix', '#8a9094');
    for (let i = 0; i < 24; i++) { const x = -1.65 + i * .143, z = (i % 2 ? -.5 : -.85) - r() * .2, y = 2.0 + r() * .4, c = col(pick(r, C), .5), t = i % 3; on(k.I, 'white', () => k.I.bar([x, 2.95, z], [x, y, z], .004, col('#333'))); if (t === 0) put(k.I, G.cyl, c, x, y - .13, z, .13, .24, .13); else if (t === 1) { put(k.I, G.ring, c, x, y - .16, z, .15, .15, .15, 0, r() * 3); put(k.I, G.ball, c, x, y - .16, z, .13, .13, .05, 0, r()); } else put(k.I, G.cone, c, x, y - .15, z, .16, .22, .16); }
    for (let i = 0; i < 7; i++) { const x = -1.6 + i * .16; put(k.I, G.cyl, col('#c8a060'), x, .95, -.45, .013, 1.5, .013, .12); put(k.I, G.cone, col(pick(r, C)), x, .3, -.36, .07, .3, .05); }
    for (let j = 0; j < 3; j++) { const x = .5 + j * .45; for (let i = 0; i < 7; i++) put(k.I, G.cyl, col(C[(j * 2 + 1) % 7]), x, FL + .1 + i * .07, -.6, .18, .13, .18); } k.person(-.1, FL, -2.3, '#8a9a4a', .1); for (const z of [-2.1, -3.7]) k.tube(0, 2.93, z, 1.3, '#f0f6ff', 6); k.fill = '#f0f0ec'; k.expo = 1.15;
  },
  k => {                                               // 향·지전 가게: 제단과 붉은 등
    shopBase(k, 4.2, '#a8241a', '#7a3a24', '#c83a24', 'stain', 'tile'); const B = back(-3.9), g = col('#e8b440');
    box(k.I, B, -1.2, 1.2, FL, 1.0, 0, .7, col('#8a1810'), 'wood'); box(k.IM, B, -1.25, 1.25, 1, 1.05, 0, .74, g); box(k.I, B, -.8, .8, 1.05, 2.5, 0, .2, col('#6a100c'), 'wood'); for (const e of [-1, 1]) { put(k.IM, G.cyl, g, e * .85, 1.8, -3.55, .06, 1.5, .06); put(k.L, G.ball, col('#ff5a20', 3), e * .6, 1.25, -3.4, .07, .1, .07); } put(k.IM, G.body, g, 0, 1.05, -3.6, 1.5, 1.1, 1.2); put(k.IM, G.ball, g, 0, 1.98, -3.6, .13, .16, .13); face(k.I, B, -.75, .75, 2.35, 2.75, .25, col('#fff'), 'plaque');
    put(k.IM, G.post, g, 0, 1.05, -3.25, .3, .22, .3); for (let i = 0; i < 9; i++) put(k.I, G.cyl, col('#c8382a'), (r() - .5) * .16, 1.38, -3.25 + (r() - .5) * .1, .006, .3, .006, r() * .2 - .1, 0, r() * .3 - .15);
    for (const [F, a, b] of [[left(-1.83), .4, 3], [right(1.83), -3, -.4]]) for (let j = 0; j < 5; j++) { const y = FL + .1 + j * .5; box(k.I, F, a, b, y - .03, y, 0, .4, col('#5a1c10'), 'wood'); for (let u = a + .04; u < b - .2; u += .24) { const n = 2 + Math.floor(r() * 5); for (let q = 0; q < n; q++) box(k.I, F, u, u + .2, y + q * .06, y + q * .06 + .054, .08, .36 + r() * .03, col(pick(r, ['#e8b030', '#f0d060', '#d02a1c', '#f0a0a8']))); } }
    for (let i = 0; i < 8; i++) { const x = -1.45 + (i % 4) * .97, z = -.6 - Math.floor(i / 4) * 1.3; put(k.L, G.ball, col('#ff2c12', 1.5), x, 2.45, z, .22, .18, .22); for (const y of [2.28, 2.62]) put(k.I, G.cyl, g, x, y, z, .1, .04, .1); if (i % 2) k.lamp(x, 2.2, z, '#ff7038', 1.5); }
    for (let i = 0; i < 26; i++) put(k.I, G.cyl, col(i % 2 ? '#d83a24' : '#e8a020'), -1.5 + r() * .7, .75, -.45 - r() * .3, .02, .9, .02, r() * .2 - .1, 0, r() * .2 - .1); box(k.I, F0, -1.6, -.7, FL, .5, -.85, -.35, col('#8a5a2c'), 'wood'); k.person(.9, FL, -1.6, '#d8c8b0', -.4); k.tube(0, 2.9, -2, 1.2, '#ffe0b0', 5.5); k.fill = '#ff9a70'; k.expo = 1.4;
  },
  k => {                                               // 시계·안경점: 벽시계와 유리장
    shopBase(k, 4.2, '#d8e2ec', '#a8b0b8', '#f4f8ff', 'stain', 'tile'); const B = back(-3.9);
    for (let j = 0; j < 4; j++) for (let i = 0; i < 8; i++) { const x = -1.6 + i * .45 + (j % 2) * .1, y = 1.35 + j * .42, s = .13 + r() * .07; face(k.I, B, x - s, x + s, y - s, y + s, .06, col('#fff'), 'clock'); put(k.IM, G.ring, col(pick(r, ['#d8b050', '#8a4a24', '#d0d4d8'])), x, y, -3.82, s, s, s * .5); }
    for (const [x0, x1, z] of [[-1.78, .5, -.5], [-.4, 1.78, -2.1]]) { box(k.I, F0, x0, x1, FL, .6, z - .5, z, col('#24344c')); box(k.IM, F0, x0, x1, 1.06, 1.09, z - .5, z, col('#d8dce0')); box(k.L, F0, x0, x1, 1.03, 1.05, z - .04, z - .01, col('#e8f4ff', 4)); for (let j = 0; j < 2; j++) { box(k.I, F0, x0, x1, .62 + j * .2, .635 + j * .2, z - .48, z - .02, col('#e8eef4')); for (let x = x0 + .08; x < x1; x += .11) { put(k.IM, G.ring, col(pick(r, ['#e0b850', '#d8dce0', '#2c2c30'])), x, .69 + j * .2, z - .08, .035, .045, .035); put(k.I, G.ball, col('#f4f4f0'), x, .69 + j * .2, z - .08, .022, .022, .01); } } }
    for (const [F, a, b] of [[left(-1.83), 1.2, 3.8], [right(1.83), -1.8, -.4]]) { for (let j = 0; j < 6; j++) { box(k.L, F, a, b, .9 + j * .3, .915 + j * .3, 0, .12, col('#dcecff', 1.4)); for (let u = a + .1; u < b; u += .22) { for (const e of [-1, 1]) put(k.I, G.ring, col(pick(r, ['#1c1c20', '#8a3a24', '#c0a040'])), ...F.p(u + e * .045, .99 + j * .3, .1), .036, .03, .036, 0, Math.PI / 2); } } }
    k.person(-.5, FL, -1.3, '#f4f4f8', .1); k.person(1, FL, -3, '#24406a', -.2); for (const x of [-.8, .8]) for (const z of [-1, -2.8]) k.tube(x, 2.92, z, 1.1, '#eaf4ff', 4.4); k.lamp(-.6, 1, -.35, '#f0f8ff', .4); k.fill = '#e8f2ff'; k.expo = 1;
  },
  k => {                                               // 등 가게: 크기가 다른 홍등·황등
    shopBase(k, 4.4, '#6a2418', '#5a3a28', '#8a3a24', 'wood', 'wood');
    for (let i = 0; i < 34; i++) { const x = -1.6 + r() * 3.2, z = -.6 - r() * 3.3, y = 1.6 + r() * 1.15, s = .1 + r() * .16, c = pick(r, ['#ff2a10', '#ff2a10', '#ffb030', '#ff6a20', '#ffe0a0', '#ff4a70']); put(k.L, G.ball, col(c, (r() < .25 ? .12 : .42 + r() * .5) * (c === '#ffe0a0' || c === '#ffb030' ? .6 : 1)), x, y, z, s, s * (r() < .3 ? 1.5 : .85), s); put(k.I, G.cyl, col('#e0a838'), x, y + s, z, s * .4, .04, s * .4); on(k.I, 'white', () => k.I.bar([x, 2.95, z], [x, y + s, z], .004, col('#200'))); if (i % 7 === 0) k.lamp(x, y - s - .05, z, '#ff8a48', 1.9); }
    box(k.I, F0, -1.7, -.2, FL, .85, -1.6, -1.0, col('#7a3a1c'), 'wood'); for (let i = 0; i < 6; i++) put(k.I, G.cyl, col(i % 2 ? '#d02818' : '#e8b030'), -1.55 + i * .24, 1.0, -1.3, .1, .28, .1); k.shelf(back(-4.1), -1.8, 1.8, FL + .1, 1.6, 4, .3, 'box', '#7a3a1c'); k.person(.6, FL, -1.8, '#e8c89a', -.2); k.person(-.8, FL, -2.2, '#3a3a4a', .3); k.fill = '#ff9a60'; k.expo = 1.5;
  },
  k => {                                               // 디저트 가게: 연분홍 벽과 토핑 통
    shopBase(k, 4.8, '#f0b8b4', '#e4dccc', '#fff4ec', 'stain', 'floor'); const B = back(-4.5);
    box(k.I, F0, -1.8, .7, FL, .95, -1.1, -.45, col('#48b0a4'), 'tile'); box(k.I, F0, -1.84, .74, .95, 1.0, -1.15, -.4, col('#fff8f0')); for (let i = 0; i < 9; i++) { const x = -1.6 + i * .26; put(k.IM, G.cyl, col('#e0e4e6'), x, 1.05, -.7, .11, .1, .11); put(k.I, G.ball, col(pick(r, ['#7a2c1c', '#f0d870', '#e85a7a', '#50a050', '#f8f4e8', '#3a1c14', '#f09030'])), x, 1.1, -.7, .1, .05, .1); } for (let i = 0; i < 4; i++) { put(k.I, G.cyl, col(['#f08aa0', '#90d0a0', '#f4d060', '#c88ad8'][i]), -1.5 + i * .2, 1.18, -1.0, .07, .34, .07); }
    face(k.I, B, -1.6, .2, 1.4, 2.6, .03, col('#fff'), 'menu'); box(k.L, B, .5, 1.5, 1.5, 2.4, 0, .06, col('#ff6a9a', 1.2)); box(k.I, B, .56, 1.44, 1.56, 2.34, .05, .07, col('#fff4f0')); put(k.L, G.ball, col('#ff5a8a', 1.6), 1, 1.95, -4.42, .22, .2, .02); diner(k, [[1.1, -1.4], [-1.0, -2.8], [1.0, -3.2]], '#f0c040'); k.person(-.7, FL, -1.6, '#fff', .1); k.person(.4, FL, -2.0, '#e8a0b0', 1.2, .92); k.person(1.55, FL - .36, -3.2, '#5a8ac0', -1.5);
    for (let i = 0; i < 5; i++) { const x = -1.5 + i * .75; put(k.L, G.ball, col('#fff0d8', 4.5), x, 2.4, -1.4, .1); k.lamp(x, 2.28, -1.3, '#ffe4c0', 1.5); } k.tube(0, 2.9, -3.2, 1.5, '#fff4ec', 5); k.fill = '#ffe4dc'; k.expo = 1.05;
  },
];
// 금은방: 벨벳과 금목걸이 줄
function goldShop(k, wall, velvet, staff) {
    shopBase(k, 5, wall, '#e8dcc4', '#fff4dc'); const gold = () => col(pick(r, ['#ffc23a', '#ffce58', '#f0a820'])), B = back(-4.6);
    const rows = (F, a, b, y0, n, h) => { for (let j = 0; j < n; j++) { const y = y0 + j * h; box(k.I, F, a, b, y - .05, y + h - .1, .02, .1, col(velvet)); box(k.L, F, a, b, y + h - .1, y + h - .075, .1, .14, col('#fff0c8', 3)); for (let u = a + .07, s = 0; u < b - .05; u += s * 2.25) { s = .035 + ((j * 7 + Math.floor(u * 3)) % 4) * .009; const p = F.p(u + s, y + h - .15, .125); put(k.IM, G.arc, gold(), ...p, s, s * (1 + (h - .22) / s * .55), s, 0, Math.atan2(F.nx, F.nz)); if (r() < .3) put(k.IM, G.ball, gold(), p[0], p[1] - s * 1.5 * (1 + (h - .22) / s * .55), p[2], .02); } } };
    rows(B, -1.75, 1.75, 1.0, 4, .32); rows(left(-1.83), .9, 4.4, 1.0, 4, .32); rows(right(1.83), -4.4, -.9, 1.0, 4, .32);
    face(k.I, B, -1.1, 1.1, 2.36, 2.9, .06, col('#ffffff'), 'plaque');
    for (const [z, h] of [[-1.25, .98]]) {             // 유리 진열대
      box(k.I, F0, -1.8, 1.25, FL, h - .32, z - .5, z, col('#7a1512'), 'wood'); box(k.IM, F0, -1.8, 1.25, h - .33, h - .3, z - .5, z + .01, col('#e8c070')); box(k.IM, F0, -1.8, 1.25, h - .02, h, z - .5, z + .01, col('#f0d490'));
      box(k.I, F0, -1.78, 1.23, h - .3, h - .27, z - .48, z - .02, col('#b5141a')); face(k.I, F0, -1.8, 1.25, h - .3, h - .02, z - .49, col('#a01014')); box(k.L, F0, -1.78, 1.23, h - .035, h - .02, z - .06, z - .03, col('#fff2d0', 4));
      for (let j = 0; j < 3; j++) for (let x = -1.7; x < 1.2; x += .085) put(k.IM, r() < .5 ? G.ring : G.ball, gold(), x, h - .25 + j * .03, z - .1 - j * .13, .03, .03, .03, 1.1);
      for (let x = -1.8; x <= 1.26; x += .61) box(k.IM, F0, x - .012, x + .012, h - .3, h, z - .012, z + .012, col('#e8c070'));
      k.lamp(-.3, h - .05, z - .12, '#fff0d0', .5);
    }
    k.person(-.9, FL, -2.5, staff, .3); k.person(.35, FL, -2.6, staff, -.4); k.person(1.2, FL, -.75, '#d9d3c4', 2.8);
    for (const x of [-1, 0, 1]) for (const z of [-.9, -2.6]) k.tube(x, 2.93, z, .7, '#fff1d0', 3.4);
    k.fill = '#ffc890'; k.expo = 1.15;
}
function diner(k, spots, seat) {                       // 접이식 식탁과 플라스틱 의자
  for (const [x, z] of spots) { box(k.IM, F0, x - .4, x + .4, .84, .87, z - .3, z + .3, col('#d8dcde')); on(k.I, 'white', () => { for (const a of [-.32, .32]) for (const b of [-.22, .22]) k.I.bar([x + a, FL, z + b], [x + a, .84, z + b], .014, col('#666')); }); for (const [a, b] of [[-.2, .45], [.2, .45], [-.2, -.45], [.2, -.45]]) { put(k.I, G.cyl, col(seat), x + a, .58, z + b, .14, .035, .14); put(k.I, G.cone, col(seat, .8), x + a, .37, z + b, .15, .42, .15); } for (let i = 0; i < 3; i++) { put(k.I, G.cyl, col('#f4f4ee'), x - .22 + i * .22, .9, z + (r() - .5) * .25, .075, .05, .075); put(k.I, G.ball, col(pick(r, ['#c86a28', '#e8c860', '#6a9a3a'])), x - .22 + i * .22, .925, z, .06, .02, .06); } }
}
function fan(k, x, z) { put(k.I, G.cyl, col('#888'), x, 2.75, z, .015, .4, .015); for (let i = 0; i < 4; i++) put(k.I, G.ball, col('#8a6a40'), x + Math.cos(i * 1.57 + .4) * .33, 2.56, z + Math.sin(i * 1.57 + .4) * .33, .3, .01, .07, 0, -i * 1.57 - .4); }
// 가게 공통: 벽 구멍, 문틀, 방, 위쪽 셔터함·계량기
function shopBase(k, depth, wall, floor, ceil, cw, cf) {
  k.hole(-1.83, 1.83, FL, TOP); k.room(-1.84, 1.84, FL, TOP + .02, -depth, wall, floor, ceil, cw, cf);
  box(k.E, F0, -2, 2, 0, FL, -.2, .02, col('#a29a8c'), 'stain'); box(k.E, F0, -1.83, 1.83, TOP - .16, TOP + .12, -.1, .1, col('#8d9394'), 'stain');
  box(k.E, F0, -2, 2, 3.72, 3.8, 0, .06, col('#d8d2c4'), 'stain'); k.drip.push([-2, 2, 3.72], [-1.83, 1.83, TOP + .12]);
  for (let i = 0; i < 3; i++) on(k.E, 'white', () => k.E.bar([-2, 3.42 + i * .035, .02], [2, 3.4 + i * .04, .02], .011, col('#26262a')));
  box(k.E, F0, 1.2, 1.5, 3.22, 3.6, 0, .12, col('#8b9094')); box(k.E, F0, -1.5, -1.1, 3.25, 3.55, 0, .02, col('#4a4a48')); for (let y = 3.28; y < 3.54; y += .05) box(k.E, F0, -1.49, -1.11, y, y + .02, .02, .04, col('#bcb7aa'));
}

// 위층 방: 켜진 방은 천장등·옷장·커튼, 꺼진 방은 어둡게
function flat(k, x0, x1, lit, warm = '#ffdca4') {
  k.room(x0, x1, .1, 3.2, -3, lit ? pick(r, ['#e4d3a8', '#bcd0c0', '#d9b89a', '#cfc8b8']) : '#8a8c90', '#8a6a48', '#e8e4da', 'stain', 'wood', 1);
  if (!lit) { k.lamp((x0 + x1) / 2, 1.2, -2.9, '#5a78b0', .12); return; }
  const m = (x0 + x1) / 2; k.tube(m + (r() - .5) * .3, 3.1, -1.5, Math.min(1.1, x1 - x0 - .2), warm, 7);
  box(k.I, F0, x0 + .05, x0 + .6, .1, 2.3, -2.98, -2.5, col('#5a3318'), 'wood'); face(k.I, back(-2.98), m - .1, m + .35, 2.0, 2.5, .02, col('#fff'), pick(r, ['cal', 'clock', 'post2', 'ink'])); 
  put(k.I, G.cyl, col('#777'), x1 - .5, 2.95, -1.9, .012, .4, .012); for (let i = 0; i < 3; i++) put(k.I, G.ball, col('#d8d0c0'), x1 - .5 + Math.cos(i * 2.1) * .28, 2.76, -1.9 + Math.sin(i * 2.1) * .28, .26, .01, .07, 0, -i * 2.1);
  for (let i = 0; i < 4; i++) box(k.I, F0, x1 - .7 + i * .16, x1 - .57 + i * .16, 1.75, 2.45, -1.0, -.96, col(pick(r, ['#c8ccd0', '#3a5a8a', '#a83a3a', '#e8dcc0'])), 'silk');
}
const UPPERS = [
  k => { for (const [x, lit] of [[-.88, true], [.88, false]]) {            // 중국·포르투갈풍 아치창
    const a = x - .42, b = x + .42; k.hole(a, b, .55, 2.75, .42); flat(k, x - .85, x + .85, lit); k.frame(a, b, .55, 2.3, 2, '#e9e2cf', -.1, .045, [1.3]); 
    for (let i = 1; i < 6; i++) { const t = i * Math.PI / 6; on(k.E, 'white', () => k.E.bar([x, 2.33, -.1], [x + Math.cos(t) * .42, 2.33 + Math.sin(t) * .42, -.1], .013, col('#e9e2cf'))); face(k.L, F0, x - .4, x + .4, 2.33, 2.335, -.12, col('#000')); }
    put(k.E, new THREE.TorusGeometry(.48, .05, 6, 24, Math.PI), col('#f4eee0'), x, 2.33, .01, 1); box(k.E, F0, x - .07, x + .07, 2.74, 2.98, 0, .1, col('#f4eee0')); for (const u of [a - .06, b + .06]) box(k.E, F0, u - .05, u + .05, .55, 2.33, 0, .05, col('#f4eee0'), 'stain');
    k.louver(new Frame(a - .02, .02, -Math.cos(.35), Math.sin(.35)), 0, .4, .58, 2.28, -.05, '#4d7f68'); k.louver(new Frame(b + .02, .02, Math.cos(.2), Math.sin(.2)), 0, .4, .58, 2.28, 0, '#4d7f68'); k.sill(a, b, .55); if (lit) k.curtain(a, x - .12, .6, 2.6, -.25, '#f0b870', 1.1);
  } box(k.E, F0, -2, 2, 3.12, 3.2, 0, .09, col('#efe8d8'), 'stain'); for (let x = -1.95; x < 2; x += .16) box(k.E, F0, x, x + .08, 3.04, 3.12, 0, .06, col('#e4dccb')); put(k.E, new THREE.TorusGeometry(.17, .035, 6, 18), col('#f0e8d6'), 0, 2.4, 0, 1); put(k.E, G.ball, col('#d9c9a8'), 0, 2.4, 0, .1, .1, .05); k.peel = [[.5, .75, .2], [.03, .3, .14]]; },
  k => { k.hole(-1.55, 1.55, .85, 2.65); flat(k, -1.9, 1.9, true, '#ffd08a');         // 나무 접이창
    k.frame(-1.55, 1.55, .85, 2.65, 6, '#7d4a26', -.08, .06, [2.15]); for (let i = 0; i < 6; i++) { const a = -1.52 + i * .5167; face(k.L, F0, a + .03, a + .46, 2.2, 2.6, -.1, col(['#d88a2a', '#4f9a6a', '#c04a30'][i % 3], .5)); if (i === 0 || i === 5 || i === 3) k.louver(F0, a, a + .5, .9, 2.12, -.08, '#8a5630'); }
    k.curtain(-1.0, -.6, .9, 2.12, -.3, '#e8c08a', .8); k.mould(-1.55, 1.55, .85, 2.65, '#e6dcc6'); k.sill(-1.55, 1.55, .85); box(k.E, F0, -1.7, 1.7, 2.78, 2.84, -.05, .32, col('#d8ccb4'), 'stain'); k.peel = [[.12, .9, .16], [.9, .12, .12]]; },
  k => { k.hole(-1.6, 1.6, .9, 2.4); flat(k, -1.9, .02, false); flat(k, .02, 1.9, true, '#dcecff');     // 1960년대 알루미늄창
    k.frame(-1.6, 1.6, .9, 2.4, 4, '#b4b9bb', -.1, .04, [1.95]); box(k.E, F0, -1.85, 1.85, 2.5, 2.6, -.05, .42, col('#cfcabd'), 'stain'); for (const x of [-1.85, 1.77]) box(k.E, F0, x, x + .08, .8, 2.5, 0, .36, col('#cfcabd'), 'stain'); k.grille(-1.58, 1.58, .92, 2.38, .06, true, '#c8c6bc'); k.sill(-1.6, 1.6, .9, '#c9c4b8', .2); k.curtain(.05, 1.0, .95, 2.35, -.2, '#a8c8d8', .7); k.glass.push([-1.58, 0, .92, 2.38]); k.drip.push([-1.85, 1.85, 2.5]);
    box(k.E, F0, -1.3, -.6, .2, .62, .02, .3, col('#cfccc2'), 'stain'); put(k.E, new THREE.TorusGeometry(.15, .02, 5, 18), col('#5a5c5c'), -1.05, .41, .3, 1); put(k.E, G.cyl, col('#2a2b2c'), -1.05, .41, .295, .14, .02, .14, 1.57); k.drip.push([-1.3, -.6, .2]); },
  k => { for (const [x, lit] of [[-.92, true], [.92, false]]) { const a = x - .55, b = x + .55; k.hole(a, b, .18, 2.75); flat(k, x - .9, x + .9, lit);   // 발코니 문
      k.frame(a, b, .18, 2.75, 2, '#5f7f7a', -.1, .07, [.75, 2.2]); for (const u of [a + .06, x + .03]) box(k.E, F0, u, u + .46, .22, .72, -.12, -.09, col('#54736e'), 'wood'); k.mould(a, b, .18, 2.75, '#efe9da', .1, .06); box(k.E, F0, a - .16, b + .16, 2.86, 2.95, 0, .16, col('#efe9da'), 'stain'); k.drip.push([a - .16, b + .16, 2.86]); if (lit) { k.curtain(a, x - .05, .25, 2.7, -.22, '#f2dcb0', 1.2); } else k.glass.push([a, b, .75, 2.75]); }
    box(k.E, F0, -2, 2, .9, .98, .02, .14, col('#e4dccb'), 'stain'); for (let x = -1.9; x < 2; x += .2) { put(k.E, G.post, col('#5fa08c'), x, .12, .08, .14, .79, .14); } box(k.E, F0, -2, 2, .04, .12, 0, .16, col('#e4dccb'), 'stain'); },
  k => { k.hole(-1.8, 1.8, .4, 2.95); flat(k, -1.9, -.6, false); flat(k, -.6, .65, true, '#ffe2b0'); flat(k, .65, 1.9, false);           // 근대식 세로 fin
    k.frame(-1.8, 1.8, .4, 2.95, 6, '#767a7a', -.25, .05, [1.1, 2.3]); for (let i = 0; i < 9; i++) { const x = -1.8 + i * .45; box(k.E, F0, x - .045, x + .045, .3, 3.05, -.2, .24, col('#d9d3c6'), 'stain'); } for (const y of [.3, 2.98]) box(k.E, F0, -1.95, 1.95, y - .06, y + .06, -.1, .28, col('#d9d3c6'), 'stain'); k.drip.push([-1.95, 1.95, .24]); k.curtain(-.4, .5, .45, 2.9, -.4, '#e0c090', .8); k.glass.push([-1.8, -.6, .4, 2.95], [.65, 1.8, .4, 2.95]); },
  k => { for (const x of [-.95, .95]) { const a = x - .6, b = x + .6; k.hole(a, b, .7, 2.6); flat(k, x - .8, x + .8, false); k.louver(F0, a, x, .7, 2.6, -.07, '#9a6238'); if (x < 0) k.louver(F0, x, b, .7, 2.6, -.07, '#9a6238'); else k.louver(new Frame(b, -.02, -Math.cos(.8), Math.sin(.8)), 0, .6, .7, 2.6, 0, '#8a5632'); k.mould(a, b, .7, 2.6, '#ddd2bc', .07); k.sill(a, b, .7, '#ddd2bc'); } k.peel = [[.5, .3, .22], [.06, .85, .17], [.95, .75, .15]]; },
  k => { [-1.25, 0, 1.25].forEach((x, i) => { const a = x - .4, b = x + .4, lit = i !== 1; k.hole(a, b, .7, 2.6); flat(k, x - .6, x + .6, lit, i ? '#ffc880' : '#e2f0ff'); k.frame(a, b, .7, 2.6, 2, '#ece7da', -.09, .045, [1.35, 2.15]); k.mould(a, b, .7, 2.6, '#f2ede2', .06, .04); k.sill(a, b, .7); if (lit) k.curtain(a, i ? b : x, .75, 2.55, -.2, i ? '#e88a5a' : '#c8d8c0', .75); else k.glass.push([a, b, .7, 2.6]); if (i === 1) k.grille(a, b, .72, 2.58, .05, false); }); k.peel = [[.36, .15, .1]]; },
  k => { k.hole(-.9, .9, 1.0, 2.45); flat(k, -1.8, 1.8, true, '#f0fbe8'); k.frame(-.9, .9, 1, 2.45, 3, '#9aa0a2', -.09, .045, [2.0]); k.grille(-.95, .95, .95, 2.5, .12, true, '#a8c4bc'); k.sill(-.9, .9, 1, '#cfc8ba', .16);
    for (const s of [-1, 1]) for (let j = 0; j < 7; j++) for (let i = 0; i < 2; i++) { const x = s * (1.27 + i * .36), y = .75 + j * .3; put(k.E, new THREE.TorusGeometry(.11, .03, 4, 14), col('#ddd6c8'), x, y, .02, 1); face(k.E, F0, x - .15, x + .15, y - .13, y + .13, .004, col('#3b3732')); for (const e of [-1, 1]) { box(k.E, F0, x + e * .16 - .02, x + e * .16 + .02, y - .15, y + .15, 0, .05, col('#ddd6c8')); box(k.E, F0, x - .18, x + .18, y + e * .14 - .015, y + e * .14 + .015, 0, .05, col('#ddd6c8')); } }
    box(k.E, F0, -1.05, 1.05, 2.62, 2.7, 0, .34, col('#cfc8ba'), 'stain'); k.curtain(-.88, -.2, 1.05, 2.4, -.25, '#8ab8a0', .7); k.tiles = true; },
];

// 장면을 여러 번 겹쳐 그려 부드러운 그림자·간접광까지 굽는 도구
function baker() {
  const R = new THREE.WebGLRenderer({ antialias: false, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  R.setPixelRatio(1); R.setSize(S, S, false); R.toneMapping = THREE.NoToneMapping; R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFShadowMap; R.autoClear = false;
  const o = { type: THREE.HalfFloatType, depthBuffer: true }, one = new THREE.WebGLRenderTarget(S, S, o), sum = new THREE.WebGLRenderTarget(S, S, { ...o, depthBuffer: false });
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), Qd = new THREE.PlaneGeometry(2, 2), full = (f, u, x = {}) => { const m = new THREE.Mesh(Qd, new THREE.ShaderMaterial({ uniforms: u, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: f, ...x })); const s = new THREE.Scene(); s.add(m); s.u = u; return s; };
  const add = full('uniform sampler2D t; uniform float w; varying vec2 v; void main(){ gl_FragColor=vec4(min(texture2D(t,v).rgb,vec3(12.))*w,w); }', { t: { value: one.texture }, w: { value: 1 } }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });
  const out = full('uniform sampler2D t; uniform float mode,ex; varying vec2 v; void main(){ vec3 c=texture2D(t,v).rgb; if(mode<.5) c=1.-exp(-c*ex); if(mode<1.5) c=mix(c*12.92,1.055*pow(max(c,0.),vec3(1./2.4))-.055,step(.0031308,c)); gl_FragColor=vec4(c,1.); }', { t: { value: sum.texture }, mode: { value: 0 }, ex: { value: 1 } });
  // 금속에 비칠 작은 방
  const es = new THREE.Scene(); es.add(new THREE.Mesh(new THREE.BoxGeometry(8, 6, 8), new THREE.MeshBasicMaterial({ color: 0x3a2a1c, side: THREE.BackSide })));
  for (const [x, y, z, a, b, c, k] of [[0, 2.8, 0, 5, .1, .5, 9], [0, 2.8, 2, 5, .1, .4, 9], [3.8, 0, 0, .1, 2, 3, 2], [0, 0, 3.8, 5, 1.2, .1, 1.6], [-3.8, 1, 0, .1, 1, 4, 1.4]]) { const m = new THREE.Mesh(new THREE.BoxGeometry(a, b, c), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, .88, .7).multiplyScalar(k) })); m.position.set(x, y, z); es.add(m); }
  const pm = new THREE.PMREMGenerator(R), env = pm.fromScene(es, .03).texture, map = propSheet();
  const std = x => new THREE.MeshStandardMaterial({ map, envMap: env, vertexColors: true, side: THREE.DoubleSide, roughness: .7, metalness: 0, envMapIntensity: .12, ...x });
  const flatM = c => new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(...c, THREE.LinearSRGBColorSpace), side: THREE.DoubleSide });
  const zM = new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: 'varying float z; void main(){ z=position.z; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying float z; void main(){ gl_FragColor=vec4(vec3(clamp(z,-.15,.45)+.15),1.); }' });
  const nM = new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: 'varying vec3 n; void main(){ n=normal; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec3 n; void main(){ vec3 q=normalize(n); q.z=max(abs(q.z),.55); gl_FragColor=vec4(normalize(q)*.5+.5,1.); }' });
  const dM = new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: 'varying float z; void main(){ z=position.z; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying float z; void main(){ gl_FragColor=vec4(sqrt(clamp(-z/7.,0.,1.)),0.,0.,1.); }' });
  const lit = { E: std({ envMapIntensity: 0 }), EM: std({ metalness: .5, roughness: .4, envMapIntensity: 0 }), I: std({}), IM: std({ metalness: 1, roughness: .24, envMapIntensity: 1 }), L: new THREE.MeshBasicMaterial({ vertexColors: true, map, side: THREE.DoubleSide }), W: std({ envMapIntensity: 0 }) };
  // 등불은 가운데가 밝고 가장자리가 어두운 공처럼 (형광등처럼 아주 밝은 것은 그대로)
  lit.L.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vF;').replace('#include <project_vertex>', '#include <project_vertex>\nvF=abs(dot(normalize(normalMatrix*normal),normalize(mvPosition.xyz)));'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vF;').replace('#include <opaque_fragment>', 'outgoingLight*=mix(.22+.78*vF*vF,1.,smoothstep(2.4,3.2,max(vColor.r,max(vColor.g,vColor.b))));\n#include <opaque_fragment>'); };
  const dim = std({ envMapIntensity: 0, color: 0x1c1c1c }), sky = std({ envMapIntensity: 0 }), black = flatM([0, 0, 0]);
  const white = flatM([1, 1, 1]);
  const pass = {
    lit, mask: { E: white, EM: white, I: white, IM: white, L: white, W: black }, sky: { E: sky, EM: sky, I: dim, IM: dim, L: black, W: sky }, normal: { E: nM, EM: nM, W: nM }, z: { E: zM, EM: zM, W: zM },
    depth: { E: dM, EM: dM, I: dM, IM: dM, L: dM, W: dM },
    rough: { E: flatM([0, .8, 0]), EM: flatM([0, .42, .7]), W: flatM([0, .86, 0]), I: flatM([0, .5, 0]), IM: flatM([0, .3, 0]), L: flatM([0, .3, 0]) },
  };
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(), spots = [0, 1].map(() => { const s = new THREE.SpotLight(0xffffff, 1, 0, 1.3, .35, 2); s.castShadow = true; s.shadow.mapSize.set(512, 512); s.shadow.camera.near = .06; s.shadow.bias = -.002; s.shadow.normalBias = .01; scene.add(s, s.target); return s; });
  const read = new Uint16Array(S * S * 4);
  return {
    bake(k, eye, D) {
      const ms = {}, H = k.H;
      const sh = new THREE.Shape([[-2, 0], [2, 0], [2, H], [-2, H]].map(p => new THREE.Vector2(...p)));
      for (const [a, b, c, d, arch] of k.holes) { const p = new THREE.Path(); p.moveTo(a, c); p.lineTo(b, c); if (arch) { p.lineTo(b, d - arch); p.absarc((a + b) / 2, d - arch, arch, 0, Math.PI, false); } else { p.lineTo(b, d); p.lineTo(a, d); } p.lineTo(a, c); sh.holes.push(p); const e = col('#d8d0c0'); for (const [x0, x1, y0, y1] of [[a - .01, a, c, d - arch], [b, b + .01, c, d - arch], [a, b, c - .01, c], ...(arch ? [] : [[a, b, d, d + .01]])]) box(k.E, F0, x0, x1, y0, y1, -.16, 0, e, 'stain'); }
      for (const n of ['E', 'EM', 'I', 'IM', 'L']) if (k[n].P.length) { ms[n] = new THREE.Mesh(k[n].build()); ms[n].castShadow = n !== 'L'; ms[n].receiveShadow = true; }
      const W = new Batch(); on(W, 'white', () => W.geo(new THREE.ShapeGeometry(sh, 20), [1, 1, 1])); ms.W = new THREE.Mesh(W.build()); ms.W.castShadow = ms.W.receiveShadow = true;
      for (const n in ms) { ms[n].frustumCulled = false; scene.add(ms[n]); }
      cam.position.set(0, eye, D); const nr = 1;
      const run = (name, n, mode, prep, bg = [0, 0, 0]) => {
        for (const m in ms) { ms[m].visible = !!pass[name][m]; if (pass[name][m]) ms[m].material = pass[name][m]; }
        for (const s of spots) s.visible = name === 'lit' || name === 'sky';
        R.setRenderTarget(sum); R.setClearColor(0, 1); R.clear(); add.u.w.value = 1 / n;
        for (let i = 0; i < n; i++) {
          const jx = ((i * .7549) % 1 - .5) * 4 / S * 1.1, jy = ((i * .5698) % 1 - .5) * H / S * 1.1;
          cam.projectionMatrix.makePerspective((-2 + jx) * nr / D, (2 + jx) * nr / D, (H - eye + jy) * nr / D, (-eye + jy) * nr / D, nr, 40); cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
          prep?.(i, n); R.setRenderTarget(one); R.setClearColor(new THREE.Color().setRGB(...bg, THREE.LinearSRGBColorSpace), 1); R.clear(); R.render(scene, cam);
          R.setRenderTarget(sum); R.render(add, quadCam);
        }
        R.setRenderTarget(null); out.u.mode.value = mode; out.u.ex.value = k.expo; R.render(out, quadCam); return R.domElement;
      };
      const room = i => {                              // 실내등 + 벽·바닥에서 튀는 빛
        const L = k.lights[i % k.lights.length], [a, b] = spots, n = k.lights.length, all = k.lights.reduce((s, l) => s + l[4], 0);
        a.position.set(L[0] + (r() - .5) * .5, L[1], L[2] + (r() - .5) * .35); a.target.position.set(a.position.x + (r() - .5) * .5, L[1] - 2, a.position.z + (r() - .5) * .4); a.angle = 1.36; a.decay = 2; a.color.set(L[3]); a.intensity = L[4] * n * 2.3; a.shadow.camera.near = .06; a.penumbra = .5;
        const [x0, x1] = k.holes[0], z = -.6 - r() * 3; b.position.set(x0 + r() * (x1 - x0), .4 + r() * 1.7, z); b.target.position.set((r() - .5) * 3, r() * 4, z + (r() - .6) * 3); b.angle = 1.36; b.decay = 1.1; b.color.set(k.fill); b.intensity = all * .75 * k.bounce; b.penumbra = .9;
      };
      const dome = () => { for (const s of spots) { const a = r() * 6.283, q = Math.sqrt(r()) * .94; const d = V(Math.cos(a) * q, Math.sin(a) * q * .8 + .22, 0); d.z = Math.sqrt(Math.max(.06, 1 - d.x * d.x - d.y * d.y)); s.position.set(d.x * 22, H / 2 + d.y * 22, d.z * 22); s.target.position.set(0, H / 2, -.1); s.angle = .16; s.penumbra = 0; s.decay = 0; s.color.set(0xffffff); s.intensity = Math.PI / 2 / Math.max(.3, d.z); s.shadow.camera.near = 12; } };
      return { run, room, dome, height() {
        run('z', 1, 2, null, [.07, .07, .07]); R.readRenderTargetPixels(sum, 0, 0, S, S, read); return read;
      }, done() { for (const n in ms) { scene.remove(ms[n]); ms[n].geometry.dispose(); } } };
    },
    dispose() { one.dispose(); sum.dispose(); env.dispose(); pm.dispose(); map.dispose(); R.dispose(); R.forceContextLoss(); },
  };
}

// 구운 그림 위에 얼룩·벗겨진 칠·스티커
function wallBase(g, k, i) {
  const P = img.PaintedPlaster017Color, f = i % 2 ? -1 : 1;
  g.save(); if (f < 0) { g.translate(S0, 0); g.scale(-1, 1); } g.filter = 'brightness(1.1) contrast(1.35)'; g.drawImage(P, 0, 0, S0, S0 / 2); g.drawImage(P, 0, S0 / 2, S0, S0 / 2); g.restore();
  for (let j = 0; j < 60; j++) { const x = r() * S0, y = r() * S0, s = 40 + r() * 230, d = r() < .66, q = g.createRadialGradient(x, y, 0, x, y, s); q.addColorStop(0, d ? `rgba(95,78,58,${.05 + r() * .13})` : `rgba(255,250,238,${.1 + r() * .12})`); q.addColorStop(1, 'rgba(120,100,80,0)'); g.fillStyle = q; g.fillRect(x - s, y - s, 2 * s, 2 * s); }
  if (k.tiles) { g.lineWidth = 1.6; for (let y = 0; y < S0; y += 25.6) for (let x = 0; x < S0; x += 25.6) { g.fillStyle = `rgba(${r() < .5 ? '40,70,70' : '255,255,255'},${r() * .13})`; g.fillRect(x, y, 25, 25); g.strokeStyle = 'rgba(60,55,45,.35)'; g.strokeRect(x, y, 25.6, 25.6); } }
  const blob = (x, y, s, n = 46) => { const p = new Path2D(), a = r() * 9; for (let j = 0; j <= n; j++) { const t = j / n * 6.283, q = s * (.62 + .2 * Math.sin(t * 2 + a) + .13 * Math.sin(t * 5 + a * 2) + .07 * Math.sin(t * 11 + a) + (j % n ? r() * .07 : 0)); p.lineTo(x + Math.cos(t) * q * 1.15, y + Math.sin(t) * q); } return p; };
  for (const [x, y, s] of k.peel || []) {              // 회벽이 떨어져 벽돌이 드러난 곳
    const p = blob(x * S0, y * S0, s * S0); g.save(); g.shadowColor = 'rgba(40,28,18,.7)'; g.shadowBlur = 14; g.fillStyle = '#b9ad9a'; g.fill(p); g.restore(); g.lineWidth = 9; g.strokeStyle = 'rgba(238,230,214,.8)'; g.stroke(p);
    g.save(); g.clip(p); g.filter = 'brightness(1.12) saturate(.75)'; for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) g.drawImage(img.Bricks059Color, a * S0 / 2, b * S0 / 2, S0 / 2, S0 / 2); g.filter = 'none'; g.lineWidth = 16; g.strokeStyle = 'rgba(25,15,8,.42)'; g.stroke(p); for (let j = 0; j < 5; j++) { g.fillStyle = `rgba(214,204,186,${.4 + r() * .4})`; g.fill(blob((x + (r() - .5) * s) * S0, (y + (r() - .5) * s) * S0, s * S0 * .22, 20)); } g.restore();
  }
  for (let j = 0; j < 6; j++) {                        // 칠이 잘게 일어난 자리: 한곳에 몰리게
    const cx = r() * S0, cy = r() * S0, w = 20 + r() * 90; for (let q = 0; q < 26; q++) { const p = blob(cx + (r() - .5) * (r() * 2) * w, cy + (r() - .5) * (r() * 2) * w * 1.5, 1.5 + r() * r() * 17, 14); g.fillStyle = r() < .7 ? `rgba(198,188,170,${.3 + r() * .4})` : `rgba(130,116,98,${.2 + r() * .25})`; g.fill(p); g.lineWidth = .8; g.strokeStyle = 'rgba(70,58,44,.22)'; g.stroke(p); }
  }
  g.strokeStyle = 'rgba(50,40,30,.5)'; for (let j = 0; j < 5; j++) { let x = r() * S0, y = r() * S0, a = 1.2 + r(); g.lineWidth = .8 + r(); g.beginPath(); g.moveTo(x, y); for (let q = 0; q < 16; q++) { a += (r() - .5) * .9; x += Math.cos(a) * 13; y += Math.sin(a) * 13; g.lineTo(x, y); } g.stroke(); }
}
function weather(t, k) {
  const X = x => (x + 2) / 4 * S0, Y = y => (1 - y / k.H) * S0, g = ctx(S0, S0);
  t.save(); t.globalCompositeOperation = 'multiply';
  const run = (x, y, w, h, a, c = '62,50,38') => { const q = g.createLinearGradient(0, y, 0, y + h); q.addColorStop(0, `rgba(${c},${a})`); q.addColorStop(.35, `rgba(${c},${a * .55})`); q.addColorStop(1, `rgba(${c},0)`); g.fillStyle = q; g.beginPath(); g.moveTo(x, y); g.lineTo(x + w, y); g.lineTo(x + w * .68, y + h); g.lineTo(x + w * .32, y + h); g.fill(); };
  for (const [a, b, y] of k.drip) { const n = Math.round((b - a) * 17); for (let j = 0; j < n; j++) run(X(a + r() * (b - a)), Y(y), 2 + r() * r() * 34, 24 + r() * r() * 420, .05 + r() * .22, r() < .16 ? '130,66,28' : undefined); for (const e of [a, b]) for (let j = 0; j < 4; j++) run(X(e) - 9 + r() * 14, Y(y), 5 + r() * 9, 100 + r() * 260, .3); }
  for (let j = 0; j < 26; j++) run(r() * S0, 0, 6 + r() * 60, 40 + r() * r() * 520, .04 + r() * .13);
  const q = g.createLinearGradient(0, S0 * .82, 0, S0); q.addColorStop(0, 'rgba(60,50,42,0)'); q.addColorStop(1, 'rgba(60,50,42,.42)'); g.fillStyle = q; g.fillRect(0, S0 * .82, S0, S0 * .18);
  t.filter = 'blur(2.2px)'; t.drawImage(g.canvas, 0, 0); t.restore(); speckle(t, 0, 0, S0, S0, 3500, ['#000', '#3a2a1a', '#fff'], 2.6, .2);
}
function shutterDeco(g, k) {
  const y0 = S0 * (1 - TOP / k.H), y1 = k.deco === 'half' ? S0 * (1 - 1.85 / k.H) : S0 * (1 - .2 / k.H), x0 = 60, x1 = S0 - 60;
  g.save(); g.beginPath(); g.rect(x0, y0, x1 - x0, y1 - y0); g.clip();
  for (let i = 0; i < 90; i++) { const y = y0 + r() * (y1 - y0), x = x0 + r() * (x1 - x0), low = (y - y0) / (y1 - y0), s = (3 + r() * 24) * (.3 + low), q = g.createRadialGradient(x, y, 0, x, y, s); q.addColorStop(0, `rgba(${120 + r() * 30},${58 + r() * 20},26,${.35 + r() * .4})`); q.addColorStop(1, 'rgba(110,55,25,0)'); g.fillStyle = q; g.fillRect(x - s, y - s, 2 * s, 2 * s); if (r() < .35) { g.fillStyle = 'rgba(110,54,24,.22)'; g.fillRect(x, y, 1 + r() * 3, 20 + r() * 90); } }
  if (k.deco === 'closed') {
    g.globalAlpha = .82; g.fillStyle = '#a8231a'; g.textAlign = 'center'; g.font = `700 64px ${TH}`; g.fillText(TX.rent[0], S0 * .36, S0 * .5); g.font = `700 34px ${TH}`; g.fillText(TX.rent[1], S0 * .36, S0 * .56);
    g.globalAlpha = .7; g.lineCap = 'round'; for (const [c, w, ox] of [['#101014', 13, 0], ['#3f8fb8', 7, -3]]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(640 + ox, 700); g.bezierCurveTo(660, 560, 720, 560, 700, 700); g.bezierCurveTo(700, 770, 760, 700, 780, 610); g.bezierCurveTo(800, 720, 830, 740, 860, 610); g.bezierCurveTo(900, 560, 910, 700, 850, 720); g.stroke(); } g.globalAlpha = 1;
  }
  const n = k.deco === 'half' ? 4 : 15; for (let i = 0; i < n; i++) {   // 전단지
    const w = 30 + r() * 42, h = w * (.6 + r() * .8), x = x0 + 20 + r() * (x1 - x0 - 100), y = y0 + 30 + r() * Math.max(20, y1 - y0 - 170); g.save(); g.translate(x, y); g.rotate((r() - .5) * .16); g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(2, 3, w, h); g.fillStyle = pick(r, ['#e8e2d2', '#d9c23e', '#cfd9dc', '#d86a52', '#e8e2d2']); g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(40,30,25,.7)'; for (let j = 0; j < 5; j++) g.fillRect(5, 7 + j * h / 6, (w - 10) * (.4 + r() * .6), j ? 2 : 6); if (r() < .4) { g.fillStyle = 'rgba(130,145,146,1)'; g.beginPath(); g.moveTo(w, h); g.lineTo(w * .4, h); g.lineTo(w, h * .5); g.fill(); } g.restore();
  }
  g.restore();
}

export async function facadeTextures() {
  const H2 = AT / 2, c = ctx(AT, AT), e = ctx(AT, AT), n = ctx(H2, H2), q = ctx(H2, H2), lo = AT < 4096;
  const B = baker(), mk = ctx(S, S, { willReadFrequently: true });
  for (const [i, make] of [...UPPERS, ...SHOPS].entries()) {
    await rest();
    const up = i < 8, k = new Kit(up ? 3.4 : 3.9), [px, py, pw] = spot(i); make(k);
    const X = x => (x + 2) / 4, Y = y => 1 - y / k.H, b = B.bake(k, up ? -1.6 : EYE, up ? 7.5 : EYED);
    const cellOf = (g, A, f) => { const s = pw * A; g.save(); g.beginPath(); g.rect(px * A, py * A, s, s); g.clip(); g.translate(px * A, py * A); f(g, s); g.restore(); };
    const small = (g, s, f) => { g.save(); g.scale(s / S0, s / S0); f(); g.restore(); };
    cellOf(c, AT, (g, s) => {
      small(g, s, () => { if (up) wallBase(g, k, i); else { g.filter = 'brightness(1.1) contrast(1.35)'; g.drawImage(img.PaintedPlaster017Color, 0, 0, S0, S0); g.filter = 'none'; } });
      if (!up) { g.fillStyle = '#8a8478'; g.fillRect(0, 0, s, s); } else { mk.globalCompositeOperation = 'copy'; mk.drawImage(b.run('mask', 2, 2), 0, 0);   // 창틀·덧창 자리는 벽 얼룩을 지움
      const d = mk.getImageData(0, 0, S, S), a = d.data; for (let j = 0; j < a.length; j += 4) { a[j + 3] = a[j]; a[j] = a[j + 1] = a[j + 2] = 238; } mk.putImageData(d, 0, 0); g.drawImage(mk.canvas, 0, 0, s, s); }
      g.globalCompositeOperation = 'multiply'; g.drawImage(b.run('sky', up ? lo ? 7 : 10 : 4, 1, b.dome), 0, 0, s, s); g.globalCompositeOperation = 'source-over'; small(g, s, () => { if (k.deco) shutterDeco(g, k); if (up) weather(g, k); }); });
    cellOf(e, AT, (g, S) => {
      if (k.deco === 'closed') { g.fillStyle = '#000'; g.fillRect(0, 0, S, S); return; }
      g.drawImage(b.run('lit', lo ? 10 : up ? 10 : 16, 0, b.room), 0, 0, S, S);
      g.globalCompositeOperation = 'screen';           // 유리에 비친 거리 불빛
      for (const [a, d, y0, y1] of k.glass) { const x = X(a) * S, w = (X(d) - X(a)) * S, y = Y(y1) * S, h = Y(y0) * S - y; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); for (let j = 0; j < 9; j++) { const gx = x + r() * w, gy = y + h * (.2 + r() * .8), s = (20 + r() * 70) * S / 1024, z = g.createRadialGradient(gx, gy, 0, gx, gy, s); z.addColorStop(0, pick(r, ['rgba(255,120,60,.2)', 'rgba(255,190,110,.22)', 'rgba(255,70,110,.14)', 'rgba(90,160,220,.13)'])); z.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = z; g.fillRect(x, y, w, h); } g.restore(); }
    });
    cellOf(n, H2, (g, N2) => {
      g.drawImage(b.run('normal', 2, 2, null, [.5, .5, 1]), 0, 0, N2, N2);
      g.beginPath(); g.rect(0, 0, N2, N2); for (const [a, d, y0, y1] of k.holes) g.rect(X(a) * N2, Y(y1) * N2, (X(d) - X(a)) * N2, (Y(y0) - Y(y1)) * N2); g.clip('evenodd');
      g.globalCompositeOperation = 'overlay'; g.drawImage(img.PaintedPlaster017NormalGL, 0, 0, N2, N2 / 2); g.drawImage(img.PaintedPlaster017NormalGL, 0, N2 / 2, N2, N2 / 2);
    });
    cellOf(q, H2, (g, N2) => {                         // R = 방 안쪽 깊이(√(z/7m)), G = 거칠기, B = 금속
      g.drawImage(b.run('rough', 2, 2, null, [0, .5, 0]), 0, 0, N2, N2); for (const [a, d, y0, y1] of k.glass) { g.globalAlpha = .75; g.fillStyle = 'rgb(0,24,0)'; g.fillRect(X(a) * N2, Y(y1) * N2, (X(d) - X(a)) * N2, (Y(y0) - Y(y1)) * N2); g.globalAlpha = 1; }
      if (!up) { g.globalCompositeOperation = 'lighter'; g.drawImage(b.run('depth', 1, 2), 0, 0, N2, N2); } });
    b.done();
  }
  B.dispose(); const rm = release(tex(q));
  return { map: release(tex(c, true)), emissiveMap: release(tex(e, true)), normalMap: release(tex(n)), roughnessMap: rm, metalnessMap: rm };
}
const EYE = 1.65, EYED = 6;
// 가게 안쪽 시차: 미리 구운 그림과 깊이를 시선 따라 되짚어, 보는 각도에 따라 진열대·사람·벽이 서로 어긋나 보이게 함
export function interiorShader(s) {
  const f = v => v.toFixed(5);
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 iP,iN;').replace('#include <project_vertex>', '#include <project_vertex>\n iP=(modelMatrix*vec4(transformed,1.)).xyz; iN=normal;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 iP,iN; vec2 iUv,iDx,iDy;').replace('#include <map_fragment>', `
    iUv=vMapUv; iDx=dFdx(vMapUv); iDy=dFdy(vMapUv); vec3 iV=iP-cameraPosition;
    if(vMapUv.y<.875 && dot(iV,iV)<${QL.tier === 'phone' ? '400.' : '1600.'}){
      vec3 nN=normalize(iN), rr=vec3(nN.z,0.,-nN.x); float px=dFdx(dot(iP,rr)), py=dFdy(dot(iP,rr)), sg=sign(iDx.x*px+iDy.x*py), into=max(-dot(iV,nN),.28*length(iV));
      vec2 id=floor(vec2(vMapUv.x,.875-vMapUv.y)*5.), o=vec2(id.x*.2,.875-(id.y+1.)*.2), l=(vMapUv-o)*5.;
      vec2 p0=vec2((l.x-.5)*4.,l.y*3.9), dir=vec2(dot(iV,rr)*sg,iV.y)/into; float z0=0.,z1=0.,zs; vec2 q=l;
      #define AT(z) (q=p0+dir*(z), zs=${f(EYED)}/(${f(EYED)}+(z)), q=vec2(q.x*zs/4.+.5,(${f(EYE)}+(q.y-${f(EYE)})*zs)/3.9), q=clamp(q,vec2(.052,.044),vec2(.948,.738)))
      float far=6.8/max(1.,length(dir)*.7);
      for(int i=1;i<=${QL.tier === 'phone' ? 9 : 16};i++){ float t=float(i)/${QL.tier === 'phone' ? '9.' : '16.'}; z1=far*t*t; AT(z1); float d=textureLod(roughnessMap,o+q*.2,0.).r; d*=d*7.; if(d<=z1 && d>z0-.18) break; z0=z1; }   // 앞 물건 뒤로 지나간 광선은 계속 나아가 번짐을 막음
      for(int i=0;i<5;i++){ float m=(z0+z1)*.5; AT(m); float d=textureLod(roughnessMap,o+q*.2,0.).r; d*=d*7.; if(d<=m && d>z0-.18) z1=m; else z0=m; }
      AT(z1); iUv=mix(vMapUv,o+q*.2,smoothstep(.36,.60,-dot(iV,nN)/length(iV)));   // 60도 넘게 비스듬히 보면 구운 그림 그대로
    }
    diffuseColor*=textureGrad(map,iUv,iDx,iDy);`)
  .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance*=textureGrad(emissiveMap,iUv,iDx,iDy).rgb;');
}

// ── 벽 재질 묶음: 질감 배열 한 벌을 모든 벽이 함께 씀 (재질 1개로 그림) ──
// 층 번호: 0 회벽, 1 이끼 낀 회벽, 2 벽돌, 3 셔터, 4 골함석, 5 모자이크 타일, 6 거푸집 콘크리트, 7 널빤지
export const WALL_U = 128, WALL_V = 64;                // uv에 층 번호×128, 낡음(0~7)×64를 더해 넘김
export async function wallTextures() {
  const lo = QL.atlas < 4096, N = lo ? 512 : 1024, M = lo ? 256 : 512, n = 8, C = new Uint8Array(N * N * 4 * n), D = new Uint8Array(M * M * 4 * n);
  const g = ctx(N, N, { willReadFrequently: true }), a = ctx(M, M, { willReadFrequently: true }), b = ctx(M, M, { willReadFrequently: true });
  const src = [['PaintedPlaster017', 'brightness(1.14) contrast(1.3)'], ['worn_mossy_plasterwall', 'brightness(1.3) saturate(.9)'], ['Bricks059', 'brightness(1.05) saturate(.8)'], ['rusty_metal_shutter', 'brightness(1.5) saturate(.62)'], ['worn_corrugated_iron', 'brightness(1.55) saturate(.8)']];
  for (let i = 0; i < n; i++) {
    await rest(); g.filter = 'none';
    if (i < 5) {
      const [k, f] = src[i], old = i === 0 || i === 2; g.filter = f; g.drawImage(img[k + (old ? 'Color' : '_diff')], 0, 0, N, N); g.filter = 'none';
      a.drawImage(img[k + (old ? 'NormalGL' : '_nor_gl')], 0, 0, M, M); b.drawImage(img[k + (old ? 'Roughness' : '_arm')], 0, 0, M, M);
    } else {
      const h = ctx(M, M, { willReadFrequently: true }), q = N / 1024, m = M / 1024; g.save(); g.scale(q, q); h.scale(m, m); h.fillStyle = '#000'; h.fillRect(0, 0, 1024, 1024); b.fillStyle = i === 5 ? 'rgb(0,90,0)' : 'rgb(0,205,0)'; b.fillRect(0, 0, M, M);
      if (i === 5) { g.fillStyle = '#8d877c'; g.fillRect(0, 0, 1024, 1024); for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const v = 205 + r() * 50, t = 150 + r() * 80; if (r() < .012) continue; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x * 64 + 3, y * 64 + 3, 58, 58); g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(x * 64 + 6, y * 64 + 6, 52, 10); h.fillStyle = `rgb(${t},${t},${t})`; h.fillRect(x * 64 + 4, y * 64 + 4, 56, 56); } }
      else if (i === 6) { g.filter = 'brightness(.95) contrast(1.5)'; g.drawImage(img.PaintedPlaster017Color, 0, 0, 1024, 1024); g.filter = 'none'; h.fillStyle = '#aaa'; h.fillRect(0, 0, 1024, 1024); for (let y = 0; y < 8; y++) { g.fillStyle = `rgba(${r() < .5 ? '0,0,0' : '255,255,255'},${r() * .07})`; g.fillRect(0, y * 128, 1024, 128); for (const z of [g, h]) { z.fillStyle = z === g ? 'rgba(30,26,22,.4)' : '#555'; z.fillRect(0, y * 128, 1024, 5); } } speckle(g, 0, 0, 1024, 1024, 2600, ['#000', '#3a3226'], 6, .5); }
      else for (let x = 0; x < 8; x++) { const v = 170 + r() * 60; g.fillStyle = `rgb(${v},${v * .97},${v * .92})`; g.fillRect(x * 128, 0, 128, 1024); h.fillStyle = '#ccc'; h.fillRect(x * 128 + 7, 0, 114, 1024); for (let j = 0; j < 90; j++) { g.fillStyle = `rgba(${r() < .7 ? '40,24,12' : '255,240,220'},${r() * .22})`; g.fillRect(x * 128 + r() * 126, r() * 1024, 1 + r() * 3, 60 + r() * 400); } g.fillStyle = 'rgba(12,8,5,.75)'; g.fillRect(x * 128, 0, 7, 1024); }
      g.restore();
      const H = h.getImageData(0, 0, M, M).data, I = a.createImageData(M, M), at = (x, y) => H[(((y + M) % M) * M + (x + M) % M) * 4];
      for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) { const dx = (at(x - 1, y) - at(x + 1, y)) / 255 * .9, dy = (at(x, y + 1) - at(x, y - 1)) / 255 * .9, l = Math.hypot(dx, dy, 1), o = (y * M + x) * 4; I.data[o] = (dx / l * .5 + .5) * 255; I.data[o + 1] = (dy / l * .5 + .5) * 255; I.data[o + 2] = 255; I.data[o + 3] = 255; } a.putImageData(I, 0, 0);
    }
    // 배열 질감은 위아래를 뒤집어 넣어 줌
    const P = new Uint32Array(g.getImageData(0, 0, N, N).data.buffer), O = new Uint32Array(C.buffer, i * N * N * 4, N * N); for (let y = 0; y < N; y++) O.set(P.subarray((N - 1 - y) * N, (N - y) * N), y * N);
    const A = a.getImageData(0, 0, M, M).data, Z = b.getImageData(0, 0, M, M).data, base = i * M * M * 4, single = i === 0 || i === 2;
    for (let y = 0; y < M; y++) for (let x = 0; x < M; x++) { const u = ((M - 1 - y) * M + x) * 4, o = base + (y * M + x) * 4; D[o] = A[u]; D[o + 1] = A[u + 1]; D[o + 2] = Z[u + 1]; D[o + 3] = single || i > 4 ? 255 : Z[u]; }
  }
  const mk = (d, w, srgb) => { const t = new THREE.DataArrayTexture(d, w, w, n); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = Math.min(8, QL.anisotropy); t.needsUpdate = true; t.onUpdate = () => { t.image.data = null; t.onUpdate = null; }; return t; };
  const uWC = { value: mk(C, N, true) }, uWN = { value: mk(D, M) }, p = photoTextures('PaintedPlaster017');
  // map은 반사용 값싼 재질이 읽는 2D 회벽, 실제 벽은 배열에서 읽음
  return { map: p.map, normalMap: p.normalMap, onBeforeCompile(s) {
    s.uniforms.uWC = uWC; s.uniforms.uWN = uWN;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 bP;').replace('#include <project_vertex>', '#include <project_vertex>\n bP=(modelMatrix*vec4(transformed,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2DArray uWC,uWN; varying vec3 bP; float wPeel;')
    .replace('#include <map_fragment>', `
      float lay=floor((vMapUv.x+32.)/${WALL_U}.), age=floor((vMapUv.y+16.)/${WALL_V}.); vec2 wu=vMapUv-vec2(lay*${WALL_U}.,age*${WALL_V}.); age/=7.;
      vec4 wn=texture(uWN,vec3(wu,lay)); vec3 wc=texture(uWC,vec3(wu,lay)).rgb;
      vec2 gu=vec2(bP.x+bP.z,bP.y); vec3 mo=texture(uWC,vec3(gu*vec2(.071,.063)+.31,1.)).rgb; float st=texture(uWC,vec3(gu.x*.23,bP.y*.045+.2,1.)).g, big=dot(mo,vec3(.4,.45,.15));
      float grim=smoothstep(.55,.20,big)*.5+smoothstep(.50,.26,st)*.45, low=smoothstep(1.5,.1,bP.y+big*.8);
      wPeel=lay<.5||lay>5.5&&lay<6.5?smoothstep(.0,.035,age*.30+.02-big*.5+wc.g*.08-.07):0.;
      wc=mix(wc,wc*mix(vec3(1.),vec3(.52,.47,.40),clamp(grim,0.,1.)),.15+.7*age); wc*=1.-low*.42*(.4+age);
      wc=mix(wc,wc*vec3(.80,.86,.62),smoothstep(.55,.3,big)*age*.5);
      diffuseColor.rgb*=wc;`)
    .replace('#include <color_fragment>', 'diffuseColor.rgb*=mix(vColor,vec3(.62,.58,.52)*(.4+.6*dot(vColor,vec3(.33))),wPeel*.85);')
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(wn.b*(lay>2.5&&lay<4.5?.8:1.)+.12*age,.2,1.);')
    .replace('#include <normal_fragment_maps>', 'vec3 mapN=vec3(wn.xy*2.-1.,0.); mapN.z=sqrt(max(0.,1.-dot(mapN,mapN))); mapN.xy*=normalScale; normal=normalize(tbn*mapN); diffuseColor.rgb*=mix(.55,1.,wn.a);');
  } };
}

// ── 간판 atlas 4096 기준: 세로 40개(20×2), 모양 간판 10개, 가로 50개(5×10). 상호는 모두 가상 ──
// 뒤쪽 번호(세로 28~, 가로 38~, 모양 1·2·3·5·6·7·9)는 바탕 없이 글자만 남긴 간판 (alphaTest로 뚫림)
export const SIGN = { V: 40, H: 50, S: 10, vCut: 28, hCut: 38, sCut: [1, 2, 3, 5, 6, 7, 9] };
export const vSignUV = i => { i %= 40; return rect(i % 20 / 20, Math.floor(i / 20) / 5, 1 / 20, 1 / 5); };
export const sSignUV = i => rect(i % 10 / 10, .4, 1 / 10, 1 / 10);
export const hSignUV = i => { i %= 50; return rect(i % 5 / 5, .5 + Math.floor(i / 5) / 20, 1 / 5, 1 / 20); };
// 가게 종류(shopUV 번호)에 어울리는 가로·세로 간판 번호
export const SIGN_FOR = {
  0: [[0, 15, 19, 26, 38], [0, 5, 11, 16, 20, 28, 33]], 8: [[0, 15, 19, 26, 32, 38], [0, 5, 11, 16, 20, 28, 33]], 1: [[6, 22, 33, 44], [10, 21, 27, 37]], 2: [[10, 1, 31, 39], [1, 8, 9, 29]], 3: [[12, 16, 34], [2, 14, 23, 25]], 4: [[28, 34, 22], [2, 14, 26]],
  5: [[11, 27, 45], [14, 26, 35]], 6: [[35, 9, 14], [2, 14, 25]], 7: [[7, 23, 46], [18, 12, 38]], 9: [[1, 9, 17, 18, 40], [9, 8, 1, 36]], 10: [[2, 29, 41], [6, 13, 17, 34]], 11: [[3, 28, 4, 42], [3, 4, 19, 30, 31]], 12: [[24, 5, 43], [24, 26, 25]], 13: [[33, 6, 44], [10, 21, 37]],
  14: [[12, 36], [23, 15]], 15: [[34, 22], [14, 2]], 16: [[37, 30], [22, 7]], 17: [[13, 25, 47], [31, 28]], 18: [[30, 37, 48], [12, 7]], 19: [[5, 20, 29, 49], [25, 26, 39]] };
function rect(x, y, w, h) { const e = .0006; return [x + e, 1 - y - h + e, x + w - e, 1 - y - h + e, x + w - e, 1 - y - e, x + e, 1 - y - e]; }

// 상호: 칸마다 어울리는 가게 종류가 정해져 있음 (SIGN_FOR의 반대 방향)
const kindOf = o => i => KIND[Object.keys(SIGN_FOR).find(k => SIGN_FOR[k][o].includes(i)) ?? -1] || '';
const HS = words(SIGN.H, RG.signs.h, RG.signs.names, kindOf(0)), VS = words(SIGN.V, RG.signs.v, RG.signs.short, kindOf(1));
export const SIGN_NAME = { h: HS.map(w => w[0]), v: VS.map(w => w[0]) };   // 칸 번호 → 상호. city.js가 같은 이름을 떨어뜨려 놓을 때 읽음
export function signTexture() {
  const g = ctx(QL.sign, QL.sign); g.scale(QL.sign / 4096, QL.sign / 4096);   // 좌표는 4096 기준
  const S1 = RG.signs, MK = S1.marks, P = RG.colors.signs, CUTC = RG.colors.letters;
  // 세로로 쌓을 글자. 아랍·인도 문자처럼 이어 쓰는 글자와 긴 이름은 쌓지 않음
  const standing = w => { const c = chars(w); return c.length > 9 || /[\u0590-\u0dff]/.test(w) ? [w] : c; };
  const letters = (s, x, y, size, font, fg, mode, max) => {
    g.font = `${mode === 1 ? 700 : 900} ${size}px ${font}`; g.lineJoin = 'round';
    if (mode === 4) {                                  // 바탕 없는 채널 글자: 어두운 옆판 + 밝은 앞면
      g.strokeStyle = '#3a1008'; g.lineWidth = size * .13; g.strokeText(s, x + size * .02, y + size * .03, max); g.strokeStyle = fg; g.lineWidth = size * .07; g.strokeText(s, x, y, max); g.fillStyle = '#fff3dc'; g.fillText(s, x, y, max);
    } else if (mode === 1) {                           // 유리관: 바깥 번짐 → 색 → 흰 심지
      g.save(); g.strokeStyle = fg; g.shadowColor = fg; g.shadowBlur = size * .42; g.globalAlpha = .55; g.lineWidth = size * .075; g.strokeText(s, x, y, max); g.shadowBlur = size * .16; g.globalAlpha = 1; g.lineWidth = size * .052; g.strokeText(s, x, y, max); g.shadowBlur = 0; g.strokeStyle = '#fff4ea'; g.lineWidth = size * .019; g.strokeText(s, x, y, max); g.restore();
    } else if (mode === 2) { g.fillStyle = 'rgba(0,0,0,.65)'; g.fillText(s, x + size * .045, y + size * .055, max); const h = g.createLinearGradient(0, y - size / 2, 0, y + size / 2); h.addColorStop(0, '#fff0b8'); h.addColorStop(.45, fg); h.addColorStop(.55, '#a8701c'); h.addColorStop(1, '#f0c060'); g.fillStyle = h; g.fillText(s, x, y, max); g.strokeStyle = 'rgba(70,35,5,.6)'; g.lineWidth = size * .012; g.strokeText(s, x, y, max); }
    else { g.fillStyle = 'rgba(0,0,0,.22)'; g.fillText(s, x + size * .02, y + size * .025, max); g.fillStyle = fg; g.fillText(s, x, y, max); }
  };
  const line = (x, y, w, h, k, t) => { g.save(); g.strokeStyle = k; g.shadowColor = k; g.shadowBlur = 24; g.lineWidth = t; g.beginPath(); g.roundRect(x, y, w, h, 18); g.stroke(); g.stroke(); g.shadowBlur = 0; g.strokeStyle = '#fff4ea'; g.lineWidth = t * .34; g.stroke(); g.restore(); };
  function bg(x, y, w, h, p, i) {                      // 바탕판: 안쪽 형광등 얼룩까지
    const [b, f, a, m] = p; g.fillStyle = b; g.fillRect(x, y, w, h);
    if (m === 0) {
      const tall = h > w, n = tall ? 5 : 3, len = tall ? h : w; for (let j = 0; j < n; j++) { const dead = r() < .13, o = (j + .5) * len / n, q = tall ? g.createLinearGradient(0, y + o - len / n / 1.6, 0, y + o + len / n / 1.6) : g.createLinearGradient(x + o - len / n / 1.6, 0, x + o + len / n / 1.6, 0); q.addColorStop(0, 'rgba(255,250,225,0)'); q.addColorStop(.5, dead ? 'rgba(0,0,0,.34)' : `rgba(255,250,225,${.1 + r() * .1})`); q.addColorStop(1, 'rgba(255,250,225,0)'); g.fillStyle = q; g.fillRect(x, y, w, h); }
      if (i % 3 === 0) { g.fillStyle = a; if (tall) { g.fillRect(x, y + h * .84, w, h * .012); } else { g.fillRect(x, y + h * .1, w, h * .035); g.fillRect(x, y + h * .87, w, h * .035); } }
    } else if (m === 1) { g.strokeStyle = 'rgba(255,255,255,.05)'; g.lineWidth = 3; for (let j = 0; j < h; j += 32) g.strokeRect(x, y + j, w, 32); const q = g.createRadialGradient(x + w / 2, y + h / 2, 0, x + w / 2, y + h / 2, Math.max(w, h) * .55); q.addColorStop(0, f + '38'); q.addColorStop(1, f + '00'); g.fillStyle = q; g.fillRect(x, y, w, h); }
    else { for (let j = 0; j < 90; j++) { g.fillStyle = `rgba(${r() < .5 ? '0,0,0' : '255,190,120'},${r() * .08})`; g.fillRect(x, y + r() * h, w, 1 + r() * 5); } }
  }
  function aged(x, y, w, h, m) {                       // 먼지·누런 때·물자국·가장자리 그늘
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
    for (const [a, b, c, d] of [[x, y, x, y + h * .16], [x, y + h, x, y + h * .86], [x, y, x + w * .1, y], [x + w, y, x + w * .9, y]]) { const q = g.createLinearGradient(a, b, c, d); q.addColorStop(0, 'rgba(22,10,4,.42)'); q.addColorStop(1, 'rgba(22,10,4,0)'); g.fillStyle = q; g.fillRect(x, y, w, h); }
    if (m !== 1) for (let j = 0; j < w * h / 13000; j++) { const u = x + r() * w, t = 40 + r() * h * .5, q = g.createLinearGradient(0, y, 0, y + t); q.addColorStop(0, `rgba(60,38,18,${.08 + r() * .2})`); q.addColorStop(1, 'rgba(60,38,18,0)'); g.fillStyle = q; g.fillRect(u, y, 2 + r() * 9, t); }
    speckle(g, x, y, w, h, w * h / 2400, ['#1a0c04', '#4a3018'], 4, .3); g.strokeStyle = '#2b2622'; g.lineWidth = 10; g.strokeRect(x, y, w, h); g.strokeStyle = 'rgba(210,205,195,.35)'; g.lineWidth = 2; g.strokeRect(x + 6, y + 6, w - 12, h - 12); g.restore();
  }
  const bulbs = (x, y, w, h, s) => { const n = Math.round(w / s), m = Math.round(h / s), b = (u, v) => { const on = r() > .08, q = g.createRadialGradient(u, v, 0, u, v, s * .5); q.addColorStop(0, on ? '#fffdf0' : '#6a4a30'); q.addColorStop(.28, on ? '#ffe08a' : '#4a2a18'); q.addColorStop(1, 'rgba(255,170,60,0)'); g.fillStyle = q; g.fillRect(u - s / 2, v - s / 2, s, s); }; for (let i = 0; i <= n; i++) { b(x + i * w / n, y); b(x + i * w / n, y + h); } for (let i = 1; i < m; i++) { b(x, y + i * h / m); b(x + w, y + i * h / m); } };
  function emblem(x, y, s, f, b, i, m) {               // 가상 문장: 꽃·동전·물결·달
    g.save(); g.translate(x, y); g.strokeStyle = g.fillStyle = f; g.lineWidth = s * .09; if (m === 1) { g.shadowColor = f; g.shadowBlur = 18; } const t = i % 4;
    g.beginPath(); g.arc(0, 0, s, 0, 7); g.stroke();
    if (t === 0) for (let j = 0; j < 8; j++) { g.rotate(Math.PI / 4); g.beginPath(); g.ellipse(0, -s * .45, s * .14, s * .3, 0, 0, 7); m === 1 ? g.stroke() : g.fill(); }
    else if (t === 1) { g.strokeRect(-s * .26, -s * .26, s * .52, s * .52); g.beginPath(); g.arc(0, 0, s * .72, 0, 7); g.stroke(); }
    else if (t === 2) for (let j = -1; j < 2; j++) { g.beginPath(); for (let u = -8; u <= 8; u++) g.lineTo(u * s * .085, j * s * .36 + Math.sin(u * .9) * s * .11); g.stroke(); }
    else { g.beginPath(); g.arc(0, 0, s * .62, .6, 5.2); g.arc(s * .24, -s * .1, s * .46, 5, .9, true); g.closePath(); m === 1 ? g.stroke() : g.fill(); }
    g.restore();
  }
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let i = 0; i < 40; i++) {
    const cut = i >= SIGN.vCut, q = CUTC[(i * 5) % CUTC.length], p = cut ? ['#000', q[0], q[1], 4] : P[(i * 9 + Math.floor(i / 14) * 5) % P.length], [b, f, a, m] = p, x = 0, y = 0, [word, small] = VS[i], t = standing(word), n = t.length, lay0 = cut ? (n < 3 ? 3 : 1) : i % 4, lay = lay0 === 1 && !small ? 3 : lay0;
    g.save(); g.translate((i % 20) * 204.8, Math.floor(i / 20) * 819.2); g.scale(.8, .8); g.beginPath(); g.rect(x, y, 256, 1024); g.clip(); if (!cut) bg(x, y, 256, 1024, p, i);
    const y0 = lay === 1 ? 60 : lay === 3 ? 48 : 218, y1 = lay === 1 ? 800 : lay === 3 ? 976 : 880, s = Math.min(cut ? 224 : 196, (y1 - y0) / n * .9);
    if (lay === 0 || lay === 2) emblem(x + 128, y + 122, 66, m === 1 ? a : f, b, i, m);
    if (lay === 1) { if (m === 0) { g.fillStyle = f; g.fillRect(x + 18, y + 822, 220, 150); letters(small, x + 128, y + 900, 62, TH, b, 0, 200); } else { letters(small, x + 128, y + 896, 62, TH, a, m, 204); } }
    if (lay === 0 || lay === 2) letters(small, x + 128, y + 938, 50, TH, m === 2 ? f : a, m === 1 ? 1 : 0, 206);
    if (!cut) { if (m === 1) line(x + 22, y + 22, 212, 980, a, 9); else if (m === 3) bulbs(x + 24, y + 24, 208, 976, 42); else if (lay !== 3) { g.strokeStyle = f; g.lineWidth = 6; g.strokeRect(x + 20, y + 20, 216, 984); } }
    const TF = cjk(word) ? i % 3 === 1 ? ZH : ZS : TH; if (n === 1 && !cjk(word)) { g.save(); g.translate(x + 128, y + (y0 + y1) / 2); g.rotate(Math.PI / 2); letters(word, 0, 0, 150, TF, f, m === 3 ? 0 : m, y1 - y0 - 30); g.restore(); }   // 쌓아 쓸 수 없는 글자는 눕힘
    else t.forEach((ch, k) => letters(ch, x + 128, y + y0 + (k + .5) * (y1 - y0) / n, s, TF, f, m === 3 ? 0 : m, 224)); if (!cut) aged(x, y, 256, 1024, m); g.restore();
  }
  for (let i = 0; i < 50; i++) {
    const cut = i >= SIGN.hCut, q = CUTC[(i * 5 + 1) % CUTC.length], p = cut ? ['#000', q[0], q[1], 4] : P[(i * 5 + Math.floor(i / 14) * 3) % P.length], [b, f, a, m] = p, x = 0, y = 0, [th, zh] = HS[i], lay = cut ? [0, 2, 1][i % 3] : i % 5;
    g.save(); g.translate((i % 5) * 819.2, 2048 + Math.floor(i / 5) * 204.8); g.scale(.8, .8); g.beginPath(); g.rect(x, y, 1024, 256); g.clip(); if (!cut) bg(x, y, 1024, 256, p, i); const M = m === 3 ? 0 : m;
    if (cut) ; else if (m === 1) line(x + 20, y + 20, 984, 216, a, 8); else if (m === 3) bulbs(x + 24, y + 24, 976, 208, 44); else if (i % 3) { g.strokeStyle = f; g.lineWidth = 5; g.strokeRect(x + 18, y + 18, 988, 220); }
    const phone = RG.signs.phone.replace('{a}', 100 + i * 7).replace('{b}', 10 + i), Z4 = han(zh), one = Z4 ? chars(zh)[0] : '';   // 한 글자씩 떼어 쓰는 배치는 한자만
    if (lay === 0) { letters(th, x + 512, y + 100, 118, TH, f, M, 900); letters(Z4 ? chars(zh).join('  ') : zh, x + 512, y + 200, cut ? 66 : 54, ZH, m === 2 ? f : a, M, 800); }
    else if (lay === 1) { if (cut && one) letters(one, x + 130, y + 128, 190, ZH, a, M); else emblem(x + 130, y + 128, 74, m === 1 ? a : f, b, i, m); letters(th, x + 610, y + 98, 104, TH, f, M, 740); letters(zh, x + 480, y + 198, 56, cut ? ZH : ZS, m === 2 ? f : a, M, 440); if (!M) letters(phone, x + 840, y + 200, 34, TH, f, 0, 250); }
    else if (lay === 2) { const [A, B] = Z4 ? [zh, th] : [th, zh]; letters(A, x + 512, y + 104, 142, Z4 ? cut ? ZH : ZS : TH, f, M, 860); letters(B, x + 512, y + 206, cut ? 62 : 52, TH, m === 2 ? f : a, M, 800); }
    else if (lay === 3) { if (!M) { g.fillStyle = f; g.fillRect(x + 716, y + 26, 280, 204); } if (!Z4) emblem(x + 856, y + 128, 78, M ? a : b, f, i, M); else chars(zh).slice(0, 4).forEach((ch, j) => letters(ch, x + 792 + (j % 2) * 128, y + 80 + Math.floor(j / 2) * 98, 92, ZS, M ? a : b, M)); letters(th, x + 370, y + 112, 104, TH, f, M, 630); if (!M) letters(phone, x + 370, y + 200, 36, TH, f, 0, 500); }
    else { if (Z4) { letters(one, x + 124, y + 130, 158, ZS, m === 1 ? a : f, M); letters(chars(zh).at(-1), x + 900, y + 130, 158, ZS, m === 1 ? a : f, M); } else for (const o of [124, 900]) emblem(x + o, y + 130, 70, m === 1 ? a : f, b, i, m); letters(th, x + 512, y + 130, 100, TH, f, M, 580); }
    if (!cut) aged(x, y, 1024, 256, m); g.restore();
  }
  // 모양 간판: 둥근 등판·그릇·물고기·화살표·호리병 (굵은 관으로 그려 뚫림)
  const tube = (k, w, f) => { for (const [c, t] of [['#2a0c08', 1.7], [k, 1], ['#fff4e4', .42]]) { g.strokeStyle = c; g.lineWidth = w * t; g.lineCap = g.lineJoin = 'round'; g.beginPath(); f(); g.stroke(); } };
  const disc = (b, f, ch, ring) => { g.fillStyle = f; g.beginPath(); g.arc(256, 256, 246, 0, 7); g.fill(); g.fillStyle = b; g.beginPath(); g.arc(256, 256, 222, 0, 7); g.fill(); letters(ch, 256, 262, ch.length > 1 ? 170 : 300, ZS, f, 0, 380); if (ring) for (let i = 0; i < 24; i++) { g.fillStyle = '#fff6c8'; g.beginPath(); g.arc(256 + Math.cos(i * .2618) * 234, 256 + Math.sin(i * .2618) * 234, 13, 0, 7); g.fill(); } };
  [() => disc('#c4130f', '#ffd850', MK.cup, true),
    () => { tube('#ff4a2a', 26, () => { g.moveTo(70, 250); g.lineTo(442, 250); g.arc(256, 250, 186, 0, Math.PI); g.moveTo(180, 450); g.lineTo(332, 450); }); for (const x of [170, 256, 342]) tube('#ffd860', 18, () => { g.moveTo(x, 200); g.bezierCurveTo(x - 50, 150, x + 50, 110, x, 50); }); tube('#50e8d8', 16, () => { g.moveTo(330, 230); g.lineTo(470, 60); g.moveTo(365, 235); g.lineTo(494, 90); }); },
    () => { tube('#40c8ff', 26, () => { g.moveTo(60, 260); g.bezierCurveTo(150, 90, 320, 100, 390, 256); g.bezierCurveTo(320, 410, 150, 420, 60, 260); g.moveTo(390, 256); g.lineTo(480, 160); g.lineTo(470, 356); g.closePath(); }); tube('#ff6a9a', 18, () => { g.moveTo(190, 160); g.quadraticCurveTo(240, 256, 190, 350); g.moveTo(270, 170); g.quadraticCurveTo(310, 256, 270, 340); g.moveTo(130, 235); g.arc(120, 235, 10, 0, 7); }); },
    () => { tube('#ffb020', 34, () => { g.moveTo(40, 190); g.lineTo(290, 190); g.lineTo(290, 90); g.lineTo(480, 256); g.lineTo(290, 422); g.lineTo(290, 322); g.lineTo(40, 322); g.closePath(); }); tube('#ff3a20', 22, () => { g.moveTo(90, 256); g.lineTo(390, 256); }); },
    () => disc('#f8d02c', '#0b5a35', MK.herb),
    () => { tube('#ff3a2a', 28, () => { g.arc(256, 130, 84, 2.1, 7.3); g.arc(256, 340, 140, 5.1, 10.6); g.closePath(); }); tube('#ffd040', 22, () => { g.moveTo(200, 300); g.lineTo(312, 300); g.moveTo(256, 240); g.lineTo(256, 440); g.moveTo(190, 370); g.lineTo(322, 370); }); },
    () => { tube('#ffa030', 26, () => { g.moveTo(150, 120); g.arc(180, 130, 62, 3.4, 8.2); g.bezierCurveTo(200, 250, 330, 190, 470, 220); g.bezierCurveTo(440, 400, 180, 460, 130, 330); g.bezierCurveTo(110, 260, 150, 230, 140, 190); g.moveTo(118, 130); g.lineTo(50, 160); g.lineTo(125, 178); }); tube('#ff4a3a', 18, () => { g.moveTo(230, 300); g.quadraticCurveTo(300, 370, 390, 290); }); },
    () => letters(MK.luck, 256, 266, 450, ZH, '#ff3320', 4, 470),
    () => { g.fillStyle = '#123a8c'; g.fillRect(6, 6, 500, 500); g.fillStyle = '#fff'; g.fillRect(24, 24, 464, 464); g.fillStyle = '#d0201a'; g.fillRect(24, 330, 464, 158); letters(MK.hours[0], 256, 180, 250, TH, '#d0201a', 0, 440); letters(MK.hours[1], 256, 408, 120, TH, '#ffffff', 0, 420); },
    () => { tube('#ff5ab0', 26, () => { g.moveTo(110, 200); g.lineTo(150, 460); g.lineTo(330, 460); g.lineTo(370, 200); g.closePath(); g.moveTo(80, 200); g.lineTo(400, 200); }); tube('#50e0ff', 20, () => { g.moveTo(240, 190); g.lineTo(330, 50); g.lineTo(420, 60); }); for (const [x, y] of [[190, 400], [250, 420], [300, 390], [220, 350], [280, 340]]) { g.fillStyle = '#ffd050'; g.beginPath(); g.arc(x, y, 21, 0, 7); g.fill(); } }
  ].forEach((f, i) => { g.save(); g.translate(i * 409.6, 1638.4); g.scale(.8, .8); g.beginPath(); g.rect(2, 2, 508, 508); g.clip(); f(); g.restore(); });
  return release(tex(g, true));
}

// ── 도로 ──
// 이어지는 noise 판 (값 0~1)
function noise(N, base, oct) {
  const a = new Float32Array(N * N); let amp = 1, sum = 0;
  for (let o = 0, f = base; o < oct; o++, f *= 2, amp *= .5) {
    const v = Float32Array.from({ length: f * f }, () => r()), sm = t => t * t * (3 - 2 * t); sum += amp;
    for (let y = 0; y < N; y++) { const fy = y / N * f, j = Math.floor(fy), ty = sm(fy - j), j1 = (j + 1) % f; for (let x = 0; x < N; x++) { const fx = x / N * f, i = Math.floor(fx), tx = sm(fx - i), i1 = (i + 1) % f; a[y * N + x] += amp * ((v[j * f + i] * (1 - tx) + v[j * f + i1] * tx) * (1 - ty) + (v[j1 * f + i] * (1 - tx) + v[j1 * f + i1] * tx) * ty); } }
  }
  for (let i = 0; i < a.length; i++) a[i] /= sum; return a;
}
// 한 장(R·G noise, B 균열, A 땜질)을 여러 배율로 섞어 반복 무늬를 없앰. uv 1 = 8m
export function asphaltTextures() {
  const N = 1024, g = ctx(N, N, { willReadFrequently: true }), h = ctx(N, N, { willReadFrequently: true }), d = new Uint8Array(N * N * 4), n1 = noise(N, 4, 7), n2 = noise(N, 5, 6);
  g.fillStyle = '#fff'; g.fillRect(0, 0, N, N); h.fillStyle = '#000'; h.fillRect(0, 0, N, N);
  const wrap = f => { for (const x of [-N, 0, N]) for (const y of [-N, 0, N]) { f.g.save(); f.g.translate(x, y); f(); f.g.restore(); } };
  for (let i = 0; i < 9; i++) {                        // 균열: 가지를 치며 가늘어짐
    const paths = [], grow = (x, y, a, n, w) => { const p = [[x, y]]; for (let j = 0; j < n; j++) { a += (r() - .5) * .95; x += Math.cos(a) * 11; y += Math.sin(a) * 11; p.push([x, y]); if (w > 1.2 && r() < .1) grow(x, y, a + (r() < .5 ? 1 : -1), n * .4, w * .6); } paths.push([p, w]); };
    grow(r() * N, r() * N, r() * 6.3, 18 + r() * 34, 1.6 + r()); const f = () => { for (const [p, w] of paths) { g.strokeStyle = '#000'; g.lineWidth = w; g.beginPath(); p.forEach(q => g.lineTo(...q)); g.stroke(); } }; f.g = g; wrap(f);
  }
  for (let i = 0; i < 4; i++) { const x = r() * N, y = r() * N, w = 110 + r() * 260, k = 80 + r() * 200, v = 120 + r() * 90, f = () => { h.fillStyle = `rgb(${v},${v},${v})`; h.fillRect(x, y, w, k); }, t = () => { g.strokeStyle = 'rgba(0,0,0,.65)'; g.lineWidth = 3.5; g.strokeRect(x, y, w, k); }; f.g = h; t.g = g; wrap(f); wrap(t); }
  for (let i = 0; i < 5; i++) { const x = r() * N, y = r() * N, R0 = 300 + r() * 700, a = r() * 6.3, b = .3 + r() * .5, f = () => { for (const o of [0, 185]) { h.strokeStyle = 'rgba(70,70,70,.5)'; h.lineWidth = 22; h.beginPath(); h.arc(x, y, R0 + o, a, a + b); h.stroke(); } }; f.g = h; wrap(f); }   // 휘어진 바퀴 자국
  const G1 = g.getImageData(0, 0, N, N).data, H1 = h.getImageData(0, 0, N, N).data;
  for (let i = 0; i < N * N; i++) { d[i * 4] = n1[i] * 255; d[i * 4 + 1] = n2[i] * 255; d[i * 4 + 2] = G1[i * 4]; d[i * 4 + 3] = H1[i * 4]; }
  const m = new THREE.DataTexture(d, N, N); m.wrapS = m.wrapT = THREE.RepeatWrapping; m.magFilter = THREE.LinearFilter; m.minFilter = THREE.LinearMipmapLinearFilter; m.generateMipmaps = true; m.anisotropy = 8; m.needsUpdate = true;
  const p = photoTextures('Asphalt015');
  return { map: p.map, normalMap: p.normalMap, roughnessMap: m, onBeforeCompile: roadShader };
}
// 꼭짓점 색 = (중심선에서 잰 거리 m, 길 따라 잰 거리 m, 차도 절반 폭 m). 색으로는 쓰지 않음
function roadShader(s) {
  s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', '').replace('void main() {', `
    float rh(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
    // 사각 땜질: 길 방향 칸마다 하나. x = 안쪽, y = 이음매
    vec2 patchAt(vec2 p, float cell, float seed, vec2 lo, vec2 hi, float odds, float side){ float k=floor(p.y/cell); vec2 h=vec2(rh(vec2(k,seed)),rh(vec2(k,seed+7.))); if(rh(vec2(k,seed+3.))>odds) return vec2(0.);
      vec2 z=mix(lo,hi,h), c=vec2((rh(vec2(k,seed+5.))*2.-1.)*side,(k+.5)*cell), e=z-abs(p-c); float m=min(e.x,e.y); return vec2(smoothstep(0.,.03,m),1.-smoothstep(.02,.055,abs(m))); }
    void main() {`);
  s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `
    vec2 W = vMapUv, W2 = mat2(.8,.6,-.6,.8) * W;
    vec4 mA = texture2D(roughnessMap, W * .31), mB = texture2D(roughnessMap, W2 * .083 + .37), mC = texture2D(roughnessMap, W2 * .9);
    float big = mB.r, mid = mA.g, fine = mC.r;
    float mixK = smoothstep(.42, .58, mid * .7 + fine * .3);
    vec2 uA = W * 3.1, uB = W2 * 2.3 + .17;
    vec3 photo = mix(texture2D(map, uA).rgb, texture2D(map, uB).rgb, mixK);
    float patchK = mC.a * smoothstep(.4, .55, mB.b * .2 + mB.r * .8) * (.75 + photo.g * .5), crack = mix(1., mC.b, smoothstep(.44, .6, mB.g));
    float wetF = big * .5 + mid * .34 + fine * .16 - (1. - crack) * -.05;
    float damp = smoothstep(.42, .6, wetF), pud = smoothstep(.605, .635, wetF + (photo.g - .4) * .05);
    vec3 road = photo * mix(.62, 1.0, mid) * mix(vec3(1.), vec3(1.05, 1., .93), big);
    road *= 1. - patchK * .42; road *= mix(.3, 1., crack);
    float edge = 99., worn = 0.;
    #ifdef USE_COLOR
      vec2 L = vColor.xy; float hw = vColor.z; edge = hw - abs(L.x);
      float lw = hw > 5. ? hw / 1.5 : hw, lx = hw > 5. ? mod(L.x + lw * .5, lw) - lw * .5 : abs(L.x) - hw * .5;   // 3차로 또는 양방향
      float strk = texture2D(roughnessMap, vec2(L.x * .55, L.y * .013)).r, strk2 = texture2D(roughnessMap, vec2(L.x * 1.9 + .3, L.y * .031)).g;
      worn = (exp(-pow((abs(lx) - .76) / .27, 2.)) * smoothstep(.34, .62, strk * .7 + mid * .3)) * step(3., hw);
      float oil = exp(-pow(lx / .42, 2.)) * smoothstep(.42, .66, strk2 * .6 + big * .4);
      road *= mix(1., 1.34, worn * .8); road *= 1. - oil * .42; road *= mix(.86, 1.12, strk2);   // 바퀴 자리는 닳아 밝고 매끈, 가운데는 기름때
      vec2 L0 = L; L += (vec2(mid, fine) - .5) * .22 + (vec2(photo.g, photo.r) - .4) * .10;   // 가장자리를 들쭉날쭉하게
      vec2 pt = patchAt(L, 13., 1., vec2(.45, .7), vec2(1.7, 3.4), .72, hw * .6), p2 = patchAt(L + vec2(0., 5.), 29., 11., vec2(.3, 1.6), vec2(.5, 4.2), .3, hw * .75), p3 = patchAt(L, 7.7, 23., vec2(.25, .3), vec2(.6, .8), .4, hw * .85);
      float pin = max(pt.x, max(p2.x, p3.x)), seam = max(pt.y, max(p2.y, p3.y)) * step(1.5, hw), tone = rh(floor(L.yy / 13.)); seam *= smoothstep(.40, .62, mid * .6 + fine * .4); L = L0;
      road = mix(road, photo * mix(vec3(.42), vec3(.98, .95, .9), tone * tone) * (.8 + .4 * fine), pin * .8); road *= 1. - seam * .22;
      float dust = smoothstep(1.1, .1, edge + (mid - .5) * 1.1); road = mix(road, vec3(.13, .115, .095) * (.6 + .9 * fine), dust * .62);   // 길가 흙먼지
      pud = max(pud, smoothstep(.62, .30, edge + (big - .5) * 1.7 + (strk - .5) * .8) * step(3., hw)); damp = max(damp, pud); damp = max(damp, seam * .2);   // 배수구 쪽 고인 물
    #endif
    road *= mix(1., .58, damp); road *= mix(1., .55, pud);
    diffuseColor.rgb *= road * .8;`)
  .replace('#include <roughnessmap_fragment>', `
    float roughnessFactor = mix(.86 - photo.g * .14, .46, damp); roughnessFactor = mix(roughnessFactor + patchK * .06 - worn * .2, .13, pud);`)
  .replace('#include <normal_fragment_maps>', `
    vec3 rn = mix(texture2D(normalMap, uA).xyz, texture2D(normalMap, uB).xyz, mixK) * 2. - 1.;
    float rk = normalScale.x * mix(1., .5, damp) * (1. - pud * .9);
    normal = normalize((viewMatrix * vec4(rn.x * rk, 1., -rn.y * rk, 0.)).xyz);`);
}

// ── 인도: 오래된 보도블록 (3m 반복) ──
export function pavingTextures() {
  const N = 1024, n = 10, s = N / n, c = ctx(N, N), h = ctx(N, N, { willReadFrequently: true }), q = ctx(N, N);
  c.fillStyle = '#37322d'; c.fillRect(0, 0, N, N); h.fillStyle = '#000'; h.fillRect(0, 0, N, N); q.fillStyle = 'rgb(0,235,0)'; q.fillRect(0, 0, N, N);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const red = (y % 5 === 2) || (x % 5 === 2), v = 128 + r() * 34, X = x * s, Y = y * s, k = 150 + r() * 80, bad = r() < .06;
    c.fillStyle = red ? `rgb(${v * .93},${v * .64},${v * .55})` : `rgb(${v},${v * .96},${v * .88})`; c.beginPath(); c.roundRect(X + 2.5, Y + 2.5, s - 5, s - 5, 5); c.fill();
    const w = h.createLinearGradient(X, Y, X + s * (r() - .5), Y + s * (r() < .5 ? 1 : -1)); w.addColorStop(0, `rgb(${k},${k},${k})`); w.addColorStop(1, `rgb(${k + 22},${k + 22},${k + 22})`); h.fillStyle = w; h.beginPath(); h.roundRect(X + 3, Y + 3, s - 6, s - 6, 6); h.fill();
    q.fillStyle = `rgb(0,${150 + r() * 60},0)`; q.fillRect(X + 3, Y + 3, s - 6, s - 6);
    for (let j = 1; j < 4; j++) for (const g of [c, h]) { g.fillStyle = g === c ? 'rgba(20,14,10,.38)' : '#555'; red ? g.fillRect(X + 8, Y + j * s / 4 - 2, s - 16, 4) : j === 2 && (g.fillRect(X + 5, Y + s / 2 - 1.5, s - 10, 3), g.fillRect(X + s / 2 - 1.5, Y + 5, 3, s - 10)); }
    if (bad) for (const g of [c, h]) { g.strokeStyle = g === c ? 'rgba(15,10,8,.8)' : '#111'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(X + r() * s, Y + 3); g.lineTo(X + s * (.3 + r() * .4), Y + s * .5); g.lineTo(X + r() * s, Y + s - 3); g.stroke(); }
  }
  speckle(c, 0, 0, N, N, 30000, ['#000', '#fff', '#3a2a1a'], 3, .24);
  for (let i = 0; i < 60; i++) { c.fillStyle = `rgba(16,13,12,${.3 + r() * .35})`; c.beginPath(); c.ellipse(20 + r() * (N - 40), 20 + r() * (N - 40), 4 + r() * 6, 3 + r() * 6, r(), 0, 7); c.fill(); }   // 껌 자국
  const H = h.getImageData(0, 0, N, N).data, o = ctx(N, N), I = o.createImageData(N, N), at = (x, y) => H[(((y + N) % N) * N + (x + N) % N) * 4];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const dx = (at(x - 1, y) - at(x + 1, y)) / 255 * .8, dy = (at(x, y + 1) - at(x, y - 1)) / 255 * .8, l = Math.hypot(dx, dy, 1), i = (y * N + x) * 4; I.data[i] = (dx / l * .5 + .5) * 255; I.data[i + 1] = (dy / l * .5 + .5) * 255; I.data[i + 2] = (1 / l * .5 + .5) * 255; I.data[i + 3] = 255; }
  o.putImageData(I, 0, 0);
  const im = (k, srgb) => { const t = new THREE.Texture(img[k]); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = QL.anisotropy; t.needsUpdate = true; return { value: t }; };
  const two = { uP2: im('pavement_06_diff', true), uN2: im('pavement_06_nor_gl'), uA2: im('pavement_06_arm') };
  return { map: tex(c, true, true), normalMap: tex(o, false, true), roughnessMap: tex(q, false, true), onBeforeCompile(s) { Object.assign(s.uniforms, two); paveShader(s); } };
}
// 꼭짓점 색 = (포장 종류 0 옛 블록·1 벽돌·2 시멘트, 안쪽 0 → 벽 1, 1). 넓은 때·젖은 얼룩으로 반복 무늬 감춤
function paveShader(s) {
  s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', '').replace('void main() {', `
    uniform sampler2D uP2,uN2,uA2; float pk, cem, joint = 0., cemN = 0.;
    float ph(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
    float pn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(ph(i),ph(i+vec2(1,0)),f.x),mix(ph(i+vec2(0,1)),ph(i+vec2(1,1)),f.x),f.y); }
    void main() {`)
  .replace('#include <map_fragment>', `
    #ifdef USE_COLOR
      pk = step(.5, vColor.r) * step(vColor.r, 1.5); cem = step(1.5, vColor.r); float across = vColor.g;
    #else
      pk = 0.; cem = 0.; float across = .5;
    #endif
    vec3 t1 = texture2D(map, vMapUv).rgb, t2 = texture2D(uP2, vMapUv * 1.7).rgb * vec3(1.9, 1.75, 1.6); float cn = pn(vMapUv * 5.) * .5 + pn(vMapUv * 31.) * .5;
    vec2 cw = vMapUv * 3.;   // m 단위
    float grain = dot(texture2D(uP2, vMapUv * 3.1).rgb, vec3(.4,.4,.2)) * 2.6, gr2 = dot(texture2D(uP2, vMapUv.yx * 1.13 + .31).rgb, vec3(.4,.4,.2)) * 2.6;
    vec2 jd = abs(fract(cw / 1.35 + (pn(cw * 3.) - .5) * .012) - .5) * 1.35; float jw = .675 - max(jd.x, jd.y); joint = smoothstep(.014, .004, jw);
    float ck = abs(pn(cw * .9 + pn(cw * 5.) * .35 + 11.) - .5), crk = smoothstep(.012, .002, ck) * smoothstep(.5, .7, pn(cw * .35 + 4.));
    float slab = ph(floor(cw / 1.35)); joint = max(joint, crk * .8);
    vec3 t3 = mix(vec3(.27, .262, .245), vec3(.35, .335, .305), slab) * (.62 + .3 * cn + .22 * grain) * mix(1., .72 + .3 * gr2, .7) * (1. - joint * .68) * (1. - .16 * smoothstep(.06, .015, jw));
    cemN = joint; cem = max(cem, smoothstep(.70, .73, pn(vMapUv * 1.6 + 3.7) + (pn(vMapUv * 17.) - .5) * .10) * .9);   // 군데군데 시멘트로 때운 칸
    diffuseColor.rgb *= mix(mix(t1, t2, pk), t3, cem);
    diffuseColor.rgb *= 1. - .5 * smoothstep(.72, 1., across + pn(vMapUv * 4.) * .16) - .34 * smoothstep(.2, 0., across - pn(vMapUv * 6.) * .1);   // 벽 밑·연석 옆 때
    float g1 = pn(vMapUv * 1.3) * .5 + pn(vMapUv * 3.7) * .3 + pn(vMapUv * 11.) * .2, wetP = smoothstep(.62, .8, g1);
    diffuseColor.rgb *= mix(.5, 1.12, smoothstep(.2, .75, g1)) * mix(1., .62, wetP);`)
  .replace('#include <roughnessmap_fragment>', `
    float roughnessFactor = roughness * mix(mix(texture2D(roughnessMap, vMapUv).g, texture2D(uA2, vMapUv * 1.7).g, pk), .82 + .16 * pn(vMapUv * 40.), cem);
    roughnessFactor = mix(roughnessFactor, .26, wetP * .8);`)
  .replace('#include <normal_fragment_maps>', `vec3 pvN = mix(mix(texture2D(normalMap, vNormalMapUv).xyz, texture2D(uN2, vMapUv * 1.7).xyz, pk), normalize(texture2D(uN2, vMapUv * 3.1).xyz * vec3(1., 1., 1.6) + vec3(-dFdx(cemN), -dFdy(cemN), 0.) * .5), cem * .85);
    #undef texture2D
    #define texture2D(a, b) vec4(pvN, 1.)
    #include <normal_fragment_maps>
    #undef texture2D
    #define texture2D texture`);   // main.js가 이 include를 다시 감싸므로 남겨 두고 읽는 값만 바꿈
}

export function glowTexture() {
  const g = ctx(128, 128), k = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (let i = 0; i <= 16; i++) { const t = i / 16; k.addColorStop(t, `rgba(255,255,255,${((1 - t * t) ** 2 * (.35 + .65 * Math.exp(-t * 4))).toFixed(4)})`); }
  g.fillStyle = k; g.fillRect(0, 0, 128, 128);
  return tex(g, true);
}
