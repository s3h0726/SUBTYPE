'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const unpack=(p,k)=>JSON.parse(read(p).split(k)[1].trim().replace(/;\s*$/,''));
const catalog=unpack('js/nationwide-service-catalog.js','window.TRT_NATIONWIDE_SERVICE_CATALOG=');
const lite=unpack('js/japan-lite-index.js','window.TRT_JAPAN_LITE_INDEX=');
const all=Object.values(catalog.lines).flatMap(l=>l.patterns||[]);
assert.ok(all.length>=2571);
const expected=new Map([['北斗','호쿠토'],['おおぞら','오조라'],['サフィール踊り子','사피르 오도리코'],['日光','닛코'],['しおかぜ','시오카제'],['快速特急','쾌속특급'],['ライナー','라이너']]);
for(const [ja,ko] of expected){const entries=all.filter(p=>p.type.ja===ja);assert.ok(entries.length,ja);assert.ok(entries.every(p=>p.type.ko===ko),ja);}
assert.ok(all.every(p=>p.segments.every(s=>s.lineCode!=='11512'||s.stations.every(x=>x[0]!=='池の浦シーサイド'))));
const routeIds=['11508','99530','11510','11512','11411','99511'];
const routes=routeIds.map(id=>({...JSON.parse(read('data/generated/routes/line-'+id+'.json')).route,countryId:'jp'}));
const setoshi=routes.at(-1).stations.find(s=>s.id==='station-3001218');
assert.equal(setoshi.ja,'瀬戸市');assert.equal(setoshi.ko,'세토시');assert.equal(setoshi.canonicalStationNames.ja,'新瀬戸');
const card=lite.routes.find(r=>r.id==='line-99511');assert.ok(card.searchStations.includes('瀬戸市'));assert.ok(card.lazySource.includes('data/generated/routes/line-99511.json'));
const app=read('js/app.js'),resolver=read('js/service-route-resolver.js').replace(/\bexport\s+/g,'');
const extract=(a,b)=>{const i=app.indexOf(a),j=app.indexOf(b,i+1);assert.ok(i>=0&&j>i,a);return app.slice(i,j)};
const api=new Function('builtin','globalThis',resolver+'\n'+extract('const jpCatalogNameCache=','// TrainLCD line IDs')+'\n'+extract('function resolvedJrCatalogSegments(','// A limited express')+'\n'+extract('function catalogConnectedSegments(','function resolveOperatingChoice(')+'\nreturn {catalogPatternChoice,buildCatalogResolved};')(routes,{TRT_NATIONWIDE_SERVICE_CATALOG:catalog});
let count=0;
for(const [id,from,to,stops] of [['103','名古屋','鳥羽',17],['872','亀山','鳥羽',19],['1082','名古屋','瀬戸口',13]]){
 const pattern=all.find(p=>p.id===id);assert.ok(pattern,id);
 const home=routes.find(r=>r.id==='line-'+pattern.segments[0].lineCode);
 for(const reverse of [false,true]){
  const choice=api.catalogPatternChoice(home,pattern,reverse);
  assert.equal(choice.catalogUnavailableReason,null,id);
  const x=api.buildCatalogResolved(choice);
  assert.equal(x.route.stations[0].ja,reverse?to:from);
  assert.equal(x.route.stations.at(-1).ja,reverse?from:to);
  assert.equal(x.service.stops.length,stops);
  assert.equal(x.direction,'forward');
  assert.ok(x.route.geometry.length>100);
  count++;
 }
}
console.log(JSON.stringify({status:'PASS',catalogEntries:all.length,repairedDirections:count}));
