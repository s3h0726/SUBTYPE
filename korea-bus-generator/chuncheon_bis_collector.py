"""Collect official Chuncheon BIS data and export draft SUBTYPE gzip envelopes."""
import argparse, base64, gzip, json, math, time, urllib.request
from pathlib import Path
from datetime import date
BASE=Path(__file__).resolve().parent
ROOT='https://ccbus.chuncheon.go.kr/rest/api/v1/rbs'
RAW=BASE/'chuncheon_raw'; OUT=BASE/'chuncheon_subtype'
def save(p,d):
    p.parent.mkdir(parents=True,exist_ok=True)
    t=p.with_suffix('.tmp'); t.write_text(json.dumps(d,ensure_ascii=False),encoding='utf-8'); t.replace(p)
def get(path,cache,refresh=False):
    if cache.exists() and not refresh: return json.loads(cache.read_text(encoding='utf-8'))
    for attempt in range(3):
        try:
            time.sleep(.5)
            req=urllib.request.Request(ROOT+path,headers={'User-Agent':'Mozilla/5.0','Accept':'application/json','Referer':'https://ccbus.chuncheon.go.kr/'})
            with urllib.request.urlopen(req,timeout=30) as r: d=json.load(r)
            if not isinstance(d,(list,dict)) or not d: raise ValueError('Empty response')
            save(cache,d); return d
        except Exception as e:
            if attempt==2: raise
            time.sleep(2**attempt)
def dist(a,b):
    return math.hypot((a[0]-b[0])*111195,(a[1]-b[1])*111195*math.cos(math.radians(a[0])))
def coord(lat,lon):
    a=[float(lat),float(lon)]
    if not (33<=a[0]<=39 and 124<=a[1]<=132): raise ValueError('Invalid coordinates')
    return a
def geometry(g):
    groups={}; prev=None; orders=set()
    for f in sorted(g['features'],key=lambda f:int(f['properties']['linkOrder'])):
        p=f['properties']; order=int(p['linkOrder']); direction=str(p['direction'])
        if order in orders: raise ValueError('Duplicate link order')
        orders.add(order)
        if direction not in groups: groups[direction]=[]
        elif prev!=direction: raise ValueError('Noncontiguous direction group')
        prev=direction; points=groups[direction]
        if f['geometry']['type']!='MultiLineString': raise ValueError('Unexpected geometry type')
        for part in f['geometry']['coordinates']:
            if not part: raise ValueError('Empty link')
            start=coord(part[0][1],part[0][0])
            if points and dist(points[-1],start)>5: raise ValueError(f'Geometry gap at link {order}')
            for lon,lat,*_ in part:
                pt=coord(lat,lon)
                if not points or points[-1]!=pt: points.append(pt)
    if not groups or any(len(x)<2 for x in groups.values()): raise ValueError('Empty geometry')
    return groups
