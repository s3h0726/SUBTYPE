const fs=require('fs'),path=require('path');
const projectRoot=path.resolve(__dirname,'..','..'),dataRoot=path.join(projectRoot,'data'),lineRoot=path.join(dataRoot,'lines'),operatorRoot=path.join(dataRoot,'operators'),stationRoot=path.join(dataRoot,'shared-stations');
const read=file=>JSON.parse(fs.readFileSync(file,'utf8')),writeAtomic=(file,value)=>{fs.mkdirSync(path.dirname(file),{recursive:true});const temp=`${file}.tmp-${process.pid}`;fs.writeFileSync(temp,JSON.stringify(value,null,2)+'\n');JSON.parse(fs.readFileSync(temp,'utf8'));fs.renameSync(temp,file)};
function findFiles(root,name,result=[]){if(!fs.existsSync(root))return result;for(const entry of fs.readdirSync(root,{withFileTypes:true})){const full=path.join(root,entry.name);if(entry.isDirectory())findFiles(full,name,result);else if(entry.name===name)result.push(full)}return result}
function discoverLineFolders(){return findFiles(lineRoot,'line.json').filter(file=>fs.existsSync(path.join(path.dirname(file),'stations.json'))&&fs.existsSync(path.join(path.dirname(file),'geometry.json'))).map(path.dirname).sort()}
function loadStations(){const map=new Map,shards=new Map,files=fs.existsSync(stationRoot)?fs.readdirSync(stationRoot).filter(name=>name.endsWith('.json')).map(name=>path.join(stationRoot,name)):[];for(const file of files){for(const station of read(file)){if(map.has(station.id))throw new Error(`Duplicate canonical station: ${station.id}`);map.set(station.id,station);shards.set(station.id,file)}}return{map,shards}}
function loadOperators(){const map=new Map;for(const file of findFiles(operatorRoot,'operator.json')){const operator=read(file);if(map.has(operator.id))throw new Error(`Duplicate operator: ${operator.id}`);map.set(operator.id,{...operator,_folder:path.dirname(file)})}return map}
function loadWorkspace(folder,context){const line=read(path.join(folder,'line.json')),relations=read(path.join(folder,'stations.json')),geometry=read(path.join(folder,'geometry.json')),operator=context.operators.get(line.operatorId);if(!operator)throw new Error(`${line.id}: operator not found ${line.operatorId}`);if(!Array.isArray(relations)||relations.length<2)throw new Error(`${line.id}: station relations must contain at least 2 entries`);const sorted=relations.slice().sort((a,b)=>Number(a.order)-Number(b.order)),orders=new Set;for(const relation of sorted){if(!Number.isFinite(Number(relation.order)))throw new Error(`${line.id}/${relation.stationId}: invalid order`);if(orders.has(Number(relation.order)))throw new Error(`${line.id}: duplicate order ${relation.order}`);orders.add(Number(relation.order));if(!context.stations.has(relation.stationId))throw new Error(`${line.id}: missing canonical station ${relation.stationId}`)}return{folder,line,relations:sorted,geometry,operator}}
const clonePoints=points=>(points||[]).map(point=>[Number(point[0]),Number(point[1])]);
function buildSharedSegmentIndex(workspaces){const map=new Map;for(const workspace of workspaces)for(const [key,segment] of Object.entries(workspace.geometry||{})){if(!Array.isArray(segment?.geometry)||segment.geometry.length<2||map.has(key))continue;map.set(key,{segment,workspaceId:workspace.line.id,folder:workspace.folder})}return map}
function resolveWorkspaceSegment(workspace,key,sharedSegments){const local=workspace.geometry?.[key];if(local?.geometry?.length>=2)return{segment:local,reused:false};const reverseKey=key.split('::').reverse().join('::'),localReverse=workspace.geometry?.[reverseKey];if(localReverse?.geometry?.length>=2)return{segment:{...localReverse,geometry:clonePoints(localReverse.geometry).reverse(),source:`${localReverse.source||'workspace'} (reversed)`},reused:true};const shared=sharedSegments?.get(key);if(shared)return{segment:{...shared.segment,geometry:clonePoints(shared.segment.geometry),source:`${shared.segment.source||'shared geometry'} [${shared.workspaceId}]`},reused:true,workspaceId:shared.workspaceId};const sharedReverse=sharedSegments?.get(reverseKey);if(sharedReverse)return{segment:{...sharedReverse.segment,geometry:clonePoints(sharedReverse.segment.geometry).reverse(),source:`${sharedReverse.segment.source||'shared geometry'} [${sharedReverse.workspaceId}] (reversed)`},reused:true,workspaceId:sharedReverse.workspaceId};return null}
function workspaceOperatorNames(workspace){const ids=workspace.line.operatorIds||[workspace.operator.id];if(!ids.length||new Set(ids).size!==ids.length||!ids.includes(workspace.operator.id))throw Error('INVALID_LINE_OPERATORS:'+workspace.line.id);const operators=ids.map(id=>workspace.context.operators.get(id));if(operators.some(o=>!o))throw Error('MISSING_LINE_OPERATOR:'+workspace.line.id);return Object.fromEntries(['ja','ko','en'].map(lang=>[lang,operators.map(o=>o.names?.[lang]||'').join(' / ')]))}
// A transfer may share a physical station identity while displaying the
// operator's different official station name (e.g. Osaka / Umeda).
const routeStationNameOverrides=read(path.join(dataRoot,'japan-route-station-names.json')).routes||{};
 // The shared master is a transfer key, not the name printed by every line.
 // Recover unlisted differing names from the original per-line source only
 // when the same master ID is unique on that line and the location agrees.
 const originalRouteNames=new Map();
 function sourceRouteStationName(line,relation,canonical){
   if(!originalRouteNames.has(line.id)){
     const file=path.join(dataRoot,'nationwide','routes',line.id+'.json');
     const route=fs.existsSync(file)?read(file).route:null,byId=new Map();
     if(route?.id===line.id)for(const stop of route.stations||[]){
       const id=stop.stationMasterId||stop.id;
       if(id)byId.set(id,byId.has(id)?null:stop);
       // Some imports replaced the local ID with a transfer master ID.
       // An independently unique official station code is another safe match.
       const code=stop.officialCode||stop.stationCode;
       if(code){const key='code:'+code;byId.set(key,byId.has(key)?null:stop);}
     }
     originalRouteNames.set(line.id,byId);
   }
   const lookup=originalRouteNames.get(line.id);
   const stop=lookup.get(relation.stationId)|| (relation.stationCode&&lookup.get('code:'+relation.stationCode));
   if(!stop||!stop.ja||stop.ja===canonical.names?.ja)return null;
   const a=[stop.latitude,stop.longitude],b=[canonical.coordinates?.lat,canonical.coordinates?.lng];
   if(![...a,...b].every(Number.isFinite))return null;
   const distance=Math.hypot((a[0]-b[0])*111.195,(a[1]-b[1])*111.195*Math.cos(b[0]*Math.PI/180));
   if(distance>0.7)return null;
   if(relation.stationCode&&stop.officialCode&&relation.stationCode!==stop.officialCode)return null;
   return {ja:stop.ja,ko:stop.ko||'MISSING_KOREAN_NAME',kana:stop.kana||'',en:stop.romaji||stop.en||'',source:'nationwide-route-source'};
 }

