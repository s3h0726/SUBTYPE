'use strict';

const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const cp=require('node:child_process'),{createHash}=require('node:crypto');
const root=path.resolve(__dirname,'..'),ref='0592c9b1';
const current=file=>JSON.parse(fs.readFileSync(path.join(root,file),'utf8'));
const index=JSON.parse(cp.execFileSync('git',['show',ref+':data/fr/generated/index.json'],{cwd:root,maxBuffer:134217728}));
const files=[...new Set(index.routes.flatMap(route=>[route.lazySource,...route.geometryFiles]))];
const batch=cp.spawnSync('git',['cat-file','--batch'],{cwd:root,input:files.map(file=>ref+':'+file).join('\n')+'\n',maxBuffer:268435456});
if(batch.error)throw batch.error;
assert.equal(batch.status,0,batch.stderr.toString());
const old=new Map();let offset=0;
for(const file of files){
  const end=batch.stdout.indexOf(10,offset),header=batch.stdout.subarray(offset,end).toString().split(' ');
  assert.equal(header[1],'blob','Missing baseline blob: '+file);
  const length=Number(header[2]);offset=end+1;
  old.set(file,JSON.parse(batch.stdout.subarray(offset,offset+length).toString()));offset+=length+1;
}
function fingerprint(pattern,ways){
  const hash=createHash('sha256');let previous,count=0;
  for(const leg of pattern.legs)for(const [key,from,to] of leg){
    const way=ways[key],step=from<to?1:-1;
    for(let index=from;index!==to+step;index+=step){
      const node=way.nodes[index];if(node===previous)continue;
      hash.update(node+':'+way.points[index].join(',')+';');previous=node;count++;
    }
  }
  return {sha256:hash.digest('hex'),nodes:count};
}
const results=[];const stations=new Set();
for(const meta of index.routes){
  const before=old.get(meta.lazySource),after=current(meta.lazySource);
  assert.equal(after.id,before.id);
  const oldWays=Object.assign({},...before.geometryFiles.map(file=>old.get(file).ways));
  const newWays=Object.assign({},...after.geometryFiles.map(file=>current(file).ways));
  for(const station of before.stationCatalog){
    const retained=after.stationCatalog.find(row=>row.id===station.id);
    assert.ok(retained,'Existing station removed: '+station.id);
    for(const field of ['id','sourceId','physicalStationId','fr','ko'])assert.equal(retained[field],station[field],station.id+'/'+field);
    stations.add(station.id);
  }
  for(const pattern of before.patterns){
    const retained=after.patterns.find(row=>row.id===pattern.id);
    assert.ok(retained,'Existing direction removed: '+pattern.id);
    assert.deepEqual(retained.stationIds,pattern.stationIds);
    const expected=fingerprint(pattern,oldWays),actual=fingerprint(retained,newWays);
    assert.deepEqual(actual,expected,'Existing actual track changed: '+pattern.id);
    results.push({lineId:before.id,directionId:pattern.id,...actual,status:'PASS'});
  }
}
const report={status:'PASS',baselineRef:ref,scope:'All pre-existing France IDs, ordered calls, French/Korean station records and exact node/coordinate paths',
  lines:index.routes.length,directions:results.length,stationIds:stations.size,results};
fs.writeFileSync(path.join(root,'reports/fr/baseline-20261217.json'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({status:report.status,lines:report.lines,directions:report.directions,stationIds:report.stationIds}));
