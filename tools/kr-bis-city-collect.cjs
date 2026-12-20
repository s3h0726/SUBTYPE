'use strict';
const fs=require('node:fs'),path=require('node:path');
const {client}=require('./kr-bis-append-collect.cjs');
const roots={daegu:'https://businfo.daegu.go.kr:8095/dbms_web_api',gwangju:'https://bus.jeonnam-gwangju.go.kr',ulsan:'https://www.its.ulsan.kr',sejong:'https://bis.sejong.go.kr'};
const getId=(city,r)=>String(city==='daegu'?r.routeId:city==='gwangju'?r.LINE_ID:city==='ulsan'?r.brtid:r.route_id);
const number=(city,r)=>String(city==='daegu'?r.routeNo:city==='gwangju'?r.LINE_NAME:city==='ulsan'?r.searchBrtNo:r.route_name);
function registeredIds(index,city){
 const result=new Set();
 for(const r of index.routes){
  if(r.regionId!==city||!r.id.startsWith('kr-bus-'+city+'-'))continue;
  for(const id of r.sourceRouteIds||[])result.add(String(id));
  if(r.operationalEvidence?.routeId)result.add(String(r.operationalEvidence.routeId));
 }
 return result;
}
function operatorEvidence(city,row,base){
 if(!['ulsan','sejong'].includes(city))return null;
 const old=JSON.parse(fs.readFileSync(path.join(base,'data/kr/canonical',city+'-source/inventory.json'),'utf8').replace(/^\uFEFF/,'')).find(r=>getId(city,r)===getId(city,row));
 const operators=JSON.parse(fs.readFileSync(path.join(base,'data/kr/canonical',city+'-operators.json'),'utf8'));
 const fields=city==='ulsan'?['searchBrtNo','brtdirection','stopstname','stopedname']:['route_name','route_direction','st_stop_name','ed_stop_name'];
 if(!old||fields.some(k=>String(old[k]||'')!==String(row[k]||''))||!operators.routes[number(city,row)]?.length)return null;
 return{routes:{[number(city,row)]:operators.routes[number(city,row)]},source:operators.source,identity:{sourceRouteId:getId(city,row),fields}};
}
async function collect({base,cache,index}){
 const c=client(cache),result={},failures=[];
 for(const city of Object.keys(roots)){
  const root=roots[city],registered=registeredIds(index,city);
  let headers,raw,rows;
  try{
   if(city==='daegu'){
    headers={'Accept-Language':'ko'};
    raw=await c.read('daegu-inventory',root+'/route?search[key]=id',null,{headers});
    rows=raw.data.body;
   }else if(city==='gwangju'){
    const r=await fetch(root+'/busmap/lineSearch',{signal:AbortSignal.timeout(25000)}),html=await r.text();
    const token=html.match(/name="csrf-token" content="([^"]+)"/)?.[1];if(!token)throw Error('PUBLIC_SESSION_UNAVAILABLE');
    headers={Cookie:r.headers.getSetCookie().map(x=>x.split(';')[0]).join('; '),'X-CSRF-TOKEN':token};
    raw=await c.read('gwangju-inventory',root+'/busmap/lineSearchListTemp2?auth=null',{}, {headers});
    rows=raw.data.list.filter(r=>Number(r.METRO_FLAG)===0);
   }else if(city==='ulsan'){
    raw=await c.read('ulsan-inventory',root+'/mpng/getList.json',{postData:{serviceName:'routeService',methodName:'getGridList',paging:false},record:{routeNm:[{value:''}]},sorting:[{column:'routeNm',order:'asc'}]},{jsonBody:true});
    rows=raw.data.rows;
   }else{
    raw=await c.read('sejong-inventory',root+'/web/traffic/searchBusRoute.do',{busRoute:''});
    rows=raw.data.busRouteList;
   }
   if(!Array.isArray(rows)||!rows.length||new Set(rows.map(r=>getId(city,r))).size!==rows.length)throw Error('INVALID_OFFICIAL_INVENTORY');
   const missing=rows.filter(r=>!registered.has(getId(city,r))),selected=[],unresolvedOperator=[];
   console.log(city,'inventory',rows.length,'missing',missing.length);
   for(const row of missing){
    const id=getId(city,row),evidence=operatorEvidence(city,row,base);
    if(['ulsan','sejong'].includes(city)&&!evidence){unresolvedOperator.push(id);continue;}
    const calls=city==='daegu'?[
     ['info',root+'/route/info?routeId='+id,null,{headers}],['stops',root+'/bs/route?routeId='+id,null,{headers}],
     ['shape',root+'/wfs','<wfs:GetFeature service="WFS" version="1.1.0" outputFormat="JSON" xmlns:wfs="http://www.opengis.net/wfs" xmlns:ogc="http://www.opengis.net/ogc" xmlns:bms="http://businfo.daegu.go.kr"><wfs:Query typeName="bms:route" srsName="EPSG:5187"><ogc:Filter><ogc:FeatureId fid="'+id+'"/></ogc:Filter></wfs:Query></wfs:GetFeature>',{rawBody:true,headers:{...headers,'Content-Type':'text/xml'}}]
    ]:city==='gwangju'?[
     ['info',root+'/busmap/lineDetailTemp2',{LINE_ID:id},{headers}],['stops',root+'/busmap/lineStationListTemp2',{LINE_ID:id},{headers}],['shape',root+'/busmap/lineLinkListTemp2',{LINE_ID:id},{headers}]
    ]:city==='ulsan'?[
     ['stops',root+'/mpng/getList.json',{postData:{serviceName:'routeStationService',methodName:'getGridList',paging:false},record:{routeId:row.brtid},sorting:[{column:'pntSqno',order:'asc'}]},{jsonBody:true}],
     ['shape',root+'/mpng/getMultiList.json',[{postData:{serviceName:'routeLinkService',methodName:'getGridList',sorting:false},record:{routeId:row.brtid}}],{jsonBody:true}]
    ]:[['detail',root+'/web/traffic/searchBusRouteDetail.do',{busRouteId:id},{}]];
    let ok=true;
    for(const [kind,url,form,opts] of calls)try{await c.read(city+'-'+id+'-'+kind,url,form,opts)}catch(e){ok=false;failures.push({city,id,kind,reason:e.message});}
    if(ok)selected.push({id,evidence,kinds:calls.map(c=>c[0])});
   }
   result[city]={routes:rows,complete:true,source:raw.source,missing,selected,unresolvedOperator};
   console.log(city,'detail available',selected.length,'operator unresolved',unresolvedOperator.length);
  }catch(e){failures.push({city,reason:e.message});result[city]={routes:[],complete:false,missing:[],selected:[],unresolvedOperator:[]};}
 }
 const report={checkedAt:new Date().toISOString(),cities:result,failures};fs.writeFileSync(path.join(cache,'municipal-report.json'),JSON.stringify(report,null,2)+'\n');return report;
}
if(require.main===module){const argv=process.argv.slice(2),get=k=>{const i=argv.indexOf(k);if(i<0||!argv[i+1])throw Error('Missing '+k);return path.resolve(argv[i+1])};const base=get('--base');collect({base,cache:get('--cache'),index:JSON.parse(fs.readFileSync(path.join(base,'data/kr/generated/index.json')))}).catch(e=>{console.error(e.message);process.exitCode=1});}
module.exports={collect,getId,number,registeredIds};
