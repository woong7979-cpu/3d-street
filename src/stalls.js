import * as THREE from 'three';
import { Q } from './quality.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Frame, rng, pick, col, rest } from './util.js';
import { glowTexture } from './textures.js';
import { region as RG, FONT, F as FEAT, onMain } from './region.js';

// ── 노점: 종류별 원형을 3단계 정밀도로 한 번만 만들고 instancing으로 배치 ──
const r = rng(77), PI = Math.PI, TAU = PI * 2, S = 2048;
const TYPES = 10, BW = 512, BH = 112, MW = 204, MH = 256, MY = BH * 9;

// ── 1. 간판·메뉴판 그림판 (상호는 모두 가상) ──
// 종류: 국수, 꼬치, 해산물, 과일, 주스, 군밤, 볶음, 구이 덮밥, 찜, 튀김빵. 글자는 region.json의 stalls.menu
export const KEYS = ['noodle', 'grill', 'seafood', 'fruit', 'juice', 'nuts', 'wok', 'roast', 'dimsum', 'fritter'];
const INK = [['#b3121a', '#ffe39a'], ['#1c1a1a', '#ffb52e'], ['#0d5a78', '#ffffff'], ['#e9b512', '#7a1410'], ['#ef7d14', '#ffffff'], ['#7d1512', '#ffd873'], ['#c4231a', '#ffffff'], ['#8e0f16', '#ffd25a'], ['#1c6b49', '#fff2c8'], ['#e6dcc0', '#a31616']];
const MENU = KEYS.map((k, i) => { const m = RG.stalls.menu[k] || {}, names = m.names?.length ? m.names : [m.food || '']; return [m.food || '', m.sub || '', [0, 1, 2].map(j => names[j % names.length]), ...(m.colors || INK[i]), (m.items || []).slice(0, 5)]; });
const TH = FONT.main, ZH = FONT.menu;
function atlas() {
  const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'), q = rng(31);
  g.fillStyle = '#fff'; g.fillRect(0, 0, S, S); g.textBaseline = 'middle';
  const fit = (s, x, y, w, px, font, k, al = 'center') => { g.font = `bold ${px}px ${font}`; const l = g.measureText(s).width; if (l > w) g.font = `bold ${px * w / l}px ${font}`; g.textAlign = al; g.fillStyle = k; g.fillText(s, x, y); };
  const dirt = (x, y, w, h, n) => { for (let i = 0; i < n; i++) { g.fillStyle = `rgba(60,38,18,${.03 + q() * .07})`; const s = 2 + q() * 16; g.fillRect(x + q() * (w - s), y + q() * h * .4, 1 + q() * 2, h * (.2 + q() * .4)); g.beginPath(); g.arc(x + s + q() * (w - 2 * s), y + s + q() * Math.max(1, h - 2 * s), s, 0, TAU); g.fill(); } };
  MENU.forEach(([food, zh, names, bg, fg, items], t) => FEAT.stalls && RG.stalls.kinds.includes(KEYS[t]) && names.forEach((name, v) => {   // 쓰지 않는 종류는 그리지 않음
    const x = t % 4 * BW, y = (Math.floor(t / 4) + v * 3) * BH, inv = v === 1, b = inv ? fg : bg, f = inv ? bg : fg;
    g.fillStyle = b; g.fillRect(x, y, BW, BH); g.strokeStyle = f; g.lineWidth = 4; g.strokeRect(x + 6, y + 6, BW - 12, BH - 12);
    fit(zh, x + 88, y + 58, 138, 54, ZH, f); fit(name, x + 330, y + 38, 320, 42, TH, f); fit(food, x + 330, y + 84, 320, 27, TH, f); dirt(x, y, BW, BH, 9);
    const X = t * MW, Y = MY + v * MH, dark = v === 2; g.fillStyle = dark ? '#1d2a24' : v ? '#fff6dc' : '#fbfaf4'; g.fillRect(X, Y, MW, MH);
    g.fillStyle = dark ? '#5b3a1e' : bg; g.fillRect(X, Y, MW, dark ? 8 : 58); if (dark) { g.fillRect(X, Y, 8, MH); g.fillRect(X + MW - 8, Y, 8, MH); g.fillRect(X, Y + MH - 8, MW, 8); }
    fit(food, X + MW / 2, Y + 24, MW - 24, 27, TH, dark ? '#ffe08a' : fg); fit(zh, X + MW / 2, Y + 46, MW - 24, 16, ZH, dark ? '#d8e6da' : fg);
    items.forEach(([a, z, p], i) => { const yy = Y + 80 + i * 36; fit(a, X + 14, yy, 118, 21, TH, dark ? '#f4f2e4' : '#26201c', 'left'); fit(z, X + 14, yy + 17, 100, 12, ZH, dark ? '#a9c4b0' : '#8a5a3a', 'left'); fit(RG.stalls.price.replace('{p}', p), X + MW - 14, yy + 4, 56, 22, TH, dark ? '#ffd25a' : '#c4161c', 'right'); });
    dirt(X, Y, MW, MH, 8);
  }));
  // 아래 줄: 흰칸 · 병 상표 4개 · 종이봉투 · 나무 · 신문지
  const y = MY + MH * 3 + 8;
  ['#e8720c', '#a3122a', '#1d4c8a', '#1f7a3a'].forEach((k, i) => { const [a, z] = RG.stalls.bottles[i % RG.stalls.bottles.length]; const x = 72 + i * 200; g.fillStyle = '#f7f3e4'; g.fillRect(x, y, 192, 96); g.fillStyle = k; g.fillRect(x, y + 10, 192, 76); for (const o of [48, 144]) { fit(a, x + o, y + 38, 84, 30, TH, '#fff'); fit(z, x + o, y + 68, 80, 22, ZH, '#ffe9a0'); } });
  g.fillStyle = '#c99b62'; g.fillRect(880, y, 200, 200); for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(90,55,20,${q() * .12})`; g.fillRect(880, y + q() * 200, 200, 1); } fit(RG.stalls.bag[0], 980, y + 80, 150, 96, ZH, '#a3201a'); fit(RG.stalls.bag[1], 980, y + 158, 170, 32, TH, '#a3201a');
  g.fillStyle = '#b98a55'; g.fillRect(1090, y, 200, 200); for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(${q() < .5 ? '70,38,14' : '235,196,140'},${q() * .3})`; g.fillRect(1090, y + q() * 200, 200, 1 + q() * 3); }
  for (let i = 0; i < 26; i++) { g.strokeStyle = 'rgba(60,30,10,.35)'; g.beginPath(); const a = 1100 + q() * 150, b = y + 20 + q() * 160; g.moveTo(a, b); g.lineTo(a + 30, b + q() * 24 - 12); g.stroke(); }
  g.fillStyle = '#d8d2c2'; g.fillRect(1300, y, 200, 200); for (let i = 0; i < 22; i++) for (let j = 0; j < 3; j++) { g.fillStyle = '#77726a'; g.fillRect(1306 + j * 66, y + 8 + i * 8.6, 40 + q() * 18, 3); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
const rect = (x, y, w, h) => [(x + 1) / S, 1 - (y + h - 1) / S, (x + w - 1) / S, 1 - (y + 1) / S], LOW = MY + MH * 3 + 8, LAST = [.012, 1 - (LOW + 60) / S];
const BAN = rect(0, 0, BW, BH), MEN = rect(0, MY, MW, MH), LABEL = i => rect(72 + i * 200, LOW, 192, 96), BAG = rect(880, LOW, 200, 200), WOOD = rect(1090, LOW, 200, 200), NEWS = rect(1300, LOW, 200, 200);

// ── 2. 재질: 색·금속·거칠기·구운 빛을 정점에 담아 한 번에 그림 ──
// f: 1=천막 색, 2=의자·통 색, 3=상호판, 4=메뉴판
const m = (c, me = 0, ro = .6, o = {}) => ({ c: typeof c === 'string' ? col(c) : c, me, ro, f: 0, e: 0, v: 0, ...o });
const STEEL = m('#c2c8cc', .84, .25), STEEL2 = m('#9aa0a6', .8, .4), ALU = m('#aeb2b6', .78, .42), IRON = m('#1b1a19', .55, .62), RUBBER = m('#131313', 0, .85), BLACK = m('#0c0c0c', 0, .5);
const WHITE = m('#d2cec4', 0, .35), CLOTH = m('#cfc8b8', 0, .9), T1 = m('#ffffff', 0, .88, { f: 1 }), T2 = m('#ffffff', 0, .42, { f: 2 }), PAINT = m('#ffffff', .1, .42, { f: 1 }), WOODM = m('#ffffff', 0, .75, { uv: WOOD }), STICK = m('#cda56a', 0, .8), BAMBOO = m('#c79a58', 0, .7, { v: .18 });
const LEAF = m('#3f7d26', 0, .6, { v: .35 }), LIME = m('#6fa52a', 0, .4, { v: .15 });

// ── 3. 원형 제작기 ──
const geoCache = new Map(), memo = (k, f) => { if (!geoCache.has(k)) geoCache.set(k, f()); return geoCache.get(k); };
const hash = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _v = new THREE.Vector3(), _n = new THREE.Matrix3();
const RAY_T = [.055, .11, .18], RAY_W = [1, .7, .4], DIRS = new Float32Array([0, 0, 1, ...[0, 1, 2, 3, 4, 5].flatMap(i => [Math.cos(i * 1.047) * .8, Math.sin(i * 1.047) * .8, .6])]);
class Kit {
  constructor(L, seed) { this.L = L; this.r = rng(seed); this.P = []; this.N = []; this.U = []; this.C = []; this.R = []; this.E = []; this.I = []; this.st = [new THREE.Matrix4()]; this.lights = []; this.emits = []; this.V = 0; this.mx = 1; }
  // 좌우를 뒤집어 그림. 글자는 뒤집히지 않게 질감 좌표도 함께 바꿈
  flip(on) { this.mx = on ? -1 : 1; const m = new THREE.Matrix4().makeScale(this.mx, 1, 1); this.st = [m]; if (this.glass) this.glass.flip(on); }
  seg(n) { return this.L === 2 ? n : Math.max(this.L ? 5 : 4, Math.round(n * (this.L ? .6 : .4))); }
  in(x, y, z, rx = 0, ry = 0, rz = 0, s = 1) { this.st.push(this.st.at(-1).clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(s, s, s)))); return this; }
  out() { this.st.pop(); }
  add(g, k, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
    _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), _s.set(sx, sy, sz)).premultiply(this.st.at(-1)); _n.getNormalMatrix(_m);
    const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv, gc = g.attributes.color, o = this.P.length / 3, neg = _m.determinant() < 0;
    for (let i = 0; i < p.count; i++) {
      const lx = p.getX(i), ly = p.getY(i), lz = p.getZ(i); let c = k.cf ? k.cf(lx, ly, lz) : k.c, w = 1;
      _v.set(lx, ly, lz).applyMatrix4(_m); this.P.push(_v.x, _v.y, _v.z);
      if (k.v) w = 1 + (hash(Math.round(_v.x * 200), Math.round(_v.y * 200), Math.round(_v.z * 200)) - .5) * 2 * k.v;
      if (gc) c = [c[0] * gc.getX(i), c[1] * gc.getY(i), c[2] * gc.getZ(i)];
      _v.set(n.getX(i), n.getY(i), n.getZ(i)).applyMatrix3(_n).normalize(); this.N.push(_v.x, _v.y, _v.z);
      this.C.push(c[0] * w, c[1] * w, c[2] * w); this.R.push(k.me, k.ro, k.f); this.E.push(k.e);
      if (k.uv && u) this.U.push(k.uv[0] + (neg ? 1 - u.getX(i) : u.getX(i)) * (k.uv[2] - k.uv[0]), k.uv[1] + u.getY(i) * (k.uv[3] - k.uv[1])); else this.U.push(LAST[0], LAST[1]);
    }
    const c = g.index ? g.index.count : p.count, at = g.index ? i => o + g.index.getX(i) : i => o + i; for (let i = 0; i < c; i += 3) this.I.push(at(i), at(neg ? i + 2 : i + 1), at(neg ? i + 1 : i + 2));
  }
  box(k, x, y, z, w, h, d, rx, ry, rz) { this.add(memo('b', () => new THREE.BoxGeometry(1, 1, 1)), k, x, y + h / 2, z, rx, ry, rz, w, h, d); }
  rbox(k, x, y, z, w, h, d, q = .02, rx, ry, rz) { if (!this.L) return this.box(k, x, y, z, w, h, d, rx, ry, rz); const s = this.L; q = Math.min(q, w / 2, h / 2, d / 2) * .99; this.add(memo(`r${w},${h},${d},${q},${s}`, () => new RoundedBoxGeometry(w, h, d, s, q)), k, x, y + h / 2, z, rx, ry, rz); }
  cyl(k, x, y, z, a, b, h, n = 14, open = false, rx, ry, rz) { n = this.seg(n); this.add(memo(`c${a / b},${n},${open}`, () => new THREE.CylinderGeometry(a / b, 1, 1, n, 1, open)), k, x, y + h / 2, z, rx, ry, rz, b, h, b); }
  disc(k, x, y, z, R, n = 16) { this.add(memo(`d${this.seg(n)}`, () => new THREE.CircleGeometry(1, this.seg(n)).rotateX(-PI / 2)), k, x, y, z, 0, 0, 0, R, 1, R); }
  sph(k, x, y, z, a, b = a, c = a, n = 10, rx, ry, rz) { const i = this.seg(n), j = Math.max(3, Math.round(i * .7)); this.add(memo(`s${i}`, () => new THREE.SphereGeometry(1, i, j)), k, x, y, z, rx, ry, rz, a, b, c); }
  tor(k, x, y, z, R, t, n = 20, rx = PI / 2, ry, rz) { const i = this.seg(n), j = this.L === 2 ? 6 : 4; this.add(memo(`t${t / R},${i},${j}`, () => new THREE.TorusGeometry(1, t / R, j, i)), k, x, y, z, rx, ry, rz, R); }
  rod(k, a, b, t, n = 6) { const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), l = d.length(), g = memo(`rod${this.seg(n)}`, () => new THREE.CylinderGeometry(1, 1, 1, this.seg(n), 1, true)); const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.divideScalar(l)), 'YXZ'); this.add(g, k, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, e.x, e.y, e.z, t, l, t); }
  tube(k, pts, t, n = 6, step = 4) { if (!this.L) return; const c = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))); this.add(new THREE.TubeGeometry(c, Math.max(2, Math.round((pts.length - 1) * (this.L === 2 ? step : step / 2))), t, this.L === 2 ? n : 4), k); }
  lathe(k, pts, n = 16, x, y, z, rx, ry, rz, s = 1) { const i = this.seg(n); this.add(memo(`l${i}${pts}`, () => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), i)), k, x, y, z, rx, ry, rz, s); }
  // 굽은 면. back을 주면 뒷면도 만듦
  surf(f, nu, nv, k, back) {
    const g = new THREE.BufferGeometry(), P = [], N = [], U = [], I = [], h = .004, a = new THREE.Vector3(), b = new THREE.Vector3();
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const u = i / nu, v = j / nv, p = f(u, v), u0 = f(u - h, v), u1 = f(u + h, v), v0 = f(u, v - h), v1 = f(u, v + h); a.set(u1[0] - u0[0], u1[1] - u0[1], u1[2] - u0[2]); b.set(v1[0] - v0[0], v1[1] - v0[1], v1[2] - v0[2]); let l = a.length() * b.length(); a.cross(b);
      if (!(a.length() > l * .02) || l < 1e-12) { const U = Math.min(.97, Math.max(.03, u)), V = Math.min(.97, Math.max(.03, v)), q = f(U, V), s = f(U + h, V), t = f(U, V + h); a.set(s[0] - q[0], s[1] - q[1], s[2] - q[2]).cross(b.set(t[0] - q[0], t[1] - q[1], t[2] - q[2])); }   // 뾰족한 끝: 조금 안쪽에서 다시 잼
      l = a.length(); if (l > 0) a.multiplyScalar(1 / l); else a.set(0, 1, 0); P.push(...p); N.push(a.x, a.y, a.z); U.push(u, 1 - v); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const o = j * (nu + 1) + i; I.push(o, o + 1, o + nu + 2, o, o + nu + 2, o + nu + 1); }
    const set = (n, A, d) => g.setAttribute(n, new THREE.Float32BufferAttribute(A, d));
    set('position', P, 3); set('normal', N, 3); set('uv', U, 2); g.setIndex(I); this.add(g, k);
    if (back) { set('position', P.map((p, i) => p - N[i] * .004), 3); set('normal', N.map(n => -n), 3); for (let i = 0; i < I.length; i += 3) [I[i], I[i + 1]] = [I[i + 1], I[i]]; g.setIndex(I); this.add(g, back); }
  }
  part(name, make, k, x, y, z, rx, ry, rz, s) { this.add(memo(name + this.L, () => { const q = new Kit(this.L, 7); make(q); return q.plain(); }), k, x, y, z, rx, ry, rz, s); }
  plain() { for (let i = 0; i < this.N.length; i += 3) { const l = Math.hypot(this.N[i], this.N[i + 1], this.N[i + 2]); if (!(l > .1)) { this.N[i] = this.N[i + 2] = 0; this.N[i + 1] = 1; } }   // 빈 법선은 흰 섬광이 되므로 위쪽으로 채움
    const g = new THREE.BufferGeometry(); for (const [n, A, d] of [['position', this.P, 3], ['normal', this.N, 3], ['uv', this.U, 2], ['color', this.C, 3]]) g.setAttribute(n, new THREE.Float32BufferAttribute(A, d)); g.setIndex(this.I); return g; }
  light(x, y, z, c, i) { this.lights.push([x * this.mx, y, z, col(c), i]); }
  emit(kind, x, y, z, s = 1) { if (this.L === 1) this.emits.push([kind, x * this.mx, y, z, s]); }
  // 물건끼리 맞닿은 곳의 그늘: 5cm 칸에 물체를 표시하고 정점마다 바깥쪽 반구를 살핌
  shade() {
    const P = Float32Array.from(this.P), N = Float32Array.from(this.N), E = this.E, I = this.I, n = P.length / 3, A = new Float32Array(n).fill(1), H = 20; if (!this.L) return A;
    let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9;
    for (let i = 0; i < P.length; i += 3) { const x = P[i], y = P[i + 1], z = P[i + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; }
    if (y1 > 1.9) y1 = 1.9; const nx = Math.ceil((x1 - x0) * H) + 1, ny = Math.ceil((y1 - y0) * H) + 1, nz = Math.ceil((z1 - z0) * H) + 1, G = new Uint8Array(nx * ny * nz);
    const mark = (x, y, z) => { const j = (y - y0) * H | 0; if (j < ny) G[(j * nz + ((z - z0) * H | 0)) * nx + ((x - x0) * H | 0)] = 1; };
    for (let t = 0; t < I.length; t += 3) {
      if (E[I[t]]) continue; const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3, ax = P[a], ay = P[a + 1], az = P[a + 2], bx = P[b] - ax, by = P[b + 1] - ay, bz = P[b + 2] - az, cx = P[c] - ax, cy = P[c + 1] - ay, cz = P[c + 2] - az, e = Math.sqrt(Math.max(bx * bx + by * by + bz * bz, cx * cx + cy * cy + cz * cz));
      if (e < .05) { mark(ax + (bx + cx) / 3, ay + (by + cy) / 3, az + (bz + cz) / 3); continue; }
      const m = Math.min(40, Math.ceil(e * 22)); for (let i = 0; i <= m; i++) for (let j = 0; j <= m - i; j++) { const u = i / m, v = j / m; mark(ax + bx * u + cx * v, ay + by * u + cy * v, az + bz * u + cz * v); }
    }
    for (let i = 0; i < n; i++) {
      const j = i * 3, px = P[j], py = P[j + 1], pz = P[j + 2]; if (py > 1.85 || E[i]) continue; const x = N[j], y = N[j + 1], z = N[j + 2];
      let ux, uy, uz; if (y < .9 && y > -.9) { ux = z; uy = 0; uz = -x; } else { ux = 0; uy = -z; uz = y; } const l = 1 / (Math.sqrt(ux * ux + uy * uy + uz * uz) || 1); ux *= l; uy *= l; uz *= l; const vx = y * uz - z * uy, vy = z * ux - x * uz, vz = x * uy - y * ux;
      const ox = px + x * .03 - x0, oy = py + y * .03 - y0, oz = pz + z * .03 - z0; let o = 0;
      for (let d = 0; d < 21; d += 3) { const p = DIRS[d], q = DIRS[d + 1], w = DIRS[d + 2], a = ux * p + vx * q + x * w, b = uy * p + vy * q + y * w, c = uz * p + vz * q + z * w;
        for (let k = 0; k < 3; k++) { const t = RAY_T[k], fx = (ox + a * t) * H, fy = (oy + b * t) * H, fz = (oz + c * t) * H; if (fx < 0 || fy < 0 || fz < 0 || fx >= nx || fy >= ny || fz >= nz) break; if (G[((fy | 0) * nz + (fz | 0)) * nx + (fx | 0)]) { o += RAY_W[k]; break; } } }
      A[i] = (1 - .72 * Math.min(1, o * .1786)) * (py < .12 ? .75 : 1);
    }
    return A;
  }
  // 전구 빛을 정점에 구워, 실시간 조명이 닿지 않는 노점도 밝게 보이게 함
  build() {
    const A = this.shade(), B = new Float32Array(this.P.length); for (let i = 0; i < A.length; i++) if (A[i] < 1) for (let q = 0; q < 3; q++) this.C[i * 3 + q] *= .35 + .65 * A[i];
    if (this.lights.length) for (let j = 0; j < this.P.length; j += 3) if (this.P[j + 1] < .74 && Math.abs(this.P[j]) < .9 && Math.abs(this.P[j + 2]) < .37) for (let q = 0; q < 3; q++) this.C[j + q] *= .3;   // 수레 밑 물건은 그늘 속
    const g = this.plain();
    for (let i = 0; i < this.P.length / 3; i++) {
      const j = i * 3, x = this.P[j], y = this.P[j + 1], z = this.P[j + 2], e = this.E[i];
      if (e) { B[j] = B[j + 1] = B[j + 2] = e; continue; }
      const under = y < .85 && Math.abs(x) < .93 && z > -.44 && z < .46 ? .1 : 1;
      for (const [a, b, c, k, s] of this.lights) { const dx = a - x, dy = b - y, dz = c - z, d = dx * dx + dy * dy + dz * dz, l = Math.sqrt(d) || 1, w = Math.max(0, ((this.N[j] * dx + this.N[j + 1] * dy + this.N[j + 2] * dz) / l + .25) / 1.25) * s / (d + .12) * under; B[j] += k[0] * w; B[j + 1] += k[1] * w; B[j + 2] += k[2] * w; }
      for (let q = 0; q < 3; q++) B[j + q] = B[j + q] / (1 + B[j + q] * .45) * (this.R[j] > .5 ? .8 : .95) * (.25 + .75 * A[i]);   // 실시간·거리 불빛과 겹치므로 절반만
    }
    g.setAttribute('mr', new THREE.Float32BufferAttribute(this.R, 3)); g.setAttribute('bk', new THREE.BufferAttribute(B, 3)); return g;
  }
}

