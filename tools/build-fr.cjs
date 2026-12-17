'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {findMatches, loadTrackCorrections, readServiceTrack} = require('./lib/fr-track-evidence.cjs');
const {scheduleKey,loadSpecSchedules} = require('./lib/fr-schedule-sources.cjs');

const root = path.resolve(__dirname, '..');
const read = file => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const readRelation = id => read('data/fr/source/osm/' + id + '.json');
const write = (file, data) => {
  const destination = path.join(root, file);
  fs.mkdirSync(path.dirname(destination), {recursive: true});
  fs.writeFileSync(destination, JSON.stringify(data) + '\n');
};
const stable = (...values) => createHash('sha256').update(JSON.stringify(values)).digest('hex').slice(0, 24);
const names = read('data/fr/source/station-names-ko.json');
const aliases = read('data/fr/source/station-aliases.json');
const exclusions = read('data/fr/source/track-call-exclusions.json');
const callVariants = read('data/fr/source/track-call-variants.json');
const corrections = loadTrackCorrections(path.join(root, 'data/fr/source'));
const specs = read('data/fr/source/release-lines.json');
const inventories = loadSpecSchedules(root,specs);
const ratp = {ko: '파리 교통공사', fr: 'Régie autonome des transports parisiens', en: 'RATP'};
const sncf = {ko: '프랑스국철 여객', fr: 'SNCF Voyageurs', en: 'SNCF Voyageurs'};
const jointRer = {ko:'파리 교통공사·프랑스국철 여객', fr:'RATP et SNCF Voyageurs', en:'RATP and SNCF Voyageurs'};
const rerOperators = new Set(['RATP','SNCF Voyageurs','RATP/SNCF','SNCF/RATP']);
const lyria = {operator:{ko:'테제베 리리아', fr:'TGV Lyria', en:'TGV Lyria'}, id:'fr-tgv-lyria',
  tag:'operator', value:'TGV Lyria', values:['TGV Lyria','Lyria'],
  operatorUrl:'https://www.tgv-lyria.com/fr/fr/a-propos/partenaires-ferroviaires'};
const oslo = {operator:{ko:'오슬로', fr:'OSLO', en:'OSLO'}, id:'fr-oslo',
  tag:'operator', value:'OSLO', network:'Ouigo Train Classique',
  operatorUrl:'https://www.sncf-voyageurs.com/fr/decouvrez-notre-entreprise/nos-directions-et-filiales/oslo/'};
