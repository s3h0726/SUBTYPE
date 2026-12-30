#!/usr/bin/env node
'use strict';
// Regressions for displaying ALL Japanese operating patterns without
// incorrectly allowing unassembled/unverified patterns to launch.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const source=read('js/app.js'),bundle=read('js/app.bundle.js');
function extract(start,end){
  const i=source.indexOf(start),j=source.indexOf(end,i+start.length);
  assert(i>=0&&j>i,'Missing production function '+start);
  return source.slice(i,j);
}
const listCode=extract('function actualOperatingChoices(route){','function operatingPatternKey(choice){');
const pickerCode=extract('function configureJourneyPicker(){','function openSetup(route){');
test('full catalog is unchanged and display no longer filters unplayable services',()=>{
  const text=read('js/nationwide-service-catalog.js');
  const catalog=JSON.parse(text.split('window.TRT_NATIONWIDE_SERVICE_CATALOG=')[1].trim().replace(/;\s*$/,''));
  assert(Object.keys(catalog.lines).length>=600);
  assert(Object.values(catalog.lines).reduce((n,line)=>n+(line.patterns||[]).length,0)>=2571);
  assert(!listCode.includes('choices.filter(choice=>operatingChoicePlayable'));
  assert(!listCode.includes('if(!duplicate)add(choice)'));
  assert(bundle.includes('function operatingChoiceStatus(choice,route){'));
  assert(bundle.includes('if(choices.length)return choices.sort'));
  assert(bundle.includes('if(selected?.countryId===\'jp\'){const state=operatingChoiceStatus'));
});
test('unplayable Shinkansen patterns remain listed in both directions without deduplication',()=>{
  const shared={originNames:{ja:'東京',ko:'도쿄'},destinationNames:{ja:'博多',ko:'하카타'},originId:'tokyo',destinationId:'hakata',trainType:{id:'nozomi',names:{ko:'노조미'}},patternName:{ko:'노조미'}};
  const fakePatterns=[{id:'a',type:{ko:'노조미'}},{id:'b',type:{ko:'노조미'}},{id:'c',type:{ko:'고다마'}}];
  const context={
    serviceJourneysForRoute:()=>[],servicePatternsForRoute:()=>[],trainTypeFor:()=>null,
    nexOperatingChoices:()=>[{id:'nex-1'},{id:'nex-2'}],
    famousLimitedExpressChoices:()=>[{id:'express-1'},{id:'express-2'}],
    koreanVerifiedChoices:()=>[],
    nationwideCatalogLine:()=>({data:{patterns:fakePatterns}}),
    catalogPatternChoice:(route,p,reverse)=>({...shared,id:p.id+(reverse?'-reverse':'-forward'),kind:'catalog',direction:reverse?'reverse':'forward',catalogPattern:p}),
    journeyLabel:value=>typeof value==='string'?value:value?.names?.ko||value?.ko||'',
    normalize:v=>String(v).trim(),
    globalThis:{TRT_RAIL_SYSTEM:{throughServices:[],trainServices:[]}}
  };
  vm.createContext(context);
  vm.runInContext(listCode+';globalThis.readOperatingChoices=actualOperatingChoices',context);
  const list=context.globalThis.readOperatingChoices({id:'shinkansen-tokaido',countryId:'jp',stations:[{id:'tokyo',ja:'東京'},{id:'hakata',ja:'博多'}],services:[]});
  assert.equal(list.length,6,'must preserve all three patterns in both directions, even identical endpoints');
  assert.equal(new Set(list.map(item=>item.id)).size,6);
  assert.equal(context.globalThis.readOperatingChoices({id:'line-11328',countryId:'jp'}).length,2,'NEX must retain unavailable directions');
  assert.equal(context.globalThis.readOperatingChoices({id:'famous',countryId:'jp',famousExpress:true}).length,2,'famous expresses must not be silently filtered');
});
test('picker shows unavailable journeys with reason and disables launch only for them',()=>{
  function element(){
    const e={hidden:false,value:'',disabled:false,dataset:{},style:{},textContent:'',options:[],onchange:null};
    Object.defineProperty(e,'innerHTML',{get(){return e._html||''},set(v){e._html=v;const values=[...v.matchAll(/<option value="([^"]*)"/g)].map(x=>x[1]);e.options=values;e.value=values[0]||''}});
    e.replaceChildren=()=>{e.innerHTML=''};
    return e;
  }
  const nodes=new Map(['#journey-picker','#journey-pattern','#journey-direction','#journey-origin','#journey-destination','#journey-summary','#service-direction','#setup-form button[type="submit"]','#setup-route .route-endpoints'].map(key=>[key,element()]));
  const make=(id,playable)=>({kind:'catalog',id,originId:'tokyo',destinationId:'hakata',originNames:{ko:'도쿄',ja:'東京'},destinationNames:{ko:'하카타',ja:'博多'},direction:'forward',patternName:{ko:'노조미'},trainType:{id:'nozomi',names:{ko:'노조미'}},catalogPattern:{id},playable});
  const list=[make('ok',true),make('blocked-one',false),make('blocked-two',false)];
  const ctx={window:{},
    $:key=>nodes.get(key),selected:{countryId:'jp',id:'shinkansen-tokaido'},
    koreaFamilyChoices:null,actualOperatingChoices:()=>list,
    operatingChoiceStatus:choice=>choice.playable?{playable:true,reason:''}:{playable:false,reason:'검증되지 않은 분기 선형'},
    operatingPatternKey:choice=>choice.patternName.ko,
    operatingPatternLabel:choice=>choice.patternName.ko,
    operatingDirectionLabel:()=> '도쿄 → 하카타',
    journeyStationKey:(names,id)=>names?.ja||id,
    journeyLabel:n=>typeof n==='string'?n:n?.ko||n?.names?.ko||n?.ja||'',
    normalize:v=>String(v).trim().toLowerCase(),
    escapeHtml:v=>String(v).replaceAll('&','&amp;').replaceAll('"','&quot;')
  };
  vm.createContext(ctx);
  vm.runInContext(pickerCode+';configureJourneyPicker()',ctx);
  const dest=nodes.get('#journey-destination'),submit=nodes.get('#setup-form button[type="submit"]'),summary=nodes.get('#journey-summary');
  assert.equal(dest.options.length,3,'same-type same-destination patterns must remain separately selectable');
  assert.equal(submit.disabled,false,'playable entry should be preselected');
  assert.match(summary.textContent,/등록 3개 \/ 실행 가능 1개/);
  dest.value='blocked-one';dest.onchange();
  assert.equal(submit.disabled,true,'unverified route must never start game');
  assert.match(summary.textContent,/실행 불가: 검증되지 않은 분기 선형/);
  dest.value='ok';dest.onchange();
  assert.equal(submit.disabled,false,'working route remains playable');
});

test('partitioned Japanese route cards display service names, retain endpoints, colors and directional IDs',()=>{
  // Use the real San'in Yonago–Masuda line's catalog pattern IDs and
  // station spans. Only track assembly and DOM are substituted.
  const catalog=JSON.parse(read('js/nationwide-service-catalog.js').split('window.TRT_NATIONWIDE_SERVICE_CATALOG=')[1].trim().replace(/;\s*$/,''));
  const names={'岡山':'오카야마','西出雲':'니시이즈모','米子':'요나고','益田':'마스다','東京':'도쿄','出雲市':'이즈모시'};
  const selected={id:'line-11701',countryId:'jp',line:{ko:'산인 본선(요나고~마스다)'}};
  const local=(id)=>catalog.lines['11701'].patterns.find(p=>p.id===id);
  const choices=['674','675','203'].flatMap(id=>{
    const p=local(id);
    assert(p,'Missing real catalog pattern '+id);
    const first=p.segments[0].stations[0][0],last=p.segments.at(-1).stations.at(-1)[0];
    return ['forward','reverse'].map(direction=>{
      const [from,to]=direction==='forward'?[first,last]:[last,first];
      return {kind:'catalog',id:'catalog:11701:'+id+':'+direction,originId:from,destinationId:to,
        originNames:{ja:from,ko:names[from]},destinationNames:{ja:to,ko:names[to]},
        trainType:{id:'catalog-type-11701-'+id,names:p.type},patternName:p.type,
        direction,catalogPattern:p,throughServiceId:p.segments.length>1?'through-'+id:null};
    });
  });
  const run=(code,list,route)=>{
    function element(){
      const e={hidden:false,value:'',disabled:false,dataset:{},style:{},textContent:'',options:[]};
      Object.defineProperty(e,'innerHTML',{get(){return e._html||''},set(v){
        e._html=v;e.options=[...v.matchAll(/<option value="([^"]*)"/g)].map(x=>({value:x[1]}));e.value=e.options[0]?.value||'';
      }});
      e.replaceChildren=()=>{e.innerHTML=''};
      return e;
    }
    const nodes=new Map(['#journey-picker','#journey-pattern','#journey-direction','#journey-origin','#journey-destination','#journey-summary','#service-direction','#setup-form button[type="submit"]','#operating-pattern-cards','#operating-journey-grid','#operating-direction-cards','#operating-service-search'].map(key=>[key,element()]));
    const label=n=>typeof n==='string'?n:n?.ko||n?.names?.ko||n?.ja||'';
    const ctx={window:{},$:key=>nodes.get(key),selected:route,builtin:[],routes:[],
      koreaFamilyChoices:null,actualOperatingChoices:()=>list,operatingChoiceStatus:()=>({playable:true,reason:''}),
      TRT_EDITOR_OVERRIDES:{services:{'catalog:11701:203':{color:'#D0CA94',color2:'#C84323'},'catalog:11701:674':{color:'#F26122'},'catalog:11701:675':{color:'#F26122'}}},
      koreanRouteDisplayText:name=>name,koreanStationDisplayName:name=>name,
      journeyStationKey:(names,id)=>names?.ja||id,journeyStationDisplayName:label,journeyLabel:label,
      normalize:v=>String(v).trim().toLowerCase(),
      escapeHtml:v=>String(v).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;')
    };
    const begin=code.indexOf('function operatingPatternKey(choice){'),end=code.indexOf('function openSetup(route){',begin);
    assert(begin>=0&&end>begin);
    vm.createContext(ctx);vm.runInContext(code.slice(begin,end)+';configureJourneyPicker()',ctx);
    return {nodes,ctx};
  };
  for(const [name,code] of [['source',source],['browser bundle',bundle]]){
    const {nodes}=run(code,choices,selected),pattern=nodes.get('#journey-pattern'),cards=nodes.get('#operating-pattern-cards');
    const button=key=>cards.innerHTML.split('</button>').find(markup=>markup.includes('data-operating-pattern="'+key+'"'));
    const ordinary=button('보통'),sunrise=button('선라이즈 이즈모');
    assert(ordinary&&sunrise,name+': real service groups missing');
    assert.match(ordinary,/<strong>보통<\/strong>/);
    assert.match(ordinary,/오카야마 ↔ 니시이즈모/);
    assert.match(ordinary,/요나고 ↔ 마스다/);
    assert.match(ordinary,/4개 운행 구간/);
    assert.match(sunrise,/<strong>선라이즈 이즈모<\/strong>/);
    assert.match(sunrise,/도쿄 ↔ 이즈모시/);
    assert.match(sunrise,/2개 운행 구간/);
    assert.match(sunrise,/data-jp-service-color="#D0CA94" data-service-color2="#C84323"/);
    assert.doesNotMatch(cards.innerHTML,/<strong>요나고 ↔ 마스다 운행<\/strong>/);
    assert.deepEqual(pattern.options.map(o=>o.value),['보통','선라이즈 이즈모'],name+': group keys unchanged');
    const grid=nodes.get('#operating-journey-grid');
    // Click the real ordinary service journey to select its unchanged ID.
    grid.onclick({target:{closest:()=>({dataset:{operatingJourney:'catalog:11701:675:forward'}})}});
    assert.equal(nodes.get('#journey-destination').value,'catalog:11701:675:forward');
    assert.match(nodes.get('#journey-summary').textContent,/보통.*요나고.*마스다/);
    pattern.value='선라이즈 이즈모';pattern.onchange();
    assert.equal(nodes.get('#journey-destination').value,'catalog:11701:203:forward');
    assert.match(nodes.get('#journey-summary').textContent,/선라이즈 이즈모.*도쿄.*이즈모시/);
    const search=nodes.get('#operating-service-search');search.value='마스다';search.oninput();
    assert.match(cards.innerHTML,/<strong>보통<\/strong>/);
    assert.doesNotMatch(cards.innerHTML,/<strong>선라이즈 이즈모<\/strong>/);
    // Named services remain unchanged on ordinary, unsplit Japanese routes.
    const normal=run(code,choices,{...selected,line:{ko:'산인 본선'}}).nodes.get('#operating-pattern-cards').innerHTML;
    assert.match(normal,/<strong>선라이즈 이즈모<\/strong><span class="operating-pattern-meta">선라이즈 이즈모 · 2개 운행 구간<\/span>/);
    // A previously distinct group with the same grade still has its own
    // identifier and a differentiating origin-destination subtitle.
    const two=[{...choices[0],patternId:'local-a'},{...choices[2],patternId:'local-b'}];
    const duplicate=run(code,two,{...selected,line:{ko:'산인 본선'}}).nodes.get('#operating-pattern-cards').innerHTML;
    assert.match(duplicate,/data-operating-pattern="local-a"[^]*?오카야마 → 니시이즈모/);
    assert.match(duplicate,/data-operating-pattern="local-b"[^]*?요나고 → 마스다/);
    // The original non-Japanese section naming contract remains intact.
    const other=run(code,choices,{id:'other',countryId:'kr',line:{ko:'일반 노선(가~나)'}}).nodes.get('#operating-pattern-cards').innerHTML;
    assert.match(other,/<strong>가 ↔ 나 운행<\/strong>/);
    console.log(name+': Local and Sunrise titles, 6 directions, 2-tone RGB and endpoint search preserved');
  }
});
