// 지역 자료 만들기: OpenStreetMap에서 받아 regions/<id>/ 에 raw.json(원본), core.json(달릴 거리), around.json(먼 도시)을 씀
// Node 18 이상, 설치할 것 없음. 프로젝트 폴더에서 실행
//   node tools/make_region.mjs find "지명"                 좌표 찾기 (Nominatim)
//   node tools/make_region.mjs streets <위도> <경도>        둘레의 거리 후보: 길이, 건물 수, 벽 사이 폭
//   node tools/make_region.mjs make <id> [--lat 위도 --lon 경도 --street "거리 이름" --length 120 --sides 2 --drive left|right --fresh]
//   node tools/make_region.mjs default <id>               주소에 ?region= 이 없을 때 열 지역 바꾸기
// 지도 원본은 tools/.cache 에 남겨 같은 곳(150m 안)을 다시 만들 때 또 받지 않음
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), REG = path.join(ROOT, 'regions'), CACHE = path.join(ROOT, 'tools', '.cache');
const UA = { 'User-Agent': 'osm-street-3d-region-tool/1.0' }, MIRRORS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
const LEFT = 'gb ie mt cy jp th my sg id bn tl hk mo in pk bd lk np bt mv au nz fj pg za zw zm mw mz bw na ls sz ke ug tz mu sc jm tt bb gy sr bs ag dm gd kn lc vc'.split(' ');   // 좌측통행 국가
class Stop extends Error {}
const stop = (why, tip) => { throw new Stop(`${why}${tip ? `\n  해결: ${tip}` : ''}`); };
const read = f => JSON.parse(fs.readFileSync(f, 'utf8')), save = (f, o, pretty) => fs.writeFileSync(f, JSON.stringify(o, null, pretty ? 2 : 0) + (pretty ? '\n' : ''));
const hyp = Math.hypot, R1 = v => Math.round(v * 100) / 100, wait = ms => new Promise(f => setTimeout(f, ms));

// ── 받기 ──
const CONTACT = /,\s*"(?:email|phone|fax|mobile|contact:[^"]+)": *"(?:[^"\\]|\\.)*"|"(?:email|phone|fax|mobile|contact:[^"]+)": *"(?:[^"\\]|\\.)*",\s*/g;   // 원본에 섞인 가게 연락처는 저장하지 않음
const BOX = [500, 545];                                  // 중심에서 남북·동서로 받는 거리(m). 이 바깥은 intro.js가 채움
async function osm(lat, lon, fresh) {
  fs.mkdirSync(CACHE, { recursive: true });
  if (!fresh) for (const f of fs.readdirSync(CACHE)) { const m = f.match(/^osm_(-?[\d.]+)_(-?[\d.]+)\.json$/); if (m && hyp((m[1] - lat) * 110574, (m[2] - lon) * 111320 * Math.cos(lat * Math.PI / 180)) < 150) { console.log(`저장해 둔 지도를 씀: tools/.cache/${f} (새로 받으려면 --fresh)`); return fs.readFileSync(path.join(CACHE, f)); } }
  const a = BOX[0] / 110574, b = BOX[1] / (111320 * Math.cos(lat * Math.PI / 180)), bb = [lat - a, lon - b, lat + a, lon + b].map(v => v.toFixed(6)).join(',');
  const q = `[out:json][timeout:40][maxsize:134217728][bbox:${bb}];(way[building];relation[building];way[highway];way[leisure~"^(park|garden|playground|pitch)$"];way[natural=water];way[waterway=riverbank];way[place=square];way[amenity=parking];);out body;>;out skel qt;`;
  let last = '';
  for (let i = 0; i < 8; i++) {
    const url = MIRRORS[i % 2]; if (i > 1) { const s = [0, 0, 15, 20, 40, 50, 60, 60][i]; console.log(`  ${s}초 뒤 다시 시도 (${last})`); await wait(s * 1000); }
    try {
      console.log(`지도 받는 중: ${new URL(url).host}${i ? '' : ' (보통 1분 안쪽, 서버가 붐비면 5분 남짓)'}`);
      const r = await fetch(url, { method: 'POST', headers: { ...UA, 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(q), signal: AbortSignal.timeout(120000) });
      if (!r.ok) { last = `응답 ${r.status}`; if (r.status === 400) stop('지도 서버가 요청을 거절함 (400)', '위도·경도 값을 확인'); continue; }
      const t = Buffer.from(await r.arrayBuffer()), body = t.toString(); if (body.trimStart()[0] !== '{') { last = '서버가 바쁨'; continue; } const d = JSON.parse(body); if (d.remark && /error|timed out/i.test(d.remark)) { last = d.remark.slice(0, 80); continue; }
      if (!d.elements.length) stop('이 좌표 둘레에 지도 자료가 없음', '위도와 경도의 순서가 바뀌지 않았는지 확인');
      fs.writeFileSync(path.join(CACHE, `osm_${lat.toFixed(5)}_${lon.toFixed(5)}.json`), t); return t;
    } catch (e) { if (e instanceof Stop) throw e; last = e.name === 'TimeoutError' ? '시간 초과' : String(e.message).slice(0, 80); }
  }
  stop(`지도를 받지 못함 (${last})`, '5분쯤 뒤 같은 명령을 다시 실행 (세 번까지). 지도 서버가 붐비면 자주 생기며 좌표나 프로그램 문제가 아님');
}
async function find(text) {
  if (!text) stop('지명이 없음', 'node tools/make_region.mjs find "Insa-dong, Seoul"');
  const r = await fetch('https://nominatim.openstreetmap.org/search?' + new URLSearchParams({ q: text, format: 'jsonv2', limit: '5', addressdetails: '1', 'accept-language': 'ko,en' }), { headers: UA, signal: AbortSignal.timeout(30000) });
  if (!r.ok) stop(`지명 검색 실패 (${r.status})`, '잠시 뒤 다시 하거나 openstreetmap.org에서 좌표를 직접 확인');
  const l = await r.json(); if (!l.length) stop(`"${text}"을(를) 찾지 못함`, '영어나 현지 글자로, 도시 이름을 함께 적기');
  return l.map(p => ({ lat: +(+p.lat).toFixed(6), lon: +(+p.lon).toFixed(6), name: p.display_name, kind: `${p.category}/${p.type}`, drive: LEFT.includes(p.address?.country_code) ? 'left' : 'right' }));
}

// ── 지도 읽기 ──
const CLASS = { trunk: 14, primary: 13, secondary: 11, tertiary: 9, unclassified: 7, residential: 7, living_street: 6, pedestrian: 7, road: 7, service: 5 };   // 달릴 수 있는 길과 보통 폭
const DRAW = { primary: 16, secondary: 12, tertiary: 10, residential: 7, service: 4, unclassified: 7, living_street: 5, pedestrian: 5 };                         // city.js의 폭과 같음
const num = v => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; }, label = w => w.tags.name || w.tags['name:en'] || '';
const levels = t => num(t['building:levels']) || (num(t.height) ? Math.max(1, Math.round((num(t.height) - .5) / 3.4)) : 0);
const seg = (p, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l)); return hyp(p[0] - a[0] - dx * t, p[1] - a[1] - dz * t); };
const line = (p, pts) => { let d = 1e9; for (let i = 1; i < pts.length; i++) d = Math.min(d, seg(p, pts[i - 1], pts[i])); return d; };
const len = p => p.reduce((a, q, i) => i ? a + hyp(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : 0, 0);
const spot = (pts, u) => { for (let i = 1; i < pts.length; i++) { const [a, b] = [pts[i - 1], pts[i]], l = hyp(b[0] - a[0], b[1] - a[1]) || 1e-9, dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l; if (u <= l || i === pts.length - 1) return [a[0] + dx * u, a[1] + dz * u, dx, dz]; u -= l; } };
const slice = (pts, a, b) => { const o = [spot(pts, a).slice(0, 2)]; let d = 0; for (let i = 1; i < pts.length; i++) { d += hyp(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); if (d > a + .05 && d < b - .05) o.push(pts[i]); } o.push(spot(pts, b).slice(0, 2)); return o; };
const along = (p, pts) => { let best = 1e9, u = 0, d = 0; for (let i = 1; i < pts.length; i++) { const [a, b] = [pts[i - 1], pts[i]], l = hyp(b[0] - a[0], b[1] - a[1]) || 1e-9, t = Math.max(0, Math.min(l, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / l)), e = hyp(p[0] - a[0] - (b[0] - a[0]) / l * t, p[1] - a[1] - (b[1] - a[1]) / l * t); if (e < best) { best = e; u = d + t; } d += l; } return [u, best]; };
const inside = (x, z, p) => { let t = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > z) !== (p[j][1] > z) && x < (p[j][0] - p[i][0]) * (z - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) t = !t; return t; };
const box = p => [Math.min(...p.map(q => q[0])), Math.min(...p.map(q => q[1])), Math.max(...p.map(q => q[0])), Math.max(...p.map(q => q[1]))];
const within = l => { const b = l.map(p => [p, box(p)]); return (x, z) => b.some(([p, q]) => x >= q[0] && x <= q[2] && z >= q[1] && z <= q[3] && inside(x, z, p)); };

