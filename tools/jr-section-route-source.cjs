// Reviewed JR section records are canonical per-route outputs of the line workspaces.
// Never reintroduce stale section boundaries from an older embedded workspace snapshot.
const fs=require('node:fs'),path=require('node:path');
function readReviewedSections(root){
 const reviewed=JSON.parse(fs.readFileSync(path.join(root,'data/jr-section-boundaries-20261230.json'),'utf8')).routes;
 const corrected=new Map;
 for(const [id,expected] of Object.entries(reviewed)){
  const route=JSON.parse(fs.readFileSync(path.join(root,'data/generated/routes',id+'.json'),'utf8')).route;
  if(route.id!==id||route.stations[0].ja!==expected.expectedStartJa||route.stations.at(-1).ja!==expected.expectedEndJa||route.stations.length!==expected.stationCount||route.line.ja!==expected.expectedJa)throw Error('Reviewed JR section is stale: '+id);
  corrected.set(id,route);
 }
 return corrected;
}
function applyReviewedSections(routes,corrected){
 const seen=new Set;
 const replaced=routes.map(r=>{seen.add(r.id);return corrected.get(r.id)||r});
 for(const [id,route] of corrected)if(!seen.has(id)){
  // Keep new split and branch cards near the corresponding legacy section.
  const parent= id.replace(/-(?:s|x|r|rifu|muroran)$/,'');
  const index=replaced.findIndex(r=>r.id===parent);
  if(index>=0)replaced.splice(index+1,0,route);else replaced.push(route);
 }
 return replaced;
}
module.exports={readReviewedSections,applyReviewedSections};