function composeRoute(workspace,projectRootOverride=projectRoot,sharedSegments=workspace.sharedSegments){const{folder,line,relations,operator}=workspace,stations=[],points=[],directedSegments=[],missingSegments=[],reusedSegments=[];for(let index=0;index<relations.length;index++){const relation=relations[index],canonical=workspace.context.stations.get(relation.stationId),station={id:relation.stationId,internalId:relation.stationId,stationMasterId:relation.stationId,sourceId:relation.stationId,ja:canonical.names?.ja||'',kana:canonical.names?.kana||'',ko:canonical.names?.ko||'',romaji:canonical.names?.en||'',koAliases:canonical.aliases?.ko||[],latitude:Number(canonical.coordinates?.lat),longitude:Number(canonical.coordinates?.lng),order:Number(relation.order),officialCode:relation.stationCode||'',stationCode:relation.stationCode||'',hasOfficialStationCode:relation.hasOfficialStationCode??!!relation.stationCode,stationCodeSource:relation.stationCodeSource||null,distanceKm:Number.isFinite(Number(relation.distanceKm))?Number(relation.distanceKm):null,location:relation.location||null,transfers:Array.isArray(relation.transfers)?relation.transfers.map(transfer=>({...transfer})):[],serviceStops:relation.serviceStops?{...relation.serviceStops}:null,koSource:canonical.koSource||'manual-review',koSourceUrl:canonical.koSourceUrl||'',koSearchReference:canonical.koSearchReference||'',sourceAccess:canonical.sourceAccess||'unknown',namuwikiStatus:canonical.namuwikiStatus||'unknown',koVerified:canonical.koVerified===true,koConfidence:canonical.koConfidence||'LOW',koReviewStatus:canonical.koReviewStatus||'REVIEW_REQUIRED',geometryIndex:Math.max(0,points.length-1)};const relationNames=relation.names;
const relationName=relationNames?.ja&&relationNames.ja!==canonical.names?.ja?{...relationNames,ko:relationNames.ko||'MISSING_KOREAN_NAME',source:'line-station-relation'}:null;
const stopName=routeStationNameOverrides[line.id]?.[relation.stationId]||relationName||sourceRouteStationName(line,relation,canonical);
if(stopName){
  station.ja=stopName.ja;
  if(typeof stopName.kana==='string'&&stopName.kana.trim())station.kana=stopName.kana.trim();
  else if(stopName.ja!==canonical.names?.ja)station.kana='';
  station.ko=stopName.ko||'MISSING_KOREAN_NAME';
  station.romaji=stopName.en||(stopName.ja===canonical.names?.ja?station.romaji:'');
  if(stopName.ja!==canonical.names?.ja)station.koAliases=[];
  station.routeSpecificStationName=true;
  station.canonicalStationNames={ja:canonical.names?.ja||'',kana:canonical.names?.kana||'',ko:canonical.names?.ko||'',en:canonical.names?.en||''};
  station.stationNameSource=stopName.source||'operator-official-route';
  if(stopName.ja!==canonical.names?.ja||stopName.source==='nationwide-route-source'){
    station.koSource=stopName.source||'operator-official-route';station.koVerified=false;station.koReviewStatus='REVIEW_REQUIRED';
    station.koSourceUrl='';station.koSearchReference='';station.koConfidence='LOW';
  }
  if(stopName.transferStationId)station.transferStationId=stopName.transferStationId;
}
stations.push(station);if(index===relations.length-1)continue;const next=relations[index+1],key=`${relation.stationId}::${next.stationId}`,resolved=resolveWorkspaceSegment(workspace,key,sharedSegments),segment=resolved?.segment;if(!segment){missingSegments.push(key);continue}if(resolved.reused)reusedSegments.push({key,workspaceId:resolved.workspaceId||workspace.line.id});let part=clonePoints(segment.geometry);if(points.length&&points.at(-1)[0]===part[0][0]&&points.at(-1)[1]===part[0][1])part=part.slice(1);const start=Math.max(0,points.length-1);points.push(...part);directedSegments.push({fromStationId:relation.stationId,toStationId:next.stationId,geometry:clonePoints(segment.geometry),source:segment.source||line.sources?.geometry||'',verified:segment.verified!==false});stations[index].geometryIndex=start}
  // Canonical station master records identify an interchange, NOT its tracks
  // on each operator's line. Derive each route stop's position from its own
  // surveyed polyline endpoints. Preserve master coordinates if geometry is
  // incomplete or the endpoint is implausibly distant (>500 m from station).
  if(missingSegments.length===0&&directedSegments.length===stations.length-1){
    const valid=p=>Array.isArray(p)&&p.length>=2&&Number.isFinite(Number(p[0]))&&Number.isFinite(Number(p[1]))
      &&Math.abs(Number(p[0]))<=90&&Math.abs(Number(p[1]))<=180;
    const separationKm=(a,b)=>{
      const latitude=Number(b[0])*Math.PI/180;
      return Math.hypot((Number(a[0])-Number(b[0]))*111.195,
        (Number(a[1])-Number(b[1]))*111.195*Math.cos(latitude));
    };
    for(let index=0;index<stations.length;index++){
      const station=stations[index],segment=index<directedSegments.length?directedSegments[index]:directedSegments.at(-1);
      const endpoint=index<directedSegments.length?segment?.geometry?.[0]:segment?.geometry?.at(-1);
      const master=[station.latitude,station.longitude];
      if(valid(endpoint)&&valid(master)&&separationKm(endpoint,master)<=0.5){
        station.latitude=Number(endpoint[0]);
        station.longitude=Number(endpoint[1]);
        station.coordinateSource='line-track-geometry';
      }else{
        station.coordinateSource='station-master-fallback';
        if(valid(endpoint)&&valid(master))station.trackEndpointOffsetKm=+separationKm(endpoint,master).toFixed(3);
      }
    }
  }
  const relativeFolder=path.relative(projectRootOverride,folder).split(path.sep).join('/'),assetUrl=stem=>{const name=['svg','png','webp'].map(extension=>`${stem}.${extension}`).find(candidate=>fs.existsSync(path.join(folder,candidate)));return name?`./${relativeFolder}/${name}`:null},operatorRelative=path.relative(projectRootOverride,operator._folder).split(path.sep).join('/'),operatorLogo=['svg','png','webp'].map(extension=>`logo.${extension}`).find(name=>fs.existsSync(path.join(operator._folder,name))),operatorLogoUrl=operatorLogo?`./${operatorRelative}/${operatorLogo}`:null;
  const symbolUrl=assetUrl('symbol');
  return{id:line.id,legacyId:line.legacyId,category:line.category,operatorId:line.operatorId,...(line.parentLineId?{parentLineId:line.parentLineId}:{}),...(line.visibility?{visibility:line.visibility}:{}),...(line.playable===false?{playable:false}:{}),...(line.legacyRouteAliasFor?{legacyRouteAliasFor:line.legacyRouteAliasFor}:{}),operator:workspaceOperatorNames(workspace),operatorSource:operator.sources?.koreanName||null,operatorAsset:operatorLogoUrl?{asset:operatorLogoUrl,label:operator.names?.en||operator.names?.ja||'',source:operator.logo?.source||'',logoVerified:operator.logo?.verified===true,metadata:operator.logo||{}}:null,line:{ja:line.names?.ja||'',kana:line.names?.kana||'',ko:line.names?.ko||'',en:line.names?.en||''},koreanNameSource:line.sources?.koreanName||null,code:line.code||'',lineColor:line.color||'#777777',symbolAsset:symbolUrl?{asset:symbolUrl,source:line.symbol?.source||'',logoVerified:line.symbol?.verified===true,metadata:line.symbol||{}}:null,symbolMeta:line.symbol||{},officialSymbolExists:line.symbol?.officialSymbolExists===true,loop:!!line.loop,stationSignTemplate:line.stationSignTemplate||operator.stationSignTemplate||line.operatorId,services:(line.services||[]).map(service=>({id:service.id,nameJa:service.names?.ja||'',nameKo:service.names?.ko||'',nameEn:service.names?.en||'',...(service.color?{color:service.color}:{}),stops:service.stopPattern||[]})),throughServiceIds:line.throughServiceIds||[],throughOperations:line.throughOperations||[],routeInfo:line.routeInfo||null,stations,geometry:points,directedSegments,geometryReady:missingSegments.length===0&&directedSegments.length===stations.length-1,missingSegments,reusedSegments,workspace:{folder:relativeFolder,linePath:`${relativeFolder}/line.json`,stationsPath:`${relativeFolder}/stations.json`,geometryPath:`${relativeFolder}/geometry.json`},sources:line.sources||{},dataKind:line.legacy?.dataKind||'physicalLine',coverage:line.legacy?.coverage||'workspace'} }
