'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {encode,decode}=require('./lib/kr-payload.cjs');
const {validateRoute}=require('./lib/kr-canonical.cjs');
const {MODES,readJson,readPublicRoute,stopKey,sha}=require('./lib/kr-bis-append.cjs');
const {batchPath,reportPath}=require('./kr-bis-append-build.cjs');
const INDEX='data/kr/generated/index.json',MIRROR='js/korea-index-data.js',POLICY='data/kr/publication-policy.json';
function metadata(route){
 const {stations,geometry,directedSegments,verifiedJourneys,services,...meta}=route;
 return{...meta,lazy:true,lazySource:'data/kr/generated/routes/'+route.id+'.json',
  stationCount:Math.max(...verifiedJourneys.map(j=>j.stations.length)),serviceCount:verifiedJourneys.length,
  serviceWindows:verifiedJourneys.map(j=>j.serviceDates||{}),
  searchStations:[...new Set(verifiedJourneys.flatMap(j=>j.stations.map(s=>s.ko)))],stations:[],services:[]};
}
function updateCount(old,added,newStationIds,batchName){
 const counts=structuredClone(old);
 counts.batches=[...new Set([...counts.batches,batchName])];
 counts.publicRoutes+=added.length;
 counts.playableDirections+=added.reduce((sum,r)=>sum+r.verifiedJourneys.length,0);
 counts.uniqueStops+=newStationIds.size;
 for(const route of added){
  counts.byMode[route.mode]=(counts.byMode[route.mode]||0)+1;
  const category=route.normalizedCategory||route.category;
  counts.byCategory[category]=(counts.byCategory[category]||0)+1;
 }
 return counts;
}
function appendIndex(old,added,stationIds,batchName){
 const existing=new Set(old.routes.map(r=>r.id)),operators=new Map(old.operators.map(o=>[o.id,o]));
 const routes=[],newOperators=[];
 for(const route of added){
  assert(MODES.has(route.mode),route.id+': non-bus route');
  assert(!existing.has(route.id),route.id+': existing identity');
  assert.deepEqual(validateRoute(route),[],route.id);
  existing.add(route.id);
  const prior=operators.get(route.operatorId);
  if(prior){assert.equal(prior.names.ko,route.operator.ko,route.id+': existing operator identity conflict');}
  else{
   const operator={id:route.operatorId,names:{...route.operator,ja:route.operator.ko,en:route.operator.ko}};
   operators.set(operator.id,operator);newOperators.push(operator);
  }
  routes.push(metadata(route));
 }
 const result={...old,routes:[...old.routes,...routes],operators:[...old.operators,...newOperators],counts:updateCount(old.counts,added,stationIds,batchName)};
 assert.deepEqual(result.routes.slice(0,old.routes.length),old.routes);
 assert.deepEqual(result.operators.slice(0,old.operators.length),old.operators);
 return result;
}
function writeNew(root,relative,content){
 const file=path.join(root,relative);fs.mkdirSync(path.dirname(file),{recursive:true});assert(!fs.existsSync(file),'Existing output: '+relative);fs.writeFileSync(file,content);
}
function formatIndex(value,baseBytes){
 const indentation=/^\{\r?\n  /.test(baseBytes.toString('utf8'))?2:0;
 return JSON.stringify(value,null,indentation)+'\n';
}
function publish(base,out){
 assert.notEqual(base,out,'Published source tree must remain untouched');
 const baseBytes=fs.readFileSync(path.join(base,INDEX)),old=JSON.parse(baseBytes);
 const batch=readJson(path.join(out,batchPath));
 assert(batch.routes.length>0,'No verified new routes');
 const added=batch.routes.map(r=>({...r,canonicalContract:old.canonicalContract}));
 const existingStopIds=new Set(),existingCanonicalIds=new Set();
 for(const meta of old.routes){
  const route=readPublicRoute(base,meta);
  for(const j of route.verifiedJourneys||[])for(const s of j.stations||[]){
   existingStopIds.add(s.id);existingCanonicalIds.add(stopKey(s));
  }
 }
 const newStationIds=new Set(),addedStops=new Set(),byRegion={};
 for(const route of added){
  for(const j of route.verifiedJourneys)for(const stop of j.stations){
   if(!existingStopIds.has(stop.id))newStationIds.add(stop.id);
   const id=stopKey(stop);
   if(!existingCanonicalIds.has(id)&&!addedStops.has(id)){addedStops.add(id);(byRegion[route.regionId]||=new Set()).add(id)}
  }
 }
 const updated=appendIndex(old,added,newStationIds,path.basename(batchPath));
 for(const route of added){
  const payload=encode(route);assert.deepEqual(decode(payload).route,route,'Lossless new payload');
  writeNew(out,'data/kr/generated/routes/'+route.id+'.json',JSON.stringify(payload)+'\n');
 }
 const indexText=JSON.stringify(updated);
 writeNew(out,INDEX,formatIndex(updated,baseBytes));
 writeNew(out,MIRROR,'/* 신규 한국 대중교통 공개 목록: 검증된 배치에서 생성 */\nwindow.TRT_KOREA_INDEX='+indexText+';\n');
 const policy=readJson(path.join(base,POLICY));
 writeNew(out,POLICY,JSON.stringify({...policy,publicRouteCount:updated.routes.length},null,2)+'\n');
 const report=readJson(path.join(out,reportPath));
 report.addedStops=addedStops.size;
 report.finalRegisteredRoutes=updated.routes.length;
 report.finalBusRoutes=report.existingBusRoutes+added.length;
 report.publication={method:'append-only',baselineIndexSha256:sha(baseBytes),baselineRouteCount:old.routes.length,unchangedExistingRouteRecords:old.routes.length,unchangedExistingOperatorRecords:old.operators.length,addedPayloads:added.length,addedUniqueStationIds:newStationIds.size};
 for(const [id,item] of Object.entries(report.regional))item.addedStops=byRegion[id]?.size||0;
 fs.writeFileSync(path.join(out,reportPath),JSON.stringify(report,null,2)+'\n');
 assert.equal(sha(fs.readFileSync(path.join(base,INDEX))),sha(baseBytes),'Source index changed');
 console.log(JSON.stringify({addedRoutes:added.length,addedStops:addedStops.size,finalBusRoutes:report.finalBusRoutes,totalRoutes:updated.routes.length}));
}
if(require.main===module){
 const args=process.argv.slice(2),get=name=>{const i=args.indexOf(name);assert(i>=0&&args[i+1],'Missing '+name);return path.resolve(args[i+1])};
 try{publish(get('--base'),get('--out'))}catch(e){console.error(e.stack);process.exitCode=1}
}
module.exports={metadata,appendIndex,publish,formatIndex};