const lyon = {ko: '파리 교통공사 개발 리옹', fr: 'RATP Dev Lyon', en: 'RATP Dev Lyon'};
const rennes = {ko: '케올리스 렌 메트로폴', fr: 'Keolis Rennes Métropole', en: 'Keolis Rennes Métropole'};
const toulouse = {ko: '티세오 여객', fr: 'Tisséo Voyageurs', en: 'Tisséo Voyageurs'};
const lille = {ko: '케올리스 릴 일레비아', fr: 'Keolis Lille ilévia', en: 'Keolis Lille ilévia'};
const marseille = {ko: '마르세유 광역교통공사', fr: 'Régie des Transports Métropolitains', en: 'RTM'};
const metroSources = {
  80921: {operator:ratp, id:'fr-ratp', tag:'operator', value:'RATP'},
  81943: {operator:lyon, id:'fr-ratp-dev-lyon', tag:'network', value:'TCL',
    operatorUrl:'https://www.tcl.fr/a-propos/offres-demploi'},
  83281: {operator:rennes, id:'fr-keolis-rennes', tag:'network', value:'FR:STAR',
    operatorUrl:'https://www.star.fr/foire-aux-questions?question=qui-exploite-le-reseau-star'},
  81678: {operator:toulouse, id:'fr-tisseo', tag:'network', value:'Tisséo',
    operatorUrl:'https://projetsmetro.tisseo.fr/sites/default/files/media/downloads/tisseo-ra-2023_web.pdf'},
  81995: {operator:lille, id:'fr-ilevia', tag:'network', value:'Ilévia',
    operatorUrl:'https://lillemetropole.fr/communique-de-presse/metro-ligne-1-le-president-de-la-mel-obtient-des-engagements-dalstom-et-de'},
  39589: {operator:marseille, id:'fr-rtm', tag:'network', value:'RTM',
    operatorUrl:'https://www.rtm.fr/bus-relais-m1m2'},
};
const sourceUrls = {
  83582: 'https://transport.data.gouv.fr/datasets/horaires-sncf',
  80921: 'https://transport.data.gouv.fr/datasets/reseau-urbain-et-interurbain-dile-de-france-mobilites',
  81943: 'https://transport.data.gouv.fr/datasets/horaires-theoriques-du-reseau-transports-en-commun-lyonnais',
  83281: 'https://transport.data.gouv.fr/resources/83281',
  81678: 'https://transport.data.gouv.fr/resources/81678',
  81995: 'https://transport.data.gouv.fr/resources/81995',
  39589: 'https://transport.data.gouv.fr/resources/39589',
};
const geometryTiles = new Map();
const geometryDefinitions = new Map();
const geometryPhysicalIds = new Map();
const usedGeometrySnapshots = new Set();
const usedWays = new Map();
const allStations = new Map();
const routes = [];
// Distinct stop areas can share a signed interchange without sharing a name.
const interchanges = new Map(Object.entries({
  'fr-gare-dausterlitz': ['80921:IDFM:71135','83582:StopArea:OCE87547000'],
  'fr-gare-de-lyon': ['80921:IDFM:73626', '83582:StopArea:OCE87686006'],
  'fr-gare-du-nord': ['80921:IDFM:71410', '80921:IDFM:478733', '83582:StopArea:OCE87271007'],
  'fr-chatelet-les-halles': ['80921:IDFM:474151', '80921:IDFM:73794'],
  'fr-auber-havre-caumartin': ['80921:IDFM:478926', '80921:IDFM:482368'],
  'fr-haussmann-saint-lazare': ['80921:IDFM:73688', '80921:IDFM:71370', '83582:StopArea:OCE87384008'],
  'fr-massy-palaiseau': ['80921:IDFM:63244', '83582:StopArea:OCE87393579'],
  'fr-cdg-terminal-2': ['80921:IDFM:73699', '83582:StopArea:OCE87271494'],
  'fr-marne-la-vallee-chessy': ['80921:IDFM:68385', '83582:StopArea:OCE87111849'],
}).flatMap(([id, stops]) => stops.map(stop => [stop,id])));
const marseilleGroups = new Map();

function physicalGroup(sourceId, call, id) {
  const interchange = interchanges.get(sourceId + ':' + call.id);
  if (interchange) return interchange;
  if (sourceId !== 39589) return id;
  // RTM assigns separate stop IDs to opposing platforms without a parent.
  const latitude = Number(call.latitude), longitude = Number(call.longitude);
  const current = marseilleGroups.get(call.name);
  if (current && Math.hypot((current.latitude - latitude) * 111.2,
      (current.longitude - longitude) * 111.2 * Math.cos(latitude * Math.PI / 180)) > 0.25) {
    throw new Error('Ambiguous RTM station group ' + call.name);
  }
  if (!current) marseilleGroups.set(call.name, {latitude, longitude});
  return 'fr-rtm-station-' + stable(call.name);
}

function tileWay(way, nodes) {
  const points = way.nodes.map(id => {
    const node = nodes.get(id);
    if (!node) throw new Error('Missing physical node ' + id);
    return [node.lat, node.lon];
  });
  const [lat, lon] = points[0];
  const tile = Math.floor(lat) + '_' + Math.floor(lon);
  if (!geometryTiles.has(tile)) geometryTiles.set(tile, {});
  const ways = geometryTiles.get(tile);
  const value = {nodes: way.nodes, points};
  const encoded = JSON.stringify(value);
  let key = way.id;
  if (geometryDefinitions.has(String(key)) && geometryDefinitions.get(String(key)) !== encoded) {
    key = way.id + '@' + stable(value.nodes,value.points);
  }
  if (geometryDefinitions.has(String(key)) && geometryDefinitions.get(String(key)) !== encoded) {
    throw new Error('Conflicting versioned track evidence for way ' + way.id);
  }
  geometryDefinitions.set(String(key),encoded);
  geometryPhysicalIds.set(key,way.id);
  ways[key] = value;
  return {file:'data/fr/generated/geometry/' + tile + '.json',key};
}

