'use strict';

const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const root=path.resolve(__dirname,'..');
const read=file=>JSON.parse(fs.readFileSync(path.join(root,file),'utf8'));
const write=(file,value)=>fs.writeFileSync(path.join(root,file),JSON.stringify(value,null,2)+'\n');
const batch=read('reports/fr/release-20261217.json');
const catalog=read('reports/fr/playable-catalog.json');
const browser=read('reports/fr/browser-20261217.json');
const names=read('reports/fr/names-20261217.json');
const data=read('reports/fr/data-integrity.json');
const baseline=read('reports/fr/baseline-20261217.json');
for(const [label,report] of Object.entries({browser,names,data,baseline}))if(report.status!=='PASS')throw Error(label+' has not passed');
const before=JSON.parse(cp.execFileSync('git',['show','0592c9b1:reports/fr/playable-catalog.json'],{cwd:root,maxBuffer:134217728}));
const oldIds=new Set(before.lines.flatMap(line=>line.patterns.map(pattern=>pattern.id)));
const patterns=catalog.lines.flatMap(line=>line.patterns);
const allIds=new Set(patterns.map(pattern=>pattern.id));
if(![...oldIds].every(id=>allIds.has(id)))throw Error('An existing direction ID disappeared');
const added=patterns.filter(pattern=>!oldIds.has(pattern.id));
const tests=['testedDirections','mobileDirections','freeDrive'].map(key=>new Set(browser[key].map(row=>row.id)));
const staticIds=new Set(data.directionIds);
for(const pattern of patterns)if(!staticIds.has(pattern.id))throw Error('Static verification missing: '+pattern.id);
for(const pattern of added)if(!tests.every(ids=>ids.has(pattern.id)))throw Error('Complete gameplay missing: '+pattern.id);
if(browser.franceEditor?.length!==catalog.lines.length)throw Error('A Korean editing table was not checked');
for(const row of batch.accepted){
  const line=catalog.lines.find(line=>line.id===row.lineId);
  const matches=line.patterns.filter(pattern=>pattern.scheduleSnapshot===batch.scheduleSnapshot &&
    pattern.relationId===row.relationId && pattern.sourcePatterns.some(id=>row.sourcePatternIds.includes(id)));
  if(matches.length!==1 || !tests.every(ids=>ids.has(matches[0].id)))throw Error('Candidate verification ambiguous or missing: '+row.relationId);
  row.directionId=matches[0].id;row.status='VERIFIED_ADDED';row.reason='Pinned timetable, connected source geometry, reviewed Korean names, complete desktop/mobile/free-drive and Korean editor checks passed';
}
for(const pattern of patterns)pattern.status=oldIds.has(pattern.id)||tests.every(ids=>ids.has(pattern.id))?'VERIFIED_ADDED':'PARTIALLY_IMPLEMENTED';
write('reports/fr/playable-catalog.json',catalog);
batch.status='PASS';batch.gameplayStatus='PASS';batch.newLines=catalog.serviceLines-before.serviceLines;
batch.newDirections=added.length;batch.newDirectionIds=added.map(pattern=>pattern.id);
batch.catalogLines=catalog.serviceLines;batch.catalogDirections=catalog.playableDirections;
batch.koreanStationIds=catalog.stationIds;batch.newStationIds=catalog.stationIds-before.stationIds;
batch.localGameplayDirectionsPerMode=browser.testedDirections.length;
batch.editorLines=browser.franceEditor.length;batch.countrySwitches=browser.countries;
batch.baselinePreserved={lines:baseline.lines,directions:baseline.directions,stationIds:baseline.stationIds,
  exactTrackPaths:baseline.status};
batch.verificationScope='Fresh gameplay for every direction on affected lines; retained historical passes plus fresh static/preservation checks cover other catalog directions';
batch.productionStatus ||= 'PENDING';
write('reports/fr/release-20261217.json',batch);
const proposals=read('reports/fr/candidates-20261217.json');
for(const group of proposals.groups){
  for(const row of group.patterns){
    const accepted=batch.accepted.find(item=>item.lineId===group.proposedId && item.relationId===row.relationId &&
      item.sourcePatternIds.some(id=>row.sourcePatternIds.includes(id)));
    const blocked=batch.blocked.find(item=>item.lineId===group.proposedId && item.relationId===row.relationId &&
      item.sourcePatterns.some(id=>row.sourcePatternIds.includes(id)));
    if(accepted){row.status='VERIFIED_ADDED';row.directionId=accepted.directionId;row.reason=accepted.reason;}
    else if(blocked){row.status='BLOCKED';row.reason=blocked.reason;}
  }
  if(group.patterns.some(row=>row.status==='VERIFIED_ADDED'))group.status='PARTIALLY_IMPLEMENTED';
  else if(group.patterns.every(row=>row.status==='BLOCKED'))group.status='BLOCKED';
}
write('reports/fr/candidates-20261217.json',proposals);
const audit=read('reports/fr/track-snapshot-20261217.json');
for(const row of audit.candidates){
  row.status=(row.matches?.length || row.variants?.some(variant=>variant.matches?.length))?'MATCHED':'BLOCKED';
  if(row.status==='MATCHED')delete row.reason;
  const accepted=batch.accepted.filter(item=>item.relationId===row.relationId);
  if(accepted.length){row.releaseStatus='VERIFIED_ADDED';row.releasedDirectionIds=accepted.map(item=>item.directionId);}
}
write('reports/fr/track-snapshot-20261217.json',audit);
const discovery=read('data/fr/source/national-track-discovery.json');
discovery.currentScheduleVerification={asOf:batch.asOf,snapshotId:batch.scheduleSnapshot,report:'reports/fr/release-20261217.json',
  note:'OSM exports retain their recorded versions; current official timetable outcomes do not imply a new OSM collection date'};
for(const row of discovery.candidates){
  const accepted=batch.accepted.filter(item=>item.relationId===row.relationId);
  if(accepted.length){row.status=row.status==='ALREADY_IMPLEMENTED'?'ALREADY_IMPLEMENTED':'VERIFIED_ADDED';
    row.newDirectionIds=accepted.map(item=>item.directionId);row.reason='One or more reviewed current stopping patterns passed complete gameplay; not full line completeness';}
}
discovery.outcomeCounts=discovery.candidates.reduce((counts,row)=>(counts[row.status]=(counts[row.status]||0)+1,counts),{});
for(const master of discovery.masters){
  const members=new Set(master.members.filter(member=>member.type==='relation').map(member=>member.ref));
  const outcomes=discovery.candidates.filter(row=>members.has(row.relationId));
  master.outcomeCounts=outcomes.reduce((counts,row)=>(counts[row.status]=(counts[row.status]||0)+1,counts),{});
  if(outcomes.some(row=>['VERIFIED_ADDED','ALREADY_IMPLEMENTED'].includes(row.status)))master.status='PARTIALLY_IMPLEMENTED';
}
write('data/fr/source/national-track-discovery.json',discovery);
console.log(JSON.stringify({newLines:batch.newLines,newDirections:batch.newDirections,lines:batch.catalogLines,
  directions:batch.catalogDirections,localDirectionsPerMode:batch.localGameplayDirectionsPerMode,koreanStations:batch.koreanStationIds}));
