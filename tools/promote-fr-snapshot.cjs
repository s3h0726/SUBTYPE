'use strict';

const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=file=>JSON.parse(fs.readFileSync(path.join(root,file),'utf8'));
const write=(file,value)=>fs.writeFileSync(path.join(root,file),JSON.stringify(value,null,2)+'\n');
const review=read('data/fr/source/release-review-20261217.json');
const existingRelease=path.join(root,'reports/fr/release-20261217.json');
if(fs.existsSync(existingRelease)){
  const existing=read('reports/fr/release-20261217.json');
  if(existing.status==='PASS' && existing.scheduleSnapshot===review.snapshotId){
    console.log(JSON.stringify({status:'ALREADY_PROMOTED',newDirections:existing.newDirections,lines:existing.catalogLines}));
    process.exit(0);
  }
}
const proposals=read('reports/fr/candidates-20261217.json');
if(proposals.scheduleSnapshot!==review.snapshotId)throw Error('Review belongs to another snapshot');
const specs=read('data/fr/source/release-lines.json');
const names=read('data/fr/source/station-names-ko.json');
for(const [name,ko] of Object.entries(review.koreanNameReview.names)) {
  if(names[name] && names[name]!==ko)throw Error('Refusing to replace an existing reviewed name: '+name);
  names[name]=ko;
}
const exclusions=read('data/fr/source/track-call-exclusions.json');
const accepted=[],blocked=[];
for(const group of proposals.groups) {
  const rows=group.patterns.filter(row=>row.status==='MISSING');
  for(const row of rows) {
    const allowed=row.family==='ter' || group.brand==='Lyria' && group.sourceRouteId==='FR:Line::420bbac0-5a0a-472d-b444-f99f8e925b6a:';
    if(!allowed) {blocked.push({lineId:group.proposedId,relationId:row.relationId,sourcePatterns:row.sourcePatternIds,
      status:'BLOCKED',reason:review.policy.blocked});continue;}
    for(const call of row.calls)if(!/[가-힣]/.test(names[call.name]||''))throw Error('Korean review missing: '+call.name);
    let spec=specs.find(spec=>spec.id===group.proposedId);
    if(!spec) {
      const regions=review.newLineRegions[group.proposedId];
      if(!regions)throw Error('Region review missing: '+group.proposedId);
      const lyria=group.brand==='Lyria';
      const longest=[...rows].sort((a,b)=>b.calls.length-a.calls.length)[0];
      const title=names[longest.calls[0].name]+'–'+names[longest.calls.at(-1).name];
      spec={id:group.proposedId,sourceId:83582,routeId:group.sourceRouteId,scheduleSnapshot:review.snapshotId,
        brand:group.brand,code:group.shortName,ko:(lyria?'테제베 리리아':'지역철도 TER '+group.shortName)+' · '+title,
        fr:group.sourceName,category:lyria?'international':'regional_rail',regionCodes:regions,
        ...(lyria?{international:true}:{}),serviceKo:lyria?'테제베 리리아':'지역열차',
        batchId:'fr-snapshot-20261217',compositions:[]};
      specs.push(spec);
    }
    const part={relations:[row.relationId],excludedCalls:row.excludedCalls || exclusions[row.relationId] || [],
      scheduleSnapshot:review.snapshotId,routeId:group.sourceRouteId,brand:group.brand,
      serviceKo:(group.brand==='Lyria'?'테제베 리리아':'지역열차')+' · '+row.calls.length+'개 역 정차'};
    const duplicate=(spec.compositions||[]).some(p=>p.scheduleSnapshot===part.scheduleSnapshot &&
      JSON.stringify(p.relations)===JSON.stringify(part.relations) && JSON.stringify(p.excludedCalls||[])===JSON.stringify(part.excludedCalls));
    if(!duplicate){spec.compositions||=[];spec.compositions.push(part);}
    const target=path.join(root,'data/fr/source/osm',row.relationId+'.json');
    const raw=fs.readFileSync(path.resolve(root,'../outputs/fr-osm-'+row.relationId+'.json'));
    if(fs.existsSync(target) && JSON.stringify(JSON.parse(fs.readFileSync(target)))!==JSON.stringify(JSON.parse(raw))) {
      throw Error('Refusing to overwrite a released geometry snapshot: '+row.relationId);
    }
    if(!fs.existsSync(target))fs.writeFileSync(target,raw);
    accepted.push({lineId:spec.id,sourceRouteId:group.sourceRouteId,sourcePatternIds:row.sourcePatternIds,
      relationId:row.relationId,excludedCalls:part.excludedCalls,stationIds:row.calls.map(call=>call.id),
      currentFirstDate:row.firstDate,currentLastDate:row.lastDate,status:'PARTIALLY_IMPLEMENTED',reason:'Source, alignment and Korean review passed; gameplay pending'});
  }
}
write('data/fr/source/station-names-ko.json',names);
write('data/fr/source/release-lines.json',specs);
write('reports/fr/release-20261217.json',{asOf:review.asOf,scheduleSnapshot:review.snapshotId,
  baselineRef:'0592c9b1',baselineLines:160,baselineDirections:495,nationalCoveragePercent:null,
  status:'PARTIALLY_IMPLEMENTED',accepted,blocked,affectedLines:[...new Set(accepted.map(row=>row.lineId))],
  gameplayStatus:'PENDING',productionStatus:'PENDING'});
console.log(JSON.stringify({accepted:accepted.length,affectedLines:new Set(accepted.map(row=>row.lineId)).size,
  lines:specs.length,blocked:blocked.length,newReviewedNames:Object.keys(review.koreanNameReview.names).length}));
