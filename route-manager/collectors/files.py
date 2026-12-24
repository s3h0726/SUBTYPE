"""Local, read-only file inputs. No remote resource resolution."""

from collections import defaultdict
from dataclasses import dataclass
from datetime import date, datetime
from pathlib import Path
import csv, io, json, re, zipfile
from itertools import islice
from defusedxml.ElementTree import fromstring
from .local_bis import COLUMNS, KOREAN
from .net import Problem
from core.catalog import REGIONS

EXT = {".csv", ".tsv", ".xlsx", ".json", ".xml", ".geojson"}
LABEL = dict(zip(COLUMNS, KOREAN))
MORE = {
    "region": "시도 시도명 광역시도 광역자치단체 관할지역 province regionKo",
    "city": "시군구명 시군 시군명 관할시군 행정구역 municipalityKo cityname",
    "id": "노선아이디 노선식별자 공식노선ID routeId route_id busRouteId 노선고유번호",
    "no": "번호 버스번호 노선명 routeNo routeNumber routeNm busRouteNm route_short_name",
    "name": "노선한글명 표시명 한글노선명 route_long_name",
    "operator": "운수사 운송회사 업체명 운수업체 운수회사명 회사명 operatorName companyNm corpNm",
    "kind": "유형 노선유형 노선종류 노선분류 버스유형 categoryKo routeTypeNm routeTpNm",
    "direction": "운행방향 방면 상하행 상하행구분 방향구분 directionId upDown updowncd dir",
    "order": "정류장순서 정류소순서 정류장순번 정류소순번 순번 정차순서 stationOrd stationOrder sequence stop_sequence nodeord seq",
    "stopId": "정류소ID 정류소아이디 정류장아이디 정류장번호 stationId nodeid sourceStopId",
    "stopName": "정류소명 정류장 정류장이름 stationNm stationName nodeNm stnName",
    "lat": "위도좌표 정류장위도 latitude gpsLati posY stop_lat",
    "lon": "경도좌표 정류장경도 longitude lng gpsLong posX stop_lon",
    "url": "자료출처 출처URL sourceUrl",
    "license": "이용허락범위 라이선스 이용허락",
    "sourceDate": "기준일 데이터기준일자 운행확인일 checkedAt",
    "color": "노선색상 RGB 노선색",
    "path": "도로경로 경로좌표 노선형상 geometry shape polyline",
}


def norm(v):
    return re.sub(r"[\s_().-]", "", str(v)).lower()


ALIASES = {
    norm(alias): col
    for col, label in LABEL.items()
    for alias in [col, label, *MORE[col].split()]
}
PROVINCES = dict(
    zip(
        "서울 부산 대구 인천 광주 대전 울산 세종 경기 강원 충북 충남 전북 전남 경북 경남 제주".split(),
        REGIONS,
    )
)
PROVINCES.update({"강원도": "강원특별자치도", "전라북도": "전북특별자치도"})


def clean(v):
    if isinstance(v, datetime):
        return v.date().isoformat()
    if isinstance(v, date):
        return v.isoformat()
    if isinstance(v, float) and v.is_integer():
        return str(int(v))
    if isinstance(v, (list, dict)):
        return v
    return "" if v is None else str(v).strip()


@dataclass
class Table:
    title: str
    headers: list
    rows: list
    mapping: dict
    mode: str = "정류장"

    def data(self, row):
        return {field: clean(row.get(h)) for h, field in self.mapping.items() if field}


def table(title, rows, mode=None):
    headers = list(dict.fromkeys(k for row in rows for k in row))
    if (
        not headers
        or len(headers) > 256
        or any(not isinstance(k, str) for k in headers)
    ):
        raise Problem("제목 행이 없거나 열이 너무 많습니다")
    mapping = {k: ALIASES.get(norm(k), "") for k in headers}
    fields = set(mapping.values())
    if not mode:
        mode = (
            "정류장"
            if "stopId" in fields or "stopName" in fields
            else "경로점"
            if {"lat", "lon", "order"} <= fields
            else "경로선"
            if "path" in fields
            else "노선 정보"
            if "id" in fields
            else "정류장"
        )
    return Table(title, headers, rows, mapping, mode)


def matrix(title, lines, check):
    it = iter(lines)
    first = list(islice(it, 15))
    if not first:
        return None
    index = max(
        range(len(first)), key=lambda i: sum(norm(x) in ALIASES for x in first[i])
    )
    names = [str(clean(k)) or f"열 {j + 1}" for j, k in enumerate(first[index])]
    if len(names) != len(set(names)):
        raise Problem("같은 이름의 열이 두 개 이상 있습니다")
    from itertools import chain

    data = []
    for i, line in enumerate(chain(first[index + 1 :], it)):
        if i % 1000 == 0:
            check()
        if all(v is None or v == "" for v in line):
            continue
        if len(line) > len(names):
            raise Problem(f"{i + index + 2}행의 열 개수를 확인하세요")
        data.append(dict(zip(names, line)))
    if data:
        return table(title, data)


