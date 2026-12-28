import{taiwanNameMarkup,taiwanNameText,getTaiwanDisplayNames}from'./taiwan-display.js';
import{hongKongRouteBlockReason,hongKongTransferAllowed}from'./hong-kong-policy.js';
const KR_CONFIRMED_TRANSFERS=[{"region":"capital","name":"시청","routeIds":["kr-metro-1-main","kr-metro-1-section-2","kr-metro-2"],"source":"https://ms.smc.seoul.kr/attach/record/SEOUL/appendix/a11/A0066691.pdf?time=20260525101106"},{"region":"busan","name":"서면","routeIds":["kr-regional-busan-1","kr-regional-busan-2"],"source":"https://work.humetro.busan.kr/homepage/history/page/subLocation.do?menu_no=1002020202"},{"region":"daegu","name":"반월당","routeIds":["kr-regional-daegu-7","kr-regional-daegu-8"],"source":"https://daegu.grandculture.net/daegu/junggu/toc/GC40000506"}];
// recommit-trigger: free-drive-move-fix-20261007
import{koreanRouteBlockReason}from'./korean-access-policy.js';
import{$,escapeHtml,normalize,debounce,koreanStationDisplayName,koreanRouteDisplayText}from'./utils.js';
import{customTrackGeometry,customTrackLength,CustomRouteMinHeap}from'./custom-shortest-path.js';

