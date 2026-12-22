import * as THREE from 'three';
import { rng, pick, col, rest } from './util.js';
import { onMain, region } from './region.js';
const CAR = region.vehicle.type !== 'tuktuk';             // 내 차가 승용차면 더 멀리서 멈추고 차도로 덜 내려섬
import { Q } from './quality.js';
import { loadAvatars, cast } from './avatars.js';
const r = rng(77), { sin, cos, abs, min, max, PI, hypot, exp, sign } = Math;
const clamp = (x, a = 0, b = 1) => min(b, max(a, x)), step = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };

// 좌표: 키 1.70 m 기준 선 자세, +z = 앞, +x = 왼쪽. 색 구역(zone)은 사람별 색으로 바뀜
const Z = { FIX: 0, SKIN: 1, TOP: 2, BOT: 3, HAIR: 4, SHOE: 5, ACC: 6, GLOW: 8 };
// 관절 부위: 0 몸통, 1·2 다리, 3·4 팔, 5 머리, 6 치마
const BLANK = [.02, .98], SHY = 1.39, HIPY = .9;

// ── 1. 모양 만들기: 단면을 이어 붙인 곡면 ──
class Shape {
  constructor() { this.P = []; this.N = []; this.U = []; this.Z = []; this.B = []; this.I = []; }
  // p(i,j) = 위치, m(p,i,j) = { z, ao, b, uv }
  grid(rows, cols, p, m, wrap = true, flip = 0) {
    const G = [], base = this.P.length / 3, S = [], w = cols + 1;
    for (let i = 0; i < rows; i++) for (let j = 0; j <= cols; j++) G.push(p(i, wrap ? j % cols : j, j));
    let side = 0;
    for (let i = 0; i < rows; i++) {
      const c = [0, 0, 0]; for (let j = 0; j < cols; j++) for (let k = 0; k < 3; k++) c[k] += G[i * w + j][k] / cols;
      for (let j = 0; j <= cols; j++) {
        const a = G[max(0, i - 1) * w + j], b = G[min(rows - 1, i + 1) * w + j];
        const d = G[i * w + (wrap ? (j + cols - 1) % cols : max(0, j - 1))], e = G[i * w + (wrap ? (j + 1) % cols : min(cols, j + 1))];
        const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [e[0] - d[0], e[1] - d[1], e[2] - d[2]];
        const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = hypot(...n) || 1;
        S.push(n.map(x => x / l)); const q = G[i * w + j];
        side += n[0] * (q[0] - c[0]) + n[1] * (q[1] - c[1]) + n[2] * (q[2] - c[2]);
      }
    }
    const f = (side < 0) !== !!flip ? -1 : 1;
    G.forEach((q, k) => {
      const o = m(q, Math.floor(k / w), k % w), n = S[k];
      this.P.push(...q); this.N.push(n[0] * f, n[1] * f, n[2] * f); this.U.push(...(o.uv || BLANK)); this.Z.push(o.z, o.ao ?? 1); this.B.push(...o.b);
    });
    for (let i = 0; i < rows - 1; i++) for (let j = 0; j < cols; j++) {
      const a = base + i * w + j, b = a + 1, c = a + w, d = c + 1;
      if (f < 0) this.I.push(a, b, c, b, d, c); else this.I.push(a, c, b, b, c, d);
    }
    return this;
  }
  // 세로 관: keys = [y, 중심x, 중심z, 반폭, 앞깊이, 뒤깊이]
  tube(keys, seg, meta, sq = 2, wob = 0) {
    const pw = (v, e) => sign(v) * abs(v) ** e, e = 2 / sq;
    return this.grid(keys.length, seg, (i, j) => {
      const k = keys[i], a = j / seg * 2 * PI, s = -sin(a), c = -cos(a), f = 1 + wob * (sin(k[0] * 71 + a * 2) + sin(k[0] * 43 - a * 3)) * (i && i < keys.length - 1 ? 1 : .4);
      return [k[1] + pw(s, e) * k[3] * f, k[0], k[2] + pw(c, e) * (c > 0 ? k[4] : k[5] ?? k[4]) * f];
    }, (p, i, j) => ({ uv: [j / seg * keys[i][3] * 6.3, p[1]], ...meta(p, i, j) }));
  }
  // 점을 따라가는 가는 관 (손가락·끈·묶은 머리)
  path(pts, rad, seg, meta, flat = 1) {
    return this.grid(pts.length, seg, (i, j) => {
      const a = pts[max(0, i - 1)], b = pts[min(pts.length - 1, i + 1)], t = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
      const u = new THREE.Vector3(abs(t.x) > .9 ? 0 : 1, abs(t.x) > .9 ? 1 : 0, 0).addScaledVector(t, abs(t.x) > .9 ? -t.y : -t.x).normalize(), v = new THREE.Vector3().crossVectors(t, u);
      const q = j / seg * 2 * PI, R = typeof rad === 'number' ? rad : rad[i], c = cos(q) * R, s = sin(q) * R * flat, o = pts[i];
      return [o[0] + u.x * c + v.x * s, o[1] + u.y * c + v.y * s, o[2] + u.z * c + v.z * s];
    }, (p, i, j) => ({ uv: [j / seg * .1, i * .05], ...meta(p, i, j) }));
  }
  box(x, y, z, w, h, d, meta) {
    const C = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (const [ax, s] of [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]]) {
      const b = this.P.length / 3, n = [0, 0, 0]; n[ax] = s;
      for (const [u, v] of C) {
        const q = [0, 0, 0]; q[ax] = s; q[(ax + 1) % 3] = u; q[(ax + 2) % 3] = v; const o = meta([x + q[0] * w / 2, y + q[1] * h / 2, z + q[2] * d / 2], ax, s);
        this.P.push(x + q[0] * w / 2, y + q[1] * h / 2, z + q[2] * d / 2); this.N.push(...n); this.U.push(...(o.uv || BLANK)); this.Z.push(o.z, o.ao ?? 1); this.B.push(...o.b);
      }
      if (s > 0) this.I.push(b, b + 1, b + 2, b, b + 2, b + 3); else this.I.push(b, b + 2, b + 1, b, b + 3, b + 2);
    }
    return this;
  }
  build() {
    const g = new THREE.InstancedBufferGeometry(), F = THREE.Float32BufferAttribute;
    g.setAttribute('position', new F(this.P, 3)); g.setAttribute('normal', new F(this.N, 3)); g.setAttribute('uv', new F(this.U, 2));
    g.setAttribute('aZ', new F(this.Z, 2)); g.setAttribute('aB', new F(this.B, 4)); g.setIndex(this.I); g.instanceCount = 0;
    return g;
  }
}
const thin = (keys, far) => far ? keys.filter((_, i) => i % 2 === 0 || i === keys.length - 1) : keys;

// ── 2. 몸 부품 ──
const legB = s => p => [s > 0 ? 1 : 2, step(.93, .8, p[1]), step(.55, .42, p[1]), 0];
const armB = s => p => [s > 0 ? 3 : 4, step(1.45, 1.36, p[1]) * .4 + .6, step(1.165, 1.055, p[1]), step(1.03, .88, p[1])];
const torB = p => [0, step(.93, 1.2, p[1]), clamp(.5 + p[0] / .16), .85 * step(1.0, .84, p[1])]; // 옷자락은 허벅지를 따라감

