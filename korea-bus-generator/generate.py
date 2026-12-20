"""Convert TAGO exports to draft SUBTYPE gzip envelopes; never publish automatically."""
import json, gzip, base64, re, math
from pathlib import Path

BASE = Path(__file__).resolve().parent
SOURCE = BASE / 'output'
DEST = BASE / 'subtype_output_v2'

def slug(value):
    s = re.sub(r'[^a-z0-9_-]+', '-', str(value).lower()).strip('-')
    if not s: raise ValueError('Empty ID')
    return s

def convert(d):
    if d['source'] != 'TAGO': raise ValueError('Not TAGO')
    code = str(d['cityCode'])
    region = 'miryang' if code == '38080' else 'tago-' + slug(code)
    rid = f"kr-bus-{region}-{slug(d['routeId'])}"
    stops = []
    geometry = []
    ordered = sorted(d['stations'], key=lambda s: int(s['order']))
    if len(ordered) < 2: raise ValueError('Fewer than two stops')
    if len({int(s['order']) for s in ordered}) != len(ordered): raise ValueError('Duplicate order')
    for i, s in enumerate(ordered):
        lat, lon = float(s['lat']), float(s['lon'])
        if not (math.isfinite(lat) and math.isfinite(lon) and 33 <= lat <= 39 and 124 <= lon <= 132):
            raise ValueError(f"Invalid coordinate at {s['id']}")
        name = str(s['name'])
        stops.append({'id': f"kr-{region}-stop-{slug(s['id'])}", 'sourceStopId': str(s['id']), 'arsId': '', 'sourceName': name, 'ko': name, 'latitude': lat, 'longitude': lon, 'geometryIndex': i})
        geometry.append([lat, lon])
    segments = [{'fromStationId': a['id'], 'toStationId': b['id'], 'geometry': geometry[i:i+2]} for i,(a,b) in enumerate(zip(stops,stops[1:]))]
    jid = rid + '-ordered'
    label = '전체 정류장 순서 (방향 미확인)'
    journey = {'id': jid, 'patternId': rid, 'patternName': {'ko': label}, 'directionId': 'unknown', 'tripIds': [], 'stations': stops, 'geometry': geometry, 'directedSegments': segments, 'service': {}}
    route = {'schemaVersion': 2, 'id': rid, 'countryId': 'kr', 'regionId': region, 'regionKo': d['city'], 'mode': 'bus', 'category': 'bus', 'categoryKo': d.get('busType') or '버스', 'line': {'ko': f"{d['city']} {d['name']}번"}, 'operator': {}, 'operatorId': '', 'operatorNamesKo': [], 'routeNumber': str(d['name']), 'color': '#64748b', 'releaseStatus': 'draft', 'geometryReady': False, 'sourceRefs': [{'url': 'https://apis.data.go.kr/1613000/BusRouteInfoInqireService/getRouteAcctoThrghSttnList', 'attribution': 'TAGO'}], 'directionEvidence': {'kind': 'unconfirmed'}, 'verifiedJourneys': [], 'stations': stops, 'geometry': geometry, 'directedSegments': segments, 'services': [{'id': jid, 'nameKo': label, 'stops': [s['id'] for s in stops]}], 'draftJourneys': [journey], 'geometryType': 'stop_points', 'canonicalContract': 'kr-canonical-v1'}
    return {'route': route}


def encode(payload):
    raw = json.dumps(
        payload,
        ensure_ascii=False,
        separators=(',', ':')
    ).encode('utf-8')

    compressed = gzip.compress(raw, mtime=0)

    return {
        'encoding': 'subtype-route-gzip-v1',
        'routeId': payload['route']['id'],
        'data': base64.b64encode(compressed).decode('ascii')
    }


def main():
    print("Conversion started", flush=True)
    print("Input:", SOURCE, flush=True)

    if not SOURCE.exists():
        print("ERROR: output folder not found")
        return

    DEST.mkdir(parents=True, exist_ok=True)

    files = sorted(SOURCE.rglob("*.json"))

    print("Found files:", len(files), flush=True)

    success = 0
    failed = 0
    skipped = 0

    for path in files:
        try:
            data = json.loads(
                path.read_text(encoding="utf-8-sig")
            )

            if not isinstance(data, dict) or data.get("source") != "TAGO":
                skipped += 1
                continue

            payload = convert(data)
            encoded = encode(payload)

            target = DEST / (
                payload["route"]["id"] + ".json"
            )

            target.write_text(
                json.dumps(encoded, ensure_ascii=False),
                encoding="utf-8"
            )

            success += 1
            print("OK:", target.name, flush=True)

        except Exception as e:
            failed += 1
            print("ERROR:", path.name, str(e), flush=True)

    print("--------------------")
    print("Success:", success)
    print("Failed:", failed)
    print("Skipped:", skipped)
    print("Saved to:", DEST)
    print("DONE", flush=True)


if __name__ == "__main__":
    main()
