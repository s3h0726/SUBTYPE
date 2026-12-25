# SUBTYPE 등록 구조 조사

기준 [b7d4c923](https://github.com/s3h0726/SUBTYPE/tree/b7d4c92325d50a6cd4d8278d6ac20fdeeec589a8) · v0.21.25

## 이력에서 확인된 의존성

|검토 기록|변경 및 의미|
|---|---|
|[PR 144](https://github.com/s3h0726/SUBTYPE/pull/144)|459개 변경. 생성기와 데이터 파일을 추가했으나 기존 로더·목록 등록은 없었다.|
|[PR 145](https://github.com/s3h0726/SUBTYPE/pull/145)|10개 파일. index.html, js/app.js 및 app.bundle.js, chuncheon-game-index.js, country-catalog-summary.js, data-loader.js, korean-service-resolver.js, 빌더 두 개와 회귀 검사. 검색과 게임 방향 연결을 보완했다.|
|[PR 146](https://github.com/s3h0726/SUBTYPE/pull/146)|운영 구역에 따른 운영사 매핑, 별도 목록 재생성, HTML 버전과 테스트 변경. 운영사 미확인 2개가 남는다.|
|[편집표](https://github.com/s3h0726/SUBTYPE/commit/14eae6c5) · [공용 CSV 정리](https://github.com/s3h0726/SUBTYPE/commit/03e53692) · [실제 적용](https://github.com/s3h0726/SUBTYPE/commit/79f38120)|한국 전용 목록에서 춘천을 읽고 공용 국가 CSV와 분리한다. 편집 결과는 data/editor-overrides.json에 반영된다.|
|[경기 추가](https://github.com/s3h0726/SUBTYPE/commit/9c0dab97) · [정리](https://github.com/s3h0726/SUBTYPE/commit/f1ebaf4c)|정식 원본 배치, 개별 payload, 공개 인덱스·정책, JS 색인·국가별 요약, HTML, 검증 보고서와 도구를 갱신했다. 모의 노선 76개는 이후 제외했다.|
|[PR 153](https://github.com/s3h0726/SUBTYPE/pull/153)|도로 스냅 변경은 js/route-renderer.js, app.bundle.js, index.html, tools/test-bus-road-snap.cjs에 반영됐다. 단순 등록은 렌더러 변경이 필요 없다.|
|[PR 55](https://github.com/s3h0726/SUBTYPE/pull/55)|프랑스 철도는 release-lines, station-names-ko, track-stop-corrections, OSM 원본과 geometry 타일, generated index 및 payload와 검증 보고서를 변경했다. 한국 배치와 별도다.|
|[PR 154](https://github.com/s3h0726/SUBTYPE/pull/154) · [155](https://github.com/s3h0726/SUBTYPE/pull/155)|기존 Route Manager의 bridge.cjs와 core/subtype_exporter.py에 공식 배치 변환과 격리 빌드 사례가 있다.|

춘천 19개 단위의 독립 추가 사례는 조사한 커밋·PR에서 특정하지 못했다. 확인한 별도 목록은 225개, 운행 방향 396개다. 춘천 1번은 kr-bus-chuncheon-250000100이다. 배치 계약과 달리 draftJourneys를 유지하며 실제 시간표가 검증됐다고 간주하지 않는다.

## 한국의 정식 등록 파일

|경로|역할|
|---|---|
|data/kr/canonical/*-batch.json|schemaVersion 2와 routes 원본. 신규 파일명은 빌더에서 충돌 가능성을 낮추기 위해 ID 해시로 결정한다.|
|data/kr/generated/routes/{id}.json|공식 encode가 만든 subtype-route-gzip-v1. base64 및 gzip을 풀면 route 객체다.|
|data/kr/generated/index.json|schemaVersion 3, kr-canonical-v1. lazySource, searchStations, serviceWindows, stationCount, serviceCount, operators, counts가 있다.|
|js/korea-index-data.js|브라우저가 우선 사용하는 window.TRT_KOREA_INDEX 미러. JSON만 수정하면 기존 JS가 우선한다.|
|reports/kr-rebuild/catalog-validation.json|배치, 수단별·분류별 수, 고유 정차지, 계통, 거부 내역.|
|data/kr/publication-policy.json|canonical 공개 정책 및 publicRouteCount.|
|js/country-catalog-summary.js|한국 정식 목록과 별도 목록을 포함한 노선 및 정차 수. 고유 정류장 수와 구분한다.|
|index.html|변경된 JS 두 파일의 쿼리 버전 갱신. 별도 서비스 워커 등록 변경은 발견하지 못했다.|

모든 파일은 달라진 경우만 내보낸다. 기본 증분 빌드는 선택 배치를 공식 도구로 컴파일하고 기존 목록과 병합한다. 기존 정류장 ID 대조는 원본 배치 전체가 필요하다. 전체 재빌드 옵션은 기존 공개 payload까지 공식 보호 로직으로 대조한다. 공식 컴파일러가 변경된 기존 공개 계통을 차단하므로 정보 수정과 새 계통 추가를 구별한다.

## 게임과 편집표

tools/lib/kr-canonical.cjs의 readBatches → assembleCanonicalRoutes → validateRoute, tools/lib/kr-airport-catalog.cjs의 airportFields, tools/lib/kr-payload.cjs의 encode와 tools/build-kr-canonical.cjs --publish가 처리한다. 정류장 전용 신규 파일이나 별도 검색 manifest는 필요하지 않다. stations 안의 id, ko, latitude, longitude, geometryIndex와 서비스의 stops, directedSegments의 fromStationId 및 toStationId를 대조한다. 역명만으로 환승 연결을 생성하지 않는다. 운영사는 operatorId와 operator.ko를 사용하고 공동 명칭은 operatorNamesKo에 둔다. 자산이 없는 신규 로고, 별도 심벌, 미확인 환승 경로는 생성하지 않는다.

js/data-loader.js의 loadTransportData('kr')는 TRT_KOREA_INDEX 또는 JSON을 읽고 TRT_CHUNCHEON_GAME 중 미등록 ID를 합친다. 서비스 기간, research 플래그와 koreanRouteBlockReason이 공개 여부에 영향을 준다. js/app.js의 searchable, filteredRoutes, krRouteCards, renderRoutes, chooseRoute가 검색과 노선 선택을 맡는다. hydrateRailLine이 lazySource를 읽고 압축 해제와 normalizeLine을 거친다. js/korean-service-resolver.js는 koreanVerifiedChoices와 resolveKoreanVerifiedChoice를 사용한다. 춘천은 chuncheonGameChoices와 resolveChuncheonGame을 사용한다. 일부 KTX 게임용 가상 역방향은 실제 시간표와 다르다.

js/route-integrity.js의 resolvePlayableRoute와 js/route-renderer.js의 renderGameMap이 정차 순서 및 지도 구간을 사용한다. js/game.js의 Game.start → TypingController.evaluate → correct → advance → finish 순으로 완주 시 방문·입력 ID를 비교한다. 브라우저가 실행하는 파일은 js/app.bundle.js다. 데이터 추가만으로 앱 번들 재생성은 필요하지 않다.

reports/korean-names/editor.html은 한국 JSON을 읽고 춘천과 운영사를 합친다. data/editor-overrides.json의 lines, stations, operators, services, busGroups는 별도 우선 적용 값이다. 공용 CSV에는 춘천 데이터를 덧붙이지 않는다. Pages는 .github/workflows/deploy-pages.yml과 tools/stage-pages.cjs를 사용한다. 원본 canonical 등은 배포에서 제외하고 공개 데이터와 한글명 보고서를 스테이징한다.

## 국가별 차이

tools/build-country-catalog-summary.cjs와 js/data-loader.js를 확인했다. JP는 js/japan-lite-index.js의 TRT_JAPAN_LITE_INDEX, KR·HK·TH·UK·FR은 data/{국가}/generated/index.json, MO·TW는 generated/network.json을 사용한다. 홍콩은 TRT_HONG_KONG_INDEX 우선 경로도 있다. 이 목록은 국가마다 원본 빌더까지 같다는 뜻이 아니다. 현재 쓰기 지원 범위는 한국 정식 계약이다.
