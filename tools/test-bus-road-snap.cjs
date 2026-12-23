'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),vm=require('node:vm');
const source=fs.readFileSync('js/route-renderer.js','utf8');
const bundle=fs.readFileSync('js/app.bundle.js','utf8');
const code=source.slice(source.indexOf('function isRoadBus'),source.indexOf('function clearRouteLayers'));
assert.ok(bundle.includes(code));
const status={after(p){this.panel=p}};
const store=new Map(),context={console,setTimeout,clearTimeout,AbortController,AbortSignal,TextEncoder,
  document:{createElement(){return{style:{},children:[],append(b){this.children.push(b)}}}},
  $:()=>status,localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)},confirm:()=>true};
vm.createContext(context);
vm.runInContext(code+source.slice(source.indexOf('function typingSegment'),source.indexOf('// Display-only matching'))+
  fs.readFileSync('js/track-motion.js','utf8').replaceAll('export ','')+
  '\nfunction latLngs(route){return route.stations.map(s=>[s.latitude,s.longitude])}',context);
const {isRoadBus,busLocalTravel,busBatches,busMatchParts,busAssemble,busControls}=context;
for(const mode of ['bus','village_bus','express_bus','brt','city_bus','intercity_bus','airport_bus','metropolitan_bus','rural_bus','other_bus'])assert.ok(isRoadBus({mode}));
for(const mode of ['rail','river_bus','ferry','subway','tram'])assert.ok(!isRoadBus({mode}));
const step={points:[[37,127],[37,127.001],[37.00008,127.001],[37.00008,127.002]],offsets:[0,3]};
assert.notEqual(busLocalTravel(step).points[1][0],37);
assert.equal(step.points[1][0],37);
assert.equal(busLocalTravel({...step,offsets:[0,1,3]}).points[1][0],37);
const long={points:Array.from({length:175},(_,i)=>[37,127+i*.0001]),offsets:Array.from({length:175},(_,i)=>i)};
const batches=busBatches(long);
assert.equal(batches.length,3);
assert.equal(batches[0].at(-1),batches[1][0]);
assert.equal(batches.at(-1).at(-1),174);
const raw={points:[[37,127],[37,127.001],[37,127.002]],offsets:[0,1,2]};
const tracepoints=raw.points.map(([y,x],i)=>({location:[x,y+.00004],waypoint_index:i,matchings_index:0}));
const coords=[tracepoints[0].location,[127.0005,37.00004],tracepoints[1].location,tracepoints[2].location];
const data={code:'Ok',tracepoints,matchings:[{geometry:{coordinates:coords}}]};
const parts=busMatchParts(raw.points,raw.offsets,data);
assert.equal(parts.length,2);
assert.equal(busAssemble(raw,parts).offsets.join(), '0,2,3');
assert.equal(busMatchParts(raw.points,raw.offsets,{...data,tracepoints:[tracepoints[0],null,tracepoints[2]]}).length,0);
const bad=structuredClone(data);bad.matchings[0].geometry.coordinates[1]=[127,37.01];
assert.equal(busMatchParts(raw.points,raw.offsets,bad).length,1);
const marker=()=>({setLatLng(at){this.at=at}}),line=()=>({setLatLngs(path){this.path=path}});
const rail={index:1,nextIndex:0,typingProgress:.5,segmentCache:new Map(),markers:raw.points.map(marker),train:marker(),base:line(),completed:line(),remaining:line(),busLines:[]};
const route={stations:raw.points.map(([latitude,longitude])=>({latitude,longitude}))};
let calls=0;
context.fetch=async()=>{calls++;return {ok:true,json:async()=>data}};
busControls(rail,route,raw,raw);
const [toggle,compare]=status.panel.children;
assert.equal(calls,0);
toggle.onclick();
setTimeout(()=>{
  assert.equal(calls,1);
  assert.equal(rail.points.length,4);
  assert.equal(rail.markers[1].at[0],37.00004);
  assert.ok(Math.abs(rail.train.at[1]-127.0005)<1e-7);
  compare.onclick();assert.equal(rail.points,raw.points);
  compare.onclick();assert.equal(rail.points.length,4);
  toggle.onclick();assert.equal(rail.points,raw.points);
  console.log('Bus road snap tests passed');
},50);
