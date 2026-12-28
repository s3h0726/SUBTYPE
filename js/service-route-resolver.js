const copyGeometry=geometry=>(geometry||[]).map(point=>[Number(point[0]),Number(point[1])]);
const stationKey=station=>String(station?.stationMasterId||station?.sourceStationId||station?.internalId||station?.id||'');
const routeIds=spec=>spec?.routeSegments?.map(segment=>segment.routeId)||spec?.routeIds||[];
const sameStation=(left,right)=>stationKey(left)===stationKey(right)||Boolean(left?.ja&&right?.ja&&left.ja===right.ja);
const sameBoundaryStation=(spec,left,right)=>sameStation(left,right)||(spec?.boundaryStationAliases||[]).some(pair=>{
  const values=new Set(pair.map(String));
  return(values.has(stationKey(left))&&values.has(stationKey(right)))||(values.has(String(left?.ja||''))&&values.has(String(right?.ja||'')));
});
const radians=value=>value*Math.PI/180;
const pointDistanceKm=(left,right)=>{const dLat=radians(right[0]-left[0]),dLon=radians(right[1]-left[1]),value=Math.sin(dLat/2)**2+Math.cos(radians(left[0]))*Math.cos(radians(right[0]))*Math.sin(dLon/2)**2;return 6371*2*Math.atan2(Math.sqrt(value),Math.sqrt(1-value))};

export function serviceCatalog(){
  return globalThis.TRT_TOKYO_SERVICE_PATTERNS||{trainTypes:[],branches:[],servicePatterns:[]}
}

export function trainTypeFor(id){return serviceCatalog().trainTypes?.find(item=>item.id===id)||null}
export function branchFor(id){return serviceCatalog().branches?.find(item=>item.id===id)||null}
export function servicePatternFor(id){return serviceCatalog().servicePatterns?.find(item=>item.id===id)||null}
export function servicePatternsForRoute(routeId){return(serviceCatalog().servicePatterns||[]).filter(item=>item.baseRouteId===routeId&&(!item.status||item.status==='active'))}
const endpointFor=id=>serviceCatalog().destinations?.find(item=>String(item.stationId)===String(id))||null;
const endpointNames=id=>endpointFor(id)?.names||{ja:String(id||''),ko:String(id||''),en:String(id||'')};

export function serviceJourneysForRoute(routeId){
  const canonical=(serviceCatalog().serviceJourneys||[]).filter(item=>item.baseRouteId===routeId&&(!item.status||item.status==='active'));
  return canonical.map(item=>{
    const pattern=servicePatternFor(item.servicePatternId),raw=globalThis.TRT_EDITOR_OVERRIDES?.services?.['journey:'+item.id],
      edit=typeof raw==='string'?{ko:raw}:raw&&typeof raw==='object'?raw:{},source=pattern?.names||item.names||{};
    const names={...source,...(typeof edit.ko==='string'&&edit.ko.trim()?{ko:edit.ko.trim()}:{})};
    return{...item,originNames:endpointNames(item.originStationId),destinationNames:endpointNames(item.destinationStationId),names,
      ...(isServiceColor?.(edit.color)?{color:edit.color.toUpperCase()}:{})};
  })
}
export function journeyOriginsForRoute(routeId){return[...new Map(serviceJourneysForRoute(routeId).map(item=>[item.originStationId,{stationId:item.originStationId,names:item.originNames}])).values()]}
export function journeyDestinationsForRoute(routeId,originStationId){return[...new Map(serviceJourneysForRoute(routeId).filter(item=>item.originStationId===originStationId).map(item=>[item.destinationStationId,{stationId:item.destinationStationId,names:item.destinationNames}])).values()]}
export function journeyTrainTypesForRoute(routeId,originStationId,destinationStationId){return[...new Map(serviceJourneysForRoute(routeId).filter(item=>item.originStationId===originStationId&&item.destinationStationId===destinationStationId).map(item=>[item.trainTypeId,trainTypeFor(item.trainTypeId)])).values()].filter(Boolean)}

