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
// Centre points guide game course selection only. They are not DRT boundaries.
const areas=[
 ['파주','운정',37.724,126.751],['파주','교하',37.725,126.716],['파주','광탄',37.776,126.852],['파주','탄현',37.802,126.717],
 ['안산','대부도',37.243,126.585],['평택','고덕',37.046,127.04],['평택','서탄',37.108,127.036],['평택','현덕',36.968,126.922],
 ['수원','광교',37.291,127.05],['수원','고색',37.25,126.98],['수원','금곡',37.274,126.953],
 ['고양','식사',37.677,126.812],['고양','향동',37.6,126.893],['고양','덕은',37.577,126.871],
 ['화성','동탄',37.199,127.096],['화성','향남',37.13,126.918],['화성','봉담',37.218,126.955],['화성','남양',37.208,126.817],
 ['김포','고촌',37.603,126.77],['김포','풍무',37.609,126.725],['양주','옥정',37.82,127.091],['양주','회천',37.82,127.048],
 ['하남','위례',37.477,127.153],['하남','감일',37.507,127.157],['안성','공도',37.0,127.173],['안성','죽산',37.078,127.424],
 ['이천','장호원',37.116,127.617],['이천','마장',37.248,127.357],['이천','신둔',37.307,127.405],
 ['부천','고강',37.528,126.817],['부천','옥길',37.467,126.823],['광주','곤지암',37.35,127.346],['광주','초월',37.375,127.299],
 ['광주','태전',37.39,127.229],['의정부','민락',37.747,127.096],['광명','일직',37.418,126.884],['광명','소하',37.448,126.884],
 ['여주','가남',37.201,127.545],['여주','흥천',37.332,127.542],['여주','금사',37.393,127.532]
].map(([city,name,lat,lon])=>({city,name,center:[lat,lon],options:[]}));
for(const file of fs.readdirSync('data/kr/canonical').sort().filter(f=>/^provincial-gbis-.*-batch.json$/.test(f))){
 const batch=JSON.parse(fs.readFileSync('data/kr/canonical/'+file));
 for(const r of batch.routes)for(const j of r.verifiedJourneys){
  const s=j.stations;
  for(const a of areas){
   if(!s.some(p=>p.ko.includes(a.name)&&distance(a.center,[p.latitude,p.longitude])<2.5))continue;
   for(let i=0;i<s.length-3;i++){
    if(distance(a.center,[s[i].latitude,s[i].longitude])>2.1)continue;
    for(let k=i;k<Math.min(i+9,s.length);k++){
     if(distance(a.center,[s[k].latitude,s[k].longitude])>2.3)break;
     if(k-i<3)continue;
     const part=s.slice(i,k+1),names=new Set(part.map(p=>p.ko));
     if(names.size!==part.length||!part.some(p=>p.ko.includes(a.name)))continue;
     const score=part.length+part.filter(p=>p.ko.includes(a.name)).length*.4-part.reduce((v,p)=>v+distance(a.center,[p.latitude,p.longitude])*.25,0);
     a.options.push({score,j,r,part});
    }
   }
  }
 }
}
const taken=new Set();
for(const a of areas){
 let count=0;
 for(const {j,r,part} of a.options.sort((x,y)=>y.score-x.score)){
  if(part.filter(p=>taken.has(p.ko)).length>part.length*.35)continue;
  const start=part[0].geometryIndex,end=part.at(-1).geometryIndex,geometry=j.geometry.slice(start,end+1);
  if(geometry.some(p=>distance(a.center,p)>2.6))continue;
  part.forEach(p=>taken.add(p.ko));
  const n=++count,id='kr-bus-ddok-'+Array.from(a.city+a.name,c=>c.codePointAt(0).toString(16)).join('-')+'-'+n;
  const stations=part.map(p=>({...p,geometryIndex:p.geometryIndex-start}));
  const trip=journey(id,j.directionId,stations,geometry,{kind:'game-course-gbis-subset',sourceJourneyId:j.id,start,end});
  const label=a.city+' '+a.name+' '+n+'코스';
  routes.push({...common,id,mode:'bus',municipalityKo:a.city+'시',line:{ko:'경기 똑버스 '+label+' (가상)'},routeNumber:label,operator:{ko:'똑버스 (게임용)'},operatorId:'kr-ddok-game',
   category:'other_bus',normalizedCategory:'other_bus',categoryKo:'똑버스',regionalCategory:'똑버스',color:'#008879',
   dataKind:'game-simulation',serviceNote:'수요응답형 버스 체험용 가상 코스입니다. 실제 호출 경로와 다릅니다.',
   verifiedJourneys:[trip],stations,geometry,sourceRefs:r.sourceRefs,
   operationalEvidence:{...r.operationalEvidence,scope:'source bus segment only'},simulation:true});
  if(n===2)break;
 }
 if(!count)console.log('skip',a.name);
}
assert.equal(routes.length,80);
for(const route of routes)assert.deepEqual(validateRoute(route),[],route.id);
fs.writeFileSync('data/kr/canonical/zz-gyeonggi-loop-ddok-batch.json',JSON.stringify({
 schemaVersion:2,generatedBy:'tools/kr-gyeonggi-extra.cjs',routes
})+'\n');
