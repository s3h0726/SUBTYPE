'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const ctx={window:{}};
for(const f of ['japan-service-tracks','japan-lite-index'])vm.runInNewContext(fs.readFileSync('js/'+f+'.js','utf8'),ctx);
const tracks=ctx.window.TRT_JP_TRACKS,index=ctx.window.TRT_JAPAN_LITE_INDEX;
const operators=new Set(index.operators.map(o=>o.id)),sources=new Set(index.routes.map(r=>r.id));
const active=new Set();
for(const [key,r] of Object.entries(tracks)){
 assert.equal(r.id,'line-'+key);
 assert(sources.has(r.sourceRouteId),key);
 assert(operators.has(r.operatorId)||r.operatorId==='hapi-line-fukui'&&r.operator.ja==='ハピラインふくい',key);
 assert(r.operator.ko&&r.line.ja&&r.line.ko&&r.source,key);
 assert.match(r.lineColor,/^#[0-9a-f]{6}$/i);
 assert(r.geometryReady&&r.playable&&r.stations.length>=2,key);
 assert.equal(r.stations[0].geometryIndex,0);
 assert.equal(r.stations.at(-1).geometryIndex,r.geometry.length-1);
 for(const [i,s] of r.stations.entries()){
   assert(s.ko&&s.ja&&s.id&&s.stationMasterId===s.id,key);
   active.add(s.id);
   assert(!i||s.geometryIndex>r.stations[i-1].geometryIndex,key);
   const [y,x]=r.geometry[s.geometryIndex];
   assert.equal(s.latitude,y);assert.equal(s.longitude,x);
 }
 for(const [i,[y,x]] of r.geometry.entries()){
   assert(Number.isFinite(y)&&Number.isFinite(x)&&y>=20&&y<=46&&x>=122&&x<=154,key);
   if(i)assert(Math.hypot((r.geometry[i-1][0]-y)*111,(r.geometry[i-1][1]-x)*91)<3,key);
 }
}
const app=fs.readFileSync('js/app.js','utf8');
const start=app.indexOf('function jpNetworkPaths('),end=app.indexOf('function freeDriveNetworkRoutes(',start);
assert(start>=0&&end>start);
const split=new Function('globalThis',app.slice(start,end)+';return jpNetworkPaths')(ctx.window);
const source=require('../data/generated/routes/line-11327.json').route;
const routes=split({...source,countryId:"jp"});
assert.equal(routes.length,3);
const neighbors=new Set();
for(const r of routes){
 const p=r.stations.findIndex(s=>s.ja==='成田');
 assert(p>=0);
 for(const s of [r.stations[p-1],r.stations[p+1]])if(s)neighbors.add(s.ja);
 assert(!r.stations.some((s,i)=>i&&s.ja==='久住'&&r.stations[i-1].ja!=='成田'));
 assert(!r.stations.some((s,i)=>i&&s.ja==='我孫子'&&r.stations[i-1].ja==='銚子'));
}
assert.deepEqual([...neighbors].sort(),['久住','下総松崎','空港第２ビル（第２旅客ターミナル）','酒々井'].sort());
const previews=require('../data/generated/japan-map-preview.json').routes['line-11327'];
assert.equal(previews.length,3);
for(const collection of [routes.map(r=>r.geometry),previews]){
 const near=collection.map(points=>points.some(([y,x])=>Math.hypot((y-35.76452)*111,(x-140.38551)*91)<.45));
 assert.deepEqual(Array.from(near),[false,true,false]);
}
console.log({tracks:Object.keys(tracks).length,uniqueStationIds:active.size,naritaNeighbors:[...neighbors]});

const links=require('../data/japan-osm-connectors.json').links;
for(const link of links){
 const track=tracks[link.key];
 assert.deepEqual(Array.from(track.ways),link.ways);
 assert.equal(JSON.stringify(track.geometry),JSON.stringify(link.geometry));
}
for(const [key,way] of Object.entries({'imazu-connection':31153302,nakagawa:30431021,
 ninokuchi:30432013,megurogawa:146060249,utazu:102203462})){
 assert(tracks[key].ways.includes(way),key+' missing surveyed connection');
}
