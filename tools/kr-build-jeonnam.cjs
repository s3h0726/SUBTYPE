'use strict';
// Use the operating municipality's own line ID, stop order and link geometry.
// Gwangju republishes a different identifier namespace, often older patterns.
const fs=require('node:fs'),path=require('node:path'),z=require('node:zlib'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const model=require('./lib/kr-city-model.cjs'),{distance,validateRoute}=require('./lib/kr-canonical.cjs');
const [dir,date]=process.argv.slice(2);
assert(/^\d{4}-\d\d-\d\d$/.test(date));
function read(key){return JSON.parse(z.gunzipSync(fs.readFileSync(path.join(dir,key+'.json.gz'))))}
const towns={naju:'나주시',damyang:'담양군',hwasun:'화순군',hampyeong:'함평군'};
const urls=a=>a==='gwangju'?'https://bus.jeonnam-gwangju.go.kr/busmap/lineSearch':(['hwasun','naju'].includes(a)?'https':'http')+'://bis.'+a+'.go.kr/busmap/lineSearch';
const ref=a=>({url:urls(a),sourceDate:date,retrievedAt:date,attribution:(towns[a]||'광주광역시')+' 버스정보시스템',license:'공개 운행 사실정보'});
const ext=read('gwangju-inventory').list.filter(x=>x.METRO_FLAG);
const sources=[],cards=new Map(),matched=[],stopIds=new Map();
const point=s=>[Number(s.LATITUDE),Number(s.LONGITUDE)];
const norm=s=>s.replace(/[\s.()·,]/g,'');
function overlap(a,b){
 // Longest common ordered sequence. No reversing or joining near stops.
 let dp=new Uint16Array(b.length+1);
 for(const s of a){
  let prev=0;
  for(let i=1;i<=b.length;i++){
   const t=b[i-1],old=dp[i],km=distance(point(s),point(t));
   dp[i]=km<.05||(km<.15&&norm(s.BUSSTOP_NAME)===norm(t.BUSSTOP_NAME))?prev+1:Math.max(dp[i-1],dp[i]);
   prev=old;
  }
 }
 return dp.at(-1)/Math.max(a.length,b.length);
}
for(const [area,town] of Object.entries(towns)){
 const external=ext.filter(x=>x.METRO_URL?.includes(area));
 for(const m of read(area+'-inventory').list){
  const no=m.LINE_NAME.replace(/^\[\d+\]/,'').split('(')[0].trim();
  const aliases=external.filter(x=>x.LINE_NAME.slice(2)===no);
  if(!aliases.length)continue;
  const key=area+'-'+m.LINE_ID;
  const item={area,town,no,id:key,source:urls(area)};
  sources.push(item);
  try{
   const raw=read(key+'-stops').list,links=read(key+'-shape').list,info=read(key+'-info');
   const stops=area==='naju'?raw:read(key+'-ordered').list.sort((a,b)=>a.SEQ-b.SEQ);
   if(area!=='naju'){
    // Some official sequence numbers have gaps. Require a unique order
    // and identical stop IDs including repeat counts in both BIS views.
    assert(stops.every((s,i)=>Number.isInteger(Number(s.SEQ))&&(!i||Number(s.SEQ)>Number(stops[i-1].SEQ))),'공식 정류장 순번 중복');
    const ids=rows=>rows.map(s=>s.BUSSTOP_ID).sort().join(',');
    assert(ids(raw)===ids(stops),'상세 정류장 ID 불일치');
   }
   const detail=info.detail||info.list.find(x=>x.LINE_ID===m.LINE_ID);
   const first=detail.FIRST_RUN_TIME||detail.FIRST_TIME,last=detail.LAST_RUN_TIME||detail.LAST_TIME;
   assert(/\d/.test(first||'')&&/\d/.test(last||''),'공식 출발시각 미확인');
   assert(stops.length>=2&&stops.every(x=>x.BUSSTOP_ID&&x.BUSSTOP_NAME&&(area!=='naju'||String(x.LINE_ID)===String(m.LINE_ID))),'정차열 미확인');
   assert(links.every(x=>String(x.LINE_ID)===String(m.LINE_ID)),'타 노선 선형 혼입');
   let operator=detail.COMP_NAME?.replace(/<br\s*\/?>/gi,' · ').replace(/<[^>]+>/g,'').trim();
   if(area==='naju'){
    assert.equal(aliases.length,1);
    const alias='gwangju-'+aliases[0].LINE_ID;
    const other=read(alias+'-stops').list;
    assert(overlap(stops,other)>=.8,'나주 운수사 경로 대조 필요');
    operator=read(alias+'-info').detail.COMP_NAME;
   }
   assert(operator&&/[가-힣]/.test(operator),'업체 미확인');
   assert(!/폐선|운휴|임시|DRT|수요응답|콜버스/.test(m.LINE_NAME+operator+(detail.REMK||'')),'고정 운행 미확인');
   const jid='kr-bus-'+key;
   const whole=model.journey(area,jid+'-complete','전체 운행',stops.map((s,i)=>({id:s.BUSSTOP_ID,name:s.BUSSTOP_NAME,lat:s.LATITUDE,lon:s.LONGITUDE,sequence:s.SEQ??i+1})),links.map(point),{sourcePatternId:key,directionId:'complete'});
   const turns=stops.flatMap((s,i)=>Number(s.RETURN_FLAG)===3?[i]:[]);
   const t=turns[0],split=turns.length===1&&t>0&&t<stops.length-1&&distance(point(stops[0]),point(stops.at(-1)))<.3;
   const journeys=split?[model.sliceJourney(whole,jid+'-outbound','outbound',0,t),model.sliceJourney(whole,jid+'-inbound','inbound',t,stops.length-1)]:[whole];
   for(const s of stops){
    const k=area+'-'+s.BUSSTOP_ID;
    assert(!stopIds.has(k)||distance(stopIds.get(k),point(s))<.1,'정류장 ID 충돌');
   }
   const family=[area,no,operator].join('|');
   const category=area==='naju'?'city_bus':'rural_bus';
   const data={prefix:area,id:String(m.LINE_ID),regionId:'jeonnam',regionKo:'전라남도',name:town+' '+no+'번',operator,operatorKey:crypto.createHash('sha256').update(operator).digest('hex').slice(0,14),journeys,category,categoryKo:area==='naju'?'시내버스':'농어촌버스',sources:area==='naju'?[ref(area),ref('gwangju')]:[ref(area)],sourceRouteIds:[key],extra:{routeNumber:no,municipalityKo:town,color:'#2a9d64'}};
   const r=model.route(data);
   const card=cards.get(family)||r;
   if(card!==r){
    card.sourceRouteIds.push(key);
    card.verifiedJourneys.push(...journeys);
   }
   card.operationalEvidenceByJourney??={};
   for(const j of journeys)card.operationalEvidenceByJourney[j.id]={...r.operationalEvidence,routeId:key,officialLineId:m.LINE_ID,first,last,origin:stops[0].BUSSTOP_ID,destination:stops.at(-1).BUSSTOP_ID};
   cards.set(family,card);
   for(const s of stops)stopIds.set(area+'-'+s.BUSSTOP_ID,point(s));
   item.card=card.id;item.stops=stops;
  }catch(e){item.reason=e.code==='ENOENT'?'상세 자료 미확보':e.message.slice(0,100)}
 }
 for(const x of external){
  const record={id:String(x.LINE_ID),area,no:x.LINE_NAME,source:urls(area)};
  try{
   const calls=read('gwangju-'+x.LINE_ID+'-stops').list;
   const scores=sources.filter(y=>y.area===area&&y.no===x.LINE_NAME.slice(2)&&y.card).map(y=>({y,score:overlap(y.stops,calls)})).sort((a,b)=>b.score-a.score);
   const best=scores[0];
   if(!best||best.score<.85||scores[1]?.score>=best.score-.025)record.reason='원 제공기관과 정차 순서 일치 미확인';
   else Object.assign(record,{card:best.y.card,local:best.y.id,orderedFraction:best.score});
  }catch(e){record.reason='광주 정차열 미확보'}
  matched.push(record);
 }
}
const routes=[...cards.values()];
for(const r of routes){
 const seen=new Map(),list=[];
 for(const j of r.verifiedJourneys){
  const key=JSON.stringify([j.directionId,j.service.stops,j.geometry]),prev=seen.get(key);
  if(!prev){seen.set(key,j);list.push(j);continue}
  prev.tripIds.push(...j.tripIds);
  (r.operationalEvidenceByJourney[prev.id].additionalPatterns??=[]).push(r.operationalEvidenceByJourney[j.id]);
  delete r.operationalEvidenceByJourney[j.id];
 }
 r.verifiedJourneys=list;
 assert.deepEqual(validateRoute(r),[],r.id);
}
for(const y of sources)delete y.stops;
console.log({cards:routes.length,journeys:routes.reduce((s,r)=>s+r.verifiedJourneys.length,0),local:sources.length,verified:sources.filter(x=>x.card).length,linked:matched.filter(x=>x.card).length,issues:sources.filter(x=>!x.card).reduce((s,x)=>(s[x.reason.split(':')[0]]=(s[x.reason.split(':')[0]]||0)+1,s),{})});
if(process.argv.includes('--write')){
 assert.equal(matched.length,286);
 assert(!sources.some(x=>x.reason==='상세 자료 미확보')&&!matched.some(x=>x.reason==='광주 정차열 미확보'));
 fs.writeFileSync('data/kr/canonical/zzz-followup-jeonnam-bis-coverage-batch.json',JSON.stringify({schemaVersion:2,generatedBy:'tools/kr-build-jeonnam.cjs',date,routes})+'\n');
 fs.writeFileSync('reports/kr-rebuild/national-bus/jeonnam-bis.json',JSON.stringify({date,sources,matched},null,2)+'\n');
}
