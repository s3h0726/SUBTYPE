import math
import re

from .net import Problem, fetch, finish, stop

URL = "https://www.gbis.go.kr/gbis2014/schBusAPI.action"
types = dict(
    zip(
        [
            "11",
            "12",
            "13",
            "14",
            "15",
            "16",
            "21",
            "22",
            "23",
            "30",
            "41",
            "42",
            "43",
            "51",
            "52",
            "53",
        ],
        [
            "직행좌석버스",
            "일반좌석버스",
            "일반시내버스",
            "광역급행버스",
            "맞춤형버스",
            "경기순환버스",
            "직행좌석농어촌버스",
            "좌석농어촌버스",
            "일반농어촌버스",
            "마을버스",
            "고속형시외버스",
            "좌석형시외버스",
            "일반형시외버스",
            "리무진공항버스",
            "좌석형공항버스",
            "일반형공항버스",
        ],
    )
)


def entry(m):
    return dict(
        provider="GBIS",
        region="경기도",
        city=m["adminNm"][3:].strip(),
        id=m["routeId"],
        no=m["routeNm"],
        kind=types.get(str(m["routeTp"])),
    )


def search(number, check):
    seen = set()
    for q in [number] if number else "0123456789MGPABCHN":
        page = 1
        while True:
            check()
            data = fetch(
                URL,
                dict(
                    cmd="searchAllJson",
                    searchKeyword=q,
                    pageOfRoute=page,
                    pageOfBus=1,
                    pageOfSubway=1,
                    pageOfPOI=1,
                    searchGubun="route",
                    routeNameType="number" if q[0].isdigit() else "string",
                ),
            )["result"]["busRoute"]
            for m in data["list"] or []:
                if m["adminNm"].startswith("경기도") and m["routeId"] not in seen:
                    seen.add(m["routeId"])
                    yield entry(m)
            if page * 10 >= int(data["totalCount"]):
                break
            page += 1


def pt(p):
    return [
        math.degrees(math.atan(math.sinh(float(p["lat"]) / 6378137))),
        math.degrees(float(p["lon"]) / 6378137),
    ]


def collect(r):
    def get(cmd):
        return fetch(URL, dict(cmd=cmd, routeId=r["id"]))["result"]["gg"]

    a = get("searchRouteJson")
    g = get("searchMapLineJson")
    m = a["route"]
    if m["routeId"] != r["id"] or not m["adminNm"].startswith("경기도"):
        raise Problem("관할 또는 ID 불일치")
    dirs = []
    for d in ["up", "down"]:
        stops = [
            stop(s["stationId"], s["stationNm"], *pt(s))
            for s in (a.get(d) or {}).get("list", [])
            if str(s["stationTp"]) != "6"
            and not re.search(r"\((경유|미정차)\)", s["stationNm"])
        ]
        if stops:
            dirs.append(
                dict(
                    direction=d,
                    stops=stops,
                    path=[pt(p) for p in (g.get(d + "Line") or {}).get("list", [])],
                )
            )
    return finish(
        r,
        URL,
        "이용허락범위 제한 없음 · 경기도 경기버스정보",
        dirs,
        operator=m.get("companyNm"),
        no=m["routeNm"],
        city=m["adminNm"][3:].strip(),
        kind=types.get(str(a.get("routeTypeCd")), r.get("kind")),
        schedule={
            k: m.get(k)
            for k in [
                "upFirstTime",
                "upLastTime",
                "downFirstTime",
                "downLastTime",
                "peekAlloc",
                "npeekAlloc",
                "minHead",
                "maxHead",
                "turnSeq",
                "stStaNm",
                "edStaNm",
            ]
        },
    )
