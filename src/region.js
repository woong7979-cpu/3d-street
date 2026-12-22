// 지역 자료를 읽는 유일한 곳. 주소의 ?region=<id>, 없으면 regions/index.json의 default
// regions/<id>/region.json(글자·색·차·설정)을 아래 기본값 위에 덮음. 항목 설명은 regions/README.md
const SANS = '"Segoe UI","Helvetica Neue",Arial,"Noto Sans","Malgun Gothic","Apple SD Gothic Neo","Noto Sans KR","Yu Gothic","Hiragino Sans","Noto Sans JP",sans-serif';

// 기본값: 특정 나라의 글자나 색이 아닌 라틴 문자 일반 간판
const BASE = {
  title: '거리 산책', subtitle: '실제 지도로 만든 저녁 거리', place: { lat: 0, lon: 0 },
  languages: ['ko', 'en'], i18n: { en: null, th: null },  // 화면에서 고를 수 있는 언어(태국 지역만 th 추가)와 그 언어의 title·subtitle·source
  drive: 'right',                                         // 차가 다니는 쪽: left | right
  mainStreet: '',                                         // 큰길 이름에 들어가는 글자(정규식). core.json에 표시가 있으면 비워 둠
  fonts: { main: SANS, sub: SANS, brush: SANS, menu: SANS, plate: SANS },
  // 종류별 상호: ["이름", "보조 글자"] 또는 "이름". 모두 가상으로 지음. h·v를 주면 간판 칸 번호대로 그대로 씀
  signs: {
    density: .45, mega: false, shapes: [0, 1, 2, 3, 8, 9], phone: 'TEL. 0{a}-xx{b}', h: null, v: null,
    names: {
      jewelry: [['Golden Leaf', 'JEWELRY'], ['Pearl & Moon', 'JEWELRY']], herbal: [['Green Jar', 'HERBS & SPICE'], ['Hillside Herbs', 'NATURAL']], grill: [['Red Oven', 'GRILL HOUSE'], ['Corner Grill', 'SINCE 1987']],
      storage: [['North Depot', 'WHOLESALE'], ['Box & Crate', 'STORAGE']], fruit: [['Fresh Garden', 'FRUIT & VEG'], ['Orange Tree', 'FRUIT MARKET']], store: [['Day & Night', 'MINI MARKET'], ['Corner Shop', 'OPEN 24H']],
      hotel: [['Hotel Blue Star', 'ROOMS'], ['Hotel Lantern', 'VACANCY'], ['The Old Stairs', 'GUEST HOUSE']], noodle: [['Silver Spoon', 'KITCHEN'], ['Three Friends', 'DINER'], ['Table Nine', 'BISTRO']], tea: [['Blue Cup', 'COFFEE'], ['Slow Morning', 'CAFE']],
      dried: [['Harbor Pantry', 'DELICATESSEN'], ['Sea & Salt', 'FINE FOOD']], bakery: [['Little Oven', 'BAKERY'], ['Flour & Co.', 'BREAD & CAKE']], pharmacy: [['City Pharmacy', 'OPEN LATE'], ['Willow Pharmacy', 'HEALTH']], fabric: [['Silk Road', 'TEXTILES'], ['Blue Thread', 'TAILOR']],
      hardware: [['Handy House', 'HARDWARE'], ['Nuts & Bolts', 'TOOLS']], incense: [['Candle Room', 'GIFTS'], ['Paper Bird', 'STATIONERY']], watch: [['Clear View', 'OPTICIAN'], ['Good Hour', 'WATCHES']], lantern: [['Bright Side', 'LIGHTING'], ['Lamp Yard', 'LAMPS']], dessert: [['Cloud Sweets', 'DESSERT'], ['Snow Bowl', 'ICE CREAM']],
    },
    // 세로 간판용 짧은 낱말 (6자 안팎)
    short: { jewelry: ['GOLD', 'GEMS'], herbal: ['HERBS', 'SPICE'], grill: ['GRILL', 'BBQ'], storage: ['DEPOT'], fruit: ['FRUIT', 'FRESH'], store: ['MARKET', '24H'], hotel: ['HOTEL', 'ROOMS', 'INN'], noodle: ['DINER', 'FOOD', 'EAT'], tea: ['CAFE', 'COFFEE'], dried: ['DELI', 'PANTRY'], bakery: ['BAKERY', 'BREAD'], pharmacy: ['PHARMA', 'HEALTH'], fabric: ['SILK', 'TAILOR'], hardware: ['TOOLS', 'HOME'], incense: ['GIFTS', 'PAPER'], watch: ['OPTIC', 'WATCH'], lantern: ['LAMPS', 'LIGHT'], dessert: ['SWEETS', 'GELATO'] },
    marks: { cup: 'CAFE', herb: 'Rx', luck: '★', hours: ['24', 'HOURS'] },                     // 둥근 간판의 글자
  },
  // 가게 안과 벽에 붙는 글자
  texts: {
    labels: ['TEA', 'OIL', 'RICE', 'SALT', 'SOAP', 'HONEY', 'JAM', 'SPICE'], labelMarks: 'ABCDEFGHKMNPRSTVW', menuTitle: 'MENU', menu: ['Soup', 'Salad', 'Grill', 'Noodles', 'Rice plate', 'Stew', 'Greens', 'Lemonade', 'Coffee', 'Tea'], menuPrice: [6, 3, 14],
    plaque: 'WELCOME', calendar: '22', luck: '★', travel: 'TRAVEL', sale: ['-20%', 'SALE'], rent: ['TO LET', 'ask next door'], cartons: ['TEA', 'DRY', 'CARE', 'FOOD', 'RICE', 'SPICE'], cartonNotes: ['FRAGILE', 'DRY GOODS', '24 x 500 g', 'GRADE A'],
  },
  shops: ['closed', 'storage', 'fruit', 'store', 'hotel', 'noodle', 'tea', 'bakery', 'pharmacy', 'fabric', 'hardware', 'watch', 'dessert'],   // 1층에 쓸 가게 종류
  // 노점: kinds = 쓸 종류, menu = 종류별 글자
  stalls: {
    kinds: ['grill', 'fruit', 'juice', 'nuts', 'fritter'], price: '{p}', bottles: [['ORANGE', 'JUICE'], ['BERRY', 'JUICE'], ['SAUCE', 'SALTY'], ['CHILI', 'SAUCE']], bag: ['NUTS', 'HOT & ROASTED'],
    menu: {
      noodle: { food: 'Noodle soup', sub: 'NOODLES', names: ['Blue Bowl', 'Steam Corner', 'Star Noodles'], items: [['Soup noodles', '', 6], ['Dry noodles', '', 6], ['Dumplings', '', 7], ['Large', '', 8]] },
      grill: { food: 'Skewers & grill', sub: 'GRILL', names: ['Smoky Hill', 'Red Coal', 'Fire Fly'], items: [['Chicken', '', 4], ['Beef', '', 5], ['Squid', '', 6], ['Corn', '', 3], ['Mixed plate', '', 9]] },
      seafood: { food: 'Grilled seafood', sub: 'SEAFOOD', names: ['North Star', 'Golden Wave', 'Red Bay'], items: [['Prawns', '', 12], ['Crab', '', 18], ['Shellfish', '', 8], ['Fish', '', 14]] },
      fruit: { food: 'Fresh fruit', sub: 'FRUIT', names: ['Blue Sky Farm', 'Moon Garden', 'Sweet Wind'], items: [['Mango', '', 4], ['Pineapple', '', 3], ['Melon', '', 3], ['Oranges 1 kg', '', 4]] },
      juice: { food: 'Fresh juice', sub: 'JUICE', names: ['Bright Day', 'Golden Orange', 'Ruby Cup'], items: [['Orange', '', 3], ['Berry', '', 4], ['Lemon', '', 3], ['Melon ice', '', 4]] },
      nuts: { food: 'Roasted chestnuts', sub: 'NUTS', names: ['Seven Stars', 'Black Stone', 'Warm Pocket'], items: [['Small bag', '', 4], ['Medium bag', '', 6], ['Large bag', '', 9]] },
      wok: { food: 'Stir fry', sub: 'WOK', names: ['Blue Flame', 'Hot Pan', 'Golden Cloud'], items: [['Noodles', '', 7], ['Rice', '', 6], ['Vegetables', '', 5], ['Egg', '', 1]] },
      roast: { food: 'Roast & rice', sub: 'ROAST', names: ['Red Star', 'Old Oven', 'Jade Pan'], items: [['Roast duck', '', 9], ['Roast pork', '', 8], ['Rice', '', 2]] },
      dimsum: { food: 'Steamed buns', sub: 'BUNS', names: ['Cloud Basket', 'Warm Steam', 'Bamboo'], items: [['Bun', '', 2], ['Dumpling', '', 4], ['Tea', '', 2]] },
      fritter: { food: 'Fritters & milk', sub: 'SWEET', names: ['Crispy Sky', 'Seven Layers', 'Golden Pan'], items: [['Fritter', '', 2], ['Custard', '', 2], ['Milk', '', 2], ['Set', '', 5]] },
    },
  },
  // 길 끝 시설: ends = [출발하는 끝, 반대쪽 끝, 옆길…]. gate 문루 | arch 간판 아치 | bus 세워 둔 버스 | market 천막 | barrier 방벽
  gate: { title: 'NIGHT STREET', sub: 'welcome', colors: ['#17324a', '#e8c878', '#fff2d0'] },
  closed: ['STREET CLOSED', 'NO THROUGH TRAFFIC'],
  vehicle: { type: 'taxi', colors: ['#d8a420'], text: ['CITY RIDE', 'No. 48'] },                 // 내 차: tuktuk | taxi | car
  // 거리의 차: 색 [아래] 또는 [아래, 위], 번호판 [글자, 종류(0 승용 1 택시 2 화물)]
  taxi: { on: true, colors: [['#d8a420'], ['#e8e6de'], ['#1d2024']], sign: 'TAXI', strip: 'TAXI', free: 'FREE', tuk: ['CITY RIDE', 'No. 112'] },
  cars: ['#b9bcbe', '#1d2025', '#7c8186', '#4a141a', '#1f3352', '#a79f8e', '#cfd0cf', '#26282c', '#5d6a62'],
  plates: { city: '', list: [['AB 4083', 1], ['CD 5192', 0], ['EF 2657', 1], ['GH 9074', 0], ['KL 1836', 0], ['MN 0640', 0], ['PR 7721', 2], ['ST 9315', 1]], colors: ['#dcdeda', '#dcdeda', '#dcdeda'], tuk: ['AB 2716', 'CD 6048', 'EF 1395'], moto: ['G 827', 'H 4460', 'K 7305'] },
  features: { lanterns: false, temples: false, wires: 'none', tuktuk: false, motorbikes: false, folk: false, stalls: false, traffic: true, bus: true, outskirts: true },   // wires: tangled | tidy | none
  colors: {
    roofs: ['#4a4c50', '#5c4a42', '#3f444a'],
    walls: ['#d8cfc0', '#c4b8a8', '#b8a090', '#e2ddd2', '#a8a49c', '#c8b090', '#9a8878', '#b0b4b4', '#8f5a48', '#d0c8bc'], wallsBack: null, tiles: ['#c8ccc8', '#b0a898', '#a86048', '#8a9498', '#e0dcd0'],
    neon: [['#ffd8a0', 2], ['#ffb02e', 2.2], ['#5aa6ff', 2.1], ['#ff5a48', 2.2], ['#e8f0ff', 1.9]], awnings: ['#7d2a2a', '#1f4f45', '#2a4266', '#8a6a3a', '#4a4a4c'], kerb: ['#bdb8ab', '#bdb8ab'],
    // 간판 [바탕, 글자, 보조, 방식] 방식: 0 조명함, 1 neon, 2 돌출 글자, 3 전구 테두리
    signs: [['#1d2a3a', '#f4efe2', '#d8a84a', 0], ['#f3efe2', '#24272c', '#8a3a2a', 0], ['#0c1016', '#ffcf80', '#5ab8ff', 1], ['#23402f', '#f0e4c0', '#d8b060', 0], ['#6a2420', '#f8e8d0', '#e8b868', 0], ['#101418', '#ff6a5a', '#ffe0a0', 1], ['#2a2622', '#e8c070', '#f0e8d8', 2], ['#e8e4d8', '#1d4a6a', '#c0503a', 0], ['#14202c', '#7fd0ff', '#ffd890', 1], ['#c89a3c', '#1d1a16', '#ffffff', 0], ['#33302c', '#f4e8d0', '#c86a4a', 3], ['#f0ece2', '#3a5a44', '#b08a3a', 0]],
    letters: [['#ffd8a0', '#ff8a50'], ['#f4f0e8', '#ffd070'], ['#ff7a60', '#ffe8c0'], ['#7fd0ff', '#fff0d0'], ['#ffc850', '#ff7a5a']],   // 바탕 없는 글자 간판
  },
  buildings: { levels: [2, 5], styles: ['fins', 'shophouse', 'glass', 'hotel', 'deco', 'grid'], roof: 'flat', aircon: .4 },   // levels = 지도에 층수가 없는 건물의 층수 범위, styles = 위층 모양, roof = flat | pitched, aircon = 실외기 양
  sound: { engine: 'car', traffic: true, market: true, wok: true, honks: true },
  view: { intro: null, map: null },                       // 시작 장면·작은 지도의 가운데 [x, z]. 비우면 자동
};
const plain = v => v && typeof v === 'object' && !Array.isArray(v);
// 손으로 쓴 region.json의 흔한 실수를 바로잡음: 목록 자리에 값 하나, 빈 목록, 짝이 모자란 항목
const EMPTY = ['shapes', 'kinds', 'shops', 'h', 'v'], PAIR = ['text', 'tuk', 'sale', 'rent', 'closed', 'hours', 'bag'], LOOP = ['labels', 'menu', 'cartons', 'cartonNotes'];   // 비워도 되는 목록 | 모자라면 빈 글자 | 모자라면 되풀이
const list = (k, a, b) => {
  if (!Array.isArray(b)) b = [b]; if (!b.length) return EMPTY.includes(k) ? b : a;
  if (Array.isArray(a[0])) return b.map(v => { const w = Array.isArray(v) ? v : [v], full = a[1] || a[0]; return w.length < full.length ? [...w, ...full.slice(w.length)] : w; });
  if (b.length >= a.length) return b; if (LOOP.includes(k)) return a.map((_, i) => b[i % b.length]);
  return PAIR.includes(k) ? a.map((_, i) => b[i] ?? '') : k === 'colors' || k === 'menuPrice' || k === 'levels' ? a.map((v, i) => b[i] ?? v) : b;
};
const over = (a, b) => { const o = { ...a }; for (const k in b) if (b[k] !== undefined && b[k] !== null) o[k] = Array.isArray(a?.[k]) ? list(k, a[k], b[k]) : plain(a?.[k]) ? plain(b[k]) ? over(a[k], b[k]) : a[k] : b[k]; return o; };
const ROOT = new URL('../regions/', import.meta.url).href, json = async u => { const r = await fetch(u, { cache: 'no-cache' }); if (!r.ok) throw Object.assign(Error(`network ${u}`), { status: r.status }); return r.json(); };

