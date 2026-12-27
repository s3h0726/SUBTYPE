"""Build missing rail sections from MLIT N02-25, never from roads.
Source https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N02-2025.html
CC BY 4.0, MLIT, 2025-12-31. Reoriented, clipped and reordered at existing stops.
Usage: python tools/jp-n02-tracks.py N02-25_GML.zip [--write]
"""
from collections import defaultdict
from pathlib import Path
import unicodedata
import json, math, sys, zipfile, heapq

root = Path(__file__).resolve().parents[1]
specs = {
    '11409': '大糸線', '11416': '高山線', '11710': '本四備讃線',
    '11415': '北陸線 ハピラインふくい線 IRいしかわ鉄道線',
    '11111': '日高線', '99616': '泉北線', '99108': '道南いさりび鉄道線 函館線',
    '99403': 'しなの鉄道線 信越線', '32008': '鋼索線',
    '99918': '菊池線', '99819': '桟橋線 駅前線',
    '99104': '山鼻線 山鼻西線 都心線 1条線',
}
# Sections whose old geometry ended at the wrong station. Match the
# unmodified neighbour's exact endpoint, never bridge disconnected rails.
repairs = {
    '11320': ('東北線',0,0), '11312': ('東北線',0,0),
    '11218': ('奥羽線 左沢線',0,0), '11112': ('函館線',0,0),
    '11928': ('日豊線',0,0), '11421': ('ハピラインふくい線 越美北線',0,0),
    '11723': ('宇部線',0,0), '21008': ('日光線',0,0),
    '11407': ('北しなの線',0,2), '11704': ('姫新線',18,18),
    '32007': ('南海本線',0,4), '99528': ('近鉄連絡線 三岐線',0,0),
    '99410': ('本線 不二越線',0,0), '34003': ('京都線 宝塚線',25,26),
}
specs.update({k:v[0] for k,v in repairs.items()})

def read(file):
    return json.loads(file.read_text(encoding='utf8'))

def metres(a, b):
    return math.hypot((a[0]-b[0])*111195, (a[1]-b[1])*111195*math.cos(math.radians(a[0])))

def path(graph, start, end, forbidden):
    queue, prev, best = [(0,start)], {}, {start:0}
    while queue:
        cost, a = heapq.heappop(queue)
        if a == end:
            result = [end]
            while result[-1]!=start:
                result.append(prev[result[-1]])
            return result[::-1]
        if cost>best[a]:
            continue
        for b, length in graph[a].items():
            if b in forbidden or cost+length>=best.get(b, math.inf):
                continue
            best[b], prev[b] = cost+length, a
            heapq.heappush(queue,(cost+length,b))
    return []

def compile_track(code, features, platforms):
    r = read(root/f'data/generated/routes/line-{code}.json')['route']
    target = root/r['workspace']['geometryPath']
    data = read(target)
    graph = defaultdict(dict)
    lines = specs[code].split()
    for item in features:
        prop = item['properties']
        if prop['N02_003'] not in lines or (code=='32008' and prop['N02_004']!='南海電気鉄道'):
            continue
        if code=='99410' and prop['N02_004']!='富山地方鉄道':
            continue
        if code=='34003' and prop['N02_004']!='阪急電鉄':
            continue
        points = [(y,x) for x,y in item['geometry']['coordinates']]
        for a,b in zip(points,points[1:]):
            if a!=b and metres(a,b)<1500:
                graph[a][b]=graph[b][a]=metres(a,b)
    stops = r['stations']
    if code in repairs:
        _, first, last = repairs[code]
        stops = stops[first:last+2]
    locations = [(s['latitude'],s['longitude']) for s in stops]
    if code in ('99104','34003'):
        # The legacy Sapporo index follows the opposite half of the circle.
        for i, stop in enumerate(stops):
            name=unicodedata.normalize('NFKC',stop['ja'])
            rows=[row for row in platforms if row['properties']['N02_003'] in lines
                  and row['properties']['N02_005']==name and ('札幌' if code=='99104' else '阪急') in row['properties']['N02_004']]
            if not rows: continue
            x,y=rows[0]['geometry']['coordinates'][0]
            locations[i]=(y,x)
    anchors = [min(graph,key=lambda p:metres(p,s)) for s in locations]
    if code in repairs:
        if first:
            anchors[0]=tuple(r['directedSegments'][first-1]['geometry'][-1])
        if last+1<len(r['directedSegments']):
            anchors[-1]=tuple(r['directedSegments'][last+1]['geometry'][0])
    gaps, additions = [], {}
    for i,(a,b) in enumerate(zip(anchors,anchors[1:])):
        src,dst = stops[i:i+2]
        key = src['id']+'::'+dst['id']
        if code not in repairs and code not in ('99104','99819') and len(data.get(key,{}).get('geometry',[]))>=2:
            continue
        points = path(graph,a,b,set(anchors)-{a,b})
        if not points and code in repairs and i==0 and not first:
            # Dedicated corridors can have parallel tracks. Keep the connected
            # platform on the same line, without drawing a connector.
            for candidate in sorted((v for v in graph if metres(v,locations[0])<200),
                                    key=lambda v:metres(v,locations[0])):
                points=path(graph,candidate,b,set(anchors[1:])-{b})
                if points:
                    a=candidate
                    break
        offset = max(metres(a,locations[i]),metres(b,locations[i+1]))
        length = sum(metres(x,y) for x,y in zip(points,points[1:]))
        if len(points)<2 or offset>350 or length>max(3*metres(a,b),500):
            gaps.append((src['ja'],dst['ja'],round(offset),len(points)))
            continue
        additions[key] = dict(fromStationId=src['id'],toStationId=dst['id'],geometry=points,
            source='MLIT N02-25 RailroadSection (CC BY 4.0), clipped: '+specs[code],
            verified=True)
    print(code,len(additions),gaps[:6])
    if additions and not gaps and '--write' in sys.argv:
        data.update(additions)
        target.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf8')

if __name__=='__main__':
    with zipfile.ZipFile(sys.argv[1]) as z:
        features=json.loads(z.read('N02-25_GML/UTF-8/N02-25_RailroadSection.geojson'))['features']
        platforms=json.loads(z.read('N02-25_GML/UTF-8/N02-25_Station.geojson'))['features']
    for code in specs:
        compile_track(code,features,platforms)


