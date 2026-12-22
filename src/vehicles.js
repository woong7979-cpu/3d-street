// 툭툭·승용차·오토바이. 곡면을 격자로 만들고 재질 값은 꼭짓점에 담아 차 한 대를 mesh 1~2개로 그린다
import * as THREE from 'three';
import { rng, pick, col } from './util.js';
import { region as RG, FONT } from './region.js';
const r = rng(77), PI = Math.PI, { sin, cos, abs, hypot, min, max, sqrt } = Math;
const lerp = (a, b, t) => a + (b - a) * t, clamp = (x, a = 0, b = 1) => min(b, max(a, x)), mix3 = (a, b, t) => [0, 1, 2].map(i => lerp(a[i], b[i], t));
const T = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(sx, sy, sz));
// [위치, 값] 목록을 부드럽게 잇는 1차원 곡선
const curve = P => x => {
  const n = P.length - 1; if (x <= P[0][0]) return P[0][1]; if (x >= P[n][0]) return P[n][1];
  let i = 0; while (x > P[i + 1][0]) i++;
  const s = j => j <= 0 || j >= n ? 0 : (P[j + 1][1] - P[j - 1][1]) / (P[j + 1][0] - P[j - 1][0]), h = P[i + 1][0] - P[i][0], t = (x - P[i][0]) / h, t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * P[i][1] + (t3 - 2 * t2 + t) * h * s(i) + (3 * t2 - 2 * t3) * P[i + 1][1] + (t3 - t2) * h * s(i + 1);
};

// ── 그림 atlas: 번호판·글자·계기판 (빈 곳은 투명 = 도색 그대로) ──
const AW = 2048, AH = 1400, A = {
  tub: [0, 0, 2048, 360], plateTuk: [0, 370, 256, 128], plateTaxi: [266, 370, 256, 128], plateCar: [532, 370, 256, 128], sign: [798, 370, 384, 96], gauge: [1192, 370, 160, 160], vest: [1362, 370, 160, 192],
  lens: [1532, 370, 128, 128], tail: [1670, 370, 128, 128], free: [1810, 370, 160, 80], meter: [0, 570, 768, 110], grille: [780, 570, 384, 140], tread: [1174, 570, 256, 256], flap: [1440, 570, 160, 200], back: [0, 700, 700, 300],
  plateTuk1: [710, 780, 256, 128], plateTuk2: [976, 780, 256, 128], plateMoto1: [1242, 780, 256, 128], plateMoto2: [1508, 780, 256, 128], plateMoto3: [1774, 780, 250, 128], tub2: [0, 1030, 2048, 360] };
let atlasTex;
function atlas() {
  if (atlasTex) return atlasTex;
  const c = document.createElement('canvas'); c.width = AW; c.height = AH; const g = c.getContext('2d');
  const on = (n, f) => { const [x, y, w, h] = A[n]; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); f(w, h); g.restore(); };
  const text = (s, x, y, size, k, font = FONT.plate, w) => { g.font = `bold ${size}px ${font}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = k; g.fillText(s, x, y, w); };
  on('tub', (w, h) => {                                  // 옆판 → 뒤판 → 옆판
    g.lineWidth = 5; g.strokeStyle = '#e9c465';
    for (const x of [0, w]) { const s = x ? -1 : 1; g.beginPath(); g.moveTo(x, 118); g.bezierCurveTo(x + s * 230, 118, x + s * 330, 60, x + s * 560, 92); g.stroke();
      g.fillStyle = '#f1ead6'; g.beginPath(); g.moveTo(x, 74); g.bezierCurveTo(x + s * 240, 74, x + s * 340, 20, x + s * 600, 62); g.lineTo(x + s * 600, 76); g.bezierCurveTo(x + s * 340, 40, x + s * 240, 104, x, 104); g.fill(); }
    g.strokeRect(760, 44, 528, 118); g.lineWidth = 2; g.strokeRect(770, 54, 508, 98);
    text(RG.vehicle.text[0], 1024, 86, 58, '#f6edd2', FONT.main, 490); text(RG.vehicle.text[1] || '', 1024, 134, 25, '#e9c465', FONT.main, 490);
    for (let i = 0; i < 260; i++) { g.globalAlpha = .1 + r() * .3; g.fillStyle = r() < .5 ? '#9a8f80' : '#161616'; g.fillRect(r() * w, h * (.3 + .7 * sqrt(r())), 2 + r() * 14, 1 + r() * 1.5); } g.globalAlpha = 1;
  });
  on('tub2', (w, h) => {                                 // 거리의 다른 툭툭: 물결 띠와 다른 글자
    for (const [y, k, l] of [[96, '#f3ead2', 13], [118, '#d8a63a', 5]]) { g.strokeStyle = k; g.lineWidth = l; g.beginPath(); for (let x = 0; x <= w; x += 16) g.lineTo(x, y + sin(x / w * PI * 10) * 13 * (x > 720 && x < 1330 ? 0 : 1)); g.stroke(); }
    g.fillStyle = '#f3ead2'; g.fillRect(790, 40, 468, 116); text(RG.taxi.tuk[0], 1024, 82, 56, '#7a1a16', FONT.main, 440); text(RG.taxi.tuk[1] || '', 1024, 130, 25, '#7a1a16', FONT.main, 440);
    for (let i = 0; i < 260; i++) { g.globalAlpha = .1 + r() * .3; g.fillStyle = r() < .5 ? '#9a8f80' : '#161616'; g.fillRect(r() * w, h * (.3 + .7 * sqrt(r())), 2 + r() * 14, 1 + r() * 1.5); } g.globalAlpha = 1;
  });
  const plate = (n, bg, a, b) => on(n, (w, h) => { g.fillStyle = bg; g.fillRect(0, 0, w, h); g.strokeStyle = '#16161a'; g.lineWidth = 4; g.strokeRect(6, 6, w - 12, h - 12); text(a, w / 2, 48, 54, '#121216', undefined, w - 40); text(b, w / 2, 98, 25, '#121216', undefined, w - 24);
    for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(60,45,30,${r() * .2})`; g.fillRect(r() * w, r() * h, r() * 24, r() * 5); } });
  const PT = RG.plates, YL = RG.plates.colors[1] === '#dfb62f' ? '#e3b52a' : PT.colors[1], one = (k, i) => { const l = PT.list.filter(p => p[1] === k); return (l[i % (l.length || 1)] || PT.list[0] || [''])[0]; }, C = PT.city;
  plate('plateTuk', YL, PT.tuk[0], C); plate('plateTaxi', PT.colors[1], one(1, 0), C); plate('plateCar', '#dedfda', one(0, 0), C);
  plate('plateTuk1', YL, PT.tuk[1 % PT.tuk.length], C); plate('plateTuk2', YL, PT.tuk[2 % PT.tuk.length], C); PT.moto.concat(PT.moto, PT.moto).slice(0, 3).forEach((t, i) => plate('plateMoto' + (i + 1), i < 2 ? '#dedfda' : YL, t, C));
  on('sign', (w, h) => { g.fillStyle = '#fff3c0'; g.fillRect(0, 0, w, h); text(RG.taxi.sign, w / 2, h / 2 + 4, 80, '#b3120c', 'Arial', w - 60); });
  on('free', (w, h) => { g.fillStyle = '#140202'; g.fillRect(0, 0, w, h); text(RG.taxi.free, w / 2, h / 2, 56, '#ff2a14', undefined, w - 12); });
  on('meter', (w, h) => { text(RG.taxi.strip, w / 2, h / 2 + 4, 92, '#f4f1e6', 'Arial', w - 20); });
  on('gauge', (w) => { const m = w / 2; g.fillStyle = '#0b0d10'; g.beginPath(); g.arc(m, m, m, 0, 7); g.fill(); g.strokeStyle = '#e8e2c8'; g.lineWidth = 4;
    for (let i = 0; i <= 12; i++) { const a = 2.4 + i * .372, k = i % 2 ? 62 : 54; g.beginPath(); g.moveTo(m + cos(a) * k, m + sin(a) * k); g.lineTo(m + cos(a) * 72, m + sin(a) * 72); g.stroke(); }
    g.strokeStyle = '#ff4a26'; g.lineWidth = 5; g.beginPath(); g.moveTo(m, m); g.lineTo(m - 40, m + 20); g.stroke(); text('km/h', m, m + 44, 20, '#e8e2c8', 'Arial'); });
  on('vest', (w, h) => { g.fillStyle = '#f3efe2'; g.fillRect(14, 24, w - 28, 92); text('17', w / 2, 72, 84, '#1c2a66', 'Arial'); g.fillStyle = '#d9dcd2'; g.fillRect(0, 140, w, 20); });
  const rings = n => on(n, w => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, w); for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? 'rgba(0,0,0,.28)' : 'rgba(0,0,0,.05)'; if (n === 'lens') g.fillRect(i * 8, 0, 8, w); else for (let j = 0; j < 16; j++) if ((i + j) % 2) g.fillRect(i * 8, j * 8, 8, 8); }
    const q = g.createRadialGradient(w / 2, w / 2, 6, w / 2, w / 2, w * .7); q.addColorStop(0, 'rgba(0,0,0,0)'); q.addColorStop(1, 'rgba(0,0,0,.6)'); g.fillStyle = q; g.fillRect(0, 0, w, w); });
  rings('lens'); rings('tail');
  on('grille', (w, h) => { g.fillStyle = '#060708'; g.fillRect(0, 0, w, h); for (let y = 8; y < h; y += 22) { g.fillStyle = '#8d9399'; g.fillRect(0, y, w, 5); g.fillStyle = '#2a2d31'; g.fillRect(0, y + 5, w, 5); } });
  on('tread', w => { g.fillStyle = '#33363a'; g.fillRect(0, 0, w, w); for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) { g.save(); g.translate(i * 16 + 8, j * 16 + 8); g.rotate((i + j) % 2 ? .78 : -.78); g.fillStyle = '#62676c'; g.fillRect(-7, -2, 14, 4); g.fillStyle = '#15171a'; g.fillRect(-7, 2, 14, 1.5); g.restore(); } });
  on('flap', (w, h) => { g.fillStyle = '#141416'; g.fillRect(0, 0, w, h); g.strokeStyle = '#c9ccc9'; g.lineWidth = 4; g.strokeRect(12, 12, w - 24, h - 24); text('48', w / 2, h / 2, 74, '#d8d4c4', 'Arial'); });
  on('back', (w, h) => { g.strokeStyle = 'rgba(12,4,4,.7)'; g.lineWidth = 3; for (let i = -6; i < 16; i++) for (const s of [1, -1]) { g.beginPath(); g.moveTo(i * 70, s > 0 ? 0 : h); g.lineTo(i * 70 + h, s > 0 ? h : 0); g.stroke(); } });
  atlasTex = new THREE.CanvasTexture(c); atlasTex.colorSpace = THREE.SRGBColorSpace; atlasTex.premultiplyAlpha = true; atlasTex.anisotropy = 8;
  return atlasTex;
}
const BLANK = [2030 / AW, 1 - 1010 / AH];
const auv = (n, u, v) => { const [x, y, w, h] = A[n]; return [(x + 2 + u * (w - 4)) / AW, 1 - (y + 2 + (1 - v) * (h - 4)) / AH]; };

