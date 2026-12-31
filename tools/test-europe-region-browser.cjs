'use strict';
// Actual selector / service setup integration (run after building app.bundle.js).
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=path.resolve(__dirname,'..');
const hook='globalThis.__EU_REGION_QA__={go,selected:()=>selected,country:()=>countryId,loading:()=>dataLoading,routes:()=>routes,filtered:()=>filteredRoutes(),region:()=>regionFilter,category:()=>category};\n';
const server=http.createServer((req,res)=>{
 const name=decodeURIComponent(new URL(req.url,'http://localhost').pathname).replace(/^\//,'')||'index.html',file=path.resolve(root,name);
 if(!file.startsWith(root+path.sep))return res.writeHead(403).end();
 try{
  let body=fs.readFileSync(file);
  if(name==='js/app.bundle.js')body=Buffer.from(body.toString().replace('\n})().catch(error=>','\n'+hook+'})().catch(error=>'));
  res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.json':'application/json','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'})[path.extname(file)]||'application/octet-stream');
  res.end(body);
 }catch{res.writeHead(404).end()}
});
const check=async(page,region,yes,no)=>{
 await page.locator('#region-tabs [data-region="'+region+'"]').click();
 await page.waitForFunction(id=>__EU_REGION_QA__.region()===id,region);
 const ids=await page.locator('#route-grid [data-route]').evaluateAll(nodes=>nodes.map(n=>n.dataset.route));
 assert.equal(new Set(ids).size,ids.length,'Region cards must not duplicate');
 for(const id of yes)assert.ok(ids.includes(id),id+' missing from '+region);
 for(const id of no)assert.ok(!ids.includes(id),id+' wrongly listed in '+region);
 assert.equal(await page.locator('#region-tabs [data-region="'+region+'"]').evaluate(n=>n.classList.contains('active')),true);
 return ids;
};
const openActualService=async(page,id)=>{
 await page.locator('#route-grid [data-route="'+id+'"]').click();
 await page.waitForFunction(id=>__EU_REGION_QA__.selected()?.id===id&&!__EU_REGION_QA__.selected()?.lazy,id,{timeout:60000});
 await page.locator('[data-selected-play="'+id+'"]').click();
 await page.waitForFunction(()=>document.body.dataset.currentScreen==='game-setup'&&document.querySelector('#journey-destination option'),null,{timeout:60000});
 assert.equal(await page.evaluate(()=>__EU_REGION_QA__.selected().geometryReady),true,'Filtered route must keep verified track and service picker');
 await page.evaluate(()=>__EU_REGION_QA__.go('rail-map'));
};
(async()=>{
 let browser;
 try{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome'});
  const page=await browser.newPage({viewport:{width:1440,height:960}});
  await page.addInitScript(()=>localStorage.setItem('trt-country','uk'));
  await page.goto('http://127.0.0.1:'+server.address().port,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>globalThis.__EU_REGION_QA__&&!__EU_REGION_QA__.loading()&&__EU_REGION_QA__.country()==='uk',null,{timeout:90000});
  await page.evaluate(()=>__EU_REGION_QA__.go('rail-map'));
  assert.ok(await page.locator('#region-tabs').isVisible(),'UK geographic tabs are visible');
  assert.equal(await page.locator('#region-tabs [data-region="uk-northern-ireland"]').count(),0,'No empty Northern Ireland tab');
  await check(page,'uk-london',['uk-bakerloo','uk-lner-east-coast'],['uk-glasgow-subway']);
  assert.ok(await page.locator('[data-route="uk-bakerloo"] .route-card-region').innerText().then(s=>s.includes('런던')));
  await page.locator('#category-tabs [data-category="uk-underground"]').click();
  assert.deepEqual(await page.evaluate(()=>__EU_REGION_QA__.filtered().map(r=>r.operatorId).filter(id=>id!=='uk-london-underground')),[]);
  assert.ok(await page.locator('#operator-filters [data-operator="uk-london-underground"]').count());
  await check(page,'uk-scotland',[],['uk-bakerloo','uk-glasgow-subway']);
  assert.equal(await page.evaluate(()=>__EU_REGION_QA__.category()),'uk-underground','Region does not reset independent type');
  await page.locator('#category-tabs [data-category="all"]').click();
  await check(page,'uk-scotland',['uk-glasgow-subway','uk-edinburgh-trams','uk-lner-east-coast'],['uk-bakerloo']);
  assert.equal(await page.locator('#operator-filters [data-operator="uk-london-underground"]').count(),0,'Operator scope respects region');
  await openActualService(page,'uk-glasgow-subway');
  await check(page,'uk-international',['uk-eurostar-london-paris','uk-eurostar-london-brussels','uk-eurostar-london-amsterdam'],['uk-bakerloo']);
  await page.evaluate(()=>__EU_REGION_QA__.go('home'));
  await page.locator('button[data-country="fr"]').click();
  await page.waitForFunction(()=>globalThis.__EU_REGION_QA__&&!__EU_REGION_QA__.loading()&&__EU_REGION_QA__.country()==='fr'&&__EU_REGION_QA__.routes().some(r=>r.id==='fr-paris-metro-1'),null,{timeout:90000});
  await page.evaluate(()=>__EU_REGION_QA__.go('rail-map'));
  assert.ok(await page.locator('#region-tabs').isVisible(),'France geographic tabs are visible');
  await check(page,'fr-11',['fr-paris-metro-1','fr-transilien-h'],['fr-lyon-metro-a']);
  assert.ok(await page.locator('[data-route="fr-paris-metro-1"] .route-card-region').innerText().then(s=>s.includes('일드프랑스')));
  await page.locator('#category-tabs [data-category="subway"]').click();
  await check(page,'fr-84',['fr-lyon-metro-a'],['fr-paris-metro-1']);
  assert.equal(await page.evaluate(()=>__EU_REGION_QA__.category()),'subway');
  await openActualService(page,'fr-lyon-metro-a');
  await page.locator('#category-tabs [data-category="all"]').click();
  await check(page,'fr-32',['fr-lille-metro-1','fr-transilien-h'],['fr-paris-metro-1']);
  await check(page,'fr-international',['fr-sncf-70319b17a388c6f9'],['fr-paris-metro-1']);
  console.log('PASS: UK / France real region tabs, region/type/operator intersection, multi-region cards, verified setup');
 }catch(error){console.error(error);process.exitCode=1;}finally{if(browser)await browser.close();server.close();}
})();