function legs(S, far, kind) {
  const bare = [[.86, .086, 0, .088, .085, .092], [.7, .085, 0, .074, .077, .08], [.56, .082, .003, .057, .06, .058], [.48, .08, .004, .05, .055, .047], [.42, .08, 0, .047, .049, .054], [.34, .08, -.004, .049, .044, .062], [.22, .08, -.004, .037, .037, .042], [.1, .08, -.004, .03, .033, .037], [.05, .08, 0, .03, .034, .036]];
  const fit = { slim: [.0, 1.1, .055], regular: [.004, 1.2, .068], wide: [.006, 1.3, .08] }[kind];
  for (const s of [1, -1]) {
    const at = k => k.map((q, i) => i === 1 ? q * s : q);
    if (kind === 'shorts' || kind === 'bare') S.tube(thin(kind === 'shorts' ? [[.68, .086, .002, .06, .062, .064], ...bare.slice(2)] : bare, far).map(at), far ? 5 : 9, p => ({ z: Z.SKIN, ao: 1 - .55 * step(.5, .8, p[1]), b: legB(s)(p) }));
    if (kind === 'shorts') S.tube([[.9, .078, 0, .076, .074, .088], [.8, .088, 0, .09, .092, .1], [.66, .092, .002, .092, .096, .092], [.55, .092, .004, .09, .094, .088], [.555, .088, .004, .06, .06, .06]].map(at), far ? 6 : 10, (p, i) => ({ z: Z.BOT, ao: i === 4 ? .3 : 1 - .3 * step(.7, .82, p[1]), b: legB(s)(p) }), 2, .012);
    if (fit) {
      const [e, g, hem] = fit, keys = [[.9, .076, 0, .076, .074, .088], [.8, .087, 0, .086 + e, .088 + e, .096 + e], [.7, .087, 0, .08 * (g + .9) / 2, .083 * (g + .9) / 2, .084 * (g + .9) / 2], [.57, .084, .003, .059 * g, .063 * g, .059 * g], [.49, .082, .005, .053 * g, .058 * g, .052 * g], [.41, .081, 0, .051 * g, .053 * g, .058 * g], [.3, .081, -.004, max(hem, .048 * g), max(hem, .046 * g), max(hem + .004, .058 * g)], [.17, .08, -.003, hem * .98, hem, hem * 1.06], [.055, .08, 0, hem, hem * 1.08, hem * 1.12], [.06, .08, 0, .03, .03, .03]];
      S.tube(thin(keys, far).map(at), far ? 6 : 9, (p, i, j) => ({ z: Z.BOT, ao: p[1] < .061 && abs(p[0] - .08 * s) < .035 ? .3 : (1 - .35 * step(.62, .82, p[1]) * step(.085, .03, abs(p[0]))) * (1 - .15 * step(.2, .05, p[1])), b: legB(s)(p) }), 2, far ? 0 : .02);
    }
    // 신발: 뒤꿈치→앞코 단면, 밑창·끈은 셰이더에서 칠함
    const shoe = [[-.074, .016, .05], [-.058, .033, .088], [-.02, .037, .098], [.03, .037, .088], [.075, .042, .064], [.125, .044, .046], [.162, .034, .034], [.18, .01, .018], [.182, .001, .001]], n = far ? 5 : 8, K = far ? shoe.filter((_, i) => i % 2 === 1 || !i) : shoe, B = () => [s > 0 ? 1 : 2, 1, 1, 1];
    S.grid(K.length, n, (i, j) => { const [z, w, h] = K[i], a = j / n * 2 * PI, y = sin(a); return [s * (.081 + max(0, z) * .09) + cos(a) * w, y > 0 ? .02 + h * y ** .8 : y > -.5 ? .018 : 0, z]; }, p => ({ z: Z.SHOE, ao: p[1] < .01 ? .7 : 1, b: B() }));
  }
}
const ARM = [[1.402, .122, -.004, .014, .016], [1.396, .166, -.004, .038, .042], [1.355, .179, -.004, .047, .053], [1.27, .187, -.002, .043, .05], [1.17, .193, 0, .037, .041], [1.11, .195, 0, .036, .037], [1.05, .196, .003, .038, .04], [.96, .199, .004, .031, .033], [.885, .2, .004, .022, .026]];
function arms(S, far, sleeve, f) {
  const thinArm = f ? .88 : 1, dx = f ? -.018 : 0;
  for (const s of [1, -1]) {
    const at = k => [k[0], (k[1] + dx) * s, k[2], k[3] * thinArm, k[4] * thinArm], b = armB(s), X = (.2 + dx) * s;
    if (sleeve !== 'long') S.tube(thin(sleeve === 'none' ? ARM : ARM.slice(3), far).map(at), far ? 5 : 7, p => ({ z: Z.SKIN, ao: 1 - .3 * step(1.15, 1.3, p[1]) * (sleeve === 'none' ? 0 : 1), b: b(p) }));
    const w = sleeve === 'loose' ? .014 : 0, end = sleeve === 'loose' ? 1.15 : 1.205;
    const slv = sleeve === 'long' ? [[1.4, .112, -.004, .018, .02], [1.393, .158, -.004, .041, .047], [1.35, .175, -.004, .052, .061], [1.26, .187, -.002, .05, .058], [1.16, .193, 0, .047, .052], [1.1, .195, 0, .046, .049], [1.03, .197, .003, .045, .048], [.95, .199, .004, .037, .041], [.885, .2, .004, .031, .035], [.89, .2, .004, .018, .02]]
      : sleeve !== 'none' && [[1.4, .112, -.004, .018, .02], [1.393, .158, -.004, .041, .047], [1.352, .175, -.004, .051, .061], [1.28, .188, -.003, .053 + w, .061 + w], [end, .195, -.002, .054 + w, .063 + w], [end + .006, .195, -.002, .035, .038]];
    if (slv) S.tube((far && sleeve === 'long' ? thin(slv, 1) : slv).map(at), far ? 6 : 8, (p, i) => ({ z: Z.TOP, ao: i === slv.length - 1 ? .3 : 1 - .3 * step(.165, .13, abs(p[0])), b: b(p) }), 2, far ? 0 : .018);
    // 손: 손바닥 + 네 손가락 + 엄지
    const hb = () => [s > 0 ? 3 : 4, 1, 1, 1], sk = p => ({ z: Z.SKIN, ao: .95, b: hb() }), h = f ? .9 : 1;
    if (far) S.tube([[.89, X, .004, .021, .025], [.81, X, .006, .017, .04], [.74, X - s * .01, .006, .013, .032], [.695, X - s * .018, .004, .004, .01]], 5, sk);
    else {
      S.tube([[.895, X, .004, .021, .025], [.86, X, .005, .019 * h, .031 * h], [.825, X, .006, .016 * h, .04 * h], [.79, X - s * .003, .006, .014 * h, .04 * h], [.782, X - s * .003, .006, .006, .03]], 7, sk);
      [[.034, .066], [.014, .078], [-.007, .073], [-.026, .056]].forEach(([z, l]) => S.path([[X - s * .002, .795, .006 + z * h], [X - s * .006, .795 - l * .5, .006 + z * h * 1.03], [X - s * .02, .795 - l * h, .006 + z * h * .95]], [.0104 * h, .0094 * h, .005], 3, sk));
      S.path([[X - s * .004, .865, .026], [X - s * .012, .825, .05], [X - s * .018, .785, .057]], [.013, .011, .005], 4, sk);
    }
  }
}
function torso(S, far, { top = 'tee', f = 0, hem = .85 }) {
  const w = top === 'loose' ? .014 : top === 'long' ? .004 : 0, H = top === 'loose' ? .815 : hem, y1 = min(.94, H + .05);
  // [y, 반폭, 앞, 뒤]
  const M = [[1.452, .058, .05, .062], [1.436, .085, .058, .07], [1.41, .134, .074, .086], [1.365, .164, .098, .101], [1.3, .168, .113, .11], [1.2, .164, .113, .1], [1.12, .158, .107, .09], [1.04, .153, .104, .087], [.97, .157, .104, .096], [y1, .168, .11, .116], [H, .173, .114, .124], [H + .004, .13, .08, .085]];
  const W = [[1.452, .056, .048, .06], [1.436, .08, .055, .068], [1.41, .118, .07, .082], [1.365, .146, .095, .094], [1.3, .154, .126, .1], [1.2, .142, .116, .088], [1.12, .13, .096, .078], [1.04, .132, .094, .079], [.97, .15, .1, .096], [y1, .168, .108, .12], [H, .176, .112, .126], [H + .004, .13, .08, .085]];
  if (H > .95) { W.splice(9, 3); W[8] = [H, .125, .088, .08]; }
  let K = (f ? W : M).map(([y, a, b, c], i) => [y, 0, 0, a + w * step(1.42, 1.3, y), b + w * step(1.42, 1.3, y), c + w * step(1.42, 1.3, y)]);
  if (far) K = K.filter((_, i) => ![1, 4, 6].includes(i));
  const side = p => step(1.36, 1.24, p[1]) * step(1.02, 1.2, p[1]) * step(.1, .15, abs(p[0]));
  S.tube(K, far ? 8 : 12, (p, i) => ({ z: Z.TOP, ao: i === K.length - 1 && H < .95 ? .3 : 1 - .35 * side(p), b: torB(p) }), 2.35, far ? 0 : .008);
  if (top === 'loose' || top === 'long') if (!far) for (const s of [1, -1]) // 셔츠 깃
    S.grid(3, 5, (i, j) => { const a = .22 + j / 5 * 2.75, R = [.054, .062, .078][i]; return [s * sin(a) * R, [1.462, 1.478, 1.443 - (j < 2 ? .022 : 0)][i], cos(a) * R * .95 - .004]; }, (p, i) => ({ z: Z.TOP, ao: i ? 1.06 : .6, b: torB(p), uv: [p[0], p[1]] }), false);
}
const hips = (S, far, f) => S.tube([[1.0, 0, 0, f ? .134 : .148, .096, .086], [.93, 0, 0, f ? .157 : .155, .1, .103], [.86, 0, 0, f ? .168 : .163, .1, .112], [.8, 0, 0, .13, .085, .1], [.775, 0, 0, .03, .03, .04]], far ? 7 : 12, p => ({ z: Z.BOT, ao: 1 - .4 * step(.86, .78, p[1]), b: [0, 0, 0, 0] }), 2.2);
const skirt = (S, far, z, len, flare) => {
  const n = far ? 9 : 18, K = [1.0, .93, .85, .74, .62, len, len + .006];
  S.grid(K.length, n, (i, j) => { const y = K[i], a = j / n * 2 * PI, t = clamp((1 - y) / (1 - len)), R = i === 6 ? .75 : 1, g = (1 + flare * t * .16 * cos(a * (far ? 3 : 6))) * R; return [-sin(a) * (.139 + .036 * step(1, .88, y) + flare * t * .085) * g, y, -cos(a) * (.101 + .02 * step(1, .88, y) + flare * t * .1) * g]; },
    (p, i, j) => ({ z, ao: i === 6 ? .3 : 1 - .3 * step(.9, len, p[1]) * (.5 - .5 * cos(j / n * 2 * PI * (far ? 3 : 6))), b: [6, clamp(.5 + p[0] / .16), step(.95, .6, p[1]), 0], uv: [j / n * 1.2, p[1]] }));
};

// ── 3. 머리·얼굴·머리카락 ──
const HK = [[1.47, .022, .058, .012], [1.482, .038, .078, .03], [1.497, .049, .083, .045], [1.51, .055, .084, .055], [1.522, .06, .0855, .064], [1.534, .064, .086, .072], [1.543, .0665, .0865, .078], [1.553, .069, .087, .083], [1.572, .0725, .0875, .091], [1.592, .0745, .087, .096], [1.608, .0755, .089, .098], [1.632, .075, .087, .096], [1.66, .067, .076, .086], [1.684, .048, .054, .064], [1.698, .02, .022, .028], [1.7, .001, .001, .001]];
const headR = y => { y = clamp(y, 1.47, 1.7); let i = 1; while (i < HK.length - 1 && HK[i][0] < y) i++; const a = HK[i - 1], b = HK[i], t = (y - a[0]) / (b[0] - a[0]); return [1, 2, 3].map(k => a[k] + (b[k] - a[k]) * t); };
const skullP = (a, y, grow = 0) => { const [w, f, b] = headR(y), s = sin(a), c = cos(a); return [sign(s) * abs(s) ** .92 * (w + grow), y, sign(c) * abs(c) ** .92 * ((c > 0 ? f : b) + grow)]; };
const headB = w => [5, 1, w, 0];
function head(S, far, f, ears = true) {
  const deg = far ? [0, 22, 48, 85, 130] : [0, 6.5, 13, 21, 31, 45, 65, 92, 130], A = [...deg, 180, ...deg.slice(1).reverse().map(a => 360 - a)].map(a => a / 180 * PI).map(a => a + PI), n = A.length;
  const Y = far ? [0, 2, 4, 7, 9, 11, 13, 15] : HK.map((_, i) => i), jaw = f ? .93 : 1.03, g = (v, c, w) => exp(-(((v - c) / w) ** 2));
  S.grid(Y.length, n, (i, j) => {
    const y = HK[Y[i]][0], a = A[j] - PI, p = skullP(a, y); let [x, , z] = p;
    if (y < 1.55) x *= 1 + (jaw - 1) * step(1.555, 1.5, y);
    if (cos(a) > .3) {
      z += .0185 * g(x, 0, .0085 + .008 * step(1.6, 1.553, y)) * step(1.606, 1.555, y) * step(1.538, 1.551, y);            // 코
      z -= .0085 * g(abs(x), .031, .015) * g(y, 1.592, .012);                                                              // 눈구멍
      z += .0045 * g(y, 1.521, .008) * g(x, 0, .02) + .003 * g(abs(x), .045, .014) * g(y, 1.566, .014) - .0035 * g(y, 1.508, .006) * g(x, 0, .03) + .004 * g(y, 1.487, .009) * g(x, 0, .02) + (f ? .001 : .003) * g(y, 1.61, .007) * g(abs(x), .025, .02);
    }
    return [x, y, z];
  }, (p, i, j) => { const c = cos(A[j]) * -1, u = (p[0] + .08) / .16, back = c < -.05; return { z: Z.SKIN, ao: (1 - .4 * step(1.5, 1.472, p[1])) * (c < 0 ? .85 : 1), b: headB(1), uv: back ? [(p[0] >= 0 && j !== n / 2) || p[0] > 1e-4 ? .98 : .02, .985] : [clamp(u, .02, .98), (p[1] - 1.465) / .24] }; });
  S.tube([[1.51, 0, -.014, f ? .043 : .051, .044, .05], [1.475, 0, -.012, f ? .043 : .052, .045, .052], [1.44, 0, -.006, f ? .048 : .058, .046, .056], [1.405, 0, 0, .072, .05, .062]], far ? 6 : 10, p => ({ z: Z.SKIN, ao: 1 - .45 * step(1.445, 1.5, p[1]) * step(-.03, .03, p[2]), b: headB(step(1.42, 1.5, p[1])) }));
  if (ears && !far) for (const s of [1, -1]) S.grid(4, 6, (i, j) => { const t = i / 3 * PI, a = j / 6 * 2 * PI, q = sin(t) + .02; return [s * (.0745 + .012 * (1 - cos(t)) * .5 + .002), 1.573 + cos(a) * q * .03 - (cos(a) < 0 ? 0 : -.002), -.008 + sin(a) * q * .017 - .006 * i / 3]; }, (p, i) => ({ z: Z.SKIN, ao: i === 3 ? .72 : .95, b: headB(1) }));
}
// 머리카락: 정수리에서 각도별 끝선까지 내려오는 껍질
const edge = (E, d) => { let i = 1; while (i < E.length - 1 && E[i][0] < d) i++; const a = E[i - 1], b = E[i]; return a[1] + (b[1] - a[1]) * step(a[0], b[0], d); };
function hair(S, far, E, th, o = {}) {
  const n = far ? 10 : 17, rows = far ? 5 : 7, hold = o.hold ?? 1.545, tail = 1.7 + th * 1.25;
  S.grid(rows + 1, n, (i, j) => {
    const a = j / n * 2 * PI + PI, d = abs(((a / PI * 180 + 180) % 360) - 180), yb = edge(E, d) + (o.jag || 0) * sin(j * 5.3), t = min(1, i / (rows - 1)), y = i ? yb + (tail - yb) * cos(t * PI / 2) ** .85 : tail;
    const last = i === rows, ry = max(hold, 1.6 + (y - 1.6) * (y > 1.6 ? .1 / (tail - 1.6) : 1));
    let g = th * (.5 + .5 * step(1.575, 1.655, max(y, d > 100 ? 1.62 : 0))) * (last ? -.35 : (.75 + .25 * step(1, .5, t)) * (1 + (o.noise ?? .16) * sin(j * 2.7 + i * 1.9))); if (y < hold) g += (o.out || 0) * step(hold, yb, y);
    const p = skullP(a, min(1.6999, ry), i ? g : 0); return [p[0], y - (last ? -.004 : 0), p[2] - (y < 1.5 && d > 90 ? (1.5 - y) * .12 : 0)];
  }, (p, i, j) => ({ z: o.z ?? Z.HAIR, ao: i === rows ? .45 : .78 + .22 * step(1.55, 1.68, p[1]), b: headB(p[1] < 1.47 ? .75 : 1), uv: [j / n * .9, p[1] * .12] }));
}
const HE = {
  short: [[0, 1.656], [28, 1.664], [50, 1.645], [66, 1.6], [80, 1.578], [94, 1.6], [112, 1.56], [140, 1.525], [180, 1.515]],
  crop: [[0, 1.664], [35, 1.668], [55, 1.64], [72, 1.59], [96, 1.6], [115, 1.56], [180, 1.525]],
  up: [[0, 1.658], [35, 1.65], [60, 1.612], [80, 1.6], [96, 1.6], [120, 1.55], [180, 1.525]],
  bob: [[0, 1.628], [32, 1.63], [44, 1.6], [56, 1.51], [90, 1.488], [180, 1.482]],
  long: [[0, 1.66], [20, 1.654], [36, 1.62], [50, 1.44], [72, 1.36], [120, 1.335], [180, 1.31]],
};
const HAIRS = ['short', 'crop', 'bob', 'pony', 'bun', 'long', 'cap', 'perm'];
function headOf(kind, far) {
  const S = new Shape(), f = ['bob', 'pony', 'bun', 'long', 'perm'].includes(kind) ? 1 : 0, hb = p => ({ z: Z.HAIR, ao: .9, b: headB(p[1] < 1.47 ? .75 : 1) });
  head(S, far, f, !['bob', 'long'].includes(kind));
  if (kind === 'short') hair(S, far, HE.short, .017, { jag: .005, noise: .3 });
  if (kind === 'crop') hair(S, far, HE.crop, .007, { noise: .08 });
  if (kind === 'bob') hair(S, far, HE.bob, .017, { out: .006, noise: .1, hold: 1.56 });
  if (kind === 'long') hair(S, far, HE.long, .015, { noise: .12, hold: 1.56, out: -.004 });
  if (kind === 'perm') hair(S, far, HE.up, .029, { noise: .3, jag: .004 });
  if (kind === 'pony' || kind === 'bun') hair(S, far, HE.up, .009, { noise: .1 });
  if (kind === 'pony') S.path([[0, 1.622, -.085], [0, 1.632, -.122], [0, 1.6, -.15], [0, 1.53, -.148], [0, 1.45, -.134], [0, 1.385, -.13]], [.014, .02, .028, .03, .022, .004], far ? 4 : 7, hb);
  if (kind === 'bun') S.path([[0, 1.655, -.07], [0, 1.668, -.088], [0, 1.682, -.112], [0, 1.692, -.135], [0, 1.695, -.146]], [.02, .036, .04, .027, .003], far ? 5 : 8, hb);
  if (kind === 'cap') {
    hair(S, far, HE.short, .01, { noise: .1 });
    const E = [[0, 1.647], [60, 1.64], [100, 1.625], [180, 1.605]]; hair(S, far, E, .02, { z: Z.ACC, noise: 0 });
    S.grid(4, far ? 4 : 8, (i, j) => { const m = far ? 4 : 8, a = (j / m - .5) * 2.1, R = [0, 1, 1, 0][i], q = [0, 0, -.004, -.004][i]; const p = skullP(a, 1.645, .018); return [p[0] * (1 - R * .06), 1.648 + q - R * .02 * cos(a) - R * .012 - .006 * abs(sin(a)), p[2] + R * .072 * cos(a * 1.35)]; }, (p, i) => ({ z: Z.ACC, ao: i > 1 ? .5 : .95, b: headB(1) }), false);
  }
  return S.build();
}

