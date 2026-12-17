'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {geometry,candidates,separateOverlappingPaths}=require('../js/map-route-picker.js');
const points=[[35.6,139.7],[35.61,139.71],[35.62,139.72]];
assert.deepEqual(geometry({geometryReady:true,geometry:points}),[points]);
assert.deepEqual(geometry({geometryReady:false,geometry:points}),[]);
assert.deepEqual(geometry({geometryReady:true,stations:[{latitude:35,longitude:139},{latitude:36,longitude:140}]}),[],'Do not invent station-to-station lines');
assert.deepEqual(geometry({geometryReady:true,geometry:points,missingSegments:['gap']}),[]);
assert.deepEqual(geometry({geometryReady:true,directedSegments:[{geometry:points,geometryStatus:'ready'},{geometry:points,geometryStatus:'missing'}]}),[]);
assert.deepEqual(geometry({geometryReady:true,directedSegments:[{geometry:points,geometryStatus:'ready'}]}),[points]);
assert.deepEqual(geometry({geometryReady:true,geometry:[[91,139],[35,139]]}),[]);
const r=[{id:'bus',mode:'bus'},{id:'rail',mode:'rail'},{id:'metro',mode:'subway'}];
assert.deepEqual(candidates(r,1,null).map(x=>x.id),['rail']);
assert.deepEqual(candidates(r,1,r[0]).map(x=>x.id),['rail','bus']);

// Shared track geometry must become parallel lanes even when one route runs
// in the opposite direction. Unrelated and crossing lines remain untouched.
const project=([lat,lng])=>({x:lng,y:lat});
const unproject=(x,y)=>[y,x];
const laidOut=separateOverlappingPaths(new Map([
 ['route-a',[[[0,0],[0,24]]]],
 ['route-b',[[[0,24],[0,0]]]],
 ['route-c',[[[30,0],[30,24]]]]
]),project,unproject);
const a=laidOut.get('route-a')[0],b=laidOut.get('route-b')[0],c=laidOut.get('route-c')[0];
const middle=Math.floor(a.length/2);
assert(Math.abs(a[middle][0]-b[middle][0])>5,'Overlapping lines must be visibly separated');
assert(c.every(point=>Math.abs(point[0]-30)<1e-9),'Unrelated route geometry must not move');
const partial=separateOverlappingPaths(new Map([
 ['long-route',[[[0,0],[0,24]]]],
 ['short-route',[[[0,8],[0,16]]]]
]),project,unproject);
const long=partial.get('long-route')[0],short=partial.get('short-route')[0];
assert.equal(long[0][0],0,'Non-overlapping lead-in must remain on the source line');
assert.equal(long.at(-1)[0],0,'Non-overlapping tail must remain on the source line');
assert(Math.abs(long[Math.floor(long.length/2)][0]-short[Math.floor(short.length/2)][0])>3.5,'Only the shared section must be split into visible lanes');
const crossing=separateOverlappingPaths(new Map([
 ['horizontal',[[[0,0],[0,24]]]],
 ['vertical',[[[-12,12],[12,12]]]]
]),project,unproject);
assert.deepEqual(crossing.get('horizontal'),[[[0,0],[0,24]]],'Crossings alone are not overlaps');
assert.deepEqual(crossing.get('vertical'),[[[-12,12],[12,12]]],'Crossings alone are not overlaps');

const html=fs.readFileSync('index.html','utf8');
for(const x of ['id="route-picker-map"','data-route-view="map"','data-route-view="list"','id="route-map-more"','id="selected-line-preview"','id="route-grid"'])assert(html.includes(x),x);
assert(html.indexOf('js/map-route-picker.js')<html.indexOf('js/app.bundle.js'),'Picker script must precede app bridge');
for(const file of ['js/app.js','js/app.bundle.js'])assert(fs.readFileSync(file,'utf8').includes('window.TRTMapPicker?.update({countryId,routes:filtered,query,selected,blocked:koreanRouteUnavailableReason,hydrate:hydrateRailLine'),'Map must use same filtered catalogue and hydration as existing UI');
if(fs.existsSync('data/generated/japan-map-preview.json')){
 const preview=JSON.parse(fs.readFileSync('data/generated/japan-map-preview.json','utf8')).routes;
 assert(Object.keys(preview).length>=400,'Nationwide Japan overview must contain at least 400 verified routes');
 for(const [id,segments] of Object.entries(preview))assert(segments.length&&segments.every(s=>geometry({geometryReady:true,geometry:s}).length===1),'Malformed preview '+id);
}
console.log('PASS: map picker geometry, overlap lanes, crossings, UI contract and verified Japan preview (when generated)');