function contextOf(route){return{id:route.id,operatorId:route.operatorId,line:route.line,operator:route.operator,operatorAsset:route.operatorAsset,symbolAsset:route.symbolAsset,code:route.code,lineColor:route.lineColor,lineTheme:route.lineTheme}}
const isServiceColor=value=>/^#[0-9a-f]{6}$/i.test(value||'');
function withServiceColor(route,color){
  if(!isServiceColor(color))return route;
  if(route.countryId==='jp')return {...route,serviceColor:color.toUpperCase()};
  const value=color.toUpperCase(),lineTheme=route.lineTheme?{...route.lineTheme,color:value}:route.lineTheme;
  const segments=Array.isArray(route.segments)?route.segments.map(segment=>({...segment,lineColor:value,lineTheme:segment.lineTheme?{...segment.lineTheme,color:value}:segment.lineTheme})):route.segments;
  const stations=Array.isArray(route.stations)?route.stations.map(station=>station.segment?{...station,segment:{...station.segment,lineColor:value,lineTheme:station.segment.lineTheme?{...station.segment.lineTheme,color:value}:station.segment.lineTheme}}:station):route.stations;
  return{...route,lineColor:value,lineTheme,segments,stations};
}

function prepareThroughPart(route,config={}){
  // Full-length surveyed replacements apply equally to catalog and fixed
  // journeys. Keep the original station labels, IDs and service metadata.
  const track=route.countryId==='jp'?globalThis.TRT_JP_TRACKS?.[route.id.slice(5)]:null;
  const aligned=track?.sourceRouteId===route.id&&track.stations.length===route.stations.length&&
    track.stations.every((s,i)=>s.id===route.stations[i].id);
  let geometry=copyGeometry(aligned?track.geometry:route.geometry),stations=(route.stations||[]).map((station,i)=>{
    if(!aligned)return {...station};
    const {geometryIndex,latitude,longitude}=track.stations[i];
    return {...station,geometryIndex,latitude,longitude};
  });
  if(config.direction==='reverse'){
    geometry=geometry.slice().reverse();
    stations=stations.slice().reverse().map(station=>({...station,geometryIndex:Math.max(0,geometry.length-1-(station.geometryIndex??0))}))
  }
  let start=config.startStationId?stations.findIndex(station=>stationKey(station)===String(config.startStationId)):config.startStationJa?stations.findIndex(station=>station.ja===config.startStationJa):0;
  const end=config.endStationId?stations.findIndex(station=>stationKey(station)===String(config.endStationId)):config.endStationJa?stations.findIndex(station=>station.ja===config.endStationJa):stations.length-1;
  if(config.trimRepeatedOrigin&&start>=0){
    while(start<end&&stationKey(stations[start+1])===stationKey(stations[start]))start++;
  }
  if(start<0||end<start)throw new Error(`Invalid service range ${route.id}: ${config.startStationId||config.startStationJa||'*'} -> ${config.endStationId||config.endStationJa||'*'}`);
  const selected=stations.slice(start,end+1),firstGeometry=selected[0]?.geometryIndex??0,lastGeometry=selected.at(-1)?.geometryIndex??geometry.length-1;
  return{...route,geometry:geometry.slice(firstGeometry,lastGeometry+1),stations:selected.map(station=>({...station,geometryIndex:(station.geometryIndex??firstGeometry)-firstGeometry}))}
}