const finite=n=>n!==null&&n!==undefined&&n!==''&&Number.isFinite(Number(n));
const coords=s=>finite(s?.latitude)&&finite(s?.longitude)?[Number(s.latitude),Number(s.longitude)]:null;
// JR Keiyo Line Maihama ⇄ Resort Gateway is an officially signposted
// walking transfer despite the stations having different Japanese names.
// Preserve each railway's independent coordinates via coordsByRoute.
// Officially designated transfers may use distinct station names/IDs.
// Names are never rewritten to form a transfer: only the free-drive graph key
// is shared. Geography is an additional safeguard, not transfer evidence.
const JP_NAMED_TRANSFER_GROUPS=[
  {
    "id": "akasaka-nagatacho",
    "names": [
      "赤坂見附",
      "永田町"
    ],
    "center": [
      35.6778,
      139.7389
    ],
    "radiusKm": 0.72,
    "source": "https://www.tokyometro.jp/station/akasaka-mitsuke/index.html",
    "region": "kanto"
  },
  {
    "id": "kokkai-tameike",
    "names": [
      "国会議事堂前",
      "溜池山王"
    ],
    "center": [
      35.674,
      139.743
    ],
    "radiusKm": 0.72,
    "source": "https://www.tokyometro.jp/station/kokkai-gijidomae/index.html",
    "region": "kanto"
  },
  {
    "id": "awajicho-ogawamachi",
    "names": [
      "淡路町",
      "新御茶ノ水",
      "小川町"
    ],
    "center": [
      35.696,
      139.7664
    ],
    "radiusKm": 0.65,
    "source": "https://www.tokyometro.jp/station/shin-ochanomizu/index.html",
    "region": "kanto",
    "type": "outside-gates"
  },
  {
    "id": "hibiya-yurakucho",
    "names": [
      "日比谷",
      "有楽町"
    ],
    "center": [
      35.6756,
      139.7613
    ],
    "radiusKm": 0.72,
    "source": "https://www.tokyometro.jp/ticket/guide/transfertime/index.html",
    "region": "kanto"
  },
  {
    "id": "ueno-okachimachi",
    "names": [
      "上野広小路",
      "仲御徒町",
      "上野御徒町"
    ],
    "center": [
      35.7075,
      139.7743
    ],
    "radiusKm": 0.55,
    "source": "https://www.tokyometro.jp/station/ueno-hirokoji/index.html",
    "region": "kanto"
  },
  {
    "id": "ningyocho-suitengumae",
    "names": [
      "人形町",
      "水天宮前"
    ],
    "center": [
      35.6842,
      139.784
    ],
    "radiusKm": 0.55,
    "source": "https://www.tokyometro.jp/ticket/guide/transfertime/index.html",
    "region": "kanto"
  },
  {
    "id": "tsukiji-shintomicho",
    "names": [
      "築地",
      "新富町"
    ],
    "center": [
      35.6693,
      139.7737
    ],
    "radiusKm": 0.55,
    "source": "https://www.tokyometro.jp/ticket/guide/transfertime/index.html",
    "region": "kanto"
  },
  {
    "id": "toranomon-hills",
    "names": [
      "虎ノ門",
      "虎ノ門ヒルズ"
    ],
    "center": [
      35.6691,
      139.7489
    ],
    "radiusKm": 0.55,
    "source": "https://www.tokyometro.jp/ticket/guide/transfertime/index.html",
    "region": "kanto"
  },
  {
    "id": "ginza-itchome",
    "names": [
      "銀座",
      "銀座一丁目"
    ],
    "center": [
      35.673,
      139.765
    ],
    "radiusKm": 0.75,
    "source": "https://www.tokyometro.jp/ticket/guide/transfertime/index.html",
    "region": "kanto"
  },
  {
    "id": "korakuen-kasuga",
    "names": [
      "後楽園",
      "春日"
    ],
    "center": [
      35.7085,
      139.752
    ],
    "radiusKm": 0.62,
    "source": "https://www.tokyometro.jp/station/line_marunouchi/index.html",
    "region": "kanto"
  },
  {
    "id": "akihabara-iwamotocho",
    "names": [
      "秋葉原",
      "岩本町"
    ],
    "center": [
      35.697,
      139.774
    ],
    "radiusKm": 0.7,
    "source": "https://www.tokyometro.jp/support/guide/operation/pdf/information_20250401.pdf",
    "region": "kanto"
  },
  {
    "id": "shinjuku-shinsen",
    "names": [
      "新宿",
      "新線新宿"
    ],
    "center": [
      35.6898,
      139.701
    ],
    "radiusKm": 0.75,
    "source": "https://www.tokyometro.jp/support/guide/operation/pdf/information_20250401.pdf",
    "region": "kanto"
  },
  {
    "id": "ueno-keisei-ueno",
    "names": [
      "上野",
      "京成上野"
    ],
    "center": [
      35.7116,
      139.7742
    ],
    "radiusKm": 0.5,
    "source": "https://www.tokyometro.jp/station/line_ginza/index.html",
    "region": "kanto"
  },
  {
    "id": "osaka-umeda",
    "names": [
      "大阪",
      "梅田",
      "東梅田",
      "西梅田",
      "大阪梅田"
    ],
    "center": [
      34.7021,
      135.4976
    ],
    "radiusKm": 0.9,
    "source": "https://subway.osakametro.co.jp/station_guide/M/m16/map.php",
    "region": "kansai",
    "type": "passage"
  },
  {
    "id": "osaka-namba",
    "names": [
      "なんば",
      "大阪難波",
      "難波",
      "JR難波"
    ],
    "center": [
      34.6659,
      135.4998
    ],
    "radiusKm": 0.85,
    "source": "https://subway.osakametro.co.jp/station_guide/M/m20/",
    "region": "kansai"
  },
  {
    "id": "sapporo-jr-subway",
    "region": "hokkaido",
    "names": [
      "札幌",
      "さっぽろ"
    ],
    "center": [
      43.0672,
      141.3523
    ],
    "radiusKm": 0.6,
    "source": "https://www.city.sapporo.jp/st/passageway.html"
  },
  {
    "id": "sapporo-odori-tram",
    "region": "hokkaido",
    "names": [
      "大通",
      "西４丁目"
    ],
    "center": [
      43.0594,
      141.3525
    ],
    "radiusKm": 0.45,
    "source": "https://www.city.sapporo.jp/st/josyaken/ryokin/ryoukin.html"
  },
  {
    "id": "sendai-subway-jr",
    "region": "tohoku",
    "names": [
      "仙台",
      "あおば通"
    ],
    "center": [
      38.2603,
      140.881
    ],
    "radiusKm": 0.6,
    "disabledNamedJoin": true,
    "source": "https://www.city.sendai.jp/kokyo/kurashi/machi/kotsu/annai/noritsugi.html"
  },
  {
    "id": "nagoya-jr-meitetsu-kintetsu",
    "region": "chubu",
    "names": [
      "名古屋",
      "名鉄名古屋",
      "近鉄名古屋"
    ],
    "center": [
      35.1698,
      136.8837
    ],
    "radiusKm": 0.65,
    "source": "https://www.meitetsu.co.jp/train/station_info/line01/station/1201.html",
    "type": "passage"
  },
  {
    "id": "toyama-jr-dentetsu",
    "region": "chubu",
    "names": [
      "富山",
      "電鉄富山",
      "富山駅"
    ],
    "center": [
      36.7007,
      137.214
    ],
    "radiusKm": 0.65,
    "source": "https://www.chitetsu.co.jp/?page_id=18873"
  },
  {
    "id": "kyoto-shijo-karasuma",
    "region": "kansai",
    "names": [
      "四条",
      "烏丸"
    ],
    "center": [
      35.003,
      135.75965
    ],
    "radiusKm": 0.45,
    "source": "https://www.hankyu.co.jp/en/station/transit/kyoto.html"
  },
  {
    "id": "osaka-minamikata",
    "region": "kansai",
    "names": [
      "南方",
      "西中島南方"
    ],
    "center": [
      34.7265,
      135.4991
    ],
    "radiusKm": 0.42,
    "source": "https://www.hankyu.co.jp/en/station/transit/index.html"
  },
  {
    "id": "kobe-sannomiya",
    "region": "kansai",
    "names": [
      "三ノ宮",
      "三宮",
      "神戸三宮",
      "三宮・花時計前"
    ],
    "center": [
      34.693,
      135.194
    ],
    "radiusKm": 0.65,
    "source": "https://www.hankyu.co.jp/en/station/transit/kobe.html"
  },
  {
    "id": "hiroshima-jr-tram",
    "region": "chugoku",
    "names": [
      "広島",
      "広島駅"
    ],
    "center": [
      34.3967,
      132.475
    ],
    "radiusKm": 0.5,
    "source": "https://www.hiroden.co.jp/train/route-guide/stop-guide/m01.html"
  },
  {
    "id": "takamatsu-jr-kotoden",
    "region": "shikoku",
    "names": [
      "高松",
      "高松築港"
    ],
    "center": [
      34.351,
      134.0478
    ],
    "radiusKm": 0.55,
    "source": "https://www.kotoden.co.jp/publichtm/bus/rosen/aeon/index.html"
  },
  {
    "id": "fukuoka-tenjin-walk",
    "region": "kyushu",
    "names": [
      "天神",
      "天神南",
      "西鉄福岡（天神）"
    ],
    "center": [
      33.5898,
      130.4001
    ],
    "radiusKm": 0.7,
    "kind": "walking",
    "fareIntegrated": false,
    "source": "https://subway.city.fukuoka.lg.jp/utility/qa.php"
  },
  {
    "id": "kumamoto-jr-city-tram",
    "region": "kyushu",
    "names": [
      "熊本",
      "熊本駅前"
    ],
    "center": [
      32.7906,
      130.6908
    ],
    "radiusKm": 0.45,
    "source": "https://www.kumamotodentetsu.co.jp/train/station/01.html"
  },
  {
    "id": "kamikumamoto-jr-tram",
    "region": "kyushu",
    "names": [
      "上熊本",
      "上熊本駅前"
    ],
    "center": [
      32.818,
      130.6994
    ],
    "radiusKm": 0.42,
    "source": "https://www.kumamotodentetsu.co.jp/train/station/01.html"
  },
  {
    "id": "nagasaki-jr-tram",
    "region": "kyushu",
    "names": [
      "長崎",
      "長崎駅前"
    ],
    "center": [
      32.7524,
      129.8718
    ],
    "radiusKm": 0.46,
    "source": "https://www.naga-den.com/"
  },
  {
    "id": "kanazawa-hokutetsu",
    "region": "chubu",
    "names": [
      "金沢",
      "北鉄金沢"
    ],
    "center": [
      36.57845,
      136.64885
    ],
    "radiusKm": 0.5,
    "source": "https://www.hokutetsu.co.jp/railway/asanogawasen"
  },
  {
    "id": "hakodate-jr-tram",
    "region": "hokkaido",
    "names": [
      "函館",
      "函館駅前"
    ],
    "center": [
      41.7732,
      140.7273
    ],
    "radiusKm": 0.48,
    "source": "https://www.city.hakodate.hokkaido.jp/docs/2014012100939/"
  },
  {
    "id": "okayama-jr-tram",
    "region": "chugoku",
    "names": [
      "岡山",
      "岡山駅前"
    ],
    "center": [
      34.6655,
      133.9187
    ],
    "radiusKm": 0.38,
    "source": "https://okayama-kido.co.jp/tram/tram-status-info/post-2575/"
  },
  {
    "id": "himeji-jr-sanyo",
    "region": "kansai",
    "names": [
      "姫路",
      "山陽姫路"
    ],
    "center": [
      34.8279,
      134.6888
    ],
    "radiusKm": 0.52,
    "source": "https://www.sanyo-railway.co.jp/railway/station/himeji.html"
  },
  {
    "id": "mizonokuchi-musashimizonokuchi",
    "names": [
      "武蔵溝ノ口",
      "溝の口"
    ],
    "center": [
      35.599605,
      139.610505
    ],
    "radiusKm": 0.12,
    "source": "https://www.tokyu.co.jp/area/mizonokuchi/station/",
    "region": "kanto"
  },
  {
    "id": "keisei-yawata-motoyawata",
    "names": [
      "京成八幡",
      "本八幡"
    ],
    "center": [
      35.724085,
      139.927645
    ],
    "radiusKm": 0.12,
    "source": "https://www.keisei.co.jp/keisei/kouhou/news/130516_01.pdf",
    "region": "kanto",
    "kind": "walking"
  },
  {
    "id": "makuharihongo-keisei-makuharihongo",
    "names": [
      "幕張本郷",
      "京成幕張本郷"
    ],
    "center": [
      35.672635,
      140.042205
    ],
    "radiusKm": 0.12,
    "source": "https://www.keisei.co.jp/keisei/tetudou/accessj/keisei-makuharihongo.php",
    "region": "kanto"
  },
  {
    "id": "shinyahashira-yabashira",
    "names": [
      "新八柱",
      "八柱"
    ],
    "center": [
      35.791565,
      139.93794
    ],
    "radiusKm": 0.15,
    "source": "https://www.keisei.co.jp/keisei/tetudou/accessj/yabashira.php",
    "region": "kanto",
    "kind": "walking"
  },
  {
    "id": "ushida-keiseisekiya",
    "names": [
      "牛田",
      "京成関屋"
    ],
    "center": [
      35.744305,
      139.812215
    ],
    "radiusKm": 0.12,
    "source": "https://www.keisei.co.jp/keisei/tetudou/accessj/keisei-sekiya.php",
    "region": "kanto"
  },
  {
    "id": "katsutadai-toyokatsutadai",
    "names": [
      "勝田台",
      "東葉勝田台"
    ],
    "center": [
      35.71554,
      140.126525
    ],
    "radiusKm": 0.12,
    "source": "https://www.keisei.co.jp/keisei/tetudou/accessj/katsutadai.php",
    "region": "kanto"
  },
  {
    "id": "machiya-machiyaekimae",
    "names": [
      "町屋",
      "町屋駅前"
    ],
    "center": [
      35.742555,
      139.78044
    ],
    "radiusKm": 0.15,
    "source": "https://www.tokyometro.jp/station/machiya/index.html",
    "region": "kanto",
    "kind": "walking"
  },
  {
    "id": "zoshigaya-kishibojinmae",
    "names": [
      "雑司が谷",
      "鬼子母神前"
    ],
    "center": [
      35.721075,
      139.715435
    ],
    "radiusKm": 0.12,
    "source": "https://www.tokyometro.jp/station/zoshigaya/index.html",
    "region": "kanto",
    "kind": "walking"
  },
  {
    "id": "maibara",
    "names": [
      "米原"
    ],
    "stationIds": [
      "station-005075",
      "station-1141501"
    ],
    "center": [
      35.31519,
      136.28963
    ],
    "radiusKm": 0.55,
    "region": "kansai",
    "source": "https://jr-central.co.jp/000044880.pdf#page=16",
    "type": "station"
  },
  {
    "id": "sendai-kagoshima",
    "names": [
      "川内"
    ],
    "stationIds": [
      "station-1190401",
      "station-009984"
    ],
    "center": [
      31.81451,
      130.31193
    ],
    "radiusKm": 0.55,
    "region": "kyushu",
    "source": "https://www.jrkyushu.co.jp/railway/station/1191646_1601.html",
    "type": "station"
  },
  {
    "id": "hamanomachi",
    "names": [
      "浜町アーケード"
    ],
    "stationIds": [
      "station-9991511",
      "station-9991613"
    ],
    "center": [
      32.74487,
      129.8769
    ],
    "radiusKm": 0.55,
    "region": "kyushu",
    "source": "https://www.naga-den.com/relays/download/9/1789/140//?file=%2Ffiles%2Flibs%2F5984%2F%2F202503311606211340.pdf",
    "type": "station"
  },
  {
    "id": "sendai-jr-subway",
    "names": [
      "仙台"
    ],
    "stationIds": [
      "station-1123143",
      "station-1122201"
    ],
    "center": [
      38.25955,
      140.8825
    ],
    "radiusKm": 0.55,
    "region": "tohoku",
    "source": "https://www.kotsu.city.sendai.jp/wp-content/uploads/2026/08/T07_sendaieki_26.pdf",
    "type": "station"
  },
  {
    "id": "ikebukuro-metro",
    "names": [
      "池袋"
    ],
    "stationIds": [
      "station-003379",
      "station-003390"
    ],
    "center": [
      35.73152,
      139.71167
    ],
    "radiusKm": 0.55,
    "region": "kanto",
    "source": "https://www.tokyometro.jp/station/ikebukuro/index.html",
    "type": "station"
  },
  {
    "id": "otemachi-tokyo-walk",
    "names": [
      "大手町",
      "東京"
    ],
    "stationIds": [
      "station-003719",
      "station-1130101"
    ],
    "center": [
      35.683,
      139.766
    ],
    "radiusKm": 0.85,
    "region": "kanto",
    "type": "walk",
    "source": "https://www.tokyometro.jp/station/otemachi/index.html"
  },
  {
    "id": "utsunomiya-east-lightline",
    "names": [
      "宇都宮",
      "宇都宮駅東口"
    ],
    "stationIds": [
      "station-1131923",
      "station-n02-25-010161"
    ],
    "center": [
      36.55992,
      139.89878
    ],
    "radiusKm": 0.2,
    "region": "kanto",
    "type": "walk",
    "source": "https://media.jreast.co.jp/articles/412"
  }
];
export function japaneseNamedTransferNamesForRoute(route){
  if(route?.countryId!=='jp')return [];
  const all=new Set;
  for(const group of JP_NAMED_TRANSFER_GROUPS){
    if(!(route.stations||[]).some(stop=>{
      const point=coords(stop);
      return group.names.includes(stop.ja)&&point&&jpTransferDistanceKm(point,group.center)<=group.radiusKm;
    }))continue;
    for(const name of group.names)all.add(name);
  }
  return [...all];
}
const jpTransferDistanceKm=(a,b)=>Math.hypot((a[0]-b[0])*111.195,
  (a[1]-b[1])*111.195*Math.cos(b[0]*Math.PI/180));
