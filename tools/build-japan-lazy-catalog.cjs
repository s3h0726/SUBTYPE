#!/usr/bin/env node
// Regenerate the Japanese lazy browser catalog from the canonical workspace.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..');
const source=fs.readFileSync(path.join(root,'js/line-workspace-data.js'),'utf8');
const prefix='window.TRT_EMBEDDED_LINE_WORKSPACES=';
const begin=source.indexOf(prefix);
if(begin<0)throw new Error('Missing canonical browser workspace');
const ws=JSON.parse(source.slice(begin+prefix.length).trim().replace(/;\s*$/,''));
const duplicateAliases=JSON.parse(fs.readFileSync(path.join(root,'data/japan-duplicate-route-aliases.json'),'utf8')).aliases;
for(const [retired,canonical] of Object.entries(duplicateAliases)){
 const old=ws.routes.find(r=>r.id===retired),keep=ws.routes.find(r=>r.id===canonical);
 if(!old)continue;
 if(!keep)throw Error('Duplicate route canonical source missing: '+canonical);
 const names=route=>(route.stations||[]).map(st=>st.ja||st.names?.ja||'').join('|');
 if(old.operatorId!==keep.operatorId||names(old)!==names(keep))
  throw Error('Not an exact duplicate: '+retired+' versus '+canonical);
}
ws.routes=ws.routes.filter(r=>!duplicateAliases[r.id]);
const {readReviewedSections,applyReviewedSections}=require('./jr-section-route-source.cjs');
const reviewedSections=readReviewedSections(root);
ws.routes=applyReviewedSections(ws.routes,reviewedSections);

