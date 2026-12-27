"""Read-only N02-25 proximity screen. Never infer a transfer or change coordinates."""
import json, math, sys, zipfile, unicodedata
from collections import defaultdict
from pathlib import Path

root = Path(__file__).resolve().parents[1]
index = (root/'js/japan-lite-index.js').read_text(encoding='utf8')
routes = json.loads(index.split('window.TRT_JAPAN_LITE_INDEX=')[1].strip().rstrip(';'))['routes']
def name(s):
    return unicodedata.normalize('NFKC', s)
def grid(x,y):
    return int(x*200), int(y*200)
def spatial_index(archive, layer):
    cells = defaultdict(list)
    features = json.loads(archive.read('N02-25_GML/UTF-8/N02-25_'+layer+'.geojson'))['features']
    for feature in features:
        points = feature['geometry']['coordinates']
        station = name(feature['properties'].get('N02_005',''))
        for (x,y),(u,v) in zip(points,points[1:]):
            i,j = grid(x,y)
            k,l = grid(u,v)
            edge = x,y,u-x,v-y,station
            for a in range(min(i,k),max(i,k)+1):
                for b in range(min(j,l),max(j,l)+1):
                    cells[a,b].append(edge)
    return cells

def near(cells,lat,lon,radius,expected=None):
    i,j = grid(lon,lat)
    scale = 111195*math.cos(math.radians(lat))
    for a in range(i-1,i+2):
        for b in range(j-1,j+2):
            for x,y,dx,dy,label in cells.get((a,b),()):
                if expected is not None and label!=expected:
                    continue
                p,q = (lon-x)*scale,(lat-y)*111195
                u,v = dx*scale,dy*111195
                t = min(1,max(0,(p*u+q*v)/(u*u+v*v or 1)))
                if (p-u*t)**2+(q-v*t)**2<=radius**2:
                    return True
    return False

with zipfile.ZipFile(sys.argv[1]) as archive:
    stations = spatial_index(archive,'Station')
    tracks = spatial_index(archive,'RailroadSection')
issues = {}
visits = vertices = missing = far = 0
cache = {}
for row in routes:
    key = row['id']
    path = root/row['lazySource'].split('?')[0]
    if path not in cache:
        data = json.loads(path.read_text(encoding='utf8'))
        cache[path] = {r['id']:r for r in data.get('routes',[data.get('route',data)])}
    route = cache[path][key]
    unmatched = []
    for stop in route['stations']:
        visits += 1
        if not near(stations,stop['latitude'],stop['longitude'],300,name(stop['ja'])):
            unmatched.append(stop['id'])
    missed = []
    for i,(lat,lon) in enumerate(route.get('geometry') or []):
        vertices += 1
        if not near(tracks,lat,lon,150):
            missed.append(i)
    missing += len(unmatched)
    far += len(missed)
    if unmatched or missed:
        issues[key] = dict(unmatchedStops=unmatched,offRailVertexIndices=missed)
stats = dict(routes=len(routes),visits=visits,unmatched=missing,vertices=vertices,offRail=far,flaggedRoutes=len(issues))
print(stats)
Path(sys.argv[2]).write_text(json.dumps(dict(stats=stats,issues=issues),indent=2)+'\n',encoding='utf8')
