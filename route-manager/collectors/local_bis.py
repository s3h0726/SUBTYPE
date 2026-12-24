import csv
import json

from defusedxml.ElementTree import parse

from .net import Problem, finish, stop


import io
from datetime import date

COLUMNS = "region city id no name operator kind direction order stopId stopName lat lon url license sourceDate color path".split()
KOREAN = "광역 시군구 노선ID 노선번호 한글명 운수회사 분류 방향 순서 정류장ID 정류장명 위도 경도 출처 이용조건 확인일 색상 경로".split()
ALIASES = dict(zip(KOREAN, COLUMNS))


def rows(p):
    if isinstance(p, str):
        return list(
            csv.DictReader(
                io.StringIO(p.lstrip("\ufeff")), delimiter="\t" if "\t" in p else ","
            )
        )
    if p.suffix.lower() == ".xml":
        return [{c.tag: c.text for c in e} for e in parse(p).iter("item")]
    if p.suffix.lower() == ".json":
        return json.loads(p.read_text("utf-8-sig"))
    with p.open(encoding="utf-8-sig", newline="") as f:
        return list(
            csv.DictReader(f, delimiter="\t" if p.suffix.lower() == ".tsv" else ",")
        )


def group(sources, check, issue):
    groups = {}
    for index, p in enumerate(sources, 1):
        check()
        try:
            data = rows(p)
        except Exception:
            issue(f"파일 {index} 읽기 실패")
            continue
        for line, raw in enumerate(data, 2):
            if line % 500 == 0:
                check()
            try:
                row = {
                    ALIASES.get(k.strip(), k.strip()): (
                        v.strip() if isinstance(v, str) else v
                    )
                    for k, v in raw.items()
                }
                k = (row["region"], str(row["id"] or ""))
                if not all(k):
                    raise ValueError()
                groups.setdefault(k, []).append(row)
            except Exception:
                issue(f"파일 {index} · {line}행 지역 또는 ID 확인")
    return groups


def candidate(k, records):
    region, rid = k
    directions = {}
    meta = {}
    for row in records:
        for name in "city no operator kind name url license sourceDate color".split():
            if row.get(name) not in (None, ""):
                if name in meta and meta[name] != str(row[name]):
                    raise Problem("노선 정보 불일치 · " + name)
                meta[name] = str(row[name])
        if any(
            not str(row.get(k) or "").strip()
            for k in ("stopId", "stopName", "lat", "lon", "order")
        ):
            raise Problem("정류장 ID·이름·순서·좌표 누락")
        if not str(row.get("direction", "")).strip():
            raise Problem("방향 누락")
        directions.setdefault(str(row["direction"]), []).append(row)
    if meta.get("sourceDate") and date.fromisoformat(meta["sourceDate"]) > date.today():
        raise Problem("운행 근거 날짜 확인")
    if meta.get("color") and len(meta["color"]) == 6:
        meta["color"] = "#" + meta["color"]
    url = meta.pop("url", "")
    if any(c in url for c in "?#@"):
        raise Problem("인증 정보 없는 URL 필요")
    dirs = []
    for direction, items in directions.items():
        items.sort(key=lambda x: int(x["order"]))
        if len({int(i["order"]) for i in items}) != len(items):
            raise Problem("정류장 순번 중복")
        paths = [m["path"] for m in items if m.get("path")]
        if len(paths) > 1:
            raise Problem("방향당 경로 한 개만 입력")
        path = paths[0] if paths else []
        if isinstance(path, str):
            path = json.loads(path)
        stops = [stop(s["stopId"], s["stopName"], s["lat"], s["lon"]) for s in items]
        if not all(
            32 <= s["lat"] <= 39.5 and 124 <= s["lon"] <= 132 for s in stops
        ) or not all(32 <= y <= 39.5 and 124 <= x <= 132 for y, x in path):
            raise Problem("국내 위경도 확인")
        dirs.append(dict(direction=direction, stops=stops, path=path))
    return finish(
        dict(meta, provider="공공파일", id=rid, region=region),
        url,
        meta.pop("license", ""),
        dirs,
    )
