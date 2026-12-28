'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
global.window={};
require('../js/japan-lite-index.js');
require('../js/service-data.js');
const editor=require('../data/editor-overrides.json'), read=f=>fs.readFileSync(f,'utf8');
const csv=read('reports/korean-names/lines.csv');
const [a,b]=[
 ['line-99814','中村線','나카무라선','Nakamura Line','窪川','中村',15],
 ['line-99815','宿毛線','스쿠모선','Sukumo Line','中村','宿毛',8]
].map(([id,ja,ko,en,first,last,count])=>{
 const cards=window.TRT_JAPAN_LITE_INDEX.routes.filter(r=>r.id===id);
 assert.equal(cards.length,1);
 const card=cards[0],file='data/generated/routes/'+id+'.json';
 assert.equal(card.lazySource.split('?')[0],'./'+file);
 const {route:r}=JSON.parse(read(file));
 for(const route of [r,card]){
   assert.equal(route.line.ja,ja);assert.equal(route.line.ko,ko);assert.equal(route.line.en,en);
   assert.equal(route.lineColor,editor.lines[id].color);
 }
 assert(csv.includes([id,ko,ja,en,r.lineColor].join('","')));
 assert.equal(r.stations.length,count);
 assert.equal(r.stations[0].ja,first);assert.equal(r.stations.at(-1).ja,last);
 assert(r.geometryReady&&r.geometry.length>count);
 assert.deepEqual(r.services,window.TRT_SERVICE_CATALOG[id]);
 assert.deepEqual(r.services[0].stops,r.stations.map(s=>s.id));
 return r;
});
assert.equal(a.stations.at(-1).id,b.stations[0].id);
assert.deepEqual(a.geometry.at(-1),b.geometry[0]);
assert(!read('index.html').includes('tosakuroshio-nakamura-sukumo'));
assert(!/['"]line-99815['"]\s*:\s*['"]line-99814/.test(read('js/feature-flags.js')));
console.log('Independent Nakamura and Sukumo lines, shared station and track endpoint OK');
