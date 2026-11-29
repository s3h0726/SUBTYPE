#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path'),{readBatches,assembleCanonicalRoutes}=require('./lib/kr-canonical.cjs');
const {encode,decode}=require('./lib/kr-payload.cjs');
const root=path.resolve(__dirname,'..'),batches=readBatches(root),compiled=assembleCanonicalRoutes(batches),accepted=compiled.routes,rejected=compiled.rejected;
// 공항 연결은 원본 정차열에서 파생하며 기존 노선·방향·선형을 변경하지 않는다.
const {airportFields}=require('./lib/kr-airport-catalog.cjs');for(const route of accepted)Object.assign(route,airportFields(route));
const report={schemaVersion:1,batches:batches.map(b=>b.name),publicRoutes:accepted.length,playableDirections:accepted.reduce((n,r)=>n+r.verifiedJourneys.length,0),uniqueStops:new Set(accepted.flatMap(r=>r.verifiedJourneys.flatMap(j=>j.stations.map(s=>s.id)))).size,byMode:{},byCategory:{},rejected};
for(const route of accepted){report.byMode[route.mode]=(report.byMode[route.mode]||0)+1;report.byCategory[route.normalizedCategory||route.category]=(report.byCategory[route.normalizedCategory||route.category]||0)+1}
const write=(file,value)=>{const target=path.join(root,file);fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,typeof value==='string'?value:JSON.stringify(value,null,2)+'\n')};
write('reports/kr-rebuild/catalog-validation.json',report);
if(rejected.length){console.error(JSON.stringify(report,null,2));process.exitCode=1}
if(process.argv.includes('--publish')&&!rejected.length){
 if(!accepted.length)throw Error('검증된 신규 노선이 없어 한국 공개 초기화 상태를 유지합니다.');
 // Keep historical public journeys immutable. The only approved replacement
 // is the OSM-sourced geometry correction for the four CURRENT eastern Hangang
 // patterns; exact stop identities, services and validity windows are protected.
 const correctedEastIds=new Set([
  'kr-hangang-east-oksu-outbound','kr-hangang-east-oksu-inbound',
  'kr-hangang-east-apgujeong-outbound','kr-hangang-east-apgujeong-inbound'
 ]);
 const withoutGeometry=journey=>{
  const copy=structuredClone(journey);
  delete copy.geometry;
  delete copy.directedSegments;
  delete copy.ktxTrackCorrection;
  delete copy.ktxTrackRollback;
  // Provenance array is regenerated when geometry vertices change.
  delete copy.sourceEdgeRefs;
  delete copy.sourceWayIds;
  copy.stations=(copy.stations||[]).map(({geometryIndex,stopOffsetMeters,...stop})=>stop);
  return copy;
 };
 const approvedEasternBypass=(routeId,oldJourney,newJourney)=>
  routeId==='kr-hangang-east'&&correctedEastIds.has(oldJourney.id)
  &&newJourney.sourceWayIds?.includes(1443233864)
  &&JSON.stringify(withoutGeometry(oldJourney))===JSON.stringify(withoutGeometry(newJourney));
 // Suseo HSR platforms are not co-located with the legacy metropolitan
 // station anchor. The shift is permitted ONLY to exact source-proven OSM
 // rail-track positions, with the same passenger station IDs and stop order.
 const approvedSuseoPlatformShift=(oldJourney,newJourney)=>{
  const anchors=newJourney.ktxTrackCorrection?.platformAnchors;
  if(!Array.isArray(anchors)||anchors.length!==2)return false;
  const src=JSON.parse(fs.readFileSync(path.join(root,'data/kr/physical/suseo-pyeongtaek.json'),'utf8'));
  const physical=new Map(src.srt.stations.map(s=>[s.ko,s]));
  const a=withoutGeometry(oldJourney),b=withoutGeometry(newJourney);
  if(a.stations?.length!==b.stations?.length)return false;
  let shifts=0;
  for(let i=0;i<a.stations.length;i++){
   const original=a.stations[i],updated=b.stations[i];
   if(original.id!==updated.id||original.ko!==updated.ko)return false;
   const anchor=anchors.find(x=>x.id===updated.id);
   if(!anchor)continue;
   if(!['수서','평택지제'].includes(anchor.ko)||anchor.ko!==updated.ko)return false;
   const actual=physical.get(anchor.ko);
   if(!actual||!Array.isArray(anchor.coordinate)||anchor.coordinate.length!==2||
      !Number.isFinite(anchor.coordinate[0])||!Number.isFinite(anchor.coordinate[1])||
      updated.latitude!==anchor.coordinate[0]||updated.longitude!==anchor.coordinate[1])return false;
   const km=Math.hypot((updated.latitude-actual.latitude)*111.195,
      (updated.longitude-actual.longitude)*Math.cos(updated.latitude*Math.PI/180)*111.195);
   if(km>.035||!newJourney.sourceEdgeRefs.some(ref=>String(ref.wayId)===String(anchor.sourceWayId)))return false;
   if(original.latitude!==updated.latitude||original.longitude!==updated.longitude)shifts++;
   original.latitude=updated.latitude;original.longitude=updated.longitude;
  }
  if(shifts!==2||!anchors.every(x=>b.stations.some(s=>s.id===x.id)))return false;
  return JSON.stringify(a)===JSON.stringify(b);
 };
 // The publish gate permits explicitly proven KTX geometry corrections only.
 // Stop names, order, timetable metadata and the full service definition remain immutable.
 const approvedKtxCorrection=(routeId,oldJourney,newJourney)=>
  (routeId==='kr-rail-expansion-gyeongbu-highspeed'||routeId==='kr-rail-highspeed-honam'||/ktx|highspeed/i.test(routeId))
  &&newJourney.ktxTrackCorrection?.method==='source-backed-rail-graph-realignment'
  &&newJourney.ktxTrackCorrection.legs?.length>0
  &&newJourney.ktxTrackCorrection.legs.every(leg=>Array.isArray(leg.wayIds)&&leg.wayIds.length>0)
  &&newJourney.ktxTrackCorrection.sourceProofsRebuilt==='all geometry edges proven against consecutive original OSM way nodes'
  &&newJourney.sourceEdgeRefs?.length===newJourney.geometry?.length-1
  &&(JSON.stringify(withoutGeometry(oldJourney))===JSON.stringify(withoutGeometry(newJourney))||approvedSuseoPlatformShift(oldJourney,newJourney));
 // Restore only verified pre-repair source-node geometry after an unsafe
 // KTX detour correction. All operational metadata must remain immutable.
 const approvedKtxRollback=(routeId,oldJourney,newJourney)=>
  oldJourney.ktxTrackCorrection?.method==='source-backed-rail-graph-realignment'
  &&newJourney.ktxTrackRollback?.method==='restore-verified-pre-repair-osm-edges'
  &&newJourney.ktxTrackRollback.baseline==='afea304ec9aada43612aac6c7ab08095911ee905'
  &&!newJourney.ktxTrackCorrection
  &&newJourney.sourceEdgeRefs?.length===newJourney.geometry?.length-1
  &&JSON.stringify(withoutGeometry(oldJourney))===JSON.stringify(withoutGeometry(newJourney));
 // Diagnose immutable-publication failures without relaxing the protection.
 // Limit output to the FIRST differing field so a large geometry cannot flood CI logs.
 const describe=value=>value===undefined?'(missing)':JSON.stringify(value)?.slice(0,140);
 const firstDifference=(before,after,at='journey')=>{
  if(Object.is(before,after))return null;
  if(before===null||after===null||typeof before!=='object'||typeof after!=='object')
   return {field:at,published:describe(before),rebuilt:describe(after)};
  if(Array.isArray(before)!==Array.isArray(after))
   return {field:at,publishedType:Array.isArray(before)?'array':'object',rebuiltType:Array.isArray(after)?'array':'object'};
  if(Array.isArray(before)){
   if(before.length!==after.length)return {field:at+'.length',published:before.length,rebuilt:after.length};
   for(let i=0;i<before.length;i++){const delta=firstDifference(before[i],after[i],at+'['+i+']');if(delta)return delta}
  }else{
   for(const key of [...new Set([...Object.keys(before),...Object.keys(after)])].sort()){
    const field=at+'.'+key;
    if(!Object.hasOwn(before,key)||!Object.hasOwn(after,key))
     return {field,published:describe(before[key]),rebuilt:describe(after[key])};
    const delta=firstDifference(before[key],after[key],field);
    if(delta)return delta;
   }
  }
  return null;
 };
 // Retain only a previously published, explicitly edited Korean service
 // label when recompilation has lost that presentation-only field. Never
 // carry over changed stops, timetable metadata, track geometry or proofs.
 const serviceOverrides=JSON.parse(fs.readFileSync(path.join(root,'data/editor-overrides.json'),'utf8')).services||{};
 const unchangedPayloads=new Set;
 const oldFile=path.join(root,'data/kr/generated/index.json');
 if(fs.existsSync(oldFile))for(const old of JSON.parse(fs.readFileSync(oldFile,'utf8')).routes||[]){
  const next=accepted.find(r=>r.id===old.id);if(!next)throw Error('기존 공개 노선 손실 차단: '+old.id);
  const stored=JSON.parse(fs.readFileSync(path.join(root,old.lazySource),'utf8')),oldPayload=decode(stored).route;
  for(const journey of oldPayload.verifiedJourneys||[]){
   const i=next.verifiedJourneys.findIndex(j=>j.id===journey.id);
   let retained=i<0?null:next.verifiedJourneys[i];
   const approvedLabel=serviceOverrides[journey.id];
   if(retained&&!Object.hasOwn(retained,'nameKo')&&
      typeof approvedLabel==='string'&&journey.nameKo===approvedLabel){
    const withoutLabel=structuredClone(journey);
    // Materialization writes the SAME approved Korean service label to
    // journey, patternName and nested service display fields. Normalize
    // those fields to the source values for this comparison ONLY; do not
    // ignore differences in service stops, operating dates or OSM edges.
    const compareEditorField=(published,rebuilt,key)=>{
     if(!published||!rebuilt||typeof published!=='object'||typeof rebuilt!=='object')return;
     if(published[key]!==approvedLabel)return;
     if(Object.hasOwn(rebuilt,key))published[key]=rebuilt[key];
     else delete published[key];
    };
    compareEditorField(withoutLabel,retained,'nameKo');
    compareEditorField(withoutLabel,retained,'ko');
    compareEditorField(withoutLabel.names,retained.names,'ko');
    compareEditorField(withoutLabel.displayNames,retained.displayNames,'ko');
    compareEditorField(withoutLabel.patternName,retained.patternName,'ko');
    compareEditorField(withoutLabel.service,retained.service,'nameKo');
    compareEditorField(withoutLabel.service,retained.service,'ko');
    compareEditorField(withoutLabel.service?.names,retained.service?.names,'ko');
    compareEditorField(withoutLabel.service?.displayNames,retained.service?.displayNames,'ko');
    if(JSON.stringify(withoutLabel)===JSON.stringify(retained)){
     // Exact structural match apart from the user-edited display label.
     // Keep the existing published property order and compressed payload stable.
     next.verifiedJourneys[i]=journey;
     retained=journey;
    }else{
     // A cosmetic label is not permission to replace a different physical
     // route or service definition. Identify that second change separately.
     console.error('PUBLISH_EDITED_SERVICE_ADDITIONAL_DIFF '+journey.id+' '+JSON.stringify(firstDifference(withoutLabel,retained)||{reason:'JSON property-order difference'}));
    }
   }
   const exact=retained&&JSON.stringify(retained)===JSON.stringify(journey);
   if(exact||retained&&(approvedEasternBypass(old.id,journey,retained)||approvedKtxCorrection(old.id,journey,retained)||approvedKtxRollback(old.id,journey,retained)))continue;
   const diff=retained?(firstDifference(journey,retained)||{field:'journey',reason:'JSON property-order difference'}):{field:'journey',reason:'rebuilt journey missing'};
   throw Error('기존 공개 운행계통 변경 차단: '+journey.id+'; route='+old.id+'; firstDifference='+JSON.stringify(diff));
  }
  // 내용과 무손실 압축 형식이 같은 파일은 다시 쓰지 않는다.
  if(stored.encoding==='subtype-route-gzip-v1'&&JSON.stringify(next)===JSON.stringify(oldPayload))unchangedPayloads.add(old.id);
 }
 const operators=[...new Map(accepted.map(r=>[r.operatorId,{id:r.operatorId,names:{...r.operator,ja:r.operator.ko,en:r.operator.ko}}])).values()];
 const routes=accepted.map(route=>{if(!unchangedPayloads.has(route.id))write('data/kr/generated/routes/'+route.id+'.json',JSON.stringify(encode(route))+'\n');const {stations,geometry,directedSegments,verifiedJourneys,services,...meta}=route;return{...meta,lazy:true,lazySource:'data/kr/generated/routes/'+route.id+'.json',stationCount:Math.max(...verifiedJourneys.map(j=>j.stations.length)),serviceCount:verifiedJourneys.length,serviceWindows:verifiedJourneys.map(j=>j.serviceDates||{}),searchStations:[...new Set(verifiedJourneys.flatMap(j=>j.stations.map(s=>s.ko)))],stations:[],services:[]}});
 const index={schemaVersion:3,canonicalContract:'kr-canonical-v1',country:{id:'kr',names:{ko:'대한민국'}},routes,operators,counts:report,assets:{operators:{},lines:{}}};
 write('data/kr/generated/index.json',index);write('js/korea-index-data.js','/* 신규 한국 대중교통 공개 목록: 검증된 배치에서 생성 */\nwindow.TRT_KOREA_INDEX='+JSON.stringify(index)+';\n');
 write('data/kr/publication-policy.json',{schemaVersion:2,mode:'canonical',canonicalContract:'kr-canonical-v1',automaticKoreanPublication:false,compiler:'tools/build-kr-canonical.cjs',publicRouteCount:routes.length,backupRef:'backup/korea-before-rebuild-20261030',notes:'신규 검증 배치만 공개. 기존 초기화 이전 컴파일러로 덮어쓰기 금지.'});
 const flags=path.join(root,'js/feature-flags.js');fs.writeFileSync(flags,fs.readFileSync(flags,'utf8').replace('koreaRoutesReset:true','koreaRoutesReset:false'));
}
console.log(JSON.stringify(report,null,2));
