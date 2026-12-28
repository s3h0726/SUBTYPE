"""Rebuild the Lightline track from MLIT N02-25_GML.zip (CC BY 4.0).
Uses the single unbranched rail chain, not street routing or station chords.
"""
import json
import sys
import zipfile
from pathlib import Path

root = Path(__file__).resolve().parents[1]
output = root / 'data' / 'jp-utsunomiya-track.json'
operator = '宇都宮ライトレール'
line = '宇都宮芳賀ライトレール線'
source = 'https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N02-2025.html'


def rows(archive, name):
    data = archive.read(f'N02-25_GML/UTF-8/N02-25_{name}.geojson')
    for row in json.loads(data)['features']:
        props = row['properties']
        if (props['N02_004'], props['N02_003']) == (operator, line):
            yield row['geometry']['coordinates'], props


with zipfile.ZipFile(sys.argv[1]) as archive:
    platforms = {tuple(map(tuple, points)): p for points, p in rows(archive, 'Station')}
    sections = [list(map(tuple, points)) for points, _ in rows(archive, 'RailroadSection')]

assert len(sections) == 37 and len(platforms) == 19
edges = {}
for i, points in enumerate(sections):
    for end in (points[0], points[-1]):
        edges.setdefault(end, []).append(i)
assert max(map(len, edges.values())) == 2
start, = [p for p, ids in edges.items() if len(ids) == 1 and
          platforms.get(tuple(sections[ids[0]]), {}).get('N02_005') == '宇都宮駅東口']
track, stops, visited = [start], [], set()
while len(visited) < len(sections):
    i, = set(edges[track[-1]]) - visited
    visited.add(i)
    segment = sections[i]
    station = platforms.get(tuple(segment)) or platforms.get(tuple(reversed(segment)))
    if segment[-1] == track[-1]:
        segment = list(reversed(segment))
    assert segment[0] == track[-1]
    if station:
        a, b = segment[0], segment[-1]
        mid = tuple((x + y) / 2 for x, y in zip(a, b)) if len(segment) == 2 else segment[len(segment)//2]
        if len(segment) == 2:
            segment.insert(1, mid)
        stops.append(dict(id='station-n02-25-' + station['N02_005c'], ja=station['N02_005'],
                          geometryIndex=len(track) - 1 + segment.index(mid)))
    track.extend(segment[1:])

assert len(stops) == 19 and stops[-1]['ja'] == '芳賀・高根沢工業団地'
first = stops[0]['geometryIndex']
geometry = [[lat, lon] for lon, lat in track[first:stops[-1]['geometryIndex'] + 1]]
for stop in stops:
    stop['geometryIndex'] -= first
data = dict(source=source, credit='MLIT N02-25 CC BY 4.0, ordered and clipped at platform centers',
            operator=operator, line=line, stations=stops, geometry=geometry)
output.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf8')
