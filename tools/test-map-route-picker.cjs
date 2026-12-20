'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {geometry}=require('../js/map-route-picker.js');
const points=[[35.6,139.7],[35.61,139.71],[35.62,139.72]];
assert.deepEqual(geometry({geometryReady:true,geometry:points}),[points]);
assert.deepEqual(geometry({geometryReady:false,geometry:points}),[]);
assert.deepEqual(geometry({geometryReady:true,stations:[{latitude:35,longitude:139},{latitude:36,longitude:140}]}),[],'Do not invent station-to-station lines');
assert.deepEqual(geometry({geometryReady:true,geometry:points,missingSegments:['gap']}),[]);
assert.deepEqual(geometry({geometryReady:true,directedSegments:[{geometry:points,geometryStatus:'ready'},{geometry:points,geometryStatus:'missing'}]}),[]);
assert.deepEqual(geometry({geometryReady:true,directedSegments:[{geometry:points,geometryStatus:'ready'}]}),[points]);
assert.deepEqual(geometry({geometryReady:true,geometry:[[91,139],[35,139]]}),[]);

// Exercise the actual browser runtime against a small Leaflet stand-in.
const vm=require('node:vm');
const groups=[],loads=[],fits=[];
const empty=()=>({textContent:'',dataset:{},classList:{contains:()=>true},querySelectorAll:()=>[]});
const els={'screen-select':empty(),'route-map-status':empty(),'route-picker-map':empty()};
const map={fitBounds:b=>fits.push(b),invalidateSize(){},on(){},getZoom:()=>12,getBounds:()=>({pad(){return this},contains:()=>true})};
const L={map:()=>map,tileLayer:()=>({addTo(){}}),layerGroup:()=>{const group={items:[],addTo(){return this},clearLayers(){this.items=[]}};groups.push(group);return group;},
 latLngBounds:coords=>({coords,isValid:()=>coords.length>0}),
 polyline:(segments,options)=>({addTo(group){group.items.push({segments,options});return this}}),
 circleMarker:point=>({addTo(group){group.items.push(point);return this},bindTooltip(){}})};
const document={getElementById:id=>els[id],createElement:()=>({}),addEventListener(){}};
const window={document,L,addEventListener(){}};
vm.runInNewContext(fs.readFileSync('js/map-route-picker.js','utf8'),{window,setTimeout,clearTimeout});
const route=(id,geometry)=>({id,line:{ko:id},lineColor:'#123456',geometryReady:true,geometry,stations:[{latitude:geometry[0][0],longitude:geometry[0][1],ko:id}]});
const a=route('a',points),b=route('b',[[36,140],[36.1,140.1]]);
const update=selected=>window.TRTMapPicker.update({countryId:'jp',routes:[a,b,{id:'unused',lazy:true}],selected,hydrate:async r=>{loads.push(r.id);return b}});
const wait=()=>new Promise(resolve=>setTimeout(resolve,120));
(async()=>{
 update(null);await wait();
 assert.equal(groups[0].items.length,0,'No routes before selection');
 assert.deepEqual(loads,[],'Never hydrate unselected routes');
 update(a);await wait();
 assert.equal(groups[0].items.length,1);
 assert.equal(JSON.stringify(groups[0].items[0].segments),JSON.stringify([points]));
 assert.equal(groups[1].items.length,1);
 update(b);
 assert.equal(groups[0].items.length,0,'Clear old route immediately on selection change');
 assert.equal(groups[1].items.length,0,'Clear old station markers immediately');
 await wait();
 assert.equal(groups[0].items.length,1);
 assert.equal(JSON.stringify(groups[0].items[0].segments),JSON.stringify([b.geometry]));
 assert.match(els['route-map-status'].textContent,/^1개 노선 선로 표시/);
 update(null);await wait();
 assert.equal(groups[0].items.length,0);
 assert.equal(groups[1].items.length,0);
 assert.deepEqual(loads,[]);
 // A previous asynchronous request must not redraw after another selection.
 let finish;
 window.TRTMapPicker.update({countryId:'jp',selected:{id:'slow',lazy:true},hydrate:()=>new Promise(resolve=>{finish=resolve})});
 await wait();assert.equal(typeof finish,'function');
 update(a);finish(b);await wait();
 assert.equal(groups[0].items.length,1);
 assert.equal(JSON.stringify(groups[0].items[0].segments),JSON.stringify([points]));
 const html=fs.readFileSync('index.html','utf8');
 for(const x of ['id="route-picker-map"','data-route-view="map"','data-route-view="list"','id="selected-line-preview"','id="route-grid"'])assert(html.includes(x),x);
 assert(!html.includes('id="route-map-more"'),'No nationwide route-loading control');
 assert(html.indexOf('js/map-route-picker.js')<html.indexOf('js/app.bundle.js'),'Picker script must precede app bridge');
 console.log('PASS: single-route geometry, clear on change, stale request guard, and UI contract');
})().catch(error=>{console.error(error);process.exitCode=1;});
