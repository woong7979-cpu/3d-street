# 자료 출처

| 자료 | 파일 | 제작 | 라이선스 |
|---|---|---|---|
| 도로·건물 지도 (2026-12-22 기준) | `regions/bangkok/raw.json`(원본), `regions/bangkok/core.json`, `regions/bangkok/around.json` | © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, Overpass API로 추출. core는 중심부 250m만 추리고 도로 중심선 보정, 빈 땅과 먼 외곽에 가상 건물 추가 | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) |
| 사람 모델·동작 (Rocketbox) | `assets/people/*` | Microsoft [Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox), 변환 [ch-bas/rocketbox-threejs](https://github.com/ch-bas/rocketbox-threejs) | MIT (`assets/licenses/ROCKETBOX-MIT.md`) |
| [Generic passenger car pack](https://sketchfab.com/3d-models/generic-passenger-car-pack-20f9af9b8a404d5cb022ac6fe87f21f5) | `assets/cars/pack.glb`, `assets/opt/cars*` | [Comrade1280](https://sketchfab.com/comrade1280). 분리·단순화·색 변경 | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| [Generic Town Bus](https://sketchfab.com/3d-models/generic-town-bus-14fe03d792914d51b6c6250b393c44fd) | `assets/cars/bus.glb` | [own.guest](https://sketchfab.com/own.guest). 좌우 반전·색·질감 크기 변경 | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| [Lightbody Lifted '85 - Low poly model](https://sketchfab.com/3d-models/lightbody-lifted-85-low-poly-model-67beae18c3d24be68f9c8f0ec382d8e3) | `assets/cars/pickup.glb` | [Daniel Zhabotinsky](https://sketchfab.com/DanielZhabotinsky). 질감 크기 변경 | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| [Bricks059](https://ambientcg.com/view?id=Bricks059), [PaintedPlaster017](https://ambientcg.com/view?id=PaintedPlaster017), [Asphalt015](https://ambientcg.com/view?id=Asphalt015) | `assets/` | ambientCG | CC0 1.0 |
| Pavement 06, Rusty Metal Shutter, Worn Mossy Plasterwall, Worn Corrugated Iron, Shanghai Bund (HDRI) | `assets/`, `assets/opt/` | [Poly Haven](https://polyhaven.com) (Jan Martens, Charlotte Baglioni, Amal Kumar, Dimitrios Savva, Jenelle van Heerden, Greg Zaal) | CC0 1.0 |
| 툭툭 엔진음, 방콕 차이나타운 도로 소리 | `assets/snd/tuk_*.mp3`, `traffic.mp3` | kyles, Freesound 177752·177739 | CC0 1.0 |
| 방콕 차이나타운 시장 소리 | `assets/snd/market.mp3` | onkelhoste, Freesound 457367 | CC0 1.0 |
| 웍 볶는 소리 | `assets/snd/wok.mp3` | soundofsong, Freesound 679946 | CC0 1.0 |
| 경적 | `assets/snd/horn.mp3` | 13FPanska_Mikova_Adela, Freesound 378351 | CC0 1.0 |
| [three.js 0.170.0](https://threejs.org) | CDN | three.js authors | MIT |

- 툭툭·오토바이·노점·건물 외관·간판은 코드로 생성. 상호와 번호판은 모두 가상
- 건물 외관, 층수 미기재 건물의 높이, 노점 위치는 임의 생성. 실제 가게와 무관
