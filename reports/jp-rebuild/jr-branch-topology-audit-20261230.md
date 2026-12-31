# JR Tohoku and Muroran branch topology

The former linear route data forced main-line trains to detour through Rifu and Muroran. These branches are separate physical sections, not mandatory through stops.

| Card | Section | Stations | RGB |
|---|---|---:|---|
| line-11231 | Tohoku Main Line (Kuroiso–Morioka) | 83 | #08A85A |
| line-11231-rifu | Tohoku Main Line (Iwakiri–Rifu Branch) | 3 | #08A85A |
| line-11104 | Muroran Main Line (Oshamambe–Tomakomai) | 30 | #036FC2 |
| line-11104-muroran | Muroran Main Line (Muroran–Higashi-Muroran Branch) | 5 | #036FC2 |

The existing main-line station IDs are retained. Branch station IDs are unchanged; their junction station ID is shared with the regular main line. The same existing catalogue service IDs remain available, including Sendai–Rifu 122, Suzuran 134 and Muroran local 143; their actual track segments are split at the junction. No explicit service or second RGB has been changed.

Sources: [Tohoku Main Line](https://www.namu.moe/w/도호쿠%20본선), [Iwakiri](https://namu.moe/w/이와키리역), [JR Hokkaido business lines](https://www.jrhokkaido.co.jp/corporate/company/com_02.html), [JR Hokkaido train location](https://www3.jrhokkaido.co.jp/trainlocation/index.html), [Higashi-Muroran](https://www.namu.moe/w/히가시무로란역). Exact track paths are derived from [MLIT N02-2025 railway data](https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N02-2025.html), CC BY 4.0, using the matching operator and railway name only. All ten station anchors match the existing surveyed coordinates exactly. The direct Iwakiri–Rikuzen-Sanno path is 2,187 m; the Rifu branch 4,278 m. Hon-Wanishi–Higashi-Muroran is 4,561 m, the Muroran branch 7,255 m. No invented straight links are used. The detailed measured segment evidence is retained in data/jr-branch-geometry-evidence-20261230.json. Existing parent NamuWiki RGB is preserved for each branch.
