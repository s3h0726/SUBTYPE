'use strict';

const fs=require('node:fs'),path=require('node:path');
const {loadSpecSchedules,loadSchedule,scheduleKey}=require('./lib/fr-schedule-sources.cjs');
const root=path.resolve(__dirname,'..');
const read=file=>JSON.parse(fs.readFileSync(path.join(root,file),'utf8'));
const write=(file,value)=>fs.writeFileSync(path.join(root,file),JSON.stringify(value,null,2)+'\n');
const batch=read('reports/fr/release-20261217.json');
const specs=read('data/fr/source/release-lines.json');
const sources=loadSpecSchedules(root,specs);
const current=loadSchedule(root,83582,batch.scheduleSnapshot);
const catalog=read('reports/fr/playable-catalog.json');
const inventory=read('reports/fr/inventory.json');
const bindings=read('data/fr/source/commercial-service-bindings.json').routes;
const reports=process.argv.slice(2);
if(!reports.length)reports.push('reports/fr/browser-gameplay.json','reports/fr/browser-20261217.json');
const modes=['testedDirections','mobileDirections','freeDrive'];
const tested=new Set(),runs=[];
for(const file of reports) {
  if(!fs.existsSync(path.join(root,file)))continue;
  const report=read(file);
  if(report.status!=='PASS')continue;
  const sets=modes.map(mode=>new Set(report[mode].map(row=>row.id)));
  for(const id of sets[0])if(sets.every(set=>set.has(id)))tested.add(id);
  runs.push({file,status:report.status,directionsPerMode:sets.map(set=>set.size),
    note:'Recorded run, not necessarily the current complete app build'});
}
const baselinePatterns=new Map();
for(const [key,source] of sources)if(typeof key==='number')for(const line of source.lines)for(const pattern of line.patterns) {
  baselinePatterns.set(key+':'+pattern.id,{pattern,family:pattern.family});
}
const baselineCovered=new Set(),baselineVerified=new Set(),currentCovered=new Set(),currentVerified=new Set();
const lines=[],currentVerification=[];
const snapshotPatterns=new Map(current.lines.flatMap(line=>line.patterns.map(pattern=>[pattern.id,pattern])));
for(const line of catalog.lines) {
  const detail=read('data/fr/generated/routes/'+line.id+'.json');
  const stationSources=new Map(detail.stationCatalog.map(station=>[station.id,station.sourceId]));
  const scopeMap=new Map();
  const directions=line.patterns.map(pattern=>{
    const source=sources.get(scheduleKey(pattern.scheduleResourceId,pattern.scheduleSnapshot));
    const routeId=pattern.sourceRouteId||line.sourceRouteId;
    const official=source.lines.find(row=>row.sourceRouteId===routeId);
    if(!official)throw Error('Source route missing: '+routeId);
    const scopeKey=(pattern.scheduleSnapshot||pattern.scheduleResourceId)+':'+routeId;
    if(!scopeMap.has(scopeKey))scopeMap.set(scopeKey,{sourceId:pattern.scheduleResourceId,
      ...(pattern.scheduleSnapshot?{snapshotId:pattern.scheduleSnapshot}:{}),routeId,
      sourcePatterns:official.patterns,covered:new Set()});
    for(const id of pattern.sourcePatterns){
      scopeMap.get(scopeKey).covered.add(id);
      const baselineKey=pattern.scheduleResourceId+':'+id;
      if(baselinePatterns.has(baselineKey)){baselineCovered.add(baselineKey);if(tested.has(pattern.id))baselineVerified.add(baselineKey);}
    }
    const gamePattern=detail.patterns.find(row=>row.id===pattern.id);
    let currentMatches=[];
    if(pattern.scheduleResourceId===83582){
      const ids=gamePattern.stationIds.map(id=>stationSources.get(id));
      const routeIds=new Set([routeId,...bindings.filter(binding=>binding.lineId===line.id).map(binding=>binding.routeId)]);
      const commercialBrand=detail.operatorId==='fr-oslo'?'OUIGO':gamePattern.nameFr;
      currentMatches=current.lines.filter(row=>routeIds.has(row.sourceRouteId)).flatMap(row=>row.patterns.filter(candidate=>{
        const binding=bindings.find(binding=>binding.routeId===row.sourceRouteId);
        return (binding?.commercialBrand||candidate.brand)===commercialBrand && JSON.stringify(candidate.stationIds)===JSON.stringify(ids);
      }));
      for(const match of currentMatches){currentCovered.add(match.id);if(tested.has(pattern.id))currentVerified.add(match.id);}
    }
    currentVerification.push({directionId:pattern.id,lineId:line.id,
      status:pattern.scheduleResourceId!==83582?'NOT_RECHECKED_IN_THIS_SOURCE':currentMatches.length?'CURRENT_SOURCE_MATCH':'HISTORICAL_SNAPSHOT_ONLY',
      snapshotId:batch.scheduleSnapshot,sourcePatternIds:currentMatches.map(row=>row.id),
      operatingFrom:currentMatches.map(row=>row.firstDate).sort()[0]||null,
      operatingTo:currentMatches.map(row=>row.lastDate).sort().at(-1)||null});
    return {...pattern,status:tested.has(pattern.id)?'VERIFIED_ADDED':'PARTIALLY_IMPLEMENTED'};
  });
  const scopes=[...scopeMap.values()].map(scope=>({sourceId:scope.sourceId,snapshotId:scope.snapshotId||null,
    routeId:scope.routeId,discoveredPatterns:scope.sourcePatterns.length,coveredPatterns:scope.covered.size,
    remainingSourcePatternIds:scope.sourcePatterns.filter(row=>!scope.covered.has(row.id)).map(row=>row.id)}));
  lines.push({id:line.id,category:line.category,regions:line.regions,international:!!detail.international,
    sourceRouteId:line.sourceRouteId,status:directions.some(row=>row.status!=='VERIFIED_ADDED')||scopes.some(scope=>scope.remainingSourcePatternIds.length)?'PARTIALLY_IMPLEMENTED':'VERIFIED_ADDED',
    serviceFamilies:new Set(detail.patterns.map(pattern=>pattern.familyId)).size,
    sourceScopes:scopes,directions});
}
const total=inventory.scheduleTotals.blockedDirections;
const coverageGroups=[
  ['high-speed',line=>['high_speed_rail','international'].includes(line.category)],
  ['intercity-including-conventional-ouigo',line=>line.category==='intercity'],
  ['ter',line=>line.category==='regional_rail'],['rer',line=>line.category==='rer'],
  ['transilien',line=>line.category==='commuter_rail'],['metro',line=>line.category==='subway'],
  ['tramway',line=>line.category==='tram'],['tram-train',line=>line.category==='tram_train'],
  ['independent-regional-railways',line=>['independent_rail','mountain_rail','narrow_gauge'].includes(line.category)],
  ['international',line=>line.international],
].map(([group,select])=>{
  const selected=lines.filter(select);
  return {group,catalogLines:selected.length,playableDirections:selected.flatMap(line=>line.directions).length,
    verifiedPlayableDirections:selected.flatMap(line=>line.directions).filter(row=>row.status==='VERIFIED_ADDED').length,
    nationalInventoryTotal:null,nationalCoveragePercent:null};
});
const infrastructureInventory=['formes-des-lignes-du-rfn','fichier-de-formes-des-voies-du-reseau-ferre-national'].map(id=>{
  const source=read('data/fr/source/'+id+'.json');
  return {file:'data/fr/source/'+id+'.json',archiveSha256:source.archiveSha256,
    featureCount:source.featureCount,infrastructureLineCodes:source.infrastructureLineCodes,
    scope:'Historical RFN infrastructure snapshot, including non-passenger and non-operational records; not a passenger-line denominator'};
});
const byFamily=Object.entries(inventory.patternsByFamily).map(([family,count])=>({family,
  sourcePatternRecords:count,coveredSourcePatternRecords:[...baselineCovered].filter(key=>baselinePatterns.get(key).family===family).length,
  verifiedSourcePatternRecords:[...baselineVerified].filter(key=>baselinePatterns.get(key).family===family).length}));
