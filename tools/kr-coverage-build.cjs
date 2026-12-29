'use strict';
// Run on the pre-import index. The dated cache is local, not loaded at play time.
const fs=require('node:fs'),path=require('node:path'),z=require('node:zlib'),assert=require('node:assert/strict');
const {compile}=require('./kr-provincial-gbis-build.cjs');
const {buildRoute}=require('./kr-seoul-bus-update.cjs');
const {decode}=require('./lib/kr-payload.cjs');
const {validateRoute,distance}=require('./lib/kr-canonical.cjs');
const [area,dir,date]=process.argv.slice(2);
assert(['seoul','gyeonggi'].includes(area)&&/^\d{4}-\d{2}-\d{2}$/.test(date));
const base='data/kr/canonical/',seoul=area==='seoul',prefix=seoul?'kr-bus-seoul-':'kr-bus-gbis-';
const file=base+'zzz-'+area+'-coverage-batch.json';
assert(!fs.existsSync(file),'Use the pre-import workspace for this batch');
const inventory=JSON.parse(fs.readFileSync(path.join(dir,'inventory.json')));
const read=(id,k)=>JSON.parse(z.gunzipSync(fs.readFileSync(path.join(dir,id+'-'+k+'.json.gz'))));
const index=require('../data/kr/generated/index.json'),known=new Map(index.routes.map(r=>[r.id,r]));
const load=r=>decode(JSON.parse(fs.readFileSync(r.lazySource))).route;
const sourceDir=base+'gbis-coverage-'+date+'/';
if(!seoul)fs.mkdirSync(sourceDir,{recursive:true});
const routes=[],results=[],seen=new Set,points=new Map,patterns=new Map;
function key(r,j){return [r.regionId,r.operatorId,r.mode,r.routeNumber,j.stations.map(s=>s.id).join('/')].join('|')}
for(const m of index.routes.filter(r=>r.id.startsWith(prefix))){
 for(const j of load(m).verifiedJourneys){
  patterns.set(key(m,j),m.id);
  for(const s of j.stations)points.set(s.id,[s.latitude,s.longitude]);
 }
}
const tours={TOUR01:'https://www.seoulcitybus.com/ko/map',TOUR02:'https://www.seoulcitybus.com/ko/tours/3',
 TOUR04:'https://www.seoulcitybus.com/ko/tours/2',TOUR11:'https://www.seoulcitytourbus.co.kr/tour-information/schedule'};
for(const row of inventory){
 const rid=String(row.routeId||row.routId),id=prefix+rid,old=known.get(id);
 assert(!seen.has(id));seen.add(id);
 const number=row.routeNm||row.routName,record={id,number,city:seoul?'서울특별시':row.adminNm,previous:old?.serviceCount||0};
 results.push(record);
 if(old&&(seoul||old.serviceCount>1)){record.status='existing';continue}
 try{
  if(/DRT|똑버스|수요응답|전세|비정기|운휴|폐선|운행중단/i.test(number))throw Error('excluded');
  let r;
  if(seoul){
   if(row.rtCd===10&&!tours[number])throw Error('tour schedule unconfirmed');
   const geometry=read(rid,'geometry'),stops=read(rid,'stops');
   r=buildRoute(row,geometry,stops,[],date);
   assert.equal(r.verifiedJourneys.flatMap(j=>j.stations).length,stops.rows.length);
   if(tours[number]){
    r.categoryKo=r.regionalCategory='관광버스';r.originalRouteNumber=number;
    r.aliases=[number];r.line.ko='서울 '+number+'번';r.routeNumber=number;
    r.sourceRefs.push({url:tours[number],sourceDate:date,license:'운영사 공개 운행 정보 사실 대조'});
   }
   r.operatorNamesKo=r.operator.ko.split(' · ');
  }else{
   const raw=read(rid,'detail').result.gg;
   const hasTime=['up','down'].some(k=>['','2','3','4'].some(n=>/^(?!00:00)\d\d:\d\d$/.test(raw.route[k+'FirstTime'+n])));
   if(!hasTime)throw Error('no published departure');
   const result=compile(row,read,date,true);r=result.route;
   record.failures=result.failed.filter(f=>raw[f.direction]?.list?.length>1);
   r.aliases=[number];
   if(old){
    const before=load(old);
    if(before.operatorId!==r.operatorId||before.mode!==r.mode||before.routeNumber!==r.routeNumber)throw Error('identity changed');
    const active=before.verifiedJourneys[0];
    const missing=r.verifiedJourneys.filter(j=>j.directionId!==active.directionId);
    if(!missing.length){record.status=record.failures.length?'pending direction':'single or already present';continue}
    const same=raw[active.directionId]?.list?.filter(s=>String(s.stationTp)!=='6'&&!/\((경유|미정차)\)/.test(s.stationNm));
    if(!same?.length||String(same[0].stationId)!==String(active.stations[0].sourceStopId)||
       String(same.at(-1).stationId)!==String(active.stations.at(-1).sourceStopId))throw Error('existing endpoints changed');
    r.mergeIntoRouteId=id;r.id=id+'-supplement';r.verifiedJourneys=missing;
    r.stations=missing[0].stations;r.geometry=missing[0].geometry;
   }
   for(const j of r.verifiedJourneys){
    j.geometryEvidence.sourceFile=sourceDir+rid+'-geometry.json.gz';
    const actual=j.stations.at(-1).ko+' 방면';
    j.patternName.ko=actual;j.service.nameKo=actual;
   }
  }
  assert.equal(r.mergeIntoRouteId||r.id,id);
  assert.deepEqual(validateRoute(r),[]);
  for(const j of r.verifiedJourneys){
   if(patterns.has(key(r,j)))throw Error('same stops, operator and number '+patterns.get(key(r,j)));
   for(const s of j.stations){
    if(!s.sourceStopId||String(s.sourceStopId)==='0')throw Error('stop ID missing');
    if(points.has(s.id)&&distance(points.get(s.id),[s.latitude,s.longitude])>0.15)throw Error('stop identity conflict '+s.id);
   }
  }
  for(const j of r.verifiedJourneys){
   patterns.set(key(r,j),r.id);
   for(const s of j.stations)points.set(s.id,[s.latitude,s.longitude]);
  }
  routes.push(r);record.status=old?'supplement':'new';record.added=r.verifiedJourneys.length;
  if(!seoul)for(const kind of ['geometry','detail']){
   const file=rid+'-'+kind+'.json.gz',target=sourceDir+file;
   if(!fs.existsSync(target)){
    const raw=read(rid,kind);
    // No live vehicle positions or telephone numbers in the checked-in snapshot.
    if(kind==='detail'){delete raw.result.realTime;delete raw.result.gg.route.companyTel;delete raw.result.gg.route.garageTel}
    fs.writeFileSync(target,z.gzipSync(JSON.stringify(raw)));
   }
  }
 }catch(e){record.status='pending';record.reason=e.message.split('\n')[0].split('ENOENT')[0].slice(0,170)||'source unavailable'}
}
const out='reports/kr-rebuild/national-bus/';
fs.mkdirSync(out,{recursive:true});
fs.writeFileSync(out+area+'.json',JSON.stringify({date,results},null,1)+'\n');

fs.writeFileSync(file,JSON.stringify({schemaVersion:2,generatedBy:'tools/kr-coverage-build.cjs',date,routes})+'\n');
console.log(area,results.reduce((o,r)=>(o[r.status]=(o[r.status]||0)+1,o),{}),routes.reduce((n,r)=>n+r.verifiedJourneys.length,0));
