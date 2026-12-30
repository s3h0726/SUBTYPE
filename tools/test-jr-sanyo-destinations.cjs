#!/usr/bin/env node
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const read=filename=>fs.readFileSync(path.join(root,filename),'utf8');
const json=filename=>JSON.parse(read(filename));
const cat=JSON.parse(read('js/nationwide-service-catalog.js').split('window.TRT_NATIONWIDE_SERVICE_CATALOG=')[1].trim().replace(/;\s*$/,''));
const ids=['11609','11609-s','11610','11610-x','11611','11611-r','11612'];
const routes=ids.map(id=>json('data/generated/routes/line-'+id+'.json').route);
const context={};vm.createContext(context);
vm.runInContext(read('js/route-integrity.js').replace(/^import[^\n]*\n/gm,'').replace(/\bexport\s+/g,'')+';globalThis.auditRouteIntegrity=auditRouteIntegrity;',context);
for(let i=0;i<routes.length;i++){
 const r=routes[i],id=ids[i];
 assert.equal(r.id,'line-'+id);
 assert.equal(r.operatorId,'jr-west');
 assert.equal(r.geometryReady,true,id+' must contain actual track');
 assert.equal(r.missingSegments.length,0);
 assert.equal(r.directedSegments.length,r.stations.length-1);
 assert(r.geometry.length>50,id+' should have detailed surveyed geometry');
 assert.equal(context.auditRouteIntegrity(r).pass,true,id+' actual rail route is not connected');
 if(i)assert.equal(routes[i-1].stations.at(-1).ja,r.stations[0].ja,'Sanyo section boundaries disagree');
}
assert.equal(routes[0].stations[0].ja,'姫路');
assert.equal(routes.at(-1).stations.at(-1).ja,'下関');
assert.equal(routes[0].stations[1].ja,'手柄山平和公園','March 2026 new station is missing');
const sections=[['姫路','上郡','A','#0070BF'],['上郡','岡山','S','#B0D136'],['岡山','福山','W','#F88D30'],['福山','糸崎','X','#00AEEF'],['糸崎','広島','G','#65B04C'],['広島','岩国','R','#CB3B3A'],['岩国','下関','','#006BB6']];
for(let i=0;i<routes.length;i++){const r=routes[i],v=sections[i];assert.deepEqual([r.stations[0].ja,r.stations.at(-1).ja,r.code,r.lineColor],v);assert(r.sources.lineColor?.source,'missing RGB source');}
assert.equal(routes[3].routeInfo.operationalContinuationJa,'三原');assert.equal(routes[3].routeInfo.operationalContinuationRouteId,'line-11611');
const across=cat.lines['11610'].patterns.find(p=>p.id==='511');assert(across.segments.some(seg=>seg.lineCode==='11610-x'&&seg.stations.at(-1)[0]==='糸崎'));assert(across.segments.some(seg=>seg.lineCode==='11611'&&seg.stations[0][0]==='糸崎'&&seg.stations.at(-1)[0]==='三原'));assert(cat.cards['line-11610-x'].ids.includes('511'));
const edges=routes.flatMap(r=>r.directedSegments.map(s=>s.fromStationId+'::'+s.toStationId));assert.equal(edges.length,new Set(edges).size,'duplicate physical Sanyo edge');
const localCodes=['44','45','461','511','672','995'];
const found={};
for(const line of Object.values(cat.lines))for(const p of line.patterns||[]){
 if(localCodes.includes(p.id)){
  for(const segment of p.segments||[])if(segment.lineCode==='11609'&&segment.stations.some(s=>s[0]==='姫路')&&segment.stations.some(s=>s[0]==='英賀保')){
   assert.deepEqual(Array.from(segment.stations.slice(0,3),s=>s[0]),['姫路','手柄山平和公園','英賀保']);
   assert.equal(segment.stations[1][1],0,'2026 station must be a stop');
   found[p.id]=(found[p.id]||0)+1;
  }
 }
 if(p.id==='797'){
  assert.equal(p.type.ja,'スーパーいなば');
  assert.equal(p.type.ko,'슈퍼 이나바');
  const san=p.segments.find(s=>s.lineCode==='11609-s');
  if(san){assert.equal(san.stations[0][0],'岡山');assert.equal(san.stations.at(-1)[0],'上郡');}
 }
}
for(const code of localCodes)assert(found[code]>0,'missing the current Sanyo stop pattern: '+code);
const inaba=cat.lines['11609'].patterns.find(p=>p.id==='797');
assert(inaba?.segments.some(s=>s.lineCode==='11609-s'));
const missing=cat.lines['11612'].patterns.find(p=>p.id==='532');
assert(missing?.segments.some(s=>s.lineCode==='11612'&&s.stations.at(-1)[0]==='門司'));
assert(!routes.at(-1).stations.some(s=>s.ja==='門司'),'Do not falsely extend JR West track under the Kanmon Strait');
for(const file of ['js/app.js','js/app.bundle.js']){
 const s=read(file);
 assert(s.includes("names[0]==='下関'&&names.at(-1)==='門司')return use('kanmon')"),file+' must use separate Kanmon railway geometry');
}
// The Wadamisaki branch is a separate two-stop service, not an extra stop on the Sanyo trunk.
const wadamisaki=json('data/generated/routes/line-11613.json').route;
assert.equal(wadamisaki.line.ko,'와다미사키선(효고~와다미사키)');
assert.deepEqual(wadamisaki.stations.map(s=>s.ja),['兵庫','和田岬']);
assert.equal(wadamisaki.geometryReady,true);
assert(wadamisaki.geometry.length>=20,'Wadamisaki must retain surveyed track');
const lite=JSON.parse(read('js/japan-lite-index.js').split('window.TRT_JAPAN_LITE_INDEX=')[1].trim().replace(/;\s*$/,''));
assert.equal(lite.routes.find(r=>r.id==='line-11613')?.line.ko,wadamisaki.line.ko);
const sourcePattern=cat.lines['11610'].patterns.find(p=>p.id==='681');
assert(sourcePattern?.type?.ja==='サンライナー'&&sourcePattern.type.ko==='선 라이너','Historical Sun Liner must be preserved in raw audit source');
assert.equal(sourcePattern.lastService,'2022-03-11');
for(const p of ['js/app.js','js/app.bundle.js'])
 assert(read(p).includes("if(pattern.lastService)continue"),p+': 2022 discontinued Sun Liner must not appear as an active destination');
const html=read('index.html');
assert(html.includes('nationwide-service-catalog.js?v='+require('node:crypto').createHash('sha256').update(read('js/nationwide-service-catalog.js').replace(/\r\n/g,'\n')).digest('hex').slice(0,12)));
console.log(JSON.stringify({status:'PASS',segments:routes.length,stations:routes.reduce((v,r)=>v+r.stations.length,0)-(routes.length-1),verifiedStationLinks:routes.reduce((v,r)=>v+r.directedSegments.length,0),stoppingPatterns:found,superInaba:'valid westbound track',mojiConnection:'separate Kanmon track'},null,2));