function open(src, lat, lon) {
  const LAT0 = lat, LON0 = lon, KX = 111320 * Math.cos(lat * Math.PI / 180), KZ = 110574, nodes = new Map(), wayOf = new Map();
  for (const e of src.elements) if (e.type === 'node') nodes.set(e.id, e); else if (e.type === 'way' && e.nodes) wayOf.set(e.id, e.tags ? e : { ...e, tags: {} });
  const xy = id => { const n = nodes.get(id); return n && [(n.lon - LON0) * KX, -(n.lat - LAT0) * KZ]; }, ways = [...wayOf.values()];
  // 건물: 닫힌 선 + 여러 선으로 된 건물(relation)의 바깥 테두리. 지붕만 있거나 땅속인 것은 뺌
  const okB = t => t.building && !['no', 'roof', 'carport', 'ruins', 'construction'].includes(t.building) && !(num(t.layer) < 0) && t.location !== 'underground' && !(num(t.min_height) > 3 || num(t['building:min_level']) > 0), blds = [];
  for (const w of ways) if (okB(w.tags) && w.nodes[0] === w.nodes.at(-1)) blds.push({ id: w.id, nodes: w.nodes.filter(i => nodes.has(i)), tags: w.tags });
  for (const e of src.elements) if (e.type === 'relation' && okB(e.tags || {})) {
    const rest = (e.members || []).filter(m => m.type === 'way' && m.role !== 'inner' && wayOf.has(m.ref)).map(m => [...wayOf.get(m.ref).nodes]); let k = 0;
    while (rest.length) { let c = rest.shift(); for (let go = 1; go && c[0] !== c.at(-1);) { go = 0; for (let i = 0; i < rest.length; i++) { const r = rest[i]; if (r[0] === c.at(-1) || r.at(-1) === c.at(-1)) { c = c.concat((r[0] === c.at(-1) ? r : [...r].reverse()).slice(1)); rest.splice(i, 1); go = 1; break; } } }
      if (c[0] === c.at(-1) && c.length > 3) blds.push({ id: e.id * 10 + k++, nodes: c.filter(i => nodes.has(i)), tags: e.tags }); }
  }
  for (const b of blds) b.p = b.nodes.slice(0, -1).map(xy);
  const good = blds.filter(b => b.p.length > 2), h = w => w.tags.highway;
  // 길: 땅속·고가·보도(차도 옆에 이미 그림)·공사 중인 길은 뺌
  const flat = w => h(w) && w.nodes.length > 1 && w.tags.area !== 'yes' && !(w.tags.tunnel && w.tags.tunnel !== 'no' && w.tags.tunnel !== 'building_passage') && !(num(w.tags.layer) < 0) && !(w.tags.bridge && w.tags.bridge !== 'no' && num(w.tags.layer) > 0) && !['motorway', 'motorway_link', 'proposed', 'construction', 'corridor', 'elevator', 'platform', 'steps', 'raceway'].includes(h(w)) && !['sidewalk', 'crossing', 'traffic_island', 'link'].includes(w.tags.footway);
  const roads = ways.filter(flat).map(w => ({ ...w, nodes: w.nodes.filter(i => nodes.has(i)) })).filter(w => w.nodes.length > 1), drive = roads.filter(w => CLASS[h(w)] && w.tags.indoor !== 'yes' && !['driveway', 'parking_aisle', 'drive-through', 'emergency_access'].includes(w.tags.service) && w.tags.access !== 'private');
  const open = ways.filter(w => w.nodes.length > 3 && w.nodes[0] === w.nodes.at(-1) && (w.tags.leisure || w.tags.natural === 'water' || w.tags.waterway || w.tags.place === 'square' || w.tags.amenity === 'parking' || h(w) === 'pedestrian' && w.tags.area === 'yes')).map(w => w.nodes.map(xy).filter(Boolean)).filter(p => p.length > 3);
  const at = new Map(); for (const w of drive) w.nodes.forEach((id, i) => { if (!at.has(id)) at.set(id, []); at.get(id).push([w, i]); });
  return { LAT0, LON0, KX, KZ, nodes, xy, blds: good, roads, drive, at, solid: within(good.map(b => b.p)), clearing: within(open) };
}

