'use strict';
// Coalesce only within a single operator/municipality/number card. Preserve the
// official trips, timetable, and parent pattern of each shared branch segment.
function coalesce(route){
 const unique=new Map();
 for(const j of route.verifiedJourneys){
  const key=JSON.stringify([j.directionId,j.service.stops,j.geometry]);
  const match=unique.get(key);
  if(!match){unique.set(key,j);continue}
  const evidence=route.operationalEvidenceByJourney;
  const prev=evidence[match.id];
  evidence[match.id]={...prev,additionalPatterns:[...(prev.additionalPatterns||[]),{
   ...evidence[j.id],sourcePattern:j.sourcePattern,patternName:j.patternName,tripIds:j.tripIds
  }]};
  match.tripIds.push(...j.tripIds);
  if(match.patternName.ko!==j.patternName.ko){
   const name=match.stations[0].ko+' → '+match.stations.at(-1).ko;
   match.patternName={ko:name};
   match.service.nameKo=name;
  }
  delete evidence[j.id];
 }
 route.verifiedJourneys=Array.from(unique.values());
 return route;
}
module.exports={coalesce};
