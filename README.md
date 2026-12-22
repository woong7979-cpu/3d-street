# 방콕 차이나타운

방콕 차이나타운 거리를 툭툭으로 다니는 브라우저 3D 화면. 하늘에서 내려와 야오와랏 중심부 약 250m를 달림. 도로와 건물 배치는 OpenStreetMap 실제 지도, 가게와 간판은 가상.

## 실행

```powershell
python -m http.server 8765
```

브라우저에서 `http://localhost:8765` 접속. 인터넷 연결 필요 (three.js를 CDN에서 불러옴).

## 조작

| 기기 | 방법 |
|---|---|
| PC | 방향키·WASD 운전, 마우스로 끌어 둘러보기, `C` 운전석, `Space` 경적, `M` 소리, `R` 처음 위치, `H` 안내 |
| 휴대폰 | 왼쪽 원을 앞·뒤·좌·우로 밀어 운전, 오른쪽 화살표(또는 화면 끌기)로 상하좌우 보기, 가운데 눈은 앞 보기. 화살표 위 작은 버튼은 운전석 시점·경적, 왼쪽 위 메뉴에 안내·소리·처음 위치 |
| 언어 | 불러오는 화면과 조작 안내에서 한국어·영어·태국어 선택. 고른 언어는 다음 방문에도 유지. 주소에 `?lang=en`처럼 붙여도 됨 |

## 주소 옵션

| 옵션 | 기능 |
|---|---|
| `?region=<id>` | `regions/<id>/`의 지역 열기. 없으면 `regions/index.json`의 기본 지역 (현재 `bangkok`) |
| `?q=phone`, `?q=normal`, `?q=high` | 화질 단계 지정. 없으면 기기에 맞춰 자동 선택 |
| `?intro=0` | 하늘에서 내려오는 시작 장면 생략 |

- 여러 개는 `&`로 연결. 예 `?region=bangkok&q=phone&intro=0`

## 다른 지역 만들기

`regions/<id>/` 폴더 하나를 더하면 됨. `src/` 코드는 고치지 않음.

- Claude Code로 만들 때: `지역교체_프롬프트_공유용.md`의 "지역 만들기" 블록을 붙여 넣고 첫 줄의 지역만 변경
- 직접 만들 때: 아래 명령 실행 후 `region.json` 작성. 항목 설명은 `regions/README.md`

```powershell
node tools/make_region.mjs streets 48.8655 2.3465
node tools/make_region.mjs make paris --lat 48.8655 --lon 2.3465 --street "Rue Montorgueil" --drive right
```

- 보기: `http://localhost:8765/?region=paris`
- 검사: `http://localhost:8765/tools/check_region.html?region=paris`

## 배포

- 정적 사이트. 빌드 없이 폴더 그대로 올리면 됨 (Vercel, GitHub Pages 등)
- Vercel에서는 `.vercelignore`로 `tools/`, `raw.json`, md 문서를 웹에서 제외. GitHub Pages에서는 모두 공개됨
- 다른 지역을 첫 화면으로: `node tools/make_region.mjs default <id>`
- `index.html`의 `og:url`, `og:image` 주소는 본인 주소로 변경
- 화면 오른쪽 아래 출처 표시와 `credits.html`은 라이선스 조건이므로 삭제하지 않음

## 문서

| 파일 | 내용 |
|---|---|
| `프롬프트_작성방법_공유용.md` | 준비물, 소스에 든 것, 막혔을 때 |
| `지역교체_프롬프트_공유용.md` | 다른 지역을 만드는 프롬프트 4종 |
| `regions/README.md` | 지역 자료의 항목과 만드는 순서 |
| `CREDITS.md`, `credits.html` | 자료 출처와 라이선스 |

## 이용 조건

- 직접 만든 코드와 문서(`index.html`, `src/`, `tools/`, `regions/*/region.json`, md 문서): MIT. `LICENSE`의 저작권 표시를 남기면 자유롭게 사용, 수정, 배포 가능
- 모델, 질감, 소리(`assets/`)와 지도 자료(`core.json`, `around.json`): MIT가 아님. `CREDITS.md`에 적힌 각각의 조건을 따름
