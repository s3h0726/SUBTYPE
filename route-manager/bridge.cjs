'use strict';
// Only load the selected trusted SUBTYPE checkout's canonical modules.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const load=p=>require(path.resolve(p));
const {bindStopsToShape}=load('tools/lib/kr-road-binding.cjs');
const {validateRoute}=load('tools/lib/kr-canonical.cjs');
const hash=s=>crypto.createHash('sha256').update(s).digest('hex').slice(0,16);
const alphabet='에이 비 씨 디 이 에프 지 에이치 아이 제이 케이 엘 엠 엔 오 피 큐 알 에스 티 유 브이 더블유 엑스 와이 지'.split(' ');
const ko=s=>String(s||'').normalize('NFC').replace(/APT/gi,'아파트').replace(/[a-z]/ig,c=>alphabet[c.toUpperCase().charCodeAt()-65]);
function bind(shape,stops){
 const points=shape.filter((p,i)=>!i||p[0]!==shape[i-1][0]||p[1]!==shape[i-1][1]);
 if(points.length<=stops.length)throw Error('경로 상세 좌표 부족');
 return bindStopsToShape(points,stops.map(s=>({posY:s.lat,posX:s.lon,guganLen:s.length})),{maximumLegDistanceKm:80});
}
function convert(r){
 const prefix=({GBIS:'gbis',TOPIS:'seoul','춘천 BIS':'chuncheon'})[r.provider]||'rm-'+r.regionId;
 const rid='kr-bus-'+prefix+'-'+(/^[0-9]+$/.test(r.id)?r.id:hash(r.provider+r.id));
 const all=r.combined?.length?bind(r.combined,r.dirs.flatMap(d=>d.stops)):null;
 let offset=0;
 const verifiedJourneys=r.dirs.map((d,i)=>{
  const bound=all||bind(d.path,d.stops);
  const indexes=bound.indexes.slice(offset,offset+d.stops.length);
  if(all)offset+=d.stops.length;
  const geometry=bound.geometry.slice(indexes[0],indexes.at(-1)+1);
  const stations=d.stops.map((s,n)=>{
   const name=ko(s.name);
   return {id:'kr-'+prefix+'-stop-'+s.id,sourceStopId:s.id,sourceName:s.name,ko:name,ja:name,kana:name,romaji:name,
    latitude:s.lat,longitude:s.lon,geometryIndex:indexes[n]-indexes[0],sourceStationOrder:n+1};
  });
  const id=rid+'-direction-'+(i+1),pattern=stations.at(-1).ko+' 방면';
  return {id,patternId:id,directionId:'direction-'+(i+1),sourceDirection:d.direction,patternName:{ko:pattern},
   tripIds:[r.id+':'+d.direction],stations,geometry,geometryEvidence:{kind:r.estimate?'reviewed-estimate':'official-road-polyline',url:d.extra||r.url},
   directedSegments:stations.slice(1).map((s,n)=>({fromStationId:stations[n].id,toStationId:s.id,geometry:geometry.slice(stations[n].geometryIndex,s.geometryIndex+1)})),
   service:{id,nameKo:pattern,stops:stations.map(s=>s.id)}};
 });
 const category=/마을/.test(r.kind)?'village_bus':/농어촌/.test(r.kind)?'rural_bus':/광역|직행좌석/.test(r.kind)?'metropolitan_bus':/고속|시외|급행/.test(r.kind)?'express_bus':/공항|똑버스|수요응답/.test(r.kind)?'other_bus':'city_bus';
 const mode=category==='village_bus'?category:['express_bus','metropolitan_bus'].includes(category)?'express_bus':'bus';
 const route={schemaVersion:2,id:rid,countryId:'kr',mode,regionId:r.regionId,regionKo:r.region,municipalityKo:r.city,
  operatorId:'kr-'+prefix+'-operator-'+hash(r.operator),operator:{ko:ko(r.operator)},routeNumber:r.no,originalRouteNumber:r.no,
  line:{ko:r.name||ko(r.city||r.region)+' '+r.no+'번'},category,normalizedCategory:category,categoryKo:r.kind,regionalCategory:r.kind,color:r.color,
  releaseStatus:'verified',geometryReady:true,verifiedJourneys,stations:verifiedJourneys[0].stations,geometry:verifiedJourneys[0].geometry,
  sourceRefs:[{url:r.url,license:r.license,retrievedAt:r.time,sourceDate:r.sourceDate||r.time,routeId:r.id,attribution:r.provider},
    ...r.dirs.filter(d=>d.extra).map(d=>({url:d.extra,license:'ODbL © OpenStreetMap contributors',retrievedAt:r.time}))],
  operationalEvidence:{url:r.url,checkedAt:r.sourceDate||r.time,routeId:r.id,...r.schedule},turn:r.turn};
 const errors=validateRoute(route);
 if(errors.length)throw Error(errors.join(', '));
 return route;
}
async function verify(ids){
 const {buildTypingModel}=await import(require('node:url').pathToFileURL(path.resolve('js/typing-model.js')));
 const {decode}=load('tools/lib/kr-payload.cjs');
 const catalog=load('data/kr/generated/index.json');
 for(const id of ids){
  const x=catalog.routes.find(x=>x.id===id);
  const r=decode(load(x.lazySource)).route;
  if(r.id!==id||validateRoute(r).length||x.line.ko!==r.line.ko)throw Error('카탈로그 불일치');
  for(const j of r.verifiedJourneys)for(const s of j.stations)
   if(!x.searchStations.includes(s.ko)||!buildTypingModel(s.ko).inputText)throw Error('검색·타이핑 실패');
 }
}
function processOne(input){
 try{return JSON.stringify(convert(input))}catch(e){return JSON.stringify({error:e.message})}
}
if(process.argv.includes('--stream')){
 const lines=require('node:readline').createInterface({input:process.stdin,crlfDelay:Infinity});
 lines.on('line',line=>process.stdout.write(processOne(JSON.parse(line))+'\n'));
}else{
 const input=JSON.parse(fs.readFileSync(0,'utf8'));
 if(input.verify)verify(input.verify).catch(()=>{process.exitCode=1});
 else process.stdout.write(processOne(input));
}