// ── 4. 소품 ──
const mix = (a, b, t) => { t = Math.max(0, Math.min(1, t)); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; };
const tray = (K, x, y, z, w, d, h = .05, k = STEEL) => { K.box(k, x, y, z, w, .008, d); for (const e of [-1, 1]) { K.box(k, x, y, z + e * d / 2, w + .012, h, .008); K.box(k, x + e * w / 2, y, z, .008, h, d); } };
const bowl = (K, x, y, z, R = .085, k = WHITE, n = 14) => K.lathe(k, [[0, .004], [.45, .0], [.5, .1], [.82, .4], [1, .78], [.95, .78], [.76, .42], [.4, .16], [0, .14]], n, x, y, z, 0, 0, 0, R);
const bowls = (K, x, y, z, n, R = .09, k = WHITE) => { for (let i = 0; i < n; i++) K.lathe(k, i === n - 1 ? [[.5, 0], [.82, .4], [1, .78], [.95, .78], [.76, .42], [0, .16]] : [[.6, .1], [.84, .42], [1, .78], [.93, .78]], 14, x + (K.r() - .5) * .006, y + i * R * .32, z + (K.r() - .5) * .006, 0, 0, 0, R); };
const bottle = (K, x, y, z, k, label = -1, s = 1, cap = '#e8e4da') => { K.lathe(k, [[0, 0], [.034, 0], [.038, .012], [.038, .13], [.03, .165], [.015, .19], [.014, .21]], 10, x, y, z, 0, 0, 0, s); K.cyl(m(cap, 0, .4), x, y + .205 * s, z, .016 * s, .017 * s, .022 * s, 8); if (label >= 0 && K.L) K.cyl(m('#ffffff', 0, .5, { uv: LABEL(label) }), x, y + .045 * s, z, .0392 * s, .0392 * s, .065 * s, 10, true, 0, K.r() * 6); };
const squeeze = (K, x, y, z, c) => { K.lathe(m(c, 0, .35), [[0, 0], [.027, 0], [.03, .01], [.03, .11], [.022, .13], [.012, .135], [.004, .185], [0, .186]], 9, x, y, z); };
const sauces = (K, x, y, z) => { if (!K.L) return; squeeze(K, x, y, z, '#c4181a'); squeeze(K, x + .075, y, z + .01, '#e2a20e'); squeeze(K, x + .15, y, z - .01, '#2c6f2a'); bottle(K, x + .03, y, z + .08, m('#4a1d08', 0, .12), 2, 1, '#c4181a'); bottle(K, x + .12, y, z + .085, m('#1d0c06', 0, .12), 3, .95, '#e2a20e'); };
const jars = (K, x, y, z) => { if (!K.L) return; tray(K, x, y, z, .21, .21, .035); ['#a3200e', '#e9e4d8', '#c98a34', '#5c7f2a'].forEach((c, i) => { const a = x + (i % 2 ? .05 : -.05), b = z + (i > 1 ? .05 : -.05); K.cyl(m('#cfd6d6', 0, .12), a, y + .01, b, .04, .036, .065, 10); K.disc(m(c, 0, .8, { v: .3 }), a, y + .0765, b, .034, 10); K.rod(STEEL, [a, y + .07, b], [a + .03, y + .16, b + .02], .003, 4); }); };
const tissue = (K, x, y, z, ry = 0) => { if (!K.L) return; K.in(x, y, z, 0, ry); K.rbox(m('#e889a8', 0, .4), 0, 0, 0, .19, .085, .11, .018); K.box(m('#b85a7c', 0, .5), 0, .084, 0, .1, .003, .03); K.surf((u, v) => [(u - .5) * .09, .085 + (1 - v) * .06, Math.sin(u * 7 + v * 2) * .014], 4, 2, m('#ffffff', 0, .95), m('#ffffff', 0, .95)); K.out(); };
const gas = (K, x, y, z, k = T2) => { K.lathe(k, [[0, .0], [.14, 0], [.14, .03], [.15, .05], [.155, .1], [.155, .4], [.13, .48], [.05, .53], [0, .535]], 16, x, y, z); K.cyl(k, x, y + .5, z, .09, .09, .1, 12, true); if (K.L) { K.tor(k, x, y + .6, z, .09, .008, 14); K.cyl(m('#b58a34', .9, .35), x, y + .53, z, .015, .02, .07, 7); K.sph(m('#1a1a1a', 0, .5), x, y + .61, z, .025, .01, .025, 8); K.tube(m('#c65a1a', 0, .6), [[x, y + .57, z], [x - .1, y + .62, z], [x - .2, y + .4, z], [x - .16, y + .1, z + .05], [x - .3, y + .3, z + .06]], .008); } };
const bucket = (K, x, y, z, k = T2, s = 1, fill) => { K.lathe(k, [[0, .01], [.11, 0], [.145, .24], [.155, .245], [.155, .262], [.14, .262], [.105, .02], [0, .02]], 16, x, y, z, 0, 0, 0, s); if (K.L === 2) K.tor(STEEL2, x, y + .24 * s, z, .15 * s, .004, 18, .25); if (fill) K.disc(fill, x, y + .2 * s, z, .132 * s, 14); };
const cooler = (K, x, y, z, ry = 0) => { K.in(x, y, z, 0, ry); K.rbox(T2, 0, 0, 0, .56, .3, .36, .03); K.rbox(WHITE, 0, .302, 0, .58, .07, .38, .025); if (K.L) for (const e of [-1, 1]) K.rbox(WHITE, e * .295, .18, 0, .03, .04, .16, .012); K.out(); };
const crate = (K, x, y, z, k = T2) => { for (const e of [-1, 1]) for (let i = 0; i < 3; i++) { K.box(k, x, y + .01 + i * .085, z + e * .17, .46, .06, .012); K.box(k, x + e * .23, y + .01 + i * .085, z, .012, .06, .34); } for (const a of [-1, 1]) for (const b of [-1, 1]) K.box(k, x + a * .225, y, z + b * .165, .02, .26, .02); K.box(k, x, y, z, .45, .01, .33); };
const leaves = (K, x, y, z, n, s = .07, k = LEAF) => { if (!K.L) return; for (let i = 0; i < n; i++) { K.in(x + (K.r() - .5) * s, y, z + (K.r() - .5) * s, -.5 + K.r() * .9, K.r() * TAU, 0); K.surf((u, v) => [(u - .5) * s * Math.sin(PI * Math.min(.97, v + .08)) * .8, Math.sin(v * 2.2) * s * .35 + Math.abs(u - .5) * s * .3, v * s * 1.3], 2, K.L === 2 ? 3 : 2, k, k); K.out(); } };
const orange = (K, x, y, z, R = .042, c = '#f28410') => { K.sph(m(c, 0, .48, { v: .07 }), x, y, z, R, R * .93, R, 9, K.r(), K.r() * 6); if (K.L === 2) K.sph(m('#4c6a1e', 0, .8), x + R * .1, y + R * .9, z, R * .16, R * .06, R * .16, 5); };
const pile = (K, x, y, z, nx, nz, R, f) => { for (let l = 0; nx - l > 0 && nz - l > 0 && l < 4; l++) for (let i = 0; i < nx - l; i++) for (let j = 0; j < nz - l; j++) f(x + (i - (nx - l - 1) / 2) * R * 2.02, y + R + l * R * 1.45, z + (j - (nz - l - 1) / 2) * R * 2.02, l); };
const mango = (K, x, y, z, ry = 0, rz = 0, s = 1) => { const a = col('#f5b81c'), b = col('#e8871a'), c = col('#8fa030'); K.part('mango', q => { const g = new THREE.SphereGeometry(1, q.seg(12), q.seg(9)), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const X = p.getX(i); p.setXYZ(i, X * .082, p.getY(i) * .04 * (1 + X * .22) + X * X * .012, p.getZ(i) * .046 * (1 + X * .15)); } g.computeVertexNormals(); q.add(g, m([1, 1, 1])); }, m('#fff', 0, .38, { cf: X => X > .03 ? mix(a, b, (X - .03) * 20) : mix(a, c, (-X - .045) * 24), v: .05 }), x, y, z, 0, ry, rz, s); };
const durian = (K, x, y, z, s = 1) => { K.part('durian', q => {
  const n = q.L === 2 ? 120 : q.L ? 60 : 0, a = col('#8a8a34'), b = col('#b5a552'); q.add(memo('dub' + q.L, () => new THREE.SphereGeometry(1, q.seg(12), q.seg(9))), m('#5d5f22', 0, .8), 0, 0, 0, 0, 0, 0, .125, .16, .12); if (!n) return;
  const g = new THREE.BufferGeometry(), P = [], C = [];
  for (let i = 0; i < n; i++) { const Y = 1 - 2 * (i + .5) / n, R = Math.sqrt(1 - Y * Y), t = i * 2.39996, d = new THREE.Vector3(Math.cos(t) * R, Y, Math.sin(t) * R), u = new THREE.Vector3(0, 1, .01).cross(d).normalize(), w = d.clone().cross(u), h = n > 100 ? .115 : .16;
    const at = (o, k) => [(d.x * k + (u.x * o[0] + w.x * o[1]) * h * 1.25) * .125, (d.y * k + (u.y * o[0] + w.y * o[1]) * h * 1.25) * .16, (d.z * k + (u.z * o[0] + w.z * o[1]) * h * 1.25) * .12], c = [[1, 0], [0, 1], [-1, 0], [0, -1]];
    for (let j = 0; j < 4; j++) { P.push(...at(c[j], .98), ...at(c[(j + 1) % 4], .98), ...at([0, 0], 1.22)); C.push(...a, ...a, ...b); } }
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.computeVertexNormals(); q.add(g, m([1, 1, 1])); q.rod(m('#6b5a2c'), [0, .15, 0], [.012, .23, .01], .013, 6);
}, m([1, 1, 1], 0, .72, { v: .12 }), x, y, z, K.r() * .8 - .4, K.r() * 6, 1.1 + K.r() * .9, s); };
const pineapple = (K, x, y, z, rx = 0, ry = 0, rz = 0, s = 1) => { K.part('pine', q => {
  const g = new THREE.SphereGeometry(1, q.seg(18), q.seg(14)), p = g.attributes.position, C = [], a = col('#b8791a'), b = col('#5e4a14');
  for (let i = 0; i < p.count; i++) { const X = p.getX(i), Y = p.getY(i), Z = p.getZ(i), t = Math.atan2(Z, X), k = Math.cos(t * 4 + Y * 9) * Math.cos(t * 4 - Y * 9), w = 1 + k * .05; p.setXYZ(i, X * .062 * w, Y * .1, Z * .062 * w); C.push(...mix(b, a, .5 + k * .7)); }
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.computeVertexNormals(); q.add(g, m([1, 1, 1]));
  for (let i = 0, n = q.L === 2 ? 14 : 7; i < n; i++) { const t = i * 2.4, o = i / n; q.in(Math.cos(t) * .012, .09, Math.sin(t) * .012, 0, -t, 0); q.surf((u, v) => [v * (.075 - o * .05) + v * v * .02, v * (.07 + o * .07) - v * v * .02 * (1 - o), (u - .5) * .022 * (1 - v)], 1, 3, m('#4f7a3a', 0, .6), m('#6d8f55', 0, .6)); q.out(); }
}, m([1, 1, 1], 0, .62, { v: .1 }), x, y, z, rx, ry, rz, s); };
const melon = (K, x, y, z, R = .13) => { const a = col('#1f4a1a'), b = col('#7fa544'); K.add(memo('mel' + K.L, () => new THREE.SphereGeometry(1, K.L === 2 ? 28 : 14, K.seg(12))), m('#fff', 0, .32, { cf: (X, Y, Z) => mix(b, a, .5 + .9 * Math.sin(Math.atan2(Z, X) * 7 + Math.sin(Y * 9) * .5)) }), x, y, z, K.r(), K.r() * 6, 1.2, R, R * 1.12, R); };
const melonCut = (K, x, y, z, R, rx, ry) => { K.in(x, y, z, rx, ry); K.add(memo('half' + K.L, () => new THREE.SphereGeometry(1, K.seg(18), K.seg(8), 0, TAU, PI / 2, PI / 2)), m('#2d5c22', 0, .35), 0, 0, 0, 0, 0, 0, R); const g = memo('cut' + K.L, () => { const q = new THREE.RingGeometry(.001, 1, K.seg(18), 8).rotateX(-PI / 2); return q; }), a = col('#d8232a'), b = col('#f0dcc0'), c = col('#4d8030'); K.add(g, m('#fff', 0, .22, { cf: (X, Y, Z) => { const d = Math.hypot(X, Z); return d > .97 ? c : d > .86 ? b : a; } }), 0, .001, 0, 0, 0, 0, R); if (K.L === 2) for (let i = 0; i < 16; i++) K.sph(BLACK, Math.cos(i * 2.4) * R * (.35 + i % 3 * .15), .003, Math.sin(i * 2.4) * R * (.35 + i % 3 * .15), .005, .003, .003, 5); K.out(); };
const dragon = (K, x, y, z, s = 1) => { K.in(x, y, z, .3, K.r() * 6, 1.3, s); K.sph(m('#d42a6a', 0, .45, { v: .1 }), 0, 0, 0, .05, .065, .05, 10); if (K.L === 2) for (let i = 0; i < 12; i++) { const Y = -.7 + (i / 12) * 1.6, R = Math.sqrt(Math.max(.05, 1 - Y * Y)), t = i * 2.4; K.cyl(m('#8fb040', 0, .6), Math.cos(t) * R * .054, Y * .06, Math.sin(t) * R * .054, .001, .011, .035, 4, true, 0, -t, -.5); } K.out(); };
const prawn = (K, x, y, z, ry, s = 1, c = '#e07a4a') => { K.part('prawn', q => {
  const f = (u, v) => { const t = u * 2.5, R = .05, w = (.013 * Math.pow(Math.max(0, 1 - u), .55) + .003) * (1 + .1 * Math.sin(u * 44)), a = v * TAU, k = R + Math.cos(a) * w * 1.15; return [Math.cos(t) * k, Math.sin(a) * w, Math.sin(t) * k]; };
  q.surf((u, v) => f(u, 1 - v), q.L === 2 ? 14 : 7, q.L === 2 ? 7 : 5, m('#fff')); if (!q.L) return;
  for (const e of [-1, 1]) { q.surf((u, v) => [-.04 - v * .022, e * v * .008, .03 - v * .012 + (u - .5) * .018 * v], 1, 1, m('#e8542a'), m('#e8542a')); q.rod(m('#d8683a'), [.05, .004 * e, 0], [.068, .02 * e, -.07], .0012, 3); q.sph(BLACK, .052, .01 * e, .001, .0024, .0024, .0024, 5); }
  if (q.L === 2) for (let i = 0; i < 6; i++) q.rod(m('#e8a070'), [.04 - i * .008, 0, .018 + i * .006], [.022 - i * .008, -.004, .006 + i * .004], .0015, 3);
}, m(c, 0, .3, { v: .12 }), x, y, z, 0, ry, 0, s); };
const crab = (K, x, y, z, ry, c = '#c4481a') => { const k = m(c, 0, .35, { v: .15 }); K.in(x, y, z, -.12, ry); K.sph(k, 0, .022, 0, .075, .024, .05, 12); if (K.L) for (const e of [-1, 1]) { for (let i = 0; i < 4; i++) { const b = -.02 + i * .018; K.rod(k, [e * .06, .02, b], [e * .11, .045, b * 1.8], .006, 4); K.rod(k, [e * .11, .045, b * 1.8], [e * .145, .002, b * 2.4], .004, 4); } K.rod(k, [e * .055, .02, -.03], [e * .1, .03, -.075], .01, 5); K.sph(k, e * .085, .03, -.1, .018, .015, .034, 7, 0, e * .5); for (const o of [-.008, .012]) K.cyl(k, e * .07 + o, .022, -.135, .001, .007, .035, 5, true, -PI / 2, e * .4); K.sph(BLACK, e * .018, .034, -.047, .004, .006, .004, 5); } K.out(); };
const fish = (K, x, y, z, ry, s = 1, top = '#54636b') => { const a = col(top), b = col('#d5d8d4'); K.part('fish', q => {
  const g = new THREE.SphereGeometry(1, q.seg(12), q.seg(10)).rotateZ(PI / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const X = p.getX(i), t = X > 0 ? 1 - X * .2 : 1 + X * .45; p.setXYZ(i, X * .15, p.getY(i) * .032 * t, p.getZ(i) * .052 * t); } g.computeVertexNormals(); q.add(g, m('#fff'));
  const F = m('#8d8f86'); q.surf((u, v) => [-.14 - v * .055 - Math.abs(u - .5) * v * .04, .004, (u - .5) * (.03 + v * .1)], 2, 2, F, F); if (q.L) { q.surf((u, v) => [-.05 + u * .11, .004, -.045 - v * .03 * Math.sin(u * 2.6)], 3, 1, F, F); q.sph(BLACK, .112, .021, -.012, .008, .005, .008, 7); q.surf((u, v) => [.045 - v * .035, .034 - v * .006, -.005 + (u - .5) * .03 * (v + .3)], 1, 1, F, F); }
}, m('#fff', .25, .28, { cf: (X, Y, Z) => mix(b, a, .5 - Z * 26), v: .06 }), x, y, z, 0, ry, 0, s); };
const squid = (K, x, y, z, ry, c = '#e8d8cc') => { const k = m(c, 0, .35, { v: .14 }); K.in(x, y, z, 0, ry); K.add(memo('sq' + K.L, () => new THREE.CylinderGeometry(.55, 1, 1, K.seg(9), 2).rotateX(-PI / 2)), k, 0, .014, -.04, 0, 0, 0, .032, .014, .12); K.surf((u, v) => [(u - .5) * .1 * Math.sin(v * PI * .9 + .1), .016, -.115 + v * .05], 4, 2, k, k); if (K.L) { K.sph(k, 0, .014, .035, .02, .013, .022, 7); for (let i = 0; i < 6; i++) K.tube(k, [[(i - 2.5) * .006, .012, .05], [(i - 2.5) * .014, .012, .085], [(i - 2.5) * .017 + Math.sin(i * 3) * .01, .006, .125]], .0042, 4, 3); } K.out(); };
const duck = (K, x, y, z, ry, c = '#8a3210') => { // 갈고리에 걸린 구운 오리
  const k = m(c, 0, .22, { v: .22 }); K.in(x, y, z, 0, ry); K.rod(STEEL2, [0, .02, 0], [0, -.05, 0], .003, 4); K.lathe(k, [[0, -.46], [.03, -.455], [.066, -.41], [.082, -.34], [.076, -.26], [.055, -.19], [.03, -.14], [.02, -.09], [.018, -.05]], 12);
  if (K.L) { K.tube(k, [[0, -.09, 0], [.0, -.045, .0], [.024, -.02, .0], [.045, -.045, 0]], .016, 6); K.sph(k, .05, -.06, 0, .021, .026, .018, 7); K.cyl(m('#a86a1c', 0, .4), .062, -.105, 0, .009, .002, .035, 5, false, 0, 0, .3); for (const e of [-1, 1]) { K.sph(k, 0, -.26, e * .076, .035, .068, .017, 7, e * .22); K.sph(k, -.01, -.425, e * .045, .026, .055, .024, 7, e * .5); K.rod(m('#a05a20', 0, .4), [-.01, -.45, e * .065], [-.01, -.52, e * .08], .006, 4); } } K.out(); };