const result={asOf:'2026-12-17',baselineRef:'0592c9b1',nationalCoveragePercent:null,
  sourceDenominator:inventory.denominator,
  baselineScheduleSnapshotAsOf:inventory.asOf,
  sourceScopeNote:'Baseline 72-feed snapshot and current SNCF snapshot have separate denominators. Overlapping feeds and dates are not unique operational railway lines.',
  discoveredSourcePatternRecords:total,coveredSourcePatternRecords:baselineCovered.size,
  verifiedSourcePatternRecords:baselineVerified.size,remainingSourcePatternRecords:total-baselineCovered.size,
  verifiedShareOfSourcePatternRecordsPercent:100*baselineVerified.size/total,
  catalogLines:catalog.serviceLines,operators:catalog.operators,operatorCountScope:'Catalog classification profiles, not a census of legal French operators',
  playableDirections:catalog.playableDirections,verifiedPlayableDirections:lines.flatMap(line=>line.directions).filter(row=>row.status==='VERIFIED_ADDED').length,
  catalogDirectionsPendingVerification:catalog.playableDirections-lines.flatMap(line=>line.directions).filter(row=>row.status==='VERIFIED_ADDED').length,
  stationIds:catalog.stationIds,koreanNamedStations:catalog.koreanNamedStations,
  physicalStationGroups:catalog.physicalStationGroups,uniquePhysicalWays:catalog.uniquePhysicalWays,
  sharedPhysicalWays:catalog.sharedPhysicalWays,geometrySnapshots:catalog.geometrySnapshots,
  catalogServiceFamilies:lines.reduce((total,line)=>total+line.serviceFamilies,0),
  verificationScope:'Recorded per-direction desktop/mobile/free-drive passes across listed runs; not a fresh test of the complete latest catalog',
  verificationRuns:runs,currentSchedule:{snapshotId:current.snapshotId,source:current.source,sourcePatternRecords:snapshotPatterns.size,
    coveredSourcePatternRecords:currentCovered.size,verifiedSourcePatternRecords:currentVerified.size,
    remainingSourcePatternRecords:snapshotPatterns.size-currentCovered.size,
    recordedSourcePatternSharePercent:100*currentVerified.size/snapshotPatterns.size,
    remainingSourcePatternIds:[...snapshotPatterns.keys()].filter(id=>!currentCovered.has(id)),
    currentDirectionOutcomes:currentVerification.reduce((counts,row)=>(counts[row.status]=(counts[row.status]||0)+1,counts),{})},
  internationalServices:{catalogLines:lines.filter(line=>line.international).length,
    playableDirections:lines.filter(line=>line.international).flatMap(line=>line.directions).length},
  coverageGroups,coverageGroupScope:'Released catalog groups; international overlaps other groups. Empty groups describe missing catalog coverage, not absence of networks in France.',
  physicalPassengerCorridors:null,operationalPassengerLineInventoryTotal:null,infrastructureInventory,
  byFamily,lines,regionalCoverage:inventory.mainlandRegions.map(region=>{
    const selected=lines.filter(line=>line.regions.includes(region.code));
    return {...region,catalogLines:selected.length,catalogLineIds:selected.map(line=>line.id),
      playableDirections:selected.flatMap(line=>line.directions).length,
      verifiedPlayableDirections:selected.flatMap(line=>line.directions).filter(row=>row.status==='VERIFIED_ADDED').length};
  }),overseasSources:inventory.overseas};
