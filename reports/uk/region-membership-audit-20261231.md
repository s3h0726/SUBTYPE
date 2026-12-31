# UK railway regional catalogue audit — 2026-12-31

This audit classifies the **geographical region(s) served by each released route card**, not its railway type or operating company. A cross-region route appears in every applicable region without duplicating the physical route in the overall list. The map and operating service selection remain tied to existing route/service IDs and verified geometry.

## Sources and method

- ONS ITL1 geography (12 UK areas: nine English regions plus Wales, Scotland and Northern Ireland): https://www.ons.gov.uk/businessindustryandtrade/internationaltrade/articles/internationaltradeinuknationsandregionstheimpactofcoronaviruscovid19/2020
- Eurostat GISCO 2021 NUTS level 1 digital boundaries, 1:1,000,000, EPSG:4326; UK region code set corresponds to those ITL1 areas. https://gisco-services.ec.europa.eu/distribution/v2/nuts/geojson/NUTS_RG_01M_2021_4326_LEVL_1.geojson. © EuroGeographics for administrative boundaries.
- All released route files listed by `data/uk/generated/index.json`; collect every distinct actual stop used by `patterns[].stationIds`, read station coordinates from its own `stationCatalog`, then point-in-polygon classify. Through-running without stopping in a region does not count.
- The generalized coast boundary can omit a railway platform, pier or river bridge. Eleven such points were within 0.229 km of their matching region; all were reviewed (see below). Five continental coordinate points on Eurostar routes were outside the UK and explicitly classified international.
- No OSM coordinates, route IDs, service IDs, names, operators, colors, playable flags or rail categories were edited by this classification.
- Regenerate using `python3 tools/build-uk-region-membership.py`; add `--check` to detect stale generated mapping, optionally `--boundary /path/to/geojson` for a cached official boundary download.

## Coverage

177 playable cards; 3,242 route-stop memberships, 2,805 unique coordinate points. Regional memberships sum to more than 177 by design.

| Region | Playable cards serving it |
|---|---:|
| London | 69 |
| East of England | 29 |
| South East | 41 |
| South West | 15 |
| East Midlands | 13 |
| West Midlands | 27 |
| Yorkshire and the Humber | 12 |
| North East | 8 |
| North West | 27 |
| Scotland | 37 |
| Wales | 17 |
| Northern Ireland | 0 |
| Two or more domestic regions | 69 |
| Cross-border (Eurostar) | 3 |

Coast/bridge nearest-boundary matches (metres): London Blackfriars, 92.4; Gourock, 4.2; Stranraer, 228.0; Locheilside, 15.4; Mallaig, 79.8; Kyle of Lochalsh, 130.9; Llanaber, 4.3; Fishguard Harbour, 49.7; Kents Bank, 17.1; Lympstone Commando, 20.6; Portsmouth Harbour, 157.3.

Representative checks: Bakerloo (London), Central (London and East of England), Elizabeth line (London, South East and East of England), Glasgow Subway (Scotland), Manchester Metrolink (North West), Sheffield Supertram (Yorkshire and the Humber), Cardiff Bay (Wales), LNER East Coast (six domestic regions including Scotland and London), Eurostar (London and international).
