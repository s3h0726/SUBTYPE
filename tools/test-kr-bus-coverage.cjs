'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {validateRoute,distance}=require('./lib/kr-canonical.cjs');
const {decode}=require('./lib/kr-payload.cjs');
const read=file=>fs.readFileSync(path.resolve(__dirname,'..',file),'utf8');
const index=JSON.parse(read('data/kr/generated/index.json'));
const routes=new Map(index.routes.map(r=>[r.id,r]));
assert.equal(routes.size,index.routes.length);
const operators=new Set(index.operators.map(o=>o.id));
const ids=new Set(), stops=new Map(), cards=new Set();
const csv=read('reports/kr-rebuild/national-bus/changes.csv');
for(const area of ['seoul','busan','gyeonggi','gangwon','jeonbuk','jeonnam','gyeongnam']){
 const batch=JSON.parse(read('data/kr/canonical/zzz-'+area+'-coverage-batch.json'));
 for(const row of batch.routes){
  const id=row.mergeIntoRouteId||row.id, meta=routes.get(id);
  assert(meta?.lazy&&operators.has(meta.operatorId)&&meta.operator?.ko,id);
  assert.match(meta.lineColor||meta.color,/^#[\da-f]{6}$/i);
  const {route}=decode(JSON.parse(read(meta.lazySource)));
  assert.equal(route.id,id);
  assert.deepEqual(validateRoute(route),[],id);
  assert.equal(meta.lineColor||meta.color,route.lineColor||route.color,id);
  cards.add(id);
  const signatures=new Set(), covered=new Set();
  const isTS=id.startsWith('kr-bus-ts-bis-');
  for(const j of row.verifiedJourneys){
   assert(!ids.has(j.id)&&csv.includes('"'+j.id+'"'),j.id);
   ids.add(j.id);
   const signature=JSON.stringify([j.directionId,j.service.stops,j.geometry]);
   assert(!signatures.has(signature),j.id+' duplicate stop sequence and path');
   signatures.add(signature);
   if(isTS){
    const ref=row.operationalEvidenceByJourney[j.id];
    const patterns=[ref,...(ref.additionalPatterns||[])];
    assert.deepEqual(j.tripIds,patterns.map(p=>p.routeId+':'+j.directionId));
    for(const p of patterns){
     assert(p.times.length&&p.url&&csv.includes(p.url),j.id);
     covered.add(p.routeId);
    }
   }
   assert.deepEqual(route.verifiedJourneys.find(x=>x.id===j.id),j,j.id);
   assert.deepEqual(j.service.stops,j.stations.map(s=>s.id),j.id);
   for(const stop of j.stations){
    assert(stop.id&&stop.sourceStopId&&stop.ko,j.id);
    const old=stops.get(stop.id);
    if(old){
     assert.equal(old.sourceStopId,stop.sourceStopId,stop.id);
     assert(distance([old.latitude,old.longitude],[stop.latitude,stop.longitude])<0.1,stop.id);
    }else stops.set(stop.id,stop);
   }
  }
  if(isTS)assert.deepEqual(covered,new Set(row.sourceRouteIds),id);
 }
}
assert.equal(csv.trimEnd().split(/\r?\n/).length-1,ids.size);
console.log({cards:cards.size,journeys:ids.size,stops:stops.size});
