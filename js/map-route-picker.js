/* Map-first route picker. The existing app remains the owner of selection,
   validation, hydration and game navigation. Map geometry is display-only. */
(function(root){
  'use strict';
  const COUNTRY_VIEWS={jp:[[24,122],[46,146]],kr:[[33,124],[39,132]],hk:[[22.17,113.82],[22.56,114.43]],mo:[[22.09,113.51],[22.23,113.61]],tw:[[21.9,119.8],[25.4,122.1]],th:[[5.6,97],[20.6,106]],uk:[[49.8,-8.6],[59.5,2]],fr:[[41,-5.5],[51.4,9.8]]};
  const coord=p=>Array.isArray(p)&&p.length>=2&&typeof p[0]==='number'&&typeof p[1]==='number'&&Number.isFinite(p[0])&&Number.isFinite(p[1])&&Math.abs(p[0])<=90&&Math.abs(p[1])<=180;
  const color=r=>/^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(r?.lineColor||'')?r.lineColor:'#537ba8';
  const isRail=r=>!['bus','village_bus','express_bus','brt','river_bus','ferry'].includes(r.mode);
  const name=r=>[r?.line?.ko||r?.line?.ja||r?.id,r?.line?.ja||r?.line?.en].filter((x,i,a)=>x&&a.indexOf(x)===i).join(' · ');
  const clean=points=>Array.isArray(points)&&points.length>1&&points.every(coord)?points.map(p=>[p[0],p[1]]):[];
  function geometry(route){
    if(!route||route.geometryReady===false||route.missingSegments?.length)return [];
    const segments=Array.isArray(route.directedSegments)?route.directedSegments:[];
    if(segments.length){
      if(segments.some(s=>s.geometryStatus&&s.geometryStatus!=='ready'||clean(s.geometry).length<2))return [];
      return segments.map(s=>clean(s.geometry));
    }
    if(route.geometryReady!==true)return [];
    const points=clean(route.geometry);
    if(points.length&&route.loop&&clean(route.loopClosingGeometry).length)return [points,clean(route.loopClosingGeometry)];
    return points.length?[points]:[];
  }
  function candidates(routes,limit,selected){
    const order=[...routes].sort((a,b)=>Number(isRail(b))-Number(isRail(a)));
    const list=order.slice(0,limit);
    if(selected&&!list.some(r=>r.id===selected.id))list.push(selected);
    return list;
  }
  function clipPathToBounds(path,bounds){
    const out=[];
    let current=[];
    const inside=p=>p[0]>=bounds.south&&p[0]<=bounds.north&&p[1]>=bounds.west&&p[1]<=bounds.east;
    const equal=(a,b)=>a&&b&&Math.abs(a[0]-b[0])<1e-9&&Math.abs(a[1]-b[1])<1e-9;
    for(let i=1;i<path.length;i++){
      const a=path[i-1],b=path[i],dy=b[0]-a[0],dx=b[1]-a[1];
      let lo=0,hi=1,visible=true;
      for(const [p,q] of [[-dy,a[0]-bounds.south],[dy,bounds.north-a[0]],[-dx,a[1]-bounds.west],[dx,bounds.east-a[1]]]){
        if(p===0){if(q<0){visible=false;break;}continue;}
        const ratio=q/p;
        if(p<0)lo=Math.max(lo,ratio);else hi=Math.min(hi,ratio);
        if(lo>hi){visible=false;break;}
      }
      if(!visible){if(current.length>1)out.push(current);current=[];continue;}
      const first=lo===0?a:[a[0]+lo*dy,a[1]+lo*dx],last=hi===1?b:[a[0]+hi*dy,a[1]+hi*dx];
      if(!equal(current.at(-1),first)){if(current.length>1)out.push(current);current=[first];}
      if(!equal(current.at(-1),last))current.push(last);
      if(!inside(b)){if(current.length>1)out.push(current);current=[];}
    }
    if(current.length>1)out.push(current);
    return out;
  }

  // Offset only locally coincident, similarly directed track pieces. Projection
  // keeps the separation visually consistent at every zoom without changing
  // the source geometry stored by the route catalogue.
  function separateOverlappingPaths(routePaths,project,unproject){
    const maxPiece=8,matchRadius=4.8,laneSpacing=5.6,cellSize=10;
    const edges=[],parts=[];
    for(const [routeId,segments] of routePaths){
      for(const segment of segments){
        const projected=segment.map(project),sampled=[];
        if(projected.length){
          sampled.push({x:projected[0].x,y:projected[0].y});
          for(let i=1;i<projected.length;i++){
            const a=projected[i-1],b=projected[i],dx=b.x-a.x,dy=b.y-a.y,distance=Math.hypot(dx,dy);
            if(!Number.isFinite(distance)||distance<0.01)continue;
            const steps=Math.max(1,Math.ceil(distance/maxPiece));
            for(let step=1;step<=steps;step++){
              const ratio=step/steps;
              sampled.push({x:a.x+dx*ratio,y:a.y+dy*ratio});
            }
          }
        }
        const edgeStart=edges.length,edgeCount=Math.max(0,sampled.length-1);
        for(let i=0;i<edgeCount;i++){
          const a=sampled[i],b=sampled[i+1],dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy);
          if(length<0.01)continue;
          edges.push({routeId,dx:dx/length,dy:dy/length,length,mx:(a.x+b.x)/2,my:(a.y+b.y)/2,shiftX:0,shiftY:0});
        }
        parts.push({routeId,points:sampled,original:segment,edgeStart,edgeCount:edges.length-edgeStart});
      }
    }
    if(!edges.length)return new Map([...routePaths].map(([id,segments])=>[id,segments.map(s=>s.map(p=>[p[0],p[1]]))]));

    const parent=edges.map((_,i)=>i),rank=new Uint8Array(edges.length);
    const rootOf=index=>{
      let current=index;
      while(parent[current]!==current){parent[current]=parent[parent[current]];current=parent[current]}
      return current;
    };
    const join=(a,b)=>{
      a=rootOf(a);b=rootOf(b);if(a===b)return;
      if(rank[a]<rank[b])[a,b]=[b,a];
      parent[b]=a;if(rank[a]===rank[b])rank[a]++;
    };
    const buckets=new Map(),radiusSquared=matchRadius*matchRadius;
    for(let i=0;i<edges.length;i++){
      const edge=edges[i],cx=Math.floor(edge.mx/cellSize),cy=Math.floor(edge.my/cellSize);
      for(let x=cx-1;x<=cx+1;x++)for(let y=cy-1;y<=cy+1;y++){
        const nearby=buckets.get(x+':'+y);if(!nearby)continue;
        for(const otherIndex of nearby){
          const other=edges[otherIndex];if(other.routeId===edge.routeId)continue;
          const alignment=Math.abs(edge.dx*other.dx+edge.dy*other.dy);
          if(alignment<0.88)continue;
          const dx=edge.mx-other.mx,dy=edge.my-other.my;
          if(dx*dx+dy*dy<=radiusSquared)join(i,otherIndex);
        }
      }
      const key=cx+':'+cy;if(!buckets.has(key))buckets.set(key,[]);
      buckets.get(key).push(i);
    }

    const groups=new Map();
    for(let i=0;i<edges.length;i++){
      const rootIndex=rootOf(i);
      if(!groups.has(rootIndex))groups.set(rootIndex,[]);
      groups.get(rootIndex).push(i);
    }
    for(const members of groups.values()){
      const routeIds=[...new Set(members.map(i=>edges[i].routeId))].sort();
      if(routeIds.length<2)continue;
      const reference=edges[members[0]];
      for(const index of members){
        const edge=edges[index],direction=edge.dx*reference.dx+edge.dy*reference.dy<0?-1:1;
        const lane=(routeIds.indexOf(edge.routeId)-(routeIds.length-1)/2)*laneSpacing;
        edge.shiftX=(-edge.dy*direction)*lane;
        edge.shiftY=(edge.dx*direction)*lane;
      }
    }

    const adjusted=new Map();
    for(const part of parts){
      const hasShift=edges.slice(part.edgeStart,part.edgeStart+part.edgeCount).some(edge=>Math.abs(edge.shiftX)>0.001||Math.abs(edge.shiftY)>0.001);
      if(!hasShift){
        if(!adjusted.has(part.routeId))adjusted.set(part.routeId,[]);
        adjusted.get(part.routeId).push(part.original.map(point=>[point[0],point[1]]));
        continue;
      }
      const output=part.points.map((point,index)=>{
        let shiftX=0,shiftY=0,count=0;
        if(index>0&&index-1<part.edgeCount){
          const edge=edges[part.edgeStart+index-1];shiftX+=edge.shiftX;shiftY+=edge.shiftY;count++;
        }
        if(index<part.edgeCount){
          const edge=edges[part.edgeStart+index];shiftX+=edge.shiftX;shiftY+=edge.shiftY;count++;
        }
        const result=unproject(point.x+(count?shiftX/count:0),point.y+(count?shiftY/count:0));
        return [result[0],result[1]];
      });
      if(!adjusted.has(part.routeId))adjusted.set(part.routeId,[]);
      adjusted.get(part.routeId).push(output);
    }
    return adjusted;
  }

  if(typeof module!=='undefined'&&module.exports){module.exports={geometry,candidates,separateOverlappingPaths,clipPathToBounds};return;}
  const doc=root.document;if(!doc)return;
  const $=id=>doc.getElementById(id);
  let state=null, map=null, L=null, layer=null, stationLayer=null, initPromise=null, previewPromise=null;
  let activeCountry=null, generation=0, timer=null, limit=36, lastSignature='', lastSelected='', count=0;
  const cache=new Map(),layers=new Map(),routePaths=new Map();
  const status=message=>{if($('route-map-status'))$('route-map-status').textContent=message;};
  function leaflet(){
    if(root.L)return Promise.resolve(root.L);
    return new Promise((resolve,reject)=>{
      const tag=doc.createElement('script');tag.src='https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';tag.crossOrigin='anonymous';
      const timeout=setTimeout(()=>reject(Error('지도 로딩 시간 초과')),9000);
      tag.onload=()=>{clearTimeout(timeout);root.L?resolve(root.L):reject(Error('지도 라이브러리 없음'));};
      tag.onerror=()=>{clearTimeout(timeout);reject(Error('지도 로딩 실패'));};
      doc.head.append(tag);
    });
  }
  async function init(){
    if(map)return true;
    if(!initPromise)initPromise=(async()=>{
      L=await leaflet();map=L.map($('route-picker-map'),{zoomControl:true,minZoom:3,maxZoom:19,preferCanvas:true,worldCopyJump:false});
      map.fitBounds(COUNTRY_VIEWS[state?.countryId]||COUNTRY_VIEWS.jp);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; OpenStreetMap contributors'}).addTo(map);
      layer=L.layerGroup().addTo(map);
      stationLayer=L.layerGroup().addTo(map);
      map.on('moveend',()=>{applyOverlapLayout();renderSelectedStations();});
      return true;
    })().catch(()=>{initPromise=null;status('지도를 불러오지 못했습니다. 오른쪽 목록에서 노선을 선택할 수 있습니다.');return false;});
    return initPromise;
  }
  function previewIndex(){
    if(!previewPromise)previewPromise=fetch(new URL('data/generated/japan-map-preview.json?v='+encodeURIComponent(doc.querySelector('meta[name="application-version"]')?.content||'1'),doc.baseURI)).then(r=>{if(!r.ok)throw Error('preview');return r.json();}).then(j=>j.routes||{}).catch(()=>null);
    return previewPromise;
  }
  function fitCountry(){
    if(!map||!state)return;
    map.invalidateSize({pan:false});map.fitBounds(COUNTRY_VIEWS[state.countryId]||COUNTRY_VIEWS.jp,{padding:[15,15]});
  }
  function fitRoute(id){
    const paths=routePaths.get(id);if(paths?.length&&map){const bounds=L.latLngBounds(paths.flat());if(bounds.isValid())map.fitBounds(bounds,{padding:[28,28],maxZoom:14});}
  }
  function applyOverlapLayout(){
    if(!map||!routePaths.size)return;
    const zoom=map.getZoom(),viewport=map.getBounds().pad(.18);
    const bounds={south:viewport.getSouth(),north:viewport.getNorth(),west:viewport.getWest(),east:viewport.getEast()};
    const visible=new Map();
    for(const [id,segments] of routePaths){
      const clipped=segments.flatMap(segment=>clipPathToBounds(segment,bounds));
      if(clipped.length)visible.set(id,clipped);
    }
    const adjusted=separateOverlappingPaths(visible,point=>map.project(point,zoom),(x,y)=>{
      const point=map.unproject(L.point(x,y),zoom);
      return [point.lat,point.lng];
    });
    for(const [id,line] of layers){
      const segments=adjusted.get(id);
      line.setLatLngs(segments||[]);
    }
  }
  function renderSelectedStations(){
    if(!stationLayer||!map)return;
    stationLayer.clearLayers();
    const route=state?.selected,zoom=map.getZoom();
    if(!route||zoom<9)return;
    const bounds=map.getBounds().pad(.08);
    for(const station of route.stations||[]){
      const point=[station.latitude,station.longitude].map(Number);
      if(station.latitude==null||station.longitude==null||!coord(point)||!bounds.contains(point))continue;
      const marker=L.circleMarker(point,{radius:zoom>=13?5:3,weight:2,color:color(route),fillColor:'#fff',fillOpacity:1}).addTo(stationLayer);
      const label=doc.createElement('span');
      label.textContent=[station.ko,station.ja||station.zh||station.en].filter((v,i,a)=>v&&a.indexOf(v)===i).join(' · ');
      marker.bindTooltip(label,{direction:'top',permanent:zoom>=15});
    }
  }
  function highlight(id){
    for(const [key,l] of layers){
      l.setStyle({weight:key===id?4.8:4.2,opacity:key===id?1:.72});
      if(key===id)l.bringToFront();
    }
  }
  function addRoute(route,segments){
    if(!segments?.length||layers.has(route.id))return;
    const valid=segments.filter(s=>Array.isArray(s)&&s.length>1&&s.every(coord));if(!valid.length)return;
    routePaths.set(route.id,valid);
    const line=L.polyline(valid,{color:color(route),weight:4.2,opacity:.72,smoothFactor:1.1,bubblingMouseEvents:false}).addTo(layer);
    const tip=doc.createElement('span');tip.textContent=name(route);
    line.bindTooltip(tip,{sticky:true});
    line.on('click',async()=>{
      const current=state;if(!current||current.countryId!==activeCountry)return;
      highlight(route.id);status(name(route)+' · 상세 정보 불러오는 중');
      try{const ok=await current.choose(route.id);if(!ok&&state?.countryId===current.countryId)status('이 노선을 선택할 수 없습니다. 목록에서 다른 노선을 선택하세요.');}catch{status('노선 정보를 불러오지 못했습니다.');}
    });
    layers.set(route.id,line);
  }
  async function getSegments(route,context){
    const direct=geometry(route);if(direct.length||!route.lazy)return direct;
    const key=context.countryId+':'+route.id+':'+route.lazySource;
    if(!cache.has(key))cache.set(key,Promise.resolve().then(()=>context.hydrate(route)).then(geometry).catch(()=>[]));
    return cache.get(key);
  }
  function isVisible(){return $('screen-select')?.classList.contains('active')&&$('screen-select').dataset.routeView!=='list';}
  async function render(){
    if(!state||!isVisible())return;
    const g=++generation,context=state;
    if(!await init()||g!==generation||!isVisible())return;
    map.invalidateSize({pan:false});
    const countryChanged=activeCountry!==context.countryId;
    if(countryChanged){activeCountry=context.countryId;limit=36;lastSignature='';lastSelected='';fitCountry();}
    const selected=context.selected||null;
    const preview=context.countryId==='jp'?await previewIndex():null;
    if(g!==generation||!isVisible())return;
    const filtered=context.routes.filter(r=>!context.blocked(r));
    const list=preview?filtered:candidates(filtered,limit,selected);
    const wanted=selected&&!list.some(r=>r.id===selected.id)?[...list,selected]:list;
    const signature=context.countryId+'|'+wanted.map(r=>r.id+':'+(r.lazySource||'')).join('|');
    if(signature!==lastSignature){
      layer.clearLayers();layers.clear();routePaths.clear();count=0;
      status('선로 좌표를 불러오는 중 · '+wanted.length+'개 대상');
      let cursor=0;
      const worker=async()=>{
        while(g===generation&&isVisible()&&cursor<wanted.length){
          const r=wanted[cursor++];let segments=preview?.[r.id];
          // Nationwide Japanese preview stores simplified verified track coordinates.
          // Other catalogues load only a bounded batch of existing route payloads.
          if(!segments&&(!preview||r.id===selected?.id||!r.lazy))segments=await getSegments(r,context);
          if(g!==generation||!isVisible())return;
          addRoute(r,segments);count++;
        }
      };
      await Promise.all(Array.from({length:4},worker));
      if(g!==generation||!isVisible())return;
      applyOverlapLayout();
      lastSignature=signature;
    }
    const more=$('route-map-more');if(more){more.hidden=!!preview||filtered.length<=limit;more.textContent='지도 노선 '+Math.min(36,Math.max(0,filtered.length-limit))+'개 더 보기';}
    const fullGeometry=geometry(selected);
    if(selected?.id&&fullGeometry.length&&layers.has(selected.id)&&selected.id!==lastSelected)routePaths.set(selected.id,fullGeometry);
    highlight(selected?.id);
    if(selected?.id&&selected.id!==lastSelected)fitRoute(selected.id);
    else if(!countryChanged&&!selected&&context.query&&layers.size){const bounds=L.latLngBounds([]);for(const paths of routePaths.values())for(const path of paths)bounds.extend(path);if(bounds.isValid())map.fitBounds(bounds,{padding:[25,25],maxZoom:13});}
    applyOverlapLayout();renderSelectedStations();
    lastSelected=selected?.id||'';
    status(layers.size+'개 노선 선로 표시 / 검색 결과 '+filtered.length+'개'+(layers.size?' · 선로를 클릭하여 선택':' · 표시할 검증 선로 없음')+(preview?' · 축약 선형':''));
  }
  function schedule(){clearTimeout(timer);if(!isVisible())return;timer=setTimeout(()=>{render().catch(()=>{lastSignature='';status('지도 표시 중 오류가 발생했습니다. 노선 목록은 계속 사용할 수 있습니다.');});},120);}
  function setView(view){
    const screen=$('screen-select');if(!screen)return;
    screen.dataset.routeView=view;
    for(const button of screen.querySelectorAll('[data-route-view]'))if(button.tagName==='BUTTON')button.setAttribute('aria-pressed',String(button.dataset.routeView===view));
    if(view==='map'){lastSignature='';schedule();}else{generation++;status('목록 모드');}
  }
  root.TRTMapPicker={update(next){if(!next)return;const changed=state?.countryId!==next.countryId;if(changed){limit=36;lastSignature='';cache.clear();}state=next;schedule();}};
  doc.addEventListener('click',event=>{
    const toggle=event.target.closest('button[data-route-view]');if(toggle){setView(toggle.dataset.routeView);return;}
    if(event.target.closest('#route-map-more')){limit+=36;schedule();}
    if(event.target.closest('#route-map-reset'))fitCountry();
  });
  root.addEventListener('trt:screenchange',e=>{if(e.detail?.name==='rail-map')schedule();else generation++;});
  root.addEventListener('resize',()=>{if(map&&isVisible())map.invalidateSize({pan:false});});
})(typeof window!=='undefined'?window:globalThis);