// ── 4. 옷차림 8종 ──
const FITS = ['teeLong', 'teeShorts', 'shirtLong', 'teeSkirt', 'dress', 'apron', 'office', 'teeSlim'];
function bodyOf(kind, far) {
  const S = new Shape(), f = ['teeSkirt', 'dress', 'teeSlim'].includes(kind) ? 1 : 0;
  const top = { shirtLong: 'loose', office: 'long' }[kind] || 'tee', sleeve = { shirtLong: 'loose', office: 'long', dress: 'none' }[kind] || 'tee';
  torso(S, far, { top, f, hem: kind === 'dress' || kind === 'teeSkirt' ? .97 : f ? .88 : .85 }); arms(S, far, sleeve, f);
  if (kind === 'teeSkirt') { legs(S, far, 'bare'); skirt(S, far, Z.BOT, .47, .8); }
  else if (kind === 'dress') { legs(S, far, 'bare'); skirt(S, far, Z.TOP, .4, 1.05); }
  else { hips(S, far, f); legs(S, far, { teeShorts: 'shorts', office: 'wide', teeSlim: 'slim' }[kind] || 'regular'); }
  if (kind === 'apron') {                               // 앞치마: 몸 앞면을 감싸는 판 + 끈
    const m = far ? 4 : 8, K = [[1.33, .5, .125, .11], [1.2, .62, .133, .16], [1.1, 1.25, .128, .172], [.98, 1.4, .125, .182], [.84, 1.35, .137, .192], [.66, 1.25, .142, .196], [.56, 1.2, .145, .198]];
    S.grid(K.length, m, (i, j) => { const [y, A, z, x] = K[i], a = (j / m - .5) * 2 * A; return [sin(a) * x, y, cos(a) ** .8 * z]; }, (p, i, j) => ({ z: Z.ACC, ao: j === 0 || j === m ? .85 : 1, uv: [p[0], p[1]], b: p[1] < .9 ? [6, clamp(.5 + p[0] / .16), step(.95, .6, p[1]), 0] : torB(p) }), false);
    if (!far) for (const s of [1, -1]) S.path([[s * .06, 1.33, .124], [s * .068, 1.41, .09], [s * .06, 1.452, .02], [s * .03, 1.462, -.05]], .008, 4, p => ({ z: Z.ACC, b: torB(p) }));
  }
  return S.build();
}

// ── 5. 소지품 (손에 든 것은 손 관절을 따라감) ──
const THINGS = ['backpack', 'sling', 'plastic', 'phone', 'cup', 'umbrella'];
function thingOf(kind) {
  const S = new Shape(), T = z => (p, i) => ({ z, b: torB(p) }), RH = (z, ao = 1) => () => ({ z, ao, b: [4, 1, 1, 0] }), LH = (z, ao = 1) => () => ({ z, ao, b: [3, 1, 1, 0] });
  if (kind === 'backpack') {
    S.tube([[1.43, 0, -.17, .03, .02, .02], [1.42, 0, -.175, .09, .045, .05], [1.36, 0, -.18, .128, .06, .072], [1.2, 0, -.18, .14, .062, .085], [1.03, 0, -.178, .138, .062, .088], [.985, 0, -.176, .11, .05, .065], [.98, 0, -.176, .02, .02, .02]], 10, (p, i) => ({ z: Z.ACC, ao: i > 4 ? .6 : 1, b: torB(p) }), 3.4);
    S.tube([[1.19, 0, -.262, .09, .012, .018], [1.17, 0, -.262, .1, .012, .028], [1.05, 0, -.262, .102, .012, .03], [1.03, 0, -.26, .09, .012, .015]], 8, p => ({ z: Z.ACC, ao: .82, b: torB(p) }), 3.4);
    for (const s of [1, -1]) S.path([[s * .085, 1.4, -.115], [s * .092, 1.442, -.03], [s * .098, 1.405, .07], [s * .106, 1.3, .11], [s * .122, 1.17, .1], [s * .165, 1.08, .05], [s * .16, 1.04, -.09]], .02, 4, p => ({ z: Z.ACC, ao: .75, b: torB(p) }), .3);
  }
  if (kind === 'sling') {
    S.path([[.175, .99, .05], [.1, 1.1, .108], [.02, 1.22, .124], [-.06, 1.34, .112], [-.1, 1.42, .075], [-.108, 1.447, 0], [-.095, 1.41, -.09], [.0, 1.26, -.124], [.1, 1.1, -.106], [.175, .99, -.05]], .014, 4, T(Z.ACC), .3);
    S.tube([[1.0, .2, 0, .02, .08], [.985, .203, 0, .034, .1], [.88, .206, 0, .042, .112], [.81, .206, 0, .038, .108], [.8, .204, 0, .01, .06]], 8, (p, i) => ({ z: Z.ACC, ao: i > 3 ? .6 : 1, b: [0, .1, 1, .3] }), 3.2);
  }
  if (kind === 'plastic') { // 비닐봉지
    for (const z of [-.03, .03]) S.path([[-.2, .775, z * .3], [-.2, .72, z], [-.2, .665, z * 1.6]], [.006, .01, .016], 4, RH(Z.ACC), .5);
    S.tube([[.68, -.2, 0, .022, .06], [.65, -.2, 0, .045, .09], [.58, -.2, 0, .066, .108], [.5, -.2, 0, .072, .112], [.45, -.2, 0, .058, .09], [.44, -.2, 0, .01, .02]], 9, (p, i) => ({ z: Z.ACC, ao: .85 + .15 * (i % 2), b: [4, 1, .15, 0], uv: [p[2], p[1]] }), 2.6, .05);
  }
  if (kind === 'phone') { S.box(-.2, .765, .026, .074, .152, .009, RH(Z.FIX, .05)); S.box(-.2, .765, .0312, .066, .14, .002, (p, ax, s) => RH(ax === 2 && s > 0 ? Z.GLOW : Z.FIX, ax === 2 && s > 0 ? 1 : .05)()); }
  if (kind === 'cup') { // 왼손 그릇 + 오른손 꼬치 (팔을 굽히면 +z가 위)
    S.grid(5, 9, (i, j) => { const a = j / 9 * 2 * PI, [z, R] = [[.008, .002], [.008, .036], [.064, .058], [.064, .053], [.045, .001]][i]; return [.2 + cos(a) * R, .775 + sin(a) * R, z + .01]; }, (p, i) => i > 3 ? { z: Z.FIX, ao: .32, b: [3, 1, 1, 0] } : LH(Z.FIX, .86)());
    S.path([[-.2, .8, .0], [-.2, .76, .05], [-.2, .72, .1]], .003, 3, RH(Z.FIX, .55)); S.path([[-.2, .745, .068], [-.2, .725, .094], [-.2, .708, .115]], [.008, .016, .006], 5, RH(Z.FIX, .22));
  }
  if (kind === 'umbrella') {
    S.path([[-.2, .8, -.1], [-.2, .8, -.02]], .012, 5, RH(Z.FIX, .08)); S.path([[-.2, .8, -.02], [-.2, .8, .9]], .005, 4, RH(Z.FIX, .4));
    for (const u of [0, 1]) S.grid(5, 16, (i, j) => { const a = j / 16 * 2 * PI, t = i / 4, R = .003 + .52 * sin(t * 1.25) / sin(1.25) * (1 - (i === 4 && j % 2 ? .07 : 0)); return [-.2 + cos(a) * R, .8 + sin(a) * R, .9 - .22 * t * t - u * .004]; }, (p, i, j) => ({ z: Z.ACC, ao: (u ? .45 : 1) * (j % 2 ? 1 : .9), b: [4, 1, 1, 0] }), true, u);
  }
  return S.build();
}

