'use strict';
const fs=require('node:fs'),path=require('node:path');
const {decode}=require('./lib/kr-payload.cjs');
const root=path.resolve(__dirname,'..'),src=path.join(root,'data/kr/generated/routes'),out=path.join(root,'data/kr/canonical/regional-busan-reconstructed');
fs.mkdirSync(out,{recursive:true});
const esc=v=>String(v??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;');
const tag=(name,attrs)=>'<'+name+' '+Object.entries(attrs).map(([k,v])=>k+'="'+esc(v)+'"').join(' ')+'/>';
const xml=(name,rows)=>'<?xml version="1.0" encoding="UTF-8"?>\n<'+name+'>\n'+rows.join('\n')+'\n</'+name+'>\n';
const report={routes:[],errors:[]};
for(const file of fs.readdirSync(src).filter(f=>/^kr-bus-busan-.*\.json$/.test(f))){
 try{
 const stored=JSON.parse(fs.readFileSync(path.join(src,file),'utf8')),r=decode(stored).route;
 if(!r||r.id!==file.slice(0,-5)||r.countryId!=='kr')throw Error('route identity mismatch');
 const rid=r.id.replace('kr-bus-busan-',''), journeys=r.verifiedJourneys||[];
 if(!journeys.length)throw Error('missing journeys');
 const entry={id:r.id,number:r.routeNumber,files:[],source:file,limitations:['Reconstructed, not BIMS original','No inferred timetable or roundtrip ordering']};
 for(const [i,j] of journeys.entries()){
 const key=rid+'-'+i,st=j.stations||[],g=j.geometry||[];
 if(!st.length)throw Error('missing stations');
 const detail=[tag('line',{value1:rid,text1:r.routeNumber,text2:r.categoryKo,text3:st[0].ko,text4:st.at(-1).ko,text6:(r.operatorNamesKo||[r.operator?.ko]).join(',')}),tag('line',{})];
 for(const s of st)detail.push(tag('line',{value1:s.sourceStopId||s.id,text1:s.sourceName||s.ko,text2:s.longitude,text3:s.latitude,text4:s.arsId}));
 const files={['detail-'+key+'.xml']:xml('lines',detail)};
 if(g.length&&g.every(p=>Array.isArray(p)&&p.length>=2&&p.every(Number.isFinite)))files['shape-'+key+'.xml']=xml('coords',[tag('coord',{value1:rid}),...g.map(p=>tag('coord',{value2:p[1],value3:p[0]}))]);
 const ops=(r.operatorNamesKo||[r.operator?.ko]).filter(Boolean);
 if(ops.length)files['operator-'+key+'.xml']=xml('buses',ops.map(o=>tag('bus',{text3:o})));
 for(const [name,data] of Object.entries(files)){fs.writeFileSync(path.join(out,name),data);entry.files.push(name);}
 }
 report.routes.push(entry);
 }catch(e){report.errors.push({file,error:e.message});}
}
fs.writeFileSync(path.join(out,'reconstruction-report.json'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({routes:report.routes.length,errors:report.errors},null,2));
if(report.errors.length)process.exitCode=1;