function assignJapanNamedTransfers(routes){
  const present=(routes||[]).filter(route=>route.countryId==='jp');
  for(const route of present)for(const stop of route.stations||[])delete stop.jpNamedTransferKey;
  for(const spec of JP_NAMED_TRANSFER_GROUPS){
    // Some interchanges (JR Sendai ↔ Aoba-dori) also contain successive
    // stations on the same railway: never merge those into one game stop.
    if(spec.disabledNamedJoin||spec.type==='walk')continue;
    const accepted=[];
    for(const route of present)for(const stop of route.stations||[]){
      const point=coords(stop);
      if(spec.names.includes(stop.ja)&&(!spec.stationIds||spec.stationIds.includes(stop.stationMasterId||stop.id))&&point&&jpTransferDistanceKm(point,spec.center)<=spec.radiusKm)
        accepted.push({route,stop});
    }
    // A genuine transfer must connect different route IDs and names.
    if(new Set(accepted.map(x=>x.route.id)).size<2||
       (!spec.stationIds&&new Set(accepted.map(x=>x.stop.ja)).size<2))continue;
    // Duplicate master IDs can occur at different physical stops on one
    // service. Exclude that *route* from this group, not the entire interchange.
    const byRoute=new Map;
    for(const item of accepted)byRoute.set(item.route.id,(byRoute.get(item.route.id)||0)+1);
    const unambiguous=accepted.filter(item=>byRoute.get(item.route.id)===1);
    if(new Set(unambiguous.map(x=>x.route.id)).size<2||
       (!spec.stationIds&&new Set(unambiguous.map(x=>x.stop.ja)).size<2))continue;
    for(const {stop} of unambiguous)stop.jpNamedTransferKey='jp-named-transfer:'+spec.id;
  }
}

// A pedestrian connection must not collapse two consecutive stops of the
// same railway. Store a transfer destination separately from train edges.
function linkJapanWalks(graph){
  for(const group of JP_NAMED_TRANSFER_GROUPS.filter(g=>g.type==='walk')){
    const nodes=new Map();
    for(const node of graph.values())for(const {station,route} of node.stationsByRoute.values()){
      if(route.countryId!=='jp')continue;
      const id=station.stationMasterId||station.id,point=coords(station);
      if(group.stationIds.includes(id)&&group.names.includes(station.ja)&&point&&
        jpTransferDistanceKm(point,group.center)<=group.radiusKm)nodes.set(id,node);
    }
    for(const from of nodes.values())for(const to of nodes.values()){
      if(from===to)continue;
      for(const id of to.routeIds){
        if(from.routeIds.has(id))continue;
        (from.walks??=new Map()).set(id,{key:to.key,station:to.stationsByRoute.get(id).station,source:group.source});
      }
    }
  }
}

