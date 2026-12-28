'use strict';
// Local test fixture. Expose the production closures only inside the test browser.
const fs=require('node:fs'),http=require('node:http'),path=require('node:path');
const {chromium}=require(process.env.SUBTYPE_PLAYWRIGHT||'playwright');
const root=path.resolve(__dirname,'..');
const hook=`
globalThis.qa={jpChoicePaint,skipMap:()=>{renderGameMap=()=>Promise.resolve()},ready:()=>!dataLoading&&routes.length>0,game,go,chooseRoute,openSetup,
 actualOperatingChoices,operatingChoiceStatus,resolveOperatingChoice,freeDrive,travelGeometry,jpNetworkPaths,
 getRoutes:()=>routes,async hydrate(){
   const list=builtin.filter(r=>r.lazy);
   for(let i=0;i<list.length;i+=8)await Promise.all(list.slice(i,i+8).map(async r=>{
     const full=railDataRepository.resolveRoute(await hydrateRailLine(r));
     builtin[builtin.indexOf(r)]=full;
   }));
   builtin=builtin.filter(r=>r.dataKind!=='trainService');
   const ids=new Set(builtin.map(r=>r.id));
   builtin.push(...buildFamousLimitedExpressRoutes(builtin).filter(r=>!ids.has(r.id)));
   routes=allRoutes();
   return routes.length;
 }};
`;
let chunks=0;
const server=http.createServer((req,res)=>{
 const rel=decodeURIComponent(new URL(req.url,'http://localhost').pathname).slice(1)||'index.html';
 const file=path.resolve(root,rel);
 if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return res.writeHead(404).end();
 let bytes=fs.readFileSync(file);
 if(rel.startsWith('data/jp-canonical/'))chunks++;
 if(rel==='js/app.bundle.js')bytes=bytes.toString().replace('\n})().catch(error=>','\n'+hook+'})().catch(error=>');
 res.setHeader('Content-Type',({'.js':'text/javascript','.json':'application/json','.css':'text/css','.html':'text/html','.svg':'image/svg+xml'})[path.extname(file)]||'application/octet-stream');
 res.end(bytes);
});
async function simulate([start,end]){
 function turn(g,i){
  const [y,x]=g[i];
  function heading(d){
    for(let j=i+d;g[j];j+=d){
      const a=(g[j][0]-y)*111195,b=(g[j][1]-x)*111195*Math.cos(y*Math.PI/180);
      if(Math.hypot(a,b)>=50)return Math.atan2(a*d,b*d);
    }
  }
  return Math.round(Math.acos(Math.cos(heading(-1)-heading(1)))*180/Math.PI);
 }

 const q=globalThis.qa,g=q.game,rows=[],failures=[],noChoices=[],endpoints=[],services=[],junctions=[];
 let result;
 // Skip presentation, sounds, persistence and arrival delays in exhaustive replay.
 Object.assign(g,{showDeparture(){},renderStation(){this.phase='TYPING'},playTone(){},syncDebug(){},updateHud(){},trainArrival(){},onFinish(r){result=r},renderKoreanProgress(){}});
 for(const r of q.getRoutes().slice(start,end)){
   let choices;
   try{choices=q.actualOperatingChoices(r)}catch(e){failures.push([r.id,null,e.message]);continue}
   if(!choices.length)noChoices.push(r.id);
   for(const c of choices){
     const id=[r.id,c.id||c.patternId,c.direction];
     rows.push(id);
     try{
       const status=q.operatingChoiceStatus(c,r);
       if(!status.playable)throw Error(status.reason);
       const x=q.resolveOperatingChoice(c,r);
       result=null;
       if(!g.start(x.route,{service:x.service?.id,direction:x.direction||c.direction||'forward',boardingStationId:x.boardingStationId??null,stationAdvance:'space',motion:false}))throw Error('start rejected');
       if(g.sequence.length<2)throw Error('short sequence');
       const paint=q.jpChoicePaint(r,c,x.service);
       const names=g.sequence.map(s=>s.ja);
       services.push({route:r.id,operator:r.operatorId,choice:c.id,kind:c.kind,pattern:c.catalogPattern?.id,
         direction:c.direction,type:c.patternName?.ja||x.service?.nameJa,english:c.patternName?.en||x.service?.nameEn,
         lineColor:r.lineColor,paint,gameColor:g.service?.color,cardPaint:q.jpChoicePaint(r,c),serviceColor:x.service?.color,stops:names,ids:g.sequence.map(s=>s.id),
         path:(x.route.segments||[]).map(s=>s.id)});
       // Measure deflection over 50 m on each side, independent of vertex density.
       const route=x.route;
       for(const [j,part] of (route.segments||[]).entries()){
         if(!j)continue;
         const st=route.stations[part.fromStation];
         const angle=turn(route.geometry,st.geometryIndex);
         junctions.push([...id,route.segments[j-1].id,part.id,st.ja,angle,g.sequence.some(s=>s.id===st.id)]);
       }
       const key=({202:'utazu',400:'utazu',379:'imazu-connection',335:'nakagawa',1020:'ninokuchi',1095:'megurogawa'})[c.catalogPattern?.id];
       if(key){
         const link=route.segments?.find(s=>s.id==='line-'+key);
         if(!link)throw Error('missing connector '+key);
         const a=route.stations[link.fromStation].geometryIndex,b=route.stations[link.toStation].geometryIndex;
         for(let j=a;j<=b;j++){
           const angle=turn(route.geometry,j);
           if(!Number.isFinite(angle)||angle>=75)throw Error(key+' turn '+angle+' at '+(j-a));
         }
       }
       if(r.id==='line-11327'||c.catalogPattern?.segments?.some(s=>String(s.lineCode)==='11327')){
         const airport=c.catalogPattern?.segments?.some(s=>s.stations.some(([n])=>n.startsWith('成田空港')))||false;
         const track=q.travelGeometry(g.mapRoute);
         if(!track?.points?.length)throw Error('Narita geometry absent');
         for(const [lat,lon] of [[35.77414,140.38676],[35.76452,140.38551]]){
           const near=track.points.some(([y,x])=>Math.hypot((lat-y)*111,(lon-x)*91)<0.45);
           if(near!==airport)throw Error('Narita airport detour or missed airport');
         }
         if(g.sequence.some(s=>s.ja.startsWith('成田空港'))!==airport)throw Error('Narita airport call mismatch');
       }
       for(let i=0;i<g.sequence.length;i++){
         const s=g.targetStation();
         if(!s?.ko||s.id!==g.sequence[i].id)throw Error('target at '+i);
         g.correct();g.advance();
       }
       if(!g.finished||!result?.routeIntegrity)throw Error('finish mismatch');
       const a=g.sequence[0],b=g.sequence.at(-1);
       if((c.originNames?.ja&&a.ja!==c.originNames.ja)||(c.destinationNames?.ja&&b.ja!==c.destinationNames.ja))
         endpoints.push([...id,c.originNames?.ja,c.destinationNames?.ja,a.ja,b.ja]);
     }catch(e){failures.push([...id,e.message])}
   }
 }
 return {rows,failures,noChoices,endpoints,junctions,services};
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.SUBTYPE_BROWSER,headless:true});
 try{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const page=await browser.newPage({viewport:{width:1366,height:900}});
 page.on('pageerror',e=>console.error(e.message.slice(0,170)));
 await page.route('**/*',route=>route.request().url().startsWith('http://127.0.0.1:')?route.continue():route.abort());
 await page.addInitScript(()=>localStorage.setItem('trt-country','jp'));
 await page.goto('http://127.0.0.1:'+server.address().port);
 await page.waitForFunction(()=>globalThis.qa?.ready(),null,{timeout:30000});
 const metrics=await page.evaluate(async()=>{
   const t=performance.now(),count=await qa.hydrate();
   return {count,hydrateMs:Math.round(performance.now()-t),heap:performance.memory?.usedJSHeapSize};
 });
 const summary={...metrics,chunks,rows:[],failures:[],noChoices:[],endpoints:[],junctions:[],services:[]};
 console.log(metrics,chunks);
 await page.evaluate(()=>qa.skipMap());
 for(let i=0;i<metrics.count;i+=30){
   const batch=await page.evaluate(simulate,[i,i+30]);
   for(const key in batch)summary[key].push(...batch[key]);
   if(!i)console.log(batch.rows.length,batch.failures.slice(0,2));
 }
 await page.goto('http://127.0.0.1:'+server.address().port+'/reports/korean-names/editor.html');
 summary.editor=await page.evaluate(async()=>{
   await load('lines');
   const lines=rows.map(r=>[r[2],r[6]]);
   await load('services');
   return {lines,services:rows.map(r=>[r[0],r[8],r[2]])};
 });
 fs.writeFileSync(process.argv[2]||'jp-engine.json',JSON.stringify(summary,null,2));
 console.log(Object.fromEntries(Object.entries(summary).filter(([k])=>k!=='editor').map(([k,v])=>[k,Array.isArray(v)?v.length:v])));
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
