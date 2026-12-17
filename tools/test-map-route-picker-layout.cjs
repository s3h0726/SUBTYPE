'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const css=fs.readFileSync(path.join(root,'css/map-route-picker.css'),'utf8');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');

assert(css.includes('@media(min-width:761px)'),'Desktop map layout breakpoint missing');
assert(css.includes('#screen-select[data-route-view="map"] .selected-line-panel{\n  grid-column:2!important;grid-row:1!important;'),'Selected route must sit beside the map');
assert(css.includes('#screen-select[data-route-view="map"] .line-list-panel{\n  grid-column:2!important;grid-row:2!important;'),'Route list must stay below selected detail in the right rail');
assert(css.includes('position:fixed!important;left:10px!important;right:10px!important;'),'Mobile selected card must remain in the viewport');
assert(css.includes('position:sticky!important;bottom:0!important;z-index:2!important;'),'Primary actions must stay visible inside a long mobile card');
assert(html.includes('css/map-route-picker.css?v=20261218-map-play-visible'),'Updated map layout stylesheet must bypass browser cache');

let depth=0;
for(const char of css){
 if(char==='{')depth++;
 if(char==='}'){depth--;assert(depth>=0,'Unmatched CSS closing brace');}
}
assert.equal(depth,0,'Unclosed CSS block');
console.log('PASS: map selection play action remains visible on desktop and mobile');
