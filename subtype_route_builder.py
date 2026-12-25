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
        except Exception:
            if i==2: raise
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
def log0(*args): pass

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
        save(p,enc(dict(src=self.src,rev=self.rev,fingerprint=self.fingerprint)))
    def check(self):
        if self.root and self.rev: need(run(['git','rev-parse','HEAD'],self.root).strip()==self.rev,'브랜치 변경')
        if self.root:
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

def build(src,records,out,policy='keep',part='all',full=False,browser=False,archive=False,diff=False):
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
    for r in records:
        validate(r)
        rid=r['id']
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
            for k in ('line','category','categoryKo','normalizedCategory','regionalCategory','operator','operatorId','operatorNamesKo','color','routeNumber','originalRouteNumber','regionId','regionKo','municipalityKo'):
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
            with (out/'changes.diff').open('wb') as f:
                for n,b in selected.items():
                    before=originals.get(n,b'')
                    f.write(('diff --git a/'+n+' b/'+n+'\n'+('' if before else 'new file mode 100644\n')).encode())
                    for ln in difflib.diff_bytes(difflib.unified_diff,before.splitlines(True),b.splitlines(True),('a/'+n if before else '/dev/null').encode(),('b/'+n).encode()):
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
 const code=fs.readFileSync(n,'utf8').replace(/const game=new Game\([^\n]+/,m=>m+'\nwindow.rb={game,loadTransportData,hydrateRailLine,koreanVerifiedChoices,resolveKoreanVerifiedChoice,chuncheonGameChoices,resolveChuncheonGame,searchable};');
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
 results.push([id,c.id,done.completed]);
 }
 }
 return results;
},JSON.parse(fs.readFileSync('ids.json','utf8')));
console.log(JSON.stringify(output));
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
    return run(['node','probe.cjs'],stage).strip()
