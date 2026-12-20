"""SUBTYPE OSM bus route collector. Python 3.8+, standard library only."""
import json
import os
import time
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

BASE = Path(__file__).resolve().parent
OUT = BASE / "osm_output"
CACHE = BASE / "osm_cache_v3"
SERVERS = [
    "https://overpass-api.de/api/interpreter",
    "https://maps.vk.com/osm/tools/overpass/api/interpreter",
]
CUSTOM = os.getenv("OVERPASS_URL", "").strip()
if CUSTOM:
    SERVERS = [CUSTOM]
LOG = BASE / "osm_collect.log"

def log(msg):
    print(msg, flush=True)
    with LOG.open("a", encoding="utf-8") as f:
        f.write(str(msg) + "\n")

def atomic(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    tmp.replace(path)

def request(query):
    last = None
    for attempt, url in enumerate(SERVERS):
        log(f"  서버 연결 {attempt+1}/{len(SERVERS)}: {url}")
        time.sleep(2)
        try:
            req = Request(url, data=urlencode({"data": query}).encode(),
                          headers={"User-Agent": "SUBTYPE-OSM-collector/3.0",
                                   "Accept": "application/json"})
            with urlopen(req, timeout=65) as resp:
                data = json.load(resp)
            if data.get("remark"):
                raise RuntimeError(data["remark"])
            if not isinstance(data.get("elements"), list):
                raise RuntimeError("응답에 elements가 없음")
            return data
        except HTTPError as e:
            last = e
            log(f"  HTTP {e.code}: {e.reason}")
            if e.code == 429:
                raise RuntimeError("요청 한도 초과. 잠시 후 다시 실행하세요.") from e
            if e.code not in (500, 502, 503, 504):
                raise
        except (URLError, TimeoutError, ValueError, RuntimeError) as e:
            last = e
            log(f"  연결/응답 오류: {e}")
        if attempt + 1 < len(SERVERS):
            log("  10초 후 대체 서버 시도")
            time.sleep(10)
    raise RuntimeError(f"서버 요청 실패: {last}")

def get_ids(name, area, bbox="", fetch=request):
    path = CACHE / f"{name}.json"
    if path.is_file():
        ids = json.loads(path.read_text(encoding="utf-8"))
        if isinstance(ids, list) and all(isinstance(i, int) for i in ids):
            log(f"  저장된 목록 사용: {len(ids)}개")
            return ids
    q = f'[out:json][timeout:45];{area}->.a;.a out ids;relation(area.a){bbox}["type"="route"]["route"="bus"];out ids;'
    data = fetch(q)
    if not any(e.get("type") == "area" for e in data["elements"]):
        raise RuntimeError("OSM 행정구역을 찾지 못함")
    ids = sorted({e["id"] for e in data["elements"] if e.get("type") == "relation"})
    atomic(path, ids)
    return ids

def export_relation(r):
    if r.get("type") != "relation" or r.get("tags", {}).get("route") != "bus":
        raise ValueError("버스 노선 관계가 아님")
    parts = []
    for m in r.get("members", []):
        if m.get("type") != "way" or m.get("role", "").startswith(("stop", "platform")):
            continue
        g = m.get("geometry") or []
        if len(g) < 2 or any(not isinstance(p, dict) or "lat" not in p or "lon" not in p for p in g):
            raise ValueError(f"도로 {m.get('ref')} 좌표 누락")
        parts.append([[p["lon"], p["lat"]] for p in g])
    if not parts:
        raise ValueError("도로 좌표 없음")
    rid = r["id"]
    return {"type": "Feature", "geometry": {"type": "MultiLineString", "coordinates": parts},
            "properties": {"osmRelationId": rid, "tags": r["tags"],
                "source": f"https://www.openstreetmap.org/relation/{rid}",
                "attribution": "© OpenStreetMap contributors", "license": "ODbL",
                "status": "unverified", "members": r["members"]}}

def collect_ids(ids, fetch=request):
    done = failed = skipped = 0
    pending = []
    for rid in sorted(set(ids)):
        p = OUT / f"osm-{rid}.geojson"
        if p.is_file():
            try:
                saved = json.loads(p.read_text(encoding="utf-8"))
                if saved["properties"]["osmRelationId"] == rid and saved["geometry"]["coordinates"]:
                    skipped += 1
                    continue
            except (OSError, ValueError, KeyError, TypeError):
                pass
        pending.append(rid)
    for start in range(0, len(pending), 10):
        batch = pending[start:start+10]
        log(f"  도로 형상 수집 {start+1}~{start+len(batch)} / {len(pending)}")
        try:
            q = '[out:json][timeout:45];relation(id:' + ','.join(map(str, batch)) + ');out geom;'
            data = fetch(q)
            found = {r["id"]: r for r in data["elements"] if r.get("type") == "relation"}
        except Exception as e:
            log(f"  묶음 실패: {batch}: {e}")
            failed += len(batch)
            # A failing server should not trigger a long sequence of extra requests.
            return done, skipped, failed + len(pending)-start-len(batch)
        for rid in batch:
            try:
                feature = export_relation(found[rid])
                atomic(OUT / f"osm-{rid}.geojson", feature)
                done += 1
                log(f"  저장 완료: {rid} / {feature['properties']['tags'].get('ref', '')}")
            except Exception as e:
                failed += 1
                log(f"  노선 {rid} 미저장: {e}")
    return done, skipped, failed

def run(choice, fetch=request):
    kr = 'area["ISO3166-1"="KR"]["admin_level"="2"]'
    if choice == "1":
        areas = [("miryang", 'area["boundary"="administrative"]["name"="밀양시"]', "")]
    else:
        areas = [(f"kr_{s}_{w}", kr, f"({s},{w},{s+2},{w+2})")
                 for s in (32,34,36,38) for w in (124,126,128,130)]
    ids = set()
    region_fail = 0
    for i,(name,area,bbox) in enumerate(areas,1):
        log(f"[{i}/{len(areas)}] 노선 목록 조회: {name}")
        try:
            ids.update(get_ids(name,area,bbox,fetch))
        except Exception as e:
            log(f"  지역 조회 실패: {e}")
            region_fail = len(areas)-i+1
            break
    log(f"중복 제거 후 노선 관계: {len(ids)}개")
    if not ids and region_fail == 0:
        log("OSM 등록 노선 없음. TAGO에는 노선이 있어도 OSM에는 없을 수 있습니다.")
    done, skipped, failed = collect_ids(ids,fetch) if ids else (0,0,0)
    log(f"종료: 신규 {done}, 기존 {skipped}, 미처리 노선 {failed}, 미완료 지역 {region_fail}")
    log(f"저장 폴더: {OUT}")
    return int(bool(failed or region_fail))

def main():
    log("\n=== SUBTYPE OSM 수집기 V3 ===")
    log("1. 밀양시 수집 (추천)")
    log("2. 전국 분할 수집 (자가 Overpass 서버 권장)")
    log("0. 종료")
    choice = input("선택 [1]: ").strip() or "1"
    if choice == "0":
        return 0
    if choice not in ("1","2"):
        log("잘못된 메뉴 번호")
        return 1
    if choice == "2" and not CUSTOM:
        log("공개 서버의 대규모 이용 제한 때문에 전국 수집은 자체/허가된 서버를 권장합니다.")
        log("OVERPASS_URL 환경변수로 서버를 지정하거나, 소규모 시험 용도만 진행하세요.")
        if input("시험 수집을 진행할까요? (y/N): ").strip().lower() != "y":
            return 0
    return run(choice)

if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except KeyboardInterrupt:
        log("\n중단됨. 다시 실행하면 저장된 목록과 노선을 재사용합니다.")
    except Exception as e:
        log(f"오류: {type(e).__name__}: {e}")
        raise SystemExit(1)
