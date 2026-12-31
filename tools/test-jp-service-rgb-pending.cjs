'use strict';
const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
const path=require('path');
const loader=fs.readFileSync(path.join(__dirname,'../js/data-loader.js'),'utf8');
const source=loader.slice(loader.indexOf('const text='),loader.indexOf('export function normalizeStation')).replaceAll('export ','');
let storage=new Map();
const context=vm.createContext({console,Date,Map,URL,localStorage:{get length(){return storage.size},key:i=>[...storage.keys()][i],getItem:k=>storage.get(k)},document:{baseURI:'https://example.com/'},fetch:async()=>({ok:true,json:async()=>published})});
vm.runInContext(source,context);
let published={services:{a:{ko:'newer',color:'#123456'},b:{ko:'base',color:'#111111'},c:{ko:'new',color:'#ABCDEF'}}};
const pending={branch:'main',savedAt:Date.now(),overrides:{services:{a:{ko:'old',color:'#FFFFFF'},b:{ko:'base',color:'#222222'},c:{ko:'old',color:'#AAAAAA'}}},serviceChanges:{b:{color:'#111111'},c:{color:'#000000'}}};
storage.set('subtype-editor-published-pending-v1',JSON.stringify(pending));
const key='metrot-korean-edit-20261102-nationwide-revalidated-jp-services';
const krKey='metrot-korean-edit-20261102-nationwide-revalidated-kr-services-route1';
storage.set(krKey,JSON.stringify({kr1:['kr1','','','','legacy local name','','','','#FEDCBA']}));
storage.set(key,JSON.stringify({a:['a','','','','intentional draft name','','','','#999999'],c:['c','','','','stale name','','','','#AAAA00'],__serviceFields:{a:['ko'],c:['color']}}));
(async()=>{
 let result=await context.loadEditorNameOverrides();
 assert.equal(result.services.kr1.color,'#FEDCBA');
 assert.equal(result.services.kr1.ko,'legacy local name');
 assert.equal(result.services.a.color,'#123456');
 assert.equal(result.services.a.ko,'intentional draft name');
 assert.equal(result.services.b.color,'#222222');
 assert.equal(result.services.c.color,'#AAAA00');
 assert.equal(result.services.c.ko,'new');
 storage.delete(key);
 published.services.b.color='#333333';
 result=await context.loadEditorNameOverrides();
 assert.equal(result.services.b.color,'#333333');
 assert.equal(result.services.c.color,'#ABCDEF');
 delete pending.serviceChanges;
 storage.set('subtype-editor-published-pending-v1',JSON.stringify(pending));
 result=await context.loadEditorNameOverrides();
 assert.equal(result.services.a.color,'#123456');
 assert.equal(result.services.b.color,'#333333');
 console.log('draft + pending service RGB regression passed');
})().catch(e=>{console.error(e);process.exit(1)});

{
const source=fs.readFileSync(path.join(__dirname,'../reports/korean-names/editor.html'),'utf8');
const slice=(from,to)=>source.slice(source.indexOf(from),source.indexOf(to,source.indexOf(from)));
let state=new Map();
const ctx=vm.createContext({
  file:'services', country:'jp',DATA_VERSION:'v',routeSelection:{jp:''},status:{},heads:new Array(9).fill(''),DEFAULT_LABEL_COLOR:'#000000',
  rows:[['a','kind','line','ja','edited name','en','op','line','#111111']],
  original:[['a','kind','line','ja','old name','en','op','line','#111111']],
  localStorage:{get length(){return state.size},key:i=>[...state.keys()][i],getItem:k=>state.get(k),setItem:(k,v)=>state.set(k,v)}});
vm.runInContext("const isChanged=i=>rows[i]?.some((v,j)=>v!==original[i]?.[j]);"+slice('function rowKey','async function serviceRows')+slice('function pendingEditorRows','function mergeBusGroups'),ctx);
ctx.persist();
let stored=JSON.parse([...state.values()][0]);
assert.deepEqual(stored.__serviceFields.a,['ko']);
ctx.original=[['a','kind','line','ja','remote name','en','op','line','#222222']];
ctx.rows=ctx.original.map(r=>r.slice());
ctx.applyDraft();
assert.equal(ctx.rows[0][4],'edited name');
assert.equal(ctx.rows[0][8],'#222222');
ctx.persist();
const pending=ctx.pendingEditorRows().pending;
assert.equal(pending.length,1);
assert.equal(pending[0].fields[0],'ko');
console.log('editor service draft persistence field regression passed');

}

// Existing game setup must re-read the editor's color-only storage edits without
// losing the selected service or touching an active game.
(async()=>{
 const app=fs.readFileSync(path.join(__dirname,'../js/app.js'),'utf8');const start=app.indexOf('const editorRgbFields='),end=app.indexOf("window.addEventListener('storage',event=>{if(event.key==='subtype-thai-names-v1'",start);assert.ok(start>=0&&end>start);
 const old={lines:{L:{color:'#111111',color2:'#EEEEEE',colorShape:'thirds'}},services:{S:{color:'#111111',color2:'#EEEEEE',colorShape:'thirds'}}},next={lines:{L:{color:'#111111',color2:'#EEEEEE',colorShape:'five'}},services:{S:{color:'#111111',color2:'#EEEEEE',colorShape:'five'}}};const route={id:'L',lineColor:'#111111',lineColor2:'#EEEEEE',lineColorShape:'thirds'};let loaded=0,reconfigured=[];
 const ctx=vm.createContext({console,document:{hidden:false,addEventListener(){}},window:{addEventListener(){}},currentScreen:'game',dataLoading:false,builtin:[route],routes:[route],selected:route,countryId:'jp',TRT_EDITOR_OVERRIDES:old,loadEditorNameOverrides:async()=>{loaded++;ctx.TRT_EDITOR_OVERRIDES=next;return next},$:selector=>selector==='#journey-destination'?{value:'exact-choice'}:{style:{setProperty(){}}},configureJourneyPicker:id=>reconfigured.push(id),clearTimeout(){},setTimeout(){return 1}});
 vm.runInContext(app.slice(start,end),ctx);await ctx.refreshEditorRgbFromStorage();assert.equal(loaded,0,'active game must not reload editor data');assert.equal(route.lineColorShape,'thirds');ctx.currentScreen='game-setup';await ctx.refreshEditorRgbFromStorage();assert.equal(loaded,1);assert.equal(route.lineColorShape,'five');assert.deepEqual(reconfigured,['exact-choice']);await ctx.refreshEditorRgbFromStorage();assert.deepEqual(reconfigured,['exact-choice'],'unchanged colors must not rebuild the picker');console.log('PASS live editor RGB refresh preserves active game and exact selected choice');
})().catch(e=>{console.error(e);process.exit(1)});
