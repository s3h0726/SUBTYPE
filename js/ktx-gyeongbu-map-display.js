// Correct GAME MAP display of KTX trunk corridors without modifying
// canonical route geometries, OSM edge proofs or real train stopping patterns.
const KTX_MAP_REFERENCE_FILE='data/kr/physical/ktx-gyeongbu-display.json';
let ktxMapReferencePromise;
const ktxDisplayDistanceKm=(a,b)=>111.195*Math.hypot(
 a[0]-b[0],(a[1]-b[1])*Math.cos((a[0]+b[0])*Math.PI/360));
const ktxDisplayValid=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite);
const ktxDisplayLength=poly=>poly.reduce((n,p,i)=>i?n+ktxDisplayDistanceKm(poly[i-1],p):n,0);
const ktxDisplaySame=(a,b)=>ktxDisplayValid(a)&&ktxDisplayValid(b)&&a[0]===b[0]&&a[1]===b[1];
export function validateKtxMapReference(record){
 if(record?.schemaVersion!==1||!record.tracks)throw Error('KTX_MAP_REFERENCE_SCHEMA');
 for(const [key,from,to,min,max]of [
  ['haengsinToSeoul','행신','서울역',13,17],
  ['daejeonToDongdaegu','대전','동대구',110,145],
  ['gyeongjuToBusan','경주','부산',77,87],
  ['dongdaeguToBusan','동대구','부산',124,136]
 ]){
  const ref=record.tracks[key],geo=ref?.geometry;
  if(ref?.displayFrom!==from||ref?.displayTo!==to||ref?.mayUseForOperationalRouting!==false||
   !Array.isArray(geo)||geo.length<20||geo.some(p=>!ktxDisplayValid(p))||
   ktxDisplayLength(geo)<min||ktxDisplayLength(geo)>max||geo.some((p,i)=>i&&ktxDisplayDistanceKm(geo[i-1],p)>2))
   throw Error('KTX_MAP_REFERENCE_INVALID_'+key);
 }
 return record;
}
export function loadKtxMapReference(){
 return ktxMapReferencePromise??=(async()=>{
  const resp=await fetch(new URL(KTX_MAP_REFERENCE_FILE,document.baseURI),{cache:'no-cache'});
  if(!resp.ok)throw Error('KTX_MAP_REFERENCE_HTTP_'+resp.status);
  const record=validateKtxMapReference(await resp.json());
  globalThis.TRT_KTX_GYEONGBU_DISPLAY_REFERENCE=record;
  return record;
 })().catch(error=>{ktxMapReferencePromise=null;throw error});
}
// The map-only centerline is smoothly aligned to the current service's
// verified station anchors in the first/last 2 km. No stop or service changes.
function adaptKtxMapToStationAnchors(reference,old,feeder=false){
 const a=old[0],b=old.at(-1),first=reference[0],last=reference.at(-1);
 if(ktxDisplayDistanceKm(a,first)>.40||ktxDisplayDistanceKm(b,last)>.40)return null;
 const startShift=[a[0]-first[0],a[1]-first[1]],
       endShift=[b[0]-last[0],b[1]-last[1]];
 const total=ktxDisplayLength(reference),points=[],meters=2000;
 let travelled=0;
 for(let i=0;i<reference.length;i++){
  if(i)travelled+=ktxDisplayDistanceKm(reference[i-1],reference[i]);
  const w0=Math.max(0,1-travelled*1000/meters),
        w1=Math.max(0,1-(total-travelled)*1000/meters);
  const p=reference[i];
  points.push([p[0]+startShift[0]*w0+endShift[0]*w1,
   p[1]+startShift[1]*w0+endShift[1]*w1]);
 }
 points[0]=[...a];points[points.length-1]=[...b];
 if(points.some((p,i)=>!ktxDisplayValid(p)||i&&ktxDisplayDistanceKm(points[i-1],p)>(feeder?Math.max(2,ktxDisplayDistanceKm(reference[i-1],reference[i])+.4):2)))return null;
 return points;
}
export function mapOnlyKtxJourneySegments(route,journey,reference=globalThis.TRT_KTX_GYEONGBU_DISPLAY_REFERENCE){
 if(route?.countryId!=='kr'||route.mode!=='high_speed_rail'||
  !Array.isArray(journey?.stations)||!Array.isArray(journey?.directedSegments))return null;
 const name=[journey.patternName?.ko,journey.service?.nameKo,route.line?.ko].join(' ');
 const ktx=/KTX|케이티엑스/i.test(name)&&!/SRT|에스알티/i.test(name);
 const sections=journey.directedSegments;
 if(sections.length!==journey.stations.length-1)return null;
 // Split the two OSM centerlines at the actual calls, including skipped stops.
 // Branches keep their own geometry beyond the last shared station.
 const names=journey.stations.map(s=>String(s?.ko||'').replace(/김천\s*\(구미\)/,'김천구미').replace(/\s|역$|\([^)]*\)/g,'').replace(/^신경주$/,'경주'));
 const feeder=names.includes('수서')?globalThis.TRT_KR_SUSEO_PYEONGTAEK_TRACK?.srt:null;
 if(!ktx&&!feeder)return null;
 const gupo=names.includes('구포')||/구포/.test(name);
 const west=names.includes('서대구')||/서대구/.test(name);
 const north=['대전','김천구미','동대구'];
 const south=['동대구','경주','울산','부산'];
 const nearestIndex=(line,point)=>{
  let best=Infinity,index=-1;
  line.forEach((p,i)=>{
   const distance=ktxDisplayDistanceKm(p,point);
   if(distance<best){best=distance;index=i;}
  });
  return index;
 };
 let corrections=0;
 const display=sections.map((segment,i)=>{
  const from=names[i],to=names[i+1],source=segment.geometry;
  const unchanged={...segment,geometryStatus:'ready'};
  if(!Array.isArray(source)||source.length<2||!ktxDisplayValid(source[0])||!ktxDisplayValid(source.at(-1)))return unchanged;
  let ref,line;
  const a=feeder?.stations.findIndex(s=>s.ko===from)??-1;
  const b=feeder?.stations.findIndex(s=>s.ko===to)??-1;
  if(a>=0||b>=0){
   // Visual alignment only. Retain the train's onward path past the SR junction.
   const reverse=a<0||(b>=0&&b<a);
   const first=reverse?b:a,last=reverse?a:b;
   const parts=feeder.segments.slice(first,last<0?feeder.segments.length:last);
   if(!parts.length)return unchanged;
   line=parts.flatMap((part,j)=>j?part.geometry.slice(1):part.geometry);
   if(last<0){
    const onward=reverse?source.slice().reverse():source;
    const join=nearestIndex(onward,line.at(-1));
    if(join<=0||join>=onward.length-1||ktxDisplayDistanceKm(onward[join],line.at(-1))>.15)return unchanged;
    line=line.concat(onward.slice(join+1));
   }
   if(reverse)line.reverse();
   ref={referenceJourneyId:null};
  }else if(!reference?.tracks)return unchanged;
  else if(i===0&&from==='행신'&&to==='서울'){
   ref=reference.tracks.haengsinToSeoul;
   if(!ref||ktxDisplayLength(source)-ref.km<1.3)return unchanged;
   line=ref.geometry;
  }else{
   const calls=north.includes(from)&&north.includes(to)?north:
    south.includes(from)&&south.includes(to)?south:null;
   if(!calls||from===to)return unchanged;
   if(calls===south&&gupo||calls===north&&west&&[from,to].includes('동대구'))return unchanged;
   ref=calls===north?reference.tracks.daejeonToDongdaegu:reference.tracks.dongdaeguToBusan;
   if(!ref?.geometry)return unchanged;
   const index=(stop,point)=>stop===calls[0]?0:stop===calls.at(-1)?ref.geometry.length-1:nearestIndex(ref.geometry,point);
   const start=index(from,source[0]),end=index(to,source.at(-1));
   if((end-start)*(calls.indexOf(to)-calls.indexOf(from))<=0)return unchanged;
   line=ref.geometry.slice(Math.min(start,end),Math.max(start,end)+1);
   if(start>end)line.reverse();
  }
  if(line.length===source.length&&line.every((p,j)=>ktxDisplaySame(p,source[j])))return unchanged;
  const adapted=adaptKtxMapToStationAnchors(line,source,a>=0||b>=0);
  if(!adapted)return {...segment,geometryStatus:'ready'};
  corrections++;
  return {...segment,geometry:adapted,geometryStatus:'ready',
   gameMapVisualCorrection:{referenceJourneyId:ref.referenceJourneyId,
    source:'existing OSM high-speed railway; visual-only',appliesTo:'map and train animation'}};
 });
 if(!corrections)return null;
 for(let i=1;i<display.length;i++){
  if(!ktxDisplaySame(display[i-1].geometry.at(-1),display[i].geometry[0]))return null;
 }
 return display;
}
