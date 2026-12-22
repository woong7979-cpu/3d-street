# 지역 바꾸기

한 지역 = `regions/<id>/` 폴더 하나. 엔진 코드(`src/`)는 고치지 않음.

| 파일 | 내용 | 만드는 방법 |
|---|---|---|
| `region.json` | 글자, 색, 차, 켜고 끌 요소 | 직접 작성 (없으면 도구가 최소한으로 만듦) |
| `core.json` | 달릴 거리와 둘레 건물 | 도구 |
| `around.json` | 하늘에서 본 먼 도시 | 도구 |
| `raw.json` | OpenStreetMap에서 받은 그대로의 원본. 배포하지 않음 | 도구 |

`index.json`의 `default`가 기본 지역. 다른 지역은 주소에 `?region=<id>`를 붙여 엶.

## 순서

프로젝트 폴더에서 실행. Node 18 이상만 있으면 됨.

```
node tools/make_region.mjs find "Rye, East Sussex"              # 1. 좌표와 통행 방향. 주소가 원한 도시인지 확인
node tools/make_region.mjs streets 50.9505 0.7335               # 2. 둘레 거리 후보
node tools/make_region.mjs make rye --lat 50.9505 --lon 0.7335 --street "High Street" --drive left   # 3. 자료 만들기
python -m http.server 8765 --bind 127.0.0.1                     # 4. 서버
```

5. `regions/<id>/region.json`에 그 지역의 글자와 색을 채움
6. `http://localhost:8765/tools/check_region.html?region=<id>` 에서 검사. "통과"가 나와야 함
7. 기본 지역으로 바꾸려면 `node tools/make_region.mjs default <id>` (`index.html`의 제목도 함께 바뀜)

- 처음에는 길이 120m(기본값)로 만들기. 최소 60m, 최대 400m
- 고르기 좋은 거리: 달릴 수 있는 길이 80m 이상, 붙은 건물 15채 이상, 벽 사이 폭 9~25m
- 지도 서버가 붐비면 `streets`와 `make`가 5분 남짓 걸림. 스스로 다시 시도하니 끝날 때까지 두고, 같은 명령을 겹쳐 실행하지 않음
- `streets`의 통행: 일방·양방은 지도의 도로 정보, 보행자는 차 없는 거리 (다른 차 없이 내 차만 달림)
- `make`가 마지막에 이 폴더의 서버 주소를 알려 줌. 8765 포트를 다른 폴더가 쓰고 있으면 8766부터 빈 포트를 권함
- 받은 지도는 `tools/.cache/`에 남아 같은 곳(150m 안)을 다시 만들 때 또 받지 않음. 새로 받으려면 `--fresh`
- 방콕 `core.json`은 손으로 고른 구간이라 도구로 다시 만들지 않음

## region.json

모든 항목은 생략할 수 있음. 생략하면 특정 나라의 글자가 아닌 영어 간판과 무난한 색을 씀. 기본값 전체는 `src/region.js`의 `BASE`, 다 채운 예는 `bangkok/region.json`.

상호, 번호판, 전화번호는 모두 가상으로 지을 것. 실제 가게 이름을 쓰지 않음.

### 최소 예

```json
{
  "title": "라이 밤 산책",
  "subtitle": "영국 라이 하이 스트리트의 저녁",
  "languages": ["ko", "en"],
  "i18n": { "en": { "title": "Rye Evening Walk", "subtitle": "An evening on the High Street in Rye" } },
  "place": { "lat": 50.9505, "lon": 0.7335, "street": "High Street", "length": 120 },
  "drive": "left"
}
```

### 장소와 길

| 항목 | 뜻 | 기본값 |
|---|---|---|
| `title`, `subtitle` | 첫 화면 제목과 설명 | 거리 산책 |
| `source` | 화면 아래 출처 줄의 지역 이름 | `title` |
| `languages` | 화면에서 고를 수 있는 언어. 태국 지역은 `["ko","en","th"]`, 그 밖의 지역은 `["ko","en"]` | `["ko","en"]` |
| `i18n.en`, `i18n.th` | 그 언어의 `title`, `subtitle`, `source`. 비우면 한국어가 나옴 | 없음 |
| `place.lat`, `place.lon` | 찾을 중심 좌표 (도구가 씀) | 필수 |
| `place.street` | 큰길 이름. 비우면 가까운 거리 가운데 고름 | 자동 |
| `place.length` | 큰길 길이(m) | 120 |
| `place.sides` | 들어갈 수 있는 옆길 수 0~4 | 2 |
| `drive` | `left` 좌측통행, `right` 우측통행 | right |
| `mainStreet` | 큰길 이름 정규식. 도구로 만든 지역은 필요 없음 | 없음 |
| `ends` | 길 끝 시설 `[출발하는 끝, 반대쪽 끝, 옆길 1, 옆길 2]` | 방벽, 아치, 방벽 |
| `view.intro`, `view.map` | 시작 장면과 작은 지도의 가운데 `[x, z]` | 자동 |