const wokGeo = [[0, -.1], [.11, -.092], [.19, -.06], [.25, -.012], [.28, .03], [.288, .034], [.284, .038], [.27, .032], [.24, -.008], [.18, -.05], [.1, -.08], [0, -.088]];
const wok = (K, x, y, z, s = 1) => { K.lathe(m('#2a2826', .7, .4, { v: .15 }), wokGeo, 24, x, y, z, 0, 0, 0, s); if (K.L) for (const e of [-1, 1]) K.tor(IRON, x + e * .295 * s, y + .035 * s, z, .035 * s, .007, 12, PI / 2); };
const burner = (K, x, y, z) => { K.cyl(IRON, x, y, z, .17, .2, .13, 14, true); if (K.L) { K.tor(IRON, x, y + .13, z, .175, .012, 16); K.disc(m('#ff7a1c', 0, 1, { e: 1.4 }), x, y + .05, z, .13, 12); } };
const pot = (K, x, y, z, R = .22, h = .3, broth = '#7a4a1e') => { K.lathe(m('#c0c6ca', .84, .22, { v: .04 }), [[0, 0], [R * .93, 0], [R, .02], [R, h], [R * 1.05, h + .006], [R * 1.05, h + .016], [R * .96, h + .014], [R * .95, h - .06]], 24, x, y, z); K.disc(m(broth, 0, .12, { v: .12 }), x, y + h - .05, z, R * .96, 18); if (K.L) for (const e of [-1, 1]) K.tor(STEEL2, x + e * R, y + h * .75, z, .045, .008, 12, 0, PI / 2); };
const noodles = (K, x, y, z, c = '#e8c25a', s = 1) => { if (!K.L) return K.sph(m(c), x, y + .02, z, .05, .03, .05); K.sph(m(c, 0, .5, { v: .2 }), x, y + .012 * s, z, .043 * s, .02 * s, .043 * s, 8); for (let i = 0; i < (K.L === 2 ? 8 : 3); i++) K.tor(m(c, 0, .5, { v: .2 }), x + (K.r() - .5) * .024 * s, y + (.014 + i * .003) * s, z + (K.r() - .5) * .024 * s, (.022 + K.r() * .02) * s, .0034, 11, PI / 2 + (K.r() - .5) * .7, K.r() * 3); };
const steamer = (K, x, y, z, R, lid, food = 'bun') => { K.cyl(BAMBOO, x, y, z, R, R, .075, 20, true); if (K.L) { for (const o of [.012, .062]) K.tor(m('#8c6228', 0, .7), x, y + o, z, R + .001, .006, 20); } if (!lid) { K.disc(m('#d8b880', 0, .8, { v: .1 }), x, y + .045, z, R * .98); if (K.L) { K.cyl(BAMBOO, x, y, z, R * -.96, -R * .96, .075, 18, true); for (let i = 0; i < 7; i++) { const a = i * TAU / 6, d = i < 6 ? R * .62 : 0; if (food === 'bun') { K.sph(m('#f6efe2', 0, .7, { v: .03 }), x + Math.cos(a) * d, y + .062, z + Math.sin(a) * d, R * .29, R * .22, R * .29, 10); if (K.L === 2) K.sph(m('#c4382a', 0, .7), x + Math.cos(a) * d, y + .062 + R * .215, z + Math.sin(a) * d, .007, .003, .007, 5); } else { K.cyl(m(i % 2 ? '#e8c440' : '#efd9b8', 0, .45, { v: .12 }), x + Math.cos(a) * d, y + .046, z + Math.sin(a) * d, R * .2, R * .23, .038, 9); K.sph(m('#c8643a', 0, .5, { v: .2 }), x + Math.cos(a) * d, y + .086, z + Math.sin(a) * d, R * .16, .01, R * .16, 7); } } } } else { K.lathe(BAMBOO, [[R * 1.02, 0], [R * 1.02, .03], [R * .8, .06], [R * .4, .078], [0, .082]], 18, x, y + .075, z); if (K.L) K.tor(m('#8c6228'), x, y + .16, z, .025, .006, 10, 0); } };
const skewer = (K, x, y, z, type, ry = 0) => { K.in(x, y, z, 0, ry); K.rod(STICK, [0, .004, -.17], [0, .004, .13], .0028, 4);
  if (type === 0) for (let i = 0; i < 4; i++) K.sph(m('#c98a4a', 0, .32, { v: .25 }), 0, .006, -.03 + i * .043, .021, .021, .021, 8);
  if (type === 1) for (let i = 0; i < 4; i++) K.rbox(m(i % 2 ? '#7a3512' : '#94481a', 0, .3, { v: .35 }), (K.r() - .5) * .006, -.008, -.03 + i * .04, .036, .02, .038, .009, 0, K.r() * .5);
  if (type === 2) for (let i = 0; i < 4; i++) K.sph(m('#b4401c', 0, .25, { v: .2 }), 0, .005, -.04 + i * .052, .016, .016, .026, 8);
  if (type === 3) { K.sph(m('#d8b088', 0, .35, { v: .3 }), 0, .003, .03, .036, .009, .075, 8); for (let i = 0; i < 3; i++) K.rod(m('#8a4a22'), [-.03, .012, -.005 + i * .03], [.03, .012, -.005 + i * .03], .0025, 3); } K.out(); };
