#!/usr/bin/env python3
"""Regenerate UK stop-based region memberships embedded in js/uk-network.js.

Boundary source: Eurostat GISCO NUTS 1 (2021), UK region codes; the twelve
regions correspond to current ONS ITL1 UK regions. Source data is geographic
boundaries, not railroad/operator groupings.
https://gisco-services.ec.europa.eu/distribution/v2/nuts/geojson/NUTS_RG_01M_2021_4326_LEVL_1.geojson
Attribution: © EuroGeographics for the administrative boundaries.
Run from the repository root: python3 tools/build-uk-region-membership.py
Optional local boundary file arg: --boundary /path/to/boundaries.geojson
The script intentionally uses actual pattern station IDs, never inferred
track traversal or an operator's head office. No geometry or route IDs change.
"""
import argparse
import collections
import json
import math
import pathlib
import re
import urllib.request

SOURCE = "https://gisco-services.ec.europa.eu/distribution/v2/nuts/geojson/NUTS_RG_01M_2021_4326_LEVL_1.geojson"
ROOT = pathlib.Path(__file__).resolve().parents[1]

def inside(ring, x, y):
    hit = False
    j = len(ring) - 1
    for i, (a, b) in enumerate(ring):
        c, d = ring[j]
        j = i
        if (b > y) != (d > y) and x < (c - a) * (y - b) / (d - b) + a:
            hit = not hit
    return hit

def distance_km(ring, x, y):
    scale = math.cos(math.radians(y))
    best = float("inf")
    for (a, b), (c, d) in zip(ring, ring[1:]):
        ax, ay, bx, by = (a - x) * scale, b - y, (c - x) * scale, d - y
        dx, dy = bx - ax, by - ay
        denom = dx * dx + dy * dy
        t = max(0, min(1, -(ax * dx + ay * dy) / denom)) if denom else 0
        best = min(best, math.hypot(ax + t * dx, ay + t * dy))
    return best * 111.195

def membership(boundary, routes):
    polys = []
    for f in boundary["features"]:
        code = f["properties"]["NUTS_ID"]
        if not code.startswith("UK"):
            continue
        g = f["geometry"]
        for polygon in (g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]):
            ring = polygon[0]
            bbox = (min(x[0] for x in ring), max(x[0] for x in ring),
                    min(x[1] for x in ring), max(x[1] for x in ring))
            polys.append((code, polygon, *bbox))

    # 1:1,000,000 generalised boundaries can clip coastal platforms or bridge
    # stations. Only accept a sub-300m nearest-boundary match and report every
    # such point. Unassigned continental stops must be in international cards.
    cache = {}
    near = {}
    result = {}
    memberships = 0
    for r in routes:
        detail = json.loads((ROOT / r["lazySource"]).read_text(encoding="utf-8"))
        stations = {s["id"]: s for s in detail["stationCatalog"]}
        used = {sid for p in detail["patterns"] for sid in p["stationIds"]}
        memberships += len(used)
        codes = set()
        for sid in sorted(used):
            s = stations[sid]
            y, x = s["latitude"], s["longitude"]
            key = (x, y)
            if key not in cache:
                hits = [code for code, poly, x1, x2, y1, y2 in polys
                        if x1 <= x <= x2 and y1 <= y <= y2 and inside(poly[0], x, y)
                        and not any(inside(hole, x, y) for hole in poly[1:])]
                if hits:
                    cache[key] = hits[0]
                else:
                    candidates = sorted((distance_km(poly[0], x, y), code) for code, poly, x1, x2, y1, y2 in polys
                                        if x1 - .1 <= x <= x2 + .1 and y1 - .06 <= y <= y2 + .06)
                    if candidates and candidates[0][0] <= .3:
                        dist, code = candidates[0]
                        cache[key] = code
                        near[key] = (s["en"], code, round(dist * 1000, 1))
                    else:
                        cache[key] = None
            code = cache[key]
            if code is None:
                if r.get("category") != "international":
                    raise ValueError(f"Unclassified UK stop: {r['id']} / {s['en']} {key}")
                code = "international"
            codes.add(code)
        if not codes:
            raise ValueError(f"No stop regions for {r['id']}")
        result[r["id"]] = sorted(codes)
    return result, memberships, cache, near

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--boundary", type=pathlib.Path)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    if args.boundary:
        boundary = json.loads(args.boundary.read_text(encoding="utf-8"))
    else:
        with urllib.request.urlopen(SOURCE, timeout=90) as response:
            boundary = json.load(response)
    index = json.loads((ROOT / "data/uk/generated/index.json").read_text(encoding="utf-8"))
    routes = [r for r in index["routes"] if r.get("playable") and r.get("geometryReady") and r.get("serviceCount", 0) > 0]
    result, memberships, cache, near = membership(boundary, routes)
    text = (ROOT / "js/uk-network.js").read_text(encoding="utf-8")
    entries = [f" {json.dumps(id)}:{json.dumps(result[id], separators=(',', ':'))}" for id in sorted(result)]
    block = "const UK_STOP_REGIONS=Object.freeze({\n" + ",\n".join(entries) + "\n});"
    updated, count = re.subn(r"const UK_STOP_REGIONS=Object\.freeze\(\{.*?\n\}\);", lambda _: block, text, count=1, flags=re.S)
    if count != 1:
        raise RuntimeError("Cannot locate embedded UK region map")
    if args.check:
        if text != updated:
            raise RuntimeError("UK route-region classification is stale; regenerate it.")
    else:
        (ROOT / "js/uk-network.js").write_text(updated, encoding="utf-8")
    counts = collections.Counter(code for codes in result.values() for code in codes)
    print(json.dumps({"routes": len(result), "routeStopMemberships": memberships, "uniquePoints": len(cache),
                      "counts": counts, "nearestBoundaryStops": list(near.values()),
                      "foreignPoints": sum(x is None for x in cache.values())}, ensure_ascii=False, indent=2))

if __name__ == "__main__":
    main()
