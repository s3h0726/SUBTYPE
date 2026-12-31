'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const app=fs.readFileSync(path.join(__dirname,'../js/app.js'),'utf8');
const between=(a,b)=>{
  const start=app.indexOf(a),end=app.indexOf(b,start);
  assert.ok(start>=0&&end>start,'source function boundaries');
  return app.slice(start,end);
};
const globals={
  TRT_EDITOR_OVERRIDES:{services:{}},
  TRT_TOKYO_SERVICE_PATTERNS:{
    servicePatterns:[{id:'p1',branchId:'b1',throughServiceId:'th1',trainTypeId:'tt1',color:'#123456'}],
    branches:[{id:'b1',color:'#234567'}],
    trainTypes:[{id:'tt1',color:'#345678'}]
  },
  TRT_RAIL_SYSTEM:{throughServices:[{id:'th1',color:'#456789'}]},
  japaneseChoiceCanReuseTrack:()=>false
};
const context=vm.createContext(globals);
vm.runInContext([
 between('function resolveOperatingChoice(choice,route,options){','function operatingChoiceStatus('),
 between('function jpChoicePaint(route,choice,service){','function openSetup(')
].join('\n'),context);
const color=n=>({color:n});
const physical={countryId:'jp',id:'line-jp-test',lineColor:'#010203',lineTheme:{color:'#010203'},stations:[{id:'a',ja:'A'},{id:'b',ja:'B'}],services:[{id:'old',color:'#222222',stops:['a','b']}]};
const paint=(edits,choice,route=physical,service)=>{globals.TRT_EDITOR_OVERRIDES={services:edits};return context.jpChoicePaint(route,choice,service);};
const expectPaint=(key,value,choice,route=physical)=>assert.equal(paint({[key]:color(value)},choice,route).color,value.toUpperCase(),key);
expectPaint('catalog:010:p1','#A10001',{kind:'catalog',id:'catalog:010:p1:forward',catalogServiceKey:'catalog:010:p1',catalogPattern:{color:'#000000'}});
expectPaint('catalog:010:p1','#A10002',{kind:'catalog',id:'catalog:010:p1:reverse'});
expectPaint('journey:j1','#A10003',{kind:'journey',journeyId:'j1',patternId:'p1',trainType:{id:'tt1'}});
expectPaint('servicePatterns:p1','#A10004',{kind:'journey',journeyId:'j1',patternId:'p1'});
expectPaint('branches:b1','#A10005',{kind:'pattern',patternId:'p1'});
expectPaint('through:th1','#A10006',{kind:'pattern',patternId:'p1'});
expectPaint('through:th1','#A10007',{kind:'through',throughSpecId:'th1'});
expectPaint('trainTypes:tt1','#A10008',{kind:'pattern',patternId:'p1'});
expectPaint('legacy:line-jp-test:old','#A10009',{kind:'legacy',legacyServiceId:'old'});
expectPaint('old','#A1000A',{kind:'legacy',legacyServiceId:'old'});
expectPaint('nex:nex-5-shinjuku','#A1000B',{kind:'nex',id:'nex-5-shinjuku',nexExampleId:'nex-5-shinjuku'});
expectPaint('famous:rapit:rapit-alpha','#A1000C',{kind:'famousExpress',legacyServiceId:'rapit-alpha'},{...physical,id:'famous-express-rapit'});
expectPaint('trainService:s1:b1','#A1000D',{kind:'trainService',trainServiceId:'s1',trainServiceBranchId:'b1'});
expectPaint('trainService:s1','#A1000E',{kind:'trainService',trainServiceId:'s1',trainServiceBranchId:'b1'});
assert.equal(paint({'journey:j1':color('#F10101'),'servicePatterns:p1':color('#F20202'),'branches:b1':color('#F30303'),'through:th1':color('#F40404'),'trainTypes:tt1':color('#F50505')},{kind:'journey',journeyId:'j1',patternId:'p1'}).color,'#F10101');
assert.equal(paint({'journey:j1':color('invalid'),'servicePatterns:p1':color('#F20202'),'trainTypes:tt1':color('#F50505')},{kind:'journey',journeyId:'j1',patternId:'p1'}).color,'#F20202');
assert.equal(paint({'trainService:s1':color('#F11111'),'trainService:s1:b1':color('#F22222')},{kind:'trainService',trainServiceId:'s1',trainServiceBranchId:'b1'}).color,'#F22222');
assert.equal(paint({}, {kind:'legacy',legacyServiceId:'old'}).color,'#222222');
assert.equal(paint({}, {kind:'fallback'}).color,'#010203');
assert.equal(paint({}, {kind:'pattern',patternId:'p1'}).color,'#123456');
assert.equal(paint({}, {kind:'through',throughSpecId:'th1'}).color,'#456789');
assert.equal(paint({}, {kind:'nex',nexExampleId:'id',serviceColor:'#abcdef'}).color,'#ABCDEF');
assert.equal(paint({}, {kind:'catalog',catalogServiceKey:'catalog:010:p2',catalogPattern:{type:{lineColors:{'010':'#99AAAA'}}}}).color,'#99AAAA');
assert.equal(paint({'legacy:line-jp-test:old':color('#F11111'),'old':color('#F22222')},{kind:'legacy',legacyServiceId:'old'}).color,'#F11111');
assert.equal(paint({'legacy:line-jp-test:old':color('#F11111'),'through:th1':color('#F22222')},{kind:'legacy',legacyServiceId:'old',throughServiceId:'th1'}).color,'#F11111');
// Shared type/through fallback must follow the actual selected physical route.
const shared={'through:th1':{color:'#112233',routeFallbackColor:'#112233'}};
assert.equal(paint(shared,{kind:'through',throughSpecId:'th1'}).color,'#010203');
assert.equal(paint(shared,{kind:'through',throughSpecId:'th1'},{...physical,lineColor:'#AABBCC'}).color,'#AABBCC');
assert.equal(paint({'through:th1':{color:'#FF00CC',routeFallbackColor:'#112233'}},{kind:'through',throughSpecId:'th1'}).color,'#FF00CC');
assert.equal(paint({...shared,'servicePatterns:p1':color('#FEDD00')},{kind:'pattern',patternId:'p1'}).color,'#FEDD00');
// The original physical route and other services must not be mutated.
const selected=physical.services[0],other={id:'other',color:'#CCCCCC',stops:['a','b']};
const original={route:{...physical,services:[selected,other]},service:selected};
globals.TRT_EDITOR_OVERRIDES={services:{'legacy:line-jp-test:old':color('#EE00FF')}};
const applied=context.applyJapanServicePaint(original,physical,{kind:'legacy',legacyServiceId:'old'});
assert.equal(applied.service.color,'#EE00FF');
assert.equal(applied.route.serviceColor,'#EE00FF');
assert.equal(applied.route.services[0],applied.service);
assert.equal(applied.route.services[1],other);
assert.equal(applied.route.lineColor,'#010203');
assert.equal(applied.route.lineTheme.color,'#010203');
assert.equal(original.service.color,'#222222');
assert.equal(original.route.serviceColor,undefined);
const appended=context.applyJapanServicePaint({route:{...physical,services:[other]},service:selected},physical,{kind:'legacy',legacyServiceId:'old'});
assert.equal(appended.route.services[1],appended.service);
assert.equal(context.applyJapanServicePaint(original,{...physical,countryId:'kr'},{kind:'legacy',legacyServiceId:'old'}),original);
assert.equal(context.applyJapanServicePaint({route:physical},physical,{}).route,physical);
// Reproduce the previous branch ReferenceError with a real trainService choice.
globals.TRT_EDITOR_OVERRIDES={services:{'trainService:s1:b1':color('#FF00CC')}};
const branchChoice={kind:'trainService',trainServiceId:'s1',trainServiceBranchId:'b1',branchStops:['A','B'],serviceColor:'#884422',patternName:{ja:'Train',ko:'열차'},destinationId:'b'};
const branch=context.resolveOperatingChoice(branchChoice,physical,{preview:true});
assert.equal(branch.service.color,'#FF00CC');
assert.equal(branch.route.serviceColor,'#FF00CC');
assert.equal(branch.route.services[0],branch.service);
assert.equal(branch.route.lineColor,'#010203');
assert.equal(physical.services[0].color,'#222222');
assert.ok(app.includes('data-jp-service-color')&&app.includes('--jp-service-color'));
assert.ok(!app.includes('const themed=color?withServiceColor(route,color)'));
console.log('PASS Japan service RGB key priority, route-local paint, branch launch, non-JP regression, and UI hooks.');

