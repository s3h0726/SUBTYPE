from .net import Problem, fetch, finish, stop

URL = "https://ccbus.chuncheon.go.kr/rest/api/v1/rbs/"


def search():
    for m in fetch(URL + "operation/routes"):
        if m["useYn"] == "Y":
            yield dict(
                provider="춘천 BIS",
                region="강원특별자치도",
                city="춘천시",
                id=str(m["entityId"]),
                no=m["routeName"],
                kind=m["routeTypeName"],
                turn=m["turnStationName"],
            )


def collect(r):
    rid = r["id"]
    rows = sorted(
        fetch(URL + "route-station", params={"entity.routeId": rid}),
        key=lambda s: s["stationOrder"],
    )
    links = fetch(URL + "route/section/link/all", params={"entity.entityId": rid})[
        "features"
    ]
    if any(str(s["routeId"]) != rid for s in rows):
        raise Problem("춘천 ID 불일치")
    dirs = []
    for d in dict.fromkeys(s["directionType"] for s in rows):
        stops = [
            stop(s["stationId"], s["stationName"], s["latitude"], s["longitude"])
            for s in rows
            if s["directionType"] == d and s["useYn"] == "Y"
        ]
        path = []
        for f in sorted(links, key=lambda f: f["properties"]["linkOrder"]):
            if f["properties"]["direction"] != d:
                continue
            for line in f["geometry"]["coordinates"]:
                pts = [p[::-1] for p in line]
                if path and pts[0] != path[-1]:
                    raise Problem("춘천 도로 링크 단절")
                path.extend(pts)
        dirs.append(dict(direction=d, path=path, stops=stops))
    return finish(r, URL + "operation/routes", "", dirs)