write('reports/fr/coverage.json',result);
write('reports/fr/current-schedule-20261217.json',{asOf:result.asOf,snapshotId:current.snapshotId,
  note:'A missing current SNCF match is not proof that the physical line is closed; historical-only patterns are excluded from current-source coverage.',directions:currentVerification});
write('reports/fr/source-inventory-20261217.json',{asOf:result.asOf,snapshotId:current.snapshotId,source:current.source,
  scope:'All commercial GTFS line records and distinct stopping/access pattern records in this pinned SNCF snapshot; not unique physical French lines',
  sourceLines:current.lines.length,sourcePatterns:snapshotPatterns.size,lines:current.lines.map(line=>{
    const covered=line.patterns.filter(pattern=>currentCovered.has(pattern.id));
    const verified=covered.filter(pattern=>currentVerified.has(pattern.id));
    return {id:line.id,sourceRouteId:line.sourceRouteId,shortName:line.shortName,name:line.longName,
      discoveredPatterns:line.patterns.length,coveredPatterns:covered.length,verifiedPatterns:verified.length,
      status:!line.patterns.length?line.status:verified.length===line.patterns.length?'VERIFIED_ADDED':covered.length?'PARTIALLY_IMPLEMENTED':'BLOCKED',
      reason:!line.patterns.length?line.reason:'Geometry, Korean localization and gameplay coverage are evaluated per source pattern below',
      patterns:line.patterns.map(pattern=>({id:pattern.id,family:pattern.family,brand:pattern.brand,firstDate:pattern.firstDate,lastDate:pattern.lastDate,
        status:currentVerified.has(pattern.id)?'VERIFIED_ADDED':currentCovered.has(pattern.id)?'PARTIALLY_IMPLEMENTED':'BLOCKED',
        reason:currentVerified.has(pattern.id)?'Current official calls have a released source-track pattern and recorded gameplay pass':'Needs independent alignment, localization and gameplay verification'}))};
  })});
console.log(JSON.stringify({catalogLines:result.catalogLines,verifiedDirections:result.verifiedPlayableDirections,
  pending:result.catalogDirectionsPendingVerification,currentSourcePatterns:currentVerified.size,remainingCurrentSourcePatterns:result.currentSchedule.remainingSourcePatternRecords}));
