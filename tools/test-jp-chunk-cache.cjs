'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),test=require('node:test');
const source=fs.readFileSync(require.resolve('../js/data-loader.js'),'utf8');
const cache=source.slice(source.indexOf('const jpChunkCache='),source.indexOf('export async function hydrateRailLine'));
const create=new Function('fetchJson',cache+'\nreturn fetchJapaneseChunk');
const url=version=>new URL('https://example.invalid/data/jp-canonical/chunk-01.json?v='+version);
test('concurrent reads share a request, revisions and evicted entries refetch',async()=>{
 let count=0;
 const load=create(async()=>({serial:++count}));
 const [a,b]=await Promise.all([load(url(0)),load(url(0))]);
 assert.equal(a,b);
 assert.equal(count,1);
 for(let i=1;i<=5;i++)assert.equal((await load(url(i))).serial,i+1);
 assert.equal(await load(url(0)),a);
 await load(url(6));
 assert.equal(await load(url(0)),a);
 assert.equal((await load(url(1))).serial,8);
});
test('a failed chunk does not poison retries',async()=>{
 let count=0;
 const load=create(async()=>{if(++count===1)throw Error('offline');return count});
 await assert.rejects(load(url(0)),/offline/);
 assert.equal(await load(url(0)),2);
});