def geo_path(obj):
    if isinstance(obj, str):
        obj = json.loads(obj)
    if isinstance(obj, dict):
        if obj.get("type") == "Feature":
            obj = obj["geometry"]
        if obj.get("type") != "LineString":
            raise Problem("방향마다 LineString 하나가 필요합니다")
        return [[float(v[1]), float(v[0])] for v in obj["coordinates"]]
    return [[float(y), float(x)] for y, x in obj]


def documents(p, check):
    if isinstance(p, str):
        yield matrix(
            "붙여넣은 표",
            csv.reader(
                io.StringIO(p.lstrip("\ufeff")), delimiter="\t" if "\t" in p else ","
            ),
            check,
        )
        return
    p = Path(p)
    ext = p.suffix.lower()
    if ext not in EXT:
        raise Problem("지원하지 않는 파일 형식")
    if p.stat().st_size > 300 * 1024 * 1024:
        raise Problem("파일을 300MB 이하로 나눠 주세요")
    if ext == ".xlsx":
        from openpyxl import load_workbook

        with zipfile.ZipFile(p) as z:
            if sum(i.file_size for i in z.infolist()) > 600 * 1024 * 1024:
                raise Problem("통합 문서를 나눠 주세요")
        wb = load_workbook(p, read_only=True, data_only=True, keep_links=False)
        try:
            for sheet in wb:
                if sheet.sheet_state != "visible":
                    continue
                if (sheet.max_column or 0) > 256:
                    raise Problem("시트에서 사용할 열만 남겨 주세요")
                yield matrix(p.name + " / " + sheet.title, sheet.values, check)
        finally:
            wb.close()
        return
    raw = p.read_bytes()
    try:
        s = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        s = raw.decode("cp949")
    if ext in (".tsv", ".csv"):
        csv.field_size_limit(16 * 1024 * 1024)
        yield matrix(
            p.name,
            csv.reader(io.StringIO(s), delimiter="\t" if ext == ".tsv" else ","),
            check,
        )
    elif ext == ".xml":
        rows = [
            {c.tag.split("}")[-1]: c.text for c in item}
            for item in fromstring(s).iter()
            if item.tag.split("}")[-1] in ("item", "row")
        ]
        yield table(p.name, rows)
    else:
        obj = json.loads(s)
        if isinstance(obj, dict) and obj.get("type") in (
            "Feature",
            "FeatureCollection",
        ):
            parts = defaultdict(list)
            for f in obj["features"] if obj["type"] == "FeatureCollection" else [obj]:
                g = f["geometry"]
                r = dict(f.get("properties") or {})
                if g["type"] == "Point":
                    r.update(lon=g["coordinates"][0], lat=g["coordinates"][1])
                    parts["정류장"].append(r)
                else:
                    r.update(path=geo_path(g))
                    parts["경로선"].append(r)
            for mode, rows in parts.items():
                yield table(p.name + " / " + mode, rows, mode)
            return
        if isinstance(obj, dict):
            for k in ("response", "body", "items", "item", "rows", "data", "routes"):
                if isinstance(obj, dict) and k in obj:
                    obj = obj[k]
        if isinstance(obj, dict):
            obj = [obj]
        if not isinstance(obj, list) or not all(isinstance(row, dict) for row in obj):
            raise Problem("JSON은 행 목록 형식이어야 합니다")
        if any("verifiedJourneys" in r or "dirs" in r for r in obj):
            yield table(p.name, flatten_routes(obj), "정류장")
        else:
            yield table(p.name, obj)


def flatten_routes(routes):
    result = []
    for r in routes:
        dirs = r.get("verifiedJourneys") or r.get("dirs")
        if (
            not dirs
            or r.get("estimate")
            or r.get("mode", "bus") not in ("bus", "village_bus", "express_bus", "brt")
        ):
            raise Problem("공식 버스 운행계통과 경로를 확인하세요")
        refs = r.get("sourceRefs") or [{}]
        ev = r.get("operationalEvidence") or {}
        op = r.get("operator")
        meta = dict(
            id=r.get("sourceRouteId")
            or ev.get("routeId")
            or refs[0].get("routeId")
            or r.get("id"),
            no=r.get("originalRouteNumber") or r.get("routeNumber") or r.get("no"),
            region=r.get("regionKo") or r.get("region"),
            city=r.get("municipalityKo") or r.get("city"),
            name=(r.get("line") or {}).get("ko") or r.get("name"),
            operator=op.get("ko") if isinstance(op, dict) else op,
            kind=r.get("categoryKo") or r.get("kind"),
            color=r.get("color"),
            license=r.get("license") or refs[0].get("license"),
            url=r.get("url") or refs[0].get("url"),
            sourceDate=str(r.get("sourceDate") or ev.get("checkedAt") or "")[:10],
        )
        for d in dirs:
            if (
                d.get("extra")
                or (d.get("geometryEvidence") or {}).get("kind") == "reviewed-estimate"
            ):
                raise Problem("추정 경로는 자동 등록할 수 없습니다")
            ss = d.get("stations") or d.get("stops")
            if not ss:
                raise Problem("방향별 정류장 누락")
            for i, s in enumerate(ss, 1):
                result.append(
                    dict(
                        meta,
                        direction=d.get("directionId", d.get("direction")),
                        order=i,
                        stopId=s.get("sourceStopId") or s.get("id"),
                        stopName=s.get("ko") or s.get("name"),
                        lat=s.get("latitude", s.get("lat")),
                        lon=s.get("longitude", s.get("lon")),
                        path=(d.get("geometry") or d.get("path")) if i == 1 else None,
                    )
                )
    return result


