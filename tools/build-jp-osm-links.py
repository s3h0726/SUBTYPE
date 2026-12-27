"""Compile selected JR connections from Overpass JSON (out geom).
Attribution: OpenStreetMap contributors, ODbL 1.0. See DATA_SOURCES.md.
"""
from collections import defaultdict
from pathlib import Path
import heapq, json, sys, runpy
root=Path(__file__).resolve().parents[1]
src=Path(sys.argv[1])
utils=runpy.run_path(str(root/'tools/jp-n02-tracks.py'))
metres=utils['metres']

def path(graph,a,b):
    # A real train cannot reverse at a switch. Keep approach as part of the
    # state and forbid sharp turns even where sidings create shorter paths.
    queue=[(0,a,a)]
    best={(a,a):0}
    parent={}
    while queue:
        cost,previous,node=heapq.heappop(queue)
        if cost!=best[previous,node]:continue
        if node==b:
            points=[b]
            while (previous,node) in parent:
                points.append(previous)
                previous,node=parent[previous,node]
            return points[::-1]
        for other,weight in graph[node].items():
            if previous!=node:
                if (node[0]-previous[0])*(other[0]-node[0])+.66*(node[1]-previous[1])*(other[1]-node[1])<=0:continue
            score=cost+weight
            if score<best.get((node,other),float('inf')):
                best[node,other]=score
                parent[node,other]=(previous,node)
                heapq.heappush(queue,(score,node,other))
    return []

def stop(code,name):
    data=json.loads((root/f'data/generated/routes/line-{code}.json').read_text(encoding='utf8'))
    return next(s for s in data['route']['stations'] if s['ja']==name)

def link(key,files,fromCode,start,toCode,end):
    graph=defaultdict(dict)
    edges={}
    for f in files:
        for way in json.loads((src/(f+'.json')).read_text(encoding='utf8'))['elements']:
            tags=way.get('tags',{})
            if tags.get('railway')!='rail' or tags.get('service')=='spur':continue
            if tags.get('service')=='yard' and (key!='imazu-connection' or way['id']!=380249758):continue
            if key=='megurogawa' and tags.get('name') not in ('山手貨物線','東海道本線（品鶴線）'):continue
            if key=='musashino-south':
                name=tags.get('name','')
                if name and not ('武蔵野線' in name or name in ('高島線','東海道本線','東海道本線 (貨物線)','東海道貨物線','東海道本線（横須賀線）')):continue
            points=[(n['lat'],n['lon'],node) for n,node in zip(way['geometry'],way['nodes'])]
            for a,b in zip(points,points[1:]):
                if a==b:continue
                edges[a,b]=edges[b,a]=way['id']
                graph[a][b]=graph[b][a]=metres(a,b)*(2 if tags.get('service')=='siding' else 1)
    def anchors(code,name):
        st=stop(code,name)
        pos=st['latitude'],st['longitude']
        return sorted((metres(v,pos),v) for v in graph if metres(v,pos)<160)[:10]
    first,last=anchors(fromCode,start),anchors(toCode,end)
    for da,a in first:
        for db,b in last:
            points=path(graph,a,b)
            if points:
                ways=list(dict.fromkeys(edges[x,y] for x,y in zip(points,points[1:])))
                print(key,round(da),round(db),len(points),round(sum(metres(x,y) for x,y in zip(points,points[1:]))),ways)
                return dict(key=key,source=fromCode,first=start,destination=toCode,last=end,geometry=[p[:2] for p in points],ways=ways)
    print('gap',key,len(graph),first[:1],last[:1])

results=[
 link('utazu',['seto'],'11710','児島','11806','坂出'),
 link('megurogawa',['osaki2'],'11333','大崎','11308','品川'),
 link('nakagawa',['nakagawa'],'31005','川合高岡','31027','桃園'),
 link('ninokuchi',['yagi2'],'31002','新ノ口','31005','大和八木'),
 link('imazu-connection',['imazu'],'34001','武庫之荘','34004','門戸厄神'),
 link('musashino-south',['musa'+str(i) for i in range(8)]+['shin-tsurumi'],'11305','府中本町','11308','横浜'),
 link('yokoze',['chichibu','kage'],'22002','横瀬','99306','御花畑'),
 link('kagemori',['chichibu','kage'],'22002','西武秩父','99306','影森'),
 link('matsuda',['odakyu','matsuda'],'25001','渋沢','11505','松田')
]
if '--write' in sys.argv:
    assert all(results)
    output=dict(copyright='© OpenStreetMap contributors, Open Database Licence 1.0',license='https://www.openstreetmap.org/copyright',links=results)
    (root/'data/japan-osm-connectors.json').write_text(json.dumps(output,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
