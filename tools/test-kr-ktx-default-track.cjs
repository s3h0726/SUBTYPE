const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const record=require('../data/kr/physical/ktx-gyeongbu-display.json');
const {geometry}=require('../js/map-route-picker.js');
const map=vm.runInNewContext(fs.readFileSync(__dirname+'/../js/ktx-gyeongbu-map-display.js','utf8').replace(/\bexport\s+/g,'')+'\nmapOnlyKtxJourneySegments');
const n=record.tracks.daejeonToDongdaegu.geometry,s=record.tracks.dongdaeguToBusan.geometry;
const points={'대전':n[0],'김천(구미)':[36.1135,128.179],'동대구':s[0],'경주':record.tracks.gyeongjuToBusan.geometry[0],'울산':[35.551,129.139],'부산':s.at(-1),'구포':[35.205,128.997],'서대구':[35.881,128.54]};
const route={countryId:'kr',mode:'high_speed_rail'};
function journey(names,train='KTX'){
 const stations=names.map(ko=>({ko,id:ko}));
 return {patternName:{ko:train},stations,directedSegments:names.slice(1).map((to,i)=>({
  fromStationId:names[i],toStationId:to,geometry:[points[names[i]],points[to]]
 }))};
}
for(const names of [['대전','동대구','부산'],['대전','김천(구미)','동대구','경주','울산','부산'],['대전','동대구','울산','부산']]){
 for(const order of [names,names.slice().reverse()])test(order.join(' → '),()=>{
  const j=journey(order),before=JSON.stringify(j);
  const display=map(route,j,record);
  assert.ok(display.every(seg=>seg.geometry.length>40&&seg.gameMapVisualCorrection));
  const preview=geometry({...route,...j,mapDisplaySegments:display});
  assert.equal(JSON.stringify(preview),JSON.stringify(display.map(seg=>seg.geometry)));
  assert.equal(JSON.stringify(j),before);
 });
}
test('special sections retain source tracks',()=>{
 for(const names of [['동대구','구포','부산'],['대전','서대구','동대구']])
  assert.equal(map(route,journey(names),record),null);
 assert.equal(map(route,journey(['대전','동대구'],'SRT'),record),null);
 assert.equal(map(route,journey(['동대구','부산'],'KTX 구포 경유'),record),null);
});
test('equal distance does not exempt a displaced track',()=>{
 const j=journey(['대전','동대구']);
 j.directedSegments[0].geometry=n.map((p,i)=>i===150?[p[0]+0.003,p[1]]:p);
 assert.equal(map(route,j,record)[0].geometry[150][0],n[150][0]);
});
