const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');

(async () => {
  const moduleSource = fs.readFileSync(path.join(root,'js/france-network.js'));
  const { FRANCE_REGIONS, franceRouteRegions, franceRegionMatches, franceRegionTabs, franceRegionLabel } =
    await import('data:text/javascript;base64,'+moduleSource.toString('base64'));
  const { routes } = JSON.parse(fs.readFileSync(path.join(root,'data/fr/generated/index.json'),'utf8'));
  const playable=routes.filter(route=>route.playable&&route.geometryReady&&route.serviceCount>0);
  assert.ok(playable.length,'French playable catalog is available');
  const byId=new Map(playable.map(route=>[route.id,route]));
  const knownCodes=new Set(FRANCE_REGIONS.map(([id])=>id));
  const throughOnly={
    'fr-intercites-night-paris-toulouse':'75',
    'fr-tgv-paris-perpignan':'27',
    'fr-sncf-23ae34d33581a884':'27',
    'fr-sncf-70319b17a388c6f9':'27',
  };
  // 2026 French government boundaries, served-stop audit:
  // https://contours-administratifs-files.data.gouv.fr/2026/geojson/regions-50m.geojson.gz
  for(const route of playable){
    const expected=route.regionCodes.map(code=>'fr-'+String(code).padStart(2,'0'))
      .filter(code=>code!=='fr-'+throughOnly[route.id]);
    assert.ok(expected.length,route.id+' has geographical data');
    assert.ok(expected.every(code=>knownCodes.has(code)),route.id+' has recognized INSEE region codes');
    const actual=franceRouteRegions(route);
    assert.deepEqual(actual.filter(id=>/^fr-\d{2}$/.test(id)).sort(),Array.from(new Set(expected)).sort(),route.id);
    for(const [region] of FRANCE_REGIONS)assert.equal(franceRegionMatches(route,region),
      region==='all'||actual.includes(region),route.id+' / '+region);
    assert.equal(actual.includes('fr-interregional'),new Set(expected).size>1,route.id);
    assert.equal(actual.includes('fr-international'),route.international===true||route.category==='international',route.id);
    assert.equal(actual.includes('fr-unclassified'),false,route.id);
    assert.ok(franceRegionLabel(route),route.id+' has a visible geographic label');
  }
  const check=(routeId,yes,no)=>{
    const route=byId.get(routeId);assert.ok(route,routeId);
    for(const id of yes)assert.equal(franceRegionMatches(route,id),true,routeId+' should appear in '+id);
    for(const id of no)assert.equal(franceRegionMatches(route,id),false,routeId+' should not appear in '+id);
  };
  check('fr-paris-metro-1',['fr-11'],['fr-84','fr-interregional','fr-international']);
  check('fr-lyon-metro-a',['fr-84'],['fr-11','fr-interregional']);
  check('fr-lille-metro-1',['fr-32'],['fr-11']);
  check('fr-rennes-metro-a',['fr-53'],['fr-32']);
  check('fr-transilien-h',['fr-11','fr-32','fr-interregional'],['fr-international']);
  check('fr-rer-d',['fr-11','fr-24','fr-32','fr-interregional'],['fr-international']);
  check('fr-intercites-night-paris-toulouse',['fr-11','fr-24','fr-76','fr-interregional'],['fr-75']);
  check('fr-tgv-paris-perpignan',['fr-11','fr-76','fr-84','fr-interregional'],['fr-27']);
  check('fr-sncf-23ae34d33581a884',['fr-11','fr-84','fr-interregional'],['fr-27']);
  check('fr-sncf-70319b17a388c6f9',['fr-11','fr-84','fr-interregional','fr-international'],['fr-27']);
  check('fr-sncf-4309e4ca039e0a7d',['fr-32','fr-international'],['fr-11']);
  const current=franceRegionTabs(playable);
  assert.deepEqual(current.map(([id])=>id),FRANCE_REGIONS.filter(([id])=>id==='all'||
    playable.some(route=>franceRegionMatches(route,id))).map(([id])=>id));
  const future={id:'fr-new-corse',countryId:'fr',regionCodes:['94'],category:'regional_rail'};
  assert.ok(franceRegionTabs([...playable,future]).some(([id])=>id==='fr-94'));
  assert.equal(franceRegionMatches(future,'fr-94'),true);
  assert.equal(franceRegionMatches({countryId:'fr',category:'custom'},'all'),true);
  assert.equal(franceRegionMatches({countryId:'fr',category:'custom',regionCodes:['11']},'fr-11'),false);
  assert.equal(franceRegionMatches({countryId:'uk',regionCodes:['11']},'fr-11'),false);
  const futureChanged={...byId.get('fr-tgv-paris-perpignan'),stationSequence:
    [...byId.get('fr-tgv-paris-perpignan').stationSequence,'fr-new-bourgogne-stop']};
  assert.equal(franceRegionMatches(futureChanged,'fr-27'),true,'Updated station set permits reviewed region codes');
  console.log('France region filters: '+playable.length+' playable routes checked');
  console.log(current.map(([id,label])=>label+': '+playable.filter(r=>franceRegionMatches(r,id)).length).join('\n'));
})().catch(error=>{console.error(error);process.exitCode=1});