function assignJapanInterchangeComponents(routes){
  const records=[];
  for(const route of routes||[])if(route.countryId==='jp')
    for(const stop of route.stations||[]){
      delete stop.jpUnifiedTransferKey;
      records.push({routeId:route.id,stop,point:coords(stop)});
    }
  const parent=records.map((_,i)=>i),members=records.map((_,i)=>[i]);
  const root=i=>{while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i]}return i};
  const union=(a,b)=>{
    a=root(a);b=root(b);if(a===b)return;
    const ra=new Set(members[a].map(i=>records[i].routeId));
    if(members[b].some(i=>ra.has(records[i].routeId)))return;
    // A transitive union must not smuggle a distant third platform into the
    // interchange. Validate every candidate pair, not only component seeds.
    for(const ai of members[a])for(const bi of members[b]){
      const pointA=records[ai].point,pointB=records[bi].point;
      if(pointA&&pointB&&jpTransferDistanceKm(pointA,pointB)>1.35)return;
    }
    parent[b]=a;members[a].push(...members[b]);members[b]=[];
  };
  const evidence=new Map;
  records.forEach((r,i)=>{
    for(const key of [r.stop.jpNamedTransferKey,r.stop.jpSharedStationKey,
      r.stop.jpTransferKey]){
      if(!key)continue;
      if(!evidence.has(key))evidence.set(key,[]);
      evidence.get(key).push(i);
    }
  });
  for(const ids of evidence.values()){
    for(let i=0;i<ids.length;i++)for(let j=i+1;j<ids.length;j++)
      if(records[ids[i]].routeId!==records[ids[j]].routeId)
        union(ids[i],ids[j]);
  }
  for(let i=0;i<records.length;i++){
    if(parent[i]!==i||members[i].length<2)continue;
    const keys=members[i].flatMap(j=>[records[j].stop.jpNamedTransferKey,
      records[j].stop.jpSharedStationKey])
      .filter(Boolean);
    const chosen=keys.filter(k=>k.startsWith('jp-named-transfer:')).sort()[0]
      ||keys.filter(k=>k.startsWith('jp-station:')).sort()[0]
      ||keys.sort()[0];
    if(!chosen)continue;
    for(const j of members[i])records[j].stop.jpUnifiedTransferKey=chosen;
  }
}

const JP_MAIHAMA_RESORT_TRANSFER='jp-transfer:maihama-resort-gateway';
const jpDisneyTransferKey=(station,route)=>{
  const allowed=route?.id==='line-11326'&&station?.ja==='舞浜'||
                route?.id==='jp-disney-resort-line'&&station?.ja==='リゾートゲートウェイ・ステーション';
  if(!allowed)return null;
  const lat=Number(station.latitude),lon=Number(station.longitude);
  return Number.isFinite(lat)&&Number.isFinite(lon)&&
    Math.abs(lat-35.63524)<0.006&&Math.abs(lon-139.88510)<0.006?
    JP_MAIHAMA_RESORT_TRANSFER:null;
};
// The published circular line contains a distinct *visit* for the arrival,
 // but both visits are the same physical stop. Other repeats mid-loop (e.g.
 // Minamihoribata) MUST retain separate visit keys to preserve step order.
const japaneseLoopClosure=route=>{
  const stops=route?.stations||[],first=stops[0],last=stops.at(-1);
  return route?.countryId==='jp'&&route.loop===true&&stops.length>2&&first&&last
    &&String(first.stationMasterId||first.id)===String(last.stationMasterId||last.id)
    &&first.ja===last.ja&&coords(first)&&coords(last)
    &&jpTransferDistanceKm(coords(first),coords(last))<=0.15;
};
const freeDriveStationKey=s=>{
  if(s?.countryId==='uk'||s?.countryId==='fr')return String(s.physicalStationId||s.stationMasterId||s.id);
  if(s?.countryId==='th')return String(s.thTransferKey||s.station_id||s.stationMasterId||s.id);
  if(s?.countryId==='hk')return String(s.hkTransferKey||s.stationMasterId||s.sourceStationId||s.id);
  if(s?.operator_id?.startsWith('tw-'))return s.twTransferKey||s.station_id||s.id;

  if(s?.jpLoopClosureKey)return s.jpLoopClosureKey;
  if(s?.jpUnifiedTransferKey)return s.jpUnifiedTransferKey;
  if(s?.jpTransferKey)return s.jpTransferKey;
  if(s?.jpNamedTransferKey)return s.jpNamedTransferKey;
  if(s?.jpSharedStationKey)return s.jpSharedStationKey;
  // An unverified stop is unique to its route. Never merge different
  // operators just because their Japanese names share a 200 m grid cell.
  if(s?.jpIsolatedStopKey)return s.jpIsolatedStopKey;
  if(s?.krTransferKey)return s.krTransferKey;
  if(s?.krNoAutoTransfer)return String(s.id);
  const c=coords(s),ja=normalize(s?.ja||s?.names?.ja||s?.ko||'');
  // Transfer stations are often represented by different operator-specific IDs.
  // Prefer a name + ~200m coordinate cell so the same physical station merges across companies.
  if(c&&ja){
    const lat=Math.round(c[0]*500)/500,lon=Math.round(c[1]*500)/500;
    return `place:${ja}:${lat.toFixed(3)}:${lon.toFixed(3)}`;
  }
  return String(s?.stationMasterId||s?.sourceStationId||s?.id||ja);
};
const routeName=r=>koreanRouteDisplayText(r?.line?.ko||r?.line?.ja||r?.line?.en||r?.id||'노선',r);
const stationName=(s,r)=>koreanStationDisplayName(s?.ko||s?.ja||s?.romaji||s?.id||'역',r?.countryId,r);
const routeColor=r=>r?.lineColor||r?.color||'#73837b';
export function planFreeDriveJourney(graph,origin,destination,{objective='distance'}={}){
  if(!graph.has(origin?.key)||!graph.has(destination)||origin.key===destination)return null;
  const better=(a,b)=>!b||(objective==='transfers'&&a.transfers!==b.transfers?a.transfers<b.transfers:a.cost!==b.cost?a.cost<b.cost:a.transfers!==b.transfers?a.transfers<b.transfers:a.hops<b.hops);
  const id=s=>JSON.stringify([s.key,s.routeId,s.index]);
  const first={...origin,cost:0,transfers:0,hops:0,approximate:0,previous:null,edge:null};
  const queue=new CustomRouteMinHeap(better),best=new Map([[id(first),first]]);
  queue.push(first);
  while(queue.length){
    const state=queue.pop();
    if(best.get(id(state))!==state)continue;
    if(state.key===destination){
      const edges=[];for(let n=state;n.edge;n=n.previous)edges.unshift(n.edge);
      return{edges,distanceMeters:state.cost,transferCount:state.transfers,approximateEdges:state.approximate};
    }
    const node=graph.get(state.key),fromRoute=node?.stationsByRoute?.get(state.routeId)?.route;
    for(const edge of node?.edges||[]){
      const switching=state.routeId!==edge.routeId;
      const currentRoute=fromRoute||node.edges.find(item=>item.routeId===state.routeId)?.route;
      if(switching&&!hongKongTransferAllowed(currentRoute,edge.route,state.key))continue;
      const from=state.routeId===edge.routeId?state.index:node.stationsByRoute?.get(edge.routeId)?.index;
      if(!Number.isInteger(from))continue;
      const difference=Math.abs(edge.index-from),last=edge.route.stations.length-1;
      if(difference!==1&&!(edge.route.loop&&difference===last))continue;
      if(['uk','fr'].includes(edge.route.countryId)&&edge.index!==from+edge.direction)continue;
      const length=customTrackLength(edge.route,from,edge.index);
      if(!length)continue;
      const next={key:edge.to,routeId:edge.routeId,index:edge.index,cost:state.cost+Math.max(1,length.metres),transfers:state.transfers+Number(switching),hops:state.hops+1,approximate:state.approximate+Number(length.approximate),
        previous:state,edge:{...edge,fromKey:state.key,fromIndex:from,transfer:switching}};
      if(better(next,best.get(id(next)))){best.set(id(next),next);queue.push(next);}
    }
  }
  return null;
}
const routeSegments=route=>{
  if(route?.countryId==='tw')return route.geometryReady?[route.loop&&route.loopClosingGeometry?[...route.geometry,...route.loopClosingGeometry.slice(1)]:route.geometry]:[];
  if(route?.countryId==='kr'||route?.countryId==='hk'){
    if(route.geometryReady!==true)return[];
    return(route.directedSegments||[]).filter(segment=>segment.geometryStatus==='ready').map(segment=>segment.geometry)
  }
  // A line's surveyed polyline belongs to that line, not to a single merged interchange point.
  if(route?.geometryReady===true&&Array.isArray(route.geometry)&&route.geometry.length>1)return[route.geometry];
  return[(route.stations||[]).map(coords).filter(Boolean)]
};

