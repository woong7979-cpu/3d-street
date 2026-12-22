import * as THREE from 'three';

export function rng(seed) {
  return () => {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
export const pick = (r, a) => a[Math.floor(r() * a.length)];

const cache = new Map();
export function col(hex, k = 1) {
  const key = hex + '|' + k;
  if (!cache.has(key)) { const c = new THREE.Color(hex); cache.set(key, [c.r * k, c.g * k, c.b * k]); }
  return cache.get(key);
}

// 벽·도로 구간의 지역 좌표계: u = 구간 방향, d = 바깥 방향
export class Frame {
  constructor(x, z, rx, rz) { this.x = x; this.z = z; this.rx = rx; this.rz = rz; this.nx = -rz; this.nz = rx; }
  p(u, y, d) { return [this.x + this.rx * u + this.nx * d, y, this.z + this.rz * u + this.nz * d]; }
}

const WHITE = [1, 1, 1], UV0 = [0, 0, 1, 0, 1, 1, 0, 1];

// 많은 부품을 재질별로 하나의 mesh로 모음. 배열을 미리 잡아 두고 값만 채움 (펼침 연산 없음)
// 꼭짓점 v개: P·N·C는 v*3, U는 v*2. 밖에서 값을 바꿀 때는 B.P[i] = …, 덧붙일 때는 vert()
export class Batch {
  constructor(cap = 0) { this.v = 0; this.cap = cap; this._p = new Float32Array(cap * 3); this._n = new Float32Array(cap * 3); this._c = new Float32Array(cap * 3); this._u = new Float32Array(cap * 2); }
  get P() { return this._p.subarray(0, this.v * 3); }
  get N() { return this._n.subarray(0, this.v * 3); }
  get C() { return this._c.subarray(0, this.v * 3); }
  get U() { return this._u.subarray(0, this.v * 2); }
  room(n) {
    if (this.v + n <= this.cap) return;
    this.cap = Math.max(384, this.cap * 2, this.v + n);
    for (const [k, w] of [['_p', 3], ['_n', 3], ['_c', 3], ['_u', 2]]) { const a = new Float32Array(this.cap * w); a.set(this[k]); this[k] = a; }
  }
  // 꼭짓점 하나: 위치 p, 법선(x,y,z), 질감 좌표(u,w), 색 k
  put(p, x, y, z, u, w, k) {
    const i = this.v * 3, j = this.v * 2, P = this._p, N = this._n, C = this._c;
    P[i] = p[0]; P[i + 1] = p[1]; P[i + 2] = p[2]; N[i] = x; N[i + 1] = y; N[i + 2] = z; C[i] = k[0]; C[i + 1] = k[1]; C[i + 2] = k[2];
    this._u[j] = u; this._u[j + 1] = w; this.v++;
  }
  vert(p, n, u, w, k) { this.room(1); this.put(p, n[0], n[1], n[2], u, w, k); }
  tri(a, b, c, n, uv, k) {
    this.room(3); const x = n[0], y = n[1], z = n[2];
    this.put(a, x, y, z, uv[0], uv[1], k); this.put(b, x, y, z, uv[2], uv[3], k); this.put(c, x, y, z, uv[4], uv[5], k);
  }
  quad(a, b, c, d, k = WHITE, uv = UV0) {
    this.room(6);
    const ex = b[0] - a[0], ey = b[1] - a[1], ez = b[2] - a[2], fx = d[0] - a[0], fy = d[1] - a[1], fz = d[2] - a[2];
    let x = ey * fz - ez * fy, y = ez * fx - ex * fz, z = ex * fy - ey * fx; const l = Math.sqrt(x * x + y * y + z * z) || 1; x /= l; y /= l; z /= l;
    this.put(a, x, y, z, uv[0], uv[1], k); this.put(b, x, y, z, uv[2], uv[3], k); this.put(c, x, y, z, uv[4], uv[5], k);
    this.put(a, x, y, z, uv[0], uv[1], k); this.put(c, x, y, z, uv[4], uv[5], k); this.put(d, x, y, z, uv[6], uv[7], k);
  }
  face(F, u0, u1, y0, y1, d, k, uv) { this.quad(F.p(u0, y0, d), F.p(u1, y0, d), F.p(u1, y1, d), F.p(u0, y1, d), k, uv); }
  box(F, u0, u1, y0, y1, d0, d1, k) {
    this.quad(F.p(u0, y0, d1), F.p(u1, y0, d1), F.p(u1, y1, d1), F.p(u0, y1, d1), k);
    this.quad(F.p(u1, y0, d0), F.p(u0, y0, d0), F.p(u0, y1, d0), F.p(u1, y1, d0), k);
    this.quad(F.p(u1, y0, d1), F.p(u1, y0, d0), F.p(u1, y1, d0), F.p(u1, y1, d1), k);
    this.quad(F.p(u0, y0, d0), F.p(u0, y0, d1), F.p(u0, y1, d1), F.p(u0, y1, d0), k);
    this.quad(F.p(u0, y1, d1), F.p(u1, y1, d1), F.p(u1, y1, d0), F.p(u0, y1, d0), k);
    this.quad(F.p(u0, y0, d0), F.p(u1, y0, d0), F.p(u1, y0, d1), F.p(u0, y0, d1), k);
  }
  // 두 점을 잇는 가는 삼각기둥 (전선·난간)
  bar(a, b, t, k) {
    const dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1;
    const sx = l > 0.001 ? -dz / l * t : t, sz = l > 0.001 ? dx / l * t : 0;
    const vertical = Math.hypot(dx, dz) < 0.01;
    const o = vertical ? [[t, 0, 0], [-t / 2, 0, t], [-t / 2, 0, -t]] : [[0, t, 0], [sx, -t / 2, sz], [-sx, -t / 2, -sz]];
    for (let i = 0; i < 3; i++) {
      const p = o[i], q = o[(i + 1) % 3], add = (v, w) => [v[0] + w[0], v[1] + w[1], v[2] + w[2]];
      this.quad(add(a, p), add(a, q), add(b, q), add(b, p), k);
    }
  }
  geo(g, k, m) {
    g = g.index ? g.toNonIndexed() : g.clone();
    if (m) g.applyMatrix4(m);
    const p = g.attributes.position.array, n = g.attributes.normal.array, u = g.attributes.uv?.array, m0 = p.length / 3; this.room(m0);
    this._p.set(p, this.v * 3); this._n.set(n, this.v * 3); if (u) this._u.set(u, this.v * 2); else this._u.fill(0, this.v * 2, (this.v + m0) * 2);
    for (let i = this.v * 3, e = i + m0 * 3; i < e; i += 3) { this._c[i] = k[0]; this._c[i + 1] = k[1]; this._c[i + 2] = k[2]; }
    this.v += m0;
  }
  at(g, k, x, y, z, rx = 0, ry = 0, rz = 0) {
    this.geo(g, k, new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')).setPosition(x, y, z));
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.P.slice(), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(this.N.slice(), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(this.U.slice(), 2));
    g.setAttribute('color', new THREE.BufferAttribute(this.C.slice(), 3));
    return g;
  }
}

// 긴 계산을 잘게 끊어 화면이 멈추지 않게 함: await rest() 를 반복문 안에서 불러도 12ms마다 한 번만 쉼
// setTimeout은 가려진 탭에서 1초씩 늦어지므로 MessageChannel 사용
let mark = performance.now(); const ch = new MessageChannel(), waiting = []; ch.port1.onmessage = () => { mark = performance.now(); waiting.shift()?.(); };
export const rest = () => performance.now() - mark < 12 ? undefined : new Promise(f => { waiting.push(f); ch.port2.postMessage(0); });
