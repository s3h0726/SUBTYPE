'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),vm=require('node:vm');
const source=fs.readFileSync('js/route-renderer.js','utf8');
const bundle=fs.readFileSync('js/app.bundle.js','utf8');
for(const code of [source,bundle]){
  assert.doesNotMatch(code,/busLocalTravel|busControls|busRefresh|SUBTYPE_OSRM_URL|subtype\.bus\.match/);
  assert.match(code,/travel=travelGeometry\(route\);\s*if\(!travel\)return false;[\s\S]*?const points=travel\.points;/);
}
const geometry=vm.runInNewContext('('+source.slice(source.indexOf('function travelGeometry'),source.indexOf('\n}',source.indexOf('function travelGeometry'))+2)+')');
const points=[[37,127],[37.00001,127.00001],[37.00002,127],[37.001,127.001]];
for(const mode of ['bus','village_bus','express_bus']){
  const route={countryId:'kr',geometryReady:true,mode,stations:[{id:'a'},{id:'b'}],
    directedSegments:[{geometryStatus:'ready',fromStationId:'a',toStationId:'b',geometry:structuredClone(points)}]};
  const travel=geometry(route);
  assert.deepEqual(JSON.parse(JSON.stringify(travel.points)),points);
  assert.deepEqual(Array.from(travel.offsets),[0,3]);
}
