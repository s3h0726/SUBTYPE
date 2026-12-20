'use strict';
const fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const {pathToFileURL}=require('node:url');
const {test}=require('node:test');
const root=path.resolve(__dirname,'..');
const chrome=['google-chrome','google-chrome-stable','chromium','chromium-browser'].find(n=>spawnSync('which',[n],{encoding:'utf8'}).status===0);
if(!chrome)throw Error('Headless Chrome is required');
const browserScript=String.raw`
document.documentElement.dataset.navigationBound='true';
const $=s=>document.querySelector(s);
const show=(id,name)=>{document.querySelectorAll('[data-screen]').forEach(s=>s.classList.toggle('active',s.id===id));document.body.dataset.currentScreen=name};
const colors=value=>{const m=value.match(/[\d.]+/g);return m?m.map(Number):[0,0,0,0]};
const lum=c=>c.slice(0,3).map(x=>x/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4).reduce((n,x,i)=>n+x*[.2126,.7152,.0722][i],0);
function bg(el){for(let n=el;n;n=n.parentElement){const v=colors(getComputedStyle(n).backgroundColor);if(v.length===3||v[3]===1)return v;}return[255,255,255];}
const issues=[];
function contrast(el,label){
 if(!el){issues.push(label+':missing');return}
 const style=getComputedStyle(el),color=colors(style.webkitTextFillColor||style.color),surface=bg(el),a=lum(color),b=lum(surface),ratio=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
 if(ratio<4.5||style.visibility==='hidden'||style.opacity==='0'||!el.getClientRects().length)issues.push(label+':'+ratio.toFixed(2)+' '+style.color+' on '+surface.join(','));
}
$('#route-grid').innerHTML='<button class="line-card tw-line-card" style="--route-color:#f6d000"><div class="line-card-identity"><span class="operator">운영사</span><h3 class="line-card-line-name" lang="ko">노선 이름</h3></div><p class="tw-route-native-subtitle" lang="zh-Hant">原文</p><footer><span>12개 역</span><span>선택</span></footer></button>';
$('#selected-line-preview').innerHTML='<div class="selected-line-card"><h3 id="selected-line-heading">선택한 노선</h3><p class="selected-line-native-name" lang="ja">原文</p><div class="selected-line-actions"><button class="selected-play">운행 시작</button></div></div>';
for(const theme of ['light','dark']){
 document.documentElement.dataset.theme=theme;
 show('screen-select','rail-map');
 for(const selector of ['#route-grid h3','#route-grid .operator','#route-grid p','#route-grid footer span','#selected-line-heading','.selected-line-native-name','.selected-play'])contrast($(selector),theme+':'+selector);
 const list=$('.line-list-panel');
 if(!list.getClientRects().length||$('#screen-select .route-map-panel')||$('#screen-select [data-route-view]'))issues.push(theme+':catalogue must contain list only');
 $('#screen-select').dataset.routeDensity='cards';
 if(getComputedStyle($('#route-grid')).gridTemplateColumns.trim().split(/\s+/).length<2)issues.push(theme+':catalogue must have multiple columns');
 show('screen-setup','game-setup');
 const map=$('.route-map-panel');
 if(!map.getClientRects().length||!$('#screen-setup').contains(map))issues.push(theme+':setup map missing');
 for(const selector of ['.route-map-toolbar strong','.route-map-toolbar small'])contrast($(selector),theme+':'+selector);
 show('screen-home','home');
 for(const selector of ['.country-card-content strong','.country-card-content small','.world-home-heading h1','.country-continue span','.home-version-badge'])contrast($(selector),theme+':'+selector);
}
document.body.dataset.mapUiResult=issues.length?'FAIL':'PASS';
document.body.dataset.mapUiErrors=issues.join(' | ');
`;
for(const [w,h] of [[1440,900],[390,844]]){
 test('computed map and home text contrast at '+w+'x'+h,()=>{
  const fixture=path.join(root,'.map-picker-browser-'+w+'.html');
  const html=fs.readFileSync(path.join(root,'index.html'),'utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<link[^>]*https?:\/\/[^>]*>/gi,'');
  fs.writeFileSync(fixture,html.replace('</body>','<script>window.addEventListener("load",()=>{'+browserScript+'});</script></body>'));
  try{
   const result=spawnSync(chrome,['--headless=new','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--allow-file-access-from-files','--window-size='+w+','+h,'--virtual-time-budget=2000','--dump-dom',pathToFileURL(fixture).href],{encoding:'utf8',timeout:30000,maxBuffer:8*1024*1024});
   assert.equal(result.status,0,(result.stderr||'').slice(-1000));
   assert.equal(result.stdout.match(/data-map-ui-result="(PASS|FAIL)"/)?.[1],'PASS',result.stdout.match(/data-map-ui-errors="([^"]*)"/)?.[1]||'Missing contrast test result');
  }finally{fs.rmSync(fixture,{force:true});}
 });
}
