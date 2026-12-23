import{thailandNameMarkup}from'./thailand-network.js';
import{taiwanNameMarkup}from'./taiwan-display.js';
function hideKoreanTrainFallback(target){const marker=target?.parentElement?.querySelector('.kr-train-fallback');if(marker)marker.hidden=true}
function showKoreanTrainFallback(route,index,target){if(!target)return;let marker=target.parentElement.querySelector('.kr-train-fallback');if(!marker){marker=document.createElement('div');marker.className='kr-train-fallback';marker.style.cssText='position:absolute;z-index:1200;top:42%;left:50%;transform:translate(-50%,-50%);padding:15px 24px;border-radius:45px;background:#102a28;color:#fff;border:3px solid #6ae4bd;box-shadow:0 8px 25px #0008;pointer-events:none;font-weight:800;text-align:center';target.parentElement.append(marker)}marker.hidden=false;const station=route.stations?.[index],labels=customStationNames(station,route.countryId),name=koreanStationDisplayName(labels.korean,labels.countryId,route);marker.textContent=(route.mode==='river_bus'?'⛴ ':'🚆 ')+(route.line?.ko||'열차')+' · '+name}
import{$,escapeHtml,koreanStationDisplayName,customStationNames}from'./utils.js';
import{ensureLeaflet}from'./network-map.js';
import{lineBadgeMeta}from'./line-badge.js';
import{pointAtTrackDistance,advanceTrackDistance}from'./track-motion.js';

let gameRail=null,renderQueue=Promise.resolve(),resizeBound=false;
const latLngs=route=>route.stations.map(station=>[station.latitude,station.longitude]);
const geometryPoints=route=>Array.isArray(route.geometry)&&route.geometry.length>1?route.geometry:latLngs(route);
const permitsApproximateMapGeometry=route=>route?.category==='custom'||['bus','village_bus','express_bus','river_bus','ferry'].includes(route?.mode);
export function travelGeometry(route){
  if(!Array.isArray(route?.stations)||route.stations.length<2)return null;
  // Game-map corrections are display-only; keep canonical OSM source proofs
  // and operational stop order unchanged for the gameplay route.
  const stations=route.stations,directed=Array.isArray(route.mapDisplaySegments)?route.mapDisplaySegments:route.directedSegments,points=[],offsets=[];
  if(route.countryId==='kr'&&route.category!=='custom'&&(route.geometryReady!==true||!Array.isArray(directed)||directed.length!==stations.length-1||!directed.every(segment=>segment.geometryStatus==='ready'&&Array.isArray(segment.geometry)&&segment.geometry.length>=2)))return null;
  if(Array.isArray(directed)&&directed.length===stations.length-1&&directed.every((segment,i)=>segment.fromStationId===stations[i].id&&segment.toStationId===stations[i+1].id&&Array.isArray(segment.geometry)&&segment.geometry.length>=2)){
    for(let i=0;i<directed.length;i++){
      offsets[i]=Math.max(0,points.length-1);
      let part=directed[i].geometry.map(point=>[Number(point[0]),Number(point[1])]);
      if(part.some(point=>!point.every(Number.isFinite)))return null;
      if(points.length&&points.at(-1)[0]===part[0][0]&&points.at(-1)[1]===part[0][1])part=part.slice(1);
      points.push(...part);
    }
    offsets[stations.length-1]=Math.max(0,points.length-1);
    if(route.countryId==='tw'&&route.loop&&route.loopClosingGeometry)points.push(...route.loopClosingGeometry.slice(1));
    return points.length>1?{points,offsets}:null;
  }
  if(!permitsApproximateMapGeometry(route)&&(!Array.isArray(route.geometry)||route.geometry.length<2))return null;
  const source=geometryPoints(route);
  for(let i=0;i<stations.length-1;i++){
    offsets[i]=Math.max(0,points.length-1);
    const a=Number.isInteger(stations[i].geometryIndex)?stations[i].geometryIndex:source.findIndex(p=>p[0]===stations[i].latitude&&p[1]===stations[i].longitude);
    const b=Number.isInteger(stations[i+1].geometryIndex)?stations[i+1].geometryIndex:source.findIndex(p=>p[0]===stations[i+1].latitude&&p[1]===stations[i+1].longitude);
    let part;
    if(a<0||b<0||a===b||a>=source.length||b>=source.length){
      if(!permitsApproximateMapGeometry(route))return null;
      part=[[stations[i].latitude,stations[i].longitude],[stations[i+1].latitude,stations[i+1].longitude]];
    }else part=a<=b?source.slice(a,b+1):source.slice(b,a+1).reverse();
    if(points.length&&points.at(-1)[0]===part[0][0]&&points.at(-1)[1]===part[0][1])part=part.slice(1);
    points.push(...part);
  }
  offsets[stations.length-1]=Math.max(0,points.length-1);
  if(route.countryId==='tw'&&route.loop&&route.loopClosingGeometry)points.push(...route.loopClosingGeometry.slice(1));
  return points.length>1?{points,offsets}:null;
}
const validCoordinates=route=>route.stations.every(station=>Number.isFinite(station.latitude)&&Number.isFinite(station.longitude));
function stationIcon(L,station,kind='other',color='#49c888',countryId='jp',route=null){
  const current=kind==='current',visible=kind!=='other',size=current?18:11,labels=customStationNames(station,countryId),isCustom=route?.category==='custom';
  return L.divIcon({className:'osm-station-icon-wrap',html:`<span class="osm-station-dot ${kind}" style="--marker-color:${color};width:${size}px;height:${size}px"></span>${visible?`<span class="osm-station-label ${kind}">${isCustom?`<b>${escapeHtml(koreanStationDisplayName(labels.korean,labels.countryId,route))}</b><small>${escapeHtml(labels.local)}</small>`:countryId==='th'?thailandNameMarkup(station):countryId==='tw'?taiwanNameMarkup(station):`<b>${escapeHtml(koreanStationDisplayName(station.ja,countryId,route))}</b><small>${escapeHtml(koreanStationDisplayName(station.ko,countryId,route))}</small>`}</span>`:''}`,iconSize:[20,20],iconAnchor:[10,10]})
}
export function vehicleIcon(L,route){const badge=lineBadgeMeta(route),mode=route.mode||'rail',kind=['bus','village_bus','express_bus','brt'].includes(mode)?'bus':mode==='river_bus'?'boat':mode==='automated_people_mover'?'apm':mode==='high_speed_rail'?'high-speed':'train',label=kind==='bus'?'버스':kind==='boat'?'한강버스':kind==='apm'?'공항 무인열차':kind==='high-speed'?'고속열차':'열차';return L.divIcon({className:'osm-train-wrap',html:`<span class="osm-train vehicle-${kind}" style="--train-color:${route.lineColor}" aria-label="${label} 위치"><i aria-hidden="true"></i><b>${escapeHtml(kind==='apm'?'APM':badge.code)}</b></span>`,iconSize:[60,54],iconAnchor:[30,27]})}

