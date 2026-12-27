# 일본 철도 재구축 2.0 중간 검증

기준 main 667a326a. 카탈로그에 노출된 선택지를 유지한 상태에서 비교했다. 정식 배포 판정은 보류한다.

| 항목 | 수정 전 | 수정 후 |
|---|---:|---:|
| 일본 경량 인덱스 노선 / 운영사 | 608 / 160 | 608 / 160 |
| 상세 데이터 고유 역 ID / 노선상 방문 | 8855 / 10725 | 8864 / 10733 |
| 원본 서비스 / 전국 카탈로그 행 / 고유 패턴 ID | 16 / 2571 / 1186 | 16 / 2571 / 1186 |
| 생성 열차 포함 런타임 카드 / 방향 포함 선택지 | 613 / 6490 | 613 / 6490 |
| 완주 / 실패 | 5446 / 1044 | 6139 / 351 |
| 완주율 | 83.91% | 94.59% |
| 잘못된 직통 노선 참조 / 연속 중복 ID | 9 / 2 | 0 / 0 |
| 선택지와 실제 기종점 표기 불일치 | 2 | 0 |
| 편집표 불일치 역명 / 노선명 / RGB | 3 / 15 / 15 | 0 / 0 / 0 |
| 선형 미완성 / 위치·순서 경고 | 16 / 15 | 4 / 1 |
| 선형 정점 / 3km 초과 간격을 포함한 노선 | 228541 / 4 | 237675 / 4 |
| 반복 방문 탐지 (순환 포함) | 21 | 19 |
| 일본 청크 HTTP 요청 / 전체 상세 로딩 ms | 479 / 23388 | 17 / 2763 |
| 로딩 직후 JS 힙 바이트 | 221649569 | 178357439 |

한 PC에서 동일 로컬 서버, Chrome headless 1366×900, 동시 로딩 8개, 외부 요청 차단으로 각각 1회 측정. 힙은 단일 시점 표본이다. 프레임 시간, 누수, 실제 입력 지연, 실서비스 네트워크 성능은 미측정이다. 고유 역 ID는 실물 역사의 개수와 다를 수 있다.

## 데이터 흐름과 변경 근거

- data/shared-stations와 data/lines의 역 ID, 방문 순서, 구간 geometry를 build-line-workspaces.js가 결합한다. build-japan-lazy-catalog.cjs가 편집표와 노선별 이름을 적용해 상세 파일, 인덱스, 이웃 목록을 만든다. 새 역 9회 정차 중 신오무라는 기존 ID를 재사용했고 도야마 중복 정류장 교정으로 ID 1개를 추가했다. 노선별 일본어 이름 패치 15건과 편집표 동기화 건수는 별도 집계다. 운영사 공식 RGB 전수 대조는 남았다.
- data-loader.js는 버전이 붙은 일본 전용 청크만 최대 6개까지 공유한다. 요청 실패 시 재시도하고 변경 가능한 노선 객체는 복제한다. app.js에서 이름 별칭을 캐시하고 순차 대조한다. 반복된 동일 정차만 정리한다. 역명 또는 정차·통과 구분이 다른 경우 보존한다.
- nationwide-service-catalog → app.js 선택지 → service-route-resolver → Game. 직통 경계 512개에 ID를 부여했다. 긴테쓰 후세·오사카우에혼마치, JR 다카오·아라오에서 여객계통을 선로별로 나눈다. 신주쿠의 역 ID 대응은 도에이에서 게이오 신선으로 이어지는 계통에 한정한다. 실제 양방향 시간표의 존재는 자동 완주로 입증할 수 없다.
- 환승 그룹 41→47개. 마이바라·센다이(川内)·하마노마치아케이드·센다이(仙台)·이케부쿠로 및 오테마치↔도쿄 도보 연결. 오사카·나고야·아와지초 일대 이동 유형도 명시했다. free-drive.js는 역명판을 해당 노선 기준으로 보여 주며 도보 연결과 같은 역을 구별한다. 거리만으로 이웃을 추가하지 않는다. 모든 환승의 운임·개찰 조건과 운영사 간 조합은 미검증이다.
- N02 철도 구간 233건을 포함해 geometry.json 35개를 수정했다. 역 추가에 따른 분할도 포함한다. 선로명과 기존 정차 위치로 경로를 제한하고 틈이 있으면 반영하지 않는다. 도로 스냅은 사용하지 않는다. 도야마 C14·C15 교정과 별개로 방향별 C09는 추가 확인 대상이다.
- build-app-bundle.js에서 주석의 import 이후 선언까지 사라질 수 있던 번들 처리를 수정했다. 전체 순환 참조, 미사용 코드, 커스텀 경로·역명판의 모든 조합은 아직 검토 중이다.

## 재현 및 차단 기준