// ── 6. 얼굴 그림과 옷감 무늬 ──
const canvasFaces = () => {                             // 8칸: 청년·여성·수염·중년여성·노인 남·노인 여·안경·아이
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d');
  g.fillStyle = 'rgb(188,188,188)'; g.fillRect(0, 0, 1024, 512); g.lineCap = 'round';
  for (let k = 0; k < 8; k++) {
    const f = [1, 3, 5].includes(k), old = k === 4 || k === 5, kid = k === 7;
    g.setTransform(1600, 0, 0, -512 * 1 / .48, (k % 4) * 256 + 128, Math.floor(k / 4) * 256 + 256 + 1.465 * 512 / .48);
    const dot = (x, y, rx, ry, color, a) => { const G = g.createRadialGradient(0, 0, 0, 0, 0, 1); G.addColorStop(0, `rgba(${color},${a})`); G.addColorStop(1, `rgba(${color},0)`); g.save(); g.translate(x, y); g.scale(rx, ry); g.fillStyle = G; g.beginPath(); g.arc(0, 0, 1, 0, 7); g.fill(); g.restore(); };
    const line = (pts, w, color) => { g.strokeStyle = color; g.lineWidth = w; g.beginPath(); g.moveTo(pts[0], pts[1]); g.quadraticCurveTo(...pts.slice(2)); g.stroke(); };
    dot(0, 1.51, .05, .035, '196,150,140', f ? .25 : .12);
    for (const s of [-1, 1]) {
      const x = s * .031, y = 1.592, w = kid ? .0155 : .0145, h = old ? .0044 : f || kid ? .0066 : .0054;
      dot(s * .046, 1.56, .022, .016, '214,140,130', f || kid ? .3 : .15);
      dot(x, y + .003, .024, .014, '112,84,76', .5); dot(x, y - .013, .017, .006, '120,92,86', old ? .7 : .32);
      const lid = () => { g.beginPath(); g.moveTo(x - w, y - .0008 - s * -.0008); g.quadraticCurveTo(x, y + h * 1.75, x + w, y); g.quadraticCurveTo(x, y - h * 1.35, x - w, y); };
      g.save(); lid(); g.fillStyle = 'rgb(232,226,220)'; g.fill(); g.clip();
      g.fillStyle = '#2b1a12'; g.beginPath(); g.ellipse(x, y + .0006, .0056, .0056, 0, 0, 7); g.fill(); g.fillStyle = '#050404'; g.beginPath(); g.ellipse(x, y + .0006, .0026, .0026, 0, 0, 7); g.fill();
      g.fillStyle = '#fff'; g.beginPath(); g.ellipse(x + .002, y + .0026, .0011, .0011, 0, 0, 7); g.fill(); g.restore();
      line([x - w, y, x, y + h * 1.9, x + w, y], f ? .0026 : .0017, '#1b100d'); line([x - w * .8, y - .0006, x, y - h * 1.35, x + w * .8, y - .0006], .0008, 'rgba(70,40,34,.7)');
      line([x - w, y + .004, x, y + h * 1.75 + .0042, x + w, y + .003], .0008, 'rgba(90,58,48,.6)');
      const B = old ? 'rgba(120,112,106,.8)' : 'rgba(36,24,20,.82)', t = f ? .0026 : .0044;
      line([x - s * .014, 1.608, x + s * .002, 1.6165, x + s * .02, 1.609], t, B); line([x - s * .012, 1.6085, x, 1.6145, x + s * .008, 1.614], t * .9, B);
      dot(s * .0066, 1.5455, .0042, .0026, '40,20,16', .85); dot(s * .0135, 1.553, .005, .008, '120,86,78', .45);  // 콧구멍·콧볼
      if (old || k === 3 || k === 2) line([s * .017, 1.548, s * .027, 1.536, s * .029, 1.518], .0014, `rgba(100,70,60,${old ? .55 : .3})`);
      if (old) for (let q = 0; q < 3; q++) line([s * .05, 1.594 - q * .005, s * .056, 1.594 - q * .007, s * .061, 1.597 - q * .009], .0008, 'rgba(105,75,66,.5)');
      if (k === 6 || k === 4) { g.strokeStyle = 'rgba(24,22,24,.95)'; g.lineWidth = .0021; g.beginPath(); g.ellipse(x, 1.589, .021, .016, 0, 0, 7); g.stroke(); line([x + s * .021, 1.592, s * .064, 1.594, s * .078, 1.592], .0022, 'rgba(24,22,24,.95)'); if (s > 0) line([-.01, 1.593, 0, 1.597, .01, 1.593], .002, 'rgba(24,22,24,.95)'); }
    }
    if (old) for (let q = 0; q < 3; q++) line([-.034, 1.629 + q * .007, 0, 1.632 + q * .007, .034, 1.629 + q * .007], .0009, 'rgba(105,75,66,.42)');
    dot(0, 1.569, .006, .02, '225,220,214', .35);
    const lip = f ? (old ? '172,104,98' : '196,78,82') : '158,102,94', m = f || kid ? .02 : .0225;
    g.fillStyle = `rgba(${lip},.85)`; g.beginPath(); g.moveTo(-m, 1.5215); g.quadraticCurveTo(-.008, 1.5285, 0, 1.5268); g.quadraticCurveTo(.008, 1.5285, m, 1.5215); g.quadraticCurveTo(0, f ? 1.5085 : 1.5115, -m, 1.5215); g.fill();
    line([-m, 1.5215, 0, 1.519, m, 1.5215], .0014, 'rgba(66,26,24,.9)'); dot(0, 1.507, .015, .004, '110,78,70', .45); dot(0, 1.534, .005, .006, '140,108,100', .4);
    if (k === 2) { dot(0, 1.5, .05, .022, '78,66,62', .5); dot(0, 1.5325, .024, .005, '60,48,44', .62); }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
};
function clothMask() {                                  // R 주름·결, G 줄무늬, B 체크, A 꽃무늬 (반복 무늬)
  const n = 256, D = new Uint8Array(n * n * 4), q = rng(31), L = Array.from({ length: 1024 }, () => q()), fl = Array.from({ length: 26 }, () => [q() * n, q() * n, 7 + q() * 9, q() * 6, 4 + Math.floor(q() * 3)]);
  const vn = (x, y, fx, fy) => { x = ((x % 1) + 1) % 1 * fx; y = ((y % 1) + 1) % 1 * fy; const a = Math.floor(x), b = Math.floor(y), u = step(0, 1, x - a), v = step(0, 1, y - b), h = (i, j) => L[(i % fx) + (j % fy) * 17 + fx * 31 & 1023]; return (h(a, b) * (1 - u) + h(a + 1, b) * u) * (1 - v) + (h(a, b + 1) * (1 - u) + h(a + 1, b + 1) * u) * v; };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = (y * n + x) * 4, X = x / n, Y = y / n, wx = X + .09 * sin(2 * PI * Y) + .05 * sin(4 * PI * Y + 1), fold = .52 * vn(wx + Y, 2 * Y - X, 3, 2) + .32 * vn(wx - Y, X + Y, 5, 4) + .16 * vn(X, Y, 14, 11);
    D[i] = 232 * fold + 9 * q();
    D[i + 1] = y % 32 < 13 ? 255 : 0;
    D[i + 2] = 255 * ((x % 32 < 11 ? .5 : 0) + (y % 32 < 11 ? .5 : 0));
    let a = 0; for (const [fx, fy, R, ph, k] of fl) { let dx = abs(x - fx), dy = abs(y - fy); dx = x - fx - (dx > n / 2 ? sign(x - fx) * n : 0); dy = y - fy - (dy > n / 2 ? sign(y - fy) * n : 0); const d = hypot(dx, dy); if (d < R * (.68 + .32 * cos(Math.atan2(dy, dx) * k + ph))) a = d < R * .24 ? .35 : 1; }
    D[i + 3] = 255 * a;
  }
  const t = new THREE.DataTexture(D, n, n, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}

// ── 7. 꼭짓점 셰이더: 사람별 자세 표(texture)를 읽어 관절을 굽힘 ──
const HEADER = `
attribute float iId; attribute vec2 aZ; attribute vec4 aB; uniform highp sampler2D tPose, tLook;
vec4 D(int i){ return texelFetch(tPose, ivec2(i,int(iId+.5)),0); } vec4 K(int i){ return texelFetch(tLook, ivec2(i,int(iId+.5)),0); }
void jx(inout vec3 p, inout vec3 n, vec3 o, float a){ float c=cos(a),s=sin(a); p-=o; p.yz=vec2(p.y*c-p.z*s,p.y*s+p.z*c); n.yz=vec2(n.y*c-n.z*s,n.y*s+n.z*c); p+=o; }
void jy(inout vec3 p, inout vec3 n, vec3 o, float a){ float c=cos(a),s=sin(a); p-=o; p.xz=vec2(p.x*c+p.z*s,p.z*c-p.x*s); n.xz=vec2(n.x*c+n.z*s,n.z*c-n.x*s); p+=o; }
void jz(inout vec3 p, inout vec3 n, vec3 o, float a){ float c=cos(a),s=sin(a); p-=o; p.xy=vec2(p.x*c-p.y*s,p.x*s+p.y*c); n.xy=vec2(n.x*c-n.y*s,n.x*s+n.y*c); p+=o; }
void person(inout vec3 p, inout vec3 n){
  int part=int(aB.x+.5); vec4 k=K(0), d0=D(0), d5=D(5), d6=D(6); float w=k.y, sp=1.;
  if(part==0||part==6) p.z+=k.z*exp(-pow((p.y-1.05)/.12,2.))*smoothstep(-.02,.09,p.z)*(1.-.4*smoothstep(.05,.16,abs(p.x)));
  if(part!=5) p.xz*=w;
  float L=D(1).x, R=D(2).x, f=smoothstep(-.06,.06,p.z), hem=mix(mix(R,L,aB.y),mix(min(L,R),max(L,R),f),.6);
  if(part==0&&aB.w>0.) jx(p,n,vec3(0.,.92,0.),-mix(mix(R,L,aB.z),mix(min(L,R),max(L,R),f),.6)*aB.w);
  if(part==0) sp=aB.y;
  else if(part==5){ vec3 o=vec3(0.,1.475,-.012); p=mix(p,(p-o)*k.w+o,aB.z); jz(p,n,o,d6.z*aB.z); jx(p,n,o,d6.y*aB.z); jy(p,n,o,d6.x*aB.z); }
  else if(part<=2){ vec4 a=part==1?D(1):D(2); float s=part==1?1.:-1.; sp=0.;
    jx(p,n,vec3(0.,.085,0.),-a.z*aB.w); jx(p,n,vec3(0.,.48,-.004),a.y*aB.z); jx(p,n,vec3(0.,.9,0.),-a.x*aB.y); jz(p,n,vec3(s*.085*w,.9,0.),s*a.w*aB.y); }
  else if(part<=4){ vec4 a=part==3?D(3):D(4), t=D(7); float s=part==3?1.:-1.; vec3 o=vec3(s*.17*w,1.39,0.);
    jy(p,n,vec3(s*.2*w,0.,.004),s*(part==3?t.x:t.y)*aB.w); jx(p,n,vec3(0.,1.11,0.),-a.z*aB.z); jy(p,n,vec3(s*.195*w,0.,0.),-s*a.w*aB.y); jx(p,n,o,-a.x*aB.y); jz(p,n,o,s*a.y*aB.y); }
  else { sp=0.; jx(p,n,vec3(0.,.92,0.),-hem*aB.z); }
  vec3 o=vec3(0.,.98,0.); if(sp>0.){ jy(p,n,o,d5.y*sp); jx(p,n,o,d5.x*sp); jz(p,n,o,d5.z*sp); }
  jz(p,n,vec3(0.),d5.w); jy(p,n,vec3(0.),d6.w); p.x+=D(7).z; p*=k.x; jy(p,n,vec3(0.),d0.w); p+=d0.xyz;
}`;
function skin(m, U, color) {
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    if (!color) { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>' + HEADER).replace('#include <begin_vertex>', 'vec3 transformed=position, nn=vec3(0.,1.,0.); person(transformed,nn);'); return; }
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>' + HEADER + `
varying vec3 vK, vQ; varying vec4 vS; varying vec2 vW;`)
      .replace('#include <beginnormal_vertex>', `vec3 pp=position, objectNormal=normal; person(pp,objectNormal);
int zn=int(aZ.x+.5); vec4 c=zn>=1&&zn<=6?K(zn):vec4(.75,.74,.7,0.); if(zn==8) c=vec4(.4,.6,.9,0.); vK=c.rgb*aZ.y; vQ=position; vS=vec4(aZ.x,c.w,K(5).w,K(4).w);
vW=zn==1?(vec2(mod(c.w,4.),1.-floor(c.w/4.))+uv)*vec2(.25,.5):uv;`)
      .replace('#include <begin_vertex>', 'vec3 transformed=pp;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tFace, tCloth; varying vec3 vK, vQ; varying vec4 vS; varying vec2 vW;')
      .replace('#include <color_fragment>', `
vec3 k=vK; float z=floor(vS.x+.5), hh=0., pt=floor(vS.y+.5);
if(z==1.) k*=texture2D(tFace,vW).rgb*2.;
else if(z==4.){ float g=texture2D(tCloth,vec2(vW.x*9.,vW.y*2.)).r; g=.6*g+.4*texture2D(tCloth,vec2(vW.x*23.,vW.y*3.)).r; k*=.4+1.5*g; hh=g*.006; }
else if(z==2.||z==3.||z==6.){
  vec4 t=texture2D(tCloth,vW*(z==3.?2.1:2.6)+vS.w); hh=t.r*(z==6.?.003:.0075); k*=.84+.3*t.r;
  vec4 q=texture2D(tCloth,vec2(vQ.x*(vQ.z>0.?1.:-1.),vQ.y)*2.9); vec3 k2=mix(vK*.35,vec3(.8,.77,.7),step(dot(vK,vec3(.33)),.32));
  if(z==2.){
    if(pt==1.) k=mix(k,k2*(.84+.3*t.r),q.g*.85); else if(pt==2.) k=mix(k,k2,q.b*.6); else if(pt==3.) k=mix(k,k2,q.a*.8);
    else if(pt==4.&&vQ.z>0.&&abs(vQ.x)<.02){ k*=1.-.45*(1.-smoothstep(.001,.0035,abs(abs(vQ.x)-.016))); k=mix(k,vec3(.55),1.-smoothstep(.004,.0065,length(vec2(vQ.x,mod(vQ.y,.09)-.045)))); }
    else if(pt>=5.&&vQ.z>.03&&abs(vQ.x)<.085&&vQ.y>1.19&&vQ.y<1.33){ vec2 g=vec2(vQ.x,vQ.y-1.265); float a=pt==5.?step(length(g),.045)*step(.012,abs(g.y+g.x*.4)):pt==6.?step(abs(g.y),.03)*step(.25,fract(g.x*38.+floor(g.y*70.)*.37))*step(.3,fract(g.y*70.)):step(abs(g.x)+abs(g.y),.06)*step(.02,abs(abs(g.x)+abs(g.y)-.03)); k=mix(k,k2,a*.85); }
    k*=1.-.3*(1.-smoothstep(.001,.004,abs(vQ.y-1.436)))*step(abs(vQ.x),.1);
  } else if(z==3.){
    if(pt==1.){ k*=.8+.45*smoothstep(.02,.09,vQ.z+.03*sin(vQ.y*9.))*smoothstep(.25,.6,vQ.y)*(1.-smoothstep(.75,.9,vQ.y)); k*=.93+.14*fract(sin(dot(floor(vW*900.),vec2(12.9,78.2)))*43758.5); }
    else if(pt==3.) k=mix(k,k2,q.a*.8);
    k*=1.-.35*(1.-smoothstep(.001,.004,abs(vQ.z+.006)))*step(.1,abs(vQ.x));
  }
}
else if(z==5.){
  if(pt==2.){ float e=abs(fract((abs(vQ.x)-.058)*62.)-.5); k*=1.-.4*step(.135,vQ.z)*smoothstep(.36,.46,e); if(vQ.z>.035&&vQ.z<.085) k=vec3(.03,.026,.024); }
  else if(vQ.z>.015&&vQ.z<.09&&vQ.y>.05){ k=mix(k,vec3(.6),step(.62,fract(vQ.z*75.))*step(abs(abs(vQ.x)-.083),.017)*step(.5,vS.w)); }
  k=mix(pt==2.?vec3(.05):vS.w>.5?vec3(.55,.54,.5):vec3(.04),k,smoothstep(.016,.02,vQ.y));
}
diffuseColor.rgb=k;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=z==1.?.52:z==4.?.58:z==5.?.5:z==0.?.4:z==6.?.7:.88;')
      .replace('#include <normal_fragment_maps>', `{ vec3 sx=-dFdx(vViewPosition), sy=-dFdy(vViewPosition), r1=cross(sy,normal), r2=cross(normal,sx); float dt=dot(sx,r1); vec2 dh=vec2(dFdx(hh),dFdy(hh))*smoothstep(22.,6.,length(vViewPosition)); normal=normalize(abs(dt)*normal-sign(dt)*(dh.x*r1+dh.y*r2)); }`)
      .replace('#include <emissivemap_fragment>', 'if(z==8.) totalEmissiveRadiance+=vK*1.6;');
  };
  m.customProgramCacheKey = () => 'people' + (color ? 1 : 0); return m;
}

// ── 8. 사람별 겉모습과 자세 ──
const TOPS = ['#e9e6de', '#d9d4c6', '#8e2f28', '#34567f', '#c9a23c', '#3f7057', '#23262d', '#c08495', '#7d868f', '#f0f0ee', '#4a3a63', '#1c1d20', '#a9b9c6', '#b5573a', '#5b6a4a', '#d8c9a6'];
const PANTS = ['#1f2633', '#33425c', '#4d5f7d', '#554d43', '#17171a', '#857b69', '#3d4038', '#6b5c4a'], SKINS = ['#b9835c', '#a87048', '#98613d', '#c69468', '#96643f', '#85573a', '#b17a53', '#cf9f78'];
const HAIRC = ['#100c0a', '#17100c', '#1f1510', '#0c0b0c', '#33211a', '#4a2f20'], GREY = ['#8a857f', '#5d5955', '#b3aea8'], SHOES = ['#d9d9d5', '#1a1a1c', '#5f3d27', '#2b2e36', '#8b8f94', '#9a3b32'], BAGS = ['#23262c', '#6b4a2f', '#2f4a63', '#8b2f2a', '#5d6248', '#c7b28c'];
const POSE = 8, LOOK = 7;
function outfit(r, T, i, o) {
  const set = (k, c, w = 0) => { const v = col(c); T.set([v[0], v[1], v[2], w], (i * LOOK + k) * 4); };
  const f = o.sex === 'female', age = r(), kid = !o.act && age < .05, old = age > .84, cook = o.act === 'cook';
  const fit = cook ? 'apron' : kid ? 'teeShorts' : f ? pick(r, old ? ['teeSkirt', 'shirtLong', 'teeLong'] : ['teeSkirt', 'dress', 'teeSlim', 'teeSlim', 'teeLong', 'office', 'teeShorts']) : pick(r, old ? ['shirtLong', 'shirtLong', 'office'] : ['teeLong', 'teeLong', 'teeShorts', 'teeShorts', 'shirtLong', 'office']);
  const hd = kid ? (f ? 'bob' : 'short') : f ? pick(r, old ? ['perm', 'perm', 'bun', 'bob'] : ['bob', 'pony', 'pony', 'bun', 'long', 'long']) : pick(r, old ? ['crop', 'short', 'cap'] : ['short', 'short', 'short', 'crop', 'cap']);
  const h = kid ? .68 + r() * .12 : (f ? .915 : .985) + (r() + r() - 1) * .055 - (old ? .025 : 0), wide = .93 + r() * .1 + (r() < .2 ? .1 : 0) + (old ? .03 : 0);
  T.set([h, wide, kid ? 0 : r() * r() * (old || r() < .3 ? .075 : .03), kid ? 1.2 : 1.0], i * LOOK * 4);
  const face = kid ? 7 : old ? (f ? 5 : 4) : f ? (r() < .6 ? 1 : 3) : pick(r, [0, 0, 2, 6]), sk = pick(r, SKINS), shirt = fit === 'shirtLong' || fit === 'office';
  const pt = fit === 'dress' ? pick(r, [0, 3, 3]) : shirt ? pick(r, [4, 4, 2, f ? 3 : 4]) : pick(r, [0, 0, 1, 5, 6, 7]);
  const jeans = !shirt && r() < .5;
  set(1, sk, face); set(2, pick(r, TOPS), pt); set(3, jeans ? pick(r, ['#2c3c57', '#455a7c', '#222b3b']) : fit === 'teeSkirt' ? pick(r, [...PANTS, '#7a3a34', '#8c6f4a']) : pick(r, PANTS), jeans ? 1 : fit === 'teeSkirt' && r() < .4 ? 3 : 0);
  set(4, pick(r, old && r() < .8 ? GREY : HAIRC), r()); { const sandal = r() < .32 && !shirt; set(5, sandal ? sk : pick(r, SHOES), sandal ? 2 : 0); } set(6, cook ? pick(r, ['#2b3440', '#7d2622', '#d8d2c2', '#2f5a49']) : pick(r, BAGS));
  const act = o.act || (cook ? 'cook' : o.v ? (r() < .08 ? 'phone' : r() < .035 ? 'umbrella' : 'walk') : pick(r, ['stand', 'stand', 'phone', 'phone', 'eat', 'eat', 'hip', 'talk']));
  const bag = act === 'phone' ? 'phone' : act === 'eat' ? 'cup' : act === 'umbrella' ? 'umbrella' : null, extra = !cook && r() < .38 ? (o.v && !bag && r() < .45 ? 'plastic' : f ? 'sling' : pick(r, ['backpack', 'backpack', 'sling'])) : null;
  if (extra === 'plastic') set(6, pick(r, ['#d8dcdc', '#d8dcdc', '#a83a36', '#c9b98a']));
  Object.assign(o, { fit, hd, act, things: [bag, extra].filter(Boolean), h, old, f, stride: .33 + abs(o.v) * .1 });
}
const bump = (x, c, w) => { x = (x - c) / w; return exp(-x * x); };
const gait = p => {                                     // 한 걸음 주기: 엉덩이·무릎·발바닥 각도
  p = ((p % (2 * PI)) + 2 * PI) % (2 * PI);
  return [cos(p) + .12, .07 + .16 * bump(p, .75, .5) + .9 * bump(p, 4.4, .85), .3 * bump(p, 0, .4) + .3 * bump(p, 2 * PI, .45) - .78 * bump(p, 3.45, .72)];
};
function pose(o, t, D, i) {
  const q = i * POSE * 4, k = o.ph; let hl = 0, kl = .03, fl = 0, hr = 0, kr = .03, fr = 0, al = .03, ar = .03;
  let L = [.02, .09, .32, .25], R = [.03, .09, .26, .2], sp = o.old ? .13 : .02, sy = 0, sr = 0, roll = 0, py = 0, hy = 0, hp = o.old ? -.06 : 0, hz = 0, tl = .15, tr = .15, sx = 0;
  const breath = sin(t * 1.5 + k) * .008;
  if (o.v) {
    const A = o.stride, a = gait(o.step), b = gait(o.step + PI), c = cos(o.step), s = sin(o.step);
    [hl, kl, fl] = [a[0] * A, a[1], a[2]]; [hr, kr, fr] = [b[0] * A, b[1], b[2]]; al = ar = .005;
    L = [-c * A * .85, .08, .28 + max(0, -c) * .35, .1]; R = [c * A * .85, .08, .28 + max(0, c) * .35, .1];
    py = -c * .09; sy = c * .17; sr = s * .025; roll = -s * .022; sx = s * .016; sp += .035; hy = sin(t * .37 + k * 3) > .72 ? sin(t * .9 + k) * .5 : -c * .05;
    if (o.things.includes('plastic')) R = [c * .12, .1, .1, 0];
    if (o.things.includes('backpack')) sp += .04;
  } else {                                              // 체중을 한쪽 다리에 싣고 가끔 바꿈
    const w = clamp(sin(t * .21 + k * 2) * 3, -1, 1), g = max(0, w), m = max(0, -w);
    roll = w * .035; sr = -w * .045; sx = w * -.022; kl += g * .26; hl += g * .17; kr += m * .26; hr += m * .17; al = .07 + g * .04; ar = .07 + m * .04;
    hy = clamp(sin(t * .33 + k * 5) * 1.8, -.75, .75) * .8; L[2] += breath * 4;
  }
  sp += breath;
  if (o.act === 'phone') { R = [.42 + breath, .04, 1.62, .42]; tr = 1.2; hy = -.08; hp = .42; if (o.f && !o.v) { L = [.36, .02, 1.5, .72]; tl = 1.1; } }
  if (o.act === 'eat') { const b = step(.2, .85, sin(t * .9 + k)); L = [.42, .06, 1.38, .3]; tl = 1.35; R = [.48 + b * .32, .1 + b * .12, 1.3 + b * .78, .4 + b * .12]; tr = .5; hy *= 1 - b * .8; hp = .22 - b * .12 + (b > .6 ? sin(t * 7) * .02 : 0); }
  if (o.act === 'umbrella') { R = [.5, .06, 1.07, .12]; tr = .1; }
  if (o.act === 'hip') { L = [-.42, .62, 1.5, 1.0]; tl = .6; R = [.05, .08, .3, .1]; }
  if (o.act === 'talk') { const b = .5 + .5 * sin(t * 1.7 + k), e = step(-.2, .5, sin(t * .5 + k)); L = [.25 * e, .1, .3 + e * (.9 + b * .35), .15]; R = [.3 * e, .12, .3 + e * (1.1 - b * .3), .1 + b * .2 * e]; tl = tr = .15 + e; hp = sin(t * 2.1 + k) * .05; hy *= .35; }
  if (o.act === 'cook') { const b = sin(t * 5 + k), e = sin(t * .4 + k); L = [.5, .1, .85, .35]; tl = 1.2; R = [.6 + b * .07, .14 + b * .05, .9 - b * .12, .3 + b * .1]; tr = .7; sp += .1; hp = e > .6 ? 0 : .38; hy *= e > .6 ? 1 : .2; }
  if (o.act === 'sit') { hl = hr = 1.42; kl = kr = 1.42; al = ar = .12; roll = sr = sx = 0; L = [.5, .06, 1.1, .4]; R = [.55, .06, 1.15, .4]; hp = .15; }
  // 두 발 중 낮은 쪽이 땅에 닿도록 높이 결정
  let y = 1e9;
  for (const [h, n, f] of [[hl, kl, fl], [hr, kr, fr]]) { const a = .9 - .42 * cos(h) - .395 * cos(h - n); y = min(y, a - .085 * cos(f) - max(.065 * sin(f), -.165 * sin(f))); }
  D[q] = o.x; D[q + 1] = o.y - y * o.h; D[q + 31] = o.y; D[q + 2] = o.z; D[q + 3] = o.dir;
  D[q + 4] = hl; D[q + 5] = kl; D[q + 6] = fl - hl + kl; D[q + 7] = al; D[q + 8] = hr; D[q + 9] = kr; D[q + 10] = fr - hr + kr; D[q + 11] = ar;
  D.set(L, q + 12); D.set(R, q + 16); D[q + 20] = sp; D[q + 21] = sy; D[q + 22] = sr; D[q + 23] = roll; D[q + 24] = hy; D[q + 25] = hp - (o.old ? 0 : sp * .6); D[q + 26] = hz; D[q + 27] = py; D[q + 28] = tl; D[q + 29] = tr; D[q + 30] = sx;
}

// ── 9. 빈자리 지도: 중심 구간 길가를 15cm 칸으로 나눠 바닥 높이와 장애물까지의 거리를 적어 둠 ──
const CELL = .15;
async function terrain(scene, segs, blocked, spots, core) {
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const s of segs) { x0 = min(x0, s.x1, s.x2); x1 = max(x1, s.x1, s.x2); z0 = min(z0, s.z1, s.z2); z1 = max(z1, s.z1, s.z2); }
  x0 -= 15; z0 -= 15; const w = Math.ceil((x1 + 15 - x0) / CELL), h = Math.ceil((z1 + 15 - z0) / CELL), near = new Uint8Array(w * h), hard = new Uint8Array(w * h), high = new Uint8Array(w * h);
  const at = (x, z) => { const i = Math.floor((x - x0) / CELL), j = Math.floor((z - z0) / CELL); return i < 0 || j < 0 || i >= w || j >= h ? -1 : j * w + i; };
  for (const s of segs) { const W = s.w / 2 + s.sw; for (let u = -1; u <= s.len + 1; u += CELL * .7) for (let d = -W - .6; d <= W + .6; d += CELL * .7) { const k = at(s.x1 + s.dx * u - s.dz * d, s.z1 + s.dz * u + s.dx * d); if (k < 0) continue; if (near[k]) continue; near[k] = 1; if (abs(d) > W - .7 && blocked(s.x1 + s.dx * u - s.dz * d, s.z1 + s.dz * u + s.dx * d)) hard[k] = 1; } await rest(); }
  // 도시 mesh를 훑어 무릎~머리 높이에 걸리는 면을 장애물로 표시
  const list = []; scene.traverse(o => { if (o.isMesh && !o.isInstancedMesh && (o.parent?.cx !== undefined && !['road', 'yard', 'marks', 'pool', 'grime', 'glow', 'signs', 'roof', 'tile'].includes(o.name) || /^ends/.test(o.name)) && o.geometry.attributes.position) list.push(o); });
  for (const o of list) {
    const p = o.geometry.attributes.position.array, ix = o.geometry.index?.array, n = ix ? ix.length : p.length / 3, floor = o.name === 'side';
    for (let i = 0; i < n; i += 3) {
      if (i % 6000 === 0) await rest();
      const a = (ix ? ix[i] : i) * 3, b = (ix ? ix[i + 1] : i + 1) * 3, c = (ix ? ix[i + 2] : i + 2) * 3, lo = min(p[a + 1], p[b + 1], p[c + 1]), hi = max(p[a + 1], p[b + 1], p[c + 1]);
      if (floor ? hi < .1 : hi < .32 || lo > 1.85) continue;
      const L = max(hypot(p[a] - p[b], p[a + 1] - p[b + 1], p[a + 2] - p[b + 2]), hypot(p[c] - p[b], p[c + 1] - p[b + 1], p[c + 2] - p[b + 2]), hypot(p[a] - p[c], p[a + 1] - p[c + 1], p[a + 2] - p[c + 2]));
      if (L < 6) { const k = at(p[a], p[a + 2]), q = at(p[b], p[b + 2]); if ((k < 0 || !near[k]) && (q < 0 || !near[q]) && L < .6) continue; }
      const m = min(400, max(1, Math.ceil(L / .12)));
      for (let u = 0; u <= m; u++) for (let v = 0; v <= m - u; v++) { const f = u / m, g = v / m, e = 1 - f - g, y = p[a + 1] * e + p[b + 1] * f + p[c + 1] * g; if (floor ? y < .1 : y < .32 || y > 1.85) continue; const k = at(p[a] * e + p[b] * f + p[c] * g, p[a + 2] * e + p[b + 2] * f + p[c + 2] * g); if (k >= 0 && near[k]) (floor ? high : hard)[k] = 1; }
    }
  }
  const box = (x, z, cx, cz, a, b) => { for (let u = -a; u <= a; u += .1) for (let v = -b; v <= b; v += .1) { const k = at(x + cx * u - cz * v, z + cz * u + cx * v); if (k >= 0) hard[k] = 1; } };
  for (const s of spots) { const c = cos(s.heading ?? 0), n = -sin(s.heading ?? 0);
    box(s.x, s.z, c, n, 1.0, .52); if (s.tables && !s.tables.length) box(s.x - c * 1.95, s.z - n * 1.95, c, n, .55, .5);   // 수레와 옆에 쌓은 의자·음료통
    for (const t of s.tables || []) box(t.x, t.z, c, n, t.w / 2 + .05, t.d / 2 + .05); for (const t of s.seats || []) box(t.x, t.z, c, n, .17, .17); }
  for (const b of core?.boxes || []) box(b.x, b.z, b.dx, b.dz, b.a, b.b);
  const far = new Float32Array(w * h);
  const measure = () => {                               // 가장 가까운 장애물까지의 거리(m)
    for (let k = 0; k < far.length; k++) far[k] = hard[k] || !near[k] ? 0 : 9;
    const A = CELL, B = CELL * 1.414; for (let j = 1; j < h - 1; j++) for (let i = 1, k = j * w + 1; i < w - 1; i++, k++) if (far[k]) far[k] = min(far[k], far[k - 1] + A, far[k - w] + A, far[k - w - 1] + B, far[k - w + 1] + B);
    for (let j = h - 2; j > 0; j--) for (let i = w - 2, k = j * w + i; i > 0; i--, k--) if (far[k]) far[k] = min(far[k], far[k + 1] + A, far[k + w] + A, far[k + w + 1] + B, far[k + w - 1] + B);
  };
  await rest(); measure(); await rest();
  return { measure, box, room: (x, z) => { const k = at(x, z); return k < 0 ? 0 : far[k]; }, y: (x, z) => { const k = at(x, z); return k >= 0 && high[k] ? .15 : .04; }, disc(x, z, R) { for (let a = -R; a <= R; a += .1) for (let b = -R; b <= R; b += .1) if (a * a + b * b <= R * R) { const k = at(x + a, z + b); if (k >= 0) hard[k] = 1; } } };
}

