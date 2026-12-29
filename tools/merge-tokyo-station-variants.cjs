'use strict';
// Preserve every source record. A group and a line-specific platform can
// share an ID without having the same name, station code or coordinates.
const fs=require('node:fs'),assert=require('node:assert/strict');
const file='data/stations/tokyo-stations.json',doc=JSON.parse(fs.readFileSync(file));
const groups=new Map();
for(const row of doc.stations){
 if(!groups.has(row.id))groups.set(row.id,[]);
 groups.get(row.id).push(row);
}
const platform='MLIT-N02-2025-line-station-composite';
const merged=[];
for(const [id,rows] of groups){
 if(rows.length===1){merged.push(rows[0]);continue}
 const [primary,...variants]=rows;
 assert.equal(primary.coordinateSource,'MLIT-N02-2025',id);
 assert(rows.every(r=>!r.sourceVariants),id);
 const byRoute=new Map(primary.lines.map(l=>[l.routeId,l]));
 const seen=new Set();
 for(const extra of variants){
 assert.equal(extra.coordinateSource,platform,id);
 for(const l of extra.lines){
  assert(!seen.has(l.routeId),id);
  seen.add(l.routeId);
  assert(byRoute.has(l.routeId),id);
  byRoute.set(l.routeId,l);
 }
 assert(Math.hypot(primary.latitude-extra.latitude,primary.longitude-extra.longitude)<.005,id);
 }
 merged.push({...primary,operators:[...new Set(rows.flatMap(r=>r.operators))],lines:[...byRoute.values()],sourceVariants:rows});
}
assert.equal(merged.flatMap(r=>r.sourceVariants||[r]).length,doc.stations.flatMap(r=>r.sourceVariants||[r]).length);
console.log({before:doc.stations.length,after:merged.length});
if(process.argv.includes('--write')&&merged.length!==doc.stations.length)
 fs.writeFileSync(file,JSON.stringify({...doc,stations:merged},null,2)+'\n');
