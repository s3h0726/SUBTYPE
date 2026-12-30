#!/usr/bin/env node
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=p=>JSON.parse(fs.readFileSync(path.join(root,p),'utf8'));
const route=id=>read('data/generated/routes/'+id+'.json').route;
const stop=(r,id)=>r.stations.find(s=>s.id===id);
const tanimachi=stop(route('line-99619'),'station-1162503');
const sakaisuji=stop(route('line-99623'),'station-1162503');
const jr=stop(route('line-11625'),'station-1162503');
for(const metro of [tanimachi,sakaisuji]){
 assert.equal(metro.ja,'南森町');
 assert.equal(metro.ko,'미나미모리마치');
 assert.equal(metro.stationMasterId,jr.stationMasterId);
}
assert.equal(jr.ja,'大阪天満宮');
assert.equal(jr.ko,'오사카텐만구우');
const osaka='station-1160214';
assert.equal(stop(route('line-99618'),osaka).ja,'梅田');
assert.equal(stop(route('line-99619'),osaka).ja,'東梅田');
assert.equal(stop(route('line-99620'),osaka).ja,'西梅田');
assert.equal(stop(route('line-34001'),osaka).ja,'大阪梅田');
assert.equal(stop(route('line-99619'),osaka).stationMasterId,osaka);
console.log('PASS: independently named stations keep the shared transfer identity');

require('./test-jr-long-distance-sections.cjs');