길 끝 시설: `barrier` 방벽, `market` 천막과 방벽, `arch` 철제 간판 아치, `gate` 붉은 기둥과 기와지붕의 문루(중화풍), `bus` 세워 둔 버스(폭 10m 넘는 길에만).

### 켜고 끄기 `features`

| 항목 | 뜻 | 기본값 |
|---|---|---|
| `lanterns` | 길 위에 건 붉은 등 | false |
| `temples` | 지도의 사원 건물을 태국·중국식 지붕으로 | false |
| `wires` | 전봇대 전선. `tangled` 뒤엉킴, `tidy` 몇 줄, `none` 가로등만 | none |
| `tuktuk` | 거리의 툭툭 | false |
| `motorbikes` | 달리는 오토바이와 세워 둔 오토바이 | false |
| `folk` | 태국·중국 거리의 소품: 바닥의 붉은 사당, 문 위에 매단 소시지·등 모양 | false |
| `stalls` | 노점 | false |
| `traffic` | 달리는 차. 보행자 거리와 폭 6m 미만 길은 켜도 나오지 않음 | true |
| `bus` | `bus` 끝의 버스 모델 | true |
| `outskirts` | 지도 바깥을 채우는 먼 건물 | true |

### 글자

| 항목 | 뜻 |
|---|---|
| `fonts.main` | 간판의 주 글꼴. CSS 글꼴 목록. 현지 글자가 있는 글꼴을 먼저 적음 |
| `fonts.sub`, `brush`, `gate`, `menu`, `plate` | 보조 글자, 붓글씨, 문루 현판(비우면 `brush`), 노점 차림표, 번호판 |
| `signs.names` | 가게 종류별 상호 `["이름", "보조 글자"]`의 목록 |
| `signs.short` | 세로 간판에 쌓아 쓰는 짧은 낱말. 6자 안팎 |
| `signs.h`, `signs.v` | 가로 50칸, 세로 40칸을 직접 정할 때만 (방콕이 씀). 보통은 `names`, `short`로 충분 |
| `signs.density` | 튀어나온 간판의 양. 1 = 방콕 | 
| `signs.mega` | 건물 높이의 대형 간판 |
| `signs.shapes` | 쓸 그림 간판 번호: 0 둥근 찻집, 1 국그릇, 2 물고기, 3 화살표, 4 약방, 5 호리병, 6 닭, 7 길상 문자, 8 24시간, 9 음료컵 |
| `signs.marks` | 둥근 간판의 글자 `cup`, `herb`, `luck`, `hours: [위, 아래]` |
| `signs.phone` | 전화번호 꼴. `{a}` 세 자리, `{b}` 두 자리가 들어감. 진짜 번호가 되지 않게 `xx`를 둠 |
| `texts` | 가게 안과 벽: `labels` 병 이름 8개, `labelMarks` 병의 한 글자들, `menuTitle`, `menu` 10개, `menuPrice` [가장 싼 값, 간격, 폭] (i번째 값 = 가장 싼 값 + (i × 간격) % 폭. 원화 예 `[5000, 1500, 7000]`), `plaque` 액자, `calendar`, `luck`, `travel`, `sale` 2개, `rent` 2개, `cartons` 상자 6개, `cartonNotes` 4개 |
| `gate` | 문루와 아치의 `title`, `sub`, `colors` [바탕, 테두리, 글자] |
| `closed` | 통제 안내판 두 줄 |

`names`나 `short`를 적으면 기본 영어 이름은 쓰지 않음. 빠진 종류의 간판은 적어 둔 이름들로 채움. 언어가 섞이지 않게 `texts`, `stalls`, `gate`, `closed`도 같은 언어로 채울 것.

가게 종류: `jewelry` 금은방, `herbal` 약재, `grill` 구이, `closed` 셔터 닫힘, `storage` 창고, `fruit` 과일, `store` 잡화, `hotel` 여관, `noodle` 국수·식당, `tea` 찻집·카페, `dried` 건어물·식료품, `bakery` 빵, `pharmacy` 약국, `fabric` 옷감, `hardware` 철물, `incense` 향·문구, `watch` 시계·안경, `lantern` 등, `dessert` 후식.

`shops`에 적은 종류만 1층 가게로 나옴. `jewelry`, `herbal`, `grill`, `dried`, `incense`, `lantern`은 안쪽 그림이 중화풍이라 기본으로 빠져 있음.

### 노점 `stalls` (`features.stalls`가 true일 때)

