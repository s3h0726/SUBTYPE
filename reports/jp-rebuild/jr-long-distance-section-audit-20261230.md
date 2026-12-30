# JR long-distance route section correction (2026-12-30)

## Source-backed corrected cards

| ID | Before | After |
|---|---|---|
| line-11615 | 園部–豊岡 (24) | 園部–城崎温泉 (26), E |
| line-11616 | 豊岡–米子 (41) | 城崎温泉–米子 (39), A |
| line-11702 | 益田–下関 (39) | 益田–幡生 (38), no new symbol |
| line-11415 | 米原–金沢 (43) | 米原–敦賀 (12), no new symbol |
| line-11106 | 滝川–新得 (17) | 滝川–富良野 (8), no new symbol |
| line-11614 | 京都–園部 (16) | 京都–園部 (16), E |
| line-11701 | 米子–益田 (45) | 米子–益田 (45), D |
| line-99426 | 金沢–倶利伽羅 (5) | 大聖寺–倶利伽羅 (19), no new symbol |

San’in source: user map screenshot (dominant solid blue RGB 0,61,140, #003D8C), [NamuWiki mirror](https://www.namu.moe/w/%EC%82%B0%EC%9D%B8%20%EB%B3%B8%EC%84%A0), [JR West map](https://www.jr-odekake.net/eki/pdf/san.pdf). The existing E/A/D RGB #7A87C1/#B2D33E/#F26122 values were preserved. Sagano remains a distinct passenger card with E branding. Hatabu–Shimonoseki belongs physically to the Sanyo Main Line; service 676 still reaches Shimonoseki via that segment.

[JR West Tsuruga station](https://eki.jr-odekake.net/premises?id=0541413), [IR Ishikawa transfer opening](https://www.ishikawa-railway.jp/news/758), [current JR Hokkaido route inventory](https://www.jrhokkaido.co.jp/corporate/company/com_02.html) document the current boundaries. The existing verified auxiliary western IR and Takikawa–Furano tracks were used; no geometry invented. All prior catalog pattern IDs and RGB pairs remain; one additional card assignment 11615:677 is necessary after shifting the common boundary.

## Broader JR boundary inventory

- **San’in (山陰本線 + 嵯峨野線):** Corrected E/A boundary and physical/operational Masuda–Hatabu/Shimonoseki distinction.
- **Hokuriku (北陸本線):** Corrected Maibara–Tsuruga; transferred continuation preserved by Hapi and expanded IR Ishikawa.
- **Nemuro (根室本線):** Corrected Takikawa–Furano with current 8-stop geometry; Shintoku–Kushiro remains separate.
- **Sanyo (山陽本線 / JR Kobe):** Sourced symbol boundary audit: A Kobe–Kamigori; S Kamigori–Okayama; W Okayama–Fukuyama; X Fukuyama–Mihara; G Itozaki–Hiroshima; R Hiroshima–Iwakuni; no symbol Iwakuni–Shimonoseki. Existing cards use legacy Himeji/Okayama/Mihara/Iwakuni breaks; subsequent task must preserve through services, Itozaki/Mihara branding overlap, and existing RGB keys.
- **Iida, Kansai, Kisei, Hachiko, Joban, Shinetsu, Hakodate, Muroran, Ebino, Fukuhoku Yutaka, Kagoshima, Chikuhi, Nippo, Kishin, Tokaido, Sanyo/Kobe:** Structure and endpoint inventories reviewed; no new speculative partitions. Structural inspection is not full timetable/line-color proof. Existing physical/operational branch distinctions and transfers retained.

Sanyo reference: [NamuWiki line overview](https://www.namu.moe/w/%EC%82%B0%EC%9A%94%20%EB%B3%B8%EC%84%A0), [JR West current Okayama area map](https://www.jr-odekake.net/station/pdf/oka.pdf), [Hiroshima area map](https://www.jr-odekake.net/eki/pdf/cnh.pdf).

Eight obsolete directional card choices (524, 799, Kounotori 1, Kounotori 300 on 11616) are retired *only from that card* in the regression snapshot because their train ends at Kinosaki Onsen, the new eastern endpoint of the green A section. Original editable catalog keys remain and all their journeys are available on the purple E card. Reviewed timetable source is rebuilt with the merged physical leg.