function updateDebug(){globalThis.__TRT_MAP_DEBUG__={mapObjects:gameRail?.map?1:0,tileLayers:gameRail?.tile?1:0,trainMarkers:gameRail?.train?1:0,stationMarkers:gameRail?.markers?.length||0,routeId:gameRail?.routeId||null,routeKey:gameRail?.routeKey||null,currentIndex:gameRail?.index??null,typingProgress:gameRail?.typingProgress??0};const target=$('#provider-basemap');if(target)Object.entries(globalThis.__TRT_MAP_DEBUG__).forEach(([key,value])=>target.dataset[key]=String(value))}
async function ensureGameMap(target){
  if(gameRail?.map)return gameRail;
  const L=await ensureLeaflet(),map=L.map(target,{zoomAnimation:false,zoomControl:true,attributionControl:true,keyboard:true,dragging:true,scrollWheelZoom:true,doubleClickZoom:true,boxZoom:true,touchZoom:true,minZoom:8,maxZoom:18});
  // A pending Leaflet CSS zoom can commit its old center after a session reset.
  // Keep camera zoom atomic; train movement still follows animated track geometry.
  const tile=L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,keepBuffer:8,updateWhenIdle:true,updateWhenZooming:false,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>'}).addTo(map);
  const railLayer=L.layerGroup().addTo(map),stationLayer=L.layerGroup().addTo(map),trainLayer=L.layerGroup().addTo(map);
  gameRail={L,map,tile,railLayer,stationLayer,trainLayer,routeId:null,routeKey:null,markers:[],train:null,index:0,typingProgress:0,animation:null,points:[]};
  tile.on('tileerror',()=>{const status=$('#basemap-status');if(status)status.textContent='OPENSTREETMAP · TILE RETRY'});
  if(!resizeBound){resizeBound=true;addEventListener('resize',()=>{if(!gameRail?.map)return;clearTimeout(gameRail.resizeTimer);gameRail.resizeTimer=setTimeout(()=>gameRail.map.invalidateSize(),120)})}
  updateDebug();return gameRail
}
function followTrainCamera(rail,point,force=false){
 const map=rail?.map;if(!map||!point||!map.getSize().x||!map.getSize().y)return;
 const now=performance.now();
 if(!force&&now-(rail.lastCameraFrame||0)<450)return;
 rail.lastCameraFrame=now;
 // Pan without zoom changes: track smoothly without repeated fitBounds jumps.
 const center=map.getCenter(),at=map.latLngToContainerPoint(point),middle=map.getSize().divideBy(2);
 if(!force&&at.distanceTo(middle)<Math.max(22,Math.min(map.getSize().x,map.getSize().y)*.085))return;
 // Avoid reloading tiles on every keystroke. Pan at most twice a second.\n map.panTo(point,{animate:true,duration:0.32,easeLinearity:0.7,noMoveStart:true});
}
function stopAnimation(rail){if(rail.animation){cancelAnimationFrame(rail.animation);rail.animation=null}stopTypingAnimation(rail);rail.typingDistance=0;rail.typingSegmentKey=null}
function animateTrain(rail,from,to,motion,index){
  const path=typingSegment(rail,rail.index,index),startDistance=rail.nextIndex===index?Math.min(path.total,rail.typingDistance||0):0;
  stopAnimation(rail);const duration=motion===false?0:120,start=performance.now();
  if(Math.hypot(from[0]-to[0],from[1]-to[1])<1e-9){rail.train.setLatLng(to);return}
  const frame=now=>{const p=duration?Math.min(1,(now-start)/duration):1,eased=1-Math.pow(1-p,3),point=pointAtTrackDistance(path,startDistance+(path.total-startDistance)*eased)||to;rail.train.setLatLng(point);if(p<1)rail.animation=requestAnimationFrame(frame);else rail.animation=null};frame(start)
}
function typingSegment(rail,from,to){const key=`${from}:${to}`;if(rail.segmentCache.has(key))return rail.segmentCache.get(key);const a=rail.stationOffsets[from],b=rail.stationOffsets[to],last=rail.stationOffsets.length-1,closing=rail.loopClosingGeometry,segment=closing&&from===last&&to===0?closing.map(p=>[...p]):closing&&from===0&&to===last?closing.map(p=>[...p]).reverse():a<=b?rail.points.slice(a,b+1):rail.points.slice(b,a+1).reverse(),lengths=new Float64Array(segment.length);for(let i=1;i<segment.length;i++){const p=segment[i-1],q=segment[i],dx=(q[1]-p[1])*Math.cos((p[0]+q[0])*Math.PI/360),dy=q[0]-p[0];lengths[i]=lengths[i-1]+Math.hypot(dx,dy)}const cached={segment,lengths,total:lengths.at(-1)||0};rail.segmentCache.set(key,cached);return cached}
// Display-only matching for road buses. Keep source geometry and visit order immutable.
export function isRoadBus(route){
  const mode=String(route.mode||'').toLowerCase();
  return !['river_bus','water_bus','ferry'].includes(mode) &&
    (mode==='brt'||/(^|_)bus$/.test(mode)||/^kr-bus-/.test(route.id));
}
function busMeters(a,b){
  return 111195*Math.hypot(a[0]-b[0],(a[1]-b[1])*Math.cos(a[0]*Math.PI/180));
}
function busLength(points){
  return points.reduce((s,p,i)=>i?s+busMeters(points[i-1],p):0,0);
}
// Keep every stop and simplify only the intermediate observations sent to OSRM.
function busSamples(points,first,last){
  const keep=new Set([first,last]),stack=[[first,last]];
  while(stack.length){
    const [l,r]=stack.pop(),a=points[l],b=points[r],cos=Math.cos(a[0]*Math.PI/180);
    const x=(b[1]-a[1])*cos,y=b[0]-a[0];
    let best=6,split;
    for(let i=l+1;i<r;i++){
      const p=points[i],u=(p[1]-a[1])*cos,v=p[0]-a[0];
      const t=Math.max(0,Math.min(1,(u*x+v*y)/(x*x+y*y||1)));
      const d=111195*Math.hypot(u-t*x,v-t*y);
      if(d>best){best=d;split=i}
    }
    if(split===undefined&&r>l+1&&busMeters(a,b)>180)split=(l+r)>>1;
    if(split!==undefined){keep.add(split);stack.push([l,split],[split,r])}
  }
  return [...keep].sort((a,b)=>a-b);
}
function busBatches({points,offsets}){
  const indexes=[offsets[0]];
  for(let i=1;i<offsets.length;i++)indexes.push(...busSamples(points,offsets[i-1],offsets[i]).slice(1));
  const batches=[];
  for(let i=0;i<indexes.length-1;i+=79)batches.push(indexes.slice(i,i+80));
  return batches;
}
function busMatchUrl(points,indexes){
  const coords=indexes.map(i=>points[i][1].toFixed(6)+','+points[i][0].toFixed(6));
  const base=globalThis.SUBTYPE_OSRM_URL||'https://router.project-osrm.org';
  return base+'/match/v1/driving/'+coords.join(';')+'?geometries=geojson&overview=full&tidy=false&radiuses='+indexes.map(()=>12).join(';');
}
// Match only successive observations within one continuous road trace.
// Never bridge an unmatched stop, split trace or implausible detour.
function busMatchParts(points,indexes,data){
  const parts=[];
  if(data?.code!=='Ok'||data.tracepoints?.length!==indexes.length)return parts;
  const paths=new Map();
  let prev;
  data.tracepoints.forEach((tp,i)=>{
    const m=data.matchings?.[tp?.matchings_index];
    if(!tp||!m?.geometry?.coordinates||!Array.isArray(tp.location)){prev=null;return}
    if(!paths.has(m))paths.set(m,m.geometry.coordinates.map(([x,y])=>[y,x]));
    const path=paths.get(m),at=[tp.location[1],tp.location[0]],index=indexes[i];
    const same=prev?.m===m&&prev.wp+1===tp.waypoint_index;
    let k=same?prev.k:0;
    while(k<path.length&&busMeters(at,path[k])>0.5)k++;
    if(k===path.length||!(busMeters(at,points[index])<=32)){prev=null;return}
    if(same&&k>prev.k){
      const line=path.slice(prev.k,k+1),original=points.slice(prev.index,index+1);
      const d=busLength(line),raw=busLength(original);
      if(d<=raw*1.28+20&&raw<=d*1.35+25)parts.push([prev.index,index,line]);
    }
    prev={m,k,index,wp:tp.waypoint_index};
  });
  return parts;
}
function busAssemble(raw,parts){
  const points=[],visits=new Map(),edges=new Map(parts.map(p=>[p[0],p]));
  for(let i=0;i<raw.points.length;){
    const part=edges.get(i);
    visits.set(i,points.length);
    if(!part){points.push(raw.points[i++]);continue}
    points.push(...part[2].slice(0,-1));
    i=part[1];
    if(!edges.has(i)){visits.set(i,points.length);points.push(part[2].at(-1));i++}
  }
  return {points,offsets:raw.offsets.map(i=>visits.get(i))};
}
// A short sideways step between two long, parallel runs can be softened
// without a road service. Preserve all stops and real turns.
function busLocalTravel(raw){
  const points=raw.points.slice(),stops=new Set(raw.offsets);
  for(let i=1;i+2<points.length;i++){
    if(stops.has(i)||stops.has(i+1))continue;
    const [a,b,c,d]=raw.points.slice(i-1,i+3);
    const step=busMeters(b,c),u=busMeters(a,b),v=busMeters(c,d);
    if(step<1||step>16||Math.min(u,v)<step*3||Math.max(u,v)>220)continue;
    const cos=Math.cos(a[0]*Math.PI/180);
    const angle=(p,q)=>Math.atan2(q[0]-p[0],(q[1]-p[1])*cos);
    if(Math.cos(angle(a,b)-angle(c,d))<.995||Math.abs(Math.cos(angle(a,b)-angle(b,c)))>.6)continue;
    const lerp=t=>a.map((x,j)=>x+(d[j]-x)*t);
    points[i]=lerp(u/(u+step+v));
    points[i+1]=lerp((u+step)/(u+step+v));
    i++;
  }
  return {points,offsets:raw.offsets};
}
const busConsentKey='subtype.bus.osrm.v1';
function busStorage(key,value){
  try{
    if(value===undefined)return localStorage.getItem(key);
    localStorage.setItem(key,value);
  }catch{}
}
let busLastRequest=0;
async function busLoadParts(raw,indexes,signal){
  const url=busMatchUrl(raw.points,indexes);
  const digest=await globalThis.crypto?.subtle?.digest('SHA-256',new TextEncoder().encode(url));
  const key=digest&&'subtype.bus.match.v1.'+Array.from(new Uint8Array(digest)).join('.');
  if(key){
    try{
      const cached=JSON.parse(busStorage(key));
      if(cached?.until>Date.now())return busMatchParts(raw.points,indexes,cached.data);
    }catch{}
  }
  await new Promise(done=>setTimeout(done,Math.max(0,busLastRequest+1200-Date.now())));
  signal.throwIfAborted();
  busLastRequest=Date.now();
  const response=await fetch(url,{signal:AbortSignal.any([signal,AbortSignal.timeout(12000)]),credentials:'omit',referrerPolicy:'no-referrer'});
  if(response.status===400)return [];
  if(!response.ok)throw Error('OSRM '+response.status);
  const data=await response.json(),parts=busMatchParts(raw.points,indexes,data);
  if(key&&parts.length){
    const compact={code:data.code,tracepoints:data.tracepoints,matchings:data.matchings.map(({geometry})=>({geometry}))};
    busStorage(key,JSON.stringify({until:Date.now()+7*86400000,data:compact}));
  }
  return parts;
}
function busRefresh(rail,route,travel,state){
  if(rail.busState!==state)return;
  clearTimeout(state.timer);
  if(rail.animation||rail.typingAnimation){
    state.timer=setTimeout(()=>busRefresh(rail,route,travel,state),80);
    return;
  }
  const {points,offsets}=travel;
  rail.points=points;rail.stationOffsets=offsets;rail.segmentCache.clear();
  rail.stationPoints=state.original?latLngs(route):offsets.map(i=>points[i]);
  rail.markers.forEach((marker,i)=>marker.setLatLng(rail.stationPoints[i]));
  rail.base.setLatLngs(points);
  rail.remaining.setLatLngs(points.slice(offsets[rail.index]));
  rail.completed.setLatLngs(points.slice(0,offsets[rail.index]+1));
  rail.busLines.forEach(([line,a,b])=>line.setLatLngs(points.slice(offsets[Math.min(a,b)],offsets[Math.max(a,b)]+1)));
  const path=typingSegment(rail,rail.index,rail.nextIndex);
  rail.typingDistance=path.total*(rail.typingProgress||0);
  rail.train.setLatLng(pointAtTrackDistance(path,rail.typingDistance)||rail.stationPoints[rail.index]);
}
function busControls(rail,route,raw,local){
  const status=$('#basemap-status');
  if(!status)return;
  const panel=document.createElement('div'),toggle=document.createElement('button'),compare=document.createElement('button');
  panel.className='basemap-status';
  panel.style.cssText='pointer-events:auto;display:flex;gap:5px;padding:3px';
  for(const btn of [toggle,compare]){
    btn.type='button';btn.style.cssText='font-size:12px;padding:5px 8px;min-height:28px;cursor:pointer';
    panel.append(btn);
  }
  status.hidden=true;status.after(panel);
  const state=rail.busState={panel,status,original:false,travel:local};
  const base=globalThis.SUBTYPE_OSRM_URL||'https://router.project-osrm.org';
  const refresh=()=>{
    compare.textContent=state.original?'보정 보기':'원본 보기';
    busRefresh(rail,route,state.original?raw:state.travel,state);
  };
  compare.textContent='원본 보기';
  compare.onclick=()=>{state.original=!state.original;refresh()};
  const start=async()=>{
    const controller=state.controller=new AbortController(),parts=[],batches=busBatches(local);
    toggle.title='버스 노선 좌표를 '+base+'에 보내 도로와 대조합니다. 클릭하면 모든 버스의 도로 스냅을 끕니다.';
    let failed=false;
    try{
      for(const [i,batch] of batches.entries()){
        if(i>0&&document.body?.dataset.currentScreen&&document.body.dataset.currentScreen!=='game')break;
        toggle.textContent='도로 대조 '+(i+1)+'/'+batches.length;
        const result=await busLoadParts(local,batch,controller.signal);
        if(controller.signal.aborted)return;
        parts.push(...result);
        if(result.length){
          state.travel=busAssemble(local,parts);
          if(!state.original)refresh();
        }
      }
    }catch{failed=true}
    if(controller.signal.aborted)return;
    const complete=!failed&&parts.length===batches.reduce((n,b)=>n+b.length-1,0);
    toggle.textContent=complete?'도로 스냅 ON':parts.length?'일부 스냅':'도로 대조 실패';
  };
  toggle.onclick=()=>{
    if(state.controller){
      state.controller.abort();state.controller=null;state.travel=local;busStorage(busConsentKey,'off');
      toggle.textContent='도로 스냅 켜기';toggle.title='';refresh();return;
    }
    if(!confirm('모든 버스 노선에 도로 스냅을 켤까요? 앞으로 플레이하는 버스의 경로 좌표를 '+base+'에 보내 도로와 대조합니다. 결과는 이 브라우저에 7일간 캐시하며 이 버튼으로 언제든 끌 수 있습니다.'))return;
    busStorage(busConsentKey,base);start();
  };
  toggle.textContent='도로 스냅 켜기';
  const preference=busStorage(busConsentKey);
  if(preference===base || (preference==null && base==='https://router.project-osrm.org'))start();
}

