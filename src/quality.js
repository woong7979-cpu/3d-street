// 품질 단계를 정하는 유일한 곳. 다른 파일은 Q의 값만 읽음 (기기 종류를 따로 묻지 않음)
// 주소에 ?q=phone | normal | high 를 붙이면 강제로 바꿈
const TIERS = {
  // air = 공기 중에 번진 빛: 계산 해상도 1/div, 시선을 나누는 걸음 수, 둘레 빛을 그리는 등 수
  phone: {
    pixelRatio: 1.5, minScale: .55, msaa: 2, anisotropy: 2,
    atlas: 2048, sign: 2048, photo: 512,                 // 한 장의 한 변 최대 px. 휴대전화에는 2048 초과 금지
    shadow: { on: true, map: 1024, box: 60, every: 3 },
    people: 35, peopleNear: 6, peopleFar: 60,             // 전체 인원, 정밀 모델 최대 인원, 그리는 거리(m)
    traffic: 6, trafficNear: 14,                          // 움직이는 차 수, 정밀 모델 거리(m)
    stallGap: 1.7, lodNear: 9, lodMid: 28,                // 노점 간격 배율, 정밀·중간 모델 거리(m)
    reflect: { on: true, div: 4, every: 3, far: 90, people: false }, air: { div: 3, steps: 6, lamps: 4 }, ao: false, bloom: 5, lights: 2,
    detail: 70, far: 200, budgetMB: 12,                   // 작은 부품·도시 구역을 그리는 거리(m), 총 전송량 목표
  },
  normal: {
    pixelRatio: 1.5, minScale: .5, msaa: 4, anisotropy: 8,
    atlas: 4096, sign: 4096, photo: 1024,
    shadow: { on: true, map: 2048, box: 90, every: 2 },
    people: 90, peopleNear: 14, peopleFar: 110,
    traffic: 12, trafficNear: 20,
    stallGap: 1, lodNear: 17, lodMid: 48,
    reflect: { on: true, div: 2, every: 2, far: 170, people: true }, air: { div: 2, steps: 10, lamps: 10 }, ao: true, bloom: 6, lights: 4,
    detail: 150, far: 340, budgetMB: 25,
  },
  high: {
    pixelRatio: 2, minScale: .5, msaa: 4, anisotropy: 16,
    atlas: 4096, sign: 4096, photo: 1024,
    shadow: { on: true, map: 4096, box: 110, every: 1 },
    people: 110, peopleNear: 26, peopleFar: 160,
    traffic: 14, trafficNear: 30,
    stallGap: 1, lodNear: 26, lodMid: 70,
    reflect: { on: true, div: 2, every: 1, far: 220, people: true }, air: { div: 2, steps: 14, lamps: 12 }, ao: true, bloom: 6, lights: 6,
    detail: 240, far: 400, budgetMB: 25,
  },
};
export const touch = matchMedia('(hover: none) and (pointer: coarse)').matches;
function gpu() {                                          // 내장 그래픽이면 high로 올리지 않음
  try {
    const g = document.createElement('canvas').getContext('webgl2'), x = g.getExtension('WEBGL_debug_renderer_info');
    const s = String(g.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : g.RENDERER)), n = g.getParameter(g.MAX_TEXTURE_SIZE); g.getExtension('WEBGL_lose_context')?.loseContext(); return [s, n];
  } catch { return ['', 4096]; }
}
function decide() {
  const ask = new URLSearchParams(location.search).get('q'); if (TIERS[ask]) return ask;
  try { const s = sessionStorage.getItem('tier'); if (TIERS[s]) return s; } catch {}   // 그래픽 장치가 거듭 끊겨 main.js가 낮춘 단계
  const small = Math.min(screen.width, screen.height) <= 900, mem = navigator.deviceMemory || (touch ? 4 : 8), cores = navigator.hardwareConcurrency || 4;
  if (touch && small || mem < 4) return 'phone';
  const [name, max] = gpu(); if (max < 8192) return max < 4096 ? 'phone' : 'normal';
  return !touch && mem >= 8 && cores >= 8 && /NVIDIA|Radeon RX|Radeon Pro|Arc\(TM\) [AB]\d|Apple M\d+ (Pro|Max|Ultra)/i.test(name) ? 'high' : 'normal';
}
export const tier = decide();
export const Q = { tier, touch, ...TIERS[tier] };
// 사진 파일 주소: 휴대전화는 512px판. name 예: 'pavement_06_diff', 'Bricks059_1K-JPG_Color'
export const photoURL = name => `assets/opt/${name}${Q.photo <= 512 ? '.s' : ''}.jpg`;