const ice = (K, x, y, z, w, d, n, slope = 0) => { const q = K.r, k = m('#a9bcc4', 0, .16, { v: .1 }); K.surf((u, v) => [x + (u - .5) * w, y + (1 - v) * slope + (hash(Math.round(u * 20), Math.round(v * 9), 3) - .5) * .02, z + (.5 - v) * d], K.L === 2 ? 20 : 8, K.L === 2 ? 9 : 4, k); if (K.L === 2) for (let i = 0; i < n; i++) { const v = q(); K.box(k, x + (q() - .5) * w * .96, y - .004 + (1 - v) * slope, z + (.5 - v) * d * .94, .024, .018, .024, q() * 3, q() * 3, 0); } };
const board = (K, x, y, z, h = .5, rx = 0, ry = 0) => { K.in(x, y, z, rx, ry); const w = h * MW / MH; K.rbox(m('#6b4a2a', 0, .6), 0, 0, 0, w + .03, h + .03, .014, .005); K.add(memo('pl', () => new THREE.PlaneGeometry(1, 1)), m('#fff', 0, .5, { uv: MEN, f: 4 }), 0, .015 + h / 2, -.009, 0, PI, 0, w, h, 1); K.out(); };
const banner = (K, x, y, z, w, e = 0) => K.add(memo('pl', () => new THREE.PlaneGeometry(1, 1)), m('#fff', 0, .5, { uv: BAN, f: 3, e }), x, y, z, 0, PI, 0, w, w * BH / BW, 1);
const bagHang = (K, x, y, z, c = '#f2f0ea') => { if (K.L) K.lathe(m(c, 0, .3, { v: .06 }), [[0, -.2], [.05, -.19], [.062, -.14], [.05, -.07], [.012, -.02], [.02, 0]], 8, x, y, z, 0, 1, 0); };
const ladle = (K, x, y, z, a = .4) => { if (K.L) { K.rod(STEEL, [x, y, z], [x + a * .4, y + .3, z + .05], .005, 5); K.sph(STEEL, x, y, z, .035, .02, .035, 8); } };
const glassCase = (K, x, y, z, w, h, d, shelf) => { // 스테인리스 틀 + 유리
  for (const a of [-1, 1]) for (const b of [-1, 1]) K.box(STEEL, x + a * w / 2, y, z + b * d / 2, .018, h, .018); for (const o of [0, h]) for (const b of [-1, 1]) { K.box(STEEL, x, y + o - .009, z + b * d / 2, w + .018, .018, .018); K.box(STEEL, x + b * w / 2, y + o - .009, z, .018, .018, d); } K.box(STEEL, x, y + h, z, w + .03, .012, d + .03);
  if (shelf) K.box(m('#c8d6d6', .2, .1), x, y + shelf, z, w, .006, d * .9); K.rod(m('#fff1d0', 0, 1, { e: 2.6 }), [x - w * .42, y + h - .03, z - d * .32], [x + w * .42, y + h - .03, z - d * .32], .009, 6); K.light(x - w * .2, y + h - .05, z - d * .2, '#ffe2b0', .16); K.light(x + w * .2, y + h - .05, z - d * .2, '#ffe2b0', .16);
  K.glass?.box(m('#dff0ee', 0, .04), x, y + .01, z, w, h - .02, d);
};

// ── 5. 수레 ──
const TOP = .9;
function cart(K, steel) {
  const q = K.r, side = steel ? STEEL : PAINT, L = K.L;
  K.rbox(STEEL, 0, TOP - .045, 0, 1.96, .045, .98, .02); K.rbox(side, 0, .3, -.425, 1.84, .555, .025, .01);
  for (const e of [-1, 1]) K.rbox(side, e * .915, .3, 0, .025, .555, .84, .01);
  K.box(STEEL2, 0, .3, 0, 1.82, .02, .84); banner(K, .345, .565, -.4395, 1.1);
  if (!L) return;
  K.rbox(STEEL, 0, .79, -.44, 1.86, .028, .014, .006); K.rbox(STEEL, 0, .325, -.44, 1.86, .028, .014, .006);
  for (const e of [-1, 1]) { K.rbox(STEEL, e * .925, .26, -.43, .04, .6, .04, .012); K.rbox(STEEL, e * .925, .26, .42, .035, .6, .035, .012); }
  if (L === 2) for (let i = 0; i < 9; i++) for (const y of [.804, .339]) K.sph(STEEL2, -.8 + i * .2, y, -.448, .007, .007, .004, 5);
  // 살 있는 바퀴와 받침다리
  for (const z of [-.475, .47]) { K.in(-.52, .3, z); K.tor(RUBBER, 0, 0, 0, .28, .02, 28, 0); K.tor(STEEL2, 0, 0, 0, .254, .008, 24, 0); K.cyl(STEEL2, 0, -.03, 0, .024, .024, .06, 8, false, PI / 2); if (L === 2) for (let i = 0; i < 14; i++) { const a = i * TAU / 14; K.rod(STEEL2, [Math.cos(a + .4) * .02, Math.sin(a + .4) * .02, 0], [Math.cos(a) * .25, Math.sin(a) * .25, 0], .0022, 3); } K.out(); K.rod(IRON, [.72, 0, z * .8], [.72, .3, z * .8], .018); }
  K.tube(STEEL, [[.93, .78, -.3], [1.1, .8, -.3], [1.14, .8, -.24], [1.14, .8, .24], [1.1, .8, .3], [.93, .78, .3]], .014, 7, 4);
  // 뒤쪽 선반 물건
  gas(K, .6, .32, .16); bucket(K, .22, .32, .2); crate(K, -.55, .32, .2, m('#2e6fae', 0, .5)); K.rod(IRON, [-.9, 1.0, .485], [.9, 1.0, .485], .004, 4); for (let i = 0; i < 3; i++) bagHang(K, -.3 + i * .14, .84, .5, pick(q, ['#f2f0ea', '#e86a8a', '#d8e8ea']));
  // 걸어 둔 행주
  K.surf((u, v) => [-.88 + u * .18, .82 - v * .22, -.452 - Math.sin(u * 9) * .008 * v], L === 2 ? 8 : 3, 3, m('#c8b8a0', 0, .95, { v: .06 }), m('#a89880', 0, .95));
}
const lump = (K, list) => { for (const [c, x, y, z, w, h, d] of list) K.box(m(c), x, y, z, w, h, d); };

