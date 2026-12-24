from .net import fetch, finish, stop, Problem

URL = "https://bis.sokcho.go.kr/search/route"


def search():
    for m in fetch(URL, params=dict(keyword="", sigungu="", orgCd=""))["list"]:
        company = m.get("companyNm") or ""
        if not company.startswith("속초-"):
            continue
        yield dict(
            provider="속초 BIS",
            region="강원특별자치도",
            city="속초시",
            id=m["routeId"],
            no=m["routeNm"].replace("(마을)", "").strip(),
            operator=company,
            kind="마을버스" if "(마을)" in m["routeNm"] else None,
        )


def collect(r):
    x = fetch(URL + "/map", params={"routeId": r["id"]})
    if not x["draw"] or any(p["routeId"] != r["id"] for p in x["draw"]):
        raise Problem("속초 경로 확인 필요")
    rows = sorted(x["list"], key=lambda s: int(s["stationOrder"]))
    turn = int(rows[0]["turnSeq"])
    if not 1 < turn < len(rows):
        raise Problem("회차점 확인 필요")
    dirs = []
    for d, group in [("up", rows[:turn]), ("down", rows[turn:])]:
        dirs.append(
            dict(
                direction=d,
                path=[],
                stops=[
                    stop(s["stationId2"], s["stationNm"], s["vertexY"], s["vertexX"])
                    for s in group
                    if "미정차" not in s["stationNm"]
                ],
            )
        )
    return finish(
        r,
        URL + "/map",
        "",
        dirs,
        turn=turn,
        combined=[[p["vertexY"], p["vertexX"]] for p in x["draw"]],
        schedule={k: rows[0].get(k) for k in ["firstTime", "lastTime"]},
    )
