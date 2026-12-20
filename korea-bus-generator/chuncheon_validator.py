"""Read-only audit of Chuncheon BIS collector output; standard library only."""
import argparse, base64, gzip, json, math
from pathlib import Path
from collections import Counter
from itertools import groupby

def read(p): return json.loads(p.read_text(encoding='utf-8-sig'))
def dist(a,b): return math.hypot((a[0]-b[0])*111195,(a[1]-b[1])*111195*math.cos(math.radians(a[0])))
def point(p): return isinstance(p,list) and len(p)==2 and all(isinstance(v,(int,float)) and math.isfinite(v) for v in p) and 33<=p[0]<=39 and 124<=p[1]<=132

def audit(root, meta, master, limit):
    rid=str(meta['entityId']); key='kr-bus-chuncheon-'+rid
    errors=[]; warnings=[]; stats={}
    def check(ok,msg):
        if not ok: errors.append(msg)
    try:
        raw=root/'chuncheon_raw'/rid
        rows=sorted(read(raw/'stops.json'),key=lambda x:int(x['stationOrder']))
        features=sorted(read(raw/'geometry.json')['features'],key=lambda x:int(x['properties']['linkOrder']))
        env=read(root/'chuncheon_subtype'/(key+'.json'))
        check(env['encoding']=='subtype-route-gzip-v1' and env['routeId']==key,'Envelope mismatch')
        r=json.loads(gzip.decompress(base64.b64decode(env['data'],validate=True)))['route']
        check(r['id']==key and r['schemaVersion']==2,'Route ID/schema mismatch')
        check(r['releaseStatus']=='draft' and not r['geometryReady'],'Unexpected publication flags')
        check(len(rows)==int(meta['stationCount']),'Official stop count mismatch')
        orders=[int(x['stationOrder']) for x in rows]
        check(len(set(orders))==len(orders) and orders==list(range(orders[0],orders[0]+len(orders))),'Stop order duplicate/gap')
        check(str(rows[0]['entityId'])==str(meta['startStationId']) and str(rows[-1]['entityId'])==str(meta['endStationId']),'Endpoint mismatch')
        linkorders=[int(f['properties']['linkOrder']) for f in features]
        check(len(set(linkorders))==len(linkorders) and linkorders==list(range(linkorders[0],linkorders[0]+len(linkorders))),'Link order duplicate/gap')
        groups={}; previous=None; maxgap=0; crossgap=0
        for f in features:
            d=str(f['properties']['direction']); pts=groups.setdefault(d,[])
            check(f['geometry']['type']=='MultiLineString','Unexpected geometry type')
            for part in f['geometry']['coordinates']:
                for i,c in enumerate(part):
                    p=[float(c[1]),float(c[0])]; check(point(p),'Invalid raw coordinate')
                    if i==0 and pts: maxgap=max(maxgap,dist(pts[-1],p))
                    if not pts or pts[-1]!=p: pts.append(p)
            if previous is not None and previous!=d and len(groups[previous]) and pts:
                crossgap=max(crossgap,dist(groups[previous][-1],pts[0]))
            previous=d
        check(maxgap<=5,'Raw link gap exceeds 5 m')
        if crossgap>5: warnings.append(f'Direction boundary gap {crossgap:.1f} m; inspect overview geometry')
        runs=[d for d,_ in groupby(str(f['properties']['direction']) for f in features)]
        check(len(runs)==len(set(runs)),'Repeated direction blocks in links')
        stopruns=[d for d,_ in groupby(str(x['directionType']) for x in rows)]
        check(len(stopruns)==len(set(stopruns)),'Repeated direction blocks in stops')
        journeys=r['draftJourneys']; dirs=[str(j['directionId']) for j in journeys]
        check(dirs==list(groups) and set(dirs)==set(stopruns),'Direction mismatch')
        allst=[]; allgeo=[]; allseg=[]; offsets=[]
        for j in journeys:
            d=str(j['directionId']); g=j['geometry']; stops=j['stations']; seg=j['directedSegments']
            check(g==groups[d] and all(point(p) for p in g),'Export geometry differs from official links')
            expected=[str(x['entityId']) for x in rows if str(x['directionType'])==d]
            check([str(s['sourceStopId']) for s in stops]==expected,'Export stop sequence mismatch')
            idx=[s['geometryIndex'] for s in stops]
            check(len(idx)>=2 and all(type(i)==int and 0<=i<len(g) for i in idx) and all(a<b for a,b in zip(idx,idx[1:])),'Invalid geometry indices')
            check(len(seg)==len(stops)-1,'Segment count mismatch')
            for s,i in zip(stops,idx):
                m=master[str(s['sourceStopId'])]; p=[s['latitude'],s['longitude']]
                check(point(p) and p==[float(m['localy']),float(m['localx'])],'Stop coordinate differs from BIS')
                offset=dist(p,g[i]); offsets.append(offset)
                check(abs(offset-float(s['stopOffsetMeters']))<=0.02,'Offset mismatch')
                check(offset<=limit,f'Stop {s["sourceStopId"]} offset {offset:.1f} m exceeds {limit} m')
            for a,b,s in zip(stops,stops[1:],seg):
                check(s['fromStationId']==a['id'] and s['toStationId']==b['id'] and s['geometry']==g[a['geometryIndex']:b['geometryIndex']+1],'Segment mismatch')
            allst.extend(dict(s,geometryIndex=s['geometryIndex']+len(allgeo)) for s in stops); allgeo.extend(g); allseg.extend(seg)
        check(r['stations']==allst and r['geometry']==allgeo and r['directedSegments']==allseg,'Overview differs from journeys')
        if meta.get('loopFlag')=='Y' and allgeo and dist(allgeo[0],allgeo[-1])>150: warnings.append('Circular route endpoints over 150 m apart; manual review')
        stats=dict(stops=len(rows),directions=dirs,vertices=len(allgeo),max_stop_offset_m=round(max(offsets,default=0),2),max_link_gap_m=round(maxgap,2),loop=meta.get('loopFlag'))
    except Exception as e: errors.append(f'{type(e).__name__}: {e}')
    return dict(routeId=rid,routeNumber=meta.get('routeNumber'),status='fail' if errors else 'review' if warnings else 'pass',errors=list(dict.fromkeys(errors)),warnings=warnings,stats=stats)

