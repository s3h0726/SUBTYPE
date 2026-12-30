const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8'),json=p=>JSON.parse(read(p)),script=(p,k)=>{const c={window:{}};vm.runInNewContext(read(p),c);return JSON.parse(JSON.stringify(c.window[k]))};
const routes=Object.fromEntries(['line-11231','line-11231-rifu','line-11104','line-11104-muroran'].map(id=>[id,json('data/generated/routes/'+id+'.json').route]));
const evidence=json('data/jr-branch-geometry-evidence-20261230.json');
const neighbors=json('data/generated/japan-transfer-neighbors.json').neighbors || json('data/generated/japan-transfer-neighbors.json').routes || json('data/generated/japan-transfer-neighbors.json');
const preview=json('data/generated/japan-map-preview.json').routes;
const catalog=script('js/nationwide-service-catalog.js','TRT_NATIONWIDE_SERVICE_CATALOG');
const overrides=json('data/editor-overrides.json');
const distance=(a,b)=>Math.hypot((a[0]-b[0])*111195,(a[1]-b[1])*111195*Math.cos((a[0]+b[0])*Math.PI/360));
for(const [id,start,end,count,color] of [['line-11231','黒磯','盛岡',83,'#08A85A'],['line-11231-rifu','岩切','利府',3,'#08A85A'],['line-11104','長万部','苫小牧',30,'#036FC2'],['line-11104-muroran','室蘭','東室蘭',5,'#036FC2']]){
 const r=routes[id];assert.equal(r.stations[0].ja,start);assert.equal(r.stations.at(-1).ja,end);assert.equal(r.stations.length,count);assert.equal(r.lineColor,color);assert.equal(overrides.lines[id].color,color);assert.equal(r.directedSegments.length,count-1);assert.equal(preview[id].length,count-1);
 assert.deepEqual(json(r.workspace.stationsPath).map(s=>s.stationId),r.stations.map(s=>s.id));
}
for(const [id,branch,first,second,branchNames] of [['line-11231','line-11231-rifu','岩切','陸前山王',['岩切','新利府','利府']],['line-11104','line-11104-muroran','本輪西','東室蘭',['室蘭','母恋','御崎','輪西','東室蘭']]]){
 const r=routes[id],b=routes[branch],names=r.stations.map(s=>s.ja);assert.equal(names[names.indexOf(first)+1],second);assert.deepEqual(b.stations.map(s=>s.ja),branchNames);assert.ok(branchNames.slice(id==='line-11231'?1:0,id==='line-11231'?3:4).every(n=>!names.includes(n)));assert.ok(neighbors[id].includes(branch)&&neighbors[branch].includes(id));
 for(const ev of evidence.routes[id].pairs){const route=r.stations.some(s=>s.ja===ev.from)&&r.stations.some(s=>s.ja===ev.to)?r:b;const f=route.stations.find(s=>s.ja===ev.from),t=route.stations.find(s=>s.ja===ev.to),seg=route.directedSegments.find(s=>s.fromStationId===f.id&&s.toStationId===t.id);assert.ok(seg&&seg.verified);assert.equal(seg.geometry.length,ev.points);assert.deepEqual(seg.geometry[0],[f.latitude,f.longitude]);assert.deepEqual(seg.geometry.at(-1),[t.latitude,t.longitude]);assert.ok(Math.abs(seg.geometry.slice(1).reduce((sum,p,i)=>sum+distance(seg.geometry[i],p),0)-ev.length)<10,ev.from+'→'+ev.to);}
}
assert.deepEqual(catalog.cards['line-11231-rifu'].ids,['122']);assert.deepEqual(catalog.cards['line-11104-muroran'].ids,['134','143']);for(const [code,id,branch] of [['11231','122','11231-rifu'],['11104','134','11104-muroran'],['11104','143','11104-muroran']])assert.ok(catalog.lines[code].patterns.find(p=>p.id===id).segments.some(s=>s.lineCode===branch));
assert.equal(Object.values(overrides.services).filter(v=>v.color2==='#C84323'&&v.color==='#D0CA94').length,23);
console.log('PASS precise MLIT trunk and branch topology, station IDs, service ownership, RGB and map/transfer consistency');