// ── 6. 종류별 상판 ──
const FOOD = [
  K => { // 0 국수
    const V = K.V, MEAT = ['#a8431c', '#c07a2a', '#7d2a12'][V];
    glassCase(K, -.55, TOP, -.18, .8, .52, .42, .2);
    if (!K.L) return lump(K, [['#e8c25a', -.55, TOP, -.18, .7, .12, .3], ['#8a3210', -.55, TOP + .28, -.18, .6, .16, .1], ['#bfc2c2', .25, TOP, 0, .42, .32, .42]]);
    for (let i = 0; i < 12; i++) noodles(K, -.85 + i % 6 * .12, TOP + .015, -.3 + Math.floor(i / 6) * .13, (i % 6 < 3) === (V < 1) ? '#e8bd4c' : V > 1 && i > 7 ? '#d8b0a0' : '#ece4d0', 1.15);
    for (let i = 0; i < 4; i++) { K.rbox(m(MEAT, 0, .3, { v: .25 }), -.84 + i * .1, TOP + .207, -.2, .07, .045, .22, .018); if (K.L === 2) K.rbox(m('#e0b48c', 0, .4), -.84 + i * .1, TOP + .206, -.313, .064, .04, .006, .003); }
    bowl(K, -.38, TOP + .207, -.2, .08, STEEL); leaves(K, -.38, TOP + .25, -.2, 9, .07); for (let i = 0; i < 9; i++) K.sph(m('#d8cdbd', 0, .4, { v: .1 }), -.25 + i % 3 * .037, TOP + .225 + (i > 7 ? .03 : 0), -.26 + Math.floor(i / 3) * .037, .019, .019, .019, 7);
    pot(K, .22, TOP, .02, .22, .34, ['#7a4a1e', '#c89a4e', '#4e2210'][V]); K.box(STEEL, .22, TOP + .22, .02, .42, .13, .006); K.emit(0, .22, TOP + .36, .02, 1); ladle(K, .3, TOP + .33, -.06, .5);
    for (const z of [-.09, .11]) { K.cyl(STEEL2, .13, TOP + .28, z, .06, .045, .08, 10, true); K.rod(m('#a87840', 0, .7), [.13, TOP + .34, z - .03], [.0, TOP + .5, z - .28], .009, 6); }
    bowls(K, .6, TOP, .2, 9 - V * 2); bowls(K, .8, TOP, .2, 4 + V * 3, .085, m(['#d86a4a', '#5f9a8a', '#d8b85a'][V], 0, .35)); bowl(K, .6, TOP, -.05, .095); noodles(K, .6, TOP + .042, -.05, '#e8bd4c', 1.2); leaves(K, .6, TOP + .075, -.05, 4, .035); sauces(K, .56, TOP, -.38); jars(K, .83, TOP, -.1);
    if (K.L === 2) { K.cyl(m('#b8342a', 0, .5), .86, TOP, -.34, .04, .035, .1, 10); for (let i = 0; i < 9; i++) K.rod(STICK, [.86 + (K.r() - .5) * .04, TOP + .05, -.34 + (K.r() - .5) * .04], [.86 + (K.r() - .5) * .08, TOP + .23, -.34 + (K.r() - .5) * .08], .003, 4); }
  },
  K => { // 1 숯불구이
    const q = K.r; K.light(-.35, TOP + .2, -.1, '#ff5a18', .22); K.light(.1, TOP + .2, -.1, '#ff5a18', .22);
    tray(K, -.2, TOP + .04, -.12, 1.3, .36, .13, m('#3a3532', .7, .6, { v: .2 })); K.box(m('#ff4a10', 0, 1, { e: .5 }), -.2, TOP + .06, -.12, 1.26, .015, .33);
    if (!K.L) return lump(K, [['#8f3a14', -.2, TOP + .16, -.12, 1.2, .03, .24], ['#d9a25a', .7, TOP, -.1, .3, .08, .5]]);
    for (let i = 0; i < (K.L === 2 ? 150 : 50); i++) { const hot = q(); K.sph(hot < .5 ? m([1, .1 + hot * .5, .02 + hot * .06], 0, 1, { e: .7 + hot * 2.4 }) : m(hot < .8 ? '#26211f' : '#8a837c', 0, .95, { v: .2 }), -.82 + q() * 1.24, TOP + .085 + q() * .02, -.27 + q() * .3, .018 + q() * .016, .016, .018 + q() * .012, 5, q() * 3, q() * 3); }
    for (let i = 0; i < (K.L === 2 ? 22 : 10); i++) K.rod(STEEL2, [-.84 + i * (K.L === 2 ? .061 : .134), TOP + .168, -.3], [-.84 + i * (K.L === 2 ? .061 : .134), TOP + .168, .06], .003, 4);
    const V = K.V, ord = [[3, 1, 0, 2], [1, 2, 1, 0], [0, 1, 1, 3]][V]; if (V === 2) for (let i = 0; i < 3; i++) fish(K, -.72 + i * .13, TOP + .2, -.12, PI / 2 + (q() - .5) * .1, 1.05, i % 2 ? '#8a6a4a' : '#a58a62');
    for (let i = V === 2 ? 6 : 0; i < 17; i++) skewer(K, -.8 + i * .072, TOP + .188, -.12, ord[i < 5 ? 0 : i < 10 ? 1 : i < 14 ? 2 : 3], (q() - .5) * .12); K.emit(2, -.5, TOP + .25, -.1, 1.1); K.emit(2, .1, TOP + .25, -.1, 1);
    for (const e of [-.78, .38]) K.rod(IRON, [e, TOP, -.12], [e, TOP + .05, -.12], .02);
    tray(K, .7, TOP, -.18, .4, .46); for (let i = 0; i < 9; i++) skewer(K, .55 + i % 5 * .075, TOP + .03 + (i > 4 ? .035 : 0), -.17, [1, 0, 2][i % 3], (q() - .5) * .2); tray(K, -.45, TOP, .3, .8, .22); for (let i = 0; i < 10; i++) skewer(K, -.78 + i * .073, TOP + .03, .3, i % 4, 0);
    sauces(K, .1, TOP, .25); bowls(K, .45, TOP, .3, 4, .08, m('#e8d9a8', 0, .4)); leaves(K, .76, TOP, .28, 12, .1); K.rod(m('#7a4a22', 0, .8), [.3, TOP + .02, .38], [.5, TOP + .14, .42], .008);
  },
  K => { // 2 얼음 위 해산물
    const q = K.r, [pd, cd, fd] = [[0, 0, 0], [.42, .4, -1.33], [.02, .02, 0]][K.V]; tray(K, 0, TOP, -.12, 1.86, .62, .09); ice(K, 0, TOP + .07, -.12, 1.8, .56, 110, -.0 + .1);
    if (!K.L) return lump(K, [['#e07a4a', -.6, TOP + .1, -.15, .5, .06, .4], ['#c4481a', .1, TOP + .1, -.15, .5, .06, .4], ['#a8b0b0', .65, TOP + .1, -.15, .4, .06, .4]]);
    const Y = z => TOP + .092 + (z + .4) / .56 * .1;                 // 뒤로 갈수록 높아지는 얼음판
    for (let i = 0; i < (K.L === 2 ? 30 : 18); i++) { const z = -.33 + Math.floor(i / 10) * .15; prawn(K, pd - .84 + i % 10 * .058 + (q() - .5) * .02, Y(z) + .004 + q() * .008, z + (q() - .5) * .035, 2.4 + (q() - .5) * .9, 1.05 + q() * .15, (i < 10) === (K.V < 2) ? '#d86238' : '#8f8f86'); }
    for (let i = 0; i < 6; i++) { const z = -.3 + Math.floor(i / 3) * .21; crab(K, cd - .13 + i % 3 * .215, Y(z), z + (q() - .5) * .04, (q() - .5) * .9, i < 3 * (K.V === 2 ? 2 : 1) ? '#c4481a' : '#46585c'); }
    for (let i = 0; i < 5; i++) fish(K, fd + .62 + i * .062, Y(-.12) + .025, -.12 - i * .008, PI / 2 + .1, 1.12, i % 2 ? '#a0483c' : '#54636b'); for (let i = 0; i < 3; i++) squid(K, fd + .5, Y(-.32 + i * .15) + .01, -.32 + i * .15, 1.3 + (q() - .5) * .5);
    for (let i = 0; i < (K.L === 2 ? 24 : 9); i++) K.sph(m(pick(q, ['#8a7058', '#b8a488', '#5a4a3e']), 0, .45, { v: .25 }), -.14 + q() * .5, Y(.1) + .012, .08 + q() * .07, .024, .014, .02, 7, q(), q() * 6);
    for (let i = 0; i < 9; i++) K.sph(LIME, .86 - i % 3 * .045, Y(.1) + .02, .06 + Math.floor(i / 3) * .045, .023, .02, .02, 7); for (const x of [-.86, -.24, .42]) leaves(K, x, Y(.08), .08, 9, .09);
    // 값 적은 종이
    for (const [x, z] of [[-.56, .13], [.12, .14], [.7, .15]]) { K.rod(STICK, [x, TOP + .1, z], [x, TOP + .3, z], .003, 4); K.rbox(m('#ffe36a', 0, .7), x, TOP + .28, z, .13, .075, .003, .001); K.box(m('#c4161c'), x, TOP + .305, z - .003, .08, .02, .001); }
    sauces(K, .3, TOP, .34); bowls(K, -.3, TOP, .37, 6); bowls(K, -.55, TOP, .37, 8, .085, m('#7fb0c8', 0, .35)); K.emit(0, .8, TOP + .3, .35, .5);
  },
  K => { // 3 과일
    const q = K.r; for (const [y, z, h] of [[TOP, -.3, .05], [TOP + .1, -.03, .15], [TOP + .22, .24, .27]]) { K.box(m('#8d6a42', 0, .8, { v: .12 }), 0, y, z, 1.84, .015, .29); K.box(m('#2f7a4a', 0, .6), 0, y, z - .14, 1.84, .045, .008); }
    if (!K.L) return lump(K, [['#8a8a34', -.55, TOP + .22, .24, .7, .22, .25], ['#1f4a1a', .5, TOP + .22, .24, .7, .2, .25], ['#f28410', -.5, TOP + .1, -.03, .8, .12, .25], ['#f5b81c', .4, TOP + .1, -.03, .8, .1, .25], ['#d42a6a', 0, TOP, -.3, 1.7, .08, .24]]);
    const V = K.V;
    if (V === 1) { for (let i = 0; i < 4; i++) melon(K, -.74 + i * .29, TOP + .36, .27); for (let i = 0; i < 3; i++) durian(K, .44 + i * .2, TOP + .36, .25, .85); }
    else { for (let i = 0; i < 5; i++) durian(K, -.78 + i * .235 - (i > 3 ? .02 : 0), TOP + .36, .25, .95); durian(K, -.42, TOP + .53, .26, .85); if (V) durian(K, -.66, TOP + .53, .24, .8); for (let i = 0; i < 2; i++) melon(K, .42 + i * .27, TOP + .36, .27); } melonCut(K, .82, TOP + .36, .08, .115, -1.0, .2);
    pile(K, -.62, TOP + .115, -.02, 7, 3, .04, (x, y, z) => orange(K, x, y, z, .04, ['#f28410', '#9bb83a', '#e8a81c'][V])); for (let i = 0; i < 14; i++) mango(K, -.2 + Math.floor(i / 2) % 5 * .1 + (i > 9 ? .05 : 0), TOP + .16 + (i > 9 ? .05 : 0), -.08 + i % 2 * .11, PI / 2 + (q() - .5) * .3, .06);
    for (let i = 0; i < 6; i++) pineapple(K, .36 + i * .095, TOP + .175, -.03, -.35 + q() * .2, q() * 6, (q() - .5) * .2, .85);
    pile(K, -.68, TOP + .015, -.3, 5, 3, .038, (x, y, z) => orange(K, x, y, z, .038, ['#c4242a', '#f28410', '#7a1c34'][V])); for (let i = 0; i < 8; i++) dragon(K, -.4 + i % 4 * .11, TOP + .065, -.36 + Math.floor(i / 4) * .11, .95);
    for (let i = 0; i < (K.L === 2 ? 46 : 20); i++) K.sph(m('#6a1a4a', 0, .45, { v: .2 }), .1 + q() * .24, TOP + .04 + q() * .05, -.38 + q() * .17, .024, .023, .024, 7); for (let i = 0; i < 4; i++) { K.rbox(WHITE, .45 + i * .13, TOP + .015, -.3, .115, .02, .17, .006); for (let j = 0; j < 4; j++) K.rbox(m(i % 2 ? '#d8232a' : '#f0b81c', 0, .3, { v: .1 }), .42 + i * .13 + j % 2 * .055, TOP + .03, -.34 + Math.floor(j / 2) * .075, .045, .035, .065, .008); }
    for (let i = 0; i < 3; i++) { const x = -.6 + i * .6; K.rbox(m('#fff4c0', 0, .7), x, TOP + .06, -.452, .13, .085, .004, .001); K.box(m('#c4161c'), x, TOP + .09, -.4555, .08, .025, .001); }
  },
  K => { // 4 주스
    const q = K.r, V = K.V, O = m('#f07a0c', 0, .1, { v: .04 }), R = m(['#a80f28', '#7fae2a', '#a80f28'][V], 0, .1, { v: .04 }), Y = m(['#e8c832', '#c8324a', '#3a1a10'][V], 0, .1), n1 = [6, 4, 8][V]; tray(K, -.3, TOP, -.18, 1.2, .5, .1); ice(K, -.3, TOP + .06, -.18, 1.16, .46, 90, .05);
    if (!K.L) return lump(K, [['#f07a0c', -.6, TOP + .08, -.18, .5, .17, .4], ['#a80f28', -.02, TOP + .08, -.18, .5, .17, .4], ['#f28410', .6, TOP, 0, .5, .2, .5]]);
    for (let i = 0; i < 39; i++) { const c = i % 13, l = Math.floor(i / 13); if (K.L < 2 && l === 2 && c % 2) continue; bottle(K, -.83 + c * .088, TOP + .05 + l * .018, -.36 + l * .14, c < n1 ? O : c < 10 ? R : Y, c < n1 ? 0 : c < 10 && V !== 1 ? 1 : -1, 1.06, c < n1 ? '#e8e4da' : ['#c4181a', '#2f7a3a', '#c4181a'][V]); }
    pile(K, .62, TOP, -.24, 6, 4, .042, (x, y, z) => orange(K, x, y, z)); pile(K, .66, TOP, .22, 5, 3, .046, (x, y, z) => { K.sph(m('#b3202e', 0, .42, { v: .14 }), x, y, z, .046, .044, .046, 9); if (K.L === 2) K.cyl(m('#b3402e'), x, y + .036, z, .014, .008, .02, 6, true); });
    // 손 압착기
    K.in(.18, TOP, .28); K.rbox(STEEL, 0, 0, 0, .22, .03, .2, .01); K.rod(STEEL, [0, 0, .08], [0, .42, .08], .016, 8); K.cyl(STEEL, 0, .14, -.01, .07, .03, .05, 14); K.cyl(STEEL, 0, .24, -.01, .03, .065, .06, 14); K.rod(STEEL, [0, .4, .08], [0, .3, -.01], .012); K.rod(STEEL, [0, .4, .08], [.2, .54, -.08], .01); K.sph(m('#c4181a', 0, .35), .2, .54, -.08, .022); K.out(); for (let i = 0; i < 3; i++) K.lathe(m(i === 1 ? '#a80f28' : '#f07a0c', 0, .12), [[0, 0], [.075, 0], [.08, .02], [.08, .2], [.06, .22], [0, .22]], 14, -.75 + i * .2, TOP, .3); for (let i = 0; i < 2; i++) for (let j = 0; j < 9; j++) K.lathe(m('#e6eceb', 0, .2), [[.03, 0], [.042, .09], [.044, .09]], 10, -.08 + i * .1, TOP + j * .013, .36); for (let i = 0; i < 5; i++) melonCut(K, .36 + i % 2 * .09, TOP + .045, .1 + i * .03, .042, 0, 0);
  },
  K => { // 5 돌에 볶는 밤
    const q = K.r, nut = (x, y, z) => { K.part('nut', p => { const g = new THREE.SphereGeometry(1, p.seg(8), p.seg(6)), a = g.attributes.position; for (let i = 0; i < a.count; i++) { const Y = a.getY(i); a.setXYZ(i, a.getX(i) * .021, (Y > .8 ? Y * 1.25 : Y) * .018, a.getZ(i) * .016); } g.computeVertexNormals(); p.add(g, m('#fff')); }, m('#fff', 0, .22, { cf: (X, Y) => Y < -.011 ? col('#b08a5a') : col('#5a230c'), v: .22 }), x, y, z, q() * 3, q() * 6, q() * 3); };
    K.in(-.4, TOP + .22, -.05, 0, 0, 0, 1.5); wok(K, 0, 0, 0); K.disc(m('#161210', 0, .5, { v: .5 }), 0, -.012, 0, .235, 18); K.out(); K.cyl(m('#a8241c', .3, .45, { v: .1 }), -.4, TOP, -.05, .37, .33, .17, 20, true); K.emit(0, -.4, TOP + .3, -.05, .7);
    if (!K.L) return lump(K, [['#5a230c', -.4, TOP + .2, -.05, .55, .05, .55], ['#5a230c', .55, TOP, -.15, .6, .1, .4], ['#c99b62', .55, TOP, .25, .6, .2, .2]]);
    for (let i = 0; i < (K.L === 2 ? 130 : 45); i++) { const a = q() * TAU, d = Math.sqrt(q()) * .33; K.sph(m('#1d1815', 0, .35, { v: .4 }), -.4 + Math.cos(a) * d, TOP + .212 + q() * .01, -.05 + Math.sin(a) * d, .012, .01, .012, 4, q() * 3); } for (let i = 0; i < (K.L === 2 ? 80 : 40); i++) { const a = q() * TAU, d = Math.sqrt(q()) * .31; nut(-.4 + Math.cos(a) * d, TOP + .222 + (1 - d * 3) * .02, -.05 + Math.sin(a) * d); }
    K.rod(m('#8a5a2c', 0, .7), [-.3, TOP + .24, -.02], [.05, TOP + .62, .32], .012, 7); K.rbox(STEEL2, -.32, TOP + .22, -.04, .12, .01, .1, .004, .5, .6);
    tray(K, .5, TOP, -.2, .74, .44, .06, m('#b08850', 0, .8)); for (let i = 0; i < (K.L === 2 ? 170 : 70); i++) { const x = (q() - .5) * .68, z = (q() - .5) * .38; nut(.5 + x, TOP + .025 + Math.max(0, .085 - Math.hypot(x * .5, z) * .32) * q(), -.2 + z); }
    for (let i = 0; i < 6; i++) { K.in(.18 + i * .125, TOP, .24 + i % 2 * .05, 0, (q() - .5) * .5); K.rbox(m('#fff', 0, .85, { uv: BAG }), 0, 0, 0, .11, .19, .07, .012); if (K.L === 2) for (let j = 0; j < 5; j++) nut(-.035 + j * .017, .19, (q() - .5) * .03); K.out(); } K.in(.86, TOP, .12); K.rbox(STEEL2, 0, 0, 0, .18, .07, .2, .015); K.cyl(STEEL, 0, .07, 0, .09, .05, .03, 14); K.out();
  },
  K => { // 6 볶음 웍
    const q = K.r; burner(K, -.5, TOP, -.05); K.in(-.5, TOP + .22, -.05, .12, .3, 0, 1.12); wok(K, 0, 0, 0); K.disc(m('#b8641c', 0, .3, { v: .35 }), 0, -.03, 0, .2, 16); K.out(); K.light(-.5, TOP + .3, -.35, '#ff8a30', .3); K.emit(1, -.5, TOP + .12, -.05, 1); K.emit(2, -.5, TOP + .35, -.05, 1.1);
    if (!K.L) return lump(K, [['#2a2826', .2, TOP + .06, -.05, .6, .05, .5], ['#e8c25a', .75, TOP, 0, .3, .1, .7]]);
    for (let i = 0; i < 9; i++) noodles(K, -.5 + (q() - .5) * .22, TOP + .19 + q() * .02, -.05 + (q() - .5) * .22, '#c87a2c', 1.3); for (let i = 0; i < 5; i++) prawn(K, -.5 + (q() - .5) * .24, TOP + .235, -.05 + (q() - .5) * .22, q() * 6, .7); leaves(K, -.5, TOP + .24, -.05, 8, .04); K.rod(STEEL, [-.42, TOP + .24, 0], [-.18, TOP + .5, .28], .007); K.rod(m('#7a4a22'), [-.24, TOP + .435, .21], [-.12, TOP + .565, .36], .013);
    // 철판과 굴전
    K.rbox(m('#26231f', .75, .35, { v: .2 }), .22, TOP + .08, -.08, .62, .025, .6, .01); for (const x of [0, .44]) for (const z of [-.3, .14]) K.rod(IRON, [x, TOP, z], [x, TOP + .08, z], .014); K.box(m('#ff8a30', 0, 1, { e: 1 }), .22, TOP + .03, -.08, .5, .01, .02); if (K.V === 1) for (let i = 0; i < 26; i++) noodles(K, .02 + q() * .4, TOP + .108 + q() * .035, -.3 + q() * .42, '#c98a3a', 1.25); else for (const [x, z] of [[.08, -.2], [.36, -.18], [.2, .05]]) { K.surf((u, v) => { const a = u * TAU, R = v * (.115 + .014 * Math.sin(a * 5) + .01 * Math.sin(a * 9)); return [x + Math.cos(a) * R, TOP + .113 + .004 * Math.sin(a * 7 + v * 8), z + Math.sin(a) * R]; }, K.seg(18), 3, m('#dda03a', 0, .32, { v: .28 })); for (let i = 0; i < 6; i++) K.sph(m('#9a9284', 0, .25, { v: .2 }), x + Math.cos(i * 1.7) * .06, TOP + .12, z + Math.sin(i * 1.7) * .055, .018, .009, .013, 7); } K.emit(0, .22, TOP + .15, -.05, .7);
    ['#e6dfc8', '#5b8f2a', '#d8562c', '#e9d9a0', '#a83a20', '#e8bd4c'].forEach((c, i) => { const x = .68 + i % 2 * .16, z = -.33 + Math.floor(i / 2) * .2; tray(K, x, TOP, z, .15, .18, .06); if (i === 1) leaves(K, x, TOP + .02, z, 12, .08); else if (i === 5 || i === 0) noodles(K, x, TOP + .03, z, c, 1.5); else for (let j = 0; j < 16; j++) K.sph(m(c, 0, .5, { v: .25 }), x + (q() - .5) * .11, TOP + .035 + q() * .012, z + (q() - .5) * .14, .016, .011, .013, 5); });
    K.rbox(m('#a8a090', 0, .9), .02, TOP, .34, .34, .02, .2, .006); for (let i = 0; i < 18; i++) K.sph(m(i % 5 ? '#d8a878' : '#e8c8a4', 0, .55), -.12 + i % 6 * .055, TOP + .045, .28 + Math.floor(i / 6) * .055, .021, .027, .021, 8); sauces(K, .3, TOP, .33); bowls(K, -.84, TOP, .3, 10, .09, m('#e8e4da', 0, .35)); board(K, -.84, TOP, -.38, .3, -.15, .3);
  },
  K => { // 7 오리·돼지구이
    const q = K.r; glassCase(K, -.3, TOP, -.14, 1.22, .72, .5); K.rod(STEEL, [-.88, TOP + .62, -.14], [.28, TOP + .62, -.14], .008);
    if (!K.L) return lump(K, [['#8a3210', -.3, TOP + .14, -.14, 1.0, .4, .14], ['#e8c8a4', .62, TOP, -.1, .4, .05, .4]]);
    const nd = [6, 4, 5][K.V], np = [3, 6, 4][K.V]; for (let i = 0; i < nd; i++) duck(K, -.8 + i * .15, TOP + .6, -.14 + (i % 2) * .05, PI / 2 + (q() - .5) * .5, K.V === 2 ? (i < 3 ? '#c08a3a' : '#8a3210') : i % 2 ? '#94380e' : '#74260a'); K.in(np > 3 ? .24 - np * .075 : 0, 0, 0); for (let i = 0; i < np; i++) { K.rod(STEEL2, [.09 + i * .075, TOP + .61, -.14], [.09 + i * .075, TOP + .54, -.14], .003, 4); K.rbox(m('#6e1a12', 0, .3, { v: .4 }), .09 + i * .075, TOP + .24, -.14, .05, .31, .05, .02); } K.out();
    tray(K, -.3, TOP + .012, -.14, 1.1, .42, .03); for (let i = 0; i < 4; i++) { K.in(-.72 + i * .27, TOP + .03, -.2 + i % 2 * .06, 0, .1); K.rbox(m('#d8a27a', 0, .4, { v: .12 }), 0, 0, 0, .22, .05, .1, .01); K.rbox(m('#efdcc4', 0, .4), 0, .022, 0, .223, .012, .103, .005); K.rbox(m('#c47a28', 0, .3, { v: .35 }), 0, .048, 0, .224, .018, .104, .006); K.out(); } K.box(m('#d8c08a', .1, .2), -.3, TOP + .018, -.14, 1.05, .004, .4);
    // 도마와 칼, 밥솥
    K.cyl(m('#fff', 0, .75, { uv: WOOD }), .62, TOP, -.2, .19, .19, .07, 22); for (let i = 0; i < 9; i++) K.rbox(m(i % 3 ? '#94380e' : '#d8a27a', 0, .35, { v: .2 }), .52 + i * .02, TOP + .068, -.22, .016, .04, .09, .006, 0, 0, .3); K.in(.74, TOP + .075, -.14, 0, .7); K.rbox(STEEL, 0, 0, 0, .19, .004, .09, .002); K.rbox(m('#3a2414', 0, .6), .14, -.004, 0, .11, .02, .025, .008); K.out(); K.lathe(m('#d8dada', .7, .3), [[0, 0], [.16, 0], [.17, .02], [.17, .2], [.175, .21], [.15, .25], [.05, .28], [0, .285]], 20, .7, TOP, .24); K.sph(BLACK, .7, TOP + .295, .24, .025, .018, .025); K.emit(0, .7, TOP + .3, .24, .5);
    bowls(K, .36, TOP, .32, 6, .09, m('#e8d9a8', 0, .4)); sauces(K, -.1, TOP, .32); for (let i = 0; i < 7; i++) K.cyl(m('#7fae3a', 0, .45, { v: .12 }), -.7 + i * .035, TOP + .02 + i % 2 * .02, .32, .014, .016, .17, 7, false, PI / 2); jars(K, .1, TOP, .36);
  },
  K => { // 8 딤섬 찜통
    const q = K.r; const st = [[[-.68, -.1, .19, 5, 1], [-.27, -.14, .19, 4, 0], [.13, -.1, .19, 6, 1]], [[-.66, -.1, .21, 3, 0], [-.22, -.12, .19, 7, 1], [.16, -.1, .17, 4, 0]], [[-.7, -.12, .17, 6, 1], [-.3, -.1, .2, 3, 0], [.12, -.12, .19, 3, 0]]][K.V]; for (const [x, z, R, n, lid] of st) { K.cyl(ALU, x, TOP, z, R * 1.08, R * 1.05, .1, 20); for (let i = 0; i < (K.L ? n : 1); i++) if (K.L) steamer(K, x, TOP + .1 + i * .076, z, R, lid && i === n - 1, i % 2 ? 'dim' : 'bun'); if (!K.L) K.cyl(BAMBOO, x, TOP + .1, z, R, R, n * .076, 12); K.emit(0, x, TOP + .15 + n * .076, z, .9); }
    glassCase(K, .65, TOP, -.16, .54, .44, .4, .2); if (!K.L) return lump(K, [['#f6efe2', .65, TOP + .02, -.16, .4, .3, .3]]);
    for (let i = 0; i < 8; i++) for (const y of [.01, .207]) { const pink = y > .1; K.sph(m(pink ? '#f0b8b0' : '#f6efe2', 0, .7, { v: .03 }), .47 + i % 4 * .115, TOP + y + .034, -.24 + Math.floor(i / 4) * .13, .05, .04, .05, 10); if (K.L === 2) K.sph(m(pink ? '#f0b8b0' : '#f6efe2', 0, .7), .47 + i % 4 * .115, TOP + y + .073, -.24 + Math.floor(i / 4) * .13, .012, .008, .012, 6); }
    // 바짱 묶음
    for (let i = 0; i < 8; i++) { const x = .3 + i % 4 * .07, z = .3 + Math.floor(i / 4) * .06; K.cyl(m('#6f7a30', 0, .6, { v: .22 }), x, TOP, z, .001, .045, .085, 4, false, 0, q() * 3); if (K.L === 2) K.tor(m('#d8c08a'), x, TOP + .04, z, .026, .002, 8); } tray(K, -.5, TOP, .33, .7, .2, .03); for (let i = 0; i < 12; i++) { K.cyl(m('#e8c440', 0, .45, { v: .1 }), -.8 + i % 6 * .115, TOP + .01, .29 + Math.floor(i / 6) * .08, .03, .034, .036, 9); K.sph(m('#c8643a', 0, .5, { v: .2 }), -.8 + i % 6 * .115, TOP + .048, .29 + Math.floor(i / 6) * .08, .025, .01, .025, 7); } sauces(K, .68, TOP, .2); bowls(K, .82, TOP, .38, 6, .07); K.rod(m('#a87840'), [-.05, TOP + .01, .36], [.18, TOP + .03, .4], .006);
  },
  K => { // 9 튀김과 두유
    const q = K.r, stick = (x, y, z, rx, ry) => { K.in(x, y, z, rx, ry); if (K.V === 1) K.tor(m('#b8742a', 0, .5, { v: .2 }), 0, 0, 0, .032, .016, 12); else if (K.V === 2) K.rbox(m('#cf9238', 0, .45, { v: .25 }), 0, -.015, 0, .045, .035, .13, .014); else for (const e of [-1, 1]) K.sph(m('#c8822c', 0, .5, { v: .22 }), e * .014, 0, 0, .02, .02, .085 + q() * .015, 8); K.out(); };
    burner(K, -.55, TOP, -.08); K.in(-.55, TOP + .21, -.08, 0, 0, 0, 1.15); wok(K, 0, 0, 0); K.disc(m('#a8661a', 0, .06, { v: .06 }), 0, -.012, 0, .237, 20); K.out(); K.emit(0, -.55, TOP + .3, -.08, .8); K.emit(1, -.55, TOP + .1, -.08, .6);
    pot(K, .72, TOP, -.1, .19, .3, '#efe4cc'); K.emit(0, .72, TOP + .34, -.1, .7); if (!K.L) return lump(K, [['#c8822c', .15, TOP + .02, -.16, .6, .12, .4]]);
    for (let i = 0; i < 8; i++) stick(-.55 + (q() - .5) * .3, TOP + .205, -.08 + (q() - .5) * .3, 0, q() * 3); tray(K, .14, TOP, -.16, .66, .46, .07); K.box(m('#fff', 0, .95, { uv: NEWS }), .14, TOP + .012, -.16, .62, .003, .42);
    for (let i = 0; i < 42; i++) stick(-.12 + i % 9 * .065 + (q() - .5) * .02, TOP + .04 + Math.floor(i / 18) * .035, -.26 + Math.floor(i / 9) % 2 * .19, (q() - .5) * .3, (q() - .5) * .7); ladle(K, .76, TOP + .28, -.14, -.3);
    // 그물국자, 연유·판단소스, 반죽
    K.tor(STEEL, -.3, TOP + .28, .12, .09, .005, 16, 1.2); K.rod(m('#a87840', 0, .7), [-.28, TOP + .29, .2], [-.1, TOP + .4, .42], .01); for (let i = 0; i < 4; i++) { bowl(K, -.1 + i * .16, TOP, .24, .07, STEEL); K.disc(m(['#6f9a34', '#d8882c', '#f0e4c4', '#4a2412'][i], 0, .2), -.1 + i * .16, TOP + .042, .24, .058, 12); } K.rbox(m('#fff', 0, .75, { uv: WOOD }), -.6, TOP, .32, .5, .025, .22, .008); for (let i = 0; i < 6; i++) K.rbox(m('#efe2c4', 0, .8, { v: .03 }), -.79 + i * .075, TOP + .025, .32, .05, .025, .15, .012); for (let i = 0; i < 3; i++) for (let j = 0; j < 8; j++) K.lathe(m('#e6eceb', 0, .25), [[.03, 0], [.042, .09], [.044, .09]], 10, .58 + i * .1, TOP + j * .013, .34);
  },
];
const STEELBODY = [1, 0, 1, 0, 0, 0, 1, 1, 0, 1];
const BULBS = [[-.62, 1.95, -.42], [.62, 1.98, -.42]];
// 수레마다 다른 덤: 봉지 묶음, 선풍기, 바나나 송이
function extras(K) {
  if (!K.L) return; const V = K.V;
  if (V !== 1) K.rod(BLACK, [-.84, V ? 1.76 : 1.8, .4], [-.82, 2.3, .4], .003, 3);
  if (V === 0) for (let i = 0; i < 4; i++) bagHang(K, -.86 + i * .035, 1.82 - i * .01, .36 + i * .03, pick(K.r, ['#f2f0ea', '#e86a8a', '#d8e8ea', '#f0d060']));
  if (V === 1) { K.in(-.86, 1.62, .4, 0, .5); K.rod(BLACK, [0, .1, .05], [0, .4, .05], .008, 5); K.cyl(m('#dfe4e6', 0, .4), 0, -.03, .04, .05, .05, .09, 10, false, PI / 2); for (const r of [.15, .1, .05]) K.tor(ALU, 0, 0, -.05, r, .0025, 20, 0); K.tor(ALU, 0, 0, .0, .152, .004, 20, 0); if (K.L === 2) for (let i = 0; i < 12; i++) { const a = i * TAU / 12; K.rod(ALU, [0, 0, -.06], [Math.cos(a) * .152, Math.sin(a) * .152, -.02], .0015, 3); } K.disc(m('#3a78b0', 0, .4), 0, 0, 0, .001); for (let i = 0; i < 3; i++) { K.in(0, 0, -.02, 0, 0, i * TAU / 3); K.rbox(m('#4f93c4', 0, .35), .07, -.03, 0, .1, .06, .006, .002, .4); K.out(); } K.out(); }
  if (V === 2) for (let j = 0; j < 3; j++) for (let i = 0; i < 7; i++) { const a = i / 7 * TAU, y = 1.78 - j * .085; K.tube(m(['#e8c02a', '#d8c83a', '#a8b83a'][j], 0, .5, { v: .1 }), [[-.86, y, .4], [-.86 + Math.cos(a) * .045, y - .035, .4 + Math.sin(a) * .045], [-.86 + Math.cos(a) * .06, y - .11, .4 + Math.sin(a) * .06]], .014, 5, 3); }
}
function makeCart(K, t) {
  cart(K, STEELBODY[t]); K.flip(K.V === 1); FOOD[t](K); extras(K); K.flip(false); for (const b of BULBS) K.light(...b, '#ffc88a', .95);
  if (K.L) { board(K, -1.12, .02, -.3, .62, -.14, .35); if (t !== 6) board(K, .98, TOP, .1, .34, -.1, -.5); }
}

