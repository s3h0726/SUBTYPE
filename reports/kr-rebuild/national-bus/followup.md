# 1,331개 미연결 ID 후속 대조

2026-12-29~31 조사. [기존 조사](method.md)에서 공개한 9,030개 카드와 별도 춘천 초안 225개를 구분한다. [고정 표본](baseline-1331.json)의 지역과 공식 ID를 함께 사용해 [대조표](followup-1331.csv)를 재생성한다. 다른 지역 BIS에 함께 노출된 ID나 같은 경로의 별칭 때문에 ID 수와 카드 수는 다르다.

|지역|새 카드|추가 계통|
|---|---:|---:|
|의령군|2|12|
|하동군|49|71|
|완도군|86|124|
|나주시|8|16|
|담양군|14|23|
|화순군|7|136|
|함평군|1|50|
|세종특별자치시|25|46|
|합계|192|478|

기존 의령 888번 보완을 포함해 23,337개 정차 기록을 추가했다. 정류장 재방문도 각각 센다. 색상은 지역·유형별 기존 게임 규칙을 따랐다.

- [TS-BIS](https://tsbis.kr/) 정류장 순서와 경로를 대조했다. [완도군](https://www.wando.go.kr/wando/sub.cs?m=1199), [하동군](https://www.hadong-pti.kr/index.php?mm=road&mp=p2_3&mt=page&cmd=table&tid=1), [의령군](https://www.uiryeong.go.kr/board/view.uiryeong?boardId=BBS_0000080&dataSid=1108700&menuCd=DOM_000000203001005000) 자료를 함께 참고했다.
- [광주 BIS](https://bus.jeonnam-gwangju.go.kr/busmap/lineSearch)와 전남 지자체 BIS 간 [대조 결과](jeonnam-bis.json)에서 132개 ID를 지역 ID 120개에 연결했다. 정류장 순서와 유사도에 기반한 자동 대응으로, 모든 ID가 공식적으로 동등하다는 보증은 없다. 게임 데이터에는 해당 지역 BIS 순서를 사용했다.
- [세종도시교통공사](https://www.sctc.kr/www/conts/view.do?mnucd=351) 시간표와 [세종 BIS](https://bis.sejong.go.kr/)를 대조했다. 구간별 점 번호가 초기화되므로 route_ord와 ord 쌍으로 선형 순서를 검사한다. [48개 ID](sejong-villages.json) 중 67번 한 방향의 선형 단절과 75번의 별도 순환 경로는 보류했다.
- 보류 행에는 기존 조사 시점의 사유도 남아 있다. 모든 행을 새로 현장 확인한 것은 아니며, 보류는 폐선을 의미하지 않는다. [추가 계통과 출처](changes.csv)는 첫 조사까지 포함한 누적 자료다.

재생성은 저장소 루트에서 node tools/build-kr-canonical.cjs --publish, node tools/build-app-bundle.js, node tools/report-kr-bus-coverage.cjs 순으로 실행한다. node tools/test-kr-bus-coverage.cjs로 대조표와 공개 데이터를 함께 검사한다.