export function buildThroughServiceRoute(spec,getRoute,directionId='forward'){
  if(!spec)throw new Error('Missing through-service definition');
  const directional=spec.directionVariants?.[directionId],configs=directional||spec.routeSegments||routeIds(spec).map(routeId=>({routeId})),parts=configs.map(config=>{
    const source=getRoute(config.routeId);if(!source)throw new Error(`Missing through-service route: ${config.routeId}`);return prepareThroughPart(source,config)
  });
  const stations=[],geometry=[],contexts=[];
  for(const part of parts){
    if(part.stations.length<2||part.geometry.length<2)throw new Error(`${spec.id}: incomplete part ${part.id}`);
    if(stations.length){
      if(!sameBoundaryStation(spec,stations.at(-1),part.stations[0]))throw new Error(`${spec.id}: disconnected station boundary at ${part.id}`);
      const previous=geometry.at(-1),next=part.geometry[0];
      // Verified representations of the same interchange can differ slightly by
      // platform/track. Snap the shared endpoint; never draw a synthetic connector.
      const gapKm=pointDistanceKm(previous,next),tolerance=Number(spec.boundarySnapToleranceKm??0.25);
      if(gapKm>tolerance)throw new Error(`${spec.id}: geometry boundary gap at ${part.id} (${gapKm.toFixed(3)} km)`);
      if(gapKm>1e-7)part.geometry[0]=[...previous];
    }
    let offset=geometry.length;if(geometry.length&&part.geometry?.length&&Math.hypot(geometry.at(-1)[0]-part.geometry[0][0],geometry.at(-1)[1]-part.geometry[0][1])<.002){offset--;geometry.push(...copyGeometry(part.geometry).slice(1))}else geometry.push(...copyGeometry(part.geometry));
    const context=contextOf(part),start=Math.max(0,stations.length-1);
    // This segment uses real parallel railway curvature. Render its Joban
    // service identity without claiming exact track identity.
    const segmentIdentity=spec.segmentIdentityOverrides?.[part.id];
    if(segmentIdentity){
      context.line={...context.line,...(segmentIdentity.line||{})};
      if(segmentIdentity.code)context.code=segmentIdentity.code;
      if(segmentIdentity.lineColor)context.lineColor=segmentIdentity.lineColor;
    }
    for(let index=0;index<part.stations.length;index++){
      const station=part.stations[index],sameBoundary=index===0&&stations.length&&sameBoundaryStation(spec,stations.at(-1),station);if(sameBoundary){
        if(spec.boundaryCanonicalStationJa&&station.ja===spec.boundaryCanonicalStationJa){
          const previous=stations.at(-1);stations[stations.length-1]={...station,geometryIndex:previous.geometryIndex,segment:context};
        }
        continue;
      }
      stations.push({...station,geometryIndex:(station.geometryIndex??0)+offset,segment:context})
    }
    contexts.push({...context,fromStation:start,toStation:stations.length-1})
  }
  if(stations.length<2||geometry.length<2)throw new Error(`${spec.id}: incomplete through-service route`);
  const color=isServiceColor(spec.color)?spec.color.toUpperCase():'';
  const japan=parts[0].countryId==='jp';
  if(color&&!japan){
    for(const context of contexts){context.lineColor=color;if(context.lineTheme)context.lineTheme={...context.lineTheme,color};}
    for(const station of stations)if(station.segment){station.segment={...station.segment,lineColor:color,lineTheme:station.segment.lineTheme?{...station.segment.lineTheme,color}:station.segment.lineTheme};}
  }
  return{...parts[0],...(color&&japan?{serviceColor:color}:color?{lineColor:color,lineTheme:parts[0].lineTheme?{...parts[0].lineTheme,color}:parts[0].lineTheme}:{}),id:`through-${spec.id}`,dataKind:'throughService',selectedDirectionId:directionId,line:{ja:spec.nameJa,ko:spec.nameKo,en:spec.nameEn},stations,geometry,segments:contexts,throughService:spec,loop:false,coverage:'verified-through-service'}
}