def main():
    p=argparse.ArgumentParser(); p.add_argument('--root',type=Path,default=Path(__file__).resolve().parent); p.add_argument('--max-offset',type=float,default=150); a=p.parse_args(); root=a.root
    routes=[r for r in read(root/'chuncheon_raw/routes.json') if r.get('useYn')=='Y']; master={str(s['entityId']):s for s in read(root/'chuncheon_raw/stations.json')}
    results=[]
    for i,r in enumerate(routes,1):
        x=audit(root,r,master,a.max_offset); results.append(x); print(f'[{i}/{len(routes)}] {x["status"].upper()} {x["routeId"]}',flush=True)
    expected={'kr-bus-chuncheon-'+str(r['entityId']) for r in routes}; actual={p.stem for p in (root/'chuncheon_subtype').glob('*.json')}
    counts=Counter(x['status'] for x in results); summary={'expected':len(routes),'files':len(actual),'pass':counts['pass'],'review':counts['review'],'fail':counts['fail'],'missing':sorted(expected-actual),'extra':sorted(actual-expected)}
    report={'summary':summary,'thresholds':{'stop_offset_m':a.max_offset,'link_gap_m':5},'routes':results,'limitations':['No application runtime or repository index validation','No publication or modification of route files']}
    target=root/'chuncheon_validation_report.json'; target.write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8'); print(json.dumps(summary,ensure_ascii=False,indent=2)); print(target)
if __name__=='__main__': main()
