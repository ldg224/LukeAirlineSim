// Airport Map: the map is the page, with its tools floating on it. Every airport, how far an aircraft can fly from home, and a panel for the airport you choose.
import { esc, icon, pill, placeName } from '../dom.js';
import { createMap, placeKeeper, readPlace } from '../map.js';
import { bindPicker, searchAirports } from '../picker.js';
import { distanceKm, flightHours, isDaylight, sunAt } from '../../sim/geo.js';
import { listingOf, firstPlanes, typeFacts } from '../../sim/fleet.js';
import { busyness } from '../../sim/boards.js';
import { localAt } from '../../sim/clock.js';
import { allGatesAt } from '../../sim/gates.js';
import { openStation } from '../../sim/systems/gates.js';

export const styles = ['map-page.tokens', 'map-page', 'airport-map.tokens', 'airport-map'];
export const needs = ['airport-pages'];
const SIZE_NAMES = { large: 'Large', medium: 'Medium', small: 'Small' };
// What is being filtered, kept while the player looks at an airport and comes back.
let filters = {};

let satellite = false, chosenType = null;

// The aircraft to choose from, each kind once: the player's own, or a few to start with until there are any. Two that share a name but not a range say how far each can fly.
export function rangesOf(world, save, km) {
  const kinds = new Map(); for (const t of (save.fleet.length ? save.fleet.map((a) => listingOf(world, a)) : firstPlanes(world).map(({ type }) => typeFacts(world, type)))) { const id = `${t.name}, ${km(t.rangeKm)}`; if (!kinds.has(id)) kinds.set(id, { ...t, id }); }
  const list = [...kinds.values()]; return list.map((t) => ({ ...t, label: list.some((x) => x !== t && x.name === t.name) ? t.id : t.name }));
}

