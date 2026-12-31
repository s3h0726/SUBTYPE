#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const aliases=JSON.parse(read('data/japan-duplicate-route-aliases.json')).aliases;
const oldIds=Object.keys(aliases),canonicalIds=Object.values(aliases);
assert.equal(oldIds.length,3);
const unpack=(file,marker)=>JSON.parse(read(file).split(marker)[1].trim().replace(/;\s*$/,''));
const index=unpack('js/japan-lite-index.js','window.TRT_JAPAN_LITE_INDEX=').routes;
const workspace=unpack('js/line-workspace-data.js','window.TRT_EMBEDDED_LINE_WORKSPACES=').routes;
for(const [name,routes] of [['index',index],['workspace',workspace]]){
 const ids=new Set(routes.map(r=>r.id));
 assert.equal(ids.size,routes.length,'Duplicate IDs in '+name);
 for(const old of oldIds)assert(!ids.has(old),'Retired duplicate still in '+name+': '+old);
 for(const id of canonicalIds)assert(ids.has(id),'Canonical route missing in '+name+': '+id);
 assert(routes.length>=590,'Incomplete catalog '+name);
}
// The published catalog replaces Iyo and adds branch/extension cards.
// Verify membership, not a fixed ceiling that rejects new verified cards.
const expected=new Set(workspace.map(r=>r.id));
assert(expected.delete('line-99809'));
for(const id of ['line-99809-1','line-99809-2','line-11231-rifu','line-11104-muroran','line-11609-s','line-11611-r','line-11610-x','line-hapi','line-99345']){
 assert(index.find(r=>r.id===id)?.stationCount>=2,'Missing branch '+id);
 expected.add(id);
}
assert.deepEqual(new Set(index.map(r=>r.id)),expected);
const routeSeq=r=>(r?.searchStations||[]).filter((_,i)=>i%2===0).join('>');
for(const [old,id] of Object.entries(aliases)){
 const original=index.find(r=>r.id===id);
 assert(original?.stationCount>=2,'Canonical lost its stations '+id);
 assert(routeSeq(original),'Canonical route station search missing '+id);
}
const chunkDir=path.join(root,'data/jp-canonical');
const chunkIds=new Set();let count=0;
for(const file of fs.readdirSync(chunkDir).filter(x=>/^chunk-\d+\.json$/.test(x))){
 const pack=JSON.parse(read('data/jp-canonical/'+file));
 for(const route of pack.routes){
  assert(!oldIds.includes(route.id),'Stale duplicate in '+file);
  assert(route.stations?.length>=2,'Missing station payload for '+route.id);
  chunkIds.add(route.id);count++;
 }
}
assert.deepEqual(chunkIds,new Set(workspace.map(r=>r.id)));
assert.equal(count,workspace.length,'Chunk/workspace count mismatch');
for(const file of ['js/feature-flags.js','js/app.bundle.js']){
 const text=read(file);
 for(const [old,id] of Object.entries(aliases))
  assert(text.includes("'"+old+"':'"+id+"'"),'Missing old-score alias in '+file+': '+old);
}
console.log('PASS '+JSON.stringify({published:index.length,workspace:workspace.length,chunkRoutes:count,retired:oldIds.length}));