function boundsOfRoutes(routes){
  let minLat=90,maxLat=-90,minLon=180,maxLon=-180,count=0;
  for(const route of routes||[])for(const station of route.stations||[]){
    const c=coords(station);if(!c)continue;
    minLat=Math.min(minLat,c[0]);maxLat=Math.max(maxLat,c[0]);minLon=Math.min(minLon,c[1]);maxLon=Math.max(maxLon,c[1]);count++;
  }
  return count?{minLat,maxLat,minLon,maxLon}:null;
}
function project(c,b,w,h,pad=24){
  const lonSpan=Math.max(.01,b.maxLon-b.minLon),latSpan=Math.max(.01,b.maxLat-b.minLat);
  const scale=Math.min((w-pad*2)/lonSpan,(h-pad*2)/latSpan);
  const usedW=lonSpan*scale,usedH=latSpan*scale;
  return[(w-usedW)/2+(c[1]-b.minLon)*scale,(h-usedH)/2+(b.maxLat-c[0])*scale];
}
export function drawNetworkCanvas(canvas,routes,{bounds=null,alpha=.28,transferNodes=null,currentKey=null,currentRouteId=null,journey=null,showStations=false}={}){
  if(!canvas)return;
  const rect=canvas.getBoundingClientRect(),dpr=Math.min(2,window.devicePixelRatio||1),w=Math.max(1,rect.width),h=Math.max(1,rect.height);
  canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
  const ctx=canvas.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
  const b=bounds||boundsOfRoutes(routes);if(!b)return;
  ctx.lineCap='round';ctx.lineJoin='round';
  for(const route of routes||[]){
    const segments=routeSegments(route);if(!segments.some(pts=>pts.length>=2))continue;
    ctx.beginPath();
    for(const pts of segments){if(pts.length<2)continue;pts.forEach((c,i)=>{const p=project(c,b,w,h,20);i?ctx.lineTo(...p):ctx.moveTo(...p)})}
    ctx.strokeStyle=routeColor(route);
    ctx.globalAlpha=route.id===currentRouteId?Math.min(1,alpha*3.3):alpha;
    ctx.lineWidth=route.id===currentRouteId?3.5:1.15;
    ctx.stroke();
  }
  if(journey?.edges?.length){
    ctx.globalAlpha=1;ctx.lineWidth=4;
    for(const edge of journey.edges){
      const segment=customTrackGeometry(edge.route,edge.fromIndex,edge.index);
      const from=edge.route.stations[edge.fromIndex],to=edge.route.stations[edge.index];
      const direct=Array.isArray(segment)&&segment.length>1;
      const via=direct?segment:[coords(from),coords(to)].filter(Boolean);
      if(via.length<2)continue;
      ctx.beginPath();ctx.setLineDash(direct?[]:[5,5]);via.forEach((point,i)=>{const p=project(point,b,w,h,20);i?ctx.lineTo(...p):ctx.moveTo(...p)});
      ctx.strokeStyle=routeColor(edge.route);ctx.stroke();
    }
    ctx.setLineDash([]);
  }
  if(showStations){
    ctx.globalAlpha=.75;
    for(const route of routes)for(const station of route.stations||[]){
      const coordinate=coords(station);
      if(!coordinate||coordinate[0]<b.minLat||coordinate[0]>b.maxLat||coordinate[1]<b.minLon||coordinate[1]>b.maxLon)continue;
      const p=project(coordinate,b,w,h,20);ctx.fillStyle=routeColor(route);ctx.beginPath();ctx.arc(p[0],p[1],2.5,0,Math.PI*2);ctx.fill();
    }
  }
  if(transferNodes){
    for(const node of transferNodes.values()){
      if((node.routeIds?.size||0)<2)continue;
      // Interchanges group navigation only; plot each line's own station coordinate.
      for(const c of node.coordsByRoute?.values()||[]){
        if(!c)continue;
        const p=project(c,b,w,h,20);
        ctx.globalAlpha=.72;ctx.fillStyle='#f7fbf8';ctx.beginPath();ctx.arc(p[0],p[1],3.2,0,Math.PI*2);ctx.fill();
        ctx.strokeStyle='#17342b';ctx.lineWidth=1.2;ctx.stroke();
      }
    }
  }
  if(currentKey&&transferNodes?.has(currentKey)){
    const node=transferNodes.get(currentKey),c=node.coordsByRoute?.get(currentRouteId),p=c&&project(c,b,w,h,20);
    if(p){ctx.globalAlpha=1;ctx.fillStyle='#69efb7';ctx.beginPath();ctx.arc(p[0],p[1],7,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#07120e';ctx.lineWidth=3;ctx.stroke()}
  }
  ctx.globalAlpha=1;
}

export class FreeDrive{
  constructor({onExit,onChange,onLaunch}={}){this.routes=[];this.graph=new Map;this.currentKey=null;this.currentRouteId=null;this.history=[];this.startRoute=null;this.travelDirection=1;this.onExit=onExit;this.onChange=onChange;this.onLaunch=onLaunch;this.canvas=$('#free-drive-canvas');this.viewMode='local';this.bind()}
  bind(){
    const handleEdge=e=>{const b=e.target.closest('[data-free-edge]');if(b)this.move(decodeURIComponent(b.dataset.freeEdge))};$('#free-drive-options')?.addEventListener('click',handleEdge);
    $('#free-drive-start-station')?.addEventListener('change',e=>this.restartAt(+e.target.value));
    $('#free-drive-reset')?.addEventListener('click',()=>this.restartAt(+($('#free-drive-start-station')?.value||0)));$('#free-drive-map-toggle')?.addEventListener('click',()=>{this.viewMode=this.viewMode==='local'?'all':'local';this.renderMap();this.updateMapToggle()});
    $('#free-drive-exit')?.addEventListener('click',()=>this.onExit?.());
    for(const role of ['origin','destination','game']){
      $(`#planner-${role}-query`)?.addEventListener('input',debounce(()=>{this.searchPlannerStations(role);if(role!=='game')this.updatePlanner();},120));
      if(role!=='game')$(`#planner-${role}-station`)?.addEventListener('change',()=>this.updatePlanner());
    }
    $('#planner-objective')?.addEventListener('change',()=>this.updatePlanner());
    $('#planner-launch')?.addEventListener('click',()=>this.launchPlanner());
    $('#planner-game-apply')?.addEventListener('click',()=>{
      const destination=this.plannerChoice('game');if(!destination)return;
      this.destinationKey=destination.key;this.renderGameGuidance(this.snapshot());
    });
    this.canvas?.addEventListener('click',event=>this.pickPlannerStation(event));
    addEventListener('resize',()=>this.renderMap());
  }
  plannerStationChoices(query){
    const wanted=normalize(query||'');
    if(!this.plannerIndex){
      this.plannerIndex=[];const routeNames=new Map(this.routes.map(route=>[route.id,routeName(route)]));
      for(const [key,node] of this.graph)for(const [routeId,{station,index,route}] of node.stationsByRoute){
        const label=[stationName(station,route),station.ja||station.zh||station.en||'',routeNames.get(routeId)].filter(Boolean).join(' · ');
        this.plannerIndex.push({key,routeId,index,route,station,label,search:normalize(label)});
      }
    }
    return wanted?this.plannerIndex.filter(choice=>choice.search.includes(wanted)):this.plannerIndex;
  }
  searchPlannerStations(role,chosen=null){
    const input=$(`#planner-${role}-query`),select=$(`#planner-${role}-station`);
    if(!input||!select)return;
    const choices=this.plannerStationChoices(input.value).slice(0,80);
    if(chosen&&!choices.some(choice=>choice.key===chosen.key&&choice.routeId===chosen.routeId))choices.unshift(chosen);
    select.innerHTML='<option value="">역을 선택하세요</option>'+choices.map(choice=>`<option value="${escapeHtml(JSON.stringify([choice.key,choice.routeId,choice.index]))}">${escapeHtml(choice.label)}</option>`).join('');
    if(chosen)select.value=JSON.stringify([chosen.key,chosen.routeId,chosen.index]);
  }
  plannerChoice(role){
    try{const [key,routeId,index]=JSON.parse($(`#planner-${role}-station`).value);return{key,routeId,index,route:this.routes.find(r=>r.id===routeId)}}catch{return null}
  }
  openPlanner(){
    this.viewMode='all';this.updateMapToggle();
    const origin=this.plannerStationChoices('').find(choice=>choice.key===this.currentKey&&choice.routeId===this.currentRouteId);
    if(origin)$('#planner-origin-query').value=stationName(origin.station,origin.route);
    $('#planner-destination-query').value='';
    this.searchPlannerStations('origin',origin);this.searchPlannerStations('destination');
    this.updatePlanner();
  }
  updatePlanner(){
    const origin=this.plannerChoice('origin'),destination=this.plannerChoice('destination'),objective=$('#planner-objective')?.value||'distance';
    const output=$('#planner-result'),launch=$('#planner-launch');
    if(!output||!launch)return;
    const journey=origin&&destination?planFreeDriveJourney(this.graph,origin,destination.key,{objective}):null;
    this.previewJourney=journey;
    launch.disabled=!journey;
    if(!journey){
      output.textContent=origin&&destination?'현재 불러온 검증 연결망에서 이동 가능한 경로를 찾지 못했습니다.':'출발역과 도착역을 선택하세요.';
    }else{
      const alternative=planFreeDriveJourney(this.graph,origin,destination.key,{objective:objective==='distance'?'transfers':'distance'});
      const distinct=alternative&&JSON.stringify(alternative.edges.map(e=>[e.to,e.routeId]))!==JSON.stringify(journey.edges.map(e=>[e.to,e.routeId]));
      const summary=plan=>`${(plan.distanceMeters/1000).toFixed(1)} km · ${plan.transferCount}회 환승 · ${plan.edges.length}개 이동${plan.approximateEdges?' · 일부 거리 추정':''}`;
      output.innerHTML=`<h3>${escapeHtml(summary(journey))}</h3><ol class="stop-pattern-list">${journey.edges.map((edge,i)=>`<li data-stop-kind="${edge.transfer?'terminal':'stop'}"><span>${escapeHtml(stationName(edge.station,edge.route))}</span><small>${escapeHtml(routeName(edge.route))}${edge.transfer?' · 환승':''}</small></li>`).join('')}</ol>${distinct?`<p>대체 경로 · ${escapeHtml(summary(alternative))}</p>`:''}`;
    }
    this.renderMap();
  }
  launchPlanner(){
    const origin=this.plannerChoice('origin'),destination=this.plannerChoice('destination');
    if(!origin?.route||!destination||!this.previewJourney)return;
    this.destinationKey=destination.key;this.journeyObjective=$('#planner-objective')?.value||'distance';
    if(this.start(origin.route,origin.index))this.onLaunch?.(this.snapshot());
  }
  pickPlannerStation(event){
    if(!$('#screen-free-drive')?.classList.contains('active')||!this.lastMapBounds)return;
    const rect=this.canvas.getBoundingClientRect(),x=event.clientX-rect.left,y=event.clientY-rect.top;
    let picked=null,distance=18;
    for(const choice of this.plannerStationChoices('')){
      const coordinate=coords(choice.station);if(!coordinate)continue;
      const p=project(coordinate,this.lastMapBounds,rect.width,rect.height,20),d=Math.hypot(p[0]-x,p[1]-y);
      if(d<distance){picked=choice;distance=d;}
    }
    if(!picked)return;
    const role=$('#planner-map-target').value;
    $(`#planner-${role}-query`).value=stationName(picked.station,picked.route);
    this.searchPlannerStations(role,picked);this.updatePlanner();
  }
  guidance(state){
    if(!this.destinationKey||!state)return null;
    if(state.node.key===this.destinationKey)return{arrived:true};
    const plan=planFreeDriveJourney(this.graph,{key:state.node.key,routeId:state.routeId,index:state.stationIndex},this.destinationKey,{objective:this.journeyObjective});
    return plan?{plan,next:plan.edges[0]}:null;
  }
  renderGameGuidance(state){
    const panel=$('#game-navigation'),status=$('#game-navigation-status');
    if(!panel||!status)return;
    panel.hidden=false;
    if(!$('#planner-game-station')?.options?.length)this.searchPlannerStations('game');
    const guidance=this.guidance(state);
    if(guidance?.arrived)status.textContent='목적지에 도착했습니다. 계속 자유주행하거나 목적지를 변경할 수 있습니다.';
    else if(guidance?.next)status.textContent=`추천 다음 역 · ${stationName(guidance.next.station,guidance.next.route)} / ${routeName(guidance.next.route)} · ${guidance.plan.edges.length}개 이동 남음`;
    else status.textContent=this.destinationKey?'현재 연결망에서 목적지 경로를 찾지 못했습니다.':'목적지를 선택하면 다음 역을 안내합니다.';
  }
  setNetwork(routes){
    this.plannerIndex=null;
    const hkPairs=new Map;
    for(const pair of globalThis.TRT_HONG_KONG_INDEX?.transfers||[]){
      if(pair.status!=='verified'||pair.enabled!==true||!pair.from||!pair.to)continue;
      for(const id of [pair.from,pair.to]){
        if(hkPairs.has(id))throw new Error('Conflicting Hong Kong interchange '+id);
        hkPairs.set(id,pair);
      }
    }
    for(const route of routes||[])if(route.countryId==='hk')for(const stop of route.stations||[]){
      if(stop.countryId&&stop.countryId!=='hk')throw new Error('Cross-country stop in '+route.id);
      stop.countryId='hk';delete stop.hkTransferKey;delete stop.hkTransferRequiresExit;
      const pair=hkPairs.get(String(stop.stationMasterId||stop.sourceStationId||stop.id));
      if(pair){stop.hkTransferKey='hk-transfer:'+pair.id;stop.hkTransferRequiresExit=pair.requiresExit===true;}
    }

    for(const route of routes||[])if(route.countryId==='jp'){
      const stops=route.stations||[],first=stops[0],last=stops.at(-1);
      const sharedEnd=japaneseLoopClosure(route);
      stops.forEach((stop,index)=>{
        stop.jpIsolatedStopKey='jp-route-stop:'+route.id+':'+
          (sharedEnd&&index===stops.length-1?0:index);
      });
    }
    assignJapanNamedTransfers(routes);
    // Coordinates are route-specific, but the canonical station identity
    // still joins platforms into a transfer. Do not bucket the same master
    // station into different nodes when its line platforms are >200 m apart.
    const masterRoutes=new Map;
    for(const route of routes||[])if(route.countryId==='jp')for(const stop of route.stations||[]){
      const id=String(stop.transferStationId||stop.stationMasterId||stop.sourceStationId||'');
      if(!id)continue;
      if(!masterRoutes.has(id))masterRoutes.set(id,new Set);
      masterRoutes.get(id).add(route.id);
    }
    const sharedMasterIds=new Set([...masterRoutes].filter(([,lines])=>lines.size>1).map(([id])=>id));
    // A reused ID within one route is not proof that its two geographical
    // stops are the same platform. Never coalesce consecutive distinct stops.
    const ambiguousByRoute=new Set;
    for(const route of routes||[])if(route.countryId==='jp'){
      const counts=new Map;
      for(const stop of route.stations||[]){
        const id=String(stop.transferStationId||stop.stationMasterId||stop.sourceStationId||'');
        if(id)counts.set(id,(counts.get(id)||0)+1);
      }
      // A circular arrival at the starting platform is not an ambiguous
      // duplicate. Keep mid-loop repeated stops distinct for step-by-step drive.
      const closureId=japaneseLoopClosure(route)?String(route.stations[0].stationMasterId||route.stations[0].id):null;
      for(const [id,count] of counts)
        if(count>1&&!(id===closureId&&count===2))ambiguousByRoute.add(route.id+'|'+id);
    }
    for(const route of routes||[])for(const stop of route.stations||[]){
      if(route.countryId==='jp'){
        const key=jpDisneyTransferKey(stop,route);
        if(key)stop.jpTransferKey=key;
        const masterId=String(stop.transferStationId||stop.stationMasterId||stop.sourceStationId||'');
        if(masterId&&sharedMasterIds.has(masterId)&&!ambiguousByRoute.has(route.id+'|'+masterId))stop.jpSharedStationKey='jp-station:'+masterId;
        else delete stop.jpSharedStationKey;
        continue;
      }
      if(route.countryId!=='kr')continue;
      delete stop.krTransferKey;
      stop.krNoAutoTransfer=true;
      const region=route.regionId||'capital';
      const transfer=KR_CONFIRMED_TRANSFERS.find(t=>t.region===region&&t.name===stop.ko&&t.routeIds.includes(route.id));
      if(transfer)stop.krTransferKey='kr-transfer:'+region+':'+transfer.name;
    }
    assignJapanInterchangeComponents(routes);
    // Reconcile the arrival occurrence AFTER transfer inference. Otherwise a
    // named/nearby interchange can give the first visit a shared key while
    // the terminal visit keeps its isolated key, breaking the completed loop.
    for(const route of routes||[])if(route.countryId==='jp'){
      for(const stop of route.stations||[])delete stop.jpLoopClosureKey;
      if(japaneseLoopClosure(route))
        route.stations.at(-1).jpLoopClosureKey=freeDriveStationKey(route.stations[0]);
    }
    this.routes=(routes||[]).filter(r=>!koreanRouteBlockReason(r)&&!hongKongRouteBlockReason(r)).filter(r=>Array.isArray(r.stations)&&r.stations.length>=2&&(r.countryId!=='kr'||r.geometryReady===true));
    this.graph=new Map;
    const ensure=(station,route,index)=>{
      const key=freeDriveStationKey(station);if(!key)return null;let node=this.graph.get(key);
      if(!node){node={key,station,coord:coords(station),edges:[],routeIds:new Set,stationsByRoute:new Map,coordsByRoute:new Map};this.graph.set(key,node)}
      node.routeIds.add(route.id);if(station.hkTransferKey)node.transferRequiresExit=station.hkTransferRequiresExit===true;
      if(!node.stationsByRoute.has(route.id)){
        node.stationsByRoute.set(route.id,{station,index,route});
        node.coordsByRoute.set(route.id,coords(station));
      }
      node.routeNames=node.routeNames||new Map;node.routeNames.set(route.id,routeName(route));return node;
    };
    for(const route of this.routes){
      route.stations.forEach((s,i)=>ensure(s,route,i));
      for(let i=0;i<route.stations.length-1;i++){
        const a=route.stations[i],b=route.stations[i+1],ak=freeDriveStationKey(a),bk=freeDriveStationKey(b),an=ensure(a,route,i),bn=ensure(b,route,i+1);
        if(!an||!bn||!ak||!bk||ak===bk)continue;
        an.edges.push({to:bk,routeId:route.id,route,index:i+1,direction:1,station:b});
        if(route.countryId!=='hk'&&!route.oneWay&&!(route.countryId==='kr'&&route.schemaVersion===2))bn.edges.push({to:ak,routeId:route.id,route,index:i,direction:-1,station:a});
      }
      if(route.countryId!=='hk'&&route.loop&&route.stations.length>2){
        const a=route.stations.at(-1),b=route.stations[0],ak=freeDriveStationKey(a),bk=freeDriveStationKey(b),an=ensure(a,route,route.stations.length-1),bn=ensure(b,route,0);
        if(an&&bn&&ak!==bk){an.edges.push({to:bk,routeId:route.id,route,index:0,direction:1,station:b});if(!route.oneWay&&!(route.countryId==='kr'&&route.schemaVersion===2))bn.edges.push({to:ak,routeId:route.id,route,index:route.stations.length-1,direction:-1,station:a})}
      }
    }
    if(this.routes.some(r=>r.countryId==='jp'))linkJapanWalks(this.graph);
    this.renderMap();
  }
  start(route,index=0){
    if(!route?.stations?.length)return false;
    this.startRoute=route;this.currentRouteId=route.id;this.travelDirection=1;this.history=[];this.populateStartStations(route);
    this.restartAt(Math.max(0,Math.min(index,route.stations.length-1)));return true;
  }
  populateStartStations(route){
    const select=$('#free-drive-start-station');if(!select)return;
    // Hide only the synthetic closing visit from the departure dropdown.
    // The route still contains it and will traverse its final real segment.
    const stops=japaneseLoopClosure(route)?route.stations.slice(0,-1):route.stations;
    select.innerHTML=stops.map((s,i)=>`<option value="${i}">${escapeHtml(stationName(s,route))} · ${escapeHtml(route.countryId==='tw'?getTaiwanDisplayNames(s).zh:route.countryId==='kr'?stationName(s,route):s.ja||'')}</option>`).join('');
  }
  updateMapToggle(){const b=$('#free-drive-map-toggle');if(b)b.textContent=this.viewMode==='local'?'전국망 보기':'현재역 주변 보기'}
  restartAt(index=0){
    if(!this.startRoute)return;
    const station=this.startRoute.stations[index]||this.startRoute.stations[0];this.currentKey=freeDriveStationKey(station);this.currentRouteId=this.startRoute.id;this.history=[this.currentKey];this.travelDirection=index>=this.startRoute.stations.length-1?-1:1;this.ukVisit=['uk','fr'].includes(this.startRoute.countryId)?{routeId:this.startRoute.id,index}:null;
    const select=$('#free-drive-start-station');if(select)select.value=String(Math.max(0,index));this.viewMode='local';this.updateMapToggle();this.render();this.emit();
  }
  move(encoded){
    let token;try{token=JSON.parse(encoded)}catch{return false}
    return this.moveTo(token?.[0],token?.[1])
  }
  stationForRoute(key,routeId){if(key===this.currentKey&&this.ukVisit?.routeId===routeId)return this.routes.find(r=>r.id===routeId)?.stations[this.ukVisit.index]||null;return this.graph.get(key)?.stationsByRoute?.get(routeId)?.station||null}
  coordsForRoute(key,routeId){if(key===this.currentKey&&this.ukVisit?.routeId===routeId)return coords(this.stationForRoute(key,routeId));return this.graph.get(key)?.coordsByRoute?.get(routeId)||null}
  selectRoute(routeId){
    const node=this.current();
    if(!this.availableRouteIds().includes(routeId))return false;
    const walk=node?.walks?.get(routeId);
    if(walk){
      if(!this.graph.get(walk.key)?.stationsByRoute.has(routeId))return false;
      this.currentKey=walk.key;
      this.history.push(walk.key);
    }else if(!node?.stationsByRoute?.has(routeId))return false;
    if(this.currentRouteId===routeId)return true;
    this.currentRouteId=routeId;
    this.travelDirection=1; // Explicit line change resets the preferred travel direction.
    this.ukVisit=['uk','fr'].includes(this.routes.find(r=>r.id===routeId)?.countryId)?{routeId,index:node.stationsByRoute.get(routeId).index}:null;
    this.render();this.emit();
    return true
  }
  moveTo(to,routeId,expectedFromKey=null){
    if(!to||!routeId||(expectedFromKey!==null&&expectedFromKey!==this.currentKey))return false;
    const node=this.graph.get(this.currentKey),targetRoute=this.routes.find(r=>r.id===routeId),edge=(['uk','fr'].includes(targetRoute?.countryId)?this.edges():node?.edges)?.find(e=>e.to===to&&e.routeId===routeId);
    if(!edge||!this.availableRouteIds().includes(routeId))return false;
    // No keyboard event, stale animation or interchange may jump over a station.
    const fromIndex=this.ukVisit?.routeId===routeId?this.ukVisit.index:node.stationsByRoute?.get(routeId)?.index;
    if(Number.isInteger(fromIndex)){
      const distance=Math.abs(edge.index-fromIndex);
      const last=(edge.route?.stations?.length||0)-1;
      const loopWrap=edge.route?.loop===true&&distance===last;
      if(distance!==1&&!loopWrap)return false;
    }
    this.currentKey=edge.to;this.currentRouteId=edge.routeId;this.history.push(edge.to);
    this.ukVisit=['uk','fr'].includes(targetRoute?.countryId)?{routeId,index:edge.index===targetRoute.stations.length-1&&targetRoute.stations[0].id===targetRoute.stations.at(-1).id?0:edge.index}:null;
    // Keep the direction chosen by the player at every intermediate station.
    // Only reverse at a true endpoint when this SAME line has a legal
    // opposite-direction edge; never invent a reverse one-way service.
    this.travelDirection=edge.direction;
    const onward=this.edges().filter(option=>option.routeId===this.currentRouteId);
    if(onward.length&&!onward.some(option=>option.direction===this.travelDirection)&&onward.some(option=>option.direction===-this.travelDirection))this.travelDirection=-this.travelDirection;
    this.render();this.emit();return true
  }
  switchRouteAtCurrentStation(routeId){
    const node=this.current(),route=this.routes.find(r=>r.id===routeId);
    if(node?.walks?.has(routeId))return this.selectRoute(routeId);
    if(!node||!route||routeId===this.currentRouteId||!this.availableRouteIds().includes(routeId)||!route.stations.some(s=>freeDriveStationKey(s)===this.currentKey))return false;
    this.currentRouteId=routeId;this.travelDirection=1;this.ukVisit=['uk','fr'].includes(route.countryId)?{routeId,index:node.stationsByRoute.get(routeId).index}:null;this.render();this.emit();return true;
  }
  current(){return this.graph.get(this.currentKey)||null}
  availableRouteIds(){const node=this.current(),from=this.routes.find(r=>r.id===this.currentRouteId);return[...(node?.routeIds||[]),...(node?.walks?.keys()||[])].filter(id=>(from?.countryId!=='hk'||id===this.currentRouteId||node.edges.some(e=>e.routeId===id))&&hongKongTransferAllowed(from,this.routes.find(r=>r.id===id),this.currentKey))}
  snapshot(){
    const node=this.current(),route=this.routes.find(r=>r.id===this.currentRouteId)||this.startRoute;
    if(!node||!route)return null;
    const indexedStop=node.stationsByRoute?.get(this.currentRouteId);
    const stationIndex=this.ukVisit?.routeId===this.currentRouteId?this.ukVisit.index:indexedStop?.index??Math.max(0,route.stations.findIndex(station=>freeDriveStationKey(station)===this.currentKey));
    const availableRouteIds=this.availableRouteIds(),transferCount=route.countryId==='hk'?new Set(availableRouteIds.map(id=>this.routes.find(r=>r.id===id)?.canonicalLineId).filter(id=>id&&id!==route.canonicalLineId)).size:Math.max(0,availableRouteIds.length-1);return{node,availableRouteIds,station:route.stations[stationIndex]||indexedStop?.station||node.station,route,routeId:this.currentRouteId,stationIndex,edges:this.edges(),travelDirection:this.travelDirection===-1?-1:1,historyLength:this.history.length,transferCount}
  }
  emit(){const state=this.snapshot();if(state)this.onChange?.(state);return state}
  edges(){
    const node=this.current();if(!node)return[];
    const seen=new Set;
    const available=this.availableRouteIds();return node.edges.filter(e=>{if(!available.includes(e.routeId))return false;if(['uk','fr'].includes(e.route.countryId)){const from=this.ukVisit?.routeId===e.routeId?this.ukVisit.index:node.stationsByRoute.get(e.routeId)?.index;if(e.index!==from+e.direction)return false}const k=`${e.to}|${e.routeId}`;if(seen.has(k))return false;seen.add(k);return true})
      .sort((a,b)=>(a.routeId===this.currentRouteId?-1:0)-(b.routeId===this.currentRouteId?-1:0)||routeName(a.route).localeCompare(routeName(b.route),'ko'));
  }
  render(){
    const node=this.current();if(!node)return;
    const route=this.routes.find(r=>r.id===this.currentRouteId);
    const actual=this.stationForRoute(this.currentKey,this.currentRouteId)||node.station;
    $('#free-drive-station-ko').textContent=stationName(actual,route);
    $('#free-drive-station-ja').textContent=route?.countryId==='tw'?getTaiwanDisplayNames(actual).zh:route?.countryId==='kr'?stationName(actual,route):actual.ja||'';
    $('#free-drive-current-line').textContent=route.countryId==='tw'?taiwanNameText(route.line):routeName(route);
    $('#free-drive-transfer-count').textContent=String(Math.max(0,this.availableRouteIds().length-1));
    $('#free-drive-visited-count').textContent=String(this.history.length);
    const edges=this.edges(),target=$('#free-drive-options');
    const groups=new Map;for(const edge of edges){if(!groups.has(edge.routeId))groups.set(edge.routeId,[]);groups.get(edge.routeId).push(edge)}
    target.innerHTML=[...groups.entries()].map(([routeId,list])=>{
      const r=list[0].route,transfer=routeId!==this.currentRouteId;
      return `<section class="free-drive-line ${transfer?'transfer':''}" style="--route-color:${routeColor(r)}"><header><span>${transfer?'TRANSFER · 환승':'CURRENT LINE'}</span><b>${(r.countryId==='tw'?taiwanNameMarkup(r.line):escapeHtml(routeName(r)))}</b><small>${(r.countryId==='tw'?taiwanNameMarkup(r.operator):escapeHtml(r.operator?.ko||r.operator?.ja||''))}</small></header><div>${list.map(edge=>{const dest=edge.station||this.stationForRoute(edge.to,edge.routeId);return `<button type="button" data-free-edge="${encodeURIComponent(JSON.stringify([edge.to,edge.routeId]))}"><b>${escapeHtml(stationName(dest,r))}</b><span>${escapeHtml(r.countryId==='tw'?getTaiwanDisplayNames(dest).zh:r.countryId==='kr'?stationName(dest,r):dest?.ja||'')}</span><i>→</i></button>`}).join('')}</div></section>`
    }).join('')||'<p class="muted">이 역에서 이어지는 선로를 찾지 못했습니다.</p>';
    this.renderMap();
  }
  renderMap(){
    if(!this.canvas||!this.routes.length)return;
    let bounds=boundsOfRoutes(this.routes);
    if(this.viewMode==='local'){
      const c=this.coordsForRoute(this.currentKey,this.currentRouteId);
      if(c)bounds={minLat:c[0]-.18,maxLat:c[0]+.18,minLon:c[1]-.24,maxLon:c[1]+.24};
    }
    this.lastMapBounds=bounds;
    drawNetworkCanvas(this.canvas,this.routes,{bounds,alpha:this.viewMode==='local'?.18:.10,transferNodes:this.graph,currentKey:this.currentKey,currentRouteId:this.currentRouteId,journey:this.previewJourney,showStations:$('#screen-free-drive')?.classList.contains('active')});
  }
}