// ── 7. 지붕 3종 ──
function bulbs(K, y, wire = true) {
  BULBS.forEach(([x, b, z], i) => {
    K.sph(m('#ffd394', 0, 1, { e: 5 }), x, b, z, .032, .04, .032, 10); K.cyl(BLACK, x, b + .03, z, .016, .019, .05, 8); if (!K.L) return;
    K.rod(BLACK, [x, b + .07, z], [x + .01, y, z], .0045, 4); if (i) { K.lathe(m('#2c6a4c', .1, .35), [[.13, .02], [.1, .045], [.04, .075], [.02, .09]], 16, x, b, z); K.lathe(m('#fff4dc', 0, .5, { e: .9 }), [[.018, .086], [.038, .071], [.098, .041], [.128, .018]], 16, x, b, z); }
  });
  if (wire && K.L) { K.tube(BLACK, [[-.62, y, -.42], [-.3, y - .07, -.42], [0, y - .09, -.42], [.3, y - .07, -.42], [.62, y, -.42]], .005, 4, 4); K.tube(BLACK, [[.62, y, -.42], [.8, y - .2, .1], [.9, y - .5, .46], [.95, .9, .5], [.97, .1, .5]], .005, 4, 4); }
  for (const b of BULBS) K.light(...b, '#ffc27a', .75);
}
function umbrella(K) {
  const R = 1.42, H = 2.72, n = 8, Z = .22, sg = [1, 3, 5][K.L], under = m('#fff', 0, .95, { f: 1 });
  K.in(0, 0, Z, -.03, .2, .025);
  for (let i = 0; i < n; i++) {
    const k = i % 2 ? CLOTH : T1, b = i % 2 ? CLOTH : under, P = (f, v) => { const a = (i + f) * TAU / n, w = Math.sin(PI * f), c = R * v * (1 - .075 * w * v); return [Math.cos(a) * c, H - .56 * Math.pow(Math.max(0, v), 1.45) - .045 * w * v * (1.4 - v) * 1.6, Math.sin(a) * c]; };
    K.surf((f, v) => P(f, v * .985 + .015), sg, [2, 4, 6][K.L], k, b);
    // 물결 끝단
    K.surf((f, v) => { const e = P(f, 1), s = .11 + .055 * Math.abs(Math.sin(f * PI * 2)), a = (i + f) * TAU / n; return [e[0] + Math.cos(a) * .012 * Math.sin(f * 17) * v, e[1] - v * s, e[2] + Math.sin(a) * .012 * Math.sin(f * 17) * v]; }, [1, 6, 12][K.L], 1, k, b);
    if (K.L) { const pts = [.03, .35, .7, 1].map(v => { const p = P(0, v); return [p[0], p[1] - .014, p[2]]; }); K.tube(STEEL2, pts, .007, 5, 2); const a = i * TAU / n, c = P(0, .52); K.rod(STEEL2, [Math.cos(a) * .04, 2.08, Math.sin(a) * .04], [c[0], c[1] - .02, c[2]], .006, 4); K.sph(STEEL2, ...pts[3], .012, .012, .012, 5); }
  }
  K.lathe(T1, [[.13, -.03], [.06, .015], [.02, .03], [.012, .09], [0, .1]], 10, 0, H - .005, 0); K.rod(ALU, [0, .1, 0], [0, H, 0], .021, 9); K.cyl(BLACK, 0, 2.05, 0, .04, .04, .08, 10);
  K.lathe(m('#8f8a80', 0, .95, { v: .1 }), [[0, .0], [.25, 0], [.25, .06], [.2, .09], [.05, .1], [.04, .2], [0, .2]], 16, 0, 0, 0); K.out(); bulbs(K, 2.36);
}
function awning(K) {
  const n = 9, W = 2.5, Y = z => 2.36 + (z + .82) * .16, fl = K.L ? 1 : 0;
  for (const x of [-1.16, 1.16]) for (const z of [-.7, .66]) { K.rod(STEEL2, [x, 0, z], [x, Y(z), z], .019, 8); if (fl) K.cyl(BLACK, x, 0, z, .028, .03, .05, 8); }
  for (const z of [-.7, .66]) K.rod(STEEL2, [-1.16, Y(z) - .02, z], [1.16, Y(z) - .02, z], .015, 6); if (fl) for (const x of [-1.16, 0, 1.16]) K.rod(STEEL2, [x, Y(-.8) - .012, -.8], [x, Y(.75) - .012, .75], .013, 6);
  for (let i = 0; i < n; i++) { const k = i % 2 ? CLOTH : T1, x0 = -W / 2 + i * W / n; K.surf((u, v) => { const x = x0 + u * W / n, z = .8 - v * 1.585; return [x, Y(z) - .035 * Math.abs(Math.sin(x / 1.16 * PI)) * Math.sin(v * PI) + .008 * Math.sin(x * 23 + v * 5) * Math.sin(v * PI), z]; }, [1, 2, 4][K.L], [1, 3, 6][K.L], k, k);
    for (const [z, e] of [[.8, 1]]) K.surf((u, v) => [x0 + (1 - u) * W / n, Y(z) - v * (.12 + .05 * Math.sin(u * PI)), z + e * .003], [1, 3, 6][K.L], 1, k, k); }
  if (fl) for (const e of [-1, 1]) for (let i = 0; i < 6; i++) { const k = i % 2 ? CLOTH : T1; K.surf((u, v) => { const z = -.85 + (e > 0 ? 1 - u + i : i + u) * 1.65 / 6; return [e * W / 2, Y(z) - v * (.12 + .05 * Math.sin(u * PI)), z]; }, K.L === 2 ? 6 : 3, 1, k, k); }
  // 앞쪽 발광 간판
  K.rbox(STEEL2, 0, 2.03, -.8, 2.1, .46, .08, .012); banner(K, 0, 2.26, -.8415, 2.02, .4); banner_back(K, 0, 2.26, -.7585, 2.02);
  K.rod(m('#fff0d2', 0, 1, { e: 3 }), [-.5, 2.2, .1], [.5, 2.2, .1], .013, 8); if (fl) K.rbox(WHITE, 0, 2.21, .1, 1.1, .03, .04, .008); K.light(0, 2.15, .1, '#ffe6bc', .7); bulbs(K, 2.3);
}
const banner_back = (K, x, y, z, w) => K.add(memo('pl', () => new THREE.PlaneGeometry(1, 1)), m('#fff', 0, .5, { uv: BAN, f: 3, e: .3 }), x, y, z, 0, 0, 0, w, w * BH / BW, 1);
function tarp(K) {
  const W = 1.3, D = .85, H = (x, z) => 2.42 + z * .1 - .16 * Math.cos(x / W * PI / 2) * Math.cos(z / D * PI / 2) + .018 * Math.sin(x * 9 + z * 6) + .012 * Math.sin(z * 17 - x * 3), nu = [3, 8, 18][K.L], nv = [2, 5, 11][K.L];
  K.surf((u, v) => { const x = (u - .5) * 2, z = (.5 - v) * 2, c = 1 - .07 * (1 - Math.abs(x * z)); return [x * W * (Math.abs(x) > .98 ? 1 - .06 * (1 - z * z) : 1), H(x * W, z * D), z * D * (Math.abs(z) > .95 ? c + .03 : 1)]; }, nu, nv, m('#fff', 0, .5, { f: 1 }), m('#fff', 0, .6, { f: 1 }));
  for (const a of [-1, 1]) for (const b of [-1, 1]) { const x = a * (W - .02), z = b * (D - .02), y = H(x, z); K.rod(ALU, [x * .98, 0, z * .98], [x, y + .06, z], .018, 8); if (K.L) { K.tor(BLACK, x, y - .06, z, .024, .006, 10, .3); K.rod(m('#d8d0b0', 0, .9), [x, y, z], [x + a * .06, y - .5, z + b * .02], .004, 4); K.cyl(m('#8f8a80', 0, .95), x * .98, 0, z * .98, .09, .11, .12, 10); } }
  banner(K, 0, 2.12, -D + .01, 1.6); K.add(memo('pl', () => new THREE.PlaneGeometry(1, 1)), m('#e8e0d0', 0, .8), 0, 2.12, -D + .014, 0, 0, 0, 1.6, .35, 1); if (K.L) for (const e of [-1, 1]) K.rod(BLACK, [e * .8, 2.28, -D + .01], [e * 1.26, 2.34, -D + .02], .004, 4);
  K.rod(m('#fff0d2', 0, 1, { e: 3 }), [-.55, 2.1, .2], [.55, 2.1, .2], .013, 8); K.light(0, 2.05, .2, '#ffe6bc', .7); bulbs(K, 2.24);
}

