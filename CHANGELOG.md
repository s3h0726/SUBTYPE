# SUBTYPE 변경 이력

## [v0.24.8] — 2027-01-01

- data: apply unified Korean name editor changes to game
## [v0.24.7] — 2026-12-31

- Merge pull request #184 from s3h0726/feat/kr-bus-recheck 국내 버스 192개 노선·478계통 추가 및 홍콩 회귀 검사 갱신
## [Unreleased]

- 국내 버스 카드 192개와 운행계통 478개를 추가하고 미연결 ID별 근거와 보류 사유를 기록했다.
- 홍콩 노선 선택 정렬과 완주 검증 환경을 최신 게임에 맞췄다.

## [v0.24.6] — 2026-12-31

- Keep Japanese validation harness compatible with regional filters * Load geographic selector helper in legacy Japanese VM tests * Include existing transport grouping in isolated RG

## [v0.24.5] — 2026-12-31

- Fix editor dual-color refresh and shape-aware validation * fix: refresh editor RGB and shapes in open setup without disturbing active journey * test: preserve Sunrise RGB assertion
## [v0.24.4] — 2026-12-31

- Add selectable dual-RGB track shapes * feat: selectable two-colour track shapes with equal thirds and five stripes * fix: isolate line shape edits from stale fields and align dashe
## [v0.24.3] — 2026-12-31

- Correct JR long-distance section boundaries and preserve through services * Correct JR San-in, Hokuriku and Nemuro physical section boundaries * Align reviewed timetable, operator 
## [v0.24.2] — 2026-12-29

