# 부산 미반영 버스 노선 목록 (BIMS 원본 경로 누락)

확인일: `2026-12-25`  
기준 브랜치/PR: PR #158 (`feat/busan-queue-recovery` → `main`)

## 요약

- 부산 BIMS 대기 큐(`data/kr/canonical/regional-busan-terminal-recovery-queue.json`) **104개 중 87개(174개 운행계통)**를 복구·반영했습니다. (`2000번` 공식 간격 예외 2.196km 및 PR #157 중복 17개 포함)
- 아래 **17개 노선**은 GitHub Actions에서 부산 BIMS(`http://bus.busan.go.kr/busanBIMS/`)에 정상 접근(`btype=G` HTTP 200 / 164건, `btype=A` HTTP 200 / 140건)했음에도 `Ajax/busLineCoordList.asp?busLineid=<key>`가 **HTTP 200 / 114바이트 빈 `<Coords/>`**를 반환하여 좌표 원본을 확보하지 못했습니다.

## 1. BIMS 빈 응답(114B) 미반영 노선 (17개)

| 구분 | 노선번호 | BIMS `routeKey` | 재수집 결과 |
|---|---|---|---|
| 자율주행버스 | `A01` | `1-D` | HTTP 200 / 114B 빈 `<Coords/>` |
| 자율주행버스 | `A02` | `2-D` | HTTP 200 / 114B 빈 `<Coords/>` |
| 자율주행버스 | `A03` | `3-D` | HTTP 200 / 114B 빈 `<Coords/>` |
| 심야 운행계통 | `2(심야)` | `2-F` | HTTP 200 / 114B 빈 `<Coords/>` |
| 심야 운행계통 | `58-1(심야)` | `58-1F` | HTTP 200 / 114B 빈 `<Coords/>` |
| 심야 운행계통 | `58-2(심야)` | `58-2F` | HTTP 200 / 114B 빈 `<Coords/>` |
| 심야 운행계통 | `141(심야)` | `141-F` | HTTP 200 / 114B 빈 `<Coords/>` |
| 심야 운행계통 | `183(심야)` | `183-F` | HTTP 200 / 114B 빈 `<Coords/>` |
| 심야 운행계통 | `1002(심야)` | `1002-F` | HTTP 200 / 114B 빈 `<Coords/>` |
| 심야 운행계통 | `1003(심야)` | `1003-F` | HTTP 200 / 114B 빈 `<Coords/>` |
| 심야 운행계통 | `1004(심야)` | `1004-F` | HTTP 200 / 114B 빈 `<Coords/>` |
| 심야 운행계통 | `3008(심야)` | `3008-F` | HTTP 200 / 114B 빈 `<Coords/>` |
| 아침 별도 운행계통 | `73(아침)` | `73-E` | HTTP 200 / 114B 빈 `<Coords/>` |
| 아침 별도 운행계통 | `138-1(아침)` | `138-1E` | HTTP 200 / 114B 빈 `<Coords/>` |
| 아침 별도 운행계통 | `180(아침)` | `180-E` | HTTP 200 / 114B 빈 `<Coords/>` |
| 일반버스 | `88(A)` | `88` | HTTP 200 / 114B 빈 `<Coords/>` |
| 일반버스 | `88-1A` | `88-1` | HTTP 200 / 114B 빈 `<Coords/>` |

상세 원시 로그: `reports/kr-rebuild/busan-bims-refetch-report.json`

## 2. 별도 큐 미등재 노선 (참고)

- **시티투어버스 (6개)**: 레드라인, 오렌지라인, 그린라인, 야경투어(브릿지투어), 서부산테마노선, 동부산테마노선
- **추가 심야 계통 (6개)**: `15`, `30`, `51`, `106`, `508`, `1001` (`15`, `51`, `106`, `1001`은 주간 노선만 큐에 존재)

## 3. 향후 확보 대안

- 공공데이터포털 국토교통부(TAGO) 부산광역시 버스 노선/경로 API
- OpenStreetMap `route=bus` relation (부산 지역)
- 부산시티투어 공식 정류장·운행경로 안내 자료
- `data/kr/canonical/regional-busan-source/`에 신규 `shape`/`detail`/`operator` XML이 확보되면 `tools/kr-busan-queue-recovery.cjs`로 증분 반영 가능