function connectedLegs(track, files) {
  const edgeRefs = new Map();
  for (const member of track.members) {
    const way = track.ways.get(member.ref);
    const asset = tileWay(way, track.nodes);
    files.add(asset.file);
    for (let index = 1; index < way.nodes.length; index++) {
      const start = way.nodes[index - 1];
      const end = way.nodes[index];
      edgeRefs.set(start + ':' + end, [asset.key, index - 1, index]);
      edgeRefs.set(end + ':' + start, [asset.key, index, index - 1]);
    }
  }
  return track.aligned.slice(1).map((to, legIndex) => {
    const spans = [];
    for (let index = track.aligned[legIndex]; index < to; index++) {
      const edge = edgeRefs.get(track.refs[index] + ':' + track.refs[index + 1]);
      if (!edge) throw new Error('Track edge has no source way');
      const previous = spans.at(-1);
      if (previous?.[0] === edge[0] && previous[2] === edge[1] &&
          Math.sign(previous[2] - previous[1]) === Math.sign(edge[2] - edge[1])) {
        previous[2] = edge[2];
      } else {
        spans.push([...edge]);
      }
    }
    return spans;
  });
}

for (const spec of specs) {
  const isRer = spec.category === 'rer';
  const isSuburban = spec.category === 'commuter_rail';
  const metro = isRer || isSuburban ? null : metroSources[spec.sourceId];
  const isMetro = Boolean(metro);
  const railway = metro || (spec.operatorProfile === 'fr-oslo' ? oslo : spec.brand === 'Lyria' ? lyria : null);
  const stationCatalog = new Map();
  const files = new Set();
  const patterns = [];
  let officialLineId;
  const officialLineIds = new Set();
  let color;
  const trackSpecs = (spec.relations || []).flatMap(relationId => [
    {relations:[relationId], excludedCalls:exclusions[relationId]},
    ...(callVariants[relationId] || []).map(variant => ({relations:[relationId], ...variant})),
  ]);
  trackSpecs.push(...(spec.compositions || []));
  for (const {relations:relationIds, excludedCalls, serviceKo, startNode, endNode, joinNodes,
      scheduleSnapshot=spec.scheduleSnapshot,routeId:patternRouteId=spec.routeId,brand:patternBrand=spec.brand} of trackSpecs) {
    const inventory = inventories.get(scheduleKey(spec.sourceId,scheduleSnapshot));
    const {relations,track} = readServiceTrack(relationIds, readRelation, excludedCalls, corrections, {startNode,endNode,joinNodes});
    const [relation] = relations;
    const relationId = relation.id;
    // Lyon’s old OSM operator label remains useful for track identity. TCL
    // confirms RATP Dev took over metro operation on 2025-01-01.
    const operatorMatches = tags => isSuburban
      ? tags?.network === 'Transilien' && tags.ref === spec.code &&
        ['SNCF Voyageurs','Transilien SNCF'].includes(tags.operator)
      : isRer
      ? tags?.network === 'RER' && tags.ref === spec.code &&
        (spec.jointOperator ? rerOperators.has(tags.operator) : tags.operator === 'SNCF Voyageurs')
      : railway ? (railway.values || [railway.value]).includes(tags?.[railway.tag]) &&
        (!railway.network || tags.network === railway.network) : tags?.operator === 'SNCF Voyageurs';
    const publishedRailService = tags => spec.osmOperatorUnspecified && spec.routeId &&
      !tags?.operator && tags?.ref === spec.code;
    for (const part of relations) {
      if (!operatorMatches(part.tags) && !publishedRailService(part.tags)) {
        throw new Error('Unexpected operator for relation ' + part.id);
      }
    }
    const matches = findMatches(relation, track, [inventory], aliases).filter(match =>
      (!patternRouteId || match.line.sourceRouteId === patternRouteId) &&
      (!patternBrand || match.pattern.brand === patternBrand));
    if (!matches.length) throw new Error('No current timetable match for ' + relationId);
    const {calls, line, maxStationOffsetKm} = matches[0];
    if (officialLineId && officialLineId !== line.sourceRouteId && !patternRouteId ||
        matches.some(match => match.line.sourceRouteId !== line.sourceRouteId ||
          match.calls.some((call, index) => call.id !== calls[index].id))) {
      throw new Error('Ambiguous timetable line or stations for ' + relationId);
    }
    officialLineId ||= line.sourceRouteId;
    officialLineIds.add(line.sourceRouteId);
    color = relation.tags.colour || '#804357';
    const stationIds = calls.map(call => {
      const id = 'fr-stop-' + stable(spec.sourceId, call.id);
      const ko = names[call.name];
      if (!/[가-힣]/.test(ko || '')) throw new Error('Missing reviewed Korean name for ' + call.name);
      const physicalStationId = physicalGroup(spec.sourceId, call, id);
      const station = {id, stationMasterId: id, physicalStationId, countryId: 'fr',
        sourceId: call.id, ko, fr: call.name, ja: call.name, en: call.name, romaji: call.name,
        latitude: Number(call.latitude), longitude: Number(call.longitude),
        koSource: 'data/fr/source/station-names-ko.json'};
      stationCatalog.set(id, station);
      allStations.set(id, station);
      return id;
    });
    const legs = connectedLegs(track, files);
    for (const key of legs.flat().map(span => span[0])) usedGeometrySnapshots.add(key);
    for (const wayId of new Set(legs.flat().map(span => geometryPhysicalIds.get(span[0])))) {
      usedWays.set(wayId, (usedWays.get(wayId) || 0) + 1);
    }
    const directionless = [stationIds.join(','), [...stationIds].reverse().join(',')].sort()[0];
    const via = (spec.via || (spec.id === 'fr-tgv-paris-besancon' ? ['Dole', 'Besançon Franche-Comté TGV'] : []))
      .map(name => stationIds[calls.findIndex(call => call.name === name)]).find(Boolean) || null;
    const familyId = isMetro ? spec.id + '-local' : 'fr-service-' + stable(spec.id, directionless);
    patterns.push({
      id: 'fr-play-' + stable(spec.id, stationIds), familyId, stationIds, legs, viaStationId: via,
      nameKo: isMetro ? '각역정차' : serviceKo || spec.serviceKo || '테제베 이누이',
      nameFr: isMetro ? 'Métro' : isRer || isSuburban ? spec.fr : spec.brand,
      evidence: {
        relationId, version: relation.version, timestamp: relation.timestamp, maxStationOffsetKm,
        ...(relations.length > 1 ? {relationIds} : {}),
        ...(joinNodes ? {joinNodes} : {}),
        ...(startNode === undefined ? {} : {startNode,endNode}),
        stationNodes: track.stops.map(stop => stop.id),
        ...(serviceKo || relations.length > 1 ? {excludedCalls} : {}),
        sourcePatterns: matches.map(match => match.pattern.id), scheduleResourceId: spec.sourceId,
        ...(scheduleSnapshot ? {scheduleSnapshot,sourceRouteId:line.sourceRouteId,sourceBrand:patternBrand} : {}),
        firstDate: matches.map(match => match.pattern.firstDate).sort()[0],
        lastDate: matches.map(match => match.pattern.lastDate).sort().at(-1),
      },
    });
  }
  const stations = [...stationCatalog.values()];
  const operator = spec.jointOperator ? jointRer : railway?.operator || sncf;
  const operatorId = spec.jointOperator ? 'fr-ratp-sncf' : railway?.id || 'fr-sncf-voyageurs';
  const route = {id: spec.id, countryId: 'fr', operatorId,
    operator, line: {ko: spec.ko, fr: spec.fr, ja: spec.fr, en: spec.fr}, code: spec.code,
    lineColor: color, category: isMetro ? 'subway' : spec.category || (spec.international ? 'international' : 'high_speed_rail'), mode: 'rail',
    ...(spec.brand === 'OUIGO' || spec.operatorProfile === 'fr-oslo' ? {serviceBrand:spec.operatorProfile === 'fr-oslo' ? 'OUIGO Train Classique' : 'OUIGO Grande Vitesse'} : {}),
    ...(spec.international || spec.category === 'international' ? {international:true} : {}),
    playable: true, geometryReady: true, geometryStatus: 'verified-osm-track',
    geometrySource: {type: 'openstreetmap', license: 'ODbL-1.0', attribution: '© OpenStreetMap contributors'},
    sourceUrl: sourceUrls[spec.sourceId], sourceRouteId: officialLineId, regionCodes: spec.regionCodes,
    ...(officialLineIds.size>1 ? {sourceRouteIds:[...officialLineIds]} : {}),
    ...(railway?.operatorUrl ? {operatorSourceUrl: railway.operatorUrl} : {}),
    stationCatalog: stations, stations, patterns, geometryFiles: [...files].sort(),
    services: patterns.map(pattern => ({id: pattern.id, nameKo: pattern.nameKo, nameEn: pattern.nameFr,
      nameJa: pattern.nameFr, stops: pattern.stationIds})), serviceCount: patterns.length,
  };
  routes.push(route);
}

