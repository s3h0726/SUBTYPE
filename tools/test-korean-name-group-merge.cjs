'use strict';
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const html=fs.readFileSync(path.join(__dirname,'../reports/korean-names/editor.html'),'utf8');
const start=html.indexOf('function mergeBusGroups(');
const end=html.indexOf('\nasync function saveToGame()',start);
assert(start>=0&&end>start,'editor must expose the production merge helper');
const merge=new Function(html.slice(start,end)+'\nreturn mergeBusGroups;')();
const base=[{id:'g',name:'기본',regionId:'seoul',color:'#111111',routes:['a','b']}];
const local=[{...base[0],name:'로컬 이름',routes:['b','local-add']}];
const remote=[{...base[0],regionId:'busan',routes:['a','remote-add']}];
const [combined]=merge(base,local,remote);
assert.equal(combined.name,'로컬 이름');
assert.equal(combined.regionId,'busan');
assert.deepEqual(new Set(combined.routes),new Set(['local-add','remote-add']));
assert.deepEqual(merge(base,[],base),[],'local deletion wins when remote is unchanged');
assert.deepEqual(merge(base,[],[{...base[0],color:'#222222'}]),[{...base[0],color:'#222222'}],
 'preserve an independent remote edit against a local deletion');
assert.deepEqual(merge(base,base,[]),[],'remote deletion wins over an untouched local copy');
assert.deepEqual(merge(base,[{...base[0],name:'로컬 수정'}],[]),[{...base[0],name:'로컬 수정'}],
 'preserve an intentional local edit against a remote deletion');
const added=merge(base,[...base,{id:'local-new',name:'로컬 신규',routes:[]}],[...base,{id:'remote-new',name:'원격 신규',routes:[]}]);
assert.deepEqual(added.map(x=>x.id),['g','local-new','remote-new']);
console.log('PASS: local and remote bus-group edits, additions, deletions, and route memberships merge safely');
