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
for(const {row} of require('./lib/kr-coverage-batches.cjs').coverageRows()){
  const id=row.mergeIntoRouteId||row.id, meta=routes.get(id);
  assert(meta?.lazy&&operators.has(meta.operatorId)&&meta.operator?.ko,id);
  assert.match(meta.lineColor||meta.color,/^#[\da-f]{6}$/i);
  const {route}=decode(JSON.parse(read(meta.lazySource)));
  assert.equal(route.id,id);
  assert.deepEqual(validateRoute(route),[],id);
  assert.equal(meta.lineColor||meta.color,route.lineColor||route.color,id);
  for(const key of row.sourceRouteIds||[])assert(meta.sourceRouteIds.includes(key),key);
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
assert.equal(csv.trimEnd().split(/\r?\n/).length-1,ids.size);
console.log({cards:cards.size,journeys:ids.size,stops:stops.size});

const audit='reports/kr-rebuild/national-bus/';
const baseline=JSON.parse(read(audit+'baseline-1331.json'));
const pending=new Set(baseline.map(([region,,id])=>region+':'+id));
assert.equal(pending.size,1331);
const lines=read(audit+'followup-1331.csv').trimEnd().split(/\r?\n/).slice(1);
for(const line of lines){
 const fields=Array.from(line.matchAll(/(?:^|,)"((?:""|[^"])*)"/g),m=>m[1].replace(/""/g,'"'));
 assert.equal(fields.length,10,line);
 const [region,,id,,status,card,local,reason,day,url]=fields;
 assert(pending.delete(region+':'+id),line);
 assert(day&&url,line);
 if(status==='반영'){
  const meta=routes.get(card);
  assert(meta&&meta.sourceRouteIds.includes(local||id),line);
  assert(cards.has(card),line);
 }else assert(['보류','DRT 제외'].includes(status)&&!card&&reason,line);
}
assert.equal(pending.size,0);
