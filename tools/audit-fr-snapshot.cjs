'use strict';

// Match every cached national train alignment against a pinned current timetable.
const fs = require('node:fs');
const path = require('node:path');
const {findMatches,readTrack,loadTrackCorrections,stationKey} = require('./lib/fr-track-evidence.cjs');
const root = path.resolve(__dirname,'..');
const [cache,snapshotFile,outputFile] = process.argv.slice(2);
if (!cache || !snapshotFile || !outputFile) throw Error('Usage: audit-fr-snapshot <cache> <snapshot.json> <output.json>');
const read = file => JSON.parse(fs.readFileSync(file,'utf8'));
const snapshot = read(snapshotFile);
const source = name => read(path.join(root,'data/fr/source',name));
const aliases = source('station-aliases.json');
const exclusions = source('track-call-exclusions.json');
const variants = source('track-call-variants.json');
const corrections = loadTrackCorrections(path.join(root,'data/fr/source'));
const routeBindings = new Map();
function bind(relationId,routeId) {
  if (!routeBindings.has(relationId)) routeBindings.set(relationId,new Set());
  routeBindings.get(relationId).add(routeId);
}
for (const master of source('national-track-discovery.json').masters) {
  const routeId = master.tags?.['gtfs:route_id:FR-SNCF'] ||
    (master.tags?.['gtfs:feed']==='FR-SNCF' ? master.tags['gtfs:route_id'] : null);
  if (routeId) for (const member of master.members.filter(row => row.type==='relation')) bind(member.ref,routeId);
}
const released = read(path.join(root,'reports/fr/playable-catalog.json'));
for (const line of released.lines) for (const pattern of line.patterns) {
  if (pattern.scheduleResourceId === snapshot.sourceId) {
    for (const id of pattern.relationIds || [pattern.relationId]) bind(id,line.sourceRouteId);
  }
}
const stations = new Map(snapshot.stations.map(station => [station.id,station]));
const families = new Set(), candidates = new Map();
for (const line of snapshot.lines) for (const pattern of line.patterns) {
  families.add(pattern.family);
  const signature = pattern.family + ':' + pattern.stationIds.map(id => stationKey(stations.get(id).name)).join('|');
  if (!candidates.has(signature)) candidates.set(signature,[]);
  candidates.get(signature).push({line,pattern});
}
function match(relation,track) {
  const selected = new Map();
  for (const family of families) {
    const signature = family + ':' + track.stops.map(stop => {
      const name = stop.tags?.name;
      return stationKey(aliases[family]?.[name] || aliases[name] || name);
    }).join('|');
    for (const {line,pattern} of candidates.get(signature) || []) {
      if (!selected.has(line.sourceRouteId)) selected.set(line.sourceRouteId,{...line,patterns:[]});
      selected.get(line.sourceRouteId).patterns.push(pattern);
    }
  }
  return findMatches(relation,track,[{...snapshot,lines:[...selected.values()]}],aliases).map(item => ({
    sourceId:snapshot.sourceId,scheduleSnapshot:snapshot.snapshotId,routeId:item.line.sourceRouteId,
    brand:item.pattern.brand,patternId:item.pattern.id,calls:item.calls.map(call => call.name),
    maxStationOffsetKm:item.maxStationOffsetKm,
  }));
}
const outcomes = [];
for (const file of fs.readdirSync(cache).filter(file => /^fr-osm-\d+\.json$/.test(file)).sort()) {
  const id = Number(file.match(/\d+/)[0]);
  const {elements} = read(path.join(cache,file));
  const relation = elements.find(element => element.type === 'relation' && element.id === id);
  if (relation?.tags?.type !== 'route' || relation.tags.route !== 'train') continue;
  const row = {relationId:id,name:relation.tags.name,operator:relation.tags.operator,
    sourceVersion:relation.version,sourceTimestamp:relation.timestamp};
  try {
    const track = readTrack(relation,elements,exclusions[id],corrections[id]);
    row.matches = match(relation,track);
    row.trackCalls = track.stops.map(stop => stop.tags?.name || null);
    if (variants[id]) row.variants = variants[id].map(variant => ({...variant,
      matches:match(relation,readTrack(relation,elements,variant.excludedCalls,corrections[id]))}));
    const explicitlyBound = new Set([...(routeBindings.get(id) || []),
      relation.tags['gtfs:route_id:FR-SNCF'],
      relation.tags['gtfs:feed']==='FR-SNCF' ? relation.tags['gtfs:route_id'] : null].filter(Boolean));
    for (const line of snapshot.lines.filter(line => explicitlyBound.has(line.sourceRouteId))) {
      for (const pattern of line.patterns) {
        if (pattern.stationIds.length >= track.stops.length || pattern.stationIds.length < 2) continue;
        const keys = track.stops.map(stop => stationKey(aliases[pattern.family]?.[stop.tags?.name] ||
          aliases[stop.tags?.name] || stop.tags?.name));
        const expected = pattern.stationIds.map(id => stationKey(stations.get(id).name));
        if (keys[0] !== expected[0] || keys.at(-1) !== expected.at(-1)) continue;
        let position = -1;
        const retained = expected.map(key => {position=keys.indexOf(key,position+1);return position;});
        if (retained.some(index => index<0) || new Set(retained).size!==retained.length) continue;
        const kept = new Set(retained);
        const omitted = track.stops.filter((_,index) => !kept.has(index)).map(stop => stop.tags?.name);
        if (omitted.some(name => !name || track.stops.filter(stop => stop.tags?.name===name).length!==1)) continue;
        const candidateTrack = {...track,stops:retained.map(index=>track.stops[index]),
          aligned:retained.map(index=>track.aligned[index])};
        const found = findMatches(relation,candidateTrack,[{...snapshot,lines:[{...line,patterns:[pattern]}]}],aliases);
        if (!found.length) continue;
        const excludedCalls = [...(exclusions[id] || []),...omitted];
        row.variants ||= [];
        let variant = row.variants.find(item => JSON.stringify(item.excludedCalls)===JSON.stringify(excludedCalls));
        if (!variant) {
          variant = {excludedCalls,routeBinding:line.sourceRouteId,
            routingReview:'Same surveyed source alignment and explicitly bound commercial corridor; independent routing review required before release',matches:[]};
          row.variants.push(variant);
        }
        variant.matches.push({sourceId:snapshot.sourceId,scheduleSnapshot:snapshot.snapshotId,
          routeId:line.sourceRouteId,brand:pattern.brand,patternId:pattern.id,
          calls:found[0].calls.map(call=>call.name),maxStationOffsetKm:found[0].maxStationOffsetKm});
      }
    }
    row.status = row.matches.length ? 'MATCHED' : 'BLOCKED';
    if (!row.matches.length) row.reason = 'No exact current official passenger calls on this connected source alignment';
  } catch(error) { row.status='BLOCKED'; row.reason=error.message; }
  outcomes.push(row);
}
fs.writeFileSync(outputFile,JSON.stringify({asOf:snapshot.snapshot.asOf,scheduleSnapshot:snapshot.snapshotId,
  scope:'Cached national train alignments; neither a complete French inventory nor gameplay release approval',
  candidates:outcomes},null,2)+'\n');
console.log(JSON.stringify({checked:outcomes.length,matched:outcomes.filter(row => row.status==='MATCHED').length,
  snapshot:snapshot.snapshotId}));
