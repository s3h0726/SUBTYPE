'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {geometry,candidates}=require('../js/map-route-picker.js');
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
const html=fs.readFileSync('index.html','utf8');
for(const x of ['id="route-picker-map"','data-route-view="map"','data-route-view="list"','id="route-map-more"','id="selected-line-preview"','id="route-grid"'])assert(html.includes(x),x);
assert(html.indexOf('js/map-route-picker.js')<html.indexOf('js/app.bundle.js'),'Picker script must precede app bridge');
for(const file of ['js/app.js','js/app.bundle.js'])assert(fs.readFileSync(file,'utf8').includes('window.TRTMapPicker?.update({countryId,routes:filtered,query,selected,blocked:koreanRouteUnavailableReason,hydrate:hydrateRailLine'),'Map must use same filtered catalogue and hydration as existing UI');
if(fs.existsSync('data/generated/japan-map-preview.json')){
 const preview=JSON.parse(fs.readFileSync('data/generated/japan-map-preview.json','utf8')).routes;
 assert(Object.keys(preview).length>=400,'Nationwide Japan overview must contain at least 400 verified routes');
 for(const [id,segments] of Object.entries(preview))assert(segments.length&&segments.every(s=>geometry({geometryReady:true,geometry:s}).length===1),'Malformed preview '+id);
}
console.log('PASS: map picker geometry, lazy batching, UI contract and verified Japan preview (when generated)');