// ── 10. 걷는 길: 길 한쪽마다 장애물을 피해 가는 길과 오는 길을 하나의 고리로 이음 ──
function trails(lines, G, busy) {
  const out = [], U = .25, V = .125;
  for (const l of lines) for (const e of [-1, 1]) {
    const pos = (u, d) => { const [s, v] = l.at(u); return [s.x1 + s.dx * v - s.dz * d * e, s.z1 + s.dz * v + s.dx * d * e]; }, lo = l.w / 2 - (CAR ? .7 : l.w > 9 ? 2 : 1.4), m = Math.floor((l.w / 2 + l.sw - .2 - lo) / V) + 1; let a = 2.5, b = l.len - 2.5;
    while (a < b && busy(l, ...pos(a, l.w / 2))) a += U; while (b > a && busy(l, ...pos(b, l.w / 2))) b -= U; const n = Math.floor((b - a) / U); if (n < 32) continue;
    const solve = other => {                            // 동적 계획법: 부딪히지 않으면서 덜 꺾이는 길
      const C = new Float32Array(n * m), from = new Int16Array(n * m);
      for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
        const d = lo + j * V, p = pos(a + i * U, d), q = G.room(...p); let c = q < .24 ? 80 : q < .32 ? 9 : q < .45 ? 1.2 : 0; if (d < l.w / 2) c += .25 + (l.w / 2 - d) * .5; if (other) { const g = abs(other[i] - d); c += g < .55 ? 40 : g < .75 ? 4 : 0; }
        if (!i) { C[j] = c; continue; } let best = 1e9; for (let t = -1; t <= 1; t++) { const k = j + t; if (k < 0 || k >= m) continue; const v = C[(i - 1) * m + k] + (t ? .45 : 0); if (v < best) { best = v; from[i * m + j] = k; } } C[i * m + j] = best + c;
      }
      let j = 0; for (let k = 1; k < m; k++) if (C[(n - 1) * m + k] < C[(n - 1) * m + j]) j = k; const D = new Float32Array(n); for (let i = n - 1; i >= 0; i--) { D[i] = lo + j * V; j = from[i * m + j]; } return D;
    };
    const smooth = D => D.map((d, i) => { for (const w of [6, 3]) { let s = 0, c = 0; for (let k = max(0, i - w); k <= min(n - 1, i + w); k++) { s += D[k]; c++; } if (G.room(...pos(a + i * U, s / c)) >= min(.32, G.room(...pos(a + i * U, d)))) return s / c; } return d; });
    const A = solve(null), B = solve(A), P = [], turn = (u, p, q, way) => { const c = (p + q) / 2, R = (q - p) / 2; for (let k = 1; k < 6; k++) { const t = k / 6 * PI; P.push(pos(u + way * abs(R) * sin(t), c - R * cos(t))); } };
    const SA = smooth(A), SB = smooth(B); for (let i = 0; i < n; i++) P.push(pos(a + i * U, SA[i])); turn(a + (n - 1) * U, SA[n - 1], SB[n - 1], 1); for (let i = n - 1; i >= 0; i--) P.push(pos(a + i * U, SB[i])); turn(a, SB[0], SA[0], -1);
    const S = [0]; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; S.push(S[i] + hypot(q[0] - p[0], q[1] - p[1])); }
    out.push({ P, S, len: S[P.length], l, tight: P.filter(p => G.room(...p) < .24).length / P.length, at(s) { s = ((s % this.len) + this.len) % this.len; let i = 0, j = P.length; while (j - i > 1) { const k = i + j >> 1; if (S[k] <= s) i = k; else j = k; } const f = (s - S[i]) / (S[i + 1] - S[i] || 1), p = P[i], q = P[(i + 1) % P.length]; return [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f]; } });
  }
  return out;
}