const ask = new URLSearchParams(location.search).get('region');
let id = /^[a-z0-9][a-z0-9_-]*$/i.test(ask || '') ? ask : '', own = {};
try { if (!id) id = (await json(ROOT + 'index.json')).default; own = await json(`${ROOT}${id}/region.json`); }
catch (e) { globalThis.noRegion?.(id, e.status === 404 ? 'none' : e instanceof SyntaxError ? 'form' : 'net'); throw e; }   // 없음 | 형식 오류 | 받기 실패
export const region = over(BASE, own), DEFAULTS = BASE;     // DEFAULTS = 검사 화면이 남은 기본 영어 글자를 찾을 때 씀
region.id = id; region.dir = `${ROOT}${id}/`;
// 이름표를 직접 준 지역은 기본 영어 이름과 섞지 않음
if (own.signs?.names) region.signs.names = own.signs.names; if (own.signs?.short) region.signs.short = own.signs.short;
region.signs.shapes = region.signs.shapes.filter(i => Number.isInteger(i) && i >= 0 && i <= 9);
export const F = region.features, FONT = region.fonts, LEFT = region.drive === 'left';

// ── 거리 구분: core.json이 붙인 표시(core:street, core:main)가 먼저, 없으면 영어 이름과 mainStreet 정규식 ──
const RE = region.mainStreet ? new RegExp(`${region.mainStreet}|sample main`, 'i') : /sample main/;
export const streetKey = o => o.tags['core:street'] || o.tags['name:en'];
export const onMain = o => o.tags['core:main'] === 'yes' || RE.test(o.tags.name || '');

