'use strict';
const fs=require('node:fs'),z=require('node:zlib'),assert=require('node:assert/strict');
const {distance,validateRoute}=require('./lib/kr-canonical.cjs');
const {bindStopsToShape}=require('./lib/kr-road-binding.cjs');
const base='data/kr/canonical/provincial-gbis-', out='data/kr/generated/routes/';
const read=(id,k)=>JSON.parse(z.gunzipSync(fs.readFileSync(base+'source/'+id+'-'+k+'.json.gz'))).result.gg;
const xy=p=>[Math.atan(Math.sinh(p.lat/6378137))*180/Math.PI,p.lon/6378137*180/Math.PI];
const letters='에이 비 씨 디 이 에프 지 에이치 아이 제이 케이 엘 엠 엔 오 피 큐 알 에스 티 유 브이 더블유 엑스 와이 지'.split(' ');
const ko=s=>s.replace(/[A-Za-z]/g,c=>letters[c.toUpperCase().charCodeAt(0)-65]);
const routes=[];
function journey(id,dir,stations,geometry,evidence){
 const jid=id+'-'+dir,name=stations.at(-1).ko+' 방면';
 return {id:jid,patternId:jid,directionId:dir,patternName:{ko:name},tripIds:[jid],stations,geometry,geometryEvidence:evidence,
 directedSegments:stations.slice(1).map((s,i)=>({fromStationId:stations[i].id,toStationId:s.id,geometry:geometry.slice(stations[i].geometryIndex,s.geometryIndex+1)})),
 service:{id:jid,nameKo:name,stops:stations.map(s=>s.id)}};
}
const common={schemaVersion:2,countryId:'kr',regionId:'gyeonggi',regionKo:'경기도',releaseStatus:'verified',geometryReady:true,canonicalContract:'kr-canonical-v1'};
for(const rid of ['216000045','234001236','234001246','234001426']){
 const data=read(rid,'detail'),line=data.route,geom=read(rid,'geometry'),id='kr-bus-gbis-'+rid;
 const js=['up','down'].map(dir=>{
  const stops=data[dir].list.filter(s=>String(s.stationTp)!=='6'&&!/\((경유|미정차)\)/.test(s.stationNm));
  const shape=[],sparseEdges=[];
  for(const p of geom[dir+'Line'].list.map(xy)){
   const prev=shape.at(-1);
   if(prev&&distance(prev,p)===0)continue;
   // Preserve the exact source line. Record sparse expressway edges explicitly.
   if(prev&&distance(prev,p)>2){
    assert(distance(prev,p)<3);
    sparseEdges.push({from:prev,to:p,lengthKm:distance(prev,p)});
    shape.push([(prev[0]+p[0])/2,(prev[1]+p[1])/2]);
   }
   shape.push(p);
  }
  const bound=bindStopsToShape(shape,stops.map(s=>({posY:xy(s)[0],posX:xy(s)[1]})),{maximumInitialDistanceKm:8,maximumLegDistanceKm:55});
  const start=bound.indexes[0],geometry=bound.geometry.slice(start,bound.indexes.at(-1)+1);
  const stations=stops.map((s,i)=>({id:'kr-gbis-stop-'+s.stationId,sourceStopId:s.stationId,sourceName:s.stationNm,arsId:s.stationNo,ko:ko(s.stationNm),ja:ko(s.stationNm),kana:ko(s.stationNm),romaji:ko(s.stationNm),latitude:xy(s)[0],longitude:xy(s)[1],geometryIndex:bound.indexes[i]-start,sourceStationOrder:+s.estiSeq}));
  const j=journey(id,dir,stations,geometry,{kind:'gbis-road-polyline',routeId:rid,sourceDirection:dir+'Line',sparseEdges,maximumStopOffsetKm:bound.maximumOffsetKm});
  j.sourcePattern={routeId:rid,direction:dir,boardingStopIds:stops.map(s=>s.stationId),turnSequence:line.turnSeq};
  return j;
 });
 const city=line.adminNm.replace(/^경기도\s*/,''),category='metropolitan_bus';
 routes.push({...common,id,mode:'express_bus',line:{ko:'경기순환버스 '+line.routeNm+'번'},routeNumber:line.routeNm,municipalityKo:city,
 operator:{ko:ko(line.companyNm)},operatorId:'kr-gbis-operator-'+require('node:crypto').createHash('sha256').update(line.companyNm.normalize('NFC')).digest('hex').slice(0,16),
 category,normalizedCategory:category,categoryKo:'경기순환버스',regionalCategory:'경기순환버스',color:'#e4473c',
 verifiedJourneys:js,stations:js[0].stations,geometry:js[0].geometry,
 sourceRefs:[{url:'https://www.gbis.go.kr/gbis2014/schBusAPI.action',sourceDate:'2026-11-01',license:'이용허락범위 제한 없음',attribution:'경기도 경기버스정보',routeId:rid}],
 operationalEvidence:{url:'https://www.gbis.go.kr/gbis2014/schBus.action',checkedAt:'2026-11-01',routeId:rid}});
}
assert.equal(routes.length,4);
for(const route of routes)assert.deepEqual(validateRoute(route),[],route.id);
fs.writeFileSync('data/kr/canonical/zz-gyeonggi-loop-batch.json',JSON.stringify({
 schemaVersion:2,generatedBy:'tools/kr-gyeonggi-extra.cjs',routes
})+'\n');