1. node tools/build-line-workspaces.js → node tools/build-japan-lazy-catalog.cjs → node tools/build-app-bundle.js
2. Ubuntu Chrome 환경에서 bash tools/check-jp-ci.sh 실행. PR과 Pages가 같은 검사를 실행한다. 로컬은 SUBTYPE_PLAYWRIGHT와 SUBTYPE_BROWSER를 지정하고 audit-jp-network.cjs, audit-jp-engine.cjs에 각각 결과 경로를 전달한다.
3. node tools/check-jp-engine.cjs network.json run.json 실행. known.json에는 전체 선택지 키와 실패 원문이 있다. 누락, 신규 실패, 실패 사유 변경, 새 정적 경고, 빈 노선, 기종점 불일치는 차단한다. --record는 검토한 결과를 갱신할 때만 쓴다. 통과 후 기준도 함께 줄여야 재발을 막을 수 있다.
4. 엔진 검사는 Game.start부터 정답·진행·종료 무결성까지 실행하며 지도, 연출, 대기, 소리, 저장은 생략한다. 별도 test-japan-name-browser.cjs에서 실제 UI 합성 IME 8회와 자유 주행 1회 통과. 화면 밝기별 전수 확인은 남았다.
5. 일본·자유 주행·커스텀·한국·태국·영국·프랑스 등 27개 스크립트 중 프랑스 출력 폴더 준비 후 재실행 포함 26개 통과. 한국 버스 라틴 문자 테스트는 선택기 소스 문자열 검사에서 실패했고 기존 main은 더 앞선 번들 검사에서 실패했다. 별도로 대만 중국어 카드와 홍콩 선택기·네트워크 검사도 main에서 실패를 재현했다. 전체 회귀 통과로 간주할 수 없다. 로컬 부분 체크아웃에서 stage-pages.cjs 통과.

## 잔여 과제와 출처

351건 중 정차 순서 불일치 73건, 오사카 경유 46건, 연결 노선 누락 30건, 구간 자료 부족 24건 등. 오류를 숨기기 위한 역 생략이나 대체 선로 생성은 하지 않았다. line-hanshin-kobe-kosoku, line-11106, line-11113, line-99708의 선형과 히로시마 line-99714 결합이 남아 있다. 폐지 구간과 현행 운행을 분리해 확인해야 한다. 3km 이상 간격 4개 노선 및 반복 방문 19건은 경고다.

- [국토교통성 N02](https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N02-2025.html) 2025-12-31 기준. 역·선로 위치 비교용. 역 추가와 선형 보정 재현은 tools/jp-n02-calls.py 및 tools/jp-n02-tracks.py에 N02-25_GML.zip을 전달한다. --write는 변경을 적용한다.
- [도야마](https://www.chitetsu.co.jp/wp-content/uploads/2026/02/2398199bf8bd2d69b65457b87e4cc62d.pdf), [긴테쓰](https://www.kintetsu.co.jp/railway/rosen/stop.pdf), [도에이](https://www.kotsu.metro.tokyo.jp/toei-guide/guide2026.pdf), [히로시마 개편](https://www.hiroden.co.jp/topics/2025/pdf/0708_tramdia/tramdia1.pdf). 실제 열차 안내는 운영사 자료 우선.
- [오사카](https://subway.osakametro.co.jp/station_guide/M/m16/map.php), [오테마치](https://www.tokyometro.jp/station/otemachi/index.html) 및 data/japan-named-transfer-groups.json의 그룹별 근거. 개별 출입구와 도보 소요 시간은 미검증이다.
- [OSM 히로시마](https://www.openstreetmap.org/relation/1390148), [고베](https://www.openstreetmap.org/relation/11974981) © OpenStreetMap contributors, ODbL. 대조용으로 사용했다. 전국 터널·고가·공유 선로, 신칸센 전용선과 역번호, 한글 표기 및 공동운영사 전수 확인은 남았다.

## N02 전수 공간 대조

python tools/audit-jp-n02.py N02-25_GML.zip reports/jp-rebuild/n02-screen.json

608개 노선의 10,733회 역 방문 중 10,560회는 300m 이내에 NFKC 정규화한 동일 일본어 이름의 N02 역 선분이 있었다. 105개 노선의 173회는 이름·위치·기준일을 검토해야 한다. 이 목록은 자동 수정에 사용하지 않는다. 기존 선형 정점 237,675개 모두 150m 이내에 N02 철도 선분이 있었다. 인접 선로도 이 검사에 통과할 수 있다. 정점 사이의 경로, 동일한 운행 선로 여부, 고도와 미완성 선형을 보증하지 않는다.

추가 회귀 검사에서 일본 청크 캐시 2건과 홍콩·마카오 선택 화면 1440px, 390px 모두 통과했다. 대만 test-taiwan.cjs는 13개 중 12개 통과했고 중국어 표기 선택기 검사 1개가 실패했다.

최소 한 선택지가 완주 가능한 카드는 600개에서 612개로 늘었다. 613개 중 line-11106은 전 옵션이 실패했다. [JR 홋카이도](https://www.jrhokkaido.co.jp/CM/Info/press/pdf/20250704_KO_Senkubetsu.pdf)에 따르면 후라노–신토쿠 철도 영업이 2024년 4월에 폐지되어 현행 구간과 과거 경로를 구별해야 한다. 별도 대만 브라우저 검사는 22회 실행 후 홍콩 전환 클릭에서 시간 초과했다.
