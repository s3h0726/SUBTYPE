import base64
import gzip
import json
from collections import Counter, defaultdict
from pathlib import Path

REGIONS = dict(
    zip(
        [
            "서울특별시",
            "부산광역시",
            "대구광역시",
            "인천광역시",
            "광주광역시",
            "대전광역시",
            "울산광역시",
            "세종특별자치시",
            "경기도",
            "강원특별자치도",
            "충청북도",
            "충청남도",
            "전북특별자치도",
            "전라남도",
            "경상북도",
            "경상남도",
            "제주특별자치도",
        ],
        [
            "seoul",
            "busan",
            "daegu",
            "incheon",
            "gwangju",
            "daejeon",
            "ulsan",
            "sejong",
            "gyeonggi",
            "gangwon",
            "chungbuk",
            "chungnam",
            "jeonbuk",
            "jeonnam",
            "gyeongbuk",
            "gyeongnam",
            "jeju",
        ],
    )
)


def read(p):
    return json.loads(p.read_text("utf-8-sig"))


def payload(root, item):
    p = (root / item["lazySource"]).resolve()
    if not p.is_relative_to(root.resolve()):
        raise ValueError()
    x = read(p)
    if x.get("encoding"):
        x = json.loads(gzip.decompress(base64.b64decode(x["data"])))
    return x["route"]


def journeys(x):
    return x.get("verifiedJourneys") or x.get("draftJourneys") or []


class Catalog:
    def __init__(self, root):
        self.root = Path(root)
        self.ids = {}
        self.numbers = defaultdict(list)
        self.routes = {}
        self.count = Counter()
        rows = read(self.root / "data/kr/generated/index.json")["routes"]
        cc = self.root / "js/chuncheon-game-index.js"
        if cc.exists():
            rows += json.loads(
                cc.read_text("utf8").split("TRT_CHUNCHEON_GAME=")[1].strip().rstrip(";")
            )
        table = self.root / "data/editor-overrides.json"
        names = read(table) if table.exists() else {}
        for x in rows:
            if label := names.get("lines", {}).get(x["id"]):
                x["line"]["ko"] = label
            if op := names.get("operators", {}).get(x.get("operatorId")):
                x["operator"]["ko"] = op
            self.routes[x["id"]] = x
            if x["mode"] not in ("bus", "village_bus", "express_bus", "brt"):
                continue
            area = x.get("regionKo")
            self.count[area] += 1
            city = "춘천시" if "chuncheon-" in x["id"] else x.get("municipalityKo")
            x["_city"] = city
            self.numbers[
                area, str(x.get("originalRouteNumber") or x.get("routeNumber"))
            ].append(x)
            for uid in (
                [
                    x["id"].split("-")[-1],
                    x.get("sourceRouteId"),
                    x.get("operationalEvidence", {}).get("routeId"),
                ]
                + list(x.get("sourceRouteIds") or [])
                + [s.get("routeId") for s in x.get("sourceRefs", [])]
            ):
                if uid:
                    self.ids[area, str(uid)] = x

    def match(self, r):
        exact = self.ids.get((r["region"], r["id"]))
        if exact:
            return exact, True
        for x in self.numbers.get((r["region"], r["no"]), []):
            if (
                r.get("city")
                and x["_city"]
                and r["city"] != x["_city"]
                and x["_city"] != r["region"]
            ):
                continue
            return x, False
        return None, False

    def compare(self, r, route):
        x, exact = self.match(r)
        if not x:
            return "신규", ""
        if not exact:
            return "중복 의심", x["id"]
        old = payload(self.root, x)

        def signature(y):
            return [
                (
                    [
                        (
                            s.get("sourceStopId") or s["id"],
                            s["ko"],
                            round(s["latitude"], 5),
                            round(s["longitude"], 5),
                        )
                        for s in j["stations"]
                    ],
                    [[round(v, 5) for v in p] for p in j["geometry"]],
                )
                for j in journeys(y)
            ]

        diff = [
            k
            for k in ("operator", "routeNumber", "categoryKo")
            if route.get(k) != x.get(k)
        ]
        if signature(route) != signature(old):
            diff.append("정류장·경로")
        return ("변경", ", ".join(diff)) if diff else ("동일", x["id"])
