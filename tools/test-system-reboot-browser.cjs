'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),fallback=process.env.SUBTYPE_DATA_ROOT||root;
const resolutions=[[360,800],[390,844],[768,1024],[1280,720],[1920,1080],[2560,1440]];
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.woff2':'font/woff2'};
function serverFor(source){
  const server=http.createServer((req,res)=>{
    let relative;
    try{relative=decodeURIComponent(new URL(req.url,'http://localhost').pathname).replace(/^\/+/,'')||'index.html';}
    catch{res.writeHead(400).end();return;}
    if(relative.split('/').includes('..')){res.writeHead(400).end();return;}
    const file=[source,fallback].map(base=>path.join(base,relative)).find(name=>fs.existsSync(name)&&fs.statSync(name).isFile());
    if(!file){res.writeHead(404).end();return;}
    res.writeHead(200,{'content-type':mime[path.extname(file)]||'application/octet-stream','cache-control':'no-store'});
    fs.createReadStream(file).pipe(res);
  });
  return new Promise(resolve=>server.listen(0,'127.0.0.1',()=>resolve({server,url:`http://127.0.0.1:${server.address().port}/`})));
}
const visible=page=>page.locator('[data-screen].active');
async function layout(page,label){
  const overflow=await page.evaluate(()=>({actual:document.documentElement.scrollWidth,expected:innerWidth}));
  assert(overflow.actual<=overflow.expected+2,`${label} horizontal overflow: ${overflow.actual} > ${overflow.expected}`);
}
async function screenshot(page,id){
  const dir=process.env.SUBTYPE_SCREENSHOT_DIR;
  if(dir){fs.mkdirSync(dir,{recursive:true});await page.screenshot({path:path.join(dir,id+'.png'),animations:'disabled'});}
}
async function loaded(page,url){
  await page.goto(url,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>/^[1-9]\d*개 노선/.test(document.getElementById('route-count')?.textContent||''),{},{timeout:90000});
}
async function captureBaseline(page,url,label){
  await loaded(page,url);
  await screenshot(page,`before-home-${label}`);
  await page.locator('.country-continue').click();
  await page.locator('#route-search').fill('山手線');
  await page.locator('#route-grid [data-route="line-11302"]').click({timeout:30000});
  await page.locator('[data-selected-play]').waitFor({timeout:90000});
  await screenshot(page,`before-route-${label}`);
  await page.locator('[data-selected-play]').click();
  await page.locator('#screen-setup.active').waitFor();
  await screenshot(page,`before-service-${label}`);
  await page.locator('#setup-form button[type="submit"]').click();
  await page.locator('#screen-game.active').waitFor();
  await page.locator('#departure-overlay').waitFor({state:'hidden'});
  await screenshot(page,`before-game-${label}`);
  await page.evaluate(()=>window.TRTNavigation.showScreen('settings'));
  await screenshot(page,`before-settings-${label}`);
  await page.evaluate(()=>window.TRTNavigation.showScreen('custom-list'));
  await page.locator('[data-action="custom-new"]').last().click();
  await page.locator('#screen-custom.active').waitFor();
  await screenshot(page,`before-custom-${label}`);
}
async function tokens(page){
  const results=await page.evaluate(()=>{
    const styles=getComputedStyle(document.documentElement);
    const rgb=value=>{const v=value.trim().replace('#','');return v.length===6?[0,2,4].map(i=>parseInt(v.slice(i,i+2),16)):null;};
    const luminance=c=>c.map(x=>x/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4).reduce((s,x,i)=>s+x*[.2126,.7152,.0722][i],0);
    return [['--text-primary','--surface'],['--text-secondary','--surface'],['--text-muted','--surface'],['--on-accent','--accent'],['--border','--surface']].map(([fg,bg])=>{
      const a=rgb(styles.getPropertyValue(fg)),b=rgb(styles.getPropertyValue(bg));
      if(!a||!b)return{fg,bg,ratio:0};
      const x=luminance(a),y=luminance(b);
      return{fg,bg,ratio:(Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
    });
  });
  for(const c of results)assert(c.ratio>=(c.fg==='--border'?3:4.5),`${c.fg}/${c.bg}: ${c.ratio.toFixed(2)}`);
}
test('actual application layout, navigation and theme tokens at requested viewports',{timeout:900000},async()=>{
  const app=await serverFor(root),baseline=process.env.SUBTYPE_BASELINE_ROOT?await serverFor(process.env.SUBTYPE_BASELINE_ROOT):null;
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined});
  try{
    const sizes=process.env.SUBTYPE_VIEWPORT?resolutions.filter(([w,h])=>`${w}x${h}`===process.env.SUBTYPE_VIEWPORT):resolutions;
    assert(sizes.length,'requested viewport is defined');
    for(const [width,height] of sizes)for(const theme of ['light','dark']){
      const context=await browser.newContext({viewport:{width,height},colorScheme:theme});
      const page=await context.newPage(),errors=[];
      page.on('pageerror',error=>errors.push(error.message));
      await page.addInitScript(theme=>localStorage.setItem('trt:settings',JSON.stringify({theme})),theme);
      const label=`${width}x${height}-${theme}`;
      try{
        if(baseline)await captureBaseline(page,baseline.url,label);
        await loaded(page,app.url);
        await page.waitForFunction(theme=>document.documentElement.dataset.theme===theme,theme);
        await page.getByRole('heading',{name:'다음 역은, 당신의 타이핑으로.'}).waitFor();
        await page.waitForFunction(()=>document.querySelectorAll('.country-count').length>=8);
        await tokens(page);await layout(page,'home '+label);await screenshot(page,`after-home-${label}`);
        await page.keyboard.press('/');
        assert.equal(await page.evaluate(()=>document.activeElement?.id),'country-search-input');
        if(width<=580){
          const nav=await page.locator('.home-quick-menu button').evaluateAll(buttons=>buttons.map(button=>({w:button.getBoundingClientRect().width,h:button.getBoundingClientRect().height})));
          assert(nav.length===4&&nav.every(button=>button.w>=44&&button.h>=44),'mobile home controls must remain reachable');
        }
        await page.locator('button[data-country-view="list"]').click();
        assert.equal(await page.locator('.world-home-layout').getAttribute('data-country-view'),'list');
        await page.locator('button[data-country-view="map"]').click();
        await page.locator('#country-favorite').click();
        assert.equal(await page.locator('#country-favorite').getAttribute('aria-pressed'),'true');
        await page.locator('.country-continue').click();
        await visible(page).filter({has:page.locator('#route-grid')}).waitFor();
        if(width<=580)for(const button of await page.locator('.topbar nav button').all())assert(await button.isVisible(),'mobile primary navigation must remain visible');
        await page.locator('button[data-route-density="cards"]').click();
        assert.equal(await page.locator('#screen-select').getAttribute('data-route-density'),'cards');
        await page.locator('button[data-route-density="rows"]').click();
        await page.locator('#route-search').fill('山手線');
        const route=page.locator('#route-grid [data-route="line-11302"]');
        await route.waitFor({timeout:30000});await route.click();
        await page.locator('[data-selected-play]').waitFor({timeout:90000});
        const columns=await page.locator('#route-grid').evaluate(el=>getComputedStyle(el).gridTemplateColumns.trim().split(/\s+/).length);
        assert(columns>=2,'dense list must render multiple columns');
        await layout(page,'route list '+label);await screenshot(page,`after-route-${label}`);
        await page.locator('[data-selected-play]').click();
        await page.locator('#screen-setup.active').waitFor();
        await page.locator('#operating-direction-cards button').first().waitFor();
        await layout(page,'service '+label);await screenshot(page,`after-service-${label}`);
        await page.locator('#setup-form button[type="submit"]').click();
        await page.locator('#screen-game.active').waitFor({timeout:30000});
        await page.locator('#typing-input').waitFor({state:'attached'});
        await page.locator('#departure-overlay').waitFor({state:'hidden'});
        await page.locator('#game-immersive-toggle').click();
        assert.equal(await page.locator('#screen-game').getAttribute('data-immersive'),'true');
        assert(!(await page.locator('#journey-progress-meter').isVisible()),'immersive mode hides supplementary progress');
        await page.locator('#game-immersive-toggle').click();
        assert(await page.locator('#journey-progress-meter').isVisible(),'journey progress must be visible outside immersive mode');
        await layout(page,'game '+label);await screenshot(page,`after-game-${label}`);
        await page.evaluate(()=>window.TRTNavigation.showScreen('settings'));
        await page.locator('#screen-settings.active').waitFor();
        assert.equal(await page.locator('.settings-section-nav a').count(),8);
        await page.locator('select[name="mapLabels"]').selectOption('high');
        await page.locator('#settings-form button[type="submit"]').click();
        assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('trt:settings')).mapLabels),'high');
        await layout(page,'settings '+label);await screenshot(page,`after-settings-${label}`);
        await page.evaluate(()=>window.TRTNavigation.showScreen('custom-list'));
        await page.locator('[data-action="custom-new"]').last().click();
        await page.locator('#screen-custom.active').waitFor();
        await layout(page,'custom '+label);await screenshot(page,`after-custom-${label}`);
        assert.deepEqual(errors,[],`runtime errors at ${label}`);
      }finally{await context.close();}
    }
  }finally{await browser.close();await new Promise(resolve=>app.server.close(resolve));if(baseline)await new Promise(resolve=>baseline.server.close(resolve));}
});
test('all supported country catalogues, selected map and free-drive planner',{timeout:300000},async()=>{
  const app=await serverFor(root),browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined});
  const context=await browser.newContext({viewport:{width:1280,height:720}});
  const page=await context.newPage(),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  try{
    await loaded(page,app.url);
    for(const country of ['kr','hk','mo','tw','th','uk','fr','jp']){
      if(country==='hk'||country==='mo'){
        await page.locator('[data-country-group="sar"]').click();
        await page.locator(`[data-hk-mo-choice="${country}"]`).click();
      }else await page.locator(`button[data-country="${country}"]`).click();
      try{
        await page.waitForFunction(id=>{
          const summary=document.getElementById('data-summary');
          return document.documentElement.dataset.country===id&&!summary?.classList.contains('error')&&!summary?.textContent.includes('불러오는 중')&&/^[1-9]\d*개 (?:노선|운행방향)/.test(document.getElementById('route-count')?.textContent||'');
        },country,{timeout:90000});
      }catch(error){
        const state=await page.evaluate(()=>({
          country:document.documentElement.dataset.country,
          summary:document.getElementById('data-summary')?.textContent,
          routeCount:document.getElementById('route-count')?.textContent,
          errors:window.__TRT_RUNTIME_ERRORS__,
        }));
        throw new Error(`Country ${country} failed: ${JSON.stringify(state)}`,{cause:error});
      }
    }
    await page.locator('.country-continue').click();
    await page.locator('#route-search').fill('山手線');
    await page.locator('#route-grid [data-route="line-11302"]').click({timeout:30000});
    await page.locator('[data-selected-play]').waitFor({timeout:90000});
    await page.locator('[data-selected-play]').click();
    await page.locator('#screen-setup.active').waitFor();
    await page.waitForFunction(()=>/^[1-9]\d*개 노선 선로 표시/.test(document.getElementById('route-map-status')?.textContent||''),{},{timeout:60000});
    await screenshot(page,'after-map-selected-1280x720');
    await page.locator('#screen-setup [data-nav="rail-map"]').click();
    await page.locator('#selected-route-plan').click();
    await page.locator('#screen-free-drive.active').waitFor({timeout:90000});
    const origin=await page.locator('#planner-origin-station').inputValue();
    assert(origin,'selected line provides a real departure station');
    const options=await page.locator('#planner-destination-station option').evaluateAll(elements=>elements.map(el=>el.value).filter(Boolean));
    const destination=options.find(value=>JSON.parse(value)[1]==='line-11302'&&JSON.parse(value)[0]!==JSON.parse(origin)[0]);
    assert(destination,'selected railway has an alternate destination');
    await page.locator('#planner-destination-station').selectOption(destination);
    await page.locator('#planner-launch:not(:disabled)').waitFor();
    await screenshot(page,'after-free-drive-planner-1280x720');
    await page.locator('#planner-launch').click();
    await page.locator('#screen-game.active.free-drive-active').waitFor();
    assert(await page.locator('#game-navigation').isVisible());
    await page.evaluate(()=>window.TRTNavigation.showScreen('custom-list'));
    await page.locator('[data-action="custom-new"]').last().click();
    await page.locator('#screen-custom.active').waitFor();
    await page.locator('#station-master-search').fill('有楽町');
    await page.locator('#station-search-results .station-search-result').filter({has:page.getByText('有楽町',{exact:true})}).locator('[data-add-master]').first().click({timeout:90000});
    await page.waitForFunction(()=>document.querySelectorAll('#station-editor .station-row').length===1);
    await page.locator('#station-master-search').fill('新橋');
    await page.locator('#station-search-results .station-search-result').filter({has:page.getByText('新橋',{exact:true})}).locator('[data-route-to]').first().click({timeout:90000});
    await page.waitForFunction(()=>document.querySelectorAll('#station-editor .station-row').length>=2);
    await page.locator('#save-route').click();
    await page.locator('#screen-custom-list.active').waitFor();
    assert(await page.evaluate(()=>JSON.parse(localStorage.getItem('tokyoRailTyping.customRoutes.v1')||'[]').length>0),'created railway route persists');
    assert.deepEqual(errors,[]);
  }finally{await context.close();await browser.close();await new Promise(resolve=>app.server.close(resolve));}
});
