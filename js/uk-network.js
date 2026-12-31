// UK physical lines, operating patterns and shared railway geometry are distinct.
export const UK_CATEGORIES=[['all','전체'],['uk-underground','런던 지하철'],['uk-overground','런던 오버그라운드'],['uk-elizabeth','엘리자베스선'],['uk-dlr','DLR'],['rail','내셔널 레일'],['high_speed_rail','고속철도'],['international','국제철도'],['subway','지역 지하철'],['light_rail','메트로·경전철'],['tram','트램'],['custom','커스텀']];
export function ukCategory(route){return route.operatorId==='uk-london-underground'?'uk-underground':route.operatorId==='uk-first-rail-london'?'uk-overground':route.id==='uk-elizabeth'?'uk-elizabeth':route.id==='uk-dlr'?'uk-dlr':route.category}
// Region membership is based on actual stops from released operating patterns.
// Source: Eurostat GISCO NUTS 1 2021 (UK), corresponding to current ONS ITL1 geography.
// Boundary audit and reproducible regeneration: tools/build-uk-region-membership.py.
const UK_STOP_REGIONS=Object.freeze({
 "uk-avanti-liverpool":["UKD","UKG","UKI","UKJ"],
 "uk-avanti-manchester":["UKD","UKG","UKI","UKJ"],
 "uk-avanti-west-coast-birmingham":["UKD","UKG","UKI","UKM"],
 "uk-avanti-west-coast-trent":["UKD","UKI","UKM"],
 "uk-bakerloo":["UKI"],
 "uk-blackpool-tramway":["UKD"],
 "uk-c2c-london-tilbury-southend":["UKH","UKI"],
 "uk-caledonian-lowland":["UKD","UKH","UKI","UKM"],
 "uk-central":["UKH","UKI"],
 "uk-chiltern-aylesbury":["UKH","UKI","UKJ"],
 "uk-chiltern-main":["UKG","UKI","UKJ"],
 "uk-chiltern-oxford":["UKI","UKJ"],
 "uk-chiltern-stratford":["UKG"],
 "uk-circle":["UKI"],
 "uk-crosscountry-manchester-bournemouth":["UKD","UKG","UKJ","UKK"],
 "uk-crosscountry-nottingham-cardiff":["UKF","UKG","UKK","UKL"],
 "uk-crosscountry-stansted":["UKF","UKG","UKH"],
 "uk-district":["UKI"],
 "uk-dlr":["UKI"],
 "uk-edinburgh-trams":["UKM"],
 "uk-elizabeth":["UKH","UKI","UKJ"],
 "uk-emr-derwent-valley":["UKF"],
 "uk-emr-lincolnshire":["UKE","UKF"],
 "uk-emr-liverpool-norwich":["UKD","UKE","UKF","UKH"],
 "uk-emr-midland-main":["UKE","UKF","UKH","UKI"],
 "uk-emr-skegness":["UKF"],
 "uk-eurostar-london-amsterdam":["UKI","international"],
 "uk-eurostar-london-brussels":["UKI","international"],
 "uk-eurostar-london-paris":["UKI","international"],
 "uk-glasgow-subway":["UKM"],
 "uk-grand-central-north-east":["UKC","UKE","UKI"],
 "uk-great-northern-cambridge":["UKH","UKI"],
 "uk-great-northern-fen":["UKH","UKI"],
 "uk-great-northern-peterborough":["UKH","UKI"],
 "uk-greater-anglia-breckland":["UKH"],
 "uk-greater-anglia-east-suffolk":["UKH"],
 "uk-greater-anglia-great-eastern":["UKH","UKI"],
 "uk-greater-anglia-hertford":["UKH","UKI"],
 "uk-greater-anglia-stansted":["UKH","UKI"],
 "uk-greater-anglia-west-anglia":["UKH","UKI"],
 "uk-gwr-atlantic-coast":["UKK"],
 "uk-gwr-avocet-riviera":["UKK"],
 "uk-gwr-cotswold":["UKG","UKI","UKJ","UKK"],
 "uk-gwr-dartmoor":["UKK"],
 "uk-gwr-didcot":["UKI","UKJ"],
 "uk-gwr-great-western-intercity":["UKI","UKJ","UKK","UKL"],
 "uk-gwr-henley":["UKJ"],
 "uk-gwr-maidenhead-marlow":["UKJ"],
 "uk-gwr-north-downs":["UKJ"],
 "uk-gwr-reading-basingstoke":["UKJ"],
 "uk-gwr-reading-taunton":["UKI","UKJ","UKK"],
 "uk-gwr-severn-beach":["UKK"],
 "uk-gwr-slough-windsor":["UKJ"],
 "uk-gwr-st-ives":["UKK"],
 "uk-gwr-tarka":["UKK"],
 "uk-gwr-west-ealing-greenford":["UKI"],
 "uk-hammersmith-city":["UKI"],
 "uk-heathrow-express":["UKI"],
 "uk-jubilee":["UKI"],
 "uk-liberty":["UKI"],
 "uk-lioness":["UKH","UKI"],
 "uk-lner-east-coast":["UKC","UKE","UKF","UKH","UKI","UKM"],
 "uk-lnwr-abbey":["UKH"],
 "uk-lnwr-liverpool-birmingham":["UKD","UKG"],
 "uk-lnwr-marston-vale":["UKH","UKJ"],
 "uk-lnwr-northampton-birmingham":["UKF","UKG","UKH","UKI","UKJ"],
 "uk-lnwr-west-coast":["UKH","UKI","UKJ"],
 "uk-lumo-east-coast":["UKC","UKH","UKI","UKM"],
 "uk-lumo-stirling":["UKD","UKG","UKI","UKJ","UKM"],
 "uk-merseyrail-northern":["UKD"],
 "uk-merseyrail-wirral":["UKD"],
 "uk-metrolink":["UKD"],
 "uk-metropolitan":["UKH","UKI","UKJ"],
 "uk-mildmay":["UKI"],
 "uk-net-hucknall-toton":["UKF"],
 "uk-net-phoenix-clifton":["UKF"],
 "uk-northern":["UKI"],
 "uk-northern-buxton":["UKD","UKF"],
 "uk-northern-crewe-manchester":["UKD","UKG"],
 "uk-northern-cumbrian-coast":["UKD"],
 "uk-northern-esk-valley":["UKC","UKE"],
 "uk-northern-liverpool-manchester":["UKD"],
 "uk-northern-settle-carlisle":["UKD","UKE"],
 "uk-northern-sheffield-lincoln":["UKE","UKF"],
 "uk-northern-south-fylde":["UKD"],
 "uk-northern-tees-valley":["UKC"],
 "uk-northern-tyne-valley":["UKC","UKD"],
 "uk-northern-windermere":["UKD"],
 "uk-piccadilly":["UKI"],
 "uk-scotrail-aberdeen-inverness":["UKM"],
 "uk-scotrail-alloa":["UKM"],
 "uk-scotrail-argyle":["UKM"],
 "uk-scotrail-ayrshire":["UKM"],
 "uk-scotrail-borders":["UKM"],
 "uk-scotrail-carstairs":["UKM"],
 "uk-scotrail-cathcart":["UKM"],
 "uk-scotrail-cumbernauld-falkirk":["UKM"],
 "uk-scotrail-dunblane":["UKM"],
 "uk-scotrail-east-kilbride":["UKM"],
 "uk-scotrail-east-lothian":["UKM"],
 "uk-scotrail-edinburgh-aberdeen":["UKM"],
 "uk-scotrail-edinburgh-glasgow":["UKM"],
 "uk-scotrail-far-north":["UKM"],
 "uk-scotrail-fife":["UKM"],
 "uk-scotrail-glasgow-dundee-aberdeen":["UKM"],
 "uk-scotrail-glasgow-south-western":["UKD","UKM"],
 "uk-scotrail-highland-main":["UKM"],
 "uk-scotrail-inverclyde":["UKM"],
 "uk-scotrail-kyle":["UKM"],
 "uk-scotrail-lanark":["UKM"],
 "uk-scotrail-maryhill":["UKM"],
 "uk-scotrail-neilston":["UKM"],
 "uk-scotrail-newton":["UKM"],
 "uk-scotrail-north-clyde":["UKM"],
 "uk-scotrail-paisley-canal":["UKM"],
 "uk-scotrail-shotts":["UKM"],
 "uk-scotrail-west-highland":["UKM"],
 "uk-sheffield-blue":["UKE"],
 "uk-sheffield-purple":["UKE"],
 "uk-sheffield-tram-train":["UKE"],
 "uk-sheffield-yellow":["UKE"],
 "uk-southeastern-bromley-north":["UKI"],
 "uk-southeastern-chatham":["UKI","UKJ"],
 "uk-southeastern-grove-park":["UKI"],
 "uk-southeastern-hastings":["UKI","UKJ"],
 "uk-southeastern-hayes":["UKI"],
 "uk-southeastern-hs1":["UKI","UKJ"],
 "uk-southeastern-kent-main":["UKI","UKJ"],
 "uk-southeastern-medway-valley":["UKJ"],
 "uk-southern-marshlink":["UKJ"],
 "uk-southern-uckfield":["UKI","UKJ"],
 "uk-suffragette":["UKI"],
 "uk-swr-alton":["UKI","UKJ"],
 "uk-swr-ascot-aldershot":["UKJ"],
 "uk-swr-farnham-guildford":["UKJ"],
 "uk-swr-lymington":["UKJ"],
 "uk-swr-portsmouth-direct":["UKI","UKJ"],
 "uk-swr-portsmouth-eastleigh":["UKI","UKJ"],
 "uk-swr-romsey":["UKJ","UKK"],
 "uk-swr-shepperton":["UKI","UKJ"],
 "uk-swr-south-west-main":["UKI","UKJ","UKK"],
 "uk-swr-west-of-england":["UKI","UKJ","UKK"],
 "uk-tfw-borderlands":["UKD","UKL"],
 "uk-tfw-cambrian-coast":["UKL"],
 "uk-tfw-cambrian-main":["UKG","UKL"],
 "uk-tfw-cardiff-bay":["UKL"],
 "uk-tfw-conwy-valley":["UKL"],
 "uk-tfw-coryton-penarth":["UKL"],
 "uk-tfw-ebbw-valley":["UKL"],
 "uk-tfw-heart-of-wales":["UKG","UKL"],
 "uk-tfw-marches":["UKD","UKG","UKL"],
 "uk-tfw-north-wales-coast":["UKD","UKG","UKL"],
 "uk-tfw-rhondda":["UKL"],
 "uk-tfw-rhymney-vale":["UKL"],
 "uk-tfw-severn-estuary":["UKK","UKL"],
 "uk-tfw-west-wales":["UKD","UKG","UKL"],
 "uk-tfw-west-wales-pembroke":["UKL"],
 "uk-thameslink-bedford-brighton":["UKH","UKI","UKJ"],
 "uk-thameslink-cambridge-brighton":["UKH","UKI","UKJ"],
 "uk-thameslink-peterborough-horsham":["UKH","UKI","UKJ"],
 "uk-tram":["UKI"],
 "uk-transpennine-anglo-scottish":["UKD","UKM"],
 "uk-tyne-wear-green":["UKC"],
 "uk-tyne-wear-yellow":["UKC"],
 "uk-victoria":["UKI"],
 "uk-waterloo-city":["UKI"],
 "uk-weaver":["UKH","UKI"],
 "uk-west-midlands-metro":["UKG"],
 "uk-windrush":["UKI"],
 "uk-wmr-birmingham-hereford":["UKG"],
 "uk-wmr-birmingham-shrewsbury":["UKG"],
 "uk-wmr-camp-hill":["UKG"],
 "uk-wmr-chase":["UKG"],
 "uk-wmr-coventry":["UKG"],
 "uk-wmr-cross-city":["UKG"],
 "uk-wmr-snow-hill":["UKG"],
 "uk-wmr-stourbridge":["UKG"]
});
const UK_REGION_INFO=[
 ['UKI','uk-london','런던'],['UKH','uk-east','잉글랜드 동부'],['UKJ','uk-south-east','잉글랜드 남동부'],['UKK','uk-south-west','잉글랜드 남서부'],
 ['UKF','uk-east-midlands','이스트미들랜즈'],['UKG','uk-west-midlands','웨스트미들랜즈'],['UKE','uk-yorkshire-humber','요크셔·험버'],
 ['UKC','uk-north-east','잉글랜드 북동부'],['UKD','uk-north-west','잉글랜드 북서부'],['UKM','uk-scotland','스코틀랜드'],['UKL','uk-wales','웨일스'],['UKN','uk-northern-ireland','북아일랜드']
];
export const UK_REGIONS=[['all','전체 지역'],...UK_REGION_INFO.map(([,id,label])=>[id,label]),['uk-interregional','복수 지역'],['uk-international','국경 간'],['uk-unclassified','지역 미확인']];
export function ukRouteRegions(route){
 if(!route||route.countryId!=='uk'||route.category==='custom')return [];
 const source=UK_STOP_REGIONS[route.id]||UK_STOP_REGIONS[route.canonicalLineId]||UK_STOP_REGIONS[route.physicalLineId]||(Array.isArray(route.regionCodes)?route.regionCodes:[]);
 const codes=[...new Set(source)];
 const result=UK_REGION_INFO.filter(([code])=>codes.includes(code)).map(([,id])=>id);
 if(result.length>1)result.push('uk-interregional');
 if(codes.includes('international')||route.category==='international'||route.international===true)result.push('uk-international');
 return result.length?result:['uk-unclassified'];
}
export function ukRegionMatches(route,id){return id==='all'||ukRouteRegions(route).includes(id);}
export function ukRegionTabs(routes){
 const cards=(routes||[]).filter(r=>r.countryId==='uk'&&r.category!=='custom');
 const used=new Set(cards.flatMap(ukRouteRegions));
 return UK_REGIONS.filter(([id])=>id==='all'||used.has(id));
}
export function ukRegionLabel(route){
 const ids=ukRouteRegions(route).filter(id=>id!=='uk-interregional');
 return UK_REGIONS.filter(([id])=>ids.includes(id)).map(([,label])=>label).join(' · ');
}
let ukNameEdits={operators:{},lines:{},stations:{},services:{}};
let ukStationGroups=new Map(),ukUnambiguousNames=new Map();
const ukName=value=>typeof value==='string'?value.normalize('NFC').trim():'';
export function configureUKNames(edits={},stationIndex=[]){
 ukNameEdits=edits;
 ukStationGroups=new Map(stationIndex.map(station=>[station.id,station.nameGroup]));
 // An interchange may have distinct official names on different operators.
 // Only share a correction if every edited member agrees; otherwise keep line identity.
 const candidates=new Map();
 for(const [line,stations]of Object.entries(edits.stations||{})){
  if(!line.startsWith('uk-'))continue;
  for(const [id,value]of Object.entries(stations)){
   const ko=ukName(value);if(!ko)continue;
   for(const key of [id,ukStationGroups.get(id)].filter(Boolean)){
    if(!candidates.has(key))candidates.set(key,new Set());
    candidates.get(key).add(ko);
   }
  }
 }
 ukUnambiguousNames=new Map([...candidates].filter(([,names])=>names.size===1).map(([key,names])=>[key,[...names][0]]));
}
export function ukPresentation(route){
 if(route?.countryId!=='uk')return route;
 const direct=ukNameEdits.stations?.[route.id]||ukNameEdits.stations?.[route.canonicalLineId]||{};
 const update=station=>{
  const exact=ukName(direct[station.id]||direct[station.stationMasterId]||direct[station.ja]);
  const fallback=station.editorStationNameOverride?ukName(station.ko):
   ukUnambiguousNames.get(station.id)||ukUnambiguousNames.get(ukStationGroups.get(station.id))||'';
  const ko=exact||fallback||station.ko;
  return{...station,ko,names:{...(station.names||{}),ko},kana:'',
   ja:station.en||station.romaji||station.ja,romaji:station.en||station.romaji||station.ja,
   routeSpecificStationName:true,editorStationNameOverride:!!(exact||station.editorStationNameOverride),
   ...(exact&&!station.canonicalStationNames?{canonicalStationNames:{ko:station.ko,ja:station.ja,kana:station.kana||'',en:station.en||station.romaji||''}}:{})};
 };
 route.stationCatalog=(route.stationCatalog||route.stations||[]).map(update);
 const byId=new Map(route.stationCatalog.map(s=>[s.id,s]));
 route.stations=(route.stations||[]).map(s=>({...s,...(byId.get(s.id)||update(s))}));
 const operatorKo=ukName(ukNameEdits.operators?.[route.operatorId])||route.operator?.ko;
 const lineEdit=ukNameEdits.lines?.[route.id]||ukNameEdits.lines?.[route.canonicalLineId]||{};
 const lineKo=ukName(lineEdit.ko)||route.line?.ko;
 route.operator={...route.operator,ko:operatorKo,names:{...(route.operator?.names||{}),ko:operatorKo}};
 route.line={...route.line,...lineEdit,ko:lineKo,names:{...(route.line?.names||{}),ko:lineKo}};
 if(/^#[0-9a-f]{6}$/i.test(lineEdit.color||''))route.lineColor=lineEdit.color;
 route.services=(route.services||[]).map(s=>{
  const nameKo=ukName(ukNameEdits.services?.[s.id])||s.nameKo;
  return{...s,nameKo,names:{...(s.names||{}),ko:nameKo}};
 });
 return route;
}
export function ukPatternRoute(owner,pattern){
 const byId=new Map(owner.stationCatalog.map(s=>[s.id,s])),geometry=[],directedSegments=[],stations=[];
 for(let i=0;i<pattern.segmentIds.length;i++){
  const id=pattern.segmentIds[i],segment=owner.ukGeometry?.[id];if(!segment||!segment.stationPairs.includes(pattern.stationIds[i]+'::'+pattern.stationIds[i+1]))throw Error('UK_GEOMETRY_IDENTITY:'+id);
  const start=geometry.length?geometry.length-1:0,points=segment.geometry;
  if(geometry.length&&JSON.stringify(geometry.at(-1))!==JSON.stringify(points[0]))throw Error('UK_DISCONNECTED_SEGMENT:'+id);
  geometry.push(...(geometry.length?points.slice(1):points));
  const station=byId.get(pattern.stationIds[i]);if(!station)throw Error('UK_UNKNOWN_STATION');
  stations.push({...station,latitude:points[0][0],longitude:points[0][1],geometryIndex:start});
  directedSegments.push({fromStationId:pattern.stationIds[i],toStationId:pattern.stationIds[i+1],geometry:points,source:{type:'openstreetmap',relationId:pattern.sourceRelationId,verified:true}});
 }
 const last=byId.get(pattern.stationIds.at(-1));if(!last||!geometry.length)throw Error('UK_EMPTY_PATTERN');stations.push({...last,latitude:geometry.at(-1)[0],longitude:geometry.at(-1)[1],geometryIndex:geometry.length-1});
 const service={id:pattern.id,nameKo:ukNameEdits.services?.[pattern.id]||pattern.nameKo,nameJa:pattern.nameEn,nameEn:pattern.nameEn,stops:stations.map(s=>s.id)};
 return{...owner,lazy:false,loop:false,geometry,stations,directedSegments,selectedServiceId:pattern.id,services:[service],serviceJourney:{id:pattern.id},operatingPatternName:service.nameKo};
}
export function ukOperatingChoices(route){
 if(!route?.playable||!route.geometryReady||route.lazy)return[];
 ukPresentation(route);const stations=new Map(route.stationCatalog.map(s=>[s.id,s]));
 return(route.patterns||[]).map(p=>({kind:'uk',id:p.id,patternId:p.familyId||p.id,legacyServiceId:p.id,originId:p.stationIds[0],destinationId:p.stationIds.at(-1),originNames:stations.get(p.stationIds[0]),destinationNames:stations.get(p.stationIds.at(-1)),patternName:{ko:ukNameEdits.services?.[p.id]||(route.id==='uk-glasgow-subway'?p.nameKo:[stations.get(p.stationIds[0]).ko,stations.get(p.stationIds.at(-1)).ko].sort().join(' ↔ ')+(p.viaStationId?' · '+stations.get(p.viaStationId).ko+' 경유':'')+(p.showStoppingPattern?' · '+p.stationIds.length+'개 역 · '+p.stationIds.slice(1,-1).map(id=>stations.get(id).ko).sort().join('·'):'')),en:p.nameEn},direction:p.id,directionLabel:route.id==='uk-glasgow-subway'?p.nameKo:null}));
}
export function resolveUKChoice(choice,owner){
 const pattern=owner?.patterns?.find(p=>p.id===choice.id);if(!pattern||!owner.playable||!(pattern.validation?.officialSequence||pattern.validation?.reviewedRegionalSequence)||!pattern.validation?.trackContinuity)throw Error('UK_UNVERIFIED_PATTERN');
 const route=ukPatternRoute(ukPresentation(owner),pattern),service=route.services[0];
 return{route,service,direction:'forward',pattern:{id:pattern.id,names:{ko:service.nameKo,en:service.nameEn}},journey:{id:pattern.id,originStationId:route.stations[0].id,destinationStationId:route.stations.at(-1).id},destinationStationId:route.stations.at(-1).id};
}
export function ukFreeDriveRoutes(routes){return routes.filter(r=>!r.lazy&&r.countryId==='uk').flatMap(r=>(r.patterns||[]).map((p,i)=>({...ukPatternRoute(r,p),id:i?r.id+'--'+p.id:r.id,patterns:[],physicalLineId:r.id,oneWay:true})))}