// 한 점에서 가던 방향으로 계속 이어 붙임. 같은 이름을 먼저 따라가고, 이름이 바뀌면 거의 곧을 때만 넘어감
function follow(M, w, i, dir, want) {
  const ids = [w.nodes[i]], used = [w]; let L = 0, cur = w, k = i, d = dir; const own = label(w);
  while (L < want) {
    const n = cur.nodes[k + d], a = M.xy(ids.at(-1));
    if (n !== undefined) { if (ids.includes(n)) break; const b = M.xy(n); L += hyp(b[0] - a[0], b[1] - a[1]); ids.push(n); k += d; continue; }
    if (ids.length < 2) break;
    const p = M.xy(ids.at(-2)), l = hyp(a[0] - p[0], a[1] - p[1]) || 1; let best = -9, pick = null;
    for (const [o, j] of M.at.get(ids.at(-1)) || []) for (const e of [-1, 1]) { const m = o.nodes[j + e]; if (o === cur || m === undefined || ids.includes(m)) continue; const b = M.xy(m), c = ((b[0] - a[0]) * (a[0] - p[0]) + (b[1] - a[1]) * (a[1] - p[1])) / l / (hyp(b[0] - a[0], b[1] - a[1]) || 1), same = own ? label(o) === own : !label(o); if (c < (same ? .5 : .93)) continue; const s = c + (same ? 2 : 0); if (s > best) { best = s; pick = [o, j, e]; } }
    if (!pick) break; [cur, k, d] = pick; used.push(cur);
  }
  return { ids, used };
}
// 양쪽 벽까지의 거리 [왼쪽, 오른쪽] (20m까지)
const gap = (M, pts, u) => { const [x, z, dx, dz] = spot(pts, u); return [-1, 1].map(e => { let d = 0; while (d < 20 && !M.solid(x - dz * d * e, z + dx * d * e)) d += .3; return d; }); };
// 막히지 않은 가장 긴 구간 [a, b]. need = 벽 사이 최소 폭
function free(M, pts, need, from = 0) { const L = len(pts); let a = null, best = [0, 0]; for (let u = from; u <= L + .01; u += 1.5) { const g = gap(M, pts, Math.min(u, L)), ok = g[0] > .4 && g[1] > .4 && g[0] + g[1] >= need; if (ok) { a ??= u; if (Math.min(u, L) - a > best[1] - best[0]) best = [a, Math.min(u, L)]; } else a = null; } return L - best[1] < 1.6 ? [best[0], L] : best; }
const beside = (M, pts, R) => M.blds.filter(b => b.p.some(q => line(q, pts) < R)).length;

// 찾는 좌표에서 가장 가까운 점부터 양쪽으로 R미터씩 이어 붙인 길. streets와 make가 같은 구간을 보게 함께 씀
const REACH = 300;
function strip(M, w, R = REACH) { const p0 = w.nodes.map(M.xy); let i = 0; p0.forEach((p, j) => { if (hyp(...p) < hyp(...p0[i])) i = j; }); const a = follow(M, w, i, -1, R), b = follow(M, w, i, 1, R); return { ids: [...a.ids].reverse().concat(b.ids.slice(1)), used: [...a.used, ...b.used] }; }
// 후보 거리: 이름(이름이 없으면 이어진 조각)별로 묶음
function candidates(M, R = 250) {
  const seen = new Set(), out = [];
  for (const w of M.drive.filter(w => line([0, 0], w.nodes.map(M.xy)) < R).sort((a, b) => line([0, 0], a.nodes.map(M.xy)) - line([0, 0], b.nodes.map(M.xy)))) {
    if (seen.has(w)) continue; const { ids, used } = strip(M, w); for (const x of used) if (label(x) === label(w)) seen.add(x);
    if (new Set(ids).size < ids.length || ids.length < 2) continue; const pts = ids.map(M.xy); const L = len(pts); if (L < 50) continue;
    const [p, q] = free(M, pts, 7), g = []; for (let u = p; u < q; u += 4) g.push(gap(M, pts, u).reduce((s, v) => s + v)); g.sort((a, b) => a - b);
    out.push({ name: label(w), en: w.tags['name:en'] || '', kind: w.tags.highway, way: w.tags.highway === 'pedestrian' ? '보행자' : ['yes', '1', '-1'].includes(w.tags.oneway) ? '일방' : '양방', away: Math.round(line([0, 0], pts)), length: Math.round(L), free: Math.round(q - p), buildings: beside(M, q > p ? slice(pts, p, q) : pts, 14), width: Math.round(g[g.length >> 1] || 0) });
  }
  // 이름이 같은 조각은 달릴 수 있는 길이가 가장 긴 것 하나만 남김
  const best = new Map(); for (const s of out) { const k = s.name || Symbol(), o = best.get(k); if (!o || Math.min(s.free, 150) + s.buildings * 2 > Math.min(o.free, 150) + o.buildings * 2) best.set(k, s); }
  return [...best.values()];
}

