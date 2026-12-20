'use strict';
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib'),crypto=require('node:crypto'),{pathToFileURL}=require('node:url');
const {validateRoute}=require('./lib/kr-canonical.cjs'),{airportFields}=require('./lib/kr-airport-catalog.cjs');
const {compile:compileGbis}=require('./kr-provincial-gbis-build.cjs'),{compile:compileIncheon}=require('./kr-incheon-build.cjs');
const {compilePattern}=require('./kr-city-build.cjs'),cityModel=require('./lib/kr-city-model.cjs');
const {compileCandidate:compileSeoul}=require('./kr-bus-recover-topis.cjs');
const {parseAllocations,compilePattern:compileJeju}=require('./kr-jeju-build.cjs');
const {parse:parseBusan,readCached:readBusan}=require('./kr-bis-busan-collect.cjs');
const {getId:cityId,number:cityNumber,registeredIds:cityRegisteredIds}=require('./kr-bis-city-collect.cjs');
const {existingIds}=require('./kr-bis-append-collect.cjs');
const {MODES,REGIONS,regionByName,sha,readJson,readCached,sourceRef,numberKey,comparable,duplicateEvidence,readPublicRoute,compileTsbis}=require('./lib/kr-bis-append.cjs');
const SNAPSHOT='20261220',sourceDir=`data/kr/canonical/bis-append-source-${SNAPSHOT}`,batchPath=`data/kr/canonical/bis-append-${SNAPSHOT}-batch.json`,reportPath=`reports/kr-bis-append-${SNAPSHOT}.json`;
const check=(value,message)=>{if(!value)throw Error(message)};
function args(argv){const get=k=>{const i=argv.indexOf(k);if(i<0||!argv[i+1])throw Error('Missing '+k);return path.resolve(argv[i+1])};return{base:get('--base'),out:get('--out'),cache:get('--cache')}}
function write(root,relative,value){
 const file=path.join(root,relative);fs.mkdirSync(path.dirname(file),{recursive:true});
 if(fs.existsSync(file))throw Error('OUTPUT_EXISTS:'+relative);
 fs.writeFileSync(file,(typeof value==='string'?value:JSON.stringify(value,null,2))+'\n');
}
const time=s=>/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(String(s||''));
const evidencePath=record=>sourceDir+'/'+record.key+'.json.gz';
function evidenceBody(record){
 if(record.key.startsWith('incheon-')){
  const pick=(obj,fields)=>Object.fromEntries(fields.filter(k=>Object.hasOwn(obj||{},k)).map(k=>[k,obj[k]]));
  const data=record.data;
  return{tbAdmBusstopVO:pick(data.tbAdmBusstopVO,['routeid','routeno','compnm']),viaStopList:(data.viaStopList||[]).map(s=>pick(s,['routeid','bstopid','nodenm','lat','lng','pathseq','dircd','compnm'])),vertexList:(data.vertexList||[]).map(v=>pick(v,['dircd','lat','lng','pathseq','seq','linkid']))};
 }
 if(record.key.startsWith('gbis-')&&record.key.endsWith('-detail')){
  const data=record.data,gg=data.result.gg;
  return{success:data.success,result:{gg:{route:gg.route,routeTypeCd:gg.routeTypeCd,up:gg.up,down:gg.down},estimateTime:data.result.estimateTime}};
 }
 if(record.key.startsWith('sejong-')&&record.key.endsWith('-detail')){
  return{busRouteDetailList:record.data.busRouteDetailList,busRouteDetailMapVoList:record.data.busRouteDetailMapVoList};
 }
 return record.data;
}
function prepare(record,license,attribution){
 const subset=evidenceBody(record),bytes=Buffer.from(JSON.stringify(subset)),localFile=evidencePath(record);
 const ref={...sourceRef(record,localFile,license,attribution),evidenceSha256:sha(bytes),evidenceScope:'정류장·노선형상·운행 근거로 제한한 공식 응답'};
 return{record,bytes,localFile,ref};
}
function addEvidence(out,prepared){
 for(const item of prepared){
  const file=path.join(out,item.localFile);fs.mkdirSync(path.dirname(file),{recursive:true});
  if(fs.existsSync(file))throw Error('DUPLICATE_EVIDENCE_FILE:'+item.localFile);
  fs.writeFileSync(file,zlib.gzipSync(item.bytes));
 }
}
function verifyGbis(row,cache){
 const records=['detail','geometry'].map(k=>readCached(cache,`gbis-${row.routeId}-${k}`));
 const prepared=records.map(r=>prepare(r,'이용허락범위 제한 없음','경기도 경기버스정보'));
 const raw=records[0].data,info=raw.result?.gg?.route;
 check(raw.success&&records[1].data.success&&info,'OFFICIAL_RESPONSE_UNAVAILABLE');
 check(info.routeId===row.routeId&&info.routeNm===row.routeNm&&info.adminNm===row.adminNm,'OFFICIAL_INVENTORY_DETAIL_MISMATCH');
 check((time(info.upFirstTime)&&time(info.upLastTime))||(time(info.downFirstTime)&&time(info.downLastTime)),'CURRENT_TIMETABLE_MISSING');
 check(!/^4[123]$/.test(String(raw.result.gg.routeTypeCd||row.routeTp)),'INTERCITY_REQUIRES_SEPARATE_SOURCE');
 const result=compileGbis(row,{read:(id,kind)=>records[kind==='detail'?0:1].data,sourceRefs:prepared.map(x=>({...x.ref,licenseUrl:'https://www.data.go.kr/data/15080662/openapi.do'})),geometryFile:prepared[1].localFile,checkedAt:records[0].source.retrievedAt});
 const expected=['up','down'].filter(dir=>(raw.result.gg[dir]?.list||[]).filter(s=>String(s.stationTp)!=='6'&&!/\((경유|미정차)\)/.test(s.stationNm)).length>1);
 check(expected.length===result.route.verifiedJourneys.length&&expected.every(dir=>result.route.verifiedJourneys.some(j=>j.directionId===dir)),'OFFICIAL_DIRECTION_INCOMPLETE:'+JSON.stringify(result.failed));
 return{route:result.route,prepared};
}
function verifyIncheon(row,cache){
 const record=readCached(cache,'incheon-'+row.routeid+'-detail');
 check(record.data.tbAdmBusstopVO?.routeid===row.routeid,'OFFICIAL_ROUTE_ID_MISMATCH');
 check(time(row.first_tm)&&time(row.last_tm),'CURRENT_TIMETABLE_MISSING');
 const prepared=[prepare(record,'공개 버스 운행 사실정보; 인천광역시 공공데이터 이용 조건','인천광역시 버스정보시스템')];
 const result=compileIncheon(row,record.data,prepared[0].ref);
 check(!result.directions.length,'OFFICIAL_DIRECTION_INCOMPLETE:'+JSON.stringify(result.directions));
 result.route.originalRouteNumber=row.routeno;
 result.route.operationalEvidence={...result.route.operationalEvidence,routeId:row.routeid,firstTime:row.first_tm,lastTime:row.last_tm};
 return{route:result.route,prepared};
}
function verifyTsbis(row,operator,cache){
 const kinds=['stations','line','timetables'],records=kinds.map(k=>readCached(cache,'tsbis-'+row.routeId+'-'+k));
 check(records.every(r=>r.data.success===true&&Array.isArray(r.data.data)),'OFFICIAL_RESPONSE_UNAVAILABLE');
 const prepared=records.map(r=>prepare(r,'공공데이터 사실정보 추출; 동일 제공기관 공개 노선·정류소 데이터 이용허락범위 제한 없음','한국교통안전공단 광역버스정보시스템'));
 const refs=prepared.map(x=>({...x.ref,licenseUrl:'https://www.data.go.kr/data/15105964/fileData.do'}));
 refs.push({url:operator.url,retrievedAt:operator.retrievedAt,license:'공개 운행정보의 운영사 사실정보 추출',attribution:'한국교통안전공단',matchedSourceRouteId:row.routeId});
 return{route:compileTsbis(row,operator,...records.map(r=>r.data.data),refs),prepared};
}
function verifyCity(city,row,selected,cache){
 const id=cityId(city,row),records=selected.kinds.map(k=>readCached(cache,city+'-'+id+'-'+k));
 const prepared=records.map(r=>prepare(r,'공개 버스 운행 사실정보; 제공 지자체 공공데이터 이용 조건',REGIONS[city]+' 공식 버스정보시스템'));
 const data=Object.fromEntries(selected.kinds.map((kind,i)=>[kind,records[i].data])),failed=[];
 if(city==='ulsan')check(time(row.firsttime)&&time(row.lasttime),'CURRENT_TIMETABLE_MISSING');
 if(city==='sejong')check(/^\d{4}$/.test(String(row.start_time||'').trim())&&/^\d{4}$/.test(String(row.end_time||'').trim()),'CURRENT_TIMETABLE_MISSING');
 const info=compilePattern(city,row,(_id,kind)=>data[kind],selected.evidence,failed);
 check(!failed.length,'OFFICIAL_DIRECTION_INCOMPLETE:'+JSON.stringify(failed));
 if(city==='daegu'){
  const dirs=[...new Set(data.stops.body.map(s=>String(s.moveDir)))];
  check(dirs.every(dir=>info.patterns.some(j=>String(j.directionId)===dir)),'OFFICIAL_DIRECTION_INCOMPLETE');
  check(String(data.info.body.routeNo)===String(row.routeNo),'OFFICIAL_ROUTE_NUMBER_CHANGED');
 }
 const refs=prepared.map(x=>x.ref);
 if(selected.evidence?.source)refs.push(selected.evidence.source);
 const operator=String(info.operator).trim(),route=cityModel.route({prefix:city,id,regionId:city,regionKo:REGIONS[city],name:REGIONS[city].replace(/광역시|특별자치시/,'')+' '+info.number+'번',operator,operatorKey:crypto.createHash('sha256').update(operator).digest('hex').slice(0,14),journeys:info.patterns,category:info.category,categoryKo:info.categoryKo,mode:info.mode,sources:refs,sourceRouteIds:[id],extra:{routeNumber:info.number,originalRouteNumber:info.number,municipalityKo:REGIONS[city]}});
 route.operationalEvidence={...route.operationalEvidence,routeId:id,sourceInventory:'현행 공식 노선 목록',...(selected.evidence?.identity?{operatorEvidence:selected.evidence.identity}:{})};
 return{route,prepared};
}
function verifySeoul(row,selected,cache,officialSources){
 const id=row.routeId,records=['geometry','stops'].map(k=>readCached(cache,'seoul-'+id+'-'+k));
 const prepared=records.map(r=>prepare(r,'서울특별시 공공데이터 출처표시','서울특별시 TOPIS'));
 const calls=records[1].data.rows,groups=[];
 for(const stop of [...calls].sort((a,b)=>a.stationOrd-b.stationOrd)){
  if(groups.at(-1)?.dir!==stop.dir)groups.push({dir:stop.dir,stops:[]});
  groups.at(-1).stops.push(stop);
 }
 check(groups.length&&groups.every(g=>g.stops.length>=2),'OFFICIAL_DIRECTION_INCOMPLETE');
 check(calls.every(s=>String(s.routNm)===String(row.routeNumber)),'OFFICIAL_ROUTE_NUMBER_CHANGED');
 const refs=[...officialSources.map(s=>({...s,license:'공공누리 제1유형',localFile:sourceDir+'/'+s.file})),...prepared.map(x=>x.ref)];
 const candidate={id:'kr-bus-seoul-'+id,sourceRouteId:id,routeNumber:row.routeNumber,operatorNamesKo:[selected.operator],sourceRefs:refs};
 const route=compileSeoul(candidate,{rows:records[0].data.rows,fresh:true,sha256:records[0].source.sha256},{rows:calls,fresh:true,sha256:records[1].source.sha256},{sourceRefs:refs,checkedAt:records[1].source.retrievedAt});
 return{route,prepared};
}
function verifyJeju(row,cache,allocations,operatorSource){
 const id=String(row.routeId),records=['info','shape'].map(k=>readCached(cache,'jeju-'+id+'-'+k));
 const prepared=records.map(r=>prepare(r,'제주 버스정보시스템 공개 운행 사실정보; 제주특별자치도 공공데이터 이용 조건','제주특별자치도 버스정보시스템'));
 const info=records[0].data;
 check(String(info.routeId)===id&&String(info.routeNum)===String(row.routeNum),'OFFICIAL_INVENTORY_DETAIL_MISMATCH');
 check(!/가상/.test([info.routeNm,info.routeSubNm].join(' '))&&info.useYn!=='N','OFFICIAL_INACTIVE_ROUTE');
 const result=compileJeju(row,info,records[1].data,allocations);
 check(!result.inactive,'OFFICIAL_INACTIVE_ROUTE');
 const operator=[...result.companies].sort().join(' · '),refs=[...prepared.map(x=>x.ref),operatorSource];
 const route=cityModel.route({prefix:'jeju',id,regionId:'jeju',regionKo:REGIONS.jeju,name:'제주 '+result.number+'번',operator,operatorKey:crypto.createHash('sha256').update(operator).digest('hex').slice(0,14),journeys:[result.trip],category:result.category[0],categoryKo:result.category[1],mode:result.category[2],sources:refs,sourceRouteIds:[id],extra:{routeNumber:result.number,originalRouteNumber:result.number}});
 if(info.routeNm&&String(info.routeNm)!==String(result.number))route.line.aliases=[String(info.routeNm)];
 route.operationalEvidence={...route.operationalEvidence,routeId:id,officialRosterAndOperatorAllocation:true};
 return{route,prepared};
}
function verifyBusan(row,cache){
 const records=[row.shapeKey,row.detailKey,row.operatorKey].map(key=>readBusan(cache,key));
 const id=row.id,coords=parseBusan(records[0].text,'coord'),details=parseBusan(records[1].text,'line'),header=details[0];
 check(coords[0]?.value1===id&&header&&details.length>=4,'OFFICIAL_ROUTE_ID_OR_STOPS_MISSING');
 const geometry=coords.slice(1).map(c=>[Number(c.value3),Number(c.value2)]);
 const rawStops=details.slice(2).map(s=>({id:s.value1,name:s.text1,lat:Number(s.text3),lon:Number(s.text2)}));
 check(rawStops.every(s=>s.id&&s.name),'OFFICIAL_STOP_ID_MISSING');
 const operators=(row.village?String(header.text6||'').split(/[,·]/):parseBusan(records[2].text,'bus').map(b=>b.text3)).map(o=>o.replaceAll('㈜','').replaceAll('(주)','').trim()).filter(Boolean);
 check(operators.length&&!operators.some(o=>row.village&&/^(?:부산광역시)?(?:강서|금정|기장|남|동|동래|부산진|북|사상|사하|서|수영|연제|영도|중|해운대)(?:구|군)$/.test(o)),'OFFICIAL_OPERATOR_MISSING');
 const complete=cityModel.journey('busan','kr-bus-busan-'+id+'-complete','전체 운행',rawStops,geometry,{sourcePatternId:id,directionId:'complete'});
 const dest=cityModel.ko(header.text4),turns=complete.stations.map((s,i)=>s.ko===dest?i:-1).filter(i=>i>0&&i<complete.stations.length-1);
 check(turns.length===1||turns.length===2&&turns[1]===turns[0]+1&&complete.stations[turns[0]].sourceStopId!==complete.stations[turns[1]].sourceStopId,'OFFICIAL_TURN_UNVERIFIED');
 const journeys=[cityModel.sliceJourney(complete,'kr-bus-busan-'+id+'-outbound','outbound',0,turns[0]),cityModel.sliceJourney(complete,'kr-bus-busan-'+id+'-inbound','inbound',turns.at(-1),complete.stations.length-1)];
 const prepared=records.map(record=>{const localFile=sourceDir+'/'+record.key+'.xml.gz';return{record,bytes:record.bytes,localFile,ref:{...record.source,localFile,evidenceSha256:sha(record.bytes),license:'부산광역시 공개 버스정보; 사실정보 추출',attribution:'부산광역시 버스정보관리시스템'}}});
 const categoryKo=header.text2,mode=/마을/.test(categoryKo)?'village_bus':/급행|좌석|공항/.test(categoryKo)?'express_bus':'bus',category=mode==='village_bus'?'village_bus':mode==='express_bus'?'express_bus':'city_bus';
 const operator=operators.join('·'),number=String(header.text1);
 check(cityModel.ko(number)===cityModel.ko(row.number)||row.village&&row.number.includes(number),'OFFICIAL_ROUTE_NUMBER_CHANGED');
 const route=cityModel.route({prefix:'busan',id,regionId:'busan',regionKo:REGIONS.busan,name:'부산 '+number+'번',operator,operatorKey:crypto.createHash('sha256').update(operator).digest('hex').slice(0,12),journeys,category,categoryKo,mode,sources:prepared.map(x=>x.ref),sourceRouteIds:[id],extra:{routeNumber:number,originalRouteNumber:number}});
 route.operationalEvidence={...route.operationalEvidence,routeId:id,officialDestinationName:header.text4,officialTurnStopId:complete.stations[turns[0]].sourceStopId};
 return{route,prepared};
}
const snapshotSources={
 seoul:{source:'TOPIS',file:'bus-candidates.json',select:j=>j.routes.filter(r=>r.regionId==='seoul'),id:r=>r.sourceRouteId,prefix:'seoul',date:'2026-09-02'},
 daegu:{source:'대구 BIS',file:'daegu-source/inventory.json',select:j=>j,id:r=>r.routeId,prefix:'daegu',date:'2026-11-02'},
 daejeon:{source:'대전 BIS',file:'daejeon-source/inventory.json',select:j=>j,id:r=>r.routeCd,prefix:'daejeon',date:'2026-11-02'},
 gwangju:{source:'광주 BIS',file:'gwangju-source/inventory.json',select:j=>j.filter(r=>Number(r.METRO_FLAG)===0),id:r=>r.LINE_ID,prefix:'gwangju',date:'2026-11-02'},
 ulsan:{source:'울산 BIS',file:'ulsan-source/inventory.json',select:j=>j,id:r=>r.brtid,prefix:'ulsan',date:'2026-11-02'},
 sejong:{source:'세종 BIS',file:'sejong-source/inventory.json',select:j=>j,id:r=>r.route_id,prefix:'sejong',date:'2026-11-02'},
 jeju:{source:'제주 BIS',file:'jeju-source/inventory.json',select:j=>j,id:r=>r.routeId,prefix:'jeju',date:'2026-11-02'},
};
function snapshotIds(index,region,prefix){
 const ids=new Set();
 for(const r of index.routes.filter(r=>r.regionId===region&&MODES.has(r.mode))){
  for(const id of r.sourceRouteIds||[])ids.add(String(id));
  if(r.id.startsWith('kr-bus-'+prefix+'-')&&r.operationalEvidence?.routeId)ids.add(String(r.operationalEvidence.routeId));
  if(prefix==='seoul'&&r.id.startsWith('kr-bus-seoul-'))ids.add(r.id.slice('kr-bus-seoul-'.length));
 }
 return ids;
}
async function build({base,out,cache}){
 check(base!==out,'BASE_MUST_REMAIN_READ_ONLY');
 const index=readJson(path.join(base,'data/kr/generated/index.json')),allExisting=index.routes.filter(r=>MODES.has(r.mode)),ids=new Set(index.routes.map(r=>r.id));
 const current=readJson(path.join(cache,'inventory.json')),details=readJson(path.join(cache,'details-report.json')),tsbis=readJson(path.join(cache,'tsbis-inventory.json')),tsDetails=readJson(path.join(cache,'tsbis-details-report.json')),operators=readJson(path.join(cache,'tsbis-operator-evidence.json'));
 const municipal=fs.existsSync(path.join(cache,'municipal-report.json'))?readJson(path.join(cache,'municipal-report.json')):{cities:{},failures:[]};
 const seoul=fs.existsSync(path.join(cache,'seoul-report.json'))?readJson(path.join(cache,'seoul-report.json')):null;
 const jeju=fs.existsSync(path.join(cache,'jeju-report.json'))?readJson(path.join(cache,'jeju-report.json')):null;
 const busan=fs.existsSync(path.join(cache,'busan-report.json'))?readJson(path.join(cache,'busan-report.json')):null;
 const accepted=[],outcomes=[],payloadCache=new Map(),acceptedEvidence=[];
 const runtimeRoot=path.resolve(__dirname,'..');
 const {koreanVerifiedChoices,resolveKoreanVerifiedChoice}=await import(pathToFileURL(path.join(runtimeRoot,'js/korean-service-resolver.js')).href);
 const {resolvePlayableRoute}=await import(pathToFileURL(path.join(runtimeRoot,'js/route-integrity.js')).href);
 const byNumber=new Map();
 for(const r of allExisting){const key=r.regionId+'|'+numberKey(r);if(!byNumber.has(key))byNumber.set(key,[]);byNumber.get(key).push(r)}
 function add(source,row,compile){
  const sid=source in municipal.cities?cityId(source,row):String(row.routeId||row.routeid||row.id),number=source in municipal.cities?cityNumber(source,row):row.routeNm||row.routeno||row.routeNumber||row.routeNum||row.number,region=source==='gbis'?'gyeonggi':source==='tsbis'?regionByName[row.adminNm1]:source;
  try{
   const {route,prepared}=compile();
   check(!ids.has(route.id),'EXISTING_ROUTE_ID');
   const key=route.regionId+'|'+numberKey(route);
   for(const other of byNumber.get(key)||[]){
    if(!comparable(route,other))continue;
    let payload=payloadCache.get(other.id);if(!payload){payload=readPublicRoute(base,other);payloadCache.set(other.id,payload)}
    const duplicate=duplicateEvidence(route,payload);if(duplicate){outcomes.push({source,sourceRouteId:sid,number,region,status:duplicate.kind,matchedRouteId:duplicate.routeId,matchedJourneyId:duplicate.journeyId});return;}
   }
   for(const other of accepted){const duplicate=duplicateEvidence(route,other);if(duplicate){outcomes.push({source,sourceRouteId:sid,number,region,status:duplicate.kind,matchedRouteId:duplicate.routeId,matchedJourneyId:duplicate.journeyId});return;}}
   Object.assign(route,airportFields(route));
   const errors=validateRoute(route);check(!errors.length,'CANONICAL_VALIDATION:'+errors.join('|'));
   const runtimeRoute={...route,canonicalContract:index.canonicalContract},choices=koreanVerifiedChoices(runtimeRoute);
   check(choices.length===route.verifiedJourneys.length,'RUNTIME_DIRECTION_UNAVAILABLE');
   for(const choice of choices){
    const journey=route.verifiedJourneys.find(j=>j.id===choice.id),resolved=resolveKoreanVerifiedChoice(choice,runtimeRoute),playable=resolvePlayableRoute(resolved.route,{direction:resolved.direction,service:resolved.service});
    check(!playable.fallbackGeometry&&JSON.stringify(playable.stations.map(s=>s.id))===JSON.stringify(journey.stations.map(s=>s.id)),'RUNTIME_STOP_ORDER_CHANGED:'+choice.id);
    check(JSON.stringify(playable.geometry)===JSON.stringify(journey.geometry),'RUNTIME_GEOMETRY_ORDER_CHANGED:'+choice.id);
   }
   ids.add(route.id);accepted.push(route);acceptedEvidence.push(...prepared);
   outcomes.push({source,sourceRouteId:sid,number,region,status:'ADDED',routeId:route.id,directions:route.verifiedJourneys.length});
  }catch(e){outcomes.push({source,sourceRouteId:sid,number,region,status:'UNVERIFIED',reason:e.message});}
 }
 for(const row of details.missing.gbis)add('gbis',row,()=>verifyGbis(row,cache));
 for(const row of details.missing.incheon)add('incheon',row,()=>verifyIncheon(row,cache));
 const selected=new Set(tsDetails.selected);
 for(const row of tsDetails.missing){
  if(selected.has(row.routeId))add('tsbis',row,()=>verifyTsbis(row,operators[row.routeId],cache));
  else outcomes.push({source:'tsbis',sourceRouteId:row.routeId,number:row.routeNm,region:regionByName[row.adminNm1],municipality:row.adminNm2,status:'UNVERIFIED',reason:'현재 TS-BIS 노선 응답에 운영사 없음; 동일 공식 ID·기종점으로 확인되는 운영사 근거 미확보'});
 }
 for(const [city,info] of Object.entries(municipal.cities)){
  const selected=new Map(info.selected.map(row=>[row.id,row]));
  for(const row of info.missing){
   const id=cityId(city,row);
   if(selected.has(id))add(city,row,()=>verifyCity(city,row,selected.get(id),cache));
   else outcomes.push({source:city,sourceRouteId:id,number:cityNumber(city,row),region:city,status:'UNVERIFIED',reason:info.unresolvedOperator.includes(id)?'동일 공식 ID의 운영사 근거 미확보':'공식 상세·형상 자료 수집 실패'});
  }
 }
 if(seoul){
  const selected=new Map(seoul.selected.map(r=>[r.id,r]));
  for(const row of seoul.missing)if(selected.has(row.routeId))add('seoul',row,()=>verifySeoul(row,selected.get(row.routeId),cache,seoul.sources));
  else outcomes.push({source:'seoul',sourceRouteId:row.routeId,number:row.routeNumber,region:'seoul',status:'UNVERIFIED',reason:seoul.unresolvedOperator.includes(row.routeId)?'공식 운영사 식별 모호':'현행 TOPIS 정차·도로 선형 미확보'});
 }
 let jejuTable=null,jejuOperatorSource=null;
 if(jeju?.operatorTable){
  const bytes=fs.readFileSync(path.join(cache,jeju.operatorTable.file));check(sha(bytes)===jeju.operatorTable.sha256,'JEJU_OPERATOR_EVIDENCE_HASH_MISMATCH');
  const html=bytes.toString('utf8'),allocations=parseAllocations(html);
  jejuTable=html.match(/<table[^>]*summary="운수업체별 버스노선 현황"[\s\S]*?<\/table>/)[0];
  jejuOperatorSource={...jeju.operatorTable,localFile:sourceDir+'/jeju-operator-table.html',evidenceSha256:sha(Buffer.from(jejuTable)),license:'제주특별자치도 공개 운수업체별 버스노선 현황',attribution:'제주특별자치도'};
  const selected=new Set(jeju.selected),inactive=new Set(jeju.inactive);
  for(const row of jeju.missing){
   const id=String(row.routeId);
   if(selected.has(id))add('jeju',row,()=>verifyJeju(row,cache,allocations,jejuOperatorSource));
   else outcomes.push({source:'jeju',sourceRouteId:id,number:row.routeNum,region:'jeju',status:inactive.has(id)?'INACTIVE':'UNVERIFIED',reason:inactive.has(id)?'공식 가상 또는 비운영 계통':jeju.unresolvedOperator.includes(id)?'현행 공식 운수업체 배정표 미확인':'공식 상세·형상 자료 수집 실패'});
  }
 }
 if(busan){
  const existing=existingIds(index,'busan'),selected=new Map(busan.selected.map(r=>[r.id,r])),seen=new Set();
  for(const row of busan.rows){
   if(seen.has(row.id)||existing.has(row.id))continue;
   seen.add(row.id);
   if(selected.has(row.id))add('busan',row,()=>verifyBusan(selected.get(row.id),cache));
   else outcomes.push({source:'busan',sourceRouteId:row.id,number:row.number,region:'busan',status:'UNVERIFIED',reason:'공식 상세·운영사 자료 미확보'});
  }
  for(const row of busan.failures.filter(r=>r.key&&!r.id))outcomes.push({source:'busan',routeKey:row.key,number:row.number,region:'busan',status:'UNVERIFIED',reason:row.reason});
 }
 const sources=[
  {id:'gbis',region:'gyeonggi',routes:current.gbis.routes.filter(r=>r.adminNm.startsWith('경기도')).map(r=>String(r.routeId)),complete:current.gbis.complete,reference:current.checkedAt},
  {id:'incheon',region:'incheon',routes:current.incheon.routes.map(r=>String(r.routeid)),complete:current.incheon.complete,reference:current.checkedAt},
  ...Object.keys(REGIONS).map(region=>({id:'tsbis',region,routes:tsbis.routes.filter(r=>regionByName[r.adminNm1]===region).map(r=>String(r.routeId)),complete:tsbis.complete,reference:tsbis.checkedAt})).filter(x=>x.routes.length),
  ...Object.entries(municipal.cities).filter(([,v])=>v.routes.length).map(([city,v])=>({id:city,region:city,routes:v.routes.map(row=>cityId(city,row)),complete:v.complete,reference:municipal.checkedAt})),
  ...(seoul?[{id:'seoul',region:'seoul',routes:seoul.routes.map(r=>String(r.routeId)),complete:false,reference:seoul.sources.map(s=>s.sourceDate).join(','),referenceOnly:true}]:[]),
  ...(jeju?[{id:'jeju',region:'jeju',routes:jeju.routes.filter(r=>r.useYn!=='N'&&!/가상/.test([r.routeNm,r.routeSubNm].join(' '))).map(r=>String(r.routeId)).filter(id=>!jeju.inactive.includes(id)),complete:!jeju.failures.some(f=>f.category!==undefined||f.number!==undefined),reference:jeju.checkedAt}]:[]),
  ...(busan?[{id:'busan',region:'busan',routes:[...new Set(busan.rows.map(r=>r.id))],complete:!busan.failures.some(f=>f.district||f.key&&!f.id),reference:busan.checkedAt}]:[]),
 ];
 const regional={};
 for(const [region,name] of Object.entries(REGIONS)){
  const rows=outcomes.filter(o=>o.region===region),source=sources.find(x=>x.region===region);
  const item={region,name,existingRegisteredRoutes:allExisting.filter(r=>r.regionId===region).length,addedRoutes:rows.filter(o=>o.status==='ADDED').length,duplicateExcluded:rows.filter(o=>o.status==='DUPLICATE_STOP_SEQUENCE').length,unverifiedCandidates:rows.filter(o=>['UNVERIFIED','AMBIGUOUS_CROSS_SOURCE_STOPS'].includes(o.status)).length,addedStops:null,officialCurrentRoutes:null,officialSourceUnitsCovered:null,coverage:null};
  if(source){
   const existing=source.id in municipal.cities?cityRegisteredIds(index,source.id):['seoul','jeju'].includes(source.id)?snapshotIds(index,region,source.id):existingIds(index,source.id),covered=source.routes.filter(id=>existing.has(id)).length;
   item.source=source.id;item.officialCurrentRoutes=source.complete?source.routes.length:null;item.observedSourceUnits=source.routes.length;item.existingCoveredSourceUnits=covered;item.reference=source.reference;item.officialSourceUnitsCovered=covered+item.addedRoutes+item.duplicateExcluded;item.coverage=source.complete?item.officialSourceUnitsCovered/source.routes.length:null;item.unverifiedCandidates=source.routes.length-item.officialSourceUnitsCovered;
   if(source.referenceOnly){item.referenceCoverage=item.officialSourceUnitsCovered/source.routes.length;item.currentSourceStatus='최신 공개 배포 파일 기준; 현행 TOPIS에서 신규 후보만 재검증';}
   if(region==='busan'&&busan){
    item.officialInventoryEntries=busan.generalCount+busan.villageCount;
    item.unidentifiedSourceKeys=busan.failures.filter(f=>f.key&&!f.id).length;
    item.unverifiedCandidates+=item.unidentifiedSourceKeys;
   }
  }else if(snapshotSources[region]){
   const spec=snapshotSources[region],rows=spec.select(readJson(path.join(base,'data/kr/canonical',spec.file))),referenceIds=[...new Set(rows.map(spec.id).filter(Boolean).map(String))],registered=snapshotIds(index,region,spec.prefix);
   item.source=spec.source;item.referenceSnapshot={date:spec.date,file:'data/kr/canonical/'+spec.file,sourceUnits:referenceIds.length,coveredSourceUnits:referenceIds.filter(id=>registered.has(id)).length};item.unverifiedCandidates=referenceIds.filter(id=>!registered.has(id)).length;item.currentSourceStatus='현재 공식 전체 목록 미확보; 과거 스냅샷 비교만 수행';
   if(region==='daejeon')item.currentSourceStatus='현행 공식 버스정보 페이지 HTTP 403 Forbidden; 과거 스냅샷 비교만 수행';
   for(const id of referenceIds)if(!registered.has(id))outcomes.push({source:spec.source,sourceRouteId:id,region,status:'REFERENCE_ONLY',reason:'현재 운행·공식 전체 목록 재검증 필요'});
  }else if(region==='busan'){
   const reports=['regional-busan-report.json','regional-busan-village-report.json'].map(file=>({file:'data/kr/canonical/'+file,...readJson(path.join(base,'data/kr/canonical',file))}));
   item.source='부산 BIMS';item.referenceSnapshot={date:'2026-11-01',inventories:reports.map(r=>({file:r.file,sourceUnits:r.inventory,verifiedAtSnapshot:r.publicRoutes}))};item.currentSourceStatus='현재 일반버스 목록 응답 확인; 전체 공식 ID·마을버스 목록 재검증 필요';
  }
  item.finalRegisteredRoutes=item.existingRegisteredRoutes+item.addedRoutes;regional[region]=item;
 }
 const report={schemaVersion:1,checkedAt:new Date().toISOString(),publishedBaseline:index.routes.length,existingBusRoutes:allExisting.length,addedRoutes:accepted.length,addedDirections:accepted.reduce((n,r)=>n+r.verifiedJourneys.length,0),sourceUnitsAreOfficialRouteIds:true,regional,sourceFailures:[...current.failures,...details.failures,...tsbis.failures,...tsDetails.failures,...municipal.failures,...(seoul?.failures||[]),...(jeju?.failures||[]),...(busan?.failures||[]),{region:'daejeon',url:'https://traffic.daejeon.go.kr/bus/busInfo',reason:'HTTP 403 Forbidden'}],outcomes,limitations:['TAGO 인증키 미설정: 국토교통부 API 현재 목록·고속/시외버스 미검증','TS-BIS 신형 API가 운영사명을 제공하지 않음: 동일 공식 ID·노선번호·관할·기종점이 일치하는 기존 공식 운영사 근거만 사용','GBIS 검색 가능한 숫자·명시적 문자 키워드 전체 페이지 수집; 통합 전국 목록으로 간주하지 않음','서울 전체 목록은 최신 공식 배포 스냅샷 기준이며 현행 TOPIS 정차·도로 증거가 확인된 신규 계통만 추가','현재 공식 전체 목록을 확보한 출처의 소스 단위와 사용자에게 표시되는 노선 카드 수는 서로 다를 수 있음']};
 if(accepted.length){
 addEvidence(out,acceptedEvidence);
 write(out,batchPath,JSON.stringify({schemaVersion:2,generatedBy:'tools/kr-bis-append-build.cjs',routes:accepted}));
 }
 if(accepted.some(r=>r.regionId==='seoul')&&seoul)for(const source of seoul.sources){
 const bytes=fs.readFileSync(path.join(cache,source.file));check(sha(bytes)===source.sha256,'SEOUL_FILE_HASH_MISMATCH');
 fs.writeFileSync(path.join(out,sourceDir,source.file),bytes,{flag:'wx'});
 }
 if(accepted.some(r=>r.regionId==='jeju')&&jejuTable)fs.writeFileSync(path.join(out,sourceDir,'jeju-operator-table.html'),jejuTable,{flag:'wx'});
 const cleanIncheon=current.incheon.routes.map(r=>({routeid:r.routeid,routeno:r.routeno,compnm:r.compnm,routetpcd:r.routetpcd,originbstopkr:r.originbstopkr,destbstopkr:r.destbstopkr,first_tm:r.first_tm,last_tm:r.last_tm}));
 const cityInventories=Object.fromEntries(Object.entries(municipal.cities).map(([city,v])=>[city,{source:v.source,complete:v.complete,routes:v.routes.map(row=>({id:cityId(city,row),number:cityNumber(city,row)}))}]));
 write(out,sourceDir+'/inventory.json',{gbis:{...current.gbis,routes:current.gbis.routes},incheon:{...current.incheon,routes:cleanIncheon},tsbis,municipal:cityInventories,seoul:seoul?{routes:seoul.routes,sources:seoul.sources,checkedAt:seoul.checkedAt}:null,jeju:jeju?{routes:jeju.routes.map(r=>({routeId:r.routeId,routeNum:r.routeNum,routeNm:r.routeNm,routeSubNm:r.routeSubNm,useYn:r.useYn})),pages:jeju.pages,inactive:jeju.inactive,checkedAt:jeju.checkedAt}:null,busan,checkedAt:current.checkedAt});
 write(out,reportPath,report);
 console.log(JSON.stringify({addedRoutes:report.addedRoutes,addedDirections:report.addedDirections,regions:Object.fromEntries(Object.entries(regional).map(([k,r])=>[k,r.addedRoutes])),outcomes:Object.fromEntries([...new Set(outcomes.map(o=>o.status))].map(s=>[s,outcomes.filter(o=>o.status===s).length]))}));
 return report;
}
if(require.main===module)build(args(process.argv.slice(2))).catch(e=>{console.error(e.stack);process.exitCode=1});
module.exports={verifyGbis,verifyIncheon,verifyTsbis,build,batchPath,reportPath};
