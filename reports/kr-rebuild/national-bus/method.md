# 전국 버스 대조 방법과 제한

[집계와 전체 CSV](README.md) · 2026-12-29 · 기준 커밋 022b6793

광역 17곳의 확보 목록 14,141개 ID 중 12,810개가 공개 카드에 연결된다. 나머지 1,331개는 비교표에 사유를 기록했다. 공식 ID는 정규 운행을 보증하지 않는다. 11월 자료를 쓴 7개 지역, 시군별 조회가 안 된 곳, 운행일별 분기, 공항 및 관광 노선의 누락은 후속 확인이 필요하다. 춘천 초안 225개는 별도 집계한다.

## 출처와 판단

- [TOPIS](https://topis.seoul.go.kr/) 정류장 순서와 선형을 [서울시티투어](https://www.seoulcitybus.com/ko/map), [노랑풍선](https://www.seoulcitytourbus.co.kr/tour-information/schedule) 안내와 비교했다. TOUR01·02·04·11을 추가했다. TOUR12는 운휴로 보류했다. 관광버스 전용 공식 색상은 확인하지 못해 서울 기타 유형 색상 #687584를 사용했다.
- [부산 BIMS](https://bus.busan.go.kr/busanBIMS/bus_map/map_main.asp)에서 회차를 특정하지 못하면 원래 운행 순서를 한 계통으로 유지했다. [PR 157](https://github.com/s3h0726/SUBTYPE/pull/157)의 18건 중 기존 17건 외에 126-1(2100061335)이 겹친다. 정류장 61곳의 ID 순서가 같고 하단역환승센터 도착 및 출발 정류장을 구분했다. 단독 표기된 삼진여객과 운수사 조회 결과가 달라 조회 결과의 금진여객·삼진여객·한진여객(합)을 우선하고 원문을 보존했다. 실제 배차 분담은 재확인 대상이다.
- [GBIS](https://www.gbis.go.kr/gbis2014/schBus.action)에서 같은 번호도 공식 ID와 운영사, 유형, 기종점, 정류장과 방향을 구분했다. 추가 카드 15개는 반대 방향 검증이 남아 있다. 정류장 배열을 뒤집어 보충하지 않았다.
- [TS-BIS](https://tsbis.kr/)에서 시군별 운행표와 선형을 대조했다. [철원군](https://www.cwg.go.kr/www/contents.do?key=413)과 [장수군](https://www.jangsu.go.kr/farming/board/view.jangsu?boardId=BBS_0000025&dataSid=493220&menuCd=DOM_000000701005000000&paging=ok&startPage=195) 안내 및 기존 업체 ID를 근거로 철원과 무주·진안·장수의 일부 계통을 연결했다. [해남군의회](https://council.haenam.go.kr/record/recordView.do?key=f62dff9b4b989d616b8cdf593aa8d446fa50cd0324b2d21a234c3a9bd57aad33e92771ad71b4a10c), [장흥군의회 회의록](https://clik.nanet.go.kr/minutes/viewer.do?DOCID=CLIKC2571256167994610&collection=minutes), [의령군 완전공영제 공지](https://www.uiryeong.go.kr/board/view.uiryeong?boardId=BBS_0000080&dataSid=1108700&menuCd=DOM_000000203001005000&orderBy=REGISTER_DATE+DESC&paging=ok&startPage=3)를 대조해 해남교통, 장흥교통, 의령군청을 연결했다. 의령은 기존 사업자 코드 대신 공영제 전환 후의 운영사 ID를 적용했다. TS-BIS 370건은 운영사 364건, 고정 노선 여부 3건, 기존 식별정보 차이·시간표 미확인·선형 결합 실패 각 1건으로 보류했다. 기존 지역별 유형색을 적용한 경우 개별 노선의 공식색으로 확정하지 않았다.

## 재검사

수집 도구는 tools/kr-refresh-*.cjs, 변환 도구는 tools/kr-coverage-*.cjs에 있다. 원본 갱신은 임시 디렉터리에서 실행하고 기존 배치와 대조한다. 게임은 저장된 선형과 카드별 압축 데이터를 읽는다. 실시간 도로 탐색은 사용하지 않는다.

1. node --max-old-space-size=6144 tools/build-kr-canonical.cjs --publish
2. node tools/build-app-bundle.js
3. node tools/report-kr-bus-coverage.cjs
4. node --max-old-space-size=6144 tools/test-kr-canonical.cjs
5. Playwright와 Chromium이 있는 환경에서 node tools/test-kr-coverage-browser.cjs 실행. SUBTYPE_BROWSER로 브라우저 실행 파일을 지정할 수 있다.

TS-BIS 원본 방향 건수는 tsbis.json의 added에 남겼다. 같은 카드에서 방향, 전체 정류장 ID 순서와 선형이 모두 일치한 전북 공통 구간 5건과 전남 21건은 합산했다. changes.csv의 원본 ID와 출처는 슬래시로 구분하며 모든 원본 시간표를 operationalEvidenceByJourney에 보존한다.

Chrome에서 1,151계통, 정류장 통과 40,308회와 편집표 등록을 검사했다. SUBTYPE_LEAFLET에 Leaflet 1.9.4 스크립트 경로를 지정해 각 계통 시작 시 실제 지도 노선 레이어 생성도 검사했다. 배경 타일, 이동 애니메이션, 프레임 속도, 도로와의 시각적 일치, 실제 배차는 별도 검증 대상이다.
