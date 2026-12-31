export const FRANCE_CATEGORIES = [
  ['all', '전체'], ['high_speed_rail', '고속철도'], ['intercity', '도시간 철도'],
  ['regional_rail', '지역철도'], ['rer', '광역급행철도'], ['commuter_rail', '교외철도'],
  ['subway', '지하철'], ['tram', '트램'], ['light_rail', '경전철'], ['funicular', '케이블 철도'],
  ['tram_train', '트램트레인'], ['international', '국제철도'], ['custom', '커스텀'],
];

// French geographic regions are separate from the rail/service categories above.
// IDs use the official INSEE COG region codes (https://www.insee.fr/fr/information/5230987).
// A route can serve several regions; the same route remains selectable under each.
export const FRANCE_REGIONS = [
  ['all', '전체 지역'],
  ['fr-11', '일드프랑스 (파리)'],
  ['fr-32', '오드프랑스 (릴·아미앵)'],
  ['fr-44', '그랑테스트 (스트라스부르·메스)'],
  ['fr-28', '노르망디 (루앙·캉)'],
  ['fr-53', '브르타뉴 (렌·브레스트)'],
  ['fr-52', '페이드라루아르 (낭트)'],
  ['fr-24', '상트르발드루아르 (오를레앙·투르)'],
  ['fr-27', '부르고뉴프랑슈콩테 (디종·브장송)'],
  ['fr-75', '누벨아키텐 (보르도·리모주)'],
  ['fr-84', '오베르뉴론알프 (리옹·그르노블)'],
  ['fr-76', '옥시타니 (툴루즈·몽펠리에)'],
  ['fr-93', '프로방스알프코트다쥐르 (마르세유·니스)'],
  ['fr-94', '코르시카'],
  ['fr-01', '과들루프'], ['fr-02', '마르티니크'], ['fr-03', '기아나'],
  ['fr-04', '레위니옹'], ['fr-06', '마요트'],
  ['fr-interregional', '복수 지역'],
  ['fr-international', '국경 간'],
  ['fr-unclassified', '지역 미분류'],
];
// 2026 service-stop audit: intersected all 1,683 distinct station coordinates from
// all 171 playable route payloads with the French government's 2026 50 m regional
// GeoJSON (https://contours-administratifs-files.data.gouv.fr/2026/geojson/regions-50m.geojson.gz).
// Four pre-existing metadata tags include a region through which trains pass but
// never stop. Remove only for the exact audited set of served stations; if a future
// release changes those stations, its reviewed source regionCodes take precedence.
const franceThroughOnlyRegions = new Map([
  // Intercités de nuit Paris Austerlitz – Toulouse Matabiau
  ["fr-intercites-night-paris-toulouse", {code:"75", stations:["fr-stop-0d8c5aeca04824f63eecaaea","fr-stop-239d09e60445622521a9d8b4","fr-stop-de0113fdb8f40ac99eb83849","fr-stop-5c70bd66bf06bdb15ab4de2c","fr-stop-340d5b33da1148649ed19823","fr-stop-d884f1a5d5e1a7868728a401","fr-stop-a2e1105d123bbe693af6594b","fr-stop-65572b3078241f14952130d3"]}],
  // Paris Gare de Lyon – Perpignan
  ["fr-tgv-paris-perpignan", {code:"27", stations:["fr-stop-d8e6b2977c07a13414f04e5a","fr-stop-ca372a196b7c7cc4eded4411","fr-stop-33be375310b92c3d80aea544","fr-stop-e3d57f378f2e2e7b57ca70a6","fr-stop-8b9073ada2f7de34c12e34ea","fr-stop-70af4bd3fc232c4600d3fb92","fr-stop-ef447ac4165191f5507ee147","fr-stop-97ac97b9adf64cdf4d74e95e","fr-stop-b595942530f5db1f39e2a354","fr-stop-38ed2d8cb639751ed2e3073b","fr-stop-e598addbc306f4aadf2a7d64"]}],
  // Paris - Grenoble TGV
  ["fr-sncf-23ae34d33581a884", {code:"27", stations:["fr-stop-d8e6b2977c07a13414f04e5a","fr-stop-f8d3c4489d25465d68cf5ded","fr-stop-708cbe499d8e632c7e648f43"]}],
  // Paris  -  Genève
  ["fr-sncf-70319b17a388c6f9", {code:"27", stations:["fr-stop-d8e6b2977c07a13414f04e5a","fr-stop-44c131ad08beeb78c53a5b08","fr-stop-0319f06ab735d196e5f1869a","fr-stop-d6b8df2514d3e5a4209276f6","fr-stop-7a6d3776c000d19f6ed842ec"]}],
]);
const franceRegionLabels = new Map(FRANCE_REGIONS);
function franceAdministrativeRegionIds(route) {
  if(route?.countryId!=='fr')return [];
  let codes=Array.isArray(route.regionCodes)?route.regionCodes.map(code=>String(code).padStart(2,'0')):[];
  const audited=franceThroughOnlyRegions.get(route.id);
  const sequence=route.stationSequence?.length?route.stationSequence:
    route.stationCatalog?.map(station=>station.id);
  if(audited&&Array.isArray(sequence)&&sequence.length===audited.stations.length&&
    audited.stations.every(id=>sequence.includes(id)))codes=codes.filter(code=>code!==audited.code);
  return FRANCE_REGIONS.map(([id])=>id).filter(id=>
    /^fr-\d{2}$/.test(id)&&codes.includes(id.slice(3)));
}
export function franceRouteRegions(route) {
  if(!route||route.countryId!=='fr'||route.category==='custom')return [];
  const regions=franceAdministrativeRegionIds(route);
  return [...regions,
    ...(regions.length>1?['fr-interregional']:[]),
    ...(route.international===true||route.category==='international'?['fr-international']:[]),
    ...(!regions.length?['fr-unclassified']:[])];
}
export function franceRegionMatches(route, region) {
  return !region||region==='all'||franceRouteRegions(route).includes(region);
}
export function franceRegionTabs(routes) {
  // Empty regions stay hidden; newly released routes reveal their region automatically.
  const used=new Set((routes||[]).flatMap(franceRouteRegions));
  return FRANCE_REGIONS.filter(([id])=>id==='all'||used.has(id));
}
export function franceRegionLabel(route) {
  const regions=franceRouteRegions(route);
  const names=regions.filter(id=>/^fr-\d{2}$/.test(id)).map(id=>franceRegionLabels.get(id).split(' (')[0]);
  if(regions.includes('fr-international'))names.push('국경 간');
  if(regions.includes('fr-unclassified'))names.push('지역 미분류');
  return names.join(' · ');
}