export function show(root, ctx, focus = null, at = '') {
  const { world, save, fmt, home, isPhone } = ctx, { astronomy: astro, flying, settings, region } = world;
  const country = (a) => region.countries[a.country], airport = (iata) => world.airports.find((a) => a.iata === iata);
  const types = rangesOf(world, save, fmt.km);
  const from = readPlace(at); let waiting = 0, asking = false, aircraft = types.find((t) => t.id === chosenType) ?? types[0], chosen = null, sun = sunAt(ctx.now(), astro);

  // Facts about one airport. null means nobody recorded it.
  const runwayOf = (a) => a.runways.reduce((most, r) => (r.lengthM > (most ?? 0) ? r.lengthM : most), null);
  const facts = new Map(world.airports.map((a) => [a.iata, { km: distanceKm(home, a, astro), runway: runwayOf(a) }]));
  const inReach = (a) => facts.get(a.iata).km <= aircraft.rangeKm;
  const canLand = (a) => { const { runway } = facts.get(a.iata); return runway === null ? null : runway >= aircraft.runwayM; };
  const hoursTo = (a) => fmt.hours(flightHours(facts.get(a.iata).km, aircraft, flying));

  const busy = busyness(world, save, localAt(ctx.now(), home.zone).day), bans = new Set(world.curfews.curfews.map((c) => c.iata)), slots = new Set(world.slots.airports.map((x) => x.iata)), flownBy = new Set(save.routes.flatMap((r) => r.ends ?? r.id.split('-'))), flightsAt = (a) => busy.get(a.iata)?.flights ?? 0;
  // Each filter: its id, name, choices, and the test an airport has to pass.
  const FILTERS = [
    ['size', 'Size', [['', 'Any'], ...Object.entries(SIZE_NAMES)], (a, v) => a.size === v],
    ['flown', 'Flights', [['', 'Any'], ['yes', 'Has Flights'], ['no', 'No Flights'], ['mine', 'You Fly There'], ['new', 'New to You']], (a, v) => ({ yes: flightsAt(a) > 0, no: !flightsAt(a), mine: flownBy.has(a.iata), new: !flownBy.has(a.iata) })[v]],
    ['runway', 'Longest Runway', [['', 'Any'], ...world.airportPages.runwaySteps.map((m) => [String(m), `${fmt.m(m)}+`])], (a, v) => facts.get(a.iata).runway >= Number(v)],
    ['country', 'Country', [['', 'Any'], ...[...new Set(world.airports.map((a) => a.country))].map((c) => [c, region.countries[c]]).sort((x, y) => x[1].localeCompare(y[1]))], (a, v) => a.country === v],
    ['ban', 'Night Ban', [['', 'Any'], ['yes', 'Yes'], ['no', 'No']], (a, v) => bans.has(a.iata) === (v === 'yes')],
    ['slots', 'Slots Needed', [['', 'Any'], ['yes', 'Yes'], ['no', 'No']], (a, v) => slots.has(a.iata) === (v === 'yes')],
  ];
  const passes = (a) => FILTERS.every(([id, , , test]) => !filters[id] || test(a, filters[id]));
  const fold = (key, name, list) => `<details class="card map-fold" name="air-list" data-fold="${key}"><summary>${name}</summary><div class="near" data-${key}>${list}</div></details>`;
  root.innerHTML = `<div class="map-page"><h1 class="only-read">Airport Map</h1><div class="map"><div class="map-host"></div><div class="air-card" hidden></div></div>
    <div class="map-over"><div class="map-tools">
        <div class="map-row"><div class="picker search">${icon('search')}<input type="search" id="air-find" autocomplete="off" spellcheck="false" placeholder="Find an Airport" role="combobox" aria-label="Find an airport" aria-expanded="false" aria-controls="air-found"><ul id="air-found" role="listbox" aria-label="Matching airports" hidden></ul></div><button type="button" class="button" data-panel aria-expanded="false" aria-controls="air-filters">Filters</button></div>
        <div class="map-row"><span class="map-note" data-count-airports aria-live="polite"></span><a class="map-note" href="#airports">List View</a><div class="segment" role="group" aria-label="Map style"><button type="button" data-view="map">Map</button><button type="button" data-view="satellite">Satellite</button></div></div>
        <section class="card map-drop air-filters" id="air-filters" aria-label="Filters" hidden>${FILTERS.map(([id, name, choices]) => `<div class="field"><label for="air-${id}">${name}</label><span class="choose"><select id="air-${id}" data-filter="${id}">${choices.map(([key, text]) => `<option value="${esc(key)}" ${key === (filters[id] ?? '') ? 'selected' : ''}>${esc(text)}</option>`).join('')}</select>${icon('chevron-right')}</span></div>`).join('')}<button type="button" class="button" data-clear>Clear Filters</button></section></div>
      <div class="map-foot">${fold('top', 'Biggest in View', '')}${fold('near', 'Nearest in Range', '')}<div class="card air-reach"><p class="field is-inline"><label for="reach">Range Of</label><select id="reach">${types.map((t) => `<option value="${esc(t.id)}" ${t === aircraft ? 'selected' : ''}>${esc(t.label)}</option>`).join('')}</select></p><p class="air-key"><span class="is-reach">As Far as It Flies from ${esc(placeName(home))}</span><span class="is-night">Night</span></p></div></div><p class="map-credit"></p></div>
    <section class="card spot map-panel" aria-label="Airport" aria-live="polite" hidden></section></div>`;
  const $ = (s) => root.querySelector(s), panel = $('.map-panel');
  // An open list lies over the left of the map and the panel over the right. On a phone either one lies over the bottom.
  let foot = 0; const covered = () => (isPhone() ? { right: 0, bottom: panel.hidden ? (foot = $('.map-foot').offsetHeight || foot) : panel.offsetHeight } : { ...listOver(), right: panel.hidden ? 0 : panel.parentElement.clientWidth - panel.offsetLeft, bottom: 0 });
  const listOver = () => { const list = root.querySelector('.map-fold[open]'); return list ? { left: list.offsetLeft + list.offsetWidth, top: list.offsetTop } : {}; };
  const map = createMap($('.map-host'), { settings, outline: world.outline, astro, airports: world.airports, home, onSelect: (a) => choose(a), onHome: () => {}, covered, over: () => root.querySelectorAll('.map-over > * > :not(.map-row), .map-row > *, .map-panel'), whole: true, from, onHover: point, onView: () => { point(null); waiting ||= setTimeout(() => { waiting = 0; drawTop(); keepAddress(); }, world.airportPages.topWaitMs); } });
  const keep = placeKeeper('map', from), keepAddress = () => keep(map, chosen?.iata);
  function point(a, at) {
    const card = $('.air-card'); card.hidden = !a; if (!a) return; const { runway } = facts.get(a.iata), n = flightsAt(a);
    card.innerHTML = `<b>${esc(placeName(a))}</b><small>${esc(country(a))}, ${esc(a.iata)}</small><span>${n ? `${fmt.count(n, 'Flight', 'Flights')} a Week` : 'Nobody Flies Here'}</span><span>${runway === null ? 'Runway Not Recorded' : `${fmt.m(runway)} of Runway`}</span>`;
    const box = $('.map'); card.style.left = `${Math.min(Math.max(0, at.x - card.offsetWidth / 2), box.clientWidth - card.offsetWidth)}px`; card.style.top = `${at.y > box.clientHeight / 2 ? at.y - card.offsetHeight - settings.map.labelPaddingPx * 2 : at.y + settings.map.labelPaddingPx * 2}px`;
  }
  function drawTop() {
    const list = map.inView().sort((p, q) => flightsAt(q) - flightsAt(p) || (facts.get(q.iata).runway ?? 0) - (facts.get(p.iata).runway ?? 0)).slice(0, settings.ui.nearestAirports);
    $('[data-top]').innerHTML = list.length ? `<ul class="near-phone">${list.map((a) => `<li data-iata="${esc(a.iata)}" class="${a === chosen ? 'is-on' : ''}"><span class="chip">${esc(a.iata)}</span><div>${button(a)}<small>${esc(country(a))}</small></div><div><b>${flightsAt(a) ? fmt.whole(flightsAt(a)) : 'None'}</b><small>Flights a Week</small></div></li>`).join('')}</ul>` : '<p class="empty"><b>No Airports in View</b>Move the map, or clear a filter.</p>';
  }
  function filter() {
    map.setShown(passes); const left = world.airports.filter(passes), n = left.length; if (n && n < world.airports.length && !map.inView().length) map.fit(left.map((a) => a.iata)); const on = Object.values(filters).filter(Boolean).length;
    $('[data-count-airports]').textContent = n === world.airports.length ? `${fmt.whole(n)} Airports` : `${fmt.whole(n)} of ${fmt.whole(world.airports.length)} Airports`; $('[data-panel]').textContent = on ? `Filters, ${fmt.whole(on)} On` : 'Filters'; $('[data-clear]').disabled = !on; drawTop(); drawNear();
  }

  function drawView() {
    map.setSatellite(satellite);
    const credit = world.credits.find((c) => c.use === (satellite ? 'satellite' : 'map'));
    $('.map-credit').innerHTML = `<a href="${esc(credit.url)}" target="_blank" rel="noopener">${esc(credit.who)}</a>, ${esc(credit.licence)}`;
    root.querySelectorAll('[data-view]').forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.view === 'satellite') === satellite)));
  }

  function drawSpot() {
    panel.hidden = !chosen; if (!chosen) { panel.innerHTML = ''; return; }
    const a = chosen, { km, runway } = facts.get(a.iata), isHome = a === home, none = '<span class="dim">Not Recorded</span>', fact = (name, value) => `<div><dt>${name}</dt><dd>${value}</dd></div>`, gates = allGatesAt(world, a.iata), yours = save.stations.some((s) => s.iata === a.iata), page = (view, name) => `<a href="#airports/${a.iata}/${view}">${name}</a>`;
    const answer = (ok, yes, no, unknown) => pill(ok === null ? unknown : ok ? yes : no, ok === null ? '' : ok ? 'is-good' : 'is-bad', ok === null ? 'info' : ok ? 'check' : 'x');
    panel.innerHTML = `<header class="card-head"><div><p class="spot-code"><b>${esc(a.iata)}</b>${a.icao ? `<span>${esc(a.icao)}</span>` : ''}</p><h2>${esc(placeName(a))}</h2><p>${esc(a.name)}, ${esc(country(a))}</p><p><b data-spot-time></b> <span data-spot-day></span></p></div><button type="button" class="shut" data-close aria-label="Close ${esc(placeName(a))}">${icon('x')}</button></header>
      <div class="spot-body"><p class="chips">${pill(`${SIZE_NAMES[a.size]} Airport`)}${isHome ? pill('Home', 'is-good') : ''}${bans.has(a.iata) ? pill('Night Ban', 'is-warn', 'moon') : ''}${slots.has(a.iata) ? pill('Slots Needed', 'is-warn', 'clock') : ''}</p>
      <dl class="spot-facts">${fact(gates.some((g) => g.guessed) ? 'Gates, Estimate' : 'Gates', gates.length ? fmt.whole(gates.length) : none)}${fact('Runways', a.runways.length ? fmt.whole(a.runways.length) : none)}${fact('Longest Runway', runway === null ? none : fmt.m(runway))}${fact('Flights a Week', flightsAt(a) ? fmt.whole(flightsAt(a)) : 'None')}${fact('Airlines', fmt.whole(busy.get(a.iata)?.airlines.size ?? 0))}${fact('Height Above Sea', a.elevationM === null || a.elevationM === undefined ? none : fmt.m(a.elevationM))}${isHome ? '' : fact('Distance from Home', fmt.km(km)) + fact('Flight Time, Estimate', inReach(a) ? hoursTo(a) : 'Too Far')}</dl>
      <p class="spot-links">${page('about', 'Airport Details')}${page('departures', 'Departures')}${page('timetable', 'Timetable')}${page('gates', 'Gates')}<button type="button" class="text-button" data-copy>Copy Link</button></p>
      ${yours ? `<a class="button is-main" href="#stations/${a.iata}">Your Station</a>` : asking ? `<div class="spot-ask"><p>Open a station at ${esc(placeName(a))}? It costs nothing until you fly there.</p><p class="actions"><button type="button" class="button is-main" data-open-station>Yes, Open It</button><button type="button" class="text-button" data-keep>Not Now</button></p></div>` : '<button type="button" class="button is-main" data-ask>Open Station</button>'}
      <div class="spot-reach"><h3>${esc(aircraft.name)}</h3><p class="chips">${isHome ? '' : answer(inReach(a), 'In Range', `${fmt.km(km - aircraft.rangeKm)} Too Far`)}${answer(canLand(a), 'Runway Is Long Enough', 'Runway Is Too Short', 'Runway Not Recorded')}</p>
      <p class="hint">Flies up to ${fmt.km(aircraft.rangeKm)} and needs ${fmt.m(aircraft.runwayM)} of runway. Both are estimates.</p></div></div>`;
    tick();
  }

  const button = (a) => `<button type="button" class="row-button">${esc(placeName(a))}</button>`, clock = (a) => `<span data-zone="${esc(a.zone)}"></span>`;
  function drawNear() {
    const nearest = world.airports.filter((a) => a !== home && inReach(a) && canLand(a) && passes(a)).sort((a, b) => facts.get(a.iata).km - facts.get(b.iata).km).slice(0, settings.ui.nearestAirports);
    $('[data-near]').innerHTML = !nearest.length ? '<p class="empty"><b>Nowhere in Range</b>Choose another aircraft, or clear a filter.</p>' : `<ul class="near-phone">${nearest.map((a) => `<li data-iata="${esc(a.iata)}" class="${a === chosen ? 'is-on' : ''}"><span class="chip">${esc(a.iata)}</span><div>${button(a)}<small>${esc(country(a))}, ${clock(a)}</small></div><div><b>${fmt.km(facts.get(a.iata).km)}</b><small>${hoursTo(a)}</small></div></li>`).join('')}</ul>`; tick();
  }

  // Choosing an airport opens its panel, and choosing none closes it.
  function choose(a, move = true) {
    chosen = a; asking = false; drawSpot(); map.select(a?.iata, { move: move && Boolean(a) }); keepAddress();
    root.querySelectorAll('.near [data-iata]').forEach((row) => row.classList.toggle('is-on', row.dataset.iata === a?.iata));
  }
  function reach() { map.setReach(aircraft.rangeKm, inReach); drawNear(); drawSpot(); }
  // Only one thing is open over the map at a time: the filters or one of the lists.
  const opens = $('[data-panel]'), openFilters = (on) => { opens.setAttribute('aria-expanded', String(on)); $('.air-filters').hidden = !on; if (on) shut(); }, folds = [...root.querySelectorAll('[data-fold]')], shut = () => folds.forEach((f) => { f.open = false; });
  opens.onclick = () => openFilters($('.air-filters').hidden); folds.forEach((f) => { f.ontoggle = () => { if (f.open) openFilters(false); map.refresh(); }; }); $('.map-host').addEventListener('pointerdown', () => openFilters(false));

  root.firstElementChild.addEventListener('click', (e) => {
    const view = e.target.closest('[data-view]'), row = e.target.closest('.near [data-iata]');
    if (e.target.closest('[data-clear]')) { filters = {}; root.querySelectorAll('[data-filter]').forEach((s) => { s.value = ''; }); filter(); }
    if (e.target.closest('[data-close]')) { choose(null); $('.map-svg').focus(); }
    if (e.target.closest('[data-copy]')) { keepAddress(); navigator.clipboard.writeText(location.href).then(() => ctx.notice('Link copied.'), () => ctx.notice('This browser would not copy the link. It is in the address bar.')); }
    if (e.target.closest('[data-ask]')) { asking = true; drawSpot(); panel.querySelector('[data-open-station]').focus(); } else if (e.target.closest('[data-keep]')) { asking = false; drawSpot(); panel.querySelector('[data-ask]').focus(); }
    if (e.target.closest('[data-open-station]')) { asking = false; const { problem } = ctx.act('gates', (_, save, out) => openStation(world, save, out, chosen.iata)); ctx.notice(problem ? 'That could not be done.' : 'The station is open.'); drawSpot(); panel.querySelector('.is-main').focus(); }
    if (view) { satellite = view.dataset.view === 'satellite'; drawView(); }
    if (row) choose(airport(row.dataset.iata));
  });
  // Escape closes what is on top first: the filters, then a list, then the airport.
  root.firstElementChild.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !$('#air-found').hidden) return;
    if (!$('.air-filters').hidden) { openFilters(false); opens.focus(); } else if (folds.some((f) => f.open)) { const f = folds.find((x) => x.open); shut(); f.firstElementChild.focus(); } else if (chosen) { choose(null); $('.map-svg').focus(); }
  }, true);
  root.querySelectorAll('[data-filter]').forEach((s) => { s.onchange = () => { filters = { ...filters, [s.dataset.filter]: s.value }; filter(); }; });
  bindPicker($('#air-find'), $('#air-found'), { find: (text) => searchAirports(world, text), nothing: 'No airport found. Try a city, a name or a code.', onType: () => openFilters(false), onPick: ({ value }) => { $('#air-find').value = ''; choose(value); } });
  $('#reach').onchange = (e) => { chosenType = e.target.value; aircraft = types.find((t) => t.id === chosenType); reach(); };

  const setText = (el, text) => { if (el && el.textContent !== text) el.textContent = text; };
  function tick() {
    const now = ctx.now();
    if (chosen) { setText($('[data-spot-time]'), fmt.time(now, chosen.zone)); setText($('[data-spot-day]'), `${fmt.day(now, chosen.zone)}, ${isDaylight(chosen, sun) ? 'Daylight' : 'Night'}`); }
    root.querySelectorAll('[data-zone]').forEach((el) => setText(el, fmt.time(now, el.dataset.zone)));
  }
  function moveSun() { sun = sunAt(ctx.now(), astro); map.setSun(sun); tick(); }

  chosen = airport(focus) ?? null; drawView(); reach(); filter(); moveSun();
  const wake = chosen ? requestAnimationFrame(() => requestAnimationFrame(() => choose(chosen, !from))) : 0;
  const timers = [setInterval(tick, settings.ui.clockRefreshMs), setInterval(moveSun, settings.ui.daylightRefreshMs)];
  return () => { timers.forEach(clearInterval); cancelAnimationFrame(wake); clearTimeout(waiting); map.destroy(); };
}
