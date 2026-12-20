'use strict';
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib'),crypto=require('node:crypto');
const {validateRoute,korean,coordinate}=require('./kr-canonical.cjs');
const {bindStopsToShape}=require('./kr-road-binding.cjs');
const {ko}=require('./kr-city-model.cjs');
const {decode}=require('./kr-payload.cjs');
const MODES=new Set(['bus','village_bus','express_bus','brt']);
const REGIONS={seoul:'서울특별시',incheon:'인천광역시',gyeonggi:'경기도',busan:'부산광역시',daegu:'대구광역시',ulsan:'울산광역시',daejeon:'대전광역시',gwangju:'광주광역시',sejong:'세종특별자치시',gangwon:'강원특별자치도',chungbuk:'충청북도',chungnam:'충청남도',jeonbuk:'전북특별자치도',jeonnam:'전라남도',gyeongbuk:'경상북도',gyeongnam:'경상남도',jeju:'제주특별자치도'};
const regionByName=Object.fromEntries([...Object.entries(REGIONS).map(([k,v])=>[v,k]),['강원도','gangwon'],['전라북도','jeonbuk']]);
const CATEGORIES={'10':['광역급행버스','metropolitan_bus','express_bus'],'12':['좌석버스','city_bus','bus'],'13':['시내버스','city_bus','bus'],'23':['농어촌버스','rural_bus','bus'],'30':['마을버스','village_bus','village_bus'],'41':['고속버스','express_bus','express_bus'],'42':['직행버스','express_bus','express_bus'],'43':['시외버스','express_bus','express_bus']};
const assert=(ok,message)=>{if(!ok)throw Error(message)};
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const readJson=file=>JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
const stopKey=s=>String(s.canonicalStopId||s.id||'');
const norm=s=>String(s??'').normalize('NFC').replace(/\s+/g,'').trim();
const numberKey=r=>norm(ko(r.originalRouteNumber||r.routeNumber));
const operatorKey=r=>norm(r.operator?.ko).replace(/㈜|\(주\)/g,'');
function readCached(cache,key){
 const file=path.join(cache,key+'.json.gz'),bytes=zlib.gunzipSync(fs.readFileSync(file)),source=readJson(file+'.source.json');
 assert(sha(bytes)===source.sha256,'SOURCE_HASH_MISMATCH:'+key);
 return{key,bytes,data:JSON.parse(bytes),source};
}
function sourceRef(record,localFile,license,attribution){
 return{...record.source,localFile,license,attribution};
}
function hasSchedule(rows){
 return rows.some(t=>Number(t.operCnt)>0&&/^([01]\d|2[0-3])\d{2}$/.test(String(t.stFirstTm||''))&&/^([01]\d|2[0-3])\d{2}$/.test(String(t.stLastTm||'')));
}
function compileTsbis(meta,operator,stops,line,timetables,sources){
 const id=String(meta.routeId),region=regionByName[meta.adminNm1],cat=CATEGORIES[meta.routeTy];
 assert(region&&cat,'OFFICIAL_REGION_OR_TYPE_MISSING');
 assert(!['41','42','43'].includes(String(meta.routeTy)),'INTERCITY_REQUIRES_SEPARATE_SOURCE');
 assert(operator?.sourceRouteId===id&&korean(ko(operator.name)),'OFFICIAL_OPERATOR_MISSING');
 assert(hasSchedule(timetables),'CURRENT_TIMETABLE_MISSING');
 assert(stops.length>=2&&line.length>=2,'OFFICIAL_STOPS_OR_LINE_MISSING');
 assert(stops[0].stationId===meta.stStaId&&stops.at(-1).stationId===meta.edStaId,'OFFICIAL_TERMINAL_ID_MISMATCH');
 assert(stops.every((s,i)=>s.stationId&&korean(ko(s.stationKnm))&&coordinate([Number(s.coordsY),Number(s.coordsX)])&&(!i||Number(s.sequence)>Number(stops[i-1].sequence))),'OFFICIAL_STOP_ORDER_OR_NAME_INVALID');
 const sourceDirections=[...new Set(stops.map(s=>String(s.upDown)))],lineDirections=[...new Set(line.map(p=>String(p.upDown)))];
 assert(JSON.stringify(sourceDirections)===JSON.stringify(lineDirections),'OFFICIAL_DIRECTION_MISMATCH');
 const shape=[];
 for(let i=0;i<line.length;i++){
  const p=line[i],pos=[Number(p.coordsY),Number(p.coordsX)],prior=line[i-1];
  assert(coordinate(pos)&&Number.isInteger(Number(p.linkSeq))&&Number.isInteger(Number(p.vertexSeq)),'SOURCE_GEOMETRY_INVALID');
  if(prior){
   const sameLink=p.linkSeq===prior.linkSeq&&p.linkId===prior.linkId;
   if(sameLink)assert(Number(p.vertexSeq)>Number(prior.vertexSeq),'SOURCE_VERTEX_ORDER_INVALID');
   else{
    assert(Number(p.linkSeq)>Number(prior.linkSeq),'SOURCE_LINK_ORDER_INVALID');
    assert(pos[0]===Number(prior.coordsY)&&pos[1]===Number(prior.coordsX),'SOURCE_LINK_CONNECTION_UNVERIFIED');
   }
  }
  if(!shape.length||JSON.stringify(shape.at(-1))!==JSON.stringify(pos))shape.push(pos);
 }
 const normalized=stops.map((s,i)=>({...s,posY:Number(s.coordsY),posX:Number(s.coordsX),stationOrd:Number(s.sequence),guganLen:i?Number(s.prevDist)||Number(stops[i-1].nextDist)||0:0}));
 const bound=bindStopsToShape(shape,normalized);
 let ranges;
 if(sourceDirections.length===1&&sourceDirections[0]==='2'&&!meta.mdStaId)ranges=[{direction:'complete',start:0,end:stops.length-1}];
 else{
  assert(JSON.stringify(sourceDirections)===JSON.stringify(['0','1'])&&meta.mdStaId,'OFFICIAL_TURN_UNVERIFIED');
  const mids=stops.map((s,i)=>s.stationId===meta.mdStaId?i:-1).filter(i=>i>0&&i<stops.length-1);
  assert(mids.length===1,'OFFICIAL_TURN_AMBIGUOUS');
  const mid=mids[0],firstInbound=stops.findIndex(s=>String(s.upDown)==='1');
  assert(mid===firstInbound||mid===firstInbound-1,'OFFICIAL_TURN_DIRECTION_MISMATCH');
  ranges=[{direction:'outbound',start:0,end:mid},{direction:'inbound',start:mid,end:stops.length-1}];
 }
 const journeys=ranges.map(({direction,start,end})=>{
  const first=bound.indexes[start],last=bound.indexes[end],geometry=bound.geometry.slice(first,last+1),visits=new Map();
  const stations=normalized.slice(start,end+1).map((s,i)=>{
   const canonicalStopId='kr-ts-bis-stop-'+s.stationId,n=(visits.get(canonicalStopId)||0)+1;visits.set(canonicalStopId,n);
   const name=ko(s.stationKnm);
   return{id:canonicalStopId+(n>1?'-visit-'+n:''),canonicalStopId,sourceStopId:s.stationId,sourceSequence:s.sequence,sourceName:s.stationKnm,ko:name,ja:name,kana:name,romaji:name,latitude:s.posY,longitude:s.posX,geometryIndex:bound.indexes[start+i]-first};
  });
  const jid='kr-ts-bis-'+id+'-'+direction,name=stations[0].ko+' → '+stations.at(-1).ko+(direction==='complete'?' 전체 운행':' 방면');
  return{id:jid,patternId:jid,directionId:direction,patternName:{ko:name},tripIds:[id+':'+direction],stations,geometry,
   geometryEvidence:{kind:'official-tsbis-original-road-segments',sourcePositions:bound.sourcePositions.slice(first,last+1),maximumOffsetKm:bound.maximumOffsetKm},
   sourcePattern:{routeId:id,startSequence:stations[0].sourceSequence,endSequence:stations.at(-1).sourceSequence,officialMidpointId:meta.mdStaId},
   directedSegments:stations.slice(1).map((s,i)=>({fromStationId:stations[i].id,toStationId:s.id,geometry:geometry.slice(stations[i].geometryIndex,s.geometryIndex+1)})),
   service:{id:jid,nameKo:name,stops:stations.map(s=>s.id)}};
 });
 const route={schemaVersion:2,id:'kr-bus-ts-bis-'+id,countryId:'kr',regionId:region,regionKo:REGIONS[region],municipalityKo:meta.adminNm2,mode:cat[2],category:cat[1],normalizedCategory:cat[1],categoryKo:cat[0],regionalCategory:meta.routeTyNm,operatorId:'kr-ts-bis-operator-'+operator.companyId,operator:{ko:ko(operator.name)},line:{ko:meta.adminNm2+' '+ko(meta.routeNm)+'번'},routeNumber:ko(meta.routeNm),originalRouteNumber:meta.routeNm,sourceRouteIds:[id],lineColor:'#2a9d64',releaseStatus:'verified',geometryReady:true,verifiedJourneys:journeys,stations:journeys[0].stations,geometry:journeys[0].geometry,sourceRefs:sources,
  operationalEvidence:{url:'https://tsbis.kr/api/routes',checkedAt:sources[0].retrievedAt,routeId:id,officialOriginId:meta.stStaId,officialDestinationId:meta.edStaId,timetable:timetables,operatorEvidence:{url:operator.url,retrievedAt:operator.retrievedAt,sourceRouteId:id,identityFields:operator.identityFields}}};
 const errors=validateRoute(route);assert(!errors.length,'CANONICAL_VALIDATION:'+errors.join('|'));return route;
}
function comparable(a,b){
 return a.regionId===b.regionId&&numberKey(a)===numberKey(b)&&
  (!a.municipalityKo||!b.municipalityKo||norm(a.municipalityKo)===norm(b.municipalityKo));
}
function namedStops(j){return j.stations.map(s=>[norm(s.sourceName||s.ko),Number(s.latitude),Number(s.longitude)])}
function sameNames(a,b){return JSON.stringify(a.stations.map(s=>norm(s.sourceName||s.ko)))===JSON.stringify(b.stations.map(s=>norm(s.sourceName||s.ko)))}
function duplicateEvidence(candidate,other){
 if(!comparable(candidate,other))return null;
 const sameOperator=operatorKey(candidate)===operatorKey(other);
 for(const a of candidate.verifiedJourneys||[])for(const b of other.verifiedJourneys||[]){
  if(a.stations.length!==b.stations.length)continue;
  if(JSON.stringify(a.stations.map(stopKey))===JSON.stringify(b.stations.map(stopKey))||
    JSON.stringify(namedStops(a))===JSON.stringify(namedStops(b)))return{kind:'DUPLICATE_STOP_SEQUENCE',routeId:other.id,journeyId:b.id};
  if(sameOperator&&sameNames(a,b))return{kind:'AMBIGUOUS_CROSS_SOURCE_STOPS',routeId:other.id,journeyId:b.id};
 }
 return null;
}
function readPublicRoute(base,meta){
 const file=path.resolve(base,meta.lazySource);
 assert(file.startsWith(path.resolve(base,'data/kr/generated/routes')+path.sep),'INVALID_PUBLISHED_PAYLOAD_PATH');
 const payload=decode(readJson(file)).route;
 assert(payload?.id===meta.id,'PUBLISHED_PAYLOAD_ID_MISMATCH');
 return payload;
}
module.exports={MODES,REGIONS,regionByName,sha,readJson,readCached,sourceRef,stopKey,numberKey,comparable,duplicateEvidence,readPublicRoute,compileTsbis};
