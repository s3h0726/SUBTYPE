"""Compile auxiliary track segments from MLIT N02-25 (CC BY 4.0).
Run after build-line-workspaces. Geometry only follows edges of named railways.
"""
from pathlib import Path
import sys, json, zipfile, runpy
from collections import defaultdict

root=Path(__file__).resolve().parents[1]
helpers=runpy.run_path(str(root/'tools/jp-n02-tracks.py'))
metres,path=helpers['metres'],helpers['path']
def route(code):
    return json.loads((root/f'data/generated/routes/line-{code}.json').read_text(encoding='utf8'))['route']
def stops(code):
    return route(code)['stations']
with zipfile.ZipFile(sys.argv[1]) as z:
    def read(layer):
        return json.loads(z.read('N02-25_GML/UTF-8/N02-25_'+layer+'.geojson'))['features']
    sections=read('RailroadSection')
    platforms=read('Station')

def platform(id,ko,kana,en,idx=0):
    row=[p for p in platforms if p['properties']['N02_005c']==id][idx]
    x,y=row['geometry']['coordinates'][0]
    return dict(id='station-n02-'+id,ja=row['properties']['N02_005'],ko=ko,kana=kana,romaji=en,
                latitude=y,longitude=x,koVerified=False)

compiled={}
failures=[]
def compile(key,source,stations,lines=None,operator=None,overrides=None):
    base=route(source)
    graph=defaultdict(dict)
    for f in sections if lines else []:
        p=f['properties']
        if p['N02_003'] not in lines.split() or p['N02_004']!=operator:continue
        vertices=[(y,x) for x,y in f['geometry']['coordinates']]
        for a,b in zip(vertices,vertices[1:]):
            if a!=b and metres(a,b)<3500:graph[a][b]=graph[b][a]=metres(a,b)
    if key=='senseki-link':
        # The published connector begins inside an existing Tohoku edge.
        # Split the surveyed edge at its surveyed junction (sub-metre tolerance).
        junction=(38.37491376,141.05874363)
        a,b=(38.37436,141.05823),(38.37505,141.05887)
        assert b in graph[a] and abs(metres(a,junction)+metres(junction,b)-metres(a,b))<.01
        for v in (a,b):graph[v][junction]=graph[junction][v]=metres(v,junction)
    def location(s):
        return (overrides or {}).get(s['ja'],(s['latitude'],s['longitude']))
    anchors=[min(graph,key=lambda p:metres(p,location(s))) for s in stations] if graph else []
    vertices=[]
    records=[]
    for i,st in enumerate(stations):
        if i:
            before=stations[i-1]
            if key=='yamanote-west' and st['ja']!='東京':
                a,b=before['geometryIndex'],st['geometryIndex']
                assert b>a
                part=base['geometry'][a:b+1]
            elif graph:
                a,b=anchors[i-1:i+1]
                part=path(graph,a,b,set(anchors)-{a,b})
                distance=sum(metres(u,v) for u,v in zip(part,part[1:]))
                error=max(metres(a,location(before)),metres(b,location(st)))
                if len(part)<2 or error>380 or distance>max(700,3*metres(a,b)):
                    failures.append((key,before['ja'],st['ja'],len(part),round(error),round(distance)))
                    return
            else:
                a,b=before['geometryIndex'],st['geometryIndex']
                assert abs(before['order']-st['order'])==1
                part=base['geometry'][min(a,b):max(a,b)+1]
                if a>b:part.reverse()
                assert len(part)>=2

            if vertices:assert tuple(vertices[-1])==tuple(part[0])
            vertices.extend(part[1:] if vertices else part)
        item={k:st[k] for k in ['id','ja','ko','kana','romaji','officialCode','stationCode','hasOfficialStationCode','koVerified'] if k in st}
        item.update(geometryIndex=max(0,len(vertices)-1),order=i+1,stationMasterId=st['id'])
        records.append(item)
    for s in records:
        s['latitude'],s['longitude']=vertices[s['geometryIndex']]
    record={k:base.get(k) for k in ['operatorId','line','lineColor','code','operator','category','mode']}
    record.update(id='line-'+key,countryId='jp',sourceRouteId=base['id'],stations=records,geometry=vertices,
                  playable=True,geometryReady=True,loop=False,source='MLIT N02-25 '+lines if lines else base['id'])
    compiled[key]=record
    print(key,len(records),len(vertices))

east,west='東日本旅客鉄道','西日本旅客鉄道'
n=stops('11327')
compile('narita-main','11327',n[:3]+n[5:19],'成田線 総武線',east)
compile('narita-abiko','11327',n[19:]+[n[2]],'成田線',east)
compile('narita-airport','11327',n[:5])
compile('takikawa-furano','11106',stops('11106'),'根室線','北海道旅客鉄道')
# Use matching N02 station endpoints on both sides of shared platforms.
compile('hankyu-kobe-kosoku','hankyu-kobe-kosoku',stops('hankyu-kobe-kosoku'),'神戸高速線','阪急電鉄',
        {'神戸三宮':(34.6927,135.19229)})
