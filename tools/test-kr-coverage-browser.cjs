'use strict';
const fs=require('fs'),path=require('path'),http=require('http'),assert=require('assert/strict');
const {chromium}=require(process.env.SUBTYPE_PLAYWRIGHT||'playwright');
const root=path.resolve(__dirname,'..');
const tasks=['seoul','gyeonggi','busan','gangwon','jeonbuk','jeonnam','gyeongnam'].flatMap(area=>require('../data/kr/canonical/zzz-'+area+'-coverage-batch.json').routes.map(r=>[r.mergeIntoRouteId||r.id,r.verifiedJourneys.map(j=>j.id)]));
const hook='globalThis.busQA={game,chooseRoute,hydrate:async id=>railDataRepository.resolveRoute(await hydrateRailLine(routes.find(r=>r.id===id))),actualOperatingChoices,resolveOperatingChoice,operatingChoiceStatus,ready:()=>!dataLoading&&routes.length,find:id=>routes.find(r=>r.id===id),draw:renderGameMap,layer:()=>gameRail?.railLayer?.getLayers().length,skip:()=>{renderGameMap=()=>Promise.resolve()}};';
const server=http.createServer((req,res)=>{
 const rel=decodeURIComponent(new URL(req.url,'http://localhost').pathname).slice(1)||'index.html',file=path.resolve(root,rel);
 if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return res.writeHead(404).end();
 let bytes=fs.readFileSync(file);
 if(rel==='js/app.bundle.js')bytes=bytes.toString().replace('\n})().catch(error=>','\n'+hook+'})().catch(error=>');
 res.setHeader('Content-Type',({'.js':'text/javascript','.json':'application/json','.css':'text/css','.html':'text/html','.svg':'image/svg+xml'})[path.extname(file)]||'application/octet-stream');
 res.end(bytes);
});
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.SUBTYPE_BROWSER,headless:true});
 try{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const page=await browser.newPage(),url='http://127.0.0.1:'+server.address().port;
 page.on('pageerror',e=>console.error(e.message.slice(0,150)));
 await page.route('**/*',route=>route.request().url().startsWith(url+'/')?route.continue():route.abort());
 await page.addInitScript(()=>localStorage.setItem('trt-country','kr'));
 await page.goto(url);
 if(process.env.SUBTYPE_LEAFLET)await page.addScriptTag({path:process.env.SUBTYPE_LEAFLET});
 await page.waitForFunction(()=>globalThis.busQA?.ready(),null,{timeout:60000});
 const result=await page.evaluate(async tasks=>{
 const q=busQA,g=q.game,failures=[];let finished=0,stops=0,maps=0,result;
 q.skip();
 // Exercise the actual route and vehicle layers without downloading base tiles.
 if(window.L)L.TileLayer.prototype.createTile=()=>document.createElement('div');
 Object.assign(g,{showDeparture(){},renderStation(){this.phase='TYPING'},playTone(){},syncDebug(){},updateHud(){},trainArrival(){},onFinish(r){result=r},renderKoreanProgress(){}});
 const selected=new Set();
 for(const [id,journeys] of tasks){
 try{
 const area=id.split('-')[2]==='ts'?id.slice(0,17):id.split('-')[2];
 const sample=!selected.has(area);
 if(sample){await q.chooseRoute(id);selected.add(area)}
 const r=sample?q.find(id):await q.hydrate(id);
 if(!r||r.lazy)throw Error('missing or lazy');
 const choices=q.actualOperatingChoices(r);
 for(const jid of journeys){
 const c=choices.find(c=>c.id===jid);
 if(!c)throw Error('choice missing '+jid);
 const status=q.operatingChoiceStatus(c,r);
 if(!status.playable)throw Error(status.reason);
 const x=q.resolveOperatingChoice(c,r);result=null;
 if(!g.start(x.route,{service:x.service.id,direction:x.direction||'forward',stationAdvance:'space',motion:false}))throw Error('start rejected');
 if(window.L){
  document.querySelector('#basemap-status').textContent='';
  await q.draw(g.mapRoute,0,{motion:false});
  if(!q.layer()||!document.querySelector('#basemap-status').textContent.includes('OPENSTREETMAP'))throw Error('map unavailable '+jid);
  maps++;
 }
 const expected=r.verifiedJourneys.find(j=>j.id===jid).stations;
 if(g.sequence.length!==expected.length)throw Error('length mismatch');
 for(const stop of expected){
 if(g.targetStation()?.id!==stop.id)throw Error('station mismatch '+stop.id);
 g.correct();g.advance();stops++;
 }
 if(!g.finished||!result?.routeIntegrity)throw Error('finish mismatch');
 finished++;
 }
 }catch(e){failures.push([id,e.message])}
 if(failures.length>=5)break;
 }
 return {finished,stops,maps,failures};
 },tasks);
 console.log(result);if(process.env.SUBTYPE_LEAFLET)assert.equal(result.maps,result.finished);assert.deepEqual(result.failures,[]);assert.equal(result.finished,tasks.flatMap(t=>t[1]).length);
 await page.goto(url+'/reports/korean-names/editor.html');
 const editor=await page.evaluate(async tasks=>{
  country='kr';
  const index=await countryIndex('kr'),byId=new Map(routeRows(index).map(r=>[r[2],r]));
  let services=0;
  for(const [id,ids] of tasks){
   routeSelection.kr=id;
   const doc=await routeDoc(index),meta=byId.get(id);
   if(!meta||meta[3]!==doc.line.ko||meta[6].toUpperCase()!==(doc.lineColor||doc.color).toUpperCase())throw Error('editor card '+id);
   const names=new Map(tableForRoute(doc,'services').slice(1).map(r=>[r[0],r[4]]));
   const stations=new Map(routeStationRows(doc).map(r=>[r[4],r[6]]));
   for(const jid of ids){
    const j=doc.verifiedJourneys.find(j=>j.id===jid);
    if(!names.get(jid)||j.stations.some(s=>!stations.get(s.id)))throw Error('editor missing '+jid);
    services++;
   }
  }
  return services;
 },tasks);
 assert.equal(editor,result.finished);console.log({editor});
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
