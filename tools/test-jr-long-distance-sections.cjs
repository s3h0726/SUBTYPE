#!/usr/bin/env node
// Validate the actual physical records, public lazy index and timetable routing.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8'),json=p=>JSON.parse(read(p));
const fromJs=(p,prefix)=>JSON.parse(read(p).split(prefix)[1].trim().replace(/;\s*$/,''));
const lite=fromJs('js/japan-lite-index.js','window.TRT_JAPAN_LITE_INDEX=');
const catalog=fromJs('js/nationwide-service-catalog.js','window.TRT_NATIONWIDE_SERVICE_CATALOG=');
const map=json('data/generated/japan-map-preview.json').routes,neighbor=json('data/generated/japan-transfer-neighbors.json').neighbors;
const overrides=json('data/editor-overrides.json');
const spec={
 'line-11614':['京都','園部',16,'E','#7A87C1'],
 'line-11615':['園部','城崎温泉',26,'E','#7A87C1'],
 'line-11616':['城崎温泉','米子',39,'A','#B2D33E'],
 'line-11701':['米子','益田',45,'D','#F26122'],
 'line-11702':['益田','幡生',38,'','#003D8C'],
 'line-11415':['米原','敦賀',12,'',null],
 'line-11106':['滝川','富良野',8,'',null],
 'line-99426':['大聖寺','倶利伽羅',19,'',null],
};
for(const [id,[first,last,count,code,color]] of Object.entries(spec)){
 const card=lite.routes.find(r=>r.id===id),generated=json('data/generated/routes/'+id+'.json').route;
 assert.ok(card,id+' card missing');assert.ok(card.playable&&card.geometryReady,id+' unavailable');
 assert.equal(card.stationCount,count);assert.equal(card.searchStations[0],first);assert.equal(card.searchStations.at(-2),last);
 if(code)assert.equal(card.code,code);
 if(color)assert.equal((overrides.lines[id]?.color||card.lineColor).toUpperCase(),color);
 const [lazy,version]=card.lazySource.replace(/^\.\//,'').split('?v=');
 const text=read(lazy),digest=crypto.createHash('sha256').update(text).digest('hex').slice(0,12);assert.equal(version,digest,id+' stale cache hash');
 const payload=JSON.parse(text),route=payload.routes?.find(r=>r.id===id)||payload.route||payload;
 assert.equal(route.id,id);assert.equal(route.stations.length,count);assert.equal(route.stations[0].ja,first);assert.equal(route.stations.at(-1).ja,last);
 assert.deepEqual(route.stations.map(s=>s.id),generated.stations.map(s=>s.id),id+' source mismatch');
 assert.deepEqual(route.stations.map(s=>s.id),json(route.workspace.stationsPath).map(s=>s.stationId),id+' workspace mismatch');
 assert.equal(route.directedSegments.length,count-1);assert.equal(map[id].length,count-1);
 route.directedSegments.forEach((seg,i)=>{
  assert.equal(seg.fromStationId,route.stations[i].id);assert.equal(seg.toStationId,route.stations[i+1].id);
  assert.ok(seg.geometry.length>=2,id+' invalid geometry');assert.deepEqual(map[id][i][0],seg.geometry[0].map(v=>+v.toFixed(5)));
  assert.deepEqual(map[id][i].at(-1),seg.geometry.at(-1).map(v=>+v.toFixed(5)));
 });
}
const endpoint=(id,tail)=>json('data/generated/routes/'+id+'.json').route.stations[tail?-1+json('data/generated/routes/'+id+'.json').route.stations.length:0].id;
for(const [left,right] of [['line-11614','line-11615'],['line-11615','line-11616'],['line-11616','line-11701'],['line-11701','line-11702']]){
 assert.equal(endpoint(left,true),endpoint(right,false),left+' junction');assert.ok(neighbor[left].includes(right));
}
const sanin=catalog.lines['11615'].patterns.find(p=>p.id==='677');assert.ok(sanin);
assert.deepEqual(sanin.segments.map(s=>[s.lineCode,s.stations[0][0],s.stations.at(-1)[0]]),[['11615','豊岡','城崎温泉'],['11616','城崎温泉','鳥取']]);
const service=catalog.lines['11702'].patterns.find(p=>p.id==='676');
assert.deepEqual(service.segments.map(s=>[s.lineCode,s.stations[0][0],s.stations.at(-1)[0]]),[['11702','益田','幡生'],['11612','幡生','下関']]);
for(const pattern of ['524','799','300','kounotori-1'])assert.ok(catalog.lines['11616'].patterns.some(p=>p.id===pattern)&&!catalog.cards['line-11616'].ids.includes(pattern),'wrong green-card service ownership: '+pattern);
for(const line of Object.values(catalog.lines))for(const p of line.patterns||[])for(const seg of p.segments||[])if(seg.lineCode==='11106')assert.ok(!seg.stations.some(s=>['東滝川','島ノ下','新得'].includes(s[0])),'inactive stops on Nemuro');
assert.ok(neighbor['line-99426'].includes('line-hapi'));assert.ok(!neighbor['line-11415'].includes('line-99426'));
assert.ok(!neighbor['line-11106'].includes('line-11107'));assert.ok(!neighbor['line-11616'].includes('line-99609'));
assert.equal(overrides.services['catalog:11702:676'].color,'#003D8C');
const sunrisePaint=overrides.services['catalog:11701:203'];
assert.equal(sunrisePaint.color,'#D0CA94');assert.equal(sunrisePaint.color2,'#C84323');
assert.ok(sunrisePaint.colorShape===undefined||['default','thirds','narrow','wide','dash','five'].includes(sunrisePaint.colorShape),'invalid optional user-selected Sunrise shape');
console.log('PASS JR section card, geometry, source, catalog, RGB and interchange consistency (8 routes)');

require('./test-jr-branch-topology.cjs');

require('./test-jr-reviewed-lazy-source.cjs');