function clearRouteLayers(rail){
  if(rail.busState){
    const state=rail.busState;
    state.controller?.abort();clearTimeout(state.timer);state.panel.remove();state.status.hidden=false;
    rail.busState=null;
  }
  rail.map.stop();stopAnimation(rail);rail.railLayer.clearLayers();rail.stationLayer.clearLayers();rail.trainLayer.clearLayers();rail.markers=[];rail.train=null;rail.routeId=null;rail.routeKey=null;rail.points=[];updateDebug()}
function stationGapZoom(rail,index,nextIndex){
 const a=rail.stationPoints?.[index],b=rail.stationPoints?.[nextIndex];
 if(!a||!b)return 14;
 const lat=(a[0]+b[0])/2*Math.PI/180;
 const km=111.2*Math.hypot(a[0]-b[0],(a[1]-b[1])*Math.cos(lat));
 return km<1?15:km<3?14:km<7?13:km<15?12:km<35?11:km<75?10:km<150?9:8;
}
function centerArrivalCamera(rail,index,nextIndex,initial=false){
 const at=rail.stationPoints[index];if(!at)return;
 const zoom=stationGapZoom(rail,index,nextIndex);
 if(initial){rail.map.stop();rail.map.setView(at,zoom,{animate:false})}
 else {rail.map.stop();rail.map.setView(at,zoom,{animate:true,duration:.12})}
}
function createRouteLayers(rail,route,index,options={}){
  rail.loopClosingGeometry=route.countryId==='tw'&&route.loop?route.loopClosingGeometry:null;
  clearRouteLayers(rail);
  const {L,map}=rail,raw=travelGeometry(route);
  if(!raw)return false;
  const bus=isRoadBus(route)&&!route.stations.some(s=>s.airportIncomingTransfer);
  const travel=bus?busLocalTravel(raw):raw,points=travel.points;
  const stationPoints=bus?travel.offsets.map(i=>points[i]):latLngs(route);
  rail.busLines=[];rail.typingProgress=0;
  rail.routeId=route.id;rail.routeKey=route.renderKey||route.id;rail.points=points;rail.stationPoints=stationPoints;rail.stationOffsets=travel.offsets;rail.segmentCache=new Map();rail.index=index;rail.nextIndex=Number.isInteger(options.nextRouteIndex)?options.nextRouteIndex:Math.min(index+1,route.stations.length-1);
  const virtualStops=route.category==='custom'&&route.stations.some(station=>station.airportIncomingTransfer);
  if(virtualStops){
    rail.base=L.layerGroup().addTo(rail.railLayer);
    for(let i=1;i<route.stations.length;i++){
      const a=travel.offsets[i-1],b=travel.offsets[i],arrival=route.stations[i],air=arrival.airportIncomingTransfer;
      const part=points.slice(Math.min(a,b),Math.max(a,b)+1);
      if(part.length<2)part.push([arrival.latitude,arrival.longitude]);
      L.polyline(part,{color:air?'#ffbd64':route.lineColor,weight:air?5:7,opacity:air?0.9:0.8,dashArray:air?'12 12':undefined}).addTo(rail.railLayer);
    }
  }else rail.base=L.polyline(points,{color:'#182923',weight:bus?13:11,opacity:.55,lineCap:'round'}).addTo(rail.railLayer);if(Array.isArray(route.segments))for(const segment of route.segments){const from=travel.offsets[segment.fromStation],to=travel.offsets[segment.toStation];const line=L.polyline(points.slice(Math.min(from,to),Math.max(from,to)+1),{color:segment.lineColor,weight:bus?9:7,opacity:.72,lineCap:'round'}).addTo(rail.railLayer);if(bus)rail.busLines.push([line,segment.fromStation,segment.toStation])}
  rail.remaining=L.polyline(virtualStops?[]:points.slice(travel.offsets[index]),{color:route.lineColor,weight:bus?9:7,opacity:.55,lineCap:'round'}).addTo(rail.railLayer);
  rail.completed=L.polyline(virtualStops?[]:points.slice(0,travel.offsets[index]+1),{color:route.lineColor,weight:bus?10:8,opacity:1,lineCap:'round'}).addTo(rail.railLayer);
  rail.markers=route.stations.map((station,i)=>L.marker(stationPoints[i],{interactive:false,keyboard:false,zIndexOffset:i===index?500:0,icon:stationIcon(L,station,i===index?'current':i===rail.nextIndex?'next':i===index-1?'previous':'other',route.lineColor,route.countryId,route)}).addTo(rail.stationLayer));
  rail.train=L.marker(stationPoints[index],{interactive:false,keyboard:false,zIndexOffset:1000,icon:vehicleIcon(L,route)}).addTo(rail.trainLayer);
  if(bus)busControls(rail,route,raw,travel);
  const cameraRouteKey=rail.routeKey;requestAnimationFrame(()=>{if(rail.routeKey!==cameraRouteKey||rail.index!==index)return;map.invalidateSize({pan:false});centerArrivalCamera(rail,index,rail.nextIndex,true)});updateDebug()
}
function updateRouteProgress(rail,route,index,motion,options={}){
  const nextIndex=Number.isInteger(options.nextRouteIndex)?options.nextRouteIndex:Math.min(index+1,route.stations.length-1),currentPosition=rail.train?.getLatLng(),previous=currentPosition?[currentPosition.lat,currentPosition.lng]:rail.stationPoints[rail.index],next=rail.stationPoints[index];const virtualStops=route.category==='custom'&&route.stations.some(station=>station.airportIncomingTransfer);rail.remaining.setLatLngs(virtualStops?[]:rail.points.slice(rail.stationOffsets[index]));rail.completed.setLatLngs(virtualStops?[]:rail.points.slice(0,rail.stationOffsets[index]+1));
  rail.markers.forEach((marker,i)=>{const kind=i===index?'current':i===nextIndex?'next':i===index-1?'previous':'other';marker.setIcon(stationIcon(rail.L,route.stations[i],kind,route.lineColor,route.countryId,route));marker.setZIndexOffset(i===index?500:0)});
  const active=route.stations[index]?.segment||route;rail.train.setIcon(vehicleIcon(rail.L,active));animateTrain(rail,previous,next,motion,index);rail.index=index;rail.nextIndex=nextIndex;rail.typingProgress=0;/* Follow the arrived station only; never pan on each keystroke. */centerArrivalCamera(rail,index,nextIndex);updateDebug()
}
async function renderOsm(route,index,options){
  const target=$('#provider-basemap'),status=$('#basemap-status');if(!target)return;
  if(route.geometryReady===false&&!validCoordinates(route)){if(gameRail?.map)clearRouteLayers(gameRail);showKoreanTrainFallback(route,index,target);if(status)status.textContent='역 좌표 미확보 · 위치 표시 제한';return}
  if(!validCoordinates(route)){showKoreanTrainFallback(route,index,target);if(status)status.textContent=route.countryId==='kr'?'좌표 미확보 · 열차 위치(개략)':'좌표가 없는 노선입니다';return}
  // The Kobe Rapid line's unverified spans must never render as a straight
  // rail connection. Its station-name game remains usable while GIS is missing.
  if(route.sequenceOnly===true&&route.id==='line-hanshin-kobe-kosoku'){
    if(gameRail?.map)clearRouteLayers(gameRail);
    showKoreanTrainFallback(route,index,target);
    if(status)status.textContent='선로 일부 미검증 · 역명 타이핑 전용';
    return;
  }
  if(route?.countryId==='kr'&&route.id==='kr-rail-national-gtx-a'&&route.gtxSouthStationOnly===true){
    if(gameRail?.map)clearRouteLayers(gameRail);
    showKoreanTrainFallback(route,index,target);
    if(status)status.textContent='GTX-A 남부 · 역명 타이핑 전용 (선로 미검증)';
    return;
  }
  hideKoreanTrainFallback(target);
  if((route.countryId==='kr'||route.countryId==='hk')&&route.category!=='custom'&&route.geometryReady!==true){if(gameRail?.map)clearRouteLayers(gameRail);showKoreanTrainFallback(route,index,target);if(status)status.textContent='실제 선로 미검증 · 직선 경로 표시 안 함';return}
  const rail=await ensureGameMap(target),safe=Math.max(0,Math.min(index,route.stations.length-1));
  const requestedNext=Number.isInteger(options.nextRouteIndex)?options.nextRouteIndex:Math.min(safe+1,route.stations.length-1);if(rail.routeKey!==(route.renderKey||route.id)){if(createRouteLayers(rail,route,safe,options)===false){if(status)status.textContent='실제 선로 선형 없음 · 직선 대체 차단';return}}else if(rail.index!==safe||rail.nextIndex!==requestedNext)updateRouteProgress(rail,route,safe,options.motion,options);else rail.nextIndex=requestedNext;
  requestAnimationFrame(()=>rail.map.invalidateSize());if(status)status.textContent='OPENSTREETMAP · LIVE';
  const station=route.stations[safe],info=$('#map-station-info');if(info){info.hidden=false;const country=station?.countryId||route.countryId;if(route.category==='custom'){const labels=customStationNames(station,country);info.textContent='';const name=document.createElement('b'),secondary=document.createElement('span');name.textContent=labels.local;secondary.textContent=[labels.korean,station?.romaji||station?.names?.en||''].filter(Boolean).join(' · ');info.append(name,secondary);return}if(route.countryId==='th'){info.innerHTML=thailandNameMarkup(station);return;}if(route.countryId==='tw'){info.innerHTML=taiwanNameMarkup(station,{english:true});return;}const labels=customStationNames(station,route.countryId);info.innerHTML=route.category==='custom'?`<b>${escapeHtml(koreanStationDisplayName(labels.korean,labels.countryId,route))}</b><span>${escapeHtml(labels.local)} · ${escapeHtml(labels.countryId.toUpperCase())}</span>`:`<b>${escapeHtml(route.countryId==='kr'?koreanStationDisplayName((station.ko||station.ja||''),route.countryId,route):(station.ja||station.ko||''))}</b><span>${escapeHtml(koreanStationDisplayName(station.ko,route.countryId,route))} · ${escapeHtml(station.romaji)}</span>`}
}
export function renderGameMap(route,index,options={}){renderQueue=renderQueue.then(()=>renderOsm(route,index,options)).catch(error=>{console.error('OSM game map:',error);const status=$('#basemap-status');if(status)status.textContent='OPENSTREETMAP · LOAD ERROR'});return renderQueue}
function stopTypingAnimation(rail){if(rail.typingAnimation){cancelAnimationFrame(rail.typingAnimation);rail.typingAnimation=null}rail.typingTarget=null;rail.typingFinish=null;for(const resolve of rail.arrivalWaiters||[])resolve(false);rail.arrivalWaiters=[]}
function animateTypingTrain(rail,path,target,motion=true){
  if(!rail?.train)return;
  if(motion===false){stopTypingAnimation(rail);rail.typingDistance=target;rail.train.setLatLng(pointAtTrackDistance(path,target));return}
  rail.typingTarget=target;
  if(rail.typingProgress>=1&&!rail.typingFinish)rail.typingFinish={started:performance.now(),from:rail.typingDistance||0,target};
  if(rail.typingAnimation)return;
  let last=performance.now();
  const frame=now=>{
    const goal=rail.typingTarget;
    if(goal===null||goal===undefined){rail.typingAnimation=null;return}
    const finish=rail.typingFinish;
    const dt=Math.min(40,Math.max(1,now-last));last=now;
    // On correct completion move the remaining distance along the ACTUAL track
    // in 50 ms, instead of exponentially easing for hundreds of milliseconds.
    // Partial typing still follows the original smoothing profile.
    const progress=finish?Math.min(1,Math.max(0,(now-finish.started)/50)):0;
    const next=finish?finish.from+(finish.target-finish.from)*progress:advanceTrackDistance(rail.typingDistance||0,goal,dt);
    const done=finish?progress>=1:Math.abs(goal-next)<0.0000015;
    rail.typingDistance=done?goal:next;rail.train.setLatLng(pointAtTrackDistance(path,rail.typingDistance));
    if(done){rail.typingAnimation=null;rail.typingFinish=null;for(const resolve of rail.arrivalWaiters||[])resolve(true);rail.arrivalWaiters=[];return}
    rail.typingAnimation=requestAnimationFrame(frame);
  };
  rail.typingAnimation=requestAnimationFrame(frame);
}
export function setTrainTypingProgress(progress,motion=true,expectedRouteKey=null){
  const rail=gameRail;if(!rail?.train||!rail.points.length||(expectedRouteKey&&rail.routeKey!==expectedRouteKey))return;
  const cached=typingSegment(rail,rail.index,rail.nextIndex),{segment,lengths,total}=cached;
  if(segment.length<2)return;
  const key=`${rail.index}:${rail.nextIndex}`;if(rail.typingSegmentKey!==key){stopTypingAnimation(rail);rail.typingSegmentKey=key;rail.typingDistance=0;rail.typingProgress=0}
  const safe=Math.max(rail.typingProgress||0,Math.min(1,Number(progress)||0)),targetDistance=total*safe;
  rail.typingProgress=safe;animateTypingTrain(rail,cached,targetDistance,motion);updateDebug();
  if(safe===1&&motion!==false)return new Promise(resolve=>{(rail.arrivalWaiters||=[]).push(resolve)});
}
export function gameMapDebug(){updateDebug();return globalThis.__TRT_MAP_DEBUG__}