// Legitimate exact-duplicate consolidation reduced 601+ workspaces to 598.
// Preserve a hard safety floor while allowing the canonical deduplicated inventory.
if(!Array.isArray(ws.routes)||ws.routes.length<590)throw new Error('Canonical Japan route count fell below 590');
const dir=path.join(root,'data/jp-canonical');fs.mkdirSync(dir,{recursive:true});
for(const name of fs.readdirSync(dir))if(/^chunk-\d+\.json$/.test(name))fs.unlinkSync(path.join(dir,name));
const chunks=[];let group=[],size=0;
for(const route of ws.routes){const length=JSON.stringify(route).length+2;if(group.length&&size+length>1350000){chunks.push(group);group=[];size=0}group.push(route);size+=length}
if(group.length)chunks.push(group);
const files=new Map();
chunks.forEach((group,i)=>{const name='chunk-'+String(i).padStart(2,'0')+'.json';const contents=JSON.stringify({routes:group});fs.writeFileSync(path.join(dir,name),contents);const digest=crypto.createHash('sha256').update(contents).digest('hex').slice(0,12);for(const route of group)files.set(route.id,'./data/jp-canonical/'+name+'?v='+digest)});
// Lines with operator-specific station signs must hydrate the canonical per-route
// payload, not a stale monolithic chunk that can restore the shared master name.
const stationSignOverrides=JSON.parse(fs.readFileSync(path.join(root,'data/japan-route-station-names.json'),'utf8')).routes||{};
// Synchronize the runtime overlay for stale chunks, old service assets and cached route data.
const runtimeNamePatch=path.join(root,'js/japan-route-station-name-patch.js');
const previousRuntimeNames=fs.readFileSync(runtimeNamePatch,'utf8');
const nameAssignment=/^globalThis\.TRT_JAPAN_ROUTE_STATION_NAMES=.*;$/m;
if(!nameAssignment.test(previousRuntimeNames))throw Error('Missing route station name runtime assignment');
fs.writeFileSync(runtimeNamePatch,previousRuntimeNames.replace(nameAssignment,()=> 'globalThis.TRT_JAPAN_ROUTE_STATION_NAMES='+JSON.stringify(stationSignOverrides)+';'));
// Operator-specific station signs must not silently revert when a user
// opens a cached route after the Korean/Japanese name editor is rebuilt.
const generatedRouteSource=id=>{
  const file=path.join(root,'data/generated/routes',id+'.json');
  if(!fs.existsSync(file))throw Error('Missing canonical signed route: '+id);
  const digest=crypto.createHash('sha256').update(fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n')).digest('hex').slice(0,12);
  return './data/generated/routes/'+id+'.json?v='+digest;
};
const signedRouteSource=id=>reviewedSections.has(id)||stationSignOverrides[id]||['line-99814','line-99815'].includes(id)?generatedRouteSource(id):files.get(id);
const honanchoBranch=ws.routes.find(r=>r.id==='line-28002-honancho-branch');
const honanchoExtraStations=(honanchoBranch?.stations||[]).filter(station=>String(station.id)!=='station-003643');
const passengerStations=r=>r.id==='line-28002'?[...(r.stations||[]),...honanchoExtraStations]:(r.stations||[]);
const categoryOverrides=JSON.parse(fs.readFileSync(path.join(root,'data/japan-route-category-overrides.json'),'utf8')).categoryByRouteId;
const serviceTracks={window:{}};
require('node:vm').runInNewContext(fs.readFileSync(path.join(root,'js/japan-service-tracks.js'),'utf8'),serviceTracks);
const auxiliary=serviceTracks.window.TRT_JP_TRACKS;
// Publish passenger cards sourced from existing N02 auxiliary tracks without
// cloning their geometry into the workspace chunks or inventing station IDs.
const publishedTracks=[...ws.routes];
const defaultLineColor='#777777';
function publishTrack(track){
 if(!track?.geometryReady||publishedTracks.some(r=>r.id===track.id))throw Error('Missing or duplicate passenger track');
 const directedSegments=track.stations.slice(1).map((to,i)=>{
  const from=track.stations[i];
  const geometry=track.geometry.slice(from.geometryIndex,to.geometryIndex+1);
  if(geometry.length<2)throw Error('Incomplete track to '+to.ja);
  return {fromStationId:from.id,toStationId:to.id,geometry,source:track.source};
 });
 const route={...track,directedSegments,missingSegments:[]};
 publishedTracks.push(route);
 if(!ws.index.operators.some(op=>op.id===route.operatorId))ws.index.operators.push({id:route.operatorId,names:route.operator});
 fs.writeFileSync(path.join(root,'data/generated/routes',route.id+'.json'),JSON.stringify({route})+'\n');
 files.set(route.id,generatedRouteSource(route.id));
}
const hapi=auxiliary.hapi;
publishTrack({...hapi,operator:{...hapi.operator,ko:'하피라인 후쿠이'},category:'third-sector',
 line:{...hapi.line,ko:'하피라인 후쿠이선',en:'Hapi-Line Fukui Line'}});
const lightline=require('../data/jp-utsunomiya-track.json');
const labels=require('../data/jp-utsunomiya-names.json');
const stations=lightline.stations.map((station,i)=>{
 const names=labels.stations[i],code=String(i+1).padStart(2,'0');
 if(names.ja!==station.ja)throw Error('Lightline stop order '+station.ja);
 const [latitude,longitude]=lightline.geometry[station.geometryIndex];
 return {...station,...names,stationMasterId:station.id,order:i+1,latitude,longitude,
   stationCode:code,officialCode:code,hasOfficialStationCode:true};
});
publishTrack({id:'line-99345',operator:labels.operator,operatorId:labels.operatorId,line:labels.line,
 category:'tram',countryId:'jp',mode:'rail',stations,geometry:lightline.geometry,source:lightline.source,
 credit:lightline.credit,playable:true,geometryReady:true,loop:false,lineColor:defaultLineColor});
const routes=publishedTracks.map(r=>({id:r.id,category:categoryOverrides[r.id]||r.category,mode:r.mode||'rail',countryId:r.countryId||'jp',operatorId:r.operatorId,operator:r.operator,line:r.line,code:r.code||'',lineColor:r.lineColor||r.color||defaultLineColor,loop:!!r.loop,...(r.parentLineId?{parentLineId:r.parentLineId}:{}),...(r.visibility?{visibility:r.visibility}:{}),...(r.legacyRouteAliasFor?{legacyRouteAliasFor:r.legacyRouteAliasFor}:{}),stationCount:passengerStations(r).length,lazySource:r.id==='line-28002-honancho-branch'?generatedRouteSource(r.id):signedRouteSource(r.id),searchStations:passengerStations(r).flatMap(s=>[s.names?.ja||s.ja,s.names?.ko||s.ko].filter(Boolean)),...(typeof r.geometryReady==='boolean'?{geometryReady:r.geometryReady}:{}),...(r.playable===false?{playable:false}:(r.geometryReady===true?{playable:true}:{}))}));
// Require shared IDs or a documented transfer. Distance only bounds candidates.
const transferGroups=JSON.parse(fs.readFileSync(path.join(root,'data/japan-named-transfer-groups.json'),'utf8')).groups;
const validPoint=s=>Number.isFinite(Number(s.latitude))&&Number.isFinite(Number(s.longitude))
  &&Math.abs(Number(s.latitude))<=90&&Math.abs(Number(s.longitude))<=180;
const distanceKm=(a,b)=>Math.hypot((Number(a.latitude)-Number(b.latitude))*111.195,
  (Number(a.longitude)-Number(b.longitude))*111.195*Math.cos(Number(b.latitude)*Math.PI/180));
const transferEntries=publishedTracks.filter(r=>r.visibility!=='internal'&&r.playable!==false)
  .flatMap(route=>(route.stations||[]).filter(validPoint).map(station=>({routeId:route.id,
    stationId:String(station.transferStationId||station.stationMasterId||station.id||''),
    name:String(station.ja||''),latitude:Number(station.latitude),longitude:Number(station.longitude)})));
const byIdentity=new Map;
for(const entry of transferEntries){
  if(entry.stationId){if(!byIdentity.has(entry.stationId))byIdentity.set(entry.stationId,[]);byIdentity.get(entry.stationId).push(entry)}
}
const transferNeighbors=new Map(publishedTracks.map(r=>[r.id,new Set]));
const transferAudit={identityLinks:0,nearbySameNameLinks:0,namedGroupLinks:0,farApartSharedIds:0};
const connectedPairs=new Set;
function addTransfer(a,b,kind){
  if(a.routeId===b.routeId)return;
  const pair=[a.routeId,b.routeId].sort().join('::');
  if(connectedPairs.has(pair))return;
  connectedPairs.add(pair);
  transferNeighbors.get(a.routeId)?.add(b.routeId);
  transferNeighbors.get(b.routeId)?.add(a.routeId);
  transferAudit[kind]++;
}
for(const stops of byIdentity.values()){
  for(let i=0;i<stops.length;i++)for(let j=i+1;j<stops.length;j++){
    const a=stops[i],b=stops[j];if(a.routeId===b.routeId)continue;
    if(distanceKm(a,b)<=1.2)addTransfer(a,b,'identityLinks');
    else transferAudit.farApartSharedIds++;
  }
}
for(const group of transferGroups){
  if(group.disabledNamedJoin)continue;
  const matching=transferEntries.filter(stop=>
    group.names.includes(stop.name)&&(!group.stationIds||group.stationIds.includes(stop.stationId))&&distanceKm(stop,{latitude:group.center[0],longitude:group.center[1]})<=group.radiusKm);
  const perRoute=new Map;
  for(const stop of matching)perRoute.set(stop.routeId,(perRoute.get(stop.routeId)||0)+1);
  const unique=matching.filter(stop=>perRoute.get(stop.routeId)===1);
  for(let i=0;i<unique.length;i++)for(let j=i+1;j<unique.length;j++)
    if(group.stationIds||unique[i].name!==unique[j].name)addTransfer(unique[i],unique[j],'namedGroupLinks');
}
const neighboringLines=Object.fromEntries([...transferNeighbors].filter(([,ids])=>ids.size)
  .map(([id,ids])=>[id,[...ids].sort()]));
const neighborAudit={schemaVersion:1,generated:ws.generated,routeCount:publishedTracks.length,
  neighborRouteCount:Object.keys(neighboringLines).length,groupCount:transferGroups.length,
  ...transferAudit};
fs.writeFileSync(path.join(root,'data/generated/japan-transfer-neighbors.json'),
  JSON.stringify({audit:neighborAudit,neighbors:neighboringLines}));
// Iyotetsu's suburban railways and five city-tram services are kept as distinct
// passenger cards. The old combined circular route remains an auditable workspace
// source, but must never replace the complete outer/inner running patterns.
const iyotetsuSpec=JSON.parse(fs.readFileSync(path.join(root,'data/iyotetsu-namuwiki-rebuild-20261102.json'),'utf8'));
const assertIyotetsuStationNames=route=>{
 for(const station of route.stations||[]){
  const ko=iyotetsuSpec.stationCorrectionsByJapaneseName[station.ja];
  if(ko&&station.ko!==ko)throw Error('IYOTETSU_NAMUWIKI_STATION_STALE:'+route.id+':'+station.ja+':'+station.ko);
 }
};
const circularLegacy='line-99809',circularIds=iyotetsuSpec.preservation.newVisibleLoopIds;
const iyotetsuPublished=routes.flatMap(card=>{
 if(card.id===circularLegacy)return circularIds.map(id=>{
  const route=JSON.parse(fs.readFileSync(path.join(root,'data/generated/routes',id+'.json'),'utf8')).route;
  if(route.id!==id||route.stations.length!==23||route.directedSegments.length!==22||route.geometryReady!==true)
   throw Error('IYOTETSU_LOOP_INVALID:'+id);
  assertIyotetsuStationNames(route);
  return {...card,id,category:'tram',operator:route.operator,line:route.line,lineColor:route.lineColor,loop:true,
   stationCount:route.stations.length,lazySource:generatedRouteSource(id),playable:true,
   searchStations:route.stations.flatMap(s=>[s.ja,s.ko])};
 });
 if(card.operatorId!=='iyotetsudo')return[card];
 const route=JSON.parse(fs.readFileSync(path.join(root,'data/generated/routes',card.id+'.json'),'utf8')).route;
 const desired=iyotetsuSpec.lines[card.id];
 if(!desired||route.id!==card.id||route.line.ko!==desired.ko)
  throw Error('IYOTETSU_GENERATED_ROUTE_STALE:'+card.id);
 assertIyotetsuStationNames(route);
 return[{...card,category:route.category,operator:route.operator,line:route.line,lineColor:route.lineColor,
  stationCount:route.stations.length,lazySource:generatedRouteSource(card.id),
  searchStations:route.stations.flatMap(s=>[s.ja,s.ko])}];
});
if(iyotetsuPublished.filter(r=>r.operatorId==='iyotetsudo').length!==8||
  iyotetsuPublished.some(r=>r.id===circularLegacy))throw Error('IYOTETSU_LIVE_CATALOG_INVALID');
const loopNeighbors=neighboringLines[circularLegacy]||[];
for(const id of circularIds)neighboringLines[id]=loopNeighbors.filter(x=>x!==circularLegacy);
delete neighboringLines[circularLegacy];
for(const [id,list] of Object.entries(neighboringLines)){
 if(!list.includes(circularLegacy))continue;
 neighboringLines[id]=[...new Set(list.flatMap(x=>x===circularLegacy?circularIds:[x]))].sort();
}
neighborAudit.routeCount=iyotetsuPublished.length;
neighborAudit.neighborRouteCount=Object.keys(neighboringLines).length;
// Publish the rekeyed inner/outer-loop transfer graph, not the legacy combined ID.
fs.writeFileSync(path.join(root,'data/generated/japan-transfer-neighbors.json'),
 JSON.stringify({audit:neighborAudit,neighbors:neighboringLines}));
const lite={version:1,generated:ws.generated,source:'js/line-workspace-data.js',operators:ws.index?.operators||[],assets:ws.assets||{},transferNeighbors:neighboringLines,routes:iyotetsuPublished};
fs.writeFileSync(path.join(root,'js/japan-lite-index.js'),'/* AUTO-GENERATED by tools/build-japan-lazy-catalog.cjs; canonical Japanese routes, loaded per chunk. */\nwindow.TRT_JAPAN_LITE_INDEX='+JSON.stringify(lite)+';\n');

// Compact verified track geometry for nationwide map browsing. Do not invent
// links between stations or include incomplete track segments.
const previewPoint=p=>Array.isArray(p)&&p.length>=2&&Number.isFinite(p[0])&&Number.isFinite(p[1])&&Math.abs(p[0])<=90&&Math.abs(p[1])<=180;
const previewClean=points=>Array.isArray(points)&&points.length>=2&&points.every(previewPoint)?points:[];
const previewSimplify=points=>{
 const stride=Math.max(1,Math.ceil((points.length-1)/60));
 return points.filter((_,i)=>i%stride===0||i===points.length-1).map(p=>[+p[0].toFixed(5),+p[1].toFixed(5)]);
};
const workspaceRouteById=new Map(ws.routes.map(r=>[r.id,r]));
const previews={};
for(const card of iyotetsuPublished){
 if(card.id==='line-11327'){
  previews[card.id]=['narita-main','narita-airport','narita-abiko'].map(key=>{
   const r=auxiliary[key];
   return previewSimplify(r.geometry.slice(key==='narita-airport'?r.stations[2].geometryIndex:0));
  });
  continue;
 }
 if(card.playable===false)continue;
 let r=workspaceRouteById.get(card.id);
 if(!r){const file=path.join(root,'data/generated/routes',card.id+'.json');if(fs.existsSync(file))r=JSON.parse(fs.readFileSync(file,'utf8')).route;}
 if(!r||r.geometryReady!==true||r.missingSegments?.length)continue;
 let segments=[];
 if(r.directedSegments?.length){
  if(r.directedSegments.some(s=>(s.geometryStatus&&s.geometryStatus!=='ready')||!previewClean(s.geometry).length))continue;
  // Preserve every segment boundary and all bends in shorter station-to-station spans.
  segments=r.directedSegments.map(s=>previewSimplify(s.geometry));
 }else if(previewClean(r.geometry).length){segments=[previewSimplify(r.geometry)];if(r.loop&&previewClean(r.loopClosingGeometry).length)segments.push(previewSimplify(r.loopClosingGeometry));}
 if(segments.length)previews[card.id]=segments;
}
fs.writeFileSync(path.join(root,'data/generated/japan-map-preview.json'),JSON.stringify({version:1,source:'canonical verified track geometry (simplified)',routes:previews}));
console.log('Generated geographic previews for '+Object.keys(previews).length+' Japanese routes');

const all=chunks.flat();if(all.length!==ws.routes.length||new Set(all.map(r=>r.id)).size!==ws.routes.length)throw new Error('Japanese lazy data loss or duplicate');
console.log(JSON.stringify({status:'PASS',routes:all.length,chunks:chunks.length,indexBytes:JSON.stringify(lite).length,transfers:neighborAudit}));