// ── 공용 재질 ──
let mats;
function materials() {
  if (mats) return mats;
  const body = new THREE.MeshStandardMaterial({ vertexColors: true }), glow = new THREE.MeshBasicMaterial({ vertexColors: true });
  body.userData.patch = body.onBeforeCompile = s => {                          // map으로 두면 노면 반사용 재질에서 투명한 칸이 검게 나와 uniform으로 넘김
    s.uniforms.uAtlas = { value: atlas() };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 surf; varying vec3 vS; varying vec3 vL; varying vec2 vT;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvS = surf; vL = position; vT = uv;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vS; varying vec3 vL; varying vec2 vT; uniform sampler2D uAtlas;')
      .replace('#include <color_fragment>', `vec4 tx = texture2D(uAtlas, vT); diffuseColor.rgb = vColor * (1. - tx.a) + tx.rgb;
        float n1 = sin(vL.x * 11. + sin(vL.z * 5.3) * 2.) * sin(vL.y * 14. + sin(vL.x * 6.1 + vL.z * 9.) * 1.7), n2 = sin(vL.z * 43. + n1 * 3.) * sin(vL.y * 37. + vL.x * 29.);
        float dust = smoothstep(.8, .18, vL.y + n1 * .04) * (.5 + .12 * n2) * (1. - min(vS.z, 1.));      // 아래쪽 흙먼지
        float cloth = smoothstep(.4, .58, vS.x);                                                       // 천·비닐은 얼룩지고 바램
        diffuseColor.rgb = mix(diffuseColor.rgb * (1. + .03 * n1 + cloth * (.09 * n1 + .05 * n2)), vec3(.075, .062, .048), dust * .45);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(vS.x + .05 * n1 + .03 * n2 + dust * .5, .05, 1.);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vS.y * (1. - dust * .8);')
      .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\nradiance *= 1. + 1.5 * vS.y + .9 * smoothstep(.42, .1, roughnessFactor);')   // 밤거리 불빛이 크롬·도장에 더 뚜렷이 비치게
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = diffuseColor.rgb * vS.z;');
  };
  const pane = (k, o) => new THREE.MeshStandardMaterial({ color: k, roughness: .05, metalness: 0, transparent: true, opacity: o, depthWrite: false, envMapIntensity: 1.6 });
  return mats = { body, glow, tint: pane('#0a1012', .52), clear: pane('#b9cfd2', .1) };
}

// ── 곡면 도구 ──
const _v = new THREE.Vector3();
class Kit {
  constructor(q = 1) { this.q = q; this.L = null; this.P = []; this.N = []; this.U = []; this.C = []; this.S = []; this.I = []; this.m = new THREE.Matrix4(); this.s('#ffffff'); }
  // 색, 거칠기, 금속, 발광
  s(k, ro = .5, me = 0, gl = 0) { this.k = typeof k === 'string' ? col(k) : k; this.f = [ro, me, gl]; return this; }
  n(a, lo = 3) { return max(lo, Math.round(a * this.q)); }
  in(m, f) { const o = this.m; this.m = o.clone().multiply(m); f(); this.m = o; }
  both(f) { f(1); this.in(new THREE.Matrix4().makeScale(-1, 1, 1), () => f(-1)); }
  vert(p, n, uv, k, f) { this.P.push(p[0], p[1], p[2]); this.N.push(n[0], n[1], n[2]); this.U.push(uv[0], uv[1]); this.C.push(k[0], k[1], k[2]); this.S.push(f[0], f[1], f[2]); return this.P.length / 3 - 1; }
  // f(u,v)로 정한 격자. 바깥쪽은 무게중심 또는 o.dir로 자동 판정
  grid(nu, nv, f, o = {}) {
    const W = nu + 1, V = [], N = [], F = [], c = [0, 0, 0];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { _v.set(...f(i / nu, j / nv, i, j)).applyMatrix4(this.m); V.push([_v.x, _v.y, _v.z]); N.push([0, 0, 0]); c[0] += _v.x; c[1] += _v.y; c[2] += _v.z; }
    c.forEach((x, i) => { c[i] = x / V.length; });
    const e = this.m.elements, d = o.dir && [e[0] * o.dir[0] + e[4] * o.dir[1] + e[8] * o.dir[2], e[1] * o.dir[0] + e[5] * o.dir[1] + e[9] * o.dir[2], e[2] * o.dir[0] + e[6] * o.dir[1] + e[10] * o.dir[2]];
    let sum = 0;
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = j * W + i, b = a + 1, g = a + W, h = g + 1, A = V[a], B = V[b], G = V[g], H = V[h];
      const p = [H[0] - A[0], H[1] - A[1], H[2] - A[2]], q = [G[0] - B[0], G[1] - B[1], G[2] - B[2]], n = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
      for (const x of [a, b, g, h]) { N[x][0] += n[0]; N[x][1] += n[1]; N[x][2] += n[2]; }
      sum += d ? n[0] * d[0] + n[1] * d[1] + n[2] * d[2] : n[0] * (A[0] + H[0] - 2 * c[0]) + n[1] * (A[1] + H[1] - 2 * c[1]) + n[2] * (A[2] + H[2] - 2 * c[2]);
    }
    const add = L => { const t = [0, 0, 0]; for (const i of L) for (let x = 0; x < 3; x++) t[x] += N[i][x]; for (const i of L) N[i] = t; };
    if (o.cu) for (let j = 0; j <= nv; j++) add([j * W, j * W + nu]);
    if (o.cv) for (let i = 0; i <= nu; i++) add([i, nv * W + i]);
    for (const j of [0, nv]) { const L = [...Array(W).keys()].map(i => j * W + i), z = V[L[0]]; if (L.every(i => hypot(V[i][0] - z[0], V[i][1] - z[1], V[i][2] - z[2]) < 1e-5)) add(L); }
    const lit = this.f[2] >= .6 && !o.uv, s = sum < 0 ? -1 : 1, base = lit ? { K: this.L ||= new Kit(), k: this.k.map(x => x * this.f[2]), f: this.f } : { K: this, k: this.k, f: this.f }, seen = new Map();
    const idx = (S, x) => {
      let M = seen.get(S); if (!M) seen.set(S, M = new Map()); if (M.has(x)) return M.get(x);
      const n = N[x], l = s / (hypot(...n) || 1), i = x % W, j = (x - i) / W, uv = o.uv ? o.uv(i / nu, j / nv, i, j) : BLANK, k = S.k || this.k;
      const id = S.K.vert(V[x], [n[0] * l, n[1] * l, n[2] * l], uv, o.tone ? o.tone(k, i / nu, j / nv, i, j) : k, S.f || this.f); M.set(x, id); return id;
    };
    const same = (a, b) => hypot(V[a][0] - V[b][0], V[a][1] - V[b][1], V[a][2] - V[b][2]) < 1e-6;
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const S = o.cell ? o.cell(i, j) : base; if (!S) continue; S.K ||= this;
      const a = j * W + i, b = a + 1, g = a + W, h = g + 1, out = (x, y, z) => { if (same(x, y) || same(y, z) || same(x, z)) return; S.K.I.push(idx(S, x), idx(S, s > 0 ? y : z), idx(S, s > 0 ? z : y)); };
      out(a, b, h); out(a, h, g);
    }
  }
  tube(pts, rad, o = {}) {
    const C = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)), !!o.loop, 'centripetal'), n = this.n(o.n || (pts.length - 1) * 4, pts.length > 2 ? pts.length : 1), seg = this.n(o.seg || 8);
    const straight = pts.length === 2 && !o.n, nn = straight ? 1 : n, L = []; let X = null;
    for (let i = 0; i <= nn; i++) {
      const t = i / nn, p = C.getPoint(t), d = C.getTangent(t);
      if (!X) X = new THREE.Vector3(abs(d.y) > .9 ? 1 : 0, abs(d.y) > .9 ? 0 : 1, 0); X = X.clone().addScaledVector(d, -X.dot(d)).normalize();
      const Y = new THREE.Vector3().crossVectors(d, X), R = typeof rad === 'function' ? rad(t) : rad; L.push([p, X, Y, R]);
    }
    if (!o.loop && !o.open) { L.unshift([...L[0].slice(0, 3), 0]); L.push([...L.at(-1).slice(0, 3), 0]); }
    const fl = o.flat || 1;
    this.grid(seg, L.length - 1, (u, v, i, j) => { const [p, x, y, R] = L[j], a = u * 2 * PI, c = cos(a) * R, s = sin(a) * R * fl; return [p.x + x.x * c + y.x * s, p.y + x.y * c + y.y * s, p.z + x.z * c + y.z * s]; }, { cu: 1, cv: o.loop, ...o.g });
  }
  // [반지름, 높이] 단면을 y축으로 회전. 같은 점을 두 번 쓰면 각진 모서리
  lathe(prof, seg, o = {}) { const n = this.n(seg, 6), a0 = o.a0 || 0, a1 = o.a1 ?? 2 * PI; this.grid(n, prof.length - 1, (u, v, i, j) => { const a = lerp(a0, a1, u); return [sin(a) * prof[j][0], prof[j][1], cos(a) * prof[j][0]]; }, { cu: a1 - a0 > 6.28, ...o }); }
  // z축을 따라 [z, y중심, 반폭, 반높이, 모서리 지수] 단면을 이은 덩어리
  loft(S, seg = 20, o = {}) {
    const n = this.n(seg, 6), Q = [[S[0][0], S[0][1], 0, 0, 2], ...S, [S.at(-1)[0], S.at(-1)[1], 0, 0, 2]];
    this.grid(n, Q.length - 1, (u, v, i, j) => this.sec(Q[j], u), { cu: 1, ...o });
  }
  sec([z, y, a, b, e = 2.5], u) { const t = u * 2 * PI, c = cos(t), s = sin(t); return [Math.sign(s) * abs(s) ** (2 / e) * a, y + Math.sign(c) * abs(c) ** (2 / e) * b, z]; }
  ball(x, y, z, a, b = a, c = a, nu = 10, nv = 7) { this.grid(this.n(nu, 5), this.n(nv, 3), (u, v) => { const p = v * PI, t = u * 2 * PI; return [x + a * sin(p) * sin(t), y - b * cos(p), z + c * sin(p) * cos(t)]; }, { cu: 1 }); }
  // 모서리가 둥근 상자
  rbox(w, h, d, R, x, y, z, rx = 0, ry = 0, rz = 0) {
    const H = [w / 2, h / 2, d / 2]; R = min(R, ...H); const soft = this.q > .5 && R > 0;
    this.in(T(x, y, z, rx, ry, rz), () => {
      for (let a = 0; a < 3; a++) for (const s of [-1, 1]) {
        const b = (a + 1) % 3, c = (a + 2) % 3, L = i => soft ? [-H[i], -H[i] + R, H[i] - R, H[i]] : [-H[i], H[i]], lb = L(b), lc = L(c), n = lb.length - 1, nm = new THREE.Matrix3().getNormalMatrix(this.m), ids = [];
        for (const pc of lc) for (const pb of lb) {
          const p = []; p[a] = s * H[a]; p[b] = pb; p[c] = pc; let N = [0, 0, 0]; N[a] = s;
          if (soft) { const q = p.map((x, i) => clamp(x, -H[i] + R, H[i] - R)); N = p.map((x, i) => x - q[i]); const l = hypot(...N) || 1; N = N.map(x => x / l); q.forEach((x, i) => { p[i] = x + N[i] * R; }); }
          const P = _v.set(...p).applyMatrix4(this.m).toArray(), Q = _v.set(...N).applyMatrix3(nm).normalize().toArray(); ids.push(this.vert(P, Q, BLANK, this.k, this.f));
        }
        const flip = (s < 0) !== (this.m.determinant() < 0);
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const p = j * (n + 1) + i, q = p + 1, t = p + n + 1, u = t + 1, o = [p, q, u, p, u, t].map(x => ids[x]); if (flip) [o[1], o[2], o[4], o[5]] = [o[2], o[1], o[5], o[4]]; this.I.push(...o); }
      }
    });
  }
  // atlas 그림판. face: 보는 방향
  decal(name, x, y, z, w, h, face = 'back', rx = 0) {
    const D = { back: [-1, 0, 0, -1], front: [1, 0, 0, 1], left: [0, -1, 1, 0], right: [0, 1, -1, 0] }[face];
    this.in(T(x, y, z, rx), () => this.grid(1, 1, (u, v) => [(u - .5) * w * D[0], (v - .5) * h, (u - .5) * w * D[1]], { dir: [D[2], 0, D[3]], uv: (u, v) => auv(name, u, v) }));
  }
  // 둥근 등: 크롬 테 + 렌즈 (+z 방향 기준)
  lamp(x, y, z, R, k, gl, back = false) {
    this.in(T(x, y, z, 0, back ? PI : 0, 0), () => {
      const n = this.n(18, 8); this.s('#c9cdd0', .16, 1);
      this.grid(n, 3, (u, v, i, j) => { const a = u * 2 * PI, p = [[R * 1.02, -.03], [R * 1.2, .004], [R * 1.12, .016], [R, .006]][j]; return [sin(a) * p[0], cos(a) * p[0], p[1]]; }, { cu: 1, dir: [0, 0, 1] });
      this.s(k, .12, 0, gl); this.grid(n, 2, (u, v, i, j) => { const a = u * 2 * PI, q = [R, R * .65, 0][j]; return [sin(a) * q, cos(a) * q, [.006, .02, .027][j]]; }, { cu: 1, dir: [0, 0, 1], tone: (k, u, v, i, j) => k.map(x => x * (j === 2 ? 1.25 : j ? .75 + .3 * (i % 2) : .5)) });
    });
  }
  build() {
    const g = new THREE.BufferGeometry(), a = (n, x, s) => g.setAttribute(n, new THREE.Float32BufferAttribute(x, s));
    a('position', this.P, 3); a('normal', this.N, 3); a('uv', this.U, 2); a('color', this.C, 3); a('surf', this.S, 3); g.setIndex(this.I); return g;
  }
}
// 단계별 상세도를 만들어 한 물체로 묶음: [상세도, 시작 거리]
function assemble(levels, draw, glass = 'tint') {
  const M = materials(), one = q => {
    const K = new Kit(q), G = new Kit(q), g = new THREE.Group(); draw(K, G);
    const m = new THREE.Mesh(K.build(), M.body); m.castShadow = m.receiveShadow = true; g.add(m);
    if (K.L) g.add(new THREE.Mesh(K.L.build(), M.glow));    // 등은 따로 두어야 젖은 노면에 비침
    if (G.I.length) { const p = new THREE.Mesh(G.build(), M[glass]); p.renderOrder = 2; g.add(p); }
    return g;
  };
  if (levels.length === 1) return one(levels[0][0]);
  const g = new THREE.Group(), L = new THREE.LOD(); for (const [q, d] of levels) L.addLevel(one(q), d, .08); g.add(L); return g;
}
const chrome = K => K.s('#d3d7da', .14, 1), steel = K => K.s('#8b9095', .38, .9), black = K => K.s('#121316', .55), rubber = K => K.s('#0e0e10', .88), paint = (K, k) => K.s(k, .2, .12);

// ── 바퀴: 축은 x, side는 바깥쪽 ──
function wheel(K, x, y, z, R, w, side = 1, kind = 'alloy') {
  const wire = kind === 'wire', b = wire ? .8 : .68, h = w / 2;
  K.in(T(x, y, z, 0, 0, -side * PI / 2), () => {
    rubber(K); K.lathe(K.q > .5 ? [[R * b, -h * .8], [R * .9, -h], [R * .985, -h * .7], [R, 0], [R * .985, h * .7], [R * .94, h * .93], [R * .84, h], [R * b, h * .8]] : [[R * b, -h], [R, -h * .6], [R, h * .6], [R * b, h]], 26, { dir: undefined });
    if (wire) {
      chrome(K); K.lathe([[R * b, -h * .8], [R * .76, -h * .3], [R * .76, h * .3], [R * b, h * .8]], 24); steel(K); K.lathe([[0, -.055], [.045, -.055], [.045, -.055], [.03, 0], [.045, .055], [.045, .055], [0, .055]], 10);
      if (K.q > .5) for (let i = 0; i < 16; i++) { const a = i / 16 * 2 * PI, c = a + (i % 2 ? .5 : -.5), s = i % 4 < 2 ? 1 : -1; K.tube([[sin(a) * .042, s * .045, cos(a) * .042], [sin(c) * R * .77, 0, cos(c) * R * .77]], .0028, { seg: 3, open: 1 }); }
      else { K.s('#3a3d40', .5, .6); K.lathe([[0, .01], [R * .77, .01]], 12, { dir: [0, 1, 0] }); K.lathe([[0, -.01], [R * .77, -.01]], 12, { dir: [0, -1, 0] }); }
      return;
    }
    if (kind === 'steel') { K.s('#8d9296', .36, .85); K.lathe([[R * b, h * .8], [R * .64, h * .84], [R * .6, h * .4], [R * .46, h * .3], [R * .36, h * .62], [R * .24, h * .7], [R * .24, h * .7], [R * .2, h * .95], [0, h * 1.02]], 24, { dir: [0, 1, 0] });
      if (K.q > .5) { K.s('#0b0b0c', .8); for (let i = 0; i < 6; i++) { const a = i / 6 * 2 * PI; K.ball(sin(a) * R * .5, h * .38, cos(a) * R * .5, .017, .006, .017, 5, 3); } }
      return; }
    K.s('#8f9498', .3, .85); K.lathe([[R * b, h * .8], [R * .645, h * .86], [R * .62, h * .5], [R * .6, -h * .2]], 24, { dir: [0, 1, 0] });
    K.s('#101113', .7, .3); K.lathe([[R * .62, -h * .1], [0, -h * .1]], 14, { dir: [0, 1, 0] });
    K.s('#aeb3b7', .26, .85); K.lathe([[R * .16, h * .3], [R * .15, h * .75], [0, h * .8]], 10, { dir: [0, 1, 0] });
    for (let i = 0; i < 5; i++) for (const s of K.q > .5 ? [-1, 1] : [0]) { const a = i / 5 * 2 * PI, e = a + s * .16, t = K.q > .5 ? .018 : .045;
      K.grid(3, 1, (u, v, p) => { const o = [-1, -.6, .6, 1][p] * t, yy = [h * .1, 0, 0, h * .1][p], c = v ? e : a + s * .1, q = v ? R * .635 : R * .1; return [sin(c) * q + cos(c) * o, h * lerp(.72, .74, v) - yy * 2.4, cos(c) * q - sin(c) * o]; }, { dir: [0, 1, 0] }); }
  });
}

// ── 사람 ──
function headShape(t, dy) {                                // t: 앞=0 기준 각도
  const c = sqrt(max(0, 1 - dy * dy)); let x = sin(t) * c * .074, y = dy * .116, z = cos(t) * c * .094; const f = max(0, cos(t));
  if (dy < 0) { x *= 1 - .24 * abs(dy) ** 1.4; z += f * .012 * abs(dy) - (1 - f) * .012 * abs(dy) * c; } else if (z < 0) z *= 1.1;
  const a = Math.atan2(sin(t), cos(t)); z += Math.exp(-((a / .17) ** 2)) * (.022 * max(0, 1 - abs(dy + .2) / .26) + .006 * Math.exp(-(((dy + .55) / .1) ** 2)));
  z -= .008 * Math.exp(-(((abs(a) - .42) / .16) ** 2) - ((dy - .06) / .13) ** 2);
  return [x, y, z];
}
function head(K, skin, { helmet, gray } = {}) {
  const nu = K.n(20, 8), nv = K.n(16, 6), dir = (u, v) => [u * 2 * PI, -cos(v * PI)];
  K.s(skin, .62); K.grid(nu, nv, (u, v) => headShape(...dir(u, v)), { cu: 1, tone: (k, u, v) => { const [t, d] = dir(u, v), a = abs(Math.atan2(sin(t), cos(t))); const lip = Math.exp(-((a / .3) ** 2) - ((d + .5) / .07) ** 2), eye = Math.exp(-(((a - .42) / .2) ** 2) - ((d - .08) / .1) ** 2); return [k[0] * (1 - eye * .35), k[1] * (1 - lip * .35 - eye * .4), k[2] * (1 - lip * .25 - eye * .4)]; } });
  if (K.q > .5) K.both(() => { K.s(skin, .6); K.in(T(.077, -.008, -.006, 0, -.35, .12), () => { K.ball(0, 0, 0, .012, .032, .019, 8, 6); K.ball(.006, .003, 0, .008, .022, .012, 6, 4); });
    K.s('#d8d2c8', .3); K.ball(.032, .009, .078, .012, .0065, .008, 6, 4); K.s('#120c08', .2); K.ball(.032, .009, .0845, .0055, .0055, .003, 5, 3); K.s('#17110d', .9); K.tube([[.016, .026, .092], [.034, .031, .087], [.05, .025, .074]], .0035, { seg: 4, n: 3 }); });
  if (helmet) {
    paint(K, helmet); const n = K.n(22, 8);
    K.grid(n, K.n(9, 4), (u, v) => { const t = u * 2 * PI, f = cos(t), lo = f > .25 ? .3 : f > -.1 ? lerp(-.3, .3, clamp((f + .1) / .35)) : -.42, d = lerp(lo, 1, v), c = sqrt(max(0, 1 - d * d)); return [sin(t) * c * .118, .012 + d * .15, -.008 + cos(t) * c * .143]; }, { cu: 1, dir: undefined });
    black(K); K.grid(n, 1, (u, v) => { const t = u * 2 * PI, f = cos(t), lo = f > .25 ? .3 : f > -.1 ? lerp(-.3, .3, clamp((f + .1) / .35)) : -.42, c = sqrt(1 - lo * lo), q = v ? .9 : 1.02; return [sin(t) * c * .118 * q, .012 + lo * .15 - v * .004, -.008 + cos(t) * c * .143 * q]; }, { cu: 1, dir: [0, -1, 0] });
    K.s('#15181b', .1, .3); K.grid(K.n(10, 4), 2, (u, v) => { const t = lerp(-1.15, 1.15, u); return [sin(t) * .124, .06 - v * .05, -.004 + cos(t) * (.148 + v * .012)]; }, { dir: [0, 0, 1] }); return;
  }
  // 짧은 머리: 이마·귀·뒷목 선을 따라 덮음
  K.s(gray ? '#4a4744' : '#14100e', .78); const hn = K.n(26, 9), hv = K.n(8, 3);
  K.grid(hn, hv, (u, v) => { const t = u * 2 * PI, f = cos(t), lo = f > .55 ? .6 : f > .1 ? lerp(.12, .6, (f - .1) / .45) : f > -.35 ? .12 : lerp(.12, -.62, clamp((-f - .35) / .4)), d = min(1, lerp(lo, 1, v)), p = headShape(t, d), g = v < .01 ? 1 : 1.07 + .05 * sin(v * 3) + .012 * sin(t * 9 + v * 11) + .01 * sin(t * 17 - v * 7); return [p[0] * g, p[1] * lerp(1, 1.1, clamp(v * 3)), p[2] * g]; }, { cu: 1, tone: (k, u, v) => { const s = .8 + .45 * abs(sin(u * 61 + v * 5)); return k.map(x => x * s); } });
}
// p: hip·hand·knee·foot는 +x쪽 좌표, bar는 손잡이 방향
function person(K, p) {
  const { hip: [, hy, hz], lean = .1, shirt, pants = '#22252d', skin = '#9a6440' } = p, cloth = k => K.s(k, .92), F = T(0, hy, hz, lean), fine = K.q > .5;
  const at = (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(F).toArray();
  K.in(F, () => {
    const S = [[-.07, .0, .165, .125], [-.02, 0, .172, .128], [.06, -.005, .158, .116], [.15, -.008, .15, .108], [.25, -.004, .162, .112], [.35, 0, .178, .114], [.43, -.006, .186, .104], [.485, -.012, .168, .085], [.52, -.016, .118, .07], [.545, -.014, .07, .06]];
    cloth(shirt); K.grid(K.n(26, 8), S.length - 1, (u, v, i, j) => {
      const [y, z, a, b] = S[j], t = u * 2 * PI, s = sin(t), c = cos(t), low = clamp(1 - y / .3), wr = fine ? low * (.006 * sin(t * 7 + y * 46) + .005 * sin(t * 3 - y * 62)) + .004 * sin(t * 4 + y * 25) * clamp((.45 - y) * 5) : 0, blade = c < 0 ? .01 * Math.exp(-(((abs(s) - .5) / .2) ** 2) - ((y - .37) / .07) ** 2) : 0;
      const sp = c < 0 ? -.007 * Math.exp(-((s / .15) ** 2)) * clamp(y * 4) : 0; return [Math.sign(s) * abs(s) ** .84 * (a + wr), y, z + Math.sign(c) * abs(c) ** .84 * (b + wr + blade + sp)];
    }, { cu: 1, tone: (k, u, v) => { const t = u * 2 * PI, y = S[Math.round(v * (S.length - 1))][0], s = 1 - .13 * abs(sin(t * 3.5 + y * 30)) * clamp(1.2 - y * 2) - (p.sweat ? .12 * Math.exp(-((sin(t) / .3) ** 2)) * (cos(t) < 0 ? 1 : 0) * clamp(y * 3) : 0); return k.map(x => x * s); } });
    K.s(skin, .62); K.tube([[0, .49, -.012], [0, .57, -.004], [0, .64, .004]], t => lerp(.056, .049, t), { seg: 12, n: 3, open: 1 });
    if (fine) {                                             // 깃과 어깨 봉제선
      cloth(shirt); K.grid(16, 3, (u, v, i, j) => { const t = lerp(-2.75, 2.75, u) + PI, q = [.058, .06, .07, .076][j], y = [.535, .572, .575, .54][j]; return [sin(t) * q * 1.05, y - .025 * max(0, cos(t)), -.014 + cos(t) * q]; }, { dir: [0, 1, 0], tone: k => k.map(x => x * 1.12) });
      if (p.vest) { K.s(p.vest, .85); K.grid(20, 7, (u, v, i, j) => { const t = u * 2 * PI, y = lerp(.0, .515, v), a = curve(S.map(q => [q[0], q[2]]))(y) + .013, b = curve(S.map(q => [q[0], q[3]]))(y) + .017, s = sin(t), c = cos(t); return [Math.sign(s) * abs(s) ** .84 * a, y, -.004 + Math.sign(c) * abs(c) ** .84 * b]; }, { cu: 1 });
        K.decal('vest', 0, .3, -.139, .2, .22, 'back', -.02); }
    }
    K.in(T(0, .7, .012, p.nod || -lean * .8, p.turn || 0), () => head(K, skin, p));
  });
  K.both(side => {
    const sh = at(.165, .455, -.01), hd = side < 0 && p.handL ? p.handL : p.hand, m = mix3(sh, hd, .48), el = [m[0] + .075, m[1] - .1, m[2] - .03];
    cloth(p.vest && fine ? p.shirt : shirt); const cut = mix3(sh, el, .66), over = at(.1, .47, -.012);
    K.tube([over, sh, mix3(sh, el, .35), cut], curve([[0, .03], [.3, .06], [.65, .058], [1, .06]]), { seg: 12, n: 6, open: 1, g: { tone: (k, u, v) => k.map(x => x * (1 - .14 * abs(sin(u * 9 + v * 13)))) } });
    if (p.long) K.tube([mix3(sh, el, .5), el, mix3(el, hd, .5), mix3(el, hd, .9)], curve([[0, .056], [.4, .05], [1, .036]]), { seg: 10, n: 8, g: { tone: (k, u, v) => k.map(x => x * (1 - .16 * abs(sin(u * 7 + v * 21)))) } });
    K.s(skin, .6); K.tube([mix3(sh, el, .45), mix3(sh, el, .8), el, mix3(el, hd, .35), mix3(el, hd, .92)], curve([[0, .044], [.35, .041], [.5, .04], [.68, .041], [1, .025]]), { seg: 10, n: 9 });
    K.in(T(hd[0], hd[1], hd[2], 0, 0, p.barTilt || 0), () => {
      if (!fine) return K.ball(0, .012, -.01, .045, .035, .045);
      K.ball(0, .016, -.03, .042, .02, .042, 10, 6);
      for (let i = 0; i < 4; i++) { const x = -.03 + i * .02; K.tube([[x, .03, -.012], [x, .034, .014], [x, .014, .034], [x, -.014, .03], [x, -.026, .008]], .0098, { seg: 6, n: 6 }); }
      K.tube([[-.035, .01, -.04], [-.042, -.016, -.02], [-.036, -.026, .006]], .011, { seg: 6, n: 4 });
    });
    const h = [.088, hy - .01, hz + .03], kn = p.knee, ft = p.foot, an = [ft[0], ft[1] + .085, ft[2] - .03];
    cloth(pants); K.tube([[h[0], h[1], h[2] - .05], mix3(h, kn, .4), kn, mix3(kn, an, .35), mix3(kn, an, .92)], curve([[0, .095], [.25, .088], [.5, .066], [.7, .06], [1, .05]]), { seg: 12, n: 11, g: { tone: (k, u, v) => k.map(x => x * (1 - .2 * abs(sin(u * 8 + v * 24)))) } });
    K.s(skin, .6); K.tube([mix3(kn, an, .8), an], .034, { seg: 8 });
    K.s(p.shoe || '#1a1613', .7); K.in(T(ft[0], ft[1], ft[2], 0, .12), () => K.loft([[-.1, .035, .028, .034], [-.06, .042, .038, .042], [.02, .036, .042, .036], [.09, .028, .046, .026], [.135, .022, .034, .018]], 12, {}));
  });
}
// 예전 형식(Batch)에도 앉은 사람을 넣을 수 있게 유지
export function rider(B, y, z, shirt) {
  const K = new Kit(.7); person(K, { hip: [0, y, z], shirt, hand: [.3, y + .28, z + .42], knee: [.2, y + .04, z + .4], foot: [.18, y - .44, z + .36] });
  for (const i of K.I) B.vert(K.P.slice(i * 3, i * 3 + 3), K.N.slice(i * 3, i * 3 + 3), 0, 0, K.C.slice(i * 3, i * 3 + 3));
}

// ── 승용차 ──
const HW = .88, carW = curve([[-2.2, .8], [-1.7, .865], [-1, HW], [1, HW], [1.7, .865], [2.2, .8]]), carP = curve([[.18, .93], [.32, .975], [.5, .99], [.66, .994], [.765, 1.006], [.8, .985], [.88, .968], [1, .94]]);
const sideX = (z, y) => carW(z) * carP(y), deck = curve([[-2.2, .985], [-1.75, 1.02], [-1.45, 1.0], [-1, .955], [0, .935], [.8, .95], [1.1, .95], [1.6, .885], [2, .79], [2.25, .71]]);
const zF = (x, y) => 2.27 - .34 * (abs(x) / HW) ** 3.5 - .8 * max(0, y - .52) ** 2 - .6 * max(0, .42 - y) ** 2, zR = (x, y) => -2.27 + .2 * (abs(x) / HW) ** 4 + .5 * max(0, y - .62) ** 2 + .6 * max(0, .42 - y) ** 2;
const WF = 1.38, WR = -1.32, RA = .385, SILL = .21;
export function makeCar(body, top, taxi, quick = false) {
  const dark = !taxi && r() < .5;
  return assemble(quick ? [[.4, 0]] : [[.8, 0], [.4, 20]], (K, G) => {
    const fine = K.q > .5, two = top !== body, P = { k: col(body), f: [.2, .12, 0] }, Q = { k: col(top), f: [.2, .12, 0] }, D = { k: col('#101114'), f: [.6, 0, 0] };
    // 차체: 바퀴 아치를 따라 아랫선이 올라감
    const arch = c => (fine ? [-1, -.999, -.93, -.78, -.55, -.28, 0, .28, .55, .78, .93, .999, 1] : [-1, -.999, -.7, 0, .7, .999, 1]).map(t => c + t * RA);
    const zs = [...(fine ? [-1.8] : []), ...arch(WR), -.7, ...(fine ? [-.45] : []), -.1, ...(fine ? [.25] : []), .6, ...arch(WF), 1.79];
    const yb = z => { for (const c of [WR, WF]) { const d = abs(z - c); if (d < RA * .9995) return .33 + sqrt(RA * RA - d * d); } return SILL; };
    const sf = fine ? [0, .12, .34, .6, .82, .885, 1] : [0, .45, 1], half = z => { const b = yb(z), d = deck(z), t = d - .075, w = carW(z); return [...sf.map(f => { const y = lerp(b, t, f); return [sideX(z, y), y]; }), [w * .925, d - .035], [w * .84, d - .012], ...(fine ? [[w * .5, d + .008]] : []), [0, d + .014]]; };
    const ring = z => { const h = half(z); return [...h, ...h.slice(0, -1).reverse().map(([x, y]) => [-x, y])]; };
    const caps = fine ? [.985, .94, .82, .6, .3, 0] : [.94, 0], rows = [], N = ring(0).length;
    const end = (zc, zf, f) => { const R0 = ring(zc), e = ring(f > 0 ? 2.05 : -2.05), out = []; for (const t of fine ? [.5, .85, 1] : [1]) out.push(R0.map((p, i) => { const x = lerp(p[0], e[i][0], t), y = lerp(p[1], e[i][1], t); return [x, y, lerp(zc, zf(e[i][0], e[i][1]) - f * .035, t)]; }));
      for (const s of caps) out.push(e.map(([x, y]) => { const X = x * s, Y = lerp(SILL, y, s); return [X, Y, zf(X, Y) - (s > .96 ? f * .012 : 0)]; })); return out; };
    rows.push(...end(zs[0], zR, -1).reverse(), ...zs.map(z => ring(z).map(([x, y]) => [x, y, z])), ...end(zs.at(-1), zF, 1));
    const S = sf.length - 1, off = caps.length + (fine ? 3 : 1), cab = z => z > -1.45 && z < 1.05;
    K.grid(N - 1, rows.length - 1, (u, v, i, j) => rows[j][i], { cell: (i, j) => { const up = i >= S && i < N - 1 - S, inn = i > S + 1 && i < N - 2 - S, z = zs[j - off]; return inn && z !== undefined && cab(z) && cab(zs[j - off + 1] ?? 9) ? D : up && two ? Q : P; } });
    black(K); K.grid(1, 1, (u, v) => [lerp(-.8, .8, u), .24, lerp(-2.1, 2.1, v)], { dir: [0, -1, 0] });
    K.both(s => {
      for (const c of [WR, WF]) {
        wheel(K, .765, .335, c, .338, .205);
        K.s('#08080a', .95); K.grid(K.n(12, 5), 1, (u, v) => { const a = u * PI; return [lerp(.45, sideX(c, .5) - .012, v), .33 + sin(a) * RA * .995, c + cos(a) * RA * .995]; }, { dir: [0, -1, 0] }); K.grid(K.n(12, 5), 1, (u, v) => { const a = u * PI; return [.5, .33 + sin(a) * RA * v, c + cos(a) * RA * v]; }, { dir: [1, 0, 0] });
        if (fine) { K.s(body, .25, .12); K.tube([...Array(9).keys()].map(i => { const a = i / 8 * PI, y = .33 + sin(a) * RA; return [sideX(c, y) - .004, y, c + cos(a) * RA]; }), .011, { seg: 5, n: 14 }); }
      }
      const strip = (z0, z1, y0, y1, d, n = 4) => K.grid(fine ? n : 1, 2, (u, v) => { const z = lerp(z0, z1, u), y = lerp(y0, y1, v); return [sideX(z, y) + d, y, z]; }, { dir: [1, 0, 0] });
      K.s('#0d0e10', .6); strip(WR + RA + .01, WF - RA - .01, SILL, .3, .005);
      if (fine) {
        K.s('#050506', .8); const seam = (za, zb, ya, yb2) => K.grid(6, 1, (u, v) => { const y = lerp(ya, yb2, u), z = lerp(za, zb, u) + (v - .5) * .009; return [sideX(z, y) + .0025, y, z]; }, { dir: [1, 0, 0] });
        seam(.93, .98, .3, .87); seam(-.27, -.27, .3, .865); seam(-.93, -1.16, .72, .9);
        K.grid(10, 1, (u, v) => { const z = lerp(-.9, .93, u), y = .305 + (v - .5) * .008; return [sideX(z, y) + .008, y, z]; }, { dir: [1, 0, 0] });
        two ? K.s(top, .25, .1) : chrome(K); for (const z of [-.14, -.98]) { K.rbox(.028, .026, .17, .01, sideX(z, .8) + .016, .8, z - .02); }
        K.s('#2a2c30', .5); strip(-.9, .92, .5, .525, .006, 8);
        paint(K, taxi ? top : body); K.in(T(.86, 1.005, .72, 0, -.15), () => K.loft([[-.07, 0, .085, .052, 3], [-.02, 0, .1, .064, 3], [.04, .002, .085, .052], [.075, .004, .045, .028]], 12));
        K.s('#8fa0ab', .06, 1); K.rbox(.15, .085, .006, 0, .86, 1.005, .643, 0, -.15); black(K); K.tube([[.7, .955, .74], [.8, .985, .73]], .022, { seg: 6 });
      }
      if (taxi) paint(K, body); if (taxi) K.grid(fine ? 6 : 1, 2, (u, v) => { const uu = s > 0 ? u : 1 - u, z = lerp(.86, -.86, u), y = lerp(.57, .74, v); return [sideX(z, y) + .004, y, z]; }, { dir: [1, 0, 0], uv: (u, v) => auv('meter', s > 0 ? u : 1 - u, v), cell: null });
      // 앞뒤 등
      const pf = (z, x0, x1, y0, y1, d, n = 5, o = {}) => K.grid(fine ? n : 1, fine ? 3 : 1, (u, v) => { const x = lerp(x0, x1, u), y = lerp(typeof y0 === 'function' ? y0(u) : y0, typeof y1 === 'function' ? y1(u) : y1, v); return [x, y, z(x, y) + d]; }, { dir: [0, 0, Math.sign(d)], ...o });
      K.s('#0a0b0d', .15, .3); pf(zF, .4, .8, u => .575 + u * .035, u => .665 + u * .035, .01); chrome(K);
      if (fine) { K.s('#fff0d2', .2, 0, 3.2); K.ball(.54, .628, zF(.54, .628) + .006, .036, .032, .012, 12, 5); K.s('#dfe8ff', .2, 0, 1.6); pf(zF, .62, .78, u => .642 + u * .012, u => .66 + u * .012, .016); K.s('#ff9020', .3, 0, .25); pf(zF, .64, .78, u => .6 + u * .012, u => .632 + u * .012, .015); black(K); pf(zF, .52, .74, .33, .42, .006); K.s('#cfd6da', .15, .6); K.ball(.62, .375, zF(.62, .375) + .01, .03, .03, .01, 10, 4); }
      else { K.s('#fff0d2', .2, 0, 3); pf(zF, .46, .62, .595, .66, .016); }
      K.s('#e80a06', .15, 0, 1); pf(zR, .5, .815, .76, .87, -.012); 
      if (fine) { K.s('#5c0a07', .12, 0, .1); pf(zR, .44, .8, u => .7 + u * .02, .76, -.012); K.s('#d9dcdc', .15); pf(zR, .47, .58, .715, .745, -.017); K.s('#7a0805', .2); pf(zR, .5, .7, .36, .39, -.01); }
    });
    const ff = (z, x, y0, y1, d, o) => K.grid(fine ? 8 : 1, fine ? 2 : 1, (u, v) => { const X = lerp(-x, x, u), y = lerp(y0, y1, v); return [X, y, z(X, y) + d]; }, { dir: [0, 0, Math.sign(d)], ...o });
    black(K); ff(zF, .38, .565, .655, .008, { uv: (u, v) => auv('grille', u, v * .7) }); ff(zF, .5, .27, .43, .006, { uv: (u, v) => auv('grille', u, v) }); chrome(K); if (fine) K.tube([...Array(7).keys()].map(i => { const x = (i / 6 - .5) * .78; return [x, .662, zF(x, .662) + .008]; }), .008, { seg: 5 });
    K.s('#141518', .6); ff(zR, .62, SILL + .01, .31, -.008); K.decal(taxi ? 'plateTaxi' : 'plateCar', 0, .78, zR(0, .78) - .014, .34, .16); K.decal(taxi ? 'plateTaxi' : 'plateCar', 0, .475, zF(0, .475) + .016, .34, .15, 'front');
    if (fine) { K.s('#050506', .8); for (const y of [.665, .955]) K.grid(10, 1, (u, v) => { const x = lerp(-.8, .8, u), Y = y + (v - .5) * .009; return [x * (y > .9 ? .94 : .99), Y, zR(x * .97, Y) - .004]; }, { dir: [0, 0, -1] }); chrome(K); K.tube([[-.24, .885, zR(0, .885) - .008], [.24, .885, zR(0, .885) - .008]], .012, { seg: 6 }); steel(K); K.tube([[.5, .23, -2.0], [.5, .22, -2.27]], .026, { seg: 10 }); }
    // 유리칸: [아래 x,z, 위 x,z, 다음 칸 종류]
    const H = [[0, 1.13, 0.000, .34, 'g'], [.34, 1.105, 0.293, .325, 'g'], [.6, 1.0, 0.512, .27, 'g'], [.685, .9, 0.577, .2, 'a'], [.725, .8, 0.606, .12, 't'], [.732, .77, 0.610, .1, 'g'], [.748, .3, 0.627, -.04, 'g'], [.75, -.21, 0.632, -.2, 'b'], [.75, -.32, 0.632, -.3, 'g'], [.742, -.75, 0.627, -.6, 'g'], [.722, -1.1, 0.608, -.84, 't'], [.718, -1.13, 0.604, -.87, 'a'], [.68, -1.4, 0.570, -1.02, 'a'], [.61, -1.52, 0.512, -1.1, 'g'], [.34, -1.61, 0.293, -1.15, 'g'], [0, -1.63, 0.000, -1.16, 'g']];
    const loop = [...H, ...H.slice(1, -1).reverse().map(([a, b, c, d, t], i, L) => [-a, b, -c, d, t])], tags = [...H.slice(0, -1).map(h => h[4]), ...H.slice(0, -1).reverse().map(h => h[4])]; loop.push(loop[0]);
    const hs = fine ? [0, .06, .3, .6, .9, 1] : [0, .06, .9, 1], ro = fine ? [.94, .8, .5, 0] : [.8, 0], Rf = { k: col(top), f: [.2, .12, 0] }, GL = fine ? { K: G } : { k: col('#0b1013'), f: [.06, .2, 0] };
    K.grid(loop.length - 1, hs.length - 1 + ro.length, (u, v, i, j) => { const [a, b, c, d] = loop[i]; if (j < hs.length) { const h = hs[j], bl = sin(h * PI) * .022, x = lerp(a, c, h), z = lerp(b, d, h); return [x + Math.sign(x) * bl * (abs(x) > .5 ? 1 : 0), lerp(deck(b) - .03 - .05 * (a / .75) ** 2, 1.445 - .03 * (a / .75) ** 2, h), z + (abs(x) < .5 ? Math.sign(z + .4) * bl : 0)]; } const q = ro[j - hs.length]; return [c * q, lerp(1.505, 1.445 - .03 * (a / .75) ** 2, q ** 2.6), lerp(-.4, d, q)]; },
      { cu: 1, cell: (i, j) => { const t = tags[i]; if (j >= hs.length - 1) return Rf; if (j === 0) return D; if (j === hs.length - 2) return t === 'g' ? D : Rf; return t === 'g' ? GL : t === 'a' ? Rf : D; } });
    if (fine) {                                             // 실내
      const seat = dark ? '#2b2522' : '#3a3d42'; K.s(seat, .85); const q0 = K.q; K.q = .5;
      for (const x of [-.36, .36]) { K.rbox(.46, .4, .13, .05, x, 1.05, -.18, -.2); K.rbox(.25, .15, .09, .04, x, 1.29, -.23, -.12); }
      K.rbox(1.16, .3, .14, .05, 0, 1.02, -1.02, -.3); for (const x of [-.36, .36]) K.rbox(.22, .1, .07, .03, x, 1.2, -1.08); black(K); K.rbox(1.3, .1, .3, .04, 0, .96, .8); K.q = q0;
      K.in(T(-.36, 1.17, .5, -.45), () => K.tube([...Array(10).keys()].map(i => [sin(i / 10 * 2 * PI) * .175, cos(i / 10 * 2 * PI) * .175, 0]), .014, { loop: 1, seg: 6, n: 14 }));
      K.in(T(-.36, .735, -.04), () => { const q = K.q; K.q = .55; K.s(taxi ? '#a9b8c8' : '#d8d4c8', .9); K.loft([[-.1, .36, .17, .15], [0, .38, .19, .19], [.1, .36, .15, .14]], 10); K.s('#9a6440', .65); K.tube([[0, .5, -.02], [0, .6, -.01]], .05, { seg: 8 }); K.in(T(0, .585, 0, 0, 0, 0, .92), () => head(K, '#9a6440')); K.both(() => { K.s('#9a6440', .65); K.tube([[.17, .42, 0], [.23, .33, .2], [.13, .5, .5]], .035, { seg: 7, n: 5 }); }); K.q = q; });
      K.s('#0c0d0f', .3); K.rbox(.24, .06, .03, .015, 0, 1.33, .28); K.s('#111214', .7); for (const x of [-.5, .12]) K.tube([[x, .957, 1.1], [x + .42, 1.03, .985]], .006, { seg: 4 });
      if (taxi) { K.s('#ffffff', .5, 0, 1.5); K.decal('free', .32, 1.03, .955, .2, .1, 'front', -.5); }
    }
    if (taxi) { black(K); K.rbox(.56, .03, .2, .01, 0, 1.512, -.36); K.s('#ffe9a0', .4, 0, 1.25); K.loft([[-.46, 1.595, .25, .07, 5], [-.44, 1.595, .265, .08, 5], [-.28, 1.595, .265, .08, 5], [-.26, 1.595, .25, .07, 5]], 16); K.decal('sign', 0, 1.595, -.463, .42, .105); K.decal('sign', 0, 1.595, -.257, .42, .105, 'front'); }
    else if (fine) { black(K); K.tube([[0, 1.485, -1.0], [0, 1.585, -1.12]], t => .012 * (1 - t * .7), { seg: 6 }); }
  });
}

// ── 오토바이 (언더본) ──
// o.plate 번호판, o.empty 세워 둔 빈 차, o.q [가까운, 먼] 정밀도
export function makeMoto(body, shirt, o = {}) {
  const plate = o.plate || 'plateCar', [qa, qb] = o.q || [.62, .34];
  const helmet = pick(r, ['#e8e8e8', '#c5221c', '#1b1b1f', '#2557a0']), taxi = /e8842a/.test(shirt);
  const g = assemble([[qa, 0], [qb, 17]], K => {
    const fine = K.q > .5, ZF = .64, ZR = -.6; wheel(K, 0, .29, ZF, .29, .085, 1, 'wire'); wheel(K, 0, .29, ZR, .29, .095, 1, 'wire');
    if (o.empty) { steel(K); K.tube([[.08, .3, -.06], [.24, .03, -.1]], .011, { seg: 5 }); K.rbox(.05, .012, .04, .004, .245, .03, -.1); }
    const guard = (z, a0, a1, R, w) => K.grid(K.n(14, 5), fine ? 4 : 2, (u, v) => { const a = lerp(a0, a1, u), q = v * 2 - 1, RR = R - .035 * q * q * abs(q); return [q * w, .29 + sin(a) * RR, z + cos(a) * RR]; }, { dir: [0, 1, 0] });
    paint(K, body); guard(ZF, .25, 2.75, .335, .062); black(K); guard(ZR, .9, 3.0, .345, .07);
    steel(K); K.both(() => { K.tube([[.062, .29, ZF], [.062, .62, ZF - .1]], .017, { seg: 7 }); K.tube([[.09, .3, ZR], [.1, .66, ZR + .06]], .026, { seg: 7 }); K.tube([[.075, .29, ZR], [.07, .36, -.12]], .017, { seg: 6 }); });
    if (fine) { K.s('#c33a22', .4, .3); K.both(() => { for (let i = 0; i < 5; i++) K.in(T(.096, .42 + i * .045, ZR + .02 + i * .007, 0, 0, .1), () => K.lathe([[.036, -.008], [.038, 0], [.036, .008]], 9)); }); }
    // 앞가리개
    paint(K, body); K.both(() => { const f = (d) => (u, v) => { const y = lerp(.42, .93, u), w = curve([[.42, .05], [.55, .13], [.75, .2], [.93, .13]])(y), x = lerp(.03, w, v); return [x, y, lerp(.42, .5, v * 0) - (y - .42) * .16 - v * v * .16 + d]; }; K.grid(6, 4, f(0), { dir: [.3, 0, 1] }); K.s('#1a1b1e', .6); K.grid(6, 4, f(-.012), { dir: [-.3, 0, -1] }); paint(K, body); });
    paint(K, body); K.loft([[.3, .78, .05, .16, 2.4], [.38, .76, .085, .2, 2.4], [.46, .74, .07, .2, 2.2], [.5, .73, .035, .15, 2]], 14);
    K.tube([[0, .8, .36], [0, .56, .24], [0, .48, .02], [0, .56, -.2]], curve([[0, .06], [.5, .058], [1, .075]]), { seg: 10, n: 10 });
    K.loft([[-.9, .8, .03, .025, 2], [-.84, .78, .07, .05, 2.4], [-.62, .73, .115, .09, 2.8], [-.38, .68, .125, .125, 3], [-.16, .64, .11, .13, 3], [-.04, .6, .075, .11, 2.6]], 18);
    K.s(taxi ? '#f1ead8' : '#c9ced2', .3, .2); if (fine) K.both(() => K.tube([[.113, .69, -.15], [.128, .71, -.4], [.112, .76, -.66]], .007, { seg: 4, n: 6 }));
    K.s('#17181b', .72); K.loft([[-.86, .845, .06, .02, 2.4], [-.8, .85, .11, .038, 2.8], [-.5, .83, .135, .05, 3], [-.38, .815, .135, .05, 3], [-.12, .8, .105, .048, 2.8], [-.02, .785, .06, .03, 2.4]], 18);
    // 엔진·배기
    steel(K); K.rbox(.2, .19, .28, .06, 0, .34, -.02); K.in(T(0, .39, .19, PI / 2 - .25), () => K.lathe(fine ? [0, 1, 2, 3, 4, 5].flatMap(i => [[.07, i * .026], [.07, i * .026 + .01], [.052, i * .026 + .012], [.052, i * .026 + .024]]) : [[.065, 0], [.065, .14], [0, .14]], 10));
    chrome(K); K.tube([[-.06, .36, .3], [-.1, .23, .22], [-.13, .22, -.1], [-.14, .27, -.35], [-.14, .34, -.84]], curve([[0, .015], [.55, .017], [.64, .044], [.95, .04], [1, .026]]), { seg: 10, n: 14 });
    black(K); K.tube([[-.27, .285, .02], [.27, .285, .02]], .014, { seg: 6 }); K.both(() => K.tube([[.17, .285, .02], [.3, .285, .02]], .021, { seg: 7 }));
    K.s('#30343a', .5, .4); if (fine) K.loft([[-.52, .29, .012, .045, 4], [.0, .33, .012, .06, 4]], 8);
    // 핸들
    paint(K, body); K.loft([[.3, 1.0, .06, .035], [.38, .99, .115, .062], [.47, .97, .1, .07], [.52, .96, .06, .055]], 14);
    chrome(K); K.tube([[-.33, 1.03, .27], [-.16, 1.02, .36], [0, 1.0, .38], [.16, 1.02, .36], [.33, 1.03, .27]], .011, { seg: 6, n: 10 }); rubber(K); K.both(() => { K.tube([[.2, 1.027, .345], [.34, 1.031, .262]], .0175, { seg: 7 }); chrome(K); if (fine) K.tube([[.17, 1.02, .39], [.25, 1.015, .375], [.33, 1.01, .32]], .006, { seg: 4, n: 4 }); K.tube([[.19, 1.03, .36], [.23, 1.15, .36], [.27, 1.22, .35]], .005, { seg: 4, n: 4 }); K.s('#0f1012', .5); K.in(T(.27, 1.24, .35), () => K.loft([[-.02, 0, .05, .028], [0, 0, .058, .034], [.02, 0, .04, .022]], 10)); rubber(K); });
    if (fine) { K.s('#fff', .3, 0, .5); K.in(T(0, 1.055, .39, 1.0), () => K.decal('gauge', 0, 0, 0, .1, .1, 'back')); }
    K.lamp(0, .965, .515, .058, o.empty ? '#c9ccc8' : '#fff0d2', o.empty ? .1 : 3.2); K.both(() => { K.s('#ff9020', .3, 0, .5); K.ball(.12, .955, .46, .022, .018, .03, 7, 5); K.ball(.1, .73, -.86, .018, .016, .026, 7, 5); });
    K.s('#ff160a', .2, 0, o.empty ? .1 : 1.3); K.loft([[-.925, .775, .04, .02], [-.91, .775, .062, .032], [-.86, .775, .066, .036]], 10); black(K); K.rbox(.012, .2, .012, 0, 0, .62, -.89, .15); K.decal(plate, 0, .575, -.915, .19, .13, 'back', .15);
    chrome(K); K.tube([[-.1, .8, -.72], [-.1, .86, -.9], [0, .865, -.95], [.1, .86, -.9], [.1, .8, -.72]], .01, { seg: 6, n: 10 });
    if (!o.empty) person(K, { hip: [0, .91, -.24], lean: .17, shirt: taxi ? '#3d4a63' : shirt, vest: taxi ? shirt : null, long: !taxi, pants: taxi ? '#1f232c' : '#343c50', hand: [.27, 1.04, .3], barTilt: 0, knee: [.18, .82, .14], foot: [.2, .31, .04], helmet });
  });
  return g;
}

// ── 툭툭 ──
const TW = .74, tubPath = (() => {                         // 옆 → 뒤 → 옆 평면선 [x, z]
  const a = [-.42, -.52, -.635, -.6355, -.66, -.72, -.83, -1, -1.17, -1.28, -1.34, -1.3645, -1.365, -1.45].map(z => [TW - .03 * clamp((z + .8) / .4) ** 2, z]);
  for (let i = 1; i <= 5; i++) { const t = i / 5 * PI / 2; a.push([TW - .15 + cos(t) * .15, -1.45 - sin(t) * .15]); }
  a.push([.4, -1.606], [.2, -1.61], [0, -1.612]); return [...a, ...a.slice(0, -1).reverse().map(([x, z]) => [-x, z])];
})();
const roofY = (x, z) => 2.08 + .125 * (1 - (abs(x) / .8) ** 2.8) - .05 * clamp((z - .55) / .5) ** 2 - .06 * clamp((-1.25 - z) / .4) ** 2 - .012 * sin((z + 1.5) / .55 * PI) ** 2 * (1 - (x / .8) ** 2);
const FZ = 1.14, WR3 = .285, BAR = [0, 1.1, .4];             // 앞바퀴 축 z, 바퀴 반지름, 핸들 회전 중심
const cowl = [[.5, .70, .66, .34, 6], [.56, .70, .692, .348, 5.5], [.68, .705, .697, .346, 4.6], [.78, .72, .685, .325, 4], [.86, .755, .65, .28, 3.5], [.94, .78, .59, .235, 3.1], [1.02, .79, .505, .195, 2.8], [1.09, .793, .41, .16, 2.5], [1.15, .793, .3, .125, 2.3], [1.19, .793, .2, .09, 2.1], [1.21, .793, .12, .06, 2]];
// 도는 부품은 따로 그려 mesh를 나눔: 축이 원점에 오도록 그림
const tukParts = main => ({
  rear(K) { K.both(() => wheel(K, .645, 0, 0, WR3, .155, 1, 'steel')); },
  roll(K) { wheel(K, 0, 0, 0, WR3, .13, 1, 'steel'); K.in(new THREE.Matrix4().makeScale(-1, 1, 1), () => { K.s('#8d9296', .36, .85); K.in(T(0, 0, 0, 0, 0, -PI / 2), () => K.lathe([[.194, .052], [.17, .03], [.1, .04], [.06, .062], [0, .066]], 20, { dir: [0, 1, 0] })); }); },
  fork(K) {
    const hero = K.q > .7; K.both(() => { K.s('#4c5054', .4, .8); K.tube([[.085, 0, 0], [.085, .395, -.12]], .021, { seg: 8 }); if (hero) { K.s('#7a2018', .4, .4); for (let i = 0; i < 6; i++) K.in(T(.088, .1 + i * .035, -.03 - i * .0106, -.29), () => K.lathe([[.03, -.007], [.033, 0], [.03, .007]], 10)); } });
    for (const s of [1, -1]) { paint(K, s > 0 ? main : '#141518'); K.grid(K.n(20, 6), hero ? 6 : 2, (u, v) => { const a = lerp(.12, 2.9, u), q = v * 2 - 1, R = .345 - .045 * q ** 4 - (s < 0 ? .008 : 0); return [q * .098, sin(a) * R, cos(a) * R]; }, { dir: [0, s, 0] }); }
    if (hero) { black(K); K.rbox(.17, .17, .008, .004, 0, .02, -.335, .12); }
  },
  bar(K) {                                                // 핸들 축 기준
    K.in(T(-BAR[0], -BAR[1], -BAR[2]), () => { chrome(K); K.tube([[-.35, 1.17, .27], [-.2, 1.165, .36], [-.07, 1.12, .4], [.07, 1.12, .4], [.2, 1.165, .36], [.35, 1.17, .27]], .013, { seg: 8, n: 18 });
      K.both(() => { rubber(K); K.tube([[.23, 1.168, .345], [.36, 1.171, .262]], .0185, { seg: 9 }); chrome(K); K.tube([[.19, 1.165, .39], [.27, 1.155, .38], [.35, 1.15, .32]], .006, { seg: 5 }); }); });
  },
  man(K, a = 0) {                                         // a = 핸들 각도. 손만 핸들을 따라감
    const h = [.295, 1.185, .3], turn = s => { const x = h[0] * s, z = h[2] - BAR[2]; return [(x * cos(a) + z * sin(a)) * s, h[1], BAR[2] - x * sin(a) + z * cos(a)]; };
    person(K, { hip: [0, .925, -.12], lean: .06, shirt: '#5f8fae', sweat: 1, hand: turn(1), handL: turn(-1), knee: [.2, .9, .3], foot: [.22, .415, .33], pants: '#23262e', gray: K.q > .7 });
  },
});
const MAXBAR = .24;
// 툭툭을 움직임: ds = 이번에 간 거리, steer = 앞바퀴 각도, dt 초
const live = new WeakMap();
export function driveTuk(o, ds, steer, dt) {
  let a = live.get(o); if (!a) { a = { L: [], s: 0, v: 0, roll: 0, dip: 0, dv: 0, t: 0 }; o.traverse(x => { if (x.name === 'tukBody') a.L.push({ sway: x, rear: x.parent.getObjectByName('tukRear'), fork: x.parent.getObjectByName('tukFork'), roll: x.parent.getObjectByName('tukRoll'), bar: x.getObjectByName('tukBar'), man: x.getObjectByName('tukMan'), all: x.parent }); }); live.set(o, a); }
  if (!(dt > 0)) return; dt = min(dt, .1); a.t += dt;
  const v = ds / dt, k = 1 - Math.exp(-8 * dt), acc = clamp((v - a.v) / dt, -8, 8); a.v += (v - a.v) * k; a.s += (clamp(steer, -.55, .55) - a.s) * k;
  const lean = clamp(a.v * a.v * Math.tan(a.s) / 2.14 * .012, -.05, .05); a.roll += (lean - a.roll) * (1 - Math.exp(-5 * dt));
  a.dv += (clamp(-acc * .006, -.03, .03) - a.dip) * 70 * dt - a.dv * 9 * dt; a.dip = clamp(a.dip + a.dv * dt, -.04, .04);   // 가속·제동 때 앞뒤로 끄덕임
  const bump = clamp(abs(a.v) / 9) * .007 * (sin(a.t * 13.1) + .6 * sin(a.t * 21.7 + 1)), idle = .0016 * sin(a.t * 74);
  for (const p of a.L) {
    p.all.rotation.z = -o.rotation.z; p.sway.rotation.set(a.dip, 0, a.roll + bump * .5); p.sway.position.y = bump + idle;
    const spin = ds / WR3; p.rear.rotation.x += spin; p.roll.rotation.x += spin; p.fork.rotation.y = a.s;
    if (p.bar) p.bar.rotation.y = clamp(a.s * .5, -MAXBAR, MAXBAR); if (p.man?.morphTargetInfluences) p.man.morphTargetInfluences[0] = clamp(a.s * .5, -MAXBAR, MAXBAR) / MAXBAR;
  }
}
export function makeTuk(main = '#1450b0', roofK = '#e9b417', driver = true, low = main !== '#1450b0', { plate = 'plateTuk', tub: tubArt = 'tub' } = {}) {
  const X = tukParts(main), draw = (K, G) => {
    const fine = K.q > .5, hero = K.q > .7, vinyl = '#8e1717';
    // 뒤 차체: 아치를 파낸 한 장의 곡면
    const L = tubPath.reduce((a, p, i) => { a.push(i ? a[i - 1] + hypot(p[0] - tubPath[i - 1][0], p[1] - tubPath[i - 1][1]) : 0); return a; }, []), n = tubPath.length - 1, nv = hero ? 9 : 4;
    const topY = z => 1.02 - .12 * clamp((z + 1.45) / 1.03) ** 1.5, botY = (x, z) => { const d = abs(z + 1); return d < .3648 && abs(x) > .6 ? .3 + sqrt(.365 ** 2 - d * d) : .36; };
    const tub = (i, v, d) => { const [x, z] = tubPath[i], y = lerp(botY(x, z), topY(z), v), b = .022 * sin(clamp((y - .36) / .62) * PI) - .012 + d, p = tubPath[max(0, i - 1)], q = tubPath[min(n, i + 1)], l = hypot(q[0] - p[0], q[1] - p[1]); return [x - (q[1] - p[1]) / l * b, y, z + (q[0] - p[0]) / l * b]; };
    paint(K, main); K.grid(n, nv, (u, v, i) => tub(i, v, 0), { cell: null, dir: undefined, uv: (u, v, i) => auv(tubArt, L[i] / L[n], (tub(i, v, 0)[1] - .36) / .66) });
    K.s('#16171a', .75); const inn = (u, v, i) => tub(i, v, -.03); K.grid(n, 1, (u, v, i) => { const p = inn(u, v, i); return [p[0], max(p[1], v ? 0 : .42), p[2]]; }, { cell: null, tone: k => k, dir: [0, 0, 1] });
    chrome(K); K.tube(tubPath.filter((p, i) => fine ? i % 2 === 0 || i === n : i % 5 === 0 || i === n).map(([x, z]) => [x, topY(z) + .008, z]), .017, { seg: 8, n: hero ? 40 : 16 });
    if (hero) { K.tube(tubPath.map((p, i) => tub(i, .5, 0)).filter((p, i) => i > 13 && i < n - 13).map(p => [p[0], .72, p[2] - .003]), .007, { seg: 5, n: 24 }); }
    K.both(() => {                                          // 흙받이·바퀴·판스프링
      paint(K, main); K.grid(K.n(18, 7), 3, (u, v, i, j) => { const a = lerp(-.12, PI + .12, u), R = [.352, .368, .385, .372][j]; return [TW + [-.09, .015, .032, .028][j], .3 + sin(a) * R, -1 + cos(a) * R]; }, { dir: [.6, 1, 0] });
      K.s('#0a0a0c', .95); K.grid(K.n(14, 6), 1, (u, v) => { const a = u * PI; return [lerp(.4, TW, v), .3 + sin(a) * .352, -1 + cos(a) * .352]; }, { dir: [0, -1, 0] });
      if (hero) { K.s('#26272a', .7, .4); for (const y of [0, .014, .028]) K.tube([[.46, .4 + y, -1.4 + y * 3], [.46, .31 + y, -1], [.46, .4 + y, -.6 - y * 3]], .011, { seg: 4, n: 8 }); }
    });
    K.s('#141416', .85); for (const x of [-.645, .645]) { K.decal('flap', x, .24, -1.42, .2, .24); K.decal('flap', x, .24, -1.415, .2, .24, 'front'); }
    K.s('#26282b', .6, .5); K.tube([[-.6, .285, -1], [.6, .285, -1]], .035, { seg: 8 }); K.ball(0, .285, -1, .12, .11, .13); K.tube([[0, .3, -.9], [0, .4, .1]], .025, { seg: 6 });
    // 바닥과 발판
    K.s('#3a3d40', .55, .5); K.grid(1, 1, (u, v) => [lerp(-.68, .68, u), .405, lerp(-1.55, .62, v)], { dir: [0, 1, 0], uv: (u, v) => auv('tread', u, v) }); black(K); K.grid(1, 1, (u, v) => [lerp(-.7, .7, u), .35, lerp(-1.58, .7, v)], { dir: [0, -1, 0] });
    K.both(() => { paint(K, main); K.rbox(.05, .085, 1.02, .022, .705, .375, .06); chrome(K); K.rbox(.03, .012, .98, .005, .7, .422, .06); });
    // 뒤: 등·번호판·범퍼·배기
    const zb = -1.632; K.both(() => {
      K.lamp(.6, .86, -1.585, .058, '#ff160a', hero ? 1.5 : 1.2, true); K.lamp(.6, .715, -1.59, .05, '#ff8c1a', .7, true); K.lamp(.6, .585, -1.585, .042, '#ddd8cc', .12, true);
      if (hero) { K.s('#d01008', .2, 0, .25); K.rbox(.075, .035, .012, .004, .42, .53, zb + .008); }
      chrome(K); K.tube([[.62, .42, -1.5], [.62, .43, -1.7], [.55, .43, -1.74], [0, .43, -1.75]], .021, { seg: 8, n: 9 }); });
    if (hero) { chrome(K); for (const x of [-.32, .32]) K.tube([[x, .43, -1.75], [x, .52, -1.7], [x, .56, -1.62]], .013, { seg: 6 }); }
    black(K); K.rbox(.4, .2, .014, .006, 0, .57, -1.655); K.s('#ffffff', .5, 0, .16); K.decal(plate, 0, .57, -1.665, .36, .17); if (fine) { chrome(K); K.rbox(.12, .02, .035, .008, 0, .685, -1.665); K.s('#fff0d0', .4, 0, 1.4); K.rbox(.08, .006, .02, 0, 0, .673, -1.668); }
    K.s('#6d6a66', .45, .8); K.tube([[.2, .3, -.5], [.28, .27, -.9], [.3, .26, -1.1], [.3, .26, -1.5], [.3, .25, -1.66]], curve([[0, .02], [.42, .022], [.48, .055], [.84, .055], [.88, .022], [1, .022]]), { seg: 10, n: 16 });
    // 누비 의자
    const quilt = (w, h, th, nx, ny) => (u, v) => { const X = (u - .5) * w, Y = v * h, e = min(1, min(u, 1 - u) * w / .06) ** .5 * min(1, min(v, 1 - v) * h / .06) ** .5, a = X / .115 + Y / .115, b = X / .115 - Y / .115; return [X, Y, th * e * (.62 + .38 * (abs(sin(a * PI / 2) * sin(b * PI / 2)) ** .45))]; };
    const qx = hero ? 38 : 12, qy = hero ? 17 : 5, tone = (w, h) => (k, u, v) => { const X = (u - .5) * w, Y = v * h, a = (X + Y) / .115, b = (X - Y) / .115, s = .55 + .5 * abs(sin(a * PI / 2) * sin(b * PI / 2)) ** .5; return k.map(x => x * s); };
    K.s(vinyl, .42); { const f = quilt(1.26, .56, .07); K.grid(qx, qy, (u, v) => { const [x, y, z] = f(u, v); return [x, .8 + z + (1 - v) * -.0, -1.36 + y]; }, { dir: [0, 1, 0], tone: tone(1.26, .56) }); }
    { const f = quilt(1.26, .6, .075); K.grid(qx, qy, (u, v) => { const [x, y, z] = f(u, v); return [x, .84 + y, -1.34 - y * .2 + z]; }, { dir: [0, 0, 1], tone: tone(1.26, .6) }); }
    K.rbox(1.26, .14, .56, .035, 0, .74, -1.08); K.s('#c9a24a', .5); if (hero) for (const y of [.8, .68]) K.tube([[-.63, y, -.8], [.63, y, -.8]], .008, { seg: 5 });
    K.s(main, .35, .05); K.rbox(1.2, .3, .04, .01, 0, .54, -.83);
    K.s(vinyl, .5); K.grid(fine ? 14 : 4, 6, (u, v) => { const x = lerp(-.66, .66, u), y = lerp(.86, 1.47, v), e = 1 - abs(u - .5) * 2; return [x * (1 - .05 * v ** 4), y - .05 * (1 - min(1, e * 6)) ** 2 * v, -1.395 - (y - .86) * .2 - .02 * sin(v * PI)]; }, { dir: [0, 0, -1], uv: (u, v) => auv('back', u, v), tone: (k, u, v) => k.map(x => x * (.75 + .3 * v)) });
    chrome(K); K.tube([[-.66, .98, -1.42], [-.655, 1.38, -1.49], [-.58, 1.462, -1.505], [0, 1.475, -1.51], [.58, 1.462, -1.505], [.655, 1.38, -1.49], [.66, .98, -1.42]], .018, { seg: 8, n: hero ? 30 : 12 });
    // 기둥·난간
    K.both(() => {
      chrome(K); K.tube([[.7, 1.0, -1.5], [.715, 1.5, -1.53], [.72, 2.02, -1.5]], .02, { seg: 9, n: 6 }); K.tube([[.7, .4, -.42], [.715, 1.2, -.41], [.73, 2.06, -.4]], .02, { seg: 9, n: 5 }); K.tube([[.66, 1.0, .74], [.675, 1.5, .73], [.7, 2.06, .66]], .021, { seg: 9, n: 6 });
      K.tube([[.71, .92, -.44], [.72, 1.17, -.5], [.72, 1.2, -.62], [.72, 1.2, -1.38], [.715, 1.2, -1.5]], .014, { seg: 7, n: 14 }); K.tube([[.715, 1.06, -.42], [.72, 1.075, -1.5]], .01, { seg: 6 });
      if (hero) { for (let i = 0; i < 5; i++) K.tube([[.72, .93 + i * .012, -.62 - i * .19], [.72, 1.19, -.62 - i * .19]], .006, { seg: 5 }); K.tube([[.715, 1.98, -1.48], [.72, 2.02, -1.3], [.73, 2.045, -1.05]], .011, { seg: 6 }); K.tube([[.73, 1.75, -.405], [.73, 1.97, -.52], [.735, 2.05, -.72]], .01, { seg: 6 });
        K.s('#19191b', .8); K.tube([[.717, 1.32, -.41], [.72, 1.6, -.408]], .026, { seg: 9 }); }
    });
    // 지붕: 겉감·안감·살대·물결단
    const rx = hero ? 16 : fine ? 10 : 6, rz = hero ? 20 : fine ? 12 : 5, zAt = v => lerp(-1.66, 1.04, v); K.s(roofK, .58);
    K.grid(rx, rz, (u, v) => { const x = lerp(-.8, .8, u), z = zAt(v); return [x, roofY(x, z), z]; }, { dir: [0, 1, 0], tone: (k, u, v) => { const s = (1 - .16 * abs(sin(v * 17 + u * 3)) * abs(sin(u * 11 + v * 5))) * (1 - .25 * max(0, abs(u - .5) * 2 - .75)); return k.map(x => x * s); } });
    K.s('#b9ab90', .9, 0, .1); K.grid(rx, rz, (u, v) => { const x = lerp(-.79, .79, u), z = zAt(v); return [x, roofY(x, z) - .022, z]; }, { dir: [0, -1, 0], tone: (k, u, v, i) => k.map(x => x * (i % 4 ? 1 : .8) * (.75 + .25 * sin(u * PI))) });
    K.s(roofK, .6); const wave = (len, f, dir, h = .075) => { const m = hero ? Math.round(len / .13) * 5 : fine ? 14 : 2; for (const s of [1, -1]) K.grid(m, 2, (u, v) => { const p = f(u); return [p[0] + dir[0] * v * .012, p[1] + .004 - v * (h + (hero ? .022 * abs(sin(u * Math.round(len / .13) * PI)) : 0)), p[2] + dir[2] * v * .012]; }, { dir: dir.map(x => x * s), tone: (k, u, v) => k.map(x => x * (s > 0 ? 1 - .2 * v : .5)) }); };
    K.both(() => wave(2.7, u => [.8, roofY(.8, zAt(u)), zAt(u)], [1, 0, 0])); for (const [z, d] of [[-1.66, -1], [1.04, 1]]) wave(1.6, u => [lerp(-.8, .8, u), roofY(lerp(-.8, .8, u), z), z], [0, 0, d], d > 0 ? .02 : .075);
    if (fine) { K.s('#8a1a16', .6); const edge = [...Array(9).keys()].map(i => [.803, roofY(.8, zAt(i / 8)) - .068, zAt(i / 8)]); if (hero) { K.both(() => K.tube([[.803, roofY(.8, -1.66), -1.66], ...edge.map(p => [p[0], p[1] + .07, p[2]]).slice(1, -1), [.803, roofY(.8, 1.04), 1.04]], .008, { seg: 5, n: 20 })); for (const z of [-1.66, 1.04]) K.tube([...Array(9).keys()].map(i => { const x = lerp(-.8, .8, i / 8); return [x, roofY(x, z), z]; }), .008, { seg: 5, n: 14 }); }
      for (const z of [-1.5, -.95, -.4, .15, .7]) { chrome(K); K.tube([...Array(7).keys()].map(i => { const x = lerp(-.74, .74, i / 6); return [x, roofY(x, z) - .036, z]; }), .013, { seg: 6, n: 10 }); if (hero) { K.s(col(roofK, .4), .7); K.tube([...Array(7).keys()].map(i => { const x = lerp(-.79, .79, i / 6); return [x, roofY(x, z) + .001, z]; }), .006, { seg: 5, n: 12 }); } } chrome(K); K.both(() => K.tube([[.735, 2.0, -1.55], [.74, 2.045, -.9], [.74, 2.045, .5], [.72, 2.02, .9]], .015, { seg: 7, n: 9 })); }
    // 앞 코와 전조등
    paint(K, main); K.loft(cowl, hero ? 36 : 20); if (hero) { chrome(K); K.both(() => { for (const u of [.19, .245]) K.tube(cowl.slice(1).map(c => { const p = K.sec(c, u); return [p[0] * 1.004, p[1], p[2]]; }), .006, { seg: 5, n: 16 }); }); K.tube([...Array(24).keys()].map(i => { const p = K.sec(cowl[1], i / 24); return [p[0] * 1.004, .71 + (p[1] - .71) * 1.004, .56]; }), .009, { loop: 1, seg: 5, n: 48 }); }
    chrome(K); K.in(T(0, .81, 1.19, PI / 2), () => K.lathe([[.05, -.06], [.1, 0], [.122, .04], [.122, .055]], 22)); K.lamp(0, .81, 1.247, .104, '#fff0d2', 3); if (hero) { chrome(K); K.grid(12, 3, (u, v) => { const a = lerp(-1.25, 1.25, u); return [sin(a) * .126, .81 + cos(a) * .126 - v * v * .012, 1.215 + v * .07]; }, { dir: [0, 1, 0] }); }
    K.both(() => { K.lamp(.37, .83, 1.075, .04, '#ff8c1a', .8); chrome(K); K.tube([[.52, .43, .84], [.45, .43, 1.18], [.3, .44, 1.46], [.12, .45, 1.53], [0, .45, 1.535]], .019, { seg: 8, n: 12 }); if (hero) K.tube([[.33, .44, 1.42], [.33, .62, 1.06]], .012, { seg: 6 }); });
    // 앞유리와 와이퍼·거울
    const wz = (x, y) => .79 - (y - 1.03) * .085 - .07 * (x / .64) ** 2, wf = [[-.6, 1.05], [-.625, 1.12], [-.65, 1.6], [-.655, 1.96], [-.61, 2.025], [-.4, 2.042], [0, 2.047], [.4, 2.042], [.61, 2.025], [.655, 1.96], [.65, 1.6], [.625, 1.12], [.6, 1.05], [0, 1.04]].map(([x, y]) => [x, y, wz(x, y)]);
    black(K); K.tube(wf, .017, { loop: 1, seg: 7, n: hero ? 64 : 24 }); if (fine) G.grid(12, 4, (u, v) => { const x = lerp(-.635, .635, u), y = lerp(1.05, 2.03, v); return [x, y, wz(x, y)]; }, { dir: [0, 0, 1] });
    if (hero) { K.s('#101114', .6); K.tube([[.42, 1.062, .815], [.1, 1.082, .812], [-.3, 1.105, .806]], .006, { seg: 4 }); K.rbox(.5, .035, .12, .015, 0, 1.03, .7); }
    K.both(() => { chrome(K); K.tube([[.67, 1.42, .74], [.76, 1.46, .8], [.83, 1.52, .8]], .008, { seg: 6, n: 6 }); K.s('#17181a', .4); K.in(T(.86, 1.57, .8, 0, -.2), () => { K.loft([[-.025, 0, .058, .08, 3], [0, 0, .066, .09, 3], [.025, 0, .055, .075, 2.6], [.04, 0, .03, .045, 2.2]], 14); K.s('#9fb0ba', .05, 1); K.loft([[-.029, 0, .052, .073, 3], [-.027, 0, .053, .074, 3]], 12); }); });
    // 운전대: 막대형 핸들과 계기
    if (fine) {
      K.s('#1c1d20', .6); K.rbox(.62, .1, .16, .04, 0, 1.02, .56, -.35); chrome(K); K.in(T(0, 1.1, .53, -PI / 2 + .75), () => K.lathe([[.05, -.06], [.075, 0], [.075, .012], [.066, .016]], 18)); K.s('#ffffff', .3, 0, .7); K.in(T(0, 1.1, .53, .75), () => K.decal('gauge', 0, 0, -.018, .13, .13, 'back'));
      K.s('#2a2c2f', .5, .5); K.tube([[0, .62, .66], [0, 1.1, .4]], .024, { seg: 9 });
    }
    // 등불·꽃목걸이·지붕 표시등
    for (const x of [-.7, .7]) { K.s('#3aa8ff', .4, 0, 1.3); K.tube([[x, 2.012, -1.45], [x, 2.03, .55]], .0075, { seg: 5 }); } K.s('#ff4fa8', .4, 0, 2.0); K.tube([[-.68, 2.0, -1.55], [0, 2.09, -1.555], [.68, 2.0, -1.55]], .009, { seg: 5, n: 8 });
    if (hero) { K.s('#ffe2b0', .4, 0, 1.1); K.ball(0, 2.16, -.68, .055, .018, .055, 12, 5);
      const g = new THREE.CatmullRomCurve3([[0, .03, 0], [.027, .0, 0], [.03, -.045, 0], [0, -.078, 0], [-.03, -.045, 0], [-.027, 0, 0]].map(p => new THREE.Vector3(...p)), true); for (let i = 0; i < 24; i++) { const p = g.getPoint(i / 24); K.s(i % 12 === 6 ? '#c5221c' : '#e9e2c6', .85); K.ball(.27 + p.x, 1.89 + p.y, .7, .0068, .0068, .0068, 8, 5); } K.s('#d9981c', .85); K.ball(.27, 1.802, .7, .012, .013, .012, 12, 7); K.s('#b3121c', .8); K.tube([[.27, 1.795, .7], [.27, 1.74, .7]], t => .0045 + t * .005, { seg: 10 }); K.s('#ddd', .8); K.tube([[.27, 1.92, .7], [.27, 2.05, .69]], .002, { seg: 3 }); }
    black(K); K.rbox(.5, .03, .12, .01, 0, 2.21, .5); K.s('#ffe9a0', .4, 0, 1.1); K.loft([[.44, 2.29, .225, .058, 5], [.455, 2.29, .24, .068, 5], [.545, 2.29, .24, .068, 5], [.56, 2.29, .225, .058, 5]], 18); K.decal('sign', 0, 2.29, .437, .36, .092); K.decal('sign', 0, 2.29, .563, .36, .092, 'front');
    // 운전석·기사
    K.s('#1b1b1e', .6); K.loft([[-.3, .8, .2, .035, 3], [-.27, .8, .25, .055, 3.5], [.1, .8, .24, .055, 3.5], [.17, .795, .18, .04, 3]], 18); K.rbox(.5, .34, .4, .03, 0, .57, -.08); K.in(T(0, 1.03, -.33, .12), () => K.rbox(.44, .24, .07, .035, 0, 0, 0)); chrome(K); K.both(() => K.tube([[.17, .72, -.28], [.17, 1.0, -.345]], .012, { seg: 6 }));
  };
  const M = materials(), mesh = (f, q, ...a) => { const K = new Kit(q); f(K, ...a); const m = new THREE.Mesh(K.build(), M.body); m.castShadow = m.receiveShadow = true; return m; };
  const near = q => {
    const g = new THREE.Group(), body = new THREE.Group(), fork = new THREE.Group(), K = new Kit(q), G = new Kit(q); draw(K, G); body.name = 'tukBody'; fork.name = 'tukFork';
    const b = new THREE.Mesh(K.build(), M.body); b.castShadow = b.receiveShadow = true; body.add(b); if (K.L) body.add(new THREE.Mesh(K.L.build(), M.glow)); if (G.I.length) { const p = new THREE.Mesh(G.build(), M.clear); p.renderOrder = 2; body.add(p); }
    const bar = mesh(X.bar, q); bar.name = 'tukBar'; bar.position.set(...BAR); body.add(bar);
    if (driver) { const m = mesh(X.man, q), K2 = new Kit(q); X.man(K2, MAXBAR); const t = K2.build(); if (t.attributes.position.count === m.geometry.attributes.position.count) { m.geometry.morphAttributes.position = [t.attributes.position]; m.geometry.morphAttributes.normal = [t.attributes.normal]; m.updateMorphTargets(); } m.name = 'tukMan'; body.add(m); }
    const rear = mesh(X.rear, q); rear.name = 'tukRear'; rear.position.set(0, WR3, -1); const roll = mesh(X.roll, q); roll.name = 'tukRoll'; fork.add(roll, mesh(X.fork, q)); fork.position.set(0, WR3, FZ); g.add(body, rear, fork); return g;
  };
  const o = new THREE.Group();
  if (!low) {
    o.add(near(.84)); let t0 = 0, last = null;            // 플레이어 차: 위치 변화를 읽어 바퀴·핸들·차체를 스스로 움직임
    o.updateMatrixWorld = function (f) {
      const t = performance.now(), dt = (t - t0) / 1000;
      if (dt > .004) { const p = this.position, h = this.rotation.y; if (last && dt < .5) { const ds = (p.x - last[0]) * sin(h) + (p.z - last[1]) * cos(h), dh = Math.atan2(sin(h - last[2]), cos(h - last[2])); if (abs(ds) < 3) driveTuk(this, ds, abs(ds) > .004 ? Math.atan(2.14 * dh / ds) : 0, dt); } last = [p.x, p.z, h]; t0 = t; }
      THREE.Group.prototype.updateMatrixWorld.call(this, f);
    };
    return o;
  }
  const far = assemble([[.34, 0]], (K, G) => { draw(K, G); K.in(T(0, WR3, -1), () => X.rear(K)); K.in(T(0, WR3, FZ), () => { X.roll(K); X.fork(K); }); if (driver) X.man(K); }, 'clear');
  const L = new THREE.LOD(); L.addLevel(near(.56), 0, .08); L.addLevel(far, 20, .08); o.add(L); return o;
}

// ── 세워 둔 오토바이: 원형 하나를 정밀도 둘로 만들고 색만 바꿔 여러 대 배치. L = [{x, z, heading, k: 색}]
export function parkedMotos(scene, L, near = 14, far = 60) {
  if (!L.length) return { update() {} };
  const M = materials(), mat = new THREE.MeshStandardMaterial({ vertexColors: true });
  mat.onBeforeCompile = (s, R) => { M.body.userData.patch(s, R); s.vertexShader = s.vertexShader.replace('attribute vec3 surf;', 'attribute vec3 surf, aPaint;').replace('#include <color_vertex>', '#include <color_vertex>\nif (abs(surf.x - .2) < .004 && abs(surf.y - .12) < .004) vColor = aPaint;'); };
  mat.customProgramCacheKey = () => 'parkedMoto';
  const lv = makeMoto('#ffffff', '#fff', { empty: true, plate: 'plateMoto1', q: [.52, .3] }).children[0].levels, make = i => { const g = lv[i].object.children[0].geometry, h = new THREE.InstancedMesh(g, mat, L.length); g.setAttribute('aPaint', new THREE.InstancedBufferAttribute(new Float32Array(L.length * 3), 3)); h.frustumCulled = false; h.castShadow = h.receiveShadow = true; h.count = 0; scene.add(h); return h; };
  const H = [make(0), make(1)], m = L.map(o => T(o.x, .05, o.z, 0, o.heading, -.13)); let key = '';
  return { meshes: H, update(e) {
    const D = L.map(o => { const d = hypot(o.x - e.x, o.z - e.z); return d < near ? 0 : d < far ? 1 : 2; }), k = D.join(''); if (k === key) return; key = k;
    for (const h of H) h.count = 0; D.forEach((d, i) => { const h = H[d]; if (!h) return; h.setMatrixAt(h.count, m[i]); h.geometry.attributes.aPaint.setXYZ(h.count, ...col(L[i].k)); h.count++; }); for (const h of H) { h.visible = h.count > 0; h.instanceMatrix.needsUpdate = h.geometry.attributes.aPaint.needsUpdate = true; }
  } };
}