// ── 8. 상과 의자 ──
const stool = (K, x, z, ry, tip = 0) => { K.in(x, tip ? .15 : 0, z, tip, ry); K.part('stool', q => {
  const k = m('#fff'); q.rbox(k, 0, .415, 0, .3, .03, .3, .014); if (!q.L) { q.box(k, 0, .0, 0, .26, .4, .26); return; } q.rbox(k, 0, .355, 0, .284, .066, .284, .012); q.cyl(m('#555'), 0, .4452, 0, .03, .03, .001, 10);
  for (const a of [-1, 1]) for (const b of [-1, 1]) { const g = memo('leg' + q.L, () => { const w = new THREE.BoxGeometry(1, 1, 1, 1, 1, 1), p = w.attributes.position; for (let i = 0; i < p.count; i++) { const o = .5 - p.getY(i); p.setX(i, p.getX(i) * (1 - o * .25) + o * .75); p.setZ(i, p.getZ(i) * (1 - o * .25) + o * .75); } w.computeVertexNormals(); return w; }); q.add(g, k, a * .118, .18, b * .118, 0, 0, 0, a * .05, .36, b * .05); }
  for (const e of [-1, 1]) { q.box(k, 0, .13, e * .142, .27, .028, .012); q.box(k, e * .142, .13, 0, .012, .028, .27); }
}, T2, 0, 0, 0); K.out(); };
const STOOLS = [[-.62, .06], [.64, -.05], [.05, -.6], [-.08, .62]];   // 상 중심에서 본 의자 자리
function table(K, x, set) {
  K.in(x, 0, 0, 0, set * .06); K.rbox(STEEL, 0, .7, 0, .82, .022, .76, .01); K.rbox(STEEL2, 0, .672, 0, .78, .028, .72, .008);
  if (!K.L) { K.box(STEEL2, 0, 0, 0, .06, .68, .4); K.out(); for (const [a, b] of STOOLS) stool(K, x + a, b, 0); return; }
  for (const e of [-1, 1]) { K.rod(STEEL2, [-.33, 0, e * .29], [.31, .68, e * .29], .013, 7); K.rod(STEEL2, [.33, 0, e * .31], [-.31, .68, e * .31], .013, 7); for (const a of [-.33, .33]) K.cyl(BLACK, a, 0, e * .3, .018, .018, .03, 7); } for (const a of [-.33, .33]) K.rod(STEEL2, [a * .82, .07, -.3], [a * .82, .07, .3], .009, 6);
  const y = .722; tissue(K, -.1, y, .24, .2); jars(K, .22, y, .22); sauces(K, -.02, y, .06);
  for (const [a, b, c] of set ? [[-.24, -.08, '#7a4a1e'], [.2, -.2, '#c88a3a']] : [[-.22, .0, '#c88a3a'], [.22, -.08, '#7a4a1e'], [0, -.24, '#a8401c']]) { bowl(K, a, y, b, .098); K.disc(m(c, 0, .12), a, y + .062, b, .083, 12); noodles(K, a, y + .056, b, '#e8bd4c', 1.25); leaves(K, a + .02, y + .08, b, 4, .035); if (K.L === 2) for (const o of [0, .012]) K.rod(m('#b8342a', 0, .5), [a + .04, y + .08, b + .02 + o], [a + .19, y + .02, b - .05 + o], .003, 4); }
  for (const [a, b] of [[.34, .05], [-.33, -.24]]) { K.lathe(m('#c8d8da', 0, .08), [[0, 0], [.03, 0], [.036, .11], [.034, .11]], 10, a, y, b); K.disc(m('#7a2c10', 0, .15), a, y + .08, b, .032, 10); if (K.L === 2) K.rod(m('#e86a8a', 0, .4), [a, y + .02, b], [a + .025, y + .17, b], .003, 4); } K.out();
  STOOLS.forEach(([a, b], i) => stool(K, x + a, b, [.15, -.2, .1, .3][i])); K.light(x, 1.9, 0, '#ffc27a', .55);
}
const SEAT = [K => table(K, 2.2, 0), K => { table(K, 2.05, 1); table(K, 3.72, 0); }, K => { cooler(K, 1.62, 0, .1, .15); for (let i = 0; i < 3; i++) K.in(0, i * .06, 0), stool(K, 2.2, .1, .1 + i * .05), K.out(); bucket(K, 1.62, 0, -.32, T2, 1, m('#5a6a6e', 0, .08)); crate(K, 2.22, 0, -.36, m('#c4382a', 0, .5)); if (K.L) for (let i = 0; i < 12; i++) bottle(K, 2.06 + i % 4 * .105, .015, -.46 + Math.floor(i / 4) * .1, m(i % 3 ? '#2c5a2a' : '#5a2a10', 0, .1), -1, 1.15); K.light(1.7, 1.9, -.2, '#ffc27a', .5); }];

// ── 9. 한 재질로 묶는 shader ──
function patchVertex(s) {
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 mr,bk,aT1,aT2; attribute vec4 aS; varying vec3 vMr,vBk,vO;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nif(mr.z>3.5) vMapUv+=aS.zw; else if(mr.z>2.5) vMapUv+=aS.xy; vMr=mr; vBk=bk; vO=position+instanceMatrix[3].xyz;')
      .replace('#include <color_vertex>', '#include <color_vertex>\nif(mr.z>.5&&mr.z<1.5) vColor*=aT1; else if(mr.z>1.5&&mr.z<2.5) vColor*=aT2;');
}
// 젖은 노면 반사용: 간판·천막만 어둡게 비침 (main.js의 반사 layer 2)
function reflection(map) {
  const k = new THREE.MeshBasicMaterial({ map, vertexColors: true });
  k.onBeforeCompile = s => { patchVertex(s); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vMr,vBk,vO;').replace('#include <opaque_fragment>', 'outgoingLight=diffuseColor.rgb*(vBk+.1);\n#include <opaque_fragment>'); };
  return k;
}
function material(map) {
  const k = new THREE.MeshStandardMaterial({ map, vertexColors: true });
  k.onBeforeCompile = s => {
    patchVertex(s);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vMr,vBk,vO; vec4 gN;
      float h3(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
      float n3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}`)
      // 얼룩·바닥 가까운 때·금속판의 미세한 굴곡
      .replace('#include <color_fragment>', `#include <color_fragment>
      gN=vec4(n3(vO*7.),n3(vO*vec3(34.,9.,34.)+9.),n3(vO*4.+40.),0.);
      { float g=smoothstep(.55,1.05,gN.x*.6+gN.y*.5)*mix(.4,.2,vMr.x)+smoothstep(.62,.12,vO.y-.15)*(.25+.45*gN.y); diffuseColor.rgb*=mix(vec3(1.),vec3(.42,.34,.26),clamp(g,0.,.8)*step(dot(vBk,vec3(1.)),6.)); gN.w=g; }
      float own=max(vBk.r,max(vBk.g,vBk.b)); diffuseColor.rgb*=mix(.56,1.,step(.27,own)*step(abs(vBk.r-vBk.b),.001));   // 거리 불빛이 더해져 하얗게 날아가지 않게`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(vMr.y+(gN.y-.5)*.16+gN.w*.22,.05,1.);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vMr.x*(1.-gN.w*.4);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal=normalize(normal+(gN.xyz-.5)*.11*vMr.x);')
      .replace('#include <emissivemap_fragment>', `totalEmissiveRadiance=diffuseColor.rgb*vBk;
      if(vMr.x>.5){ // 금속에 길게 비치는 거리 불빛
        vec3 w=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix); float a=atan(w.z,w.x), s=1.-roughnessFactor;
        float b=n3(vec3(a*5.,w.y*2.2,3.)), c=n3(vec3(a*13.,w.y*3.,8.)); b=smoothstep(.45,.85,b*.65+c*.4)*smoothstep(-.25,.12,w.y)*smoothstep(.95,.3,w.y);
        totalEmissiveRadiance+=diffuseColor.rgb*(mix(vec3(1.,.72,.42),mix(vec3(1.,.3,.25),vec3(.55,.8,1.),step(.5,c)),smoothstep(.45,.7,n3(vec3(a*3.,2.,5.)))*.5)*b*1.1*s+vec3(.10,.085,.08)); }`);
  };
  return k;
}

// 뭉게진 연기 한 덩이
function puffTexture() {
  const n = 128, q = rng(12), D = new Uint8Array(n * n * 4), G = Array.from({ length: 17 * 17 }, () => q()), v = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, s = f * f * (3 - 2 * f), t = g * g * (3 - 2 * g), a = (i, j) => G[(j % 17) * 17 + i % 17]; return (a(i, j) * (1 - s) + a(i + 1, j) * s) * (1 - t) + (a(i, j + 1) * (1 - s) + a(i + 1, j + 1) * s) * t; };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const d = Math.hypot(x - 63.5, y - 63.5) / 64, k = v(x / 32, y / 32) * .55 + v(x / 15 + 3, y / 15 + 5) * .3 + v(x / 8 + 7, y / 8 + 1) * .15, a = Math.max(0, Math.min(1, (1 - d) * 1.5 + (k - .5) * 1.5 - .1)) * Math.max(0, 1 - d ** 4); const o = (y * n + x) * 4; D[o] = D[o + 1] = D[o + 2] = 255 * Math.min(1, a * a * 1.2); D[o + 3] = 255; }
  const t = new THREE.DataTexture(D, n, n); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}

