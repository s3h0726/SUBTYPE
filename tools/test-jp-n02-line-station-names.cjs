'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8'),json=p=>JSON.parse(read(p));
const audit=json('data/source-audit/jp-n02-25-route-station-name-repair.json');
const manifest=json('data/japan-route-station-names.json');
const lite=JSON.parse(read('js/japan-lite-index.js').split('window.TRT_JAPAN_LITE_INDEX=')[1].trim().replace(/;\s*$/,''));
const context=vm.createContext({});vm.runInContext(read('js/japan-route-station-name-patch.js'),context);
const repoSource=read('js/rail-data-repository.js').replace(/^export\s+/gm,'');
vm.runInContext(repoSource+'\n;globalThis.repo=railDataRepository;',context);
const getRoute=id=>json('data/generated/routes/'+id+'.json').route;
const routes=new Map(),checks=[];
for(const f of audit.changes){
 const expected=manifest.routes[f.routeId]?.[f.stationId];assert.equal(expected?.ja,f.ja);assert.equal(expected?.ko,f.ko);
 const card=lite.routes.find(r=>r.id===f.routeId);
 assert.ok(card?.searchStations.includes(f.ja),f.routeId+' stale lite index');
 assert.ok(card.lazySource.includes('data/generated/routes/'+f.routeId+'.json'),f.routeId+' stale lazy source');
 if(!routes.has(f.routeId))routes.set(f.routeId,getRoute(f.routeId));
 const route=routes.get(f.routeId),stop=route.stations.find(s=>String(s.stationMasterId||s.id)===f.stationId);
 assert.ok(stop,f.routeId+' '+f.stationId);
 assert.equal(stop.ja,f.ja);assert.equal(stop.ko,f.ko);
 const stale={id:stop.id,stationMasterId:f.stationId,ja:f.beforeJa,ko:f.beforeKo,geometryIndex:stop.geometryIndex,latitude:stop.latitude,longitude:stop.longitude,stationCode:stop.stationCode};
 const repaired=context.TRT_APPLY_JAPAN_ROUTE_STATION_NAMES({id:f.routeId,countryId:'jp',stations:[stale],directions:[{stops:[stale]}]});
 const actual=repaired.stations[0];
 assert.equal(actual.ja,f.ja);assert.equal(actual.ko,f.ko);assert.equal(repaired.directions[0].stops[0].ja,f.ja);
 for(const key of ['id','stationMasterId','geometryIndex','latitude','longitude','stationCode'])assert.equal(actual[key],stale[key],key);
 assert.equal(stale.ja,f.beforeJa,'must not mutate input station');
 checks.push(f);
}
context.repo.configure({lines:[...routes.values()].map(r=>({...r,countryId:'jp'}))});
for(const f of checks){
 const resolved=context.repo.resolveRoute({...routes.get(f.routeId),countryId:'jp'});
 const stop=resolved.stations.find(s=>String(s.stationMasterId||s.id)===f.stationId);
 assert.equal(stop.ja,f.ja);assert.equal(stop.ko,f.ko);
}
assert.equal(checks.length,138);assert.equal(routes.size,93);
console.log(JSON.stringify({status:'PASS',routeLocalStationLabels:checks.length,actualRouteFiles:routes.size,excluded:audit.excluded.length}));
