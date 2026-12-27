"""Migrate only reviewed new calls on existing surveyed track. No interpolation."""
from pathlib import Path
import json, sys, zipfile, math
root=Path(__file__).resolve().parents[1]
def read(p):
    return json.loads((root/p).read_text(encoding='utf8'))
def write(p,value):
    (root/p).write_text(json.dumps(value,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
calls=[
 ('99425','富山','東富山','001898','新富山口','신토야마구치','しんとやまぐち','Shin-Toyamaguchi'),
 ('11922','松原','竹松','010173','大村車両基地','오무라샤료키치','おおむらしゃりょうきち','Omura Sharyo Kichi'),
 ('11922','竹松','諏訪','009650','新大村','신오무라','しんおおむら','Shin-Omura'),
 ('11326','新習志野','海浜幕張','010168','幕張豊砂','마쿠하리토요스나','まくはりとよすな','Makuhari-Toyosuna'),
 ('11907','竜ケ水','鹿児島','010191','仙巌園','센간엔','せんがんえん','Sengan-en'),
 ('36001','雑餉隈','春日原','010185','桜並木','사쿠라나미키','さくらなみき','Sakura Namiki'),
 ('11408','白山','新潟','010187','上所','카미토코로','かみところ','Kamitokoro'),
 ('11211','盛岡','大釜','010169','前潟','마에가타','まえがた','Maegata'),
 ('11112','あいの里公園','石狩太美','000167','ロイズタウン','로이즈타운','ろいずたうん','Royce Town'),
]
with zipfile.ZipFile(sys.argv[1]) as z:
    rows=json.loads(z.read('N02-25_GML/UTF-8/N02-25_Station.geojson'))['features']
platforms={s['properties']['N02_005c']:s for s in rows}
masters={s['id']:s for f in (root/'data/shared-stations').glob('*.json') for s in read(f)}
new=[]
changes={}
for code,start,end,n02,ja,ko,kana,en in calls:
    platform=platforms[n02]
    assert platform['properties']['N02_005']==ja
    route=read('data/generated/routes/line-'+code+'.json')['route']
    a,b=[next(s['id'] for s in route['stations'] if s['ja']==n) for n in (start,end)]
    key='station-009648' if ja=='新大村' else 'station-'+n02
    folder=Path(route['workspace']['folder'])
    records,edges=changes.setdefault(folder,(read(folder/'stations.json'),read(folder/'geometry.json')))
    if any(x['stationId']==key for x in records):
        continue
    idx=next(i for i,x in enumerate(records) if x['stationId']==a)
    assert records[idx+1]['stationId']==b
    edge=edges.pop(a+'::'+b)
    points=edge['geometry']
    def offset(p):
        return min(math.hypot((p[0]-y)*111195,(p[1]-x)*111195*math.cos(math.radians(y))) for x,y in platform['geometry']['coordinates'])
    k=min(range(len(points)),key=lambda i:offset(points[i]))
    lat,lng=points[k]
    print(code,ja,round(offset(points[k]),1),k,len(points))
    assert 0<k<len(points)-1 and offset(points[k])<100
    if key in masters:
        assert masters[key]['names']['ja']==ja
    else:
        new.append(dict(id=key,names=dict(ja=ja,ko=ko,kana=kana,en=en),coordinates=dict(lat=lat,lng=lng),
            source='MLIT N02-25 Station '+n02,koVerified=False))
    records.insert(idx+1,dict(stationId=key,order=idx+2,stationCode=None,hasOfficialStationCode=False))
    for i,v in enumerate(records):v['order']=i+1
    for u,v,g in [(a,key,points[:k+1]),(key,b,points[k:])]:
        edges[u+'::'+v]=dict(edge,fromStationId=u,toStationId=v,geometry=g)
if '--write' in sys.argv and new:
    out='data/shared-stations/stations-n02-25-additions.json'
    assert not (root/out).exists()
    write(out,new)
    for folder,(records,edges) in changes.items():
        write(folder/'stations.json',records)
        write(folder/'geometry.json',edges)