compile('29003','29003',stops('29003'),'相鉄新横浜線','相模鉄道',
        {'西谷':(35.4780177,139.56671043)})
compile('hanshin-kosoku','hanshin-kobe-kosoku',stops('hanshin-kobe-kosoku'),'神戸高速線','阪神電気鉄道')
compile('osaka-underground','11641',[stops('11641')[0],stops('11623')[9],stops('11623')[8]],'東海道線',west,
        {'新大阪':(34.73261186,135.50129151),'大阪':(34.70192377,135.49256544)})
compile('osaka-loop','11623',stops('11623')[1:]+stops('11623')[:1],'大阪環状線 関西線',west)
compile('yamanote-west','11302',stops('11302')[24:]+stops('11302')[:24],'山手線 東海道線 東北線',east,{'上野':(35.71439,139.77664)})
compile('koizumi','21012',[stops('21012')[4]]+stops('21012')[:6:-1],'小泉線','東武鉄道')
compile('senseki-link','11231',[next(s for s in stops('11231') if s['ja']=='塩釜'),stops('11222')[17]],'東北線',east)
compile('sotetsu-jr','11308',[stops('29003')[1],stops('11308')[4],stops('11308')[3],stops('11321')[0]],'東海道線 山手線',east)
compile('yumes','99621',[platform('010188','유메시마','ゆめしま','Yumeshima'),stops('99621')[0]],'4号線(中央線)','大阪市高速電気軌道')
compile('minoh','99614',[platform('010183','미노카야노','みのおかやの','Minoh-kayano'),platform('010184','미노센바한다이마에','みのおせんばはんだいまえ','Minoh-semba-handai-mae'),stops('99614')[0]],'南北線','北大阪急行電鉄')
compile('nayoro','11115',stops('11115')[13:14]+[platform('000026','나요로코코','なよろこうこう','Nayoro Koko')]+stops('11115')[15:16],'宗谷線','北海道旅客鉄道')
compile('kanmon','11902',[stops('11612')[-1],next(s for s in stops('11902') if s['ja']=='門司')],'山陽線','九州旅客鉄道')
compile('tatsuno','11311',[next(s for s in stops('11311') if s['ja']==n) for n in ['辰野','川岸','岡谷','みどり湖','塩尻']],'中央線',east)
compile('futamata','11102',stops('11102')[:1]+[platform('000382','후타마타','ふたまた','Futamata')]+stops('11102')[1:2],'函館線','北海道旅客鉄道')
compile('rumoi-short','11113',stops('11113')[:5],'留萌線','北海道旅客鉄道')
compile('honancho','28002-honancho-branch',stops('28002-honancho-branch'),'4号線丸ノ内線分岐線','東京地下鉄')
compile('gala','11342',[stops('11342')[19],platform('001712','갈라유자와','がーらゆざわ','Gala Yuzawa')],'上越線',east)
compile('fukui-spur','99421',stops('99421')[21:23],'福武線','福井鉄道')
compile('fukui-north','99421',[stops('99421')[21]]+stops('99421')[23:],'福武線','福井鉄道')
compile('port-loop','99648',stops('99648')[5:6]+stops('99648')[9:]+stops('99648')[3:4],'ポートアイランド線','神戸新交通')
ir=stops('99426')
kanazawa=next(i for i,s in enumerate(ir) if s['ja']=='金沢')
compile('ir-west','99426',ir[:kanazawa+1],'IRいしかわ鉄道線','IRいしかわ鉄道')
# Confirmed by Hapi-Line's March 2026 timetable, after the N02 snapshot.
# Locate on the N02 edge using OSM node 13240988214 (ODbL, contributors).
shikibu=dict(id='station-osm-13240988214',ja='しきぶ',ko='시키부',kana='しきぶ',romaji='Shikibu',
             latitude=35.8877277,longitude=136.1661611)
hapi_stops=stops('hapi')
assert hapi_stops[0]['ja']=='敦賀' and hapi_stops[-1]['ja']=='大聖寺' and any(s['ja']=='しきぶ' for s in hapi_stops)
compile('hapi','hapi',hapi_stops,'ハピラインふくい線','ハピラインふくい')
if 'hapi' in compiled:
    compiled['hapi'].update(operatorId='hapi-line-fukui',operator=dict(ja='ハピラインふくい',ko='하피라인 후쿠이',en='Hapi-Line Fukui'),
                            line=dict(ja='ハピラインふくい線',ko='하피라인 후쿠이선',en='Hapi-Line Fukui Line'),code=None)
