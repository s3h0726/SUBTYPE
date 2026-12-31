'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawnSync}=require('node:child_process');
const vm=require('node:vm');
const {pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'..');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const styles=[...html.matchAll(/<link\b[^>]*href="\.\/(css\/[^"?]+)(?:\?[^"]*)?"[^>]*>|<style\b[^>]*>([\s\S]*?)<\/style>/g)].map(match=>match[1]?fs.readFileSync(path.join(root,match[1]),'utf8'):match[2]);
const primary='#D0CA94',secondary='#C84323'; // test-only example, not palette data.
const route=`--route-color:${primary};--route-color2:${secondary}`;
const service=`--jp-service-color:${primary};--service-color2:${secondary};--jp-service-ink:#fff`;
const dual=`data-jp-service-color="${primary}" data-service-color2="${secondary}" style="${service}"`;
// Use the real schematic renderer to exercise its exact SVG paint in Chrome.
const ctx=vm.createContext({escapeHtml:x=>String(x??'')});
const renderer=fs.readFileSync(path.join(root,'js/route-renderer.js'),'utf8').replace(/^import[^\n]*\n/gm,'').replace(/\bexport\s+/g,'');
vm.runInContext(renderer+'\nObject.assign(globalThis,{renderSvg});',ctx);
const schematic={};ctx.renderSvg(schematic,{countryId:'jp',serviceColor:primary,serviceColor2:secondary,stations:[{ko:'A'},{ko:'B'}]});
const test=()=>{
 try{
  const foreground='rgb(200, 67, 35)',background='rgb(208, 202, 148)';
  const check=(selector,property,expected)=>{const element=document.querySelector(selector),actual=getComputedStyle(element)[property];if(actual!==expected)throw Error(selector+' '+property+': '+actual+' != '+expected)};
  for(const theme of ['light','dark']){
   document.documentElement.dataset.theme=theme;
   for(const selector of ['#route','#selected','#service','#operating-selected','#game-line-name','#station-line-label','#game-service-name','#station-service-footer','#departure-line','#departure-service']){check(selector,'color',foreground);check(selector,'backgroundColor',background)}
   for(const selector of ['#route h3','#route p','#selected-line-heading','#selected .selected-line-native-name','#service strong','#operating-selected p','#station-line-label b','#station-line-label small'])check(selector,'color',foreground);
   for(const selector of ['#single','#single-service'])if(getComputedStyle(document.querySelector(selector)).backgroundColor===background)throw Error('Single RGB unexpectedly got second color: '+selector);
   check('#route h3','textAlign','center');
   check('#dual-map svg > path:nth-of-type(1)','stroke',background);
   check('#dual-map svg > path:nth-of-type(1)','strokeWidth','11px');
   check('#dual-map svg > path:nth-of-type(2)','stroke',foreground);
   check('#dual-map svg > path:nth-of-type(2)','strokeWidth','5px');
   const stripe=getComputedStyle(document.querySelector('#dual-stop-list')).borderImageSource;
   if(!stripe.includes(background)||!stripe.includes(foreground)||stripe.indexOf(background)>stripe.indexOf(foreground)||stripe.lastIndexOf(background)<stripe.lastIndexOf(foreground))throw Error('Stop stripe is not RGB1/RGB2/RGB1: '+stripe);
   if(getComputedStyle(document.querySelector('#route'),'::after').content!=='none')throw Error('Old split swatch still present');
  }
  // Removing RGB2 from the same element must restore the original single-color styling.
  const element=document.querySelector('#service');element.removeAttribute('data-service-color2');element.style.removeProperty('--service-color2');
  if(getComputedStyle(element).backgroundColor===background)throw Error('Cleared second color remained visible');
  document.documentElement.dataset.testResult='PASS';
 }catch(error){document.documentElement.dataset.testResult='FAIL';document.body.append(document.createTextNode(String(error)))}
};
const fixture=`<!doctype html><html data-country="jp" data-theme="light"><head><meta charset="utf-8"><style>${styles.join('\n')}\n*{transition:none!important;animation:none!important}</style></head><body><section id="screen-select" class="screen active"><div id="route-grid" class="line-card-grid"><button id="route" class="line-card selected tw-line-card" style="${route}"><div class="line-card-identity"><span class="operator">JR</span><h3 class="line-card-line-name" lang="ko">선라이즈 익스프레스</h3></div><p class="tw-route-native-subtitle">サンライズ瀬戸・サンライズ出雲</p><footer><span>12개 역</span></footer></button><button id="single" class="line-card" style="--route-color:#112233"><h3>Single</h3></button></div><div id="selected-line-preview"><div id="selected" class="selected-line-card" style="${route}"><div class="selected-line-operator">JR</div><h3 id="selected-line-heading">サンライズ瀬戸・サンライズ出雲</h3><p class="selected-line-native-name" lang="ja">SUNRISE EXPRESS | 선라이즈 세토·이즈모</p></div></div></section><section id="screen-setup" class="screen active"><div class="setup-form"><div class="operating-pattern-cards"><button id="service" class="operating-pattern-card is-active" aria-pressed="true" ${dual}><strong>선라이즈 익스프레스</strong><span>운행 가능</span></button><button id="single-service" data-jp-service-color="#112233" style="--jp-service-color:#112233;--jp-service-ink:#fff"><strong>Single</strong></button></div><div id="dual-map">${schematic.innerHTML}</div><div data-dual-rgb="true" style="${route}"><ol id="dual-stop-list" class="stop-pattern-list"><li>역 A</li></ol></div><div id="operating-selected" ${dual}><strong>도쿄</strong><p>선라이즈</p></div></div></section><section id="screen-game" class="screen active"><h2 id="game-line-name" style="${route}"><span>선라이즈</span></h2><small id="game-service-name" ${dual}>선라이즈</small><div id="station-sign" class="station-sign" style="${route}"><div id="station-line-label"><b>선라이즈</b><small>サンライズ</small></div><div class="station-sign-strip"></div><div id="station-service-footer" ${dual}>운행계통</div></div></section><div id="departure-overlay" style="${route}"><h2 id="departure-line"><span>선라이즈</span></h2><strong id="departure-service" ${dual}>선라이즈</strong></div><script>(${test.toString()})();</script></body></html>`;
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'subtype-dual-rgb-'));
try{
 const file=path.join(dir,'fixture.html');fs.writeFileSync(file,fixture);
 const chrome=process.env.CHROME_PATH||['google-chrome','google-chrome-stable','chromium','chromium-browser'].find(cmd=>spawnSync(cmd,['--version'],{encoding:'utf8'}).status===0);
 assert(chrome,'Chrome is required for computed-color regression');
 const run=spawnSync(chrome,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--disable-background-networking','--dump-dom',pathToFileURL(file).href],{encoding:'utf8',timeout:60000,maxBuffer:4*1024*1024});
 assert.equal(run.status,0,run.error?.message||run.stderr);
 assert(run.stdout.includes('data-test-result="PASS"'),run.stdout.slice(-2000));
 console.log('PASS: exact dual-RGB foreground/background and map outer/center paint in light and dark, single-color and clear intact');
}finally{fs.rmSync(dir,{recursive:true,force:true})}
