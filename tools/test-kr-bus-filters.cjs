// Run in the Korean route selection screen via page.evaluate(require('./tools/test-kr-bus-filters.cjs')).
module.exports = function testBusFilters() {
  const one = selector => document.querySelector(selector);
  const all = selector => Array.from(document.querySelectorAll(selector));
  const check = (ok, msg) => { if (!ok) throw Error(msg); };
  const click = (field, key) => one('#screen-select [data-'+field+'="'+key+'"]').click();
  const categories = () => all('#category-tabs button').map(b=>b.dataset.category);
  const count = id => Number(one('#category-tabs [data-category="'+id+'"]').textContent.split(' ').pop());
  const checkCategory = (region,id) => {
    click('category',id);
    check(one('#category-tabs .active').dataset.category===id,region+' '+id);
    const cards=all('.line-card[data-route]');
    check(cards.length===Math.min(96,count(id)) && cards.length>0,region+' '+id+' '+cards.length);
    if(id==='city_bus-night')check(cards.every(c=>!c.querySelector('h3').textContent.includes('공항버스')),region+' airport misclassified');
    if(id==='village_bus')check(cards.every(c=>c.innerText.includes('마을버스')),region);
  };
  click('transport-group','bus');
  const regions=all('#region-tabs [data-region]').map(b=>b.dataset.region);
  check(regions.length===18,'Missing region');
  let total=0, national=0, tested=0;
  for(const region of regions){
    click('region',region);
    const ids=categories().filter(id=>id!=='all');
    const n=count('all');
    if(region==='all')national=n;else total+=n;
    if(region==='all')check(ids.reduce((sum,id)=>sum+count(id),0)===n,region+' category count');
    const local=label=>'local-'+encodeURIComponent(label);
    if(region==='seoul'||region==='gyeonggi'){
      const expected=region==='seoul'?['간선버스','지선버스','심야버스','새벽동행버스']:['일반시내버스','직행좌석버스','광역급행버스','마을버스'];
      for(const label of expected)check(ids.includes(local(label)),region+' '+label);
    }
    for(const id of ids){
      checkCategory(region,id);tested++;
      if(id.startsWith('local-')){
        const label=decodeURIComponent(id.slice(6));
        check(all('.line-card[data-route]').every(c=>c.querySelector('.route-card-secondary')?.textContent.includes(label)),region+' '+label);
        if(region==='seoul'&&['공항버스','심야버스'].includes(label))
          check(all('.line-card h3').some(h=>h.textContent.includes('N6002')),label+' N6002');
      }
      if(id==='city_bus'){
        const details=categories().filter(k=>k.startsWith('city_bus-'));
        if(details.length)check(details.reduce((sum,k)=>sum+count(k),0)===count(id),region+' city count');
        for(const k of details){checkCategory(region,k);tested++}
      }
    }
  }
  check(total===national,'Regional sum mismatch');
  return {national,regions:regions.length-1,tested};
};