// ── 만들기 ──
function build(src, place, lat, lon) {
  let M = open(src, lat, lon); const want = Math.max(60, Math.min(400, +place.length || 120));
  if (!M.drive.length) stop('차가 다닐 수 있는 길이 없음', '도로가 있는 시내 쪽으로 좌표를 옮기기');
  const near = M.blds.filter(b => b.p.some(q => hyp(...q) < 200)).length;
  if (near < 12) stop(`둘레 200m에 건물이 ${near}채뿐임`, '건물이 촘촘한 시내로 옮기기. openstreetmap.org를 크게 확대했을 때 건물 윤곽이 보이는 곳이어야 함');

  // 1. 큰길: 이름을 주면 그 이름에서, 없으면 벽 사이가 넓고 건물이 많은 가까운 길
  const norm = s => String(s || '').toLowerCase().replace(/[\s.·-]/g, ''), names = w => [w.tags.name, w.tags['name:en'], w.tags['name:ko'], w.tags.ref, w.tags.alt_name].map(norm).filter(Boolean);
  let from = M.drive; if (place.street) { const k = norm(place.street); from = M.drive.filter(w => names(w).includes(k)); if (!from.length) from = M.drive.filter(w => names(w).some(n => n.includes(k))); if (!from.length) stop(`"${place.street}" 거리를 찾지 못함`, `node tools/make_region.mjs streets ${lat} ${lon} 로 이름을 확인하거나 street를 비우기`); }
  let main = null;
  const tried = new Set(), cands = [];
  for (const w of from.map(w => [w, line([0, 0], w.nodes.map(M.xy))]).sort((a, b) => a[1] - b[1]).slice(0, 60)) {
    if (tried.has(w[0]) || w[1] > (place.street ? 1e9 : 200)) continue;
    const { ids, used } = strip(M, w[0], place.street ? Math.max(REACH, want) : want + 80); if (new Set(ids).size < ids.length || ids.length < 2) continue; for (const x of used) tried.add(x);
    const pts = ids.map(M.xy), L = len(pts), runs = free(M, pts, 7), c = along([0, 0], pts)[0], F = runs[1] - runs[0]; if (F < 50) continue;
    const l = Math.min(want, F), s = Math.max(runs[0], Math.min(runs[1] - l, c - l / 2)), cut = slice(pts, s, s + l), n = beside(M, cut, 14);
    cands.push({ ids, pts, L, a: s, b: s + l, way: w[0], n, score: l / want * 60 + Math.min(40, n * 1.6) - w[1] * .35 + (['service', 'trunk'].includes(w[0].tags.highway) ? -25 : 0) }); if (place.street && cands.length > 5) break;
  }
  cands.sort((p, q) => q.score - p.score); main = cands[0];
  if (!main) stop('벽 사이가 7m 넘게 50m 이상 이어지는 길이 없음', `node tools/make_region.mjs streets ${lat} ${lon} 에서 "달릴 수 있는 길이"가 50m를 넘는 거리를 골라 street에 적기`);
  if (main.n < 6) stop(`고른 거리(${label(main.way) || '이름 없는 길'})에 붙은 건물이 ${main.n}채뿐임`, '건물이 양쪽에 늘어선 다른 거리를 street에 적기');
  if (main.b - main.a < want * .8) console.log(`알림: 원한 길이 ${want}m 가운데 ${Math.round(main.b - main.a)}m만 이어져 있어 짧게 만듦`);
  // 원점을 큰길 가운데로 옮기고 다시 읽음
  { const [x, z] = spot(main.pts, (main.a + main.b) / 2); M = open(src, +(lat - z / M.KZ).toFixed(6), +(lon + x / M.KX).toFixed(6)); main.pts = main.ids.map(M.xy); }
  const { LAT0, LON0, KX, KZ, nodes, xy, solid } = M, ow = main.way.tags.oneway, T = main.way.tags;
  if (ow === '-1') { const L = main.L; main.pts.reverse(); main.ids.reverse(); [main.a, main.b] = [L - main.b, L - main.a]; } else if (ow === 'yes') { const i = main.way.nodes.indexOf(main.way.nodes.find(n => main.ids.includes(n))), n = main.way.nodes, p = main.ids.indexOf(n[i]), q = main.ids.indexOf(n[i + 1]); if (p > q && q >= 0) { const L = main.L; main.pts.reverse(); main.ids.reverse(); [main.a, main.b] = [L - main.b, L - main.a]; } }
  const mine = new Set(M.drive.filter(w => w.nodes.some((n, i) => i && main.ids.includes(n) && main.ids.includes(w.nodes[i - 1]))).map(w => w.id));
  // 반대 방향 차로가 따로 그려진 길: 합쳐서 양방통행 한 줄로 봄
  const cutM = slice(main.pts, main.a, main.b), twin = M.drive.some(w => !mine.has(w.id) && label(w) && label(w) === label(main.way) && w.nodes.map(xy).filter(p => { const [u, d] = along(p, cutM); return d < 24 && u > 5 && u < len(cutM) - 5; }).length > 1);
  const lane = w => num(w.tags.width) || (num(w.tags.lanes) > 1 ? num(w.tags.lanes) * 3.2 : 0) || CLASS[w.tags.highway], widthOf = (pts, base) => { const g = []; for (let u = 2; u < len(pts); u += 4) g.push(gap(M, pts, u).reduce((a, b) => a + b) / 2); g.sort((a, b) => a - b); const c = g[Math.floor(g.length * .22)] || 6; return R1(Math.max(4, Math.min(16, Math.max(base, Math.min(base * 1.5, (c - 2.5) * 2))))); };
  const streets = [{ key: 's0', way: main.way, main: true, w: widthOf(cutM, Math.max(6.5, lane(main.way) * (twin ? 2 : 1) + (twin ? 2 : 0))), all: main.pts, a: main.a, b: main.b, end: [1, 1] }];

  // 2. 옆길: 큰길에서 갈라져 나가는 길 가운데 넓고 곧은 것부터
  const most = Math.max(0, Math.min(4, place.sides ?? 2)), arms = [], LM = main.b - main.a;
  main.ids.forEach((id, i) => { const u = i ? len(main.pts.slice(0, i + 1)) : 0; if (u < main.a + 20 || u > main.b - 20) return; const J = main.pts[i], [, , mx, mz] = spot(main.pts, u);
    for (const [w, j] of M.at.get(id) || []) for (const e of [-1, 1]) { const n = w.nodes[j + e]; if (n === undefined || main.ids.includes(n)) continue; const f = follow(M, w, j, e, 80), pts = f.ids.map(xy), p = spot(pts, Math.min(6, len(pts))), l = hyp(p[0] - J[0], p[1] - J[1]) || 1, turn = Math.abs((p[0] - J[0]) * mx + (p[1] - J[1]) * mz) / l; if (turn > .77) continue;
      const s0 = streets[0].w / 2 + 2, L = len(pts); let [p0, p1] = free(M, pts, 6.5, s0); if (p0 > s0 + 1.6) continue; let b = Math.min(45, p1); while (b > 22 && line(spot(pts, b).slice(0, 2), cutM) < 20) b -= 3; if (b < 26) continue;
      if (f.ids.slice(1).some((n, k) => main.ids.includes(n) && len(pts.slice(0, k + 2)) < b + 10)) continue;
      const cut = slice(pts, 0, b), g = gap(M, pts, b * .6).reduce((a, c) => a + c), side = Math.sign((p[0] - J[0]) * mz - (p[1] - J[1]) * mx);
      arms.push({ way: w, all: pts, a: 0, b, L, u, side, cut, score: Math.min(g, 16) + beside(M, cut, 12) + CLASS[w.tags.highway] - turn * 8 - Math.abs(u - (main.a + main.b) / 2) / LM * 6 }); } });
  arms.sort((p, q) => q.score - p.score);
  for (const s of arms) { if (streets.length > most) break; if (streets.slice(1).some(o => o.side === s.side && Math.abs(o.u - s.u) < 24 || s.cut.some(p => hyp(p[0] - s.cut[0][0], p[1] - s.cut[0][1]) > 14 && line(p, o.cut) < 16))) continue; streets.push({ ...s, key: 's' + streets.length, w: widthOf(s.cut, Math.max(5, Math.min(9, lane(s.way)))), end: [0, 1] }); }

  if (streets.length - 1 < most) console.log(`알림: 들어갈 수 있는 옆길은 ${streets.length - 1}개뿐임 (원한 수 ${most}개). 큰길 안쪽에서 갈라져 26m 넘게 이어지고 벽 사이가 6.5m를 넘는 길만 씀`);

  // 3. 중심선을 양쪽 벽의 한가운데로 옮김 (지도 중심선은 한쪽에 치우친 곳이 많음)
  for (const s of streets) {
    s.raw = slice(s.all, s.a, s.b); s.L = len(s.raw); const T = len(s.all), max = s.main ? twin ? 20 : 16 : 9, m = [];
    for (let u = 1; u < s.L; u += 2) { const c = gap(M, s.raw, u); if (c[0] > .4 && c[1] > .4 && c[0] < max && c[1] < max) m.push([u, Math.max(-5, Math.min(5, (c[1] - c[0]) / 2))]); }
    s.off = u => { let a = 0, b = 0; for (const [v, o] of m) { const k = Math.exp(-(((u - v) / 11) ** 2)) + 1e-7; a += o * k; b += k; } return b ? a / b : 0; };
    const move = (u, k) => { const [x, z, dx, dz] = spot(s.raw, u); return [x - dz * k, z + dx * k]; }, n = Math.max(2, Math.round(s.L / 9)); s.pts = Array.from({ length: n + 1 }, (_, i) => move(s.L * i / n, s.off(s.L * i / n)));
    if (!s.main) s.pts[0] = (p => { const [u] = along(p, streets[0].pts); return spot(streets[0].pts, u).slice(0, 2); })(s.raw[0]);
    // 길 끝 바깥: 원래 지도 선으로 서서히 돌아감
    const out = (a, b, k0) => { const q = slice(s.all, a, b), n = Math.max(1, Math.round((b - a) / 7)); return Array.from({ length: n + 1 }, (_, i) => { const u = (b - a) * i / n, [x, z, dx, dz] = spot(q, u), k = k0 * (a < s.a ? u / (b - a) : 1 - u / (b - a)); return [x - dz * k, z + dx * k]; }); };
    const pre = s.main ? Math.min(30, s.a) : 0, post = Math.min(s.main ? 30 : 14, T - s.b); s.x0 = s.a - pre; s.x1 = s.b + post;
    s.full = [...(pre > 1 ? out(s.a - pre, s.a, s.off(0)).slice(0, -1) : []), ...s.pts, ...(post > 1 ? out(s.b, s.b + post, s.off(s.L)).slice(1) : [])]; s.gone = slice(s.all, s.x0, s.x1);
  }
  const plan = place.ends || ['barrier', 'arch', 'barrier', 'barrier', 'barrier', 'barrier'], ends = [];
  for (const s of streets) s.end.forEach((on, i) => { if (!on) return; const p = i ? s.pts.at(-1) : s.pts[0], q = i ? s.pts.at(-2) : s.pts[1], l = hyp(p[0] - q[0], p[1] - q[1]); ends.push({ kind: plan[ends.length] || 'barrier', street: s.key, ...(s.main && !i ? { start: true } : {}), x: R1(p[0]), z: R1(p[1]), dx: +((p[0] - q[0]) / l).toFixed(5), dz: +((p[1] - q[1]) / l).toFixed(5) }); });
  const dist = p => Math.min(...streets.map(s => line(p, s.pts))), wide = streets.map(s => ({ w: s.w, pts: s.full }));

  // 4. 도로: 중심 구간에서 150m 안쪽. 중심 거리는 새로 그린 선 하나로 바꾸고, 겹치는 원래 선은 뺌
  const RT = ['highway', 'name', 'name:en', 'lanes', 'width', 'oneway'], BT = ['building', 'building:levels', 'height', 'name', 'name:en'], keep = (t, ks) => Object.fromEntries(ks.filter(k => t[k] !== undefined).map(k => [k, t[k]])), roads = [];
  let nid = 0; const add = ([x, z]) => { const n = { type: 'node', id: -(++nid), lat: LAT0 - z / KZ, lon: LON0 + x / KX }; nodes.set(n.id, n); return n.id; };
  const covered = (a, b) => { const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], l = hyp(b[0] - a[0], b[1] - a[1]) || 1; return streets.some(s => { if (line(m, s.gone) < .1) return true; const [u, d] = along(m, s.full); if (d > s.w / 2 + 2.5) return false; const [, , dx, dz] = spot(s.full, u); return Math.abs(((b[0] - a[0]) * dx + (b[1] - a[1]) * dz) / l) > .86; }); };
  for (const w of M.roads) { let run = [], part = 0; const flush = () => { if (run.length > 1) roads.push({ type: 'way', id: w.id, ...(part++ ? { part } : {}), nodes: run, tags: keep(w.tags, RT) }); run = []; }, P = w.nodes.map(xy);
    for (let i = 0; i + 1 < P.length; i++) { const a = P[i], b = P[i + 1], l = hyp(b[0] - a[0], b[1] - a[1]); if (dist(a) > 150 && dist(b) > 150) { flush(); continue; }
      // 긴 선은 잘게 나눠 겹치는 부분만 뺌
      const n = dist([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]) < l / 2 + 25 ? Math.max(1, Math.ceil(l / 4)) : 1, at = k => k === 0 ? w.nodes[i] : k === n ? w.nodes[i + 1] : add([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]), hide = Array.from({ length: n }, (_, k) => covered([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n], [a[0] + (b[0] - a[0]) * (k + 1) / n, a[1] + (b[1] - a[1]) * (k + 1) / n]));
      for (let k = 0; k < n; k++) { if (hide[k]) { flush(); continue; } if (!run.length) run.push(at(k)); if (k + 1 === n || hide[k + 1]) run.push(at(k + 1)); } }
    flush(); }
  for (const s of streets) roads.push({ type: 'way', id: -(++nid), nodes: s.full.map(add), tags: { ...keep(s.way.tags, ['highway', 'name', 'name:en']), width: String(s.w), 'core:street': s.key, ...(s.main ? { 'core:main': 'yes' } : {}) } });
  const R = roads.map(o => ({ w: num(o.tags.width) || (num(o.tags.lanes) && ['primary', 'secondary', 'tertiary'].includes(o.tags.highway) ? Math.max(7, o.tags.lanes * 3.2) : DRAW[o.tags.highway] || 2.5), pts: o.nodes.map(xy), h: o.tags.highway }));

  // 5. 건물 단계: full = 중심 거리에 면한 건물, mid = 그 뒤와 옆길, mass = 단순한 덩어리
  const walk = (p, f, step = 2) => { for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], l = hyp(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(l / step)); for (let j = 0; j < n; j++) f([a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n]); } };
  const blds = [];
  for (const w of M.blds) { const p = w.p; let c = 1e9, front = false, side = 1e9;
    walk(p, q => { const d = dist(q); if (d < c) c = d; if (d > 60) return; for (const s of wide) if (line(q, s.pts) < s.w / 2 + 6.5) front = true; }); if (c > 330) continue;
    if (!front && c < 130) walk(p, q => { for (const r of R) if (r.w >= 5) side = Math.min(side, line(q, r.pts) - r.w / 2); }, 3);
    blds.push({ w, p, tier: front ? 'full' : c < 34 || c < 95 && side < 7 ? 'mid' : 'mass' }); }

  // 6. 지도에 건물이 없는 길가 빈 자리: 짧으면 가상 건물, 길면 가림막 (지도 자료가 아님). 공원·물·광장·주차장은 비워 둠
  let sd = 4711; const rnd = () => (sd = sd * 16807 % 2147483647) / 2147483647, hit = solid, fences = [], extra = [];
  const roadAt = (x, z, pad, me) => R.some(r => r !== me && r.w >= 2 && line([x, z], r.pts) < r.w / 2 + pad), taken = (x, z) => extra.some(e => Math.abs(e.p[0][0] - x) < 40 && Math.abs(e.p[0][1] - z) < 40 && inside(x, z, e.p));
  for (const r of R) { if (r.w < 5) continue;
    for (let i = 1; i < r.pts.length; i++) for (const e of [-1, 1]) {
      const a = r.pts[i - 1], b = r.pts[i], l = hyp(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l; if (l < 4) continue;
      const P = (u, d) => [a[0] + dx * u - dz * d * e, a[1] + dz * u + dx * d * e], off = r.w / 2 + (r.w > 8 ? 3.2 : 1.7); let s = null; const runs = [];
      for (let u = 0; u <= l; u += 1) { const m = P(u, off), ok = dist(m) < 105 && ![0, 3, 6, 9].some(k => hit(...P(u, off + k)) || M.clearing(...P(u, off + k))) && !roadAt(...m, 1.2, r); if (ok && s === null) s = u; if (s !== null && (!ok || u + 1 > l)) { const z = ok ? u : u - 1; if (z - s >= 4) runs.push([s, z]); s = null; } }
      for (const [s0, z0] of runs) {
        if (z0 - s0 > 46) { fences.push([...P(s0, off), ...P(z0, off)].map(R1)); continue; }
        for (let u = s0; u < z0 - 3.4;) { let w = Math.min(z0 - u, 4 + rnd() * 1.4); if (z0 - u - w < 3.5) w = z0 - u; if (w > 6) w = w / 2;
          let D = 12; while (D > 3.5 && [0, .5, 1].some(f => { for (let k = 0; k <= D + .5; k += 1) { const q = P(u + .15 + (w - .3) * f, off + k); if (hit(...q) || taken(...q) || roadAt(...q, .8, r)) return true; } })) D -= 1;
          if (D > 3.5) { const q = [P(u + .02, off), P(u + w - .02, off), P(u + w - .02, off + D), P(u + .02, off + D)], f = wide.some(s => q.some(p => line(p, s.pts) < s.w / 2 + 6.5)), N = q.map(add), o = { w: { id: -(++nid), nodes: [...N, N[0]], tags: { building: 'yes', 'building:levels': String(2 + Math.floor(rnd() * 3)), 'core:infill': 'yes' } }, p: q, tier: f ? 'full' : 'mid' }; blds.push(o); extra.push(o); }
          u += w; } }
    } }

  // 7. 묶기
  const bway = blds.map(b => ({ type: 'way', id: b.w.id, nodes: b.w.nodes, tags: { ...keep(b.w.tags, BT), ...(b.w.tags['core:infill'] ? { 'core:infill': 'yes' } : {}), 'core:tier': b.tier } })), used = new Set([...roads, ...bway].flatMap(w => w.nodes)), Y = streets[0].pts;
  const [sx, sz, hx, hz] = spot(Y, Math.min(26, streets[0].L * .3)), B = box(streets.flatMap(s => s.pts)).map(Math.round), flow = T.highway === 'pedestrian' ? 'none' : ['yes', '-1', '1'].includes(ow) && !twin ? 'oneway' : 'twoway';
  const core = { origin: [LAT0, LON0], flow, box: B, streets: streets.map(s => ({ key: s.key, name: label(s.way), main: !!s.main, length: Math.round(len(s.pts)), pts: s.pts.map(p => p.map(R1)) })), ends, start: { x: R1(sx), z: R1(sz), heading: +Math.atan2(hx, hz).toFixed(4) }, fences };
  const date = (src.osm3s?.timestamp_osm_base || '').slice(0, 10), done = { version: src.version, generator: src.generator, osm3s: src.osm3s, derived: `raw.json(OpenStreetMap, ODbL 1.0)에서 중심 거리 ${Math.round(LM)}m와 주변만 추림. 중심 거리는 건물 사이 한가운데로 옮김. core:* 태그, 음수 id, core 항목은 이 프로젝트가 더한 것(지도 자료 아님).`, core, elements: [...[...used].map(i => { const n = nodes.get(i); return { type: 'node', id: i, lat: +n.lat.toFixed(7), lon: +n.lon.toFixed(7) }; }), ...roads, ...bway] };
  // 하늘에서 본 도시: 중심 구간 밖 건물과 전체 도로를 0.1m 정수로 줄임
  const inCore = new Set(blds.map(b => b.w.id)), flat = p => p.flatMap(q => [Math.round(q[0] * 10), Math.round(q[1] * 10)]), big = ['trunk', 'primary', 'secondary', 'tertiary', 'secondary_link'];
  const around = { source: `© OpenStreetMap contributors, ODbL 1.0, ${date}`, b: M.blds.filter(b => !inCore.has(b.id)).map(b => { const l = levels(b.tags); return [l ? Math.round((3.9 + (l - 1) * 3.4) * 10) : 0, ...flat(b.p)]; }), r: M.roads.filter(w => big.includes(w.tags.highway) || ['residential', 'unclassified', 'service', 'pedestrian', 'living_street'].includes(w.tags.highway)).map(w => [mine.has(w.id) && label(w) === label(main.way) ? 2 : big.includes(w.tags.highway) ? 1 : 0, ...flat(w.nodes.map(xy))]) };
  const n = t => blds.filter(b => b.tier === t).length, real = blds.length - extra.length, front = blds.filter(b => b.tier === 'full'), fake = front.filter(b => b.w.tags['core:infill']).length;
  if (front.length - fake < 5) stop(`거리에 면한 실제 건물이 ${front.length - fake}채뿐임`, '건물이 양쪽에 붙어 있는 다른 거리를 고르기');
  if (fake > front.length * .5) console.log(`알림: 거리에 면한 건물 ${front.length}채 가운데 ${fake}채는 지도에 없어 가상으로 채움`);
  return { core: done, around, info: { 거리: label(main.way) || '(이름 없는 길)', 종류: T.highway, 길이m: core.streets[0].length, 폭m: streets[0].w, 통행: { oneway: streets[0].w < 10 ? '일방 (지도 기준. 화면에서는 길이 좁아 양방으로 다님)' : '일방 (다른 차는 모두 같은 방향. 돌아올 때는 마주 봄)', twoway: '양방', none: '보행자 거리 (다른 차는 나오지 않고 내 차만 달림)' }[flow], ...(flow !== 'none' && streets[0].w < 6 ? { 알림: '폭이 6m보다 좁아 다른 차는 나오지 않음' } : {}), 옆길: core.streets.slice(1).map(s => `${s.name || '(이름 없음)'} ${s.length}m`), 건물: real, 가상건물: extra.length, 면한건물: n('full'), 가림막: fences.length, 지도날짜: date } };
}