// ── 11. 거리의 사람들 ──
const WEAR = ['#c9c6bc', '#5a7390', '#9a5a52', '#b9a878', '#6f8f80', '#8f979d', '#8a7d6c', '#b59aa0', '#a3b4c4', '#6d6a7c', '#7d8a6c', '#3a3f48', '#d2d2cc', '#7d9ab0'], LOWER = [[1, 1, 1], [.55, .56, .62], [1.25, 1.15, 1], [.8, .68, .55], [.7, .8, 1]];
const ROLE = { vendor: ['work_table', 'work_table', 'work_table', 'idle_look_around'], sit: ['sit_table_idle', 'sit_table_idle', 'sit_chair_idle'], buyer: ['idle', 'idle_look_around', 'listen', 'phone_text'], phone: ['phone_text', 'phone_text', 'idle_look_around'], drink: ['drink', 'drink', 'idle'], stand: ['idle', 'idle_look_around'], talk: ['talk'], listen: ['listen'], walk: ['walk'] };
const OLD = { vendor: 'cook', sit: 'sit', buyer: 'stand', phone: 'phone', drink: 'eat', stand: 'stand', talk: 'talk', listen: 'talk', walk: 'walk' };
export async function buildPeople(scene, city, blocked, at, count = 70, spots = null) {
  const N = Q.tier === 'phone' ? 35 : max(90, count), segs = city.segs.some(s => s.core) ? city.segs.filter(s => s.core) : city.segs.filter(s => s.main), lines = city.lines.filter(l => city.core ? l.core : l.main);
  const G = await terrain(scene, segs, blocked, spots || [], city.core), list = [];
  const mix = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  // 자리: 사람이 있을 수 있는 곳을 넉넉히 정해 두고, 툭툭이 움직이면 안 보이는 사람을 앞쪽 빈자리로 옮김
  const slots = [], clear = (x, z, R) => slots.every(o => (o.x - x) ** 2 + (o.z - z) ** 2 > R * R), S = mix((spots || []).filter(s => s.vendor && !blocked(s.vendor.x, s.vendor.z)));
  const slot = (kind, x, z, dir, o = {}) => { o = { kind, x, z, dir, y: G.y(x, z), by: null, ...o }; slots.push(o); return o; };
  for (const s of S) slot('vendor', s.vendor.x, s.vendor.z, s.vendor.heading + (r() - .5) * .16, { y: .15 });
  for (const s of S) for (const t of s.tables) { const n = r() < .55 ? 2 : 3; let k = 0; for (const q of mix(s.seats.filter(q => hypot(q.x - t.x, q.z - t.z) < .8))) if (k < n && !blocked(q.x, q.z) && clear(q.x, q.z, .55)) { slot('sit', q.x, q.z, q.heading, { y: (q.y ?? .595) - .445, table: t }); k++; } }
  for (const s of S) { if (r() < .4) continue; const f = [sin(s.heading), cos(s.heading)], k = (r() - .5) * .9, x = s.x + f[0] * 1.02 + f[1] * k, z = s.z + f[1] * 1.02 - f[0] * k; if (G.room(x, z) > .28 && clear(x, z, .8)) slot('buyer', x, z, s.heading + PI + (r() - .5) * .5); }
  const spotOn = (R, gap) => { for (let k = 0; k < 60; k++) { const s = segs[Math.floor(r() * segs.length)]; if (r() > (onMain(s.road) ? 1 : .35)) continue; const u = r() * s.len, d = (s.w / 2 + (s.w > 9 ? -.5 : .1) + r() * (s.sw + (s.w > 9 ? .2 : -.4))) * (r() < .5 ? 1 : -1), x = s.x1 + s.dx * u - s.dz * d, z = s.z1 + s.dz * u + s.dx * d; if (G.room(x, z) > R && clear(x, z, gap) && !(city.core?.dist && city.onOtherRoad?.(s, x, z, 0)) && !blocked(x, z) && hypot(x - at.x, z - at.z) > 4 && !(city.core?.ends || []).some(e => hypot(e.x - x, e.z - z) < 11)) return { x, z, s, d, u }; } };
  for (let i = 0; i < 14; i++) { const p = spotOn(.6, 1.5); if (!p) break; const a = Math.atan2(p.s.dx, p.s.dz) + (r() - .5) * .3, g = .42, A = slot('duo', p.x - sin(a) * g, p.z - cos(a) * g, a), B = slot('duo2', p.x + sin(a) * g, p.z + cos(a) * g, a + PI); A.mate = B; B.mate = A; }
  for (let i = 0; i < 26; i++) { const p = spotOn(.42, 1); if (!p) break; slot('solo', p.x, p.z, Math.atan2(p.s.dz * sign(p.d), -p.s.dx * sign(p.d)) + (r() - .5) * 1.4); }
  for (const o of slots) if (o.kind !== 'sit') G.disc(o.x, o.z, .26); G.measure(); await rest();

  const sit = (o, p) => { if (o.slot) o.slot.by = null; o.slot = p; p.by = o; o.x = p.x; o.z = p.z; o.y = p.y; o.dir = p.dir; };
  const take = (o, p) => { sit(o, p); if (o.pal) sit(o.pal, p.mate); };                     // 이야기하는 짝은 함께 옮김
  const REACH = Q.tier === 'phone' ? 55 : 85, first = k => slots.filter(p => p.kind === k && !p.by).map(p => { const d = hypot(p.x - at.x, p.z - at.z); return [d > REACH ? 1000 + d : (p.table && slots.some(q => q.table === p.table && q.by) ? 0 : 100) + r() * 80, p]; }).sort((a, b) => a[0] - b[0])[0]?.[1];
  const put = role => { const o = { role, v: 0, ph: r() * 6.3, step: r() * 6.3, seed: r() * 60, x: 0, z: 0, y: 0, dir: 0 }; list.push(o); return o; };
  const fill = (kind, n, role) => { for (let i = 0; i < n; i++) { const p = first(kind); if (!p) break; if (kind === 'duo') { const A = put('talk'), B = put('listen'); A.pal = B; B.pal = A; B.second = true; take(A, p); } else sit(put(role()), p); } };
  fill('vendor', Math.round(N * .26), () => 'vendor'); fill('sit', Math.round(N * .28), () => 'sit'); fill('buyer', Math.round(N * .09), () => 'buyer'); fill('duo', Math.round(N * .05), null); fill('solo', Math.round(N * .07), () => pick(r, ['phone', 'phone', 'drink', 'stand']));
  // 걷는 사람: 서 있는 자리까지 장애물로 보고 길을 찾음
  const big = max(...lines.map(l => l.w)), wide = segs.filter(s => s.w > big - 1), off = (l, x, z) => (city.core?.ends || []).some(e => hypot(e.x - x, e.z - z) < ((e.w || 7) > 9 ? 9 : 5)) || l.w < big - 1 && wide.some(s => { const u = clamp((x - s.x1) * s.dx + (z - s.z1) * s.dz, 0, s.len); return hypot(s.x1 + s.dx * u - x, s.z1 + s.dz * u - z) < s.w / 2 + s.sw + .4; });
  let ways = [], total = 0; const span = t => t.len * (t.l.w > big - 1 ? 1.6 : 1);
  const pave = () => { ways = trails(lines, G, off).filter(t => t.tight < .12); total = ways.reduce((a, t) => a + span(t), 0); ways.forEach((t, i) => { t.v = i % 2 ? .82 : 1.08; }); };
  const join = (ok, mode, tries = 60) => { for (let i = 0; i < tries && ways.length; i++) { let k = r() * total, t = ways[0]; for (const w of ways) { k -= span(w); if (k <= 0) { t = w; break; } } const s = r() * t.len, p = t.at(s); if (mode && t.v !== mode || G.room(...p) < .24 || !ok(...p) || list.some(o => o.t === t && min(abs(o.s - s), t.len - abs(o.s - s)) < 1.8)) continue; const v = t.v * (.97 + r() * .06); return { t, s, x: p[0], z: p[1], v, pace: v, set: false }; } };
  const home = (x, z) => { const d = hypot(x - at.x, z - at.z); return d < REACH + 10 && (!CAR || d > 4.5); };
  pave(); while (list.length < N) { const w = join(home) || join(() => true); if (!w) break; Object.assign(put('walk'), w, { phase: r() * 90 }); }
  // 나중에 놓인 것(세워 둔 오토바이 등)이 있으면 그 자리를 비우고 길을 다시 찾음: 첫 update에서 한 번
  let seen = city.core?.boxes?.length || 0;
  const refit = () => {
    const B = (city.core?.boxes || []).slice(seen); if (!B.length) return; for (const b of B) G.box(b.x, b.z, b.dx, b.dz, b.a, b.b); G.measure();
    const hit = o => !['sit', 'vendor'].includes(o.kind) && B.some(b => { const u = (o.x - b.x) * b.dx + (o.z - b.z) * b.dz, v = -(o.x - b.x) * b.dz + (o.z - b.z) * b.dx; return abs(u) < b.a + .3 && abs(v) < b.b + .3; });
    const gone = new Set(slots.filter(p => hit(p) || p.mate && hit(p.mate))); for (const p of gone) slots.splice(slots.indexOf(p), 1);
    for (const p of gone) { const o = p.by; if (!o || o.second) continue; const q = first(p.kind) || !o.pal && first('solo'); if (q) take(o, q); }
    pave(); const w = list.filter(o => o.t); for (const o of w) { o.t = null; o.s = 0; } for (const o of w) { const j = join(home) || join(() => true); if (j) Object.assign(o, j); else { o.t = ways[0]; o.s = r() * (o.t?.len || 0); } if (o.t) o.clip = o.t.v < 1 ? 'stroll' : 'walk'; }
  };
  // 사람 옮기기: 보이지 않는 사람을, 보이지 않거나 아주 먼 빈자리로. 화면 안에서는 나타나거나 사라지지 않음
  let turn = 0; const was = { x: 1e9, z: 0 }, FARAWAY = Q.tier === 'phone' ? 46 : 68;
  const migrate = (player, sight, jump) => {
    const o = list[turn = (turn + 1) % list.length]; if (o.second || sight(o.x, o.z) < 1e8 || o.pal && sight(o.pal.x, o.pal.z) < 1e8 || hypot(o.x - player.x, o.z - player.z) < 42) return;
    const ahead = r() < .6, ok = (x, z) => { const d = sight(x, z), e = hypot(x - player.x, z - player.z); return jump ? e > 4 && e < REACH : ahead ? d < 1e8 && d > FARAWAY && e < FARAWAY + 40 : d > 1e8 && e > 9 && e < 42; };
    if (o.t) { const w = join(ok, o.t.v, 14); if (w) Object.assign(o, w, { halt: false, fade: 1, clip: w.t.v < 1 ? 'stroll' : 'walk' }); return; }
    const C = slots.filter(p => p.kind === o.slot.kind && !p.by && ok(p.x, p.z) && !list.some(q => q !== o && q.av === o.av && hypot(q.x - p.x, q.z - p.z) < 6)), T = C.filter(p => p.table && slots.some(q => q.table === p.table && q.by)); if (C.length) take(o, pick(r, T.length ? T : C));
  };

  // 겉모습: 가까운 곳에 같은 사람이 서지 않게 고르고, 같은 모델이면 옷 색을 다르게
  const used = cast.map(() => 0);
  list.forEach((o, i) => {
    let best = 1e9; cast.forEach((c, k) => { let q = used[k] * (c.dressy ? 2.6 : 1) + r() * 1.2 + (c.suit ? (used[k] >= 2 || o.role !== 'walk' ? 400 : 4) : 0) + (c.dressy && o.role === 'vendor' ? 60 : 0) + (o.role === 'vendor' ? c.chef ? -.5 : 0 : c.chef ? 40 : 0); for (const p of list.slice(0, i)) if (p.av === k) q += 40 / (1 + ((p.x - o.x) ** 2 + (p.z - o.z) ** 2) * .12); if (q < best) { best = q; o.av = k; } });
    const c = cast[o.av], n = used[o.av]++; o.sex = c.sex; o.tall = .95 + r() * .08; o.wear = c.suit || !c.chef && n % 6 === 0 ? [0, 0, 0, 0] : [...col(WEAR[(n * 5 + o.av * 3) % WEAR.length]), 1]; o.low = c.chef ? LOWER[0] : LOWER[(n * 2 + o.av) % LOWER.length]; o.tan = Math.floor(r() * 5) * 10; o.act = OLD[o.role]; o.clip = pick(r, ROLE[o.role]); if (o.t) o.clip = o.t.v < 1 ? 'stroll' : 'walk'; o.next = 5 + r() * 14;
  });

  // 임시 모습(모델을 받기 전·실패했을 때)
  const n = list.length, tex = w => { const t = new THREE.DataTexture(new Float32Array(max(1, n) * w * 4), w, max(1, n), THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t; }, tPose = tex(POSE), tLook = tex(LOOK), D = tPose.image.data;
  list.forEach((o, i) => outfit(r, tLook.image.data, i, o));
  const U = { tPose: { value: tPose }, tLook: { value: tLook }, tFace: { value: canvasFaces() }, tCloth: { value: clothMask() } };
  const mat = skin(new THREE.MeshStandardMaterial({ roughness: .8 }), U, true), dm = skin(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), U, false);
  const make = (g, cast) => {
    const ids = new THREE.InstancedBufferAttribute(new Float32Array(max(1, n)), 1); ids.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iId', ids);
    const m = new THREE.Mesh(g, mat); m.customDepthMaterial = dm; m.castShadow = cast; m.receiveShadow = true; m.frustumCulled = false; m.visible = false; m.userData.people = true; scene.add(m);
    return { m, g, ids, n: 0, add(i) { if (this.n < ids.array.length) ids.array[this.n++] = i; }, flush() { g.instanceCount = this.n; m.visible = this.n > 0; if (this.n) { ids.clearUpdateRanges(); ids.addUpdateRange(0, this.n); ids.needsUpdate = true; } this.n = 0; } };
  };
  const parts = new Map(), part = (key, f) => { if (!parts.has(key)) parts.set(key, f()); return parts.get(key); };
  for (const o of list) { for (const far of [0, 1]) { part(o.fit + far, () => make(bodyOf(o.fit, !!far), true)); part(o.hd + far, () => make(headOf(o.hd, !!far), true)); } for (const k of o.things) part(k, () => make(thingOf(k), k !== 'phone')); await rest(); }

  // 발밑 그늘 + 화면을 그린 카메라 기억(다음 장면에서 안 보이는 사람 제외)
  const q = new THREE.InstancedBufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, -1, 0, 1, 1, 0, 1, 1, 0, -1], 3)); q.setIndex([0, 1, 2, 0, 2, 3]);
  const shade = make(q, false), cams = [], planes = new THREE.Matrix4(); shade.m.visible = true; shade.m.name = 'peopleShade'; let gl = null, target = null, view = null;
  shade.m.material = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    vertexShader: 'attribute float iId; uniform highp sampler2D tPose; varying vec2 v; void main(){ v=position.xz; vec4 d=texelFetch(tPose,ivec2(0,int(iId+.5)),0); gl_Position=projectionMatrix*viewMatrix*vec4(d.x+v.x*.36,texelFetch(tPose,ivec2(7,int(iId+.5)),0).w+.014,d.z+v.y*.36,1.); }',
    fragmentShader: 'varying vec2 v; void main(){ float a=max(0.,1.-dot(v,v)); gl_FragColor=vec4(0.,0.,0.,a*a*.62); }' });
  shade.m.onBeforeRender = (R, _, c) => { gl = R; target = R.getRenderTarget(); view = c; if (cams.length < 4) cams.push({ f: new THREE.Frustum().setFromProjectionMatrix(planes.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse)), p: new THREE.Vector3().setFromMatrixPosition(c.matrixWorld) }); };
  const ball = new THREE.Sphere(new THREE.Vector3(), 1.5);

  // ── 정밀 모델: 첫 화면이 나온 뒤에 받기 시작 ──
  const body = cast.map(() => null), pack = new Float32Array(20), stat = { loaded: 0, near: 0, mid: 0, far: 0, old: 0, ways: ways.length }; let age = 0, asked = false;
  const breathe = () => new Promise(f => { let go = () => { go = () => {}; f(); }; requestAnimationFrame(() => go()); setTimeout(() => go(), 60); });
  const load = () => loadAvatars({ scene, lit: window.app?.lit, driver: window.app?.driver, cap: n, async ready(a) {   // 셰이더와 그림을 미리 올려 화면이 멈칫하지 않게 함
    if (!gl) return; const back = gl.getRenderTarget(); gl.setRenderTarget(target); const done = gl.compileAsync(a.lod[0].m, view, scene); gl.setRenderTarget(back); await done;
    for (const k of ['tB', 'tC', 'tN']) { await breathe(); gl.initTexture(a.U[k].value); a.U[k].value.image.data = null; }   // 그래픽 메모리에 올린 뒤 원본은 버림
  } }, (i, a) => { body[i] = a; stat.loaded++; });
  // 동작 하나의 표 위치: [앞 줄, 뒤 줄, 사이 비율]
  const frame = (c, p, o, k) => { const f = ((p % c.n) + c.n) % c.n, i = Math.floor(f); o[k] = c.row + i; o[k + 1] = c.row + (i + 1) % c.n; o[k + 2] = f - i; }, turnTo = (o, a, k) => { const g = ((a - o.dir) % (2 * PI) + 3 * PI) % (2 * PI) - PI; o.dir += g * min(1, k); };
  const swap = (o, name) => { if (name === o.clip) return; o.was = [o.clip, o.phase0 || 0]; o.fade = 0; o.clip = name; };

  return { list, stat, room: G.room, slots, get ways() { return ways; }, update(dt, t, player) {
    if (seen >= 0) { refit(); stat.ways = ways.length; seen = -1; }
    if (was.x < 1e8 && hypot(player.x - was.x, player.z - was.z) > 15) for (let i = 0; i < list.length * 2; i++) migrate(player, () => 1e9, true);   // 처음 위치로 돌아가기처럼 멀리 건너뛰면 그 둘레를 바로 채움
    was.x = player.x; was.z = player.z; age += dt; if (!asked && age > .6 && (window.app || age > 4)) { asked = true; load(); }
    const near = []; stat.old = 0;
    list.forEach((o, i) => {
      const a = body[o.av], C = a?.clips;
      if (o.t) {                                        // 걷기: 앞사람·툭툭이 가까우면 멈춰 섬
        let gap = 9; for (const p of list) if (p !== o && p.t === o.t) { const d = (p.s - o.s + o.t.len) % o.t.len; if (d < gap) gap = d; }
        const dx = player.x - o.x, dz = player.z - o.z, f = dx * sin(o.dir) + dz * cos(o.dir), l = abs(dx * cos(o.dir) - dz * sin(o.dir)), stop = gap < (o.halt ? 1.5 : .95) || f > -.3 && f < (o.halt ? 3 : 2.3) + (CAR ? .7 : 0) && l < (CAR ? 1.5 : 1.35);
        if (stop !== !!o.halt && !(o.fade < 1)) { o.halt = stop; swap(o, stop ? 'idle' : o.t.v < 1 ? 'stroll' : 'walk'); }
        // 툭툭과 서로 막고 서 있으면 빈 쪽으로 한 걸음 비켜서고, 지나간 뒤 제 길로 돌아옴
        const meet = o.halt && gap > 1.5; o.jam = meet ? (o.jam || 0) + dt : 0; o.off ??= 0; if (o.jam > 1.1 && !o.aside) { const n = [cos(o.dir), -sin(o.dir)], free = k => { let d = 0; while (d < 1 && G.room(o.x + n[0] * k * (d + .2), o.z + n[1] * k * (d + .2)) > .2) d += .2; return d; }, L = dx * n[0] + dz * n[1], a = free(1) + (L < 0 ? .5 : 0), b = free(-1) + (L > 0 ? .5 : 0); o.aside = a >= b ? 1 : -1; o.reach = max(.4, min(1.1, free(o.aside))); }
        if (o.aside && hypot(dx, dz) > 4.5) o.aside = 0; { const g = (o.aside || 0) * (o.reach || 0) - o.off; o.off += Math.max(-dt * .8, min(dt * .8, g)); }
        let go = 0; const v = min(o.pace, gap < 2 ? o.pace * .93 : 9);
        if (!o.halt) if (C) { const c = C[o.clip], rate = v / (c.speed * o.tall), S = c.step, m = p => { const k = Math.floor(p / c.n), f = p - k * c.n, j = Math.floor(f); return k * S[c.n] + S[j] + (S[j + 1] - S[j]) * (f - j); }, p = o.phase + rate * dt * c.fps; go = (m(p) - m(o.phase)) * o.tall; o.phase = p; } else { go = v * dt; o.step = (o.step + dt * v * 2 * PI / (4 * .84 * o.h * sin(o.stride))) % (2 * PI); }
        o.v = o.halt ? 0 : v; o.s = (o.s + go) % o.t.len; const p = o.t.at(o.s), q = o.t.at(o.s + .5), A = Math.atan2(q[0] - p[0], q[1] - p[1]); if (!o.set) { o.dir = A; o.set = true; } if (!o.halt) turnTo(o, A, dt * 5); o.x = p[0] + cos(A) * o.off; o.z = p[1] - sin(A) * o.off; const y = G.y(o.x, o.z); o.y += (y - o.y) * min(1, dt * 9);
      } else if (C && (o.next -= dt) < 0) {             // 서 있는 사람: 가끔 다른 동작으로 부드럽게 넘어감
        o.next = 8 + r() * 14; if (o.pal) { if (o.role === 'talk' || o.pal.role === 'talk') { const x = o.clip; swap(o, o.pal.clip); swap(o.pal, x); o.pal.next = o.next + 1; } } else swap(o, pick(r, ROLE[o.role]));
      }
      if (o.fade < 1) o.fade += dt / .45;
      ball.center.set(o.x, 1, o.z); let dist = 1e9; const near0 = hypot(o.x - player.x, o.z - player.z);
      if (!cams.length) dist = near0; else for (const c of cams) if (c.f.intersectsSphere(ball)) dist = min(dist, hypot(o.x - c.p.x, o.z - c.p.z));
      if (a) {
        const e = pack, c = C[o.clip] || C.idle, still = p => (o.seed + t) * p.fps, sit = c.sit ? .545 - c.hip : 0;
        if (dist > Q.peopleFar && near0 > 32) return;
        e[0] = o.x; e[1] = o.y + sit; e[2] = o.z; e[3] = o.dir; frame(c, c.walk ? o.phase : still(c), e, 4); e[7] = o.tall;
        if (o.fade < 1 && C[o.was[0]]) { const w = C[o.was[0]], k = 1 - o.fade; frame(w, w.walk ? o.phase : still(w), e, 8); e[11] = k * k * (3 - 2 * k); if (o.clip === 'work_table') e[11] = max(e[11], o.sex === 'female' ? .5 : .15); } else if (o.clip === 'work_table') { frame(C.idle, still(C.idle), e, 8); e[11] = o.sex === 'female' ? .5 : .15; }   // 수레는 책상보다 높으므로 덜 숙이게 함
        else e[8] = e[9] = e[10] = e[11] = 0;
        e.set(o.wear, 12); e.set(o.low, 16); e[19] = o.tan + (o.clip === 'phone_text' ? 1 : o.clip === 'drink' ? 2 : 0);
        if (near0 < 32) a.shadow.add(e); if (dist > Q.peopleFar) return;
        const D0 = i * POSE * 4; D[D0] = o.x; D[D0 + 2] = o.z; D[D0 + 31] = o.y; if (dist < 45) shade.add(i);
        near.push([dist, a, e.slice(), o]); return;
      }
      if (dist > Q.peopleFar) return; stat.old++;
      pose(o, t, D, i); const far = dist > 12 ? 1 : 0; parts.get(o.fit + far).add(i); parts.get(o.hd + far).add(i); if (dist < 60) for (const k of o.things) parts.get(k).add(i); if (dist < 50) shade.add(i);
    });
    // 가까운 순서로 정밀 모델을 배정 (인원 제한), 그 밖은 단순 모델
    near.sort((a, b) => a[0] - b[0]); stat.near = stat.mid = stat.far = 0; const phone = Q.tier === 'phone';
    for (const [d, a, e, o] of near) { const L = o.L ?? 2, k = stat.near < Q.peopleNear && d < (phone ? 7 : 14) + (L === 0 ? 1 : 0) ? 0 : d < (phone ? 16 : 32) + (L === 1 ? 1.5 : 0) ? 1 : 2; o.L = k; a.lod[k].add(e); stat[['near', 'mid', 'far'][k]]++; }
    if (cams.length) for (let i = 0; i < 2; i++) migrate(player, (x, z) => { ball.center.set(x, 1, z); let d = 1e9; for (const c of cams) if (c.f.intersectsSphere(ball)) d = min(d, hypot(x - c.p.x, z - c.p.z)); return d; });
    cams.length = 0; tPose.needsUpdate = true; for (const a of body) if (a) { for (const l of a.lod) l.flush(); a.shadow.flush(); }
    for (const m of parts.values()) m.flush(); shade.flush(); shade.m.visible = true;
  } };
}