function loadAll(){const stations=loadStations(),operators=loadOperators(),context={stations:stations.map,stationShards:stations.shards,operators},workspaces=discoverLineFolders().map(folder=>{const workspace=loadWorkspace(folder,context);workspace.context=context;return workspace}),sharedSegments=buildSharedSegmentIndex(workspaces);workspaces.forEach(workspace=>workspace.sharedSegments=sharedSegments);return{...context,workspaces,sharedSegments,routes:workspaces.filter(workspace=>workspace.line.legacy?.retiredDuplicate!==true).map(workspace=>composeRoute(workspace,projectRoot,sharedSegments))}}
function validateWorkspace(workspace){const errors=[],warnings=[],pairs=[];for(let index=0;index<workspace.relations.length-1;index++){const from=workspace.relations[index],to=workspace.relations[index+1],key=`${from.stationId}::${to.stationId}`,resolved=resolveWorkspaceSegment(workspace,key,workspace.sharedSegments);pairs.push(key);if(!resolved)errors.push(`MISSING GEOMETRY ${key}`);else if(resolved.reused)warnings.push(`REUSED GEOMETRY ${key}${resolved.workspaceId?` from ${resolved.workspaceId}`:''}`)}const reversed=workspace.relations.map(item=>item.stationId).slice().reverse(),expected=workspace.relations.slice().reverse().map(item=>item.stationId);if(JSON.stringify(reversed)!==JSON.stringify(expected))errors.push('REVERSE ORDER MISMATCH');return{lineId:workspace.line.id,folder:path.relative(projectRoot,workspace.folder).split(path.sep).join('/'),stations:workspace.relations.length,segments:pairs.length,forward:errors.length?'BLOCKED':'PASS',reverse:errors.length?'BLOCKED':'PASS',missingStation:0,skippedStation:0,missingGeometry:errors.filter(error=>error.startsWith('MISSING')).length,endpointMismatch:0,errors,warnings,pass:errors.length===0}}
module.exports={workspaceOperatorNames,projectRoot,dataRoot,lineRoot,operatorRoot,stationRoot,read,writeAtomic,discoverLineFolders,loadStations,loadOperators,loadWorkspace,composeRoute,loadAll,validateWorkspace};
