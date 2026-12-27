'use strict';
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8'),json=p=>JSON.parse(read(p));
const ctx={window:{}};
for(const file of ['japan-lite-index','nationwide-service-catalog','rail-system-data'])vm.runInNewContext(read('js/'+file+'.js'),ctx);
const {routes,operators,transferNeighbors}=ctx.window.TRT_JAPAN_LITE_INDEX;
const known=new Set(routes.map(r=>r.id)),ops=new Set(operators.map(o=>o.id)),master=new Set(),seen=new Set();
const edit=json('data/editor-overrides.json'),issues={},chunks=new Map(),errors=[];
const add=(key,id,fatal=false)=>{(issues[key]??=[]).push(id);if(fatal)errors.push([key,id])};
const valid=p=>Array.isArray(p)&&p.every(Number.isFinite)&&p[0]>=20&&p[0]<=46&&p[1]>=122&&p[1]<=154;
const km=(a,b)=>Math.hypot((a[0]-b[0])*111,(a[1]-b[1])*91);
let visits=0,vertices=0,services=0,codes=0,editMatches=0;
if(ops.size!==operators.length)add('duplicateOperator','index',true);
for(const entry of routes){
 const id=entry.id;
 if(seen.has(id))add('duplicateRoute',id,true);
 seen.add(id);
 if(!ops.has(entry.operatorId))add('missingOperator',id,true);
 const file=entry.lazySource?.split('?')[0];
 if(!file||!file.startsWith('./data/'))throw Error('invalid lazy source '+id);
 if(!chunks.has(file))chunks.set(file,json(file));
 const p=chunks.get(file),r=p.routes?.find(t=>t.id===id)||p.route||p;
 if(r.id!==id||r.operatorId!==entry.operatorId)add('wrongPayload',id,true);
 if(!r.line?.ja||!r.line?.ko||!r.operator?.ko)add('missingLabel',id,true);
 if(!/^#[a-f\d]{6}$/i.test(r.lineColor))add('badRGB',id,true);
 if(r.lineColor!==entry.lineColor)add('indexRGB',id);
 const e=edit.lines[id];
 if(e?.ko&&e.ko!==r.line.ko)add('editorLine',id);
 if(e?.color&&e.color.toLowerCase()!==r.lineColor.toLowerCase())add('editorRGB',id);
 const ids=new Set(),ss=r.stations;
 if(ss.length<2)add('shortRoute',id,true);
 visits+=ss.length;
 for(const [i,s] of ss.entries()){
  const key=id+'/'+s.id;
  if(!s.id||ids.has(s.id))add('repeatStation',key);
  if(!s.id||s.id===ss[i-1]?.id)add('emptyOrConsecutiveId',key,true);
  ids.add(s.id);master.add(s.stationMasterId||s.id);
  if(!s.ko||!s.ja||s.ko==='MISSING_KOREAN_NAME')add('missingStationName',key,true);
  if(!valid([s.latitude,s.longitude]))add('coordinates',key,true);
  if(s.stationCode||s.officialCode)codes++;
  if(i&&s.order<=ss[i-1].order)add('order',key);
  const ko=edit.stations[id]?.[s.id];
  if(ko){if(s.ko===ko)editMatches++;else add('editorStation',key)}
 }
 if(!r.geometryReady)add('missingGeometry',id);
 const g=r.geometry||[];vertices+=g.length;
 if(r.geometryReady&&g.length<2)add('emptyTrack',id,true);
 if(g.some(v=>!valid(v)))add('trackCoordinate',id,true);
 if(g.some((v,i)=>i&&km(v,g[i-1])>3))add('longEdgeOver3km',id);
 if(r.geometryReady&&ss.some((s,i)=>!g[s.geometryIndex]||km(g[s.geometryIndex],[s.latitude,s.longitude])>.5||(i&&s.geometryIndex<ss[i-1].geometryIndex)))add('trackBinding',id);
 if(r.geometryReady&&r.directedSegments?.length!==ss.length-1)add('segmentCount',id);
 const svc=new Set();
 for(const s of r.services||[]){
  services++;
  if(svc.has(s.id))add('duplicateService',id+'/'+s.id,true);svc.add(s.id);
  const stops=s.stops??s.stopStationIds??[];
  if(typeof stops==='string'&&stops!=='all'&&(!stops.startsWith('serviceStops.')||!ss.some(x=>x.serviceStops?.[stops.slice(13)])))add('unknownSelector',id+'/'+stops,true);
  for(const k of Array.isArray(stops)?stops:[])if(!ids.has(k))add('unknownStop',id+'/'+k,true);
 }
 for(const peer of transferNeighbors[id]||[])if(!known.has(peer)||!transferNeighbors[peer]?.includes(id)||peer===id)add('transfer',id+'/'+peer,true);
}
for(const id of Object.keys(transferNeighbors))if(!known.has(id))add('unknownNeighbor',id,true);
for(const t of ctx.window.TRT_RAIL_SYSTEM.throughServices)for(const part of Object.values(t.directionVariants||{}).flat())if(!known.has(part.routeId))add('unknownThroughRoute',t.id+'/'+part.routeId,true);
const catalog=Object.values(ctx.window.TRT_NATIONWIDE_SERVICE_CATALOG.lines).flatMap(l=>l.patterns||[]);
const stats={routes:routes.length,operators:ops.size,stationIdentities:master.size,visits,vertices,codes,editMatches,services,catalogEntries:catalog.length,patternIds:new Set(catalog.map(p=>p.id)).size,files:chunks.size,counts:Object.fromEntries(Object.entries(issues).map(([k,v])=>[k,v.length])),fatal:errors.length};
console.log(stats);
if(process.argv[2])fs.writeFileSync(process.argv[2],JSON.stringify({stats,issues,errors},null,2));
if(errors.length){console.error(errors.slice(0,8));process.exitCode=1}