- Render double RGB as a two-tone nameplate (#174) * fix: render dual RGB as primary lettering on secondary background * fix: preserve user-entered RGB1 background and RGB2 lettering
## [v0.24.1] — 2026-12-29

- data: apply unified Korean name editor changes to game
## [v0.24.0] — 2026-12-29

- Merge pull request #173 from s3h0726/feat/dual-route-service-rgb-20261229 feat: optional two-color RGB for routes and operating services
## [v0.23.3] — 2026-12-29

- Merge pull request #171 from s3h0726/fix/kr-bus-remaining-ci 병합 후 CI 복구 및 홍콩 107계통 완주 검증
## 미출시 — 일본 철도 재구축 2.0 진행 중

- [일본 철도 RGB 감사표](reports/jp-rebuild/rgb-20261228.md)를 반영해 JR 노선 179개와 운행계통 2,666개의 표시색을 수정하고 편집표와 게임의 색상 대조를 자동화했다.

- 고노토리 1~28호 정차 차이, 하피라인·우쓰노미야 LRT 독립 카드, 도야마 노면전차 방향별 정차와 우쓰노미야 도보 환승을 반영했다. [검증 범위와 이전 내역](reports/jp-rebuild/service-followup.md)

- feat(editor): JR 전국 카탈로그 2,571개 패턴과 도쿄권 패턴·여정, 직통·열차별 분기, N'EX·주요 특급까지 일본 운행계통 편집표에 통합
- feat(editor): 모든 등록 운행계통의 한글명·RGB 개별 수정, 일괄 RGB 변경 및 GitHub 저장 지원
- feat(rail): 카탈로그·여정·직통·열차별 운행계통 RGB와 이름 재정의를 실제 게임 선택·노선 표시까지 연결

- 일본 직통 경계 ID, 운행계통과 실제 선로의 연결, 역별 명칭 및 도보 환승을 수정했습니다.
- N02 기반 선형 보정과 9개 정차 지점을 반영했습니다. 기존 선택지 6,490개 모두 자동 완주했습니다.
- 나리타선 본선·공항·아비코 지선을 분리하고 한큐·긴테쓰·JR 직통 연결선을 반영했습니다.
- 역명 입력 중 지도 마커와 화면 요소를 반복해서 갱신하는 작업을 줄였습니다.
- 청크 요청 캐시와 [자동 검증](reports/jp-rebuild/README.md)을 추가했습니다.

버전 형식: `vMAJOR.MINOR.PATCH` (표준 3자리; 이전 4자리 기록은 보존)

## [v0.23.2] — 2026-12-26

- perf(map): remove local and OSRM bus snapping and render source geometry directly

## [v0.23.1] — 2026-12-26

- Merge #160: 서울 TOPIS 100·2312A/B·간선급행 4개·반딧불이01 반영 서울 TOPIS 8개 노선 추가 및 100번 종점 처리 수정

## [v0.23.0] — 2026-12-26

- Merge pull request #159 from s3h0726/feat/seoul-bus-updates data(kr): 서울 TOPIS 버스 9개 노선 반영 (360·1140·9401계열·9711·N26/N51/N62·서울03출근)

## [v0.22.0] — 2026-12-25

- Merge pull request #158 from s3h0726/feat/busan-queue-recovery data(kr): 부산 BIMS 대기 노선 87개 복구 (2000번 간격 예외·PR #157 중복 포함)

## [v0.21.26] — 2026-12-25

- Revert "Add files via upload" This reverts commit 7d4d8349b942064c185e236424ba39873c72fd08.

## [v0.21.25] — 2026-12-24

- Add files via upload

## [v0.21.24] — 2026-12-24

- Check every editor script and identify the bulk RGB script separately

## [v0.21.23] — 2026-12-24

- Remove all 76 simulated Ddokbus courses and preserve four Gyeonggi loop routes

## [v0.21.22] — 2026-12-24

- Add Windows Route Manager for user-driven bulk bus imports (#154)

## [v0.21.21] — 2026-12-23

- Add four Gyeonggi loop routes and 76 simulated Ddokbus courses to the Korean bus catalog

## [v0.21.20] — 2026-12-23

- Increase default road bus strokes in typing and network maps

## [v0.21.19] — 2026-12-23

- Enable bus road snapping by default and remember opt-outs

## [v0.21.18] — 2026-12-23

- Merge pull request #153 from s3h0726/bus-road-snap-all-routes 전국 버스 타이핑 지도에 도로 스냅과 원본 비교 추가

## [v0.21.17] — 2026-12-23

- data: apply unified Korean name editor changes to game

## [v0.21.16] — 2026-12-23

- data: apply unified Korean name editor changes to game

## [v0.21.15] — 2026-12-21

- Merge pull request #152 from s3h0726/fix/suseo-gyeongbu-runtime 수서평택 및 경부고속선 지도 보정과 실행 파일 갱신

## [v0.21.14] — 2026-12-21

- Merge pull request #151 from s3h0726/fix/ktx-daejeon-osm-default 대전 이남 KTX 경부고속선 기본 적용과 선택 지도 보정

## [v0.21.13] — 2026-12-21

- Merge pull request #150 from s3h0726/fix/bus-editor-colors-layout 버스 분류 글자 잘림 수정 및 기본·사용자 분류 RGB 편집과 삭제·복원

## [v0.21.12] — 2026-12-21

- Merge pull request #149 from s3h0726/feat/kr-editor-bus-groups 한글명 편집표에서 버스 분류 생성 및 노선 일괄 배정

## [v0.21.11] — 2026-12-21

- data: apply unified Korean name editor changes to game

## [v0.21.10] — 2026-12-21

- Merge pull request #147 from s3h0726/fix/kr-regional-bus-types 전국 17개 시도 버스 유형 선택 및 시내버스 세부 필터 적용

## [v0.21.9] — 2026-12-21

- data: apply unified Korean name editor changes to game

## [v0.21.8] — 2026-12-21

- v0.8. Fix bulk RGB editor test script extraction

## [v0.21.7] — 2026-12-21

- v0.8. Re-run Korea-only Chuncheon editor regression

## [v0.21.6] — 2026-12-21

- v0.8. Add Chuncheon Korea-only editor regression test

## [v0.21.5] — 2026-12-21

- Merge pull request #146 from s3h0726/fix/chuncheon-operators 춘천 시내·마을버스 운영사 및 필터 연결

## [v0.21.4] — 2026-12-21

- Merge pull request #145 from s3h0726/fix/chuncheon-game-225 춘천 버스 225개 노선 검색 및 396개 방향 게임 운행 연결

## [v0.21.3] — 2026-12-21

- Merge pull request #144 from s3h0726/chuncheon-bus-update-safe data(kr): add 225 Chuncheon bus routes without deleting existing files

## [v0.21.2] — 2026-12-20

- fix(ui): move geographic map to operating setup and restore dense catalogue

## [v0.21.1] — 2026-12-20

- fix(ui): show only the selected route on route picker map

## [v0.21.0] — 2026-12-18

- 지도·국가 디렉터리와 노선 상세, 운행 설정, HUD 및 커스텀 노선 제작 화면의 탐색 구조를 재설계.
- 라이트·다크 시맨틱 색상 토큰, 포커스, 정차 패턴, 노선 리스트·카드 밀도 및 몰입 모드 추가.
- 자유주행 경로 계획, 최단거리·최소환승 탐색, 지도 정차역 선택 및 목적지 변경 안내.
- 원본 철도 데이터와 기존 사용자 저장 형식을 유지하며 국가별 등록 노선·정차역 집계를 생성.
- 실제 화면의 지정 해상도 및 테마 회귀 검사, 경로 탐색과 지도 viewport 단위 검사 추가.
- 미사용 노선 카드 스타일 3개를 제거하고 현재 통합 스타일을 사용하는 검증으로 갱신.

## [v0.20.9] — 2026-12-18

- data: apply unified Korean name editor changes to game

## [v0.20.8] — 2026-12-18

- data: apply unified Korean name editor changes to game

## [v0.20.7] — 2026-12-18

- v0.20.6: test map play action viewport layout

## [v0.20.6] — 2026-12-18

- v0.20.6: cover partial shared track overlap in map tests

## [v0.20.5] — 2026-12-17

- Merge pull request #140 from s3h0726/feat/map-first-route-selection-20261217 Map-first route selection and UI redesign

## [v0.20.4] — 2026-12-17

- Merge pull request #139 from s3h0726/docs/france-december-production Record France December production verification and remaining coverage

## [v0.20.3] — 2026-12-17

- Merge pull request #138 from s3h0726/fix/pages-edited-route-names Honor edited route names in the Pages station-boundary guard

## [v0.20.2] — 2026-12-17

- Merge pull request #137 from s3h0726/fix/france-pages-runtime-reference Fix Pages deployment for the lazy railway runtime

## [v0.20.1] — 2026-12-17

- 앱 및 자동 릴리스 버전을 표준 세 자리로 복원. 일반 변경은 PATCH를 증가시킵니다.

## [v0.20.0.17] — 2026-12-17

- Rebuild SUBTYPE platform interface and route-card design * Build unified platform visual system and compact route cards * Switch all game screens to platform design; retire three o

## [v0.20.0.16] — 2026-12-17

- Fix Japanese service name mistranslations and three blocked operating patterns (#132) * Fix Japanese named services and remove officially closed Sangu Line stop * Keep Setoshi stat

## [v0.20.0.15] — 2026-12-17

- fix(jp): synchronize nationwide transfer rules and regression fixtures

## [v0.20.0.14] — 2026-12-17

- Merge pull request #131 from s3h0726/fix/jp-route-local-custom-search-20261217 Keep distinct Japanese interchange names in custom route search

## [v0.20.0.13] — 2026-12-17

- fix(jp): isolate route station labels from shared interchange names

## [v0.20.0.12] — 2026-12-04

- data: apply unified Korean name editor changes to game

## [v0.20.0.11] — 2026-11-30

- v0.8 test(jp): cover eight more verified interchanges

## [v0.20.0.10] — 2026-11-30

- data: apply unified Korean name editor changes to game

## [v0.20.0.9] — 2026-11-30

- v0.20.0: verify and deploy independent Kagoshima Main Line cards

## [v0.20.0.8] — 2026-11-30

- v0.20.0: prune obsolete duplicate line-name targets

## [v0.20.0.7] — 2026-11-30

- v0.20.0: split Kagoshima Main Line at Arao Split the Hakata–Yatsushiro Kagoshima Main Line into independent Hakata–Arao and Arao–Yatsushiro routes. Preserve Arao as the shared endp

## [v0.20.0.6] — 2026-11-29

- data: apply unified Korean name editor changes to game

## [v0.20.0.5] — 2026-11-29

- data: apply unified Korean name editor changes to game

## [v0.20.0.4] — 2026-11-29

- Restore original station sign layout and remove boxed typing surface worldwide

## [v0.20.0.3] — 2026-11-29

- Align custom route labels with operator and prioritize Korean in selected details

## [v0.20.0.2] — 2026-11-29

- ci(hankyu): verify published OSM geometry offline on schedule (#129) * ci(hankyu): validate committed OSM track offline on daily schedule * ci(hankyu): verify committed track in PR

## [v0.20.0.1] — 2026-11-29

- ci(free-drive): restore complete PR and main regression triggers (#128)

## [v0.20.0.0] — 2026-11-25

- feat: redesign station sign typing and free/custom rail journey screens * style: redesign station sign typing, free-drive cockpit and custom route studio * feat: integrate nameplat

## [v0.19.0.9] — 2026-11-25

- fix(ui): restore compact multi-column route-card layout

## [v0.19.0.8] — 2026-11-24

- fix(pages): unblock release on official RER names and per-route station edits (#121) * fix(fr): accept verified official RER A–E identifiers in Korean-name validation * ci(pages): 

## [v0.19.0.7] — 2026-11-24

- fix(names): materialize editor station names in standalone Matsuyama and other generated routes

## [v0.19.0.6] — 2026-11-24

- ci(names): scope legacy interchange-audit bypass to editor synchronization workflow

## [v0.19.0.5] — 2026-11-23

- build(ui): refresh app bundle cache for native name fix

## [v0.19.0.4] — 2026-11-22

- Merge pull request #116 from s3h0726/test/fr-editor-entry-compatibility test(fr): keep railway validation compatible with both editor layouts

## [v0.19.0.3] — 2026-11-22

- refactor(editor): move rail editing into Korean-name table and retire standalone editor * feat(editor): migrate rail detail module reports/korean-names/rail-details.js * feat(edito

## [v0.19.0.2] — 2026-11-22

- Merge pull request #111 from s3h0726/test/fr-national-production-evidence test(fr): record complete public checks for all 195 national additions

## [v0.19.0.1] — 2026-11-22

- 앱 표시 및 자동 릴리스 버전 체계를 4자리로 전환. 일반 수정은 REVISION을 올리고, PATCH/MINOR/MAJOR는 뒤 자리를 초기화.
- `package.json`의 `appVersion`을 화면·태그의 기준으로 사용하고 npm `version`은 3자리로 유지하여 호환성 보장.
- 기존 3자리 릴리스 항목과 태그는 변경하지 않고 기록으로 보존.

## [v0.19.0] — 2026-11-22

- feat(editor): unify rail editor and Korean-name editor * feat(editor): unify rail and Korean-name editors under one workspace * feat(editor): route legacy Korean-name editor into u

## [v0.18.0] — 2026-11-22

- feat: Settings 2.0 and accessible light/dark theme contrast * feat(settings): rebuild preferences as Settings 2.0 dashboard * fix(theme): normalize text contrast and style Settings

## [v0.17.2] — 2026-11-22

- Merge pull request #108 from s3h0726/chore/fr-national-production-20261122 fix(pages): deploy after artifact upload completes in a separate job

## [v0.17.1] — 2026-11-22

- fix(ktx): 역방향 안내 정리 및 동대구 이남 비구포 경부고속선 지도 경로 보정 (#107) * fix(ktx): remove unverified timetable wording from game reverse label * fix(ktx): remove unverified timetable wording from 

## [v0.17.0] — 2026-11-22

- Merge pull request #106 from s3h0726/feature/france-national-next feat(fr): expand national passenger rail to 160 Korean-first lines and 495 directions

## [v0.16.0] — 2026-11-22

- feat(hk): add playable Light Rail 506P and 720 (exclude Voyager) * feat(hk): model official 506P and 720 school-day routes on directed OSM edges * build(hk): persist 506P/720 speci

## [v0.15.1] — 2026-11-22

- Merge remote-tracking branch 'origin/main' into feature/uk-railway-completion

## [v0.15.0] — 2026-11-22

- Merge remote-tracking branch 'origin/main' into feature/uk-railway-completion

## [v0.14.3] — 2026-11-22

- data: apply Korean names, RGB and route-card labels from editor

## [v0.14.2] — 2026-11-22

- test(jp): 신칸센 회귀검사에 역명 정규화 헬퍼 적용 * test(jp): inject station normalization helpers into Shinkansen geometry regression * ci(jp): rerun Shinkansen geometry regression when its test c

## [v0.14.1] — 2026-11-22

- data: apply Korean names and RGB edits from web editor

## [v0.14.0] — 2026-11-22

- feat: 노선 카드 사용자 라벨 및 RGB 편집 지원 (#99) * feat: add label name and RGB data columns to Korean-name editor * feat: add live label preview, RGB picker and draft tracking * feat: render 

## [v0.13.13] — 2026-11-21

- v0.8 Add KTX route-variant labels

## [v0.13.12] — 2026-11-21

- v0.8 Rename KTX service patterns by endpoints

## [v0.13.11] — 2026-11-21

- data: apply Korean names and RGB edits from web editor

## [v0.13.10] — 2026-11-20

- data: apply Korean names and RGB edits from web editor

## [v0.13.9] — 2026-11-20

- data: apply Korean names and RGB edits from web editor

## [v0.13.8] — 2026-11-19

- fix: align Hong Kong route selection cards with other countries (#95) * fix(hk): align Hong Kong line cards with shared country layout * fix(hk): align Hong Kong line cards with sh

## [v0.13.7] — 2026-11-18

- data: apply Korean names and RGB edits from web editor

## [v0.13.6] — 2026-11-18

- ci(pages): allow fresh main deployment to recover from duplicate rerun artifacts

## [v0.13.5] — 2026-11-18

- fix(custom): 외국 공항에서 도착한 철도역부터 현지 검색 누락을 해결하기 위해 모든 매칭 노선을 탐색하고 최대 8개 로딩 제한 제거
- fix(custom): 영국·프랑스의 노선별 첫 번째 운행계통만 검색하던 제한을 수정해 실제 검증된 모든 운행계통의 역 등록
- fix(custom): 현재 국가와 타국 모두 검색어로 추가 철도 데이터를 온디맨드 로딩, 공백·하이픈·영문 대소문자 정규화
- fix(custom): 검색 결과 로딩 중·실패 안내, 기존 철도망 보존, 검색 결과 더 보기, 단방향 선로의 잘못된 역방향 연결 차단
- test(custom): 실제 영국·프랑스·태국 역명 인덱스 기반 다중 노선 검색 및 캐시·노선 보존 회귀 검사

## [v0.13.4] — 2026-11-18

- feat(custom): 국제공항 이동 후 실제 도착 국가 철도망을 확인해 커스텀 노선에 연결 (기존 KTX 보정 보존)
- feat(custom): 출발 국가와 다른 철도망을 온디맨드로 로딩해 역 검색 및 최단거리 연결 이어가기
- fix(custom): 외국 역의 한국어·현지어 이름을 역 검색, 노선 편집, 게임 화면, 노선도 및 지리 지도에 국가별 표시
- fix(custom): 다른 국가를 오가는 구간은 명시적인 가상 항공 이동만 허용, 실제 공항역·터미널 검증 및 삭제·재정렬 보호
- test(custom): 국가 간 터미널·철도역 이름·미등록 한국어 역명·가짜 항공 지름길 회귀 검사

## [v0.13.3] — 2026-11-18

- fix(kr): ship actual Hangsin and Gyeongbu KTX physical map corrections in production game bundle * ci(kr): inspect Hangsin KTX approach and south-of-Daejeon map paths * diagnose(kr

## [v0.13.2] — 2026-11-18

- Merge remote-tracking branch 'origin/main'

## [v0.13.1] — 2026-11-18

- feat(custom): 검증된 공항 접근 철도역에서 같은 국가의 공항으로 가상 항공·터미널 환승 구간 추가
- feat(custom): 공항 코드 및 터미널별 선택, 점선 항공 구간, JSON 저장·역 편집 시 유효성 유지
- fix(custom): 가상 공항 이동이 철도 최단거리 그래프에 유입되지 않도록 분리
- test(custom): 공항역 매칭·터미널 식별·타국 연결 차단·철도 최단거리 보호 검사

## [v0.13.0] — 2026-11-18

- feat(custom): 기존 철도 구간·운행 방향을 기준으로 목적지 최단거리 자동 연결(Dijkstra)
- feat(custom): 경유지 탐색, 거리·환승·추정 거리 요약, 사용자 지정 노선 스튜디오 UI 개편
- fix(custom): 역 삭제·순서 변경 시 선형 재계산, 불연결 시 원복, 선형 누락 보호
- test(custom): 노선거리 가중치·단방향·환승 식별·연결 불가 회귀 검사

## [v0.12.0] — 2026-11-18

- feat: expand free-drive airports and terminal station transfers (#85) * feat: expand free-drive airports and select verified terminal rail portals * feat: honor selected airport te

## [v0.11.14] — 2026-11-18

- fix(kr): connect two KTX Suseo high-speed feeder journeys on exact original OSM railway nodes * diagnose(kr): source-proven feeder OSM rail routes for three unresolved Suseo KTX pa

## [v0.11.13] — 2026-11-18

- fix(kr): replace seven Honam KTX Iksan–Osong detours with OSM node-proven high-speed paths * feat(kr): solve all KTX corridor defects with source-node Dijkstra and exact original-w

## [v0.11.12] — 2026-11-18

- fix(kr): anchor verified KTX Suseo–Pyeongtaek station coordinates to actual railway platforms * fix(kr): anchor KTX Suseo station locations to actual OSM HSR platform and reject ne

## [v0.11.11] — 2026-11-18

- fix(kr): enforce exact source-connected directional rail geometry for KTX audits * fix(kr): require exact original OSM track edges and respect rail direction during KTX rerouting *

## [v0.11.10] — 2026-11-18

- fix(kr): restore KTX paths without verified OSM source edges and enforce provenance * fix(kr): regenerate exact OSM source-edge references for corrected KTX geometries * fix(kr): r

## [v0.11.9] — 2026-11-18

- fix(kr): correct 67 KTX track leg geometries on verified OSM rail corridors * feat(kr): add source-backed all-KTX railway geometry repair engine * fix(kr): permit provenance-checke

## [v0.11.8] — 2026-11-18

- Merge pull request #79 from s3h0726/feature/france-production-evidence Record successful production gameplay for all released Transilien directions

## [v0.11.7] — 2026-11-18

- Merge pull request #77 from s3h0726/feature/france-transilien-r-complete Add verified Transilien J and R branches; pass 300 France directions

## [v0.11.6] — 2026-11-18

- test(kr): cover SRT through-service physical junction and reject unverified joins

## [v0.11.5] — 2026-11-18

- Merge pull request #76 from s3h0726/feature/france-transilien Add all nine Transilien line selections with 87 verified directions

## [v0.11.4] — 2026-11-18

- Merge pull request #75 from s3h0726/feature/france-rer-c-pontoise Add RER C Pontoise and Massy service patterns

## [v0.11.3] — 2026-11-18

- Merge pull request #73 from s3h0726/fix/pages-enoden-following-regression Fix Pages Enoden check after free-drive following-station update

## [v0.11.2] — 2026-11-15

- deploy(kr): bust app bundle cache for Suseo–Pyeongtaek HSR track routing

## [v0.11.1] — 2026-11-15

- test(kr): audit all KTX high-speed service geometry and reject unsafe reroutes * test(kr): audit KTX path geometry against physical high-speed tracks * test(kr): cover KTX high-spe

## [v0.11.0] — 2026-11-15

- Merge PR #68: 자유주행 공항 이동 시스템 feat: 자유주행 공항 간 이동 시스템 (7개 공항)

## [v0.10.3] — 2026-11-15

- Merge pull request #69 from s3h0726/feature/france-rer-bc Add verified Paris RER B and C directions

## [v0.10.2] — 2026-11-15

- fix: correct free-drive next stop and auto-reverse at terminals * fix: preserve free-drive direction and reverse automatically at bidirectional terminals * fix: show station after 

## [v0.10.1] — 2026-11-15

- fix: make route card list denser * fix: show more route cards at once with compact grid * fix: bust cached route card CSS for compact layout

## [v0.10.0] — 2026-11-15

- feat: add Suseo–Dongtan services to the existing GTX-A card * feat(gtx-a): define four official south stops as directions on existing card * feat(gtx-a): show south service directi

## [v0.9.2] — 2026-11-15

- style: refresh SUBTYPE route selection cards * style: redesign route selection cards across countries * style: load refreshed route cards after country styles

## [v0.9.1] — 2026-11-15

### 버전 관리 개선
- `main` 변경 사항의 자동 PATCH 버전 증가 및 `feat:` 커밋의 MINOR 버전 구분 도입.
- 웹 화면·README·CHANGELOG·`package.json`·Git 태그 자동 동기화.
- GitHub Pages 배포를 자동 릴리스 성공 후 실행하도록 변경.
- 국가 선택 화면의 메인 문구 및 프로젝트 README 리뉴얼 반영.

## [v0.9.0] — 2026-11-08

개발 중인 SUBTYPE에 통일된 버전 번호를 도입한 첫 버전입니다.

### 주요 기능
- 한국·일본·홍콩·대만·태국·영국 교통 노선 및 관련 게임 화면 유지
- 국가별 운행계통 선택 및 노선별 타이핑 완주, 로컬 운행 기록과 계정 기반 기능
- 모든 국가의 기록 화면에서 한국어 노선명과 운행 구간 표시
- 일본 철도에서 선택한 운행계통의 실제 정차역만 표시하고 비직통 각역정차 계통을 우선 선택
- 홈·상단 메뉴·설정 화면에 동일한 `v0.9.0` 표기

### 개발 및 품질
- `package.json`의 `version`을 유일한 버전 원본으로 지정
- `npm run build:app`으로 웹 화면의 버전 표시를 자동 동기화
- `npm run test:version` 검사 추가
- `main` 반영 시 중복을 피하면서 의미적 버전 Git 태그를 생성하는 GitHub Actions 작업 추가

### 알려진 제한
- 모든 등록 노선의 실제 브라우저 운행, 외부 로그인, 클라우드 랭킹이 전부 검증된 정식 안정판은 아닙니다.
- 실제 운행 근거가 없는 계통은 임의로 생성하지 않습니다.

## 미배포 일본 철도 검수

나카무라선과 스쿠모선을 독립 로드하고, 방향별 열차와 노선별 종별색을 지원합니다. [변경 내역과 검증 범위](reports/jp-rebuild/service-review.md)를 기록했습니다.


## 대한민국 버스 1차 대조 (2026-12-29)

서울·부산·경기·강원·전북·전남·경남에서 카드 702개를 추가하고 기존 174개 카드를 보완했다. 총 1,151개 계통을 추가했다. [17개 지역별 등록 및 미확보 목록](reports/kr-rebuild/national-bus/README.md)과 [검사 방법 및 한계](reports/kr-rebuild/national-bus/method.md)를 참고한다.