const koreanFamilyServices={
 'kr-passenger-metro-1':[
  // 2026 refresh: preserve track-verified line patterns and include 2026 Korail timetable-derived A-express terminal variations.
  // Seoul Station SURFACE terminal express and Soyosan–Incheon express remain held for source/track validation.
  {id:'kr-line1-soyosan-incheon-local',names:{ko:'소요산 ↔ 인천 (일반)',ja:'소요산 ↔ 인천 (일반)',en:'Soyosan - Incheon Local'},directions:{
    forward:[{routeId:'kr-metro-1-main',directionId:'forward',startStationJa:'소요산'},{routeId:'kr-metro-1-gyeongin',directionId:'forward'}],
    reverse:[{routeId:'kr-metro-1-gyeongin',directionId:'reverse'},{routeId:'kr-metro-1-main',directionId:'reverse',endStationJa:'소요산'}]}},
  {id:'kr-line1-gwangundae-sinchang-local',names:{ko:'광운대 ↔ 신창 (일반)',ja:'광운대 ↔ 신창 (일반)',en:'Gwangundae - Sinchang Local'},directions:{
    forward:[{routeId:'kr-metro-1-main',directionId:'forward',startStationJa:'광운대'},{routeId:'kr-metro-1-gyeongbu',directionId:'forward'}],
    reverse:[{routeId:'kr-metro-1-gyeongbu',directionId:'reverse'},{routeId:'kr-metro-1-main',directionId:'reverse',endStationJa:'광운대'}]}},
  {id:'kr-line1-gwangundae-seodongtan-local',names:{ko:'광운대 ↔ 서동탄 (일반)',ja:'광운대 ↔ 서동탄 (일반)',en:'Gwangundae - Seodongtan Local'},directions:{
    forward:[{routeId:'kr-metro-1-main',directionId:'forward',startStationJa:'광운대'},{routeId:'kr-metro-1-gyeongbu',directionId:'forward',endStationJa:'병점'},{routeId:'kr-metro-1-seodongtan',directionId:'forward'}],
    reverse:[{routeId:'kr-metro-1-seodongtan',directionId:'reverse'},{routeId:'kr-metro-1-gyeongbu',directionId:'reverse',startStationJa:'병점'},{routeId:'kr-metro-1-main',directionId:'reverse',endStationJa:'광운대'}]}},
  {id:'kr-line1-yeongdeungpo-gwangmyeong-shuttle',names:{ko:'영등포 ↔ 광명 (셔틀)',ja:'영등포 ↔ 광명 (셔틀)',en:'Yeongdeungpo - Gwangmyeong Shuttle'},directions:{
    forward:[{routeId:'kr-metro-1-main',directionId:'forward',startStationJa:'영등포'},{routeId:'kr-metro-1-gyeongbu',directionId:'forward',endStationJa:'금천구청'},{routeId:'kr-metro-1-gwangmyeong',directionId:'forward'}],
    reverse:[{routeId:'kr-metro-1-gwangmyeong',directionId:'reverse'},{routeId:'kr-metro-1-gyeongbu',directionId:'reverse',startStationJa:'금천구청'},{routeId:'kr-metro-1-main',directionId:'reverse',endStationJa:'영등포'}]}},
  {id:'kr-line1-yongsan-dongincheon-express',names:{ko:'용산 ↔ 동인천 (급행)',ja:'용산 ↔ 동인천 (급행)',en:'Yongsan - Dongincheon Express'},stopStationNames:['용산','노량진','대방','신길','영등포','신도림','구로','개봉','역곡','부천','송내','부평','동암','주안','제물포','동인천'],directions:{
    forward:[{routeId:'kr-metro-1-main',directionId:'forward',startStationJa:'용산'},{routeId:'kr-metro-1-gyeongin',directionId:'forward',endStationJa:'동인천'}],
    reverse:[{routeId:'kr-metro-1-gyeongin',directionId:'reverse',startStationJa:'동인천'},{routeId:'kr-metro-1-main',directionId:'reverse',endStationJa:'용산'}]}},
  // 2026 Korail timetable-derived: Cheongnyangni–Cheonan A-express also operates independently of Sinchang services.
  {id:'kr-line1-cheongnyangni-cheonan-express',names:{ko:'청량리 ↔ 천안 (급행)',ja:'청량리 ↔ 천안 (급행)',en:'Cheongnyangni - Cheonan A Express'},
   stopStationNames:['청량리','제기동','신설동','동묘앞','동대문','종로5가','종로3가','종각','시청','서울역','남영','용산','노량진','대방','신길','영등포','신도림','구로','가산디지털단지','안양','금정','성균관대','수원','병점','오산','서정리','평택','성환','두정','천안'],
   directions:{
    forward:[{routeId:'kr-metro-1-main',directionId:'forward',startStationJa:'청량리'},{routeId:'kr-metro-1-gyeongbu',directionId:'forward',endStationJa:'천안'}],
    reverse:[{routeId:'kr-metro-1-gyeongbu',directionId:'reverse',startStationJa:'천안'},{routeId:'kr-metro-1-main',directionId:'reverse',endStationJa:'청량리'}]}},
  {id:'kr-line1-cheongnyangni-sinchang-express',names:{ko:'청량리 ↔ 신창 (급행)',ja:'청량리 ↔ 신창 (급행)',en:'Cheongnyangni - Sinchang Express'},stopStationNames:['청량리','제기동','신설동','동묘앞','동대문','종로5가','종로3가','종각','시청','서울역','남영','용산','노량진','대방','신길','영등포','신도림','구로','가산디지털단지','안양','금정','성균관대','수원','병점','오산','서정리','평택','성환','두정','천안','봉명','쌍용','아산','탕정','배방','온양온천','신창'],directions:{
    forward:[{routeId:'kr-metro-1-main',directionId:'forward',startStationJa:'청량리'},{routeId:'kr-metro-1-gyeongbu',directionId:'forward'}],
    reverse:[{routeId:'kr-metro-1-gyeongbu',directionId:'reverse'},{routeId:'kr-metro-1-main',directionId:'reverse',endStationJa:'청량리'}]}}
 ],

  'kr-passenger-metro-5':[
    {
      id:'kr-seoul-line-5-hanam-service',
      names:{ko:'방화 ↔ 하남검단산',ja:'傍花 ↔ 河南黔丹山',en:'Banghwa ↔ Hanam Geomdansan'},
      directions:{
        forward:[{routeId:'kr-metro-5',directionId:'forward'},{routeId:'kr-metro-5-section-3',directionId:'forward'}],
        reverse:[{routeId:'kr-metro-5-section-3',directionId:'reverse'},{routeId:'kr-metro-5',directionId:'reverse'}]
      }
    },
    {
      id:'kr-seoul-line-5-macheon-service',
      names:{ko:'방화 ↔ 마천',ja:'傍花 ↔ 馬川',en:'Banghwa ↔ Macheon'},
      directions:{
        forward:[{routeId:'kr-metro-5',directionId:'forward',endStationJa:'강동'},{routeId:'kr-metro-5-section-2',directionId:'forward'}],
        reverse:[{routeId:'kr-metro-5-section-2',directionId:'reverse'},{routeId:'kr-metro-5',directionId:'reverse',startStationJa:'강동',endStationJa:'방화'}]
      }
    }
  ]
};