- `kinds`: 쓸 종류. 여기 없는 종류는 `menu`를 채우지 않아도 됨. `noodle` `grill` `seafood` `fruit` `juice` `nuts` `wok` `roast` `dimsum` `fritter`
- `menu.<종류>`: `food` 큰 글자, `sub` 보조 글자, `names` 상호 3개, `items` `[이름, 보조, 값]` 5개까지, `colors` [바탕, 글자]
- `price`: 값의 꼴. 예 `"{p}.-"`, `"£{p}"`
- `bottles`: 음료병 이름 4쌍, `bag`: 군밤 봉투 글자 2개

### 차

| 항목 | 뜻 |
|---|---|
| `vehicle.type` | 내 차. `tuktuk`, `taxi`, `car` (기본 taxi) |
| `vehicle.colors` | [차체, 지붕]. 하나만 적으면 한 색 |
| `vehicle.text` | 툭툭 뒤판의 두 줄 |
| `taxi` | 거리의 택시: `on`, `colors` 목록, `sign` 지붕등, `strip` 앞유리 띠, `free` 빈차 표시, `tuk` 다른 툭툭 뒤판 |
| `cars` | 승용차 색 목록 |
| `plates.list` | `[글자, 종류]` 8개까지. 종류 0 승용차, 1 택시, 2 화물차. 글자 모양은 그 나라처럼 자연스럽게, 숫자는 발급되지 않는 `0000` 꼴로. 한국 예 `12가 0000`, 택시 `34바 0000` |
| `plates.city`, `plates.colors` | 번호판 아랫줄, 종류별 바탕색 |
| `plates.tuk`, `plates.moto` | 툭툭·오토바이 번호 3개씩 |

다니는 방식: 양방통행 길과 폭 10m 미만 일방통행 길은 차들이 양쪽 차로로 오가며 길 끝에서 돌아 나옴. 폭 10m 이상 일방통행 길은 한 방향으로 밀리고, 내 차로 한 줄이 비어 있음.

### 색, 건물, 소리

| 항목 | 뜻 |
|---|---|
| `colors.walls`, `wallsBack`, `tiles` | 앞쪽 벽, 뒤쪽 벽, 타일 벽의 색 목록 |
| `colors.neon` | `[색, 밝기]` 목록. 밝기 2 안팎 |
| `colors.awnings` | 차양 색 |
| `colors.roofs` | 경사 지붕의 색 목록 (`buildings.roof`가 `pitched`일 때) |
| `colors.kerb` | 큰길 연석의 두 색. 같으면 줄무늬 없음 |
| `colors.signs` | 간판 `[바탕, 글자, 보조, 방식]`. 방식 0 조명함, 1 네온, 2 돌출 글자, 3 전구 테두리 |
| `colors.letters` | 바탕 없는 글자 간판의 색 쌍 |
| `buildings.levels` | 지도에 층수가 없는 건물의 층수 `[최소, 최대]` |
| `buildings.styles` | 큰길 건물의 위층 모양 목록. `arcade` 아치 창과 회랑, `fins` 세로 날개, `shophouse` 창 여러 개의 상가, `glass` 유리, `hotel` 여관, `louver` 나무 미늘창, `deco` 둥근 모서리 장식, `shutter` 덧문, `grid` 격자 창. `arcade`·`louver`·`shutter`는 동남아 옛 상가 느낌이라 기본으로 빠져 있음 |
| `buildings.roof` | `flat` 평지붕, `pitched` 낮은 건물(위층 4개 미만)에 기와 경사 지붕 |
| `buildings.aircon` | 벽 실외기의 양 0~1. 1 = 방콕, 기본 0.4 |
| `sound` | `engine` `tuk`·`car`·`off`, `traffic`, `market`, `wok`, `honks` |

색은 `#rrggbb` 여섯 자리로 적음.

## 검사가 보는 것

| 결과 문구 | 뜻과 고칠 곳 |
|---|---|
| 큰길을 왕복하지 못함, 옆길에서 막힘 | 차 없이 달려도 막힘. 다른 거리나 길이로 다시 만들기 |
| 다른 차에 막혀 큰길을 왕복하지 못함 | 차가 있을 때 막힘. 더 넓은 길을 고르거나 `features.traffic`을 끄기 |
| 기본 영어 글자가 남음 | 현지 언어로 채우지 않은 항목이 있음. `english` 목록의 낱말을 보고 `texts`, `closed`, `gate`, `taxi`, `signs`, `stalls`를 채우기 |
| 콘솔 오류, 장면이 열리지 않음 | `region.json`의 쉼표·따옴표부터 확인 |

주소 끝에 `&q=phone`을 붙이면 휴대폰 화질로 검사.

## 지도 자료와 가상 자료

- 도로와 건물 윤곽: OpenStreetMap (ODbL 1.0). 화면의 출처 표시를 지우지 않음
- 지도에 건물이 없는 길가 빈 자리는 도구가 가상 건물이나 가림막으로 채움 (`core:infill`). 공원, 물, 광장, 주차장은 비워 둠
- 상호, 색, 가게 종류, 층수(지도에 없을 때)는 실제와 다름
