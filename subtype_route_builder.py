#!/usr/bin/env python3
"""SUBTYPE Route Builder | Python 3.10+, Tk 8.6. No repository writes."""
from pathlib import Path, PurePosixPath
import base64, copy, csv, difflib, gzip, hashlib, html, io, json, math, os, queue, re
import shutil, subprocess, sys, tempfile, threading, time, traceback, urllib.request, webbrowser, zipfile
import xml.etree.ElementTree as ET
from datetime import datetime
import tkinter as tk
from tkinter import ttk, filedialog as fd, messagebox as mb, simpledialog as sd
from tkinter.scrolledtext import ScrolledText

TITLE='SUBTYPE Route Builder'
REPO='s3h0726/SUBTYPE'
BASE='data/kr/'
CAN=BASE+'canonical/'
IDX=BASE+'generated/index.json'
POL=BASE+'publication-policy.json'
REP='reports/kr-rebuild/catalog-validation.json'
JS='js/korea-index-data.js'
EXT='js/chuncheon-game-index.js'
SUM='js/country-catalog-summary.js'
EDIT='data/editor-overrides.json'
TABLE='reports/korean-names/editor.html'
HOME='index.html'
COMP='tools/build-kr-canonical.cjs'
CORE=[COMP,'js/feature-flags.js']+['tools/lib/kr-'+n+'.cjs' for n in ('canonical','shared-geometry','payload','airport-catalog','arex-timetable')]
READ=[IDX,JS,EXT,SUM,POL,REP,HOME,EDIT,TABLE,'js/data-loader.js','js/korean-service-resolver.js','js/app.bundle.js',*CORE]
CACHE=Path.home()/'.subtype-route-builder'
def need(ok,msg):
    if not ok: raise ValueError(msg)
def sha(b): return hashlib.sha256(b).hexdigest()
def dump(x,pretty=False):
    return json.dumps(x,ensure_ascii=False,allow_nan=False,indent=2 if pretty else None,separators=None if pretty else (',',':'))
def enc(x): return (dump(x,True)+'\n').encode()
def save(p,b):
    p.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=p.parent,delete=False) as f:
        f.write(b if isinstance(b,bytes) else b.encode())
    os.replace(f.name,p)
def pathok(p):
    need(re.fullmatch(r'[a-zA-Z0-9_./-]+',p) and all(i not in ('','.','..') and not i.endswith('.') for i in p.split('/')),f'경로 거부 {p}')
    return p
def fetch(url):
    for i in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'SUBTYPE-Route-Builder'}),timeout=100) as f:
                b=f.read(160000001)
                need(len(b)<=160000000,'160 MB 제한 초과')
                return b
        except Exception as e:
            if i==2 or getattr(e,'code',0)==404: raise
            time.sleep(i+1)
def latest():
    s=json.loads(fetch('https://api.github.com/repos/'+REPO+'/commits/main'))['sha']
    need(re.fullmatch('[a-f0-9]{40}',s),'SHA 확인 실패')
    return s
def decode(obj):
    if obj.get('encoding')=='subtype-route-gzip-v1':
        with gzip.GzipFile(fileobj=io.BytesIO(base64.b64decode(obj['data'],validate=True))) as f:
            r=json.loads(f.read(140000000))['route']
        need(r['id']==obj['routeId'],'압축 파일 ID 불일치')
        return r
    return obj.get('route',obj)
def assigned(b,key):
    t=b.decode('utf-8-sig')
    a,t=t.split(key+'=',1)
    return a+key+'=',json.loads(t.strip().removesuffix(';'))
