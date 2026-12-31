import{isRoadBus}from'./utils.js';
import{thailandNameMarkup}from'./thailand-network.js';
import{taiwanNameMarkup,taiwanNameText,getTaiwanDisplayNames}from'./taiwan-display.js';
import{escapeHtml,normalize,koreanStationDisplayName,customStationNames}from'./utils.js';
let leafletPromise;
export function ensureLeaflet(){if(window.L)return Promise.resolve(window.L);if(leafletPromise)return leafletPromise;leafletPromise=new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';script.crossOrigin='anonymous';script.onload=()=>resolve(window.L);script.onerror=()=>reject(new Error('Leaflet unavailable'));document.head.append(script);setTimeout(()=>window.L?resolve(window.L):reject(new Error('Leaflet timeout')),8000)});return leafletPromise}
const tokyoBounds=[[35.49,138.94],[35.92,140.12]];
const routeGeometry=route=>{
  if(route?.id==='line-11327'&&globalThis.TRT_JP_TRACKS){
    const tracks=globalThis.TRT_JP_TRACKS;
    return [tracks['narita-main'].geometry,tracks['narita-abiko'].geometry,
      tracks['narita-airport'].geometry.slice(tracks['narita-airport'].stations[2].geometryIndex)];
  }
  if(route?.countryId==='jp'&&route.geometryReady&&route.geometry?.length>1)return route.geometry;
  if(route?.countryId==='tw'||route?.countryId==='th'){if(!route.geometryReady)return[];return route.loop&&route.loopClosingGeometry?[...route.geometry,...route.loopClosingGeometry.slice(1)]:route.geometry}if(route?.countryId==='kr'||route?.countryId==='hk'){if(route.geometryReady!==true)return[];return(route.directedSegments||[]).filter(segment=>segment.geometryStatus==='ready').map(segment=>segment.geometry)}return route.stations.filter(s=>Number.isFinite(s.latitude)&&Number.isFinite(s.longitude)).map(s=>[s.latitude,s.longitude])};
export class NetworkMap{
 constructor(container,status,{onRoute,onPlay}){this.container=container;this.status=status;this.onRoute=onRoute;this.onPlay=onPlay;this.ready=false;this.filter='all'}
 async init(routes,stations){this.routes=routes;this.stations=stations;try{const L=await ensureLeaflet();this.L=L;this.map=L.map(this.container,{zoomControl:true,minZoom:8,preferCanvas:true}).fitBounds(tokyoBounds);L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; OpenStreetMap contributors'}).addTo(this.map);this.lineLayer=L.layerGroup().addTo(this.map);this.stationLayer=L.layerGroup().addTo(this.map);this.drawLines();this.map.on('zoomend',()=>this.drawStations());this.drawStations();this.ready=true;this.status.hidden=true;setTimeout(()=>this.map.invalidateSize(),50)}catch{this.status.textContent='지도를 불러올 수 없습니다. 노선 목록으로 계속 플레이할 수 있습니다.';this.status.classList.add('error')}}
 drawLines(){if(!this.L)return;this.lineLayer.clearLayers();this.lineLayers=new Map();for(const route of this.routes){if(this.filter!=='all'&&route.category!==this.filter)continue;const points=routeGeometry(route);if(!points.length||route.countryId!=='kr'&&points.length<2)continue;const second=/^#[0-9a-f]{6}$/i.test(route.lineColor2||'')?route.lineColor2:'';const weight=route.id===this.activeRouteId?8:isRoadBus(route)?5:4,shape=globalThis.TRTDualShapes?.widths(route.lineColorShape,weight+4,weight)||{center:weight,inner:0},casing=second?this.L.polyline(points,{color:route.lineColor,weight:weight+4,opacity:route.id===this.activeRouteId?1:.65,interactive:false,pane:'overlayPane'}).addTo(this.lineLayer):null;const line=this.L.polyline(points,{color:second||route.lineColor,weight:second?shape.center:weight,dashArray:second?shape.dashArray:undefined,opacity:route.id===this.activeRouteId?1:.65,pane:'overlayPane'}).addTo(this.lineLayer);const inner=second&&shape.inner?this.L.polyline(points,{color:route.lineColor,weight:shape.inner,opacity:route.id===this.activeRouteId?1:.65,interactive:false,pane:'overlayPane'}).addTo(this.lineLayer):null;this.lineLayers.set(route.id,{line,route,casing,inner});line.bindTooltip(route.countryId==='tw'?escapeHtml(getTaiwanDisplayNames(route.operator).ko)+' · '+taiwanNameMarkup(route.line):`${route.operator.ja} · ${route.line.ja}`,{sticky:true});line.on('click',()=>this.selectRoute(route))}}
 drawStations(){
  if(!this.L)return;
  this.stationLayer.clearLayers();
  const zoom=this.map.getZoom();
  if(zoom<10)return;
  if(['tw','th'].includes(this.routes[0]?.countryId)){for(const r of this.routes.filter(r=>this.filter==='all'||r.category===this.filter))for(const station of r.stations){const marker=this.L.circleMarker([station.latitude,station.longitude],{radius:4,color:r.lineColor,fillColor:'#fff',fillOpacity:1}).addTo(this.stationLayer);marker.bindTooltip(r.countryId==='th'?thailandNameMarkup(station):taiwanNameMarkup(station),{permanent:zoom>=14,className:'tw-station-label'});marker.on('click',()=>this.showStation({...station,twRouteId:r.id}));}return;}
  const visibleRoutes=this.routes.filter(r=>this.filter==='all'||r.category===this.filter),
    routeLookup=new Map(visibleRoutes.map(route=>[route.id,route])),
    visibleRouteIds=new Set(routeLookup.keys());
  for(const station of this.stations){
    if(!station.inTokyo)continue;
    const refs=station.lines.filter(ref=>visibleRouteIds.has(ref.routeId));
    if(!refs.length||zoom<12&&refs.length<3)continue;
    // Each interchange is one logical stop, but the actual route platforms
    // have independent track positions. Plot those when a route is hydrated.
    const routeCoordinates=[];
    if(zoom>=14)for(const ref of refs){
      const route=routeLookup.get(ref.routeId);
      const stop=route?.stations?.find(item=>
        String(item.stationMasterId||item.sourceStationId||item.id)===String(station.id));
      if(Number.isFinite(stop?.latitude)&&Number.isFinite(stop?.longitude))
        routeCoordinates.push([stop.latitude,stop.longitude]);
    }
    const positions=routeCoordinates.length?routeCoordinates:[[station.latitude,station.longitude]];
    const distinct=new Set();
    for(const position of positions){
      if(!position.every(Number.isFinite))continue;
      const key=position.map(n=>Number(n).toFixed(6)).join(':');
      if(distinct.has(key))continue;
      distinct.add(key);
      const marker=this.L.circleMarker(position,{radius:zoom>=14?6:4,color:'#111921',weight:1,fillColor:'#fff',fillOpacity:.95}).addTo(this.stationLayer);
      if(zoom>=14)marker.bindTooltip(station.ja,{permanent:true,direction:'right',className:'station-label'});
      marker.on('click',()=>this.showStation(station));
    }
  }
 }
 setFilter(filter){this.filter=filter;this.activeRouteId=null;this.drawLines();this.drawStations()}
 reset(){if(this.map)this.map.fitBounds(tokyoBounds);this.activeRouteId=null;this.drawLines();document.querySelector('#station-info').hidden=true}
 selectRoute(route){
   const last=this.lineLayers?.get(this.activeRouteId),next=this.lineLayers?.get(route.id);
   this.activeRouteId=route.id;
   if(next){
     if(last&&last!==next){const weight=isRoadBus(last.route)?5:4;const shape=globalThis.TRTDualShapes?.widths(last.route.lineColorShape,weight+4,weight)||{center:weight,inner:0};last.line.setStyle({weight:last.casing?shape.center:weight,opacity:.65});last.casing?.setStyle({weight:weight+4,opacity:.65});last.inner?.setStyle({weight:shape.inner,opacity:.65})}
     const shape=globalThis.TRTDualShapes?.widths(next.route.lineColorShape,12,8)||{center:8,inner:0};next.line.setStyle({weight:next.casing?shape.center:8,opacity:1});next.casing?.setStyle({weight:12,opacity:1});next.inner?.setStyle({weight:shape.inner,opacity:1});
   }else this.drawLines();
   if(this.map){const pts=route.stations.map(s=>[s.latitude,s.longitude]);this.map.fitBounds(pts,{padding:[35,35]})}const panel=document.querySelector('#station-info');panel.hidden=false;panel.innerHTML=`<button class="station-info-close" aria-label="닫기">×</button><span class="map-kicker">${escapeHtml(route.operator.ja)}</span><h3>${escapeHtml(route.line.ja)}</h3><p>${escapeHtml(route.line.en)} · ${escapeHtml(route.line.ko)}</p><strong>${route.stations.length} STATIONS</strong><button class="btn primary" data-map-play>PLAY →</button>`;if(route.countryId==='th'){panel.querySelector('.map-kicker').textContent=route.operator.ko;panel.querySelector('h3').innerHTML=thailandNameMarkup(route.line);panel.querySelector('p').textContent=route.line.en;}if(route.countryId==='tw'){panel.querySelector('.map-kicker').textContent=getTaiwanDisplayNames(route.operator).ko;panel.querySelector('h3').innerHTML=taiwanNameMarkup(route.line,{english:true});}panel.querySelector('.station-info-close').onclick=()=>panel.hidden=true;panel.querySelector('[data-map-play]').onclick=()=>this.onPlay(route);this.onRoute?.(route)}
 showStation(station){if(station.twRouteId){const panel=document.querySelector('#station-info'),r=this.routes.find(r=>r.id===station.twRouteId);panel.hidden=false;panel.innerHTML='<button class="station-info-close">×</button>'+(r.countryId==='th'?thailandNameMarkup(station)+thailandNameMarkup(r.line)+thailandNameMarkup(r.operator):taiwanNameMarkup(station,{english:true})+taiwanNameMarkup(r.line)+taiwanNameMarkup(r.operator));panel.querySelector('button').onclick=()=>panel.hidden=true;return;}const panel=document.querySelector('#station-info');panel.hidden=false;const grouped=Object.entries(station.lines.reduce((a,x)=>{(a[x.operatorJa]??=[]).push(x);return a},{}));panel.innerHTML=`<button class="station-info-close" aria-label="닫기">×</button><span class="map-kicker">STATION</span><h3>${escapeHtml(this.routes?.[0]?.countryId==='kr'?koreanStationDisplayName(station.ko,'kr',this.routes[0]):station.ja)}</h3><p>${escapeHtml(station.romaji)} · ${escapeHtml(koreanStationDisplayName(station.ko,this.routes?.[0]?.countryId,this.routes?.[0]))}</p><div class="station-lines">${grouped.map(([op,ls])=>`<div><b>${escapeHtml(op)}</b>${ls.map(x=>`<button data-station-route="${x.routeId}"><i style="background:${this.routes.find(r=>r.id===x.routeId)?.lineColor||'#777'}"></i>${escapeHtml(x.lineJa)} ${escapeHtml(x.code||'')}</button>`).join('')}</div>`).join('')}</div>`;panel.querySelector('.station-info-close').onclick=()=>panel.hidden=true;panel.querySelectorAll('[data-station-route]').forEach(b=>b.onclick=()=>{const r=this.routes.find(x=>x.id===b.dataset.stationRoute);if(r)this.selectRoute(r)})}
 focusStation(station){if(!this.map)return;this.map.setView([station.latitude,station.longitude],15);this.drawStations();this.showStation(station)}
 search(query){const q=normalize(query);if(!q)return[];return this.stations.filter(s=>normalize([s.th,s.names?.th,s.zh,s.names?.zh,s.ja,s.kana,s.romaji,s.ko,...(s.koAliases||[])].join(' ')).includes(q)).slice(0,8)}
}

export class CustomGeoMap{
 constructor(container,status,onAdd,onMove){this.container=container;this.status=status;this.onAdd=onAdd;this.onMove=onMove;this.markers=[]}
 async init(route){this.route=route;try{const L=await ensureLeaflet();this.L=L;this.map=L.map(this.container,{center:[35.6812,139.7671],zoom:11});L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; OpenStreetMap contributors'}).addTo(this.map);this.layer=L.layerGroup().addTo(this.map);this.map.on('click',e=>this.onAdd({latitude:+e.latlng.lat.toFixed(6),longitude:+e.latlng.lng.toFixed(6)}));this.status.hidden=true;this.render(route)}catch{this.status.textContent='지도를 불러올 수 없습니다. SCHEMATIC 편집은 계속 사용할 수 있습니다.';this.status.classList.add('error')}}
 render(route){this.route=route;if(!this.L)return;this.layer.clearLayers();this.markers=[];const points=route.stations.filter(s=>Number.isFinite(s.latitude)&&Number.isFinite(s.longitude)).map(s=>[s.latitude,s.longitude]);if(points.length>1)for(let i=1;i<route.stations.length;i++){
    const prev=route.stations[i-1],next=route.stations[i];
    if(![prev.latitude,prev.longitude,next.latitude,next.longitude].every(Number.isFinite))continue;
    const air=next.airportIncomingTransfer,second=!air&&/^#[0-9a-f]{6}$/i.test(route.lineColor2||'')?route.lineColor2:'';
    const points=[[prev.latitude,prev.longitude],[next.latitude,next.longitude]];
    const shape=globalThis.TRTDualShapes?.widths(route.lineColorShape,10,6)||{center:6,inner:0};if(second)this.L.polyline(points,{color:route.lineColor,weight:10,opacity:1,interactive:false}).addTo(this.layer);
    const line=this.L.polyline(points,{
      color:air?'#ffc478':second||route.lineColor,weight:air?4:second?shape.center:6,dashArray:air?'10 9':second?shape.dashArray:undefined,
      opacity:air?0.86:1
    }).addTo(this.layer);
    if(second&&shape.inner)this.L.polyline(points,{color:route.lineColor,weight:shape.inner,opacity:1,interactive:false}).addTo(this.layer);if(air)line.bindTooltip('✈ '+air.fromCode+' → '+air.toCode+' · '+(air.kind==='terminal-transfer'?'가상 터미널 이동':'가상 항공 이동'));
   }route.stations.forEach((s,i)=>{if(!Number.isFinite(s.latitude)||!Number.isFinite(s.longitude))return;const marker=this.L.marker([s.latitude,s.longitude],{draggable:true,title:customStationNames(s,route.countryId).korean||`역 ${i+1}`}).addTo(this.layer);const names=customStationNames(s,route.countryId);marker.bindTooltip(escapeHtml(names.korean)+' · '+escapeHtml(names.local)+' ('+escapeHtml(names.countryId.toUpperCase())+')');marker.on('dragend',e=>{const p=e.target.getLatLng();this.onMove(i,{latitude:+p.lat.toFixed(6),longitude:+p.lng.toFixed(6)})});this.markers.push(marker)})}
 show(){if(this.map)setTimeout(()=>this.map.invalidateSize(),50)}
}