// ── 10. 배치 ──
const CAP = [40, 60, 90], NEAR = Q.lodNear, MID = Q.lodMid, FAR = Q.far;
export async function buildStalls(scene, city, blocked) {
  const spots = [], seats = [], tables = [], stalls = [], fx = [], use = RG.stalls.kinds.map(k => KEYS.indexOf(k)).filter(i => i >= 0);
  if (!FEAT.stalls || !use.length) { city.stalls = { spots, seats, tables }; return { spots, seats, tables, update() {} }; }
  const solid = material(atlas());
  const glassMat = new THREE.MeshStandardMaterial({ color: '#dff0ee', roughness: .05, metalness: 0, transparent: true, opacity: .13, depthWrite: false, envMapIntensity: 2.2 });
  const shade = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, transparent: true }), mirror = reflection(solid.map);
  // 원형: 0~9 수레, 10~12 지붕, 13~15 상·의자
  const BASE = [null, null, null, null, null, null, null, null, null, null, umbrella, awning, tarp, ...SEAT], makeOf = k => k < 100 ? BASE[k] : K => { K.V = k % 10; if (K.glass) K.glass.V = K.V; makeCart(K, Math.floor(k / 10) - 10); };
  const kit = (L, i) => new Kit(L, 500 + i % 100 + (i >= 100 ? Math.floor(i / 10) * 7 : 0));
  const protos = {}, inst = (g, mat, cap, extra) => { const h = new THREE.InstancedMesh(g, mat, cap); h.frustumCulled = false; h.count = 0; h.visible = false; if (extra) for (const [n, d] of [['aT1', 3], ['aT2', 3], ['aS', 4]]) g.setAttribute(n, new THREE.InstancedBufferAttribute(new Float32Array(cap * d), d)); scene.add(h); return h; };

  const CANOPY = ['#c4231c', '#1b6d48', '#2050a0', '#dd971a', '#c8412a', '#2a8a8f'].map(c => col(c)), PLASTIC = ['#c8221c', '#1f4fae', '#1f8a50', '#b9b5aa', '#c24a78', '#e0821a'].map(c => col(c)), TARP = ['#1d58a8', '#2c7a4a', '#c8621c'].map(c => col(c));
  let last = -1; const used = Array.from({ length: TYPES }, () => Math.floor(r() * 3));
  for (const l of city.lines) {
    if (!l.main || l.core === false) continue;           // 노점은 중심 구간 큰길에만
    const busy = onMain(l.road) ? Q.stallGap : 2.2;
    for (const e of [-1, 1]) for (let q = 6 + r() * 4; q < l.len - 4; q += (6.5 + r() * 5) * busy) {
      const [s, u] = l.at(q), base = new Frame(s.x1, s.z1, s.dx, s.dz), p = base.p(u, 0, e * (s.w / 2 + .75));
      if (city.onOtherRoad(s, p[0], p[2], 2) || blocked(p[0], p[2])) continue;
      if (city.core?.ends.some(e => Math.hypot(e.x - p[0], e.z - p[2]) < (l.w < 9 ? 15 : 9))) continue;   // 길 끝 돌아 나오는 자리는 비움
      const F = new Frame(p[0], p[2], s.dx * e, s.dz * e);     // d+ = 가게 쪽, d- = 차도 쪽
            let t = Math.floor(r() * use.length); if (t === last) t = (t + 3) % use.length; last = t; t = use[t];
      spots.push({ x: p[0], z: p[2], t });
      const v = Math.floor(r() * 3), roof = pick(r, [10, 10, 11, 11, 12]), parts = [100 + t * 10 + used[t]++ % 3, roof], k = roof === 12 ? pick(r, TARP) : pick(r, CANOPY), a2 = pick(r, PLASTIC), ry = (r() - .5) * .07;
      const c = Math.cos(ry), sn = Math.sin(ry), X = [F.rx * c - F.nx * sn, F.rz * c - F.nz * sn], M = new THREE.Matrix4().set(X[0], 0, -X[1], p[0], 0, 1, 0, .15, X[1], 0, X[0], p[2], 0, 0, 0, 1);
      const seat = r() < .62 ? (r() < .5 ? 13 : 14) : 15, end = F.p(seat === 14 ? 4 : 2.4, 0, 0); if (!blocked(end[0], end[2]) && !city.onOtherRoad(s, end[0], end[2], .5)) parts.push(seat);
      // 상호판·메뉴판 칸 이동량
      const sign = [t % 4 * BW / S, -(Math.floor(t / 4) + v * 3) * BH / S, t * MW / S, -v * MH / S];
      stalls.push({ x: p[0], z: p[2], c: new THREE.Vector3(...F.p(.8, 1.4, 0)), M, parts, k, a2, sign, L: -1 });
      // 손님 자리와 상: people.js가 읽음. heading = 앉은 사람이 보는 방향 atan2(dx, dz)
      const W = (x, z) => [p[0] + X[0] * x - X[1] * z, p[2] + X[1] * x + X[0] * z], turn = (dx, dz) => Math.atan2(X[0] * dx - X[1] * dz, X[1] * dx + X[0] * dz), me = spots.at(-1);
      Object.assign(me, { v: parts[0] % 10, heading: turn(0, -1), vendor: (([x, z]) => ({ x, z, heading: turn(0, -1) }))(W(-.1, .85)), roof, seats: [], tables: [] });
      for (const x of parts[2] === 13 ? [2.2] : parts[2] === 14 ? [2.05, 3.72] : []) {
        const [tx, tz] = W(x, 0), table = { x: tx, z: tz, w: .82, d: .76, h: .872, r: 1.05, heading: turn(0, 1), stall: spots.length - 1 }; tables.push(table); me.tables.push(table);
        for (const [a, b] of STOOLS) { const [sx, sz] = W(x + a, b), o = { x: sx, z: sz, y: .595, heading: turn(-a, -b), table: tables.length - 1, stall: spots.length - 1 }; seats.push(o); me.seats.push(o); }
      }
      const lp = F.p(0, 2.3, -1.05); city.lamps.push([lp[0], lp[1], lp[2], 0xffb765, 10]);
    }
  }

  // 쓰인 원형만 만듦: 10~12 지붕, 13~15 상·의자, 100+종류*10+변형 = 수레
  for (const i of new Set(stalls.flatMap(s => s.parts))) {
    const o = protos[i] = { id: i, lod: [], glass: null, mirror: null, shadow: null, emits: [], late: null }, f = makeOf(i);
    for (let L = 0; L < 2; L++) {
      const K = kit(L, i); f(K); const g = K.build();
      if (!L) { const s = new THREE.BufferGeometry(); s.setAttribute('position', g.attributes.position); s.setIndex(g.index); o.shadow = inst(s, shade, 40); o.shadow.castShadow = true; o.mirror = inst(g.clone(), mirror, 60, true); o.mirror.layers.set(2); }
      o.lod[L] = inst(g, solid, CAP[2 - L] * 2, true); o.lod[L].receiveShadow = L > 0; if (L) o.emits = K.emits; await rest();
    }
    o.lod[2] = o.lod[1];                                  // 정밀 원형은 필요할 때 만듦
  }
  // 정밀 원형(17m 안에서 보임): 시작 지점 가까운 것만 먼저, 나머지는 장면이 뜬 뒤 가까운 순서로 틈틈이
  const fine = async o => { if (o.late) return; o.late = true; const K = kit(2, o.id); K.glass = new Kit(0, 1); makeOf(o.id)(K); await rest(); const h = inst(K.build(), solid, CAP[0] * 2, true); h.receiveShadow = true; await rest(); if (K.glass.P.length) { const G = K.glass.plain(); G.deleteAttribute('color'); o.glass = inst(G, glassMat, 80); o.glass.renderOrder = 2; all.push(o.glass); } o.lod[2] = h; all.push(h); key = ''; };
  const all = Object.values(protos).flatMap(p => [p.lod[0], p.lod[1], p.shadow, p.mirror]);
  let key = '', at0 = city.core?.start || { x: 0, z: 0 }; const byNear = () => [...stalls].sort((a, b) => Math.hypot(a.x - at0.x, a.z - at0.z) - Math.hypot(b.x - at0.x, b.z - at0.z));
  for (const s of byNear()) if (Math.hypot(s.x - at0.x, s.z - at0.z) < Math.min(12, NEAR)) for (const i of s.parts) await fine(protos[i]);
  let busy = false; const later = async () => { if (busy) return; busy = true; for (;;) { at0 = eye; const s = byNear().find(s => s.parts.some(i => !protos[i].late)); if (!s) break; for (const i of s.parts) { await fine(protos[i]); await new Promise(f => setTimeout(f, 30)); } } geoCache.clear(); };
  for (const s of stalls) for (const [kind, x, y, z, sc] of protos[s.parts[0]].emits) fx.push([kind, new THREE.Vector3(x, y, z).applyMatrix4(s.M), sc]);
  // 상·의자 아래 바닥 그늘 (수레 아래는 main.js가 그림)
  {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), d = g.createImageData(64, 64); for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) { const f = v => Math.min(1, Math.max(0, 1 - Math.abs(v - 31.5) / 32) * 2.4), a = f(x) * f(y); d.data[(y * 64 + x) * 4 + 3] = 190 * a * a * (3 - 2 * a); } g.putImageData(d, 0, 0);
    const list = []; for (const s of stalls) { const q = (x, z, w, l) => list.push(s.M.clone().multiply(new THREE.Matrix4().makeScale(w, 1, l).setPosition(x, .012, z))); if (s.parts[2] === 13) q(2.2, 0, 2.1, 1.95); if (s.parts[2] === 14) { q(2.05, 0, 2.0, 1.95); q(3.72, 0, 2.0, 1.95); } if (s.parts[2] === 15) q(1.95, -.1, 1.5, 1.3); }
    const h = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, color: 0 }), Math.max(1, list.length)); list.forEach((m, i) => h.setMatrixAt(i, m)); h.count = list.length; h.frustumCulled = false; h.renderOrder = 1; h.name = 'stallShade'; scene.add(h);
  }

  // 김·연기·불꽃: 위치 계산은 모두 GPU에서
  const A = [], O = [], n = [8, 20, 22];
  for (const [kind, p, s] of fx) for (let i = 0; i < n[kind]; i++) { A.push(p.x, p.y, p.z); O.push(r(), r() * 6.3, kind, s); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(A, 3)); g.setAttribute('o', new THREE.Float32BufferAttribute(O, 4));
  const time = { value: 0 }, view = { value: 600 };
  const pts = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { time, view, map: { value: glowTexture() }, puff: { value: puffTexture() } },
    vertexShader: `attribute vec4 o; uniform float time,view; varying vec4 c; varying vec3 rot;
      void main(){ vec3 p=position; float f,z,a; rot=vec3(cos(o.y+time*.15),sin(o.y+time*.15),step(1.5,abs(o.z-1.)+.6));
        if(o.z<.5){ f=fract(o.x+time*(.2+fract(o.y)*.14)); p+=vec3(sin(o.y+time*.8)*.1+sin(o.y*3.)*.1,f*1.35,cos(o.y+time*.6)*.1)*vec3(.3+f*1.6,1.,.3+f*1.6)*o.w; z=(.16+f*.75)*o.w; a=.1*smoothstep(0.,.12,f)*(1.-f)*(1.-f); c=vec4(vec3(1.,.86,.7)*a,a*.5); }
        else if(o.z>1.5){ f=fract(o.x+time*(.13+fract(o.y*1.7)*.07)); float d=f*f; p+=vec3(sin(o.y*2.+time*.5+f*4.)*(.06+f*.32)+d*.55, f*2.5, cos(o.y*3.+time*.4+f*3.)*(.06+f*.28)+d*.2)*o.w; z=(.20+f*1.5)*o.w; a=.30*smoothstep(0.,.08,f)*pow(1.-f,1.6); c=vec4(mix(vec3(1.15,.74,.46),vec3(.72,.66,.66),smoothstep(0.,.45,f))*a,a*.62); }
        else { f=fract(o.x+time*(1.5+fract(o.y*3.)*.9)); float w=o.y+floor(o.x+time)*2.4; p+=vec3(cos(w)*(.2+f*.13),f*.24,sin(w)*(.2+f*.13))*o.w; z=.17*(1.-f*.55)*o.w; a=(1.-f)*1.3; c=vec4(mix(vec3(1.,.62,.18),vec3(1.,.2,.03),f)*a*1.5,0.); }
        vec4 v=modelViewMatrix*vec4(p,1.); c*=smoothstep(75.,45.,-v.z)*smoothstep(.5,1.6,-v.z); gl_Position=projectionMatrix*v; if(-v.z>75.) gl_Position=vec4(2.,2.,2.,1.); gl_PointSize=min(420.,z*view/max(.1,-v.z)); }`,
    fragmentShader: 'uniform sampler2D map,puff; varying vec4 c; varying vec3 rot; void main(){ vec2 q=gl_PointCoord-.5; q=mat2(rot.x,rot.y,-rot.y,rot.x)*q+.5; gl_FragColor=c*(rot.z>.5?texture2D(puff,q).r:texture2D(map,gl_PointCoord).a); }' }));
  pts.frustumCulled = false; pts.renderOrder = 3; scene.add(pts);

  // 그릴 때 쓰인 카메라를 기억해 다음 frame의 거리·시야 판정에 사용
  const eye = new THREE.Vector3(1e9, 0, 0), PV = new THREE.Matrix4(), fr = new THREE.Frustum(), ball = new THREE.Sphere(new THREE.Vector3(), 4.2), size = new THREE.Vector2(); let ready = false, seen = 0;
  pts.onBeforeRender = (R, _, cam) => { eye.setFromMatrixPosition(cam.matrixWorld); PV.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); view.value = (R.getRenderTarget()?.height || R.getDrawingBufferSize(size).y) * cam.projectionMatrix.elements[5] / 2; ready = true; };
  const put = (h, s, extra) => { const i = h.count; if (i >= h.instanceMatrix.count) return; h.setMatrixAt(i, s.M); if (extra) { const a = h.geometry.attributes; a.aT1.setXYZ(i, ...s.k); a.aT2.setXYZ(i, ...s.a2); a.aS.setXYZW(i, ...s.sign); } h.count++; };
  city.stalls = { spots, seats, tables };                 // traffic.js가 오토바이 세울 자리를 고를 때 읽음
  return { spots, seats, tables, update(t) {
    time.value = t; if (!ready) return; if (!busy && ++seen > 60) later();
    fr.setFromProjectionMatrix(PV); let now = '';
    for (const s of stalls) {
      const d = Math.hypot(s.x - eye.x, s.z - eye.z); ball.center.copy(s.c); s.sh = d < 42;
      // 경계에서 깜빡이지 않도록 1m 여유
      const w = s.L; s.L = d > FAR || !fr.intersectsSphere(ball) ? -1 : d < NEAR + (w === 2 ? 1 : 0) ? 2 : d < MID + (w === 1 ? 1 : 0) ? 1 : 0; now += s.L + 1 + (s.sh ? 4 : 0);
    }
    if (now === key) return; key = now;
    for (const h of all) h.count = 0;
    for (const s of stalls) for (const i of s.parts) { const p = protos[i]; if (s.sh) put(p.shadow, s); if (s.L < 0) continue; put(p.lod[s.L], s, true); if (s.L) { if (p.glass) put(p.glass, s); put(p.mirror, s, true); } }
    for (const h of all) { h.visible = h.count > 0; if (!h.visible) continue; h.instanceMatrix.needsUpdate = true; const a = h.geometry.attributes; if (a.aT1) a.aT1.needsUpdate = a.aT2.needsUpdate = a.aS.needsUpdate = true; }
  } };
}
