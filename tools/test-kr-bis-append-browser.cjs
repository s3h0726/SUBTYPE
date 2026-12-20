'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright');
const {batchPath}=require('./kr-bis-append-build.cjs');
const root=path.resolve(__dirname,'..'),out=process.env.SUBTYPE_BIS_OUT||root,base=process.env.SUBTYPE_BIS_BASE||root;
const routes=JSON.parse(fs.readFileSync(path.join(out,batchPath),'utf8')).routes;
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.jpeg':'image/jpeg','.jpg':'image/jpeg','.webp':'image/webp'};
function startServer(){
 const server=http.createServer((req,res)=>{
  let pathname;try{pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname).replace(/^\/+/,'')||'index.html'}catch{res.writeHead(400).end();return}
  if(pathname.split('/').includes('..')){res.writeHead(400).end();return}
  const file=[out,root,base].map(dir=>path.join(dir,pathname)).find(f=>fs.existsSync(f)&&fs.statSync(f).isFile());
  if(!file){res.writeHead(404).end();return;}
  res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'});fs.createReadStream(file).pipe(res);
 });
 return new Promise(resolve=>server.listen(0,'127.0.0.1',()=>resolve({server,url:`http://127.0.0.1:${server.address().port}/`})));
}
test('every appended bus is searchable, selectable and starts the typing simulation',{timeout:900000},async()=>{
 const {server,url}=await startServer(),browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined});
 const ctx=await browser.newContext({viewport:{width:1280,height:720}}),page=await ctx.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 try{
  await page.addInitScript(()=>{localStorage.setItem('trt-country','kr');localStorage.setItem('trt:settings',JSON.stringify({theme:'dark',stationAdvance:'auto',motion:false,reducedMotion:true}));});
  await page.goto(url,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>document.documentElement.dataset.country==='kr'&&document.getElementById('data-summary')?.textContent.includes('대한민국 대중교통 ·')&&!document.getElementById('data-summary')?.textContent.includes('불러오는 중'),{},{timeout:90000});
  await page.locator('.country-continue').click();
  await page.locator('button[data-route-view="list"]').click();
  await page.locator('#transport-mode-tabs [data-transport-group="bus"]').click();
  for(const route of routes){
   await page.locator(`#region-tabs [data-region="${route.regionId}"]`).click();
   const card=page.locator(`#route-grid [data-route="${route.id}"]`);
   await page.locator('#route-search').fill(route.line.aliases?.[0]||route.originalRouteNumber||route.routeNumber);
   await card.click({timeout:30000});
   await page.locator('[data-selected-play]').waitFor({timeout:90000});
   await page.locator('[data-selected-play]').click();
   await page.locator('#screen-setup.active').waitFor();
   const submit=page.locator('#setup-form button[type="submit"]');
   await submit.click();
   await page.locator('#screen-game.active').waitFor();
   await page.locator('#departure-overlay').waitFor({state:'hidden'});
   await page.waitForFunction(()=>window.__TRT_GAME_DEBUG__?.targetStationKo&&window.__TRT_GAME_DEBUG__.phase==='TYPING');
   const state=await page.evaluate(()=>window.__TRT_GAME_DEBUG__);
   assert(route.verifiedJourneys.some(j=>j.stations[0].id===state.targetStationId),route.id+' wrong origin');
   const answer=String(state.targetStationKo).normalize('NFC').replace(/[^\p{L}\p{N}]/gu,'');
   await page.locator('#typing-input').focus();
   await page.keyboard.insertText(answer);
   await page.waitForFunction(()=>window.__TRT_GAME_DEBUG__?.boarding===false,{},{timeout:20000});
   await page.evaluate(()=>window.TRTNavigation.showScreen('rail-map'));
  }
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({routes:routes.length,gameLaunchAndFirstStop:routes.length,pageErrors:errors.length}));
 }finally{await ctx.close();await browser.close();await new Promise(resolve=>server.close(resolve));}
});
