'use strict';
// Synthetic editor RGB -> actual service picker -> gameplay -> Leaflet.
// This test does not endorse or modify any published palette value.
// Physical route/nameplate identity must stay independent.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),fallback=process.env.SUBTYPE_DATA_ROOT||root;
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2'};
async function serve(){
  const server=http.createServer((req,res)=>{
    let relative;
    try{relative=decodeURIComponent(new URL(req.url,'http://localhost').pathname).replace(/^\/+/, '')||'index.html';}
    catch{res.writeHead(400).end();return;}
    if(relative.split('/').includes('..')){res.writeHead(403).end();return;}
    const file=[root,fallback].map(base=>path.join(base,relative)).find(f=>fs.existsSync(f)&&fs.statSync(f).isFile());
    if(!file){res.writeHead(404).end();return;}
    res.writeHead(200,{'content-type':mime[path.extname(file)]||'application/octet-stream','cache-control':'no-store'});
    fs.createReadStream(file).pipe(res);
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  return {server,url:'http://127.0.0.1:'+server.address().port+'/'};
}
const rgb=hex=>'rgb('+[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)).join(', ')+')';
const cases=[
  {routeId:'line-28010',search:'副都心線',pattern:'fukutoshin-express-wakoshi-shibuya',journey:'journey:journey-fukutoshin-express-wakoshi-shibuya',editorKey:'journey:journey-fukutoshin-express-wakoshi-shibuya',color:'#A135D7',line:'#9C5E31'},
  {routeId:'line-28010',search:'副都心線',pattern:'fukutoshin-commuter-express-wakoshi-shibuya',journey:'journey:journey-fukutoshin-commuter-express-wakoshi-shibuya',editorKey:'journey:journey-fukutoshin-commuter-express-wakoshi-shibuya',color:'#15C4B8',line:'#9C5E31'},
  {routeId:'line-28010',search:'副都心線',pattern:'급행',journey:'catalog:28010:83:forward',editorKey:'catalog:28010:83',color:'#D97613',line:'#9C5E31'},
];
const style=(locator,property)=>locator.evaluate((el,key)=>getComputedStyle(el)[key],property);
const custom=(locator,property)=>locator.evaluate((el,key)=>getComputedStyle(el).getPropertyValue(key).trim().toUpperCase(),property);
async function assertSwatch(locator,color,label){
  await locator.waitFor({state:'visible',timeout:30000});
  assert.equal((await locator.getAttribute('data-jp-service-color'))?.toUpperCase(),color,label+' data color');
  // Let real CSS transitions settle after an active-card click.
  for(let i=0;i<30&&await style(locator,'borderInlineStartColor')!==rgb(color);i++)await new Promise(resolve=>setTimeout(resolve,100));
  const actual=await style(locator,'borderInlineStartColor');
  if(actual!==rgb(color))console.log('swatch diagnostic',await locator.evaluate(el=>({country:document.documentElement.dataset.country,style:el.getAttribute('style'),html:el.outerHTML.slice(0,450),computed:getComputedStyle(el).getPropertyValue('--jp-service-color'),rules:[...document.styleSheets].flatMap(sheet=>{try{const matches=[];const visit=rules=>{for(const r of rules){if(r.cssRules){if(r.conditionText&&!matchMedia(r.conditionText).matches)continue;visit(r.cssRules)}else if(r.selectorText){try{if(el.matches(r.selectorText)&&/(border|shadow)/.test(r.style.cssText))matches.push([sheet.href,r.selectorText,r.style.cssText])}catch{}}}};visit(sheet.cssRules);return matches}catch{return[]}})})));
  assert.equal(actual,rgb(color),label+' computed color');
}
test('synthetic Japanese journey colors flow through real selection to gameplay without recoloring the physical line',{timeout:240000},async()=>{
  const {server,url}=await serve();
  let browser;
  try{
    browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined});
    for(const spec of cases){
      const context=await browser.newContext({viewport:{width:1440,height:1000},colorScheme:'light',ignoreHTTPSErrors:true});
      const page=await context.newPage(),errors=[];
      page.on('pageerror',error=>errors.push(error.message));
      try{
        // Optional offline copy of the real Leaflet distribution (not a mock).
        if(process.env.LEAFLET_DIST_DIR){
          await page.route('https://unpkg.com/leaflet@1.9.4/dist/**',route=>{
            const rel=new URL(route.request().url()).pathname.split('/dist/')[1];
            const file=path.join(process.env.LEAFLET_DIST_DIR,rel);
            return fs.existsSync(file)?route.fulfill({path:file,contentType:mime[path.extname(file)]||'application/octet-stream'}):route.continue();
          });
        }
        // Supply distinctive test-only values via the exact production fetch.
        // Never modify the checked-in editor-overrides.json or route sources.
        await page.route('**/data/editor-overrides.json',async route=>{
          const response=await route.fetch();
          const doc=await response.json();
          doc.services||={};
          for(const entry of cases){
            const before=doc.services[entry.editorKey];
            doc.services[entry.editorKey]={...(typeof before==='string'?{ko:before}:before||{}),color:entry.color};
          }
          await route.fulfill({response,json:doc});
        });
        await page.addInitScript(()=>localStorage.setItem('trt:settings',JSON.stringify({theme:'light',mapMode:'geographic',motion:false})));
        await page.goto(url,{waitUntil:'domcontentloaded'});
        await page.waitForFunction(()=>/^[1-9]\d*개 노선/.test(document.getElementById('route-count')?.textContent||''),{},{timeout:90000});
        assert.equal(await page.evaluate(key=>window.TRT_EDITOR_OVERRIDES?.services?.[key]?.color,spec.editorKey),spec.color,'synthetic editor override not loaded');
        await page.locator('.country-continue').click();
        await page.locator('#route-search').fill(spec.search);
        const card=page.locator('#route-grid [data-route="'+spec.routeId+'"]');
        await card.waitFor({timeout:30000});
        assert.equal(await custom(card,'--route-color'),spec.line,'physical route card RGB');
        await card.click();
        await page.locator('[data-selected-play]').waitFor({timeout:90000});
        await page.locator('[data-selected-play]').click();
        await page.locator('#screen-setup.active').waitFor({timeout:30000});
        const pattern=page.locator('[data-operating-pattern="'+spec.pattern+'"]');
        await pattern.waitFor({timeout:30000});await pattern.click();
        const journey=page.locator('[data-operating-journey="'+spec.journey+'"]');
        if(!await journey.count()){
          const forward=page.locator('[data-operating-direction="forward"]');
          if(await forward.count())await forward.click();
        }
        await journey.waitFor({timeout:30000});await journey.click();
        await assertSwatch(journey,spec.color,'journey card');
        await assertSwatch(pattern,spec.color,'selected pattern card');
        await assertSwatch(page.locator('#operating-selected'),spec.color,'selected journey summary');
        assert.equal(await page.locator('#journey-destination').inputValue(),spec.journey,'selected journey identity');
        const submit=page.locator('#setup-form button[type="submit"]');
        assert(await submit.isEnabled(),'selected audited journey is not playable');
        await submit.click();
        await page.locator('#screen-game.active').waitFor({timeout:30000});
        await page.locator('#departure-overlay').waitFor({state:'hidden',timeout:15000});
        for(const [id,label] of [['#game-service-name','game header'],['#station-service-footer','station service footer']]){
          const el=page.locator(id);
          await el.waitFor({state:'visible',timeout:30000});
          assert.equal((await el.getAttribute('data-jp-service-color'))?.toUpperCase(),spec.color,label+' data color');
          assert.equal(await style(el,'backgroundColor'),rgb(spec.color),label+' computed background');
        }
        assert.equal(await custom(page.locator('#station-sign'),'--route-color'),spec.line,'physical station nameplate must retain line RGB');
        await page.waitForFunction(c=>window.__TRT_MAP_DEBUG__?.servicePaint?.toUpperCase()===c&&!!document.querySelector('#route-map .osm-train'),spec.color,{timeout:45000});
        const marker=page.locator('#route-map .osm-train').first();
        assert.equal(await custom(marker,'--train-color'),spec.color,'rendered train marker RGB');
        const strokes=await page.locator('#route-map .leaflet-overlay-pane svg path').evaluateAll(paths=>paths.map(el=>el.getAttribute('stroke')?.toUpperCase()));
        assert(strokes.includes(spec.color),'service RGB missing from actual map strokes: '+JSON.stringify(strokes));
        assert.equal(await page.evaluate(()=>window.__TRT_MAP_DEBUG__?.servicePaint?.toUpperCase()),spec.color,'Leaflet service polyline option');
        assert.deepEqual(errors,[],'unexpected page errors');
        console.log(spec.journey+': '+spec.color+' picker, gameplay, Leaflet; physical sign '+spec.line);
      }finally{await context.close()}
    }
  }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
});