for (const [tile, ways] of geometryTiles) write('data/fr/generated/geometry/' + tile + '.json', {ways});
for (const route of routes) write('data/fr/generated/routes/' + route.id + '.json', route);
const indexRoutes = routes.map(({stations, stationCatalog, patterns, services, ...meta}) => ({
  ...meta, lazy: true, lazySource: 'data/fr/generated/routes/' + meta.id + '.json',
  stationCount: stationCatalog.length, stationSequence: stationCatalog.map(station => station.id),
  transferStationIds: [...new Set(stationCatalog.map(station => station.physicalStationId))],
  searchStations: [...new Set(stationCatalog.flatMap(station => [station.ko, station.fr]))],
}));
const operators = [...new Map(routes.map(route => [route.operatorId, {id:route.operatorId,names:route.operator}])).values()];
// Interchange complexes can contain differently named stations. Auber and
// Havre-Caumartin, or Haussmann and Saint-Lazare, must not share name edits.
function stationNameGroup(station) {
  const group = station.physicalStationId;
  if (group.startsWith('fr-rtm-station-')) return group;
  if (group === 'fr-haussmann-saint-lazare') {
    return ['Gare Saint-Lazare','Paris Saint-Lazare'].includes(station.fr) ? 'fr-name-gare-saint-lazare' : null;
  }
  return ['fr-massy-palaiseau','fr-gare-dausterlitz','fr-gare-de-lyon','fr-gare-du-nord',
    'fr-marne-la-vallee-chessy'].includes(group) ? group : null;
}
const stationNameGroups = Object.fromEntries([...allStations.values()]
  .map(station => [station.id, stationNameGroup(station)]).filter(([,group]) => group));
