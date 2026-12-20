'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib'),{execFileSync}=require('node:child_process'),{pathToFileURL}=require('node:url');
const {validateRoute}=require('./lib/kr-canonical.cjs'),{decode}=require('./lib/kr-payload.cjs');
const {MODES,sha,duplicateEvidence,numberKey}=require('./lib/kr-bis-append.cjs');
const {appendIndex}=require('./kr-bis-append-publish.cjs'),{batchPath,reportPath}=require('./kr-bis-append-build.cjs');
const root=path.resolve(__dirname,'..'),out=process.env.SUBTYPE_BIS_OUT||root,base=process.env.SUBTYPE_BIS_BASE||root;
const baseSha=process.env.SUBTYPE_BIS_BASE_SHA;
const INDEX='data/kr/generated/index.json';
const read=(dir,file)=>JSON.parse(fs.readFileSync(path.join(dir,file),'utf8'));
const baseline=baseSha?JSON.parse(execFileSync('git',['show',baseSha+':'+INDEX],{cwd:root,maxBuffer:128*1024*1024})):read(base,INDEX);
const next=read(out,INDEX),batch=read(out,batchPath),report=read(out,reportPath);
const added=batch.routes.map(r=>({...r,canonicalContract:baseline.canonicalContract}));
function sourceData(route,suffix){
 const ref=route.sourceRefs.find(s=>s.localFile?.endsWith(suffix));assert(ref,route.id+' missing '+suffix);
 return JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(out,ref.localFile))));
}
const clean=points=>points.filter((p,i,a)=>!i||JSON.stringify(p)!==JSON.stringify(a[i-1]));
function assertRoadPositions(journey,shape,positions){
 assert.equal(positions.length,journey.geometry.length,journey.id+' geometry evidence count');
 for(let i=0;i<positions.length;i++){
  const p=positions[i],edge=Math.floor(p),ratio=p-edge;
  assert(edge>=0&&edge<shape.length,journey.id+' source position');
  const expected=ratio===0?shape[edge]:shape[edge].map((n,k)=>n+ratio*(shape[edge+1][k]-n));
  assert(expected.every((v,k)=>Math.abs(v-journey.geometry[i][k])<1e-8),journey.id+' invented point '+i);
 }
}
test('ordered calls and road vertices come from the retained official evidence',()=>{
 for(const route of added){
  for(const journey of route.verifiedJourneys){
   let stops,shape,positions;
   if(route.id.startsWith('kr-bus-gbis-')){
    const detail=sourceData(route,'-detail.json.gz'),geometry=sourceData(route,'-geometry.json.gz'),dir=journey.directionId;
    stops=detail.result.gg[dir].list.filter(s=>String(s.stationTp)!=='6'&&!/\((경유|미정차)\)/.test(s.stationNm)).map(s=>String(s.stationId));
    shape=clean(geometry.result.gg[dir+'Line'].list.map(s=>[Math.atan(Math.sinh(Number(s.lat)/6378137))*180/Math.PI,Number(s.lon)/6378137*180/Math.PI]));
    positions=journey.geometryEvidence.sourcePositions;
   }else if(route.id.startsWith('kr-bus-incheon-')){
    const raw=sourceData(route,'-detail.json.gz'),dir=journey.directionId;
    let calls=raw.viaStopList.filter(s=>s.dircd===dir);
    if(dir==='1'){const turn=raw.viaStopList.filter(s=>s.dircd==='0').at(-1);if(turn)calls=[turn,...calls];}
    stops=calls.map(s=>String(s.bstopid));shape=clean(raw.vertexList.filter(s=>s.dircd===dir).map(s=>[Number(s.lat),Number(s.lng)]));positions=journey.geometryEvidence.sourcePositions;
   }else if(route.id.startsWith('kr-bus-seoul-')){
    const raw=sourceData(route,'-stops.json.gz'),geometry=sourceData(route,'-geometry.json.gz'),groups=[];
    for(const stop of [...raw.rows].sort((a,b)=>a.stationOrd-b.stationOrd)){if(groups.at(-1)?.dir!==stop.dir)groups.push({dir:stop.dir,ids:[]});groups.at(-1).ids.push(String(stop.stnId));}
    stops=groups[Number(journey.directionId.replace('direction-',''))-1].ids;
    shape=clean(geometry.rows.map(s=>[Number(s.posY),Number(s.posX)]));positions=journey.geometrySourcePositions;
   }else if(route.id.startsWith('kr-bus-jeju-')){
    const info=sourceData(route,'-info.json.gz'),geometry=sourceData(route,'-shape.json.gz');
    stops=info.stationInfoList.filter(s=>!s.stationNm.includes('가상')).map(s=>String(s.stationId));
    shape=clean(geometry.map(s=>[Number(s.localY),Number(s.localX)]));positions=journey.geometryEvidence.sourcePositions;
   }else throw Error('Uncovered official source '+route.id);
   assert.deepEqual(journey.stations.map(s=>String(s.sourceStopId)),stops,journey.id);
   assertRoadPositions(journey,shape,positions);
  }
 }
});
test('append-only catalog keeps every existing route and operator record unchanged',()=>{
 assert(added.length>0);
 assert.deepEqual(next.routes.slice(0,baseline.routes.length),baseline.routes);
 assert.deepEqual(next.operators.slice(0,baseline.operators.length),baseline.operators);
 assert.equal(next.routes.length,baseline.routes.length+added.length);
 const oldIds=new Set(baseline.routes.map(r=>r.id)),newIds=new Set();
 for(const r of added){assert(MODES.has(r.mode));assert(!oldIds.has(r.id)&&!newIds.has(r.id),r.id);newIds.add(r.id);}
 assert.deepEqual(new Set(next.routes.slice(baseline.routes.length).map(r=>r.id)),newIds);
 const mirror=fs.readFileSync(path.join(out,'js/korea-index-data.js'),'utf8');
 assert.deepEqual(JSON.parse(mirror.split('window.TRT_KOREA_INDEX=')[1].trim().replace(/;$/,'')),next);
 assert.equal(report.addedRoutes,added.length);
 assert.equal(report.addedDirections,added.reduce((n,r)=>n+r.verifiedJourneys.length,0));
 assert.throws(()=>appendIndex(baseline,[{...added[0],id:baseline.routes[0].id}],new Set(),'test-batch'),/existing identity/);
});
test('existing data, rail payloads, and frontend files are not modified in the PR',()=>{
 if(!baseSha){
  assert.equal(sha(fs.readFileSync(path.join(base,INDEX))),report.publication.baselineIndexSha256);
  return;
 }
 const changes=execFileSync('git',['diff','--name-status',baseSha,'HEAD','--','data','js','css','index.html','assets'],{cwd:root,encoding:'utf8',maxBuffer:16*1024*1024}).trim().split('\n');
 const allowChanges=new Set([INDEX,'data/kr/publication-policy.json','js/korea-index-data.js']);
 for(const line of changes){
  if(!line)continue;const [status,file]=line.split('\t');
  if(status==='M')assert(allowChanges.has(file),'Existing file modified: '+file);
  else{assert.equal(status,'A','Non-additive data change: '+line);assert(file===batchPath||file.startsWith('data/kr/canonical/bis-append-source-20261220/')||file.startsWith('data/kr/generated/routes/'),'Unexpected file: '+file);}
 }
});
test('all added payloads are lossless, source-backed, searchable, and playable in actual service resolver',async()=>{
 const {koreanVerifiedChoices,resolveKoreanVerifiedChoice}=await import(pathToFileURL(path.join(root,'js/korean-service-resolver.js')).href);
 const {resolvePlayableRoute}=await import(pathToFileURL(path.join(root,'js/route-integrity.js')).href);
 let directions=0;
 for(const route of added){
  assert.deepEqual(validateRoute(route),[],route.id);
  const meta=next.routes.find(r=>r.id===route.id);
  assert(meta?.lazy&&meta.geometryReady&&meta.stationCount>=2&&meta.serviceCount===route.verifiedJourneys.length,route.id);
  const payload=decode(read(out,meta.lazySource)).route;
  assert.deepEqual(payload,route,route.id);
  for(const source of payload.sourceRefs||[]){
   if(!source.localFile)continue;
   const file=path.join(out,source.localFile),bytes=fs.readFileSync(file),raw=file.endsWith('.gz')?zlib.gunzipSync(bytes):bytes;
   assert.equal(sha(raw),source.evidenceSha256||source.sha256,source.localFile);
  }
  const choices=koreanVerifiedChoices(payload);assert.equal(choices.length,payload.verifiedJourneys.length,route.id);
  for(const choice of choices){
   const original=payload.verifiedJourneys.find(j=>j.id===choice.id);
   const resolved=resolveKoreanVerifiedChoice(choice,payload);
   const playable=resolvePlayableRoute(resolved.route,{direction:resolved.direction,service:resolved.service});
   assert.deepEqual(playable.stations.map(s=>s.id),original.stations.map(s=>s.id),choice.id);
   assert.notEqual(playable.fallbackGeometry,true,choice.id);
   assert.deepEqual(playable.geometry,original.geometry,choice.id+' source road geometry');
   assert(original.stations.every(s=>meta.searchStations.includes(s.ko)),choice.id);
   directions++;
  }
 }
 assert.equal(directions,report.addedDirections);
 console.log(JSON.stringify({newRoutes:added.length,verifiedDirections:directions}));
});
test('new routes do not duplicate each other by official stop sequence',()=>{
 for(let i=0;i<added.length;i++)for(let j=0;j<i;j++){
  if(added[i].regionId!==added[j].regionId||numberKey(added[i])!==numberKey(added[j]))continue;
  assert.equal(duplicateEvidence(added[i],added[j]),null,added[i].id+' / '+added[j].id);
 }
});