let franceLineEdits = new Map();
let franceSharedEdits = new Map();
let franceNameGroups = new Map();
const franceKo=value=>typeof value==='string'?value.normalize('NFC').trim():'';

export function franceKoreanPrimaryName(value, fallback) {
 const requested=franceKo(value),original=franceKo(fallback);
 return /[가-힣]/.test(requested)?requested:/[가-힣]/.test(original)?original:requested||original;
}

export function configureFranceNames(edits={}, stationNameGroups = {}) {
 franceLineEdits = new Map();
 franceSharedEdits = new Map();
 franceNameGroups = new Map(Object.entries(stationNameGroups));
 const groupIds=new Set(franceNameGroups.values());
 for(const [line, stations] of Object.entries(edits.stations || {})) {
  if(!line.startsWith('fr-'))continue;
  const direct=new Map();
  for(const [id,name] of Object.entries(stations||{})) {
   const ko=franceKo(name);if(!ko)continue;
   if(groupIds.has(id))franceSharedEdits.set(id,ko);
   else direct.set(id,ko);
  }
  franceLineEdits.set(line,direct);
 }
}

export function franceStationPresentation(station, routeId) {
 const direct=franceLineEdits.get(routeId);
 const explicit=franceKo(direct?.get(station.id)||direct?.get(station.stationMasterId));
 const group=franceNameGroups.get(station.id);
 const ko=franceKoreanPrimaryName(explicit||(station.editorStationNameOverride?station.ko:null)||
  franceSharedEdits.get(group)||franceSharedEdits.get(station.id)||station.ko,station.ko);
 return {...station,ko,names:{...(station.names||{}),ko},kana:'',
  routeSpecificStationName:true,
  editorStationNameOverride:!!(explicit||station.editorStationNameOverride)};
}

export function franceSearchNames(route) {
 const direct=franceLineEdits.get(route.id)||new Map();
 return [...new Set([...(route.searchStations||[]),
  ...(route.stationSequence||[]).map(id=>direct.get(id)||franceSharedEdits.get(franceNameGroups.get(id))||franceSharedEdits.get(id)).filter(Boolean)])];
}

