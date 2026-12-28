# 일본 철도 운행계통 후속 검증

기준 커밋 b9a8cee0. 원본 노선, UI 카드, 카탈로그 패턴, 방향별 게임 선택지는 집계 단위가 다르다.

|항목|변경 전|변경 후|
|---|---:|---:|
|노선 / 카드|608 / 613|610 / 615|
|운영사 / 역 ID|160 / 8,864|162 / 8,884|
|노선별 역 출현 / 선형 점|10,731 / 237,744|10,770 / 238,835|
|엔진 종료 성공|6,503 / 6,503|6,569 / 6,569|
|원본 패턴 / 선택 가능|1,197 / 1,189|1,212 / 1,211|
|출처 대조 규칙이 있는 패턴|15|38|
|JR 225개 카드 제목 구간 불일치 / 카탈로그 경계 오류|23 / 1|0 / 0|
|JR 추가 검토 카드|25|3|

JR 카드 기준 방향별 선택지 수는 홋카이도 181, 동일본 960, 도카이 154, 서일본 730, 시코쿠 81, 규슈 255다. 제목 23건은 역 표기와 카드 경계를 맞춘 것으로 실제 열차의 시종착 변경 수와 구분한다. 규슈 桂川은 [JR 규슈 역 안내](https://www.jrkyushu-timetable.jp/jr-k_time/ke.html)에 따라 케이센으로 구별했다.

## 출처와 이전

[운행 근거 및 기존 값](../../data/jp-verified-services.json)에 열차별 URL과 순서가 있다. 시간표는 해당 조회일의 사례이며 임시 운휴나 모든 날짜의 운행을 보증하지 않는다.

- JR 서일본 고노토리 1~28호를 9개 패턴, 13개 방향 조합으로 구성했다. [1호](https://timetable.jr-odekake.net/train-timetable/90921?date=20261018), [20호](https://timetable.jr-odekake.net/train-timetable/183592?date=20261225), [28호](https://timetable.jr-odekake.net/train-timetable/145001?date=20261228) 등 열차별 정차 차이를 보존한다. 빌드에서 호수 누락·중복과 방향을 검사한다.
- 기존 선택 키 6개를 교체하고 총 72개를 추가했다. 미노아카사카 지선 양방향은 [도카이 시간표](https://railway.jr-central.co.jp/time-schedule/srch/_pdf/data/202603/tokaido_Mino-akasaka_B_wh_u.pdf)에 따라 151로 연결했다. 도야마 2·3계통의 양방향 기본값 4개는 [2계통](https://www.chitetsu.co.jp/wp-content/uploads/2026/02/2398199bf8bd2d69b65457b87e4cc62d.pdf) 1144, [반대 방향](https://www.chitetsu.co.jp/wp-content/uploads/2026/02/5d4d23deafce90a9966b668d8b952833.pdf) toyama-2-inbound, [단방향 순환](https://www.chitetsu.co.jp/wp-content/uploads/2026/02/7a042e5a17a51de1989f2c493cbb1589.pdf) 1145로 교체했다. 도야마역 정차 후 방향 전환 2건은 기존 선형과 대조해 검토 목록에 기록했다.
- [하피라인](https://www.hapi-line.co.jp/)은 기존 직통 선형을 공유하고 1021M, 1022M, 1023M을 구분했다. 우쓰노미야 LRT는 [N02-25](https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N02-2025.html)의 철도 구간 37개를 연결했다. 재생성 명령은 `python tools/build-utsunomiya-track.py PATH/TO/N02-25.zip`이다. [운영사](https://www.miyarail.co.jp/rail-time)의 19개 정류장과 2026년 4월 평일표를 사용했다. 한국어 음역은 추가 검토 대상이다. [JR 동쪽 출구 도보 연결](https://media.jreast.co.jp/articles/412)은 역명과 좌표를 따로 유지한다.
- [선 라이너 운행 종료](https://railf.jp/news/2022/03/12/201000.html)에 따라 681은 원본에 보존하고 현행 선택에서 제외했다.

## 검증 한계

`tools/check-jp-ci.sh`의 엔진 검사는 정답 입력부터 종료까지 검사하며 지도와 애니메이션은 생략한다. 로컬 Chrome 1회 측정은 청크 17개, 초기화 1,008ms, 힙 180,870,259바이트였다. 별도 JP_FOLLOWUP=1 JP_FRAMES=1 브라우저 검사는 주행 13건과 자유 주행 1건이 통과했다. 주행별 p95 범위는 입력 처리 0.6~1.2ms, 프레임 간격 33.2~50.1ms였다. 동일 조건의 변경 전 성능 비교는 없으며 프레임 지연이 남아 있다.

공식 시간표 전수 대조, 734/735 중복 판정, line-11503·11106·11113의 경계 검토, 반복 역 19건·3km 초과 연결 4건·선형 누락 3건의 판정이 남았다. RGB 수정은 보류했다. [집계](service-patterns.json)와 [검사 기준](known.json)을 함께 확인한다.