def run(cmd,root,timeout=1800):
    p=subprocess.run(cmd,cwd=root,capture_output=True,timeout=timeout,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
    need(p.returncode==0,p.stderr.decode('utf8','replace')[-2400:] or p.stdout.decode('utf8','replace')[-1500:] or '실행 실패 '+str(cmd[0]))
    return p.stdout.decode('utf8','replace')
def jsfile(rid): return BASE+'generated/routes/'+pathok(rid)+'.json'
def journeys(r): return r.get('verifiedJourneys') or r.get('draftJourneys') or []
def title(r): return ' · '.join(str(v or '') for v in (r.get('regionKo') or r.get('regionId'),r.get('line',{}).get('ko'),r.get('operator',{}).get('ko'),r.get('id')))
def log0(*args): return None

class Source:
    def __init__(self,src='github',log=log0):
        self.log=log
        self.zip=None
        self.root=None
        self.hashes={}
        self.rev=''
        saved={}
        if str(src).endswith('.srb'):
            saved=json.loads(Path(src).read_bytes())
            src=saved['src']
        self.src=str(src)
        if src=='github':
            self.rev=saved.get('rev') or latest()
            need(re.fullmatch('[a-f0-9]{40}',self.rev),'저장된 SHA 오류')
        else:
            p=Path(src).resolve()
            self.src=str(p)
            if p.is_dir():
                self.root=p
                if (p/'.git').exists() and shutil.which('git'):
                    self.rev=run(['git','rev-parse','HEAD'],p).strip()
            else:
                self.zip=zipfile.ZipFile(p)
                roots=[n[:-len(IDX)] for n in self.zip.namelist() if n.endswith(IDX)]
                need(len(roots)==1,'ZIP 안의 한국 목록을 하나만 남겨 주세요')
                self.prefix=roots[0]
                if re.fullmatch(b'[0-9a-f]{40}',self.zip.comment): self.rev=self.zip.comment.decode()
                self.zstat=p.stat().st_mtime_ns
        for i,n in enumerate(READ):
            log('구조 확인 '+n,int(i*90/len(READ)))
            self.get(n)
        self.index=json.loads(self.get(IDX))
        self.counts=self.index['counts']
        self.policy=json.loads(self.get(POL))
        need(self.index['schemaVersion']==3 and self.policy['mode']=='canonical' and self.index['canonicalContract']=='kr-canonical-v1','한국 데이터 계약 변경')
        self.prefixJS,mirror=assigned(self.get(JS),'window.TRT_KOREA_INDEX')
        need(mirror==self.index and self.counts==json.loads(self.get(REP)),'JS·JSON·검증 보고서 불일치')
        del mirror
        self.prefixSum,self.summary=assigned(self.get(SUM),'window.TRT_COUNTRY_SUMMARY')
        self.extra=assigned(self.get(EXT),'globalThis.TRT_CHUNCHEON_GAME')[1]
        self.edits=json.loads(self.get(EDIT))
        self.rows={x['id']:x for x in self.index['routes']}
        need(len(self.rows)==len(self.index['routes'])==self.policy['publicRouteCount']==self.counts['publicRoutes'],'기존 ID 또는 공개 수 불일치')
        for x in self.extra: self.rows.setdefault(x['id'],x)
        need(len(self.rows)==self.summary['kr']['routes'],'국가 요약 불일치')
        for n,tokens in {HOME:[JS,SUM,EXT,'js/app.bundle.js'],TABLE:[IDX,'TRT_CHUNCHEON_GAME'],'js/data-loader.js':['TRT_KOREA_INDEX','hydrateRailLine'],'js/feature-flags.js':['koreaRoutesReset:false'],COMP:['canonicalContract','searchStations','airportFields'],'js/app.bundle.js':['TRT_KOREA_INDEX','koreanVerifiedChoices']}.items():
            for t in tokens: need(t.encode() in self.get(n),n+' 구조 변경 '+t)
        self.fingerprint=sha(enc(self.hashes))
        need(not saved or saved['fingerprint']==self.fingerprint,'저장된 분석과 현재 파일이 다릅니다. 다시 분석하세요')
        self.inventory=None
        log(f'한국 {len(self.rows):,}개 · 기준 '+(self.rev or 'SHA 미상 '+self.fingerprint[:12]),100)
    def get(self,n):
        pathok(n)
        if self.root:
            p=self.root/n
            need(p.resolve()==p,'연결 경로 금지 '+n)
            b=p.read_bytes()
        elif self.zip:
            need(Path(self.src).stat().st_mtime_ns==self.zstat,'ZIP 변경 감지')
            info=self.zip.getinfo(self.prefix+n)
            need(info.file_size<160000000,'ZIP 항목 크기 초과')
            b=self.zip.read(info)
        else:
            p=CACHE/self.rev/n
            if not p.exists(): save(p,fetch('https://raw.githubusercontent.com/'+REPO+'/'+self.rev+'/'+n))
            b=p.read_bytes()
        h=sha(b)
        need(self.hashes.setdefault(n,h)==h,'분석 후 변경됨 '+n)
        return b
    def snapshot(self,p):
        if self.root: need(not p.resolve().is_relative_to(self.root),'저장소 밖에 분석 파일을 저장하세요')
        save(p,enc(dict(src=self.src,rev=self.rev,fingerprint=self.fingerprint)))
    def check(self):
        if self.root and self.rev: need(run(['git','rev-parse','HEAD'],self.root).strip()==self.rev,'브랜치 변경')
        if self.root or self.zip:
            for n in list(self.hashes): self.get(n)
    def route(self,rid):
        x=self.rows[rid]
        r=decode(json.loads(self.get(x['lazySource'])))
        need(r['id']==rid,'노선 참조 오류 '+rid)
        return r
    def scan(self):
        if self.inventory: return self.inventory
        stops,services,batches={}, {}, {}
        names=self.counts['batches']
        for i,name in enumerate(names):
            self.log(f'원본 {i+1}/{len(names)} '+name,int(60*i/len(names)))
            batch=json.loads(self.get(CAN+name))
            for r in batch['routes']:
                rid=r.get('mergeIntoRouteId',r['id'])
                batches.setdefault(rid,[]).append(name)
                for j in journeys(r):
                    for uid in (j['id'],j.get('service',{}).get('id')):
                        if uid: services[uid]=rid
                    for s in j['stations']:
                        stops[s['id']]=(s['ko'],s['latitude'],s['longitude'])
            del batch
        need(len(stops)==self.counts['uniqueStops'],f"정류장 원본 수 불일치 {len(stops)} / {self.counts['uniqueStops']}")
        self.inventory=stops,services,batches
        return self.inventory
    def outside(self,out):
        out=Path(out).resolve()
        if self.root: need(not out.is_relative_to(self.root),'저장소 밖의 폴더를 선택하세요')
        need(not out.exists(),'새 출력 경로가 필요합니다')
        return out
    def reverse(self,ids,out,whole=True):
        out=self.outside(out)
        deps=set(READ)
        std=[i for i in ids if self.rows[i].get('releaseStatus')!='draft']
        batches=self.scan()[2] if std else {}
        for rid in ids:
            need(re.fullmatch(r'kr-[a-zA-Z0-9_-]+',rid),'잘못된 노선 ID')
            self.log('역추출 '+rid)
            row=self.rows[rid]
            r=self.route(rid)
            deps.add(row['lazySource'])
            files=[CAN+n for n in batches.get(rid,[])]
            if rid.startswith('kr-bus-chuncheon-'):
                files+=['korea-bus-generator/chuncheon_subtype/'+rid+'.json','tools/build-chuncheon-game.cjs']
            deps.update(files)
            save(out/'TEMPLATES'/(rid+'.json'),enc(r))
            keys={rid,row['operatorId'],*(s['id'] for j in journeys(r) for s in j['stations']),*(j['id'] for j in journeys(r))}
            edits={k:{a:v for a,v in d.items() if a in keys or any(z in a for z in (rid,))} for k,d in self.edits.items() if isinstance(d,dict)}
            save(out/'RELATED'/(rid+'.json'),enc(dict(index=row,editor=edits,sources=files,operator=[o for o in self.index['operators'] if o['id']==row['operatorId']])))
        for n in sorted(deps):
            if whole or n not in READ: save(out/'ORIGINAL'/n,self.get(n))
        self.check()
        save(out/'dependencies.json',enc(dict(revision=self.rev,ids=ids,files={n:self.hashes.get(n) for n in sorted(deps)})))
        return out

FIELDS='id regionId regionKo municipalityKo mode number line operatorId operator coOperators category categoryKo color url license date journey pattern direction trip order stopId ko original lat lon path'.split()
LABELS='노선ID 지역ID 지역명 시군구 교통수단 번호 한글노선명 운영사ID 운영사 공동배차(|) 분류 세부분류 RGB 출처URL 이용조건 자료일 운행계통ID 계통명 방향 운행근거ID 순서 정류장ID 정류장명 원어명 위도 경도 다음정류장까지선형'.split()
DEFAULT=dict.fromkeys(FIELDS,'')
DEFAULT.update(mode='bus',category='city_bus',color='#2360B5',direction='forward')
def forms(out):
    out.mkdir(exist_ok=True,parents=True)
    for ext in ('csv','json'):
        p=out/('route_template.'+ext)
        need(not p.exists(),'양식 파일이 이미 있습니다 '+str(p))
    with (out/'route_template.csv').open('w',encoding='utf-8-sig',newline='') as f:
        w=csv.DictWriter(f,fieldnames=FIELDS)
        w.writeheader()
        w.writerow(DEFAULT)
    save(out/'route_template.json',enc([DEFAULT]))
    save(out/'fields.txt','\n'.join(k+' = '+v for k,v in zip(FIELDS,LABELS))+'\npath = [[위도,경도], ...] 양 끝 정류장 포함. 마지막 행은 비움. 방향마다 순서 1부터. 날짜 YYYY-MM-DD.')
    return out
def fromrows(rows):
    grouped={}
    for i,row in enumerate(rows,1):
        x={**DEFAULT,**row}
        need(x['id'] and x['journey'],f'{i}행 노선 ID 및 계통 ID 필요')
        grouped.setdefault(str(x['id']),{}).setdefault(str(x['journey']),[]).append(x)
    result=[]
    for rid,groups in grouped.items():
        a=next(iter(groups.values()))[0]
        no=str(a['number'])
        route=dict(id=rid,schemaVersion=2,countryId='kr',mode=a['mode'],regionId=a['regionId'],regionKo=a['regionKo'],operatorId=a['operatorId'],operator={'ko':a['operator']},line={'ko':a['line']},category=a['category'],normalizedCategory=a['category'],categoryKo=a['categoryKo'],regionalCategory=a['categoryKo'],color=a['color'],releaseStatus='verified',geometryReady=True,verifiedJourneys=[])
        if a['municipalityKo']: route['municipalityKo']=a['municipalityKo']
        if no: route.update(routeNumber=no,originalRouteNumber=no)
        if a['coOperators']: route['operatorNamesKo']=list(dict.fromkeys([a['operator']]+[v.strip() for v in a['coOperators'].split('|') if v.strip()]))
        need(a['url'].startswith('https://') and a['license'],'공식 HTTPS 출처와 이용 조건 필요')
        datetime.strptime(a['date'],'%Y-%m-%d')
        route['sourceRefs']=[dict(url=a['url'],license=a['license'],sourceDate=a['date'])]
        route['operationalEvidence']=dict(url=a['url'],checkedAt=a['date'])
        for jid,group in groups.items():
            group.sort(key=lambda x:int(x['order']))
            first=group[0]
            need(len(group)>1 and first['trip'] and first['direction'],jid+' 정류장 2개 및 운행 근거와 방향 필요')
            g=[]; stops=[]; seg=[]
            for i,x in enumerate(group):
                need(int(x['order'])==i+1,jid+' 순서 중복 또는 누락')
                for k in FIELDS[:16]:
                    need(not x[k] or x[k]==a[k],f'{rid} {i+1}행 {k} 상충')
                for k in ['direction','pattern','trip']:
                    need(not x[k] or x[k]==first[k],jid+' '+k+' 상충')
                stops.append(dict(id=str(x['stopId']),ko=x['ko'],sourceName=x['original'] or x['ko'],latitude=float(x['lat']),longitude=float(x['lon']),geometryIndex=max(0,len(g)-1),sourceStationOrder=i+1))
                if i==len(group)-1:
                    need(not x['path'],jid+' 종점 이후 선형 확인')
                    break
                pts=json.loads(x['path']) if isinstance(x['path'],str) and x['path'] else x['path']
                need(isinstance(pts,list) and len(pts)>=2 and (not g or g[-1]==pts[0]),f'{jid} {i+1}구간 실제 선형 누락 또는 연결 오류')
                seg.append(dict(fromStationId=str(x['stopId']),toStationId=str(group[i+1]['stopId']),geometry=pts))
                g.extend(pts[1:] if g else pts)
            pattern=first['pattern'] or stops[-1]['ko']+' 방면'
            route['verifiedJourneys'].append(dict(id=jid,patternId=jid,directionId=first['direction'],patternName={'ko':pattern},tripIds=[str(first['trip'])],stations=stops,geometry=g,directedSegments=seg,service=dict(id=jid,nameKo=pattern,stops=[s['id'] for s in stops])))
        route.update(stations=route['verifiedJourneys'][0]['stations'],geometry=route['verifiedJourneys'][0]['geometry'])
        result.append(route)
    return result
def readfiles(paths,mapping=None):
    rows=[]; native=[]
    keys=dict(zip(LABELS,FIELDS))
    keys.update(mapping or {})
    for path in paths:
        p=Path(path)
        try:
            b=p.read_bytes()
            if p.suffix.lower()=='.csv':
                try: t=b.decode('utf-8-sig')
                except UnicodeError: t=b.decode('cp949')
                data=list(csv.DictReader(io.StringIO(t)))
            elif p.suffix.lower()=='.xml':
                root=ET.fromstring(b)
                data=[{**r.attrib,**{s.tag.split('}')[-1]:s.text or '' for s in r}} for r in root]
            else:
                data=json.loads(b)
                if isinstance(data,dict): data=data.get('routes',[data])
            for x in data:
                if any(k in x for k in ('verifiedJourneys','draftJourneys','route','encoding')): native.append(decode(x))
                else:
                    row={keys.get(k,k):v.strip() if isinstance(v,str) else v for k,v in x.items()}
                    need(not set(row).difference(FIELDS),'필드 매핑 필요 '+str(set(row).difference(FIELDS)))
                    rows.append(row)
        except Exception as e: raise ValueError(str(p)+' → '+str(e)) from e
    return native+fromrows(rows)
def clone(r,rid):
    x=copy.deepcopy(r)
    x['id']=rid
    for i,j in enumerate(journeys(x),1):
        uid=rid+'-direction-'+str(i)
        j.update(id=uid,patternId=uid)
        if j.get('service'): j['service']['id']=uid
    if x.get('services'): x['services']=[j['service'] for j in journeys(x) if 'service' in j]
    for k in ['mergedRecords','mergeIntoRouteId','operationalEvidenceByJourney']: x.pop(k,None)
    return x
def validate(r):
    rid=r['id']
    need(re.fullmatch('kr-[a-z0-9-]{1,105}',rid) and r['countryId']=='kr','한국 공개 노선 ID 필요 '+rid)
    need(r.get('releaseStatus')=='verified' and r.get('verifiedJourneys') and not r.get('draftJourneys') and not r.get('mergeIntoRouteId'),rid+' 초안·병합 자료는 공개 불가. 실제 운행 근거와 검증 계통을 확인하세요.')
    need(r.get('category') and r.get('operatorId') and r['line']['ko'] and r['operator']['ko'],rid+' 분류·운영사·이름 확인')
    if r.get('color'): need(re.fullmatch('#[0-9a-fA-F]{6}',r['color']),rid+' RGB는 #RRGGBB')
    for j in journeys(r):
        ss=j['stations']
        need(len(ss)>=2 and j['service']['stops']==[s['id'] for s in ss],j['id']+' 정류장 참조 불일치')
        for s in ss:
            need(s['id'] and s['ko'] and 32<=s['latitude']<=39.5 and 124<=s['longitude']<=132,'정류장 ID·한글명·좌표 확인 '+str(s.get('id')))
    need(r.get('stations',journeys(r)[0]['stations'])==journeys(r)[0]['stations'] and r.get('geometry',journeys(r)[0]['geometry'])==journeys(r)[0]['geometry'],rid+' 대표 정류장/선형과 첫 계통 불일치')
def compile_stage(src,stage,batches,full=False):
    need(shutil.which('node'),'저장소 공식 컴파일러에 Node.js 22 이상 필요 (nodejs.org)')
    for n in CORE: save(stage/n,src.get(n))
    for n,b in batches.items(): save(stage/n,b)
    if full:
        for name in src.counts['batches']:
            if CAN+name not in batches: save(stage/CAN/name,src.get(CAN+name))
        for n in [IDX,CAN+'arex-short-turns.json',BASE+'physical/suseo-pyeongtaek.json',BASE+'v2/source/osm-ways.json']:
            save(stage/n,src.get(n))
        for i,x in enumerate(src.index['routes']):
            if not i%100: src.log('기존 노선 대조 '+str(i))
            save(stage/x['lazySource'],src.get(x['lazySource']))
    elif any(b'sparseSourceEdges' in b for b in batches.values()):
        n=BASE+'v2/source/osm-ways.json'
        save(stage/n,src.get(n))
    src.log('공식 컴파일러 실행',70)
    run(['node','--max-old-space-size=12288',COMP,'--publish'],stage)
    return json.loads((stage/IDX).read_bytes())
def csvbytes(rows):
    f=io.StringIO(newline='')
    csv.writer(f).writerows([["'"+v if isinstance(v,str) and v.startswith(('=','+','-','@')) else v for v in row] for row in rows])
    return f.getvalue().encode('utf-8-sig')
def page(t,items):
    return '<!doctype html><meta charset=utf-8><title>'+html.escape(t)+'</title><style>body{font:16px/1.7 system-ui;margin:6%;color:#18344a}td{padding:8px;border-bottom:1px solid #ccd}td:first-child{font-weight:bold;white-space:nowrap}</style><h1>'+html.escape(t)+'</h1><table>'+''.join('<tr>'+''.join('<td>'+html.escape(str(v))+'</td>' for v in row)+'</tr>' for row in items)+'</table>'

def patch_lines(before,after,n):
    a,b=before.splitlines(True),after.splitlines(True)
    old=('a/'+n if before else '/dev/null').encode()
    new=('b/'+n).encode()
    if max(len(a),len(b))<22000:
        yield from difflib.diff_bytes(difflib.unified_diff,a,b,old,new)
        return
    start=end=0
    limit=min(len(a),len(b))
    while start<limit and a[start]==b[start]:start+=1
    while start+end<limit and a[-end-1]==b[-end-1]:end+=1
    lo=max(0,start-3)
    hi=len(a)-max(0,end-3)
    hj=len(b)-max(0,end-3)
    yield b'--- '+old+b'\n+++ '+new+b'\n'
    yield f'@@ -{lo+1 if a else 0},{hi-lo} +{lo+1},{hj-lo} @@\n'.encode()
    for line in a[lo:start]: yield b' '+line
    for line in a[start:len(a)-end]: yield b'-'+line
    for line in b[start:len(b)-end]: yield b'+'+line
    for line in a[len(a)-end:hi]: yield b' '+line

def build(src,records,out,*args,**kwargs):
    out=src.outside(out)
    try:
        return _build(src,records,out,*args,**kwargs)
    except Exception as e:
        if not isinstance(e,InterruptedError):
            save(out/'INCOMPLETE','적용 금지')
            save(out/'REPORT/validation_report.html',page('검증 실패',[['FAIL',str(e)],['NOT TESTED','실패 이후 단계']]))
            save(out/'REPORT/execution_log.txt',traceback.format_exc())
            src.log('실패 보고서 '+str(out))
        raise
def _build(src,records,out,policy='keep',part='all',full=False,browser=False,archive=False,diff=False):
    out=src.outside(out)
    need(records,'입력 노선을 선택하세요')
    checks=[]; events=[]; duplicates=[]; accepted={}; updates=set()
    def note(msg,progress=None):
        events.append(msg)
        src.log(msg,progress)
    def check(state,label): checks.append([state,label]); note(state+' '+label)
    def warn(msg): check('WARNING',msg)
    stops0,svc0,batchmap=src.scan()
    stops=stops0.copy(); svc=svc0.copy()
    ops={x['id']:x['names']['ko'] for x in src.index['operators']}
    numbers={}
    def key(r): return (r.get('regionId'),str(r.get('routeNumber') or r['line']['ko']))
    for row in src.rows.values(): numbers.setdefault(key(row),[]).append(row)
    for raw in records:
        r=copy.deepcopy(raw)
        if 'lineColor' in r and r.get('color'): r['lineColor']=r['color']
        validate(r)
        rid=r['id']
        need(not rid.startswith('kr-bus-chuncheon-'),'별도 초안 식별자는 정식 신규 등록에 사용할 수 없습니다')
        need(rid not in accepted,'입력 ID 중복 '+rid)
        old=src.rows.get(rid)
        candidates=numbers.get(key(r),[])
        same=[x for x in candidates if x['operatorId']==r['operatorId'] and x.get('municipalityKo')==r.get('municipalityKo')]
        if old or candidates:
            duplicates.append([rid,'ID' if old else '지역·번호',' '.join(x['id'] for x in candidates),policy])
            if old:
                if policy in ('skip','keep'): note('기존 유지 '+rid); continue
                need(policy=='update','별도 등록은 새 노선 ID로 복제하세요 '+rid)
                before=src.route(rid)
                need(before.get('verifiedJourneys')==r['verifiedJourneys'],'공식 빌드 규칙상 기존 공개 계통 변경 불가')
                need(set(before)-set(r)<={'canonicalContract'},'기존 필드 손실 차단 '+rid)
                need(len(batchmap.get(rid,[]))==1,'병합 원본은 메타데이터 변경 불가')
                updates.add(rid)
            elif same and policy in ('keep','skip'): note('중복 의심 제외 '+rid); continue
            elif policy=='skip': continue
            else: warn('번호 일치 · 다른 경로인지 확인 '+rid)
        need(r['regionId'] in {v['regionId'] for v in src.rows.values()},'기존 지역 필터에 없는 지역 '+r['regionId'])
        need(r['category'] in {v['category'] for v in src.rows.values()},'기존 분류에 없음 '+r['category'])
        oid=r['operatorId']; ko=r['operator']['ko']
        need(ops.setdefault(oid,ko)==ko,'운영사 ID 충돌 '+oid)
        if any(k!=oid and v==ko for k,v in ops.items()): warn('동명 운영사 ID 확인 '+oid)
        line=src.edits['lines'].get(rid,{})
        if line and (not isinstance(line,dict) or line.get('ko',r['line']['ko'])!=r['line']['ko'] or line.get('color',r.get('color'))!=r.get('color')): warn('편집표 우선 적용 '+rid)
        if src.edits['operators'].get(oid,ko)!=ko: warn('운영사 편집값 우선 적용 '+oid)
        reused=set()
        for j in journeys(r):
            for uid in {j['id'],j['service']['id']}:
                need(uid and (uid not in svc or rid in updates and svc[uid]==rid),'운행계통 ID 충돌 '+str(uid))
                svc[uid]=rid
            for s in j['stations']:
                sid=s['id']; val=(s['ko'],s['latitude'],s['longitude'])
                if sid in stops:
                    a,b,c=stops[sid]
                    need(a==val[0] and math.hypot(b-val[1],c-val[2])<.0005,'동일 ID 정류장명/좌표 충돌 '+sid)
                    reused.add(sid)
                stops[sid]=val
                if sid in src.edits['stations'] and src.edits['stations'][sid]!=s['ko']: warn('정류장 편집값 확인 '+sid)
        note(f'{rid} · 정류장 ID 재사용 {len(reused)}')
        accepted[rid]=r
        numbers.setdefault(key(r),[]).append(r)
    changes={}; originals={}; batches={}; paths={}
    def put(n,b,exists):
        pathok(n)
        if exists:
            original=src.get(n)
            if original==b:return
            originals[n]=original
        else:
            if src.root: need(not (src.root/n).exists(),'미등록 기존 파일 보호 '+n)
            elif src.zip: need(src.prefix+n not in src.zip.namelist(),'ZIP 기존 파일 충돌 '+n)
            else:
                import urllib.error
                try: fetch('https://raw.githubusercontent.com/'+REPO+'/'+src.rev+'/'+n)
                except urllib.error.HTTPError as e:
                    if e.code!=404: raise
                else: raise ValueError('기존 원격 파일 충돌 '+n)
        changes[n]=b
    index=copy.deepcopy(src.index)
    report=index['counts']
    existing={x['id']:i for i,x in enumerate(index['routes'])}
    summary=copy.deepcopy(src.summary)
    for rid,r in accepted.items():
        if rid in updates:
            n=CAN+batchmap[rid][0]
            batch=json.loads(batches[n] if n in batches else src.get(n))
            orig=next(x for x in batch['routes'] if x['id']==rid)
            for k in ('line','category','categoryKo','normalizedCategory','regionalCategory','operator','operatorId','operatorNamesKo','color','lineColor','routeNumber','originalRouteNumber','regionId','regionKo','municipalityKo'):
                if k in r: orig[k]=r[k]
            batches[n]=(dump(batch)+'\n').encode()
        else:
            n=CAN+'builder-'+sha(rid.encode())[:20]+'-batch.json'
            batches[n]=(dump(dict(schemaVersion=2,routes=[r]))+'\n').encode()
            report['batches'].append(Path(n).name)
        paths[rid]=n
    with tempfile.TemporaryDirectory(prefix='SUBTYPE-') as tmp:
        stage=Path(tmp)
        if accepted:
            built=compile_stage(src,stage,batches,full)
            for n,b in batches.items(): put(n,b,Path(n).name in src.counts['batches'])
            compiled={x['id']:x for x in built['routes']}
            for rid in accepted:
                x=compiled[rid]
                n=x['lazySource']
                need(n==jsfile(rid),'예상하지 못한 로더 경로')
                payload=(stage/n).read_bytes()
                rr=decode(json.loads(payload))
                need(rr['id']==rid and rr['verifiedJourneys']==accepted[rid]['verifiedJourneys'],'컴파일 운행계통 손실 '+rid)
                put(n,payload,rid in updates)
                if rid in updates:
                    old=index['routes'][existing[rid]]
                    need(old['mode']==x['mode'] and old['operatorId']==x['operatorId'],'기존 교통수단·운영사 ID 교체 금지')
                    report['byCategory'][old.get('normalizedCategory') or old['category']]-=1
                    index['routes'][existing[rid]]=x
                else:
                    index['routes'].append(x)
                    report['byMode'][x['mode']]=report['byMode'].get(x['mode'],0)+1
                    report['playableDirections']+=x['serviceCount']
                cat=x.get('normalizedCategory') or x['category']
                report['byCategory'][cat]=report['byCategory'].get(cat,0)+1
            for op in built['operators']:
                if op['id'] not in {o['id'] for o in index['operators']}: index['operators'].append(op)
            report['batches'].sort()
            report.update(publicRoutes=len(index['routes']),uniqueStops=len(stops))
            if full:
                need({x['id'] for x in index['routes']}==set(compiled),'공식 빌드 목록 차이')
                for x in src.index['routes']:
                    if x['id'] not in updates: need(compiled[x['id']]==x,'기존 색인 변경 '+x['id'])
                index=built
                report=index['counts']
            need(all(a==b or a['id'] in updates for a,b in zip(src.index['routes'],index['routes'])) or full,'기존 목록 보존 실패')
            check('PASS','공식 컴파일러 '+('전체 재빌드' if full else '선택 배치')+' · 기존 색인 보존 · 계통 대조')
            summary['kr']=dict(routes=len(index['routes'])+len(src.extra),stops=sum(int(x.get('stationCount') or 0) for x in index['routes']+src.extra))
            need(summary['kr']['routes']==len(src.rows)+len(accepted)-len(updates),'국가 목록 수 오류')
            put(IDX,enc(index),True)
            put(JS,(src.prefixJS+dump(index)+';\n').encode(),True)
            put(SUM,(src.prefixSum+dump(summary)+';\n').encode(),True)
            put(POL,enc(dict(src.policy,publicRouteCount=len(index['routes']))),True)
            put(REP,enc(report),True)
            page0=src.get(HOME).decode()
            for n in (JS,SUM):
                if n in changes:
                    page0,num=re.subn('('+re.escape(n)+r'\?v=)[\w.-]+',lambda m:m[1]+sha(changes[n])[:12],page0)
                    need(num==1,'캐시 키 확인 '+n)
            put(HOME,page0.encode(),True)
            for n,b in changes.items():
                save(stage/n,b)
                if n.endswith('.json'): json.loads(b)
            need(assigned((stage/JS).read_bytes(),'window.TRT_KOREA_INDEX')[1]==json.loads((stage/IDX).read_bytes()),'로더 미러 오류')
            check('PASS',f"한국 {len(src.rows)} → {summary['kr']['routes']} · JSON 문법 · JS 동기화 · 편집표 참조 경로")
            if browser: note('브라우저 검사 시작')
            if browser: check('PASS','브라우저 '+browser_test(src,stage,list(accepted)))
            else: check('NOT TESTED','브라우저 검색·지도·타이핑·완주')
        else: warn('등록 대상 없음 · 중복 처리 확인')
        check('NOT TESTED','실제 도로 스냅 서버 · 외부 배포 · 물리 키보드 IME')
        if not full: check('NOT TESTED','전체 원본 재빌드')
        selected={n:b for n,b in changes.items() if part=='all' or (part=='old')==(n in originals)}
        missing=sorted(set(changes)-set(selected))
        if missing: warn('부분 추출 · 단독 적용 금지 '+', '.join(missing))
        src.check()
        note('원본 해시 재확인',90)
        reportdir=out/'REPORT'
        out.mkdir(parents=True)
        save(out/'INCOMPLETE','추출 중 · 적용 금지')
        rows=[['path','type','before_sha256','after_sha256','included']]
        for n,b in changes.items():
            old=originals.get(n)
            rows.append([n,'M' if old else 'A',sha(old) if old else '',sha(b),n in selected])
            if n in selected:
                save(out/'PATCH'/n,b)
                if old: save(out/'BACKUP'/n,old)
        if diff:
            note('Git diff 생성')
            with (out/'changes.diff').open('wb') as f:
                for n,b in selected.items():
                    before=originals.get(n,b'')
                    f.write(('diff --git a/'+n+' b/'+n+'\n'+('' if before else 'new file mode 100644\n')).encode())
                    for ln in patch_lines(before,b,n):
                        f.write(ln if ln.endswith(b'\n') else ln+b'\n\\ No newline at end of file\n')
        save(reportdir/'changed_files.csv',csvbytes(rows))
        save(reportdir/'duplicate_report.csv',csvbytes([['id','reason','candidates','action']]+duplicates))
        save(reportdir/'dependency_report.json',enc(dict(revision=src.rev,source=src.fingerprint,dependencies=src.hashes,records=paths,excluded=missing,changes=rows[1:],checks=checks)))
        save(reportdir/'analysis_report.html',page(TITLE,[['기준',src.rev or src.fingerprint],['국가별',dump(summary)],['공개 계통',report['playableDirections']],['고유 정차지',report['uniqueStops']],*rows]))
        save(reportdir/'validation_report.html',page('등록 검사',checks))
        save(reportdir/'execution_log.txt','\n'.join(events))
        save(out/'README.txt',('부분 추출 · 단독 적용 금지\n' if missing else '')+'기준 '+(src.rev or src.fingerprint)+'\n적용 전 GUI에서 대상 해시 대조. PATCH 내용만 저장소 루트에 복사. BACKUP은 기존 파일 복원용입니다. 새 파일은 changed_files.csv의 A 항목을 확인하세요. 자동 커밋 없음.')
        (out/'INCOMPLETE').unlink()
        if archive: shutil.make_archive(str(out),'zip',out)
        note(f'완료 · 신규 {len(changes)-len(originals)} 수정 {len(originals)} 중복 {len(duplicates)} 경고 {sum(s=="WARNING" for s,_ in checks)}',100)
        return out

PW=r"""
const fs=require('fs'),path=require('path'),{chromium}=require('playwright-core');
(async()=>{
const browser=await chromium.launch({headless:true,...(process.env.CHROME_BIN?{executablePath:process.env.CHROME_BIN}:{channel:'msedge'})});
try{
const p=await browser.newPage();
p.on('pageerror',e=>console.error(e.message));
await p.route('**/*',async req=>{
 const u=new URL(req.request().url());
 if(u.origin!=='http://localhost:8787')return req.abort();
 const n=u.pathname.slice(1);
 if(!/^[\w./-]+$/.test(n)||n.includes('..')||!fs.existsSync(n)||!fs.statSync(n).isFile())return req.fulfill({status:404,body:''});
 if(n==='js/app.bundle.js'){
 const code=fs.readFileSync(n,'utf8').replace(/const game=new Game\([^\n]+/,m=>m+'\nwindow.rb={game,loadTransportData,hydrateRailLine,koreanVerifiedChoices,resolveKoreanVerifiedChoice,chuncheonGameChoices,resolveChuncheonGame,searchable,probe(list,row){countryId="kr";builtin=routes=list;regionFilter=row.regionId;transportGroup=routeTransportGroup(row);category=transportGroup==="bus"?krBusType(row):"all";operatorFilter=operatorKey(row);document.getElementById("route-search").value=row.line.ko;renderRoutes();const card=[...document.querySelectorAll("#route-grid [data-route]")].find(b=>b.dataset.route===row.id);if(!filteredRoutes().some(y=>y.id===row.id)||!card||card.disabled)throw Error("filter/card "+row.id);return [card.textContent.trim().slice(0,90),card.style.getPropertyValue("--route-color"),category]}};');
 return req.fulfill({contentType:'application/javascript',body:code});
 }
 return req.fulfill({path:path.resolve(n)});
});
await p.goto('http://localhost:8787/index.html');
await p.waitForFunction(()=>window.rb,null,{timeout:20000});
const output=await p.evaluate(async ids=>{
 const a=window.rb,d=await a.loadTransportData('kr'),g=a.game;
 let results=[];
 for(const id of ids){
 const row=d.lines.find(x=>x.id===id);
 if(!row)throw Error('loader '+id);
 const card=a.probe(d.lines,row);
 if(!card[0]||!card[1])throw Error('label/color '+id);
 const expected=window.TRT_KOREA_INDEX.routes.find(x=>x.id===id);
 if(expected?.color&&card[1].trim().toLowerCase()!==expected.color.toLowerCase())throw Error('RGB '+id+' '+expected.color+' / '+card[1]+' (편집표와 테마 확인)');
 const r=await a.hydrateRailLine(row),draft=r.releaseStatus==='draft';
 const choices=draft?a.chuncheonGameChoices(r):a.koreanVerifiedChoices(r);
 if(!choices.length||!a.searchable(row)||!row.operator?.ko||!row.line?.ko)throw Error('choice/search '+id);
 for(const c of choices){
 const x=draft?a.resolveChuncheonGame(c,r):a.resolveKoreanVerifiedChoice(c,r);
 let done=null;g.onFinish=v=>done=v;
 if(!g.start(x.route,{service:x.service.id,stationAdvance:'space',motion:false,input:'ko',display:'ko'}))throw Error('start '+id);
 if(g.resolvedRoute.fallbackGeometry||g.sequence.length!==x.service.stops.length)throw Error('geometry '+id);
 for(let i=0;i<x.service.stops.length+2&&!done;i++){
 const input=document.querySelector('#typing-input');
 if(!g.typing.targets[0])throw Error('typing target '+id);
 input.value=g.typing.targets[0];input.dispatchEvent(new Event('input',{bubbles:true}));
 g.advance();
 }
 if(!done?.routeIntegrity)throw Error('completion '+id+' '+g.phase+' '+g.typedStationIds.length);
 results.push([id,c.id,done.completed,card]);
 }
 }
 return results;
},JSON.parse(fs.readFileSync('ids.json','utf8')));
await p.goto('http://localhost:8787/reports/korean-names/editor.html?country=kr');
const editor=await p.evaluate(async ids=>{
 const rows=await window.koreaLineRows();
 return ids.slice(0,-1).map(id=>{
 const item=rows.find(x=>x[2]===id);
 if(!item||!item[1]||!item[3]||!item[7])throw Error('editor '+id);
 return [id,item[1],item[3],item[6]];
 });
},JSON.parse(fs.readFileSync('ids.json','utf8')));
console.log(JSON.stringify({output,editor}));
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
"""
def browser_test(src,stage,ids):
    template=src.get(HOME).decode()
    for p in set(re.findall(r'["\'](?:\./)?((?:js|css)/[\w./-]+\.(?:js|css))',template))|{EDIT,TABLE,'js/app.bundle.js',EXT,BASE+'physical/suseo-pyeongtaek.json'}:
        if not (stage/p).exists(): save(stage/p,src.get(p))
    control=src.extra[0]
    save(stage/control['lazySource'],src.get(control['lazySource']))
    save(stage/'ids.json',enc(ids+[control['id']]))
    save(stage/'probe.cjs',PW)
    return run(['node','probe.cjs'],stage,240).strip()

def verify_folder(out,target,restore=None):
    need(not (out/'INCOMPLETE').exists(),'불완전한 출력')
    meta=json.loads((out/'REPORT/dependency_report.json').read_bytes())
    need(not meta['excluded'],'부분 패치 적용 불가')
    for n,kind,old,new,inc in meta['changes']:
        pathok(n)
        p=target/n
        need(p.resolve().is_relative_to(target.resolve()),'잘못된 경로')
        need(sha((out/'PATCH'/n).read_bytes())==new,'패치 손상 '+n)
        if restore:
            need(not restore.resolve().is_relative_to(target.resolve()),'복원본은 저장소 밖에 추출하세요')
            need(p.exists() and sha(p.read_bytes())==new,'적용 이후 변경됨 '+n)
            if old:
                data=(out/'BACKUP'/n).read_bytes()
                need(sha(data)==old,'백업 손상 '+n)
                save(restore/n,data)
        else: need((sha(p.read_bytes()) if p.exists() else '')==old,'적용 대상 불일치 '+n)
    if restore: save(restore/'삭제검토.txt','\n'.join(x[0] for x in meta['changes'] if x[1]=='A'))
    return restore
def openpath(p):
    need(p is not None and p.exists(),'파일이 없습니다')
    if os.name=='nt': os.startfile(p)
    else: webbrowser.open(p.resolve().as_uri())
def newdir(base,name='SUBTYPE_OUTPUT'):
    return Path(base)/(name+'_'+datetime.now().strftime('%Y%m%d_%H%M%S_%f'))
def button(parent,text,fn):
    b=ttk.Button(parent,text=text,command=fn)
    b.pack(side='left',padx=3,pady=3)
    return b
class App(tk.Tk):
    def __init__(self):
        super().__init__()
        self.title(TITLE)
        self.geometry('1190x810')
        self.minsize(900,640)
        self.src=self.out=None
        self.pending=[]; self.visible=[]; self.mapping={}
        self.q=queue.Queue(); self.busy=False; self.cancel=threading.Event()
        self.resume=threading.Event(); self.resume.set()
        self.last=None
        self.filter=tk.StringVar(); self.area=tk.StringVar(value='전체')
        self.policy=tk.StringVar(value='기존 유지')
        self.part=tk.StringVar(value='전체 변경')
        self.browser=tk.BooleanVar(); self.full=tk.BooleanVar()
        self.archive=tk.BooleanVar(); self.diff=tk.BooleanVar()
        self.columnconfigure(0,weight=1); self.rowconfigure(3,weight=1)
        self.info=tk.StringVar(value='저장소를 선택하세요  |  한국 공개 데이터 · 버스 및 철도')
        self.stats=tk.StringVar(value='대기 0  ·  생성 전')
        bar=tk.Frame(self,bg='#102c42')
        bar.grid(row=0,column=0,sticky='ew')
        tk.Label(bar,text=TITLE,bg='#102c42',fg='white',font=('맑은 고딕',17,'bold')).pack(side='left',padx=16,pady=13)
        tk.Label(bar,textvariable=self.stats,bg='#102c42',fg='#98ead6').pack(side='right',padx=14)
        ttk.Label(self,textvariable=self.info).grid(row=1,column=0,sticky='w',padx=12,pady=6)
        top=ttk.Frame(self);top.grid(row=2,column=0,sticky='ew',padx=8)
        menu=tk.Menu(self); self.config(menu=menu)
        commands=[
        ('저장소 관리',[('GitHub main',lambda:self.load('github')),('ZIP',lambda:self.load(fd.askopenfilename(filetypes=[('ZIP','*.zip')]))),('로컬 폴더',lambda:self.load(fd.askdirectory())),('분석 열기',lambda:self.load(fd.askopenfilename(filetypes=[('분석','*.srb')]))),('분석 저장',self.snapshot),('다시 분석',lambda:self.load(self.source().src)),('최신 버전 확인',lambda:self.job(lambda:self.log('main '+latest()+' / 현재 '+self.source().rev)))]),
        ('노선 관리',[('신규 작성',self.form),('파일 추가',lambda:self.imports(False)),('폴더 추가',lambda:self.imports(True)),('필드 매핑',self.mapfields),('기존 복제',self.duplicate),('역추출',self.extract),('양식 생성',self.templates)]),
        ('데이터 편집',[('노선·운영사·색상·정류장·계통 편집',self.edit),('선택 삭제 (대기열)',self.remove),('입력 저장',self.saverecords)]),
        ('파일 생성',[('중복 후보 비교',self.compare),('의존성·무결성 검사 및 미리보기',lambda:self.generate(True)),('변경 전후 비교',self.comparefiles),('선택 PATCH 생성',self.generate)]),
        ('검증',[('공식 빌드 및 브라우저 검사',self.play),('덮어쓰기 전 해시 검사',lambda:self.verify(False)),('검증 보고서',lambda:openpath(self.out/'REPORT/validation_report.html'))]),
        ('내보내기',[('변경 파일 추출',self.generate),('백업 복원본 추출',lambda:self.verify(True)),('결과 폴더',lambda:openpath(self.out))])]
        for name,cmds in commands:
            m=tk.Menu(menu,tearoff=0);menu.add_cascade(label=name,menu=m)
            for label,fn in cmds: m.add_command(label=label,command=fn)
        for label,fn in commands[0][1][:3]+commands[1][1][:3]+commands[1][1][-1:]: button(top,label,fn)
        middle=ttk.Panedwindow(self,orient='horizontal');middle.grid(row=3,column=0,sticky='nsew',padx=10,pady=6)
        def panel(name):
            f=ttk.LabelFrame(middle,text=name,padding=6); middle.add(f,weight=1)
            return f
        left=panel('등록 노선  /  Ctrl · Shift 다중 선택')
        right=panel('추가 대기열  /  선택하지 않으면 전체 처리')
        line=ttk.Frame(left);line.pack(fill='x')
        self.combo=ttk.Combobox(line,textvariable=self.area,state='readonly',width=14,values=['전체'])
        self.combo.pack(side='left')
        ttk.Entry(line,textvariable=self.filter).pack(side='left',expand=True,fill='x')
        button(line,'검색',self.refresh)
        self.combo.bind('<<ComboboxSelected>>',lambda e:self.refresh())
        def listing(parent):
            holder=ttk.Frame(parent);holder.pack(fill='both',expand=True)
            lb=tk.Listbox(holder,selectmode='extended',exportselection=False,width=46,bd=0,selectbackground='#17685e')
            scroll=ttk.Scrollbar(holder,command=lb.yview)
            scroll.pack(side='right',fill='y');lb.config(yscrollcommand=scroll.set)
            x=ttk.Scrollbar(holder,orient='horizontal',command=lb.xview);x.pack(side='bottom',fill='x');lb.config(xscrollcommand=x.set)
            lb.pack(fill='both',expand=True)
            return lb
        self.lb=listing(left)
        self.pendingbox=listing(right)
        self.pendingbox.bind('<Double-1>',lambda e:self.edit())
        for label,fn in [('복제',self.duplicate),('역추출',self.extract),('지역 전체 선택',lambda:self.lb.selection_set(0,'end')),('대기열로',self.enqueue)]: button(left,label,fn)
        for label,fn in [('편집',self.edit),('비교',self.compare),('제외',self.remove),('전체 선택',lambda:self.pendingbox.selection_set(0,'end'))]: button(right,label,fn)
        opts=ttk.Frame(self);opts.grid(row=4,column=0,sticky='ew',padx=10)
        for v,values in [(self.policy,['기존 유지','메타데이터 갱신','별도 등록','건너뛰기']),(self.part,['전체 변경','신규만','수정만'])]:
            ttk.Combobox(opts,values=values,textvariable=v,width=15,state='readonly').pack(side='left')
        for label,var in [('전체 재빌드',self.full),('브라우저',self.browser),('ZIP',self.archive),('Git diff',self.diff)]: ttk.Checkbutton(opts,text=label,variable=var).pack(side='left')
        button(opts,'검사·미리보기',lambda:self.generate(True));button(opts,'PATCH 추출',self.generate)
        button(opts,'결과 열기',lambda:openpath(self.out))
        self.console=ScrolledText(self,height=8,bg='#112a39',fg='#e3f0f4',wrap='word',font=('맑은 고딕',10))
        self.console.grid(row=5,column=0,sticky='ew',padx=10,pady=6)
        foot=ttk.Frame(self);foot.grid(row=6,column=0,sticky='ew',padx=10)
        self.progress=ttk.Progressbar(foot,maximum=100)
        self.progress.pack(side='left',expand=True,fill='x')
        button(foot,'일시정지',self.resume.clear);button(foot,'재개',self.again);button(foot,'취소',self.stop)
        self.after(100,self.pump)
        self.log('한국 원본 배치 첫 대조 시 대용량 다운로드가 발생합니다. 공식 빌드는 Node.js 22 이상이 필요합니다.')
    def report_callback_exception(self,t,e,tb):
        self.log('오류 1 · '+str(e));mb.showerror('작업 확인',str(e))
    def source(self):
        need(self.src,'저장소를 먼저 불러오세요')
        return self.src
    def log(self,msg,p=None):
        if threading.current_thread()!=threading.main_thread():
            self.resume.wait()
            if self.cancel.is_set(): raise InterruptedError('취소됨 · 재개 시 마지막 작업을 다시 실행합니다')
        self.q.put(('log',msg,p))
    def job(self,fn,done=None):
        need(not self.busy,'작업 중입니다')
        self.busy=True; self.last=(fn,done); self.cancel.clear();self.resume.set()
        self.progress['value']=0
        def do():
            try: self.q.put(('done',fn(),done))
            except Exception as e: self.q.put(('error',str(e),traceback.format_exc()))
        threading.Thread(target=do,daemon=True).start()
    def stop(self): self.cancel.set();self.resume.set()
    def again(self):
        self.resume.set()
        if not self.busy and self.last and self.cancel.is_set(): self.job(*self.last)
    def pump(self):
        self.after(100,self.pump)
        while not self.q.empty():
            kind,v,w=self.q.get()
            if kind=='log':
                self.console.insert('end',time.strftime('%H:%M:%S')+'  '+v+'\n');self.console.see('end')
                if w is not None:self.progress['value']=w
                if v.startswith('완료'):self.stats.set(f'대기 {len(self.pending)} · '+v)
            else:
                self.busy=False
                if kind=='error':
                    self.stats.set('오류 1 · 작업 중단')
                    self.log(w);mb.showerror('작업 중단',v)
                else:
                    self.progress['value']=100
                    if w:w(v)
    def load(self,p):
        if not p:return
        def ready(s):
            self.src=s
            self.info.set(f"{s.rev or 'SHA 미상 '+s.fingerprint[:12]}  |  한국 {len(s.rows):,}개 · 정식 고유 정류장 {s.counts['uniqueStops']:,} · 정식 계통 {s.counts['playableDirections']:,} · 별도 목록 {len(s.extra)}개")
            self.area.set('전체');self.combo['values']=['전체']+sorted({r['regionId'] for r in s.rows.values()})
            self.refresh()
        self.job(lambda:Source(p,self.log),ready)
    def snapshot(self):
        p=fd.asksaveasfilename(defaultextension='.srb')
        if p:self.source().snapshot(Path(p))
    def refresh(self):
        term=self.filter.get().lower()
        self.visible=[r for r in self.source().rows.values() if self.area.get() in ('전체',r['regionId']) and (not term or term in (title(r)+' '+' '.join(r.get('searchStations',[]))).lower())]
        self.lb.delete(0,'end')
        if self.visible:self.lb.insert('end',*[title(r) for r in self.visible])
    def ids(self):
        ids=[self.visible[i]['id'] for i in self.lb.curselection()]
        need(ids,'왼쪽 등록 노선을 선택하세요')
        return ids
    def add(self,items):
        self.pending.extend(items); self.pendingbox.delete(0,'end')
        if self.pending:self.pendingbox.insert('end',*[title(r) for r in self.pending])
        self.stats.set(f'대기 {len(self.pending)}개')
    def enqueue(self):
        src=self.source();ids=self.ids()
        self.job(lambda:[src.route(i) for i in ids],self.add)
    def duplicate(self):
        src=self.source();rid=self.ids()[0]
        uid=sd.askstring('복제','신규 ID (kr- 로 시작)')
        if not uid:return
        need(uid not in src.rows,'기존 ID입니다')
        self.job(lambda:clone(src.route(rid),uid),lambda r:self.editor(r,None))
    def remove(self):
        for i in reversed(self.pendingbox.curselection()):self.pending.pop(i)
        self.add([])
    def selected(self):
        return [self.pending[i] for i in self.pendingbox.curselection()] or self.pending[:]
    def saverecords(self):
        p=fd.asksaveasfilename(defaultextension='.json')
        if p:save(Path(p),enc(self.selected()))
    def result(self,p):
        self.out=p;self.log('결과 '+str(p))
    def extract(self):
        src=self.source();ids=self.ids();p=fd.askdirectory()
        if p:
            whole=mb.askyesno('공유 원본','공유 원본 전체도 포함할까요?')
            self.job(lambda:src.reverse(ids,newdir(p,'ROUTES'),whole),self.result)
    def templates(self):
        p=fd.askdirectory()
        if p:self.result(forms(newdir(p,'양식')))
    def imports(self,folder):
        if folder:
            p=fd.askdirectory()
            if not p:return
            paths=sorted(f for f in Path(p).rglob('*') if f.suffix.lower() in ('.csv','.xml','.json') and f.is_file())
        else: paths=fd.askopenfilenames(filetypes=[('노선','*.csv *.json *.xml')])
        if paths:self.job(lambda:readfiles(paths,self.mapping),self.add)
    def mapfields(self):
        text=sd.askstring('필드 연결','외부명=내부명, ...\n'+', '.join(FIELDS),initialvalue=', '.join(a+'='+b for a,b in self.mapping.items()))
        if text is not None:
            d=dict([v.strip() for v in p.split('=',1)] for p in text.split(',') if p.strip())
            need(set(d.values())<=set(FIELDS),'오른쪽에 양식 필드명을 입력하세요')
            self.mapping=d
    def editor(self,r,i):
        win=tk.Toplevel(self);win.title('노선 편집 · '+r['id'])
        ttk.Label(win,text='한글명 · 운영사 · 분류 · 색상 · 계통 · 정류장 · 선형  |  초안은 근거 없이 공개할 수 없습니다.').pack()
        t=ScrolledText(win,width=110,height=33,undo=True);t.pack(fill='both',expand=True)
        t.insert('1.0',dump(r,True))
        def accept():
            x=json.loads(t.get('1.0','end'))
            need(x.get('id') and journeys(x),'노선 ID 및 계통 필요')
            if i is None:self.add([x])
            else:self.pending[i]=x;self.add([])
            win.destroy()
        button(win,'대기열 저장',accept)
    def edit(self):
        idx=self.pendingbox.curselection();need(idx,'오른쪽 편집 대상을 선택하세요')
        self.editor(self.pending[idx[0]],idx[0])

    def form(self):
        win=tk.Toplevel(self);win.title('대한민국 신규 노선')
        frame=ttk.Frame(win,padding=10);frame.pack(fill='both',expand=True)
        entries={}
        for i,(k,name) in enumerate(zip(FIELDS,LABELS)):
            row,col=divmod(i,3)
            ttk.Label(frame,text=name).grid(row=row,column=col*2,sticky='e')
            v=tk.StringVar(value=DEFAULT[k]);entries[k]=v
            choices=[]
            if self.src and k in ('regionId','mode','category'):
                choices=sorted(set(x[k] for x in self.src.rows.values() if x.get(k)))
            ttk.Combobox(frame,textvariable=v,values=choices,width=21).grid(row=row,column=col*2+1,padx=5,pady=3)
        ttk.Label(frame,text='노선과 계통 정보는 유지됩니다. 노선 ID는 kr-로 시작합니다. 날짜 YYYY-MM-DD\n다음 정류장까지 선형은 [[위도,경도], ...] 배열입니다. 종점은 비웁니다. 반대 방향은 계통 ID 변경 후 순서 1부터 입력하세요.').grid(row=9,column=0,columnspan=6)
        data=[]
        listing=tk.Listbox(frame,height=9);listing.grid(row=10,column=0,columnspan=6,sticky='ew')
        def insert():
            row={k:v.get().strip() for k,v in entries.items()}
            need(row['id'] and row['stopId'] and row['journey'],'노선·계통·정류장 ID 필요')
            order=int(row['order'])
            data.append(row);listing.insert('end',' | '.join(row[k] for k in ['journey','direction','order','stopId','ko','lat','lon']))
            entries['order'].set(order+1)
            for k in FIELDS[21:]:entries[k].set('')
        def pop():
            i=listing.curselection();need(i,'행을 선택하세요')
            for k,v in data.pop(i[0]).items():entries[k].set(v)
            listing.delete(i[0])
        def finish():
            need(data,'정류장 행을 추가하세요')
            self.add(fromrows(data));win.destroy()
        entries['order'].set(1)
        button(win,'정류장 추가',insert);button(win,'선택 행 꺼내기',pop);button(win,'대기열로 전송',finish)
    def compare(self):
        src=self.source();r=self.selected()[0]
        choices=[x for x in src.rows.values() if x['id']==r['id'] or (x['regionId']==r['regionId'] and x.get('routeNumber')==r.get('routeNumber') and r.get('routeNumber'))]
        need(choices,'같은 ID 또는 지역·번호 후보 없음')
        w=tk.Toplevel(self);w.title('비교 · 적용할 정책을 선택하세요')
        t=ScrolledText(w,width=114,height=28);t.pack(fill='both',expand=True)
        t.insert('end','입력  '+title(r)+'\n'+'\n'.join('기존  '+title(x)+'\n'+' → '.join(x.get('searchStations',[])) for x in choices)+'\n입력\n'+'\n'.join(' → '.join(s['ko'] for s in j['stations']) for j in journeys(r)))
        for choice in ['기존 유지','별도 등록','메타데이터 갱신','건너뛰기']:
            button(w,choice+' (선택 일괄)',lambda c=choice:(self.policy.set(c),w.destroy()))
    def comparefiles(self):
        p=fd.askopenfilename(initialdir=str(self.out/'PATCH') if self.out else None)
        if not p:return
        rel=Path(p).relative_to(self.out/'PATCH')
        old=self.out/'BACKUP'/rel
        w=tk.Toplevel(self);w.title(str(rel))
        for label,path in [('변경 전',old),('변경 후',Path(p))]:
            f=ttk.LabelFrame(w,text=label+' · 처음 80,000자');f.pack(side='left',fill='both',expand=True)
            t=ScrolledText(f,width=58,height=38);t.pack(fill='both',expand=True)
            t.insert('end',path.read_text(encoding='utf-8-sig')[:80000] if path.exists() else '신규')
    def play(self):
        self.browser.set(True);self.full.set(True);self.generate(True)
    def generate(self,preview=False):
        src=self.source();records=self.selected();need(records,'대기열이 비었습니다')
        if not mb.askyesno('저장소 코드 실행','선택한 저장소의 Node.js 빌드 코드를 임시 폴더에서 실행합니다. 신뢰하는 SUBTYPE 원본인가요?\n첫 검사 시 원본 배치 전체를 조회합니다.'):return
        if preview:
            if not hasattr(self,'space'):self.space=tempfile.TemporaryDirectory()
            dest=newdir(self.space.name,'preview')
        else:
            p=fd.askdirectory()
            if not p:return
            dest=newdir(p)
        policy=['keep','update','separate','skip'][['기존 유지','메타데이터 갱신','별도 등록','건너뛰기'].index(self.policy.get())]
        part=['all','new','old'][['전체 변경','신규만','수정만'].index(self.part.get())]
        if part!='all' and not mb.askyesno('부분 추출','의존 파일이 누락될 수 있어 단독 적용할 수 없습니다. 계속할까요?'):return
        args=(src,records,dest,policy,part,self.full.get(),self.browser.get(),self.archive.get(),self.diff.get())
        def done(p):
            self.result(p)
            if preview:openpath(p/'REPORT/analysis_report.html')
        self.job(lambda:build(*args),done)
    def verify(self,restore):
        p=fd.askdirectory(title='SUBTYPE_OUTPUT 선택')
        if not p:return
        target=fd.askdirectory(title='대상 저장소')
        if not target:return
        dst=None
        if restore:
            root=fd.askdirectory(title='복원본 추출 위치')
            if not root:return
            dst=newdir(root,'RESTORE')
        self.job(lambda:verify_folder(Path(p),Path(target),dst),lambda result:self.result(result) if result else self.log('PASS · 변경 전 해시 일치'))
if __name__=='__main__':
    App().mainloop()