// ── 명령 ──
const [cmd, ...rest] = process.argv.slice(2), opt = {}, arg = []; for (let i = 0; i < rest.length; i++) if (rest[i].startsWith('--')) opt[rest[i].slice(2)] = rest[i + 1] === undefined || rest[i + 1].startsWith('--') ? true : rest[++i]; else arg.push(rest[i]);
const point = (a, b) => { const lat = parseFloat(a), lon = parseFloat(b); if (!(Math.abs(lat) <= 85) || !(Math.abs(lon) <= 180)) stop('위도·경도가 올바르지 않음', '위도(-85~85)를 먼저, 경도(-180~180)를 뒤에 적기. 예: 13.741 100.5095'); return [lat, lon]; };
const goodId = id => { if (!/^[a-z0-9][a-z0-9_-]*$/.test(id || '')) stop('지역 id가 없거나 쓸 수 없는 글자가 있음', '영어 소문자, 숫자, - _ 만 쓰기. 예: insadong'); return id; };
// 이 폴더를 보여 주는 서버를 찾음: [포트, 켜져 있는지]. 다른 폴더의 서버가 쓰는 포트는 건너뜀
async function server(id) {
  const mine = fs.readFileSync(path.join(REG, id, 'core.json'), 'utf8'); let empty = 0;
  for (let p = 8765; p < 8770; p++) { try { const r = await fetch(`http://127.0.0.1:${p}/regions/${id}/core.json`, { signal: AbortSignal.timeout(1500) }); if (r.ok && await r.text() === mine) return [p, true]; } catch (e) { if (e.name !== 'TimeoutError') empty ||= p; } }
  return [empty || 8770, false];
}
const index = () => { try { return read(path.join(REG, 'index.json')); } catch { return { default: '', regions: [] }; } };
try {
  if (cmd === 'find') for (const p of await find(arg.join(' '))) console.log(`${p.lat} ${p.lon}  [${p.drive === 'left' ? '좌측통행' : '우측통행'}] ${p.name} (${p.kind})`);
  else if (cmd === 'streets') {
    const [lat, lon] = point(...arg), M = open(JSON.parse(await osm(lat, lon, opt.fresh)), lat, lon), l = candidates(M).sort((a, b) => Math.min(b.free, 150) + b.buildings * 2 - b.away * .3 - Math.min(a.free, 150) - a.buildings * 2 + a.away * .3);
    if (!l.length) stop('둘레 250m에 50m 넘는 길이 없음', '좌표를 시내 쪽으로 옮기기');
    console.log('이름 | 종류 | 통행 | 떨어진 거리 | 전체 길이 | 달릴 수 있는 길이 | 붙은 건물 | 벽 사이 폭'); for (const s of l.slice(0, 20)) console.log(`${s.name || '(이름 없음)'}${s.en && s.en !== s.name ? ` / ${s.en}` : ''} | ${s.kind} | ${s.way} | ${s.away}m | ${s.length}m | ${s.free}m | ${s.buildings}채 | ${s.width >= 40 ? '40m 이상' : s.width + 'm'}`);
    console.log('\n고르는 기준: 달릴 수 있는 길이 80m 이상, 붙은 건물 15채 이상, 벽 사이 폭 9~25m\n통행이 보행자인 길은 다른 차 없이 내 차만 달림');
  } else if (cmd === 'make') {
    const id = goodId(arg[0]), dir = path.join(REG, id), f = path.join(dir, 'region.json'); if (id === 'bangkok' && !opt.force) stop('방콕 자료는 손으로 고른 구간이라 다시 만들지 않음', '정말 바꾸려면 --force');
    let reg = {}; if (fs.existsSync(f)) try { reg = read(f); } catch (e) { stop(`regions/${id}/region.json을 읽지 못함: ${e.message}`, '쉼표와 따옴표를 확인'); }
    const place = { ...reg.place }; for (const k of ['lat', 'lon', 'street', 'length', 'sides']) if (opt[k] !== undefined && opt[k] !== true) place[k] = k === 'street' ? opt[k] : +opt[k];
    if (opt.drive !== undefined && !['left', 'right'].includes(opt.drive)) stop('--drive 값이 올바르지 않음', 'left(좌측통행)나 right(우측통행)로 적기');
    for (const k of ['length', 'sides']) if (place[k] !== undefined && !Number.isFinite(+place[k])) stop(`${k} 값이 숫자가 아님`, k === 'length' ? '예: --length 120' : '0~4 가운데 하나. 예: --sides 2');
    if (place.lat === undefined || place.lon === undefined) stop('위도·경도가 없음', `regions/${id}/region.json에 {"place":{"lat":..,"lon":..}} 를 적거나 --lat --lon 을 붙이기`);
    const [lat, lon] = point(place.lat, place.lon), raw = await osm(lat, lon, opt.fresh), o = build(JSON.parse(raw), { ...place, ends: reg.ends }, lat, lon);
    fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'raw.json'), String(raw).replace(CONTACT, '')); save(path.join(dir, 'core.json'), o.core); save(path.join(dir, 'around.json'), o.around);
    if (!fs.existsSync(f)) save(f, { title: o.info.거리, subtitle: '실제 지도로 만든 저녁 거리', place, ...(opt.drive ? { drive: opt.drive } : {}) }, true);
    else if (Object.keys(opt).some(k => ['lat', 'lon', 'street', 'length', 'sides', 'drive'].includes(k))) save(f, { ...reg, place, ...(opt.drive ? { drive: opt.drive } : {}) }, true);
    const x = index(); if (!x.regions.includes(id)) x.regions.push(id); x.default ||= id; save(path.join(REG, 'index.json'), x, true);
    for (const [k, v] of Object.entries(o.info)) console.log(`  ${k}: ${Array.isArray(v) ? v.join(', ') || '없음' : v}`);
    if (!reg.drive && !opt.drive) console.log('  확인: region.json에 drive(좌측통행 left / 우측통행 right)가 없어 right로 봄');
    const [port, on] = await server(id); console.log(`완성: regions/${id}/${on ? '' : `\n  서버 켜기: python -m http.server ${port} --bind 127.0.0.1${port > 8765 ? ' (8765 포트는 다른 폴더가 쓰는 중)' : ''}`}\n  열기: http://localhost:${port}/?region=${id}&intro=0\n  검사: http://localhost:${port}/tools/check_region.html?region=${id}`);
  } else if (cmd === 'default') {
    const id = goodId(arg[0]), f = path.join(REG, id, 'region.json'); if (!fs.existsSync(f) || !fs.existsSync(path.join(REG, id, 'core.json'))) stop(`regions/${id}/ 가 완성되지 않음`, `먼저 node tools/make_region.mjs make ${id}`);
    const g = read(f), x = index(), esc = s => String(s || '').replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]), H = path.join(ROOT, 'index.html'), title = esc(g.title || '거리 산책'), sub = esc(g.subtitle || '실제 지도로 만든 저녁 거리');
    x.default = id; if (!x.regions.includes(id)) x.regions.push(id); save(path.join(REG, 'index.json'), x, true);
    fs.writeFileSync(H, fs.readFileSync(H, 'utf8').replace(/<title>[^<]*/, () => `<title>${title}`).replace(/(property="og:title" content=")[^"]*/, (_, a) => a + title.replace(/"/g, '&quot;')).replace(/((?:property="og:description"|name="description") content=")[^"]*/g, (_, a) => a + sub.replace(/"/g, '&quot;')).replace(/(<script type="application\/json" id="names">)[^<]*/, (_, a) => a + JSON.stringify({ langs: g.languages || ['ko', 'en'], ko: { title: g.title || '거리 산책', subtitle: g.subtitle || '실제 지도로 만든 저녁 거리', source: g.source }, en: g.i18n?.en, th: g.i18n?.th }).replace(/</g, '\\u003c')).replace(/(data-region="title">)[^<]*/g, (_, a) => a + title).replace(/(data-region="subtitle">)[^<]*/g, (_, a) => a + sub)); console.log(`기본 지역: ${id} (${g.title || ''})\n  알림: 카카오톡 등에 나오는 미리보기 사진(share.jpg)과 index.html의 og:url, og:image 주소는 그대로임. 필요하면 직접 바꾸기`);
  } else console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(0, 7).map(l => l.replace(/^\/\/ ?/, '')).join('\n'));
} catch (e) { if (!(e instanceof Stop)) throw e; console.error(`만들지 못함: ${e.message}`); process.exitCode = 1; }
