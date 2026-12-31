'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const model=require('./lib/kr-city-model.cjs');
const [dir,date]=process.argv.slice(2);
const operator='세종도시교통공사',regionId='sejong',prefix='sejong';
const catalog=require('../data/kr/generated/index.json').routes.filter(r=>r.regionId===regionId&&r.operator.ko===operator);
const operatorId=catalog[0].operatorId;
assert(catalog.every(r=>r.operatorId===operatorId));
const routes=[],results=[];
const norm=x=>x.replace(/조치원버스터미널/g,'조치원터미널').replace(/[\s.·]/g,'');
for(const file of fs.readdirSync(dir).filter(x=>/^\d+\.json$/.test(x)).sort()){
 const doc=JSON.parse(fs.readFileSync(path.join(dir,file)));
 const {number,url,bis,description,records}=doc;
 assert.equal(doc.date,date);
 const ref=(url,attribution)=>({url,attribution,retrievedAt:date,sourceDate:date,license:'공식 마을버스 운행 사실정보'});
 const sources=[ref(url,operator),ref(bis,'세종특별자치시 교통정보시스템')];
 const journeys=[],ids=[],evidence={};
 for(const {row,calls,shape} of records){
  const id=row.route_id,item={id,number,url,date};results.push(item);
  try{
   assert(!/운휴|폐선|수요응답|DRT/.test(description)&&/\d:\d\d/.test(description),'운행표 미확인');
   assert(calls.length>=2&&calls.every((s,i)=>s.route_id===id&&s.route_name===number&&s.stop_id&&s.stop_name&&s.route_direction===row.route_direction&&Number(s.stop_ord)===i+1),'정류장 순서 또는 방향 불일치');
   assert(shape.every((s,i)=>s.route_id===id&&(!i||+shape[i-1].route_ord < +s.route_ord||shape[i-1].route_ord===s.route_ord&&Number(shape[i-1].ord)<Number(s.ord))),'선형 순서 불일치');
   const endpoints=[calls[0].stop_name,calls.at(-1).stop_name];
   assert(endpoints.every(x=>norm(description).includes(norm(x))),'운영사와 BIS 기종점 불일치');
   const journey=model.journey(prefix,'kr-sejong-'+id,number+'번',calls.map(s=>({id:s.stop_id,name:s.stop_name,lat:s.lat,lon:s.lng,sequence:Number(s.stop_ord)})),shape.map(s=>[+s.lat,+s.lng]),{sourcePatternId:id,directionId:row.route_direction});
   assert(!journeys.some(p=>p.service.stops.join()===journey.service.stops.join()),'동일 정차 순서');
   evidence[journey.id]={routeId:id,checkedAt:date,url,origin:calls[0].stop_id,destination:calls.at(-1).stop_id};
   journeys.push(journey);ids.push(id);item.status='verified';
  }catch(e){item.reason=e.message.slice(0,100)}
 }
 if(!journeys.length)continue;
 const route=model.route({prefix,id:'village-'+number,regionId,regionKo:'세종특별자치시',name:number+'번',operator,operatorKey:operatorId.split('-').at(-1),category:'village_bus',categoryKo:'마을버스',mode:'village_bus',sources,sourceRouteIds:ids,journeys,extra:{routeNumber:number,operationalEvidenceByJourney:evidence}});
 routes.push(route);
}
console.log({cards:routes.length,journeys:routes.reduce((s,r)=>s+r.verifiedJourneys.length,0)});
console.log(results.filter(r=>r.reason).map(r=>[r.number,r.reason]));
if(process.argv.includes('--write')){
 assert(routes.length);
 fs.writeFileSync('data/kr/canonical/zzz-followup-sejong-coverage-batch.json',JSON.stringify({schemaVersion:2,date,generatedBy:'tools/kr-build-sejong-villages.cjs',routes})+'\n');
 fs.writeFileSync('reports/kr-rebuild/national-bus/sejong-villages.json',JSON.stringify({date,results},null,2)+'\n');
}
