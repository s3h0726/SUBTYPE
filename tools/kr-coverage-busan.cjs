'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto'),assert=require('assert/strict');
const {bind,buildJourney,parse,hangul,findTurnaround}=require('./kr-busan-queue-recovery.cjs');
const {validateRoute,korean,distance}=require('./lib/kr-canonical.cjs');
const {decode}=require('./lib/kr-payload.cjs');
const [dir,date]=process.argv.slice(2),base='https://bus.busan.go.kr/busanBIMS/Ajax/';
assert(/^\d{4}-\d{2}-\d{2}$/.test(date));
const rows=JSON.parse(fs.readFileSync(path.join(dir,'inventory.json'))),routes=[],points=new Map;
const known=new Set;
for(const m of require('../data/kr/generated/index.json').routes.filter(m=>m.regionId==='busan')){
 known.add(m.id);
 for(const j of decode(JSON.parse(fs.readFileSync(m.lazySource))).route.verifiedJourneys)
  for(const s of j.stations)points.set(s.id,[s.latitude,s.longitude]);
}
for(const row of rows){
 if(row.status!=='fetched')continue;
 const {id,name}=row,read=(kind,tag)=>parse(fs.readFileSync(path.join(dir,kind+'-'+id+'.xml'),'utf8'),tag);
 try{
 const coords=read('shape','coord'),[info,times,...calls]=read('detail','line');
 if(info.value1!==id||coords[0]?.value1!==id||info.text1!==name)throw Error('identity mismatch');
 if(!/^\d\d:\d\d$/.test(times.value1)||!/^\d\d:\d\d$/.test(times.text1))throw Error('schedule unavailable');
 const geometry=coords.slice(1).map(c=>[+c.value3,+c.value2]);
 const stops=calls.map(s=>({id:'kr-busan-stop-'+s.value1,sourceStopId:s.value1,arsId:s.text4,sourceName:s.text1,ko:hangul(s.text1),latitude:+s.text3,longitude:+s.text2}));
 if(stops.length<2||stops.some(s=>!s.sourceStopId||!korean(s.ko)))throw Error('stop identity missing');
 for(const s of stops)if(points.has(s.id)&&distance(points.get(s.id),[s.latitude,s.longitude])>0.15)throw Error('stop ID conflict '+s.id);
 const categoryKo=info.text2,village=/마을/.test(categoryKo),express=/급행|좌석|직행|고속/.test(categoryKo);
 const companies=village?String(info.text6||'').split(/[,·/]/):read('operator','bus').map(b=>b.text3);
 const ops=[...new Set(companies.map(s=>String(s||'').replace(/㈜|\(주\)/g,'').trim()).filter(Boolean))];
 if(!ops.length||ops.some(n=>!korean(n)||/구청$|군청$/.test(n)))throw Error('operator unavailable');
 const op=ops.join('·'),bindings=bind(stops,geometry);
 let turn;
 try{const t=findTurnaround(stops,info.text4);if(/exact-destination|separate-terminal/.test(t.kind))turn=t}catch{}
 // No inferred turnaround. Keep the complete BIMS sequence if the destination is an area.
 if(!turn&&info.text4.endsWith('역')){
  const terminal=info.text4+'환승센터';
  const indexes=stops.flatMap((s,i)=>s.ko===terminal?[i]:[]);
  if(indexes.length===2&&indexes[1]===indexes[0]+1&&stops[indexes[0]].id!==stops[indexes[1]].id)
   turn={turn:indexes[0],returnStart:indexes[1],kind:'adjacent-distinct-platforms-at-terminal-transfer-center'};
 }
 const js=turn?[buildJourney(id,stops.slice(0,turn.turn+1),bindings.slice(0,turn.turn+1),geometry,'outbound'),
  buildJourney(id,stops.slice(turn.returnStart),bindings.slice(turn.returnStart),geometry,'inbound')]:
  [buildJourney(id,stops,bindings,geometry,'complete')];
 if(!turn)js[0].patternName.ko=js[0].service.nameKo=stops[0].ko+' → '+stops.at(-1).ko+' 전체 운행';
 const category=village?'village_bus':express?'express_bus':'city_bus';
 const route={schemaVersion:2,id:'kr-bus-busan-'+id,countryId:'kr',regionId:'busan',regionKo:'부산광역시',
 mode:village?'village_bus':express?'express_bus':'bus',category,normalizedCategory:category,categoryKo,regionalCategory:categoryKo,
 line:{ko:'부산 '+hangul(name)+'번'},routeNumber:name,operator:{ko:op},operatorNamesKo:ops,sourceOperatorLabel:info.text6,
 operatorId:'kr-busan-operator-'+crypto.createHash('sha256').update(op).digest('hex').slice(0,12),
 color:village?'#4aa544':express?'#ef333b':'#3169b2',releaseStatus:'verified',geometryReady:true,
 sourceRefs:[row.source,base+'busLineList.asp?optBusNum='+id,base+'busCoInfo2.asp?optCoID='+id].map(url=>({url,sourceDate:date,license:'부산광역시 공개 버스정보 사실정보 추출',attribution:'부산광역시 BIMS'})),
 operationalEvidence:{url:base+'busLineList.asp?optBusNum='+id,checkedAt:date,routeId:id,first:times.value1,last:times.text1,origin:info.text3,destination:info.text4},
 directionEvidence:turn?{kind:turn.kind,turnStopId:stops[turn.turn].id}:{kind:'full-ordered-bims-sequence'},
 verifiedJourneys:js,stations:js[0].stations,geometry:js[0].geometry};
 const errors=validateRoute(route);if(errors.length)throw Error(errors.join(','));
 routes.push(route);known.add(route.id);row.status='new';row.added=js.length;
 for(const s of stops)points.set(s.id,[s.latitude,s.longitude]);
 }catch(e){row.status='pending';row.reason=e.message}
}
const out='data/kr/canonical/zzz-busan-coverage-batch.json';
if(fs.existsSync(out))assert.deepEqual(JSON.parse(fs.readFileSync(out)).routes.map(r=>r.id),routes.map(r=>r.id));
else for(const r of routes)assert(!require('../data/kr/generated/index.json').routes.some(m=>m.id===r.id));
fs.writeFileSync(out,JSON.stringify({schemaVersion:2,generatedBy:'tools/kr-coverage-busan.cjs',date,routes})+'\n');
fs.writeFileSync('reports/kr-rebuild/national-bus/busan.json',JSON.stringify({date,results:rows},null,1)+'\n');
console.log(routes.length,routes.reduce((n,r)=>n+r.verifiedJourneys.length,0));