def inspect(sources, check):
    tables = []
    issues = []
    for i, p in enumerate(sources, 1):
        check()
        try:
            loaded = [x for x in documents(p, check) if x]
            if not loaded:
                raise Problem("데이터 행이 없습니다")
            tables.extend(loaded)
        except InterruptedError:
            raise
        except Exception as e:
            issues.append(
                f"{i}번째 파일 · "
                + (
                    str(e)
                    if isinstance(e, Problem)
                    else "파일 형식, 잠금 또는 인코딩을 확인하세요"
                )
            )
    return dict(tables=tables, issues=issues)


def combine(tables, defaults, check, issue):
    # Join optional metadata and road coordinates by region, official ID and direction.
    groups = defaultdict(list)
    aux = []
    areas = defaultdict(set)
    bad = set()
    for ti, t in enumerate(tables, 1):
        if t.mode == "제외":
            continue
        for n, raw in enumerate(t.rows, 2):
            if n % 500 == 0:
                check()
            r = t.data(raw)
            rid = str(r.get("id") or "")
            if not rid:
                raise Problem(f"{ti}번째 표 {n}행 · 노선 ID 없음")
            region = r.get("region") or defaults.get("region", "")
            region = PROVINCES.get(region, region)
            r.update(id=rid, region=region)
            if region:
                areas[rid].add(region)
            if t.mode == "정류장":
                groups[region, rid].append(r)
            else:
                aux.append((t.mode, r))
    if not groups:
        raise Problem("정류장 표를 한 개 이상 선택하세요")
    for region, rid in list(groups):
        if not region:
            if len(areas[rid]) != 1:
                raise Problem("광역자치단체를 공통값에서 선택해 주세요")
            area = next(iter(areas[rid]))
            for r in groups.pop((region, rid)):
                r["region"] = area
                groups[area, rid].append(r)
    metadata = defaultdict(dict)
    paths = defaultdict(list)
    points = defaultdict(list)
    for mode, r in aux:
        rid = r["id"]
        area = r["region"]
        if not area:
            if len(areas[rid]) != 1:
                raise Problem("여러 지역에 같은 ID가 있어 광역 열이 필요합니다")
            area = next(iter(areas[rid]))
        k = area, rid
        if k not in groups:
            issue("정류장과 연결되지 않은 보조 자료가 있습니다")
            continue
        if mode == "노선 정보":
            for name, val in r.items():
                if not val or name in ("region", "id"):
                    continue
                if name in metadata[k] and metadata[k][name] != val:
                    bad.add(k)
                metadata[k][name] = val
            continue
        d = r.get("direction", "")
        if mode == "경로점":
            points[k, d].append(r)
        else:
            paths[k, d].append(r.get("path"))
    for k, rows in list(groups.items()):
        check()
        try:
            if k in bad:
                raise Problem("노선 정보 충돌")
            for name, val in metadata[k].items():
                if rows[0].get(name) and rows[0][name] != val:
                    raise Problem("보조 표와 노선 정보 불일치")
                rows[0][name] = val
            for name, val in defaults.items():
                if val and not any(r.get(name) for r in rows):
                    rows[0][name] = val
            dirs = defaultdict(list)
            for r in rows:
                dirs[r.get("direction")].append(r)
                if r.get("path"):
                    r["path"] = geo_path(r["path"])
            for d, stops in dirs.items():
                links = paths.pop((k, d), [])
                pts = points.pop((k, d), [])
                if pts:
                    ordered = sorted(
                        (int(v["order"]), float(v["lat"]), float(v["lon"])) for v in pts
                    )
                    if len({x[0] for x in ordered}) != len(ordered):
                        raise Problem("경로점 순번 중복")
                    links.append([[a, b] for _, a, b in ordered])
                if links:
                    if len(links) != 1 or any(s.get("path") for s in stops):
                        raise Problem("방향별 경로가 중복됩니다")
                    stops[0]["path"] = geo_path(links[0])
        except (TypeError, KeyError, ValueError, IndexError, Problem) as e:
            issue(
                f"{k[0]} · ID {k[1][:36]} · "
                + (str(e) if isinstance(e, Problem) else "경로 형식 확인")
            )
            del groups[k]
    for k, d in set(paths) | set(points):
        if k in groups:
            issue(f"{k[0]} · 경로와 정류장의 방향 표기 불일치")
            del groups[k]
    return groups