export function francePatternRoute(owner, pattern) {
  const stationsById = new Map(owner.stationCatalog.map(station => [station.id, station]));
  const geometry = [];
  const stations = [];
  const directedSegments = [];
  const {evidence, stationIds, legs} = pattern;
  if (!evidence?.relationId || legs.length !== stationIds.length - 1 || !legs.length) {
    throw new Error('프랑스 운행계통의 선로 근거가 없습니다.');
  }
  for (const [index, leg] of legs.entries()) {
    const points = [];
    let lastNode = evidence.stationNodes[index];
    for (const [wayId, from, to] of leg) {
      const way = owner.franceWays[wayId];
      if (!way || !Number.isInteger(from) || !Number.isInteger(to) || from === to ||
          way.nodes[from] !== lastNode || way.nodes[to] === undefined) {
        throw new Error('프랑스 운행계통의 선로가 연결되지 않았습니다.');
      }
      const span = way.points.slice(Math.min(from, to), Math.max(from, to) + 1);
      if (from > to) span.reverse();
      points.push(...(points.length ? span.slice(1) : span));
      lastNode = way.nodes[to];
    }
    const fromStation = stationsById.get(stationIds[index]);
    const toStation = stationsById.get(stationIds[index + 1]);
    if (!fromStation || !toStation || points.length < 2 || lastNode !== evidence.stationNodes[index + 1]) {
      throw new Error('프랑스 운행계통의 정차역과 선로가 일치하지 않습니다.');
    }
    stations.push({...fromStation, latitude: points[0][0], longitude: points[0][1],
      geometryIndex: Math.max(0, geometry.length - 1)});
    geometry.push(...(geometry.length ? points.slice(1) : points));
    directedSegments.push({fromStationId: fromStation.id, toStationId: toStation.id, geometry: points,
      source: {type: 'openstreetmap', relationId: evidence.relationId, verified: true}});
  }
  const [latitude, longitude] = geometry.at(-1);
  stations.push({...stationsById.get(stationIds.at(-1)), latitude, longitude, geometryIndex: geometry.length - 1});
  const service = owner.services.find(item => item.id === pattern.id);
  if (!service) throw new Error('프랑스 열차의 운행 등급이 없습니다.');
  return {...owner, lazy: false, loop: false, geometry, stations, directedSegments,
    selectedServiceId: pattern.id, services: [service], serviceJourney: {id: pattern.id},
    operatingPatternName: service.nameKo};
}

export function franceOperatingChoices(route) {
  if (route?.lazy || !route?.playable || !route.geometryReady) return [];
  const stations = new Map(route.stationCatalog.map(station => [station.id, station]));
  const regionalVariants = ['regional_rail', 'rer', 'commuter_rail'].includes(route.category) &&
    new Set(route.patterns.map(pattern => pattern.familyId)).size > 1;
  return route.patterns.map(pattern => {
    const originId = pattern.stationIds[0], destinationId = pattern.stationIds.at(-1);
    const via = pattern.viaStationId ? ' · ' + stations.get(pattern.viaStationId).ko + ' 경유 · ' + pattern.stationIds.length + '개 역' : '';
    const service = route.services.find(item => item.id === pattern.id);
    return {kind: 'france', id: pattern.id, patternId: pattern.familyId, legacyServiceId: pattern.id,
      originId, destinationId, originNames: stations.get(originId), destinationNames: stations.get(destinationId),
      patternName: {ko: service.nameKo + (regionalVariants
        ? ' · ' + [stations.get(originId).ko, stations.get(destinationId).ko].sort().join(' ↔ ')
        : via) + (route.category === 'commuter_rail' ? ' · ' + pattern.stationIds.length + '개 역' : ''),
        fr: pattern.nameFr}, direction: pattern.id};
  });
}

export function resolveFranceChoice(choice, owner) {
  const pattern = owner?.patterns?.find(item => item.id === choice.id);
  if (!pattern || !owner.playable || !owner.geometryReady) throw new Error('검증된 운행계통을 찾을 수 없습니다.');
  const route = francePatternRoute(owner, pattern);
  const originStationId = route.stations[0].id;
  const destinationStationId = route.stations.at(-1).id;
  return {route, service: route.services[0], direction: 'forward', destinationStationId,
    pattern: {id: pattern.id, names: choice.patternName},
    journey: {id: pattern.id, originStationId, destinationStationId}};
}

export function franceFreeDriveRoutes(routes) {
  return routes.filter(route => route.countryId === 'fr' && !route.lazy && route.patterns?.length)
    .flatMap(route => route.patterns.map((pattern, index) => ({
      ...francePatternRoute(route, pattern), id: index ? route.id + '--' + pattern.id : route.id,
      patterns: [], physicalLineId: route.id, oneWay: true,
    })));
}
