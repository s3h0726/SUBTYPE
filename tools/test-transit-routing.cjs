'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {clipPathToBounds}=require('../js/map-route-picker.js');
const context=vm.createContext({hongKongTransferAllowed:()=>true});
for(const file of ['custom-shortest-path','free-drive']){
  const source=fs.readFileSync(path.join(__dirname,'..','js',file+'.js'),'utf8')
    .replace(/^import[^\n]*\n/gm,'').replace(/^export /gm,'');
  vm.runInContext(source,context);
}
const plan=vm.runInContext('planFreeDriveJourney',context);
test('map culling preserves crossing track portions without joining unrelated segments',()=>{
  const bounds={south:0,north:2,west:0,east:2};
  assert.deepEqual(clipPathToBounds([[1,-1],[1,3]],bounds),[[[1,0],[1,2]]]);
  assert.deepEqual(clipPathToBounds([[4,0],[4,2]],bounds),[]);
  assert.deepEqual(clipPathToBounds([[1,1],[1,3],[3,3],[3,1],[1,1]],bounds),
    [[[1,1],[1,2]],[[2,1],[1,1]]]);
});
const point=(id,ko,latitude,longitude)=>({id,ko,latitude,longitude});
function network(){
  const a=point('a','기점',35,139),d=point('d','종점',35,139.02);
  const l=point('l','우회',35.1,139.01),x=point('x','환승 A',35,139.01),y={...x,id:'y',ko:'환승 B'};
  const routes=[{id:'long',stations:[a,l,d]},{id:'first',stations:[a,x]},{id:'second',stations:[y,d]}].map(route=>({...route,countryId:'jp'}));
  const key=s=>s.id==='y'?'x':s.id,graph=new Map();
  for(const route of routes){
    route.stations.forEach((station,index)=>{
      const id=key(station);
      if(!graph.has(id))graph.set(id,{stationsByRoute:new Map(),edges:[]});
      graph.get(id).stationsByRoute.set(route.id,{station,index,route});
    });
    for(let i=0;i<route.stations.length-1;i++){
      const from=route.stations[i],to=route.stations[i+1];
      graph.get(key(from)).edges.push({to:key(to),route,routeId:route.id,index:i+1,direction:1,station:to});
    }
  }
  return graph;
}
test('distance and minimum-transfer plans choose different valid adjacent services',()=>{
  const graph=network(),origin={key:'a',routeId:'long',index:0};
  const shortest=plan(graph,origin,'d',{objective:'distance'});
  const fewest=plan(graph,origin,'d',{objective:'transfers'});
  assert.deepEqual(Array.from(shortest.edges,e=>e.routeId),['first','second']);
  assert.equal(shortest.transferCount,2);
  assert.deepEqual(Array.from(fewest.edges,e=>e.routeId),['long','long']);
  assert.equal(fewest.transferCount,0);
  assert(shortest.distanceMeters<fewest.distanceMeters);
  assert.equal(graph.get('x').stationsByRoute.get('first').station.ko,'환승 A');
  assert.equal(graph.get('x').stationsByRoute.get('second').station.ko,'환승 B');
});
test('planner does not invent reverse edges or unreachable connections',()=>{
  const graph=network();
  assert.equal(plan(graph,{key:'d',routeId:'long',index:2},'a'),null);
  assert.equal(plan(graph,{key:'a',routeId:'long',index:0},'unknown'),null);
});
