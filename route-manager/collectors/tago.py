from urllib.parse import unquote

from core.database import secret

from .net import Problem, fetch, finish, stop

URL = "https://apis.data.go.kr/1613000/BusRouteInfoInqireService/"


def pages(method, check, **kw):
    key = secret()
    if not key:
        raise Problem("환경설정에서 TAGO 키 입력 필요")
    for page in range(1, 10001):
        check()
        a = fetch(
            URL + method,
            params=dict(
                serviceKey=unquote(key), _type="json", pageNo=page, numOfRows=500, **kw
            ),
        )["response"]
        if str(a["header"]["resultCode"]) not in ["00", "0"]:
            raise Problem("TAGO 인증 또는 호출량 확인")
        b = a["body"]
        items = (b.get("items") or {}).get("item", [])
        yield from (items if isinstance(items, list) else [items])
        if method == "getCtyCodeList" or page * int(b["numOfRows"]) >= int(
            b["totalCount"]
        ):
            break


def search(check, city, region, no):
    for c in pages("getCtyCodeList", check):
        name = c["cityname"]
        if city and not any(x in name for x in city):
            continue
        code = str(c["citycode"])
        area = {
            "11": "서울특별시",
            "21": "부산광역시",
            "22": "대구광역시",
            "23": "인천광역시",
            "24": "광주광역시",
            "25": "대전광역시",
            "26": "울산광역시",
            "29": "세종특별자치시",
            "31": "경기도",
            "32": "강원특별자치도",
            "33": "충청북도",
            "34": "충청남도",
            "35": "전북특별자치도",
            "36": "전라남도",
            "37": "경상북도",
            "38": "경상남도",
            "39": "제주특별자치도",
        }.get(code[:2], "")
        if region and not any(x in area for x in region):
            continue
        for m in pages(
            "getRouteNoList", check, cityCode=code, **({"routeNo": no} if no else {})
        ):
            yield dict(
                provider="TAGO",
                id=str(m["routeid"]),
                no=str(m["routeno"]),
                city=name,
                region=area,
                code=code,
                kind=m.get("routetp"),
                schedule={
                    k: m.get(k)
                    for k in [
                        "startnodenm",
                        "endnodenm",
                        "startvehicletime",
                        "endvehicletime",
                        "intervaltime",
                    ]
                },
            )


def collect(r):
    rows = sorted(
        pages(
            "getRouteAcctoThrghSttnList",
            lambda: None,
            cityCode=r["code"],
            routeId=r["id"],
        ),
        key=lambda s: int(s["nodeord"]),
    )
    dirs = []
    for d in dict.fromkeys(s.get("updowncd") for s in rows):
        dirs.append(
            dict(
                direction=str(d) if d is not None else "",
                path=[],
                stops=[
                    stop(s["nodeid"], s["nodenm"], s["gpslati"], s["gpslong"])
                    for s in rows
                    if s.get("updowncd") == d
                ],
            )
        )
    return finish(r, URL + "getRouteAcctoThrghSttnList", "", dirs)