function directionalKoreanRoute(route,directionId){
  const direction=(route?.directions||[]).find(item=>item.id===directionId);
  if(!direction)throw new Error(`${route?.id||'route'}: missing ${directionId} direction`);
  if(direction.geometryStatus!=='ready'||direction.geometry?.length<2||direction.stops?.length<2)throw new Error(`${route.id}/${directionId}: verified directional geometry is unavailable`);
  return{...route,id:`${route.id}@${directionId}`,stations:direction.stops.map(station=>({...station})),geometry:copyGeometry(direction.geometry),directedSegments:(direction.directedSegments||[]).map(segment=>({...segment,geometry:copyGeometry(segment.geometry)})),geometryReady:true,geometryStatus:'ready',selectedDirectionId:directionId};
}

export function koreanFamilyServiceChoices(passengerLineId){
  const definitions=koreanFamilyServices[String(passengerLineId)]||[],choices=[];
  for(const definition of definitions)for(const direction of ['forward','reverse']){
    const parts=definition.directions[direction];if(!parts?.length)continue;
    choices.push({kind:'koreanFamilyService',id:`korean-family:${definition.id}:${direction}`,patternId:definition.id,patternName:definition.names,direction,originId:`${definition.id}:${direction}:origin`,destinationId:`${definition.id}:${direction}:destination`,originNames:{ko:direction==='forward'?definition.names.ko.split(' ↔ ')[0]:definition.names.ko.split(' ↔ ')[1].replace(/\s+\([^)]*\)$/,'')},destinationNames:{ko:direction==='forward'?definition.names.ko.split(' ↔ ')[1].replace(/\s+\([^)]*\)$/,''):definition.names.ko.split(' ↔ ')[0]}})
  }
  return choices;
}

export function resolveKoreanFamilyService(choice,getRoute){
  const definition=Object.values(koreanFamilyServices).flat().find(item=>item.id===choice?.patternId);
  const configs=definition?.directions?.[choice?.direction||'forward'];
  if(!definition||!configs?.length)throw new Error('대한민국 운행계통 정의를 찾을 수 없습니다.');
  const directionalRoutes=new Map,routeSegments=configs.map(config=>{
    const source=getRoute(config.routeId);if(!source)throw new Error(`${config.routeId}: 물리 노선 데이터를 찾을 수 없습니다.`);
    const directional=directionalKoreanRoute(source,config.directionId),routeId=directional.id;directionalRoutes.set(routeId,directional);
    return{routeId,startStationJa:config.startStationJa,endStationJa:config.endStationJa};
  });
  const spec={id:`${definition.id}-${choice.direction||'forward'}`,nameJa:definition.names.ko,nameKo:definition.names.ko,nameEn:definition.names.en,routeSegments,boundarySnapToleranceKm:.25};
  const route=buildThroughServiceRoute(spec,id=>directionalRoutes.get(id));
  if(definition.stopStationNames?.length){
    const wanted=new Set(definition.stopStationNames);
    route.stations=route.stations.filter(station=>wanted.has(station.ko));
    if(route.stations.length<2)throw new Error('급행 정차역 데이터가 부족합니다.');
  }
  // Make playable segment geometry for ALL Korean through-service choices, not
  // just expresses. A service crossing two physical lines must not retain the
  // first physical line's directedSegments or fall back to a straight line.
  route.directedSegments=route.stations.slice(0,-1).map((from,i)=>{
    const to=route.stations[i+1],a=from.geometryIndex,b=to.geometryIndex;
    if(!Number.isInteger(a)||!Number.isInteger(b)||b<=a||b>=route.geometry.length)
      throw new Error('1호선 운행계통 선형 누락: '+from.ko+' → '+to.ko);
    const points=copyGeometry(route.geometry.slice(a,b+1));
    if(points.length<2)throw new Error('1호선 역간 실제 선로가 없습니다: '+from.ko+' → '+to.ko);
    return {fromStationId:from.id,toStationId:to.id,geometry:points,source:'verified physical rail geometry (OSM segments)',geometryStatus:'ready',verified:true};
  });
  const service={id:definition.id,nameJa:definition.names.ko,nameKo:definition.names.ko,nameEn:definition.names.en,stops:route.stations.map(station=>station.id)};
  return{route:{...route,id:`korean-family-${definition.id}-${choice.direction||'forward'}`,countryId:'kr',line:{...(route.line||{}),ko:choice.patternId?.startsWith('kr-line1-')?'수도권 전철 1호선':'수도권 전철 5호선',ja:choice.patternId?.startsWith('kr-line1-')?'수도권 전철 1호선':'수도권 전철 5호선',en:choice.patternId?.startsWith('kr-line1-')?'Seoul Metropolitan Subway Line 1':'Seoul Metropolitan Subway Line 5'},passengerLineName:choice.patternId?.startsWith('kr-line1-')?'수도권 전철 1호선':'수도권 전철 5호선',geometryReady:true,geometryStatus:'ready',services:[service]},service,direction:'forward',travelDirectionId:choice.direction||'forward',pattern:{id:definition.id,names:definition.names},trainType:null,destinationStationId:route.stations.at(-1)?.id||null,trainTypeContexts:[]};
}