write('data/fr/generated/index.json', {
  country: {id: 'fr', names: {ko: '프랑스', fr: 'France', en: 'France'}},
  operators, routes: indexRoutes, stationNameGroups,
  sourceNotice: '운행 정보: 프랑스국철 여객·일드프랑스 모빌리테·시트랄 모빌리테·렌 스타·티세오·일레비아·마르세유 광역교통공사 · 선로: © OpenStreetMap 기여자 (ODbL)',
});
write('reports/fr/playable-catalog.json', {
  operators: operators.length, serviceLines: routes.length,
  playableDirections: routes.reduce((total, route) => total + route.patterns.length, 0),
  stationIds: allStations.size, koreanNamedStations: allStations.size,
  physicalStationGroups: new Set([...allStations.values()].map(station => station.physicalStationId)).size,
  uniquePhysicalWays: usedWays.size, sharedPhysicalWays: [...usedWays.values()].filter(count => count > 1).length,
  geometrySnapshots:usedGeometrySnapshots.size,
  lines: routes.map(route => ({id: route.id, sourceRouteId: route.sourceRouteId, category: route.category,
    regions: route.regionCodes, status: 'PARTIALLY_IMPLEMENTED',
    patterns: route.patterns.map(pattern => ({id: pattern.id, ...pattern.evidence,
      status: 'PARTIALLY_IMPLEMENTED', stationCount: pattern.stationIds.length}))})),
});
console.log('Generated ' + routes.length + ' France lines using ' + allStations.size + ' localized stations');
