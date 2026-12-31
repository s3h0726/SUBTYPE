(() => {
  'use strict';
  const doc = window.document;
  const $ = id => doc.getElementById(id);
  const home = $('screen-home'), select = $('screen-select'), game = $('screen-game');
  const counts = new Map(Object.entries(window.TRT_COUNTRY_SUMMARY || {}));
  let directory = null;
  const name = s => s?.ko || s?.names?.ko || s?.ja || s?.zh || s?.en || '';
  const countryButton = id => [...home.querySelectorAll('button[data-country]')].find(button => button.dataset.country === id);
  function setView(owner, attribute, value) {
    owner.dataset[attribute] = value;
    const selector = attribute.replace(/[A-Z]/g, c => '-' + c.toLowerCase());
    owner.querySelectorAll(`button[data-${selector}]`).forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset[attribute] === value));
    });
  }
  home.querySelector('.world-home-layout').addEventListener('click', event => {
    const button = event.target.closest('button[data-country-view]');
    if (button) setView(home.querySelector('.world-home-layout'), 'countryView', button.dataset.countryView);
  });
  setView(select, 'routeDensity', 'cards');
  select.addEventListener('click', event => {
    const button = event.target.closest('button[data-route-density]');
    if (button) setView(select, 'routeDensity', button.dataset.routeDensity);
  });
  $('game-immersive-toggle').addEventListener('click', event => {
    const active = game.dataset.immersive !== 'true';
    game.dataset.immersive = String(active);
    event.currentTarget.setAttribute('aria-pressed', String(active));
    event.currentTarget.textContent = active ? '정보 표시' : '몰입';
    window.dispatchEvent(new Event('resize'));
  });
  window.addEventListener('trt:screenchange', event => {
    $('game-navigation').hidden = event.detail?.name !== 'game' || doc.body.dataset.freeDrive !== 'true';
    if (event.detail?.name !== 'game' && game.dataset.immersive === 'true') {
      game.dataset.immersive = 'false';
      $('game-immersive-toggle').setAttribute('aria-pressed', 'false');
      $('game-immersive-toggle').textContent = '몰입';
    }
  });
  function renderDirectory() {
    if (!directory) return;
    const {countryId, favorites, recent} = directory;
    const favorite = $('country-favorite'), bookmarks = $('country-bookmarks');
    favorite.disabled = !countryButton(countryId);
    favorite.setAttribute('aria-pressed', String(favorites.includes(countryId)));
    favorite.textContent = favorites.includes(countryId) ? '★ 즐겨찾기' : '☆ 즐겨찾기';
    bookmarks.replaceChildren();
    for (const id of [...new Set([...favorites, ...recent])]) {
      const country = countryButton(id);
      if (!country || country.hidden || country.disabled) continue;
      const button = doc.createElement('button');
      button.type = 'button';
      const label = country.querySelector('.country-card-content strong')?.textContent || id;
      button.textContent = (favorites.includes(id) ? '★ ' : '최근 · ') + label;
      button.addEventListener('click', () => {
        const search = $('country-search-input');
        search.value = '';
        search.dispatchEvent(new Event('input', {bubbles:true}));
        home.querySelector('[data-region-filter="all"]').click();
        country.click();
      });
      bookmarks.append(button);
    }
    const renderedCounts=new Map(counts);
    const hk=counts.get('hk'),mo=counts.get('mo');
    if(hk&&mo)renderedCounts.set('sar',{routes:hk.routes+mo.routes,stops:hk.stops+mo.stops});
    for (const [id, count] of renderedCounts) {
      const card=id==='sar'?home.querySelector('[data-country-group="sar"]'):countryButton(id);
      const content = card?.querySelector('.country-card-content');
      if (!content) continue;
      let line = content.querySelector('.country-count');
      if (!line) {
        line = doc.createElement('span');
        line.className = 'country-count';
        content.append(line);
      }
      line.textContent = `${count.routes.toLocaleString('ko-KR')}개 노선 · ${count.stops.toLocaleString('ko-KR')}개 정차역`;
    }
  }
  $('country-favorite').addEventListener('click', () => {
    if (!directory) return;
    directory.favorites = directory.toggleFavorite(directory.countryId);
    renderDirectory();
  });
  function stopRows(target, rows, title, color, secondary, shape) {
    target.replaceChildren();
    target.hidden = !rows.length;
    if (!rows.length) return;
    target.style.setProperty('--route-color', color || 'var(--interactive)');
    if(/^#[0-9a-f]{6}$/i.test(secondary||'')){target.style.setProperty('--route-color2',secondary);target.dataset.dualRgb='true';target.dataset.dualShape=shape||'default';const bg=globalThis.TRTDualShapes?.gradient(shape,color,secondary);if(bg)target.style.setProperty('--dual-shape-gradient',bg);}else{target.style.removeProperty?.('--route-color2');delete target.dataset.dualRgb;delete target.dataset.dualShape;target.style.removeProperty?.('--dual-shape-gradient');}
    const heading = doc.createElement('h4');
    heading.textContent = title;
    const list = doc.createElement('ol');
    list.className = 'stop-pattern-list';
    for (const {station, kind} of rows) {
      const item = doc.createElement('li'), label = doc.createElement('span'), detail = doc.createElement('small');
      item.dataset.stopKind = kind;
      label.textContent = name(station);
      const native = station.ja || station.zh || station.th || station.fr || station.en || '';
      detail.textContent = `${native && native !== label.textContent ? native + ' · ' : ''}${kind === 'pass' ? '통과' : kind === 'terminal' ? '기점/종점' : '정차'}`;
      item.append(label, detail);
      list.append(item);
    }
    target.append(heading, list);
  }
  function terminalRows(stops) {
    return stops.map((station, i) => ({station, kind:i === 0 || i === stops.length - 1 ? 'terminal' : 'stop'}));
  }
  function patternRows(base, stops) {
    if (!stops.length || base.length < stops.length) return terminalRows(stops);
    for (const sequence of [base, [...base].reverse()]) {
      let first = -1, cursor = 0;
      const rows = [];
      for (const station of sequence) {
        const match = station.id && station.id === stops[cursor]?.id;
        if (first < 0 && !match) continue;
        if (first < 0) first = cursor;
        rows.push({station:match ? stops[cursor] : station, kind:match ? (cursor === 0 || cursor === stops.length - 1 ? 'terminal' : 'stop') : 'pass'});
        if (match && ++cursor === stops.length) return rows;
      }
    }
    return terminalRows(stops);
  }
  window.TRTTransit = {
    updateDirectory(context) {
      directory = context;
      if (!counts.has(context.countryId) && Array.isArray(context.routes) && context.routes.length) {
        const routes = context.routes.filter(route => route.category !== 'custom');
        counts.set(context.countryId, {routes:routes.length, stops:routes.reduce((sum, route) => sum + (Number(route.stationCount) || route.stations?.length || 0), 0)});
      }
      renderDirectory();
    },
    selectedRoute(route) {
      const stops = (route?.stations || []).filter(station => !station.loopArrivalOnly);
      stopRows($('selected-route-stops'), terminalRows(stops), `${stops.length}개 정차역`, route?.lineColor, route?.lineColor2,route?.lineColorShape);
      $('selected-route-plan').hidden = stops.length < 2;
    },
    servicePattern(route, stops, serviceColor, serviceColor2, serviceColorShape) {
      const actual = (stops || []).filter(station => !station.loopArrivalOnly);
      const rows = patternRows(route?.stations || [], actual);
      const selected = (route?.countryId === 'jp'||/^#[0-9a-f]{6}$/i.test(serviceColor2||'')) && /^#[0-9a-f]{6}$/i.test(serviceColor || '');
      const color = selected ? serviceColor.toUpperCase() : route?.lineColor;
      stopRows($('service-stop-pattern'), rows, `정차 ${actual.length} · 통과 ${rows.filter(row => row.kind === 'pass').length}`, color, selected?serviceColor2:route?.lineColor2,selected?serviceColorShape:route?.lineColorShape);
    },
    journeyProgress(value,caption) {
      const meter=$('journey-progress-meter'),label=$('journey-progress-caption');
      if(value===null)meter.removeAttribute('value');
      else if(meter.value!==value||!meter.hasAttribute('value'))meter.value=value;
      if(label.textContent!==caption)label.textContent=caption;
    },
  };
})();
