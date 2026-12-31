'use strict';
const fs=require('node:fs'),path=require('node:path');
const dir=path.resolve(__dirname,'../../data/kr/canonical');
const batches=fs.readdirSync(dir).filter(name=>/^zzz-[a-z-]+-coverage-batch\.json$/.test(name)).sort();
function* coverageRows(){
 for(const name of batches){
  const {routes}=JSON.parse(fs.readFileSync(path.join(dir,name)));
  for(const row of routes)yield {row,followup:name.startsWith('zzz-followup-')};
 }
}
module.exports={batches,coverageRows};