export function buildBranchRoute(branch,source,contextRoute=source){
  if(!branch||!source||!contextRoute)throw new Error('Missing branch or parent route');
  const sourceMap=new Map((source.stations||[]).map(station=>[stationKey(station),station])),stations=branch.stationSequence.map(id=>sourceMap.get(String(id)));
  if(stations.some(station=>!station))throw new Error(`${branch.id}: branch station is missing from ${source.id}`);
  // Prefer a verified branch overlay when one is supplied. Otherwise reuse the
  // canonical physical branch's original track vertices (never draw a straight connector).
  const physicalReady=source.geometryReady===true
    && Array.isArray(source.geometry)&&source.geometry.length>=2
    && Array.isArray(source.directedSegments)
    && source.directedSegments.length===branch.stationSequence.length-1
    && source.directedSegments.every((segment,index)=>
      String(segment.fromStationId)===String(branch.stationSequence[index])
      && String(segment.toStationId)===String(branch.stationSequence[index+1])
      && Array.isArray(segment.geometry)&&segment.geometry.length>=2);
  const geometryData=branch.geometryData?.geometry?.length
    ? branch.geometryData
    : physicalReady?{geometry:source.geometry,directedSegments:source.directedSegments,geometryStatus:'ready'}:null;
  if(!geometryData?.geometry?.length||geometryData.geometryStatus!=='ready')
    throw new Error(`${branch.id}: verified branch geometry is unavailable`);
  const geometry=[],directedSegments=[],resolvedStations=[];
  for(let index=0;index<geometryData.directedSegments.length;index++){
    const part=copyGeometry(geometryData.directedSegments[index].geometry);if(geometry.length&&part.length&&geometry.at(-1)[0]===part[0][0]&&geometry.at(-1)[1]===part[0][1])part.shift();
    const from=stations[index],to=stations[index+1],fromCode=branch.stationCodes?.[stationKey(from)]||from.officialCode||'';resolvedStations[index]={...from,officialCode:fromCode,stationCode:fromCode,hasOfficialStationCode:!!fromCode,geometryIndex:Math.max(0,geometry.length-1),segment:contextOf(contextRoute)};geometry.push(...part);
    directedSegments.push({fromStationId:stationKey(from),toStationId:stationKey(to),geometry:copyGeometry(geometryData.directedSegments[index].geometry),source:geometryData.directedSegments[index].source,endpointMismatch:false})
  }
  const terminal=stations.at(-1),terminalCode=branch.stationCodes?.[stationKey(terminal)]||terminal.officialCode||'';resolvedStations[stations.length-1]={...terminal,officialCode:terminalCode,stationCode:terminalCode,hasOfficialStationCode:!!terminalCode,geometryIndex:Math.max(0,geometry.length-1),segment:contextOf(contextRoute)};
  return{...contextRoute,id:contextRoute.id,dataKind:'branch',physicalBranchRouteId:source.id,parentLineId:branch.parentLineId,branch,line:contextRoute.line,stations:resolvedStations,geometry,directedSegments,geometryReady:true,loop:false,coverage:'verified-osm-branch'}
}

