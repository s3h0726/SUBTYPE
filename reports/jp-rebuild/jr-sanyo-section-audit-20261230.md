# Sanyo Main Line source-backed section correction (2026-12-30)

Verified against [NamuWiki Sanyo route overview](https://www.namu.moe/w/%EC%82%B0%EC%9A%94%20%EB%B3%B8%EC%84%A0), [JR West current Okayama route map](https://www.jr-odekake.net/station/pdf/oka.pdf), [JR West Hiroshima route map](https://www.jr-odekake.net/eki/pdf/cnh.pdf). A uses the already verified JR Kobe A title color. Other values are solid official-map screenshot RGB samples, not claims of exact original vector swatches. The Yamaguchi Iwakuni–Shimonoseki area has no line symbol. X branding extends to Mihara and G branding begins at Itozaki; the official overlap is retained as an operational continuation via G while physical track is represented once. 

| Route ID | Physical section | Branding | RGB | Stations |
|---|---|---|---|---:|
| line-11609 | 姫路–上郡 | A 神戸～上郡 | #0070BF | 9 |
| line-11609-s | 上郡–岡山 | S 上郡～岡山 | #B0D136 | 12 |
| line-11610 | 岡山–福山 | W 岡山～福山 | #F88D30 | 14 |
| line-11610-x | 福山–糸崎 | X 福山～三原 | #00AEEF | 6 |
| line-11611 | 糸崎–広島 | G 糸崎～広島 | #65B04C | 17 |
| line-11611-r | 広島–岩国 | R 広島～岩国 | #CB3B3A | 16 |
| line-11612 | 岩国–下関 | — 岩国～下関 | #006BB6 | 36 |

Three new physical route IDs preserve the former IDs for the first portion of each legacy card. All existing timetable/service/editor keys remain; new S/X/R cards use explicit bindings to the same old catalog IDs. Two new service card assignments (11611:511 and 11612:676) preserve actual through journey selection. All original station-to-station geometry is retained exactly once and each physical border station has a shared canonical ID. Individual named train RGB and all 23 two-tone Sunrise pairs are preserved; prior fallback colors follow the actual selected card dynamically.

## Reviewed regression migrations
- line-11609 → catalog:11609:797:forward → line-11609-s
- line-11609 → catalog:11609:797:reverse → line-11609-s
- line-11612 → catalog:11612:532:forward → same train retained on other actual card
- line-11612 → catalog:11612:532:reverse → same train retained on other actual card
- line-11611 → catalog:11611:522:forward → line-11611-r
- line-11611 → catalog:11611:522:reverse → line-11611-r
- line-11610 → catalog:11610:520:forward → same train retained on other actual card
- line-11610 → catalog:11610:520:reverse → same train retained on other actual card
- line-11610 → catalog:11610:521:forward → same train retained on other actual card
- line-11610 → catalog:11610:521:reverse → same train retained on other actual card

Auxiliary route generation no longer reads a removed JR Hokuriku suffix: current IR and Hapi routes provide their own station sequences; existing source geometry and IDs are preserved.