const pair={color:'#B01822',color2:'#D9BB81'};
const dualRoute={...physical,lineColor2:'#EEE1A0'};
assert.equal(paint({'legacy:line-jp-test:old':pair},{kind:'legacy',legacyServiceId:'old'}).color2,pair.color2);
assert.equal(paint(shared,{kind:'through',throughSpecId:'th1'},dualRoute).color2,'#EEE1A0');
assert.equal(paint({'through:th1':{...shared['through:th1'],color2:pair.color2}},{kind:'through',throughSpecId:'th1'},dualRoute).color,'#112233');
assert.equal(paint({'through:th1':{...pair,color2:''}},{kind:'through',throughSpecId:'th1'},dualRoute).color2,undefined);
globals.TRT_EDITOR_OVERRIDES={services:{old:pair}};
const foreignPair=context.applyJapanServicePaint(original,{...physical,countryId:'kr'},{kind:'legacy',legacyServiceId:'old'});
assert.equal(foreignPair.route.serviceColor,pair.color);
assert.equal(foreignPair.route.serviceColor2,pair.color2);
assert.equal(foreignPair.route.lineColor,physical.lineColor);
assert.equal(foreignPair.service.color2,pair.color2);
assert.equal(original.service.color2,undefined);
console.log('PASS dual RGB exact, selected route fallback, explicit and foreign service pairs.');

const shapePair={color:'#B01822',color2:'#D9BB81',colorShape:'thirds'};
assert.equal(paint({'legacy:line-jp-test:old':shapePair},{kind:'legacy',legacyServiceId:'old'}).colorShape,'thirds');
assert.equal(paint(shared,{kind:'through',throughSpecId:'th1'},{...dualRoute,lineColorShape:'five'}).colorShape,'five');
globals.TRT_EDITOR_OVERRIDES={services:{old:shapePair}};assert.equal(context.applyJapanServicePaint(original,{...physical,countryId:'kr'},{kind:'legacy',legacyServiceId:'old'}).route.serviceColorShape,'thirds');