// ── 글자 ──
export const cjk = s => /^[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\uf900-\ufaff]/.test(s || '');
export const han = s => /^[\u3400-\u9fff\uf900-\ufaff]/.test(s || '');
const cut = globalThis.Intl?.Segmenter && new Intl.Segmenter(undefined, { granularity: 'grapheme' });
export const chars = s => cut ? Array.from(cut.segment(s), a => a.segment) : [...s];       // 결합 문자를 쪼개지 않음
export const KIND = ['jewelry', 'herbal', 'grill', 'closed', 'storage', 'fruit', 'store', 'hotel', 'jewelry', 'noodle', 'tea', 'dried', 'bakery', 'pharmacy', 'fabric', 'hardware', 'incense', 'watch', 'lantern', 'dessert'];   // 가게 그림 번호 → 종류
export const LOOK = ['arcade', 'fins', 'shophouse', 'glass', 'hotel', 'louver', 'deco', 'shutter', 'grid'];   // 위층 모양 번호 → 이름
export const shopOK = i => region.shops.includes(KIND[i]);
const two = w => Array.isArray(w) ? [String(w[0] ?? ''), String(w[1] ?? '')] : [String(w), ''];
// 간판 칸 n개에 넣을 [이름, 보조]. kindOf(i) = 그 칸을 주로 쓰는 가게 종류
export function words(n, fixed, byKind, kindOf) {
  if (fixed?.length) return Array.from({ length: n }, (_, i) => two(fixed[i % fixed.length]));
  const all = Object.values(byKind).flat(), seen = {}; if (!all.length) return Array.from({ length: n }, () => ['OPEN', '']);
  return Array.from({ length: n }, (_, i) => { const k = kindOf(i), l = byKind[k]?.length ? byKind[k] : all, j = seen[k] = (seen[k] ?? -1) + 1; return two(l === all ? all[i % all.length] : l[j % l.length]); });
}

// 첫 화면 글자: 한국어는 title·subtitle·source, 다른 언어는 i18n.en·i18n.th (없으면 한국어). 기본 지역의 글자는 index.html에도 적혀 있음 (tools/make_region.mjs default가 맞춤)
if (document.getElementById('card')) {
  globalThis.words.setNames({ langs: region.languages, en: region.i18n.en, th: region.i18n.th, ko: { title: region.title, subtitle: region.subtitle, source: region.source } });
  document.documentElement.classList.remove('other'); document.documentElement.classList.toggle('nolantern', !F.lanterns);
}
