'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const read=file=>fs.readFileSync(file,'utf8');
const context=vm.createContext({window:{},countryId:'jp',operatorFilter:'all',routeCategoryMatches:()=>true,
  sortJapaneseRouteCards:r=>r,searchVariants:q=>[q],normalize:s=>s,query:'',$:()=>({value:context.query})});
vm.runInContext(read('js/japan-lite-index.js'),context);
const {routes}=context.window.TRT_JAPAN_LITE_INDEX;
const boundaries={
 'shinkansen-hokuriku':['上越妙高'],'line-11416':['猪谷'],'line-11409':['南小谷'],'line-11710':['児島'],
 'line-11415':['敦賀','大聖寺'],'line-11421':['越前花堂'],'line-11407':['豊野'],'line-99403':['篠ノ井'],
 'line-99108':['五稜郭'],'line-99323':['鹿島サッカースタジアム（臨）'],'line-11808':['若井']
};
const bundle=read('js/app.bundle.js');
const moduleSource=read('js/japan-operators.js').replace(/\r\n/g,'\n').replace(/\bexport /g,'');
assert(bundle.replace(/\r\n/g,'\n').includes(moduleSource));
vm.runInContext(moduleSource,context);
for(const name of ['operatorKey','filteredRoutes','searchable']){
  vm.runInContext(bundle.split('\n').find(line=>line.startsWith('function '+name+'(')),context);
}
context.routes=routes.map(r=>context.withJapanOperators(r));
let changed=0;
for(const [i,raw] of routes.entries()){
  const r=context.routes[i];
  const payload=require('../'+raw.lazySource.split('?')[0]);
  const full=payload.routes?.find(t=>t.id===r.id)||payload.route||payload;
  assert.equal(full.id,r.id);
  const detail=context.withJapanOperators({countryId:'jp',...full});
  if(!boundaries[r.id]){
    assert.equal(raw,r);
    assert.equal(detail.operator,full.operator);
    continue;
  }
  changed++;
  for(const station of boundaries[r.id])assert(full.stations.some(s=>s.ja===station),r.id+' '+station);
  assert.equal(r.operatorId,raw.operatorId);
  assert.equal(detail.operator.ko,r.operator.ko);
  assert.equal(detail.stations,full.stations);
  assert.equal(detail.geometry,full.geometry);
  assert.equal(r.operatorIds.length,boundaries[r.id].length+1);
  assert.equal(new Set(r.operatorIds).size,r.operatorIds.length);
  assert.equal(context.withJapanOperators(r).operator.ko,r.operator.ko);
  assert.equal(context.withJapanOperators({...raw,countryId:'kr'}).operator,raw.operator);
  for(const opt of context.japanOperatorOptions(r)){
    context.operatorFilter=opt.operatorId;
    for(const lang of ['ko','ja','en']){
      context.query=opt.operator[lang];
      assert(context.query && context.filteredRoutes().includes(r),r.id+' '+context.query);
    }
  }
}
assert.equal(changed,Object.keys(boundaries).length);
context.query='';
context.operatorFilter='hapi-line-fukui';
assert.deepEqual(Array.from(context.filteredRoutes(),r=>r.id).sort(),['line-11415','line-11421','line-hapi']);
console.log('PASS',routes.length,'Japanese routes,',changed,'multi-operator cards, filters, search and detail payloads');