function combineRouteParts(parts,identity){
  const stations=[],geometry=[],segments=[];
  for(const part of parts){
    if(!part?.stations?.length||!part?.geometry?.length)throw new Error(`${identity.id}: incomplete branch part`);
    if(stations.length&&!sameStation(stations.at(-1),part.stations[0]))throw new Error(`${identity.id}: disconnected branch junction`);
    if(geometry.length){
      const gapKm=pointDistanceKm(geometry.at(-1),part.geometry[0]);
      if(gapKm>.25)throw new Error(`${identity.id}: branch geometry gap (${gapKm.toFixed(3)} km)`);
    }
    const sharedBoundary=stations.length>0;
    let offset=geometry.length;
    const partGeometry=copyGeometry(part.geometry);
    if(sharedBoundary&&Math.hypot(geometry.at(-1)[0]-partGeometry[0][0],geometry.at(-1)[1]-partGeometry[0][1])<.002){
      offset--;partGeometry[0]=[...geometry.at(-1)];geometry.push(...partGeometry.slice(1));
    }else geometry.push(...partGeometry);
    const context=contextOf(part),segmentStart=Math.max(0,stations.length-1);
    for(let index=0;index<part.stations.length;index++){
      const station=part.stations[index];
      if(index===0&&sharedBoundary){
        // The branch's station-number context wins at a shared junction only
        // when it is the target; the caller orders the parts in travel order.
        stations[stations.length-1]={...station,geometryIndex:stations.at(-1).geometryIndex,segment:context};
        continue;
      }
      stations.push({...station,geometryIndex:(station.geometryIndex??0)+offset,segment:context});
    }
    segments.push({...context,fromStation:segmentStart,toStation:stations.length-1});
  }
  return{...parts[0],...identity,stations,geometry,segments,geometryReady:true,loop:false};
}

function buildBranchServiceRoute(pattern,baseRoute,getRoute){
  const branch=branchFor(pattern.branchId),branchSource=getRoute(branch?.legacyRouteId||branch?.routeId);
  if(!branchSource)throw new Error(`${pattern.id}: legacy branch geometry source is unavailable`);
  const branchRoute=buildBranchRoute(branch,branchSource,baseRoute),direction=pattern.directionId||'forward',junction=branch.junctionStationId;
  const branchPart=direction==='reverse'
    ?prepareThroughPart(branchRoute,{direction:'reverse',startStationId:pattern.originStationId,endStationId:junction})
    :prepareThroughPart(branchRoute,{direction:'forward',startStationId:junction,endStationId:pattern.destinationStationId});
  const needsMain=direction==='reverse'?pattern.destinationStationId!==junction:pattern.originStationId!==junction;
  const mainPart=!needsMain?null:direction==='reverse'
    ?prepareThroughPart(baseRoute,{direction:'reverse',startStationId:junction,endStationId:pattern.destinationStationId})
    :prepareThroughPart(baseRoute,{direction:'forward',startStationId:pattern.originStationId,endStationId:junction});
  const route=combineRouteParts(direction==='reverse'?[branchPart,...(mainPart?[mainPart]:[])]:[...(mainPart?[mainPart]:[]),branchPart],{
    id:`branch-service-${branch.id}`,
    dataKind:'branchServiceJourney',
    parentLineId:baseRoute.id,
    branch,
    line:baseRoute.line,
    operator:baseRoute.operator,
    operatorId:baseRoute.operatorId
  });
  const expected=(pattern.stationSequence||[]).map(String),actual=route.stations.map(stationKey);
  if(expected.length&&JSON.stringify(expected)!==JSON.stringify(actual))throw new Error(`${pattern.id}: resolved branch station sequence does not match the canonical pattern`);
  return route;
}

