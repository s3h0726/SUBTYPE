'use strict';
// TS-BIS public search API (replacement for the retired *.do map endpoints).
const fs=require('fs'),path=require('path'),z=require('zlib'),assert=require('assert/strict');
const {bindStopsToShape}=require('./lib/kr-road-binding.cjs');
const {validateRoute,korean,distance}=require('./lib/kr-canonical.cjs');
const [dir,date]=process.argv.slice(2),out='data/kr/canonical/',reports='reports/kr-rebuild/national-bus/';
assert(/^\d{4}-\d{2}-\d{2}$/.test(date));
const read=(kind,id)=>JSON.parse(z.gunzipSync(fs.readFileSync(path.join(dir,kind+'-'+id+'.json.gz'))));
const inventory=JSON.parse(fs.readFileSync(path.join(dir,'inventory.json')));
const previous=new Map(require('../data/kr/canonical/tsbis-source/inventory.json').routes.map(r=>[r.route_id,r]));
const current=require('../data/kr/generated/index.json').routes.filter(r=>r.id.startsWith('kr-bus-ts-bis-'));
const published=new Set(current.flatMap(r=>r.sourceRouteIds));
const follow=process.argv.includes('--follow-up');
const groups=new Map,results=[],points=new Map;
const operators={
 '337000001':{name:'해남교통',cities:['해남군'],region:['jeonnam','전라남도'],url:'https://council.haenam.go.kr/record/recordView.do?key=f62dff9b4b989d616b8cdf593aa8d446fa50cd0324b2d21a234c3a9bd57aad33e92771ad71b4a10c'},
 '335000001':{name:'장흥교통',cities:['장흥군'],region:['jeonnam','전라남도'],url:'https://clik.nanet.go.kr/minutes/viewer.do?DOCID=CLIKC2571256167994610&collection=minutes'},
 // 의령군은 완전공영제 전환 전의 업체 코드를 현재 운영사 ID로 재사용하지 않는다.
 '389000001':{name:'의령군청',operatorId:'kr-ts-bis-operator-389000003',cities:['의령군'],region:['gyeongnam','경상남도'],url:'https://www.uiryeong.go.kr/board/view.uiryeong?boardId=BBS_0000080&dataSid=1108700&menuCd=DOM_000000203001005000&orderBy=REGISTER_DATE+DESC&paging=ok&startPage=3'},
 '406000001':{name:'무진장여객',cities:['진안군','무주군','장수군'],region:['jeonbuk','전북특별자치도'],
 url:'https://www.jangsu.go.kr/farming/board/view.jangsu?boardId=BBS_0000025&dataSid=493220&menuCd=DOM_000000701005000000&paging=ok&startPage=195'},
 '262000001':{name:'제일여객',cities:['철원군'],region:['gangwon','강원특별자치도'],
 numbers:new Set('1 1-1 2 2-1 3 3-1 3-2 3-3 3-4 3-5 4 4-1 4-2 4-3 4-4 4-5 5 6 8 10 11 15 16 16-1 18'.split(' ')),
 url:'https://www.cwg.go.kr/www/contents.do?key=413'}
};
const letters='에이 비 씨 디 이 에프 지 에이치 아이 제이 케이 엘 엠 엔 오 피 큐 알 에스 티 유 브이 더블유 엑스 와이 지'.split(' ');
const ko=s=>String(s||'').replace(/APT/gi,'아파트').replace(/[A-Za-z]/g,c=>letters[c.toUpperCase().charCodeAt(0)-65]).normalize('NFC');
const ref=(url,attribution)=>({url,retrievedAt:date,sourceDate:date,attribution,license:'공개 버스 운행 사실정보 추출'});
function service(r,old,company){
 const id=r.routeId,base='https://tsbis.kr/api/routes/'+id+'/';
 const times=read('times',id).filter(t=>t.operCnt>0||t.stFirstTm);
 assert(times.length,'시간표 미확인');
 const calls=read('stations',id),line=read('line',id);
 assert(calls.length>1&&calls[0].stationId===r.stStaId&&calls.at(-1).stationId===r.edStaId,'시종점 불일치');
 assert(calls.every((s,i)=>s.stationId&&korean(ko(s.stationKnm))&&(!i||s.sequence>calls[i-1].sequence)),'정류장 순서 또는 명칭');
 const shape=[];
 for(const p of line){
  const xy=[p.coordsY,p.coordsX];
  if(!shape.length||distance(shape.at(-1),xy)>0)shape.push(xy);
 }
 const binding=bindStopsToShape(shape,calls.map((s,i)=>({posY:s.coordsY,posX:s.coordsX,stationOrd:s.sequence,guganLen:s.prevDist||calls[i-1]?.nextDist||0})));
 const mid=calls.findIndex(s=>s.stationId===r.mdStaId&&s.sequence===old.md_sta_index);
 const split=mid>0&&mid<calls.length-1&&r.stStaKnm===r.edStaKnm&&calls[0].upDown!==calls.at(-1).upDown;
 const spans=split?[[0,mid,'outbound'],[mid,calls.length-1,'inbound']]:[[0,calls.length-1,'complete']];
 const journeys=spans.map(([a,b,directionId])=>{
  const start=binding.indexes[a],end=binding.indexes[b],geometry=binding.geometry.slice(start,end+1);
  const stations=calls.slice(a,b+1).map((s,i)=>{
   const name=ko(s.stationKnm),point=[s.coordsY,s.coordsX];
   if(points.has(s.stationId))assert(distance(points.get(s.stationId),point)<0.15,'정류장 ID 충돌');
   points.set(s.stationId,point);
   return {id:'kr-ts-bis-stop-'+s.stationId,sourceStopId:s.stationId,sourceSequence:s.sequence,sourceName:s.stationKnm,ko:name,ja:name,kana:name,romaji:name,latitude:s.coordsY,longitude:s.coordsX,geometryIndex:binding.indexes[a+i]-start};
  });
  const jid='kr-ts-bis-'+id+'-'+directionId,name=stations[0].ko+' → '+stations.at(-1).ko+(r.routeEx?' · '+ko(r.routeEx):'');
  return {id:jid,patternId:jid,directionId,patternName:{ko:name},tripIds:[id+':'+directionId],stations,geometry,
   geometryEvidence:{kind:'official-tsbis-line',sourcePositions:binding.sourcePositions.slice(start,end+1),maximumOffsetKm:binding.maximumOffsetKm},
   sourcePattern:{routeId:id,startSequence:calls[a].sequence,endSequence:calls[b].sequence,officialMidpointId:r.mdStaId},
   directedSegments:stations.slice(1).map((s,i)=>({fromStationId:stations[i].id,toStationId:s.id,geometry:geometry.slice(stations[i].geometryIndex,s.geometryIndex+1)})),
   service:{id:jid,nameKo:name,stops:stations.map(s=>s.id)}};
 });
 const evidence={url:base+'timetables',checkedAt:date,routeId:id,times,officialOriginId:r.stStaId,officialDestinationId:r.edStaId,routeDescription:r.routeEx};
 const [regionId,regionKo]=company.region;
 const route={schemaVersion:2,id:'kr-bus-ts-bis-'+id,countryId:'kr',regionId,regionKo,municipalityKo:r.adminNm2,mode:'bus',category:'rural_bus',normalizedCategory:'rural_bus',categoryKo:'농어촌버스',regionalCategory:r.routeTyNm,
 operatorId:company.operatorId||'kr-ts-bis-operator-'+old.company_id,operator:{ko:company.name},line:{ko:r.adminNm2+' '+r.routeNm+'번'},routeNumber:r.routeNm,lineColor:'#2a9d64',releaseStatus:'verified',geometryReady:true,
 sourceRefs:[...['line','stations','timetables'].map(k=>ref(base+k,'한국교통안전공단 TS-BIS')),ref(company.url,'지자체 농어촌버스 안내')],
 operationalEvidence:evidence,verifiedJourneys:journeys,stations:journeys[0].stations,geometry:journeys[0].geometry};
 if(r.routeTy==='13')Object.assign(route,{category:'city_bus',normalizedCategory:'city_bus',categoryKo:'시내버스'});
 if(company.identitySource){
  route.operationalEvidence.operatorReference={route:company.identitySource,companyId:old.company_id};
  route.sourceRefs.at(-1).attribution='TS-BIS 운영사 ID 대조';
 }
 if(company.allocation)route.sourceRefs.push(ref(company.allocation,'하동군 노선 개편 보도'));
 const issues=validateRoute(route);if(issues.length)throw Error(issues.join(','));
 return route;
}
for(const row of inventory){
 const id=row.routeId,old=previous.get(id),company=follow?require("./lib/kr-followup-operators.cjs").assignment(row,old,current):operators[old?.company_id],item={id,city:row.adminNm2,province:row.adminNm1,number:row.routeNm};
 results.push(item);
 if(published.has(id)){item.status='existing';continue}
 try{
  assert(company?.cities.includes(row.adminNm2)&&(!company.numbers||company.numbers.has(row.routeNm)),'운영사 배정 미검증');
  assert((company.publicSystem||old.route_nm===row.routeNm&&old.admin_id===row.adminId&&old.st_sta_id===row.stStaId&&old.ed_sta_id===row.edStaId)&&['23','13'].includes(row.routeTy),'기존 노선 식별정보 변경');
  assert(!/DRT|똑버스|마을버스|공영|수요응답|임시|콜버스/.test(row.routeNm+' '+row.routeEx),'고정 운행 또는 운영사 확인 필요');
  const route=service(row,old,company);
  const key=[row.adminId,route.operatorId,row.routeNm,row.routeTy].join('|');
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(route);item.status='new';item.added=route.verifiedJourneys.length;
 }catch(e){if(process.argv.includes('--explain')&&e.message!=='운영사 배정 미검증')console.log(row.adminNm2,row.routeNm,id,e.message.slice(0,70));item.status='pending';item.reason=e.code==='ENOENT'?'정차열·선형 수집 미완료':e.message.slice(0,110)}
}
const byRegion={};
for(const members of groups.values()){
 members.sort((a,b)=>a.id.localeCompare(b.id));const parent={...members[0]};
 parent.sourceRouteIds=members.map(r=>r.operationalEvidence.routeId);
 parent.verifiedJourneys=members.flatMap(r=>r.verifiedJourneys);
 parent.sourceRefs=[...new Map(members.flatMap(r=>r.sourceRefs).map(x=>[x.url,x])).values()];
 parent.operationalEvidenceByJourney=Object.fromEntries(members.flatMap(r=>r.verifiedJourneys.map(j=>[j.id,r.operationalEvidence])));
 require('./lib/kr-tsbis-patterns.cjs').coalesce(parent);
 if(follow){
  const targets=current.filter(r=>r.municipalityKo===parent.municipalityKo&&r.operatorId===parent.operatorId&&r.routeNumber===parent.routeNumber&&r.category===parent.category);
  if(targets.length>1)throw Error('ambiguous target '+parent.id);
  if(targets.length){
   const prior=require('./lib/kr-payload.cjs').decode(JSON.parse(fs.readFileSync(targets[0].lazySource))).route;
   const duplicate=parent.verifiedJourneys.some(j=>prior.verifiedJourneys.some(p=>j.service.stops.join()===p.stations.map(s=>s.id).join()));
   if(duplicate){
    for(const id of parent.sourceRouteIds)Object.assign(results.find(r=>r.id===id),{status:'pending',reason:'기존 동일 정차열의 경로 대조 필요',added:0});
    continue;
   }
   parent.mergeIntoRouteId=targets[0].id;
  }
 }
 assert.deepEqual(validateRoute(parent),[]);
 (byRegion[parent.regionId]??=[]).push(parent);
}
console.log(Object.entries(byRegion).map(([k,v])=>[k,v.length,v.reduce((n,r)=>n+r.verifiedJourneys.length,0)]));
console.log(results.filter(r=>r.status==='pending').reduce((a,r)=>(a[r.reason.split(':')[0]]=(a[r.reason.split(':')[0]]||0)+1,a),{}));
if(process.argv.includes('--write')){
 const output=reports+'tsbis.json';
 if(fs.existsSync(output)){
  const prior=JSON.parse(fs.readFileSync(output));
  assert(prior.date===date&&Object.keys(byRegion).length,'Use a separate snapshot for a new survey');
  const known=new Map(prior.results.map(r=>[r.id,r]));
  assert.equal(known.size,results.length);
  for(const r of results){
   const prev=known.get(r.id);assert(prev);
   if(follow&&r.status==='pending'&&r.reason==='운영사 배정 미검증')Object.assign(r,prev);
   if(prev.status==='new'){assert.equal(r.status,'existing');Object.assign(r,prev)}
  }
 }
 for(const [region,routes] of Object.entries(byRegion)){
 const file=out+'zzz-'+(follow?'followup-':'')+region+'-coverage-batch.json';assert(!fs.existsSync(file));
 fs.writeFileSync(file,JSON.stringify({schemaVersion:2,generatedBy:'tools/kr-coverage-tsbis.cjs',date,routes})+'\n');
 }
 fs.writeFileSync(reports+'tsbis.json',JSON.stringify({date,results})+'\n');
}