def convert(r,rows,stations,g):
    rid=str(r['entityId']); key='kr-bus-chuncheon-'+rid
    if not isinstance(rows,list) or len(rows)!=int(r['stationCount']): raise ValueError('Station count mismatch')
    rows=sorted(rows,key=lambda x:int(x['stationOrder']))
    if len({int(x['stationOrder']) for x in rows})!=len(rows): raise ValueError('Duplicate station order')
    if str(rows[0]['entityId'])!=str(r['startStationId']) or str(rows[-1]['entityId'])!=str(r['endStationId']): raise ValueError('Endpoint mismatch')
    groups=geometry(g); by={}
    for x in rows: by.setdefault(str(x['directionType']),[]).append(x)
    if set(by)!=set(groups): raise ValueError('Station/geometry direction mismatch')
    stopurl=ROOT+'/route-station?entity.routeId='+rid
    geomurl=ROOT+'/route/section/link/all?entity.entityId='+rid
    journeys=[]; allst=[]; allgeo=[]; allseg=[]
    for direction,points in groups.items():
        stops=[]; last=0
        for x in by[direction]:
            sid=str(x['entityId']); s=stations[sid]; pt=coord(s['localy'],s['localx'])
            # Match to existing official vertices only; never invent a road path.
            idx=min(range(last,len(points)),key=lambda i:dist(pt,points[i])); offset=dist(pt,points[idx])
            if offset>150: raise ValueError(f'Stop {sid} offset {offset:.1f} m')
            last=idx; name=x.get('stationName') or s['stationKoreanName']
            stops.append(dict(id='kr-chuncheon-stop-'+sid,sourceStopId=sid,arsId=str(s.get('mobileNumber') or ''),sourceName=name,ko=name,latitude=pt[0],longitude=pt[1],geometryIndex=idx,stopOffsetMeters=round(offset,2),sourceRef={'url':stopurl,'sourceStopId':sid}))
        if len(stops)<2: raise ValueError('Too few stops in direction')
        seg=[{'fromStationId':a['id'],'toStationId':b['id'],'geometry':points[a['geometryIndex']:b['geometryIndex']+1]} for a,b in zip(stops,stops[1:])]
        if any(len(s['geometry'])<2 for s in seg): raise ValueError('Two stops mapped to same vertex')
        jid=key+'-direction-'+direction
        journeys.append(dict(id=jid,patternId=key,patternName={'ko':stops[-1]['ko']+' 방면'},directionId=direction,tripIds=[],stations=stops,geometry=points,directedSegments=seg,service={}))
        shift=len(allgeo); allgeo.extend(points); allst.extend(dict(s,geometryIndex=s['geometryIndex']+shift) for s in stops); allseg.extend(seg)
    route=dict(schemaVersion=2,id=key,countryId='kr',regionId='chuncheon',regionKo='춘천시',mode='bus',category='bus',categoryKo=r.get('routeTypeName') or '시내버스',line={'ko':'춘천 '+str(r['routeName'])+'번'},operator={},operatorNamesKo=[],routeNumber=str(r['routeNumber']),color='#22CBD1',releaseStatus='draft',geometryReady=False,sourceRefs=[{'url':u,'attribution':'춘천시 BIS','sourceDate':str(date.today())} for u in [ROOT+'/operation/routes',ROOT+'/operation/stations',stopurl,geomurl]],directionEvidence={'kind':'official-bis-direction-fields'},verifiedJourneys=[],draftJourneys=journeys,stations=allst,geometry=allgeo,directedSegments=allseg,services=[{'id':j['id'],'nameKo':j['patternName']['ko'],'stops':[s['id'] for s in j['stations']]} for j in journeys],geometryType='official_road_links',canonicalContract='kr-canonical-v1')
    payload={'route':route}; data=base64.b64encode(gzip.compress(json.dumps(payload,ensure_ascii=False,separators=(',',':')).encode(),mtime=0)).decode()
    return {'encoding':'subtype-route-gzip-v1','routeId':key,'data':data}
def main():
    p=argparse.ArgumentParser(); p.add_argument('--route',help='BIS route ID'); p.add_argument('--refresh',action='store_true'); args=p.parse_args()
    routes=get('/operation/routes',RAW/'routes.json',args.refresh); st=get('/operation/stations',RAW/'stations.json',args.refresh)
    stations={str(s['entityId']):s for s in st}; errors=[]; ok=skip=0
    selected=[r for r in routes if r.get('useYn')=='Y' and (not args.route or str(r['entityId'])==args.route)]
    if not selected: raise SystemExit('No matching routes')
    for i,r in enumerate(selected,1):
        rid=str(r['entityId']); target=OUT/('kr-bus-chuncheon-'+rid+'.json')
        if target.exists() and not args.refresh: skip+=1; continue
        try:
            rows=get('/route-station?entity.routeId='+rid,RAW/rid/'stops.json',args.refresh)
            g=get('/route/section/link/all?entity.entityId='+rid,RAW/rid/'geometry.json',args.refresh)
            save(target,convert(r,rows,stations,g)); ok+=1; print(f'[{i}/{len(selected)}] OK {rid}',flush=True)
        except Exception as e:
            errors.append({'routeId':rid,'error':str(e)}); print(f'[{i}/{len(selected)}] ERROR {rid}: {e}',flush=True)
    save(RAW/'report.json',{'selected':len(selected),'created':ok,'skipped':skip,'errors':errors}); print(f'Done: {ok} created, {skip} skipped, {len(errors)} failed')
if __name__=='__main__': main()
