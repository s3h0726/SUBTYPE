'use strict';
module.exports=function editorRouteOverrides(overrides,stats={stationFields:0,lineFields:0,operatorFields:0,serviceFields:0}){
const clean=x=>typeof x==='string'?x.normalize('NFC').trim():'';
const validColor=value=>/^#[0-9a-fA-F]{6}$/.test(value||'');
function set(obj,field,value,kind){
 if(!obj||typeof obj!=='object'||!clean(value)||obj[field]===value)return;
 obj[field]=value;stats[kind]++;
}
function entityNames(entity,ko,kind){
 if(!entity||typeof entity!=='object'||!clean(ko))return;
 if(entity.ko!==undefined)set(entity,'ko',ko,kind);
 if(entity.nameKo!==undefined)set(entity,'nameKo',ko,kind);
 if(entity.names&&typeof entity.names==='object')set(entity.names,'ko',ko,kind);
 if(entity.displayNames&&typeof entity.displayNames==='object')set(entity.displayNames,'ko',ko,kind);
}
function stationPatch(lineId){
 return overrides.stations?.[lineId]||{};
}
function patchStation(st,changes){
 if(!st||typeof st!=='object')return;
 const keys=[st.id,st.station_id,st.stationMasterId,st.ja,st.en];
 const want=keys.map(key=>changes[key]).find(value=>clean(value));
 if(!want)return;
 if(!st.canonicalStationNames)st.canonicalStationNames={ko:st.ko||'',ja:st.ja||'',kana:st.kana||'',en:st.en||st.romaji||''};
 if(st.ko!==want){st.ko=want;stats.stationFields++}
 if(st.nameKo!==undefined)set(st,'nameKo',want,'stationFields');
 if(st.names?.ko!==undefined)set(st.names,'ko',want,'stationFields');
 st.routeSpecificStationName=true;
 st.editorStationNameOverride=true;
}
function patchService(item){
 if(!item||typeof item!=='object')return;
 const want=clean(overrides.services?.[item.id]);
 if(!want)return;
 set(item,'nameKo',want,'serviceFields');
 if(item.ko!==undefined)set(item,'ko',want,'serviceFields');
 if(item.names?.ko!==undefined)set(item.names,'ko',want,'serviceFields');
 if(item.displayNames?.ko!==undefined)set(item.displayNames,'ko',want,'serviceFields');
}
function patchRoute(route){
 if(!route||typeof route!=='object'||!route.id)return;
 const id=route.id,operatorId=route.operatorId;
 const line=overrides.lines?.[id]||overrides.lines?.[route.canonicalLineId]||{};
 const operator=clean(overrides.operators?.[operatorId]);
 if(operator){entityNames(route.operator,operator,'operatorFields');if(route.operator?.ko!==operator)set(route.operator,'ko',operator,'operatorFields')}
 if(clean(line.ko)){
  entityNames(route.line,line.ko,'lineFields');
  if(route.line?.ko!==line.ko)set(route.line,'ko',line.ko,'lineFields');
  if(!route.line&&route.names)set(route.names,'ko',line.ko,'lineFields');
 }
 if(validColor(line.color)){
  set(route,'lineColor',line.color,'lineFields');
  if(route.lineTheme?.color!==undefined)set(route.lineTheme,'color',line.color,'lineFields');
 }
 const changes={...stationPatch(route.canonicalLineId),...stationPatch(id)};
 for(const prop of ['stations','stationCatalog']){
  if(Array.isArray(route[prop]))for(const st of route[prop])patchStation(st,changes);
 }
 for(const d of route.directions||[])if(Array.isArray(d.stops))for(const st of d.stops)patchStation(st,changes);
 for(const p of route.patterns||[]){
  patchService(p);
  for(const st of p.stations||[])patchStation(st,changes);
  if(p.service)patchService(p.service);
 }
 for(const s of route.services||[])patchService(s);
 for(const journey of route.verifiedJourneys||[]){
  for(const st of journey.stations||[])patchStation(st,changes);
  patchService(journey);
  patchService(journey.service);
  const want=clean(overrides.services?.[journey.id]||overrides.services?.[journey.service?.id]);
  if(want){
   if(!journey.patternName)journey.patternName={};
   set(journey.patternName,'ko',want,'serviceFields');
   if(journey.service)set(journey.service,'nameKo',want,'serviceFields');
  }
 }
 if(Array.isArray(route.searchStations)){
  for(const ko of Object.values(changes)){
   if(clean(ko)&&!route.searchStations.includes(ko))route.searchStations.push(ko);
  }
 }
}
return {patchRoute,entityNames,patchStation,patchService,stationPatch};
};
