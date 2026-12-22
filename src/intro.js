// 시작 장면: 해 진 하늘에서 실제 지도의 도시를 내려다보다 거리의 내 차 뒤로 내려앉음
import * as THREE from 'three';
import { rng } from './util.js';
import { region as RG, F as FEAT } from './region.js';

const TOP = 430, BACK = 330, SEC = 8.5, soft = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function makeIntro(scene, camera, haze, phone, mid) {
  const box = new THREE.Group(), q = rng(4242), U = { haze: { value: haze }, dens: { value: .001 }, k: { value: 1 }, time: { value: 0 } };
  const HZ = 'uniform vec3 haze; uniform float dens; float hz(float d){ d*=dens; return 1.-exp(-d*d); }';
  scene.add(box);
  // ── 건물: 옥상은 어둡고 벽에는 불 켜진 창 ──
  const P = [], K = [], W = [];                           // W = 벽 좌표(가로, 높이), 옥상은 -1
  const put = (a, b, c, k, u) => { P.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) K.push(...k); W.push(...u); };
  function block(pts, h) {
    let A = 0; pts.forEach(([x, z], i) => { const [p, r] = pts[(i + 1) % pts.length]; A += x * r - p * z; }); if (A > 0) pts.reverse();
    const s = .55 + q() * .5, k = [[.34, .30, .27], [.30, .29, .31], [.36, .28, .23], [.26, .29, .29]][Math.floor(q() * 4)].map(v => v * s), o = Math.floor(q() * 400) * 3;
    pts.forEach(([x, z], i) => { const [p, r] = pts[(i + 1) % pts.length], l = Math.hypot(p - x, r - z); if (l < .3) return;
      put([x, 0, z], [p, 0, r], [p, h, r], k, [o, 0, o + l, 0, o + l, h]); put([x, 0, z], [p, h, r], [x, h, z], k, [o, 0, o + l, h, o, h]); });
    const c = pts.map(([x, z]) => new THREE.Vector2(x, z)); for (const f of THREE.ShapeUtils.triangulateShape(c, [])) put(...f.map(i => [c[i].x, h, c[i].y]), k, [-1, 0, -1, 0, -1, 0]);
  }
  const wall = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: U,
    vertexShader: 'attribute vec3 k; attribute vec2 w; varying vec3 vk,vp; varying vec2 vw; varying float vd; void main(){ vk=k; vw=w; vp=position; vec4 m=modelViewMatrix*vec4(position,1.); vd=length(m.xyz); gl_Position=projectionMatrix*m; }',
    fragmentShader: `${HZ} varying vec3 vk,vp; varying vec2 vw; varying float vd; float h1(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
      void main(){ vec3 c=vk*vec3(.20,.18,.27);
        if(vw.x>=0.){ vec2 g=vec2(vw.x/3.,vw.y/3.4), f=fract(g); float on=step(.70,h1(floor(g))), w=step(.24,f.x)*step(f.x,.76)*step(.3,f.y)*step(f.y,.8), far=smoothstep(520.,180.,vd);
          vec3 lamp=mix(vec3(1.,.62,.28),vec3(.62,.85,1.),step(.82,h1(floor(g)+7.))); c=c*.8+lamp*on*mix(.24,w,far)*1.15; c+=vec3(.62,.27,.09)*exp(-vw.y*.3)*.7; }
        else c*=.75+.3*h1(floor(vp.xz/2.5));
        gl_FragColor=vec4(mix(c,haze*1.15,hz(vd)),1.); }` });
  const mesh = (g, m, o = 0) => { const s = new THREE.Mesh(g, m); s.frustumCulled = false; s.renderOrder = o; box.add(s); return s; };
  const geo = (o, G = new THREE.BufferGeometry()) => { for (const n in o) G.setAttribute(n, new THREE.Float32BufferAttribute(o[n][0], o[n][1])); return G; };
  // ── 도로 불빛: 가로등이 늘어선 띠와 움직이는 전조등. 땅에 가까워지면 사라짐 ──
  const R = [], RK = [], RU = [], A0 = [], A1 = [], CP = [], CK = [];
  function road([kind, ...v]) {
    const w = [2.6, 5.5, 9][kind], k = [[.72, .38, .15], [1.7, .92, .36], [3.4, 1.15, .36]][kind]; let u = q() * 40;
    for (let i = 0; i + 3 < v.length; i += 2) {
      const [x, z, X, Z] = v.slice(i, i + 4).map(n => n / 10), l = Math.hypot(X - x, Z - z); if (l < .1) continue; const nx = -(Z - z) / l * w, nz = (X - x) / l * w;
      R.push(x - nx, .5, z - nz, X - nx, .5, Z - nz, X + nx, .5, Z + nz, x - nx, .5, z - nz, X + nx, .5, Z + nz, x + nx, .5, z + nz); RU.push(u, -1, u + l, -1, u + l, 1, u, -1, u + l, 1, u, 1); for (let j = 0; j < 6; j++) RK.push(...k); u += l;
      if (kind) for (let j = l / (kind === 2 ? 13 : 24) * (phone ? .5 : 1) + q(); j > 1; j--) { const s = q() < .5 ? 1 : -1, a = s * .4 / w, p = [x + nx * a, 1.2, z + nz * a], e = [X + nx * a, 1.2, Z + nz * a]; A0.push(...(s > 0 ? p : e)); A1.push(...(s > 0 ? e : p)); CP.push(q(), l); CK.push(...(s > 0 ? [2.6, 2.2, 1.5] : [2.4, .22, .10])); }
    }
  }
  const glow = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: U };
  const strip = new THREE.ShaderMaterial({ ...glow, vertexShader: 'attribute vec3 c; attribute vec2 w; varying vec3 vc; varying vec2 vw; varying float vd; void main(){ vc=c; vw=w; vec4 m=modelViewMatrix*vec4(position,1.); vd=length(m.xyz); gl_Position=projectionMatrix*m; }',
    fragmentShader: `${HZ} uniform float k; varying vec3 vc; varying vec2 vw; varying float vd; void main(){ float e=1.-abs(vw.y), b=abs(fract(vw.x/24.)-.5)*2.; gl_FragColor=vec4(vc*(e*e*.34+pow(b,9.)*e*1.5)*k*(1.-hz(vd)),1.); }` });
  const cars = new THREE.ShaderMaterial({ ...glow, vertexShader: 'attribute vec3 to,c; attribute vec2 w; uniform float time; varying vec3 vc; varying float vd; void main(){ vc=c; vec4 m=modelViewMatrix*vec4(mix(position,to,fract(w.x+time*7./w.y)),1.); vd=length(m.xyz); gl_Position=projectionMatrix*m; gl_PointSize=clamp(1500./vd,2.4,8.); }',
    fragmentShader: `${HZ} uniform float k; varying vec3 vc; varying float vd; void main(){ float d=length(gl_PointCoord-.5)*2.; gl_FragColor=vec4(vc*max(0.,1.-d)*k*(1.-hz(vd)),1.); }` });
  // ── 옅은 구름: 내려오며 뚫고 지나감 ──
  const puffs = [];
  { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    for (let i = 0; i < 26; i++) { const x = 64 + (q() - .5) * 62, y = 64 + (q() - .5) * 34, s = 12 + q() * 22, G = g.createRadialGradient(x, y, 0, x, y, s); G.addColorStop(0, 'rgba(255,255,255,.16)'); G.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = G; g.fillRect(0, 0, 128, 128); }
    const t = new THREE.CanvasTexture(c); for (let i = 0; i < (phone ? 7 : 13); i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, color: new THREE.Color(.17, .105, .10), transparent: true, depthWrite: false, fog: false, rotation: (q() - .5) * .5 })); s.scale.set(150 + q() * 130, 60 + q() * 50, 1); s.userData = [q(), q(), q()]; s.renderOrder = 12; box.add(s); puffs.push(s); } }

  const hemi = scene.children.find(o => o.isHemisphereLight), dim = hemi.intensity;   // 위에서 볼 때만 지붕이 보일 만큼 밝힘
  const S = { on: true, hold: false, high: true, t: -1, f: 0, h: TOP, ready: false };
  // 지도 밖 도시: 안개에 묻히는 낮은 건물 (가상)
  function outskirts() {
    for (let i = 0, n = phone ? 1800 : 5200; i < n; i++) { const a = q() * 6.283, d = 500 + q() ** .8 * 900, x = Math.cos(a) * d, z = Math.sin(a) * d; if (Math.abs(x) < 545 && Math.abs(z) < 500) continue;
      const w = 5 + q() * 13, l = 7 + q() * 20, t = .5 + (q() < .5 ? 0 : 1.571) + (q() - .5) * .16, c = Math.cos(t), s = Math.sin(t); block([[-w, -l], [w, -l], [w, l], [-w, l]].map(([u, v]) => [x + u * c - v * s, z + u * s + v * c]), 6 + q() * 13 + (q() < .04 ? 40 : 0)); }
    for (let i = 0; i < (phone ? 60 : 130); i++) { const a = q() * 6.283, d = 560 + q() * 700, x = Math.cos(a) * d * 10, z = Math.sin(a) * d * 10, t = q() < .5 ? .5 : 2.07, l = 900 + q() * 2600; road([q() < .35 ? 1 : 0, x, z, x + Math.cos(t) * l, z + Math.sin(t) * l]); }
  }
  S.load = async () => {
    try { const d = await (await fetch(RG.dir + 'around.json')).json(); for (const [h, ...v] of d.b) { const p = []; for (let i = 0; i + 1 < v.length; i += 2) p.push([v[i] / 10, v[i + 1] / 10]); if (p.length > 2) block(p, h ? h / 10 : 7 + Math.floor(q() * 4) * 3.4); } d.r.forEach(road); } catch (e) { console.warn('주변 도시 자료를 받지 못함', e); }
    if (FEAT.outskirts) outskirts();
    mesh(geo({ position: [P, 3], k: [K, 3], w: [W, 2] }), wall); mesh(geo({ position: [R, 3], c: [RK, 3], w: [RU, 2] }), strip, 3);
    const dots = new THREE.Points(geo({ position: [A0, 3], to: [A1, 3], c: [CK, 3], w: [CP, 2] }), cars); dots.frustumCulled = false; dots.renderOrder = 4; box.add(dots); S.ready = true;
  };
  S.go = () => { if (S.on && S.t < 0) { S.t = 0; document.documentElement.classList.add('fly'); } };
  S.skip = () => { if (S.on && S.t > .4) S.fast = true; };
  S.end = () => { if (!S.on) return; S.on = S.high = false; hemi.intensity = dim; scene.fog.density = .0058; camera.near = .15; camera.updateProjectionMatrix(); scene.remove(box); box.traverse(o => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose(); }); document.documentElement.classList.remove('sky', 'fly'); };
  const from = new THREE.Vector3(), see = new THREE.Vector3();
  // 평소 카메라 자리를 도착점으로 삼아 덮어씀. aim = 평소 보는 곳
  S.apply = (T, aim, dt) => {
    U.time.value += dt; if (S.t >= 0 && !S.hold) S.t += dt * (S.fast ? 5 : 1);
    const x = Math.min(1, Math.max(0, S.t) / SEC), e = (1 - (1 - x) ** 2.4) * soft(0, .4, x);
    if (x >= 1) { S.end(); return; }
    const p = camera.position, dx = p.x - T.x, dz = p.z - T.z, d = Math.max(3, Math.hypot(dx, dz)), idle = S.t < 0 ? Math.sin(U.time.value * .16) * .06 : 0;
    const h = p.y * (TOP / p.y) ** (1 - e), r = d * (BACK / d) ** (1 - e), a = Math.atan2(dx, dz) + (1 - e) ** 2 * 1.05 + idle;   // 높이와 거리를 비율로 줄여 끝까지 같은 속도로 느껴지게 함
    from.set(T.x + Math.sin(a) * r, h, T.z + Math.cos(a) * r); see.set(mid[0], 0, mid[1]).lerp(aim, soft(.05, .72, e));
    camera.position.copy(from); camera.lookAt(see); camera.near = Math.max(.15, h * .03); camera.updateProjectionMatrix();
    S.h = h; S.high = h > 60; U.k.value = soft(26, 120, h); U.dens.value = scene.fog.density = .00085 + (.0058 - .00085) * (1 - soft(4, 62, h)); box.visible = h > 5; hemi.intensity = dim + 2.3 * soft(14, 150, h);
    for (const o of puffs) { const [i, j, k] = o.userData, f = .16 + k * .62; o.position.set(T.x + Math.sin(a) * r * f + (i - .5) * 420, 150 + j * 170 + 26, T.z + Math.cos(a) * r * f + (j - .5) * 380); o.material.opacity = .62 * soft(8, 90, Math.abs(h - o.position.y)) * soft(60, 220, h); }
  };
  document.documentElement.classList.add('sky');
  return S;
}