# Keep the main and Sawara branch distinct between Onuma and Mori.
hakodate=stops('11101')
compile('onuma-main','11101',hakodate[7:11]+hakodate[20:21],'函館線','北海道旅客鉄道')
compile('onuma-sawara','11101',hakodate[7:8]+hakodate[14:21],'函館線','北海道旅客鉄道')
tram=stops('toyama-city-2')
loop=stops('toyama-city-3')
south=platform('001991','미나미토야마에키마에','みなみとやまえきまえ','Minami-Toyama-ekimae')
south['id']=tram[0]['id']
esta=platform('001930','덴테쓰토야마에키·에스타마에','でんてつとやまえき・えすたまえ','Dentetsu Toyama-ekimae Esta-mae')
esta['id']=tram[12]['id']
toyama=stops('99415')[0]
compile('toyama-south','toyama-city-4',[south]+tram[1:8]+[loop[4]]+tram[8:12]+[esta,toyama],'本線 支線 富山駅南北接続線','富山地方鉄道')
compile('toyama-west','toyama-city-6',[toyama]+tram[14:17],'支線 富山駅南北接続線','富山地方鉄道')
compile('toyama-ring','toyama-city-6',[tram[16]]+loop[1:9]+[esta,toyama],'富山都心線 本線 支線 富山駅南北接続線','富山地方鉄道')
# Hiroden's August 2025 station approach bypasses two retired calls
# on route 6. Keep the legacy records in the historical source archive.
hiro=[s for s in stops('99714') if s['ja'] not in ('猿猴橋町','的場町')]
assert len(hiro)==18 and hiro[1]['ja']=='稲荷町'
compile('hiroden-6','99714',hiro,'本線 江波線','広島電鉄',{'稲荷町':(34.39289541,132.47195523)})
# Keep OSM connector geometry separately attributed and reproducible by way ID.
for link in json.loads((root/'data/japan-osm-connectors.json').read_text(encoding='utf8'))['links']:
    base=route(link['source'])
    pts=link['geometry']
    calls=[]
    for code,n,i in [(link['source'],link['first'],0),(link['destination'],link['last'],len(pts)-1)]:
        st=next(s for s in stops(code) if s['ja']==n)
        assert metres(pts[i],(st['latitude'],st['longitude']))<160
        calls.append(dict(id=st['id'],stationMasterId=st['id'],ja=n,ko=st['ko'],kana=st['kana'],romaji=st['romaji'],
                          geometryIndex=i,latitude=pts[i][0],longitude=pts[i][1],order=len(calls)+1))
    record={k:base.get(k) for k in ['operatorId','line','lineColor','code','operator','category','mode']}
    key=link['key']
    record.update(id='line-'+key,countryId='jp',sourceRouteId=base['id'],stations=calls,geometry=pts,playable=True,
                  geometryReady=True,loop=False,source='© OpenStreetMap contributors, ODbL 1.0',ways=link['ways'])
    compiled[key]=record
print('Unresolved',failures)
if '--workspaces' in sys.argv:
    assert not failures
    for key,routeCode in [('hanshin-kosoku','hanshin-kobe-kosoku'),('hiroden-6','99714')]:
        physical=compiled[key]
        workspace=route(routeCode)['workspace']
        geo=root/workspace['geometryPath']
        archive=root/'reports/jp-rebuild'/(key+'-previous.json')
        stopFile=root/workspace['stationsPath']
        records=json.loads(stopFile.read_text(encoding='utf8'))
        selected={s['id'] for s in physical['stations']}
        active=[dict(s,order=i+1) for i,s in enumerate([s for s in records if s['stationId'] in selected])]
        assert [s['stationId'] for s in active]==[s['id'] for s in physical['stations']]
        serial=lambda value:json.dumps(value,ensure_ascii=False,indent=2)+'\n'
        if not archive.exists():
            archive.write_text(serial(dict(stations=records,geometry=json.loads(geo.read_text(encoding='utf8')))),encoding='utf8')
        edges={}
        for a,b in zip(physical['stations'],physical['stations'][1:]):
            line=physical['geometry'][a['geometryIndex']:b['geometryIndex']+1]
            edges[a['id']+'::'+b['id']]=dict(fromStationId=a['id'],toStationId=b['id'],geometry=line,
                source=physical['source']+' RailroadSection (CC BY 4.0)',verified=True)
        geo.write_text(serial(edges),encoding='utf8')
        if active!=records:stopFile.write_text(serial(active),encoding='utf8')
compiled.pop('hiroden-6',None)
if '--write' in sys.argv:
    if failures:raise SystemExit('Resolve missing edges before publishing')
    (root/'js/japan-service-tracks.js').write_text('// Derived from MLIT N02-25. See DATA_SOURCES.md.\nwindow.TRT_JP_TRACKS='+json.dumps(compiled,ensure_ascii=False,separators=(',',':'))+';\n',encoding='utf8')