export function resolveServiceSelection({baseRoute,servicePatternId,directionId='forward',legacyServiceId='local',getRoute}){
  const pattern=servicePatternFor(servicePatternId);
  if(!pattern){const service=baseRoute.services?.find(item=>item.id===legacyServiceId)||baseRoute.services?.[0],route=withServiceColor(baseRoute,service?.color);return{route,service,direction:directionId,pattern:null,trainType:null,destinationStationId:null}}
  if(pattern.baseRouteId!==baseRoute.id)throw new Error(`${pattern.id}: pattern does not belong to ${baseRoute.id}`);
  if(pattern.status&&pattern.status!=='active')throw new Error(`${pattern.id}: ${pattern.status}`);
  let route=baseRoute,throughSpec=null;
  if(pattern.throughServiceId){throughSpec=(globalThis.TRT_RAIL_SYSTEM?.throughServices||[]).find(item=>item.id===pattern.throughServiceId);route=buildThroughServiceRoute(throughSpec,getRoute,pattern.directionId||directionId)}
  else if(pattern.branchId)route=buildBranchServiceRoute(pattern,baseRoute,getRoute);
  else route=prepareThroughPart(route,{direction:pattern.directionId||directionId,startStationId:pattern.originStationId,endStationId:pattern.destinationStationId,trimRepeatedOrigin:pattern.trimRepeatedOrigin===true});
  const routeIdsSet=new Set(route.stations.map(stationKey)),stops=(pattern.stopStationIds?.length?pattern.stopStationIds:route.stations.map(stationKey)).map(String);
  for(const id of stops)if(!routeIdsSet.has(id))throw new Error(`${pattern.id}: stop ${id} is outside the resolved route`);
  if(pattern.requireExactCalls&&JSON.stringify(stops)!==JSON.stringify(route.stations.map(stationKey)))throw new Error(`${pattern.id}: exact timetable calls do not match the clipped track`);
  const trainType=trainTypeFor(pattern.trainTypeId),branch=pattern.branchId?branchFor(pattern.branchId):null;
  const color=[pattern.color,branch?.color,trainType?.color,route.lineColor].find(isServiceColor)||'';
  route=withServiceColor(route,color);
  const names=throughSpec?{ja:throughSpec.nameJa,ko:throughSpec.nameKo,en:throughSpec.nameEn}:pattern.names;
  const service={id:pattern.id,nameJa:names.ja||pattern.names.ja,nameKo:names.ko||pattern.names.ko,nameEn:names.en||pattern.names.en,stops,trainTypeId:pattern.trainTypeId,destinationStationId:pattern.destinationStationId,throughServiceId:pattern.throughServiceId||null,...(color?{color:color.toUpperCase()}:{})};
  // A directional through route is already assembled in travel order. Passing
  // "reverse" to the game would reverse it a second time.
  const resolvedDirection='forward';
  return{route:{...route,services:[service]},service,direction:resolvedDirection,travelDirectionId:pattern.directionId||directionId,pattern,trainType,destinationStationId:pattern.destinationStationId}
}

export function resolveServiceJourney({baseRoute,journeyId,originStationId,destinationStationId,trainTypeId,getRoute}){
  const journeys=serviceJourneysForRoute(baseRoute.id),journey=journeys.find(item=>item.id===journeyId)||journeys.find(item=>item.originStationId===originStationId&&item.destinationStationId===destinationStationId&&item.trainTypeId===trainTypeId);
  if(!journey)throw new Error('실제로 운행하는 출발지·종착지·열차종별 조합이 아닙니다.');
  const resolved=resolveServiceSelection({baseRoute,servicePatternId:journey.servicePatternId,directionId:journey.directionId,getRoute});
  const segmentTypeMap=new Map((resolved.pattern.segmentTrainTypeContexts||[]).map(item=>[item.routeId,item.trainTypeId]));
  const trainTypeContexts=(resolved.route.segments||[{id:resolved.route.id,fromStation:0,toStation:resolved.route.stations.length-1}]).map(segment=>({
    routeId:segment.id,fromStation:segment.fromStation??0,toStation:segment.toStation??resolved.route.stations.length-1,trainTypeId:segmentTypeMap.get(segment.id)||journey.trainTypeId,
    trainType:trainTypeFor(segmentTypeMap.get(segment.id)||journey.trainTypeId)
  }));
  const raw=globalThis.TRT_EDITOR_OVERRIDES?.services?.['journey:'+journey.id],
    edit=typeof raw==='string'?{ko:raw}:raw&&typeof raw==='object'?raw:{};
  const name=typeof edit.ko==='string'&&edit.ko.trim()?edit.ko.trim():'';
  const color=isServiceColor(edit.color)?edit.color.toUpperCase():'';
  const service={...resolved.service,...(name?{nameKo:name}:{}),...(color?{color}:{})};
  const pattern=resolved.pattern&&name?{...resolved.pattern,names:{...(resolved.pattern.names||{}),ko:name}}:resolved.pattern;
  const themed=color?withServiceColor({...resolved.route,services:[service]},color):{...resolved.route,services:[service]};
  const route={...themed,serviceJourney:{...journey},trainTypeContexts};
  return{...resolved,route,service,pattern,journey:{...journey,...(name?{names:{...(journey.names||{}),ko:name}}:{}),...(color?{color}:{})},journeyId:journey.id,trainTypeContexts};
}
