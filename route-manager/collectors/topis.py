from itertools import groupby

from .net import Problem, fetch, finish, stop

URL = "https://topis.seoul.go.kr/map/busMap/"


def entry(m):
    return dict(
        provider="TOPIS",
        region="서울특별시",
        city="서울특별시",
        id=m["sourceRouteId"],
        no=m["routeNumber"],
        operator="·".join(m.get("operatorNamesKo", [])),
        kind="·".join(m.get("officialCategoriesKo", [])),
    )


def collect(r):
    rid = r["id"]
    rows = sorted(
        fetch(
            URL + "selectBusLineStnXMLList.do",
            dict(routId=rid, url="/getBusPosByRtidDetourAt", url2="/getStaionByRoute"),
        )["rows"],
        key=lambda s: int(s["stationOrd"]),
    )
    shape = fetch(URL + "selectBusLineList.do", dict(routId=rid))["rows"]
    if not rows or any(str(x["routeId"]) != rid for x in rows + shape):
        raise Problem("TOPIS ID 불일치")
    dirs = []
    for d, ss in groupby(rows, lambda s: s["dir"]):
        dirs.append(
            dict(
                direction=d,
                stops=[
                    stop(
                        s["stnId"],
                        s["stnName"],
                        s["posY"],
                        s["posX"],
                        s.get("guganLen"),
                    )
                    for s in ss
                ],
                path=[],
            )
        )
    return finish(
        r,
        URL + "selectBusLineList.do",
        "서울특별시 공공데이터 출처표시",
        dirs,
        combined=[[float(p["posY"]), float(p["posX"])] for p in shape],
        no=rows[0]["routNm"],
        turn=rows[0].get("turnPlaceStationId"),
    )