export function renderSvg(container,route,{editable=false,onMove}={}){const stations=route.stations||[],w=Math.max(620,stations.length*110),h=340;const points=stations.map((s,i)=>{const auto={x:60+i*(w-120)/Math.max(1,stations.length-1),y:h/2};return editable&&s.map?{x:s.map.x,y:s.map.y}:auto});const flightIndexes=new Set(stations.flatMap((station,i)=>station.airportIncomingTransfer?[i]:[]));
 const path=points.map((p,i)=>`${i&& !flightIndexes.has(i)?'L':'M'} ${p.x} ${p.y}`).join(' ')+(route.loop&&points.length>2&&!flightIndexes.size?' Z':'');
 const flightPaths=points.slice(1).map((p,i)=>flightIndexes.has(i+1)?`<path d="M ${points[i].x} ${points[i].y} L ${p.x} ${p.y}" fill="none" stroke="#ffc478" stroke-width="7" stroke-dasharray="10 12"/><text x="${(points[i].x+p.x)/2}" y="${p.y-18}" font-size="19" text-anchor="middle">✈</text>`:'').join('');container.innerHTML=`<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${escapeHtml(route.line?.ko||'커스텀 노선')} 노선도"><path d="${path}" fill="none" stroke="${route.lineColor}" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>${flightPaths}${points.map((p,i)=>`<g class="svg-station" data-index="${i}" transform="translate(${p.x} ${p.y})" tabindex="${editable?0:-1}"><circle r="13" fill="#fff" stroke="${route.lineColor}" stroke-width="6"/><text y="32" text-anchor="middle" font-size="13" font-weight="700">${escapeHtml(route.category==='custom'?customStationNames(stations[i],route.countryId).korean:route.category==='custom'?customStationNames(stations[i],route.countryId).local:route.countryId==='tw'?stations[i].ko:stations[i].ja||stations[i].ko||`역 ${i+1}`)}</text>${route.category==='custom'?`<text y="54" text-anchor="middle" font-size="12">${escapeHtml(customStationNames(stations[i],route.countryId).local)}</text>`:route.category==='custom'?`<text y="54" text-anchor="middle" font-size="12" lang="ko">${escapeHtml(customStationNames(stations[i],route.countryId).korean)}</text>`:route.countryId==='tw'?`<text y="54" text-anchor="middle" font-size="14" lang="zh-Hant">${escapeHtml(stations[i].zh||stations[i].names?.zh||'')}</text>`:''}</g>`).join('')}</svg>`;if(!editable)return;const svg=container.querySelector('svg');let active=null;svg.addEventListener('pointerdown',e=>{const g=e.target.closest('.svg-station');if(!g)return;active=+g.dataset.index;g.setPointerCapture(e.pointerId)});svg.addEventListener('pointermove',e=>{if(active===null)return;const pt=svg.createSVGPoint();pt.x=e.clientX;pt.y=e.clientY;const p=pt.matrixTransform(svg.getScreenCTM().inverse());onMove(active,{x:Math.round(p.x),y:Math.round(p.y)})});svg.addEventListener('pointerup',()=>active=null);svg.addEventListener('pointercancel',()=>active=null)}
