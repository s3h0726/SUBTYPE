'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const html=fs.readFileSync('index.html','utf8');
const css=fs.readFileSync('css/platform-design.css','utf8');
const mapCss=fs.readFileSync('css/map-route-picker.css','utf8');
assert.equal(html.split('css/platform-design.css').length,2,'Unified platform stylesheet linked once');
assert.ok(html.indexOf('css/map-route-picker.css')>html.indexOf('css/platform-design.css'),'Map overrides follow shared design');
for(const token of ['minmax(min(100%,156px),1fr)','min-height:118px','repeat(2,minmax(0,1fr))','minmax(0,1fr)','route-card-native-name','tw-route-native-subtitle','route-user-label','overflow:visible!important','overflow-wrap:anywhere'])assert.ok(css.includes(token),'Missing compact layout token: '+token);
assert.ok(mapCss.includes('data-route-view="list"'),'Compact grid remains in list mode');
assert.ok(mapCss.includes('grid-template-columns:minmax(0,1fr)!important'),'Map mode has scrollable single-column route list');
for(const c of [css,mapCss]){let n=0;for(const x of c){if(x==='{')n++;if(x==='}'){n--;assert.ok(n>=0)}}assert.equal(n,0,'Balanced braces');}
console.log('PASS: compact list grid and geographic map layout');
